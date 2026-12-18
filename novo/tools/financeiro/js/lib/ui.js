// Componentes de interface reutilizáveis: modais, painéis laterais, avisos, confirmações,
// tabelas com ordenação/paginação/seleção, campos de formulário e combobox com criação rápida.

import { esc, norm, debounce } from './util.js';
import { icon } from './icons.js';
import { toCents, fmtNum } from './money.js';

// ---------- Avisos (toasts) ----------
export function toast(msg, type = 'info', ms = 4200) {
  const root = document.getElementById('toast-root');
  const el = document.createElement('div');
  el.className = 'toast ' + (type === 'ok' ? 'ok' : type === 'err' ? 'err' : type === 'warn' ? 'warn' : '');
  const ico = type === 'ok' ? 'checkCircle' : type === 'err' ? 'alert' : type === 'warn' ? 'alert' : 'info';
  el.innerHTML = `${icon(ico, 18)}<div>${esc(msg)}</div><button aria-label="Fechar">${icon('x', 14)}</button>`;
  el.querySelector('button').onclick = () => el.remove();
  root.appendChild(el);
  setTimeout(() => el.remove(), ms);
}
/** Mostra erro amigável a partir de exceções (permissão, período fechado, validação). */
export function toastErr(e) {
  console.error(e);
  const msg = e?.message || String(e);
  toast(msg, 'err', 7000);
}

// ---------- Modal ----------
let modalStack = [];
export function modal({ title, body = '', size = '', footer = null, onMount = null, onClose = null, closeOnBackdrop = false }) {
  const root = document.getElementById('modal-root');
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  back.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="btn ghost icon x" data-close aria-label="Fechar">${icon('x')}</button></div>
    <div class="modal-body"></div>
    ${footer === false ? '' : '<div class="modal-foot"></div>'}
  </div>`;
  const bodyEl = back.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
  const footEl = back.querySelector('.modal-foot');
  const prevFocus = document.activeElement;
  const api = {
    el: back.querySelector('.modal'), body: bodyEl, foot: footEl,
    close(result) {
      back.remove();
      modalStack = modalStack.filter(m => m !== api);
      document.removeEventListener('keydown', onKey);
      if (onClose) onClose(result);
      if (prevFocus && prevFocus.focus) try { prevFocus.focus(); } catch (e) { /* ignore */ }
    },
    setFooter(buttons) {
      if (!footEl) return;
      footEl.innerHTML = '';
      for (const b of buttons) {
        if (b.html) { const span = document.createElement('span'); span.innerHTML = b.html; footEl.appendChild(span); continue; }
        const btn = document.createElement('button');
        btn.className = 'btn ' + (b.cls || '');
        btn.innerHTML = (b.icon ? icon(b.icon, 16) : '') + esc(b.label);
        if (b.id) btn.id = b.id;
        btn.onclick = async () => {
          if (!b.onClick) return api.close();
          btn.disabled = true;
          try {
            const r = await b.onClick(api, btn);
            if (r !== false) api.close(r);
          } catch (e) { toastErr(e); } finally { btn.disabled = false; }
        };
        footEl.appendChild(btn);
      }
    },
  };
  function onKey(e) {
    if (e.key === 'Escape' && modalStack[modalStack.length - 1] === api) api.close();
  }
  back.querySelector('[data-close]').onclick = () => api.close();
  if (closeOnBackdrop) back.addEventListener('mousedown', e => { if (e.target === back) api.close(); });
  document.addEventListener('keydown', onKey);
  root.appendChild(back);
  modalStack.push(api);
  if (footer) api.setFooter(footer);
  if (onMount) onMount(api);
  const first = back.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
  if (first) setTimeout(() => first.focus(), 30);
  return api;
}

/** Diálogo de confirmação. Opções: danger, justificativa (exige texto), textoConfirmacao. */
export function confirmDialog({ title = 'Confirmar', message = '', confirmLabel = 'Confirmar', danger = false, justificativa = false, placeholder = 'Descreva o motivo' }) {
  return new Promise((resolve) => {
    let ok = false;
    const m = modal({
      title, size: 'sm',
      body: `<div>${message}</div>${justificativa ? `<div class="field" style="margin-top:12px"><label>Justificativa <span class="req">*</span></label><textarea class="input" id="cf-just" placeholder="${esc(placeholder)}"></textarea><div class="hint">Registrada na trilha de auditoria.</div></div>` : ''}`,
      footer: [
        { label: 'Cancelar', cls: 'ghost' },
        {
          label: confirmLabel, cls: danger ? 'danger' : 'primary', onClick: (api) => {
            let j = null;
            if (justificativa) {
              j = api.body.querySelector('#cf-just').value.trim();
              if (j.length < 5) { toast('Informe uma justificativa com pelo menos 5 caracteres.', 'warn'); return false; }
            }
            ok = true;
            resolve({ ok: true, justificativa: j });
          },
        },
      ],
      onClose: () => { if (!ok) resolve({ ok: false }); },
    });
    return m;
  });
}

// ---------- Painel lateral (drawer) ----------
export function drawer({ title, body = '', footer = null, onMount = null, onClose = null }) {
  const back = document.createElement('div');
  back.className = 'drawer-backdrop';
  const el = document.createElement('aside');
  el.className = 'drawer';
  el.setAttribute('role', 'dialog');
  el.innerHTML = `<div class="modal-head"><h3>${esc(title)}</h3><button class="btn ghost icon x" aria-label="Fechar">${icon('x')}</button></div><div class="modal-body"></div>${footer ? '<div class="modal-foot"></div>' : ''}`;
  const bodyEl = el.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
  const api = {
    el, body: bodyEl,
    close() { el.remove(); back.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose(); },
  };
  function onKey(e) { if (e.key === 'Escape' && !document.querySelector('.modal-backdrop')) api.close(); }
  back.onclick = () => api.close();
  el.querySelector('.x').onclick = () => api.close();
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  document.body.appendChild(el);
  if (footer) {
    const f = el.querySelector('.modal-foot');
    for (const b of footer) {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (b.cls || '');
      btn.innerHTML = (b.icon ? icon(b.icon, 16) : '') + esc(b.label);
      btn.onclick = async () => { btn.disabled = true; try { await b.onClick(api); } catch (e) { toastErr(e); } finally { btn.disabled = false; } };
      f.appendChild(btn);
    }
  }
  if (onMount) onMount(api);
  return api;
}

// ---------- Estados ----------
export function emptyState({ ico = 'inbox', title = 'Nada por aqui', text = '', action = '' } = {}) {
  return `<div class="empty"><div class="e-ico">${icon(ico, 22)}</div><h4>${esc(title)}</h4>${text ? `<p>${text}</p>` : ''}${action}</div>`;
}
export function deniedState(text = 'Seu perfil não tem acesso a esta área. Solicite a liberação a um sócio administrador.') {
  return `<div class="card denied"><div class="empty"><div class="e-ico">${icon('lock', 22)}</div><h4>Acesso não autorizado</h4><p>${esc(text)}</p></div></div>`;
}
export function errorState(e) {
  return `<div class="state-err"><b>Não foi possível carregar esta tela.</b><div class="small">${esc(e?.message || e)}</div></div>`;
}
export function dependencyNotice(titulo, texto) {
  return `<div class="notice dep"><span class="n-ico">${icon('plug', 18)}</span><div><b>${esc(titulo)}</b><div>${texto}</div></div></div>`;
}
export function notice(type, html, ico) {
  const i = ico || (type === 'warn' ? 'alert' : type === 'err' ? 'alert' : type === 'ok' ? 'checkCircle' : 'info');
  return `<div class="notice ${type}"><span class="n-ico">${icon(i, 18)}</span><div>${html}</div></div>`;
}
export function infoTip(text) { return `<span class="info-i" tabindex="0" title="${esc(text)}" aria-label="${esc(text)}">i</span>`; }

// ---------- Badges de situação ----------
const STATUS = {
  rascunho: ['Rascunho', ''], pendente: ['Pendente', 'warn'], agendado: ['Agendado', 'info'], aprovado: ['Aprovado', 'info'],
  aguardando_aprovacao: ['Aguardando aprovação', 'warn'], quitado: ['Quitado', 'pos'], recebido: ['Recebido', 'pos'], pago: ['Pago', 'pos'],
  parcial: ['Parcial', 'warn'], vencido: ['Vencido', 'neg'], cancelado: ['Cancelado', ''], estornado: ['Estornado', 'neg'],
  conciliado: ['Conciliado', 'pos'], divergente: ['Em divergência', 'neg'], sugerido: ['Correspondência sugerida', 'info'],
  nao_conciliado: ['Não conciliado', 'warn'], ignorado: ['Ignorado', ''], ativo: ['Ativo', 'pos'], encerrado: ['Encerrado', ''],
  suspenso: ['Suspenso', 'warn'], calculado: ['Calculado', 'info'], fechado: ['Fechado', 'brand'], aberto: ['Aberto', 'info'],
  aguardando_credito: ['Aguardando crédito', 'info'], desfeita: ['Desfeita', ''], concluida: ['Concluída', 'pos'], expectativa: ['Expectativa', 'info'],
  devido: ['Devido', 'warn'], rejeitado: ['Rejeitado', 'neg'],
};
export function statusBadge(s, labelOverride) {
  const [l, c] = STATUS[s] || [s || '—', ''];
  return `<span class="badge ${c}">${esc(labelOverride || l)}</span>`;
}
export function statusLabel(s) { return (STATUS[s] || [s])[0]; }

// ---------- Formulários ----------
export function field(label, control, { cls = '', req = false, hint = '', id = '' } = {}) {
  return `<div class="field ${cls}">${label ? `<label ${id ? `for="${id}"` : ''}>${esc(label)}${req ? ' <span class="req">*</span>' : ''}</label>` : ''}${control}${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
}
export function options(list, selected, { empty = null } = {}) {
  let h = empty !== null ? `<option value="">${esc(empty)}</option>` : '';
  for (const o of list) {
    if (o.group) { h += `<optgroup label="${esc(o.group)}">${options(o.items, selected)}</optgroup>`; continue; }
    const v = o.value ?? o.id;
    h += `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''} ${o.disabled ? 'disabled' : ''}>${esc(o.label ?? o.nome)}</option>`;
  }
  return h;
}
/** Campo monetário: aceita digitação livre e formata ao sair. Valor lido com readMoney(). */
export function moneyInput(id, cents, attrs = '') {
  return `<input class="input money" id="${id}" inputmode="decimal" autocomplete="off" value="${cents === null || cents === undefined ? '' : fmtNum(cents)}" ${attrs}>`;
}
export function bindMoney(root) {
  root.querySelectorAll('input.money').forEach(inp => {
    inp.addEventListener('blur', () => {
      const c = toCents(inp.value, { decimal: ',' });
      if (inp.value.trim() === '') { inp.classList.remove('invalid'); return; }
      if (c === null) inp.classList.add('invalid');
      else { inp.classList.remove('invalid'); inp.value = fmtNum(c); }
    });
    inp.addEventListener('focus', () => inp.select());
  });
}
export function readMoney(el) {
  if (!el) return null;
  const v = el.value.trim();
  if (!v) return null;
  return toCents(v, { decimal: ',' });
}
export function val(root, sel) { const el = root.querySelector(sel); return el ? el.value.trim() : ''; }

/**
 * Combobox pesquisável com criação rápida.
 * @param {HTMLElement} host elemento onde montar
 * @param {{items:()=>Array<{id,label,sub?}>, value?:string, placeholder?:string, onCreate?:(texto)=>Promise<{id,label}>, onChange?:(id)=>void}} cfg
 */
export function combobox(host, cfg) {
  host.classList.add('combo');
  host.innerHTML = `<input class="input" autocomplete="off" placeholder="${esc(cfg.placeholder || 'Pesquisar…')}"><div class="combo-list hidden" role="listbox"></div>`;
  const inp = host.querySelector('input');
  const list = host.querySelector('.combo-list');
  let current = cfg.value || '';
  let hl = 0, shown = [];
  const labelOf = (id) => { const it = cfg.items().find(i => i.id === id); return it ? it.label : ''; };
  inp.value = labelOf(current);
  function render() {
    const q = norm(inp.value);
    const items = cfg.items();
    shown = (q ? items.filter(i => norm(i.label + ' ' + (i.sub || '')).includes(q)) : items).slice(0, 60);
    let h = shown.map((i, k) => `<div class="opt ${k === hl ? 'hl' : ''}" data-id="${esc(i.id)}">${esc(i.label)}${i.sub ? `<span class="sub">${esc(i.sub)}</span>` : ''}</div>`).join('');
    if (!shown.length) h = `<div class="opt" style="cursor:default;color:var(--text-3)">Nenhum resultado</div>`;
    if (cfg.onCreate && inp.value.trim() && !items.some(i => norm(i.label) === q)) {
      h += `<div class="opt create" data-create>${icon('plus', 14)} Criar “${esc(inp.value.trim())}”</div>`;
    }
    if (current && cfg.allowClear !== false) h += `<div class="opt" data-clear style="color:var(--text-2)">${icon('x', 14)} Limpar seleção</div>`;
    list.innerHTML = h;
    list.classList.remove('hidden');
  }
  function pick(id) {
    current = id || '';
    inp.value = labelOf(current);
    list.classList.add('hidden');
    host.dataset.value = current;
    if (cfg.onChange) cfg.onChange(current);
  }
  inp.addEventListener('focus', () => { hl = 0; render(); });
  inp.addEventListener('input', () => { hl = 0; render(); });
  inp.addEventListener('keydown', async (e) => {
    if (e.key === 'ArrowDown') { hl = Math.min(hl + 1, shown.length - 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { hl = Math.max(hl - 1, 0); render(); e.preventDefault(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[hl]) pick(shown[hl].id); }
    else if (e.key === 'Escape') { list.classList.add('hidden'); inp.value = labelOf(current); }
  });
  list.addEventListener('mousedown', async (e) => {
    e.preventDefault();
    const o = e.target.closest('.opt');
    if (!o) return;
    if (o.hasAttribute('data-clear')) return pick('');
    if (o.hasAttribute('data-create')) {
      try { const r = await cfg.onCreate(inp.value.trim()); if (r) pick(r.id); } catch (err) { toastErr(err); }
      return;
    }
    if (o.dataset.id) pick(o.dataset.id);
  });
  inp.addEventListener('blur', () => setTimeout(() => { list.classList.add('hidden'); inp.value = labelOf(current); }, 120));
  host.dataset.value = current;
  return { get value() { return current; }, set(id) { pick(id); }, refresh() { inp.value = labelOf(current); } };
}

// ---------- Tabela de dados ----------
/**
 * Tabela com ordenação, paginação e seleção.
 * columns: [{key, label, num?, render?(row), sort?(row), cls?, width?}]
 */
export class DataTable {
  constructor(host, { columns, rows = [], pageSize = 50, selectable = false, onRowClick = null, rowClass = null, footer = null, sortKey = null, sortDir = 1, empty = null, idKey = 'id', compact = false }) {
    Object.assign(this, { host, columns, rows, pageSize, selectable, onRowClick, rowClass, footer, sortKey, sortDir, empty, idKey, compact });
    this.page = 0;
    this.selected = new Set();
    this.onSelect = null;
  }
  setRows(rows) { this.rows = rows; this.page = 0; this.selected = new Set([...this.selected].filter(id => rows.some(r => r[this.idKey] === id))); this.render(); }
  sorted() {
    if (!this.sortKey) return this.rows;
    const col = this.columns.find(c => c.key === this.sortKey);
    const f = col?.sort || ((r) => r[this.sortKey]);
    return [...this.rows].sort((a, b) => {
      const x = f(a), y = f(b);
      if (x === y) return 0;
      if (x === null || x === undefined || x === '') return 1;
      if (y === null || y === undefined || y === '') return -1;
      return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : (x < y ? -1 : 1)) * this.sortDir;
    });
  }
  render() {
    const rows = this.sorted();
    const pages = Math.max(1, Math.ceil(rows.length / this.pageSize));
    if (this.page >= pages) this.page = pages - 1;
    const slice = rows.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
    if (!rows.length) {
      this.host.innerHTML = this.empty || emptyState({ title: 'Nenhum registro encontrado', text: 'Ajuste os filtros ou cadastre um novo registro.' });
      return;
    }
    const allSel = slice.length && slice.every(r => this.selected.has(r[this.idKey]));
    let h = `<div class="table-wrap"><table class="t ${this.compact ? 'compact' : ''}"><thead><tr>`;
    if (this.selectable) h += `<th style="width:34px"><input type="checkbox" class="check" data-selall ${allSel ? 'checked' : ''} aria-label="Selecionar todos"></th>`;
    for (const c of this.columns) {
      const s = c.nosort ? '' : 'sortable';
      const arrow = this.sortKey === c.key ? (this.sortDir === 1 ? ' ▲' : ' ▼') : '';
      h += `<th class="${s} ${c.num ? 'num' : ''} ${c.cls || ''}" data-key="${esc(c.key)}" ${c.width ? `style="width:${c.width}"` : ''}>${esc(c.label)}${arrow}</th>`;
    }
    h += '</tr></thead><tbody>';
    for (const r of slice) {
      const id = r[this.idKey];
      const rc = (this.rowClass ? this.rowClass(r) : '') + (this.selected.has(id) ? ' sel' : '') + (this.onRowClick ? ' clickable' : '');
      h += `<tr class="${rc}" data-id="${esc(id)}">`;
      if (this.selectable) h += `<td><input type="checkbox" class="check" data-sel="${esc(id)}" ${this.selected.has(id) ? 'checked' : ''} aria-label="Selecionar"></td>`;
      for (const c of this.columns) {
        const v = c.render ? c.render(r) : esc(r[c.key]);
        h += `<td class="${c.num ? 'num' : ''} ${c.cls || ''}">${v ?? ''}</td>`;
      }
      h += '</tr>';
    }
    h += '</tbody>';
    if (this.footer) h += `<tfoot>${this.footer(rows)}</tfoot>`;
    h += '</table></div>';
    if (pages > 1 || rows.length > 20) {
      h += `<div class="pager"><span>${rows.length.toLocaleString('pt-BR')} registros${this.selected.size ? ` · ${this.selected.size} selecionado(s)` : ''}</span><span class="spacer"></span>
        <select class="select" data-ps style="width:auto;min-height:28px;padding:2px 6px">${[25, 50, 100, 250, 1000].map(n => `<option ${n === this.pageSize ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <button class="btn sm" data-pg="-1" ${this.page === 0 ? 'disabled' : ''}>${icon('chevL', 14)}</button>
        <span>Página ${this.page + 1} de ${pages}</span>
        <button class="btn sm" data-pg="1" ${this.page >= pages - 1 ? 'disabled' : ''}>${icon('chevR', 14)}</button></div>`;
    }
    this.host.innerHTML = h;
    this.bind(slice);
  }
  bind(slice) {
    const host = this.host;
    host.querySelectorAll('th.sortable').forEach(th => th.onclick = () => {
      const k = th.dataset.key;
      if (this.sortKey === k) this.sortDir = -this.sortDir; else { this.sortKey = k; this.sortDir = 1; }
      this.render();
    });
    host.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { this.page += +b.dataset.pg; this.render(); });
    const ps = host.querySelector('[data-ps]');
    if (ps) ps.onchange = () => { this.pageSize = +ps.value; this.page = 0; this.render(); };
    const sa = host.querySelector('[data-selall]');
    if (sa) sa.onchange = () => { for (const r of slice) { if (sa.checked) this.selected.add(r[this.idKey]); else this.selected.delete(r[this.idKey]); } this.render(); this.onSelect && this.onSelect(this.selected); };
    host.querySelectorAll('[data-sel]').forEach(cb => {
      cb.onclick = (e) => e.stopPropagation();
      cb.onchange = () => { if (cb.checked) this.selected.add(cb.dataset.sel); else this.selected.delete(cb.dataset.sel); this.render(); this.onSelect && this.onSelect(this.selected); };
    });
    if (this.onRowClick) {
      host.querySelectorAll('tbody tr').forEach(tr => tr.addEventListener('click', (e) => {
        if (e.target.closest('button, a, input, select, label')) return;
        const row = this.rows.find(r => String(r[this.idKey]) === tr.dataset.id);
        if (row) this.onRowClick(row, e);
      }));
    }
  }
}

/** Botão com estado de carregamento. */
export async function withBusy(btn, fn) {
  const old = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="skeleton" style="width:14px;height:14px;border-radius:50%"></span> Processando…`;
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = old; }
}

/** Liga ações declarativas: elementos com data-act="nome" chamam handlers[nome](el, ev). */
export function delegate(root, handlers, evt = 'click') {
  root.addEventListener(evt, (e) => {
    const el = e.target.closest('[data-act]');
    if (!el || !root.contains(el)) return;
    const fn = handlers[el.dataset.act];
    if (fn) { e.preventDefault(); Promise.resolve(fn(el, e)).catch(toastErr); }
  });
}

/** Barra de progresso global. */
export function progressBar(pct) {
  let el = document.querySelector('.loading-bar');
  if (pct === null) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.className = 'loading-bar'; document.body.appendChild(el); }
  el.style.width = Math.max(2, Math.min(100, pct)) + '%';
}
export const searchDebounce = (fn) => debounce(fn, 180);
