// Repositório com cache em memória e armazenamento trocável.
// - Toda gravação passa por commit(): verificação de permissão, bloqueio de período fechado, trilha de
//   auditoria encadeada por hash e gravação atômica no armazenamento.
// - Leituras são síncronas a partir do cache (relatórios instantâneos).
// - Armazenamento: IndexedDB (db-idb.js, testes e versão local) ou o Firestore do Portal (db-firestore.js),
//   escolhido com usarBackend() antes de init(). As regras de negócio não mudam com o armazenamento.

import { sha256, clone, uid } from './util.js';
import { nowISO } from './dates.js';
import { criarBackendIndexedDB } from './db-idb.js';

const DB_VERSION = 1;

/** Stores carregados em memória. `emp: true` = registro pertence a uma pessoa jurídica (empresaId). */
export const STORES = {
  empresas: { emp: false },
  usuarios: { emp: false },
  config: { emp: false },
  contas: { emp: true },
  categorias: { emp: true },
  centros: { emp: true },
  pessoas: { emp: true },
  contratos: { emp: true },
  projetos: { emp: true },
  formas: { emp: true },
  tags: { emp: true },
  titulos: { emp: true },
  movimentos: { emp: true },
  recorrencias: { emp: true },
  parcelamentos: { emp: true },
  extrato: { emp: true },
  cobrancas: { emp: true },
  conciliacoes: { emp: true },
  importacoes: { emp: true },
  perfisImportacao: { emp: true },
  regras: { emp: true },
  metas: { emp: true },
  fechamentos: { emp: true },
  aprovacoes: { emp: true },
  regrasRepasse: { emp: true },
  repasses: { emp: true },
  patrimonio: { emp: true },
};
/** Stores não carregados em memória (volumosos). */
export const LAZY = {
  auditoria: { indexes: [['ts', 'ts'], ['entidadeId', 'entidadeId'], ['empresaId', 'empresaId']] },
  arquivos: { indexes: [['importacaoId', 'importacaoId']] },
  anexos: { indexes: [['entidadeId', 'entidadeId'], ['empresaId', 'empresaId']] },
};
/** Stores cuja gravação não gera auditoria (preferências de interface). */
const NO_AUDIT = new Set(['config']);
/** Configurações gerais são auditadas (preferências de interface não). */
const CONFIG_AUDITADA = new Set(['geral', 'integracoes']);
const HEAD_INICIAL = { hash: '0'.repeat(64), seq: 0 };

export class PermissionError extends Error { constructor(msg) { super(msg); this.name = 'PermissionError'; } }
export class PeriodoFechadoError extends Error { constructor(msg) { super(msg); this.name = 'PeriodoFechadoError'; } }
export class ValidationError extends Error { constructor(msg) { super(msg); this.name = 'ValidationError'; } }

let backend = null;
const cache = {};
const listeners = new Set();
const ctx = { user: null, empresaId: null, consolidado: false, empresasPermitidas: null };
let guardFn = () => !!ctx.user;

/** Escolhe o armazenamento (antes de init). Sem escolha, usa o IndexedDB deste navegador. */
export function usarBackend(b) { backend = b; }
export function nomeBackend() { return backend?.nome || 'local'; }

export async function init() {
  if (!backend) backend = criarBackendIndexedDB({ stores: STORES, lazy: LAZY });
  const dados = await backend.carregar({ stores: STORES, lazy: LAZY, aoMudar: aplicarRemoto });
  for (const n of Object.keys(STORES)) cache[n] = new Map((dados[n] || []).map(r => [r.id, r]));
}

/** Mudanças feitas por outra pessoa (Firestore em tempo real): atualiza o cache e avisa as telas. */
function aplicarRemoto(mudancas) {
  const tocados = new Set();
  for (const { store, upserts = [], removidos = [] } of mudancas) {
    if (!cache[store]) continue;
    for (const r of upserts) cache[store].set(r.id, r);
    for (const id of removidos) cache[store].delete(id);
    tocados.add(store);
  }
  if (tocados.size) emit([...tocados]);
}

// ---------- Contexto ----------
export function setContext(partial) { Object.assign(ctx, partial); }
export function getContext() { return ctx; }
export function setGuard(fn) { guardFn = fn; }
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit(stores) { for (const fn of listeners) { try { fn(stores); } catch (e) { console.error(e); } } }

// ---------- Leitura ----------
export function get(store, id) { return id ? (cache[store]?.get(id) || null) : null; }
/** Todos os registros do store, restritos à(s) empresa(s) do contexto atual quando aplicável. */
export function all(store, { todasEmpresas = false } = {}) {
  const m = cache[store];
  if (!m) return [];
  const arr = [...m.values()];
  if (!STORES[store]?.emp || todasEmpresas) return arr;
  if (ctx.consolidado && ctx.empresasPermitidas) return arr.filter(r => ctx.empresasPermitidas.includes(r.empresaId));
  return arr.filter(r => r.empresaId === ctx.empresaId);
}
export function count(store) { return cache[store] ? cache[store].size : 0; }
// Preferências pessoais (painel, favoritos, última empresa, alertas dispensados): no Portal ficam só neste
// navegador — assim quem tem perfil de leitura também as guarda, e uma não sobrescreve a de outra pessoa.
const PREF_PESSOAL = /^(dash2|favoritos|ultimaEmpresa|alertas-dispensados):/;
function prefLocal(id) { return backend && backend.nome !== 'local' && PREF_PESSOAL.test(id); }
export function getConfig(id, fallback = null) {
  if (prefLocal(id)) {
    try { const v = localStorage.getItem('ffb-pref:' + id); if (v !== null) return JSON.parse(v); } catch (e) { /* segue */ }
  }
  const r = get('config', id); return r ? r.valor : fallback;
}

// ---------- Períodos fechados ----------
const CAMPOS_LIVRES_TITULO = new Set(['obs', 'tags', 'anexos', 'atualizadoEm', 'atualizadoPor', 'historicoCobranca']);
// O original de um estorno feito em período posterior recebe apenas a marca do estorno.
const CAMPOS_LIVRES_MOV = new Set(['obs', 'anexos', 'estornadoPorId']);
function mesFechado(empresaId, data) {
  if (!data) return false;
  const id = `${empresaId}:${data.slice(0, 7)}`;
  const f = cache.fechamentos?.get(id);
  return !!(f && f.status === 'fechado');
}
function checarPeriodo(op, old) {
  const store = op.store;
  if (store !== 'movimentos' && store !== 'titulos' && store !== 'extrato' && store !== 'conciliacoes') return;
  const nv = op.type === 'put' ? op.value : null;
  const emp = (nv || old)?.empresaId;
  const dataDe = (r) => !r ? null : (store === 'titulos' ? (r.competencia || r.vencimento) : (r.data || null));
  if ((store === 'titulos' || store === 'movimentos') && old && nv) {
    const livres = store === 'titulos' ? CAMPOS_LIVRES_TITULO : CAMPOS_LIVRES_MOV;
    const mudou = Object.keys({ ...old, ...nv }).some(k => !livres.has(k) && JSON.stringify(old[k]) !== JSON.stringify(nv[k]));
    if (!mudou) return;
  }
  if (store === 'conciliacoes') {
    const r = nv || old;
    if (mesFechado(emp, r.data)) throw new PeriodoFechadoError(`O período ${r.data.slice(5, 7)}/${r.data.slice(0, 4)} está fechado. Reabra o período (com justificativa) para alterar conciliações.`);
    return;
  }
  for (const d of [dataDe(old), dataDe(nv)]) {
    if (d && mesFechado(emp, d)) {
      throw new PeriodoFechadoError(`O período ${d.slice(5, 7)}/${d.slice(0, 4)} está fechado. Para corrigir, reabra o período em Administração › Fechamento mensal, informando a justificativa.`);
    }
  }
}

// ---------- Gravação ----------
/**
 * Grava um conjunto de operações atomicamente.
 * @param {Array<{type:'put'|'del', store:string, value?:object, id?:string}>} ops
 * @param {{perm?:string|string[], acao?:string, origem?:string, justificativa?:string, ignorarPeriodo?:boolean, semAuditoria?:boolean}} meta
 */
let fila = Promise.resolve();
export function commit(ops, meta = {}) {
  // Serializa as gravações: a cadeia de auditoria exige ordem estrita.
  const p = fila.then(() => commitInterno(ops, meta));
  fila = p.catch(() => {});
  return p;
}

/**
 * Monta a trilha de auditoria a partir do cabeçalho atual da cadeia. `oldDe(p)` devolve o registro
 * anterior de cada operação — no Firestore, lido do servidor dentro da transação.
 */
function montarAuditoria(prepared, meta, user, ts, headAtual, oldDe) {
  const head = clone(headAtual || HEAD_INICIAL);
  const entries = [];
  if (meta.semAuditoria) return { head, entries };
  for (const p of prepared) {
    const { op, id } = p;
    const old = oldDe(p);
    if (NO_AUDIT.has(op.store) && !CONFIG_AUDITADA.has(id)) continue;
    if (op.type === 'put' && old && JSON.stringify(old) === JSON.stringify(op.value)) continue;
    head.seq += 1;
    const value = op.type === 'put' ? op.value : null;
    const entry = {
      id: 'a' + String(head.seq).padStart(10, '0'),
      seq: head.seq, ts,
      usuarioId: user?.id || null, usuarioNome: user?.nome || 'sistema',
      empresaId: (value || old)?.empresaId || ctx.empresaId || null,
      acao: op.type === 'del' ? 'excluir' : (old ? 'alterar' : 'criar'),
      entidade: op.store, entidadeId: id,
      antes: LAZY[op.store] ? resumoLazy(old) : old,
      depois: LAZY[op.store] ? resumoLazy(value) : value,
      descricao: meta.acao || null, origem: meta.origem || 'manual', justificativa: meta.justificativa || null,
      prevHash: head.hash,
    };
    entry.hash = sha256(entry.prevHash + JSON.stringify({ ...entry, hash: undefined }));
    head.hash = entry.hash;
    entries.push(entry);
  }
  return { head, entries };
}

async function commitInterno(ops, meta) {
  if (!ops.length) return;
  if (meta.perm && !guardFn(meta.perm)) {
    throw new PermissionError('Você não tem permissão para realizar esta operação.');
  }
  for (const op of ops) {
    if (op.store === 'auditoria') throw new PermissionError('A trilha de auditoria não pode ser alterada.');
    if (!STORES[op.store] && !LAZY[op.store]) throw new Error('Store desconhecido: ' + op.store);
    if (op.type === 'put' && !op.value?.id) throw new Error('Registro sem id em ' + op.store);
  }
  const user = ctx.user;
  const ts = nowISO();
  const prepared = ops.map(op => {
    const id = op.type === 'put' ? op.value.id : op.id;
    const old = cache[op.store] ? cache[op.store].get(id) || null : null;
    if (!meta.ignorarPeriodo) checarPeriodo(op, old);
    return { op, id, old };
  });
  const { head, entries } = await backend.gravar(
    prepared,
    (headAtual, oldDe, parte) => montarAuditoria(parte || prepared, meta, user, ts, headAtual, oldDe),
    { headAtual: getConfig('audit-head', HEAD_INICIAL), meta },
  );
  // Atualiza o cache somente após a confirmação da gravação.
  for (const { op, id } of prepared) {
    if (!cache[op.store]) continue;
    if (op.type === 'put') cache[op.store].set(id, op.value); else cache[op.store].delete(id);
  }
  if (entries.length) cache.config.set('audit-head', { id: 'audit-head', valor: head });
  const storeNames = new Set(ops.map(o => o.store));
  if (entries.length) { storeNames.add('auditoria'); storeNames.add('config'); }
  emit([...storeNames]);
  return { auditados: entries.length };
}
function resumoLazy(r) {
  if (!r) return null;
  const { blob, conteudo, ...rest } = r;
  return rest;
}

export async function put(store, value, meta) { return commit([{ type: 'put', store, value }], meta); }
export async function del(store, id, meta) { return commit([{ type: 'del', store, id }], meta); }
export async function setConfig(id, valor, meta = {}) {
  if (prefLocal(id)) { try { localStorage.setItem('ffb-pref:' + id, JSON.stringify(valor)); } catch (e) { /* opcional */ } emit(['config']); return; }
  return commit([{ type: 'put', store: 'config', value: { id, valor } }], { ...meta, semAuditoria: meta.auditar ? false : true });
}

// ---------- Stores volumosos ----------
export async function lazyGet(store, id) { return backend.lazyGet(store, id); }
export async function lazyByIndex(store, index, value) { return backend.lazyByIndex(store, index, value); }
/** Lê a auditoria do mais recente para o mais antigo, com filtro opcional. */
export async function auditList({ limite = 500, filtro = null } = {}) { return backend.auditList({ limite, filtro }); }
/** Verifica a integridade da cadeia de hashes da auditoria. */
export async function auditVerify() {
  const all = await backend.auditTodos();
  all.sort((a, b) => a.seq - b.seq);
  let prev = '0'.repeat(64);
  for (const e of all) {
    const calc = sha256(e.prevHash + JSON.stringify({ ...e, hash: undefined }));
    if (e.prevHash !== prev || calc !== e.hash) return { ok: false, total: all.length, quebraEm: e.seq, entrada: e };
    prev = e.hash;
  }
  const head = getConfig('audit-head', HEAD_INICIAL);
  if (head.seq !== (all.length ? all[all.length - 1].seq : 0) || head.hash !== prev) {
    return { ok: false, total: all.length, quebraEm: 'final', motivo: 'Registros finais ausentes ou cabeçalho divergente.' };
  }
  return { ok: true, total: all.length };
}

// ---------- Backup ----------
export async function exportAll({ incluirArquivos = false } = {}) {
  const names = [...Object.keys(STORES), 'auditoria', 'anexos', ...(incluirArquivos ? ['arquivos'] : [])];
  const dados = await backend.exportar(names);
  const out = { formato: 'financeiro-fb-backup', versao: DB_VERSION, geradoEm: nowISO(), stores: {} };
  for (const n of names) {
    let rows = dados[n] || [];
    if (n === 'usuarios') rows = rows.map(u => ({ ...u }));
    if (n === 'anexos' || n === 'arquivos') {
      rows = await Promise.all(rows.map(async r => ({ ...r, blob: r.blob ? await blobToDataURL(r.blob) : null })));
    }
    out.stores[n] = rows;
  }
  return out;
}
function blobToDataURL(blob) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
}
async function dataURLToBlob(u) { const r = await fetch(u); return r.blob(); }
/**
 * Restaura um backup completo (substitui todos os dados).
 * @param {object} data
 * @param {{onProgress?:(feito:number,total:number)=>void}} [opcoes]
 */
export async function importAll(data, opcoes = {}) {
  if (!data || data.formato !== 'financeiro-fb-backup' || !data.stores) throw new ValidationError('Arquivo de backup inválido.');
  const names = [...Object.keys(STORES), ...Object.keys(LAZY)];
  for (const n of ['anexos', 'arquivos']) {
    if (data.stores[n]) data.stores[n] = await Promise.all(data.stores[n].map(async r => ({ ...r, blob: r.blob ? await dataURLToBlob(r.blob) : null })));
  }
  const porStore = {};
  for (const n of names) porStore[n] = data.stores[n] || [];
  await backend.substituirTudo(porStore, opcoes);
  for (const n of Object.keys(STORES)) cache[n] = new Map((data.stores[n] || []).map(r => [r.id, r]));
  emit(names);
}
/** Apaga todos os dados (exige confirmação na interface). */
export async function wipeAll() {
  const names = [...Object.keys(STORES), ...Object.keys(LAZY)];
  await backend.apagarTudo(names);
  for (const n of Object.keys(STORES)) cache[n] = new Map();
  emit(names);
}

/** Grava diretamente um blob em store volumoso, dentro de commit (com auditoria resumida). */
export function blobOp(store, record) { return { type: 'put', store, value: record }; }
export function newId(prefix) { return uid(prefix); }
