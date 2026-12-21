// ============================================================
// CLOUDFLARE WORKER — armazenamento dos arquivos dos clientes (R2)
// ============================================================
// Este código NÃO roda no navegador nem faz parte do site do GitHub Pages.
// Ele é colado no editor do Cloudflare Workers, num Worker chamado
// "portal-fb-arquivos", ligado ao bucket R2 "portal-fb-arquivos".
// O bucket é PRIVADO: ninguém acessa os arquivos sem passar por aqui.
//
// Quem pode usar: equipe do portal (admin, gestor, membro) com acesso ativo
// e com a aba "arquivos" liberada (o admin sempre). Confere o ID token do
// Firebase e lê users/{uid} com o próprio token da pessoa (as regras do
// Firestore valem). Clientes, síndicos e conselheiros nunca passam.
//
// Configuração (Settings > Bindings / Variables and Secrets):
//   ARQ          (R2 bucket binding, obrigatório) — bucket portal-fb-arquivos
//   CHAVE_LINKS  (Secret, obrigatório) — texto aleatório com 40+ caracteres;
//                 assina os links temporários de abrir/baixar
//   FIREBASE_PROJECT_ID (texto, opcional) — padrão sistema-fb-4cce5
//   (Só nos testes locais: MODO_EMULADOR=1 e FIRESTORE_EMULADOR=http://127.0.0.1:8080,
//    aceitos apenas com projeto "demo-…". Nunca configure isso no Cloudflare.)
//
// Rotas (as que mudam algo exigem "Authorization: Bearer <ID token do Firebase>"):
//   GET  /saude                      -> confere a configuração (sem login)
//   POST /enviar?k=CHAVE             -> envia um arquivo de até 95 MB (corpo = arquivo)
//   POST /mpu/iniciar   {k,tipo,nome} -> começa envio em partes (arquivos grandes)
//   PUT  /mpu/parte?k=&u=&n=         -> envia a parte n (corpo = pedaço do arquivo)
//   POST /mpu/concluir  {k,u,partes} -> junta as partes
//   POST /mpu/cancelar  {k,u}        -> desiste do envio em partes
//   POST /link          {k,baixar}   -> link de 15 min para abrir/baixar
//   GET  /f?k=&e=&d=&s=              -> o arquivo (link assinado; aceita Range p/ vídeo)
//   POST /apagar        {k}          -> apaga de vez (só admin; a lixeira é no portal)
//
// Links públicos (v369) — para o ChatGPT (ou outra pessoa) ler arquivos SEM login, como num link do Drive:
//   POST /publico/criar     {titulo,tipo,origem,itens,dias,quem} -> cria o link (dias 1/7/30; 0 = sem prazo, só admin)
//   POST /publico/listar    {}                -> links ativos (os vencidos são apagados aqui)
//   POST /publico/atualizar {token,itens}     -> refaz a lista de um link de PASTA (o portal faz sozinho)
//   POST /publico/revogar   {token}           -> desliga o link (quem criou ou o admin)
//   POST /publico/sem       {ks:[...]}        -> tira arquivos de todos os links (arquivo foi para a lixeira)
//   GET  /p/{token}                           -> página com a lista (?formato=texto = texto puro); 1 arquivo só = o arquivo
//   GET  /p/{token}/{id}/{nome}               -> um arquivo do link (aceita Range)
// O link fica guardado no próprio bucket, em _pub/{token} (fora do padrão c/..., então /f nunca serve isso).
//
// Busca no texto (v380) — precisa do binding D1 "TXT" (banco portal-fb-textos); sem ele as rotas avisam e o resto funciona:
//   POST /textos/gravar {id,k,nome,texto}   -> guarda o texto tirado do PDF (o portal extrai no navegador)
//   POST /textos/lidos  {depois}            -> ids já lidos (de 20 mil em 20 mil), para o indexador pular
//   POST /textos/buscar {q,cli}             -> até 60 arquivos com o trecho onde a palavra aparece
//   POST /textos/resumo {}                  -> quantos arquivos têm texto
//   POST /textos/numeros {numeros:[...]}    -> (só admin, v388) arquivos em cujo texto aparece cada nº de processo (até 40 por vez)
//   POST /textos/contar {itens:[{id,numeros}]} -> (só admin, v389) quantas vezes cada nº aparece no texto de cada arquivo (até 10 arquivos)
// Repetidos (v380, só admin):
//   POST /admin/objetos {cursor}            -> 1000 objetos do bucket por vez (chave, tamanho, etag) para achar cópias iguais
// O código do link tem 128 bits aleatórios; os buscadores são avisados para não indexar (X-Robots-Tag).
// ============================================================

const ALLOWED_ORIGINS = [
  'https://portal.fonsecaebraga.com.br',
  'https://jowjow007.github.io'
];
const ORIGEM_TESTE = 'http://127.0.0.1:8765';
const TAB_ID = 'arquivos';
const CORPO_MAX = 95 * 1024 * 1024;              // limite de um pedido (o Cloudflare aceita 100 MB)
const ARQUIVO_MAX = 5 * 1024 * 1024 * 1024;      // 5 GB por arquivo
const LINK_SEGUNDOS = 15 * 60;
// c/{cliente}/{caso ou "geral"}/{categoria}/{AAAAMMDD-HHMMSS}-{6 letras}-{nome do arquivo}
const RE_CHAVE = /^c\/[A-Za-z0-9_-]{1,80}\/[A-Za-z0-9_-]{1,80}\/[a-z]{3,20}\/\d{8}-\d{6}-[a-z0-9]{6}-[^\/\\\u0000-\u001f\u007f]{1,180}$/;
// abrem na tela; o resto sempre baixa (HTML/SVG nunca rodam no endereço do Worker)
const TIPOS_NA_TELA = /^(application\/pdf|image\/(png|jpe?g|gif|webp|bmp)|video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|mp4|ogg|wav|webm|x-m4a|aac)|text\/plain)$/i;
// baixam com o tipo verdadeiro (ajuda o ChatGPT a ler Word/Excel); nenhum deles roda script no navegador
const TIPOS_ESCRITORIO = /^(application\/(msword|rtf|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.[a-z.]+|vnd\.oasis\.opendocument\.[a-z.]+|zip)|text\/csv)$/i;
// arquivos que vieram sem tipo (ex.: do Drive): o tipo pela extensão
const TIPO_POR_EXT = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
  txt: 'text/plain', csv: 'text/csv', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/x-m4a',
  ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', doc: 'application/msword', rtf: 'application/rtf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ppt: 'application/vnd.ms-powerpoint',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', zip: 'application/zip'
};
const PUB = '_pub/';
const RE_TOKEN = /^[A-Za-z0-9_-]{22}$/;
const RE_ID = /^[A-Za-z0-9_-]{1,40}$/;
const PUB_MAX_ITENS = 3000;
const PUB_DIAS = [1, 7, 30, 0];
const TEXTO_MAX = 200000;          // caracteres guardados por arquivo

// ---------- busca no texto (D1 com FTS5) ----------
let TXT_PRONTO = false;
async function txt(env) {
  if (!env.TXT) throw erro('A busca no texto ainda não está ligada (falta o banco D1 "TXT" no Worker).', 501);
  if (!TXT_PRONTO) {
    await env.TXT.batch([
      env.TXT.prepare("CREATE VIRTUAL TABLE IF NOT EXISTS textos USING fts5(id UNINDEXED, cli UNINDEXED, nome, texto, tokenize = 'unicode61 remove_diacritics 2')"),
      env.TXT.prepare('CREATE TABLE IF NOT EXISTS lidos (id TEXT PRIMARY KEY, k TEXT NOT NULL, chars INTEGER NOT NULL, em INTEGER NOT NULL)'),
      env.TXT.prepare('CREATE INDEX IF NOT EXISTS lidos_k ON lidos (k)')
    ]);
    // v382: r = rowid do texto na tabela textos (apagar por rowid é instantâneo; "WHERE id = ?" varre a tabela inteira)
    try { await env.TXT.prepare('ALTER TABLE lidos ADD COLUMN r INTEGER').run(); } catch (e) { /* já existe */ }
    TXT_PRONTO = true;
  }
  return env.TXT;
}
// D1 sobrecarregado ("overloaded"/"Too many resources"): espera um pouco e tenta de novo; se continuar, devolve 503 (o portal espera e repete)
async function comFolego(fn) {
  for (let i = 0; ; i++) {
    try { return await fn(); }
    catch (e) {
      const m = String(e && e.message || e);
      if (!/overloaded|Too many resources|busy|locked/i.test(m)) throw e;
      if (i >= 2) throw erro('Banco de textos ocupado, tente em instantes.', 503);
      await new Promise(function (r) { setTimeout(r, 1500 * (i + 1)); });
    }
  }
}
// "contrato de locação" -> "contrato" "de" "locacao"* (todas as palavras, a última pode estar pela metade)
function consultaFts(q) {
  const ps = String(q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 2; }).slice(0, 8);
  if (!ps.length) return '';
  return ps.map(function (w, i) { return '"' + w + '"' + (i === ps.length - 1 && w.length >= 3 ? '*' : ''); }).join(' ');
}
async function rotasTexto(p, request, env, origin, quem) {
  const b = await lerJson(request);
  const db = await txt(env);
  if (p === '/textos/gravar') {
    const id = String(b.id || '');
    if (!RE_ID.test(id)) throw erro('Ficha inválida.');
    const k = chaveValida(b.k);
    if (!(await env.ARQ.head(k))) throw erro('Arquivo não encontrado no armazenamento.', 404);
    const texto = String(b.texto == null ? '' : b.texto).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/[ \t]+/g, ' ').slice(0, TEXTO_MAX);
    const cli = k.split('/')[1];
    const ant = await db.prepare('SELECT r FROM lidos WHERE id = ?').bind(id).first();
    const passos = [];
    if (ant) passos.push(ant.r != null ? db.prepare('DELETE FROM textos WHERE rowid = ?').bind(ant.r) : db.prepare('DELETE FROM textos WHERE id = ?').bind(id));
    passos.push(db.prepare('INSERT INTO textos (id, cli, nome, texto) VALUES (?, ?, ?, ?)').bind(id, cli, limpar(b.nome, 200), texto));
    passos.push(db.prepare('INSERT OR REPLACE INTO lidos (id, k, chars, em, r) VALUES (?, ?, ?, ?, last_insert_rowid())').bind(id, k, texto.trim().length, Date.now()));
    await comFolego(function () { return db.batch(passos); });
    return json({ ok: true, chars: texto.trim().length }, 200, origin, env);
  }
  if (p === '/textos/lidos') {
    const r = await db.prepare('SELECT id FROM lidos WHERE id > ? ORDER BY id LIMIT 20000').bind(String(b.depois || '')).all();
    return json({ ids: (r.results || []).map(function (x) { return x.id; }) }, 200, origin, env);
  }
  if (p === '/textos/resumo') {
    const r = await db.prepare('SELECT COUNT(*) AS n, SUM(CASE WHEN chars >= 50 THEN 1 ELSE 0 END) AS comTexto FROM lidos').first();
    return json({ lidos: (r && r.n) || 0, comTexto: (r && r.comTexto) || 0 }, 200, origin, env);
  }
  if (p === '/textos/buscar') {
    const q = consultaFts(b.q);
    if (!q) return json({ itens: [] }, 200, origin, env);
    const cli = b.cli ? String(b.cli) : '';
    if (cli && !/^[A-Za-z0-9_-]{1,80}$/.test(cli)) throw erro('Cliente inválido.');
    const sql = "SELECT id, cli, snippet(textos, 3, '[[', ']]', '…', 16) AS trecho FROM textos WHERE textos MATCH ?" + (cli ? ' AND cli = ?' : '') + ' ORDER BY rank LIMIT 60';
    const st = cli ? db.prepare(sql).bind(q, cli) : db.prepare(sql).bind(q);
    const r = await st.all();
    return json({ itens: (r.results || []).map(function (x) { return { id: x.id, cli: x.cli, trecho: String(x.trecho || '').slice(0, 400) }; }) }, 200, origin, env);
  }
  if (p === '/textos/numeros') {
    // v388: em quais arquivos aparece o nº de cada processo (CNJ, com ou sem pontuação) — para o Organizar ligar arquivo → processo
    if (!quem.admin) throw erro('Só o administrador.', 403);
    const nums = (Array.isArray(b.numeros) ? b.numeros : []).map(function (x) { return String(x || '').replace(/\D/g, ''); })
      .filter(function (d) { return d.length === 20; }).slice(0, 40);
    const res = [];
    for (const d of nums) {
      const frase = [d.slice(0, 7), d.slice(7, 9), d.slice(9, 13), d.slice(13, 14), d.slice(14, 16), d.slice(16)].join(' ');
      const r = await comFolego(function () { return db.prepare('SELECT id FROM textos WHERE textos MATCH ? LIMIT 3000').bind('"' + frase + '" OR "' + d + '"').all(); });
      res.push({ n: d, ids: (r.results || []).map(function (x) { return x.id; }) });
    }
    return json({ itens: res }, 200, origin, env);
  }
  if (p === '/textos/contar') {
    // v389: quantas vezes cada nº aparece no texto de cada arquivo (para escolher entre vários processos citados)
    if (!quem.admin) throw erro('Só o administrador.', 403);
    const pedidos = (Array.isArray(b.itens) ? b.itens : []).slice(0, 10);
    const res = {};
    for (const it of pedidos) {
      const id = String(it && it.id || '');
      if (!RE_ID.test(id)) continue;
      const nums = (Array.isArray(it.numeros) ? it.numeros : []).map(function (x) { return String(x || '').replace(/\D/g, ''); }).filter(function (d) { return d.length === 20; }).slice(0, 30);
      if (!nums.length) continue;
      // acha a linha pelo próprio índice (MATCH dos números) e só então filtra pelo id: "WHERE id = ?" sozinho varreria a tabela
      const q = nums.map(function (d) { return '"' + [d.slice(0, 7), d.slice(7, 9), d.slice(9, 13), d.slice(13, 14), d.slice(14, 16), d.slice(16)].join(' ') + '" OR "' + d + '"'; }).join(' OR ');
      const ant = await db.prepare('SELECT r FROM lidos WHERE id = ?').bind(id).first();
      const row = await comFolego(function () { return db.prepare('SELECT rowid AS r, texto FROM textos WHERE textos MATCH ? AND id = ? LIMIT 1').bind(q, id).first(); });
      if (!row) continue;
      if (ant && ant.r == null) { try { await db.prepare('UPDATE lidos SET r = ? WHERE id = ?').bind(row.r, id).run(); } catch (e) { /* fica para depois */ } }
      const dig = String(row.texto || '').replace(/\D/g, '');
      const c = {};
      nums.forEach(function (d) { let k = 0, i = dig.indexOf(d); while (i >= 0) { k++; i = dig.indexOf(d, i + 20); } c[d] = k; });
      res[id] = c;
    }
    return json({ contagens: res }, 200, origin, env);
  }
  if (p === '/textos/termos') {
    // v400: em quais arquivos de um cliente aparece uma frase (ex.: o nome da parte contrária) — para o Organizar ligar arquivo → processo
    if (!quem.admin) throw erro('Só o administrador.', 403);
    const pedidos = (Array.isArray(b.itens) ? b.itens : []).slice(0, 20);
    const res = [];
    for (const it of pedidos) {
      const ws = String(it && it.frase || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).slice(0, 8);
      const clis = (Array.isArray(it && it.clis) ? it.clis : []).map(String).filter(function (c) { return /^[A-Za-z0-9_-]{1,80}$/.test(c); }).slice(0, 20);
      const k = String(it && it.k || '').slice(0, 200);
      if (!ws.length || ws.join('').length < 4 || !clis.length) { res.push({ k: k, ids: [] }); continue; }
      const sql = 'SELECT id FROM textos WHERE textos MATCH ? AND cli IN (' + clis.map(function () { return '?'; }).join(',') + ') LIMIT 2000';
      const args = ['"' + ws.join(' ') + '"'].concat(clis);
      const r = await comFolego(function () { return db.prepare(sql).bind(...args).all(); });
      res.push({ k: k, ids: (r.results || []).map(function (x) { return x.id; }) });
    }
    return json({ itens: res }, 200, origin, env);
  }
  throw erro('Rota não encontrada.', 404);
}

function erro(msg, status) { return Object.assign(new Error(msg), { status: status || 400 }); }

function emulador(env) {
  return env.MODO_EMULADOR === '1' && String(env.FIREBASE_PROJECT_ID || '').indexOf('demo-') === 0;
}

function origemOk(origin, env) {
  return ALLOWED_ORIGINS.includes(origin) || (emulador(env) && origin === ORIGEM_TESTE);
}

function corsHeaders(origin, env) {
  return {
    'Access-Control-Allow-Origin': origemOk(origin, env) ? origin : 'null',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Nome',
    'Access-Control-Max-Age': '600',
    'Vary': 'Origin'
  };
}

function json(obj, status, origin, env) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, corsHeaders(origin, env))
  });
}

function b64urlParaBytes(s) {
  let b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function bytesParaB64url(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------- login (mesma verificação dos Workers do Assistente e do ZapSign) ----------
let JWK_CACHE = { ate: 0, chaves: [] };
async function chavesGoogle() {
  if (Date.now() < JWK_CACHE.ate && JWK_CACHE.chaves.length) return JWK_CACHE.chaves;
  const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  const chaves = (await r.json()).keys || [];
  JWK_CACHE = { ate: Date.now() + 60 * 60 * 1000, chaves: chaves };
  return chaves;
}

async function verificarToken(idToken, projectId, env) {
  const partes = idToken.split('.');
  if (partes.length !== 3) throw new Error('Token mal formado.');
  const header = JSON.parse(new TextDecoder().decode(b64urlParaBytes(partes[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlParaBytes(partes[1])));
  const agora = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < agora) throw new Error('Token expirado.');
  if (!payload.iat || payload.iat > agora + 60) throw new Error('Token com data inválida.');
  if (payload.aud !== projectId) throw new Error('Token de outro projeto.');
  if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw new Error('Emissor inválido.');
  if (!payload.sub) throw new Error('Token sem uid.');
  if (emulador(env)) return payload.sub;   // emulador do Auth: token sem assinatura, só em projeto demo-
  const jwk = (await chavesGoogle()).find(function (k) { return k.kid === header.kid; });
  if (!jwk) throw new Error('Chave pública não encontrada.');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, b64urlParaBytes(partes[2]), new TextEncoder().encode(partes[0] + '.' + partes[1]));
  if (!ok) throw new Error('Assinatura inválida.');
  return payload.sub;
}

// Permissão guardada por 60 s, para o envio em partes não ler o cadastro a cada pedaço.
const PERM_CACHE = new Map();
async function exigirEquipe(request, env) {
  const projectId = env.FIREBASE_PROJECT_ID || 'sistema-fb-4cce5';
  const auth = request.headers.get('Authorization') || '';
  const idToken = auth.indexOf('Bearer ') === 0 ? auth.slice(7).trim() : '';
  if (!idToken) throw erro('Faça login no portal.', 401);
  let uid;
  try { uid = await verificarToken(idToken, projectId, env); }
  catch (e) { throw erro('Sessão inválida. Recarregue o portal e tente de novo.', 401); }
  const guardado = PERM_CACHE.get(uid);
  if (guardado && guardado.ate > Date.now()) return guardado.quem;
  const base = emulador(env) ? String(env.FIRESTORE_EMULADOR || 'http://127.0.0.1:8080').replace(/\/+$/, '') : 'https://firestore.googleapis.com';
  const r = await fetch(base + '/v1/projects/' + projectId + '/databases/(default)/documents/users/' + encodeURIComponent(uid), { headers: { Authorization: 'Bearer ' + idToken } });
  if (!r.ok) throw erro('Acesso não liberado.', 403);
  const f = (await r.json()).fields || {};
  const role = f.role && f.role.stringValue;
  const acesso = f.acesso && f.acesso.stringValue;
  const abas = ((f.tabs && f.tabs.arrayValue && f.tabs.arrayValue.values) || []).map(function (v) { return v.stringValue; });
  const admin = role === 'admin';
  const pode = acesso === 'ativo' && (admin || (['gestor', 'membro'].includes(role) && abas.includes(TAB_ID)));
  if (!pode) throw erro('Sem acesso aos arquivos dos clientes. Peça a liberação da aba ao administrador.', 403);
  const quem = { uid: uid, admin: admin };
  PERM_CACHE.set(uid, { ate: Date.now() + 60 * 1000, quem: quem });
  if (PERM_CACHE.size > 500) PERM_CACHE.clear();
  return quem;
}

// ---------- validações ----------
function chaveValida(k) {
  if (typeof k !== 'string' || !RE_CHAVE.test(k)) throw erro('Endereço de arquivo inválido.');
  return k;
}
function limpar(s, max) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }
function tipoValido(t) {
  t = limpar(t, 120).toLowerCase();
  return /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(t) ? t : 'application/octet-stream';
}
function tamanhoDoPedido(request) {
  const n = Number(request.headers.get('Content-Length'));
  if (!Number.isFinite(n) || n <= 0) throw erro('Arquivo vazio ou sem tamanho informado.');
  if (n > CORPO_MAX) throw erro('Pedaço maior que 95 MB.', 413);
  return n;
}
async function naoExiste(env, k) {
  if (await env.ARQ.head(k)) throw erro('Já existe um arquivo com esse endereço.', 409);
}
async function lerJson(request) {
  try { return await request.json(); } catch (e) { throw erro('Pedido inválido.'); }
}

// ---------- links assinados ----------
async function assinar(env, texto) {
  const segredo = env.CHAVE_LINKS || '';
  if (segredo.length < 32) throw erro('O Worker ainda não tem a CHAVE_LINKS configurada.', 500);
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return bytesParaB64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(texto)));
}
function iguais(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function servirArquivo(request, env, url) {
  const k = url.searchParams.get('k') || '';
  const e = Number(url.searchParams.get('e'));
  const d = url.searchParams.get('d') === '1' ? '1' : '0';
  const s = url.searchParams.get('s') || '';
  if (!RE_CHAVE.test(k) || !Number.isFinite(e)) return new Response('Link inválido.', { status: 400 });
  if (e < Math.floor(Date.now() / 1000)) return new Response('Este link expirou. Abra o arquivo de novo pelo portal.', { status: 410, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  if (!iguais(await assinar(env, k + '\n' + e + '\n' + d), s)) return new Response('Link inválido.', { status: 403 });

  return responderObjeto(request, env, k, d === '1', 'private, max-age=600');
}

// Entrega o arquivo k do bucket (link assinado /f ou link público /p). PDF, imagem, vídeo, áudio e texto abrem na tela;
// Word/Excel baixam com o tipo verdadeiro; o resto (HTML, SVG, XML...) sempre baixa como application/octet-stream.
async function responderObjeto(request, env, k, baixar, cache, extras) {
  const obj = await env.ARQ.get(k, { range: request.headers, onlyIf: request.headers });
  if (!obj) return new Response('Arquivo não encontrado.', { status: 404, headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8' }, extras || {}) });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  const nome = (obj.customMetadata && obj.customMetadata.nome) || k.split('/').pop().replace(/^\d{8}-\d{6}-[a-z0-9]{6}-/, '');
  let tipo = (h.get('Content-Type') || '').toLowerCase();
  if (!tipo || tipo === 'application/octet-stream') {
    const ext = (nome.toLowerCase().match(/\.([a-z0-9]{2,5})$/) || [])[1];
    tipo = (ext && TIPO_POR_EXT[ext]) || 'application/octet-stream';
  }
  const naTela = !baixar && TIPOS_NA_TELA.test(tipo);
  h.set('Content-Disposition', (naTela ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(nome));
  if (tipo === 'text/plain') h.set('Content-Type', 'text/plain; charset=utf-8');
  else h.set('Content-Type', naTela || TIPOS_ESCRITORIO.test(tipo) ? tipo : 'application/octet-stream');
  h.set('ETag', obj.httpEtag);
  h.set('Accept-Ranges', 'bytes');
  h.set('Cache-Control', cache);
  // Sem CSP "sandbox": o Chrome não mostra PDF em documento com sandbox. O que poderia rodar script
  // (HTML, SVG, XML...) nunca chega aqui como inline: vai como anexo e application/octet-stream.
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'no-referrer');
  Object.keys(extras || {}).forEach(function (x) { h.set(x, extras[x]); });
  const origin = request.headers.get('Origin') || '';
  if (origemOk(origin, env)) { h.set('Access-Control-Allow-Origin', origin); h.set('Vary', 'Origin'); }
  if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers: h });   // onlyIf (If-None-Match) não mudou
  let status = 200;
  if (obj.range && request.headers.get('Range')) {
    const ini = obj.range.offset != null ? obj.range.offset : obj.size - obj.range.suffix;
    const tam = obj.range.length != null ? obj.range.length : (obj.range.suffix != null ? obj.range.suffix : obj.size - ini);
    h.set('Content-Range', 'bytes ' + ini + '-' + (ini + tam - 1) + '/' + obj.size);
    h.set('Content-Length', String(tam));
    status = 206;
  } else {
    h.set('Content-Length', String(obj.size));
  }
  return new Response(request.method === 'HEAD' ? null : obj.body, { status: status, headers: h });
}

// ---------- links públicos ----------
const SEM_INDICE = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer' };

function novoToken() {
  return bytesParaB64url(crypto.getRandomValues(new Uint8Array(16)));   // 22 caracteres
}
function itensValidos(lista) {
  if (!Array.isArray(lista)) throw erro('Lista de arquivos inválida.');
  if (lista.length > PUB_MAX_ITENS) throw erro('No máximo ' + PUB_MAX_ITENS + ' arquivos por link.');
  const vistos = new Set();
  const out = [];
  lista.forEach(function (x) {
    x = x || {};
    const id = String(x.id || '');
    if (!RE_ID.test(id)) throw erro('Arquivo com código inválido.');
    if (vistos.has(id)) return;
    vistos.add(id);
    out.push({ id: id, k: chaveValida(x.k), nome: limpar(x.nome, 200) || 'arquivo', tam: Math.max(0, Math.round(Number(x.tam) || 0)),
      grupo: limpar(x.grupo, 300) });
  });
  return out;
}
function origemValida(o) {
  if (!o) return null;
  const cli = String(o.cli || ''), pasta = String(o.pasta || '');
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(cli) || !/^[A-Za-z0-9_-]{1,80}$/.test(pasta)) throw erro('Pasta inválida.');
  return { cli: cli, pasta: pasta };
}
async function lerLink(env, token) {
  if (!RE_TOKEN.test(token || '')) return null;
  const o = await env.ARQ.get(PUB + token);
  if (!o) return null;
  try { return await o.json(); } catch (e) { return null; }
}
async function gravarLink(env, L) {
  await env.ARQ.put(PUB + L.token, JSON.stringify(L), {
    httpMetadata: { contentType: 'application/json' },
    customMetadata: { expira: String(L.expira || 0), criadoPor: L.criadoPor }
  });
}
function vencido(L) { return !!L.expira && L.expira < Math.floor(Date.now() / 1000); }
async function todosLinks(env) {
  const objs = [];
  let cursor;
  do {
    const r = await env.ARQ.list({ prefix: PUB, limit: 1000, cursor: cursor, include: ['customMetadata'] });
    r.objects.forEach(function (o) { objs.push(o); });
    cursor = r.truncated ? r.cursor : null;
  } while (cursor && objs.length < 5000);
  const agora = Math.floor(Date.now() / 1000);
  const links = [];
  for (let i = 0; i < objs.length; i += 25) {
    const lote = await Promise.all(objs.slice(i, i + 25).map(async function (o) {
      const exp = Number(o.customMetadata && o.customMetadata.expira) || 0;
      if (exp && exp < agora) { await env.ARQ.delete(o.key); return null; }   // vencido: some de vez
      const L = await lerLink(env, o.key.slice(PUB.length));
      return L && !vencido(L) ? L : null;
    }));
    lote.forEach(function (L) { if (L) links.push(L); });
  }
  return links;
}
function resumoLink(L, base) {
  return { token: L.token, url: base + '/p/' + L.token, titulo: L.titulo, tipo: L.tipo, origem: L.origem || null,
    criadoPor: L.criadoPor, criadoPorNome: L.criadoPorNome, criadoEm: L.criadoEm, atualizadoEm: L.atualizadoEm, expira: L.expira || 0,
    itens: L.itens.map(function (x) { return { id: x.id, k: x.k, nome: x.nome, tam: x.tam, grupo: x.grupo }; }) };
}

function urlItem(base, L, x) { return base + '/p/' + L.token + '/' + x.id + '/' + encodeURIComponent(x.nome); }
function dataBr(ms) {
  const d = new Date(ms);
  return d.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + ' ' + d.toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
}
function tamBr(b) {
  b = Number(b) || 0;
  if (b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' KB';
  if (b < 1073741824) return (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
  return (b / 1073741824).toFixed(2).replace('.', ',') + ' GB';
}
function escH(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

function paginaLink(L, base, formato) {
  const validade = L.expira ? 'link válido até ' + dataBr(L.expira * 1000) : 'link sem prazo de validade';
  const quando = 'lista atualizada em ' + dataBr(L.atualizadoEm || L.criadoEm);
  if (formato === 'texto') {
    const linhas = [L.titulo, L.itens.length + ' arquivo(s) · ' + quando + ' · ' + validade];
    let grupo = null;
    L.itens.forEach(function (x, i) {
      if ((x.grupo || '') !== grupo) { grupo = x.grupo || ''; linhas.push(''); if (grupo) linhas.push('## ' + grupo); }
      linhas.push((i + 1) + '. ' + x.nome + ' (' + tamBr(x.tam) + ')', '   ' + urlItem(base, L, x));
    });
    return new Response(linhas.join('\n') + '\n', { headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, SEM_INDICE) });
  }
  let corpo = '', grupo = null, n = 0;
  L.itens.forEach(function (x) {
    if ((x.grupo || '') !== grupo) {
      if (grupo !== null) corpo += '</ol>';
      grupo = x.grupo || '';
      corpo += (grupo ? '<h2>' + escH(grupo) + '</h2>' : '') + '<ol start="' + (n + 1) + '">';
    }
    n++;
    corpo += '<li><a href="' + escH(urlItem(base, L, x)) + '">' + escH(x.nome) + '</a> <small>' + escH(tamBr(x.tam)) + '</small></li>';
  });
  if (grupo !== null) corpo += '</ol>';
  const html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="robots" content="noindex,nofollow,noarchive"><title>' + escH(L.titulo) + '</title><style>' +
    'body{font:15px/1.5 "Segoe UI",system-ui,sans-serif;max-width:860px;margin:28px auto;padding:0 18px;color:#241c1b;background:#f7f4f0}' +
    'h1{font:600 1.4rem Georgia,serif;margin:0 0 4px}h2{font-size:.85rem;text-transform:uppercase;letter-spacing:.05em;color:#7d716b;margin:22px 0 6px}' +
    'p{color:#7d716b;margin:0 0 6px;font-size:.85rem}ol{padding-left:30px;margin:0}li{margin:3px 0}a{color:#9a2d26}small{color:#7d716b}' +
    '</style></head><body><h1>' + escH(L.titulo) + '</h1><p>' + L.itens.length + ' arquivo(s) · ' + escH(quando) + ' · ' + escH(validade) + '</p>' +
    '<p>Documentos confidenciais compartilhados por link. A mesma lista em texto: <a href="' + escH(base + '/p/' + L.token + '?formato=texto') + '">versão em texto</a>.</p>' +
    (corpo || '<p>Nenhum arquivo neste link.</p>') + '</body></html>';
  return new Response(html, { headers: Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    'X-Content-Type-Options': 'nosniff' }, SEM_INDICE) });
}

function textoPub(msg, status) {
  return new Response(msg, { status: status, headers: Object.assign({ 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }, SEM_INDICE) });
}

async function servirPublico(request, env, url) {
  const partes = url.pathname.split('/');   // ['', 'p', token, id?, nome?]
  const L = await lerLink(env, partes[2] || '');
  if (!L) return textoPub('Link não encontrado ou desligado.', 404);
  if (vencido(L)) { await env.ARQ.delete(PUB + L.token); return textoPub('Este link expirou. Peça um link novo ao escritório.', 410); }
  const base = url.origin;
  const id = partes[3] || '';
  if (!id) {
    if (L.tipo === 'arquivo' && L.itens.length === 1 && url.searchParams.get('formato') !== 'texto') return responderObjeto(request, env, L.itens[0].k, false, 'private, max-age=300', SEM_INDICE);
    return paginaLink(L, base, url.searchParams.get('formato'));
  }
  const x = L.itens.find(function (i) { return i.id === id; });
  if (!x) return textoPub('Este arquivo não faz mais parte do link.', 404);
  return responderObjeto(request, env, x.k, url.searchParams.get('baixar') === '1', 'private, max-age=300', SEM_INDICE);
}

async function rotasPublico(p, request, env, url, origin, quem) {
  const b = await lerJson(request);
  const base = url.origin;
  if (p === '/publico/criar') {
    const dias = Number(b.dias);
    if (PUB_DIAS.indexOf(dias) < 0) throw erro('Validade inválida.');
    if (dias === 0 && !quem.admin) throw erro('Só o administrador cria link sem prazo.', 403);
    const tipo = ['arquivo', 'pasta', 'selecao'].indexOf(b.tipo) >= 0 ? b.tipo : 'selecao';
    const itens = itensValidos(b.itens);
    if (!itens.length && tipo !== 'pasta') throw erro('Nenhum arquivo para compartilhar.');
    if (tipo === 'arquivo' && itens.length !== 1) throw erro('Link de arquivo leva um arquivo só.');
    const agora = Date.now();
    const L = { v: 1, token: novoToken(), titulo: limpar(b.titulo, 200) || 'Arquivos', tipo: tipo,
      origem: tipo === 'pasta' ? origemValida(b.origem) : null, itens: itens,
      criadoPor: quem.uid, criadoPorNome: limpar(b.quem, 120), criadoEm: agora, atualizadoEm: agora,
      expira: dias ? Math.floor(agora / 1000) + dias * 86400 : 0 };
    if (tipo === 'pasta' && !L.origem) throw erro('Link de pasta sem a pasta.');
    await gravarLink(env, L);
    return json(resumoLink(L, base), 200, origin, env);
  }
  if (p === '/publico/listar') {
    const links = await todosLinks(env);
    links.sort(function (a, c) { return c.criadoEm - a.criadoEm; });
    return json({ links: links.map(function (L) { return resumoLink(L, base); }) }, 200, origin, env);
  }
  if (p === '/publico/atualizar') {
    const L = await lerLink(env, b.token);
    if (!L || vencido(L)) throw erro('Link não encontrado.', 404);
    if (L.tipo !== 'pasta') throw erro('Só link de pasta se atualiza.');
    L.itens = itensValidos(b.itens);
    if (b.titulo) L.titulo = limpar(b.titulo, 200) || L.titulo;
    L.atualizadoEm = Date.now();
    await gravarLink(env, L);
    return json(resumoLink(L, base), 200, origin, env);
  }
  if (p === '/publico/revogar') {
    const L = await lerLink(env, b.token);
    if (!L) return json({ ok: true }, 200, origin, env);
    if (!quem.admin && L.criadoPor !== quem.uid) throw erro('Só quem criou o link (ou o administrador) pode desligá-lo.', 403);
    await env.ARQ.delete(PUB + L.token);
    return json({ ok: true }, 200, origin, env);
  }
  if (p === '/publico/sem') {
    const ks = new Set((Array.isArray(b.ks) ? b.ks : []).slice(0, 5000).map(String));
    if (!ks.size) return json({ ok: true, mudou: 0 }, 200, origin, env);
    let mudou = 0;
    for (const L of await todosLinks(env)) {
      const antes = L.itens.length;
      L.itens = L.itens.filter(function (x) { return !ks.has(x.k); });
      if (L.itens.length === antes) continue;
      mudou++;
      if (!L.itens.length && L.tipo !== 'pasta') await env.ARQ.delete(PUB + L.token);
      else { L.atualizadoEm = Date.now(); await gravarLink(env, L); }
    }
    return json({ ok: true, mudou: mudou }, 200, origin, env);
  }
  throw erro('Rota não encontrada.', 404);
}

// ---------- rotas ----------
async function rotear(request, env, url, origin) {
  const p = url.pathname;
  const m = request.method;

  if (m === 'GET' && p === '/saude') {
    return json({ ok: !!env.ARQ && String(env.CHAVE_LINKS || '').length >= 32, bucket: !!env.ARQ, chaveLinks: String(env.CHAVE_LINKS || '').length >= 32, textos: !!env.TXT }, 200, origin, env);
  }
  if ((m === 'GET' || m === 'HEAD') && p === '/f') return servirArquivo(request, env, url);
  if (!env.ARQ) throw erro('O Worker ainda não está ligado ao bucket R2 (binding ARQ).', 500);
  if ((m === 'GET' || m === 'HEAD') && p.indexOf('/p/') === 0) return servirPublico(request, env, url);

  const quem = await exigirEquipe(request, env);

  if (m === 'POST' && p.indexOf('/publico/') === 0) return rotasPublico(p, request, env, url, origin, quem);
  if (m === 'POST' && p.indexOf('/textos/') === 0) return rotasTexto(p, request, env, origin, quem);

  if (m === 'POST' && p === '/admin/objetos') {
    if (!quem.admin) throw erro('Só o administrador.', 403);
    const b = await lerJson(request);
    const r = await env.ARQ.list({ prefix: 'c/', limit: 1000, cursor: b.cursor ? String(b.cursor) : undefined });
    return json({ itens: r.objects.map(function (o) { return { k: o.key, t: o.size, e: o.etag }; }), cursor: r.truncated ? r.cursor : '' }, 200, origin, env);
  }

  if (m === 'POST' && p === '/enviar') {
    const k = chaveValida(url.searchParams.get('k'));
    const n = tamanhoDoPedido(request);
    await naoExiste(env, k);
    const nome = limpar(decodeURIComponent(request.headers.get('X-Nome') || ''), 200) || k.split('/').pop();
    const obj = await env.ARQ.put(k, request.body, {
      httpMetadata: { contentType: tipoValido(request.headers.get('Content-Type')) },
      customMetadata: { nome: nome, enviadoPor: quem.uid }
    });
    return json({ ok: true, tamanho: obj ? obj.size : n }, 200, origin, env);
  }

  if (m === 'POST' && p === '/mpu/iniciar') {
    const b = await lerJson(request);
    const k = chaveValida(b.k);
    if (!(Number(b.tamanho) > 0) || Number(b.tamanho) > ARQUIVO_MAX) throw erro('Arquivo acima de 5 GB.', 413);
    await naoExiste(env, k);
    const mpu = await env.ARQ.createMultipartUpload(k, {
      httpMetadata: { contentType: tipoValido(b.tipo) },
      customMetadata: { nome: limpar(b.nome, 200) || k.split('/').pop(), enviadoPor: quem.uid }
    });
    return json({ uploadId: mpu.uploadId }, 200, origin, env);
  }

  if (m === 'PUT' && p === '/mpu/parte') {
    const k = chaveValida(url.searchParams.get('k'));
    const u = url.searchParams.get('u') || '';
    const n = Number(url.searchParams.get('n'));
    if (!u || !Number.isInteger(n) || n < 1 || n > 10000) throw erro('Parte inválida.');
    tamanhoDoPedido(request);
    const parte = await env.ARQ.resumeMultipartUpload(k, u).uploadPart(n, request.body);
    return json({ n: parte.partNumber, etag: parte.etag }, 200, origin, env);
  }

  if (m === 'POST' && p === '/mpu/concluir') {
    const b = await lerJson(request);
    const k = chaveValida(b.k);
    const partes = Array.isArray(b.partes) ? b.partes : [];
    if (!b.u || !partes.length || partes.length > 10000) throw erro('Partes inválidas.');
    const lista = partes.map(function (x) { return { partNumber: Number(x.n), etag: String(x.etag || '') }; })
      .sort(function (a, c) { return a.partNumber - c.partNumber; });
    const obj = await env.ARQ.resumeMultipartUpload(k, String(b.u)).complete(lista);
    return json({ ok: true, tamanho: obj.size }, 200, origin, env);
  }

  if (m === 'POST' && p === '/mpu/cancelar') {
    const b = await lerJson(request);
    const k = chaveValida(b.k);
    if (!b.u) throw erro('Envio inválido.');
    try { await env.ARQ.resumeMultipartUpload(k, String(b.u)).abort(); } catch (e) {}
    return json({ ok: true }, 200, origin, env);
  }

  if (m === 'POST' && p === '/link') {
    const b = await lerJson(request);
    const k = chaveValida(b.k);
    if (!(await env.ARQ.head(k))) throw erro('Arquivo não encontrado no armazenamento.', 404);
    const e = Math.floor(Date.now() / 1000) + LINK_SEGUNDOS;
    const d = b.baixar ? '1' : '0';
    const s = await assinar(env, k + '\n' + e + '\n' + d);
    return json({ url: url.origin + '/f?k=' + encodeURIComponent(k) + '&e=' + e + '&d=' + d + '&s=' + s, expira: e }, 200, origin, env);
  }

  if (m === 'POST' && p === '/apagar') {
    if (!quem.admin) throw erro('Só o administrador apaga arquivos de vez.', 403);
    const b = await lerJson(request);
    const k = chaveValida(b.k);
    await env.ARQ.delete(k);
    if (env.TXT) { try { const db = await txt(env); const r = await db.prepare('SELECT id, r FROM lidos WHERE k = ?').bind(k).all();
      for (const x of (r.results || [])) await db.batch([x.r != null ? db.prepare('DELETE FROM textos WHERE rowid = ?').bind(x.r) : db.prepare('DELETE FROM textos WHERE id = ?').bind(x.id), db.prepare('DELETE FROM lidos WHERE id = ?').bind(x.id)]); } catch (e) {} }
    return json({ ok: true }, 200, origin, env);
  }

  throw erro('Rota não encontrada.', 404);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    const url = new URL(request.url);
    // Navegador de outro site não chama o Worker (o link assinado /f e o link público /p são a exceção).
    if (origin && !origemOk(origin, env) && url.pathname !== '/f' && url.pathname.indexOf('/p/') !== 0) return json({ error: 'Origem não permitida.' }, 403, origin, env);
    try {
      return await rotear(request, env, url, origin);
    } catch (e) {
      return json({ error: e.status ? e.message : 'Falha no armazenamento: ' + String(e && e.message || e).slice(0, 200) }, e.status || 500, origin, env);
    }
  }
};
