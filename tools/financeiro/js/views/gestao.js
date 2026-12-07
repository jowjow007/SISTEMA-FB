// Gestão do negócio: DRE, DFC, balanço gerencial, indicadores, custos, rentabilidade,
// comparação entre períodos, planejamento, projeções e simulações.

import * as db from '../lib/db.js';
import { esc } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, fmtPct, pct, fmtCompact, toCents, applyPct } from '../lib/money.js';
import { today, fmtDate, ym, ymLabel, ymStart, ymEnd, ymAdd, monthsBetween, addDays, periodLabel, previousPeriod, diffDays } from '../lib/dates.js';
import { toast, options, DataTable, emptyState, notice, infoTip, field, statusBadge } from '../lib/ui.js';
import { lineChart, barChart, hbar } from '../lib/charts.js';
import { can } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { GRUPOS } from '../domain/seed.js';
import { metaDoMes } from '../domain/gestao.js';
import { FREQUENCIAS } from '../domain/recorrencia.js';
import { app, pageHead, money, exportBar, bindExport, nomePessoa, nomeCentro, kpiCard, tabelaHTML } from './common.js';

function exigeGerencial() { if (!can('relatorio.gerencial')) throw new db.PermissionError('Relatórios gerenciais são restritos a sócios, gestão financeira, contabilidade e auditoria.'); }
const regimeAtual = () => db.getConfig('geral', {}).regime || 'caixa';
const AVISO_GERENCIAL = notice('info', 'Demonstrativo <b>gerencial</b>, construído a partir dos lançamentos e da natureza configurada em cada categoria. Não substitui as demonstrações contábeis oficiais, que dependem de escrituração e validação por profissional de contabilidade.');

// ======================= DRE =======================
export async function dreView(ctx) {
  exigeGerencial();
  const { inicio, fim } = app.periodo;
  const regime = ctx.params.regime || regimeAtual();
  const modo = ctx.params.modo || 'total';
  const meses = monthsBetween(ym(inicio), ym(fim));
  const d = R.dre({ inicio, fim, regime });
  const pp = previousPeriod(inicio, fim);
  const dAnt = R.dre({ inicio: pp.inicio, fim: pp.fim, regime });
  const porMes = modo === 'mensal' ? meses.map(m => R.dre({ inicio: ymStart(m) < inicio ? inicio : ymStart(m), fim: ymEnd(m) > fim ? fim : ymEnd(m), regime })) : null;
  const linha = (l, k) => {
    const ant = dAnt.linhas.find(x => x.k === l.k)?.valor ?? 0;
    const cols = modo === 'mensal' ? porMes.map(x => `<td class="num">${fmt(x.linhas[k].valor)}</td>`).join('') : `<td class="num">${fmt(ant)}</td><td class="num">${fmtPct(pct(l.valor - ant, Math.abs(ant)))}</td>`;
    let h = `<tr class="${l.total ? (l.grand ? 'grand' : 'total') : ''} ${l.itens?.length ? 'clickable' : ''}" data-k="${l.k}"><td class="lvl0">${l.itens?.length ? `<span class="chev-dre">${icon('chevR', 12)}</span> ` : ''}${esc(l.label)}</td>${cols}<td class="num"><b class="${l.valor < 0 ? 'neg' : ''}">${fmt(l.valor)}</b>${l.pct !== undefined && l.pct !== null ? `<div class="small muted">${fmtPct(l.pct)} da receita líq.</div>` : ''}</td></tr>`;
    for (const it of (l.itens || [])) {
      const sinal = l.valor < 0 || l.k === 'deducoes' || l.k === 'custos' || l.k === 'pessoal' || l.k === 'operacionais' || l.k === 'desp_fin' ? -1 : 1;
      const mcols = modo === 'mensal' ? porMes.map(x => { const li = x.linhas[k].itens.find(y => y.id === it.id); return `<td class="num">${li ? fmt(sinal * li.valor) : ''}</td>`; }).join('') : `<td></td><td></td>`;
      h += `<tr class="dre-sub hidden" data-p="${l.k}" style="cursor:pointer" data-cat="${it.id}"><td class="ind1">${esc(it.nome)}</td>${mcols}<td class="num">${fmt(sinal * it.valor)}</td></tr>`;
      for (const f of it.filhos) h += `<tr class="dre-sub hidden" data-p="${l.k}"><td class="ind2">${esc(f.nome)}</td>${modo === 'mensal' ? porMes.map(() => '<td></td>').join('') : '<td></td><td></td>'}<td class="num muted">${fmt(sinal * f.valor)}</td></tr>`;
    }
    return h;
  };
  const head = modo === 'mensal' ? meses.map(m => `<th class="num">${ymLabel(m, true)}</th>`).join('') : `<th class="num">Período anterior</th><th class="num">Var.</th>`;
  ctx.el.innerHTML = `${pageHead('DRE gerencial', `Demonstrativo de resultado — ${esc(periodLabel(inicio, fim))}, regime de ${regime === 'competencia' ? 'competência' : 'caixa'}.`, `${exportBar()}<div class="seg"><button data-r="caixa" class="${regime === 'caixa' ? 'on' : ''}">Caixa</button><button data-r="competencia" class="${regime === 'competencia' ? 'on' : ''}">Competência</button></div><div class="seg"><button data-m="total" class="${modo === 'total' ? 'on' : ''}">Total</button><button data-m="mensal" class="${modo === 'mensal' ? 'on' : ''}">Mês a mês</button></div>`)}
    ${AVISO_GERENCIAL}
    <div class="card" style="margin-top:14px"><div class="table-wrap"><table class="t dre" id="dre"><thead><tr><th>Conta gerencial</th>${head}<th class="num">${modo === 'mensal' ? 'Total' : esc(periodLabel(inicio, fim))}</th></tr></thead><tbody>${d.linhas.map((l, k) => linha(l, k)).join('')}</tbody></table></div></div>
    ${d.fora.length ? `<div class="card" style="margin-top:16px"><div class="card-head"><h3>Movimentações fora do resultado</h3><div class="tools small muted">não são receitas nem despesas operacionais</div></div><div class="card-body flush"><table class="t compact"><thead><tr><th>Natureza</th><th class="num">Entradas</th><th class="num">Saídas</th></tr></thead><tbody>${d.fora.map(x => `<tr><td>${esc(x.label)}</td><td class="num">${fmt(x.entradas)}</td><td class="num">${fmt(-x.saidas)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`;
  ctx.el.querySelectorAll('#dre tr[data-k]').forEach(tr => tr.onclick = () => { const k = tr.dataset.k; const subs = ctx.el.querySelectorAll(`tr[data-p="${k}"]`); const abrir = subs[0]?.classList.contains('hidden'); subs.forEach(s => s.classList.toggle('hidden', !abrir)); const ch = tr.querySelector('.chev-dre'); if (ch) ch.style.display = 'inline-block', ch.style.transform = abrir ? 'rotate(90deg)' : ''; });
  ctx.el.querySelectorAll('tr[data-cat]').forEach(tr => tr.onclick = (e) => { e.stopPropagation(); location.hash = `#/lancamentos?categoria=${tr.dataset.cat}&de=${inicio}&ate=${fim}&base=${regime === 'competencia' ? 'competencia' : 'pagamento'}`; });
  ctx.el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { location.hash = `#/dre?regime=${b.dataset.r}&modo=${modo}`; });
  ctx.el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { location.hash = `#/dre?regime=${regime}&modo=${b.dataset.m}`; });
  bindExport(ctx.el, () => {
    const rows = [];
    d.linhas.forEach((l, k) => { rows.push({ conta: l.label, valor: l.valor, mes: porMes ? porMes.map(x => x.linhas[k].valor) : null }); for (const it of l.itens || []) rows.push({ conta: '    ' + it.nome, valor: (l.valor < 0 || ['deducoes', 'custos', 'pessoal', 'operacionais', 'desp_fin'].includes(l.k) ? -1 : 1) * it.valor, mes: null }); });
    const cols = [{ label: 'Conta gerencial', value: r => r.conta }, ...(porMes ? meses.map((m, i) => ({ label: ymLabel(m, true), type: 'money', value: r => r.mes ? r.mes[i] : null })) : []), { label: 'Total', type: 'money', value: r => r.valor }];
    return { titulo: `DRE gerencial (${regime})`, cols, rows, orientacao: porMes && meses.length > 4 ? 'paisagem' : 'retrato' };
  });
}

// ======================= DFC =======================
export async function dfcView(ctx) {
  exigeGerencial();
  const { inicio, fim } = app.periodo;
  const d = R.dfc({ inicio, fim });
  const NOMES = { operacional: 'Atividades operacionais', investimento: 'Atividades de investimento', financiamento: 'Atividades de financiamento' };
  const bloco = (k) => { const a = d.atividades[k]; return `<tr class="total"><td>${NOMES[k]}</td><td class="num">${fmt(a.entradas - a.saidas)}</td></tr>${[...a.itens.entries()].map(([nome, v]) => `<tr><td class="ind1">${esc(nome)}</td><td class="num">${fmt(v)}</td></tr>`).join('')}`; };
  ctx.el.innerHTML = `${pageHead('DFC gerencial', `Fluxo de caixa pelo método direto — ${esc(periodLabel(inicio, fim))}. Somente contas que compõem o saldo disponível; transferências entre essas contas não aparecem.`, exportBar())}
    ${AVISO_GERENCIAL}
    <div class="card" style="margin-top:14px;max-width:820px"><table class="t dre"><tbody>
      <tr><td><b>Saldo inicial de caixa</b> (${fmtDate(addDays(inicio, -1))})</td><td class="num"><b>${fmt(d.saldoInicial)}</b></td></tr>
      ${bloco('operacional')}${bloco('investimento')}${bloco('financiamento')}
      ${d.ajustes ? `<tr class="total"><td>Ajustes de saldo justificados</td><td class="num">${fmt(d.ajustes)}</td></tr>` : ''}
      ${d.transfExternas ? `<tr class="total"><td>Transferências com contas fora do total (cartões, terceiros, outras)</td><td class="num">${fmt(d.transfExternas)}</td></tr>` : ''}
      <tr class="total"><td>Variação líquida de caixa</td><td class="num">${fmt(d.variacao)}</td></tr>
      <tr class="grand"><td>Saldo final de caixa (${fmtDate(fim)})</td><td class="num">${fmt(d.saldoFinal)}</td></tr>
    </tbody></table></div>
    ${d.diferenca ? notice('warn', `Diferença de ${fmt(d.diferenca)} entre a variação demonstrada e a variação dos saldos. Normalmente indica movimentos sem categoria (ex.: estornos de ajustes) — verifique em Pendências.`) : notice('ok', 'A variação demonstrada confere com a variação dos saldos das contas.')}`;
  bindExport(ctx.el, () => {
    const rows = [{ c: 'Saldo inicial', v: d.saldoInicial }];
    for (const k of ['operacional', 'investimento', 'financiamento']) { const a = d.atividades[k]; rows.push({ c: NOMES[k], v: a.entradas - a.saidas }); for (const [n, v] of a.itens) rows.push({ c: '    ' + n, v }); }
    rows.push({ c: 'Ajustes', v: d.ajustes }, { c: 'Transferências com contas fora do total', v: d.transfExternas }, { c: 'Variação líquida', v: d.variacao }, { c: 'Saldo final', v: d.saldoFinal });
    return { titulo: 'DFC gerencial', cols: [{ label: 'Item', value: r => r.c }, { label: 'Valor', type: 'money', value: r => r.v }], rows };
  });
}

// ======================= BALANÇO =======================
export async function balancoView(ctx) {
  exigeGerencial();
  const data = app.periodo.fim < today() ? app.periodo.fim : today();
  const b = R.balanco(data);
  const lin = (l, v, cls = '') => `<tr class="${cls}"><td class="${cls ? '' : 'ind1'}">${esc(l)}</td><td class="num">${fmt(v)}</td></tr>`;
  ctx.el.innerHTML = `${pageHead('Balanço patrimonial gerencial', `Posição em ${fmtDate(data)}.`, exportBar())}
    ${AVISO_GERENCIAL}
    ${notice('warn', 'Limitações: o imobilizado usa o valor gerencial informado no cadastro de patrimônio (com depreciação linear quando há vida útil); obrigações trabalhistas, fiscais e provisões só aparecem se lançadas como contas a pagar.')}
    <div class="grid g2" style="margin-top:14px;align-items:start">
      <div class="card"><div class="card-head"><h3>Ativo</h3></div><table class="t dre"><tbody>
        ${lin('Disponibilidades (contas e caixa)', b.ativo.disponibilidades, 'total')}${b.detalhes.disp.map(x => lin(x.nome, x.valor)).join('')}
        ${b.ativo.investimentos ? lin('Aplicações financeiras', b.ativo.investimentos, 'total') + b.detalhes.inv.map(x => lin(x.nome, x.valor)).join('') : ''}
        ${lin('Contas a receber', b.ativo.receber, 'total')}${lin(`  dos quais vencidos`, b.ativo.receberVencido)}
        ${b.ativo.terceiros ? lin('Valores de terceiros em conta', b.ativo.terceiros, 'total') : ''}
        ${lin('Imobilizado (valor gerencial)', b.ativo.imobilizado, 'total')}
        ${lin('Total do ativo', b.totalAtivo, 'grand')}
      </tbody></table></div>
      <div class="card"><div class="card-head"><h3>Passivo e patrimônio líquido</h3></div><table class="t dre"><tbody>
        ${lin('Contas a pagar', b.passivo.pagar, 'total')}
        ${lin('Cartões de crédito (faturas em aberto)', b.passivo.cartoes, 'total')}
        ${lin('Repasses calculados/aprovados a pagar', b.passivo.repasses, 'total')}
        ${b.passivo.terceiros ? lin('Valores de terceiros a repassar', b.passivo.terceiros, 'total') : ''}
        ${lin('Total do passivo', b.totalPassivo, 'total')}
        ${lin('Patrimônio líquido gerencial (ativo − passivo)', b.patrimonioLiquido, 'grand')}
      </tbody></table></div>
    </div>`;
  bindExport(ctx.el, () => ({ titulo: `Balanço gerencial em ${fmtDate(data)}`, cols: [{ label: 'Item', value: r => r[0] }, { label: 'Valor', type: 'money', value: r => r[1] }], rows: [['Disponibilidades', b.ativo.disponibilidades], ['Aplicações', b.ativo.investimentos], ['Contas a receber', b.ativo.receber], ['Imobilizado', b.ativo.imobilizado], ['Valores de terceiros', b.ativo.terceiros], ['TOTAL DO ATIVO', b.totalAtivo], ['Contas a pagar', b.passivo.pagar], ['Cartões', b.passivo.cartoes], ['Repasses a pagar', b.passivo.repasses], ['Terceiros a repassar', b.passivo.terceiros], ['TOTAL DO PASSIVO', b.totalPassivo], ['PATRIMÔNIO LÍQUIDO GERENCIAL', b.patrimonioLiquido]] }));
}

// ======================= INDICADORES =======================
export async function indicadoresView(ctx) {
  exigeGerencial();
  const { inicio, fim } = app.periodo;
  const ind = R.indicadores({ inicio, fim });
  const grupos = [...new Set(ind.map(i => i.grupo))];
  const valor = (i) => i.valor === null || i.valor === undefined ? '<span class="subtle" title="Sem dados ou sem denominador válido">sem base</span>' : i.formato === 'money' ? fmt(i.valor) : i.formato === 'pct' ? fmtPct(i.valor) : i.formato === 'dias' ? `${i.valor} dias` : String(i.valor);
  ctx.el.innerHTML = `${pageHead('Indicadores financeiros', `Período: ${esc(periodLabel(inicio, fim))}. Cada indicador mostra a fórmula usada; quando não há dados ou denominador, aparece “sem base” — nada é estimado.`, exportBar())}
    ${grupos.map(g => `<div class="report-group-title">${esc(g === 'Escritório' ? 'Específicos do escritório' : g)}</div><div class="report-cards">${ind.filter(i => i.grupo === g).map(i => `<div class="card" style="padding:14px 16px"><div class="small muted" style="font-weight:600">${esc(i.nome)} ${infoTip(i.formula)}</div><div style="font-size:21px;font-weight:750;margin-top:4px" class="${typeof i.valor === 'number' && i.valor < 0 ? 'neg' : ''}">${valor(i)}</div><div class="small subtle" style="margin-top:4px">${esc(i.formula)}</div></div>`).join('')}</div>`).join('')}`;
  bindExport(ctx.el, () => ({ titulo: 'Indicadores financeiros', cols: [{ label: 'Grupo', value: i => i.grupo }, { label: 'Indicador', value: i => i.nome }, { label: 'Valor', value: i => i.valor === null ? 'sem base' : i.formato === 'money' ? fmt(i.valor) : i.formato === 'pct' ? fmtPct(i.valor) : i.formato === 'dias' ? `${i.valor} dias` : i.valor }, { label: 'Fórmula', value: i => i.formula }], rows: ind }));
}

// ======================= CUSTOS OPERACIONAIS =======================
export async function custos(ctx) {
  exigeGerencial();
  const fim = app.periodo.fim;
  const meses = R.ultimosMeses(6, fim);
  const ini = ymStart(meses[0]);
  const ent = R.entradas({ inicio: ini, fim: ymEnd(meses[meses.length - 1]) }).filter(e => e.tipo === 'despesa' && GRUPOS[e.grupo]?.resultado);
  const roots = new Map();
  for (const e of ent) { const r = roots.get(e.raizId) || { id: e.raizId, meses: meses.map(() => 0), total: 0 }; const k = meses.indexOf(ym(e.data)); if (k >= 0) { r.meses[k] += e.valor; r.total += e.valor; } roots.set(e.raizId, r); }
  const linhas = [...roots.values()].sort((a, b) => b.total - a.total);
  const totMes = meses.map((_, k) => sum(linhas.map(l => l.meses[k])));
  const fixas = db.all('recorrencias').filter(r => r.ativa && r.modelo?.natureza === 'pagar');
  ctx.el.innerHTML = `${pageHead('Custos operacionais', 'Despesas que entram no resultado, por categoria, nos últimos 6 meses; e os compromissos fixos (recorrentes) do escritório.', exportBar())}
    <div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Custo total por mês</h3></div><div class="card-body"><div id="ch"></div></div></div>
    <div class="card" style="margin-bottom:16px"><div class="table-wrap"><table class="t compact"><thead><tr><th>Categoria</th>${meses.map(m => `<th class="num">${ymLabel(m, true)}</th>`).join('')}<th class="num">Média</th><th class="num">Tendência</th></tr></thead><tbody>
      ${linhas.map(l => { const media = Math.round(l.total / meses.length); const ult = l.meses[l.meses.length - 1], ant = sum(l.meses.slice(0, -1)) / Math.max(1, meses.length - 1); const p = pct(ult - ant, ant); return `<tr class="clickable" data-cat="${l.id}"><td>${esc(L.nomeCategoria(l.id, false))}</td>${l.meses.map(v => `<td class="num">${v ? fmt(v) : '<span class="subtle">—</span>'}</td>`).join('')}<td class="num">${fmt(media)}</td><td class="num ${p > 15 ? 'neg' : p < -15 ? 'pos' : ''}">${p === null ? '—' : (p > 0 ? '▲ ' : '▼ ') + fmtPct(Math.abs(p))}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><td>Total</td>${totMes.map(v => `<td class="num">${fmt(v)}</td>`).join('')}<td class="num">${fmt(Math.round(sum(totMes) / meses.length))}</td><td></td></tr></tfoot></table></div></div>
    <div class="card"><div class="card-head"><h3>Despesas fixas (recorrentes)</h3><div class="tools small muted">acompanhe reajustes pelo histórico de cada recorrência</div></div><div class="card-body flush">${fixas.length ? `<table class="t compact"><thead><tr><th>Descrição</th><th>Frequência</th><th>Categoria</th><th class="num">Valor atual</th><th>Desde</th></tr></thead><tbody>${fixas.map(r => `<tr><td>${esc(r.modelo.descricao)}</td><td>${esc(FREQUENCIAS[r.frequencia]?.label || r.frequencia)}</td><td>${esc(L.nomeCategoria(r.modelo.categoriaId, false))}</td><td class="num">${fmt(r.modelo.valor)}</td><td>${fmtDate(r.inicio)}</td></tr>`).join('')}<tr class="total"><td colspan="3">Compromisso mensal estimado</td><td class="num">${fmt(sum(fixas.map(r => { const f = FREQUENCIAS[r.frequencia]; return f.meses ? Math.round(r.modelo.valor / f.meses) : Math.round(r.modelo.valor * 30 / (f.dias || r.intervaloDias || 30)); })))}</td><td></td></tr></tbody></table>` : '<p class="muted" style="padding:16px">Nenhuma despesa recorrente cadastrada. Ao lançar aluguel, energia, internet, contabilidade e sistemas, marque “Recorrente — Mensal”.</p>'}</div></div>`;
  barChart(ctx.el.querySelector('#ch'), { labels: meses.map(m => ymLabel(m, true)), series: [{ name: 'Custos', values: totMes, color: 'var(--s2)' }], height: 200 });
  ctx.el.querySelectorAll('[data-cat]').forEach(tr => tr.onclick = () => { location.hash = `#/lancamentos?categoria=${tr.dataset.cat}&de=${ini}&ate=${ymEnd(meses[meses.length - 1])}&base=pagamento`; });
  bindExport(ctx.el, () => ({ titulo: 'Custos operacionais', cols: [{ label: 'Categoria', value: l => L.nomeCategoria(l.id, false) }, ...meses.map((m, k) => ({ label: ymLabel(m, true), type: 'money', value: l => l.meses[k] })), { label: 'Total', type: 'money', value: l => l.total }], rows: linhas }));
}

// ======================= RENTABILIDADE =======================
function rentabilidade_(dim, { inicio, fim, criterio }) {
  const ent = R.entradas({ inicio, fim });
  const chave = dim === 'cliente' ? 'pessoaId' : dim === 'contrato' ? 'contratoId' : dim === 'centro' ? 'centroId' : 'projetoId';
  const direto = (e) => e.tipo === 'despesa' && (e.grupo === 'custo_direto' || !!e[chave]) && GRUPOS[e.grupo]?.resultado;
  const m = new Map();
  let indiretos = 0;
  for (const e of ent) {
    if (!GRUPOS[e.grupo]?.resultado) continue;
    const k = e[chave] || null;
    if (e.tipo === 'receita') { if (!k) continue; const r = m.get(k) || { k, receita: 0, diretos: 0 }; r.receita += e.valor; m.set(k, r); }
    else if (direto(e) && k) { const r = m.get(k) || { k, receita: 0, diretos: 0 }; r.diretos += e.valor; m.set(k, r); }
    else indiretos += e.valor;
  }
  for (const rep of db.all('repasses').filter(r => r.status !== 'cancelado' && r.data >= inicio && r.data <= fim)) {
    const k = dim === 'cliente' ? rep.clienteId : dim === 'contrato' ? rep.contratoId : null;
    if (k && m.has(k)) m.get(k).repasses = (m.get(k).repasses || 0) + rep.valor;
  }
  const linhas = [...m.values()];
  const recTot = sum(linhas.map(l => l.receita));
  for (const l of linhas) {
    l.repasses = l.repasses || 0;
    l.margem = l.receita - l.diretos;
    l.rateio = criterio === 'nenhum' ? 0 : criterio === 'igual' ? Math.round(indiretos / Math.max(1, linhas.length)) : (recTot ? Math.round(indiretos * (l.receita / recTot)) : 0);
    l.resultado = l.margem - l.rateio;
    l.semCusto = l.diretos === 0;
  }
  return { linhas: linhas.sort((a, b) => b.receita - a.receita), indiretos, recTot };
}
export async function rentabilidade(ctx, dimFixa = null) {
  exigeGerencial();
  const { inicio, fim } = app.periodo;
  const dim = dimFixa || ctx.params.dim || 'cliente';
  const criterio = ctx.params.criterio || db.getConfig('geral', {}).criterioRateioIndireto || 'receita';
  const r = rentabilidade_(dim, { inicio, fim, criterio });
  const nome = (k) => dim === 'cliente' ? nomePessoa(k) : dim === 'contrato' ? (() => { const c = db.get('contratos', k); return c ? `${nomePessoa(c.clienteId)} — ${c.descricao || c.tipo}` : '?'; })() : dim === 'centro' ? nomeCentro(k) : db.get('projetos', k)?.nome || '?';
  const semCusto = r.linhas.filter(l => l.semCusto).length;
  ctx.el.innerHTML = `${pageHead(dim === 'cliente' && dimFixa ? 'Resultados por cliente' : 'Rentabilidade', `Receita, custos diretos e rateio dos custos indiretos (estrutura) — ${esc(periodLabel(inicio, fim))}.`, `${exportBar()}${dimFixa ? '' : `<div class="seg">${[['cliente', 'Cliente'], ['contrato', 'Contrato'], ['centro', 'Centro/área'], ['projeto', 'Projeto']].map(([k, l]) => `<button data-dim="${k}" class="${dim === k ? 'on' : ''}">${l}</button>`).join('')}</div>`}`)}
    <div class="filters"><label class="small muted">Rateio dos custos indiretos ${infoTip('Custos indiretos são despesas sem vínculo direto com cliente/contrato/centro (aluguel, pessoal administrativo, sistemas). O rateio é uma estimativa e depende do critério escolhido.')}</label><select class="select" id="crit">${options([{ value: 'receita', label: 'Proporcional à receita' }, { value: 'igual', label: 'Igual entre todos' }, { value: 'nenhum', label: 'Não ratear (só margem direta)' }], criterio)}</select><span class="small muted">Custos indiretos do período: <b>${fmt(r.indiretos)}</b></span></div>
    ${semCusto ? notice('warn', `${semCusto} item(ns) não têm custos diretos registrados: a margem direta deles é igual à receita e não deve ser lida como rentabilidade real. Vincule despesas (custas, repasses, deslocamentos) ao cliente/contrato/centro para apurar melhor.`) : ''}
    <div class="card" style="margin-top:14px"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'receita', sortDir: -1, idKey: 'k',
    onRowClick: (l) => { if (dim === 'cliente') location.hash = `#/clientes?id=${l.k}`; },
    columns: [
      { key: 'nome', label: dim === 'cliente' ? 'Cliente' : dim === 'contrato' ? 'Contrato' : dim === 'centro' ? 'Centro' : 'Projeto', render: l => esc(nome(l.k)), sort: l => nome(l.k) },
      { key: 'receita', label: 'Receita', num: true, render: l => fmt(l.receita) },
      { key: 'diretos', label: 'Custos diretos', num: true, render: l => l.semCusto ? '<span class="subtle" title="Sem custos diretos registrados">não informado</span>' : fmt(-l.diretos) },
      { key: 'repasses', label: 'Repasses (inform.)', num: true, render: l => l.repasses ? fmt(-l.repasses) : '' },
      { key: 'margem', label: 'Margem direta', num: true, render: l => `${money(l.margem)}<div class="small muted">${fmtPct(pct(l.margem, l.receita))}</div>` },
      { key: 'rateio', label: 'Indiretos rateados', num: true, render: l => criterio === 'nenhum' ? '' : `<span class="muted">${fmt(-l.rateio)}</span>` },
      { key: 'resultado', label: 'Resultado estimado', num: true, render: l => `${money(l.resultado)}<div class="small muted">${fmtPct(pct(l.resultado, l.receita))}</div>` },
    ],
    empty: emptyState({ title: 'Sem receitas vinculadas no período' }),
  });
  tbl.setRows(r.linhas);
  ctx.el.querySelectorAll('[data-dim]').forEach(b => b.onclick = () => { location.hash = `#/rentabilidade?dim=${b.dataset.dim}&criterio=${criterio}`; });
  ctx.el.querySelector('#crit').onchange = (e) => { location.hash = `#/${ctx.rota}?dim=${dim}&criterio=${e.target.value}`; };
  bindExport(ctx.el, () => ({ titulo: `Rentabilidade por ${dim}`, filtros: `rateio: ${criterio}`, cols: [{ label: 'Item', value: l => nome(l.k) }, { label: 'Receita', type: 'money', value: l => l.receita }, { label: 'Custos diretos', type: 'money', value: l => -l.diretos }, { label: 'Margem direta', type: 'money', value: l => l.margem }, { label: 'Indiretos rateados', type: 'money', value: l => -l.rateio }, { label: 'Resultado estimado', type: 'money', value: l => l.resultado }], rows: r.linhas }));
}
export function gestaoRentabilidadeClientes(ctx) { return rentabilidade(ctx, 'cliente'); }

// ======================= COMPARAÇÃO =======================
export async function comparacao(ctx) {
  exigeGerencial();
  const a = { inicio: ctx.params.ai || app.periodo.inicio, fim: ctx.params.af || app.periodo.fim };
  const modoB = ctx.params.b || 'anterior';
  const b = modoB === 'ano' ? { inicio: `${+a.inicio.slice(0, 4) - 1}${a.inicio.slice(4)}`, fim: `${+a.fim.slice(0, 4) - 1}${a.fim.slice(4)}` } : modoB === 'custom' ? { inicio: ctx.params.bi, fim: ctx.params.bf } : previousPeriod(a.inicio, a.fim);
  const tipo = ctx.params.tipo || 'despesa';
  const comp = R.comparativoCategorias(a, b, { tipo });
  const ta = R.totais(R.entradas(a)), tb = R.totais(R.entradas(b));
  ctx.el.innerHTML = `${pageHead('Comparação entre períodos', `A: <b>${esc(periodLabel(a.inicio, a.fim))}</b> × B: <b>${esc(periodLabel(b.inicio, b.fim))}</b>`, `${exportBar()}<div class="seg"><button data-b="anterior" class="${modoB === 'anterior' ? 'on' : ''}">Período anterior</button><button data-b="ano" class="${modoB === 'ano' ? 'on' : ''}">Mesmo período do ano anterior</button></div>`)}
    <div class="stat-mini" style="margin-bottom:14px">
      ${[['Receitas', ta.receitasResultado, tb.receitasResultado, false], ['Despesas', ta.despesasResultado, tb.despesasResultado, true], ['Resultado', ta.resultado, tb.resultado, false]].map(([l, x, y, inv]) => { const p = pct(x - y, Math.abs(y)); const bom = inv ? x <= y : x >= y; return `<div class="sm"><div class="l">${l}</div><div class="v">${fmt(x)}</div><div class="small muted">B: ${fmt(y)} · <span class="${bom ? 'pos' : 'neg'}">${p === null ? '—' : (x >= y ? '▲ ' : '▼ ') + fmtPct(Math.abs(p))}</span></div></div>`; }).join('')}
    </div>
    <div class="tabs"><button data-t="despesa" class="${tipo === 'despesa' ? 'on' : ''}">Despesas por categoria</button><button data-t="receita" class="${tipo === 'receita' ? 'on' : ''}">Receitas por categoria</button></div>
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'variacaoAbs', sortDir: -1,
    columns: [{ key: 'nome', label: 'Categoria', render: x => esc(L.nomeCategoria(x.id, false)), sort: x => L.nomeCategoria(x.id, false) }, { key: 'atual', label: 'Período A', num: true, render: x => fmt(x.atual) }, { key: 'anterior', label: 'Período B', num: true, render: x => fmt(x.anterior) }, { key: 'variacaoAbs', label: 'Variação', num: true, render: x => `<span class="${(tipo === 'despesa' ? x.variacao > 0 : x.variacao < 0) ? 'neg' : 'pos'}">${fmt(x.variacao, { sign: true })}</span>`, sort: x => Math.abs(x.variacao) }, { key: 'pct', label: '%', num: true, render: x => x.pct === null ? '<span class="subtle">novo</span>' : fmtPct(x.pct) }],
  });
  tbl.setRows(comp);
  const q = (o) => `#/comparacao?b=${o.b || modoB}&tipo=${o.tipo || tipo}`;
  ctx.el.querySelectorAll('[data-b]').forEach(x => x.onclick = () => { location.hash = q({ b: x.dataset.b }); });
  ctx.el.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { location.hash = q({ tipo: x.dataset.t }); });
  bindExport(ctx.el, () => ({ titulo: `Comparação entre períodos (${tipo}s)`, periodo: `A: ${periodLabel(a.inicio, a.fim)} × B: ${periodLabel(b.inicio, b.fim)}`, cols: [{ label: 'Categoria', value: x => L.nomeCategoria(x.id, false) }, { label: 'Período A', type: 'money', value: x => x.atual }, { label: 'Período B', type: 'money', value: x => x.anterior }, { label: 'Variação', type: 'money', value: x => x.variacao }, { label: '%', type: 'pct', value: x => x.pct }], rows: comp }));
}

// ======================= PLANEJAMENTO =======================
function previstoMes(mes, hoje) {
  let rec = 0, desp = 0;
  for (const { t, i } of R.abertos({ hoje })) {
    if (t.status === 'aguardando_aprovacao' || ym(t.vencimento) !== mes) continue;
    if (t.natureza === 'receber') rec += i.saldo; else desp += i.saldo;
  }
  return { rec, desp };
}
export async function planejamento(ctx) {
  exigeGerencial();
  const hoje = today();
  const ano = (ctx.params.ano || app.periodo.inicio.slice(0, 4));
  const meses = monthsBetween(`${ano}-01`, `${ano}-12`);
  const real = R.serieMensal(meses);
  const linhas = meses.map((m, k) => {
    const passado = ymEnd(m) < hoje;
    const prev = passado ? { rec: 0, desp: 0 } : previstoMes(m, hoje);
    const rec = real[k].receitas + prev.rec, desp = real[k].despesas + prev.desp;
    return { mes: m, metaR: metaDoMes('receita', m), metaD: metaDoMes('despesa', m), realR: real[k].receitas, realD: real[k].despesas, prevR: prev.rec, prevD: prev.desp, rec, desp, resultado: rec - desp, passado };
  });
  ctx.el.innerHTML = `${pageHead(`Planejamento financeiro ${ano}`, 'Metas × realizado (meses passados) e realizado + previsto (meses correntes e futuros, a partir de contas a receber/pagar em aberto e recorrências geradas).', `${exportBar()}<div class="seg"><button data-ano="${+ano - 1}">${+ano - 1}</button><button class="on">${ano}</button><button data-ano="${+ano + 1}">${+ano + 1}</button></div><a class="btn" href="#/metas-receita">${icon('target', 16)} Definir metas</a>`)}
    <div class="card" style="margin-bottom:16px"><div class="card-body" style="padding-top:14px"><div class="legend-inline"><span><i class="box" style="background:var(--s1)"></i>Receitas (real + previsto)</span><span><i class="box" style="background:var(--s2)"></i>Despesas (real + previsto)</span><span><i style="background:var(--text)"></i>Meta de receita</span></div><div id="ch"></div></div></div>
    <div class="card"><div class="table-wrap"><table class="t compact"><thead><tr><th>Mês</th><th class="num">Meta receita</th><th class="num">Receita</th><th class="num">% meta</th><th class="num">Limite despesa</th><th class="num">Despesa</th><th class="num">Resultado</th></tr></thead><tbody>
      ${linhas.map(l => `<tr><td>${ymLabel(l.mes)}${l.passado ? '' : ' <span class="badge info plain">previsto</span>'}</td><td class="num">${l.metaR ? fmt(l.metaR) : '<span class="subtle">—</span>'}</td><td class="num">${fmt(l.rec)}${l.prevR ? `<div class="small muted">prev. ${fmt(l.prevR)}</div>` : ''}</td><td class="num">${fmtPct(pct(l.rec, l.metaR))}</td><td class="num">${l.metaD ? fmt(l.metaD) : '<span class="subtle">—</span>'}</td><td class="num">${fmt(l.desp)}${l.prevD ? `<div class="small muted">prev. ${fmt(l.prevD)}</div>` : ''}</td><td class="num">${money(l.resultado)}</td></tr>`).join('')}
    </tbody><tfoot><tr><td>Ano</td><td class="num">${fmt(sum(linhas.map(l => l.metaR || 0)))}</td><td class="num">${fmt(sum(linhas.map(l => l.rec)))}</td><td class="num">${fmtPct(pct(sum(linhas.map(l => l.rec)), sum(linhas.map(l => l.metaR || 0))))}</td><td class="num">${fmt(sum(linhas.map(l => l.metaD || 0)))}</td><td class="num">${fmt(sum(linhas.map(l => l.desp)))}</td><td class="num">${fmt(sum(linhas.map(l => l.resultado)))}</td></tr></tfoot></table></div></div>`;
  barChart(ctx.el.querySelector('#ch'), { labels: meses.map(m => ymLabel(m, true)), series: [{ name: 'Receitas', values: linhas.map(l => l.rec), color: 'var(--s1)' }, { name: 'Despesas', values: linhas.map(l => l.desp), color: 'var(--s2)' }], line: linhas.some(l => l.metaR) ? { name: 'Meta de receita', values: linhas.map(l => l.metaR), color: 'var(--text)' } : null, height: 240 });
  ctx.el.querySelectorAll('[data-ano]').forEach(b => b.onclick = () => { location.hash = `#/planejamento?ano=${b.dataset.ano}`; });
  bindExport(ctx.el, () => ({ titulo: `Planejamento financeiro ${ano}`, cols: [{ label: 'Mês', value: l => ymLabel(l.mes) }, { label: 'Meta receita', type: 'money', value: l => l.metaR }, { label: 'Receita', type: 'money', value: l => l.rec }, { label: 'Limite despesa', type: 'money', value: l => l.metaD }, { label: 'Despesa', type: 'money', value: l => l.desp }, { label: 'Resultado', type: 'money', value: l => l.resultado }, { label: 'Situação', value: l => l.passado ? 'Realizado' : 'Previsto' }], rows: linhas }));
}

// ======================= PROJEÇÕES =======================
export async function projecoes(ctx) {
  exigeGerencial();
  const hoje = today();
  const horizontes = [7, 30, 60, 90, 365];
  const p = horizontes.map(d => R.projecao({ dias: d, hoje }));
  const pontos = Array.from({ length: 14 }, (_, k) => k * 7);
  const serie = pontos.map(d => R.projecao({ dias: d, hoje }).cenarios);
  const base = p[1];
  ctx.el.innerHTML = `${pageHead('Projeções financeiras', 'Projeções não são saldos confirmados. As premissas de cada cenário estão descritas abaixo e usam somente dados registrados.', exportBar())}
    <div class="card" style="margin-bottom:16px"><div class="table-wrap"><table class="t"><thead><tr><th>Horizonte</th><th class="num">Conservador</th><th class="num">Esperado</th><th class="num">Otimista</th><th class="num">A receber no prazo</th><th class="num">Contratos sem título</th><th class="num">A pagar</th></tr></thead><tbody>
      ${p.map(x => `<tr><td>Próximos ${x.dias === 365 ? '12 meses' : x.dias + ' dias'} <span class="small muted">(até ${fmtDate(x.fim)})</span></td><td class="num">${money(x.cenarios.conservador)}</td><td class="num"><b>${money(x.cenarios.esperado)}</b></td><td class="num">${money(x.cenarios.otimista)}</td><td class="num">${fmt(x.receberPrazo)}</td><td class="num">${fmt(x.contratosPrevistos)}</td><td class="num">${fmt(-x.pagar)}</td></tr>`).join('')}
    </tbody></table></div></div>
    <div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Saldo projetado — próximas 13 semanas</h3></div><div class="card-body"><div class="legend-inline"><span><i style="background:var(--s2)"></i>Conservador</span><span><i style="background:var(--s1)"></i>Esperado</span><span><i style="background:var(--s3)"></i>Otimista</span></div><div id="ch"></div></div></div>
    <div class="card"><div class="card-head"><h3>Premissas</h3></div><div class="card-body small">
      <ul style="padding-left:18px;margin:0">
        <li>Ponto de partida: saldo confirmado hoje nas contas que compõem o total — <b>${fmt(base.saldoHoje)}</b>.</li>
        <li>Inadimplência média dos últimos 6 meses (vencido em aberto ÷ faturado): <b>${fmtPct(base.taxaInadimplencia * 100)}</b>${base.taxaInadimplencia === 0 ? ' (sem histórico suficiente — os cenários podem ficar iguais)' : ''}.</li>
        <li><b>Conservador:</b> recebe o que vence no horizonte descontada a inadimplência média; não conta com vencidos; paga 100% das obrigações.</li>
        <li><b>Esperado:</b> como o conservador, mais 50% dos vencidos há até 60 dias.</li>
        <li><b>Otimista:</b> recebe 100% do que vence e dos vencidos há até 60 dias.</li>
        <li>Contratos de assessoria ativos sem título no mês entram como receita prevista (sem duplicar títulos existentes do Asaas ou do sistema). Recorrências já geradas entram pelos próprios títulos.</li>
      </ul></div></div>`;
  lineChart(ctx.el.querySelector('#ch'), { labels: pontos.map(d => d === 0 ? 'Hoje' : fmtDate(addDays(hoje, d)).slice(0, 5)), series: [{ name: 'Conservador', values: serie.map(s => s.conservador), color: 'var(--s2)' }, { name: 'Esperado', values: serie.map(s => s.esperado), color: 'var(--s1)' }, { name: 'Otimista', values: serie.map(s => s.otimista), color: 'var(--s3)' }], height: 240 });
  bindExport(ctx.el, () => ({ titulo: 'Projeções financeiras', cols: [{ label: 'Horizonte (dias)', value: x => x.dias }, { label: 'Até', type: 'date', value: x => x.fim }, { label: 'Conservador', type: 'money', value: x => x.cenarios.conservador }, { label: 'Esperado', type: 'money', value: x => x.cenarios.esperado }, { label: 'Otimista', type: 'money', value: x => x.cenarios.otimista }, { label: 'A receber no prazo', type: 'money', value: x => x.receberPrazo }, { label: 'A pagar', type: 'money', value: x => x.pagar }], rows: p }));
}

// ======================= SIMULAÇÕES =======================
export async function simulacoes(ctx) {
  exigeGerencial();
  const hoje = today();
  const meses = R.ultimosMeses(4, hoje).slice(0, 3);
  const base = R.serieMensal(meses);
  const mediaR = Math.round(sum(base.map(b => b.receitas)) / 3), mediaD = Math.round(sum(base.map(b => b.despesas)) / 3);
  const saldo = sum(L.contasNoTotal().map(c => L.saldoConta(c.id, hoje)));
  ctx.el.innerHTML = `${pageHead('Simulações', `Cenários “e se…” sobre a média dos 3 últimos meses fechados (${meses.map(m => ymLabel(m, true)).join(', ')}). Nada é gravado.`)}
    <div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Premissas</h3></div><div class="card-body"><div class="form-grid">
        ${field('Variação das receitas (%)', '<input type="number" class="input" id="s-r" value="0" step="1">', { cls: 'c6' })}
        ${field('Variação das despesas (%)', '<input type="number" class="input" id="s-d" value="0" step="1">', { cls: 'c6' })}
        ${field('Novos contratos de assessoria (qtd.)', '<input type="number" class="input" id="s-nc" value="0" min="0">', { cls: 'c6' })}
        ${field('Valor mensal de cada novo contrato (R$)', '<input class="input" id="s-vc" value="2.500,00">', { cls: 'c6' })}
        ${field('Nova contratação — custo mensal (R$)', '<input class="input" id="s-cc" value="0,00">', { cls: 'c6' })}
        ${field('Repasse sobre novos contratos (%)', '<input type="number" class="input" id="s-rp" value="0" min="0" max="100">', { cls: 'c6' })}
      </div></div></div>
      <div class="card"><div class="card-head"><h3>Resultado simulado</h3></div><div class="card-body" id="out"></div></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h3>Caixa simulado — 12 meses</h3></div><div class="card-body"><div class="legend-inline"><span><i style="background:var(--s1)"></i>Simulado</span><span><i style="background:var(--s-other)"></i>Base (médias atuais)</span></div><div id="ch"></div></div></div>`;
  const calc = () => {
    const v = (id) => ctx.el.querySelector(id).value;
    const dr = Number(v('#s-r')) || 0, dd = Number(v('#s-d')) || 0, nc = Number(v('#s-nc')) || 0;
    const vc = toCents(v('#s-vc'), { decimal: ',' }) || 0, cc = toCents(v('#s-cc'), { decimal: ',' }) || 0, rp = Number(v('#s-rp')) || 0;
    const rec = mediaR + applyPct(mediaR, dr) + nc * vc;
    const desp = mediaD + applyPct(mediaD, dd) + cc + applyPct(nc * vc, rp);
    const res = rec - desp, resBase = mediaR - mediaD;
    ctx.el.querySelector('#out').innerHTML = `<table class="t compact"><thead><tr><th></th><th class="num">Base (média)</th><th class="num">Simulado</th></tr></thead><tbody>
      <tr><td>Receitas mensais</td><td class="num">${fmt(mediaR)}</td><td class="num">${fmt(rec)}</td></tr>
      <tr><td>Despesas mensais</td><td class="num">${fmt(mediaD)}</td><td class="num">${fmt(desp)}</td></tr>
      <tr class="total"><td>Resultado mensal</td><td class="num">${money(resBase)}</td><td class="num">${money(res)}</td></tr>
      <tr><td>Margem</td><td class="num">${fmtPct(pct(resBase, mediaR))}</td><td class="num">${fmtPct(pct(res, rec))}</td></tr>
      <tr><td>Resultado em 12 meses</td><td class="num">${fmt(resBase * 12)}</td><td class="num"><b>${fmt(res * 12)}</b></td></tr></tbody></table>
      ${mediaR === 0 ? notice('warn', 'Sem receitas nos 3 últimos meses: a simulação parte de zero.') : ''}`;
    const labels = Array.from({ length: 13 }, (_, k) => k === 0 ? 'Hoje' : ymLabel(ymAdd(ym(hoje), k), true));
    lineChart(ctx.el.querySelector('#ch'), { labels, series: [{ name: 'Simulado', values: labels.map((_, k) => saldo + res * k), color: 'var(--s1)' }, { name: 'Base', values: labels.map((_, k) => saldo + resBase * k), color: 'var(--s-other)' }], height: 220 });
  };
  ctx.el.querySelectorAll('input').forEach(i => i.addEventListener('input', calc));
  calc();
}
export { kpiCard, hbar, statusBadge, tabelaHTML, fmtCompact, diffDays, toast };
