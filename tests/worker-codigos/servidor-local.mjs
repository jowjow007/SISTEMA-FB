// Roda o worker.js de verdade para o teste com o portal no emulador: assina de novo o token do emulador (que vem sem assinatura)
// e manda as leituras do Firestore para o emulador. Uso: node servidor-local.mjs <porta> <porta do Firestore>
import http from 'node:http';
import { d1, jwk, assinar } from './apoio.mjs';
const worker = (await import('../../novo/tools/codigos/worker.js')).default;
const [porta, fs] = process.argv.slice(2), real = globalThis.fetch, original = new Map();
globalThis.fetch = (u, o) => {
  u = String(u);
  if (u.includes('/jwk/')) return Promise.resolve(Response.json({ keys: [jwk] }));
  if (!u.startsWith('https://firestore.googleapis.com/')) throw new Error('pedido inesperado');
  return real(u.replace('https://firestore.googleapis.com', 'http://127.0.0.1:' + fs), { headers: { Authorization: 'Bearer ' + original.get(o.headers.Authorization.slice(7)) } });
};
const env = { DB: d1(), CODIGOS_CHAVE: Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'), FIREBASE_PROJECT_ID: 'demo-portal-func' };
http.createServer(async (q, r) => {
  const p = []; for await (const x of q) p.push(x);
  const h = { Origin: 'https://portal.fonsecaebraga.com.br' }, t = (q.headers.authorization || '').slice(7);
  if (t) { const s = await assinar(JSON.parse(Buffer.from(t.split('.')[1], 'base64url'))); original.set(s, t); h.Authorization = 'Bearer ' + s; }
  const x = await worker.fetch(new Request('https://w' + q.url, { method: q.method, headers: h, body: q.method === 'POST' ? Buffer.concat(p) : undefined }), env);
  r.writeHead(x.status, { 'content-type': 'application/json' }); r.end(await x.text());
}).listen(Number(porta), '127.0.0.1', () => console.log('pronto'));
