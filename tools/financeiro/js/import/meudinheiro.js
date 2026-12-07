// Migração do Meu Dinheiro (exportação CSV "todos os lançamentos").
//
// Cada linha vira um título (conta a pagar/receber) e, quando confirmada no Meu Dinheiro, um movimento
// pago/recebido na data efetiva pelo valor efetivo (diferença para o previsto = desconto ou juros).
// Contas, categorias, centros, contatos, formas, projetos e tags são mapeados para os cadastros do
// Financeiro FB ou criados. Idempotência: título.idExterno = 'md:<ID Único>'. Numa nova exportação,
// pendentes já migrados que foram pagos depois no Meu Dinheiro recebem a baixa (ação “atualizar”).
// A data da exportação (ou de corte) fica registrada na importação: as importações do Asaas e dos
// bancos passam a considerar só o que vem depois dela (ver pipeline.inicioImportacoes).

import * as db from '../lib/db.js';
import { uid, norm, onlyDigits, validaCPF, validaCNPJ, sha256 } from '../lib/util.js';
import { nowISO, today, isValidISO } from '../lib/dates.js';
import { sum } from '../lib/money.js';
import { matchPessoa, nomeChave } from '../domain/cadastros.js';
import { catByCodigo, GRUPOS } from '../domain/seed.js';
import { idx, infoTitulo } from '../domain/ledger.js';

const tick = () => new Promise(r => setTimeout(r, 0));
const TIPOS_OK = { receita: 'receber', despesa: 'pagar' };

// Correspondências sugeridas (chave: tipo|categoria normalizada) → código de categoria do Financeiro FB.
const SUGESTAO = {
  'receita|assessoria': 'rec.assessoria', 'receita|avulso judicial': 'rec.judiciais', 'receita|avulso extrajudicial': 'rec.extrajudiciais',
  'receita|consultas': 'rec.consultoria', 'receita|consultoria': 'rec.consultoria', 'receita|paralegal': 'rec.paralegal',
  'receita|multas e juros': 'rec.fin.juros', 'receita|reembolso': 'rec.reembolso',
  'receita|aporte de socios': 'rec.aporte', 'receita|emprestimo': 'rec.emprestimo', 'receita|exito': 'rec.exito', 'receita|sucumbencia': 'rec.sucumbencia',
  'despesa|taxas e despesas bancarias': 'desp.tarifas', 'despesa|retirada': 'desp.prolabore.retiradas', 'despesa|pessoal (remuneracoes)': 'desp.pessoal',
  'despesa|deslocamentos': 'desp.deslocamentos', 'despesa|viagens': 'desp.viagens',
  'despesa|marketing': 'desp.marketing', 'despesa|tecnologia e software': 'desp.tecnologia', 'despesa|impostos e tributos': 'desp.tributos',
  'despesa|consumo interno': 'desp.consumo', 'despesa|manutencao de maquinas e equipamentos': 'desp.manutencao', 'despesa|manutencao predial': 'desp.manutencao',
  'despesa|parceria/repasse': 'desp.repasses', 'despesa|gastos processuais (adm e jurid.)': 'desp.custas', 'despesa|despesas': 'desp.outras',
  'despesa|desenvolvimento pessoal/profissional': 'desp.pessoal.treinamento',
};
// Classificação discutível: viram categorias próprias (mesmo nome do Meu Dinheiro) com esta natureza, para
// que uma mudança de natureza depois reclassifique só esse histórico, sem afetar as categorias padrão.
const PROPRIA = {
  'receita|alvara': 'terceiros', 'despesa|alvara - pagamento ao cliente': 'terceiros', 'despesa|acordo - pagamento ao cliente': 'terceiros',
  'despesa|investimento': 'imobilizado',
};
// Categorias sem equivalente: criadas com o mesmo nome e esta natureza sugerida.
const NOVA_NATUREZA = {
  'despesa|gastos fixos': 'despesa_operacional', 'despesa|reforma - novo escritorio': 'imobilizado', 'despesa|eventos e network': 'despesa_operacional',
  'despesa|paralegal': 'custo_direto', 'despesa|erros internos': 'despesa_operacional', 'despesa|nacionalizacao': 'despesa_operacional',
};
// Pontos que exigem decisão do responsável financeiro.
const ATENCAO = {
  'receita|alvara': 'Alvarás costumam ser dinheiro do cliente (valores de terceiros) com os honorários retidos dentro. Sugerido “Valores de terceiros” (fora do resultado). Se forem honorários, mude depois a natureza da categoria: todo o histórico acompanha.',
  'despesa|alvara - pagamento ao cliente': 'Repasse ao cliente de valores levantados: valores de terceiros (fora do resultado).',
  'despesa|acordo - pagamento ao cliente': 'Repasse ao cliente de acordo recebido: valores de terceiros (fora do resultado).',
  'despesa|investimento': 'Compras de móveis e equipamentos: sugerido imobilizado (fora das despesas operacionais do DRE).',
  'despesa|reforma - novo escritorio': 'Reforma é benfeitoria (imobilizado). Contém também parcelas de empréstimo — confira.',
  'despesa|retirada': 'Retirada de sócio não é despesa operacional (fora do resultado).',
};
const chaveCat = (tipo, cat, sub = '') => `${norm(tipo)}|${norm(cat)}${sub ? '|' + norm(sub) : ''}`;

/** Data da exportação pelo nome do arquivo (“Meu_Dinheiro_20260115093000.csv”); sem ela, a data da importação. */
function dataExportacao(s) {
  const m = String(s.arquivo?.nome || '').match(/(20\d{2})(\d{2})(\d{2})\d{6}/);
  const d = m ? `${m[1]}-${m[2]}-${m[3]}` : null;
  return d && isValidISO(d) ? d : (s.criadoEm || nowISO()).slice(0, 10);
}
/** Conta do Financeiro FB criada por uma migração anterior para esta conta do Meu Dinheiro. */
function contaJaMigrada(contas, nome) {
  return contas.find(c => c.mdNome === nome) || contas.find(c => norm(c.nome) === norm(nome) || norm(c.nome) === norm(`${nome} (Meu Dinheiro)`));
}

/** Conta quantas linhas parecem tarifas do Asaas — indício de que a conta do Meu Dinheiro é a conta Asaas. */
function pareceAsaas(regs) { return regs.filter(r => /taxa (de boleto|do pix|de mensageria|de emiss)/i.test(r.descricao || '')).length; }

/** Sugestões iniciais de mapeamento (podem ser alteradas na etapa “Cadastros”). */
export function prepararMeuDinheiro(s) {
  if (s.md) return s.md;
  const regs = s.registros.filter(r => !r._erros.length);
  const md = { contas: {}, categorias: {}, centros: {}, centroModo: 'centro', corte: null, pendentes: true, contatos: {}, formas: {}, projetos: {}, dataExportacao: dataExportacao(s) };
  const contasSis = db.all('contas');
  for (const nome of [...new Set(regs.flatMap(r => [r.conta, r.contaTransferencia]).filter(Boolean))]) {
    const ex = contaJaMigrada(contasSis, nome);
    const daConta = regs.filter(r => r.conta === nome);
    md.contas[nome] = { destino: ex ? ex.id : '__nova', novoId: uid('cta'), nome: `${nome} (Meu Dinheiro)`, tipo: /caixa/i.test(nome) ? 'caixa' : 'corrente', qtd: daConta.length, tarifasAsaas: pareceAsaas(daConta) };
  }
  const catsSis = db.all('categorias');
  for (const r of regs) {
    if (!TIPOS_OK[norm(r.tipo)]) continue;
    const k = chaveCat(r.tipo, r.categoria || '(sem categoria)', r.subcategoria);
    if (!md.categorias[k]) {
      const tipo = norm(r.tipo);
      const base = chaveCat(r.tipo, r.categoria || '');
      const porNome = catsSis.find(c => c.tipo === tipo && norm(c.nome) === norm(r.subcategoria || r.categoria));
      const propria = !r.subcategoria && PROPRIA[base];
      const sug = !r.subcategoria && !propria && SUGESTAO[base] ? catByCodigo(SUGESTAO[base]) : null;
      const destino = porNome?.id || sug?.id || (r.categoria ? '__nova' : catByCodigo(tipo === 'receita' ? 'rec.aclassificar' : 'desp.aclassificar')?.id);
      md.categorias[k] = {
        tipo, categoria: r.categoria || '', subcategoria: r.subcategoria || '', destino, novoId: uid('cat'),
        nome: r.subcategoria || r.categoria, grupo: propria || NOVA_NATUREZA[base] || (tipo === 'receita' ? 'receita_operacional' : 'despesa_operacional'),
        atencao: ATENCAO[base] || '', qtd: 0, total: 0,
      };
    }
    md.categorias[k].qtd++;
    md.categorias[k].total += Math.abs(r.valorEfetivo ?? r.valorPrevisto ?? 0);
  }
  const centrosSis = db.all('centros');
  for (const nome of [...new Set(regs.map(r => r.centro).filter(Boolean))]) {
    const ex = centrosSis.find(c => norm(c.nome) === norm(nome));
    md.centros[nome] = { destino: ex ? ex.id : '__novo', novoId: uid('cen'), qtd: regs.filter(r => r.centro === nome).length };
  }
  // Contatos: CPF/CNPJ igual ou nome idêntico → vincula; nome parecido → pede confirmação (padrão: criar novo).
  const pessoas = db.all('pessoas');
  for (const r of regs) {
    if (!r.contato || norm(r.contato) === 'sem contato') continue;
    const k = r.documento || nomeChave(r.contato);
    if (md.contatos[k]) { md.contatos[k].qtd++; if (r.tipo === 'Receita') md.contatos[k].receitas++; else md.contatos[k].despesas++; continue; }
    const m = matchPessoa({ documento: r.documento, nome: r.contato }, pessoas);
    md.contatos[k] = {
      nome: r.contato, documento: r.documento || '', razaoSocial: r.razaoSocial || '', qtd: 1, receitas: r.tipo === 'Receita' ? 1 : 0, despesas: r.tipo === 'Receita' ? 0 : 1,
      destino: m.pessoa && m.confianca === 'alta' ? m.pessoa.id : '__nova', sugestaoId: m.pessoa && m.confianca === 'media' ? m.pessoa.id : null, motivo: m.motivo || '', novoId: uid('pes'),
    };
  }
  const formasSis = db.all('formas');
  const alvoForma = (n) => n.includes('pix') ? 'pix' : n.includes('boleto') ? 'boleto' : n.includes('debito automatico') ? 'debito automatico' : n.includes('credito do escritorio') ? '__x' : n.includes('cartao de credito') ? 'cartao de credito' : n.includes('cartao de debito') ? 'cartao de debito' : n.includes('dinheiro') ? 'dinheiro' : n.includes('ted') || n.includes('doc') ? 'transferencia' : n.includes('cheque') ? 'cheque' : n;
  for (const nome of [...new Set(regs.map(r => r.forma).filter(Boolean))]) {
    const n = norm(nome);
    if (/^sem forma/.test(n)) continue;
    const ex = formasSis.find(f => norm(f.nome) === n || norm(f.nome).includes(alvoForma(n)));
    md.formas[nome] = { destino: ex ? ex.id : '__nova', novoId: uid('fp') };
  }
  const projSis = db.all('projetos');
  for (const nome of [...new Set(regs.map(r => r.projeto).filter(Boolean))]) {
    if (/^sem projeto/.test(norm(nome))) continue;
    const ex = projSis.find(p => norm(p.nome) === norm(nome));
    md.projetos[nome] = { destino: ex ? ex.id : '__novo', novoId: uid('prj') };
  }
  // Sobreposição com importações já feitas (Asaas/extratos): risco de contar duas vezes.
  const datas = regs.map(r => r.dataEfetiva || r.dataPrevista).filter(Boolean).sort();
  const outros = db.all('titulos').filter(t => ['asaas', 'importacao', 'conciliacao'].includes(t.origem));
  const sobrep = outros.filter(t => datas.length && t.competencia >= datas[0] && t.competencia <= datas[datas.length - 1]);
  md.sobreposicao = sobrep.length ? { qtd: sobrep.length, desde: sobrep.map(t => t.competencia).sort()[0] } : null;
  md.periodo = datas.length ? { inicio: datas[0], fim: datas[datas.length - 1] } : null;
  s.md = md;
  return md;
}

/** Analisa as linhas com o mapeamento atual (rápido; refeito a cada mudança de mapeamento). */
export async function analisarMeuDinheiro(s, onProgress = () => {}) {
  const md = prepararMeuDinheiro(s);
  if (s.mdOpcoes) Object.assign(md, s.mdOpcoes);
  const existentes = new Map(db.all('titulos').filter(t => t.idExterno?.startsWith('md:')).map(t => [t.idExterno, t]));
  db.all('movimentos').filter(m => m.tipo === 'transferencia' && m.idExterno?.startsWith('md:')).forEach(m => existentes.set(m.idExterno, null));
  const vistos = new Set();
  let n = 0;
  s.mdAvisoErro = s.registros.some(r => /^\{.*"?type"?/.test(String(r.tipo || '')) || /erro inesperado/i.test(JSON.stringify(r._raw || {})));
  for (const r of s.registros) {
    if (++n % 1000 === 0) { onProgress(n / s.registros.length); await tick(); }
    r._data = r.dataEfetiva || r.dataPrevista;
    r._descricao = r.descricao || r.categoria || r.tipo;
    const t = norm(r.tipo);
    r._valor = r.valorEfetivo ?? r.valorPrevisto;
    if (!['receita', 'despesa', 'transferencia', 'saldo inicial'].includes(t)) { r._acao = 'erro'; r._motivo = /^\{/.test(String(r.tipo)) ? 'Linha com mensagem de erro do Meu Dinheiro (não é um lançamento)' : `Tipo não reconhecido: “${r.tipo}”`; r._aceito = false; continue; }
    if (r._erros.length) { r._acao = 'erro'; r._motivo = r._erros.join('; '); r._aceito = false; continue; }
    if (t === 'saldo inicial') { r._acao = 'ignorar'; r._motivo = `Saldo inicial de ${r.conta}: usado na criação da conta`; r._saldoInicial = true; continue; }
    const key = `md:${r.idUnico || sha256(JSON.stringify(r._raw)).slice(0, 20)}`;
    r._key = key;
    if (vistos.has(key)) { r._acao = 'ignorar'; r._motivo = 'Duplicado no próprio arquivo'; continue; }
    vistos.add(key);
    const pendente = norm(r.status) === 'pendente' || !r.dataEfetiva;
    if (existentes.has(key)) {
      // Pendente já migrado e pago depois no Meu Dinheiro: registra só o pagamento.
      const tEx = existentes.get(key);
      const info = tEx && TIPOS_OK[t] && !pendente && tEx.status !== 'cancelado' ? infoTitulo(tEx) : null;
      if (info && info.pago === 0 && info.saldo > 0 && r.valorEfetivo !== null && r.valorEfetivo !== undefined) {
        r._plano = { tipo: t, pendente: false, previsto: tEx.valor, efetivo: Math.abs(r.valorEfetivo), cat: null, tituloId: tEx.id };
        r._acao = 'atualizar'; r._aceito = true;
        r._motivo = `Já migrado em aberto; ${t === 'receita' ? 'recebido' : 'pago'} em ${r.dataEfetiva.split('-').reverse().join('/')} — registra o ${t === 'receita' ? 'recebimento' : 'pagamento'}`;
        r._valor = t === 'receita' ? Math.abs(r._valor) : -Math.abs(r._valor);
        continue;
      }
      r._acao = 'ignorar'; r._motivo = 'Já importado anteriormente'; r._jaImportada = true; continue;
    }
    if (md.corte && r._data > md.corte) { r._acao = 'ignorar'; r._motivo = `Posterior à data de corte (${md.corte.split('-').reverse().join('/')})`; continue; }
    if (pendente && !md.pendentes) { r._acao = 'ignorar'; r._motivo = 'Pendente (opção de importar pendentes desmarcada)'; continue; }
    if (t === 'transferencia' || r.contaTransferencia) {
      if (!r.contaTransferencia || !r.conta) { r._acao = 'erro'; r._motivo = 'Transferência sem conta de origem/destino'; continue; }
      r._plano = { tipo: 'transferencia', pendente };
      r._acao = 'criar'; r._aceito = true; r._motivo = `Transferência ${r.conta} → ${r.contaTransferencia}`;
      continue;
    }
    const cat = md.categorias[chaveCat(r.tipo, r.categoria || '(sem categoria)', r.subcategoria)];
    const previsto = Math.abs(r.valorPrevisto || 0), efetivo = r.valorEfetivo === null || r.valorEfetivo === undefined ? null : Math.abs(r.valorEfetivo);
    if (!previsto && !efetivo) { r._acao = 'erro'; r._motivo = 'Valor zero'; continue; }
    r._plano = { tipo: t, pendente, previsto: previsto || efetivo, efetivo: pendente ? null : (efetivo ?? previsto), cat };
    r._acao = 'criar'; r._aceito = true;
    const dif = !pendente && efetivo !== null && efetivo !== previsto ? (efetivo < previsto ? ` · desconto de ${((previsto - efetivo) / 100).toFixed(2).replace('.', ',')}` : ` · juros/multa de ${((efetivo - previsto) / 100).toFixed(2).replace('.', ',')}`) : '';
    r._motivo = `${pendente ? 'Em aberto' : (t === 'receita' ? 'Recebido' : 'Pago') + ' em ' + r.dataEfetiva.split('-').reverse().join('/')}${dif} · ${cat?.destino === '__nova' ? 'nova categoria ' + cat.nome : 'categoria mapeada'}`;
    if (r._valor !== null && r._valor !== undefined) r._valor = t === 'receita' ? Math.abs(r._valor) : -Math.abs(r._valor);
  }
}

/**
 * Monta as gravações da migração (chamado por pipeline.confirmar dentro da mesma transação).
 * @param {{put:Function, atual:Function, empresaId:string, impId:string, u:object}} c
 */
export function opsMeuDinheiro(s, c) {
  const { put, empresaId, impId, u } = c;
  const md = s.md;
  const agora = nowISO();
  const regs = s.registros.filter(r => r._aceito && (r._acao === 'criar' || r._acao === 'atualizar'));
  const usados = (campo) => new Set(regs.flatMap(r => [r[campo], campo === 'conta' ? r.contaTransferencia : null]).filter(Boolean));
  // ---- Contas ----
  const contaId = {};
  const contasUsadas = usados('conta');
  const saldosIni = s.registros.filter(r => r._saldoInicial);
  for (const [nome, m] of Object.entries(md.contas)) {
    if (m.destino !== '__nova') { contaId[nome] = m.destino; continue; }
    if (!contasUsadas.has(nome)) continue;
    const datas = regs.filter(r => r.conta === nome || r.contaTransferencia === nome).map(r => r.dataEfetiva || r.dataPrevista).filter(Boolean).sort();
    const si = saldosIni.filter(r => r.conta === nome);
    const dataSI = [...si.map(r => r.dataPrevista), datas[0] || today()].filter(Boolean).sort()[0];
    // Fora do saldo disponível: sem as transferências entre contas, o saldo do Meu Dinheiro por conta não é real.
    put('contas', { id: m.novoId, empresaId, nome: m.nome, mdNome: nome, instituicao: 'Migrado do Meu Dinheiro', tipo: m.tipo, saldoInicial: sum(si.map(r => r.valorPrevisto || 0)), dataSaldoInicial: dataSI, ativa: true, noTotal: false, cor: '#6B7280', origem: 'meudinheiro', importacaoId: impId, criadoEm: agora });
    contaId[nome] = m.novoId;
  }
  // ---- Categorias (com hierarquia, quando houver subcategoria) ----
  const paisCriados = {};
  const catId = {};
  let ordem = 1000;
  for (const [k, m] of Object.entries(md.categorias)) {
    if (m.destino !== '__nova') { catId[k] = m.destino; continue; }
    if (!regs.some(r => chaveCat(r.tipo, r.categoria || '(sem categoria)', r.subcategoria) === k)) continue;
    let paiId = null;
    if (m.subcategoria) {
      const kp = `${m.tipo}|${norm(m.categoria)}`;
      const paiMap = md.categorias[kp];
      if (paiMap && paiMap.destino !== '__nova') paiId = paiMap.destino;
      else if (paisCriados[kp]) paiId = paisCriados[kp];
      else { paiId = paiMap?.novoId || uid('cat'); paisCriados[kp] = paiId; put('categorias', { id: paiId, empresaId, nome: m.categoria, tipo: m.tipo, paiId: null, grupo: m.grupo, ativa: true, ordem: ordem++, codigo: null, origem: 'meudinheiro' }); }
    }
    put('categorias', { id: m.novoId, empresaId, nome: m.nome, tipo: m.tipo, paiId, grupo: m.grupo, ativa: true, ordem: ordem++, codigo: null, origem: 'meudinheiro' });
    catId[k] = m.novoId;
  }
  // ---- Centros / profissionais ----
  const centroId = {}, profId = {};
  for (const [nome, m] of Object.entries(md.centros)) {
    if (md.centroModo === 'ignorar' || !regs.some(r => r.centro === nome)) continue;
    if (md.centroModo === 'profissional') {
      const ex = db.all('pessoas').find(p => norm(p.nome) === norm(nome));
      if (ex) { profId[nome] = ex.id; continue; }
      put('pessoas', { id: m.novoId.replace('cen', 'pes'), empresaId, nome, papeis: ['advogado', 'colaborador'], documento: '', tipoPessoa: 'PF', situacao: 'ativo', origem: 'meudinheiro', importacaoId: impId, criadoEm: agora });
      profId[nome] = m.novoId.replace('cen', 'pes');
    } else if (m.destino !== '__novo') centroId[nome] = m.destino;
    else { put('centros', { id: m.novoId, empresaId, nome, tipo: 'ambos', ativo: true, ordem: 100, origem: 'meudinheiro', criadoEm: agora }); centroId[nome] = m.novoId; }
  }
  // ---- Formas, projetos e tags ----
  const formaId = {};
  for (const [nome, m] of Object.entries(md.formas)) {
    if (m.destino !== '__nova') { formaId[nome] = m.destino; continue; }
    if (!regs.some(r => r.forma === nome)) continue;
    put('formas', { id: m.novoId, empresaId, nome, ativo: true, ordem: 50, origem: 'meudinheiro', criadoEm: agora });
    formaId[nome] = m.novoId;
  }
  const projetoId = {};
  for (const [nome, m] of Object.entries(md.projetos)) {
    if (m.destino !== '__novo') { projetoId[nome] = m.destino; continue; }
    if (!regs.some(r => r.projeto === nome)) continue;
    put('projetos', { id: m.novoId, empresaId, nome, ativo: true, origem: 'meudinheiro', criadoEm: agora });
    projetoId[nome] = m.novoId;
  }
  const tagsExist = new Set(db.all('tags').map(t => norm(t.nome)));
  for (const nome of [...new Set(regs.flatMap(r => (r.tags || '').split(/[,;]/).map(x => x.trim())).filter(Boolean))]) {
    if (tagsExist.has(norm(nome))) continue;
    put('tags', { id: uid('tag'), empresaId, nome, ativo: true, origem: 'meudinheiro', criadoEm: agora });
  }
  // ---- Contatos ----
  const pessoaId = {};
  for (const [k, m] of Object.entries(md.contatos)) {
    if (m.destino !== '__nova') { pessoaId[k] = m.destino; continue; }
    if (!regs.some(r => (r.documento || nomeChave(r.contato || '')) === k)) continue;
    const doc = onlyDigits(m.documento);
    const docOk = doc.length === 11 ? validaCPF(doc) : doc.length === 14 ? validaCNPJ(doc) : false;
    const papeis = [...(m.receitas ? ['cliente'] : []), ...(m.despesas ? ['fornecedor'] : [])];
    put('pessoas', {
      id: m.novoId, empresaId, nome: m.nome, documento: docOk ? doc : '', tipoPessoa: doc.length === 14 ? 'PJ' : doc.length === 11 ? 'PF' : '',
      papeis: papeis.length ? papeis : ['cliente'], apelidos: m.razaoSocial && norm(m.razaoSocial) !== norm(m.nome) ? [m.razaoSocial] : [], razaoSocial: m.razaoSocial || '',
      situacao: 'ativo', obs: doc && !docOk ? `CPF/CNPJ inválido no arquivo de origem: ${m.documento}` : '', origem: 'meudinheiro', importacaoId: impId, criadoEm: agora, atualizadoEm: agora,
    });
    pessoaId[k] = m.novoId;
  }
  // ---- Lançamentos ----
  const catJurosRec = catByCodigo('rec.fin.juros')?.id, catJurosDesp = catByCodigo('desp.tarifas.juros')?.id;
  const baixa = (tit, r, p, conta) => {
    const s1 = tit.natureza === 'receber' ? 1 : -1;
    const acres = Math.max(0, p.efetivo - p.previsto);
    const principal = p.efetivo - acres;
    const desconto = Math.max(0, p.previsto - principal);
    const base = tit.rateio?.[0] || { categoriaId: tit.categoriaId, centroId: tit.centroId, projetoId: tit.projetoId };
    const rat = principal > 0 ? [{ ...base, valor: principal }] : [];
    if (acres > 0) rat.push({ categoriaId: tit.natureza === 'receber' ? catJurosRec : catJurosDesp, centroId: base.centroId || null, projetoId: null, valor: acres, acrescimo: true });
    put('movimentos', {
      id: uid('mov'), empresaId, contaId: conta, data: r.dataEfetiva, tipo: 'baixa', tituloId: tit.id,
      valor: s1 * p.efetivo, principal: s1 * principal, acrescimo: s1 * acres, desconto: s1 * desconto,
      rateio: rat, descricao: tit.descricao, pessoaId: tit.pessoaId, formaId: tit.formaId, refExterna: null, idExterno: r._key,
      origem: 'meudinheiro', importacaoId: impId, conciliacaoId: null, conciliadoNaOrigem: norm(r.status) === 'conciliado' || undefined, obs: '',
      criadoPor: u?.id || null, criadoEm: agora,
    });
  };
  for (const r of regs) {
    const p = r._plano;
    const conta = contaId[r.conta];
    if (r._acao === 'atualizar') {
      const tit = c.atual('titulos', p.tituloId);
      if (tit) baixa(tit, r, p, conta || tit.contaPrevistaId);
      continue;
    }
    if (p.tipo === 'transferencia') {
      const destino = contaId[r.contaTransferencia];
      const valor = Math.abs(r.valorEfetivo ?? r.valorPrevisto);
      const tid = uid('trf');
      const base = { empresaId, data: r.dataEfetiva || r.dataPrevista, tipo: 'transferencia', transferenciaId: tid, descricao: r.descricao || 'Transferência', rateio: [], principal: 0, acrescimo: 0, desconto: 0, origem: 'meudinheiro', importacaoId: impId, idExterno: r._key, criadoPor: u?.id || null, criadoEm: agora };
      put('movimentos', { ...base, id: uid('mov'), contaId: conta, contraContaId: destino, valor: -valor });
      put('movimentos', { ...base, id: uid('mov'), contaId: destino, contraContaId: conta, valor, idExterno: r._key + ':destino' });
      continue;
    }
    const natureza = TIPOS_OK[p.tipo];
    const cat = catId[chaveCat(r.tipo, r.categoria || '(sem categoria)', r.subcategoria)];
    const pk = r.contato && norm(r.contato) !== 'sem contato' ? (r.documento || nomeChave(r.contato)) : null;
    const tags = (r.tags || '').split(/[,;]/).map(x => x.trim()).filter(Boolean);
    const rateio = [{ categoriaId: cat, centroId: centroId[r.centro] || null, projetoId: projetoId[r.projeto] || null, valor: p.previsto }];
    const tit = {
      id: uid('tit'), empresaId, natureza, subtipo: null, descricao: (r.descricao || r.categoria || 'Lançamento').trim(), valor: p.previsto,
      vencimento: r.dataPrevista, competencia: r.dataCompetencia || r.dataPrevista, emissao: null,
      pessoaId: pk ? pessoaId[pk] || null : null, contaPrevistaId: conta, formaId: formaId[r.forma] || null,
      rateio, categoriaId: cat, centroId: rateio[0].centroId, contratoId: null, projetoId: rateio[0].projetoId, profissionalId: profId[r.centro] || null,
      documento: r.numeroDocumento || null, idExterno: r._key, cobrancaId: null, obs: r.observacoes || '', tags, status: 'pendente',
      recorrenciaId: null, recorrenciaSeq: null, parcelamentoId: null, parcela: null, totalParcelas: null,
      mdRepeticao: r.repeticao || null, mdStatus: r.status || null, criadoEmOrigem: r.dataCriacao || null,
      origem: 'meudinheiro', importacaoId: impId, criadoPor: u?.id || null, criadoPorNome: u?.nome || null, criadoEm: agora,
    };
    put('titulos', tit);
    if (!p.pendente) baixa(tit, r, p, conta);
  }
}

/** Até quando o Meu Dinheiro é a fonte dos dados desta migração (data de corte ou da exportação). */
export function cobreAte(s) { return s.md?.corte || s.md?.dataExportacao || null; }

/** Resumo para a etapa de confirmação: saldos finais das contas após a migração. */
export function previaSaldos(s) {
  const out = [];
  for (const [nome, m] of Object.entries(s.md?.contas || {})) {
    const regs = s.registros.filter(r => r._aceito && (r._acao === 'criar' || r._acao === 'atualizar') && !r._plano?.pendente && (r.conta === nome || r.contaTransferencia === nome));
    let saldo = 0;
    for (const r of regs) {
      const v = r._plano.tipo === 'transferencia' ? Math.abs(r.valorEfetivo ?? r.valorPrevisto) * (r.conta === nome ? -1 : 1) : (r._plano.tipo === 'receita' ? 1 : -1) * r._plano.efetivo;
      saldo += v;
    }
    out.push({ nome, destino: m.destino, saldoMovimentado: saldo, linhas: regs.length });
  }
  return out;
}
export { GRUPOS, idx };
