// Lançamentos: listagens (todos, a pagar/receber, pagas/recebidas), formulários, detalhe, baixa, agenda.

import * as db from '../lib/db.js';
import { esc, norm, uid, fmtBytes, readFileAsArrayBuffer } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, fmtNum, sum, toCents, allocate } from '../lib/money.js';
import { today, fmtDate, fmtDateShort, fmtDateTime, ym, ymStart, ymEnd, ymLabel, addDays, isValidISO, nowISO, daysInMonth, iso, DIAS_SEMANA, periodLabel } from '../lib/dates.js';
import { toast, toastErr, modal, drawer, confirmDialog, field, options, moneyInput, bindMoney, readMoney, combobox, DataTable, statusBadge, statusLabel, emptyState, notice, infoTip } from '../lib/ui.js';
import { can, usuarioAtual } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import { FREQUENCIAS } from '../domain/recorrencia.js';
import { salvarPessoa } from '../domain/cadastros.js';
import { GRUPOS, catByCodigo } from '../domain/seed.js';
import { app, pageHead, money, contasOptions, categoriasOptions, centrosOptions, projetosOptions, formasOptions, contratosOptions, profissionaisOptions, pessoasItems, nomePessoa, nomeConta, nomeCentro, exportBar, bindExport, statusFiltroOptions } from './common.js';

const TITULOS_LISTA = {
  'lancamentos': ['Todos os lançamentos', 'Receitas, despesas, transferências e ajustes.'],
  'a-pagar': ['Contas a pagar', 'Obrigações em aberto (inclui vencidas de períodos anteriores). Registrar um compromisso não movimenta o saldo bancário.'],
  'a-receber': ['Contas a receber', 'Valores em aberto devidos ao escritório (inclui vencidos de períodos anteriores).'],
  'pagas': ['Contas pagas', 'Despesas quitadas no período (pela data do pagamento).'],
  'recebidas': ['Contas recebidas', 'Receitas recebidas no período (pela data do recebimento).'],
  'nova-receita': ['Todos os lançamentos', ''], 'nova-despesa': ['Todos os lançamentos', ''],
};

// ================== LISTA ==================
export async function lista(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Seu perfil não tem acesso aos lançamentos.');
  const p = ctx.params;
  const [titulo, desc] = TITULOS_LISTA[ctx.rota] || TITULOS_LISTA.lancamentos;
  const f = {
    q: p.q || '', natureza: p.natureza || '', situacao: p.situacao || '', conta: p.conta || '', categoria: p.categoria || '',
    base: p.base || (p.situacao === 'quitado' ? 'pagamento' : 'vencimento'),
    de: p.de || app.periodo.inicio, ate: p.ate || app.periodo.fim, anteriores: p.situacao === 'aberto' || p.situacao === 'vencido',
    pessoa: p.pessoa || '', incompletos: !!p.incompletos, semanexo: !!p.semanexo, contrato: p.contrato || '',
  };
  ctx.el.innerHTML = `${pageHead(titulo, desc, `${exportBar()}
    ${can('lancamento.criar') ? `<button class="btn" data-act="transf">${icon('transfer', 16)} Transferência</button><button class="btn" data-act="nova-desp">${icon('minus', 16)} Despesa</button><button class="btn primary" data-act="nova-rec">${icon('plus', 16)} Receita</button>` : ''}`)}
    <div class="filters">
      <input class="input search" id="fq" placeholder="Buscar descrição, cliente, categoria, documento…" value="${esc(f.q)}">
      <select class="select" id="fn">${options([{ value: '', label: 'Receitas e despesas' }, { value: 'receber', label: 'Somente receitas' }, { value: 'pagar', label: 'Somente despesas' }, { value: 'transferencia', label: 'Transferências' }, { value: 'ajuste', label: 'Ajustes de saldo' }], f.natureza)}</select>
      <select class="select" id="fs">${statusFiltroOptions(f.situacao)}</select>
      <select class="select" id="fc">${contasOptions(f.conta, { empty: 'Todas as contas', incluirInativas: true })}</select>
      <select class="select" id="fcat">${options([{ value: '', label: 'Todas as categorias' }, ...L.categoriasParaSelecao().map(c => ({ value: c.id, label: (c.tipo === 'receita' ? '+ ' : '− ') + c.label.trim() }))], f.categoria)}</select>
      <select class="select" id="fb" title="Data usada no filtro de período">${options([{ value: 'vencimento', label: 'Por vencimento' }, { value: 'pagamento', label: 'Por pagamento' }, { value: 'competencia', label: 'Por competência' }], f.base)}</select>
      <label class="switch small" title="Inclui itens em aberto vencidos antes do período"><input type="checkbox" id="fa" ${f.anteriores ? 'checked' : ''}> Atrasados anteriores</label>
    </div>
    <div class="stat-mini" id="totais" style="margin-bottom:14px"></div>
    <div class="card"><div id="bulk" class="no-print"></div><div id="tbl"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tbl'), {
    selectable: can('lancamento.baixar'), pageSize: 50, sortKey: 'data', sortDir: f.situacao === 'quitado' ? -1 : 1,
    onRowClick: (r) => abrirLinha(r),
    rowClass: (r) => r.vencido ? 'overdue' : (r.status !== 'quitado' && r.natureza !== 'transferencia' && r.vencimento && r.vencimento <= addDays(today(), 3) && r.saldo > 0 ? 'due-soon' : ''),
    columns: [
      { key: 'data', label: f.base === 'pagamento' ? 'Pagamento' : f.base === 'competencia' ? 'Competência' : 'Vencimento', render: r => `<span class="nowrap">${fmtDate(r._dataBase)}</span>`, sort: r => r._dataBase },
      { key: 'descricao', label: 'Descrição', render: r => `<div class="desc-cell"><div class="d1">${r.kind === 'transferencia' ? icon('transfer', 13) + ' ' : ''}${esc(r.descricao)}</div><div class="d2">${esc(r.pessoa || '')}${r.t?.parcela ? ` · parcela ${r.t.parcela}/${r.t.totalParcelas}` : ''}${r.t?.recorrenciaId ? ` · ${icon('repeat', 11)} recorrente` : ''}${r.origem && r.origem !== 'manual' ? ` · origem: ${esc(r.origem)}` : ''}</div></div>` },
      { key: 'categoria', label: 'Categoria', render: r => `<span class="ellipsis" style="max-width:220px;display:inline-block">${esc(r.categoria)}</span>` },
      { key: 'conta', label: 'Conta', render: r => `<span class="ellipsis" style="max-width:170px;display:inline-block">${esc(r.conta)}</span>` },
      { key: 'valor', label: 'Valor', num: true, render: r => money(r.valor) + (r.saldo > 0 && r.status === 'parcial' ? `<div class="small muted">resta ${fmt(r.saldo)}</div>` : '') },
      { key: 'status', label: 'Situação', render: r => statusBadge(r.status, r.t ? L.rotuloStatus(r.t, r.info) : null) + (r.vencido && r.status === 'parcial' ? ' ' + statusBadge('vencido') : '') },
      { key: 'acoes', label: '', nosort: true, cls: 'actions', render: r => acoesRapidas(r) },
    ],
    empty: emptyState({ ico: 'list', title: 'Nenhum lançamento encontrado', text: 'Ajuste os filtros, mude o período no topo ou cadastre um lançamento.', action: can('lancamento.criar') ? '<button class="btn primary" data-act="nova-rec">Nova receita</button>' : '' }),
  });
  const filtrar = () => {
    const hoje = today();
    let rows = L.linhasLancamentos({ hoje });
    rows.forEach(r => { r._dataBase = f.base === 'pagamento' ? (r.pagamento || null) : f.base === 'competencia' ? r.competencia : r.vencimento; });
    rows = rows.filter(r => {
      if (f.natureza && r.natureza !== f.natureza) return false;
      if (f.conta && r.contaId !== f.conta && !(r.legs || []).some(l => l.contaId === f.conta) && r.t?.contaPrevistaId !== f.conta) return false;
      if (f.categoria) { const ids = new Set([f.categoria, ...db.all('categorias').filter(c => c.paiId === f.categoria).map(c => c.id)]); if (!r.t || !r.t.rateio.some(x => ids.has(x.categoriaId))) return false; }
      if (f.pessoa && r.pessoaId !== f.pessoa) return false;
      if (f.contrato && r.contratoId !== f.contrato) return false;
      if (f.incompletos && !(r.t && (!r.t.pessoaId || (r.t.natureza === 'receber' && !r.t.centroId)))) return false;
      if (f.semanexo && !(r.t && r.t.natureza === 'pagar' && !(r.t.anexosQtd > 0))) return false;
      const s = r.status;
      switch (f.situacao) {
        case 'aberto': if (!['pendente', 'agendado', 'aprovado', 'vencido', 'parcial', 'aguardando_aprovacao'].includes(s)) return false; break;
        case 'vencido': if (!r.vencido) return false; break;
        case 'parcial': if (s !== 'parcial') return false; break;
        case 'quitado': if (!['quitado', 'conciliado'].includes(s)) return false; break;
        case 'conciliado': if (s !== 'conciliado') return false; break;
        case 'nao_conciliado': if (s !== 'quitado') return false; break;
        case 'aguardando_aprovacao': case 'rascunho': case 'cancelado': if (s !== f.situacao) return false; break;
        default: if (s === 'cancelado') return false;
      }
      const d = r._dataBase;
      const aberto = r.saldo > 0 && !['quitado', 'conciliado', 'cancelado'].includes(s);
      if (f.anteriores && aberto && d && d < f.de) return true;
      if (!d) return false;
      return d >= f.de && d <= f.ate;
    });
    rows = L.filtrarTexto(rows, f.q);
    tbl.setRows(rows);
    const ent = sum(rows.filter(r => r.valor > 0 && r.kind === 'titulo').map(r => r.valor));
    const sai = sum(rows.filter(r => r.valor < 0 && r.kind === 'titulo').map(r => r.valor));
    const aberto = sum(rows.filter(r => r.kind === 'titulo').map(r => (r.natureza === 'receber' ? 1 : -1) * r.saldo));
    ctx.el.querySelector('#totais').innerHTML = `
      <div class="sm pos"><div class="l">Receitas</div><div class="v">${fmt(ent)}</div></div>
      <div class="sm neg"><div class="l">Despesas</div><div class="v">${fmt(sai)}</div></div>
      <div class="sm ${ent + sai >= 0 ? 'pos' : 'neg'}"><div class="l">Saldo (receitas − despesas)</div><div class="v">${fmt(ent + sai)}</div></div>
      <div class="sm warn"><div class="l">Em aberto (líquido)</div><div class="v">${fmt(aberto)}</div></div>
      <div class="sm"><div class="l">Lançamentos</div><div class="v">${rows.length.toLocaleString('pt-BR')}</div></div>`;
    ctx.rowsAtuais = rows;
  };
  tbl.onSelect = (sel) => {
    const b = ctx.el.querySelector('#bulk');
    if (!sel.size) { b.innerHTML = ''; return; }
    const rows = (ctx.rowsAtuais || []).filter(r => sel.has(r.id) && r.kind === 'titulo');
    const total = sum(rows.map(r => (r.natureza === 'receber' ? 1 : -1) * r.saldo));
    b.innerHTML = `<div class="row" style="padding:10px 14px;border-bottom:1px solid var(--border);background:var(--brand-soft)"><b>${sel.size} selecionado(s)</b><span class="muted">saldo em aberto ${fmt(total)}</span><span class="spacer"></span>
      <button class="btn sm success" data-bulk="baixar">${icon('check', 14)} Registrar pagamento/recebimento</button>
      ${can('lancamento.excluir') ? `<button class="btn sm" data-bulk="cancelar">${icon('x', 14)} Cancelar</button>` : ''}
      <button class="btn sm ghost" data-bulk="limpar">Limpar seleção</button></div>`;
    b.querySelector('[data-bulk="limpar"]').onclick = () => { tbl.selected.clear(); tbl.render(); tbl.onSelect(tbl.selected); };
    b.querySelector('[data-bulk="baixar"]').onclick = () => baixaLote(rows.map(r => r.id));
    const bc = b.querySelector('[data-bulk="cancelar"]');
    if (bc) bc.onclick = async () => {
      const r = await confirmDialog({ title: 'Cancelar lançamentos', message: `Cancelar ${rows.length} lançamento(s)? Os registros permanecem na auditoria.`, confirmLabel: 'Cancelar lançamentos', danger: true, justificativa: true });
      if (!r.ok) return;
      let ok = 0; for (const x of rows) { try { await L.cancelarTitulo(x.id, r.justificativa); ok++; } catch (e) { toastErr(e); } }
      toast(`${ok} lançamento(s) cancelado(s).`, 'ok');
    };
  };
  const sync = () => {
    f.q = ctx.el.querySelector('#fq').value; f.natureza = ctx.el.querySelector('#fn').value; f.situacao = ctx.el.querySelector('#fs').value;
    f.conta = ctx.el.querySelector('#fc').value; f.categoria = ctx.el.querySelector('#fcat').value; f.base = ctx.el.querySelector('#fb').value; f.anteriores = ctx.el.querySelector('#fa').checked;
    filtrar();
  };
  ctx.el.querySelector('#fq').addEventListener('input', debounceSync(sync));
  ['#fn', '#fs', '#fc', '#fcat', '#fb', '#fa'].forEach(s => ctx.el.querySelector(s).addEventListener('change', sync));
  ctx.el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-act]');
    if (!a) return;
    const act = a.dataset.act;
    if (act === 'nova-rec') abrirFormulario({ tipo: 'receita' });
    else if (act === 'nova-desp') abrirFormulario({ tipo: 'despesa' });
    else if (act === 'transf') formTransferencia();
    else if (act.startsWith('q-')) { e.stopPropagation(); acaoRapida(act.slice(2), a.dataset.id); }
  });
  bindExport(ctx.el, () => ({
    titulo, filtros: [f.q && `busca “${f.q}”`, f.natureza, f.situacao && statusLabel(f.situacao), f.conta && nomeConta(f.conta)].filter(Boolean).join(', '),
    periodo: periodLabel(f.de, f.ate),
    cols: [
      { label: 'Data', type: 'date', value: r => r._dataBase }, { label: 'Vencimento', type: 'date', value: r => r.vencimento }, { label: 'Pagamento', type: 'date', value: r => r.pagamento },
      { label: 'Descrição', value: r => r.descricao }, { label: 'Cliente/Fornecedor', value: r => r.pessoa }, { label: 'Categoria', value: r => r.categoria },
      { label: 'Centro', value: r => nomeCentro(r.centroId) }, { label: 'Conta', value: r => r.conta }, { label: 'Valor', type: 'money', value: r => r.valor },
      { label: 'Saldo em aberto', type: 'money', value: r => r.saldo }, { label: 'Situação', value: r => statusLabel(r.status) }, { label: 'Origem', value: r => r.origem }, { label: 'Documento', value: r => r.t?.documento || '' },
    ],
    rows: tbl.sorted(),
  }));
  filtrar();
  if (p.id) { const r = (ctx.rowsAtuais || []).find(x => x.id === p.id); if (r) abrirLinha(r); else if (db.get('titulos', p.id)) abrirDetalhe(p.id); }
  if (p.novo === 'receita') abrirFormulario({ tipo: 'receita' });
  if (p.novo === 'despesa') abrirFormulario({ tipo: 'despesa' });
  // Remove do endereço os parâmetros de abertura, para não reabrir o painel a cada atualização de dados.
  if (p.id || p.novo) {
    const qs = new URLSearchParams(location.hash.split('?')[1] || '');
    qs.delete('id');
    const base = ctx.rota === 'nova-receita' || ctx.rota === 'nova-despesa' ? 'lancamentos' : ctx.rota;
    app.replaceHash(`#/${base}${qs.toString() ? '?' + qs.toString() : ''}`);
  }
}
function debounceSync(fn) { let t; return () => { clearTimeout(t); t = setTimeout(fn, 180); }; }

function acoesRapidas(r) {
  if (r.kind !== 'titulo') return '';
  const b = [];
  if (r.info.aberto && r.saldo > 0 && can('lancamento.baixar') && r.status !== 'aguardando_aprovacao') b.push(`<button class="btn sm success" data-act="q-baixar" data-id="${r.id}" title="${r.natureza === 'receber' ? 'Registrar recebimento' : 'Registrar pagamento'}">${icon('check', 14)}</button>`);
  if (can('lancamento.editar') && r.status !== 'cancelado') b.push(`<button class="btn sm ghost" data-act="q-editar" data-id="${r.id}" title="Editar">${icon('edit', 14)}</button>`);
  if (can('lancamento.criar')) b.push(`<button class="btn sm ghost" data-act="q-duplicar" data-id="${r.id}" title="Duplicar">${icon('copy', 14)}</button>`);
  return b.join('');
}
async function acaoRapida(a, id) {
  try {
    if (a === 'baixar') abrirBaixa(id);
    else if (a === 'editar') abrirFormulario({ titulo: db.get('titulos', id) });
    else if (a === 'duplicar') { const t = await L.duplicarTitulo(id); toast('Lançamento duplicado.', 'ok'); abrirFormulario({ titulo: t }); }
  } catch (e) { toastErr(e); }
}
function abrirLinha(r) {
  if (r.kind === 'titulo') abrirDetalhe(r.id);
  else if (r.kind === 'transferencia') detalheTransferencia(r.id);
  else if (r.kind === 'ajuste') detalheMovimento(r.m.id);
}

// ================== FORMULÁRIO ==================
const SUBTIPOS = {
  receita: [['', 'Receita'], ['reembolso', 'Reembolso recebido'], ['resgate', 'Resgate de aplicação'], ['aporte', 'Aporte de sócio'], ['terceiros', 'Valor de terceiros']],
  despesa: [['', 'Despesa'], ['reembolsavel', 'Despesa reembolsável (cliente)'], ['adiantamento', 'Adiantamento'], ['repasse', 'Repasse a profissional'], ['aplicacao', 'Aplicação financeira'], ['patrimonial', 'Operação patrimonial (imobilizado)'], ['retirada', 'Retirada de sócio']],
};
const GRUPO_SUBTIPO = { reembolso: 'reembolso', reembolsavel: 'reembolso', resgate: 'investimento', aplicacao: 'investimento', aporte: 'aporte', terceiros: 'terceiros', patrimonial: 'imobilizado', retirada: 'retirada', repasse: 'custo_direto' };

/**
 * Formulário de lançamento.
 * @param {{tipo?:'receita'|'despesa', titulo?:object, preset?:object, onSaved?:Function}} o
 */
export function abrirFormulario(o = {}) {
  if (o.titulo && o.titulo.status === 'cancelado') { toast('Lançamento cancelado não pode ser editado.', 'warn'); return; }
  const t = o.titulo || null;
  const editando = !!(t && db.get('titulos', t.id));
  if (!can(editando ? 'lancamento.editar' : 'lancamento.criar')) { toast('Sem permissão.', 'err'); return; }
  let tipo = t ? (t.natureza === 'receber' ? 'receita' : 'despesa') : (o.tipo || 'receita');
  const pre = { ...(o.preset || {}), ...(t || {}) };
  const info = editando ? L.infoTitulo(t) : null;
  const hoje = today();
  const m = modal({
    title: editando ? 'Editar lançamento' : 'Novo lançamento', size: 'lg',
    body: `<div class="form-grid">
      <div class="field">${editando ? '' : `<div class="seg" role="tablist"><button type="button" data-tipo="receita" class="t-receita">${icon('income', 15)} Receita</button><button type="button" data-tipo="despesa" class="t-despesa">${icon('expense', 15)} Despesa</button><button type="button" data-tipo="transferencia" class="t-transf">${icon('transfer', 15)} Transferência</button><button type="button" data-tipo="ajuste">${icon('scale', 15)} Ajuste de saldo</button></div>`}</div>
      ${field('Valor (R$)', moneyInput('f-valor', pre.valor ?? null, 'placeholder="0,00"').replace('class="input money"', 'class="input money big"'), { req: true, cls: 'c4' })}
      ${field('Descrição', `<input class="input" id="f-desc" value="${esc(pre.descricao || '')}" placeholder="Ex.: Honorários — ação de cobrança" maxlength="200">`, { req: true, cls: 'c8' })}
      ${field('Natureza', `<select class="select" id="f-sub"></select>`, { cls: 'c4' })}
      ${field('Categoria', `<select class="select" id="f-cat"></select>`, { req: true, cls: 'c4' })}
      ${field('Vencimento', `<input type="date" class="input" id="f-venc" value="${pre.vencimento || hoje}">`, { req: true, cls: 'c4' })}
      <div class="field c6"><label id="l-pessoa">Cliente</label><div id="f-pessoa"></div></div>
      ${field('Conta financeira', `<select class="select" id="f-conta">${contasOptions(pre.contaPrevistaId || '', { empty: 'Selecione…' })}</select>`, { cls: 'c6', hint: 'Conta prevista para o pagamento/recebimento.' })}
      ${!editando ? `<div class="field"><label class="switch"><input type="checkbox" id="f-pago"> <span id="l-pago">Já foi recebido</span></label></div>
      <div class="field c4 hidden" id="w-pg">${field('', '', {})}<label>Data do pagamento</label><input type="date" class="input" id="f-dpg" value="${hoje}"></div>` : ''}
      <details class="more" ${editando ? 'open' : ''}><summary>Mais informações (competência, centro, contrato, rateio, recorrência, parcelamento, anexos)</summary><div class="form-grid">
        ${field('Competência', `<input type="date" class="input" id="f-comp" value="${pre.competencia || ''}">`, { cls: 'c3', hint: 'Mês a que se refere. Padrão: vencimento.' })}
        ${field('Emissão', `<input type="date" class="input" id="f-emis" value="${pre.emissao || ''}">`, { cls: 'c3' })}
        ${field('Centro de custo/resultado', `<select class="select" id="f-centro">${centrosOptions(pre.centroId)}</select>`, { cls: 'c3' })}
        ${field('Forma de pagamento', `<select class="select" id="f-forma">${formasOptions(pre.formaId)}</select>`, { cls: 'c3' })}
        ${field('Contrato', `<select class="select" id="f-contrato">${contratosOptions(pre.contratoId)}</select>`, { cls: 'c4' })}
        ${field('Projeto / processo', `<select class="select" id="f-proj">${projetosOptions(pre.projetoId)}</select>`, { cls: 'c4' })}
        ${field('Profissional relacionado', `<select class="select" id="f-prof">${profissionaisOptions(pre.profissionalId)}</select>`, { cls: 'c4' })}
        ${field('Nº do documento', `<input class="input" id="f-doc" value="${esc(pre.documento || '')}" placeholder="NF, recibo, boleto…">`, { cls: 'c4' })}
        ${field('Identificador externo', `<input class="input" id="f-ext" value="${esc(pre.idExterno || '')}" ${pre.origem && pre.origem !== 'manual' ? 'readonly' : ''}>`, { cls: 'c4', hint: 'Ex.: ID da cobrança no Asaas.' })}
        ${field('Tags', `<input class="input" id="f-tags" value="${esc((pre.tags || []).join(', '))}" placeholder="separadas por vírgula">`, { cls: 'c4' })}
        ${field('Situação', `<select class="select" id="f-status">${options([{ value: 'pendente', label: 'Pendente' }, { value: 'agendado', label: 'Agendado' }, { value: 'rascunho', label: 'Rascunho' }], ['pendente', 'agendado', 'rascunho'].includes(pre.status) ? pre.status : 'pendente')}</select>`, { cls: 'c4' })}
        ${field('Observações', `<textarea class="input" id="f-obs" rows="2">${esc(pre.obs || '')}</textarea>`, { cls: 'c8' })}
        <div class="field"><label class="switch"><input type="checkbox" id="f-rateio-on" ${pre.rateio && pre.rateio.length > 1 ? 'checked' : ''}> Dividir entre várias categorias/centros (rateio)</label><div id="w-rateio" class="hidden" style="margin-top:8px"></div></div>
        ${editando ? '' : `<div class="field c6"><label>Repetição</label><select class="select" id="f-rep">${options([{ value: '', label: 'Lançamento único' }, { value: 'parcelado', label: 'Parcelado' }, ...Object.entries(FREQUENCIAS).map(([k, v]) => ({ value: k, label: `Recorrente — ${v.label}` }))], '')}</select></div>
        <div class="field c6 hidden" id="w-rep"></div>`}
      </div></details>
      ${editando && info.movimentos.length ? `<div class="field">${notice('info', `Este lançamento tem ${info.movimentos.length} pagamento(s)/recebimento(s) registrado(s) (${fmt(info.pago)}). Alterações não afetam os movimentos já realizados.`)}</div>` : ''}
      ${editando && t.recorrenciaId ? `<div class="field"><label>Aplicar alterações a</label><div class="seg"><button type="button" data-escopo="esta" class="on">Somente esta ocorrência</button><button type="button" data-escopo="futuras">Esta e as futuras em aberto</button></div></div>` : ''}
    </div>`,
    footer: [
      { label: 'Cancelar', cls: 'ghost' },
      ...(editando ? [] : [{ label: 'Salvar e novo', onClick: (api) => salvar(api, true) }]),
      { label: 'Salvar', cls: 'primary', icon: 'check', onClick: (api) => salvar(api, false) },
    ],
  });
  const b = m.body;
  bindMoney(b);
  let escopo = 'esta';
  b.querySelectorAll('[data-escopo]').forEach(x => x.onclick = () => { escopo = x.dataset.escopo; b.querySelectorAll('[data-escopo]').forEach(y => y.classList.toggle('on', y === x)); });
  const pessoaBox = combobox(b.querySelector('#f-pessoa'), {
    items: () => pessoasItems(), value: pre.pessoaId || '', placeholder: 'Pesquisar ou criar…',
    onCreate: async (nome) => { const p = await salvarPessoa({ nome, papeis: [tipo === 'receita' ? 'cliente' : 'fornecedor'] }); toast(`“${nome}” cadastrado.`, 'ok'); return { id: p.id, label: p.nome }; },
    onChange: (id) => {
      const pes = db.get('pessoas', id);
      if (pes?.categoriaPadraoId && !b.querySelector('#f-cat').dataset.touched) { b.querySelector('#f-cat').value = pes.categoriaPadraoId; }
      if (pes?.centroId && !b.querySelector('#f-centro').value) b.querySelector('#f-centro').value = pes.centroId;
      const cts = db.all('contratos').filter(c => c.clienteId === id && c.situacao === 'ativo');
      b.querySelector('#f-contrato').innerHTML = contratosOptions(cts.length === 1 ? cts[0].id : pre.contratoId, { clienteId: null });
      if (cts.length === 1) b.querySelector('#f-contrato').value = cts[0].id;
    },
  });
  const renderTipo = () => {
    if (tipo === 'transferencia' || tipo === 'ajuste') { m.close(); if (tipo === 'transferencia') formTransferencia(); else formAjuste(); return; }
    b.querySelectorAll('[data-tipo]').forEach(x => x.classList.toggle('on', x.dataset.tipo === tipo));
    b.querySelector('#l-pessoa').textContent = tipo === 'receita' ? 'Cliente / pagador' : 'Fornecedor / favorecido';
    const lp = b.querySelector('#l-pago'); if (lp) lp.textContent = tipo === 'receita' ? 'Já foi recebido' : 'Já foi pago';
    const subSel = b.querySelector('#f-sub');
    subSel.innerHTML = options(SUBTIPOS[tipo].map(([v, l]) => ({ value: v, label: l })), pre.subtipo || '');
    renderCategorias();
  };
  const renderCategorias = () => {
    const sub = b.querySelector('#f-sub').value;
    const grupo = GRUPO_SUBTIPO[sub];
    const tipoCat = tipo === 'receita' ? 'receita' : 'despesa';
    let cats = L.categoriasParaSelecao(tipoCat);
    if (grupo) { const f = cats.filter(c => c.grupo === grupo); if (f.length) cats = f; }
    const sel = b.querySelector('#f-cat');
    const atual = sel.value || pre.categoriaId || '';
    sel.innerHTML = options(cats.map(c => ({ value: c.id, label: c.label })), atual, { empty: 'Selecione a categoria…' });
    const g = L.grupoDe(sel.value);
    sel.title = g ? `Natureza gerencial: ${GRUPOS[g]?.label}${GRUPOS[g]?.resultado ? '' : ' (fora do resultado)'}` : '';
  };
  b.querySelectorAll('[data-tipo]').forEach(x => x.onclick = () => { tipo = x.dataset.tipo; renderTipo(); });
  b.querySelector('#f-sub').onchange = renderCategorias;
  b.querySelector('#f-cat').onchange = (e) => { e.target.dataset.touched = '1'; renderCategorias(); };
  const pago = b.querySelector('#f-pago');
  if (pago) pago.onchange = () => b.querySelector('#w-pg').classList.toggle('hidden', !pago.checked);
  // Rateio
  let rateio = (pre.rateio && pre.rateio.length > 1) ? pre.rateio.map(r => ({ ...r })) : null;
  const wr = b.querySelector('#w-rateio');
  const renderRateio = () => {
    const on = b.querySelector('#f-rateio-on').checked;
    wr.classList.toggle('hidden', !on);
    if (!on) return;
    const tipoCat = tipo === 'receita' ? 'receita' : 'despesa';
    if (!rateio) { const v = readMoney(b.querySelector('#f-valor')) || 0; rateio = [{ categoriaId: b.querySelector('#f-cat').value, centroId: b.querySelector('#f-centro').value || null, valor: v }, { categoriaId: '', centroId: null, valor: 0 }]; }
    wr.innerHTML = rateio.map((r, i) => `<div class="rateio-row"><select class="select" data-r="${i}" data-k="categoriaId">${categoriasOptions(tipoCat, r.categoriaId, { empty: 'Categoria…' })}</select><select class="select" data-r="${i}" data-k="centroId">${centrosOptions(r.centroId)}</select><input class="input money" data-r="${i}" data-k="valor" value="${fmtNum(r.valor || 0)}"><button type="button" class="btn icon ghost" data-rdel="${i}" title="Remover">${icon('trash', 15)}</button></div>`).join('')
      + `<div class="row"><button type="button" class="btn sm" data-radd>${icon('plus', 14)} Adicionar parte</button><button type="button" class="btn sm ghost" data-reven>Dividir igualmente</button><span class="spacer"></span><span id="r-soma" class="small"></span></div>`;
    bindMoney(wr);
    const soma = () => {
      const tot = readMoney(b.querySelector('#f-valor')) || 0;
      const s = sum(rateio.map(r => r.valor || 0));
      const el = wr.querySelector('#r-soma');
      el.innerHTML = s === tot ? `<span class="pos">${icon('check', 13)} Soma confere: ${fmt(s)}</span>` : `<span class="neg">Soma ${fmt(s)} — diferença ${fmt(tot - s)}</span>`;
    };
    wr.querySelectorAll('[data-r]').forEach(inp => inp.addEventListener('change', () => {
      const r = rateio[+inp.dataset.r];
      if (inp.dataset.k === 'valor') r.valor = toCents(inp.value, { decimal: ',' }) || 0; else r[inp.dataset.k] = inp.value || null;
      soma();
    }));
    wr.querySelectorAll('[data-rdel]').forEach(x => x.onclick = () => { rateio.splice(+x.dataset.rdel, 1); if (rateio.length < 1) rateio = null; renderRateio(); });
    wr.querySelector('[data-radd]').onclick = () => { rateio.push({ categoriaId: '', centroId: null, valor: 0 }); renderRateio(); };
    wr.querySelector('[data-reven]').onclick = () => { const tot = readMoney(b.querySelector('#f-valor')) || 0; const parts = allocate(tot, rateio.map(() => 1)); rateio.forEach((r, i) => { r.valor = parts[i]; }); renderRateio(); };
    soma();
  };
  b.querySelector('#f-rateio-on').onchange = renderRateio;
  b.querySelector('#f-valor').addEventListener('change', () => { if (rateio) renderRateio(); });
  // Repetição
  const rep = b.querySelector('#f-rep');
  if (rep) rep.onchange = () => {
    const w = b.querySelector('#w-rep');
    const v = rep.value;
    w.classList.toggle('hidden', !v);
    if (v === 'parcelado') w.innerHTML = `<div class="form-grid">${field('Parcelas', '<input type="number" class="input" id="f-np" min="2" max="360" value="2">', { cls: 'c4' })}${field('Intervalo (meses)', '<input type="number" class="input" id="f-ni" min="1" max="12" value="1">', { cls: 'c4' })}<div class="field c4"><label>Valor por parcela</label><div class="input" id="f-vp" style="background:var(--surface-3)">—</div></div><div class="field"><div class="hint">O valor informado é o TOTAL; os centavos restantes vão para as primeiras parcelas. Cada parcela vence no mesmo dia dos meses seguintes.</div></div></div>`;
    else if (v) w.innerHTML = `<div class="form-grid">${v === 'personalizada' ? field('A cada (dias)', '<input type="number" class="input" id="f-rd" min="1" value="30">', { cls: 'c4' }) : ''}${field('Termina em', '<input type="date" class="input" id="f-rf">', { cls: v === 'personalizada' ? 'c4' : 'c6', hint: 'Em branco = sem data final' })}${field('ou após N ocorrências', '<input type="number" class="input" id="f-rq" min="1" max="600">', { cls: v === 'personalizada' ? 'c4' : 'c6' })}<div class="field"><div class="hint">As ocorrências são geradas automaticamente até ${db.getConfig('geral', {}).horizonteRecorrenciaMeses || 6} meses à frente, sem duplicar. Você poderá alterar só uma ou esta e as futuras.</div></div></div>`;
    const upd = () => { const np = +(b.querySelector('#f-np')?.value || 0); const tot = readMoney(b.querySelector('#f-valor')) || 0; const el = b.querySelector('#f-vp'); if (el && np >= 2) { const p = allocate(tot, Array(np).fill(1)); el.textContent = p[0] === p[p.length - 1] ? fmt(p[0]) : `${fmt(p[p.length - 1])} a ${fmt(p[0])}`; } };
    b.querySelector('#f-np')?.addEventListener('input', upd); b.querySelector('#f-valor').addEventListener('change', upd); upd();
  };
  renderTipo();
  if (rateio) renderRateio();

  async function salvar(api, novo) {
    const valor = readMoney(b.querySelector('#f-valor'));
    if (!valor || valor <= 0) { toast('Informe o valor.', 'warn'); b.querySelector('#f-valor').focus(); return false; }
    const venc = b.querySelector('#f-venc').value;
    if (!isValidISO(venc)) { toast('Informe a data de vencimento.', 'warn'); return false; }
    const catId = b.querySelector('#f-cat').value;
    const usarRateio = b.querySelector('#f-rateio-on').checked && rateio;
    if (!usarRateio && !catId) { toast('Selecione a categoria.', 'warn'); b.querySelector('#f-cat').focus(); return false; }
    const d = {
      id: editando ? t.id : undefined, natureza: tipo === 'receita' ? 'receber' : 'pagar', subtipo: b.querySelector('#f-sub').value || null,
      descricao: b.querySelector('#f-desc').value, valor, vencimento: venc, competencia: b.querySelector('#f-comp').value || venc, emissao: b.querySelector('#f-emis').value || null,
      pessoaId: pessoaBox.value || null, contaPrevistaId: b.querySelector('#f-conta').value || null, formaId: b.querySelector('#f-forma').value || null,
      categoriaId: catId, centroId: b.querySelector('#f-centro').value || null, projetoId: b.querySelector('#f-proj').value || null,
      contratoId: b.querySelector('#f-contrato').value || null, profissionalId: b.querySelector('#f-prof').value || null,
      documento: b.querySelector('#f-doc').value.trim() || null, idExterno: b.querySelector('#f-ext').value.trim() || null,
      tags: b.querySelector('#f-tags').value.split(',').map(x => x.trim()).filter(Boolean), obs: b.querySelector('#f-obs').value, status: b.querySelector('#f-status').value,
      rateio: usarRateio ? rateio.filter(r => r.categoriaId && r.valor > 0).map(r => ({ categoriaId: r.categoriaId, centroId: r.centroId || null, projetoId: null, valor: r.valor })) : null,
    };
    if (pre.origem && editando) d.origem = pre.origem;
    if (!editando) {
      const repV = b.querySelector('#f-rep').value;
      if (repV === 'parcelado') d.parcelamento = { n: +b.querySelector('#f-np').value, intervaloMeses: +b.querySelector('#f-ni').value || 1 };
      else if (repV) d.recorrencia = { frequencia: repV, fim: b.querySelector('#f-rf')?.value || null, quantidade: +(b.querySelector('#f-rq')?.value || 0) || null, intervaloDias: +(b.querySelector('#f-rd')?.value || 0) || null };
      if (b.querySelector('#f-pago').checked) {
        if (!d.contaPrevistaId) { toast('Selecione a conta em que o valor foi movimentado.', 'warn'); return false; }
        const dpg = b.querySelector('#f-dpg').value;
        if (!isValidISO(dpg)) { toast('Informe a data do pagamento.', 'warn'); return false; }
        if (d.status === 'rascunho') d.status = 'pendente';
        d.baixa = { data: dpg, contaId: d.contaPrevistaId, formaId: d.formaId };
      }
    }
    const salvo = await L.salvarTitulo(d, { escopo });
    toast(editando ? 'Lançamento atualizado.' : (salvo.status === 'aguardando_aprovacao' ? 'Lançamento criado e enviado para aprovação.' : 'Lançamento salvo.'), 'ok');
    if (o.onSaved) o.onSaved(salvo);
    if (novo) { setTimeout(() => abrirFormulario({ tipo }), 50); }
  }
}

// ================== TRANSFERÊNCIA E AJUSTE ==================
export function formTransferencia(transf = null) {
  const legs = transf ? db.all('movimentos').filter(mm => mm.transferenciaId === transf && mm.tipo === 'transferencia') : null;
  const saida = legs?.find(l => l.valor < 0), entrada = legs?.find(l => l.valor > 0);
  modal({
    title: transf ? 'Editar transferência' : 'Transferência entre contas', size: '',
    body: `<div class="form-grid">
      ${notice('info', 'Transferências entre contas da mesma pessoa jurídica movimentam origem e destino juntas e <b>não</b> geram receita nem despesa. Ex.: Asaas → banco.')}
      ${field('Conta de origem', `<select class="select" id="t-o">${contasOptions(saida?.contaId || '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Conta de destino', `<select class="select" id="t-d">${contasOptions(entrada?.contaId || '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Valor (R$)', moneyInput('t-v', entrada?.valor ?? null), { req: true, cls: 'c6' })}
      ${field('Data', `<input type="date" class="input" id="t-dt" value="${saida?.data || today()}">`, { req: true, cls: 'c6' })}
      ${field('Descrição', `<input class="input" id="t-desc" value="${esc(saida?.descricao || '')}" placeholder="Opcional">`)}
    </div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar transferência', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const d = { origemId: b.querySelector('#t-o').value, destinoId: b.querySelector('#t-d').value, valor: readMoney(b.querySelector('#t-v')), data: b.querySelector('#t-dt').value, descricao: b.querySelector('#t-desc').value.trim() };
      if (transf) await L.editarTransferencia(transf, d); else await L.criarTransferencia(d);
      toast('Transferência registrada.', 'ok');
    } }],
    onMount: (api) => bindMoney(api.body),
  });
}
export function formAjuste() {
  if (!can('lancamento.estornar')) { toast('Somente sócios e gestores podem ajustar saldos.', 'err'); return; }
  modal({
    title: 'Ajuste de saldo justificado', size: '',
    body: `<div class="form-grid">${notice('warn', 'Use somente quando a causa da diferença estiver identificada (ex.: tarifa não registrada em extrato antigo). O ajuste não entra em receitas/despesas e fica na auditoria.')}
      ${field('Conta', `<select class="select" id="a-c">${contasOptions('', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Data', `<input type="date" class="input" id="a-d" value="${today()}">`, { req: true, cls: 'c6' })}
      ${field('Valor do ajuste (use “-” para reduzir)', `<input class="input money" id="a-v" placeholder="-10,00">`, { req: true, cls: 'c6' })}
      ${field('Causa identificada', '<textarea class="input" id="a-j" placeholder="Descreva a causa e a evidência (mín. 10 caracteres)"></textarea>', { req: true })}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Registrar ajuste', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      await L.ajustarSaldo({ contaId: b.querySelector('#a-c').value, data: b.querySelector('#a-d').value, valor: toCents(b.querySelector('#a-v').value, { decimal: ',' }), justificativa: b.querySelector('#a-j').value.trim() });
      toast('Ajuste registrado.', 'ok');
    } }],
  });
}

// ================== BAIXA ==================
export function abrirBaixa(tituloId) {
  const t = db.get('titulos', tituloId);
  if (!t) return;
  const i = L.infoTitulo(t);
  const rec = t.natureza === 'receber';
  modal({
    title: rec ? 'Registrar recebimento' : 'Registrar pagamento', size: '',
    body: `<div class="form-grid">
      <div class="field"><div class="notice info">${icon('info', 18)}<div><b>${esc(t.descricao)}</b><br>Valor ${fmt(t.valor)} · já ${rec ? 'recebido' : 'pago'} ${fmt(i.pago)}${i.descontos ? ` · descontos ${fmt(i.descontos)}` : ''} · <b>em aberto ${fmt(i.saldo)}</b> · vencimento ${fmtDate(t.vencimento)}</div></div></div>
      ${field(`Data do ${rec ? 'recebimento' : 'pagamento'}`, `<input type="date" class="input" id="b-d" value="${today()}">`, { req: true, cls: 'c6' })}
      ${field('Conta', `<select class="select" id="b-c">${contasOptions(t.contaPrevistaId || '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Valor principal', moneyInput('b-p', i.saldo), { req: true, cls: 'c3', hint: 'Menor que o saldo = pagamento parcial' })}
      ${field('Juros', moneyInput('b-j', 0), { cls: 'c3' })}
      ${field('Multa', moneyInput('b-m', 0), { cls: 'c3' })}
      ${field('Desconto', moneyInput('b-ds', 0), { cls: 'c3', hint: 'Abate do saldo sem movimentar a conta' })}
      <div class="field"><div class="row" style="justify-content:space-between;background:var(--surface-3);border-radius:10px;padding:10px 14px"><span>Valor movimentado na conta</span><b id="b-tot" class="num" style="font-size:18px"></b></div></div>
      ${field('Forma de pagamento', `<select class="select" id="b-f">${formasOptions(t.formaId)}</select>`, { cls: 'c6' })}
      ${field('Observação', '<input class="input" id="b-o">', { cls: 'c6' })}
    </div>`,
    onMount: (api) => {
      bindMoney(api.body);
      const upd = () => { const v = ['#b-p', '#b-j', '#b-m'].map(s => readMoney(api.body.querySelector(s)) || 0); api.body.querySelector('#b-tot').textContent = fmt(sum(v)); };
      api.body.querySelectorAll('input.money').forEach(x => x.addEventListener('input', upd)); upd();
    },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Confirmar', cls: 'success', icon: 'check', onClick: async (api) => {
      const b = api.body;
      const principal = readMoney(b.querySelector('#b-p')) || 0, juros = readMoney(b.querySelector('#b-j')) || 0, multa = readMoney(b.querySelector('#b-m')) || 0, desconto = readMoney(b.querySelector('#b-ds')) || 0;
      await L.registrarBaixa(t.id, { data: b.querySelector('#b-d').value, contaId: b.querySelector('#b-c').value, valorPago: principal + juros + multa, juros, multa, desconto, formaId: b.querySelector('#b-f').value || null, obs: b.querySelector('#b-o').value });
      toast(rec ? 'Recebimento registrado.' : 'Pagamento registrado.', 'ok');
    } }],
  });
}
function baixaLote(ids) {
  const tits = ids.map(id => db.get('titulos', id)).filter(Boolean).map(t => ({ t, i: L.infoTitulo(t) })).filter(x => x.i.aberto && x.i.saldo > 0);
  if (!tits.length) { toast('Nenhum lançamento em aberto entre os selecionados.', 'warn'); return; }
  modal({
    title: 'Baixa em lote', size: 'sm',
    body: `<p>${tits.length} lançamento(s) serão quitados pelo saldo em aberto (${fmt(sum(tits.map(x => (x.t.natureza === 'receber' ? 1 : -1) * x.i.saldo)))} líquido).</p><div class="form-grid">
      ${field('Data', `<input type="date" class="input" id="bl-d" value="${today()}">`, { req: true, cls: 'c6' })}
      ${field('Conta', `<select class="select" id="bl-c">${contasOptions('', { empty: 'Conta prevista de cada lançamento' })}</select>`, { cls: 'c6' })}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Confirmar baixa', cls: 'success', onClick: async (api) => {
      const n = await L.baixarEmLote(tits.map(x => x.t.id), { data: api.body.querySelector('#bl-d').value, contaId: api.body.querySelector('#bl-c').value || null });
      toast(`${n} baixa(s) registrada(s).`, 'ok');
    } }],
  });
}

// ================== DETALHE ==================
export function abrirDetalhe(tituloId) {
  const t = db.get('titulos', tituloId);
  if (!t) { toast('Lançamento não encontrado.', 'warn'); return; }
  const i = L.infoTitulo(t);
  const rec = t.natureza === 'receber';
  const cats = t.rateio.map(r => `<div>${esc(L.nomeCategoria(r.categoriaId))}${r.centroId ? ` · <span class="muted">${esc(nomeCentro(r.centroId))}</span>` : ''}${t.rateio.length > 1 ? ` — <b>${fmt(r.valor)}</b>` : ''}</div>`).join('');
  const movs = i.movimentos.sort((a, b) => a.data < b.data ? -1 : 1);
  const cob = t.cobrancaId ? db.get('cobrancas', t.cobrancaId) : null;
  const dw = drawer({
    title: rec ? 'Conta a receber' : 'Conta a pagar',
    body: `<div style="display:flex;align-items:flex-start;gap:12px;margin-bottom:14px"><div style="flex:1;min-width:0"><div style="font-size:17px;font-weight:650">${esc(t.descricao)}</div><div class="muted small">${esc(nomePessoa(t.pessoaId) || 'Sem cliente/fornecedor')}</div></div><div style="text-align:right">${money(rec ? t.valor : -t.valor)}<div style="margin-top:4px">${statusBadge(i.status, L.rotuloStatus(t, i))}${i.vencido ? ' ' + statusBadge('vencido') : ''}</div></div></div>
      <div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">${rec ? 'Recebido' : 'Pago'}</div><div class="v">${fmt(i.pago)}</div></div><div class="sm"><div class="l">Descontos</div><div class="v">${fmt(i.descontos)}</div></div><div class="sm"><div class="l">Juros/multa</div><div class="v">${fmt(i.acrescimos)}</div></div><div class="sm ${i.saldo ? 'warn' : 'pos'}"><div class="l">Em aberto</div><div class="v">${fmt(i.saldo)}</div></div></div>
      <div class="row" style="margin-bottom:14px" id="acts"></div>
      <dl class="dl">
        <dt>Vencimento</dt><dd>${fmtDate(t.vencimento)}${t.vencimentoOriginal && t.vencimentoOriginal !== t.vencimento ? ` <span class="muted small">(original ${fmtDate(t.vencimentoOriginal)})</span>` : ''}</dd>
        <dt>Competência</dt><dd>${fmtDate(t.competencia)}</dd>
        ${t.emissao ? `<dt>Emissão</dt><dd>${fmtDate(t.emissao)}</dd>` : ''}
        <dt>Categoria${t.rateio.length > 1 ? 's (rateio)' : ''}</dt><dd>${cats}</dd>
        <dt>Natureza gerencial</dt><dd>${esc([...new Set(t.rateio.map(r => GRUPOS[L.grupoDe(r.categoriaId)]?.label || '—'))].join(', '))}</dd>
        <dt>Conta prevista</dt><dd>${esc(nomeConta(t.contaPrevistaId) || '—')}</dd>
        ${t.contratoId ? `<dt>Contrato</dt><dd><a href="#/contratos?id=${t.contratoId}">${esc(db.get('contratos', t.contratoId)?.descricao || 'Contrato')}</a></dd>` : ''}
        ${t.projetoId ? `<dt>Projeto/processo</dt><dd>${esc(db.get('projetos', t.projetoId)?.nome || '')}</dd>` : ''}
        ${t.profissionalId ? `<dt>Profissional</dt><dd>${esc(nomePessoa(t.profissionalId))}</dd>` : ''}
        ${t.documento ? `<dt>Documento</dt><dd>${esc(t.documento)}</dd>` : ''}
        ${t.idExterno ? `<dt>Identificador externo</dt><dd><code>${esc(t.idExterno)}</code></dd>` : ''}
        ${cob ? `<dt>Cobrança Asaas</dt><dd>Fatura ${esc(cob.fatura)} · ${esc(cob.situacao)} · ${esc(cob.formaPagamento || '')}</dd>` : ''}
        ${t.parcela ? `<dt>Parcela</dt><dd>${t.parcela} de ${t.totalParcelas}</dd>` : ''}
        ${t.recorrenciaId ? `<dt>Recorrência</dt><dd>${esc(FREQUENCIAS[db.get('recorrencias', t.recorrenciaId)?.frequencia]?.label || '')} · ocorrência ${t.recorrenciaSeq}</dd>` : ''}
        ${(t.tags || []).length ? `<dt>Tags</dt><dd>${t.tags.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</dd>` : ''}
        ${t.obs ? `<dt>Observações</dt><dd style="white-space:pre-wrap">${esc(t.obs)}</dd>` : ''}
        <dt>Origem</dt><dd>${esc(t.origem || 'manual')}${t.importacaoId ? ` · <a href="#/historico-importacoes">importação</a>` : ''}</dd>
        <dt>Cadastrado por</dt><dd>${esc(t.criadoPorNome || '—')} em ${fmtDateTime(t.criadoEm)}</dd>
        ${t.motivoCancelamento ? `<dt>Cancelamento</dt><dd>${esc(t.motivoCancelamento)}</dd>` : ''}
      </dl>
      <h4 style="margin:18px 0 8px">Pagamentos e recebimentos</h4>
      ${movs.length ? `<div class="table-wrap"><table class="t compact"><thead><tr><th>Data</th><th>Conta</th><th class="num">Valor</th><th>Situação</th><th></th></tr></thead><tbody>${movs.map(mm => `<tr><td>${fmtDate(mm.data)}</td><td>${esc(nomeConta(mm.contaId))}${mm.acrescimo ? `<div class="small muted">juros/multa ${fmt(Math.abs(mm.acrescimo))}</div>` : ''}${mm.desconto ? `<div class="small muted">desconto ${fmt(Math.abs(mm.desconto))}</div>` : ''}</td><td class="num">${money(mm.valor)}</td><td>${mm.tipo === 'estorno' ? statusBadge('estornado', 'Estorno') : mm.estornadoPorId ? statusBadge('estornado') : mm.conciliacaoId ? statusBadge('conciliado') : statusBadge('nao_conciliado')}${mm.aguardandoCredito ? ' ' + statusBadge('aguardando_credito') : ''}</td><td class="actions">${!mm.estornadoPorId && mm.tipo !== 'estorno' && can('lancamento.estornar') ? `<button class="btn sm ghost" data-estornar="${mm.id}" title="Estornar">${icon('undo', 14)}</button>` : ''}${!mm.conciliacaoId && !mm.estornadoPorId && mm.tipo !== 'estorno' && can('lancamento.excluir') ? `<button class="btn sm ghost" data-excluir-mov="${mm.id}" title="Excluir (lançado por engano)">${icon('trash', 14)}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : `<p class="muted small">Nenhum pagamento registrado. ${rec ? 'O valor ainda não entrou em nenhuma conta.' : 'Registrar o compromisso não movimenta o saldo bancário.'}</p>`}
      ${(t.historicoCobranca || []).length ? `<h4 style="margin:18px 0 8px">Histórico de cobrança e renegociação</h4><ul class="list">${t.historicoCobranca.slice().reverse().map(h => `<li><div class="grow"><div class="t1">${h.tipo === 'renegociacao' ? `Renegociação: ${fmtDate(h.de.vencimento)} → ${fmtDate(h.para.vencimento)}${h.de.valor !== h.para.valor ? `; ${fmt(h.de.valor)} → ${fmt(h.para.valor)}` : ''}` : `Contato (${esc(h.canal)})`}</div><div class="t2">${esc(h.nota || h.motivo || '')} — ${esc(h.por || '')}, ${fmtDateTime(h.em)}</div></div></li>`).join('')}</ul>` : ''}
      <h4 style="margin:18px 0 8px">Anexos e comprovantes</h4><div id="anexos" class="small muted">Carregando…</div>
      <h4 style="margin:18px 0 8px">Histórico de alterações</h4><div id="hist" class="small muted">Carregando…</div>`,
  });
  const acts = dw.body.querySelector('#acts');
  const A = [];
  if (i.aberto && i.saldo > 0 && can('lancamento.baixar') && t.status !== 'aguardando_aprovacao') A.push(['baixar', rec ? 'Registrar recebimento' : 'Registrar pagamento', 'check', 'success']);
  if (can('lancamento.editar') && t.status !== 'cancelado') A.push(['editar', 'Editar', 'edit', '']);
  if (can('lancamento.criar')) A.push(['duplicar', 'Duplicar', 'copy', '']);
  if (i.aberto && can('lancamento.editar')) A.push(['renegociar', 'Renegociar / alterar vencimento', 'calendar', '']);
  if (rec && i.aberto && can('lancamento.editar')) A.push(['contato', 'Registrar cobrança', 'mail', '']);
  if (can('documento.anexar')) A.push(['anexar', 'Anexar comprovante', 'clip', '']);
  if (t.recorrenciaId && can('lancamento.editar')) A.push(['encerrar-rec', 'Encerrar recorrência', 'repeat', '']);
  if (t.status === 'rascunho' && can('lancamento.excluir')) A.push(['excluir', 'Excluir rascunho', 'trash', 'danger']);
  else if (t.status !== 'cancelado' && can('lancamento.excluir')) A.push(['cancelar', 'Cancelar lançamento', 'x', '']);
  acts.innerHTML = A.map(([k, l, ic, c]) => `<button class="btn sm ${c}" data-a="${k}">${icon(ic, 14)} ${esc(l)}</button>`).join('');
  acts.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    try {
      const a = b.dataset.a;
      if (a === 'baixar') { dw.close(); abrirBaixa(t.id); }
      else if (a === 'editar') { dw.close(); abrirFormulario({ titulo: t }); }
      else if (a === 'duplicar') { const n = await L.duplicarTitulo(t.id); dw.close(); toast('Duplicado.', 'ok'); abrirFormulario({ titulo: n }); }
      else if (a === 'renegociar') renegociar(t, dw);
      else if (a === 'contato') contatoCobranca(t, dw);
      else if (a === 'anexar') anexar('titulos', t.id, () => carregarAnexos());
      else if (a === 'encerrar-rec') { const r = await confirmDialog({ title: 'Encerrar recorrência', message: 'As ocorrências futuras em aberto (a partir desta) serão canceladas. As já pagas não são alteradas.', confirmLabel: 'Encerrar', danger: true, justificativa: true }); if (r.ok) { const { encerrarRecorrencia } = await import('../domain/recorrencia.js'); await encerrarRecorrencia(t.recorrenciaId, t.recorrenciaSeq, r.justificativa); dw.close(); toast('Recorrência encerrada.', 'ok'); } }
      else if (a === 'excluir') { const r = await confirmDialog({ title: 'Excluir rascunho', message: 'Excluir definitivamente este rascunho?', danger: true, confirmLabel: 'Excluir' }); if (r.ok) { await L.excluirRascunho(t.id); dw.close(); toast('Rascunho excluído.', 'ok'); } }
      else if (a === 'cancelar') { const r = await confirmDialog({ title: 'Cancelar lançamento', message: 'O lançamento ficará como cancelado (exclusão lógica), preservado na auditoria.', danger: true, confirmLabel: 'Cancelar lançamento', justificativa: true }); if (r.ok) { await L.cancelarTitulo(t.id, r.justificativa); dw.close(); toast('Lançamento cancelado.', 'ok'); } }
    } catch (e) { toastErr(e); }
  });
  dw.body.querySelectorAll('[data-estornar]').forEach(b => b.onclick = async () => {
    const r = await confirmDialog({ title: 'Estornar movimento', message: 'Será criado um movimento reverso (o original é mantido). O lançamento volta a ficar em aberto.', confirmLabel: 'Estornar', danger: true, justificativa: true });
    if (!r.ok) return;
    try { await L.estornar(b.dataset.estornar, r.justificativa); dw.close(); toast('Estorno registrado.', 'ok'); abrirDetalhe(t.id); } catch (e) { toastErr(e); }
  });
  dw.body.querySelectorAll('[data-excluir-mov]').forEach(b => b.onclick = async () => {
    const r = await confirmDialog({ title: 'Excluir pagamento', message: 'Use apenas para pagamento registrado por engano e não conciliado. A exclusão fica na auditoria.', confirmLabel: 'Excluir', danger: true, justificativa: true });
    if (!r.ok) return;
    try { await L.excluirMovimento(b.dataset.excluirMov, r.justificativa); dw.close(); toast('Pagamento excluído.', 'ok'); abrirDetalhe(t.id); } catch (e) { toastErr(e); }
  });
  const carregarAnexos = () => listarAnexos(dw.body.querySelector('#anexos'), 'titulos', t.id);
  carregarAnexos();
  historicoEntidade(dw.body.querySelector('#hist'), t.id);
}

function renegociar(t, dw) {
  modal({
    title: 'Renegociar', size: 'sm',
    body: `<div class="form-grid">${field('Novo vencimento', `<input type="date" class="input" id="r-v" value="${t.vencimento}">`, { req: true, cls: 'c6' })}${field('Novo valor', moneyInput('r-val', t.valor), { cls: 'c6' })}${field('Motivo', '<textarea class="input" id="r-m"></textarea>', { req: true })}</div>`,
    onMount: (api) => bindMoney(api.body),
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const motivo = api.body.querySelector('#r-m').value.trim();
      if (motivo.length < 5) { toast('Informe o motivo.', 'warn'); return false; }
      await L.renegociar(t.id, { novoVencimento: api.body.querySelector('#r-v').value, novoValor: readMoney(api.body.querySelector('#r-val')), motivo });
      dw.close(); toast('Renegociação registrada.', 'ok'); abrirDetalhe(t.id);
    } }],
  });
}
function contatoCobranca(t, dw) {
  modal({
    title: 'Registrar contato de cobrança', size: 'sm',
    body: `<div class="form-grid">${field('Canal', `<select class="select" id="c-c">${options(['Telefone', 'WhatsApp', 'E-mail', 'Carta/notificação', 'Presencial', 'Asaas (lembrete)'].map(x => ({ value: x, label: x })), 'WhatsApp')}</select>`)}${field('Anotação', '<textarea class="input" id="c-n" placeholder="Ex.: cliente prometeu pagar até sexta"></textarea>', { req: true })}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Registrar', cls: 'primary', onClick: async (api) => { await L.registrarCobranca(t.id, { canal: api.body.querySelector('#c-c').value, nota: api.body.querySelector('#c-n').value.trim() }); dw.close(); toast('Contato registrado.', 'ok'); abrirDetalhe(t.id); } }],
  });
}

// ================== ANEXOS ==================
const TIPOS_ANEXO = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif', 'text/xml', 'application/xml', 'text/plain', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
export function anexar(entidade, entidadeId, onDone) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.multiple = true;
  inp.accept = '.pdf,.png,.jpg,.jpeg,.webp,.gif,.xml,.txt,.docx,.xlsx';
  inp.onchange = async () => {
    try {
      const ops = [];
      for (const f of inp.files) {
        if (f.size > 10 * 1024 * 1024) throw new db.ValidationError(`“${f.name}” excede 10 MB.`);
        const okTipo = TIPOS_ANEXO.includes(f.type) || /\.(pdf|png|jpe?g|webp|gif|xml|txt|docx|xlsx)$/i.test(f.name);
        if (!okTipo) throw new db.ValidationError(`Tipo de arquivo não permitido: ${f.name}`);
        const buf = await readFileAsArrayBuffer(f);
        const head = new Uint8Array(buf.slice(0, 4));
        if (/\.pdf$/i.test(f.name) && !(head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46)) throw new db.ValidationError(`“${f.name}” não é um PDF válido.`);
        ops.push({ type: 'put', store: 'anexos', value: { id: uid('anx'), empresaId: db.getContext().empresaId, entidade, entidadeId, nome: f.name, tipo: f.type || 'application/octet-stream', tamanho: f.size, blob: new Blob([buf], { type: f.type }), criadoEm: nowISO(), usuarioNome: usuarioAtual()?.nome } });
      }
      if (!ops.length) return;
      const ent = db.get(entidade, entidadeId);
      if (ent) ops.push({ type: 'put', store: entidade, value: { ...ent, anexosQtd: (ent.anexosQtd || 0) + ops.length } });
      await db.commit(ops, { perm: 'documento.anexar', acao: 'Anexação de documento', ignorarPeriodo: true });
      toast('Anexo(s) adicionado(s).', 'ok');
      if (onDone) onDone();
    } catch (e) { toastErr(e); }
  };
  inp.click();
}
export async function listarAnexos(host, entidade, entidadeId) {
  if (!can('documento.ver')) { host.textContent = 'Sem permissão para ver documentos.'; return; }
  const lista = (await db.lazyByIndex('anexos', 'entidadeId', entidadeId)).filter(a => a.entidade === entidade);
  if (!lista.length) { host.innerHTML = 'Nenhum anexo.'; return; }
  host.innerHTML = `<ul class="list">${lista.map(a => `<li><span>${icon('file', 16)}</span><div class="grow"><div class="t1"></div><div class="t2">${fmtBytes(a.tamanho)} · ${esc(a.usuarioNome || '')} · ${fmtDateTime(a.criadoEm)}</div></div><button class="btn sm" data-ver="${a.id}">${icon('eye', 14)}</button><button class="btn sm" data-baixar="${a.id}">${icon('download', 14)}</button></li>`).join('')}</ul>`;
  host.querySelectorAll('.t1').forEach((el, k) => { el.textContent = lista[k].nome; });
  host.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => verAnexo(lista.find(a => a.id === b.dataset.ver)));
  host.querySelectorAll('[data-baixar]').forEach(b => b.onclick = () => { const a = lista.find(x => x.id === b.dataset.baixar); const url = URL.createObjectURL(a.blob); const l = document.createElement('a'); l.href = url; l.download = a.nome; l.click(); setTimeout(() => URL.revokeObjectURL(url), 4000); });
}
export async function verAnexo(a) {
  // No Portal a lista traz só os dados do anexo; o arquivo é buscado ao abrir.
  if (!a.blob) { const c = await db.lazyGet('anexos', a.id); if (!c?.blob) { toast('Arquivo do anexo não encontrado.', 'warn'); return; } a = c; }
  const url = URL.createObjectURL(a.blob);
  const img = /^image\//.test(a.tipo);
  const pdf = a.tipo === 'application/pdf' || /\.pdf$/i.test(a.nome);
  modal({ title: a.nome, size: 'xl', footer: false, onClose: () => URL.revokeObjectURL(url),
    body: img ? `<img src="${url}" alt="" style="max-width:100%;display:block;margin:auto">` : pdf ? `<iframe src="${url}" title="Documento" style="width:100%;height:75vh;border:0" sandbox="allow-same-origin"></iframe>` : `<p>Pré-visualização indisponível para este tipo. <a href="${url}" download="${esc(a.nome)}">Baixar arquivo</a></p>` });
}

// ================== HISTÓRICO (auditoria da entidade) ==================
export async function historicoEntidade(host, id) {
  if (!can('auditoria.ver') && !can('lancamento.editar')) { host.textContent = 'Sem permissão.'; return; }
  const eventos = await db.lazyByIndex('auditoria', 'entidadeId', id);
  if (!eventos.length) { host.innerHTML = 'Sem registros.'; return; }
  eventos.sort((a, b) => b.seq - a.seq);
  host.innerHTML = `<ul class="list">${eventos.slice(0, 30).map(e => `<li><div class="grow"><div class="t1">${esc(e.descricao || e.acao)}</div><div class="t2">${esc(e.usuarioNome)} · ${fmtDateTime(e.ts)}${e.justificativa ? ` · “${esc(e.justificativa)}”` : ''}${resumoMudanca(e)}</div></div></li>`).join('')}</ul>`;
}
function resumoMudanca(e) {
  if (!e.antes || !e.depois) return '';
  const campos = ['valor', 'vencimento', 'descricao', 'categoriaId', 'status', 'pessoaId', 'competencia'];
  const m = campos.filter(k => JSON.stringify(e.antes[k]) !== JSON.stringify(e.depois[k]));
  if (!m.length) return '';
  const f = (k, v) => k === 'valor' ? fmt(v) : k === 'vencimento' || k === 'competencia' ? fmtDate(v) : k === 'categoriaId' ? L.nomeCategoria(v, false) : k === 'pessoaId' ? nomePessoa(v) : String(v ?? '—');
  return ' · ' + m.map(k => `${k}: ${esc(f(k, e.antes[k]))} → ${esc(f(k, e.depois[k]))}`).join('; ');
}

// ================== TRANSFERÊNCIAS / MOVIMENTOS AVULSOS ==================
export function detalheTransferencia(tid) {
  const legs = db.all('movimentos').filter(m => m.transferenciaId === tid);
  const saida = legs.find(l => l.valor < 0 && l.tipo === 'transferencia') || legs[0];
  const entrada = legs.find(l => l.valor > 0 && l.tipo === 'transferencia') || legs[1];
  const dw = drawer({
    title: 'Transferência entre contas',
    body: `<div style="font-size:22px;font-weight:750;margin-bottom:6px">${fmt(Math.abs(saida.valor))}</div><div class="muted" style="margin-bottom:14px">${esc(nomeConta(saida.contaId))} → ${esc(nomeConta(entrada?.contaId))} em ${fmtDate(saida.data)}</div>
      ${notice('info', 'Transferências internas não entram em receitas nem despesas.')}
      <table class="t compact" style="margin-top:12px"><thead><tr><th>Conta</th><th>Data</th><th class="num">Valor</th><th>Situação</th></tr></thead><tbody>${legs.map(l => `<tr><td>${esc(nomeConta(l.contaId))}</td><td>${fmtDate(l.data)}</td><td class="num">${money(l.valor)}</td><td>${l.tipo === 'estorno' ? statusBadge('estornado', 'Estorno') : l.estornadoPorId ? statusBadge('estornado') : l.conciliacaoId ? statusBadge('conciliado') : statusBadge('nao_conciliado')}</td></tr>`).join('')}</tbody></table>
      <div class="row" style="margin-top:14px">${!legs.some(l => l.conciliacaoId || l.estornadoPorId || l.tipo === 'estorno') && can('lancamento.editar') ? `<button class="btn" data-a="editar">${icon('edit', 15)} Editar</button>` : ''}${!legs.some(l => l.estornadoPorId || l.tipo === 'estorno') && can('lancamento.estornar') ? `<button class="btn" data-a="estornar">${icon('undo', 15)} Estornar</button>` : ''}${!legs.some(l => l.conciliacaoId || l.estornadoPorId) && can('lancamento.excluir') ? `<button class="btn danger" data-a="excluir">${icon('trash', 15)} Excluir</button>` : ''}</div>
      <h4 style="margin:18px 0 8px">Histórico</h4><div id="hist" class="small muted"></div>`,
  });
  historicoEntidade(dw.body.querySelector('#hist'), saida.id);
  dw.body.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    try {
      if (b.dataset.a === 'editar') { dw.close(); formTransferencia(tid); }
      if (b.dataset.a === 'estornar') { const r = await confirmDialog({ title: 'Estornar transferência', message: 'As duas pernas serão revertidas.', danger: true, justificativa: true, confirmLabel: 'Estornar' }); if (r.ok) { await L.estornar(saida.id, r.justificativa); dw.close(); toast('Transferência estornada.', 'ok'); } }
      if (b.dataset.a === 'excluir') { const r = await confirmDialog({ title: 'Excluir transferência', message: 'Excluir as duas pernas desta transferência?', danger: true, justificativa: true, confirmLabel: 'Excluir' }); if (r.ok) { await L.excluirMovimento(saida.id, r.justificativa); dw.close(); toast('Transferência excluída.', 'ok'); } }
    } catch (e) { toastErr(e); }
  });
}
export function detalheMovimento(id) {
  const m = db.get('movimentos', id);
  if (!m) return;
  if (m.tituloId) return abrirDetalhe(m.tituloId);
  if (m.transferenciaId) return detalheTransferencia(m.transferenciaId);
  const dw = drawer({ title: m.tipo === 'ajuste' ? 'Ajuste de saldo' : 'Movimento', body: `<div style="font-size:22px;font-weight:750">${money(m.valor)}</div><dl class="dl" style="margin-top:12px"><dt>Conta</dt><dd>${esc(nomeConta(m.contaId))}</dd><dt>Data</dt><dd>${fmtDate(m.data)}</dd><dt>Descrição</dt><dd>${esc(m.descricao || '')}</dd>${m.justificativa ? `<dt>Justificativa</dt><dd>${esc(m.justificativa)}</dd>` : ''}<dt>Situação</dt><dd>${m.conciliacaoId ? statusBadge('conciliado') : statusBadge('nao_conciliado')}</dd></dl>${!m.estornadoPorId && m.tipo !== 'estorno' && can('lancamento.estornar') ? `<button class="btn" style="margin-top:14px" id="est">${icon('undo', 15)} Estornar</button>` : ''}<h4 style="margin:18px 0 8px">Histórico</h4><div id="hist" class="small muted"></div>` });
  historicoEntidade(dw.body.querySelector('#hist'), m.id);
  const e = dw.body.querySelector('#est');
  if (e) e.onclick = async () => { const r = await confirmDialog({ title: 'Estornar ajuste', message: 'Criar movimento reverso?', danger: true, justificativa: true, confirmLabel: 'Estornar' }); if (r.ok) { try { await L.estornar(m.id, r.justificativa); dw.close(); toast('Estornado.', 'ok'); } catch (err) { toastErr(err); } } };
}

// ================== AGENDA (calendário mensal) ==================
export async function agenda(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const mes = ym(app.periodo.inicio);
  const [y, m] = mes.split('-').map(Number);
  const primeiro = iso(y, m, 1);
  const off = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const dim = daysInMonth(y, m);
  const hoje = today();
  const tits = db.all('titulos').filter(t => t.status !== 'cancelado' && ym(t.vencimento) === mes).map(t => ({ t, i: L.infoTitulo(t) }));
  const porDia = new Map();
  for (const x of tits) { const a = porDia.get(x.t.vencimento) || []; a.push(x); porDia.set(x.t.vencimento, a); }
  const filtro = ctx.params.tipo || 'pagar';
  let cells = DIAS_SEMANA.map(d => `<div class="dow">${d}</div>`).join('');
  for (let k = 0; k < off; k++) cells += '<div class="day out"></div>';
  for (let d = 1; d <= dim; d++) {
    const dataI = iso(y, m, d);
    const evs = (porDia.get(dataI) || []).filter(x => filtro === 'todos' || x.t.natureza === filtro);
    const tot = sum(evs.filter(x => x.i.aberto).map(x => x.i.saldo));
    cells += `<div class="day ${dataI === hoje ? 'today' : ''}"><div class="row" style="justify-content:space-between"><span class="dn">${d}</span>${tot ? `<span class="small muted num">${fmt(tot)}</span>` : ''}</div>${evs.slice(0, 4).map(x => `<div class="ev ${x.t.natureza} ${x.i.aberto ? '' : 'done'}" data-id="${x.t.id}" title="${esc(x.t.descricao)} — ${fmt(x.t.valor)}">${esc(x.t.descricao)}</div>`).join('')}${evs.length > 4 ? `<div class="small muted">+${evs.length - 4}</div>` : ''}</div>`;
  }
  const aberto = tits.filter(x => x.i.aberto && (filtro === 'todos' || x.t.natureza === filtro));
  ctx.el.innerHTML = `${pageHead(`Agenda — ${ymLabel(mes)}`, 'Calendário de vencimentos. Use as setas do topo para trocar de mês.', `<div class="seg">${[['pagar', 'A pagar'], ['receber', 'A receber'], ['todos', 'Todos']].map(([k, l]) => `<button class="${filtro === k ? 'on' : ''}" data-tipo="${k}">${l}</button>`).join('')}</div>`)}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm warn"><div class="l">Em aberto no mês</div><div class="v">${fmt(sum(aberto.map(x => x.i.saldo)))}</div></div><div class="sm neg"><div class="l">Vencidos</div><div class="v">${fmt(sum(aberto.filter(x => x.i.vencido).map(x => x.i.saldo)))}</div></div><div class="sm"><div class="l">Compromissos</div><div class="v">${aberto.length}</div></div></div>
    <div class="cal">${cells}</div>`;
  ctx.el.querySelectorAll('[data-tipo]').forEach(b => b.onclick = () => { location.hash = `#/agenda?tipo=${b.dataset.tipo}`; });
  ctx.el.querySelectorAll('.ev[data-id]').forEach(e => e.onclick = () => abrirDetalhe(e.dataset.id));
  void primeiro;
}
export { infoTip, catByCodigo, norm };
