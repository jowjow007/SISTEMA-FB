// Teste do Worker do Asaas com Firebase e Asaas simulados (nada sai para a internet).
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const alvo = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'tools', 'cobrancas', 'worker.js');
const worker = (await import(pathToFileURL(alvo).href)).default;

const PROJ = 'sistema-fb-4cce5';
const ORIG = 'https://portal.fonsecaebraga.com.br';
let ok = 0, falhas = 0;
function confere(nome, cond, extra) { if (cond) { ok++; console.log('  ok  ' + nome); } else { falhas++; console.log('  FALHOU  ' + nome, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300)); } }

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwkPub = Object.assign(await crypto.subtle.exportKey('jwk', kp.publicKey), { kid: 'k1', alg: 'RS256', use: 'sig' });
const b64u = b => Buffer.from(b).toString('base64url');
async function token(uid, extra) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'k1', typ: 'JWT' }));
  const p = b64u(JSON.stringify(Object.assign({ aud: PROJ, iss: 'https://securetoken.google.com/' + PROJ, sub: uid, iat: now - 10, exp: now + 3600 }, extra || {})));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(h + '.' + p));
  return h + '.' + p + '.' + b64u(sig);
}

const USERS = { admin1: { role: 'admin', acesso: 'ativo' }, equipe1: { role: 'colaborador', acesso: 'ativo' }, adminInativo: { role: 'admin', acesso: 'bloqueado' },
  dono: { role: 'admin', acesso: 'ativo' }, donoBloq: { role: 'admin', acesso: 'bloqueado' }, finGestor: { role: 'membro', acesso: 'ativo' }, finAud: { role: 'membro', acesso: 'ativo' },
  finInativo: { role: 'membro', acesso: 'ativo' }, membroSem: { role: 'membro', acesso: 'ativo' }, clienteFin: { role: 'cliente', acesso: 'ativo' } };
const ACESSO_FIN = { finGestor: { perfil: 'gestor', ativo: true }, finAud: { perfil: 'auditor', ativo: true }, finInativo: { perfil: 'gestor', ativo: false }, clienteFin: { perfil: 'socio', ativo: true } };
// período: 2 com vencimento no período (uma também paga nele), 1 vencida antes e paga no período
const PER_VENC = [
  { id: 'pay_f1', customer: 'cus_A', value: 1500, originalValue: null, netValue: 1497.01, dueDate: '2026-11-05', originalDueDate: '2026-11-05', paymentDate: '2026-11-04', status: 'RECEIVED', billingType: 'PIX', invoiceNumber: '931563829', dateCreated: '2026-10-01', creditDate: '2026-11-04', subscription: 'sub_1', nossoNumero: '' },
  { id: 'pay_f2', customer: 'cus_B', value: 800, dueDate: '2026-11-20', status: 'PENDING', billingType: 'BOLETO', invoiceNumber: '931563830', dateCreated: '2026-10-02', installment: 'ins_9', installmentNumber: 2, externalReference: 'contrato-12' },
];
const PER_PAG = [PER_VENC[0], { id: 'pay_f3', customer: 'cus_A', value: 300, netValue: 299, dueDate: '2026-10-10', paymentDate: '2026-11-02', status: 'CONFIRMED', billingType: 'CREDIT_CARD', invoiceNumber: '931563700', dateCreated: '2026-09-01' }];
// 230 vencidas (3 páginas) + 2 a vencer; 3 clientes, um deles excluído no Asaas
const vencidas = [];
for (let i = 0; i < 230; i++) vencidas.push({ id: 'pay_v' + i, customer: i % 2 ? 'cus_A' : 'cus_B', value: 1100 + i, originalValue: i === 0 ? null : 1000 + i, dueDate: '2026-11-10', originalDueDate: i === 1 ? '2026-10-05' : null, status: 'OVERDUE', billingType: 'BOLETO', invoiceNumber: '000' + i, invoiceUrl: 'https://www.asaas.com/i/' + i, deleted: false });
const aVencer = [{ id: 'pay_p1', customer: 'cus_C', value: 500, dueDate: '2026-12-20', status: 'PENDING', billingType: 'PIX', invoiceUrl: 'https://evil.example/x' }, { id: 'pay_p2', customer: 'cus_A', value: 700, dueDate: '2026-12-25', status: 'PENDING', billingType: 'UNDEFINED', deleted: true }];
const CLIENTES = { cus_A: { name: 'Condomínio Teste A', cpfCnpj: '12.345.678/0001-90', email: 'contato@teste.invalid', mobilePhone: '(34) 99999-0000', phone: '3433330000' }, cus_B: { name: 'Fulano de Tal', cpfCnpj: '12345678901', email: 'nao-e-email', phone: '34 3333-1111' } };

let chamadasAsaas = [], metodoNaoGet = false, modoAsaas = 'normal';
globalThis.fetch = async (url, opts) => {
  url = String(url); opts = opts || {};
  const resp = (obj, st) => new Response(JSON.stringify(obj), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  if (url.includes('googleapis.com/service_accounts')) return resp({ keys: [jwkPub] });
  if (url.includes('firestore.googleapis.com') && url.includes('/financeiroAcesso/')) {
    const a = ACESSO_FIN[decodeURIComponent(url.split('/financeiroAcesso/')[1])];
    return a ? resp({ fields: { perfil: { stringValue: a.perfil }, ativo: { booleanValue: a.ativo } } }) : resp({}, 404);
  }
  if (url.includes('firestore.googleapis.com')) {
    const uid = decodeURIComponent(url.split('/users/')[1]);
    const u = USERS[uid]; if (!u) return resp({}, 404);
    return resp({ fields: { role: { stringValue: u.role }, acesso: { stringValue: u.acesso } } });
  }
  if (url.includes('asaas.com/v3')) {
    chamadasAsaas.push({ url, headers: opts.headers });
    if ((opts.method || 'GET') !== 'GET') metodoNaoGet = true;
    if (modoAsaas === '401') return resp({ errors: [{ code: 'invalid_access_token', description: 'A chave de API fornecida é inválida' }] }, 401);
    if (modoAsaas === '429') return resp({}, 429);
    const u = new URL(url);
    if (u.pathname.endsWith('/finance/balance')) return resp({ balance: 1234.56 });
    if (u.pathname.endsWith('/payments') && u.searchParams.get('dueDate[ge]')) return resp({ hasMore: false, data: PER_VENC });
    if (u.pathname.endsWith('/payments') && u.searchParams.get('paymentDate[ge]')) return resp({ hasMore: false, data: PER_PAG });
    if (u.pathname.endsWith('/payments')) {
      const lista = u.searchParams.get('status') === 'OVERDUE' ? vencidas : aVencer;
      const off = +u.searchParams.get('offset'), lim = +u.searchParams.get('limit');
      return resp({ object: 'list', hasMore: off + lim < lista.length, totalCount: lista.length, limit: lim, offset: off, data: lista.slice(off, off + lim) });
    }
    const m = u.pathname.match(/\/customers\/(.+)$/);
    if (m) return CLIENTES[m[1]] ? resp(Object.assign({ id: m[1] }, CLIENTES[m[1]])) : resp({ errors: [{ description: 'não encontrado' }] }, 404);
  }
  throw new Error('fetch inesperado: ' + url);
};

const ENV_TESTE = { ASAAS_API_KEY: '$aact_hmlg_000abc' };
const ENV_PROD = { ASAAS_API_KEY: '$aact_prod_000abc' };
async function chamar(caminho, env, opts) {
  opts = opts || {};
  const headers = { Origin: opts.origem === undefined ? ORIG : opts.origem };
  if (opts.uid) headers.Authorization = 'Bearer ' + (await token(opts.uid, opts.tokenExtra));
  const r = await worker.fetch(new Request('https://portal-fb-asaas.x.workers.dev' + caminho, { method: opts.metodo || 'GET', headers }), env);
  return { status: r.status, cors: r.headers.get('Access-Control-Allow-Origin'), body: r.status === 204 || opts.metodo === 'OPTIONS' ? null : await r.json() };
}

console.log('Acesso');
let r = await chamar('/status', ENV_TESTE, { origem: 'https://outro.site' , uid: 'admin1'});
confere('origem desconhecida recusada', r.status === 403 && r.cors === 'null', r);
r = await chamar('/status', ENV_TESTE, {});
confere('sem login: 401', r.status === 401, r);
r = await chamar('/status', ENV_TESTE, { uid: 'equipe1' });
confere('equipe (não admin): 403', r.status === 403, r);
r = await chamar('/status', ENV_TESTE, { uid: 'adminInativo' });
confere('admin bloqueado: 403', r.status === 403, r);
r = await chamar('/status', ENV_TESTE, { uid: 'admin1', tokenExtra: { aud: 'outro-projeto' } });
confere('token de outro projeto: 401', r.status === 401, r);
r = await chamar('/status', ENV_TESTE, { uid: 'admin1', tokenExtra: { exp: Math.floor(Date.now() / 1000) - 5 } });
confere('token vencido: 401', r.status === 401, r);
r = await chamar('/status', {}, { uid: 'admin1' });
confere('sem chave configurada: 500 com aviso', r.status === 500 && /ASAAS_API_KEY/.test(r.body.error), r);
r = await chamar('/cobrancas', ENV_TESTE, { uid: 'admin1', metodo: 'POST' });
confere('POST recusado (só consulta)', r.status === 405, r);
r = await chamar('/status', ENV_TESTE, { metodo: 'OPTIONS' });
confere('OPTIONS devolve CORS', r.status === 200 && r.cors === ORIG, r);

console.log('Status e ambiente');
chamadasAsaas = [];
r = await chamar('/status', ENV_TESTE, { uid: 'admin1' });
confere('chave de teste vai ao sandbox', r.body.ambiente === 'teste' && chamadasAsaas[0].url.startsWith('https://api-sandbox.asaas.com/v3/finance/balance'), chamadasAsaas[0]);
confere('saldo lido', r.body.saldo === 1234.56, r.body);
confere('envia access_token e User-Agent', chamadasAsaas[0].headers.access_token === ENV_TESTE.ASAAS_API_KEY && chamadasAsaas[0].headers['User-Agent'], chamadasAsaas[0].headers);
chamadasAsaas = [];
r = await chamar('/status', ENV_PROD, { uid: 'admin1' });
confere('chave de produção vai à produção', r.body.ambiente === 'producao' && chamadasAsaas[0].url.startsWith('https://api.asaas.com/v3/'), chamadasAsaas[0]);
chamadasAsaas = [];
r = await chamar('/status', { ASAAS_API_KEY: 'chave-antiga', ASAAS_AMBIENTE: 'teste' }, { uid: 'admin1' });
confere('chave antiga + ASAAS_AMBIENTE=teste vai ao sandbox', chamadasAsaas[0].url.startsWith('https://api-sandbox.'), chamadasAsaas[0]);

console.log('Cobranças');
chamadasAsaas = [];
r = await chamar('/cobrancas', ENV_TESTE, { uid: 'admin1' });
const L = r.body.cobrancas || [];
confere('231 cobranças (230 vencidas em 3 páginas + 1 a vencer; excluída fora)', r.status === 200 && L.length === 231, { st: r.status, n: L.length, e: r.body.error });
confere('3 páginas de vencidas pedidas', chamadasAsaas.filter(c => c.url.includes('status=OVERDUE')).length === 3);
confere('cada cliente buscado uma vez só', chamadasAsaas.filter(c => c.url.includes('/customers/')).length === 3);
confere('3 clientes contados', r.body.clientes === 3, r.body.clientes);
const v0 = L.find(c => c.id === 'pay_v0'), v1 = L.find(c => c.id === 'pay_v1'), v2 = L.find(c => c.id === 'pay_v2'), p1 = L.find(c => c.id === 'pay_p1');
confere('valor original quando existe; senão o valor', v2.valor === 1002 && v0.valor === 1100, [v0.valor, v2.valor]);
confere('vencimento original quando existe', v1.vencimento === '2026-10-05' && v0.vencimento === '2026-11-10', [v1.vencimento, v0.vencimento]);
confere('nome e CPF/CNPJ só dígitos', v1.nome === 'Condomínio Teste A' && v1.doc === '12345678000190', v1);
confere('situação em português', v0.situacao === 'Vencida' && p1.situacao === 'Aguardando pagamento', [v0.situacao, p1.situacao]);
confere('tipo em português', v0.tipo === 'Boleto Bancário' && p1.tipo === 'Pix');
confere('cliente excluído no Asaas não derruba a busca', p1.nome === 'Cliente cus_C' && p1.doc === '', p1);
confere('link só do domínio do Asaas', v0.link === 'https://www.asaas.com/i/0' && p1.link === '', [v0.link, p1.link]);
confere('nunca usou método diferente de GET', !metodoNaoGet);
confere('ambiente informado', r.body.ambiente === 'teste' && !r.body.truncado);

console.log('Erros do Asaas');
modoAsaas = '401';
r = await chamar('/cobrancas', ENV_TESTE, { uid: 'admin1' });
confere('chave recusada: mensagem clara', r.status === 502 && /recusou a chave/.test(r.body.error), r);
modoAsaas = '429';
r = await chamar('/cobrancas', ENV_TESTE, { uid: 'admin1' });
confere('limite do Asaas: 503 com aviso', r.status === 503 && /esperar/.test(r.body.error), r);
modoAsaas = 'normal';
r = await chamar('/nada', ENV_TESTE, { uid: 'admin1' });
confere('rota desconhecida: 404', r.status === 404);

console.log('Financeiro (cobranças do período, para a importação)');
const DONO_TOK = { email: 'jonathan@fonsecaebraga.com.br' };
const PER = '/financeiro/cobrancas?inicio=2026-11-01&fim=2026-11-30';
r = await chamar(PER, ENV_TESTE, { uid: 'dono', tokenExtra: DONO_TOK });
confere('dono busca as cobranças do período', r.status === 200 && (r.body.linhas || []).length === 3, { st: r.status, e: r.body.error, n: (r.body.linhas || []).length });
const F = r.body.linhas || [];
const f1 = F.find(x => x['Identificador'] === '931563829'), f2 = F.find(x => x['Identificador'] === '931563830'), f3 = F.find(x => x['Identificador'] === '931563700');
confere('sem repetir a que venceu e foi paga no período', F.filter(x => x['Identificador'] === '931563829').length === 1);
confere('cobrança paga no período mas vencida antes entra', !!f3 && f3['Situação'] === 'Confirmada' && f3['Data de Pagamento'] === '02/11/2026', f3);
confere('colunas da planilha (Identificador = número da fatura)', f1 && f1['Número da fatura'] === '931563829' && f1['Nome'] === 'Condomínio Teste A' && f1['CPF ou CNPJ'] === '12345678000190', f1);
confere('datas no formato da planilha', f1['Vencimento'] === '05/11/2026' && f1['Data de criação'] === '01/10/2026' && f1['Data de crédito'] === '04/11/2026', f1);
confere('valores numéricos (bruto e líquido)', f1['Valor'] === 1500 && f1['Valor Líquido'] === 1497.01 && f1['Valor original'] === null, f1);
confere('situação e forma em português', f1['Situação'] === 'Recebida' && f1['Forma de pagamento'] === 'Pix' && f2['Forma de pagamento'] === 'Boleto Bancário');
confere('tipo de cobrança: recorrente / parcelada / avulsa', f1['Tipo de cobrança'] === 'Recorrente' && f2['Tipo de cobrança'] === 'Parcelada' && f3['Tipo de cobrança'] === 'Avulsa');
confere('parcela, parcelamento e referência externa', f2['Número da parcela'] === '2' && f2['Identificador do parcelamento'] === 'ins_9' && f2['Identificador externo'] === 'contrato-12', f2);
confere('filtros de data enviados ao Asaas', chamadasAsaas.some(c => decodeURIComponent(c.url).includes('dueDate[ge]=2026-11-01') && decodeURIComponent(c.url).includes('dueDate[le]=2026-11-30')) && chamadasAsaas.some(c => decodeURIComponent(c.url).includes('paymentDate[ge]=2026-11-01')));
r = await chamar(PER, ENV_TESTE, { uid: 'finGestor' });
confere('gestor liberado no Financeiro busca', r.status === 200 && r.body.linhas.length === 3, r.status);
r = await chamar('/financeiro/status', ENV_TESTE, { uid: 'finGestor' });
confere('gestor liberado vê o ambiente e o saldo', r.status === 200 && r.body.ambiente === 'teste' && r.body.saldo === 1234.56, r.body);
r = await chamar(PER, ENV_TESTE, { uid: 'finAud' });
confere('auditor do Financeiro NÃO busca no Asaas', r.status === 403, r);
r = await chamar(PER, ENV_TESTE, { uid: 'finInativo' });
confere('liberação desativada: 403', r.status === 403, r);
r = await chamar(PER, ENV_TESTE, { uid: 'membroSem' });
confere('equipe sem liberação: 403', r.status === 403, r);
r = await chamar(PER, ENV_TESTE, { uid: 'admin1' });
confere('admin comum sem liberação no Financeiro: 403', r.status === 403, r);
r = await chamar(PER, ENV_TESTE, { uid: 'clienteFin' });
confere('cliente do portal (mesmo com liberação gravada): 403', r.status === 403, r);
r = await chamar(PER, ENV_TESTE, { uid: 'donoBloq', tokenExtra: DONO_TOK });
confere('e-mail do dono com cadastro bloqueado: 403', r.status === 403, r);
r = await chamar(PER, ENV_TESTE, { uid: 'membroSem', tokenExtra: DONO_TOK });
confere('e-mail do dono no token de outra pessoa ativa vale como dono (o e-mail é do Auth)', r.status === 200, r.status);
r = await chamar('/financeiro/cobrancas?inicio=2026-11-31&fim=2026-12-01', ENV_TESTE, { uid: 'dono', tokenExtra: DONO_TOK });
confere('data inexistente recusada', r.status === 400, r);
r = await chamar('/financeiro/cobrancas?inicio=2025-01-01&fim=2026-11-30', ENV_TESTE, { uid: 'dono', tokenExtra: DONO_TOK });
confere('período acima de 12 meses recusado', r.status === 400 && /12 meses/.test(r.body.error), r);
r = await chamar('/financeiro/cobrancas?inicio=2026-11-30&fim=2026-11-01', ENV_TESTE, { uid: 'dono', tokenExtra: DONO_TOK });
confere('fim antes do início recusado', r.status === 400, r);
r = await chamar('/cobrancas', ENV_TESTE, { uid: 'finGestor' });
confere('liberação do Financeiro não abre a rota do admin', r.status === 403, r);
confere('nunca usou método diferente de GET (Financeiro)', !metodoNaoGet);

console.log('Financeiro (inadimplentes)');
chamadasAsaas = [];
r = await chamar('/financeiro/inadimplentes', ENV_TESTE, { uid: 'dono', tokenExtra: DONO_TOK });
const I = r.body.vencidas || [];
confere('dono vê as 230 vencidas (sem as a vencer)', r.status === 200 && I.length === 230 && I.every(x => x.id.startsWith('pay_v')), { st: r.status, n: I.length, e: r.body.error });
confere('só pediu OVERDUE ao Asaas', chamadasAsaas.filter(c => c.url.includes('/payments')).every(c => c.url.includes('status=OVERDUE')));
confere('2 clientes buscados', chamadasAsaas.filter(c => c.url.includes('/customers/')).length === 2 && r.body.clientes === 2, r.body.clientes);
const iA = I.find(x => x.id === 'pay_v1'), iB = I.find(x => x.id === 'pay_v0');
confere('celular tem preferência e vira só dígitos', iA.telefone === '34999990000' && iB.telefone === '3433331111', [iA.telefone, iB.telefone]);
confere('e-mail inválido sai em branco', iA.email === 'contato@teste.invalid' && iB.email === '', [iA.email, iB.email]);
confere('campos da cobrança', iA.fatura === '0001' && iA.forma === 'Boleto Bancário' && iA.tipoCobranca === 'Avulsa' && iA.vencimento === '2026-10-05' && iA.valor === 1001 && iA.link === 'https://www.asaas.com/i/1', iA);
r = await chamar('/financeiro/inadimplentes', ENV_TESTE, { uid: 'finGestor' });
confere('gestor liberado vê os inadimplentes', r.status === 200 && r.body.vencidas.length === 230, r.status);
r = await chamar('/financeiro/inadimplentes', ENV_TESTE, { uid: 'finAud' });
confere('auditor NÃO vê os inadimplentes', r.status === 403, r);
r = await chamar('/financeiro/inadimplentes', ENV_TESTE, { uid: 'membroSem' });
confere('equipe sem liberação: 403', r.status === 403, r);
r = await chamar('/financeiro/inadimplentes', ENV_TESTE, { uid: 'clienteFin' });
confere('cliente do portal: 403', r.status === 403, r);
r = await chamar('/financeiro/inadimplentes', ENV_TESTE, {});
confere('sem login: 401', r.status === 401, r);
r = await chamar('/cobrancas', ENV_TESTE, { uid: 'admin1' });
confere('rota do admin continua sem e-mail/telefone', r.status === 200 && r.body.cobrancas.every(c => !('email' in c) && !('telefone' in c)));
confere('nunca usou método diferente de GET (inadimplentes)', !metodoNaoGet);

console.log('\n' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
