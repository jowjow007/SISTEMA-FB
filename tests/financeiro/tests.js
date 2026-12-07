// Testes automatizados do Financeiro FB (unidade + integração com IndexedDB + fumaça das telas).
// Executar em perfil de navegador limpo: abre o banco 'financeiro-fb' e grava dados de teste.

import * as db from '../../tools/financeiro/js/lib/db.js';
import { toCents, allocate, splitEven, detectDecimalSeparator, fmt, pct } from '../../tools/financeiro/js/lib/money.js';
import { parseDate, addMonths, today, ym, ymAdd, ymStart, ymEnd, addDays } from '../../tools/financeiro/js/lib/dates.js';
import { sha256, validaCPF, validaCNPJ, uid } from '../../tools/financeiro/js/lib/util.js';
import { parseCSV, detectarDelimitador, decodificar, parseOFX, lerArquivo } from '../../tools/financeiro/js/import/parsers.js';
import { arquivoDasCobrancas } from '../../tools/financeiro/js/views/importacao.js';
import { pacoteDe } from '../../tools/financeiro/js/lib/db-firestore.js';
import { detectar, normalizar, faturaNaDescricao, nomeNaDescricao, classificarSituacaoAsaas, valorBancario } from '../../tools/financeiro/js/import/layouts.js';
import * as P from '../../tools/financeiro/js/import/pipeline.js';
import * as auth from '../../tools/financeiro/js/domain/auth.js';
import { criarEmpresa, catByCodigo } from '../../tools/financeiro/js/domain/seed.js';
import * as L from '../../tools/financeiro/js/domain/ledger.js';
import * as R from '../../tools/financeiro/js/domain/reports.js';
import * as E from '../../tools/financeiro/js/recon/engine.js';
import { salvarConta, salvarContrato, salvarPessoa, matchPessoa } from '../../tools/financeiro/js/domain/cadastros.js';
import { salvarRegra } from '../../tools/financeiro/js/domain/regras.js';
import { sincronizarRecorrencias } from '../../tools/financeiro/js/domain/recorrencia.js';
import { fecharMes, reabrirMes, salvarRegraRepasse, apurarRepasses, checklistFechamento, alertas } from '../../tools/financeiro/js/domain/gestao.js';

const resultados = [];
async function enviar(extra = {}) {
  try { await fetch('/__resultado', { method: 'POST', body: JSON.stringify({ resultados, texto: document.getElementById('out').innerText, ...extra }) }); } catch (e) { /* sem servidor de testes */ }
}
window.addEventListener('error', (e) => enviar({ erroGlobal: String(e.message) + ' @ ' + e.filename + ':' + e.lineno }));
window.addEventListener('unhandledrejection', (e) => enviar({ erroGlobal: 'rejeição: ' + (e.reason?.stack || e.reason) }));
const out = document.getElementById('out');
function log(s, cls = '') { const sp = document.createElement('div'); sp.className = cls; sp.textContent = s; out.appendChild(sp); }
function eq(a, b, msg = '') { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} esperado ${JSON.stringify(b)}, obtido ${JSON.stringify(a)}`); }
function ok(c, msg = 'condição falsa') { if (!c) throw new Error(msg); }
async function lanca(fn, Tipo, msg = '') { try { await fn(); } catch (e) { if (!Tipo || e instanceof Tipo || e.name === Tipo.name) return e; throw new Error(`${msg} lançou ${e.name}: ${e.message}`); } throw new Error(`${msg} deveria ter lançado erro`); }
async function t(nome, fn) {
  try { await fn(); resultados.push([true, nome]); log('✔ ' + nome, 'ok'); }
  catch (e) { resultados.push([false, nome, e.message]); log(`✘ ${nome}: ${e.message}`, 'fail'); console.error(nome, e); }
}

// ============ UNIDADE ============
await t('centavos: formatos brasileiros e de planilha', () => {
  eq(toCents('1.234,56'), 123456); eq(toCents('1234.56'), 123456); eq(toCents('R$ -1.234,56'), -123456);
  eq(toCents('(10,00)'), -1000); eq(toCents('1.234,56-'), -123456); eq(toCents('123,45 D'), -12345); eq(toCents('123,45 C'), 12345);
  eq(toCents(3879.34), 387934); eq(toCents(248.01), 24801); eq(toCents(-0.49), -49); eq(toCents(63000), 6300000);
  eq(toCents('1.234'), 123400, 'milhar BR'); eq(toCents('0,005'), 1, 'arredondamento'); eq(toCents('abc'), null); eq(toCents(''), null);
  eq(toCents('1,234.56'), 123456); eq(toCents('1234,5'), 123450);
});
await t('centavos: rateio sem perda (maior resto)', () => {
  eq(allocate(1000, [1, 1, 1]), [334, 333, 333]); eq(allocate(-1000, [1, 2]).reduce((a, b) => a + b, 0), -1000);
  eq(splitEven(100000, 3), [33334, 33333, 33333]); eq(allocate(0, [1, 1]), [0, 0]);
  const parts = allocate(123457, [3, 7, 11, 13]); eq(parts.reduce((a, b) => a + b, 0), 123457);
});
await t('centavos: separador decimal por coluna', () => { eq(detectDecimalSeparator(['1.234,56', '10,00']), ','); eq(detectDecimalSeparator(['1234.56', '9.99']), '.'); eq(pct(1, 0), null); });
await t('datas: formatos BR, OFX, serial Excel e virada de mês', () => {
  eq(parseDate('26/06/2026'), '2026-06-26'); eq(parseDate('20251231000000[0:GMT]'), '2025-12-31'); eq(parseDate('20251201'), '2025-12-01');
  eq(parseDate('31/02/2026'), null); eq(parseDate(45000), '2023-03-15'); eq(parseDate('2026-01-05 10:00:00'), '2026-01-05'); eq(parseDate('5/1/26'), '2026-01-05');
  eq(addMonths('2026-01-31', 1), '2026-02-28'); eq(addMonths('2024-01-31', 1), '2024-02-29'); eq(addMonths('2026-12-15', 1), '2027-01-15');
});
await t('SHA-256 síncrono confere com valor conhecido', () => { eq(sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'); eq(sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'); });
await t('CPF/CNPJ: validação de dígitos', () => { ok(validaCPF('529.982.247-25')); ok(!validaCPF('111.111.111-11')); ok(validaCNPJ('11.444.777/0001-61')); ok(!validaCNPJ('11.444.777/0001-62')); });
await t('CSV: aspas, delimitador e codificação Windows-1252', () => {
  const txt = 'Data;Histórico;Valor\n01/10/2026;"PIX; RECEBIDO ""JOSE""";1.000,50\n02/10/2026;TARIFA;-12,90\n';
  eq(detectarDelimitador(txt), ';');
  const rows = parseCSV(txt, ';');
  eq(rows.length, 3); eq(rows[1][1], 'PIX; RECEBIDO "JOSE"');
  const bytes = new Uint8Array([0x44, 0x65, 0x73, 0x63, 0x72, 0x69, 0xE7, 0xE3, 0x6F]); // "Descrição" em 1252
  const d = decodificar(bytes.buffer); eq(d.texto, 'Descrição'); ok(/1252/.test(d.codificacao));
});
const OFX_ASAAS = `OFXHEADER:100
DATA:OFXSGML
<OFX><SIGNONMSGSRSV1><SONRS><FI><ORG>ASAAS Gestao Financeira Instituicao de Pagamento S.A.</ORG><FID>461</FID></FI></SONRS></SIGNONMSGSRSV1>
<BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>BRL</CURDEF><BANKACCTFROM><BANKID>461</BANKID><ACCTID>999</ACCTID></BANKACCTFROM>
<BANKTRANLIST><DTSTART>20251201</DTSTART><DTEND>20251231</DTEND>
<STMTTRN><TRNTYPE>CREDIT</TRNTYPE><DTPOSTED>20251201</DTPOSTED><TRNAMT>1234.56</TRNAMT><FITID>1000000101</FITID><CHECKNUM>900000777</CHECKNUM><MEMO>Cobranca recebida - fatura nr. 900000777 Empresa Ficticia Ltda</MEMO></STMTTRN>
<STMTTRN><TRNTYPE>FEE</TRNTYPE><DTPOSTED>20251201</DTPOSTED><TRNAMT>-1.99</TRNAMT><FITID>1000000102</FITID><CHECKNUM>900000777</CHECKNUM><MEMO>Taxa do Pix - fatura nr. 900000777 Empresa Ficticia Ltda</MEMO></STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>321.09</BALAMT><DTASOF>20251231</DTASOF></LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
await t('OFX: leitura SGML do Asaas (FITID, CHECKNUM, saldo)', () => {
  const o = parseOFX(new TextEncoder().encode(OFX_ASAAS).buffer);
  ok(o.asaas, 'deveria reconhecer Asaas'); eq(o.linhas.length, 2); eq(o.linhas[0].valor, 123456); eq(o.linhas[1].valor, -199);
  eq(o.linhas[0].checknum, '900000777'); eq(o.saldoFinal, 32109); eq(o.dtStart, '2025-12-01');
});
await t('Asaas: textos de descrição e situações', () => {
  eq(faturaNaDescricao('Taxa de boleto - fatura nr. 900000123 Empresa Exemplo Ltda'), '900000123');
  eq(faturaNaDescricao('Taxa de notificação por WhatsApp da cobrança 900000123 EMPRESA EXEMPLO LTDA'), '900000123');
  eq(nomeNaDescricao('Cobrança recebida - fatura nr. 900000123 Empresa Exemplo Ltda. Nota fiscal nr. 5'), 'Empresa Exemplo Ltda');
  eq(classificarSituacaoAsaas('Recebida'), 'recebida'); eq(classificarSituacaoAsaas('Cobrança recebida em dinheiro'), 'recebida_dinheiro');
  eq(classificarSituacaoAsaas('Aguardando pagamento'), 'aberta'); eq(classificarSituacaoAsaas('Vencida'), 'vencida'); eq(classificarSituacaoAsaas('Confirmada'), 'confirmada'); eq(classificarSituacaoAsaas('Estornada'), 'estornada');
  eq(valorBancario({ valor: null, credito: 0, debito: 1500 }), -1500); eq(valorBancario({ valor: 1500, dc: 'D' }), -1500);
});

// ---------- Planilhas sintéticas no layout real do Asaas ----------
const M = ymAdd(ym(today()), -1);
const br = (dia) => `${String(dia).padStart(2, '0')}/${M.slice(5, 7)}/${M.slice(0, 4)}`;
const HDR_COB = ['Identificador', 'Identificador externo', 'Nome', 'CPF ou CNPJ', 'Email', 'Emails adicionais', 'Celular', 'Fone', 'Forma de pagamento', 'Tipo de cobrança', 'Vencimento', 'Vencimento original', 'Data de Pagamento', 'Valor', 'Valor original', 'Valor Líquido', 'Situação', 'Número do Boleto', 'Descrição', 'Grupos', 'Data estimada de crédito', 'Número da fatura', 'Data de criação', 'Data de confirmação', 'Data de crédito', 'Usuário'];
const linhaCob = (id, nome, valor, liquido, sit, venc, pg, cred) => [id, '', nome, '', 'teste@exemplo.com', '', '', '', 'Boleto Bancário', 'Cobrança Avulsa', br(venc), br(venc), pg ? br(pg) : '', valor, '', liquido, sit, '000', 'Honorários advocatícios', '', '', String(id), br(1), pg ? br(pg) : '', cred ? br(cred) : '', 'teste@exemplo.com'];
const cobRows = (sit2 = 'Aguardando pagamento') => [HDR_COB, linhaCob(900000001, 'Condomínio Teste Fictício', 2000, 1997, 'Recebida', 10, 10, 11), linhaCob(900000002, 'Empresa Fictícia Ltda', 500, sit2 === 'Recebida' ? 498.01 : 498.01, sit2, 20, sit2 === 'Recebida' ? 20 : null, sit2 === 'Recebida' ? 21 : null)];
const extRows = () => [
  ['', '', '', '', `Período a partir de ${br(1)} até ${br(28)}`, '', '', '', '', '', '', ''], [],
  ['Data', 'Transação', 'Tipo de transação', 'Transação estornada', 'Descrição', 'Valor', 'Saldo', 'Fatura do parcelamento', 'Fatura da cobrança', 'Nota fiscal', 'Wallet', 'Tipo do lançamento'], [],
  ['', '', '', '', 'Saldo Inicial', '', 0, '', '', '', '', ''],
  [br(11), 1000000001, 'Cobrança recebida', '', 'Cobrança recebida - fatura nr. 900000001 Condomínio Teste Fictício', 2000, 2000, '', '900000001', '', '', 'Crédito'],
  [br(11), 1000000002, 'Taxa de boleto, cartão ou Pix', '', 'Taxa de boleto - fatura nr. 900000001 Condomínio Teste Fictício', -3, 1997, '', '900000001', '', '', 'Débito'],
  [br(12), 1000000003, 'Transação via Pix', '', 'Transação via Pix com dados manuais para ESCRITORIO TESTE', -1997, 0, '', '', '', '', 'Débito'],
  [], ['', '', '', '', 'Saldo Final', '', 0, '', '', '', '', ''],
];
await t('Layouts: identificação pelo conteúdo (cobranças e extrato com cabeçalho deslocado)', () => {
  const d1 = detectar(cobRows()); eq(d1.tipo, 'asaas_cobrancas'); eq(d1.linha, 0); ok(d1.confianca >= 70, 'confiança ' + d1.confianca);
  const d2 = detectar(extRows()); eq(d2.tipo, 'asaas_extrato'); eq(d2.linha, 2);
  const n = normalizar(cobRows(), 0, 'asaas_cobrancas', d1.mapa).registros;
  eq(n[0].asaasId, '900000001'); eq(n[0].valor, 200000); eq(n[0].valorLiquido, 199700); eq(n[0].vencimento, `${M}-10`); eq(n[0]._erros, []);
  const e = normalizar(extRows(), 2, 'asaas_extrato', d2.mapa).registros;
  ok(e.some(r => r._saldoLinha === 'inicial') && e.some(r => r._saldoLinha === 'final'), 'linhas de saldo');
  eq(P.periodoDoCabecalho(extRows(), 2), { inicio: `${M}-01`, fim: `${M}-28` });
});

// ============ INTEGRAÇÃO ============
await db.init();
if (db.all('usuarios').length) log('⚠ O banco já tinha dados — use um perfil limpo para resultados confiáveis.', 'fail');
await db.commit([{ type: 'put', store: 'config', value: { id: 'geral', valor: { regime: 'caixa', toleranciaDias: 3, horizonteRecorrenciaMeses: 6, sessaoMinutos: 60 } } }], { semAuditoria: true });
const admin = await auth.criarUsuario({ nome: 'Sócio Teste', email: 'socio@teste.local', senha: 'senha12345', perfil: 'socio' }, { primeiro: true });
await auth.login('socio@teste.local', 'senha12345');
const emp = await criarEmpresa({ nome: 'Empresa de Teste' });
db.setContext({ empresaId: emp.id, empresasPermitidas: [emp.id] });
const asaas = db.all('contas').find(c => c.tipo === 'asaas');
const caixa = db.all('contas').find(c => c.tipo === 'caixa');
await salvarConta({ ...asaas, dataSaldoInicial: `${M}-01`, saldoInicial: 0, justificativa: 'teste' });
const banco = await salvarConta({ nome: 'Banco Teste', tipo: 'corrente', saldoInicial: 0, dataSaldoInicial: `${M}-01` });
await salvarRegra({ nome: 'Pix para o banco do escritório', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'ESCRITORIO TESTE' }, { campo: 'sinal', op: 'igual', valor: 'saida' }], acao: { tratarComo: 'transferencia', contaDestinoId: banco.id }, prioridade: 5 });

async function importar(rows, tipo, contaId, opcoes = {}) {
  const det = detectar(rows);
  eq(det.tipo, tipo, 'tipo detectado');
  const s = { id: uid('imp'), arquivo: { nome: `${tipo}.xlsx`, tamanho: 100, hash: sha256(JSON.stringify(rows)) }, buf: new TextEncoder().encode(JSON.stringify(rows)).buffer, tipo, contaId, opcoes, linhaCabecalho: det.linha, mapa: det.mapa };
  const per = P.periodoDoCabecalho(rows, det.linha); if (per) { s.periodoInicio = per.inicio; s.periodoFim = per.fim; }
  s.registros = normalizar(rows, det.linha, tipo, det.mapa).registros;
  await P.analisar(s);
  return s;
}
let impCob, impExt;
await t('Exemplo obrigatório: cobrança R$ 2.000,00 com tarifa R$ 3,00 (planilha de cobranças)', async () => {
  const s = await importar(cobRows(), 'asaas_cobrancas', asaas.id, { contaDinheiroId: caixa.id, categoriaPadraoId: catByCodigo('rec.extrajudiciais').id });
  eq(s.resumo.criar, 2, 'duas contas a receber');
  impCob = await P.confirmar(s);
  const tits = db.all('titulos');
  eq(tits.filter(x => x.natureza === 'receber').length, 2); eq(tits.filter(x => x.natureza === 'pagar').length, 1, 'título da tarifa');
  const movs = db.all('movimentos');
  eq(movs.filter(m => m.refExterna === 'asaas:cob:900000001').length, 1); eq(movs.find(m => m.refExterna === 'asaas:cob:900000001').valor, 200000);
  eq(movs.find(m => m.refExterna === 'asaas:tarifa:900000001').valor, -300);
  eq(L.saldoConta(asaas.id, `${M}-11`), 199700, 'crédito líquido no Asaas');
  const t2 = tits.find(x => x.idExterno === 'asaas:900000002'); eq(L.infoTitulo(t2).aberto, true, 'segunda cobrança em aberto');
});
await t('Extrato Asaas concilia sem duplicar e a transferência não vira receita', async () => {
  const s = await importar(extRows(), 'asaas_extrato', asaas.id);
  eq(s.saldos.inicial, 0); eq(s.saldos.final, 0);
  eq(s.registros.filter(r => r._plano?.acao === 'conciliar').length, 2, 'recebimento e tarifa conciliados');
  eq(s.registros.filter(r => r._plano?.acao === 'transferencia').length, 1, 'Pix identificado como transferência');
  impExt = await P.confirmar(s);
  eq(db.all('movimentos').filter(m => m.refExterna === 'asaas:cob:900000001').length, 1, 'recebimento único');
  eq(db.all('conciliacoes').length, 3);
  eq(L.saldoConta(asaas.id, `${M}-28`), 0, 'Asaas zerado'); eq(L.saldoConta(banco.id, `${M}-28`), 199700, 'banco recebeu R$ 1.997,00');
  const tot = R.totais(R.entradasCaixa({ inicio: ymStart(M), fim: ymEnd(M) }));
  eq(tot.receitasResultado, 200000, 'receita bruta R$ 2.000,00 (transferência não soma)'); eq(tot.despesasResultado, 300, 'tarifa R$ 3,00');
  const conf = E.confrontoSaldo(asaas.id); eq(conf.diferenca, 0, 'saldo informado = calculado');
});
await t('Idempotência: reimportar os mesmos arquivos não cria nada', async () => {
  const nTit = db.count('titulos'), nMov = db.count('movimentos');
  const s1 = await importar(cobRows(), 'asaas_cobrancas', asaas.id);
  eq(s1.resumo.criar + s1.resumo.atualizar + s1.resumo.vincular, 0, 'cobranças sem alteração');
  const s2 = await importar(extRows(), 'asaas_extrato', asaas.id);
  eq(s2.resumo.jaImportados, 3, 'linhas já importadas');
  await P.confirmar(s1); await P.confirmar(s2);
  eq(db.count('titulos'), nTit); eq(db.count('movimentos'), nMov);
});
await t('Asaas pela API: o arquivo montado é reconhecido como a planilha e não duplica o que veio por ela', async () => {
  const iso = (dia) => `${M}-${String(dia).padStart(2, '0')}`;
  const brd = (dia) => br(dia);
  const d = { inicio: iso(1), fim: iso(28), ambiente: 'producao', linhas: [
    { 'Identificador': '900000001', 'Nome': 'Condomínio Teste Fictício', 'CPF ou CNPJ': '', 'Descrição': 'Honorários advocatícios', 'Valor': 2000, 'Valor original': null, 'Valor Líquido': 1997, 'Forma de pagamento': 'Boleto Bancário', 'Tipo de cobrança': 'Avulsa', 'Situação': 'Recebida', 'Vencimento': brd(10), 'Vencimento original': brd(10), 'Data de Pagamento': brd(10), 'Data de confirmação': brd(10), 'Data de crédito': brd(11), 'Data estimada de crédito': '', 'Data de criação': brd(1), 'Número da fatura': '900000001', 'Número da parcela': '', 'Identificador do parcelamento': '', 'Número do Boleto': '000' },
    { 'Identificador': '900000003', 'Nome': '=CMD|"perigo"', 'CPF ou CNPJ': '', 'Descrição': 'Linha com "aspas"; e ponto e vírgula', 'Valor': 1234.5, 'Valor original': null, 'Valor Líquido': 1231.51, 'Forma de pagamento': 'Pix', 'Tipo de cobrança': 'Avulsa', 'Situação': 'Aguardando pagamento', 'Vencimento': brd(25), 'Vencimento original': brd(25), 'Data de Pagamento': '', 'Data de confirmação': '', 'Data de crédito': '', 'Data estimada de crédito': '', 'Data de criação': brd(2), 'Número da fatura': '900000003', 'Número da parcela': '', 'Identificador do parcelamento': '', 'Número do Boleto': '' },
  ] };
  const file = arquivoDasCobrancas(d);
  ok(/\.csv$/.test(file.name), 'nome .csv');
  const leitura = await lerArquivo(file, await file.arrayBuffer());
  const rows = leitura.abas[0].rows;
  const det = detectar(rows);
  eq(det.tipo, 'asaas_cobrancas', 'reconhecido como planilha de cobranças');
  const n = normalizar(rows, det.linha, 'asaas_cobrancas', det.mapa).registros;
  eq(n.length, 2); eq(n[0].asaasId, '900000001'); eq(n[0].valor, 200000); eq(n[0].valorLiquido, 199700); eq(n[0].vencimento, iso(10)); eq(n[0]._erros, []);
  eq(n[1].valor, 123450, 'centavos'); eq(n[1].descricao, 'Linha com "aspas"; e ponto e vírgula');
  ok(!String(n[1].clienteNome).startsWith('='), 'nome não vira fórmula');
  const nTit = db.count('titulos'), nMov = db.count('movimentos');
  const s = await importar(rows, 'asaas_cobrancas', asaas.id, { contaDinheiroId: caixa.id, categoriaPadraoId: catByCodigo('rec.extrajudiciais').id });
  eq(s.resumo.criar, 1, 'só a cobrança nova é criada (a 900000001 já veio pela planilha)');
  await P.confirmar(s);
  eq(db.count('titulos'), nTit + 1); eq(db.count('movimentos'), nMov, 'nenhum recebimento novo');
  eq(db.all('movimentos').filter(m => m.refExterna === 'asaas:cob:900000001').length, 1, 'recebimento não duplicado');
});
await t('Atualização de situação: cobrança paga depois é baixada na reimportação', async () => {
  const s = await importar(cobRows('Recebida'), 'asaas_cobrancas', asaas.id);
  eq(s.resumo.atualizar, 1);
  await P.confirmar(s);
  const t2 = db.all('titulos').find(x => x.idExterno === 'asaas:900000002');
  eq(L.infoTitulo(t2).status, 'quitado'); eq(db.all('movimentos').find(m => m.refExterna === 'asaas:tarifa:900000002').valor, -199);
});
await t('Desfazer: bloqueado quando há uso posterior; permitido e completo quando seguro', async () => {
  ok(!P.podeDesfazer(impCob.id).ok, 'cobranças já conciliadas não podem ser desfeitas');
  ok(P.podeDesfazer(impExt.id).ok, 'extrato pode ser desfeito: ' + P.podeDesfazer(impExt.id).motivo);
  await P.desfazer(impExt.id, 'teste de desfazer');
  eq(db.all('conciliacoes').length, 0); eq(db.all('extrato').length, 0);
  ok(db.all('movimentos').every(m => !m.conciliacaoId), 'movimentos voltaram a não conciliados');
  eq(L.saldoConta(banco.id, `${M}-28`), 0, 'transferência removida');
  const s = await importar(extRows(), 'asaas_extrato', asaas.id);
  await P.confirmar(s);
  eq(db.all('conciliacoes').length, 3, 'reimportação após desfazer');
});
await t('Ordem inversa (extrato antes das cobranças) produz o mesmo resultado', async () => {
  const emp2 = await criarEmpresa({ nome: 'Empresa de Teste 2' });
  db.setContext({ empresaId: emp2.id, empresasPermitidas: [emp.id, emp2.id] });
  const a2 = db.all('contas').find(c => c.tipo === 'asaas');
  await salvarConta({ ...a2, dataSaldoInicial: `${M}-01`, justificativa: 'teste' });
  const b2 = await salvarConta({ nome: 'Banco Teste 2', tipo: 'corrente', saldoInicial: 0, dataSaldoInicial: `${M}-01` });
  await salvarRegra({ nome: 'Pix banco', condicoes: [{ campo: 'descricao', op: 'contem', valor: 'ESCRITORIO TESTE' }], acao: { tratarComo: 'transferencia', contaDestinoId: b2.id }, prioridade: 5 });
  const s1 = await importar(extRows(), 'asaas_extrato', a2.id, { categoriaPadraoId: catByCodigo('rec.extrajudiciais').id });
  await P.confirmar(s1);
  const s2 = await importar(cobRows(), 'asaas_cobrancas', a2.id, { categoriaPadraoId: catByCodigo('rec.extrajudiciais').id });
  eq(s2.registros[0]._plano.pAcao, 'existente', 'recebimento já existia'); eq(s2.registros[0]._plano.tfAcao, 'existente', 'tarifa já existia');
  await P.confirmar(s2);
  eq(db.all('movimentos').filter(m => m.refExterna === 'asaas:cob:900000001').length, 1);
  eq(db.all('titulos').filter(x => x.idExterno === 'asaas:900000001').length, 1);
  eq(db.all('pessoas').filter(p => p.nome === 'Condomínio Teste Fictício').length, 1, 'cliente não duplicado');
  const tot = R.totais(R.entradasCaixa({ inicio: ymStart(M), fim: ymEnd(M) }));
  eq(tot.receitasResultado, 200000); eq(tot.despesasResultado, 300);
  db.setContext({ empresaId: emp.id, empresasPermitidas: [emp.id, emp2.id] });
  eq(R.totais(R.entradasCaixa({ inicio: ymStart(M), fim: ymEnd(M) })).receitasResultado, 250000, 'empresas não se misturam (empresa 1 tem as duas cobranças)');
});
await t('Baixa parcial, juros, desconto e estorno', async () => {
  const tit = await L.salvarTitulo({ natureza: 'receber', descricao: 'Honorários parcelados', valor: 100000, vencimento: today(), categoriaId: catByCodigo('rec.judiciais').id });
  await L.registrarBaixa(tit.id, { data: today(), contaId: banco.id, valorPago: 40000 });
  let i = L.infoTitulo(db.get('titulos', tit.id)); eq(i.status, 'parcial'); eq(i.saldo, 60000);
  await lanca(() => L.registrarBaixa(tit.id, { data: today(), contaId: banco.id, valorPago: 70000 }), db.ValidationError, 'excesso sem juros');
  const m = await L.registrarBaixa(tit.id, { data: today(), contaId: banco.id, valorPago: 61000, juros: 2000, desconto: 1000 });
  i = L.infoTitulo(db.get('titulos', tit.id)); eq(i.status, 'quitado'); eq(i.acrescimos, 2000); eq(i.descontos, 1000);
  ok(db.get('movimentos', m.id).rateio.some(r => r.acrescimo && r.categoriaId === catByCodigo('rec.fin.juros').id), 'juros em receita financeira');
  await L.estornar(m.id, 'teste de estorno');
  i = L.infoTitulo(db.get('titulos', tit.id)); eq(i.status, 'parcial'); eq(i.saldo, 60000);
  await lanca(() => L.estornar(m.id, 'de novo'), db.ValidationError, 'estorno duplo');
});
await t('Transferência: pernas vinculadas, sem receita/despesa; validações', async () => {
  const antes = R.totais(R.entradasCaixa({})).receitas;
  await L.criarTransferencia({ origemId: banco.id, destinoId: caixa.id, valor: 5000, data: today() });
  eq(R.totais(R.entradasCaixa({})).receitas, antes);
  const legs = db.all('movimentos').filter(m => m.tipo === 'transferencia' && m.valor === 5000 || m.valor === -5000 && m.tipo === 'transferencia');
  ok(legs.length >= 2 && legs[0].transferenciaId, 'pernas criadas');
  await lanca(() => L.criarTransferencia({ origemId: banco.id, destinoId: banco.id, valor: 100, data: today() }), db.ValidationError, 'mesma conta');
});
await t('Rateio inválido é recusado; parcelamento distribui centavos', async () => {
  await lanca(() => L.salvarTitulo({ natureza: 'pagar', descricao: 'x', valor: 1000, vencimento: today(), rateio: [{ categoriaId: catByCodigo('desp.aluguel').id, valor: 600 }, { categoriaId: catByCodigo('desp.energia').id, valor: 300 }] }), db.ValidationError, 'soma do rateio');
  await lanca(() => L.salvarTitulo({ natureza: 'pagar', descricao: 'x', valor: 1000, vencimento: today(), categoriaId: catByCodigo('rec.judiciais').id }), db.ValidationError, 'categoria de receita em despesa');
  const p = await L.salvarTitulo({ natureza: 'receber', descricao: 'Acordo', valor: 100000, vencimento: today(), categoriaId: catByCodigo('rec.judiciais').id, parcelamento: { n: 3 } });
  const parc = db.all('titulos').filter(x => x.parcelamentoId === p.parcelamentoId).sort((a, b) => a.parcela - b.parcela).map(x => x.valor);
  eq(parc, [33334, 33333, 33333]);
});
await t('Recorrência: geração idempotente e alteração “esta e futuras”', async () => {
  const r = await L.salvarTitulo({ natureza: 'pagar', descricao: 'Aluguel', valor: 450000, vencimento: `${ym(today())}-05`, categoriaId: catByCodigo('desp.aluguel').id, recorrencia: { frequencia: 'mensal' } });
  const n = db.all('titulos').filter(x => x.recorrenciaId === r.recorrenciaId).length;
  ok(n >= 6, 'ocorrências geradas: ' + n);
  eq(await sincronizarRecorrencias(), 0, 'nada novo ao sincronizar');
  const seq2 = db.all('titulos').find(x => x.recorrenciaId === r.recorrenciaId && x.recorrenciaSeq === 2);
  await L.salvarTitulo({ ...seq2, valor: 480000, rateio: null }, { escopo: 'futuras' });
  const lista = db.all('titulos').filter(x => x.recorrenciaId === r.recorrenciaId).sort((a, b) => a.recorrenciaSeq - b.recorrenciaSeq);
  eq(lista[0].valor, 450000, 'primeira inalterada'); ok(lista.slice(1).every(x => x.valor === 480000), 'futuras reajustadas');
});
await t('DRE: retirada e imobilizado ficam fora do resultado', async () => {
  const antes = R.dre({ inicio: today(), fim: today() }).resultadoLiquido;
  const ret = await L.salvarTitulo({ natureza: 'pagar', descricao: 'Distribuição de lucros', valor: 300000, vencimento: today(), categoriaId: catByCodigo('desp.prolabore.retiradas').id, contaPrevistaId: banco.id, baixa: { data: today(), contaId: banco.id } });
  const d = R.dre({ inicio: today(), fim: today() });
  eq(d.resultadoLiquido, antes, 'resultado inalterado'); ok(d.fora.some(f => f.grupo === 'retirada' && f.saidas === 300000), 'retirada listada fora do resultado');
  ok(ret.id);
});
await t('Período fechado protege lançamentos; reabertura exige justificativa', async () => {
  const tit = db.all('titulos').find(x => x.idExterno === 'asaas:900000001');
  await fecharMes(M, 'teste');
  await lanca(() => L.salvarTitulo({ ...tit, descricao: 'alterado' }), db.PeriodoFechadoError, 'edição em mês fechado');
  const tAberto = db.all('titulos').find(x => x.competencia.startsWith(M) && L.infoTitulo(x).aberto);
  if (tAberto) await lanca(() => L.registrarBaixa(tAberto.id, { data: `${M}-15`, contaId: banco.id, valorPago: 1 }), db.PeriodoFechadoError, 'baixa em mês fechado');
  await lanca(() => reabrirMes(M, 'curta'), db.ValidationError, 'justificativa curta');
  await reabrirMes(M, 'Correção de classificação após conferência');
  await L.salvarTitulo({ ...tit, descricao: 'alterado após reabertura' });
  ok(checklistFechamento(M).length === 10, 'checklist com 10 verificações');
});
await t('Permissões verificadas na camada de dados (perfil contabilidade)', async () => {
  await auth.criarUsuario({ nome: 'Contador', email: 'contador@teste.local', senha: 'senha12345', perfil: 'contabilidade' });
  await auth.login('contador@teste.local', 'senha12345');
  db.setContext({ empresaId: emp.id });
  await lanca(() => L.salvarTitulo({ natureza: 'pagar', descricao: 'x', valor: 100, vencimento: today(), categoriaId: catByCodigo('desp.aluguel').id }), db.PermissionError, 'contador criando');
  await lanca(() => db.put('categorias', { ...db.all('categorias')[0], nome: 'hack' }, { perm: 'categoria.editar' }), db.PermissionError, 'contador editando categoria');
  await lanca(() => db.commit([{ type: 'put', store: 'auditoria', value: { id: 'x' } }]), db.PermissionError, 'escrita na auditoria');
  ok(R.dre({ inicio: ymStart(M), fim: ymEnd(M) }), 'leitura permitida');
  await auth.login('socio@teste.local', 'senha12345');
  db.setContext({ empresaId: emp.id });
});
await t('Repasses: apuração idempotente sobre recebimentos', async () => {
  const adv = await salvarPessoa({ nome: 'Advogado Parceiro Teste', papeis: ['advogado', 'parceiro'] });
  const cli = db.all('pessoas').find(p => p.nome === 'Condomínio Teste Fictício');
  await salvarRegraRepasse({ profissionalId: adv.id, escopo: 'cliente', escopoId: cli.id, tipo: 'percentual_recebido', percentual: 10, inicio: `${M}-01` });
  const n1 = await apurarRepasses({ inicio: ymStart(M), fim: ymEnd(M) });
  eq(n1, 1); eq(db.all('repasses')[0].valor, 20000, '10% de R$ 2.000,00');
  eq(await apurarRepasses({ inicio: ymStart(M), fim: ymEnd(M) }), 0, 'sem duplicar');
});
await t('Conciliação: pontuação, sugestões e somas', async () => {
  const linha = { valor: -12345, data: today(), descricao: 'PAGAMENTO FORNECEDOR XYZ' };
  const s = E.pontuar(linha, { valor: -12345, data: today(), descricao: 'Fornecedor XYZ' });
  ok(s.score >= 85, 'score ' + s.score);
  eq(E.pontuar(linha, { valor: 12345, data: today() }), null, 'sinal oposto');
  const comb = E.subconjuntoSoma([{ valor: 100 }, { valor: 250 }, { valor: 400 }, { valor: 50 }], 700);
  ok(comb && comb.reduce((a, b) => a + b.valor, 0) === 700, 'subconjunto');
  await lanca(() => Promise.resolve(E.opsConciliar({ linhas: [{ id: 'a', contaId: banco.id, valor: 100, data: today() }], movs: [{ id: 'b', contaId: banco.id, valor: 90 }] })), db.ValidationError, 'somas diferentes');
});
await t('Correspondência de pessoas por documento e nome', async () => {
  await salvarPessoa({ nome: 'ACME Serviços Ltda', documento: '11.444.777/0001-61', papeis: ['cliente'] });
  eq(matchPessoa({ documento: '11444777000161', nome: 'qualquer' }).confianca, 'alta');
  eq(matchPessoa({ nome: 'Acme Servicos LTDA' }).confianca, 'alta');
  eq(matchPessoa({ nome: 'Acme Serviços de Limpeza' }).confianca, 'media');
});
await t('Alertas e indicadores calculam sem erro e sem inventar percentuais', async () => {
  const a = alertas(); ok(Array.isArray(a));
  const ind = R.indicadores({ inicio: ymStart(M), fim: ymEnd(M) });
  ok(ind.length >= 25, 'indicadores');
  ok(ind.every(i => i.valor === null || Number.isFinite(i.valor)), 'sem NaN/Infinity');
});
await t('Trilha de auditoria: cadeia íntegra e detecção de adulteração', async () => {
  const v = await db.auditVerify(); ok(v.ok, 'cadeia íntegra'); ok(v.total > 50, 'eventos auditados: ' + v.total);
  const idb = await new Promise((res, rej) => { const r = indexedDB.open('financeiro-fb'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const tx = idb.transaction(['auditoria'], 'readwrite');
  const os = tx.objectStore('auditoria');
  const e = await new Promise(r => { const q = os.get('a0000000010'); q.onsuccess = () => r(q.result); });
  os.put({ ...e, descricao: 'adulterado' });
  await new Promise(r => { tx.oncomplete = r; });
  const v2 = await db.auditVerify(); ok(!v2.ok, 'adulteração detectada'); eq(v2.quebraEm, 10);
  const tx2 = idb.transaction(['auditoria'], 'readwrite'); tx2.objectStore('auditoria').put(e); await new Promise(r => { tx2.oncomplete = r; });
  ok((await db.auditVerify()).ok, 'restaurado');
  idb.close();
});
await t('Migração do Meu Dinheiro: todas as colunas, totais exatos, idempotência e desfazer', async () => {
  const MD = `Tipo,Status,"Data prevista","Data efetiva","Venc. Fatura","Valor previsto","Valor efetivo",Descrição,Categoria,Subcategoria,Conta,"Conta transferência",Centro,Contato,CPF/CNPJ,"Razão social",Forma,Projeto,"N. Documento",Observações,"Data competência","ID Único",Tags,Cartão,Repetição,"Meta de Economia","Data de criação"
"Saldo inicial",Conciliado,01/01/2026,01/01/2026,,"1.000,00",,"Saldo inicial ",,,"Conta MD Teste",,,"Sem contato",,,"Sem forma pagto.","Sem projeto",,,,90000001,,,Único,,01/01/2026
Receita,Confirmado,10/01/2026,12/01/2026,,"390,00","350,00","CLIENTE X - ASSESSORIA",ASSESSORIA,,"Conta MD Teste",,"FULANA RESPONSÁVEL","Empresa Exemplo MD Ltda",11.444.777/0001-61,"Empresa Exemplo MD LTDA",Boleto,"Projeto MD",NF-10,"observação qualquer",01/01/2026,90000002,REEMBOLSO,,Fixo,,10/01/2026
Despesa,Confirmado,15/01/2026,15/01/2026,,"-250,00","-262,50","ALUGUEL JANEIRO","GASTOS FIXOS",,"Conta MD Teste",,,"Sem contato",,,PIX,"Sem projeto",,,15/01/2026,90000003,,,Fixo,,15/01/2026
Despesa,Confirmado,20/01/2026,20/01/2026,,"-4.000,00","-4.000,00","SÓCIO A - RETIRADA",RETIRADA,,"Conta MD Teste",,,"Sem contato",,,PIX,"Sem projeto",,,20/01/2026,90000004,,,Único,,20/01/2026
Receita,Pendente,25/01/2026,,,"500,00",,"CLIENTE X 2/10",ASSESSORIA,,"Conta MD Teste",,,"Empresa Exemplo MD Ltda",11.444.777/0001-61,,Boleto,"Sem projeto",,,25/01/2026,90000005,,,Parcelado,,25/01/2026
Transferência,Confirmado,26/01/2026,26/01/2026,,"-100,00","-100,00","PARA OUTRA CONTA",,,"Conta MD Teste","Outra Conta MD",,"Sem contato",,,"Sem forma pagto.","Sem projeto",,,26/01/2026,90000006,,,Único,,26/01/2026
{"type":1,"error":"Erro inesperado","status":400}
`;
  const rows = parseCSV(MD, detectarDelimitador(MD));
  const det = detectar(rows); eq(det.tipo, 'meudinheiro');
  const mk = () => ({ id: uid('imp'), arquivo: { nome: 'md.csv', tamanho: MD.length, hash: sha256(MD) }, buf: new TextEncoder().encode(MD).buffer, tipo: 'meudinheiro', linhaCabecalho: det.linha, mapa: det.mapa, registros: normalizar(rows, det.linha, 'meudinheiro', det.mapa).registros });
  const s = mk();
  await P.analisar(s);
  eq(s.resumo.erros, 1, 'linha de erro do Meu Dinheiro'); ok(s.mdAvisoErro, 'aviso de exportação com erro'); eq(s.resumo.criar, 5);
  ok(s.md.categorias['despesa|retirada'].destino === catByCodigo('desp.prolabore.retiradas').id, 'retirada mapeada fora do resultado');
  eq(s.md.categorias['despesa|gastos fixos'].destino, '__nova');
  eq(R.totais(R.entradasCaixa({ filtros: { origem: 'meudinheiro' } })).receitas, 0);
  const imp = await P.confirmar(s);
  const conta = db.all('contas').find(c => c.nome === 'Conta MD Teste (Meu Dinheiro)');
  ok(conta, 'conta criada'); eq(conta.saldoInicial, 100000, 'saldo inicial do arquivo'); eq(conta.dataSaldoInicial, '2026-01-01');
  const tRec = db.all('titulos').find(x => x.idExterno === 'md:90000002');
  eq(tRec.valor, 39000); eq(L.infoTitulo(tRec).status, 'quitado'); eq(L.infoTitulo(tRec).descontos, 4000, 'desconto = previsto − efetivo');
  eq(tRec.documento, 'NF-10'); eq(tRec.obs, 'observação qualquer'); eq(tRec.tags, ['REEMBOLSO']); eq(tRec.mdRepeticao, 'Fixo');
  ok(db.get('pessoas', tRec.pessoaId).documento === '11444777000161', 'contato com CNPJ');
  ok(db.get('projetos', tRec.projetoId)?.nome === 'Projeto MD', 'projeto'); ok(db.get('centros', tRec.centroId)?.nome === 'FULANA RESPONSÁVEL', 'centro');
  eq(L.infoTitulo(db.all('titulos').find(x => x.idExterno === 'md:90000003')).acrescimos, 1250, 'juros = efetivo − previsto');
  ok(L.infoTitulo(db.all('titulos').find(x => x.idExterno === 'md:90000005')).aberto, 'pendente em aberto');
  const trf = db.all('movimentos').filter(m => m.idExterno?.startsWith('md:90000006'));
  eq(trf.length, 2, 'transferência nas duas pontas'); ok(trf.every(m => m.tipo === 'transferencia'));
  eq(L.saldoConta(conta.id, '2026-01-31'), 100000 + 35000 - 26250 - 400000 - 10000, 'saldo da conta');
  const tot = R.totais(R.entradasCaixa({ filtros: { origem: 'meudinheiro' } }));
  eq(tot.receitas, 35000); eq(tot.despesasResultado, 26250, 'retirada fora do resultado'); eq(tot.foraResultadoSaidas, 400000);
  const s2 = mk(); await P.analisar(s2); eq(s2.resumo.criar, 0, 'reimportação não cria'); eq(s2.resumo.jaImportados, 5);
  ok(Object.values(imp.hashes).every(h => h.length === 16), 'impressões dos registros curtas (cabem no banco do Portal)');
  const tAlt = db.all('titulos').find(x => x.idExterno === 'md:90000005');
  await db.commit([{ type: 'put', store: 'titulos', value: { ...tAlt, obs: 'mexido depois' } }], { acao: 'teste' });
  ok(!P.podeDesfazer(imp.id).ok, 'alteração posterior detectada pela impressão curta');
  await db.commit([{ type: 'put', store: 'titulos', value: tAlt }], { acao: 'teste' });
  ok(P.podeDesfazer(imp.id).ok, 'pode desfazer');
  await P.desfazer(imp.id, 'teste');
  ok(!db.all('titulos').some(x => x.idExterno?.startsWith('md:')), 'títulos removidos'); ok(!db.all('contas').some(c => c.nome === 'Conta MD Teste (Meu Dinheiro)'), 'conta removida');
});
await t('Meu Dinheiro + Asaas: nova exportação baixa pendentes pagos depois; Asaas e extrato só entram após a migração', async () => {
  const ctxAnt = { ...db.getContext() };
  const e2 = await criarEmpresa({ nome: 'Empresa MD + Asaas Teste' });
  db.setContext({ empresaId: e2.id, empresasPermitidas: [emp.id, e2.id] });
  try {
    const H = 'Tipo,Status,"Data prevista","Data efetiva","Venc. Fatura","Valor previsto","Valor efetivo",Descrição,Categoria,Subcategoria,Conta,"Conta transferência",Centro,Contato,CPF/CNPJ,"Razão social",Forma,Projeto,"N. Documento",Observações,"Data competência","ID Único",Tags,Cartão,Repetição,"Meta de Economia","Data de criação"';
    const lin = (tipo, status, prev, efet, vp, ve, desc, cat, contato, id) => `${tipo},${status},${prev},${efet},,"${vp}",${ve ? `"${ve}"` : ''},"${desc}",${cat},,"Conta Corrente MD2",,,"${contato}",,,Boleto,"Sem projeto",,,${prev},${id},,,Único,,${prev}`;
    const sessaoMD = (txt, nome) => { const rows = parseCSV(txt, detectarDelimitador(txt)); const det = detectar(rows); return { id: uid('imp'), arquivo: { nome, tamanho: txt.length, hash: sha256(txt) }, buf: new TextEncoder().encode(txt).buffer, tipo: 'meudinheiro', linhaCabecalho: det.linha, mapa: det.mapa, registros: normalizar(rows, det.linha, 'meudinheiro', det.mapa).registros }; };
    const base = [
      lin('Receita', 'Confirmado', '02/03/2026', '02/03/2026', '1.000,00', '1.000,00', 'ALVARÁ PROCESSO X', 'ALVARÁ', 'Cliente Início MD', 91000002),
      lin('Despesa', 'Confirmado', '03/03/2026', '03/03/2026', '-2.500,00', '-2.500,00', 'NOTEBOOK', 'INVESTIMENTO', 'Sem contato', 91000003),
      lin('Receita', 'Pendente', '06/04/2026', '', '450,00', '', 'HONORÁRIOS ABRIL', 'ASSESSORIA', 'Cliente Início MD', 91000005),
    ];
    const s1 = sessaoMD([H, lin('Receita', 'Pendente', '05/03/2026', '', '300,00', '', 'HONORÁRIOS MARÇO', 'ASSESSORIA', 'Cliente Início MD', 91000001), ...base].join('\n') + '\n', 'Meu_Dinheiro_20260310120000.csv');
    await P.analisar(s1);
    eq(s1.md.categorias['receita|alvara'].destino, '__nova', 'alvará em categoria própria'); eq(s1.md.categorias['receita|alvara'].grupo, 'terceiros');
    eq(s1.md.categorias['despesa|investimento'].destino, '__nova'); eq(s1.md.categorias['despesa|investimento'].grupo, 'imobilizado');
    await P.confirmar(s1);
    const catAlv = db.all('categorias').find(c => c.nome === 'ALVARÁ');
    ok(catAlv && catAlv.grupo === 'terceiros' && !catAlv.codigo, 'categoria ALVARÁ própria, fora do resultado');
    const contaMD = db.all('contas').find(c => c.mdNome === 'Conta Corrente MD2');
    ok(contaMD && contaMD.noTotal === false && !L.contasNoTotal().some(c => c.id === contaMD.id), 'conta migrada fora do saldo disponível');
    eq(P.inicioImportacoes().data, '2026-03-11', 'início = dia seguinte à exportação');
    // Mudar a natureza da categoria própria reclassifica todo o histórico dela.
    const mar = { inicio: '2026-03-01', fim: '2026-03-31' };
    eq(R.totais(R.entradasCaixa(mar)).receitasResultado, 0, 'alvará fora do resultado');
    await db.put('categorias', { ...catAlv, grupo: 'receita_operacional' }, { acao: 'teste' });
    eq(R.totais(R.entradasCaixa(mar)).receitasResultado, 100000, 'histórico reclassificado');
    await db.put('categorias', catAlv, { acao: 'teste' });
    // Nova exportação: pendente pago depois no Meu Dinheiro + lançamento novo; conta reaproveitada.
    const nContas = db.all('contas').length;
    const s2 = sessaoMD([H, lin('Receita', 'Confirmado', '05/03/2026', '15/03/2026', '300,00', '300,00', 'HONORÁRIOS MARÇO', 'ASSESSORIA', 'Cliente Início MD', 91000001), ...base,
      lin('Despesa', 'Confirmado', '18/03/2026', '18/03/2026', '-80,00', '-80,00', 'PAPELARIA', 'GASTOS FIXOS', 'Sem contato', 91000006)].join('\n') + '\n', 'Meu_Dinheiro_20260320120000.csv');
    await P.analisar(s2);
    eq(s2.resumo.atualizar, 1, 'pendente pago depois'); eq(s2.resumo.criar, 1, 'lançamento novo'); eq(s2.resumo.jaImportados, 3);
    eq(s2.md.contas['Conta Corrente MD2'].destino, contaMD.id, 'conta reaproveitada');
    await P.confirmar(s2);
    eq(db.all('contas').length, nContas, 'nenhuma conta duplicada');
    const tMar = db.all('titulos').find(x => x.idExterno === 'md:91000001');
    eq(L.infoTitulo(tMar).status, 'quitado'); eq(L.infoTitulo(tMar).ultimoPagamento, '2026-03-15');
    eq(P.inicioImportacoes().data, '2026-03-21', 'início avança com a nova exportação');
    // Cobranças do Asaas: anteriores ignoradas; aberta antiga sem correspondente vai para revisão; paga depois baixa a pendência migrada.
    const contaAsaas2 = db.all('contas').find(c => c.tipo === 'asaas');
    const lc = (id, nome, valor, liq, sit, venc, pg, cred) => [id, '', nome, '', '', '', '', '', 'Boleto Bancário', 'Cobrança Avulsa', venc, venc, pg, valor, '', liq, sit, '000', 'Honorários', '', '', String(id), '01/03/2026', pg, cred, ''];
    const cob = [HDR_COB,
      lc(910000001, 'Outro Cliente Fictício', 700, 698.01, 'Recebida', '10/03/2026', '10/03/2026', '11/03/2026'),
      lc(910000002, 'Outro Cliente Fictício', 900, 898.01, 'Vencida', '12/03/2026', '', ''),
      lc(910000003, 'Cliente Início MD', 450, 448.01, 'Recebida', '06/04/2026', '06/04/2026', '07/04/2026'),
      lc(910000004, 'Outro Cliente Fictício', 1200, 1198.01, 'Recebida', '25/03/2026', '25/03/2026', '26/03/2026'),
    ];
    const sc = await importar(cob, 'asaas_cobrancas', contaAsaas2.id, { categoriaPadraoId: catByCodigo('rec.judiciais').id });
    const reg = (id) => sc.registros.find(r => r.asaasId === String(id));
    eq(reg(910000001)._acao, 'ignorar', 'recebida antes do início'); ok(reg(910000001)._anterior);
    eq(reg(910000002)._acao, 'revisar', 'aberta antiga sem correspondente'); eq(reg(910000002)._aceito, false);
    eq(reg(910000003)._plano.tAcao, 'vincular'); eq(reg(910000003)._plano.titulo.idExterno, 'md:91000005');
    eq(reg(910000004)._acao, 'criar'); eq(sc.resumo.anteriores, 1);
    await P.confirmar(sc);
    const tAbr = db.all('titulos').find(x => x.idExterno === 'md:91000005');
    eq(L.infoTitulo(tAbr).status, 'quitado', 'pendência migrada baixada pelo Asaas'); ok(tAbr.cobrancaId, 'vinculada à cobrança');
    ok(!db.all('titulos').some(x => x.idExterno === 'asaas:910000001' || x.idExterno === 'asaas:910000002'), 'nada anterior ao início entrou');
    eq(db.all('titulos').filter(x => x.natureza === 'receber' && x.pessoaId === tAbr.pessoaId && x.valor === 45000).length, 1, 'sem duplicar a pendência');
    // Extrato: linhas anteriores ignoradas e saldo de abertura calculado no início das importações.
    const ext = [
      ['', '', '', '', 'Período a partir de 01/03/2026 até 31/03/2026', '', '', '', '', '', '', ''], [],
      ['Data', 'Transação', 'Tipo de transação', 'Transação estornada', 'Descrição', 'Valor', 'Saldo', 'Fatura do parcelamento', 'Fatura da cobrança', 'Nota fiscal', 'Wallet', 'Tipo do lançamento'], [],
      ['', '', '', '', 'Saldo Inicial', '', 500, '', '', '', '', ''],
      ['11/03/2026', 2000000001, 'Cobrança recebida', '', 'Cobrança recebida - fatura nr. 910000001 Outro Cliente Fictício', 700, 1200, '', '910000001', '', '', 'Crédito'],
      ['26/03/2026', 2000000002, 'Cobrança recebida', '', 'Cobrança recebida - fatura nr. 910000004 Outro Cliente Fictício', 1200, 2400, '', '910000004', '', '', 'Crédito'],
      [], ['', '', '', '', 'Saldo Final', '', 2400, '', '', '', '', ''],
    ];
    const se = await importar(ext, 'asaas_extrato', contaAsaas2.id);
    const linha = (id) => se.registros.find(l => String(l.idExterno) === String(id));
    eq(linha(2000000001)._acao, 'ignorar', 'linha anterior ignorada'); eq(linha(2000000002)._plano.acao, 'conciliar', 'recebimento posterior concilia');
    eq(se.saldos.inicial, 120000, 'saldo de abertura no início'); eq(se.saldos.dataInicial, '2026-03-21');
    const seTudo = await importar(ext, 'asaas_extrato', contaAsaas2.id, { inicio: null });
    eq(seTudo.resumo.anteriores, 0, 'sem data de início, considera tudo'); eq(seTudo.saldos.inicial, 50000);
  } finally { db.setContext(ctxAnt); }
});

// ============ FUMAÇA: todas as telas renderizam ============
const { gerarDemo } = await import('../../tools/financeiro/js/domain/demo.js');
await t('Banco do Portal: cada importação no seu próprio pacote', async () => {
  const a = pacoteDe('importacoes', { id: 'imp_a1', criadoEm: '2026-12-07T01:00:00Z' }), b = pacoteDe('importacoes', { id: 'imp_b2', criadoEm: '2026-12-07T02:00:00Z' });
  ok(a !== b, 'duas importações do mesmo mês em documentos diferentes'); eq(a, 'importacoes__imp_a1');
  eq(pacoteDe('titulos', { vencimento: '2026-12-10' }), 'titulos__2026-12');
});
await t('Base de demonstração é gerada separada', async () => {
  const d = await gerarDemo();
  db.setContext({ empresaId: d.id, empresasPermitidas: db.all('empresas').map(e => e.id) });
  ok(db.all('titulos').length > 100, 'títulos de demonstração: ' + db.all('titulos').length);
  ok(db.all('titulos').every(x => x.demo), 'somente dados marcados como demonstração nesta empresa');
});
const { ROTAS, MODULOS } = await import('../../tools/financeiro/js/rotas.js');
const { app } = await import('../../tools/financeiro/js/views/common.js');
app.periodo = { inicio: ymStart(M), fim: ymEnd(M), preset: 'mes' };
const host = document.createElement('div');
host.style.width = '1200px';
document.body.appendChild(host);
for (const [rota, [mod, fn, fixos]] of Object.entries(ROTAS)) {
  await t(`Tela renderiza: ${rota}`, async () => {
    const m = await MODULOS[mod]();
    const ctx = { el: host, params: { ...(fixos || {}) }, rota, periodo: app.periodo };
    host.innerHTML = '';
    await m[fn](ctx);
    if (ctx.destroy) ctx.destroy();
    ok(host.innerHTML.length > 100 || location.hash, 'conteúdo vazio');
    document.querySelectorAll('.modal-backdrop, .drawer, .drawer-backdrop').forEach(x => x.remove());
  });
}
host.remove();

const falhas = resultados.filter(r => !r[0]);
document.getElementById('resumo').innerHTML = `<b class="${falhas.length ? 'fail' : 'ok'}">${resultados.length - falhas.length} de ${resultados.length} testes passaram${falhas.length ? ` — ${falhas.length} falha(s)` : ''}</b>`;
document.title = falhas.length ? `FALHOU ${falhas.length}` : 'OK';
document.body.setAttribute('data-fim', '1');
await enviar({ fim: true });
