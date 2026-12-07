// Visão geral (cartões no padrão do Meu Dinheiro), resumo financeiro (mobile-first) e central de pendências/alertas.

import * as db from '../lib/db.js';
import { esc, sumBy } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, fmtPct, pct, sum, fmtCompact } from '../lib/money.js';
import { today, fmtDate, fmtDateShort, ym, ymLabel, ymStart, ymEnd, monthsBetween, diffDays, addDays, periodLabel, ymAdd } from '../lib/dates.js';
import { emptyState, statusBadge, infoTip, toast, modal, notice } from '../lib/ui.js';
import { donut, sparkline, barChart, meter, hbar } from '../lib/charts.js';
import { can, usuarioAtual } from '../domain/auth.js';
import { idx, infoTitulo, saldoConta, saldoProjetado, nomeCategoria } from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { alertas, metaDoMes, dispensarAlerta } from '../domain/gestao.js';
import { app, pageHead, kpiCard, money, bindGo, nomePessoa, nomeConta, periodoTexto } from './common.js';

// Cartões da visão geral. As três colunas reproduzem a organização da visão geral do Meu Dinheiro
// (a pagar e a receber · saldos e categorias · metas e últimos lançamentos); os demais são opcionais.
const WIDGETS = {
  kpis: { label: 'Indicadores principais', topo: true, exec: true },
  pagar: { label: 'Contas a pagar', exec: false },
  receber: { label: 'Contas a receber', exec: false },
  saldos: { label: 'Saldos de caixa', exec: true },
  'desp-cat': { label: 'Despesas por categoria', exec: true },
  'rec-cat': { label: 'Receitas por categoria', exec: true },
  'meta-rec': { label: 'Metas de receitas', exec: true },
  'meta-desp': { label: 'Metas de despesas', exec: true },
  ultimos: { label: 'Últimos lançamentos', exec: false },
  fluxo: { label: 'Fluxo de caixa', exec: true },
  inad: { label: 'Inadimplência', exec: true },
  conc: { label: 'Aguardando conciliação', exec: false },
  alertas: { label: 'Alertas financeiros', exec: true },
  recorrentes: { label: 'Receitas recorrentes previstas', exec: true },
  proximas: { label: 'Próximos vencimentos', exec: false },
};
const COLUNAS_PADRAO = {
  a: ['pagar', 'receber', 'fluxo', 'inad'],
  b: ['saldos', 'desp-cat', 'rec-cat', 'conc', 'recorrentes'],
  c: ['meta-rec', 'meta-desp', 'ultimos', 'alertas', 'proximas'],
};
const OCULTOS_PADRAO = ['kpis', 'fluxo', 'inad', 'conc', 'recorrentes', 'alertas', 'proximas'];
let fecharFab = () => {};
const cfgKey = () => `dash2:${usuarioAtual().id}`;
function cfgDash() {
  const c = db.getConfig(cfgKey(), {});
  const cols = { a: [], b: [], c: [] };
  const usados = new Set();
  for (const k of ['a', 'b', 'c']) for (const w of (c.cols?.[k] || COLUNAS_PADRAO[k])) if (WIDGETS[w] && !WIDGETS[w].topo && !usados.has(w)) { cols[k].push(w); usados.add(w); }
  for (const k of ['a', 'b', 'c']) for (const w of COLUNAS_PADRAO[k]) if (!usados.has(w)) { cols[k].push(w); usados.add(w); }
  return { cols, ocultos: c.ocultos || [...OCULTOS_PADRAO], executivo: !!c.executivo, contasTotal: c.contasTotal || null };
}
/** Contas de caixa da visão geral (cartões ficam em Cartões de crédito). */
const contasCaixa = () => db.all('contas').filter(c => c.ativa !== false && c.tipo !== 'cartao');

export async function dashboard(ctx) {
  if (!can('dashboard.ver')) {
    if (can('repasse.proprio')) { location.hash = '#/repasses'; return; }
    throw new db.PermissionError('Seu perfil não tem acesso ao painel financeiro.');
  }
  const { inicio, fim } = app.periodo;
  const cfg = cfgDash();
  let editando = false;
  const contasSel = cfg.contasTotal ? contasCaixa().filter(c => cfg.contasTotal.includes(c.id)) : contasCaixa();
  const k = R.kpis({ inicio, fim, contaIds: contasSel.map(c => c.id) });
  const meses = R.ultimosMeses(12, fim);
  const serie = R.serieMensal(meses);
  const serieSaldo = R.serieSaldo(meses, contasSel);
  const regime = db.getConfig('geral', {}).regime === 'competencia' ? 'competência' : 'caixa';
  const dados = { k, serie, serieSaldo, contasSel, inicio, fim, meses, cfg };
  let nCols = 0;

  const visivel = (w) => !cfg.ocultos.includes(w) && (!cfg.executivo || WIDGETS[w].exec);
  const montar = (w) => {
    const el = document.createElement('div');
    el.className = `widget ${editando ? 'editing' : ''}`;
    el.dataset.w = w;
    el.draggable = editando;
    try { RENDER[w](el, dados); }
    catch (e) { console.error(e); el.innerHTML = `<div class="card"><div class="card-body"><div class="state-err small">Erro ao montar “${esc(WIDGETS[w].label)}”: ${esc(e.message)}</div></div></div>`; }
    if (editando) {
      const head = el.querySelector('.card-head') || el.firstElementChild;
      const b = document.createElement('button');
      b.className = 'btn sm ghost'; b.innerHTML = icon('eyeOff', 14); b.title = 'Ocultar';
      b.onclick = async (e) => { e.stopPropagation(); cfg.ocultos.push(w); await salvar(); render(); };
      if (head?.classList.contains('card-head')) (head.querySelector('.tools') || head).appendChild(b); else el.prepend(b);
    }
    return el;
  };
  const render = () => {
    ctx.el.innerHTML = `${pageHead('Visão geral', `Período: <b>${esc(periodoTexto())}</b> · regime de ${regime} ${infoTip('Regime de caixa: receitas e despesas pela data efetiva do pagamento. Regime de competência: pela data de competência do lançamento. Altere em Administração › Configurações.')}`,
      `<button class="btn ghost ${cfg.executivo ? 'primary' : ''}" data-act="exec">${icon('briefcase', 16)} Modo executivo</button>
       <button class="btn ghost ${editando ? 'gold' : ''}" data-act="edit">${icon('grip', 16)} ${editando ? 'Concluir personalização' : 'Personalizar'}</button>`)}
      ${cfg.executivo ? execBanner(k) : ''}
      ${editando ? `<div class="notice info" style="margin-bottom:14px">${icon('info', 18)}<div>Arraste os cartões para reorganizar (inclusive entre colunas). Use o ícone de olho para ocultar. ${cfg.ocultos.length ? `Ocultos — clique para mostrar: ${cfg.ocultos.filter(o => WIDGETS[o]).map(o => `<button class="linklike" data-show="${o}">${esc(WIDGETS[o].label)}</button>`).join(', ')}` : ''}</div></div>` : ''}
      <div id="dash-topo"></div><div class="dash-cols" id="dash-cols"></div>
      ${can('lancamento.criar') ? `<div class="fab-wrap" id="fab"><div class="fab-menu" hidden><button data-novo="receita">${icon('income', 16)} Receita</button><button data-novo="despesa">${icon('expense', 16)} Despesa</button><button data-novo="transferencia">${icon('transfer', 16)} Transferência</button></div><button class="fab" title="Novo lançamento" aria-label="Novo lançamento">${icon('plus', 24)}</button></div>` : ''}`;
    if (visivel('kpis')) ctx.el.querySelector('#dash-topo').appendChild(montar('kpis'));
    const els = {};
    for (const col of ['a', 'b', 'c']) for (const w of cfg.cols[col]) if (visivel(w)) { els[w] = montar(w); els[w].dataset.col = col; }
    nCols = 0;
    distribuir(els);
    bindGo(ctx.el);
    ctx.el.querySelector('[data-act="exec"]').onclick = async () => { cfg.executivo = !cfg.executivo; await salvar(); render(); };
    ctx.el.querySelector('[data-act="edit"]').onclick = () => { editando = !editando; render(); };
    ctx.el.querySelectorAll('[data-show]').forEach(b => b.onclick = async () => { cfg.ocultos = cfg.ocultos.filter(x => x !== b.dataset.show); await salvar(); render(); });
    const fab = ctx.el.querySelector('#fab');
    if (fab) {
      const menu = fab.querySelector('.fab-menu');
      fab.querySelector('.fab').onclick = (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; };
      document.removeEventListener('click', fecharFab);
      fecharFab = () => { menu.hidden = true; };
      document.addEventListener('click', fecharFab);
      fab.querySelectorAll('[data-novo]').forEach(b => b.onclick = async () => {
        menu.hidden = true;
        const L = await import('./lancamentos.js');
        if (b.dataset.novo === 'transferencia') L.formTransferencia(); else L.abrirFormulario({ tipo: b.dataset.novo });
      });
    }
    if (editando) dragDrop();
  };
  // 3 colunas no desktop; 2 (a+c | b) em telas médias; 1 no celular.
  const distribuir = (els) => {
    const host = ctx.el.querySelector('#dash-cols');
    if (!host) return;
    const w = host.clientWidth || ctx.el.clientWidth || 1200;
    const n = w < 700 ? 1 : w < 1100 ? 2 : 3;
    if (n === nCols) return;
    nCols = n;
    const todos = els || Object.fromEntries([...host.querySelectorAll('.widget')].map(e => [e.dataset.w, e]));
    const grupos = n === 3 ? [['a'], ['b'], ['c']] : n === 2 ? [['a', 'c'], ['b']] : [['a', 'b', 'c']];
    const colunas = grupos.map(g => { const d = document.createElement('div'); d.className = 'dash-col'; d.dataset.cols = g.join(''); for (const c of g) for (const wk of cfg.cols[c]) if (todos[wk]) d.appendChild(todos[wk]); return d; });
    host.style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`;
    host.replaceChildren(...colunas);
  };
  const salvar = () => db.setConfig(cfgKey(), { cols: cfg.cols, ocultos: cfg.ocultos, executivo: cfg.executivo, contasTotal: cfg.contasTotal });
  const dragDrop = () => {
    let arrastando = null;
    const tirar = (w) => { for (const c of ['a', 'b', 'c']) cfg.cols[c] = cfg.cols[c].filter(x => x !== w); };
    ctx.el.querySelectorAll('#dash-cols .widget').forEach(w => {
      w.addEventListener('dragstart', (e) => { arrastando = w.dataset.w; w.classList.add('dragging'); e.stopPropagation(); });
      w.addEventListener('dragend', () => w.classList.remove('dragging'));
      w.addEventListener('dragover', (e) => e.preventDefault());
      w.addEventListener('drop', async (e) => {
        e.preventDefault(); e.stopPropagation();
        const alvo = w.dataset.w;
        if (!arrastando || arrastando === alvo) return;
        const col = Object.keys(cfg.cols).find(c => cfg.cols[c].includes(alvo));
        tirar(arrastando);
        cfg.cols[col].splice(cfg.cols[col].indexOf(alvo), 0, arrastando);
        await salvar(); render();
      });
    });
    // Soltar no espaço vazio de uma coluna: vai para o fim dela.
    ctx.el.querySelectorAll('.dash-col').forEach(d => {
      d.addEventListener('dragover', (e) => e.preventDefault());
      d.addEventListener('drop', async (e) => {
        e.preventDefault();
        if (!arrastando) return;
        const col = d.dataset.cols.slice(-1);
        tirar(arrastando); cfg.cols[col].push(arrastando);
        await salvar(); render();
      });
    });
  };
  const ro = new ResizeObserver(() => distribuir());
  ctx.onContasTotal = async (ids) => { cfg.contasTotal = ids; await salvar(); app.refresh(); };
  RENDER._ctx = ctx;
  render();
  ro.observe(ctx.el);
  ctx.destroy = () => { ro.disconnect(); document.removeEventListener('click', fecharFab); document.querySelectorAll('.md-pop').forEach(p => p.remove()); };
}

function execBanner(k) {
  const margem = pct(k.resultado.valor, k.receitas.valor);
  return `<div class="exec-banner">
    <div><div class="eb-l">Resultado do período</div><div class="eb-v">${fmt(k.resultado.valor)}</div></div>
    <div><div class="eb-l">Margem</div><div class="eb-v">${fmtPct(margem)}</div></div>
    <div><div class="eb-l">Saldo disponível</div><div class="eb-v">${fmt(k.saldo.valor)}</div></div>
    <div><div class="eb-l">Vencido a receber</div><div class="eb-v">${fmt(k.aReceber.vencido)}</div></div>
  </div>`;
}

const card = (titulo, corpo, { tools = '', sub = '', foot = '', flush = false } = {}) => `<div class="card" style="height:100%;display:flex;flex-direction:column"><div class="card-head"><div><h3>${esc(titulo)}</h3>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="tools">${tools}</div></div><div class="card-body ${flush ? 'flush' : ''}" style="flex:1">${corpo}</div>${foot ? `<div class="card-foot">${foot}</div>` : ''}</div>`;

const RENDER = {
  kpis(el, { k, serie, serieSaldo, inicio, fim }) {
    const q = `?de=${inicio}&ate=${fim}`;
    el.innerHTML = `<div class="kpis">
      ${kpiCard({ label: 'Receitas recebidas', valor: k.receitas.valor, anterior: k.receitas.anterior, spark: sparkline(serie.map(s => s.receitas), { accent: 'var(--pos)' }), rota: `#/recebidas${q}`, cor: 'var(--pos)', tip: 'Receitas que entram no resultado (exclui reembolsos, aportes, resgates, valores de terceiros e transferências). A variação compara com o período anterior.' })}
      ${kpiCard({ label: 'Despesas pagas', valor: k.despesas.valor, anterior: k.despesas.anterior, inverso: true, spark: sparkline(serie.map(s => s.despesas), { accent: 'var(--neg)' }), rota: `#/pagas${q}`, cor: 'var(--neg)', tip: 'Despesas que entram no resultado. Não inclui transferências internas, retiradas de sócios, imobilizado ou investimentos.' })}
      ${kpiCard({ label: 'Resultado financeiro', valor: k.resultado.valor, anterior: k.resultado.anterior, spark: sparkline(serie.map(s => s.resultado)), rota: '#/dre', cor: 'var(--brand)', tip: 'Receitas − despesas que entram no resultado, no regime configurado.' })}
      ${kpiCard({ label: 'Saldo disponível', valor: k.saldo.valor, anterior: k.saldo.anterior, spark: sparkline(serieSaldo), rota: '#/extrato', cor: 'var(--info)', tip: 'Saldo confirmado: saldo inicial + movimentações efetivas até a data, nas contas selecionadas para o total.' })}
      ${kpiCard({ label: 'Contas a receber', valor: k.aReceber.valor, sub: k.aReceber.vencido ? `<span class="neg">${fmt(k.aReceber.vencido)} vencido</span>` : `${k.aReceber.qtd} em aberto`, rota: '#/a-receber', cor: 'var(--warn)', tip: 'Saldo em aberto de todas as contas a receber (inclui vencidas).' })}
      ${kpiCard({ label: 'Contas a pagar', valor: k.aPagar.valor, sub: k.aPagar.vencido ? `<span class="neg">${fmt(k.aPagar.vencido)} vencido</span>` : `${k.aPagar.qtd} em aberto`, rota: '#/a-pagar', cor: 'var(--s7)', tip: 'Saldo em aberto de todas as contas a pagar (inclui vencidas).' })}
    </div>${k.foraResultado.entradas || k.foraResultado.saidas ? `<div class="small muted" style="margin-top:8px">${icon('info', 13)} Fora do resultado no período: entradas ${fmt(k.foraResultado.entradas)} · saídas ${fmt(k.foraResultado.saidas)} (retiradas, imobilizado, reembolsos, aportes, investimentos). <a href="#/dfc">Ver DFC</a></div>` : ''}`;
  },
  pagar(el, d) { abertosMD(el, 'pagar', d); },
  receber(el, d) { abertosMD(el, 'receber', d); },
  saldos(el, d) { saldosMD(el, d); },
  'desp-cat'(el, { inicio, fim }) { categoriasMD(el, 'despesa', inicio, fim); },
  'rec-cat'(el, { inicio, fim }) { categoriasMD(el, 'receita', inicio, fim); },
  'meta-rec'(el, d) { metasMD(el, 'receita', d); },
  'meta-desp'(el, d) { metasMD(el, 'despesa', d); },
  ultimos(el) { ultimosMD(el); },
  fluxo(el, { inicio, fim }) {
    el.innerHTML = card('Fluxo de caixa', '<div class="legend-inline"><span><i class="box" style="background:var(--pos)"></i>Entradas</span><span><i class="box" style="background:var(--neg)"></i>Saídas</span><span><i style="background:var(--text)"></i>Saldo</span></div><div id="fx"></div>', { sub: 'Realizado e previsto (contas do total; sem transferências internas)', foot: '<a href="#/fluxo-caixa">Fluxo detalhado</a>' });
    const host = el.querySelector('#fx');
    const longo = diffDays(fim, inicio) > 62;
    if (longo) {
      const ms = monthsBetween(ym(inicio), ym(fim));
      const dias = R.fluxoDiario({ inicio, fim });
      const agg = ms.map(m => { const d = dias.filter(x => ym(x.data) === m); return { e: sum(d.map(x => x.entradas + x.entradasPrevistas)), s: sum(d.map(x => x.saidas + x.saidasPrevistas)), saldo: d.length ? d[d.length - 1].saldo : null }; });
      barChart(host, { labels: ms.map(m => ymLabel(m, true)), series: [{ name: 'Entradas', values: agg.map(a => a.e), color: 'var(--pos)' }, { name: 'Saídas', values: agg.map(a => -a.s), color: 'var(--neg)' }], line: { name: 'Saldo', values: agg.map(a => a.saldo), color: 'var(--text)' }, height: 220, onClick: (i) => { location.hash = `#/fluxo-caixa?mes=${ms[i]}`; } });
    } else {
      const dias = R.fluxoDiario({ inicio, fim });
      barChart(host, { labels: dias.map(d => fmtDateShort(d.data)), series: [{ name: 'Entradas', values: dias.map(d => d.entradas + d.entradasPrevistas), color: 'var(--pos)' }, { name: 'Saídas', values: dias.map(d => -(d.saidas + d.saidasPrevistas)), color: 'var(--neg)' }], line: { name: 'Saldo', values: dias.map(d => d.saldo), color: 'var(--text)' }, height: 220, tipTitle: (i) => `${fmtDate(dias[i].data)}${dias[i].realizado ? '' : ' (previsto)'}`, onClick: (i) => { location.hash = `#/lancamentos?de=${dias[i].data}&ate=${dias[i].data}&base=pagamento`; } });
    }
  },
  inad(el) {
    const a = R.aging();
    const vencidas = a.faixas.slice(1);
    el.innerHTML = card('Inadimplência', `<div class="row" style="justify-content:space-between;margin-bottom:10px"><div><div class="small muted">Vencido em aberto</div><div style="font-size:22px;font-weight:750" class="${a.totalVencido ? 'neg' : ''}">${fmt(a.totalVencido)}</div></div><div style="text-align:right"><div class="small muted">Índice</div><div style="font-size:18px;font-weight:700">${fmtPct(a.percentual)}</div><div class="small muted">${a.clientesInadimplentes} cliente(s)</div></div></div><div id="ag"></div>`, { foot: '<a href="#/inadimplencia">Painel de inadimplência</a>' });
    hbar(el.querySelector('#ag'), { items: vencidas.map(f => ({ key: f.k, label: f.label.replace('Vencido ', ''), value: f.total, sub: `${f.qtd}` })), color: 'var(--neg)', onClick: () => { location.hash = '#/inadimplencia'; } });
  },
  conc(el) {
    const pend = db.all('extrato').filter(l => l.status === 'pendente');
    const asaasSemExtrato = db.all('movimentos').filter(m => m.refExterna?.startsWith('asaas:cob:') && !m.conciliacaoId && !m.estornadoPorId);
    const contas = db.all('contas');
    const porConta = contas.map(c => ({ c, n: pend.filter(l => l.contaId === c.id).length, v: sum(pend.filter(l => l.contaId === c.id).map(l => Math.abs(l.valor))) })).filter(x => x.n);
    el.innerHTML = card('Aguardando conciliação', `${porConta.length ? `<ul class="list">${porConta.map(x => `<li data-go="#/conciliacao?conta=${x.c.id}" style="cursor:pointer"><span class="acc-ico" style="background:${esc(x.c.cor || '#681D32')}">${esc(x.c.nome.slice(0, 2).toUpperCase())}</span><div class="grow"><div class="t1">${esc(x.c.nome)}</div><div class="t2">${x.n} linha(s) de extrato pendente(s)</div></div><b class="num">${fmt(x.v)}</b></li>`).join('')}</ul>` : `<p class="muted small">Nenhuma linha de extrato pendente.</p>`}
      ${asaasSemExtrato.length ? `<div class="notice info" style="margin-top:8px">${icon('link', 16)}<div>${asaasSemExtrato.length} recebimento(s) do Asaas aguardando confirmação no extrato (${fmt(sum(asaasSemExtrato.map(m => m.valor)))}).</div></div>` : ''}`, { foot: '<a href="#/conciliacao">Abrir conciliação</a>' });
  },
  alertas(el) {
    const a = alertas().slice(0, 6);
    el.innerHTML = card('Alertas financeiros', a.length ? a.map(alertaHTML).join('') : `<p class="muted small">${icon('checkCircle', 14)} Nenhum alerta no momento.</p>`, { foot: '<a href="#/alertas">Todas as pendências</a>' });
  },
  recorrentes(el, { fim }) {
    const m = R.mrr(ym(fim));
    const hoje = today();
    const prox = R.abertos({ natureza: 'receber' }).filter(x => x.t.contratoId && x.t.vencimento >= hoje && x.t.vencimento <= addDays(hoje, 30)).sort((a, b) => a.t.vencimento < b.t.vencimento ? -1 : 1);
    el.innerHTML = card('Receitas recorrentes previstas', `<div class="row" style="justify-content:space-between;margin-bottom:8px">
      <div><div class="small muted">Recorrente contratada ${infoTip('Soma das mensalidades dos contratos de assessoria vigentes no mês — não é valor recebido.')}</div><div style="font-size:20px;font-weight:750">${fmt(m.contratada)}</div><div class="small muted">${m.ativos} contrato(s) · ticket ${m.ticketMedio ? fmt(m.ticketMedio) : '—'}</div></div>
      <div style="text-align:right"><div class="small muted">Recebida em ${ymLabel(m.mes, true)}</div><div style="font-size:20px;font-weight:750" class="pos">${fmt(m.recebida)}</div><div class="small muted">${fmtPct(pct(m.recebida, m.contratada))} da contratada</div></div></div>
      ${prox.length ? `<ul class="list">${prox.slice(0, 5).map(({ t, i }) => `<li data-go="#/lancamentos?id=${t.id}" style="cursor:pointer"><div class="grow"><div class="t1">${esc(nomePessoa(t.pessoaId) || t.descricao)}</div><div class="t2">${fmtDate(t.vencimento)}</div></div><b class="num">${fmt(i.saldo)}</b></li>`).join('')}</ul>` : '<p class="small muted">Nenhuma mensalidade de contrato prevista nos próximos 30 dias.</p>'}`, { foot: '<a href="#/contratos">Contratos de assessoria</a>' });
  },
  proximas(el) {
    const hoje = today(), lim = addDays(hoje, 7);
    const l = [...R.abertos({ natureza: 'pagar' }), ...R.abertos({ natureza: 'receber' })].filter(x => x.t.vencimento >= hoje && x.t.vencimento <= lim).sort((a, b) => a.t.vencimento < b.t.vencimento ? -1 : 1);
    el.innerHTML = card('Próximos vencimentos (7 dias)', l.length ? `<ul class="list">${l.slice(0, 8).map(({ t, i }) => `<li data-go="#/lancamentos?id=${t.id}" style="cursor:pointer"><span class="badge ${t.natureza === 'receber' ? 'pos' : 'neg'} plain">${fmtDateShort(t.vencimento)}</span><div class="grow"><div class="t1">${esc(t.descricao)}</div></div>${money(t.natureza === 'receber' ? i.saldo : -i.saldo)}</li>`).join('')}</ul>` : '<p class="small muted">Nada vence nos próximos 7 dias.</p>', { foot: `<span class="pos">A receber ${fmt(sum(l.filter(x => x.t.natureza === 'receber').map(x => x.i.saldo)))}</span><span class="spacer"></span><span class="neg">A pagar ${fmt(sum(l.filter(x => x.t.natureza === 'pagar').map(x => x.i.saldo)))}</span>` });
  },
};

// ---------- Cartões no padrão da visão geral (Meu Dinheiro) ----------
/** Valor sem “R$” (linhas das listas), com sinal. */
const num = (c) => `${c < 0 ? '-' : ''}${fmt(Math.abs(c)).replace(/^R\$\s?/, '')}`;
const cls = (c) => c < 0 ? 'neg' : c > 0 ? 'pos' : '';
const dataCurta = (s) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(2, 4)}` : '—';
const nomeMes = (inicio, fim) => ym(inicio) === ym(fim) ? ymLabel(ym(inicio)).split(' de ')[0].toLowerCase() : 'o período';
const emptyMD = (texto, acao = '') => `<div class="md-empty">${icon('alert', 46)}<p>${texto}</p>${acao}</div>`;
const recorrente = (t) => !!(t.recorrenciaId || t.parcelamentoId || /^(fixo|parcelado|recorrente)/i.test(t.mdRepeticao || ''));
function quando(d) {
  if (!d) return '—';
  const h = today();
  if (d === h) return 'hoje';
  if (d === addDays(h, -1)) return 'ontem';
  if (d === addDays(h, 1)) return 'amanhã';
  return dataCurta(d);
}
/** Menu “⋮” de um lançamento. */
function menuLancamento(btn, t) {
  document.querySelectorAll('.md-pop').forEach(p => p.remove());
  const i = infoTitulo(t);
  const rec = t.natureza === 'receber';
  const pop = document.createElement('div');
  pop.className = 'md-pop';
  const itens = [
    ...(i.aberto && i.saldo > 0 && can('lancamento.baixar') ? [['baixa', rec ? 'Registrar recebimento' : 'Registrar pagamento', 'checkCircle']] : []),
    ['detalhe', 'Ver detalhes', 'eye'],
    ...(can('lancamento.editar') ? [['editar', 'Editar', 'edit']] : []),
  ];
  pop.innerHTML = itens.map(([a, l, ic]) => `<button data-a="${a}">${icon(ic, 15)} ${l}</button>`).join('');
  document.body.appendChild(pop);
  const r = btn.getBoundingClientRect();
  pop.style.top = `${Math.min(window.innerHeight - pop.offsetHeight - 8, r.bottom + 4)}px`;
  pop.style.left = `${Math.max(8, r.right - pop.offsetWidth)}px`;
  const fechar = (e) => { if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', fechar, true); } };
  setTimeout(() => document.addEventListener('pointerdown', fechar, true), 0);
  pop.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    pop.remove(); document.removeEventListener('pointerdown', fechar, true);
    const L = await import('./lancamentos.js');
    if (b.dataset.a === 'baixa') L.abrirBaixa(t.id);
    else if (b.dataset.a === 'detalhe') L.abrirDetalhe(t.id);
    else L.abrirFormulario({ titulo: db.get('titulos', t.id) });
  });
}
function bindLinhas(host) {
  host.querySelectorAll('[data-baixa]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); const L = await import('./lancamentos.js'); L.abrirBaixa(b.dataset.baixa); });
  host.querySelectorAll('[data-det]').forEach(b => b.onclick = async () => { const L = await import('./lancamentos.js'); L.abrirDetalhe(b.dataset.det); });
  host.querySelectorAll('[data-menu]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const t = db.get('titulos', b.dataset.menu); if (t) menuLancamento(b, t); });
}
const cardMD = (titulo, corpo, { tools = '', sub = '', foot = '', flush = false } = {}) => `<div class="card md-card"><div class="card-head"><div><h3>${esc(titulo)}</h3>${sub ? `<div class="sub md-sub">${sub}</div>` : ''}</div><div class="tools">${tools}</div></div><div class="card-body ${flush ? 'flush' : ''}">${corpo}</div>${foot ? `<div class="card-foot md-foot">${foot}</div>` : ''}</div>`;

/** Contas a pagar / a receber: em aberto com vencimento até o fim do período (inclui as vencidas). */
function abertosMD(el, natureza, { fim }) {
  const rec = natureza === 'receber';
  const hoje = today();
  const todos = R.abertos({ natureza, ate: fim });
  const total = sum(todos.map(x => x.i.saldo)) * (rec ? 1 : -1);
  const POR = 20;
  const st = { pagina: 0, desc: false };
  const titulo = rec ? 'Contas a receber' : 'Contas a pagar';
  const draw = () => {
    const lista = [...todos].sort((a, b) => a.t.vencimento.localeCompare(b.t.vencimento) * (st.desc ? -1 : 1) || a.t.descricao.localeCompare(b.t.descricao));
    const pags = Math.max(1, Math.ceil(lista.length / POR));
    st.pagina = Math.min(st.pagina, pags - 1);
    const pag = lista.slice(st.pagina * POR, st.pagina * POR + POR);
    const linhas = pag.map(({ t, i }) => {
      const venc = t.vencimento < hoje;
      const dias = venc ? diffDays(hoje, t.vencimento) : 0;
      const conta = t.contaPrevistaId ? nomeConta(t.contaPrevistaId) : '';
      const v = rec ? i.saldo : -i.saldo;
      return `<div class="md-row">
        <button class="md-st ${venc ? 'venc' : ''}" data-baixa="${t.id}" title="${rec ? 'Registrar recebimento' : 'Registrar pagamento'}${venc ? ` — vencido há ${dias} dia(s)` : ''}">${icon(venc ? 'alert' : 'clock', 19)}</button>
        <span class="md-dt">${dataCurta(t.vencimento)}</span>
        <div class="md-desc"><div class="d1" data-det="${t.id}" title="${esc(t.descricao)}">${esc(t.descricao)}</div><div class="d2">${venc ? `<span class="md-dias" title="Dias em atraso">${dias}</span>` : ''}${conta ? `<span class="md-chip">${esc(conta)}</span>` : ''}${(t.tags || []).map(g => `<span class="md-chip tag">${esc(g)}</span>`).join('')}${i.status === 'parcial' ? '<span class="md-chip">parcial</span>' : ''}</div></div>
        <span class="md-rep">${recorrente(t) ? icon('repeat', 15) : ''}</span>
        <span class="md-val ${cls(v)}">${num(v)}</span>
        <button class="md-more" data-menu="${t.id}" title="Ações" aria-label="Ações">${icon('more', 16)}</button></div>`;
    }).join('');
    const paginas = pags > 1 ? `<div class="md-pages"><span>Páginas</span>${Array.from({ length: pags }, (_, k) => `<button class="${k === st.pagina ? 'on' : ''}" data-pg="${k}">${k + 1}</button>`).join('')}</div>` : '';
    el.innerHTML = cardMD(titulo, lista.length ? `${paginas}<div class="md-list">${linhas}</div>` : emptyMD(rec ? `Nenhuma conta a receber até o fim de ${esc(nomeMes(app.periodo.inicio, fim))}.` : `Nenhuma conta a pagar até o fim de ${esc(nomeMes(app.periodo.inicio, fim))}.`), {
      flush: true,
      tools: `<button class="btn icon ghost sm" data-ord title="Inverter a ordem (${st.desc ? 'mais antigas primeiro' : 'mais recentes primeiro'})">${icon('transfer', 16)}</button><a class="btn icon ghost sm" href="#/${rec ? 'a-receber' : 'a-pagar'}" title="Abrir a lista completa">${icon('chevR', 16)}</a>`,
      foot: `<b>Total</b><span class="spacer"></span><b class="md-total ${cls(total)}">${fmt(total)}</b>`,
    });
    el.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { st.pagina = +b.dataset.pg; draw(); });
    el.querySelector('[data-ord]').onclick = () => { st.desc = !st.desc; st.pagina = 0; draw(); };
    bindLinhas(el);
  };
  draw();
}

function saldosMD(el, { contasSel, fim }) {
  const hoje = today();
  const ref = fim < hoje ? fim : hoje;
  const refProj = fim < hoje ? hoje : fim;
  const contas = contasCaixa().sort((a, b) => a.nome.localeCompare(b.nome));
  const sel = new Set(contasSel.map(c => c.id));
  const val = contas.map(c => ({ c, conf: saldoConta(c.id, ref), proj: saldoProjetado([c.id], refProj) }));
  const tc = sum(val.filter(x => sel.has(x.c.id)).map(x => x.conf)), tp = sum(val.filter(x => sel.has(x.c.id)).map(x => x.proj));
  const todas = contas.length && contas.every(c => sel.has(c.id));
  const corpo = contas.length ? `<table class="md-saldos"><thead><tr><th><input type="checkbox" class="check" data-todas ${todas ? 'checked' : ''} title="Selecionar todas"></th><th></th><th class="num">Confirmado</th><th class="num">Projetado</th></tr></thead><tbody>
    ${val.map(({ c, conf, proj }) => `<tr><td><input type="checkbox" class="check" data-conta="${c.id}" ${sel.has(c.id) ? 'checked' : ''} title="Somar no total"></td><td><a href="#/extrato?conta=${c.id}" class="md-conta"><span class="acc-ico" style="background:${esc(c.cor || '#681D32')}">${esc(c.nome.slice(0, 2).toUpperCase())}</span><span class="ellipsis">${esc(c.nome)}</span></a></td><td class="num ${cls(conf)}">${num(conf)}</td><td class="num ${cls(proj)}">${num(proj)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td colspan="2">Total</td><td class="num ${cls(tc)}">${num(tc)}</td><td class="num ${cls(tp)}">${num(tp)}</td></tr></tfoot></table>`
    : emptyMD('Nenhuma conta cadastrada.', '<a class="btn primary" href="#/cad-contas">Cadastrar conta</a>');
  el.innerHTML = cardMD('Saldos de caixa', corpo, { flush: true, sub: `Confirmado em ${fmtDate(ref)} · projetado até ${fmtDate(refProj)} ${infoTip('Confirmado: valores efetivamente movimentados. Projetado: confirmado + contas a receber e a pagar em aberto até a data. Marque as contas que entram no total.')}` });
  const salvar = () => RENDER._ctx.onContasTotal([...el.querySelectorAll('[data-conta]:checked')].map(x => x.dataset.conta));
  el.querySelectorAll('[data-conta]').forEach(cb => cb.onchange = salvar);
  const t = el.querySelector('[data-todas]');
  if (t) t.onchange = () => { el.querySelectorAll('[data-conta]').forEach(cb => { cb.checked = t.checked; }); salvar(); };
}

function categoriasMD(el, tipo, inicio, fim) {
  const desp = tipo === 'despesa';
  const m = R.porCategoria(R.entradas({ inicio, fim }), { tipo, raiz: true, apenasResultado: false });
  const items = [...m.entries()].filter(([, v]) => v > 0).map(([id, v]) => ({ key: id, label: nomeCategoria(id, false), value: v }));
  const total = sum(items.map(i => i.value)) * (desp ? -1 : 1);
  const titulo = desp ? 'Despesas por categoria' : 'Receitas por categoria';
  if (!items.length) {
    el.innerHTML = cardMD(titulo, emptyMD(desp ? `Nenhuma despesa paga em ${esc(nomeMes(inicio, fim))}.<br>Despesas são lançamentos negativos, como pagos ou a pagar.` : `Nenhuma receita recebida em ${esc(nomeMes(inicio, fim))}.<br>Receitas são lançamentos positivos, como recebidos ou a receber.`,
      can('lancamento.criar') ? `<a class="btn md-btn" href="#/${desp ? 'nova-despesa' : 'nova-receita'}">${desp ? 'Incluir despesa' : 'Incluir receita'}</a>` : ''), { sub: 'Situação confirmada' });
    return;
  }
  el.innerHTML = cardMD(titulo, '<div class="dn"></div>', { sub: 'Situação confirmada', foot: `<b>Total</b><span class="spacer"></span><b class="md-total ${cls(total)}">${fmt(total)}</b>` });
  donut(el.querySelector('.dn'), {
    items, max: 8, centerLabel: false, pctLabels: true, vertical: true, label: titulo, fmtValue: (v) => fmt(desp ? -v : v),
    onClick: (key) => { location.hash = key !== '__outras' ? `#/lancamentos?categoria=${key}&de=${inicio}&ate=${fim}&base=pagamento` : '#/rel-categorias'; },
  });
}

function metasMD(el, tipo, { inicio, fim, k }) {
  const rec = tipo === 'receita';
  const meses = monthsBetween(ym(inicio), ym(fim));
  const somaMeta = (opts) => meses.reduce((a, m) => a + (metaDoMes(tipo, m, opts) || 0), 0);
  const geral = somaMeta({});
  const lista = R.entradas({ inicio, fim });
  const real = R.porCategoria(lista, { tipo, apenasResultado: false });
  const realRaiz = R.porCategoria(lista, { tipo, raiz: true, apenasResultado: false });
  const porCat = [...new Set(db.all('metas').filter(x => x.tipo === tipo && x.categoriaId).map(x => x.categoriaId))]
    .map(id => ({ id, meta: somaMeta({ categoriaId: id }), atual: real.get(id) || realRaiz.get(id) || 0 })).filter(x => x.meta);
  const titulo = rec ? 'Metas de receitas' : 'Metas de despesas';
  const gerenciar = `<a href="#/${rec ? 'metas-receita' : 'metas-despesa'}" class="md-link">Gerenciar metas</a>`;
  if (!geral && !porCat.length) {
    el.innerHTML = cardMD(titulo, emptyMD(`Sem metas de ${rec ? 'receita' : 'despesa'} definidas para ${esc(nomeMes(inicio, fim))}.<br>${rec ? 'Defina uma meta de quanto espera receber.' : 'Defina uma meta para o valor máximo que espera gastar.'}`, can('meta.editar') ? gerenciar : ''), { sub: 'Situação confirmada' });
    return;
  }
  el.innerHTML = cardMD(titulo, `${geral ? meter({ label: 'Total', atual: rec ? k.receitas.valor : k.despesas.valor, meta: geral, inverso: !rec }) : ''}${porCat.map(x => meter({ label: nomeCategoria(x.id, false), atual: x.atual, meta: x.meta, inverso: !rec })).join('')}`,
    { sub: 'Situação confirmada', foot: gerenciar });
}

function ultimosMD(el) {
  const chave = (t) => (t.origem === 'meudinheiro' && t.criadoEmOrigem) ? t.criadoEmOrigem : (t.criadoEm || '');
  const tits = db.all('titulos').filter(t => t.status !== 'cancelado')
    .sort((a, b) => chave(b).localeCompare(chave(a)) || (b.vencimento || '').localeCompare(a.vencimento || '')).slice(0, 8);
  const linhas = tits.map(t => {
    const i = infoTitulo(t);
    const d = i.ultimoPagamento || t.vencimento;
    const v = t.natureza === 'receber' ? t.valor : -t.valor;
    const conta = nomeConta(i.movimentos?.[0]?.contaId || t.contaPrevistaId);
    return `<div class="md-row md-row-ult"><span class="md-quando ${d === today() ? 'hoje' : ''}">${quando(d)}</span>
      <div class="md-desc"><div class="d1" data-det="${t.id}" title="${esc(t.descricao)}">${esc(t.descricao)}</div><div class="d2">${conta ? `<span class="md-chip">${esc(conta)}</span>` : ''}${i.aberto ? `<span class="md-chip">${t.natureza === 'receber' ? 'a receber' : 'a pagar'}</span>` : ''}</div></div>
      <span class="md-val ${cls(v)}">${num(v)}</span><button class="md-more" data-menu="${t.id}" title="Ações" aria-label="Ações">${icon('more', 16)}</button></div>`;
  }).join('');
  el.innerHTML = cardMD('Últimos lançamentos', tits.length ? `<div class="md-list">${linhas}</div>` : emptyMD('Nenhum lançamento ainda.', '<a class="btn md-btn" href="#/importar-asaas">Importar dados</a>'), { flush: true, foot: '<a href="#/lancamentos" class="md-link">Ver todos os lançamentos</a>' });
  bindLinhas(el);
}

export function alertaHTML(a) {
  return `<div class="alert-item ${a.gravidade}"><span class="a-ico">${icon(a.icone || 'alert', 16)}</span><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(a.titulo)}</div><div class="small muted">${esc(a.detalhe || '')}</div></div>${a.rota ? `<a class="btn sm" href="${esc(a.rota)}">Abrir</a>` : ''}</div>`;
}

// ---------------- Resumo financeiro (sócios, celular) ----------------
export async function resumo(ctx) {
  if (!can('dashboard.ver')) throw new db.PermissionError('Sem acesso ao resumo financeiro.');
  const { inicio, fim } = app.periodo;
  const k = R.kpis({ inicio, fim });
  const hoje = today();
  const prox = [...R.abertos({ natureza: 'pagar' }), ...R.abertos({ natureza: 'receber' })].filter(x => x.t.vencimento >= hoje && x.t.vencimento <= addDays(hoje, 7));
  const { divergencias } = await import('../recon/engine.js');
  const divs = divergencias().filter(d => d.gravidade === 'crit').slice(0, 5);
  const linha = (l, v, extra = '') => `<li><div class="grow"><div class="t1">${l}</div>${extra ? `<div class="t2">${extra}</div>` : ''}</div><b class="num">${v}</b></li>`;
  ctx.el.innerHTML = `${pageHead('Resumo executivo', `Para os sócios — ${esc(periodoTexto())}. Otimizado para o celular.`)}
    <div class="card" style="max-width:720px"><div class="card-body" style="padding-top:16px">
      <div class="small muted">Resultado do período</div><div class="hero ${k.resultado.valor < 0 ? 'neg' : ''}">${fmt(k.resultado.valor)}</div>
      <div class="small muted" style="margin-bottom:12px">Anterior: ${fmt(k.resultado.anterior)} · variação ${fmtPct(pct(k.resultado.valor - k.resultado.anterior, Math.abs(k.resultado.anterior)))}</div>
      <ul class="list">
        ${linha('Receita recebida', `<span class="pos">${fmt(k.receitas.valor)}</span>`, `anterior ${fmt(k.receitas.anterior)}`)}
        ${linha('Despesa paga', `<span class="neg">${fmt(k.despesas.valor)}</span>`, `anterior ${fmt(k.despesas.anterior)}`)}
        ${linha('Saldo financeiro', fmt(k.saldo.valor), 'contas que compõem o total')}
        ${linha('Valores em atraso (a receber)', `<span class="${k.aReceber.vencido ? 'neg' : ''}">${fmt(k.aReceber.vencido)}</span>`)}
        ${linha('Contas a pagar vencidas', `<span class="${k.aPagar.vencido ? 'neg' : ''}">${fmt(k.aPagar.vencido)}</span>`)}
        ${linha('Vencimentos nos próximos 7 dias', `${prox.length}`, `a receber ${fmt(sum(prox.filter(x => x.t.natureza === 'receber').map(x => x.i.saldo)))} · a pagar ${fmt(sum(prox.filter(x => x.t.natureza === 'pagar').map(x => x.i.saldo)))}`)}
      </ul>
      <h4 style="margin:16px 0 6px">Principais divergências</h4>
      ${divs.length ? divs.map(d => `<div class="alert-item crit"><span class="a-ico">${icon('alert', 15)}</span><div><div style="font-weight:600">${esc(d.titulo)}</div><div class="small muted">${esc(d.detalhe)}</div></div></div>`).join('') : `<p class="small muted">${icon('checkCircle', 14)} Nenhuma divergência crítica.</p>`}
      ${notice('info', 'Este resumo não é enviado por e-mail ou mensagem. O envio externo depende de configuração e autorização (Administração › Integrações).')}
    </div></div>`;
}

// ---------------- Pendências e alertas ----------------
export async function alertasView(ctx) {
  const lista = alertas();
  const { divergencias } = await import('../recon/engine.js');
  const divs = can('conciliacao.executar') || can('relatorio.gerencial') ? divergencias() : [];
  ctx.el.innerHTML = `${pageHead('Pendências e alertas', 'Situações que exigem atenção, calculadas a partir dos dados atuais.')}
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>Alertas</h3><span class="badge">${lista.length}</span></div><div class="card-body">${lista.length ? lista.map(a => `<div class="alert-item ${a.gravidade}"><span class="a-ico">${icon(a.icone || 'alert', 16)}</span><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(a.titulo)}</div><div class="small muted">${esc(a.detalhe || '')}</div></div><div class="row" style="flex-wrap:nowrap">${a.rota ? `<a class="btn sm" href="${esc(a.rota)}">Abrir</a>` : ''}<button class="btn sm ghost" data-dismiss="${esc(a.id)}" title="Dispensar">${icon('x', 14)}</button></div></div>`).join('') : `<p class="muted">${icon('checkCircle', 15)} Nenhum alerta.</p>`}</div></div>
      <div class="card"><div class="card-head"><h3>Divergências de conciliação</h3><span class="badge ${divs.length ? 'warn' : ''}">${divs.length}</span></div><div class="card-body">${divs.length ? divs.slice(0, 60).map(d => `<div class="alert-item ${d.gravidade}"><span class="a-ico">${icon('alert', 15)}</span><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(d.titulo)}</div><div class="small muted">${esc(d.detalhe)}</div><div class="small" style="margin-top:2px">${esc(d.acao || '')}</div></div>${d.contaId ? `<a class="btn sm" href="#/conciliacao?conta=${d.contaId}">Resolver</a>` : ''}</div>`).join('') + (divs.length > 60 ? `<p class="small muted">+ ${divs.length - 60} outras.</p>` : '') : `<p class="muted">${icon('checkCircle', 15)} Nenhuma divergência encontrada.</p>`}</div></div>
    </div>`;
  ctx.el.querySelectorAll('[data-dismiss]').forEach(b => b.onclick = async () => { await dispensarAlerta(b.dataset.dismiss); toast('Alerta dispensado.', 'ok', 1500); app.refresh(); });
}
export { sumBy, modal };
