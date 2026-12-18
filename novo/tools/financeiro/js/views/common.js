// Utilitários compartilhados pelas telas.

import * as db from '../lib/db.js';
import { esc, norm } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, fmtPct, pct } from '../lib/money.js';
import { fmtDate, periodLabel } from '../lib/dates.js';
import { options, infoTip } from '../lib/ui.js';
import { can, usuarioAtual } from '../domain/auth.js';
import { idx, categoriasParaSelecao, nomeCategoria } from '../domain/ledger.js';
import { exportCSV, exportXLSX, printReport } from '../lib/export.js';
import { TIPOS_CONTA } from '../domain/cadastros.js';

export const app = {
  periodo: null,           // { inicio, fim, preset }
  navigate: (h) => { location.hash = h; },
  refresh: () => {},
  setTitle: () => {},
  replaceHash: (h) => history.replaceState(null, '', h),
};

export function pageHead(titulo, desc = '', actions = '') {
  return `<div class="page-head"><div><h2>${esc(titulo)}</h2>${desc ? `<div class="desc">${desc}</div>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
}
export function btn(label, { act = '', cls = '', ic = '', attrs = '', title = '' } = {}) {
  return `<button class="btn ${cls}" ${act ? `data-act="${act}"` : ''} ${attrs} ${title ? `title="${esc(title)}"` : ''}>${ic ? icon(ic, 16) : ''}${esc(label)}</button>`;
}
export function money(c, { sign = false, cls = true } = {}) {
  if (c === null || c === undefined) return '<span class="subtle">—</span>';
  const k = cls ? (c > 0 ? 'pos' : c < 0 ? 'neg' : '') : '';
  return `<span class="num ${k}">${fmt(c, { sign })}</span>`;
}
export function periodoTexto() { return app.periodo ? periodLabel(app.periodo.inicio, app.periodo.fim) : ''; }

// ---------- Opções de seleção ----------
export function contasOptions(sel, { empty = null, incluirInativas = false, tipos = null } = {}) {
  const list = db.all('contas').filter(c => (incluirInativas || c.ativa !== false) && (!tipos || tipos.includes(c.tipo))).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return options(list.map(c => ({ value: c.id, label: `${c.nome}${c.tipo === 'cartao' ? ' (cartão)' : ''}` })), sel, { empty });
}
export function categoriasOptions(tipo, sel, { empty = null } = {}) {
  return options(categoriasParaSelecao(tipo).map(c => ({ value: c.id, label: c.label })), sel, { empty });
}
export function categoriasGrouped(sel, { empty = null } = {}) {
  return options([
    { group: 'Receitas', items: categoriasParaSelecao('receita').map(c => ({ value: c.id, label: c.label })) },
    { group: 'Despesas', items: categoriasParaSelecao('despesa').map(c => ({ value: c.id, label: c.label })) },
  ], sel, { empty });
}
export function centrosOptions(sel, { empty = 'Sem centro' } = {}) {
  return options(db.all('centros').filter(c => c.ativo !== false).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map(c => ({ value: c.id, label: c.nome })), sel, { empty });
}
export function projetosOptions(sel, { empty = 'Sem projeto/processo' } = {}) {
  return options(db.all('projetos').filter(p => p.ativo !== false).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(p => ({ value: p.id, label: p.nome })), sel, { empty });
}
export function formasOptions(sel, { empty = 'Não informada' } = {}) {
  return options(db.all('formas').filter(f => f.ativo !== false).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).map(f => ({ value: f.id, label: f.nome })), sel, { empty });
}
export function contratosOptions(sel, { clienteId = null, empty = 'Sem contrato' } = {}) {
  return options(db.all('contratos').filter(c => !clienteId || c.clienteId === clienteId).map(c => ({ value: c.id, label: `${idx.pessoas().get(c.clienteId)?.nome || '?'} — ${c.descricao || c.tipo}` })), sel, { empty });
}
export function pessoasItems(papel = null) {
  return db.all('pessoas').filter(p => !papel || (p.papeis || []).includes(papel) || (Array.isArray(papel) && papel.some(x => (p.papeis || []).includes(x))))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(p => ({ id: p.id, label: p.nome, sub: (p.papeis || []).map(x => x[0].toUpperCase() + x.slice(1)).join(', ') }));
}
export function profissionaisOptions(sel, { empty = 'Nenhum' } = {}) {
  return options(db.all('pessoas').filter(p => (p.papeis || []).some(x => ['advogado', 'colaborador', 'parceiro'].includes(x))).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(p => ({ value: p.id, label: p.nome })), sel, { empty });
}
export function nomePessoa(id) { return idx.pessoas().get(id)?.nome || ''; }
export function nomeConta(id) { return idx.contas().get(id)?.nome || ''; }
export function nomeCentro(id) { return idx.centros().get(id)?.nome || ''; }
export function tipoContaLabel(t) { return TIPOS_CONTA[t] || t; }
export { nomeCategoria };

// ---------- Exportação padrão de tabelas ----------
/** Barra de exportação (PDF/XLSX/CSV) para um relatório tabular. */
export function exportBar() {
  if (!can('exportar') && !can('relatorio.operacional')) return '';
  return `<div class="btn-group no-print">
    <button class="btn sm" data-act="exp-pdf" title="Gerar PDF (impressão A4)">${icon('printer', 15)} PDF</button>
    <button class="btn sm" data-act="exp-xlsx" title="Exportar Excel">${icon('download', 15)} Excel</button>
    <button class="btn sm" data-act="exp-csv" title="Exportar CSV">CSV</button></div>`;
}
/**
 * Liga os botões de exportação. `spec()` deve retornar { titulo, cols, rows, html?, orientacao?, filtros? }.
 */
export function bindExport(root, spec) {
  const run = async (tipo) => {
    if (!can('exportar')) throw new db.PermissionError('Seu perfil não permite exportar dados.');
    const s = spec();
    const nome = `${norm(s.titulo).replace(/[^a-z0-9]+/g, '-')}-${app.periodo?.inicio || ''}`;
    if (tipo === 'csv') exportCSV(nome, s.cols, s.rows);
    else if (tipo === 'xlsx') await exportXLSX(nome, [{ name: s.titulo.slice(0, 31), cols: s.cols, rows: s.rows, header: [s.titulo, `Período: ${s.periodo || periodoTexto()}`, s.filtros ? `Filtros: ${s.filtros}` : `Emitido por ${usuarioAtual()?.nome || ''}`] }]);
    else printReport({ titulo: s.titulo, periodo: s.periodo || periodoTexto(), filtros: s.filtros || '', responsavel: usuarioAtual()?.nome, html: s.html || tabelaHTML(s.cols, s.rows), orientacao: s.orientacao || (s.cols.length > 6 ? 'paisagem' : 'retrato') });
  };
  root.querySelectorAll('[data-act="exp-pdf"],[data-act="exp-xlsx"],[data-act="exp-csv"]').forEach(b => {
    b.onclick = async (e) => { e.preventDefault(); e.stopPropagation(); try { await run(b.dataset.act.slice(4)); } catch (err) { (await import('../lib/ui.js')).toastErr(err); } };
  });
}
export function tabelaHTML(cols, rows) {
  const h = cols.map(c => `<th class="${c.type === 'money' ? 'num' : ''}">${esc(c.label)}</th>`).join('');
  const b = rows.map(r => `<tr>${cols.map(c => {
    const v = c.value(r);
    if (c.type === 'money') return `<td class="num">${v === null || v === undefined ? '' : fmt(v)}</td>`;
    if (c.type === 'date') return `<td>${fmtDate(v)}</td>`;
    if (c.type === 'pct') return `<td class="num">${fmtPct(v)}</td>`;
    return `<td>${esc(v ?? '')}</td>`;
  }).join('')}</tr>`).join('');
  return `<table class="t compact"><thead><tr>${h}</tr></thead><tbody>${b}</tbody></table>`;
}

// ---------- Cartões ----------
export function deltaBadge(atual, anterior, { inverso = false } = {}) {
  const p = pct(atual - anterior, Math.abs(anterior));
  if (p === null) return `<span class="delta flat" title="Sem base de comparação">—</span>`;
  const up = p > 0.05, down = p < -0.05;
  const bom = inverso ? down : up;
  const cls = !up && !down ? 'flat' : bom ? 'good' : 'bad';
  return `<span class="delta ${cls}" title="Variação em relação ao período anterior">${up ? '▲' : down ? '▼' : '■'} ${fmtPct(Math.abs(p))}</span>`;
}
export function kpiCard({ label, valor, anterior = null, inverso = false, spark = '', sub = '', rota = '', cor = '', tip = '' }) {
  return `<div class="card kpi ${rota ? 'clickable' : ''}" ${rota ? `data-go="${esc(rota)}" role="link" tabindex="0"` : ''}>
    <div class="k-label">${cor ? `<span class="dot" style="background:${cor}"></span>` : ''}${esc(label)}${tip ? infoTip(tip) : ''}</div>
    <div class="k-value ${valor < 0 ? 'neg' : ''}">${fmt(valor)}</div>
    <div class="k-foot">${anterior !== null ? deltaBadge(valor, anterior, { inverso }) : ''}<span class="ellipsis">${sub}</span><span class="k-spark">${spark}</span></div>
  </div>`;
}
/** Torna clicáveis os elementos com data-go (navegação). */
export function bindGo(root) {
  root.querySelectorAll('[data-go]').forEach(el => {
    const go = () => { location.hash = el.dataset.go; };
    el.addEventListener('click', (e) => { if (e.target.closest('button,a,input,select')) return; go(); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  });
}
export function guard(perm, el, html) {
  if (!can(perm)) { el.innerHTML = (await_denied()); return false; }
  if (html) el.innerHTML = html;
  return true;
}
function await_denied() {
  return `<div class="card denied"><div class="empty"><div class="e-ico">${icon('lock', 22)}</div><h4>Acesso não autorizado</h4><p>Seu perfil não tem acesso a esta área. Solicite a liberação a um sócio administrador.</p></div></div>`;
}
export function statusFiltroOptions(sel) {
  return options([
    { value: '', label: 'Todas as situações' }, { value: 'aberto', label: 'Em aberto' }, { value: 'vencido', label: 'Vencidos' },
    { value: 'parcial', label: 'Parcialmente pagos' }, { value: 'quitado', label: 'Quitados' }, { value: 'conciliado', label: 'Conciliados' },
    { value: 'nao_conciliado', label: 'Quitados não conciliados' }, { value: 'aguardando_aprovacao', label: 'Aguardando aprovação' },
    { value: 'rascunho', label: 'Rascunhos' }, { value: 'cancelado', label: 'Cancelados' },
  ], sel);
}
export function params(qs) { return Object.fromEntries(new URLSearchParams(qs || '')); }
