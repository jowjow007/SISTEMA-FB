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

const USERS = { admin1: { role: 'admin', acesso: 'ativo' }, equipe1: { role: 'colaborador', acesso: 'ativo' }, adminInativo: { role: 'admin', acesso: 'bloqueado' } };
// 230 vencidas (3 páginas) + 2 a vencer; 3 clientes, um deles excluído no Asaas
const vencidas = [];
for (let i = 0; i < 230; i++) vencidas.push({ id: 'pay_v' + i, customer: i % 2 ? 'cus_A' : 'cus_B', value: 1100 + i, originalValue: i === 0 ? null : 1000 + i, dueDate: '2026-11-10', originalDueDate: i === 1 ? '2026-10-05' : null, status: 'OVERDUE', billingType: 'BOLETO', invoiceNumber: '000' + i, invoiceUrl: 'https://www.asaas.com/i/' + i, deleted: false });
const aVencer = [{ id: 'pay_p1', customer: 'cus_C', value: 500, dueDate: '2026-12-20', status: 'PENDING', billingType: 'PIX', invoiceUrl: 'https://evil.example/x' }, { id: 'pay_p2', customer: 'cus_A', value: 700, dueDate: '2026-12-25', status: 'PENDING', billingType: 'UNDEFINED', deleted: true }];
const CLIENTES = { cus_A: { name: 'Condomínio Teste A', cpfCnpj: '12.345.678/0001-90' }, cus_B: { name: 'Fulano de Tal', cpfCnpj: '12345678901' } };

let chamadasAsaas = [], metodoNaoGet = false, modoAsaas = 'normal';
globalThis.fetch = async (url, opts) => {
  url = String(url); opts = opts || {};
  const resp = (obj, st) => new Response(JSON.stringify(obj), { status: st || 200, headers: { 'Content-Type': 'application/json' } });
  if (url.includes('googleapis.com/service_accounts')) return resp({ keys: [jwkPub] });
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

console.log('\n' + ok + ' ok, ' + falhas + ' falha(s)');
process.exit(falhas ? 1 : 0);
