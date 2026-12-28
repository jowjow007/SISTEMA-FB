// ============================================================
// CLOUDFLARE WORKER — códigos de acesso (Google Authenticator) do escritório
// ============================================================
// Este código NÃO roda no navegador. Ele é colado no Worker "portal-fb-codigos" (dash.cloudflare.com).
// É o único lugar que abre as chaves que geram os códigos de 6 dígitos. O navegador recebe só o código do
// momento; não existe rota que devolva uma chave.
//
// Configuração (passo a passo na seção 19 do README-SETUP.md):
//   DB                  (Bindings > D1 database) — banco "portal-fb-codigos"; as tabelas são criadas sozinhas.
//   CODIGOS_CHAVE       (Secret) — 32 bytes aleatórios em base64. Criptografa as chaves no banco. Se for trocada ou
//                       perdida, os sistemas precisam ser cadastrados de novo a partir do celular.
//   FIREBASE_PROJECT_ID (texto, opcional) — padrão sistema-fb-4cce5.
//
// Quem entra: conta ativa da equipe (admin, gestor, membro). Cliente, síndico e conselheiro são recusados aqui,
// mesmo que recebam a aba. Fora o admin, é preciso ter a aba da página (tools/codigos) no cadastro: quem tem a aba pega
// todos os sistemas, menos os que o admin desmarcar em "Quem tem acesso". Toda rota, menos /estado e /trancar, exige a senha do portal confirmada na própria página
// (vale 4 horas, só para aquele login).
//
// Rotas (todas exigem "Authorization: Bearer <ID token do Firebase>"):
//   GET  /estado          -> { admin, restam, sistemas } (sistemas só com a senha confirmada)
//   POST /liberar         -> abre por 4 h; exige login ou senha confirmados há menos de 5 min
//   POST /trancar         -> fecha
//   POST /codigo {id}     -> { codigo, restam, periodo } e anota no registro
//   Só admin: GET /admin/acessos · GET /admin/registro · POST /admin/acesso {id, uid, sim} ou {todos:true, uid, sim}
//             POST /admin/sistemas {itens:[{nome, titular, segredo, algoritmo, digitos, periodo}]}
//             POST /admin/editar {id, nome, titular} · POST /admin/excluir {id}
// ============================================================

const ALLOWED_ORIGINS = ['https://portal.fonsecaebraga.com.br'];
const HORAS_LIBERADO = 4;
const SENHA_RECENTE_S = 5 * 60;
const REPETICAO_MS = 70 * 1000;      // a troca automática de um código já aberto (1 min na tela) não repete a linha no registro
const MAX_REGISTRO = 300;
const DIAS_USO = 90;                 // a lista vem com os mais usados primeiro (pela pessoa; no empate, pelo escritório)
const MAX_ITENS = 50;
const EQUIPE = ['admin', 'gestor', 'membro'];
const ALGORITMOS = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };

const TABELAS = [
  'CREATE TABLE IF NOT EXISTS sistemas (id TEXT PRIMARY KEY, nome TEXT NOT NULL, titular TEXT NOT NULL, iv TEXT NOT NULL, chave TEXT NOT NULL, algoritmo TEXT NOT NULL, digitos INTEGER NOT NULL, periodo INTEGER NOT NULL, criado INTEGER NOT NULL)',
  // quem tem a aba pega tudo; cada linha aqui inverte isso. sistema '*' = para esta pessoa o padrão é não pegar (vale para os futuros)
  'CREATE TABLE IF NOT EXISTS excecoes (sistema TEXT NOT NULL, uid TEXT NOT NULL, PRIMARY KEY (sistema, uid))',
  'CREATE TABLE IF NOT EXISTS sessoes (uid TEXT NOT NULL, login INTEGER NOT NULL, ate INTEGER NOT NULL, PRIMARY KEY (uid, login))',
  'CREATE TABLE IF NOT EXISTS registro (n INTEGER PRIMARY KEY AUTOINCREMENT, em INTEGER NOT NULL, uid TEXT NOT NULL, quem TEXT NOT NULL, acao TEXT NOT NULL, sistema TEXT NOT NULL, nome TEXT NOT NULL, titular TEXT NOT NULL, detalhe TEXT NOT NULL)',
  'CREATE INDEX IF NOT EXISTS registro_repetido ON registro (uid, sistema, acao, em)'
];

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin'
  };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, corsHeaders(origin))
  });
}
function erro(msg, status, cod) { return Object.assign(new Error(msg), { status: status || 400, cod: cod || '' }); }

// ---------------------------------------------------------------- quem está pedindo (igual aos outros Workers do portal)
function base64urlToBytes(b64url) {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  return Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
}
function bytesToBase64(b) { return btoa(String.fromCharCode.apply(null, new Uint8Array(b))); }

async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Token mal formado.');
  const header = JSON.parse(new TextDecoder().decode(base64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(base64urlToBytes(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== 'RS256') throw new Error('Algoritmo inesperado.');
  if (!payload.exp || payload.exp < now) throw new Error('Token expirado.');
  if (!payload.iat || payload.iat > now + 60) throw new Error('Token com data inválida.');
  if (payload.aud !== projectId) throw new Error('Token de outro projeto.');
  if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw new Error('Emissor inválido.');
  if (!payload.sub) throw new Error('Token sem uid.');
  const jwkResp = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  const jwk = ((await jwkResp.json()).keys || []).find(function (k) { return k.kid === header.kid; });
  if (!jwk) throw new Error('Chave pública não encontrada.');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, base64urlToBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1])))) throw new Error('Assinatura inválida.');
  return payload;
}
function urlDocs(q, caminho) { return 'https://firestore.googleapis.com/v1/projects/' + q.projectId + '/databases/(default)/documents/' + caminho; }
// lê com o token da própria pessoa: as regras do Firestore valem também aqui
async function lerUsuario(q, uid) {
  const r = await fetch(urlDocs(q, 'users/' + encodeURIComponent(uid)), { headers: { Authorization: 'Bearer ' + q.idToken } });
  if (r.status === 403 || r.status === 404) return null;
  if (!r.ok) throw erro('Não consegui conferir o seu cadastro agora. Tente de novo.', 503);
  return usuario(uid, (await r.json()).fields || {});
}
function usuario(uid, f) {
  const t = function (k) { return (f[k] && f[k].stringValue) || ''; };
  const abas = (f.tabs && f.tabs.arrayValue && f.tabs.arrayValue.values) || [];
  const papel = t('role');
  return { uid: uid, nome: t('displayName') || t('email') || 'Sem nome', papel: papel, abas: abas.map(function (v) { return v.stringValue; }),
    // mesma regra do isEquipe() do Firestore: ativo, da equipe e com alguma aba (ou admin)
    equipe: t('acesso') === 'ativo' && EQUIPE.includes(papel) && (papel === 'admin' || abas.length > 0) };
}
// ids das abas do portal que abrem esta página (o id é criado pelo portal; o que identifica é o endereço)
async function abasDaPagina(q) {
  const r = await fetch(urlDocs(q, 'tabs') + '?pageSize=300&mask.fieldPaths=url', { headers: { Authorization: 'Bearer ' + q.idToken } });
  if (!r.ok) throw erro('Não consegui conferir as abas agora. Tente de novo.', 503);
  return ((await r.json()).documents || []).filter(function (d) { return /(^|\/)tools\/codigos\//.test((d.fields && d.fields.url && d.fields.url.stringValue) || ''); })
    .map(function (d) { return d.name.split('/').pop(); });
}
function temAba(u, ids) { return u.abas.some(function (a) { return ids.includes(a); }); }
async function listarEquipe(q) {
  const ids = await abasDaPagina(q);
  const gente = [];
  let pagina = '';
  do {
    const p = new URLSearchParams({ pageSize: '300' });
    ['displayName', 'email', 'role', 'acesso', 'tabs'].forEach(function (c) { p.append('mask.fieldPaths', c); });
    if (pagina) p.set('pageToken', pagina);
    const r = await fetch(urlDocs(q, 'users') + '?' + p, { headers: { Authorization: 'Bearer ' + q.idToken } });
    if (!r.ok) throw erro('Não consegui ler a lista da equipe agora. Tente de novo.', 503);
    const d = await r.json();
    (d.documents || []).forEach(function (x) { gente.push(usuario(x.name.split('/').pop(), x.fields || {})); });
    pagina = d.nextPageToken || '';
  } while (pagina);
  return gente.filter(function (u) { return u.equipe && u.papel !== 'admin' && temAba(u, ids); })
    .map(function (u) { return { uid: u.uid, nome: u.nome }; })
    .sort(function (a, b) { return a.nome.localeCompare(b.nome, 'pt-BR'); });
}
async function identificar(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const q = { projectId: env.FIREBASE_PROJECT_ID || 'sistema-fb-4cce5', idToken: auth.indexOf('Bearer ') === 0 ? auth.slice(7).trim() : '' };
  if (!q.idToken) throw erro('Faça login no portal.', 401);
  let p;
  try { p = await verifyFirebaseIdToken(q.idToken, q.projectId); }
  catch (e) { throw erro('Sessão inválida. Recarregue o portal e tente de novo.', 401); }
  const u = await lerUsuario(q, p.sub);
  if (!u || !u.equipe) throw erro('Página só para a equipe do escritório.', 403, 'fora');
  if (u.papel !== 'admin' && !temAba(u, await abasDaPagina(q))) throw erro('Esta página não está liberada para você. Peça ao administrador.', 403, 'fora');
  return Object.assign(q, u, { admin: u.papel === 'admin', login: Number(p.auth_time) || 0 });
}

// ---------------------------------------------------------------- chaves e códigos
async function chaveMestra(env) {
  let b;
  try { b = base64urlToBytes(String(env.CODIGOS_CHAVE || '').trim()); } catch (e) { b = []; }
  if (b.length !== 32) throw erro('Servidor sem configuração: falta o Secret CODIGOS_CHAVE (32 bytes em base64).', 503);
  return crypto.subtle.importKey('raw', b, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
// o id do sistema entra na conta: uma chave copiada para outra linha do banco não abre
const amarra = function (id) { return new TextEncoder().encode('codigos-v1:' + id); };
async function fechar(env, id, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: amarra(id) }, await chaveMestra(env), bytes);
  return { iv: bytesToBase64(iv), chave: bytesToBase64(c) };
}
async function abrir(env, s) {
  const k = await chaveMestra(env);
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: base64urlToBytes(s.iv), additionalData: amarra(s.id) }, k, base64urlToBytes(s.chave))); }
  catch (e) { throw erro('Não consegui abrir a chave deste sistema: o Secret CODIGOS_CHAVE mudou. Cadastre o sistema de novo.', 500); }
}
function deBase32(txt) {
  const t = String(txt || '').toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  if (!t || /[^A-Z2-7]/.test(t)) return null;
  const out = [];
  let acc = 0, n = 0;
  for (const c of t) {
    acc = (acc << 5) | 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c); n += 5;
    if (n >= 8) { n -= 8; out.push((acc >> n) & 255); acc &= (1 << n) - 1; }
  }
  return new Uint8Array(out);
}
// RFC 6238, o mesmo cálculo do Google Authenticator
async function totp(bytes, algoritmo, digitos, passo) {
  const k = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: ALGORITMOS[algoritmo] }, false, ['sign']);
  const m = new DataView(new ArrayBuffer(8));
  m.setUint32(0, Math.floor(passo / 4294967296)); m.setUint32(4, passo >>> 0);
  const h = new DataView(await crypto.subtle.sign('HMAC', k, m.buffer));
  const n = h.getUint32(h.getUint8(h.byteLength - 1) & 15) & 0x7fffffff;
  return String(n % Math.pow(10, digitos)).padStart(digitos, '0');
}

// ---------------------------------------------------------------- banco
let tabelasProntas = null;
async function banco(env) {
  if (!env.DB) throw erro('Servidor sem configuração: falta ligar o banco D1 com o nome DB.', 503);
  if (tabelasProntas !== env.DB) { await env.DB.batch(TABELAS.map(function (t) { return env.DB.prepare(t); })); tabelasProntas = env.DB; }
  return env.DB;
}
async function todos(db, sql) { return (await db.prepare(sql).bind(...[].slice.call(arguments, 2)).all()).results || []; }
async function restam(db, q) {
  const s = await db.prepare('SELECT ate FROM sessoes WHERE uid = ? AND login = ?').bind(q.uid, q.login).first();
  return s ? Math.max(0, s.ate - Date.now()) : 0;
}
function anotar(db, q, acao, s, detalhe) {
  return db.prepare('INSERT INTO registro (em, uid, quem, acao, sistema, nome, titular, detalhe) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), q.uid, q.nome, acao, s.id, s.nome, s.titular, detalhe || '');
}
async function sistema(db, id) {
  const s = await db.prepare('SELECT * FROM sistemas WHERE id = ?').bind(String(id || '')).first();
  if (!s) throw erro('Sistema não encontrado.', 404);
  return s;
}
function texto(v, nome) {
  const t = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (!t) throw erro('Preencha: ' + nome + '.');
  return t;
}

// ---------------------------------------------------------------- rotas
async function excecoes(db, uid) { return (await todos(db, 'SELECT sistema FROM excecoes WHERE uid = ?', uid)).map(function (x) { return x.sistema; }); }
function liberado(ex, id) { return ex.includes('*') === ex.includes(id); }
async function estado(db, q) {
  const r = await restam(db, q);
  let lista = !r ? [] : await todos(db, "SELECT s.id, s.nome, s.titular FROM sistemas s LEFT JOIN registro r ON r.sistema = s.id AND r.acao = 'pegou' AND r.em > ? " +
    'GROUP BY s.id ORDER BY SUM(r.uid = ?) DESC, COUNT(r.n) DESC, s.nome, s.titular', Date.now() - DIAS_USO * 86400000, q.uid);
  if (lista.length && !q.admin) { const ex = await excecoes(db, q.uid); lista = lista.filter(function (s) { return liberado(ex, s.id); }); }
  return { admin: q.admin, restam: r, sistemas: lista };
}
async function liberar(db, q) {
  const agora = Date.now();
  if (!q.login || agora / 1000 - q.login > SENHA_RECENTE_S) throw erro('Confirme a senha de novo.', 401, 'senha');
  await db.batch([
    db.prepare('DELETE FROM sessoes WHERE ate < ?').bind(agora),
    db.prepare('INSERT OR REPLACE INTO sessoes (uid, login, ate) VALUES (?, ?, ?)').bind(q.uid, q.login, agora + HORAS_LIBERADO * 3600000)
  ]);
  return estado(db, q);
}
async function codigo(db, env, q, corpo) {
  const s = await db.prepare('SELECT * FROM sistemas WHERE id = ?').bind(String(corpo.id || '')).first();
  const pode = s && (q.admin || liberado(await excecoes(db, q.uid), s.id));
  if (!pode) throw erro('Você não tem acesso a este código.', 403);
  const bytes = await abrir(env, s);
  // anota ANTES de entregar: sem registro, sem código
  const ja = await db.prepare("SELECT 1 AS ok FROM registro WHERE uid = ? AND sistema = ? AND acao = 'pegou' AND em > ? LIMIT 1").bind(q.uid, s.id, Date.now() - REPETICAO_MS).first();
  if (!ja) await anotar(db, q, 'pegou', s).run();
  const agora = Date.now(), ms = s.periodo * 1000, passo = Math.floor(agora / ms);
  return { codigo: await totp(bytes, s.algoritmo, s.digitos, passo), restam: (passo + 1) * ms - agora, periodo: s.periodo };
}
async function acessos(db, q) {
  const s = await todos(db, 'SELECT id, nome, titular FROM sistemas ORDER BY nome, titular');
  const a = await todos(db, 'SELECT sistema, uid FROM excecoes'), gente = await listarEquipe(q), ex = {};
  a.forEach(function (y) { (ex[y.uid] = ex[y.uid] || []).push(y.sistema); });
  s.forEach(function (x) { x.quem = gente.filter(function (p) { return liberado(ex[p.uid] || [], x.id); }).map(function (p) { return p.uid; }); });
  return { sistemas: s, pessoas: gente };
}
async function mudarAcesso(db, q, corpo) {
  const tudo = corpo.todos === true, uid = String(corpo.uid || ''), sim = corpo.sim === true;
  const s = tudo ? { id: '*', nome: 'Todos os sistemas', titular: '' } : await sistema(db, corpo.id);
  if (!uid) throw erro('Escolha a pessoa.');
  const alvo = await lerUsuario(q, uid);
  if (sim && (!alvo || !alvo.equipe || !temAba(alvo, await abasDaPagina(q)))) throw erro('Libere antes a aba desta página para a pessoa, em Administração › Usuários.');
  const por = db.prepare('INSERT OR IGNORE INTO excecoes (sistema, uid) VALUES (?, ?)').bind(s.id, uid);
  const lote = [];
  if (tudo) { lote.push(db.prepare('DELETE FROM excecoes WHERE uid = ?').bind(uid)); if (!sim) lote.push(por); }
  else lote.push(sim === !(await excecoes(db, uid)).includes('*') ? db.prepare('DELETE FROM excecoes WHERE sistema = ? AND uid = ?').bind(s.id, uid) : por);
  await db.batch(lote.concat(anotar(db, q, sim ? 'liberou' : 'retirou', s, alvo ? alvo.nome : 'conta excluída')));
  return { ok: true };
}
async function incluir(db, env, q, corpo) {
  const itens = Array.isArray(corpo.itens) ? corpo.itens : [];
  if (!itens.length || itens.length > MAX_ITENS) throw erro('Envie de 1 a ' + MAX_ITENS + ' sistemas por vez.');
  const lote = [];
  for (const i of itens) {   // confere todos antes de gravar: ou entram todos, ou nenhum
    const nome = texto(i && i.nome, 'sistema'), titular = texto(i.titular, 'titular');
    const bytes = deBase32(i.segredo), alg = i.algoritmo || 'SHA1', dig = i.digitos || 6, per = i.periodo || 30;
    if (!bytes || bytes.length < 10 || bytes.length > 128) throw erro('A chave de "' + nome + '" não é válida.');
    if (!Object.hasOwn(ALGORITMOS, alg) || ![6, 8].includes(dig) || !Number.isInteger(per) || per < 15 || per > 120) throw erro('O tipo de código de "' + nome + '" não é aceito.');
    const id = crypto.randomUUID(), c = await fechar(env, id, bytes), s = { id: id, nome: nome, titular: titular };
    lote.push(db.prepare('INSERT INTO sistemas (id, nome, titular, iv, chave, algoritmo, digitos, periodo, criado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, nome, titular, c.iv, c.chave, alg, dig, per, Date.now()), anotar(db, q, 'cadastrou', s));
  }
  await db.batch(lote);
  return { incluidos: itens.length };
}
async function editar(db, q, corpo) {
  const s = await sistema(db, corpo.id), n = { id: s.id, nome: texto(corpo.nome, 'sistema'), titular: texto(corpo.titular, 'titular') };
  await db.batch([db.prepare('UPDATE sistemas SET nome = ?, titular = ? WHERE id = ?').bind(n.nome, n.titular, s.id), anotar(db, q, 'renomeou', n, 'antes: ' + s.nome + ' / ' + s.titular)]);
  return { ok: true };
}
async function excluir(db, q, corpo) {
  const s = await sistema(db, corpo.id);
  await db.batch([db.prepare('DELETE FROM excecoes WHERE sistema = ?').bind(s.id), db.prepare('DELETE FROM sistemas WHERE id = ?').bind(s.id), anotar(db, q, 'excluiu', s)]);
  return { ok: true };
}

async function atender(request, env) {
  const rota = request.method + ' ' + new URL(request.url).pathname;
  const q = await identificar(request, env);
  const db = await banco(env);
  let corpo = {};
  if (request.method === 'POST') {
    const t = await request.text();
    if (t.length > 50000) throw erro('Pedido grande demais.', 413);
    try { corpo = t ? JSON.parse(t) : {}; } catch (e) { throw erro('Pedido inválido.'); }
    if (!corpo || typeof corpo !== 'object') throw erro('Pedido inválido.');
  }
  if (rota === 'GET /estado') return estado(db, q);
  if (rota === 'POST /liberar') return liberar(db, q);
  if (rota === 'POST /trancar') { await db.prepare('DELETE FROM sessoes WHERE uid = ? AND login = ?').bind(q.uid, q.login).run(); return { ok: true }; }
  if (!(await restam(db, q))) throw erro('Confirme a senha de novo.', 401, 'senha');
  if (rota === 'POST /codigo') return codigo(db, env, q, corpo);
  if (rota.indexOf(' /admin/') > 0) {
    if (!q.admin) throw erro('Só o administrador.', 403);
    if (rota === 'GET /admin/acessos') return acessos(db, q);
    if (rota === 'GET /admin/registro') return { linhas: await todos(db, 'SELECT em, quem, acao, nome, titular, detalhe FROM registro ORDER BY n DESC LIMIT ' + MAX_REGISTRO) };
    if (rota === 'POST /admin/acesso') return mudarAcesso(db, q, corpo);
    if (rota === 'POST /admin/sistemas') return incluir(db, env, q, corpo);
    if (rota === 'POST /admin/editar') return editar(db, q, corpo);
    if (rota === 'POST /admin/excluir') return excluir(db, q, corpo);
  }
  throw erro('Endereço não encontrado.', 404);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
    try { return json(await atender(request, env), 200, origin); }
    catch (e) {
      if (e.status) return json({ erro: e.message, cod: e.cod }, e.status, origin);
      console.error('erro interno:', e && e.message);
      return json({ erro: 'O servidor dos códigos falhou. Tente de novo.' }, 500, origin);
    }
  }
};
