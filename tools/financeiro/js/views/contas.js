// Fluxo de caixa, extrato das contas, transferências e cartões de crédito.

import * as db from '../lib/db.js';
import { esc, uid } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, allocate } from '../lib/money.js';
import { today, fmtDate, fmtDateShort, ym, ymLabel, ymStart, ymEnd, monthsBetween, addDays, addMonths, diffDays, periodLabel, nowISO, isValidISO } from '../lib/dates.js';
import { toast, modal, field, options, moneyInput, bindMoney, readMoney, DataTable, statusBadge, emptyState, notice, infoTip } from '../lib/ui.js';
import { barChart } from '../lib/charts.js';
import { can } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { app, pageHead, money, contasOptions, categoriasOptions, nomeConta, nomePessoa, exportBar, bindExport, tipoContaLabel } from './common.js';
import { formTransferencia, abrirDetalhe, detalheTransferencia, detalheMovimento, formAjuste, abrirFormulario } from './lancamentos.js';

// ================== FLUXO DE CAIXA ==================
export async function fluxo(ctx) {
  if (!can('saldos.ver')) throw new db.PermissionError('Sem acesso ao fluxo de caixa.');
  let { inicio, fim } = app.periodo;
  if (ctx.params.mes) { inicio = ymStart(ctx.params.mes); fim = ymEnd(ctx.params.mes); }
  const modo = ctx.params.modo || (diffDays(fim, inicio) > 62 ? 'mensal' : 'diario');
  const contaSel = ctx.params.conta || '';
  const contaIds = contaSel ? [contaSel] : null;
  const dias = R.fluxoDiario({ inicio, fim, contaIds });
  let linhas;
  if (modo === 'mensal') {
    linhas = monthsBetween(ym(inicio), ym(fim)).map(m => {
      const d = dias.filter(x => ym(x.data) === m);
      return { chave: m, label: ymLabel(m), entradas: sum(d.map(x => x.entradas)), saidas: sum(d.map(x => x.saidas)), entradasPrevistas: sum(d.map(x => x.entradasPrevistas)), saidasPrevistas: sum(d.map(x => x.saidasPrevistas)), saldo: d.length ? d[d.length - 1].saldo : 0, realizado: d.every(x => x.realizado) };
    });
  } else linhas = dias.map(d => ({ chave: d.data, label: fmtDate(d.data), ...d }));
  const saldoIni = (dias[0]?.saldo ?? 0) - ((dias[0]?.entradas || 0) - (dias[0]?.saidas || 0) + (dias[0]?.entradasPrevistas || 0) - (dias[0]?.saidasPrevistas || 0));
  const tot = { e: sum(linhas.map(l => l.entradas)), s: sum(linhas.map(l => l.saidas)), ep: sum(linhas.map(l => l.entradasPrevistas)), sp: sum(linhas.map(l => l.saidasPrevistas)) };
  ctx.el.innerHTML = `${pageHead('Fluxo de caixa', `Realizado (movimentos efetivos) e previsto (contas a receber/pagar em aberto, incluindo vencidos como previstos para hoje). Transferências entre contas do total não aparecem. ${infoTip('Projeções não se confundem com saldos confirmados: a parte prevista aparece em colunas próprias.')}`, `${exportBar()}<div class="seg"><button data-modo="diario" class="${modo === 'diario' ? 'on' : ''}">Diário</button><button data-modo="mensal" class="${modo === 'mensal' ? 'on' : ''}">Mensal</button></div>`)}
    <div class="filters"><select class="select" id="fc">${contasOptions(contaSel, { empty: 'Contas que compõem o total' })}</select><span class="muted small">${esc(periodLabel(inicio, fim))}</span></div>
    <div class="stat-mini" style="margin-bottom:14px">
      <div class="sm"><div class="l">Saldo inicial</div><div class="v">${fmt(saldoIni)}</div></div>
      <div class="sm pos"><div class="l">Entradas realizadas</div><div class="v">${fmt(tot.e)}</div></div>
      <div class="sm neg"><div class="l">Saídas realizadas</div><div class="v">${fmt(tot.s)}</div></div>
      <div class="sm info"><div class="l">Entradas previstas</div><div class="v">${fmt(tot.ep)}</div></div>
      <div class="sm warn"><div class="l">Saídas previstas</div><div class="v">${fmt(tot.sp)}</div></div>
      <div class="sm"><div class="l">Saldo final ${linhas.some(l => !l.realizado) ? '(projetado)' : ''}</div><div class="v">${fmt(linhas.length ? linhas[linhas.length - 1].saldo : saldoIni)}</div></div>
    </div>
    <div class="card" style="margin-bottom:16px"><div class="card-body" style="padding-top:14px"><div class="legend-inline"><span><i class="box" style="background:var(--pos)"></i>Entradas</span><span><i class="box" style="background:var(--neg)"></i>Saídas</span><span><i style="background:var(--text)"></i>Saldo</span></div><div id="ch"></div></div></div>
    <div class="card"><div id="tb"></div></div>`;
  barChart(ctx.el.querySelector('#ch'), { labels: linhas.map(l => modo === 'mensal' ? ymLabel(l.chave, true) : fmtDateShort(l.chave)), series: [{ name: 'Entradas', values: linhas.map(l => l.entradas + l.entradasPrevistas), color: 'var(--pos)' }, { name: 'Saídas', values: linhas.map(l => -(l.saidas + l.saidasPrevistas)), color: 'var(--neg)' }], line: { name: 'Saldo', values: linhas.map(l => l.saldo), color: 'var(--text)' }, height: 260, tipTitle: i => `${linhas[i].label}${linhas[i].realizado ? '' : ' (inclui previsto)'}` });
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 100, idKey: 'chave', compact: true,
    columns: [
      { key: 'chave', label: modo === 'mensal' ? 'Mês' : 'Data', render: r => `${esc(r.label)}${r.realizado ? '' : ' <span class="badge info plain">previsto</span>'}` },
      { key: 'entradas', label: 'Entradas', num: true, render: r => r.entradas ? `<span class="pos">${fmt(r.entradas)}</span>` : '' },
      { key: 'saidas', label: 'Saídas', num: true, render: r => r.saidas ? `<span class="neg">${fmt(-r.saidas)}</span>` : '' },
      { key: 'entradasPrevistas', label: 'Entradas previstas', num: true, render: r => r.entradasPrevistas ? fmt(r.entradasPrevistas) : '' },
      { key: 'saidasPrevistas', label: 'Saídas previstas', num: true, render: r => r.saidasPrevistas ? fmt(-r.saidasPrevistas) : '' },
      { key: 'saldo', label: 'Saldo', num: true, render: r => money(r.saldo) },
    ],
    footer: (rows) => `<tr><td>Total</td><td class="num">${fmt(tot.e)}</td><td class="num">${fmt(-tot.s)}</td><td class="num">${fmt(tot.ep)}</td><td class="num">${fmt(-tot.sp)}</td><td></td></tr>`,
  });
  tbl.setRows(modo === 'diario' ? linhas.filter(l => l.entradas || l.saidas || l.entradasPrevistas || l.saidasPrevistas) : linhas);
  ctx.el.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { location.hash = `#/fluxo-caixa?modo=${b.dataset.modo}${contaSel ? `&conta=${contaSel}` : ''}`; });
  ctx.el.querySelector('#fc').onchange = (e) => { location.hash = `#/fluxo-caixa?modo=${modo}${e.target.value ? `&conta=${e.target.value}` : ''}`; };
  bindExport(ctx.el, () => ({ titulo: 'Fluxo de caixa', filtros: contaSel ? nomeConta(contaSel) : 'Contas do total', cols: [{ label: modo === 'mensal' ? 'Mês' : 'Data', value: r => r.label }, { label: 'Entradas', type: 'money', value: r => r.entradas }, { label: 'Saídas', type: 'money', value: r => -r.saidas }, { label: 'Entradas previstas', type: 'money', value: r => r.entradasPrevistas }, { label: 'Saídas previstas', type: 'money', value: r => -r.saidasPrevistas }, { label: 'Saldo', type: 'money', value: r => r.saldo }, { label: 'Situação', value: r => r.realizado ? 'Realizado' : 'Previsto' }], rows: linhas }));
}

// ================== EXTRATO DAS CONTAS ==================
export async function extrato(ctx) {
  if (!can('saldos.ver')) throw new db.PermissionError('Sem acesso aos extratos.');
  const contas = db.all('contas').filter(c => c.ativa !== false || c.id === ctx.params.conta).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  if (!contas.length) { ctx.el.innerHTML = pageHead('Extrato das contas') + emptyState({ ico: 'bank', title: 'Nenhuma conta cadastrada', action: '<a class="btn primary" href="#/cad-contas">Cadastrar conta</a>' }); return; }
  const conta = contas.find(c => c.id === ctx.params.conta) || contas[0];
  const { inicio, fim } = app.periodo;
  const hoje = today();
  const saldoAnterior = L.saldoConta(conta.id, addDays(inicio, -1));
  const movs = (L.idx.movsPorConta().get(conta.id) || []).filter(m => m.data >= inicio && m.data <= fim && (!conta.dataSaldoInicial || m.data >= conta.dataSaldoInicial))
    .sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.criadoEm || '').localeCompare(b.criadoEm || ''));
  let s = saldoAnterior;
  const rows = movs.map(m => { s += m.valor; return { ...m, saldoApos: s }; });
  const anteriores = (L.idx.movsPorConta().get(conta.id) || []).filter(m => conta.dataSaldoInicial && m.data < conta.dataSaldoInicial).length;
  ctx.el.innerHTML = `${pageHead('Extrato das contas', 'Movimentações efetivas com saldo dia a dia. Pagamentos registrados aparecem aqui; a conciliação confirma cada um contra o extrato do banco/Asaas.', `${exportBar()}${can('lancamento.criar') ? `<button class="btn" data-act="transf">${icon('transfer', 16)} Transferência</button>` : ''}${can('lancamento.estornar') ? `<button class="btn" data-act="ajuste">${icon('scale', 16)} Ajuste</button>` : ''}<a class="btn" href="#/importar-extratos">${icon('upload', 16)} Importar extrato</a><a class="btn primary" href="#/conciliacao?conta=${conta.id}">${icon('link', 16)} Conciliar</a>`)}
    <div class="filters"><select class="select" id="fc">${options(contas.map(c => ({ value: c.id, label: `${c.nome} (${tipoContaLabel(c.tipo)})` })), conta.id)}</select><span class="muted small">${esc(periodLabel(inicio, fim))}</span></div>
    ${anteriores ? notice('warn', `${anteriores} movimento(s) desta conta têm data anterior ao saldo inicial (${fmtDate(conta.dataSaldoInicial)}) e não são somados ao saldo. Revise a data do saldo inicial em Cadastros › Contas.`) : ''}
    <div class="stat-mini" style="margin:14px 0">
      <div class="sm"><div class="l">Saldo anterior (${fmtDate(addDays(inicio, -1))})</div><div class="v">${fmt(saldoAnterior)}</div></div>
      <div class="sm pos"><div class="l">Entradas</div><div class="v">${fmt(sum(rows.filter(r => r.valor > 0).map(r => r.valor)))}</div></div>
      <div class="sm neg"><div class="l">Saídas</div><div class="v">${fmt(sum(rows.filter(r => r.valor < 0).map(r => r.valor)))}</div></div>
      <div class="sm"><div class="l">Saldo final do período</div><div class="v">${fmt(s)}</div></div>
      <div class="sm info"><div class="l">Saldo confirmado hoje</div><div class="v">${fmt(L.saldoConta(conta.id, hoje))}</div></div>
      <div class="sm warn"><div class="l">Não conciliados no período</div><div class="v">${rows.filter(r => !r.conciliacaoId && r.tipo !== 'estorno' && !r.estornadoPorId).length}</div></div>
    </div>
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 100, sortKey: null, onRowClick: (m) => detalheMovimento(m.id), compact: true,
    columns: [
      { key: 'data', label: 'Data', render: r => fmtDate(r.data), nosort: true },
      { key: 'descricao', label: 'Descrição', nosort: true, render: r => `<div class="desc-cell"><div class="d1">${r.tipo === 'transferencia' ? icon('transfer', 13) + ' ' : r.tipo === 'estorno' ? icon('undo', 13) + ' ' : ''}${esc(r.descricao || '')}</div><div class="d2">${r.tipo === 'transferencia' ? `${r.valor < 0 ? 'para' : 'de'} ${esc(nomeConta(r.contraContaId))}` : esc(nomePessoa(r.pessoaId) || (r.rateio?.[0] ? L.nomeCategoria(r.rateio[0].categoriaId, false) : r.tipo === 'ajuste' ? 'Ajuste justificado' : ''))}</div></div>` },
      { key: 'valor', label: 'Valor', num: true, nosort: true, render: r => money(r.valor) },
      { key: 'saldoApos', label: 'Saldo', num: true, nosort: true, render: r => `<span class="num">${fmt(r.saldoApos)}</span>` },
      { key: 'conc', label: 'Conciliação', nosort: true, render: r => r.tipo === 'estorno' ? statusBadge('estornado', 'Estorno') : r.estornadoPorId ? statusBadge('estornado') : r.conciliacaoId ? statusBadge('conciliado') : statusBadge('nao_conciliado') },
    ],
    empty: emptyState({ title: 'Nenhuma movimentação no período', text: 'Mude o período no topo ou registre pagamentos/recebimentos.' }),
  });
  tbl.setRows(rows);
  ctx.el.querySelector('#fc').onchange = (e) => { location.hash = `#/extrato?conta=${e.target.value}`; };
  ctx.el.querySelector('[data-act="transf"]')?.addEventListener('click', () => formTransferencia());
  ctx.el.querySelector('[data-act="ajuste"]')?.addEventListener('click', () => formAjuste());
  bindExport(ctx.el, () => ({ titulo: `Extrato — ${conta.nome}`, cols: [{ label: 'Data', type: 'date', value: r => r.data }, { label: 'Descrição', value: r => r.descricao }, { label: 'Tipo', value: r => r.tipo }, { label: 'Valor', type: 'money', value: r => r.valor }, { label: 'Saldo', type: 'money', value: r => r.saldoApos }, { label: 'Conciliado', value: r => r.conciliacaoId ? 'Sim' : 'Não' }], rows }));
}

// ================== TRANSFERÊNCIAS ==================
export async function transferencias(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const { inicio, fim } = app.periodo;
  const rows = L.linhasLancamentos().filter(r => r.kind === 'transferencia' && r.data >= inicio && r.data <= fim);
  ctx.el.innerHTML = `${pageHead('Transferências entre contas', 'Movimentações internas: nunca geram receita ou despesa. Exemplo: transferir R$ 1.997,00 do Asaas para o banco não aumenta o faturamento.', `${can('lancamento.criar') ? `<button class="btn primary" data-act="nova">${icon('plus', 16)} Nova transferência</button>` : ''}`)}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">Transferências no período</div><div class="v">${rows.length}</div></div><div class="sm info"><div class="l">Volume transferido</div><div class="v">${fmt(sum(rows.map(r => r.valor)))}</div></div><div class="sm"><div class="l">Impacto em receitas/despesas</div><div class="v">${fmt(0)}</div></div></div>
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'data', sortDir: -1, onRowClick: (r) => detalheTransferencia(r.id),
    columns: [{ key: 'data', label: 'Data', render: r => fmtDate(r.data) }, { key: 'conta', label: 'Origem → destino' }, { key: 'descricao', label: 'Descrição' }, { key: 'valor', label: 'Valor', num: true, render: r => `<span class="num">${fmt(r.valor)}</span>` }, { key: 'status', label: 'Situação', render: r => statusBadge(r.status === 'quitado' ? 'nao_conciliado' : r.status) }],
    empty: emptyState({ ico: 'transfer', title: 'Nenhuma transferência no período' }),
  });
  tbl.setRows(rows);
  ctx.el.querySelector('[data-act="nova"]')?.addEventListener('click', () => formTransferencia());
}

// ================== CARTÕES DE CRÉDITO ==================
/** Mês da fatura (AAAA-MM) em que cai uma compra, dado o dia de fechamento. */
export function mesFatura(data, diaFechamento) {
  const d = +data.slice(8, 10);
  return d > (diaFechamento || 31) ? ym(addMonths(data.slice(0, 7) + '-01', 1)) : ym(data);
}
export async function cartoes(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const cards = db.all('contas').filter(c => c.tipo === 'cartao' && c.ativa !== false);
  const head = pageHead('Cartões de crédito', 'Compras entram como despesa na data da compra, lançadas na conta do cartão. O pagamento da fatura é uma transferência banco → cartão — assim a despesa nunca é contada duas vezes.', `${can('conta.editar') ? `<a class="btn" href="#/cad-contas">${icon('plus', 16)} Cadastrar cartão</a>` : ''}`);
  if (!cards.length) { ctx.el.innerHTML = head + emptyState({ ico: 'card', title: 'Nenhum cartão cadastrado', text: 'Cadastre o cartão empresarial em Cadastros › Contas bancárias, com o tipo “Cartão de crédito”, limite e dias de fechamento e vencimento.' }); return; }
  const card = cards.find(c => c.id === ctx.params.conta) || cards[0];
  const movs = (L.idx.movsPorConta().get(card.id) || []).filter(m => !m.estornadoPorId && m.tipo !== 'estorno');
  const compras = movs.filter(m => m.valor < 0);
  const pagamentos = movs.filter(m => m.valor > 0);
  const faturas = new Map();
  for (const m of compras) { const k = mesFatura(m.data, card.diaFechamento); const f = faturas.get(k) || { mes: k, compras: [], total: 0 }; f.compras.push(m); f.total += -m.valor; faturas.set(k, f); }
  const saldo = L.saldoConta(card.id, '9999-12-31');
  const utilizado = Math.max(0, -saldo);
  const lista = [...faturas.values()].sort((a, b) => b.mes.localeCompare(a.mes));
  const pagoTotal = sum(pagamentos.map(p => p.valor));
  let acumuladoPago = pagoTotal;
  const faturasOrd = [...lista].sort((a, b) => a.mes.localeCompare(b.mes)).map(f => { const pago = Math.min(f.total, acumuladoPago); acumuladoPago -= pago; return { ...f, pago, vencimento: `${ym(addMonths(f.mes + '-01', card.diaVencimento && card.diaVencimento <= (card.diaFechamento || 0) ? 1 : 0))}-${String(Math.min(card.diaVencimento || 10, 28)).padStart(2, '0')}` }; }).reverse();
  ctx.el.innerHTML = `${head}
    <div class="filters"><select class="select" id="fc">${options(cards.map(c => ({ value: c.id, label: c.nome })), card.id)}</select>${can('lancamento.criar') ? `<button class="btn primary" data-act="compra">${icon('plus', 16)} Nova compra</button><button class="btn" data-act="pagar">${icon('transfer', 16)} Pagar fatura</button>` : ''}</div>
    <div class="stat-mini" style="margin-bottom:14px">
      <div class="sm"><div class="l">Limite</div><div class="v">${card.limite ? fmt(card.limite) : '—'}</div></div>
      <div class="sm neg"><div class="l">Utilizado (em aberto)</div><div class="v">${fmt(utilizado)}</div></div>
      <div class="sm pos"><div class="l">Disponível</div><div class="v">${card.limite ? fmt(card.limite - utilizado) : '—'}</div></div>
      <div class="sm"><div class="l">Fechamento / vencimento</div><div class="v">dia ${card.diaFechamento || '—'} / ${card.diaVencimento || '—'}</div></div>
    </div>
    ${card.limite ? `<div class="progress lg ${utilizado / card.limite > 0.85 ? 'neg' : utilizado / card.limite > 0.6 ? 'warn' : 'pos'}" style="margin-bottom:16px"><span style="width:${Math.min(100, (utilizado / card.limite) * 100)}%"></span></div>` : ''}
    <div class="grid g2">
      <div class="card"><div class="card-head"><h3>Faturas</h3></div><div class="card-body flush"><div class="table-wrap"><table class="t compact"><thead><tr><th>Fatura</th><th>Vencimento</th><th class="num">Total</th><th class="num">Pago</th><th>Situação</th></tr></thead><tbody>
        ${faturasOrd.map(f => `<tr class="clickable" data-fat="${f.mes}"><td>${ymLabel(f.mes)}</td><td>${fmtDate(f.vencimento)}</td><td class="num">${fmt(f.total)}</td><td class="num">${fmt(f.pago)}</td><td>${f.pago >= f.total ? statusBadge('pago') : f.vencimento < today() ? statusBadge('vencido') : f.pago ? statusBadge('parcial') : statusBadge('pendente')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Nenhuma compra registrada.</td></tr>'}
      </tbody></table></div></div></div>
      <div class="card"><div class="card-head"><h3 id="fat-t">Compras da fatura</h3></div><div class="card-body flush" id="fat"></div></div>
    </div>`;
  const mostrar = (mes) => {
    const f = faturas.get(mes);
    ctx.el.querySelector('#fat-t').textContent = `Compras — fatura de ${ymLabel(mes)}`;
    ctx.el.querySelector('#fat').innerHTML = f ? `<ul class="list" style="padding:0 16px">${f.compras.sort((a, b) => a.data < b.data ? -1 : 1).map(m => `<li data-id="${m.tituloId || ''}" style="cursor:pointer"><span class="small muted">${fmtDateShort(m.data)}</span><div class="grow"><div class="t1">${esc(m.descricao)}</div><div class="t2">${esc(m.rateio?.[0] ? L.nomeCategoria(m.rateio[0].categoriaId, false) : '')}</div></div><b class="num neg">${fmt(m.valor)}</b></li>`).join('')}</ul>` : '<p class="muted" style="padding:16px">Sem compras.</p>';
    ctx.el.querySelectorAll('#fat [data-id]').forEach(li => li.onclick = () => { if (li.dataset.id) abrirDetalhe(li.dataset.id); });
  };
  if (faturasOrd.length) mostrar(faturasOrd.find(f => f.pago < f.total)?.mes || faturasOrd[0].mes);
  ctx.el.querySelectorAll('[data-fat]').forEach(tr => tr.onclick = () => mostrar(tr.dataset.fat));
  ctx.el.querySelector('#fc').onchange = (e) => { location.hash = `#/cartoes?conta=${e.target.value}`; };
  ctx.el.querySelector('[data-act="compra"]')?.addEventListener('click', () => compraCartao(card));
  ctx.el.querySelector('[data-act="pagar"]')?.addEventListener('click', () => {
    const aberta = faturasOrd.find(f => f.pago < f.total);
    modal({
      title: 'Pagar fatura do cartão', size: 'sm',
      body: `<div class="form-grid">${notice('info', 'O pagamento da fatura é registrado como transferência do banco para o cartão (sem nova despesa).')}${field('Pagar com a conta', `<select class="select" id="pg-c">${contasOptions(card.contaPagamentoId || '', { empty: 'Selecione…', tipos: ['corrente', 'pagamento', 'asaas', 'caixa', 'investimento'] })}</select>`, { req: true })}${field('Valor', moneyInput('pg-v', aberta ? aberta.total - aberta.pago : utilizado), { req: true, cls: 'c6' })}${field('Data', `<input type="date" class="input" id="pg-d" value="${today()}">`, { req: true, cls: 'c6' })}</div>`,
      onMount: (api) => bindMoney(api.body),
      footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Registrar pagamento', cls: 'primary', onClick: async (api) => { await L.criarTransferencia({ origemId: api.body.querySelector('#pg-c').value, destinoId: card.id, valor: readMoney(api.body.querySelector('#pg-v')), data: api.body.querySelector('#pg-d').value, descricao: `Pagamento da fatura — ${card.nome}` }); toast('Pagamento da fatura registrado.', 'ok'); } }],
    });
  });
}
function compraCartao(card) {
  modal({
    title: `Nova compra — ${card.nome}`, size: '',
    body: `<div class="form-grid">
      ${field('Descrição', '<input class="input" id="cc-d">', { req: true, cls: 'c8' })}
      ${field('Valor total', moneyInput('cc-v', null), { req: true, cls: 'c4' })}
      ${field('Categoria', `<select class="select" id="cc-c">${categoriasOptions('despesa', '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Data da compra', `<input type="date" class="input" id="cc-dt" value="${today()}">`, { req: true, cls: 'c3' })}
      ${field('Parcelas', '<input type="number" class="input" id="cc-n" min="1" max="24" value="1">', { cls: 'c3' })}
      <div class="field"><div class="hint">Cada parcela é lançada na fatura do mês correspondente. A despesa entra na data de cada parcela (regime de caixa do cartão).</div></div></div>`,
    onMount: (api) => bindMoney(api.body),
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Registrar compra', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const valor = readMoney(b.querySelector('#cc-v')), n = Math.max(1, Math.min(24, +b.querySelector('#cc-n').value || 1)), data = b.querySelector('#cc-dt').value, desc = b.querySelector('#cc-d').value.trim(), cat = b.querySelector('#cc-c').value;
      if (!valor || !desc || !cat || !isValidISO(data)) { toast('Preencha descrição, valor, categoria e data.', 'warn'); return false; }
      const partes = allocate(valor, Array(n).fill(1));
      const parcId = uid('par');
      const ops = [];
      if (n > 1) ops.push({ type: 'put', store: 'parcelamentos', value: { id: parcId, empresaId: card.empresaId, descricao: desc, natureza: 'pagar', valorTotal: valor, n, primeiroVencimento: data, intervaloMeses: 1, criadoEm: nowISO(), cartaoId: card.id } });
      for (let i = 0; i < n; i++) {
        const d = addMonths(data, i);
        const t = L.novoTitulo({ natureza: 'pagar', descricao: n > 1 ? `${desc} (${i + 1}/${n})` : desc, valor: partes[i], vencimento: d, competencia: d, categoriaId: cat, contaPrevistaId: card.id, parcelamentoId: n > 1 ? parcId : null, parcela: n > 1 ? i + 1 : null, totalParcelas: n > 1 ? n : null, origem: 'cartao' });
        t.status = 'pendente';
        ops.push({ type: 'put', store: 'titulos', value: t });
        ops.push({ type: 'put', store: 'movimentos', value: L.novaBaixa(t, { data: d, contaId: card.id, valorPago: partes[i], saldoAtual: partes[i], origem: 'cartao' }) });
      }
      await db.commit(ops, { perm: 'lancamento.criar', acao: `Compra no cartão (${n} parcela(s))` });
      toast('Compra registrada.', 'ok');
    } }],
  });
}
export { abrirFormulario, infoTip };
