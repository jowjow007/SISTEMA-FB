// ============================================================
// CLOUDFLARE WORKER — andamentos pelo DataJud (CNJ)  ·  portal-fb-datajud  (v410, 23/12/2026)
// ============================================================
// Colado no editor do Cloudflare Workers (dashboard.cloudflare.com), não faz parte do site.
// A Agenda manda o número do processo; o Worker confere quem pediu (login do portal, equipe ativa),
// descobre pelo próprio número em qual tribunal procurar, consulta a API Pública do DataJud e devolve
// os andamentos já organizados. O navegador não consegue chamar o DataJud direto (a API não libera
// CORS), por isso o Worker.
//
// API Pública do DataJud: https://datajud-wiki.cnj.jus.br/api-publica/
//   POST https://api-publica.datajud.cnj.jus.br/api_publica_<tribunal>/_search
//   Authorization: APIKey <chave pública publicada pelo CNJ na wiki; pode mudar a qualquer momento>
// Termo de uso: fins legais e não comerciais; o CNJ não garante precisão nem atualidade (costuma atrasar
// alguns dias e não traz o texto das decisões, só o nome do andamento).
//
// Variáveis (Settings > Variables and Secrets), todas opcionais:
//   DATAJUD_API_KEY      chave pública vigente. Sem ela vale a de baixo (conferida na wiki em 23/12/2026).
//                         Se o CNJ trocar, a Agenda mostra "o CNJ recusou a chave": copie a nova da página
//                         datajud-wiki.cnj.jus.br/api-publica/acesso e cole aqui.
//   FIREBASE_PROJECT_ID  padrão sistema-fb-4cce5.
// Sem bindings: o resultado fica 3 h no cache da própria Cloudflare, para não repetir a consulta ao CNJ
// quando várias pessoas abrem o mesmo processo ("Consultar de novo" pula o cache).
//
// Lógica de leitura do número e de organização dos andamentos adaptada de api/src/cnj.js e
// api/src/datajud.js do Rito (github.com/matheusmongarde/rito), licença MIT:
// Copyright (c) 2026 Matheus Bueno Mongarde e contribuidores do Rito. O software é fornecido
// "como está", sem garantia de qualquer tipo.
// ============================================================

const CHAVE_PUBLICA_PADRAO = 'TXpyMllLSUJIOW84aDU4bldtY2M6ZnQxaTN0WkxRcENaanQzWU9aRGw2dw==';
const BASE = 'https://api-publica.datajud.cnj.jus.br';
const CACHE_SEGUNDOS = 3 * 3600;

const ALLOWED_ORIGINS = [
  'https://portal.fonsecaebraga.com.br',
  'https://jowjow007.github.io'
];

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Vary': 'Origin'
  };
}
function json(obj, status, origin) {
  return new Response(JSON.stringify(obj), { status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, corsHeaders(origin)) });
}

// ---------- número CNJ (Resolução CNJ 65/2008): NNNNNNN-DD.AAAA.J.TR.OOOO ----------
// TR da Justiça Estadual e Eleitoral: UFs em ordem alfabética do nome do estado (01 = Acre ... 27 = Tocantins)
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SE', 'SP', 'TO'];

function digitoVerificador(n, ano, j, tr, origem) {
  const resto = BigInt(n + ano + j + tr + origem + '00') % 97n;
  return String(98n - resto).padStart(2, '0');
}
// Índice do DataJud para o segmento + tribunal (lista: datajud-wiki.cnj.jus.br/api-publica/endpoints). null = fora da API pública (STF, CNJ).
function indiceDataJud(segmento, tr) {
  const t = Number(tr), uf = UFS[t - 1];
  switch (Number(segmento)) {
    case 3: return 'stj';
    case 4: return t >= 1 && t <= 6 ? 'trf' + t : null;
    case 5: return t === 0 ? 'tst' : (t >= 1 && t <= 24 ? 'trt' + t : null);
    case 6: return t === 0 ? 'tse' : (uf ? (uf === 'DF' ? 'tre-dft' : 'tre-' + uf.toLowerCase()) : null);
    case 7: return 'stm';
    case 8: return uf ? (uf === 'DF' ? 'tjdft' : 'tj' + uf.toLowerCase()) : null;
    case 9: return ({ 13: 'tjmmg', 21: 'tjmrs', 26: 'tjmsp' })[t] || null;
    default: return null;
  }
}
function lerNumeroCnj(entrada) {
  const d = String(entrada || '').replace(/\D/g, '');
  if (d.length !== 20) return { erro: 'O número do processo precisa ter 20 dígitos (formato NNNNNNN-DD.AAAA.J.TR.OOOO).' };
  const n = d.slice(0, 7), dv = d.slice(7, 9), ano = d.slice(9, 13), j = d.slice(13, 14), tr = d.slice(14, 16), origem = d.slice(16, 20);
  if (digitoVerificador(n, ano, j, tr, origem) !== dv) return { erro: 'O dígito verificador do número não confere. Confira se o número está certo no cadastro do processo.' };
  const indice = indiceDataJud(j, tr);
  if (!indice) return { erro: Number(j) === 1 ? 'Processos do STF não estão na API pública do DataJud.' : 'Este tribunal não está na API pública do DataJud.' };
  return { limpo: d, indice };
}

// ---------- login do portal (mesma conferência do Worker do Assistente) ----------
function b64urlBytes(s) {
  let b = s.replace(/-/g, '+').replace(/_/g, '/'); while (b.length % 4) b += '=';
  const bin = atob(b), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function verificarIdToken(idToken, projectId) {
  const p = idToken.split('.');
  if (p.length !== 3) throw new Error('Token mal formado.');
  const header = JSON.parse(new TextDecoder().decode(b64urlBytes(p[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlBytes(p[1])));
  const agora = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < agora) throw new Error('Token expirado.');
  if (!payload.iat || payload.iat > agora + 60) throw new Error('Token com data inválida.');
  if (payload.aud !== projectId || payload.iss !== 'https://securetoken.google.com/' + projectId || !payload.sub) throw new Error('Token inválido.');
  const jwks = await (await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')).json();
  const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Chave do token não encontrada.');
  const chave = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, chave, b64urlBytes(p[2]), new TextEncoder().encode(p[0] + '.' + p[1]));
  if (!ok) throw new Error('Assinatura inválida.');
  return payload.sub;
}
// equipe ativa: mesmo critério do isEquipe() das regras do Firestore (lido com o token da própria pessoa)
async function exigirEquipe(request, env) {
  const projectId = env.FIREBASE_PROJECT_ID || 'sistema-fb-4cce5';
  const a = request.headers.get('Authorization') || '';
  const idToken = a.indexOf('Bearer ') === 0 ? a.slice(7).trim() : '';
  if (!idToken) throw Object.assign(new Error('Faça login no portal.'), { status: 401 });
  let uid;
  try { uid = await verificarIdToken(idToken, projectId); }
  catch (e) { throw Object.assign(new Error('Sessão inválida. Recarregue o portal e tente de novo.'), { status: 401 }); }
  const r = await fetch('https://firestore.googleapis.com/v1/projects/' + projectId + '/databases/(default)/documents/users/' + encodeURIComponent(uid),
    { headers: { Authorization: 'Bearer ' + idToken } });
  if (!r.ok) throw Object.assign(new Error('Acesso não liberado.'), { status: 403 });
  const f = (await r.json()).fields || {};
  const role = f.role && f.role.stringValue, acesso = f.acesso && f.acesso.stringValue;
  const abas = (f.tabs && f.tabs.arrayValue && f.tabs.arrayValue.values) || [];
  if (!(['admin', 'gestor', 'membro'].indexOf(role) !== -1 && acesso === 'ativo' && (role === 'admin' || abas.length > 0))) {
    throw Object.assign(new Error('Acesso não liberado.'), { status: 403 });
  }
  return uid;
}

// ---------- DataJud ----------
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));
class ErroCnj extends Error { constructor(m, status, temporario) { super(m); this.status = status; this.temporario = temporario; } }

async function consultarDataJud(limpo, indice, chave) {
  // 429 e "fila cheia" do Elasticsearch são comuns e passam em segundos: até 3 tentativas (espera 1,5 s e 3 s)
  for (let n = 1; ; n++) {
    try { return await umaConsulta(limpo, indice, chave); }
    catch (e) {
      if (!(e instanceof ErroCnj) || !e.temporario || n >= 3) throw e;
      await esperar(1500 * n);
    }
  }
}
async function umaConsulta(limpo, indice, chave) {
  let resp;
  try {
    resp = await fetch(BASE + '/api_publica_' + indice + '/_search', {
      method: 'POST',
      headers: { Authorization: 'APIKey ' + chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: { match: { numeroProcesso: limpo } }, size: 10 }),
      signal: AbortSignal.timeout(50000)   // o DataJud às vezes leva 20-30 s (medido em 23/12/2026)
    });
  } catch (e) { throw new ErroCnj('O DataJud não respondeu a tempo (ele às vezes fica lento). Tente de novo daqui a pouco.', 504, false); }
  const texto = await resp.text();
  if (resp.status === 401 || resp.status === 403) throw new ErroCnj('O CNJ recusou a chave do DataJud (ela pode ter mudado). Avise o administrador do portal.', 502, false);
  if (resp.status === 429) throw new ErroCnj('O DataJud pediu para esperar (muitas consultas). Tente de novo em alguns minutos.', 503, true);
  let j;
  try { j = JSON.parse(texto); } catch (e) { throw new ErroCnj('Resposta inesperada do DataJud (HTTP ' + resp.status + ').', 502, true); }
  if (!resp.ok || j.error) throw new ErroCnj('O DataJud está com erro temporário. Tente de novo em instantes.', 503, true);
  const regs = ((j.hits && j.hits.hits) || []).map((h) => h._source).filter(Boolean);
  // HTTP 200 com parte dos servidores do CNJ falhando e nenhum resultado NÃO quer dizer "não existe"
  if (!regs.length && (j.timed_out || (j._shards && j._shards.failed > 0))) throw new ErroCnj('O DataJud respondeu incompleto. Tente de novo em instantes.', 503, true);
  return regs;
}

// "2026-06-08T14:55:23.378000Z", "2018-10-29T00:00:00.000Z" ou compacto "20181029000000" (horário de Brasília)
function iso(v) {
  if (!v) return null;
  const s = String(v), c = s.match(/^(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?$/);
  const d = c ? new Date(c[1] + '-' + c[2] + '-' + c[3] + 'T' + (c[4] || '00') + ':' + (c[5] || '00') + ':' + (c[6] || '00') + '-03:00') : new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}
const GRAUS = { G1: '1º grau', G2: '2º grau', JE: 'Juizado Especial', TR: 'Turma Recursal', SUP: 'Tribunal Superior', TRU: 'Turma Regional de Uniformização', TNU: 'Turma Nacional de Uniformização', CJF: 'Conselho da Justiça Federal' };

// junta os registros (um por grau/instância) num formato só
function organizar(regs, indice) {
  if (!regs.length) return { encontrado: false, tribunal: indice.toUpperCase() };
  const ord = regs.slice().sort((a, b) => String(b.dataHoraUltimaAtualizacao || '').localeCompare(String(a.dataHoraUltimaAtualizacao || '')));
  const p = ord[0];
  const assuntos = [], vistos = {};
  regs.forEach((r) => (r.assuntos || []).forEach((a) => (Array.isArray(a) ? a : [a]).forEach((x) => {
    if (x && x.nome && !vistos[x.codigo]) { vistos[x.codigo] = 1; assuntos.push(x.nome); }
  })));
  const movs = [], repetido = {};
  regs.forEach((r) => (r.movimentos || []).forEach((m) => {
    const data = iso(m && m.dataHora);
    if (!data || !m.nome) return;
    const compl = (m.complementosTabelados || []).map((c) => c && (c.nome || c.descricao)).filter(Boolean).join(' · ');
    const chave = data + '|' + m.nome + '|' + compl;
    if (repetido[chave]) return; repetido[chave] = 1;
    movs.push({ data, nome: String(m.nome).slice(0, 300), compl: compl.slice(0, 300), orgao: (m.orgaoJulgador && m.orgaoJulgador.nome) || '', grau: GRAUS[r.grau] || r.grau || '' });
  }));
  movs.sort((a, b) => b.data.localeCompare(a.data));
  return {
    encontrado: true,
    tribunal: indice.toUpperCase(),
    classe: (p.classe && p.classe.nome) || '',
    sistema: (p.sistema && p.sistema.nome && !/inv[aá]lido/i.test(p.sistema.nome)) ? p.sistema.nome : '',   // o CNJ às vezes manda "Inválido"
    formato: (p.formato && p.formato.nome) || '',
    orgao: (p.orgaoJulgador && p.orgaoJulgador.nome) || '',
    grau: GRAUS[p.grau] || p.grau || '',
    graus: ord.map((r) => ({ grau: GRAUS[r.grau] || r.grau || '', orgao: (r.orgaoJulgador && r.orgaoJulgador.nome) || '', classe: (r.classe && r.classe.nome) || '', atualizadoEm: iso(r.dataHoraUltimaAtualizacao) })),
    assuntos,
    ajuizamento: (iso(p.dataAjuizamento) || '').slice(0, 10),
    sigilo: Number.isInteger(p.nivelSigilo) ? p.nivelSigilo : 0,
    atualizadoEm: iso(p.dataHoraUltimaAtualizacao),
    movimentos: movs.slice(0, 1500)
  };
}

export default {
  async fetch(request, env, ctx) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(origin) });
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'Origem não autorizada.' }, 403, origin);
    if (request.method !== 'POST') return json({ error: 'Método não suportado.' }, 405, origin);

    try { await exigirEquipe(request, env); }
    catch (e) { return json({ error: e.message }, e.status || 401, origin); }

    let pedido;
    try { pedido = await request.json(); } catch (e) { return json({ error: 'Pedido inválido.' }, 400, origin); }
    const num = lerNumeroCnj(pedido && pedido.numero);
    if (num.erro) return json({ error: num.erro }, 400, origin);

    // cache da Cloudflare por número (3 h); "Consultar de novo" manda novo: true
    const cache = caches.default;
    const chaveCache = new Request('https://portal-fb-datajud.cache/' + num.indice + '/' + num.limpo);
    if (!pedido.novo) {
      const guardado = await cache.match(chaveCache);
      if (guardado) {
        const corpo = await guardado.json();
        corpo.doCache = true;
        return json(corpo, 200, origin);
      }
    }
    try {
      const regs = await consultarDataJud(num.limpo, num.indice, env.DATAJUD_API_KEY || CHAVE_PUBLICA_PADRAO);
      const corpo = organizar(regs, num.indice);
      corpo.consultadoEm = new Date().toISOString();
      const guardar = new Response(JSON.stringify(corpo), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'max-age=' + CACHE_SEGUNDOS } });
      if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(chaveCache, guardar)); else await cache.put(chaveCache, guardar);
      return json(corpo, 200, origin);
    } catch (e) {
      return json({ error: e.message || 'Falha ao consultar o DataJud.' }, e.status || 502, origin);
    }
  }
};
