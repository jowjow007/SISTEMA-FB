// Metas de faturamento e de despesas, orçamento mensal e centros de custo/resultado.

import * as db from '../lib/db.js';
import { esc } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, fmtPct, pct } from '../lib/money.js';
import { today, ym, ymLabel, ymStart, ymEnd, ymAdd, monthsBetween, periodLabel } from '../lib/dates.js';
import { toast, toastErr, modal, confirmDialog, field, options, moneyInput, bindMoney, readMoney, DataTable, emptyState, notice } from '../lib/ui.js';
import { meter, barChart, hbar } from '../lib/charts.js';
import { can } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { metaDoMes, salvarMeta, orcamentoMes, PERIODOS_META } from '../domain/gestao.js';
import { app, pageHead, money, categoriasOptions, centrosOptions, exportBar, bindExport, nomeCentro } from './common.js';

export async function metas(ctx) {
  if (!can('dashboard.ver')) throw new db.PermissionError('Sem acesso.');
  const tipo = ctx.params.tipo || 'receita';
  const mes = ym(app.periodo.fim);
  const ano = mes.slice(0, 4);
  const meses = monthsBetween(`${ano}-01`, `${ano}-12`);
  const serie = R.serieMensal(meses);
  const lista = db.all('metas').filter(m => m.tipo === tipo);
  const metaMes = metaDoMes(tipo, mes);
  const realMes = tipo === 'receita' ? serie[+mes.slice(5) - 1].receitas : serie[+mes.slice(5) - 1].despesas;
  // Metas por categoria/centro no mês
  const ent = R.entradas({ inicio: ymStart(mes), fim: ymEnd(mes) });
  const especificas = lista.filter(m => m.categoriaId || m.centroId).map(m => {
    const real = sum(ent.filter(e => e.tipo === tipo && (!m.categoriaId || e.raizId === m.categoriaId || e.categoriaId === m.categoriaId) && (!m.centroId || e.centroId === m.centroId)).map(e => e.valor));
    return { m, meta: metaDoMes(tipo, mes, { categoriaId: m.categoriaId || null, centroId: m.centroId || null }), real };
  }).filter((x, i, arr) => x.meta && arr.findIndex(y => y.m.categoriaId === x.m.categoriaId && y.m.centroId === x.m.centroId) === i);
  ctx.el.innerHTML = `${pageHead(tipo === 'receita' ? 'Metas de faturamento' : 'Metas de despesas', tipo === 'receita' ? 'Metas mensais, trimestrais ou anuais — gerais, por centro de resultado ou por categoria de receita. Previsto × realizado.' : 'Limites de gasto gerais ou por categoria/centro. Os alertas avisam ao atingir o percentual configurado.', `${can('meta.editar') ? `<button class="btn primary" data-a="nova">${icon('plus', 16)} Nova meta</button>` : ''}<a class="btn" href="#/metas-${tipo === 'receita' ? 'despesa' : 'receita'}">${tipo === 'receita' ? 'Metas de despesas' : 'Metas de faturamento'}</a>`)}
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><div class="card-head"><h3>${ymLabel(mes)}</h3></div><div class="card-body">${meter({ label: tipo === 'receita' ? 'Receita geral' : 'Despesa geral', atual: realMes, meta: metaMes, inverso: tipo === 'despesa' })}${especificas.map(x => meter({ label: `${x.m.categoriaId ? L.nomeCategoria(x.m.categoriaId, false) : ''}${x.m.centroId ? (x.m.categoriaId ? ' · ' : '') + nomeCentro(x.m.centroId) : ''}`, atual: x.real, meta: x.meta, inverso: tipo === 'despesa' })).join('')}</div></div>
      <div class="card"><div class="card-head"><h3>${ano}: meta × realizado</h3></div><div class="card-body"><div class="legend-inline"><span><i class="box" style="background:var(--s1)"></i>Realizado</span><span><i style="background:var(--text)"></i>Meta</span></div><div id="ch"></div></div></div>
    </div>
    <div class="card"><div class="card-head"><h3>Metas cadastradas</h3></div><div id="tb"></div></div>`;
  barChart(ctx.el.querySelector('#ch'), { labels: meses.map(m => ymLabel(m, true)), series: [{ name: 'Realizado', values: serie.map(s => tipo === 'receita' ? s.receitas : s.despesas), color: 'var(--s1)' }], line: { name: 'Meta', values: meses.map(m => metaDoMes(tipo, m)), color: 'var(--text)' }, height: 210 });
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'referencia', sortDir: -1, onRowClick: (m) => can('meta.editar') && formMeta(m),
    columns: [
      { key: 'periodo', label: 'Período', render: m => `${esc(PERIODOS_META[m.periodo])} · ${m.referencia === '*' ? 'todo mês (padrão)' : esc(m.referencia)}` },
      { key: 'escopo', label: 'Escopo', render: m => esc([m.categoriaId && L.nomeCategoria(m.categoriaId), m.centroId && nomeCentro(m.centroId)].filter(Boolean).join(' · ') || 'Geral') },
      { key: 'valor', label: 'Valor', num: true, render: m => fmt(m.valor) },
      { key: 'acoes', label: '', nosort: true, cls: 'actions', render: m => can('meta.editar') ? `<button class="btn sm ghost" data-del="${m.id}" title="Excluir">${icon('trash', 14)}</button>` : '' },
    ],
    empty: emptyState({ ico: 'target', title: 'Nenhuma meta cadastrada' }),
  });
  tbl.setRows(lista);
  ctx.el.querySelector('[data-a="nova"]')?.addEventListener('click', () => formMeta({ tipo }));
  ctx.el.querySelectorAll('[data-del]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); const r = await confirmDialog({ title: 'Excluir meta', message: 'Excluir esta meta?', danger: true, confirmLabel: 'Excluir' }); if (r.ok) { try { await db.del('metas', b.dataset.del, { perm: 'meta.editar', acao: 'Exclusão de meta' }); toast('Meta excluída.', 'ok'); } catch (err) { toastErr(err); } } });
}
function formMeta(m) {
  const tipo = m.tipo;
  modal({
    title: m.id ? 'Editar meta' : (tipo === 'receita' ? 'Nova meta de faturamento' : 'Nova meta de despesa'), size: '',
    body: `<div class="form-grid">
      ${field('Periodicidade', `<select class="select" id="m-p">${options(Object.entries(PERIODOS_META).map(([k, v]) => ({ value: k, label: v })), m.periodo || 'mensal')}</select>`, { cls: 'c4' })}
      <div class="field c8" id="m-refw"></div>
      ${field(tipo === 'receita' ? 'Categoria de receita (opcional)' : 'Categoria de despesa (opcional)', `<select class="select" id="m-c">${categoriasOptions(tipo, m.categoriaId || '', { empty: 'Geral (todas)' })}</select>`, { cls: 'c6' })}
      ${field('Centro (opcional)', `<select class="select" id="m-cen">${centrosOptions(m.centroId || '', { empty: 'Todos' })}</select>`, { cls: 'c6' })}
      ${field('Valor da meta', moneyInput('m-v', m.valor ?? null), { req: true, cls: 'c6' })}
    </div>`,
    onMount: (api) => {
      bindMoney(api.body);
      const ref = () => {
        const p = api.body.querySelector('#m-p').value;
        const y = today().slice(0, 4);
        const w = api.body.querySelector('#m-refw');
        if (p === 'mensal') w.innerHTML = `<label>Mês</label><select class="select" id="m-r">${options([{ value: '*', label: 'Todos os meses (padrão)' }, ...monthsBetween(`${+y - 1}-01`, `${+y + 1}-12`).map(x => ({ value: x, label: ymLabel(x) }))], m.referencia || ym(today()))}</select>`;
        else if (p === 'trimestral') w.innerHTML = `<label>Trimestre</label><select class="select" id="m-r">${options([+y - 1, +y, +y + 1].flatMap(a => [1, 2, 3, 4].map(q => ({ value: `${a}-T${q}`, label: `${q}º trimestre de ${a}` }))), m.referencia || `${y}-T${Math.floor((+today().slice(5, 7) - 1) / 3) + 1}`)}</select>`;
        else w.innerHTML = `<label>Ano</label><select class="select" id="m-r">${options([+y - 1, +y, +y + 1].map(a => ({ value: String(a), label: String(a) })), m.referencia || y)}</select>`;
      };
      api.body.querySelector('#m-p').onchange = ref; ref();
    },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      await salvarMeta({ id: m.id, tipo, periodo: b.querySelector('#m-p').value, referencia: b.querySelector('#m-r').value, categoriaId: b.querySelector('#m-c').value || null, centroId: b.querySelector('#m-cen').value || null, valor: readMoney(b.querySelector('#m-v')) });
      toast('Meta salva.', 'ok');
    } }],
  });
}

export async function orcamento(ctx) {
  if (!can('dashboard.ver')) throw new db.PermissionError('Sem acesso.');
  const mes = ym(app.periodo.fim);
  const linhas = orcamentoMes(mes);
  const alerta = db.getConfig('geral', {}).orcamentoAlertaPct ?? 80;
  const comMeta = linhas.filter(l => l.meta);
  ctx.el.innerHTML = `${pageHead(`Orçamento mensal — ${ymLabel(mes)}`, `Limites por categoria de despesa × realizado. Alerta ao atingir ${alerta}% (configurável).`, `${exportBar()}${can('meta.editar') ? `<a class="btn primary" href="#/metas-despesa">${icon('plus', 16)} Definir limites</a>` : ''}`)}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">Orçado (categorias com limite)</div><div class="v">${fmt(sum(comMeta.map(l => l.meta)))}</div></div><div class="sm"><div class="l">Realizado nessas categorias</div><div class="v">${fmt(sum(comMeta.map(l => l.realizado)))}</div></div><div class="sm neg"><div class="l">Acima do limite</div><div class="v">${comMeta.filter(l => l.realizado > l.meta).length}</div></div><div class="sm"><div class="l">Sem limite definido</div><div class="v">${fmt(sum(linhas.filter(l => !l.meta).map(l => l.realizado)))}</div></div></div>
    <div class="card"><div class="table-wrap"><table class="t"><thead><tr><th>Categoria</th><th class="num">Orçado</th><th class="num">Realizado</th><th style="width:30%">Consumo</th><th class="num">Disponível</th></tr></thead><tbody>
      ${linhas.sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1)).map(l => `<tr><td>${esc(l.nome)}</td><td class="num">${l.meta ? fmt(l.meta) : '<span class="subtle">sem limite</span>'}</td><td class="num">${fmt(l.realizado)}</td><td>${l.meta ? `<div class="progress ${l.pct >= 100 ? 'neg' : l.pct >= alerta ? 'warn' : 'pos'}"><span style="width:${Math.min(100, l.pct)}%"></span></div><div class="small muted">${fmtPct(l.pct)}</div>` : ''}</td><td class="num">${l.meta ? money(l.meta - l.realizado) : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Sem despesas nem limites no mês.</td></tr>'}
    </tbody></table></div></div>`;
  bindExport(ctx.el, () => ({ titulo: `Orçamento ${ymLabel(mes)}`, cols: [{ label: 'Categoria', value: l => l.nome }, { label: 'Orçado', type: 'money', value: l => l.meta }, { label: 'Realizado', type: 'money', value: l => l.realizado }, { label: '% consumido', type: 'pct', value: l => l.pct }], rows: linhas }));
}

export async function centros(ctx) {
  if (!can('relatorio.gerencial')) throw new db.PermissionError('Relatório gerencial restrito.');
  const tipo = ctx.params.tipo || 'resultado';
  const { inicio, fim } = app.periodo;
  const ent = R.entradas({ inicio, fim });
  const m = R.porDimensao(ent, 'centroId');
  const cs = db.all('centros').filter(c => c.ativo !== false && (c.tipo === tipo || c.tipo === 'ambos' || !c.tipo));
  const linhas = [...cs.map(c => ({ id: c.id, nome: c.nome, ...(m.get(c.id) || { receitas: 0, despesas: 0, resultado: 0 }) })), { id: '__sem', nome: 'Sem centro informado', ...(m.get('__sem') || { receitas: 0, despesas: 0, resultado: 0 }) }].filter(l => l.receitas || l.despesas || l.id !== '__sem');
  const meses = R.ultimosMeses(6, fim);
  ctx.el.innerHTML = `${pageHead(tipo === 'custo' ? 'Centros de custo' : 'Centros de resultado', `${esc(periodLabel(inicio, fim))}. ${tipo === 'custo' ? 'Despesas por centro de custo (estrutura).' : 'Receitas, despesas diretas e resultado por área de atuação.'}`, `${exportBar()}<a class="btn" href="#/cad-centros">${icon('settings', 16)} Cadastro de centros</a>`)}
    ${linhas.find(l => l.id === '__sem' && (l.receitas || l.despesas)) ? notice('warn', 'Há lançamentos sem centro informado. Preencha o centro (ou defina-o no cadastro do cliente) para melhorar a análise.') : ''}
    <div class="grid g2" style="margin:14px 0">
      <div class="card"><div class="card-head"><h3>${tipo === 'custo' ? 'Despesas' : 'Receitas'} por centro</h3></div><div class="card-body"><div id="hb"></div></div></div>
      <div class="card"><div class="card-head"><h3>Evolução (6 meses)</h3></div><div class="card-body"><div id="ch"></div></div></div>
    </div>
    <div class="card"><div id="tb"></div></div>`;
  hbar(ctx.el.querySelector('#hb'), { items: linhas.map(l => ({ key: l.id, label: l.nome, value: tipo === 'custo' ? l.despesas : l.receitas })).sort((a, b) => b.value - a.value), color: 'var(--s1)' });
  const top = linhas.filter(l => l.id !== '__sem').sort((a, b) => (tipo === 'custo' ? b.despesas - a.despesas : b.receitas - a.receitas)).slice(0, 3);
  const entMeses = R.entradas({ inicio: ymStart(meses[0]), fim: ymEnd(meses[meses.length - 1]) });
  barChart(ctx.el.querySelector('#ch'), { labels: meses.map(x => ymLabel(x, true)), series: top.map((c, i) => ({ name: c.nome, values: meses.map(mm => sum(entMeses.filter(e => e.centroId === c.id && ym(e.data) === mm && e.tipo === (tipo === 'custo' ? 'despesa' : 'receita')).map(e => e.valor))), color: ['var(--s1)', 'var(--s2)', 'var(--s3)'][i] })), height: 200 });
  if (top.length > 1) ctx.el.querySelector('#ch').insertAdjacentHTML('afterbegin', `<div class="legend-inline">${top.map((c, i) => `<span><i class="box" style="background:${['var(--s1)', 'var(--s2)', 'var(--s3)'][i]}"></i>${esc(c.nome)}</span>`).join('')}</div>`);
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: tipo === 'custo' ? 'despesas' : 'receitas', sortDir: -1,
    columns: [{ key: 'nome', label: 'Centro' }, { key: 'receitas', label: 'Receitas', num: true, render: l => fmt(l.receitas) }, { key: 'despesas', label: 'Despesas', num: true, render: l => fmt(-l.despesas) }, { key: 'resultado', label: 'Resultado', num: true, render: l => money(l.resultado) }, { key: 'margem', label: 'Margem', num: true, render: l => fmtPct(pct(l.resultado, l.receitas)), sort: l => pct(l.resultado, l.receitas) }],
  });
  tbl.setRows(linhas);
  bindExport(ctx.el, () => ({ titulo: tipo === 'custo' ? 'Centros de custo' : 'Centros de resultado', cols: [{ label: 'Centro', value: l => l.nome }, { label: 'Receitas', type: 'money', value: l => l.receitas }, { label: 'Despesas', type: 'money', value: l => l.despesas }, { label: 'Resultado', type: 'money', value: l => l.resultado }], rows: linhas }));
}
export { ymAdd };
