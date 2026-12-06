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

  const obj = await env.ARQ.get(k, { range: request.headers, onlyIf: request.headers });
  if (!obj) return new Response('Arquivo não encontrado.', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  const tipo = h.get('Content-Type') || 'application/octet-stream';
  const nome = (obj.customMetadata && obj.customMetadata.nome) || k.split('/').pop().replace(/^\d{8}-\d{6}-[a-z0-9]{6}-/, '');
  const naTela = d === '0' && TIPOS_NA_TELA.test(tipo);
  h.set('Content-Disposition', (naTela ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(nome));
  if (!naTela) h.set('Content-Type', tipo === 'text/plain' ? tipo : 'application/octet-stream');
  h.set('ETag', obj.httpEtag);
  h.set('Accept-Ranges', 'bytes');
  h.set('Cache-Control', 'private, max-age=600');
  // Sem CSP "sandbox": o Chrome não mostra PDF em documento com sandbox. O que poderia rodar script
  // (HTML, SVG, XML...) nunca chega aqui como inline: vai como anexo e application/octet-stream.
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'no-referrer');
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
  return new Response(obj.body, { status: status, headers: h });
}

// ---------- rotas ----------
async function rotear(request, env, url, origin) {
  const p = url.pathname;
  const m = request.method;

  if (m === 'GET' && p === '/saude') {
    return json({ ok: !!env.ARQ && String(env.CHAVE_LINKS || '').length >= 32, bucket: !!env.ARQ, chaveLinks: String(env.CHAVE_LINKS || '').length >= 32 }, 200, origin, env);
  }
  if (m === 'GET' && p === '/f') return servirArquivo(request, env, url);
  if (!env.ARQ) throw erro('O Worker ainda não está ligado ao bucket R2 (binding ARQ).', 500);

  const quem = await exigirEquipe(request, env);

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
    return json({ ok: true }, 200, origin, env);
  }

  throw erro('Rota não encontrada.', 404);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin, env) });
    const url = new URL(request.url);
    // Navegador de outro site não chama o Worker (o link assinado /f é a exceção: abre em iframe/aba).
    if (origin && !origemOk(origin, env) && url.pathname !== '/f') return json({ error: 'Origem não permitida.' }, 403, origin, env);
    try {
      return await rotear(request, env, url, origin);
    } catch (e) {
      return json({ error: e.status ? e.message : 'Falha no armazenamento: ' + String(e && e.message || e).slice(0, 200) }, e.status || 500, origin, env);
    }
  }
};
