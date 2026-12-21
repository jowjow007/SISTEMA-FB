// ============================================================
// CLOUDFLARE WORKER — ponte entre o Portal e a API do Asaas
// ============================================================
// Este código NÃO roda no navegador nem faz parte do site do GitHub Pages.
// Ele é colado no editor do Cloudflare Workers (dashboard.cloudflare.com),
// num Worker novo chamado "portal-fb-asaas". É o único lugar onde a chave da
// API do Asaas existe, guardada como Secret. O navegador só fala com este
// Worker e nunca vê a chave.
//
// FASE 1 — SÓ LEITURA: este Worker nunca cria, altera nem exclui nada no
// Asaas. Ele só consulta cobranças e clientes. Mesmo assim, prefira uma
// chave do ambiente de testes (sandbox) até a conferência terminar.
//
// Quem pode usar (confere o ID token do Firebase e lê o cadastro com o
// próprio token da pessoa — as regras do Firestore valem também aqui):
//   /status e /cobrancas            -> só ADMIN do portal com acesso ativo;
//   /financeiro/status e /cobrancas -> o dono (sócio administrador do
//                                      Financeiro) e quem ele liberou no
//                                      Financeiro como sócio ou gestor.
//
// Variáveis (Settings > Variables and Secrets):
//   ASAAS_API_KEY       (Secret, obrigatório) — chave de Integrações > Chaves
//                        de API do Asaas. A de teste começa com "$aact_hmlg_",
//                        a de produção com "$aact_prod_".
//   FIREBASE_PROJECT_ID (texto, opcional) — padrão sistema-fb-4cce5.
//   ASAAS_AMBIENTE      (texto, opcional) — "teste" só para chave antiga que
//                        não começa com aact_hmlg_ / aact_prod_.
// O ambiente (teste ou produção) sai da própria chave: não há como apontar
// uma chave de teste para a produção por engano.
//
// Rotas (todas GET e exigem "Authorization: Bearer <ID token do Firebase>"):
//   /status     -> ambiente e saldo da conta (confere se a chave funciona)
//   /cobrancas  -> cobranças vencidas e a vencer, com nome e CPF/CNPJ do
//                  cliente, no mesmo formato que a planilha exportada
//   /financeiro/status                         -> ambiente e saldo
//   /financeiro/cobrancas?inicio=AAAA-MM-DD&fim=AAAA-MM-DD
//                  -> todas as cobranças com vencimento OU pagamento no
//                     período (qualquer situação), com as colunas da
//                     planilha de cobranças do Asaas, para a importação do
//                     Financeiro (que confere tudo antes de gravar)
//   /financeiro/inadimplentes
//                  -> só as cobranças VENCIDAS (todas, sem período), com
//                     nome, CPF/CNPJ, e-mail e telefone do cliente, para o
//                     painel de inadimplentes do Financeiro
// ============================================================

const ALLOWED_ORIGINS = [
  'https://portal.fonsecaebraga.com.br',
  'https://jowjow007.github.io'
];

const BASE_PRODUCAO = 'https://api.asaas.com/v3';
const BASE_TESTE = 'https://api-sandbox.asaas.com/v3';
const POR_PAGINA = 100;          // máximo aceito pelo Asaas
const MAX_PAGINAS = 30;          // 3.000 cobranças por situação; acima disso avisa
const SITUACOES = ['OVERDUE', 'PENDING'];
const CLIENTES_EM_PARALELO = 5;
const EMAIL_DONO = 'jonathan@fonsecaebraga.com.br';   // o mesmo travado nas regras do Firestore
const PERFIS_FINANCEIRO_ASAAS = ['socio', 'gestor'];  // quem importa no Financeiro
const MAX_DIAS_FINANCEIRO = 370;

// Nomes iguais aos da planilha do Asaas, para o relatório tratar do mesmo jeito.
const NOME_SITUACAO = {
  PENDING: 'Aguardando pagamento',
  OVERDUE: 'Vencida',
  RECEIVED: 'Recebida',
  CONFIRMED: 'Confirmada',
  RECEIVED_IN_CASH: 'Recebida em dinheiro',
  REFUNDED: 'Estornada',
  REFUND_REQUESTED: 'Estorno solicitado',
  REFUND_IN_PROGRESS: 'Estorno em processamento',
  CHARGEBACK_REQUESTED: 'Chargeback recebido',
  CHARGEBACK_DISPUTE: 'Em disputa de chargeback',
  AWAITING_CHARGEBACK_REVERSAL: 'Disputa vencida, aguardando repasse',
  DUNNING_REQUESTED: 'Em processo de negativação',
  DUNNING_RECEIVED: 'Recuperada',
  AWAITING_RISK_ANALYSIS: 'Pagamento em análise'
};
const NOME_TIPO = { BOLETO: 'Boleto Bancário', PIX: 'Pix', CREDIT_CARD: 'Cartão de Crédito', DEBIT_CARD: 'Cartão de Débito', UNDEFINED: 'Perguntar ao Cliente', TRANSFER: 'Transferência', DEPOSIT: 'Depósito' };

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : 'null',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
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

function erro(msg, status) { return Object.assign(new Error(msg), { status: status || 400 }); }

function base64urlToBytes(b64url) {
  let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// Mesma verificação dos Workers do Assistente IA e do ZapSign.
async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Token mal formado.');
  const header = JSON.parse(new TextDecoder().decode(base64urlToBytes(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(base64urlToBytes(parts[1])));
  const signature = base64urlToBytes(parts[2]);
  const signedData = new TextEncoder().encode(parts[0] + '.' + parts[1]);
  const now = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp < now) throw new Error('Token expirado.');
  if (!payload.iat || payload.iat > now + 60) throw new Error('Token com data inválida.');
  if (payload.aud !== projectId) throw new Error('Token de outro projeto.');
  if (payload.iss !== 'https://securetoken.google.com/' + projectId) throw new Error('Emissor inválido.');
  if (!payload.sub) throw new Error('Token sem uid.');
  const jwkResp = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  const jwk = ((await jwkResp.json()).keys || []).find(function (k) { return k.kid === header.kid; });
  if (!jwk) throw new Error('Chave pública não encontrada.');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!(await crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, key, signature, signedData))) throw new Error('Assinatura inválida.');
  return payload;
}

async function lerDoc(projectId, idToken, caminho) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + projectId + '/databases/(default)/documents/' + caminho;
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + idToken } });
  if (!r.ok) return null;
  return (await r.json()).fields || {};
}

async function identificar(request, env) {
  const projectId = env.FIREBASE_PROJECT_ID || 'sistema-fb-4cce5';
  const auth = request.headers.get('Authorization') || '';
  const idToken = auth.indexOf('Bearer ') === 0 ? auth.slice(7).trim() : '';
  if (!idToken) throw erro('Faça login no portal.', 401);
  let payload;
  try { payload = await verifyFirebaseIdToken(idToken, projectId); }
  catch (e) { throw erro('Sessão inválida. Recarregue o portal e tente de novo.', 401); }
  const uid = payload.sub;
  const f = await lerDoc(projectId, idToken, 'users/' + encodeURIComponent(uid));
  if (!f) throw erro('Acesso não liberado.', 403);
  return {
    uid: uid, projectId: projectId, idToken: idToken,
    email: String(payload.email || '').toLowerCase(),
    role: f.role && f.role.stringValue,
    acesso: f.acesso && f.acesso.stringValue
  };
}

async function exigirAdmin(request, env) {
  const q = await identificar(request, env);
  if (q.role !== 'admin' || q.acesso !== 'ativo') throw erro('A ligação com o Asaas está liberada só para o administrador.', 403);
  return q.uid;
}

// Financeiro: o dono sempre; os demais só com a liberação (financeiroAcesso/{uid}) ativa de sócio ou gestor.
async function exigirFinanceiro(request, env) {
  const q = await identificar(request, env);
  if (q.acesso !== 'ativo' || ['admin', 'gestor', 'membro'].indexOf(q.role) === -1) throw erro('Acesso não liberado.', 403);
  if (q.email === EMAIL_DONO) return q.uid;
  const a = await lerDoc(q.projectId, q.idToken, 'financeiroAcesso/' + encodeURIComponent(q.uid));
  const ativo = a && a.ativo && a.ativo.booleanValue === true;
  const perfil = a && a.perfil && a.perfil.stringValue;
  if (!ativo || PERFIS_FINANCEIRO_ASAAS.indexOf(perfil) === -1) throw erro('Buscar no Asaas é só para sócios e gestores do Financeiro.', 403);
  return q.uid;
}

function ambiente(env) {
  const chave = String(env.ASAAS_API_KEY || '');
  if (/^\$?aact_hmlg_/.test(chave)) return { nome: 'teste', base: BASE_TESTE };
  if (/^\$?aact_prod_/.test(chave)) return { nome: 'producao', base: BASE_PRODUCAO };
  // Chaves antigas não trazem o ambiente no começo: vale a variável ASAAS_AMBIENTE.
  return env.ASAAS_AMBIENTE === 'teste' ? { nome: 'teste', base: BASE_TESTE } : { nome: 'producao', base: BASE_PRODUCAO };
}

// Só GET: o Worker não tem nenhum caminho que altere dados no Asaas.
async function asaas(env, caminho) {
  const r = await fetch(ambiente(env).base + caminho, {
    method: 'GET',
    headers: {
      'access_token': env.ASAAS_API_KEY,
      'User-Agent': 'portal-fb',
      'Accept': 'application/json'
    }
  });
  const txt = await r.text();
  let data;
  try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = null; }
  if (!r.ok) {
    const msgAsaas = data && Array.isArray(data.errors) && data.errors[0] && data.errors[0].description;
    if (r.status === 401) throw erro('O Asaas recusou a chave (401). Confira o Secret ASAAS_API_KEY no Worker.', 502);
    if (r.status === 429) throw erro('O Asaas pediu para esperar (limite de consultas). Tente de novo em alguns minutos.', 503);
    throw erro('Erro do Asaas (' + r.status + ')' + (msgAsaas ? ': ' + msgAsaas : '.'), 502);
  }
  return data;
}

async function listarTudo(env, caminho, params) {
  const itens = [];
  let truncado = false;
  for (let pagina = 0; pagina < MAX_PAGINAS; pagina++) {
    const q = new URLSearchParams(Object.assign({}, params, { limit: String(POR_PAGINA), offset: String(pagina * POR_PAGINA) }));
    const d = await asaas(env, caminho + '?' + q.toString());
    const lote = (d && d.data) || [];
    itens.push.apply(itens, lote);
    if (!d || !d.hasMore || !lote.length) return { itens: itens, truncado: false };
    if (pagina === MAX_PAGINAS - 1) truncado = true;
  }
  return { itens: itens, truncado: truncado };
}

async function buscarClientes(env, ids, comContato) {
  const mapa = {};
  let i = 0;
  async function trabalhador() {
    while (i < ids.length) {
      const id = ids[i++];
      try {
        const c = await asaas(env, '/customers/' + encodeURIComponent(id));
        mapa[id] = { nome: String((c && c.name) || '').trim(), doc: String((c && c.cpfCnpj) || '').replace(/\D/g, '') };
        if (comContato) {
          const email = String((c && c.email) || '').trim().slice(0, 120);
          mapa[id].email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
          mapa[id].telefone = String((c && (c.mobilePhone || c.phone)) || '').replace(/\D/g, '').slice(0, 13);
        }
      } catch (e) {
        if (e.status === 503) throw e;      // limite do Asaas: melhor parar e avisar
        mapa[id] = { nome: '', doc: '', email: '', telefone: '' };   // cliente excluído ou sem acesso: segue com o id
      }
    }
  }
  const n = Math.min(CLIENTES_EM_PARALELO, ids.length);
  const trabalhadores = [];
  for (let k = 0; k < n; k++) trabalhadores.push(trabalhador());
  await Promise.all(trabalhadores);
  return mapa;
}

function idValido(id) { return /^[A-Za-z0-9_-]{1,60}$/.test(id || ''); }

async function cobrancasEmAberto(env) {
  const todas = [];
  let truncado = false;
  for (const situacao of SITUACOES) {
    const r = await listarTudo(env, '/payments', { status: situacao });
    todas.push.apply(todas, r.itens);
    truncado = truncado || r.truncado;
  }
  // Cobranças excluídas não vêm na lista; ainda assim, ignora qualquer "deleted".
  const vivas = todas.filter(function (p) { return p && !p.deleted && idValido(p.customer); });
  const ids = Array.from(new Set(vivas.map(function (p) { return p.customer; })));
  const clientes = await buscarClientes(env, ids);
  const lista = vivas.map(function (p) {
    const c = clientes[p.customer] || { nome: '', doc: '' };
    return {
      id: String(p.id || ''),
      clienteId: p.customer,
      nome: c.nome || ('Cliente ' + p.customer),
      doc: c.doc,
      vencimento: p.originalDueDate || p.dueDate || '',
      vencimentoAtual: p.dueDate || '',
      valor: typeof p.originalValue === 'number' && p.originalValue > 0 ? p.originalValue : p.value,
      situacao: NOME_SITUACAO[p.status] || String(p.status || ''),
      situacaoCodigo: String(p.status || ''),
      identificador: String(p.invoiceNumber || p.id || ''),
      tipo: NOME_TIPO[p.billingType] || String(p.billingType || ''),
      descricao: String(p.description || '').slice(0, 300),
      link: /^https:\/\/[a-z0-9.-]*asaas\.com\//i.test(p.invoiceUrl || '') ? p.invoiceUrl : ''
    };
  });
  return { cobrancas: lista, clientes: ids.length, truncado: truncado };
}

// Só as vencidas (OVERDUE), com o contato do cliente, para o painel de inadimplentes.
async function cobrancasVencidas(env) {
  const r = await listarTudo(env, '/payments', { status: 'OVERDUE' });
  const vivas = r.itens.filter(function (p) { return p && !p.deleted && idValido(p.customer); });
  const ids = Array.from(new Set(vivas.map(function (p) { return p.customer; })));
  const clientes = await buscarClientes(env, ids, true);
  const lista = vivas.map(function (p) {
    const c = clientes[p.customer] || { nome: '', doc: '', email: '', telefone: '' };
    return {
      id: String(p.id || ''),
      clienteId: p.customer,
      nome: c.nome || ('Cliente ' + p.customer),
      doc: c.doc,
      email: c.email || '',
      telefone: c.telefone || '',
      vencimento: p.originalDueDate || p.dueDate || '',
      vencimentoAtual: p.dueDate || '',
      valor: typeof p.originalValue === 'number' && p.originalValue > 0 ? p.originalValue : num(p.value),
      fatura: String(p.invoiceNumber || p.id || ''),
      forma: NOME_TIPO[p.billingType] || String(p.billingType || ''),
      tipoCobranca: p.subscription ? 'Recorrente' : (p.installment ? 'Parcelada' : 'Avulsa'),
      parcela: p.installmentNumber ? String(p.installmentNumber) : '',
      descricao: String(p.description || '').slice(0, 300),
      criadaEm: /^\d{4}-\d{2}-\d{2}/.test(p.dateCreated || '') ? p.dateCreated.slice(0, 10) : '',
      link: /^https:\/\/[a-z0-9.-]*asaas\.com\//i.test(p.invoiceUrl || '') ? p.invoiceUrl : ''
    };
  });
  return { vencidas: lista, clientes: ids.length, truncado: r.truncado };
}

function dataValida(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return false;
  const t = Date.parse(d + 'T00:00:00Z');
  return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}
function br(d) { return /^\d{4}-\d{2}-\d{2}/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : ''; }
function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

// Todas as cobranças com vencimento OU pagamento no período, já com as colunas da planilha do Asaas.
async function cobrancasDoPeriodo(env, inicio, fim) {
  const porVenc = await listarTudo(env, '/payments', { 'dueDate[ge]': inicio, 'dueDate[le]': fim });
  const porPag = await listarTudo(env, '/payments', { 'paymentDate[ge]': inicio, 'paymentDate[le]': fim });
  const unicas = new Map();
  porVenc.itens.concat(porPag.itens).forEach(function (p) { if (p && p.id && !p.deleted && idValido(p.customer)) unicas.set(p.id, p); });
  const vivas = Array.from(unicas.values());
  const ids = Array.from(new Set(vivas.map(function (p) { return p.customer; })));
  const clientes = await buscarClientes(env, ids);
  const linhas = vivas.map(function (p) {
    const c = clientes[p.customer] || { nome: '', doc: '' };
    return {
      'Identificador': String(p.invoiceNumber || p.id || ''),
      'Identificador externo': String(p.externalReference || '').slice(0, 120),
      'Nome': c.nome || ('Cliente ' + p.customer),
      'CPF ou CNPJ': c.doc,
      'Descrição': String(p.description || '').slice(0, 500),
      'Valor': num(p.value),
      'Valor original': num(p.originalValue),
      'Valor Líquido': num(p.netValue),
      'Forma de pagamento': NOME_TIPO[p.billingType] || String(p.billingType || ''),
      'Tipo de cobrança': p.subscription ? 'Recorrente' : (p.installment ? 'Parcelada' : 'Avulsa'),
      'Situação': NOME_SITUACAO[p.status] || String(p.status || ''),
      'Vencimento': br(p.dueDate),
      'Vencimento original': br(p.originalDueDate),
      'Data de Pagamento': br(p.paymentDate || p.clientPaymentDate),
      'Data de confirmação': br(p.confirmedDate),
      'Data de crédito': br(p.creditDate),
      'Data estimada de crédito': br(p.estimatedCreditDate),
      'Data de criação': br(p.dateCreated),
      'Número da fatura': String(p.invoiceNumber || ''),
      'Número da parcela': p.installmentNumber ? String(p.installmentNumber) : '',
      'Identificador do parcelamento': idValido(p.installment) ? p.installment : '',
      'Número do Boleto': String(p.nossoNumero || '')
    };
  });
  return { linhas: linhas, clientes: ids.length, truncado: porVenc.truncado || porPag.truncado };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (request.method === 'OPTIONS') return new Response(null, { headers: corsHeaders(origin) });
    if (!ALLOWED_ORIGINS.includes(origin)) return json({ error: 'Origem não autorizada.' }, 403, origin);
    if (request.method !== 'GET') return json({ error: 'Esta ponte só faz consultas.' }, 405, origin);
    if (!env.ASAAS_API_KEY) return json({ error: 'Chave do Asaas não configurada no Worker (Secret ASAAS_API_KEY).' }, 500, origin);

    try {
      const url = new URL(request.url);
      const p = url.pathname.replace(/\/+$/, '') || '/';

      if (p === '/financeiro/status' || p === '/financeiro/cobrancas' || p === '/financeiro/inadimplentes') {
        await exigirFinanceiro(request, env);
        if (p === '/financeiro/inadimplentes') {
          const r = await cobrancasVencidas(env);
          return json(Object.assign({ ambiente: ambiente(env).nome, geradoEm: new Date().toISOString() }, r), 200, origin);
        }
        if (p === '/financeiro/status') {
          const saldo = await asaas(env, '/finance/balance');
          return json({ ambiente: ambiente(env).nome, saldo: saldo && typeof saldo.balance === 'number' ? saldo.balance : null }, 200, origin);
        }
        const inicio = url.searchParams.get('inicio') || '', fim = url.searchParams.get('fim') || '';
        if (!dataValida(inicio) || !dataValida(fim) || fim < inicio) throw erro('Período inválido (use inicio e fim no formato AAAA-MM-DD).', 400);
        if ((Date.parse(fim) - Date.parse(inicio)) / 86400000 > MAX_DIAS_FINANCEIRO) throw erro('Período longo demais: busque no máximo 12 meses por vez.', 400);
        const r = await cobrancasDoPeriodo(env, inicio, fim);
        return json(Object.assign({ ambiente: ambiente(env).nome, inicio: inicio, fim: fim, geradoEm: new Date().toISOString() }, r), 200, origin);
      }

      await exigirAdmin(request, env);

      if (p === '/status') {
        const saldo = await asaas(env, '/finance/balance');
        return json({ ambiente: ambiente(env).nome, saldo: saldo && typeof saldo.balance === 'number' ? saldo.balance : null }, 200, origin);
      }

      if (p === '/cobrancas') {
        const r = await cobrancasEmAberto(env);
        return json(Object.assign({ ambiente: ambiente(env).nome, geradoEm: new Date().toISOString() }, r), 200, origin);
      }

      return json({ error: 'Rota não encontrada.' }, 404, origin);
    } catch (e) {
      return json({ error: e.message || 'Erro.' }, e.status || 500, origin);
    }
  }
};
