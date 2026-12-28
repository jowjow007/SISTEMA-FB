// Teste do Worker dos códigos de acesso: Firebase simulado, banco SQLite em memória. node tests/worker-codigos/worker.test.mjs
import { d1, jwk, assinar } from './apoio.mjs';
const worker = (await import('../../novo/tools/codigos/worker.js')).default;
const P = 'sistema-fb-4cce5', ORIG = 'https://portal.fonsecaebraga.com.br';
let ok = 0, ruim = 0;
const caso = (n, c, x) => { c ? ok++ : ruim++; console.log((c ? 'OK   ' : 'FALHA ') + n + (c ? '' : ' ' + JSON.stringify(x))); };
let agora = 1111111109000; const DN = Date.now; Date.now = () => agora;
const U = { adm: ['admin', 'ativo'], ana: ['membro', 'ativo'], ges: ['gestor', 'ativo'], cli: ['cliente', 'ativo'], sin: ['sindico', 'ativo'], fora: ['membro', 'bloqueado'], semaba: ['membro', 'ativo', []], outra: ['membro', 'ativo', ['x']] };
const doc = (u, v) => ({ name: 'x/users/' + u, fields: { displayName: { stringValue: 'Nome ' + u }, role: { stringValue: v[0] }, acesso: { stringValue: v[1] }, tabs: { arrayValue: v[2] && !v[2].length ? {} : { values: (v[2] || ['cod']).map(x => ({ stringValue: x })) } } } });
globalThis.fetch = async (u, o) => {
  u = String(u);
  if (u.includes('/jwk/')) return Response.json({ keys: [jwk] });
  if (u.includes('/documents/tabs?')) return Response.json({ documents: [['x', 'tools/chat/index.html'], ['cod', 'tools/codigos/index.html'], ['y', 'tools/codigos-x/index.html']].map(([i, url]) => ({ name: 'p/tabs/' + i, fields: { url: { stringValue: url } } })) });
  const m = u.match(/documents\/users(?:\/([^?]+))?/); const quem = JSON.parse(Buffer.from(o.headers.Authorization.split('.')[1], 'base64url')).sub;
  if (!m) throw new Error('pedido inesperado ' + u);
  if (m[1]) return (quem === m[1] || quem === 'adm') && U[m[1]] ? Response.json(doc(m[1], U[m[1]])) : new Response('', { status: 403 });
  return quem === 'adm' ? Response.json({ documents: Object.entries(U).map(([k, v]) => doc(k, v)) }) : new Response('', { status: 403 });
};
const DB = d1(), env = { DB, CODIGOS_CHAVE: Buffer.alloc(32, 7).toString('base64') };
const logins = {};
const tok = (uid, extra) => assinar({ aud: P, iss: 'https://securetoken.google.com/' + P, sub: uid, iat: Math.floor(agora / 1000), exp: Math.floor(agora / 1000) + 3600, auth_time: logins[uid] ??= Math.floor(agora / 1000), ...extra });
async function ir(uid, rota, corpo, extra, e = env) {
  const h = { Origin: ORIG }; if (uid) h.Authorization = 'Bearer ' + (uid.includes('.') ? uid : await tok(uid, extra));
  const r = await worker.fetch(new Request('https://w' + rota, { method: corpo ? 'POST' : 'GET', headers: h, body: corpo ? JSON.stringify(corpo) : undefined }), e);
  return { s: r.status, h: r.headers, ...(await r.json()) };
}
const SEG = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';   // chave de exemplo da RFC 6238
let r;
caso('sem login: 401', (await ir('', '/estado')).s === 401);
const bom = await tok('adm'); const p = bom.split('.'); p[1] = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p[1], 'base64url')), sub: 'ana' })).toString('base64url');
caso('token adulterado: 401', (await ir(p.join('.'), '/estado')).s === 401);
caso('token vencido e de outro projeto: 401', (await ir('adm', '/estado', null, { exp: 5 })).s === 401 && (await ir('adm', '/estado', null, { aud: 'outro' })).s === 401);
for (const u of ['cli', 'sin', 'fora', 'semaba', 'outra']) { r = await ir(u, '/estado'); caso('recusa ' + u, r.s === 403 && r.cod === 'fora', r); }
r = await ir('adm', '/estado'); caso('começa trancado', r.s === 200 && r.admin && r.restam === 0 && !r.sistemas.length, r);
for (const x of ['/codigo', '/admin/sistemas', '/admin/acesso', '/admin/editar', '/admin/excluir']) { r = await ir('adm', x, { id: 'x' }); caso('trancado recusa ' + x, r.s === 401 && r.cod === 'senha', r); }
caso('trancado recusa listas do admin', (await ir('adm', '/admin/acessos')).s === 401 && (await ir('adm', '/admin/registro')).s === 401);
r = await ir('adm', '/liberar', {}, { auth_time: Math.floor(agora / 1000) - 301 }); caso('login antigo não libera sem a senha', r.s === 401 && r.cod === 'senha', r);
r = await ir('adm', '/liberar', {}); caso('senha recente libera 4 h', r.restam === 4 * 3600000, r);
r = await ir('adm', '/estado', null, { auth_time: 5 }); caso('outro login da mesma pessoa continua trancado', r.restam === 0, r);
r = await ir('adm', '/admin/sistemas', { itens: [{ nome: 'A', titular: 'T', segredo: SEG }, { nome: 'B', titular: 'T', segredo: '0189' }] });
caso('lote com chave ruim não grava nada', r.s === 400 && !(await ir('adm', '/estado')).sistemas.length, r);
for (const i of [{ algoritmo: 'constructor' }, { digitos: 7 }, { periodo: 0.5 }, { titular: ' ' }]) { r = await ir('adm', '/admin/sistemas', { itens: [{ nome: 'A', titular: 'T', segredo: SEG, ...i }] }); caso('recusa ' + JSON.stringify(i), r.s === 400, r); }
r = await ir('adm', '/admin/sistemas', { itens: [{ nome: 'Sistema 1', titular: 'T1', segredo: 'gezd gnbv gy3t qojq gezd gnbv gy3t qojq' }, { nome: 'Sistema 2', titular: 'T2', segredo: SEG, digitos: 8 }, { nome: 'Sistema 3', titular: 'T3', segredo: Buffer.from('x') && 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQGEZA', algoritmo: 'SHA256', digitos: 8 }] });
caso('cadastra 3', r.incluidos === 3, r);
const [s1, s2, s3] = (await ir('adm', '/estado')).sistemas;
r = await ir('adm', '/codigo', { id: s1.id }); caso('código igual ao da norma (6 dígitos)', r.codigo === '081804' && r.restam === 1000 && r.periodo === 30, r);
caso('código igual ao da norma (8 dígitos)', (await ir('adm', '/codigo', { id: s2.id })).codigo === '07081804');
caso('código igual ao da norma (SHA-256)', (await ir('adm', '/codigo', { id: s3.id })).codigo === '68084774');
const cru = JSON.stringify([DB.cru.prepare('select * from sistemas').all(), DB.cru.prepare('select * from registro').all()]);
caso('chave não fica legível no banco, nem o código no registro', !cru.includes(SEG) && !cru.includes(Buffer.from('12345678901234567890').toString('base64').slice(0, 20)) && !cru.includes('081804'));
r = await ir('adm', '/admin/acessos'); caso('lista só a equipe ativa com a aba (sem cliente, bloqueado, admin)', r.pessoas.map(x => x.uid).join() === 'ana,ges', r.pessoas);
caso('nenhuma resposta leva a chave', !/chave|segredo|"iv"/.test(JSON.stringify([r, await ir('adm', '/estado')])));
await ir('ana', '/liberar', {}); r = await ir('ana', '/estado'); caso('quem tem a aba já vem com todos', r.s === 200 && !r.admin && r.sistemas.length === 3 && (await ir('adm', '/admin/acessos')).sistemas.every(x => x.quem.join() === 'ana,ges'), r);
await ir('adm', '/admin/acesso', { id: s2.id, uid: 'ana', sim: false }); r = await ir('ana', '/estado'); caso('desmarcar um tira só aquele', r.sistemas.length === 2 && (await ir('ana', '/codigo', { id: s2.id })).s === 403 && (await ir('ges', '/liberar', {})).sistemas.length === 3, r);
await ir('adm', '/admin/acesso', { todos: true, uid: 'ana', sim: true }); caso('marcar todos devolve', (await ir('ana', '/estado')).sistemas.length === 3);
await ir('adm', '/admin/acesso', { todos: true, uid: 'ana', sim: false }); caso('desmarcar todos', !(await ir('ana', '/estado')).sistemas.length);
await ir('adm', '/admin/sistemas', { itens: [{ nome: 'Futuro', titular: 'T', segredo: SEG }] }); const fut = (await ir('adm', '/estado')).sistemas.find(x => x.nome === 'Futuro');
caso('sistema novo: entra para quem tem todos, não para quem ficou sem nenhum', (await ir('ges', '/estado')).sistemas.length === 4 && !(await ir('ana', '/estado')).sistemas.length); await ir('adm', '/admin/excluir', { id: fut.id });
r = await ir('ana', '/codigo', { id: s1.id }); caso('membro sem liberação não pega código', r.s === 403 && !r.codigo, r);
for (const [x, c] of [['/admin/acessos'], ['/admin/registro'], ['/admin/acesso', { id: s1.id, uid: 'ana', sim: true }], ['/admin/sistemas', { itens: [] }], ['/admin/editar', {}], ['/admin/excluir', { id: s1.id }]]) caso('membro não usa ' + x, (await ir('ana', x, c)).s === 403);
for (const u of ['cli', 'outra']) { r = await ir('adm', '/admin/acesso', { todos: true, uid: u, sim: true }); caso('não dá para liberar ' + u, r.s === 400, r); }
await ir('adm', '/admin/acesso', { todos: true, uid: 'ana', sim: true });
const ordem = async u => (await ir(u, '/estado')).sistemas.map(x => x.id).join();
const usos = [['ana', s3.id, 1], ['ges', s2.id, 5], ['ana', s1.id, 200]]; const guarda = DB.cru.prepare('select * from registro').all().length;
for (const [u, s, d] of usos) for (let k = 0; k < 9; k++) DB.cru.prepare("insert into registro (em,uid,quem,acao,sistema,nome,titular,detalhe) values (?,?,'teste','pegou',?,'','','')").run(agora - d * 86400000, u, s);
caso('mais usados primeiro: os da pessoa, depois os do escritório; uso antigo não conta', await ordem('ana') === [s3.id, s2.id, s1.id].join() && (await ordem('ges')).startsWith(s2.id), await ordem('ana'));
DB.cru.exec("delete from registro where quem='teste'"); await ir('adm', '/admin/acesso', { todos: true, uid: 'ana', sim: false });
U.ges[2] = ['x']; caso('perdeu a aba: perde na hora', (await ir('ges', '/codigo', { id: s1.id })).s === 403); delete U.ges[2];
await ir('adm', '/admin/acesso', { id: s1.id, uid: 'ana', sim: true });
r = await ir('ana', '/codigo', { id: s1.id }); caso('liberado: membro pega só aquele', r.codigo === '081804' && (await ir('ana', '/codigo', { id: s2.id })).s === 403 && (await ir('ana', '/estado')).sistemas.length === 1, r);
const pegou = async () => (await ir('adm', '/admin/registro')).linhas.filter(x => x.acao === 'pegou' && x.quem === 'Nome ana').length;
agora += 31000; await ir('ana', '/codigo', { id: s1.id }); caso('troca automática não repete no registro', await pegou() === 1);
agora += 60000; await ir('ana', '/codigo', { id: s1.id }); caso('novo pedido entra no registro', await pegou() === 2);
U.ana[0] = 'cliente'; caso('mudou para cliente: perde na hora', (await ir('ana', '/codigo', { id: s1.id })).s === 403); U.ana[0] = 'membro';
U.ana[1] = 'bloqueado'; caso('bloqueado: perde na hora', (await ir('ana', '/codigo', { id: s1.id })).s === 403); U.ana[1] = 'ativo';
await ir('adm', '/admin/acesso', { id: s1.id, uid: 'ana', sim: false }); caso('acesso retirado vale na hora', (await ir('ana', '/codigo', { id: s1.id })).s === 403);
DB.cru.prepare('update sistemas set iv=(select iv from sistemas where id=?), chave=(select chave from sistemas where id=?) where id=?').run(s1.id, s1.id, s3.id);
caso('chave copiada para outra linha não abre', (await ir('adm', '/codigo', { id: s3.id })).s === 500);
r = await ir('adm', '/codigo', { id: s1.id }, null, { ...env, CODIGOS_CHAVE: Buffer.alloc(32, 8).toString('base64') }); caso('Secret trocado: aviso claro', r.s === 500 && /CODIGOS_CHAVE/.test(r.erro), r);
r = await ir('adm', '/codigo', { id: s1.id }, null, { ...env, CODIGOS_CHAVE: '' }); caso('sem Secret: aviso claro', r.s === 503, r);
r = await ir('adm', '/estado', null, null, {}); caso('sem banco: aviso claro', r.s === 503 && /D1/.test(r.erro), r);
await ir('adm', '/admin/editar', { id: s1.id, nome: 'Novo', titular: 'T9' }); caso('renomear mantém o código', (await ir('adm', '/estado')).sistemas.some(x => x.nome === 'Novo') && !!(await ir('adm', '/codigo', { id: s1.id })).codigo);
await ir('adm', '/admin/excluir', { id: s1.id }); caso('excluir', (await ir('adm', '/codigo', { id: s1.id })).s === 403 && (await ir('adm', '/estado')).sistemas.length === 2);
const falha = { ...DB, prepare: s => s.startsWith('INSERT INTO registro') ? { bind: () => ({ run: async () => { throw new Error('cheio'); } }) } : DB.prepare(s) };
agora += 90000; const ce = console.error; console.error = () => {}; r = await ir('adm', '/codigo', { id: s2.id }, null, { ...env, DB: falha }); console.error = ce; caso('sem registro, sem código', r.s === 500 && !r.codigo, r);
await ir('adm', '/trancar', {}); caso('trancar', (await ir('adm', '/codigo', { id: s2.id })).s === 401);
logins.adm = Math.floor(agora / 1000); await ir('adm', '/liberar', {}); agora += 4 * 3600000 + 1; caso('tranca sozinho em 4 h', (await ir('adm', '/codigo', { id: s2.id })).s === 401);
r = await worker.fetch(new Request('https://w/estado', { headers: { Origin: 'https://outro.site' } }), env); caso('outro site não lê a resposta', r.headers.get('Access-Control-Allow-Origin') === 'null');
caso('resposta sem cache', r.headers.get('Cache-Control') === 'no-store');
Date.now = DN; console.log(ok + '/' + (ok + ruim)); process.exit(ruim ? 1 : 0);
