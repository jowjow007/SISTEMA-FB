// Central de relatórios e motor genérico de relatórios (dimensão × medida × visualização).

import * as db from '../lib/db.js';
import { esc, norm } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, fmtPct, pct } from '../lib/money.js';
import { today, fmtDate, fmtDateTime, ym, ymLabel, ymStart, ymEnd, monthsBetween, periodLabel, addDays } from '../lib/dates.js';
import { options, DataTable, emptyState, notice, statusBadge } from '../lib/ui.js';
import { donut, barChart, lineChart } from '../lib/charts.js';
import { can } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { GRUPOS } from '../domain/seed.js';
import * as E from '../recon/engine.js';
import { app, pageHead, money, exportBar, bindExport, nomePessoa, nomeConta, nomeCentro, contasOptions } from './common.js';

// Tipos (filtros da central): ger = gerenciais e estratégicos · caixa = controle do caixa · rd = receitas e despesas (listas).
const C = (id, titulo, desc, ic, tipo, rota) => ({ id, titulo, desc, ic, tipo, rota: rota || `#/rel?id=${id}` });
export const TIPOS_REL = { ger: 'Gerenciais e estratégicos', caixa: 'Controle do caixa', rd: 'Receitas e despesas' };
export const CATALOGO = [
  { g: 'Resultado e caixa', itens: [
    C('dfc', 'DFC — Demonstrativo do fluxo de caixa', 'Fluxos de caixa operacional, de investimento e de financiamento.', 'transfer', 'ger', '#/dfc'),
    C('dre', 'DRE — Demonstrativo do resultado', 'Resultado gerencial por natureza, com indicadores do negócio.', 'chart', 'ger', '#/dre'),
    C('indicadores', 'Indicadores do negócio', 'KPIs financeiros e do escritório para apoiar decisões.', 'trendUp', 'ger', '#/indicadores'),
    C('balanco', 'Balanço patrimonial', 'Ativos, obrigações e patrimônio líquido gerencial.', 'scale', 'ger', '#/balanco'),
    C('evolucao-patrimonial', 'Evolução do balanço patrimonial', 'Disponível, a receber e a pagar ao fim de cada mês.', 'trendUp', 'ger'),
    C('comparacao', 'Comparação entre períodos', 'Compare os resultados entre dois períodos, por categoria.', 'bars', 'ger', '#/comparacao'),
  ] },
  { g: 'Receitas e despesas', itens: [
    C('categorias', 'Totais por categoria', 'Receitas e despesas agrupadas por categoria e subcategoria.', 'pie', 'ger'),
    C('evolucao-receitas', 'Evolução das receitas', 'Tendência das receitas por categoria ao longo dos meses.', 'trendUp', 'ger'),
    C('evolucao-despesas', 'Evolução das despesas', 'Tendência das despesas por categoria ao longo dos meses.', 'trendDown', 'ger'),
    C('metas-categorias', 'Evolução das metas de categorias', 'Previsto × realizado por categoria (orçamento).', 'target', 'ger', '#/orcamento'),
    C('honorarios', 'Receitas por tipo de honorário', 'Assessoria, avulsos, êxito, sucumbência, consultoria…', 'scale', 'ger'),
    C('tarifas', 'Tarifas financeiras', 'Tarifas de boleto, Pix, mensageria, NFS-e e bancárias.', 'receipt', 'ger'),
    C('lanc-categoria', 'Lançamentos por categoria', 'Lista detalhada de lançamentos organizados por categoria.', 'list', 'rd'),
  ] },
  { g: 'Centros e projetos', itens: [
    C('centros', 'Totais por centro', 'Receitas e despesas agrupadas por centro.', 'layers', 'ger'),
    C('evolucao-centros', 'Evolução por centro', 'Tendência das receitas por centro ao longo dos meses.', 'trendUp', 'ger'),
    C('metas-centros', 'Evolução das metas de centros', 'Previsto × realizado por centro de custo.', 'target', 'ger', '#/centros-custo'),
    C('projetos', 'Totais por projeto', 'Receitas e despesas agrupadas por projeto ou processo.', 'folder', 'ger'),
    C('resultado-projetos', 'Resultados dos projetos', 'Resultado financeiro de cada projeto ou processo.', 'target', 'ger'),
    C('lanc-centro', 'Lançamentos por centro', 'Lista detalhada de lançamentos organizados por centro.', 'list', 'rd'),
    C('lanc-projeto', 'Lançamentos por projeto', 'Lista detalhada de lançamentos organizados por projeto.', 'list', 'rd'),
  ] },
  { g: 'Clientes, contratos e profissionais', itens: [
    C('clientes', 'Totais por contato', 'Receitas, despesas diretas e resultado por cliente/fornecedor.', 'users', 'ger'),
    C('evolucao-clientes', 'Evolução por contato', 'Receita dos principais clientes ao longo dos meses.', 'trendUp', 'ger'),
    C('assessoria', 'Assessoria mensal recorrente', 'Receita recorrente contratada × recebida.', 'repeat', 'ger', '#/contratos'),
    C('lanc-contato', 'Lançamentos por contato', 'Lista detalhada de lançamentos organizados por contato.', 'list', 'rd'),
    C('contratos', 'Lançamentos por contrato', 'Receitas e custos por contrato.', 'briefcase', 'rd'),
    C('profissionais', 'Lançamentos por profissional', 'Receitas e custos atribuídos a cada profissional.', 'user', 'rd'),
    C('repasses', 'Repasses profissionais', 'Calculados, aprovados e pagos.', 'handshake', 'caixa', '#/repasses'),
    C('inadimplencia', 'Inadimplência', 'Faixas de atraso por cliente e contrato.', 'alert', 'caixa', '#/inadimplencia'),
  ] },
  { g: 'Contas e controles', itens: [
    C('fluxo', 'Fluxo de caixa', 'Entradas e saídas de caixa para gestão da liquidez.', 'wallet', 'caixa', '#/fluxo-caixa'),
    C('lanc-caixa', 'Lançamentos de caixa', 'Extrato detalhado de todas as entradas e saídas das contas.', 'file', 'caixa', '#/extrato'),
    C('a-pagar', 'Contas a pagar', 'Acompanhamento de contas e compromissos com vencimento.', 'expense', 'caixa', '#/a-pagar'),
    C('a-receber', 'Contas a receber', 'Valores de clientes com prazos e valores.', 'income', 'caixa', '#/a-receber'),
    C('pagas', 'Contas pagas', 'Histórico detalhado de todos os pagamentos realizados.', 'checkCircle', 'caixa', '#/pagas'),
    C('recebidas', 'Contas recebidas', 'Histórico detalhado de todos os valores recebidos.', 'checkCircle', 'caixa', '#/recebidas'),
    C('contas', 'Contas bancárias', 'Saldos, entradas, saídas e conciliação por conta.', 'bank', 'caixa'),
    C('conciliacao', 'Conciliação', 'Situação da conciliação por conta e divergências.', 'link', 'caixa'),
    C('auditoria', 'Auditoria financeira', 'Alterações, estornos, exclusões e reaberturas no período.', 'shield', 'ger'),
  ] },
];
const ALIAS = { receitas: 'evolucao-receitas', despesas: 'evolucao-despesas', 'contas-bancarias': 'contas', 'inadimplencia-rel': 'inadimplencia' };

export async function central(ctx) {
  if (!can('relatorio.operacional')) throw new db.PermissionError('Sem acesso a relatórios.');
  const todos = CATALOGO.flatMap(g => g.itens);
  const st = { q: '', tipo: '' };
  ctx.el.innerHTML = `${pageHead('Relatórios', `Todos respeitam o período do topo (${esc(periodLabel(app.periodo.inicio, app.periodo.fim))}), têm detalhamento por clique e exportação em PDF (A4), Excel e CSV.`)}
    <div class="rel-filtros"><label class="rel-busca">${icon('search', 18)}<input class="input" id="rq" placeholder="Pesquisar relatório" autocomplete="off"></label>
      <div class="rel-chips"><button class="rel-chip on" data-t="">Todos</button>${Object.entries(TIPOS_REL).map(([k, l]) => `<button class="rel-chip" data-t="${k}"><i class="rel-dot ${k}"></i>${esc(l)}</button>`).join('')}</div></div>
    <div class="report-cards rel-grid" id="rg"></div>`;
  const grid = ctx.el.querySelector('#rg');
  const draw = () => {
    const n = norm(st.q);
    const lista = todos.filter(r => (!st.tipo || r.tipo === st.tipo) && (!n || norm(`${r.titulo} ${r.desc}`).includes(n)));
    grid.innerHTML = lista.length ? lista.map(r => `<a class="report-card rel-${r.tipo}" href="${r.rota}" style="text-decoration:none;color:inherit"><span class="rc-ico">${icon(r.ic, 18)}</span><div><h4>${esc(r.titulo)}</h4><p>${esc(r.desc)}</p></div></a>`).join('')
      : `<div class="md-empty" style="grid-column:1/-1">${icon('search', 40)}<p>Nenhum relatório encontrado.</p></div>`;
  };
  ctx.el.querySelector('#rq').oninput = (e) => { st.q = e.target.value; draw(); };
  ctx.el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { st.tipo = b.dataset.t; ctx.el.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  draw();
}

// ---------- Definições do motor genérico ----------
const DEFS = {
  'evolucao-receitas': { dim: 'raiz', tipo: 'receita', modo: 'evolucao' },
  'evolucao-despesas': { dim: 'raiz', tipo: 'despesa', modo: 'evolucao' },
  categorias: { dim: 'categoria', tipo: 'despesa', modo: 'totais' },
  'lanc-categoria': { dim: 'categoria', tipo: 'ambos', modo: 'lancamentos' },
  honorarios: { dim: 'raiz', tipo: 'receita', modo: 'totais', grupo: 'receita_operacional' },
  tarifas: { dim: 'categoria', tipo: 'despesa', modo: 'evolucao', raizCodigo: 'desp.tarifas' },
  clientes: { dim: 'cliente', tipo: 'receita', modo: 'totais' },
  'evolucao-clientes': { dim: 'cliente', tipo: 'receita', modo: 'evolucao' },
  'lanc-contato': { dim: 'cliente', tipo: 'ambos', modo: 'lancamentos' },
  'lanc-centro': { dim: 'centro', tipo: 'ambos', modo: 'lancamentos' },
  'lanc-projeto': { dim: 'projeto', tipo: 'ambos', modo: 'lancamentos' },
  contratos: { dim: 'contrato', tipo: 'ambos', modo: 'totais' },
  profissionais: { dim: 'profissional', tipo: 'ambos', modo: 'totais' },
  centros: { dim: 'centro', tipo: 'ambos', modo: 'totais' },
  'evolucao-centros': { dim: 'centro', tipo: 'receita', modo: 'evolucao' },
  projetos: { dim: 'projeto', tipo: 'ambos', modo: 'totais' },
  'resultado-projetos': { dim: 'projeto', tipo: 'ambos', modo: 'totais' },
};
const DIMS = { categoria: 'Categoria', raiz: 'Categoria principal', grupo: 'Natureza gerencial', cliente: 'Cliente / fornecedor', centro: 'Centro', projeto: 'Projeto / processo', contrato: 'Contrato', profissional: 'Profissional', conta: 'Conta', mes: 'Mês' };
function chaveDim(dim, e) {
  switch (dim) {
    case 'categoria': return e.categoriaId; case 'raiz': return e.raizId; case 'grupo': return e.grupo; case 'cliente': return e.pessoaId || '__sem';
    case 'centro': return e.centroId || '__sem'; case 'projeto': return e.projetoId || '__sem'; case 'contrato': return e.contratoId || '__sem';
    case 'profissional': return e.profissionalId || '__sem'; case 'conta': return e.contaId || '__sem'; case 'mes': return ym(e.data); default: return '__sem';
  }
}
function nomeDim(dim, k) {
  if (k === '__sem') return '(não informado)';
  switch (dim) {
    case 'categoria': return L.nomeCategoria(k); case 'raiz': return L.nomeCategoria(k, false); case 'grupo': return GRUPOS[k]?.label || k;
    case 'cliente': case 'profissional': return nomePessoa(k) || '?'; case 'centro': return nomeCentro(k) || '?'; case 'projeto': return db.get('projetos', k)?.nome || '?';
    case 'contrato': { const c = db.get('contratos', k); return c ? `${nomePessoa(c.clienteId)} — ${c.descricao || c.tipo}` : '?'; }
    case 'conta': return nomeConta(k) || '?'; case 'mes': return ymLabel(k); default: return k;
  }
}

export async function relatorio(ctx) {
  if (!can('relatorio.operacional')) throw new db.PermissionError('Sem acesso a relatórios.');
  const id = ALIAS[ctx.params.id] || ctx.params.id || 'categorias';
  const cat = CATALOGO.flatMap(g => g.itens).find(r => r.id === id);
  if (cat && !cat.rota.startsWith('#/rel')) { location.hash = cat.rota; return; }
  if (id === 'contas') return relContas(ctx);
  if (id === 'conciliacao') return relConciliacao(ctx);
  if (id === 'auditoria') return relAuditoria(ctx);
  if (id === 'evolucao-patrimonial') return relPatrimonial(ctx);
  const def = { ...DEFS[id] };
  if (['dre', 'resultado-projetos', 'contratos', 'clientes'].includes(id) && !can('relatorio.gerencial') && id !== 'clientes') throw new db.PermissionError('Relatório gerencial restrito.');
  const p = ctx.params;
  const st = { dim: p.dim || def.dim, tipo: p.tipo || def.tipo, modo: p.modo || def.modo, vis: p.vis || (def.modo === 'evolucao' ? 'linhas' : 'barras'), regime: p.regime || db.getConfig('geral', {}).regime || 'caixa', conta: p.conta || '', origem: p.origem || '', foraResultado: p.fora === '1' };
  const { inicio, fim } = app.periodo;
  const render = () => {
    let list = R.entradas({ inicio, fim, regime: st.regime, filtros: { contaIds: st.conta ? [st.conta] : null, origem: st.origem || null } });
    if (!st.foraResultado) list = list.filter(e => GRUPOS[e.grupo]?.resultado);
    if (def.grupo) list = list.filter(e => e.grupo === def.grupo);
    if (def.raizCodigo) { const r = db.all('categorias').find(c => c.codigo === def.raizCodigo); list = list.filter(e => e.raizId === r?.id); }
    if (st.tipo !== 'ambos') list = list.filter(e => e.tipo === st.tipo);
    const agg = new Map();
    for (const e of list) { const k = chaveDim(st.dim, e); const a = agg.get(k) || { k, receitas: 0, despesas: 0, itens: [] }; if (e.tipo === 'receita') a.receitas += e.valor; else a.despesas += e.valor; a.itens.push(e); agg.set(k, a); }
    const linhas = [...agg.values()].map(a => ({ ...a, nome: nomeDim(st.dim, a.k), resultado: a.receitas - a.despesas, valor: st.tipo === 'despesa' ? a.despesas : st.tipo === 'receita' ? a.receitas : a.receitas - a.despesas })).sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
    const total = sum(linhas.map(l => l.valor));
    const meses = monthsBetween(ym(inicio), ym(fim));
    ctx.el.innerHTML = `${pageHead(cat?.titulo || 'Relatório', `${esc(cat?.desc || '')} Período: <b>${esc(periodLabel(inicio, fim))}</b>, regime de ${st.regime === 'competencia' ? 'competência' : 'caixa'}.`, `${exportBar()}<a class="btn ghost" href="#/relatorios">${icon('chevL', 16)} Central</a>`)}
      <div class="filters">
        <select class="select" id="f-dim" title="Agrupar por">${options(Object.entries(DIMS).map(([k, v]) => ({ value: k, label: `Por ${v.toLowerCase()}` })), st.dim)}</select>
        <select class="select" id="f-tipo">${options([{ value: 'receita', label: 'Receitas' }, { value: 'despesa', label: 'Despesas' }, { value: 'ambos', label: 'Receitas e despesas (resultado)' }], st.tipo)}</select>
        <select class="select" id="f-modo">${options([{ value: 'totais', label: 'Totais' }, { value: 'evolucao', label: 'Evolução mensal' }, { value: 'lancamentos', label: 'Lançamentos detalhados' }], st.modo)}</select>
        <select class="select" id="f-vis">${options([{ value: 'tabela', label: 'Somente tabela' }, { value: 'barras', label: 'Gráfico de barras' }, { value: 'linhas', label: 'Gráfico de linhas' }, { value: 'pizza', label: 'Gráfico circular' }], st.vis)}</select>
        <select class="select" id="f-reg">${options([{ value: 'caixa', label: 'Regime de caixa' }, { value: 'competencia', label: 'Regime de competência' }], st.regime)}</select>
        <select class="select" id="f-conta">${contasOptions(st.conta, { empty: 'Todas as contas', incluirInativas: true })}</select>
        <select class="select" id="f-orig">${options([{ value: '', label: 'Todas as origens' }, { value: 'manual', label: 'Manual' }, { value: 'asaas', label: 'Asaas' }, { value: 'importacao', label: 'Importação bancária' }, { value: 'conciliacao', label: 'Conciliação' }, { value: 'cartao', label: 'Cartão' }], st.origem)}</select>
        <label class="switch small"><input type="checkbox" id="f-fora" ${st.foraResultado ? 'checked' : ''}> Incluir itens fora do resultado</label>
      </div>
      <div class="card" style="margin-bottom:16px" id="vis-card"><div class="card-body" style="padding-top:14px"><div id="vis"></div></div></div>
      <div class="card"><div id="tb"></div></div>`;
    if (st.vis === 'tabela' || st.modo === 'lancamentos') ctx.el.querySelector('#vis-card').classList.add('hidden');
    const top = linhas.filter(l => l.valor).slice(0, st.modo === 'evolucao' ? 5 : 12);
    const host = ctx.el.querySelector('#vis');
    const drill = (k) => { if (st.dim === 'categoria' || st.dim === 'raiz') location.hash = `#/lancamentos?categoria=${k}&de=${inicio}&ate=${fim}&base=${st.regime === 'competencia' ? 'competencia' : 'pagamento'}`; else if (st.dim === 'cliente' && k !== '__sem') location.hash = `#/clientes?id=${k}`; };
    if (st.modo === 'evolucao' && st.vis !== 'tabela') {
      const series = top.map(l => ({ name: l.nome, values: meses.map(m => sum(l.itens.filter(e => ym(e.data) === m).map(e => (st.tipo === 'ambos' ? (e.tipo === 'receita' ? 1 : -1) : 1) * e.valor))) }));
      if (series.length > 1) host.insertAdjacentHTML('beforebegin', '');
      const div = document.createElement('div'); host.appendChild(div);
      if (st.vis === 'barras') barChart(div, { labels: meses.map(m => ymLabel(m, true)), series, stacked: true, height: 260 });
      else lineChart(div, { labels: meses.map(m => ymLabel(m, true)), series, height: 260 });
      if (series.length > 1) host.insertAdjacentHTML('afterbegin', `<div class="legend-inline">${series.map((s, i) => `<span><i class="${st.vis === 'barras' ? 'box' : ''}" style="background:var(--s${i + 1})"></i>${esc(s.name)}</span>`).join('')}</div>`);
    } else if (st.vis === 'pizza') {
      donut(host, { items: linhas.filter(l => l.valor > 0).map(l => ({ key: l.k, label: l.nome, value: l.valor })), centerLabel: 'Total', onClick: drill });
    } else if (st.vis === 'barras') {
      barChart(host, { labels: top.map(l => l.nome.length > 14 ? l.nome.slice(0, 13) + '…' : l.nome), series: [{ name: st.tipo === 'despesa' ? 'Despesas' : st.tipo === 'receita' ? 'Receitas' : 'Resultado', values: top.map(l => l.valor), color: 'var(--s1)' }], height: 240, tipTitle: (i) => top[i].nome, onClick: (i) => drill(top[i].k) });
    } else if (st.vis === 'linhas') {
      const series = [{ name: 'Total', values: meses.map(m => sum(list.filter(e => ym(e.data) === m).map(e => (st.tipo === 'ambos' ? (e.tipo === 'receita' ? 1 : -1) : 1) * e.valor))), color: 'var(--s1)' }];
      lineChart(host, { labels: meses.map(m => ymLabel(m, true)), series, height: 240 });
    }
    const tb = ctx.el.querySelector('#tb');
    if (st.modo === 'lancamentos') {
      const rows = list.sort((a, b) => nomeDim(st.dim, chaveDim(st.dim, a)).localeCompare(nomeDim(st.dim, chaveDim(st.dim, b)), 'pt-BR') || (a.data < b.data ? -1 : 1));
      let h = '<div class="table-wrap"><table class="t compact"><thead><tr><th>Data</th><th>Descrição</th><th>Conta</th><th class="num">Valor</th></tr></thead><tbody>';
      for (const l of linhas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))) {
        h += `<tr class="total"><td colspan="3">${esc(l.nome)}</td><td class="num">${fmt(l.valor)}</td></tr>`;
        for (const e of l.itens.sort((a, b) => a.data < b.data ? -1 : 1)) { const t = e.tituloId ? db.get('titulos', e.tituloId) : null; h += `<tr class="clickable" data-t="${e.tituloId || ''}"><td>${fmtDate(e.data)}</td><td>${esc(t?.descricao || '')}<span class="small muted"> · ${esc(st.dim === 'categoria' ? nomePessoa(e.pessoaId) : L.nomeCategoria(e.categoriaId, false))}</span></td><td class="small">${esc(nomeConta(e.contaId))}</td><td class="num">${money(e.tipo === 'receita' ? e.valor : -e.valor)}</td></tr>`; }
      }
      h += `</tbody><tfoot><tr><td colspan="3">Total</td><td class="num">${fmt(total)}</td></tr></tfoot></table></div>`;
      tb.innerHTML = rows.length ? h : emptyState({ title: 'Sem lançamentos no período' });
      tb.querySelectorAll('[data-t]').forEach(tr => tr.onclick = async () => { if (tr.dataset.t) { const { abrirDetalhe } = await import('./lancamentos.js'); abrirDetalhe(tr.dataset.t); } });
      ctx.exp = { titulo: cat?.titulo, cols: [{ label: DIMS[st.dim], value: e => nomeDim(st.dim, chaveDim(st.dim, e)) }, { label: 'Data', type: 'date', value: e => e.data }, { label: 'Descrição', value: e => db.get('titulos', e.tituloId)?.descricao || '' }, { label: 'Categoria', value: e => L.nomeCategoria(e.categoriaId) }, { label: 'Cliente/fornecedor', value: e => nomePessoa(e.pessoaId) }, { label: 'Conta', value: e => nomeConta(e.contaId) }, { label: 'Valor', type: 'money', value: e => e.tipo === 'receita' ? e.valor : -e.valor }], rows };
    } else if (st.modo === 'evolucao') {
      const t = new DataTable(tb, {
        pageSize: 100, sortKey: 'valor', sortDir: -1, idKey: 'k', onRowClick: (l) => drill(l.k), compact: true,
        columns: [{ key: 'nome', label: DIMS[st.dim] }, ...meses.map((m, i) => ({ key: m, label: ymLabel(m, true), num: true, render: l => { const v = sum(l.itens.filter(e => ym(e.data) === m).map(e => (st.tipo === 'ambos' ? (e.tipo === 'receita' ? 1 : -1) : 1) * e.valor)); return v ? fmt(v) : '<span class="subtle">—</span>'; }, sort: l => sum(l.itens.filter(e => ym(e.data) === m).map(e => e.valor)) })), { key: 'valor', label: 'Total', num: true, render: l => `<b>${fmt(l.valor)}</b>` }],
        footer: () => `<tr><td>Total</td>${meses.map(m => `<td class="num">${fmt(sum(list.filter(e => ym(e.data) === m).map(e => (st.tipo === 'ambos' ? (e.tipo === 'receita' ? 1 : -1) : 1) * e.valor)))}</td>`).join('')}<td class="num">${fmt(total)}</td></tr>`,
        empty: emptyState({ title: 'Sem valores no período' }),
      });
      t.setRows(linhas);
      ctx.exp = { titulo: cat?.titulo, cols: [{ label: DIMS[st.dim], value: l => l.nome }, ...meses.map(m => ({ label: ymLabel(m, true), type: 'money', value: l => sum(l.itens.filter(e => ym(e.data) === m).map(e => (st.tipo === 'ambos' ? (e.tipo === 'receita' ? 1 : -1) : 1) * e.valor)) })), { label: 'Total', type: 'money', value: l => l.valor }], rows: linhas, orientacao: 'paisagem' };
    } else {
      const t = new DataTable(tb, {
        pageSize: 100, sortKey: 'valor', sortDir: -1, idKey: 'k', onRowClick: (l) => drill(l.k),
        columns: [{ key: 'nome', label: DIMS[st.dim] }, ...(st.tipo === 'ambos' ? [{ key: 'receitas', label: 'Receitas', num: true, render: l => fmt(l.receitas) }, { key: 'despesas', label: 'Despesas', num: true, render: l => fmt(-l.despesas) }, { key: 'valor', label: 'Resultado', num: true, render: l => money(l.valor) }, { key: 'margem', label: 'Margem', num: true, render: l => fmtPct(pct(l.resultado, l.receitas)), sort: l => pct(l.resultado, l.receitas) }] : [{ key: 'valor', label: st.tipo === 'despesa' ? 'Despesas' : 'Receitas', num: true, render: l => fmt(l.valor) }, { key: 'part', label: '% do total', num: true, render: l => fmtPct(pct(l.valor, total)), sort: l => l.valor }]), { key: 'qtd', label: 'Lançamentos', num: true, render: l => new Set(l.itens.map(e => e.tituloId || e.movId)).size, sort: l => l.itens.length }],
        footer: () => `<tr><td>Total</td>${st.tipo === 'ambos' ? `<td class="num">${fmt(sum(linhas.map(l => l.receitas)))}</td><td class="num">${fmt(-sum(linhas.map(l => l.despesas)))}</td><td class="num">${fmt(total)}</td><td></td>` : `<td class="num">${fmt(total)}</td><td class="num">100%</td>`}<td></td></tr>`,
        empty: emptyState({ title: 'Sem valores no período', text: 'Mude o período no topo ou os filtros.' }),
      });
      t.setRows(linhas);
      ctx.exp = { titulo: cat?.titulo, cols: [{ label: DIMS[st.dim], value: l => l.nome }, { label: 'Receitas', type: 'money', value: l => l.receitas }, { label: 'Despesas', type: 'money', value: l => l.despesas }, { label: 'Resultado', type: 'money', value: l => l.resultado }, { label: '% do total', type: 'pct', value: l => pct(l.valor, total) }], rows: linhas };
    }
    const sync = () => { st.dim = ctx.el.querySelector('#f-dim').value; st.tipo = ctx.el.querySelector('#f-tipo').value; st.modo = ctx.el.querySelector('#f-modo').value; st.vis = ctx.el.querySelector('#f-vis').value; st.regime = ctx.el.querySelector('#f-reg').value; st.conta = ctx.el.querySelector('#f-conta').value; st.origem = ctx.el.querySelector('#f-orig').value; st.foraResultado = ctx.el.querySelector('#f-fora').checked; render(); };
    ctx.el.querySelectorAll('.filters select, .filters input').forEach(x => x.addEventListener('change', sync));
    bindExport(ctx.el, () => ({ ...ctx.exp, filtros: `${DIMS[st.dim]}; ${st.tipo}; regime ${st.regime}${st.conta ? '; conta ' + nomeConta(st.conta) : ''}` }));
  };
  render();
}

function relContas(ctx) {
  const { inicio, fim } = app.periodo;
  const rows = db.all('contas').map(c => {
    const movs = (L.idx.movsPorConta().get(c.id) || []).filter(m => m.data >= inicio && m.data <= fim);
    const r = E.resumo(c.id, inicio, fim);
    return { c, ini: L.saldoConta(c.id, addDays(inicio, -1)), ent: sum(movs.filter(m => m.valor > 0).map(m => m.valor)), sai: sum(movs.filter(m => m.valor < 0).map(m => m.valor)), fim: L.saldoConta(c.id, fim < today() ? fim : today()), conc: r.percentual, naoConc: movs.filter(m => !m.conciliacaoId && !m.estornadoPorId && m.tipo !== 'estorno').length };
  });
  ctx.el.innerHTML = `${pageHead('Contas bancárias', `Saldos e movimentação por conta — ${esc(periodLabel(inicio, fim))}.`, `${exportBar()}<a class="btn ghost" href="#/relatorios">${icon('chevL', 16)} Central</a>`)}<div class="card"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), { pageSize: 100, idKey: 'id', onRowClick: (r) => { location.hash = `#/extrato?conta=${r.c.id}`; },
    columns: [{ key: 'nome', label: 'Conta', render: r => `${esc(r.c.nome)}<div class="small muted">${esc(r.c.instituicao || '')}</div>`, sort: r => r.c.nome }, { key: 'ini', label: 'Saldo inicial', num: true, render: r => fmt(r.ini) }, { key: 'ent', label: 'Entradas', num: true, render: r => `<span class="pos">${fmt(r.ent)}</span>` }, { key: 'sai', label: 'Saídas', num: true, render: r => `<span class="neg">${fmt(r.sai)}</span>` }, { key: 'fim', label: 'Saldo final', num: true, render: r => `<b>${fmt(r.fim)}</b>` }, { key: 'conc', label: '% conciliado', num: true, render: r => fmtPct(r.conc) }, { key: 'naoConc', label: 'Não conciliados', num: true }] });
  t.setRows(rows.map(r => ({ ...r, id: r.c.id })));
  bindExport(ctx.el, () => ({ titulo: 'Contas bancárias', cols: [{ label: 'Conta', value: r => r.c.nome }, { label: 'Saldo inicial', type: 'money', value: r => r.ini }, { label: 'Entradas', type: 'money', value: r => r.ent }, { label: 'Saídas', type: 'money', value: r => r.sai }, { label: 'Saldo final', type: 'money', value: r => r.fim }, { label: '% conciliado', type: 'pct', value: r => r.conc }], rows }));
}
function relConciliacao(ctx) {
  const { inicio, fim } = app.periodo;
  const rows = db.all('contas').filter(c => c.tipo !== 'cartao').map(c => ({ c, r: E.resumo(c.id, inicio, fim) }));
  const divs = E.divergencias();
  ctx.el.innerHTML = `${pageHead('Relatório de conciliação', `Situação da conciliação — ${esc(periodLabel(inicio, fim))}.`, `${exportBar()}<a class="btn" href="#/conciliacao">${icon('link', 16)} Conciliar</a>`)}
    <div class="card" style="margin-bottom:16px"><div id="tb"></div></div>
    <div class="card"><div class="card-head"><h3>Divergências (${divs.length})</h3></div><div class="card-body">${divs.slice(0, 80).map(d => `<div class="alert-item ${d.gravidade}"><span class="a-ico">${icon('alert', 14)}</span><div><div style="font-weight:600">${esc(d.titulo)}</div><div class="small muted">${esc(d.detalhe)}</div></div></div>`).join('') || '<p class="muted">Nenhuma.</p>'}</div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), { pageSize: 100, idKey: 'id', onRowClick: (x) => { location.hash = `#/conciliacao?conta=${x.c.id}`; },
    columns: [{ key: 'n', label: 'Conta', render: x => esc(x.c.nome), sort: x => x.c.nome }, { key: 'l', label: 'Linhas importadas', num: true, render: x => x.r.linhas }, { key: 'tc', label: 'Total conciliado', num: true, render: x => fmt(x.r.totalConciliado) }, { key: 'tp', label: 'Total pendente', num: true, render: x => fmt(x.r.totalPendente) }, { key: 'p', label: '% conciliado', num: true, render: x => fmtPct(x.r.percentual) }, { key: 's', label: 'Saldo extrato × sistema', num: true, render: x => x.r.saldo ? `${fmt(x.r.saldo.valor)} × ${fmt(x.r.saldo.calculado)}${x.r.saldo.diferenca ? `<div class="small neg">dif. ${fmt(x.r.saldo.diferenca)}</div>` : '<div class="small pos">confere</div>'}` : '<span class="subtle">—</span>' }] });
  t.setRows(rows.map(x => ({ ...x, id: x.c.id })));
  bindExport(ctx.el, () => ({ titulo: 'Conciliação', cols: [{ label: 'Conta', value: x => x.c.nome }, { label: 'Linhas', value: x => x.r.linhas }, { label: 'Conciliado', type: 'money', value: x => x.r.totalConciliado }, { label: 'Pendente', type: 'money', value: x => x.r.totalPendente }, { label: '% conciliado', type: 'pct', value: x => x.r.percentual }, { label: 'Saldo extrato', type: 'money', value: x => x.r.saldo?.valor }, { label: 'Saldo sistema', type: 'money', value: x => x.r.saldo?.calculado }, { label: 'Diferença', type: 'money', value: x => x.r.saldo?.diferenca }], rows }));
}
async function relAuditoria(ctx) {
  if (!can('auditoria.ver')) throw new db.PermissionError('Somente sócios e auditores podem ver a auditoria.');
  const { inicio, fim } = app.periodo;
  const evs = await db.auditList({ limite: 20000, filtro: e => e.ts.slice(0, 10) >= inicio && e.ts.slice(0, 10) <= fim && ['titulos', 'movimentos', 'contas', 'fechamentos', 'importacoes', 'categorias', 'conciliacoes', 'usuarios'].includes(e.entidade) });
  const sens = evs.filter(e => e.acao === 'excluir' || /estorno|reabertura|saldo inicial|desfeita|cancelamento|ajuste|natureza/i.test(e.descricao || '') || (e.entidade === 'titulos' && e.acao === 'alterar' && e.antes && e.depois && e.antes.valor !== e.depois.valor));
  const porUsuario = new Map();
  for (const e of evs) porUsuario.set(e.usuarioNome, (porUsuario.get(e.usuarioNome) || 0) + 1);
  ctx.el.innerHTML = `${pageHead('Auditoria financeira', `Eventos que alteram dados financeiros — ${esc(periodLabel(inicio, fim))}.`, `${exportBar()}<a class="btn" href="#/auditoria">${icon('shield', 16)} Trilha completa</a>`)}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">Eventos financeiros</div><div class="v">${evs.length}</div></div><div class="sm warn"><div class="l">Eventos sensíveis</div><div class="v">${sens.length}</div></div>${[...porUsuario.entries()].slice(0, 4).map(([u, n]) => `<div class="sm"><div class="l">${esc(u)}</div><div class="v">${n}</div></div>`).join('')}</div>
    <div class="card"><div class="card-head"><h3>Eventos sensíveis (exclusões, estornos, reaberturas, ajustes, alterações de valor)</h3></div><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), { pageSize: 50, sortKey: 'seq', sortDir: -1, compact: true,
    columns: [{ key: 'seq', label: '#', num: true }, { key: 'ts', label: 'Quando', render: e => fmtDateTime(e.ts) }, { key: 'usuarioNome', label: 'Usuário' }, { key: 'descricao', label: 'Operação', render: e => `${esc(e.descricao || e.acao)}<div class="small muted">${esc(e.entidade)} · ${esc(e.acao)}${e.antes?.valor !== undefined && e.depois?.valor !== undefined && e.antes.valor !== e.depois.valor ? ` · valor ${fmt(e.antes.valor)} → ${fmt(e.depois.valor)}` : ''}</div>` }, { key: 'justificativa', label: 'Justificativa', render: e => esc(e.justificativa || '') }],
    empty: emptyState({ ico: 'shield', title: 'Nenhum evento sensível no período' }) });
  t.setRows(sens);
  bindExport(ctx.el, () => ({ titulo: 'Auditoria financeira', cols: [{ label: 'Seq.', value: e => e.seq }, { label: 'Data/hora', value: e => fmtDateTime(e.ts) }, { label: 'Usuário', value: e => e.usuarioNome }, { label: 'Entidade', value: e => e.entidade }, { label: 'Ação', value: e => e.acao }, { label: 'Descrição', value: e => e.descricao }, { label: 'Justificativa', value: e => e.justificativa }, { label: 'Hash', value: e => e.hash.slice(0, 16) }], rows: sens }));
}
function relPatrimonial(ctx) {
  if (!can('relatorio.gerencial')) throw new db.PermissionError('Relatório gerencial restrito.');
  const meses = R.ultimosMeses(12, app.periodo.fim);
  const hoje = today();
  const pts = meses.map(m => { const d = ymEnd(m) < hoje ? ymEnd(m) : hoje; const b = R.balanco(d); return { m, disp: b.ativo.disponibilidades + b.ativo.investimentos, rec: b.ativo.receber, imob: b.ativo.imobilizado, pag: b.totalPassivo, pl: b.patrimonioLiquido }; });
  ctx.el.innerHTML = `${pageHead('Evolução patrimonial', 'Posição gerencial ao fim de cada mês (a receber e a pagar consideram os títulos em aberto na data).', exportBar())}
    <div class="card" style="margin-bottom:16px"><div class="card-body" style="padding-top:14px"><div class="legend-inline"><span><i style="background:var(--s1)"></i>Patrimônio líquido gerencial</span><span><i style="background:var(--s3)"></i>Disponível</span><span><i style="background:var(--s2)"></i>Obrigações</span></div><div id="ch"></div></div></div>
    <div class="card"><div class="table-wrap"><table class="t compact"><thead><tr><th>Mês</th><th class="num">Disponível</th><th class="num">A receber</th><th class="num">Imobilizado</th><th class="num">Obrigações</th><th class="num">PL gerencial</th></tr></thead><tbody>${pts.map(p => `<tr><td>${ymLabel(p.m)}</td><td class="num">${fmt(p.disp)}</td><td class="num">${fmt(p.rec)}</td><td class="num">${fmt(p.imob)}</td><td class="num">${fmt(-p.pag)}</td><td class="num"><b>${fmt(p.pl)}</b></td></tr>`).join('')}</tbody></table></div></div>
    ${notice('info', 'A posição de contas a receber/pagar em datas passadas considera a situação atual dos títulos (pagamentos posteriores à data são desconsiderados no saldo, mas títulos criados depois não existiam na data).')}`;
  lineChart(ctx.el.querySelector('#ch'), { labels: meses.map(m => ymLabel(m, true)), series: [{ name: 'PL gerencial', values: pts.map(p => p.pl), color: 'var(--s1)' }, { name: 'Disponível', values: pts.map(p => p.disp), color: 'var(--s3)' }, { name: 'Obrigações', values: pts.map(p => p.pag), color: 'var(--s2)' }], height: 240 });
  bindExport(ctx.el, () => ({ titulo: 'Evolução patrimonial', cols: [{ label: 'Mês', value: p => ymLabel(p.m) }, { label: 'Disponível', type: 'money', value: p => p.disp }, { label: 'A receber', type: 'money', value: p => p.rec }, { label: 'Imobilizado', type: 'money', value: p => p.imob }, { label: 'Obrigações', type: 'money', value: p => p.pag }, { label: 'PL gerencial', type: 'money', value: p => p.pl }], rows: pts }));
}
export { statusBadge, ymStart };
