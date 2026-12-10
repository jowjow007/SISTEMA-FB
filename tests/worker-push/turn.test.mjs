// Rota /turn do Worker portal-fb-push (v367): credenciais do TURN da Cloudflare para as ligações de voz.
// Rede simulada (chaves do Google, Firestore e API da Cloudflare); chaves geradas na hora. Dados fictícios.
//   node worker-push/turn.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const pasta = mkdtempSync(join(tmpdir(), 'turn-'));
const arq = join(pasta, 'worker.mjs');
writeFileSync(arq, readFileSync(join(AQUI, '..', '..', 'scripts', 'push-worker', 'worker.js'), 'utf8'));
const worker = (await import(pathToFileURL(arq).href)).default;

const PROJ = 'sistema-fb-4cce5', ORIGEM = 'https://portal.fonsecaebraga.com.br';
const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = Object.assign(await crypto.subtle.exportKey('jwk', publicKey), { kid: 'k1', alg: 'RS256' });
const b64 = (b) => Buffer.from(b).toString('base64url');
async function token(uid, extra = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const cab = b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }));
  const corpo = b64(JSON.stringify(Object.assign({ aud: PROJ, iss: 'https://securetoken.google.com/' + PROJ, sub: uid, iat: agora - 5, exp: agora + 3600 }, extra)));
  const ass = await crypto.subtle.sign({ name: 'RSASSA-PKCS1-v1_5' }, privateKey, new TextEncoder().encode(cab + '.' + corpo));
  return cab + '.' + corpo + '.' + b64(new Uint8Array(ass));
}
const usuarios = { 'u-ativo': { acesso: 'ativo', role: 'membro' }, 'u-cliente': { acesso: 'ativo', role: 'cliente' }, 'u-pend': { acesso: 'pendente', role: 'membro' } };
let pedidosCF = [];
globalThis.fetch = async (url, op = {}) => {
  url = String(url);
  if (url.includes('service_accounts/v1/jwk')) return new Response(JSON.stringify({ keys: [jwk] }));
  const m = url.match(/documents\/users\/([^?]+)/);
  if (m) {
    const u = usuarios[decodeURIComponent(m[1])];
    if (!u) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify({ fields: { acesso: { stringValue: u.acesso }, role: { stringValue: u.role } } }));
  }
  if (url.startsWith('https://rtc.live.cloudflare.com/')) {
    pedidosCF.push({ url, auth: op.headers.Authorization, body: JSON.parse(op.body) });
    return new Response(JSON.stringify({ iceServers: [{ urls: ['stun:stun.cloudflare.com:3478'] }, { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'usuario-ficticio', credential: 'senha-ficticia' }] }));
  }
  throw new Error('rede inesperada: ' + url);
};

let falhas = 0;
const ok = (c, m, d) => { console.log((c ? '  OK   ' : '  FALHA ') + m + (c ? '' : '  [' + JSON.stringify(d) + ']')); if (!c) falhas++; };
const env = { TURN_KEY_ID: 'chave-ficticia', TURN_KEY_API_TOKEN: 'token-ficticio' };
const pedir = async (tk, e = env, caminho = '/turn', origem = ORIGEM) => {
  const r = await worker.fetch(new Request('https://portal-fb-push.exemplo.workers.dev' + caminho, { method: 'POST', headers: { Origin: origem, Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' }, body: '{}' }), e, { waitUntil() {} });
  return { status: r.status, corpo: await r.json() };
};

let r = await pedir(await token('u-ativo'));
ok(r.status === 200 && r.corpo.iceServers.length === 2 && r.corpo.iceServers[1].username === 'usuario-ficticio' && r.corpo.ttl === 43200, 'equipe ativa recebe as credenciais (12 h)', r);
ok(pedidosCF.length === 1 && pedidosCF[0].url.includes('/keys/chave-ficticia/credentials/generate-ice-servers') && pedidosCF[0].auth === 'Bearer token-ficticio' && pedidosCF[0].body.ttl === 43200, 'chamada certa à API da Cloudflare', pedidosCF);
r = await pedir(await token('u-ativo'), env, '/turn/');
ok(r.status === 200 && r.corpo.iceServers.length === 2, 'aceita /turn/ com barra no fim', r);
r = await pedir(await token('u-cliente'));
ok(r.status === 403, 'cliente não recebe', r);
r = await pedir(await token('u-pend'));
ok(r.status === 403, 'cadastro pendente não recebe', r);
r = await pedir(await token('u-ativo', { aud: 'outro-projeto', iss: 'https://securetoken.google.com/outro-projeto' }));
ok(r.status === 401, 'token de outro projeto: 401', r);
r = await pedir('lixo.lixo.lixo');
ok(r.status === 401, 'token falso: 401', r);
r = await pedir(await token('u-ativo'), env, '/turn', 'https://site-estranho.exemplo');
ok(r.status === 403, 'origem de fora: 403', r);
pedidosCF = [];
r = await pedir(await token('u-ativo'), {});
ok(r.status === 200 && r.corpo.iceServers.length === 0 && pedidosCF.length === 0, 'sem TURN configurado: lista vazia (o portal usa só conexão direta)', r);
r = await pedir(await token('u-ativo'), env, '/');
ok(r.status === 400, 'rota antiga (notificação) continua igual: sem conversa = 400', r);

console.log('\n' + (falhas ? falhas + ' falha(s)' : 'TUDO OK'));
process.exit(falhas ? 1 : 0);
