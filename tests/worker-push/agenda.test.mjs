// Rota /agenda do Worker portal-fb-push (v476): agenda do escritório sempre ligada. Rede simulada, dados fictícios.
//   node worker-push/agenda.test.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const pasta = mkdtempSync(join(tmpdir(), 'agenda-'));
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

const users = { adm: ['admin', 'ativo'], ana: ['membro', 'ativo'], bia: ['membro', 'ativo'], fora: ['membro', 'ativo'], sem: ['membro', 'ativo'], cli: ['cliente', 'ativo'], pend: ['membro', 'pendente'] };
const S = (v) => ({ stringValue: v });
const ativ = { a_1: { responsavel: 'ana', criadoPor: 'adm' } };
const CAL = 'agenda-ficticia@group.calendar.google.com';
let evs, regra = null, pedidos = [], escopos = [];
const zerar = () => { evs = { doPortal: { id: 'doPortal', summary: 'Audiência', start: { date: '2027-01-05' }, end: { date: '2027-01-06' }, extendedProperties: { private: { fbId: 'a_1' } } }, doGoogle: { id: 'doGoogle', summary: 'Reunião geral', start: { dateTime: '2027-01-05T09:00:00-03:00' }, end: {} }, secreto: { id: 'secreto', summary: 'Consulta médica', description: 'detalhe', visibility: 'private', start: {}, end: {} } }; };
zerar();
globalThis.fetch = async (url, op = {}) => {
  url = String(url); const J = (o, s = 200) => new Response(s === 204 ? null : JSON.stringify(o), { status: s });
  if (url.includes('service_accounts/v1/jwk')) return J({ keys: [jwk] });
  if (url.includes('oauth2.googleapis.com/token')) { const c = JSON.parse(Buffer.from(new URLSearchParams(op.body).get('assertion').split('.')[1], 'base64url')); escopos.push(c.scope); return J({ access_token: 'sa-' + c.scope.split('/').pop() }); }
  let m = url.match(/documents\/([^?]+)/);
  if (m) {
    const [col, id] = m[1].split('/'), quem = JSON.parse(Buffer.from(op.headers.Authorization.split('.')[1], 'base64url')).sub;
    if (col === 'users') return J({ fields: { role: S(users[id][0]), acesso: S(users[id][1]) } });
    if (['sem', 'cli', 'pend'].includes(quem)) return J({}, 403);   // as regras do portal recusam quem não tem a aba
    if (col === 'agTeste_config') return J({ fields: { membros: { mapValue: { fields: { ana: S('advogado'), bia: S('assistente'), fora: S('fora') } } } } });
    const a = ativ[id]; return a ? J({ fields: { responsavel: S(a.responsavel), criadoPor: S(a.criadoPor) } }) : J({}, 404);
  }
  m = url.match(/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^?]+))?/);
  if (!m) throw new Error('rede inesperada: ' + url);
  if (regra) return J({ error: { message: 'x', errors: [{ reason: regra[1] }] } }, regra[0]);
  const met = op.method, id = m[2] && decodeURIComponent(m[2]), corpo = op.body && JSON.parse(op.body);
  pedidos.push({ met, id, cal: decodeURIComponent(m[1]), corpo, url, auth: op.headers.Authorization });
  if (id && !evs[id]) return J({ error: { message: 'Not Found', errors: [{ reason: 'notFound' }] } }, 404);
  if (met === 'DELETE') { delete evs[id]; return J(null, 204); }
  if (met === 'POST') return J({ id: 'novo1' });
  if (id) return J(evs[id]);
  return J({ summary: 'AGENDA FICTÍCIA', accessRole: globalThis.papel || 'writer', items: Object.values(evs) });
};
let falhas = 0;
const ok = (c, m, d) => { console.log((c ? '  OK   ' : '  FALHA ') + m + (c ? '' : '  [' + JSON.stringify(d) + ']')); if (!c) falhas++; };
const k2 = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const env = { AGENDA_ESCRITORIO_ID: CAL, GOOGLE_SA_EMAIL: 'robo@ficticio.iam.gserviceaccount.com', GOOGLE_SA_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(await crypto.subtle.exportKey('pkcs8', k2.privateKey)).toString('base64') + '\n-----END PRIVATE KEY-----' };
const ir = async (uid, corpo, e = env, origem = ORIGEM) => {
  const r = await worker.fetch(new Request('https://w.exemplo/agenda', { method: 'POST', headers: { Origin: origem, Authorization: 'Bearer ' + (uid ? await token(uid) : 'x.y.z') }, body: JSON.stringify(corpo) }), e, { waitUntil() {} });
  return { s: r.status, ...(await r.json()) };
};
const L = { acao: 'listar', ini: '2027-01-01T03:00:00Z', fim: '2027-02-08T03:00:00Z' };
const EV = { summary: 'Audiência: X', description: 'd', location: '', start: { dateTime: '2027-01-05T09:00:00', timeZone: 'Z' }, end: { dateTime: '2027-01-05T10:00:00' }, fbId: 'a_1', attendees: [{ email: 'x@exemplo.test' }] };
let r = await ir('', L); ok(r.s === 401, 'sem login: 401', r);
r = await ir('ana', L, env, 'https://outro.exemplo'); ok(r.s === 403, 'outro site: 403', r);
for (const u of ['cli', 'pend', 'sem', 'fora']) { r = await ir(u, L); ok(r.s === 403 && !r.itens, 'recusa ' + u, r); }
ok(!pedidos.length, 'nenhuma recusa chegou ao Google', pedidos);
r = await ir('ana', L); ok(r.ligada && r.escreve && !r.exclui && r.itens.length === 3, 'equipe lê sem entrar no Google', r);
ok(r.itens.find(x => x.id === 'secreto').summary === 'Compromisso reservado' && !JSON.stringify(r).includes('detalhe'), 'evento particular chega sem o conteúdo', r.itens);
ok(!JSON.stringify(r).includes('sa-') && !JSON.stringify(r).includes('robo@'), 'token e e-mail do robô não vão para a equipe');
r = await ir('adm', L); ok(r.exclui && r.itens.find(x => x.id === 'secreto').description === 'detalhe', 'administrador vê tudo', r);
ok(escopos.length === 1 && escopos[0] === 'https://www.googleapis.com/auth/calendar.events' && pedidos.every(p => p.cal === CAL), 'só o escopo de eventos e só a agenda do escritório', escopos);
r = await ir('ana', { ...L, fim: '2030-01-01' }); ok(r.s === 400, 'período longo demais: 400', r);
r = await ir('ana', { acao: 'criar', evento: EV }); let u = pedidos.at(-1);
ok(r.id === 'novo1' && u.corpo.start.dateTime && !('date' in u.corpo.start) && u.corpo.start.timeZone === 'America/Sao_Paulo' && !u.corpo.attendees && u.corpo.extendedProperties.private.fbId === 'a_1', 'cria o evento só com os campos permitidos', u);
r = await ir('ana', { acao: 'criar', evento: { ...EV, start: { dateTime: 'ontem' } } }); ok(r.s === 400, 'data inválida: 400', r);
r = await ir('ana', { acao: 'alterar', id: 'doPortal', evento: EV }); ok(r.s === 200 && pedidos.at(-1).met === 'PATCH' && pedidos.at(-1).corpo.start.date === null, 'responsável altera; troca dia inteiro por horário', r);
r = await ir('bia', { acao: 'alterar', id: 'doPortal', evento: EV }); ok(r.s === 403, 'outra pessoa não altera', r);
r = await ir('adm', { acao: 'alterar', id: 'doGoogle', evento: EV }); ok(r.s === 403, 'ninguém troca um evento do Google por um item do portal', r);
r = await ir('ana', { acao: 'excluir', id: 'doGoogle' }); ok(r.s === 403 && evs.doGoogle, 'equipe não exclui evento feito no Google', r);
r = await ir('bia', { acao: 'excluir', id: 'doPortal' }); ok(r.s === 403 && evs.doPortal, 'outra pessoa não exclui', r);
r = await ir('ana', { acao: 'excluir', id: 'doPortal' }); ok(r.ok && !evs.doPortal, 'responsável exclui', r);
r = await ir('ana', { acao: 'excluir', id: 'doPortal' }); ok(r.s === 404 && r.sumiu, 'já excluído: 404', r);
r = await ir('adm', { acao: 'excluir', id: 'doGoogle' }); ok(r.ok && !evs.doGoogle, 'administrador exclui evento do Google', r);
r = await ir('ana', { acao: 'excluir', id: '../x' }); ok(r.s === 400, 'id estranho: 400', r);
zerar();
for (const [n, e, motivo] of [['sem ID', { ...env, AGENDA_ESCRITORIO_ID: '' }, 'sem-id'], ['não compartilhada', env, 'nao-compartilhada'], ['API desligada', env, 'api-desligada']]) {
  regra = motivo === 'nao-compartilhada' ? [404, 'notFound'] : motivo === 'api-desligada' ? [403, 'accessNotConfigured'] : null;
  r = await ir('adm', L, e); const q = await ir('ana', L, e);
  ok(r.ligada === false && r.motivo === motivo && r.robo === env.GOOGLE_SA_EMAIL && q.ligada === false && !q.motivo && !q.robo, n + ': só o administrador vê o que falta', [r, q]);
}
regra = [403, 'rateLimitExceeded']; r = await ir('adm', L); ok(r.s === 502, 'limite do Google: erro passageiro, não "falta compartilhar"', r);
regra = null; globalThis.papel = 'freeBusyReader'; r = await ir('adm', L); ok(r.motivo === 'so-ocupado', 'só livre/ocupado: avisa', r);
console.log(falhas ? falhas + ' FALHA(S)' : 'TUDO CERTO'); process.exit(falhas ? 1 : 0);
