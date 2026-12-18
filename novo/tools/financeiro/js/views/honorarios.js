// Clientes, contratos, honorários (avulsos, êxito, sucumbenciais, reembolsos), parcelamentos,
// inadimplência, repasses e resultados por cliente.

import * as db from '../lib/db.js';
import { esc, norm, fmtDoc, maskDoc } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, fmtPct, pct, applyPct, allocate } from '../lib/money.js';
import { today, fmtDate, ym, ymLabel, ymStart, ymEnd, ymAdd, monthsBetween, addDays, periodLabel } from '../lib/dates.js';
import { toast, toastErr, modal, drawer, confirmDialog, field, options, moneyInput, bindMoney, readMoney, DataTable, statusBadge, emptyState, notice, infoTip, combobox } from '../lib/ui.js';
import { barChart, lineChart, hbar } from '../lib/charts.js';
import { can, usuarioAtual } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { TIPOS_CONTRATO, INDICES, salvarContrato, resumoCliente, vigenteNoMes, salvarPessoa } from '../domain/cadastros.js';
import { TIPOS_REPASSE, ESCOPOS_REPASSE, salvarRegraRepasse, apurarRepasses, aprovarRepasses, pagarRepasses } from '../domain/gestao.js';
import { catByCodigo } from '../domain/seed.js';
import { app, pageHead, money, contasOptions, categoriasOptions, centrosOptions, profissionaisOptions, projetosOptions, nomePessoa, nomeConta, nomeCentro, pessoasItems, exportBar, bindExport, kpiCard } from './common.js';
import { abrirDetalhe, abrirFormulario } from './lancamentos.js';
import { editarPessoa } from './cadastros.js';

// ======================= CLIENTES =======================
export async function clientes(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  if (ctx.params.id) return painelCliente(ctx, ctx.params.id);
  const lista = db.all('pessoas').filter(p => (p.papeis || []).includes('cliente'));
  const hoje = today();
  const { inicio, fim } = app.periodo;
  const tits = db.all('titulos').filter(t => t.natureza === 'receber' && t.status !== 'cancelado');
  const ent = R.entradasCaixa({ inicio, fim }).filter(e => e.tipo === 'receita');
  const porCli = new Map();
  for (const p of lista) porCli.set(p.id, { recebido: 0, aberto: 0, vencido: 0, contratos: 0 });
  for (const e of ent) { const x = porCli.get(e.pessoaId); if (x) x.recebido += e.valor; }
  for (const t of tits) { const x = porCli.get(t.pessoaId); if (!x) continue; const i = L.infoTitulo(t, hoje); if (i.aberto) { x.aberto += i.saldo; if (i.vencido) x.vencido += i.saldo; } }
  for (const c of db.all('contratos').filter(c => c.situacao === 'ativo')) { const x = porCli.get(c.clienteId); if (x) x.contratos++; }
  const rows = lista.map(p => ({ ...p, ...porCli.get(p.id) }));
  ctx.el.innerHTML = `${pageHead('Clientes', `Visão financeira de cada cliente. Recebido no período: ${esc(periodLabel(inicio, fim))}.`, `${exportBar()}${can('cadastro.editar') ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo cliente</button>` : ''}`)}
    <div class="filters"><input class="input search" id="fq" placeholder="Nome, CPF/CNPJ, código…"><select class="select" id="fs">${options([{ value: '', label: 'Todos' }, { value: 'contrato', label: 'Com contrato ativo' }, { value: 'inad', label: 'Com valores vencidos' }, { value: 'inativo', label: 'Inativos' }], '')}</select></div>
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'nome', onRowClick: (p) => { location.hash = `#/clientes?id=${p.id}`; },
    columns: [
      { key: 'nome', label: 'Cliente', render: p => `<div class="desc-cell"><div class="d1">${esc(p.nome)}</div><div class="d2">${esc(p.tipoCliente || p.tipoPessoa || '')}${p.documento ? ' · ' + esc(maskDoc(p.documento)) : ''}${p.centroId ? ' · ' + esc(nomeCentro(p.centroId)) : ''}</div></div>` },
      { key: 'contratos', label: 'Contratos', num: true },
      { key: 'recebido', label: 'Recebido no período', num: true, render: p => money(p.recebido) },
      { key: 'aberto', label: 'A receber', num: true, render: p => `<span class="num">${fmt(p.aberto)}</span>` },
      { key: 'vencido', label: 'Vencido', num: true, render: p => p.vencido ? `<span class="num neg">${fmt(p.vencido)}</span>` : '<span class="subtle">—</span>' },
      { key: 'situacao', label: 'Situação', render: p => statusBadge(p.situacao === 'inativo' ? 'encerrado' : 'ativo', p.situacao === 'inativo' ? 'Inativo' : 'Ativo') },
    ],
    empty: emptyState({ ico: 'users', title: 'Nenhum cliente cadastrado', text: 'Clientes são criados automaticamente ao importar cobranças do Asaas, ou manualmente.', action: '<a class="btn primary" href="#/importar-asaas">Importar do Asaas</a>' }),
  });
  const f = { q: '', s: '' };
  const filtrar = () => {
    let r = rows;
    if (f.q) { const n = norm(f.q); r = r.filter(p => norm(`${p.nome} ${p.documento} ${p.codigo}`).includes(n)); }
    if (f.s === 'contrato') r = r.filter(p => p.contratos > 0);
    if (f.s === 'inad') r = r.filter(p => p.vencido > 0);
    if (f.s === 'inativo') r = r.filter(p => p.situacao === 'inativo');
    tbl.setRows(r); ctx.rows = r;
  };
  ctx.el.querySelector('#fq').oninput = (e) => { f.q = e.target.value; filtrar(); };
  ctx.el.querySelector('#fs').onchange = (e) => { f.s = e.target.value; filtrar(); };
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => editarPessoa(null, 'cliente'));
  bindExport(ctx.el, () => ({ titulo: 'Clientes', cols: [{ label: 'Cliente', value: p => p.nome }, { label: 'CPF/CNPJ', value: p => fmtDoc(p.documento) }, { label: 'Contratos ativos', value: p => p.contratos }, { label: 'Recebido no período', type: 'money', value: p => p.recebido }, { label: 'A receber', type: 'money', value: p => p.aberto }, { label: 'Vencido', type: 'money', value: p => p.vencido }], rows: ctx.rows || [] }));
  filtrar();
}

function painelCliente(ctx, id) {
  const p = db.get('pessoas', id);
  if (!p) { ctx.el.innerHTML = emptyState({ title: 'Cliente não encontrado' }); return; }
  const { inicio, fim } = app.periodo;
  const r = resumoCliente(id);
  const rp = resumoCliente(id, { inicio, fim });
  const meses = R.ultimosMeses(12, fim);
  const ent = R.entradasCaixa({ inicio: ymStart(meses[0]), fim: ymEnd(meses[meses.length - 1]), filtros: { pessoaId: id } });
  const serie = meses.map(m => R.totais(ent.filter(e => ym(e.data) === m)).receitasResultado);
  const hoje = today();
  const tits = r.titulos.map(t => ({ t, i: L.infoTitulo(t, hoje) })).sort((a, b) => b.t.vencimento.localeCompare(a.t.vencimento));
  const custosDiretos = rp.despesasDiretas + rp.repasses;
  const temCusto = custosDiretos > 0;
  ctx.el.innerHTML = `${pageHead(p.nome, `${esc(p.tipoCliente || p.tipoPessoa || 'Cliente')}${p.documento ? ' · ' + esc(fmtDoc(p.documento)) : ''}${p.centroId ? ' · ' + esc(nomeCentro(p.centroId)) : ''}`, `<a class="btn ghost" href="#/clientes">${icon('chevL', 16)} Clientes</a>${can('cadastro.editar') ? `<button class="btn" data-a="editar">${icon('edit', 16)} Editar cadastro</button>` : ''}${can('contrato.editar') ? `<button class="btn" data-a="contrato">${icon('briefcase', 16)} Novo contrato</button>` : ''}${can('lancamento.criar') ? `<button class="btn primary" data-a="receita">${icon('plus', 16)} Nova receita</button>` : ''}`)}
    <div class="kpis" style="margin-bottom:16px">
      ${kpiCard({ label: 'Total contratado (ativos)', valor: r.contratado, sub: `${r.contratos.filter(c => c.situacao === 'ativo').length} contrato(s)`, tip: 'Assessorias: valor mensal. Demais: valor total do contrato, quando informado.' })}
      ${kpiCard({ label: 'Faturado no período', valor: rp.faturado, tip: 'Contas a receber com competência no período (sem cancelados).' })}
      ${kpiCard({ label: 'Recebido no período', valor: rp.recebido, cor: 'var(--pos)' })}
      ${kpiCard({ label: 'A receber', valor: r.aReceber, sub: r.vencido ? `<span class="neg">${fmt(r.vencido)} vencido</span>` : 'sem atraso', cor: 'var(--warn)' })}
      ${kpiCard({ label: 'Reembolsos no período', valor: rp.reembolsos, tip: 'Reembolsos de despesas recebidos (fora do resultado).' })}
      ${kpiCard({ label: 'Resultado direto estimado', valor: rp.recebido - custosDiretos, sub: temCusto ? `custos diretos ${fmt(custosDiretos)}` : 'sem custos diretos registrados', tip: 'Recebido − despesas diretas vinculadas ao cliente − repasses. Custos indiretos (estrutura) não estão incluídos; veja Rentabilidade para o rateio.' })}
    </div>
    ${!temCusto ? notice('info', 'Nenhuma despesa direta ou repasse vinculado a este cliente: o resultado acima não representa margem — faltam informações de custo.') : ''}
    <div class="grid g2" style="margin-top:16px">
      <div class="card"><div class="card-head"><h3>Recebimentos — últimos 12 meses</h3></div><div class="card-body"><div id="ch"></div></div></div>
      <div class="card"><div class="card-head"><h3>Contratos</h3></div><div class="card-body flush">${r.contratos.length ? `<ul class="list" style="padding:0 16px">${r.contratos.map(c => `<li data-c="${c.id}" style="cursor:pointer"><span>${icon('briefcase', 16)}</span><div class="grow"><div class="t1">${esc(c.descricao || TIPOS_CONTRATO[c.tipo])}</div><div class="t2">${esc(TIPOS_CONTRATO[c.tipo])} · desde ${fmtDate(c.inicio)}${c.fim ? ` até ${fmtDate(c.fim)}` : ''}</div></div><div style="text-align:right">${c.tipo === 'assessoria_mensal' ? `<b class="num">${fmt(c.valorMensal)}</b><div class="small muted">por mês</div>` : c.tipo === 'exito' ? `<b class="num">${fmt(c.valorEstimado)}</b><div class="small muted">êxito estimado</div>` : ''}<div>${statusBadge(c.situacao)}</div></div></li>`).join('')}</ul>` : '<p class="muted" style="padding:16px">Sem contratos.</p>'}</div></div>
    </div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h3>Lançamentos do cliente</h3></div><div id="tb"></div></div>`;
  barChart(ctx.el.querySelector('#ch'), { labels: meses.map(m => ymLabel(m, true)), series: [{ name: 'Recebido', values: serie, color: 'var(--s1)' }], height: 200 });
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 25, idKey: 'id', onRowClick: (x) => abrirDetalhe(x.id), compact: true, sortKey: 'venc', sortDir: -1,
    columns: [{ key: 'venc', label: 'Vencimento', render: x => fmtDate(x.t.vencimento), sort: x => x.t.vencimento }, { key: 'desc', label: 'Descrição', render: x => esc(x.t.descricao) }, { key: 'valor', label: 'Valor', num: true, render: x => money(x.t.natureza === 'receber' ? x.t.valor : -x.t.valor), sort: x => x.t.valor }, { key: 'saldo', label: 'Em aberto', num: true, render: x => x.i.saldo ? fmt(x.i.saldo) : '', sort: x => x.i.saldo }, { key: 'st', label: 'Situação', render: x => statusBadge(x.i.status, L.rotuloStatus(x.t, x.i)) }],
  });
  tbl.setRows(tits.map(x => ({ ...x, id: x.t.id })));
  ctx.el.querySelector('[data-a="editar"]')?.addEventListener('click', () => editarPessoa(p));
  ctx.el.querySelector('[data-a="contrato"]')?.addEventListener('click', () => formContrato({ clienteId: id }));
  ctx.el.querySelector('[data-a="receita"]')?.addEventListener('click', () => abrirFormulario({ tipo: 'receita', preset: { pessoaId: id, centroId: p.centroId } }));
  ctx.el.querySelectorAll('[data-c]').forEach(li => li.onclick = () => formContrato(db.get('contratos', li.dataset.c)));
}

// ======================= CONTRATOS =======================
export async function contratos(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const mes = ym(app.periodo.fim);
  const m = R.mrr(mes);
  const lista = db.all('contratos');
  const meses = R.ultimosMeses(12, app.periodo.fim);
  const mrrs = meses.map(x => R.mrr(x));
  ctx.el.innerHTML = `${pageHead('Contratos de assessoria e honorários', 'A receita recorrente contratada é exibida separada do valor efetivamente recebido.', `${exportBar()}${can('contrato.editar') ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo contrato</button>` : ''}`)}
    <div class="kpis" style="margin-bottom:16px">
      ${kpiCard({ label: `Receita recorrente contratada (${ymLabel(mes, true)})`, valor: m.contratada, sub: `${m.ativos} contrato(s) vigente(s)`, tip: 'Soma das mensalidades dos contratos de assessoria vigentes no mês. Não é valor recebido.' })}
      ${kpiCard({ label: 'Recebido de assessorias no mês', valor: m.recebida, sub: `${fmtPct(pct(m.recebida, m.contratada))} da contratada`, cor: 'var(--pos)' })}
      ${kpiCard({ label: 'Ticket médio por contrato', valor: m.ticketMedio || 0 })}
      <div class="card kpi"><div class="k-label">Movimentação no mês</div><div class="k-value" style="font-size:18px">${m.novos} novo(s) · ${m.cancelados} encerrado(s)</div><div class="k-foot">${lista.filter(c => c.situacao === 'ativo').length} ativos · ${lista.filter(c => c.situacao === 'encerrado').length} encerrados</div></div>
    </div>
    <div class="card" style="margin-bottom:16px"><div class="card-head"><h3>Evolução da receita recorrente</h3></div><div class="card-body"><div class="legend-inline"><span><i style="background:var(--s1)"></i>Contratada</span><span><i style="background:var(--s3)"></i>Recebida</span></div><div id="ch"></div></div></div>
    <div class="filters"><input class="input search" id="fq" placeholder="Cliente, descrição, processo…"><select class="select" id="ft">${options([{ value: '', label: 'Todos os tipos' }, ...Object.entries(TIPOS_CONTRATO).map(([k, v]) => ({ value: k, label: v }))], ctx.params.tipo || '')}</select><select class="select" id="fs">${options([{ value: '', label: 'Todas as situações' }, { value: 'ativo', label: 'Ativos' }, { value: 'suspenso', label: 'Suspensos' }, { value: 'encerrado', label: 'Encerrados' }], 'ativo')}</select></div>
    <div class="card"><div id="tb"></div></div>`;
  lineChart(ctx.el.querySelector('#ch'), { labels: meses.map(x => ymLabel(x, true)), series: [{ name: 'Contratada', values: mrrs.map(x => x.contratada), color: 'var(--s1)' }, { name: 'Recebida', values: mrrs.map(x => x.recebida), color: 'var(--s3)' }], height: 200 });
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'cliente', onRowClick: (c) => formContrato(c),
    columns: [
      { key: 'cliente', label: 'Cliente', render: c => `<div class="desc-cell"><div class="d1">${esc(nomePessoa(c.clienteId))}</div><div class="d2">${esc(c.descricao || '')}</div></div>`, sort: c => nomePessoa(c.clienteId) },
      { key: 'tipo', label: 'Tipo', render: c => esc(TIPOS_CONTRATO[c.tipo]) },
      { key: 'valor', label: 'Valor', num: true, render: c => c.tipo === 'assessoria_mensal' ? `${fmt(c.valorMensal)}<div class="small muted">mensal</div>` : c.tipo === 'exito' ? `${fmt(c.valorEstimado)}<div class="small muted">êxito estimado</div>` : fmt(c.valorTotal), sort: c => c.valorMensal || c.valorEstimado || c.valorTotal },
      { key: 'inicio', label: 'Vigência', render: c => `${fmtDate(c.inicio)}${c.fim ? ` – ${fmtDate(c.fim)}` : ''}` },
      { key: 'reajuste', label: 'Reajuste', render: c => c.indiceReajuste && c.indiceReajuste !== 'nenhum' ? `${esc(INDICES[c.indiceReajuste])}${c.proximoReajuste ? `<div class="small muted">próximo ${fmtDate(c.proximoReajuste)}</div>` : ''}` : '<span class="subtle">—</span>' },
      { key: 'situacao', label: 'Situação', render: c => statusBadge(c.situacao) },
    ],
    empty: emptyState({ ico: 'briefcase', title: 'Nenhum contrato', text: 'Cadastre os contratos de assessoria para acompanhar a receita recorrente contratada e prever recebimentos.' }),
  });
  const f = { q: '', t: ctx.params.tipo || '', s: 'ativo' };
  const filtrar = () => {
    let r = lista.filter(c => (!f.t || c.tipo === f.t) && (!f.s || c.situacao === f.s));
    if (f.q) { const n = norm(f.q); r = r.filter(c => norm(`${nomePessoa(c.clienteId)} ${c.descricao} ${c.processo || ''}`).includes(n)); }
    tbl.setRows(r); ctx.rows = r;
  };
  ctx.el.querySelector('#fq').oninput = (e) => { f.q = e.target.value; filtrar(); };
  ctx.el.querySelector('#ft').onchange = (e) => { f.t = e.target.value; filtrar(); };
  ctx.el.querySelector('#fs').onchange = (e) => { f.s = e.target.value; filtrar(); };
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => formContrato({}));
  bindExport(ctx.el, () => ({ titulo: 'Contratos', cols: [{ label: 'Cliente', value: c => nomePessoa(c.clienteId) }, { label: 'Tipo', value: c => TIPOS_CONTRATO[c.tipo] }, { label: 'Descrição', value: c => c.descricao }, { label: 'Valor mensal', type: 'money', value: c => c.valorMensal }, { label: 'Valor total/estimado', type: 'money', value: c => c.valorTotal || c.valorEstimado }, { label: 'Início', type: 'date', value: c => c.inicio }, { label: 'Fim', type: 'date', value: c => c.fim }, { label: 'Dia venc.', value: c => c.diaVencimento }, { label: 'Índice', value: c => INDICES[c.indiceReajuste] }, { label: 'Situação', value: c => c.situacao }], rows: ctx.rows || [] }));
  filtrar();
  if (ctx.params.id) { const c = db.get('contratos', ctx.params.id); if (c) formContrato(c); app.replaceHash('#/contratos'); }
}

export function formContrato(c = {}) {
  if (!can('contrato.editar')) { toast('Sem permissão para editar contratos.', 'err'); return; }
  const novo = !c.id;
  let tipo = c.tipo || 'assessoria_mensal';
  const m = modal({
    title: novo ? 'Novo contrato' : 'Contrato', size: 'lg',
    body: `<div class="form-grid">
      <div class="field c6"><label>Cliente <span class="req">*</span></label><div id="ct-cli"></div></div>
      ${field('Tipo', `<select class="select" id="ct-tipo">${options(Object.entries(TIPOS_CONTRATO).map(([k, v]) => ({ value: k, label: v })), tipo)}</select>`, { req: true, cls: 'c6' })}
      ${field('Descrição', `<input class="input" id="ct-desc" value="${esc(c.descricao || '')}" placeholder="Ex.: Assessoria condominial — síndico e assembleias">`, { cls: 'c8' })}
      ${field('Situação', `<select class="select" id="ct-sit">${options([{ value: 'ativo', label: 'Ativo' }, { value: 'suspenso', label: 'Suspenso' }, { value: 'encerrado', label: 'Encerrado' }], c.situacao || 'ativo')}</select>`, { cls: 'c4' })}
      <div class="field" id="w-tipo"></div>
      ${field('Início', `<input type="date" class="input" id="ct-ini" value="${c.inicio || today()}">`, { req: true, cls: 'c3' })}
      ${field('Encerramento', `<input type="date" class="input" id="ct-fim" value="${c.fim || ''}">`, { cls: 'c3' })}
      ${field('Responsável interno', `<input class="input" id="ct-resp" value="${esc(c.responsavel || '')}">`, { cls: 'c3' })}
      ${field('Profissional', `<select class="select" id="ct-prof">${profissionaisOptions(c.profissionalId)}</select>`, { cls: 'c3' })}
      ${field('Centro de resultado', `<select class="select" id="ct-cen">${centrosOptions(c.centroId)}</select>`, { cls: 'c4' })}
      ${field('Categoria da receita', `<select class="select" id="ct-cat">${categoriasOptions('receita', c.categoriaId || '', { empty: 'Automática pelo tipo' })}</select>`, { cls: 'c4' })}
      ${field('Identificador no Asaas', `<input class="input" id="ct-asaas" value="${esc(c.asaasRef || '')}" placeholder="ID da assinatura/cliente">`, { cls: 'c4' })}
      ${field('Observações', `<textarea class="input" id="ct-obs" rows="2">${esc(c.obs || '')}</textarea>`)}
    </div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar contrato', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const d = {
        ...c, clienteId: cli.value, tipo: b.querySelector('#ct-tipo').value, descricao: b.querySelector('#ct-desc').value.trim(), situacao: b.querySelector('#ct-sit').value,
        inicio: b.querySelector('#ct-ini').value, fim: b.querySelector('#ct-fim').value || null, responsavel: b.querySelector('#ct-resp').value.trim(), profissionalId: b.querySelector('#ct-prof').value || null,
        centroId: b.querySelector('#ct-cen').value || null, categoriaId: b.querySelector('#ct-cat').value || null, asaasRef: b.querySelector('#ct-asaas').value.trim(), obs: b.querySelector('#ct-obs').value,
      };
      const v = (s) => b.querySelector(s);
      if (d.tipo === 'assessoria_mensal') Object.assign(d, { valorMensal: readMoney(v('#ct-vm')), diaVencimento: +v('#ct-dia').value || null, indiceReajuste: v('#ct-ind').value, periodicidadeReajuste: +v('#ct-per').value || 12, proximoReajuste: v('#ct-prox').value || null, gerarTitulos: v('#ct-gerar').checked });
      else if (d.tipo === 'exito') Object.assign(d, { baseExito: readMoney(v('#ct-base')) || 0, percentualExito: Number(String(v('#ct-pct').value).replace(',', '.')) || 0, valorEstimado: readMoney(v('#ct-est')) || applyPct(readMoney(v('#ct-base')) || 0, Number(String(v('#ct-pct').value).replace(',', '.')) || 0), eventoExito: v('#ct-ev').value.trim(), statusExito: v('#ct-sex').value, valorDevido: readMoney(v('#ct-dev')) || 0, processo: v('#ct-proc').value.trim() });
      else Object.assign(d, { valorTotal: readMoney(v('#ct-vt')) || 0, processo: v('#ct-proc')?.value.trim() || '' });
      await salvarContrato(d);
      toast('Contrato salvo.', 'ok');
    } }],
  });
  const b = m.body;
  const cli = combobox(b.querySelector('#ct-cli'), { items: () => pessoasItems('cliente'), value: c.clienteId || '', onCreate: async (nome) => { const p = await salvarPessoa({ nome, papeis: ['cliente'] }); return { id: p.id, label: p.nome }; } });
  const rTipo = () => {
    tipo = b.querySelector('#ct-tipo').value;
    const w = b.querySelector('#w-tipo');
    if (tipo === 'assessoria_mensal') w.innerHTML = `<div class="form-grid">${field('Valor mensal', moneyInput('ct-vm', c.valorMensal ?? null), { req: true, cls: 'c3' })}${field('Dia de vencimento', `<input type="number" min="1" max="31" class="input" id="ct-dia" value="${c.diaVencimento || 10}">`, { cls: 'c3' })}${field('Índice de reajuste', `<select class="select" id="ct-ind">${options(Object.entries(INDICES).map(([k, v]) => ({ value: k, label: v })), c.indiceReajuste || 'ipca')}</select>`, { cls: 'c3' })}${field('Periodicidade (meses)', `<input type="number" class="input" id="ct-per" value="${c.periodicidadeReajuste || 12}">`, { cls: 'c3' })}${field('Próximo reajuste', `<input type="date" class="input" id="ct-prox" value="${c.proximoReajuste || ''}">`, { cls: 'c4' })}<div class="field c8"><label class="switch" style="margin-top:26px"><input type="checkbox" id="ct-gerar" ${c.gerarTitulos ? 'checked' : ''} ${c.recorrenciaId ? 'disabled' : ''}> Gerar as mensalidades no sistema (cliente <b>não</b> cobrado pelo Asaas)</label><div class="hint">Se as cobranças vêm do Asaas, deixe desmarcado: elas entram pela importação e são vinculadas a este contrato, sem duplicar.</div></div></div>`;
    else if (tipo === 'exito') w.innerHTML = `<div class="form-grid">${notice('warn', 'Honorários de êxito são expectativa: não entram como receita até haver valor devido (lançamento a receber) e recebimento efetivo.')}${field('Base (valor da causa/condenação)', moneyInput('ct-base', c.baseExito ?? null), { cls: 'c4' })}${field('Percentual pactuado (%)', `<input class="input" id="ct-pct" value="${c.percentualExito || ''}" inputmode="decimal">`, { cls: 'c4' })}${field('Valor estimado', moneyInput('ct-est', c.valorEstimado ?? null), { cls: 'c4', hint: 'Em branco = base × percentual' })}${field('Evento que gera o direito', `<input class="input" id="ct-ev" value="${esc(c.eventoExito || '')}" placeholder="Ex.: trânsito em julgado e levantamento">`, { cls: 'c8' })}${field('Situação do êxito', `<select class="select" id="ct-sex">${options([{ value: 'expectativa', label: 'Expectativa' }, { value: 'devido', label: 'Devido (evento ocorreu)' }, { value: 'recebido', label: 'Recebido' }, { value: 'frustrado', label: 'Não ocorreu' }], c.statusExito || 'expectativa')}</select>`, { cls: 'c4' })}${field('Valor efetivamente devido', moneyInput('ct-dev', c.valorDevido ?? null), { cls: 'c4' })}${field('Processo', `<input class="input" id="ct-proc" value="${esc(c.processo || '')}">`, { cls: 'c8' })}</div>`;
    else w.innerHTML = `<div class="form-grid">${field('Valor total do contrato', moneyInput('ct-vt', c.valorTotal ?? null), { cls: 'c4' })}${field('Processo / referência', `<input class="input" id="ct-proc" value="${esc(c.processo || '')}">`, { cls: 'c8' })}</div>`;
    bindMoney(w);
  };
  b.querySelector('#ct-tipo').onchange = rTipo;
  rTipo();
}

// ======================= HONORÁRIOS POR CATEGORIA =======================
export async function porCategoria(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const codigos = (ctx.params.codigos || '').split(',');
  const cats = codigos.map(c => catByCodigo(c)).filter(Boolean);
  const ids = new Set(cats.flatMap(c => [c.id, ...db.all('categorias').filter(x => x.paiId === c.id).map(x => x.id)]));
  const { inicio, fim } = app.periodo;
  const hoje = today();
  const tits = db.all('titulos').filter(t => t.status !== 'cancelado' && t.rateio.some(r => ids.has(r.categoriaId)));
  const rows = tits.map(t => ({ t, i: L.infoTitulo(t, hoje), id: t.id })).filter(x => (x.t.competencia >= inicio && x.t.competencia <= fim) || (x.i.aberto && x.t.vencimento <= fim));
  const recebido = sum(R.entradasCaixa({ inicio, fim }).filter(e => ids.has(e.categoriaId)).map(e => e.tipo === 'receita' ? e.valor : -e.valor));
  const aberto = sum(rows.filter(x => x.i.aberto).map(x => (x.t.natureza === 'receber' ? 1 : -1) * x.i.saldo));
  ctx.el.innerHTML = `${pageHead(ctx.params.titulo || 'Honorários', `Categorias: ${cats.map(c => esc(c.nome)).join(', ')}. ${ctx.rota === 'reembolsos' ? 'Reembolsos e despesas reembolsáveis ficam fora do resultado operacional (não inflam receita nem despesa).' : ''}`, `${exportBar()}${can('lancamento.criar') ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo lançamento</button>` : ''}`)}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm pos"><div class="l">${ctx.rota === 'reembolsos' ? 'Saldo recebido − pago' : 'Recebido'} no período</div><div class="v">${fmt(recebido)}</div></div><div class="sm warn"><div class="l">Em aberto</div><div class="v">${fmt(aberto)}</div></div><div class="sm"><div class="l">Lançamentos</div><div class="v">${rows.length}</div></div></div>
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, onRowClick: (x) => abrirDetalhe(x.id), sortKey: 'venc', sortDir: -1,
    columns: [{ key: 'venc', label: 'Vencimento', render: x => fmtDate(x.t.vencimento), sort: x => x.t.vencimento }, { key: 'desc', label: 'Descrição', render: x => `<div class="desc-cell"><div class="d1">${esc(x.t.descricao)}</div><div class="d2">${esc(nomePessoa(x.t.pessoaId))} · ${esc(L.nomeCategoria(x.t.categoriaId, false))}</div></div>`, sort: x => x.t.descricao }, { key: 'valor', label: 'Valor', num: true, render: x => money(x.t.natureza === 'receber' ? x.t.valor : -x.t.valor), sort: x => x.t.valor }, { key: 'saldo', label: 'Em aberto', num: true, render: x => x.i.saldo ? fmt(x.i.saldo) : '', sort: x => x.i.saldo }, { key: 'st', label: 'Situação', render: x => statusBadge(x.i.status, L.rotuloStatus(x.t, x.i)) }],
    empty: emptyState({ title: 'Nenhum lançamento nestas categorias no período' }),
  });
  tbl.setRows(rows);
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => abrirFormulario({ tipo: cats[0]?.tipo === 'despesa' ? 'despesa' : 'receita', preset: { categoriaId: cats[0]?.id } }));
  bindExport(ctx.el, () => ({ titulo: ctx.params.titulo || 'Honorários', cols: [{ label: 'Vencimento', type: 'date', value: x => x.t.vencimento }, { label: 'Descrição', value: x => x.t.descricao }, { label: 'Cliente', value: x => nomePessoa(x.t.pessoaId) }, { label: 'Categoria', value: x => L.nomeCategoria(x.t.categoriaId) }, { label: 'Valor', type: 'money', value: x => x.t.valor }, { label: 'Em aberto', type: 'money', value: x => x.i.saldo }, { label: 'Situação', value: x => x.i.status }], rows }));
}

// ======================= ÊXITO =======================
export async function exito(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const lista = db.all('contratos').filter(c => c.tipo === 'exito');
  const catEx = catByCodigo('rec.exito');
  const recebidoPorContrato = new Map();
  for (const e of R.entradasCaixa({}).filter(e => e.tipo === 'receita' && e.contratoId)) recebidoPorContrato.set(e.contratoId, (recebidoPorContrato.get(e.contratoId) || 0) + e.valor);
  const rows = lista.map(c => { const recebido = recebidoPorContrato.get(c.id) || 0; const devido = c.valorDevido || 0; return { ...c, recebido, pendente: Math.max(0, devido - recebido) }; });
  const repassesPorContrato = new Map();
  for (const r of db.all('repasses').filter(r => r.contratoId && r.status !== 'cancelado')) repassesPorContrato.set(r.contratoId, (repassesPorContrato.get(r.contratoId) || 0) + r.valor);
  ctx.el.innerHTML = `${pageHead('Honorários de êxito', 'Expectativas de êxito NÃO são receita. Só entram no resultado quando há valor devido lançado e recebimento efetivo.', `${can('contrato.editar') ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo contrato de êxito</button>` : ''}`)}
    <div class="stat-mini" style="margin-bottom:14px">
      <div class="sm info"><div class="l">Expectativa (estimado, não é receita)</div><div class="v">${fmt(sum(rows.filter(r => r.statusExito === 'expectativa').map(r => r.valorEstimado)))}</div></div>
      <div class="sm warn"><div class="l">Devido (evento ocorrido)</div><div class="v">${fmt(sum(rows.filter(r => r.statusExito === 'devido').map(r => r.valorDevido)))}</div></div>
      <div class="sm pos"><div class="l">Recebido</div><div class="v">${fmt(sum(rows.map(r => r.recebido)))}</div></div>
      <div class="sm"><div class="l">Saldo pendente</div><div class="v">${fmt(sum(rows.map(r => r.pendente)))}</div></div>
    </div>
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, onRowClick: (c) => formContrato(c),
    columns: [
      { key: 'cli', label: 'Cliente / processo', render: c => `<div class="desc-cell"><div class="d1">${esc(nomePessoa(c.clienteId))}</div><div class="d2">${esc(c.processo || c.descricao || '')}</div></div>`, sort: c => nomePessoa(c.clienteId) },
      { key: 'base', label: 'Base × %', render: c => `${fmt(c.baseExito)} × ${(c.percentualExito || 0).toLocaleString('pt-BR')}%` },
      { key: 'valorEstimado', label: 'Estimado', num: true, render: c => fmt(c.valorEstimado) },
      { key: 'valorDevido', label: 'Devido', num: true, render: c => c.valorDevido ? fmt(c.valorDevido) : '—' },
      { key: 'recebido', label: 'Recebido', num: true, render: c => money(c.recebido) },
      { key: 'rep', label: 'Repasses', num: true, render: c => fmt(repassesPorContrato.get(c.id) || 0) },
      { key: 'statusExito', label: 'Situação', render: c => statusBadge(c.statusExito === 'recebido' ? 'recebido' : c.statusExito === 'devido' ? 'devido' : c.statusExito === 'frustrado' ? 'cancelado' : 'expectativa') },
      { key: 'acao', label: '', nosort: true, cls: 'actions', render: c => c.statusExito === 'devido' && can('lancamento.criar') && !db.all('titulos').some(t => t.contratoId === c.id && t.status !== 'cancelado') ? `<button class="btn sm primary" data-cobrar="${c.id}">Lançar valor devido</button>` : '' },
    ],
    empty: emptyState({ ico: 'scale', title: 'Nenhum contrato de êxito cadastrado' }),
  });
  tbl.setRows(rows);
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => formContrato({ tipo: 'exito' }));
  ctx.el.querySelectorAll('[data-cobrar]').forEach(b => b.onclick = (e) => { e.stopPropagation(); const c = db.get('contratos', b.dataset.cobrar); abrirFormulario({ tipo: 'receita', preset: { descricao: `Honorários de êxito — ${nomePessoa(c.clienteId)}`, valor: c.valorDevido || c.valorEstimado, pessoaId: c.clienteId, contratoId: c.id, categoriaId: catEx?.id, centroId: c.centroId } }); });
}

// ======================= PARCELAMENTOS =======================
export async function parcelamentos(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const hoje = today();
  const lista = db.all('parcelamentos').map(p => {
    const tits = db.all('titulos').filter(t => t.parcelamentoId === p.id).map(t => ({ t, i: L.infoTitulo(t, hoje) }));
    const pagas = tits.filter(x => !x.i.aberto && x.t.status !== 'cancelado').length;
    return { ...p, tits, pagas, pendentes: tits.filter(x => x.i.aberto).length, saldo: sum(tits.map(x => x.i.saldo)), vencidas: tits.filter(x => x.i.vencido).length };
  });
  ctx.el.innerHTML = `${pageHead('Parcelamentos', 'Acordos e compras parceladas, com parcelas pagas, pendentes e saldo devedor. Liquidação antecipada: registre o pagamento das parcelas restantes (com desconto, se houver).')}
    <div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'primeiroVencimento', sortDir: -1,
    onRowClick: (p) => detalheParcelamento(p),
    columns: [
      { key: 'descricao', label: 'Descrição', render: p => `<div class="desc-cell"><div class="d1">${esc(p.descricao)}</div><div class="d2">${p.natureza === 'receber' ? 'A receber' : 'A pagar'}${p.pessoaId ? ' · ' + esc(nomePessoa(p.pessoaId)) : ''}${p.cartaoId ? ' · cartão' : ''}</div></div>` },
      { key: 'valorTotal', label: 'Total', num: true, render: p => fmt(p.valorTotal) },
      { key: 'n', label: 'Parcelas', render: p => `${p.pagas}/${p.n} pagas${p.vencidas ? ` · <span class="neg">${p.vencidas} vencida(s)</span>` : ''}<div class="progress" style="margin-top:4px;width:120px"><span style="width:${(p.pagas / p.n) * 100}%"></span></div>` },
      { key: 'saldo', label: 'Saldo devedor', num: true, render: p => fmt(p.saldo) },
      { key: 'primeiroVencimento', label: '1º vencimento', render: p => fmtDate(p.primeiroVencimento) },
    ],
    empty: emptyState({ ico: 'split', title: 'Nenhum parcelamento', text: 'Ao criar um lançamento, escolha “Parcelado” em Mais informações.' }),
  });
  tbl.setRows(lista);
}
function detalheParcelamento(p) {
  const dw = drawer({ title: p.descricao, body: `<div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">Total</div><div class="v">${fmt(p.valorTotal)}</div></div><div class="sm pos"><div class="l">Pagas</div><div class="v">${p.pagas}/${p.n}</div></div><div class="sm warn"><div class="l">Saldo devedor</div><div class="v">${fmt(p.saldo)}</div></div></div>
    <table class="t compact"><thead><tr><th>Parcela</th><th>Vencimento</th><th class="num">Valor</th><th class="num">Em aberto</th><th>Situação</th></tr></thead><tbody>${p.tits.sort((a, b) => a.t.parcela - b.t.parcela).map(x => `<tr class="clickable" data-id="${x.t.id}"><td>${x.t.parcela}/${p.n}</td><td>${fmtDate(x.t.vencimento)}</td><td class="num">${fmt(x.t.valor)}</td><td class="num">${x.i.saldo ? fmt(x.i.saldo) : ''}</td><td>${statusBadge(x.i.status, L.rotuloStatus(x.t, x.i))}</td></tr>`).join('')}</tbody></table>` });
  dw.body.querySelectorAll('[data-id]').forEach(tr => tr.onclick = () => { dw.close(); abrirDetalhe(tr.dataset.id); });
  const abertas = p.tits.filter(x => x.i.aberto && x.i.saldo > 0 && x.t.status !== 'aguardando_aprovacao');
  if (abertas.length && can('lancamento.baixar')) {
    const b = document.createElement('button');
    b.className = 'btn primary'; b.style.marginTop = '14px';
    b.innerHTML = `${icon('check', 16)} Liquidar antecipadamente (${abertas.length} parcela(s))`;
    b.onclick = () => liquidarAntecipado(p, abertas, dw);
    dw.body.appendChild(b);
  }
}
/** Liquidação antecipada: quita as parcelas em aberto de uma vez, com desconto rateado proporcionalmente. */
function liquidarAntecipado(p, abertas, dw) {
  const saldo = sum(abertas.map(x => x.i.saldo));
  modal({
    title: 'Liquidação antecipada', size: 'sm',
    body: `<div class="form-grid"><div class="field">${notice('info', `${abertas.length} parcela(s) em aberto somam ${fmt(saldo)}. O desconto é distribuído proporcionalmente entre elas, sem perda de centavos.`)}</div>
      ${field('Data', `<input type="date" class="input" id="la-d" value="${today()}">`, { req: true, cls: 'c6' })}
      ${field('Conta', `<select class="select" id="la-c">${contasOptions(abertas[0].t.contaPrevistaId || '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Desconto concedido', moneyInput('la-ds', 0), { cls: 'c6' })}
      <div class="field c6"><label>Valor a movimentar</label><div class="input" id="la-tot" style="background:var(--surface-3);font-weight:700"></div></div></div>`,
    onMount: (api) => { bindMoney(api.body); const u = () => { api.body.querySelector('#la-tot').textContent = fmt(saldo - (readMoney(api.body.querySelector('#la-ds')) || 0)); }; api.body.querySelector('#la-ds').addEventListener('input', u); u(); },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Liquidar', cls: 'success', onClick: async (api) => {
      const data = api.body.querySelector('#la-d').value, contaId = api.body.querySelector('#la-c').value;
      const desconto = readMoney(api.body.querySelector('#la-ds')) || 0;
      if (desconto < 0 || desconto >= saldo) { toast('Desconto inválido.', 'warn'); return false; }
      const partes = allocate(desconto, abertas.map(x => x.i.saldo));
      const ops = abertas.map((x, k) => ({ type: 'put', store: 'movimentos', value: L.novaBaixa(x.t, { data, contaId, valorPago: x.i.saldo - partes[k], desconto: partes[k], saldoAtual: x.i.saldo, obs: 'Liquidação antecipada do parcelamento' }) }));
      await db.commit(ops, { perm: 'lancamento.baixar', acao: `Liquidação antecipada (${ops.length} parcelas)` });
      dw.close();
      toast('Parcelamento liquidado.', 'ok');
    } }],
  });
}

// ======================= INADIMPLÊNCIA =======================
export async function inadimplencia(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const hoje = today();
  const a = R.aging({ hoje });
  const meses = R.ultimosMeses(12, hoje);
  const hist = meses.map(m => R.inadimplenciaMes(m, hoje));
  const porCliente = new Map();
  for (const f of a.faixas.slice(1)) for (const x of f.itens) { const c = porCliente.get(x.t.pessoaId) || { id: x.t.pessoaId || '__sem', total: 0, qtd: 0, maior: 0, contratos: new Set() }; c.total += x.i.saldo; c.qtd++; c.maior = Math.max(c.maior, x.dias); if (x.t.contratoId) c.contratos.add(x.t.contratoId); porCliente.set(x.t.pessoaId, c); }
  ctx.el.innerHTML = `${pageHead('Cobranças e inadimplência', 'Valores vencidos por faixa de atraso, por cliente e por contrato.', exportBar())}
    <div class="kpis" style="margin-bottom:16px">
      ${kpiCard({ label: 'Total vencido', valor: a.totalVencido, cor: 'var(--neg)' })}
      ${kpiCard({ label: 'Total a receber (inclui a vencer)', valor: a.totalAberto })}
      <div class="card kpi"><div class="k-label">Índice de inadimplência ${infoTip('Vencido em aberto ÷ total a receber em aberto.')}</div><div class="k-value">${fmtPct(a.percentual)}</div><div class="k-foot">${a.clientesInadimplentes} cliente(s) com atraso</div></div>
    </div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><div class="card-head"><h3>Por faixa de atraso</h3></div><div class="card-body"><table class="t compact"><thead><tr><th>Faixa</th><th class="num">Clientes</th><th class="num">Títulos</th><th class="num">Valor</th><th class="num">%</th></tr></thead><tbody>${a.faixas.map(f => `<tr class="clickable" data-faixa="${f.k}"><td>${esc(f.label)}</td><td class="num">${f.clientes.size}</td><td class="num">${f.qtd}</td><td class="num">${fmt(f.total)}</td><td class="num">${fmtPct(pct(f.total, a.totalAberto))}</td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-head"><h3>Evolução — vencido por mês de vencimento</h3><div class="tools small muted">valor ainda em aberto hoje</div></div><div class="card-body"><div id="ch"></div></div></div>
    </div>
    <div class="tabs"><button class="on" data-tab="cli">Por cliente</button><button data-tab="ctr">Por contrato</button><button data-tab="tit">Títulos vencidos</button></div>
    <div class="card"><div id="tb"></div></div>`;
  barChart(ctx.el.querySelector('#ch'), { labels: meses.map(m => ymLabel(m, true)), series: [{ name: 'Vencido em aberto', values: hist.map(h => h.vencido), color: 'var(--neg)' }], height: 200, fmtTip: (v) => fmt(v) });
  const host = ctx.el.querySelector('#tb');
  const tCli = () => {
    const t = new DataTable(host, { pageSize: 50, sortKey: 'total', sortDir: -1, idKey: 'id', onRowClick: (c) => { if (c.id !== '__sem') location.hash = `#/clientes?id=${c.id}`; },
      columns: [{ key: 'nome', label: 'Cliente', render: c => esc(nomePessoa(c.id) || 'Sem cliente'), sort: c => nomePessoa(c.id) }, { key: 'qtd', label: 'Títulos vencidos', num: true }, { key: 'maior', label: 'Maior atraso (dias)', num: true }, { key: 'contr', label: 'Contratos', num: true, render: c => c.contratos.size, sort: c => c.contratos.size }, { key: 'total', label: 'Valor vencido', num: true, render: c => `<span class="num neg">${fmt(c.total)}</span>` }],
      empty: emptyState({ ico: 'checkCircle', title: 'Nenhum cliente inadimplente' }) });
    t.setRows([...porCliente.values()]);
    ctx.exp = { titulo: 'Inadimplência por cliente', cols: [{ label: 'Cliente', value: c => nomePessoa(c.id) }, { label: 'Títulos', value: c => c.qtd }, { label: 'Maior atraso', value: c => c.maior }, { label: 'Vencido', type: 'money', value: c => c.total }], rows: [...porCliente.values()] };
  };
  const tTit = (faixa = null) => {
    const itens = a.faixas.slice(1).filter(f => !faixa || f.k === faixa).flatMap(f => f.itens).concat(faixa === 'a_vencer' ? a.faixas[0].itens : []);
    const t = new DataTable(host, { pageSize: 50, sortKey: 'dias', sortDir: -1, idKey: 'id', onRowClick: (x) => abrirDetalhe(x.id),
      columns: [{ key: 'venc', label: 'Vencimento', render: x => fmtDate(x.t.vencimento), sort: x => x.t.vencimento }, { key: 'dias', label: 'Dias', num: true }, { key: 'cli', label: 'Cliente', render: x => esc(nomePessoa(x.t.pessoaId)), sort: x => nomePessoa(x.t.pessoaId) }, { key: 'desc', label: 'Descrição', render: x => esc(x.t.descricao) }, { key: 'saldo', label: 'Em aberto', num: true, render: x => fmt(x.i.saldo), sort: x => x.i.saldo }, { key: 'ult', label: 'Último contato', render: x => { const h = (x.t.historicoCobranca || []).filter(h => h.tipo === 'contato').pop(); return h ? `${fmtDate(h.em.slice(0, 10))} (${esc(h.canal)})` : '<span class="subtle">—</span>'; } }],
      empty: emptyState({ ico: 'checkCircle', title: 'Nenhum título nesta faixa' }) });
    t.setRows(itens.map(x => ({ ...x, id: x.t.id })));
    ctx.exp = { titulo: 'Títulos vencidos', cols: [{ label: 'Vencimento', type: 'date', value: x => x.t.vencimento }, { label: 'Dias', value: x => x.dias }, { label: 'Cliente', value: x => nomePessoa(x.t.pessoaId) }, { label: 'Descrição', value: x => x.t.descricao }, { label: 'Em aberto', type: 'money', value: x => x.i.saldo }], rows: itens };
  };
  const tCtr = () => {
    const m = new Map();
    for (const f of a.faixas.slice(1)) for (const x of f.itens) { const k = x.t.contratoId || '__sem'; const c = m.get(k) || { id: k, total: 0, qtd: 0, maior: 0 }; c.total += x.i.saldo; c.qtd++; c.maior = Math.max(c.maior, x.dias); m.set(k, c); }
    const nomeC = (c) => { const ct = db.get('contratos', c.id); return ct ? `${nomePessoa(ct.clienteId)} — ${ct.descricao || TIPOS_CONTRATO[ct.tipo]}` : 'Sem contrato vinculado'; };
    const t = new DataTable(host, { pageSize: 50, sortKey: 'total', sortDir: -1, idKey: 'id', onRowClick: (c) => { const ct = db.get('contratos', c.id); if (ct) formContrato(ct); },
      columns: [{ key: 'nome', label: 'Contrato', render: c => esc(nomeC(c)), sort: c => nomeC(c) }, { key: 'qtd', label: 'Parcelas vencidas', num: true }, { key: 'maior', label: 'Maior atraso (dias)', num: true }, { key: 'total', label: 'Valor vencido', num: true, render: c => `<span class="num neg">${fmt(c.total)}</span>` }],
      empty: emptyState({ ico: 'checkCircle', title: 'Nenhum contrato com atraso' }) });
    t.setRows([...m.values()]);
    ctx.exp = { titulo: 'Inadimplência por contrato', cols: [{ label: 'Contrato', value: c => nomeC(c) }, { label: 'Parcelas vencidas', value: c => c.qtd }, { label: 'Maior atraso', value: c => c.maior }, { label: 'Vencido', type: 'money', value: c => c.total }], rows: [...m.values()] };
  };
  ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { ctx.el.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); b.dataset.tab === 'cli' ? tCli() : b.dataset.tab === 'ctr' ? tCtr() : tTit(); });
  ctx.el.querySelectorAll('[data-faixa]').forEach(tr => tr.onclick = () => { ctx.el.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === 'tit')); tTit(tr.dataset.faixa); });
  tCli();
  bindExport(ctx.el, () => ctx.exp);
}

// ======================= REPASSES =======================
export async function repasses(ctx) {
  const gestor = can('repasse.ver');
  const proprio = !gestor && can('repasse.proprio');
  if (!gestor && !proprio) throw new db.PermissionError('Sem acesso aos repasses.');
  const meuId = usuarioAtual()?.pessoaId;
  const { inicio, fim } = app.periodo;
  let lista = db.all('repasses');
  if (proprio) lista = lista.filter(r => r.profissionalId === meuId);
  const regras = db.all('regrasRepasse').filter(r => !proprio || r.profissionalId === meuId);
  const f = { status: ctx.params.status || '', prof: '' };
  ctx.el.innerHTML = `${pageHead(proprio ? 'Meus repasses' : 'Repasses de parceiros e associados', 'Calculados por regras configuráveis sobre recebimentos efetivos. Fluxo: calculado → aprovado → pago. Reapurar nunca duplica (cada repasse é único por recebimento e regra).', gestor && can('repasse.gerir') ? `<button class="btn" data-a="regra">${icon('plus', 16)} Nova regra</button><button class="btn primary" data-a="apurar">${icon('refresh', 16)} Apurar ${esc(periodLabel(inicio, fim))}</button>` : '')}
    ${proprio && !meuId ? notice('warn', 'Seu usuário não está vinculado a um cadastro de profissional. Peça ao administrador para vincular em Usuários e permissões.') : ''}
    <div class="stat-mini" style="margin-bottom:14px">${['calculado', 'aprovado', 'pago'].map(s => `<div class="sm ${s === 'pago' ? 'pos' : s === 'aprovado' ? 'info' : 'warn'}"><div class="l">${s === 'calculado' ? 'Calculados' : s === 'aprovado' ? 'Aprovados (a pagar)' : 'Pagos'}</div><div class="v">${fmt(sum(lista.filter(r => r.status === s).map(r => r.valor)))}</div></div>`).join('')}</div>
    <div class="tabs"><button class="on" data-tab="rep">Repasses</button><button data-tab="reg">Regras (${regras.length})</button></div>
    <div id="pane"></div>`;
  const pane = ctx.el.querySelector('#pane');
  const tRep = () => {
    pane.innerHTML = `<div class="filters"><select class="select" id="fs">${options([{ value: '', label: 'Todas as situações' }, { value: 'calculado', label: 'Calculados' }, { value: 'aprovado', label: 'Aprovados' }, { value: 'pago', label: 'Pagos' }, { value: 'cancelado', label: 'Cancelados' }], f.status)}</select>${gestor ? `<select class="select" id="fp">${profissionaisOptions(f.prof, { empty: 'Todos os profissionais' })}</select>` : ''}</div><div class="card"><div id="bulk"></div><div id="tb"></div></div>`;
    const tbl = new DataTable(pane.querySelector('#tb'), {
      selectable: gestor && can('repasse.gerir'), pageSize: 50, sortKey: 'data', sortDir: -1,
      columns: [{ key: 'data', label: 'Data', render: r => fmtDate(r.data) }, { key: 'prof', label: 'Profissional', render: r => esc(nomePessoa(r.profissionalId)), sort: r => nomePessoa(r.profissionalId) }, { key: 'descricao', label: 'Origem', render: r => `<div class="desc-cell"><div class="d1">${esc(r.descricao || '')}</div><div class="d2">${r.base !== null && r.base !== undefined ? `base ${fmt(r.base)}${r.percentual ? ` × ${r.percentual}%` : ''}` : ''}${r.motivo ? ' · ' + esc(r.motivo) : ''}</div></div>` }, { key: 'valor', label: 'Valor', num: true, render: r => money(r.valor) }, { key: 'status', label: 'Situação', render: r => statusBadge(r.status) }],
      empty: emptyState({ ico: 'handshake', title: 'Nenhum repasse', text: gestor ? 'Cadastre regras e clique em “Apurar”.' : 'Nenhum repasse calculado para você.' }),
    });
    const filtrar = () => { tbl.setRows(lista.filter(r => (!f.status || r.status === f.status) && (!f.prof || r.profissionalId === f.prof))); };
    pane.querySelector('#fs').onchange = (e) => { f.status = e.target.value; filtrar(); };
    pane.querySelector('#fp')?.addEventListener('change', (e) => { f.prof = e.target.value; filtrar(); });
    tbl.onSelect = (sel) => {
      const b = pane.querySelector('#bulk');
      if (!sel.size) { b.innerHTML = ''; return; }
      const itens = [...sel].map(id => db.get('repasses', id)).filter(Boolean);
      b.innerHTML = `<div class="row" style="padding:10px 14px;border-bottom:1px solid var(--border);background:var(--brand-soft)"><b>${sel.size} selecionado(s)</b><span class="muted">${fmt(sum(itens.map(r => r.valor)))}</span><span class="spacer"></span><button class="btn sm" data-b="aprovar">Aprovar</button><button class="btn sm success" data-b="pagar">Gerar pagamento</button></div>`;
      b.querySelector('[data-b="aprovar"]').onclick = async () => { try { await aprovarRepasses([...sel]); toast('Repasses aprovados.', 'ok'); } catch (e) { toastErr(e); } };
      b.querySelector('[data-b="pagar"]').onclick = () => modal({ title: 'Pagamento de repasses', size: 'sm', body: `<div class="form-grid">${field('Conta de pagamento', `<select class="select" id="pc">${contasOptions('', { empty: 'Selecione…' })}</select>`, { req: true })}${field('Data', `<input type="date" class="input" id="pd" value="${today()}">`, { req: true, cls: 'c6' })}<div class="field c6"><label class="switch" style="margin-top:26px"><input type="checkbox" id="pa" checked> Já pago</label></div><div class="field"><div class="hint">Gera uma conta a pagar por profissional (categoria “Repasses e parcerias”), somando os repasses aprovados selecionados.</div></div></div>`, footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Confirmar', cls: 'primary', onClick: async (api) => { await pagarRepasses([...sel], { contaId: api.body.querySelector('#pc').value, data: api.body.querySelector('#pd').value, pagarAgora: api.body.querySelector('#pa').checked }); toast('Pagamento gerado.', 'ok'); } }] });
    };
    filtrar();
  };
  const tReg = () => {
    pane.innerHTML = `<div class="card"><div id="tb"></div></div>`;
    const tbl = new DataTable(pane.querySelector('#tb'), {
      pageSize: 50, onRowClick: (r) => gestor && can('repasse.gerir') && formRegraRepasse(r),
      columns: [{ key: 'prof', label: 'Profissional', render: r => esc(nomePessoa(r.profissionalId)) }, { key: 'escopo', label: 'Aplica-se a', render: r => `${esc(ESCOPOS_REPASSE[r.escopo])}${r.escopoId ? ': ' + esc(nomeEscopo(r)) : ''}` }, { key: 'tipo', label: 'Regra', render: r => `${esc(TIPOS_REPASSE[r.tipo])}${r.tipo.startsWith('percentual') ? ` — ${r.percentual}%` : ` — ${fmt(r.valorFixo)}`}${r.deducaoPercentual ? ` (dedução ${r.deducaoPercentual}%)` : ''}` }, { key: 'vig', label: 'Vigência', render: r => `${fmtDate(r.inicio)}${r.fim ? ` – ${fmtDate(r.fim)}` : ''}` }, { key: 'ativa', label: 'Situação', render: r => statusBadge(r.ativa ? 'ativo' : 'encerrado', r.ativa ? 'Ativa' : 'Inativa') }],
      empty: emptyState({ ico: 'handshake', title: 'Nenhuma regra de repasse' }),
    });
    tbl.setRows(regras);
  };
  ctx.el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { ctx.el.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); b.dataset.tab === 'rep' ? tRep() : tReg(); });
  ctx.el.querySelector('[data-a="regra"]')?.addEventListener('click', () => formRegraRepasse({}));
  ctx.el.querySelector('[data-a="apurar"]')?.addEventListener('click', async () => { try { const n = await apurarRepasses({ inicio, fim }); toast(n ? `${n} repasse(s) apurado(s)/atualizado(s).` : 'Nada novo a apurar no período.', 'ok'); } catch (e) { toastErr(e); } });
  tRep();
}
function nomeEscopo(r) {
  if (r.escopo === 'contrato') { const c = db.get('contratos', r.escopoId); return c ? `${nomePessoa(c.clienteId)} — ${c.descricao || TIPOS_CONTRATO[c.tipo]}` : '?'; }
  if (r.escopo === 'cliente') return nomePessoa(r.escopoId);
  if (r.escopo === 'categoria') return L.nomeCategoria(r.escopoId);
  if (r.escopo === 'projeto') return db.get('projetos', r.escopoId)?.nome || '?';
  return '';
}
function formRegraRepasse(r) {
  modal({
    title: r.id ? 'Regra de repasse' : 'Nova regra de repasse', size: '',
    body: `<div class="form-grid">
      ${field('Profissional', `<select class="select" id="rr-p">${profissionaisOptions(r.profissionalId, { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
      ${field('Tipo de regra', `<select class="select" id="rr-t">${options(Object.entries(TIPOS_REPASSE).map(([k, v]) => ({ value: k, label: v })), r.tipo || 'percentual_recebido')}</select>`, { req: true, cls: 'c6' })}
      ${field('Aplica-se a', `<select class="select" id="rr-e">${options(Object.entries(ESCOPOS_REPASSE).map(([k, v]) => ({ value: k, label: v })), r.escopo || 'contrato')}</select>`, { cls: 'c4' })}
      <div class="field c8" id="rr-ew"></div>
      ${field('Percentual (%)', `<input class="input" id="rr-pc" inputmode="decimal" value="${r.percentual || ''}">`, { cls: 'c4' })}
      ${field('Valor fixo', moneyInput('rr-v', r.valorFixo || null), { cls: 'c4' })}
      ${field('Dedução (tributos) % — base líquida', `<input class="input" id="rr-d" inputmode="decimal" value="${r.deducaoPercentual || ''}">`, { cls: 'c4' })}
      ${field('Início', `<input type="date" class="input" id="rr-i" value="${r.inicio || ymStart(ym(today()))}">`, { cls: 'c4' })}
      ${field('Fim', `<input type="date" class="input" id="rr-f" value="${r.fim || ''}">`, { cls: 'c4' })}
      <div class="field c4"><label class="switch" style="margin-top:26px"><input type="checkbox" id="rr-a" ${r.ativa !== false ? 'checked' : ''}> Ativa</label></div>
    </div>`,
    onMount: (api) => {
      bindMoney(api.body);
      const w = () => {
        const e = api.body.querySelector('#rr-e').value;
        const h = api.body.querySelector('#rr-ew');
        if (e === 'todos') { h.innerHTML = ''; return; }
        const opts = e === 'contrato' ? db.all('contratos').map(c => ({ value: c.id, label: `${nomePessoa(c.clienteId)} — ${c.descricao || TIPOS_CONTRATO[c.tipo]}` })) : e === 'cliente' ? pessoasItems('cliente').map(p => ({ value: p.id, label: p.label })) : e === 'categoria' ? L.categoriasParaSelecao('receita').map(c => ({ value: c.id, label: c.label })) : db.all('projetos').map(p => ({ value: p.id, label: p.nome }));
        h.innerHTML = `<label>Item</label><select class="select" id="rr-ei">${options(opts, r.escopoId || '', { empty: 'Selecione…' })}</select>`;
      };
      api.body.querySelector('#rr-e').onchange = w; w();
    },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const b = api.body; const n = (s) => Number(String(b.querySelector(s).value || '').replace(',', '.')) || 0;
      await salvarRegraRepasse({ id: r.id, profissionalId: b.querySelector('#rr-p').value, tipo: b.querySelector('#rr-t').value, escopo: b.querySelector('#rr-e').value, escopoId: b.querySelector('#rr-ei')?.value || null, percentual: n('#rr-pc'), valorFixo: readMoney(b.querySelector('#rr-v')) || 0, deducaoPercentual: n('#rr-d'), inicio: b.querySelector('#rr-i').value, fim: b.querySelector('#rr-f').value || null, ativa: b.querySelector('#rr-a').checked });
      toast('Regra salva.', 'ok');
    } }],
  });
}

// ======================= RESULTADOS POR CLIENTE =======================
export async function resultadosCliente(ctx) {
  if (!can('relatorio.gerencial')) throw new db.PermissionError('Relatório gerencial restrito.');
  const { gestaoRentabilidadeClientes } = await import('./gestao.js');
  return gestaoRentabilidadeClientes(ctx);
}
export { addDays, ymAdd, monthsBetween, vigenteNoMes, hbar, projetosOptions, nomeConta, confirmDialog };
