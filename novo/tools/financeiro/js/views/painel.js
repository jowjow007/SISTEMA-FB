// Painel no padrão do Rito: uma tela só, com indicadores, gráficos, rankings e a lista de lançamentos.
// Os números vêm dos mesmos cálculos da Visão geral (reports.js); as cores são as do escritório.
// Telas: painel (tudo), painel-contratos (Contratos e recebimentos) e painel-despesas (Despesas).

import * as db from '../lib/db.js';
import { esc, norm, download } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, fmtCompact, sum } from '../lib/money.js';
import { today, ym, monthsBetween, presetPeriod, fmtDate } from '../lib/dates.js';
import { toastErr } from '../lib/ui.js';
import { can } from '../domain/auth.js';
import { idx, infoTitulo, nomeCategoria } from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { GRUPOS } from '../domain/seed.js';
import { app } from './common.js';

const SUB = {
  contratos: { titulo: 'Contratos e recebimentos', tipos: ['receber', 'recebido'], contato: 'Cliente' },
  despesas: { titulo: 'Despesas', tipos: ['pagar', 'pago'], contato: 'Fornecedor' },
};
const SEGMENTO = [['mes', 'Este mês'], ['ult3m', '3 meses'], ['ult6m', '6 meses'], ['ult12m', '12 meses']];
const TIPO = {
  receber: { r: 'Conta a receber', ic: 'receipt' },
  recebido: { r: 'Recebimento', ic: 'setaEntra' },
  pagar: { r: 'Conta a pagar', ic: 'file' },
  pago: { r: 'Pagamento', ic: 'setaSai' },
  transferencia: { r: 'Transferência', ic: 'transfer' },
};
const FILTROS = [['tudo', 'Tudo'], ['pendente', 'Pendentes'], ['receber', 'A receber'], ['recebido', 'Recebido'], ['pagar', 'A pagar'], ['pago', 'Pago'], ['transferencia', 'Transferências']];
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

// Filtro, busca e página ficam guardados enquanto o Financeiro estiver aberto (sobrevivem a uma baixa ou atualização).
const estado = {};
const estadoDe = (k) => (estado[k] ||= { filtro: 'tudo', busca: '', pagina: 1, porPagina: 20 });

const curta = (c) => (Math.abs(c || 0) >= 100000 ? fmtCompact(c) : fmt(c || 0));
const dataBr = (s) => (s ? s.split('-').reverse().join('/') : '—');
const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;
function iniciais(nome) {
  const p = String(nome || '?').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(w => w.length > 1 || /\d/.test(w));
  return ((p[0]?.[0] || '?') + (p.length > 1 ? p[p.length - 1][0] : (p[0]?.[1] || ''))).toUpperCase();
}
const avatar = (nome, t = 28) => `<span class="rf-avatar" style="width:${t}px;height:${t}px;font-size:${Math.round(t * 0.3)}px">${esc(iniciais(nome))}</span>`;
const mini = (ic, cls = '') => `<span class="rf-mini ${cls}">${icon(ic, 15)}</span>`;
const pilula = (s) => `<span class="rf-pilula" ${s.tom ? `data-tom="${s.tom}"` : ''}>${esc(s.r)}</span>`;

/** Linhas da lista: em aberto até o fim do período (inclui vencidas), pagamentos e recebimentos do período e transferências. */
function montarLinhas({ inicio, fim, hoje }) {
  const pessoas = idx.pessoas(), contas = idx.contas();
  const nomeP = (id) => pessoas.get(id)?.nome || '';
  const out = [];
  for (const t of db.all('titulos')) {
    if (['cancelado', 'rejeitado', 'rascunho'].includes(t.status)) continue;
    const i = infoTitulo(t, hoje);
    const rec = t.natureza === 'receber';
    const cat = (t.rateio || []).length > 1 ? `Rateio (${t.rateio.length} categorias)` : nomeCategoria(t.categoriaId, false);
    if (i.aberto && i.saldo > 0 && t.vencimento && t.vencimento <= fim) {
      const aprovar = i.status === 'aguardando_aprovacao';
      const sit = aprovar ? { r: 'A aprovar', tom: 'alerta' }
        : i.vencido ? { r: 'Atrasado', tom: 'urgente' }
        : i.status === 'parcial' ? { r: rec ? 'Recebido em parte' : 'Pago em parte', tom: 'alerta' }
        : { r: rec ? 'A receber' : 'A pagar', tom: '' };
      out.push({
        chave: `a:${t.id}`, tipo: rec ? 'receber' : 'pagar', tituloId: t.id, data: t.vencimento, titulo: t.descricao || '(sem descrição)',
        sub: [cat, i.status === 'parcial' ? `${rec ? 'recebido' : 'pago'} ${fmt(i.pago)}` : ''].filter(Boolean).join(' · '),
        pessoaId: t.pessoaId, pessoa: nomeP(t.pessoaId), valor: i.saldo, sinal: 0, sit, pendente: i.vencido || aprovar, vencido: i.vencido, aberto: true,
      });
    }
    for (const m of i.movimentos) {
      if (m.tipo === 'estorno' || m.estornadoPorId || !m.data || m.data < inicio || m.data > fim) continue;
      const pid = m.pessoaId || t.pessoaId;
      out.push({
        chave: `m:${m.id}`, tipo: rec ? 'recebido' : 'pago', tituloId: t.id, data: m.data, titulo: t.descricao || '(sem descrição)',
        sub: [contas.get(m.contaId)?.nome, cat].filter(Boolean).join(' · '),
        pessoaId: pid, pessoa: nomeP(pid), valor: Math.abs(m.valor || 0), sinal: rec ? 1 : -1, sit: { r: rec ? 'Recebido' : 'Pago', tom: 'ok' }, pendente: false,
      });
    }
  }
  const porTransf = new Map();
  for (const m of db.all('movimentos')) {
    if (!m.transferenciaId || (m.tipo !== 'transferencia' && m.tipo !== 'estorno')) continue;
    if (!porTransf.has(m.transferenciaId)) porTransf.set(m.transferenciaId, []);
    porTransf.get(m.transferenciaId).push(m);
  }
  for (const [tid, legs] of porTransf) {
    if (legs.some(l => l.estornadoPorId || l.tipo === 'estorno')) continue;
    const saida = legs.find(l => l.valor < 0), entrada = legs.find(l => l.valor > 0);
    if (!saida || !entrada || saida.data < inicio || saida.data > fim) continue;
    out.push({
      chave: `t:${tid}`, tipo: 'transferencia', transferenciaId: tid, data: saida.data, titulo: saida.descricao || 'Transferência entre contas',
      sub: `${contas.get(saida.contaId)?.nome || '?'} → ${contas.get(entrada.contaId)?.nome || '?'}`,
      pessoaId: null, pessoa: '', valor: entrada.valor, sinal: 0, sit: { r: 'Transferido', tom: 'suave' }, pendente: false,
    });
  }
  return out.sort((a, b) => (b.data || '').localeCompare(a.data || '') || a.chave.localeCompare(b.chave));
}

/** Soma por chave, maiores primeiro, até 6 (como no Rito). */
function ranking(lista, chave, valor, nota) {
  const m = new Map();
  for (const x of lista) { const k = chave(x); const a = m.get(k) || { v: 0, n: 0 }; a.v += valor(x); a.n += 1; m.set(k, a); }
  return [...m.entries()].filter(([, a]) => a.v > 0).sort((x, y) => y[1].v - x[1].v).slice(0, 6)
    .map(([nome, a]) => ({ nome, valor: a.v, nota: nota ? nota(a.n) : '' }));
}

// ---------- peças da tela ----------
const kpi = ({ ic, rotulo, valor, nota = '', tom = '', escuro = false, filtro = '' }) =>
  `<div class="rf-kpi ${escuro ? 'rf-kpi-escuro' : ''}" role="button" tabindex="0" ${tom ? `data-tom="${tom}"` : ''} data-filtro="${filtro}">
    <div class="rf-kpi-cab">${mini(ic)}<span class="ellipsis">${esc(rotulo)}</span></div>
    <div class="rf-kpi-valor">${esc(valor)}</div>
    <div class="rf-kpi-nota">${esc(nota)}</div></div>`;
const cab = (ic, titulo, { extra = '', meio = '' } = {}) =>
  `<div class="rf-cab ${meio ? 'rf-cab-com-meio' : ''}"><span class="rf-cab-icone">${icon(ic, 17)}</span><h2 class="rf-cab-titulo">${esc(titulo)}</h2>${meio ? `<div class="rf-cab-meio">${meio}</div>` : ''}${extra ? `<div class="rf-cab-extra">${extra}</div>` : ''}</div>`;
function cartaoRanking(ic, titulo, itens, total, { tom = '', extra = '' } = {}) {
  const max = Math.max(1, ...itens.map(i => i.valor));
  return `<section class="rf-cartao">${cab(ic, titulo, { extra })}<div class="rf-cartao-valor">${esc(curta(total))}</div>
    ${itens.length ? `<div class="rf-rank">${itens.map(i => `<div class="rf-rank-linha"><span class="ellipsis" title="${esc(i.nome)}">${esc(i.nome)}${i.nota ? `<span class="rf-suave"> · ${esc(i.nota)}</span>` : ''}</span><span class="rf-tab">${esc(curta(i.valor))}</span><div class="rf-rank-trilho"><i ${tom ? `data-tom="${tom}"` : ''} style="width:${(i.valor / max * 100).toFixed(2)}%"></i></div></div>`).join('')}</div>`
    : '<div class="rf-vazio">Sem dados no período.</div>'}</section>`;
}
function grafico(serie, atual, varios) {
  const max = Math.max(1, ...serie.flatMap(s => [s.receitas, s.despesas]));
  const rot = (mes) => MESES_CURTOS[Number(mes.slice(5, 7)) - 1] + (varios ? `/${mes.slice(2, 4)}` : '');
  const haste = (v, nome, serieN) => `<span class="rf-haste" ${serieN ? `data-serie="${serieN}"` : ''} data-zero="${!v}" style="height:${v ? Math.max(6, v / max * 100).toFixed(2) + '%' : '2px'}" title="${esc(`${nome}: ${fmt(v)}`)}"></span>`;
  return `<div class="rf-grafico"><div class="rf-grafico-area">${serie.map(s => `<div class="rf-grafico-col" data-atual="${s.mes === atual}">
    <div class="rf-grafico-hastes">${haste(s.receitas, 'Recebido', '')}${haste(s.despesas, 'Despesas', '2')}</div>
    <span class="rf-grafico-rotulo">${rot(s.mes)}</span></div>`).join('')}</div></div>`;
}

export async function painel(ctx) {
  if (!can('dashboard.ver')) {
    if (can('repasse.proprio')) { location.hash = '#/repasses'; return; }
    throw new db.PermissionError('Seu perfil não tem acesso ao painel financeiro.');
  }
  const subId = ctx.params.sub || '';
  const sub = SUB[subId] || null;
  const st = estadoDe(subId);
  const hoje = today();
  const { inicio, fim } = app.periodo;
  const umMes = ym(inicio) === ym(fim);

  const linhas = montarLinhas({ inicio, fim, hoje });
  const k = R.kpis({ inicio, fim });
  const ent = R.entradas({ inicio, fim }).filter(e => GRUPOS[e.grupo]?.resultado);
  const pessoas = idx.pessoas(), centros = idx.centros();
  const abertosRec = linhas.filter(l => l.tipo === 'receber'), abertosPag = linhas.filter(l => l.tipo === 'pagar');
  const vencRec = abertosRec.filter(l => l.vencido);
  const rec = ent.filter(e => e.tipo === 'receita'), desp = ent.filter(e => e.tipo === 'despesa');
  const nomeCli = (id) => pessoas.get(id)?.nome || 'Sem cliente';
  const g = {
    recebidoCliente: ranking(rec, e => nomeCli(e.pessoaId), e => e.valor),
    receberCliente: ranking(abertosRec, l => l.pessoa || 'Sem cliente', l => l.valor, n => plural(n, 'lançamento')),
    despesaCategoria: ranking(desp, e => nomeCategoria(e.raizId || e.categoriaId, false) || 'Sem categoria', e => e.valor, n => plural(n, 'lançamento')),
    receitaCentro: ranking(rec, e => centros.get(e.centroId)?.nome || 'Sem centro', e => e.valor),
  };
  const totRecebido = sum(rec.map(e => e.valor)), totDesp = sum(desp.map(e => e.valor));
  let meses = monthsBetween(ym(inicio), ym(fim));
  if (meses.length > 24) meses = meses.slice(-24);
  const serie = R.serieMensal(meses);
  const varios = meses.length > 1 && meses[0].slice(0, 4) !== meses[meses.length - 1].slice(0, 4);

  const ativo = SEGMENTO.find(([p]) => { const q = presetPeriod(p, hoje); return q.inicio === inicio && q.fim === fim; })?.[0] || '';
  const podeNovo = can('lancamento.criar') || can('contrato.editar');
  const opcoesNovo = [
    can('lancamento.criar') && ['receita', 'Recebimento', 'honorários ou outra receita', 'setaEntra'],
    can('contrato.editar') && ['contrato', 'Contrato de honorários', 'assessoria, êxito ou avulso', 'receipt'],
    can('lancamento.criar') && ['despesa', 'Despesa', 'custas, cartório, deslocamento', 'setaSai'],
    can('lancamento.criar') && ['transferencia', 'Transferência', 'entre contas do escritório', 'transfer'],
  ].filter(Boolean);

  const topo = `<header class="rf-topo">
      <div class="rf-topo-tit"><h1 class="rf-titulo">${esc(sub ? sub.titulo : 'Financeiro')}</h1><span class="rf-topo-lado">${dataBr(inicio)} a ${dataBr(fim)}</span></div>
      <div class="rf-acoes">
        <div class="rf-segmento" role="group" aria-label="Período">${SEGMENTO.map(([p, l]) => `<button type="button" data-p="${p}" data-ativo="${p === ativo}">${l}</button>`).join('')}</div>
        ${podeNovo ? `<div class="rf-novo-wrap"><button type="button" class="rf-btn-escuro" id="rf-novo" aria-haspopup="menu" aria-expanded="false">${icon('plus', 16)} Novo ${icon('chevD', 14)}</button>
          <div class="rf-menu" id="rf-menu" role="menu" hidden>${opcoesNovo.map(([a, r, s, ic]) => `<button type="button" role="menuitem" data-novo="${a}">${mini(ic)}<span><b>${r}</b><small>${s}</small></span></button>`).join('')}</div></div>` : ''}
      </div></header>`;

  const kpis = sub ? '' : `<div class="rf-grade rf-g4">
      ${kpi({ ic: 'trendUp', rotulo: umMes ? 'Recebido no mês' : 'Recebido no período', valor: curta(k.receitas.valor), nota: `${umMes ? 'despesas do mês' : 'despesas do período'} ${curta(k.despesas.valor)}`, escuro: true, filtro: 'recebido' })}
      ${kpi({ ic: 'receipt', rotulo: 'A receber', valor: curta(sum(abertosRec.map(l => l.valor))), nota: `${plural(abertosRec.length, 'lançamento')} em aberto`, filtro: 'receber' })}
      ${kpi({ ic: 'alert', rotulo: 'Em atraso', valor: curta(sum(vencRec.map(l => l.valor))), nota: vencRec.length ? `${plural(vencRec.length, 'lançamento')} vencido${vencRec.length === 1 ? '' : 's'}` : 'nada vencido', tom: vencRec.length ? 'urgente' : 'ok', filtro: 'pendente' })}
      ${kpi({ ic: 'file', rotulo: 'A pagar', valor: curta(sum(abertosPag.map(l => l.valor))), nota: `${plural(abertosPag.length, 'conta')} em aberto`, filtro: 'pagar' })}
    </div>`;

  const legenda = '<div class="rf-legenda"><span><i></i>Recebido</span><span><i data-serie="2"></i>Despesas</span></div>';
  const recebidoCard = cartaoRanking('receipt', 'Recebido por cliente', g.recebidoCliente, totRecebido, { extra: '<span class="rf-suave rf-13">no período</span>' });
  const receberCard = cartaoRanking('alert', 'A receber por cliente', g.receberCliente, sum(abertosRec.map(l => l.valor)), { tom: 'urgente' });
  const despCard = cartaoRanking('setaSai', 'Despesas por categoria', g.despesaCategoria, totDesp);
  let blocos = '';
  if (!sub) {
    blocos = `<div class="rf-grade rf-g-2-1">
        <section class="rf-cartao">${cab('trendUp', 'Entradas e saídas por mês', { extra: legenda })}${grafico(serie, ym(hoje), varios)}</section>
        ${recebidoCard}</div>
      <div class="rf-grade rf-g3">${receberCard}${despCard}${cartaoRanking('users', 'Receitas por centro', g.receitaCentro, totRecebido)}</div>`;
  } else if (subId === 'contratos') blocos = `<div class="rf-grade rf-g2">${receberCard}${recebidoCard}</div>`;
  else blocos = despCard;

  const exportar = can('exportar') ? `<button type="button" class="rf-btn-claro rf-btn-mini" id="rf-exp">${icon('download', 14)} Exportar</button>` : '';
  const busca = `<label class="rf-busca">${icon('search', 16)}<input id="rf-q" value="${esc(st.busca)}" placeholder="Descrição, cliente ou categoria" autocomplete="off" aria-label="Buscar nos lançamentos"><button type="button" id="rf-q-x" aria-label="Limpar busca" ${st.busca ? '' : 'hidden'}>${icon('x', 14)}</button></label>`;
  ctx.el.innerHTML = `<div class="rf">${topo}${kpis}${blocos}
    <section class="rf-grupo rf-pasta">${cab('wallet', sub ? sub.titulo : 'Lançamentos', { extra: exportar, meio: busca })}
      ${sub ? '' : '<div class="rf-barra" id="rf-chips"></div>'}
      <div id="rf-lista"></div></section></div>`;

  // ---------- lista ----------
  const base = sub ? linhas.filter(l => sub.tipos.includes(l.tipo)) : linhas;
  const passa = (l, f) => f === 'tudo' || (f === 'pendente' ? l.pendente : l.tipo === f);
  const visiveis = () => {
    const q = norm(st.busca);
    return base.filter(l => (sub || passa(l, st.filtro)) && (!q || norm(`${l.titulo} ${l.sub} ${l.pessoa}`).includes(q)));
  };
  const contato = sub ? sub.contato : 'Contato';
  const acao = (l) => {
    if (l.aberto) {
      return `<div class="rf-acao-btns"><button type="button" class="rf-icone-btn" data-det="${esc(l.tituloId)}" title="Ver detalhes" aria-label="Ver detalhes">${icon('eye', 14)}</button>${can('lancamento.baixar') ? `<button type="button" class="rf-btn-escuro rf-btn-mini" data-baixa="${esc(l.tituloId)}">${icon('plus', 14)} ${l.tipo === 'receber' ? 'Receber' : 'Pagar'}</button>` : ''}</div>`;
    }
    return '';
  };
  const linhaHTML = (l) => `<tr data-clicavel="true" data-k="${esc(l.chave)}">
      <td class="rf-suave rf-tab">${dataBr(l.data)}</td>
      <td><div class="rf-celula-nome">${mini(TIPO[l.tipo].ic, l.sinal === 1 ? 'rf-ok' : '')}<div class="rf-celula-txt"><b title="${esc(l.titulo)}">${esc(l.titulo)}</b><small title="${esc(l.sub)}">${esc(TIPO[l.tipo].r)}${l.sub ? ` · ${esc(l.sub)}` : ''}</small></div></div></td>
      <td>${l.pessoa ? `<a class="rf-celula-nome rf-pessoa" href="#/clientes?id=${encodeURIComponent(l.pessoaId)}" data-pes>${avatar(l.pessoa)}<span class="ellipsis">${esc(l.pessoa)}</span></a>` : '<span class="rf-suave">—</span>'}</td>
      <td>${pilula(l.sit)}</td>
      <td class="rf-num"><span class="${l.sinal === 1 ? 'rf-texto-ok' : ''}">${l.sinal === 1 ? '+ ' : l.sinal === -1 ? '− ' : ''}${esc(fmt(l.valor))}</span></td>
      <td class="rf-acao">${acao(l)}</td></tr>`;
  const numerosPagina = (atual, total) => {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const s = [...new Set([1, 2, total - 1, total, atual - 1, atual, atual + 1].filter(n => n >= 1 && n <= total))].sort((a, b) => a - b);
    const out = [];
    s.forEach((n, i) => { if (i && n - s[i - 1] > 1) out.push('…'); out.push(n); });
    return out;
  };
  const desenharLista = () => {
    const chips = ctx.el.querySelector('#rf-chips');
    if (chips) {
      chips.innerHTML = `<div class="rf-chips" role="tablist">${FILTROS.map(([f, r]) => `<button type="button" role="tab" class="rf-chip" data-f="${f}" data-ativo="${st.filtro === f}" aria-selected="${st.filtro === f}">${r}<span>${base.filter(l => passa(l, f)).length}</span></button>`).join('')}</div>`;
      chips.querySelectorAll('[data-f]').forEach(c => c.onclick = () => trocarFiltro(c.dataset.f));
    }
    const vis = visiveis();
    const host = ctx.el.querySelector('#rf-lista');
    if (!vis.length) {
      host.innerHTML = `<div class="rf-tabela-caixa"><div class="rf-vazio">${icon('wallet', 30)}<b>Nada aqui</b>${st.busca ? 'Nenhum lançamento com esse texto no período.' : 'Use “Novo” para lançar um recebimento, uma despesa ou uma transferência.'}</div></div>`;
      return;
    }
    const paginas = Math.max(1, Math.ceil(vis.length / st.porPagina));
    st.pagina = Math.min(Math.max(1, st.pagina), paginas);
    const de = (st.pagina - 1) * st.porPagina;
    const pag = vis.slice(de, de + st.porPagina);
    host.innerHTML = `<div class="rf-tabela-caixa"><div class="rf-rolagem"><table class="rf-tabela">
      <thead><tr><th style="width:84px">Data</th><th>Lançamento</th><th>${contato}</th><th>Situação</th><th class="rf-num">Valor</th><th class="rf-acao"></th></tr></thead>
      <tbody>${pag.map(linhaHTML).join('')}</tbody></table></div>
      <div class="rf-paginacao"><span class="rf-tab">${de + 1}–${de + pag.length} de ${vis.length} lançamentos</span>
        <select class="rf-pag-tam" id="rf-pp" aria-label="Itens por página">${[10, 20, 50, 100].map(n => `<option value="${n}" ${n === st.porPagina ? 'selected' : ''}>${n} por página</option>`).join('')}</select>
        <div class="rf-paginas"><button type="button" class="rf-pag" data-pg="${st.pagina - 1}" ${st.pagina <= 1 ? 'disabled' : ''} aria-label="Página anterior">${icon('chevL', 16)}</button>
          ${numerosPagina(st.pagina, paginas).map(n => n === '…' ? '<span class="rf-reticencias">…</span>' : `<button type="button" class="rf-pag" data-pg="${n}" data-ativo="${n === st.pagina}">${n}</button>`).join('')}
          <button type="button" class="rf-pag" data-pg="${st.pagina + 1}" ${st.pagina >= paginas ? 'disabled' : ''} aria-label="Próxima página">${icon('chevR', 16)}</button></div></div></div>`;
    const porChave = new Map(pag.map(l => [l.chave, l]));
    host.querySelectorAll('tr[data-k]').forEach(tr => tr.onclick = async () => {
      const l = porChave.get(tr.dataset.k);
      if (!l) return;
      const L = await import('./lancamentos.js');
      if (l.transferenciaId) L.detalheTransferencia(l.transferenciaId); else L.abrirDetalhe(l.tituloId);
    });
    host.querySelectorAll('[data-det]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); (await import('./lancamentos.js')).abrirDetalhe(b.dataset.det); });
    host.querySelectorAll('[data-baixa]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); (await import('./lancamentos.js')).abrirBaixa(b.dataset.baixa); });
    host.querySelectorAll('[data-pes]').forEach(a => a.onclick = (e) => e.stopPropagation());
    host.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { st.pagina = Number(b.dataset.pg); desenharLista(); });
    host.querySelector('#rf-pp').onchange = (e) => { st.porPagina = Number(e.target.value); st.pagina = 1; desenharLista(); };
  };
  function trocarFiltro(f) { st.filtro = f; st.pagina = 1; desenharLista(); }
  desenharLista();

  // ---------- topo, indicadores, busca e exportação ----------
  ctx.el.querySelectorAll('.rf-segmento [data-p]').forEach(b => b.onclick = () => {
    const p = b.dataset.p;
    app.definirPeriodo?.({ ...presetPeriod(p), preset: p });
  });
  ctx.el.querySelectorAll('.rf-kpi[data-filtro]').forEach(b => {
    const ir = () => { trocarFiltro(b.dataset.filtro); ctx.el.querySelector('.rf-pasta')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    b.onclick = ir;
    b.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ir(); } };
  });
  const q = ctx.el.querySelector('#rf-q'), qx = ctx.el.querySelector('#rf-q-x');
  let tq = null;
  q.oninput = () => { qx.hidden = !q.value; clearTimeout(tq); tq = setTimeout(() => { st.busca = q.value; st.pagina = 1; desenharLista(); }, 160); };
  qx.onclick = () => { q.value = ''; qx.hidden = true; st.busca = ''; st.pagina = 1; desenharLista(); q.focus(); };
  const exp = ctx.el.querySelector('#rf-exp');
  if (exp) exp.onclick = () => {
    try {
      if (!can('exportar')) throw new db.PermissionError('Seu perfil não permite exportar dados.');
      const cel = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const linhasCsv = [['Data', 'Tipo', 'Lançamento', 'Detalhe', contato, 'Situação', 'Valor (R$)'],
        ...visiveis().map(l => [dataBr(l.data), TIPO[l.tipo].r, l.titulo, l.sub, l.pessoa, l.sit.r, ((l.sinal || 1) * l.valor / 100).toFixed(2).replace('.', ',')])];
      download(`financeiro-${hoje}.csv`, '\uFEFF' + linhasCsv.map(r => r.map(cel).join(';')).join('\n'), 'text/csv;charset=utf-8');
    } catch (err) { toastErr(err); }
  };

  // ---------- menu “Novo” ----------
  const bNovo = ctx.el.querySelector('#rf-novo'), menu = ctx.el.querySelector('#rf-menu');
  let fecharMenu = () => {};
  if (bNovo && menu) {
    const abrir = (sim) => { menu.hidden = !sim; bNovo.setAttribute('aria-expanded', String(sim)); };
    bNovo.onclick = (e) => { e.stopPropagation(); abrir(menu.hidden); };
    fecharMenu = (e) => { if (!menu.hidden && !(e.target instanceof Node && menu.contains(e.target)) && e.target !== bNovo) abrir(false); };
    const esc_ = (e) => { if (e.key === 'Escape' && !menu.hidden) { abrir(false); bNovo.focus(); } };
    document.addEventListener('pointerdown', fecharMenu, true);
    document.addEventListener('keydown', esc_);
    const ant = ctx.destroy;
    ctx.destroy = () => { document.removeEventListener('pointerdown', fecharMenu, true); document.removeEventListener('keydown', esc_); if (ant) ant(); };
    menu.querySelectorAll('[data-novo]').forEach(b => b.onclick = async () => {
      abrir(false);
      const a = b.dataset.novo;
      if (a === 'contrato') { (await import('./honorarios.js')).formContrato(); return; }
      const L = await import('./lancamentos.js');
      if (a === 'transferencia') L.formTransferencia(); else L.abrirFormulario({ tipo: a });
    });
  }
}
