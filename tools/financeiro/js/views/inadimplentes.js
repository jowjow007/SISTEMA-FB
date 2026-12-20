// Inadimplentes direto do Asaas: painel com as cobranças VENCIDAS (só leitura, ao vivo).
// Os dados vêm do Worker portal-fb-asaas (/financeiro/inadimplentes) e não são gravados no Financeiro.

import * as db from '../lib/db.js';
import { esc, norm } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, fmtCompact, fmtPct, sum } from '../lib/money.js';
import { today, fmtDate, fmtDateTime, diffDays } from '../lib/dates.js';
import { DataTable, emptyState, notice, toast, deniedState } from '../lib/ui.js';
import { donut, barChart, showTip, hideTip } from '../lib/charts.js';
import { can, modoPortal } from '../domain/auth.js';
import { chamarAsaas } from '../portal.js';
import { pageHead, exportBar, bindExport } from './common.js';

// Faixas de atraso (dias). Cor sequencial: um só tom, mais escuro quanto maior o atraso.
export const FAIXAS = [
  { k: 'f30', label: 'Até 30 dias', min: 1, max: 30, tom: 38 },
  { k: 'f60', label: '31 a 60 dias', min: 31, max: 60, tom: 52 },
  { k: 'f90', label: '61 a 90 dias', min: 61, max: 90, tom: 66 },
  { k: 'f180', label: '91 a 180 dias', min: 91, max: 180, tom: 80 },
  { k: 'f365', label: '181 dias a 1 ano', min: 181, max: 365, tom: 90 },
  { k: 'fmais', label: 'Mais de 1 ano', min: 366, max: Infinity, tom: 100 },
];
const corFaixa = (f) => `color-mix(in srgb, var(--neg) ${f.tom}%, var(--surface))`;
export const faixaDe = (dias) => FAIXAS.find(f => dias >= f.min && dias <= f.max) || FAIXAS[0];
// Gravidade do cliente pelo maior atraso: cor de situação + ícone + rótulo (nunca só a cor).
export function gravidade(dias) {
  if (dias > 90) return { k: 'crit', label: 'Crítico', cls: 'neg', ic: 'alert' };
  if (dias > 30) return { k: 'aten', label: 'Atenção', cls: 'warn', ic: 'clock' };
  return { k: 'rec', label: 'Recente', cls: 'info', ic: 'calendar' };
}

let cache = null;   // { geradoEm, ambiente, cobrancas: [...], semContato }

/** Normaliza o retorno do Worker (rota nova ou, enquanto ela não estiver no ar, a rota do admin). */
export function normalizar(d, hoje = today()) {
  const fonte = d.vencidas || (d.cobrancas || []).filter(c => c.situacaoCodigo === 'OVERDUE');
  return fonte.map(c => {
    const venc = c.vencimentoAtual || c.vencimento || '';
    const dias = venc ? Math.max(1, diffDays(hoje, venc)) : 1;
    return {
      id: c.id, clienteId: c.clienteId || c.doc || c.nome, nome: c.nome || 'Sem nome', doc: c.doc || '',
      email: c.email || '', telefone: c.telefone || '',
      vencimento: venc, vencimentoOriginal: c.vencimento || venc, dias,
      valor: Math.round((Number(c.valor) || 0) * 100),
      fatura: c.fatura || c.identificador || c.id, forma: c.forma || c.tipo || 'Não informada',
      tipoCobranca: c.tipoCobranca || '', parcela: c.parcela || '', descricao: c.descricao || '', link: c.link || '',
    };
  });
}

/** Agrupa por cliente. */
export function porCliente(lista) {
  const m = new Map();
  for (const c of lista) {
    const g = m.get(c.clienteId) || { id: c.clienteId, nome: c.nome, doc: c.doc, email: c.email, telefone: c.telefone, total: 0, qtd: 0, maior: 0, maisAntigo: c.vencimento, itens: [] };
    g.total += c.valor; g.qtd++; g.maior = Math.max(g.maior, c.dias);
    if (c.vencimento && c.vencimento < g.maisAntigo) g.maisAntigo = c.vencimento;
    g.itens.push(c);
    m.set(c.clienteId, g);
  }
  return [...m.values()].sort((a, b) => b.total - a.total);
}

const docFmt = (d) => d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d;
const telFmt = (t) => t.length === 11 ? t.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3') : t.length === 10 ? t.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3') : t;
const waLink = (t) => { const n = t.length >= 12 ? t : '55' + t; return /^\d{12,13}$/.test(n) ? `https://wa.me/${n}` : ''; };
const iniciais = (n) => n.replace(/[^A-Za-zÀ-ú ]/g, ' ').trim().split(/\s+/).filter(p => p.length > 2 || /^[A-ZÀ-Ú]/.test(p)).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
const plural = (n, s, p) => `${n.toLocaleString('pt-BR')} ${n === 1 ? s : p}`;

function tile({ ic, cls, label, valor, sub, tip }) {
  return `<div class="card inad-tile ${cls}"><div class="it-ico">${icon(ic, 20)}</div><div class="it-txt"><div class="it-l">${esc(label)}${tip ? ` <span class="info-i" tabindex="0" title="${esc(tip)}">i</span>` : ''}</div><div class="it-v">${valor}</div><div class="it-s">${sub || ''}</div></div></div>`;
}

export async function inadimplentesAsaas(ctx) {
  if (!can('importacao.executar')) { ctx.el.innerHTML = deniedState('O painel de inadimplentes do Asaas é só para sócios e gestores do Financeiro.'); return; }
  if (!modoPortal()) { ctx.el.innerHTML = `${pageHead('Inadimplentes (Asaas)', '')}${notice('info', 'Este painel busca os dados direto no Asaas e só funciona dentro do Portal.')}`; return; }
  const f = { q: '', faixa: '', grav: '', aba: ctx.params.aba || 'cli' };
  ctx.el.innerHTML = `${pageHead('Inadimplentes (Asaas)', 'Cobranças vencidas e não pagas, lidas ao vivo no Asaas. Nada é gravado nem alterado no Asaas.', `${exportBar()}<button class="btn primary" data-act="atualizar">${icon('refresh', 16)} Atualizar</button>`)}
    <div id="inad-body"><div class="inad-load">${[0, 1, 2, 3].map(() => '<div class="card sk"></div>').join('')}</div><p class="small muted" style="margin-top:10px">${icon('cloud', 15)} Buscando no Asaas… (pode levar alguns segundos)</p></div>`;
  const body = ctx.el.querySelector('#inad-body');

  const carregar = async (forcar) => {
    if (cache && !forcar) return cache;
    let d, semContato = false;
    try { d = await chamarAsaas('/financeiro/inadimplentes'); }
    catch (e) {
      // Worker antigo (sem a rota nova): o administrador ainda vê pela rota de cobranças em aberto, sem contatos.
      if (!/Rota não encontrada/i.test(e.message || '')) throw e;
      d = await chamarAsaas('/cobrancas');
      semContato = true;
    }
    cache = { geradoEm: d.geradoEm, ambiente: d.ambiente, truncado: d.truncado, semContato, cobrancas: normalizar(d) };
    return cache;
  };

  const desenhar = (dados) => {
    const L = dados.cobrancas;
    const C = porCliente(L);
    const total = sum(L.map(c => c.valor));
    if (!L.length) {
      body.innerHTML = `${avisos(dados)}<div class="card inad-zero"><div class="iz-ico">${icon('checkCircle', 30)}</div><h3>Nenhum inadimplente no Asaas</h3><p class="muted">Não há cobrança vencida em aberto agora. Atualizado ${esc(fmtDateTime(dados.geradoEm))}.</p></div>`;
      ctx.rows = []; return;
    }
    const mediaPond = total ? Math.round(sum(L.map(c => c.valor * c.dias)) / total) : 0;
    const maior = C.reduce((a, b) => (b.maior > a.maior ? b : a), C[0]);
    const criticos = C.filter(c => c.maior > 90);
    const topo = C[0];
    const fx = FAIXAS.map(fa => { const it = L.filter(c => faixaDe(c.dias) === fa); return { ...fa, qtd: it.length, total: sum(it.map(c => c.valor)), clientes: new Set(it.map(c => c.clienteId)).size }; });

    body.innerHTML = `${avisos(dados)}
      <div class="inad-tiles">
        ${tile({ ic: 'alert', cls: 'neg destaque', label: 'Total vencido', valor: fmt(total), sub: `${plural(L.length, 'cobrança', 'cobranças')} em atraso` })}
        ${tile({ ic: 'users', cls: 'brand', label: 'Clientes inadimplentes', valor: C.length.toLocaleString('pt-BR'), sub: `${plural(criticos.length, 'crítico', 'críticos')} (mais de 90 dias)` })}
        ${tile({ ic: 'receipt', cls: 'info', label: 'Valor médio por cliente', valor: fmt(Math.round(total / C.length)), sub: `maior: ${esc(topo.nome)}` })}
        ${tile({ ic: 'clock', cls: 'warn', label: 'Atraso médio', valor: `${mediaPond.toLocaleString('pt-BR')} dias`, sub: `maior atraso: ${maior.maior.toLocaleString('pt-BR')} dias`, tip: 'Média dos dias de atraso ponderada pelo valor de cada cobrança.' })}
      </div>
      <div class="grid inad-g">
        <div class="card"><div class="card-head"><span class="ch-ico">${icon('clock', 16)}</span><h3>Por tempo de atraso</h3><div class="tools small muted">toque numa faixa para filtrar</div></div>
          <div class="card-body"><div class="aging-bar" role="img" aria-label="Valor vencido por faixa de atraso">${fx.filter(x => x.total).map(x => `<span data-faixa="${x.k}" style="flex:${x.total};background:${corFaixa(x)}"></span>`).join('')}</div>
          <div class="aging-list">${fx.map(x => `<button class="al-row ${x.qtd ? '' : 'vazio'} ${f.faixa === x.k ? 'on' : ''}" data-faixa="${x.k}" ${x.qtd ? '' : 'disabled'}><span class="sw" style="background:${corFaixa(x)}"></span><span class="al-l">${esc(x.label)}</span><span class="al-q">${plural(x.clientes, 'cliente', 'clientes')} · ${plural(x.qtd, 'cobrança', 'cobranças')}</span><b class="num">${fmt(x.total)}</b><span class="al-p">${fmtPct(total ? (x.total / total) * 100 : 0)}</span></button>`).join('')}</div>
          <div class="grav-resumo">${[['crit', 'Crítico', 'mais de 90 dias'], ['aten', 'Atenção', '31 a 90 dias'], ['rec', 'Recente', 'até 30 dias']].map(([k, l, s]) => { const g = gravidade(k === 'crit' ? 91 : k === 'aten' ? 31 : 1), cs = C.filter(c => g.k === gravidade(c.maior).k); return `<button class="gr ${g.cls}" data-grav="${k}" title="Clientes pelo maior atraso: ${s}"><span class="gr-ico">${icon(g.ic, 16)}</span><span class="gr-l">${l}<small>${s}</small></span><b>${plural(cs.length, 'cliente', 'clientes')}</b><span class="num">${fmt(sum(cs.map(c => c.total)))}</span></button>`; }).join('')}</div></div></div>
        <div class="card"><div class="card-head"><span class="ch-ico">${icon('trendDown', 16)}</span><h3>Maiores devedores</h3><div class="tools small muted">10 maiores</div></div><div class="card-body"><div id="g-top"></div></div></div>
        <div class="card"><div class="card-head"><span class="ch-ico">${icon('calendar', 16)}</span><h3>Vencido por mês de vencimento</h3><div class="tools small muted">últimos 12 meses</div></div><div class="card-body"><div id="g-mes"></div></div></div>
        <div class="card"><div class="card-head"><span class="ch-ico">${icon('card', 16)}</span><h3>Por forma de pagamento</h3></div><div class="card-body"><div id="g-forma"></div></div></div>
      </div>
      <div class="inad-filtros">
        <div class="tabs" style="margin:0;border:0"><button data-aba="cli" class="${f.aba === 'cli' ? 'on' : ''}">${icon('users', 15)} Por cliente</button><button data-aba="cob" class="${f.aba === 'cob' ? 'on' : ''}">${icon('receipt', 15)} Cobranças</button></div>
        <span class="spacer"></span>
        <div class="seg inad-grav" role="group" aria-label="Gravidade">${[['', 'Todos'], ['crit', 'Crítico'], ['aten', 'Atenção'], ['rec', 'Recente']].map(([k, l]) => `<button data-grav="${k}" class="${f.grav === k ? 'on' : ''}">${l}</button>`).join('')}</div>
        <input class="input search" id="iq" placeholder="Cliente, CPF/CNPJ, fatura…" value="${esc(f.q)}">
      </div>
      <div id="inad-filtro-ativo"></div>
      <div id="inad-lista"></div>`;

    // Maiores devedores: barras horizontais, cor da série 1; clique filtra pelo cliente.
    const top = C.slice(0, 10), maxT = top[0].total;
    const hostTop = body.querySelector('#g-top');
    hostTop.innerHTML = `<div class="rank">${top.map((c, i) => { const g = gravidade(c.maior); return `<button class="rk" data-cli="${esc(c.id)}"><span class="rk-n">${i + 1}</span><span class="rk-main"><span class="rk-top"><span class="rk-nome"></span><b class="num">${fmt(c.total)}</b></span><span class="rk-bar"><span style="width:${Math.max(2, (c.total / maxT) * 100)}%"></span></span><span class="rk-sub"><span class="badge ${g.cls} plain">${icon(g.ic, 12)} ${g.label}</span> ${plural(c.qtd, 'cobrança', 'cobranças')} · ${c.maior} dias</span></span></button>`; }).join('')}</div>`;
    hostTop.querySelectorAll('.rk-nome').forEach((el, i) => { el.textContent = top[i].nome; el.title = top[i].nome; });

    // Mês de vencimento (últimos 12 meses; o que for mais antigo entra em "Antes").
    const hoje = today(), meses = [];
    for (let i = 11; i >= 0; i--) { const d = new Date(+hoje.slice(0, 4), +hoje.slice(5, 7) - 1 - i, 1); meses.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); }
    const NOMES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
    const antes = sum(L.filter(c => c.vencimento.slice(0, 7) < meses[0]).map(c => c.valor));
    const labels = (antes ? ['Antes'] : []).concat(meses.map(m => `${NOMES[+m.slice(5) - 1]}/${m.slice(2, 4)}`));
    const vals = (antes ? [antes] : []).concat(meses.map(m => sum(L.filter(c => c.vencimento.slice(0, 7) === m).map(c => c.valor))));
    barChart(body.querySelector('#g-mes'), { labels, series: [{ name: 'Vencido em aberto', values: vals, color: 'var(--neg)' }], height: 210, fmtTip: (v) => fmt(v), label: 'Valor vencido por mês de vencimento' });

    // Forma de pagamento (rosca, cores categóricas em ordem fixa).
    const formas = new Map();
    for (const c of L) formas.set(c.forma, (formas.get(c.forma) || 0) + c.valor);
    donut(body.querySelector('#g-forma'), { items: [...formas.entries()].map(([k, v]) => ({ key: k, label: k, value: v })), centerLabel: 'vencido', max: 5 });

    // Lista (cartões por cliente ou tabela de cobranças) com filtros.
    const lista = body.querySelector('#inad-lista');
    const filtrar = () => {
      const n = norm(f.q);
      let cobs = L.filter(c => (!f.faixa || faixaDe(c.dias).k === f.faixa));
      if (f.cli) cobs = cobs.filter(c => c.clienteId === f.cli);
      if (n) cobs = cobs.filter(c => norm(`${c.nome} ${c.doc} ${c.fatura} ${c.descricao} ${c.email}`).includes(n));
      let cls = porCliente(cobs);
      if (f.grav) { cls = cls.filter(c => gravidade(c.maior).k === f.grav); const ids = new Set(cls.map(c => c.id)); cobs = cobs.filter(c => ids.has(c.clienteId)); }
      const ativo = [f.faixa && FAIXAS.find(x => x.k === f.faixa).label, f.cli && `cliente: ${C.find(c => c.id === f.cli)?.nome || ''}`].filter(Boolean);
      body.querySelector('#inad-filtro-ativo').innerHTML = ativo.length ? `<div class="inad-chip">${icon('filter', 14)} ${esc(ativo.join(' · '))} — ${plural(cls.length, 'cliente', 'clientes')}, ${fmt(sum(cobs.map(c => c.valor)))} <button class="btn sm ghost" data-act="limpar">${icon('x', 14)} Limpar</button></div>` : '';
      if (f.aba === 'cli') desenharClientes(lista, cls);
      else desenharCobrancas(lista, cobs);
      ctx.rows = cobs;
    };
    ctx.filtrar = filtrar;
    body.querySelector('#iq').addEventListener('input', (e) => { f.q = e.target.value; filtrar(); });
    filtrar();
  };

  const desenharClientes = (host, cls) => {
    if (!cls.length) { host.innerHTML = emptyState({ ico: 'search', title: 'Nenhum cliente com esses filtros' }); return; }
    const MAX = 60;
    host.innerHTML = `<div class="inad-cards">${cls.slice(0, MAX).map((c, i) => {
      const g = gravidade(c.maior), wa = c.telefone ? waLink(c.telefone) : '';
      return `<div class="card ic ${g.k}" data-i="${i}">
        <div class="ic-head"><span class="ic-av">${esc(iniciais(c.nome))}</span><div class="ic-id"><div class="ic-nome"></div><div class="ic-doc">${c.doc ? esc(docFmt(c.doc)) : '<span class="subtle">sem CPF/CNPJ</span>'}</div></div><span class="badge ${g.cls} plain">${icon(g.ic, 12)} ${g.label}</span></div>
        <div class="ic-val"><b class="num">${fmt(c.total)}</b><span>${plural(c.qtd, 'cobrança vencida', 'cobranças vencidas')}</span></div>
        <div class="ic-meta"><span title="Maior atraso">${icon('clock', 14)} ${c.maior.toLocaleString('pt-BR')} dias</span><span title="Vencimento mais antigo">${icon('calendar', 14)} desde ${esc(fmtDate(c.maisAntigo))}</span></div>
        <div class="ic-acts">
          ${c.telefone ? `<a class="btn sm" href="tel:+${c.telefone.length >= 12 ? c.telefone : '55' + c.telefone}" title="Ligar">${icon('phone', 14)} ${esc(telFmt(c.telefone))}</a>` : ''}
          ${wa ? `<a class="btn sm" href="${wa}" target="_blank" rel="noopener" title="Abrir conversa no WhatsApp (nada é enviado automaticamente)">${icon('link', 14)} WhatsApp</a>` : ''}
          ${c.email ? `<a class="btn sm" href="mailto:${esc(c.email)}" title="${esc(c.email)}">${icon('mail', 14)} E-mail</a>` : ''}
          <button class="btn sm ghost" data-ver="${i}">${icon('eye', 14)} Ver cobranças</button>
        </div></div>`;
    }).join('')}</div>${cls.length > MAX ? `<p class="small muted" style="margin-top:10px">Mostrando os ${MAX} maiores de ${cls.length}. Use a busca ou a aba Cobranças para ver todos.</p>` : ''}`;
    host.querySelectorAll('.ic-nome').forEach((el, i) => { el.textContent = cls[i].nome; el.title = cls[i].nome; });
    host.querySelectorAll('[data-ver]').forEach(b => b.onclick = () => abrirCliente(cls[+b.dataset.ver]));
  };

  const desenharCobrancas = (host, cobs) => {
    host.innerHTML = '<div class="card"><div id="tb"></div></div>';
    const t = new DataTable(host.querySelector('#tb'), {
      pageSize: 50, sortKey: 'dias', sortDir: -1, compact: true,
      columns: [
        { key: 'nome', label: 'Cliente', render: c => `<div class="desc-cell"><div class="d1">${esc(c.nome)}</div><div class="d2">${esc(docFmt(c.doc))}${c.descricao ? ' · ' + esc(c.descricao) : ''}</div></div>` },
        { key: 'fatura', label: 'Fatura', render: c => `<code>${esc(c.fatura)}</code>` },
        { key: 'vencimento', label: 'Vencimento', render: c => fmtDate(c.vencimento) },
        { key: 'dias', label: 'Atraso', num: true, render: c => { const g = gravidade(c.dias); return `<span class="badge ${g.cls} plain">${icon(g.ic, 12)} ${c.dias} d</span>`; } },
        { key: 'forma', label: 'Forma', render: c => `${esc(c.forma)}${c.parcela ? ` <span class="subtle">· parc. ${esc(c.parcela)}</span>` : ''}` },
        { key: 'valor', label: 'Valor', num: true, render: c => `<span class="num neg">${fmt(c.valor)}</span>` },
        { key: 'link', label: '', nosort: true, cls: 'actions', render: c => c.link ? `<a class="btn sm ghost" href="${esc(c.link)}" target="_blank" rel="noopener" title="Abrir a fatura no Asaas">${icon('link', 14)} Fatura</a>` : '' },
      ],
      empty: emptyState({ ico: 'search', title: 'Nenhuma cobrança com esses filtros' }),
    });
    t.setRows(cobs);
  };

  const abrirCliente = (c) => { f.cli = c.id; f.aba = 'cob'; ctx.el.querySelectorAll('[data-aba]').forEach(b => b.classList.toggle('on', b.dataset.aba === 'cob')); ctx.filtrar(); ctx.el.querySelector('#inad-filtro-ativo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

  const avisos = (d) => [
    d.ambiente === 'teste' ? notice('warn', '<b>Ambiente de teste (sandbox)</b> — estes não são os clientes reais.') : '',
    d.semContato ? notice('info', 'Para mostrar <b>telefone e e-mail</b> dos clientes (e liberar o painel aos gestores), cole o Worker novo do Asaas no Cloudflare.') : '',
    d.truncado ? notice('warn', 'Há cobranças vencidas demais para uma busca só; parte ficou de fora.') : '',
    `<p class="small muted inad-upd">${icon('cloud', 14)} Asaas ${d.ambiente === 'producao' ? '(conta real)' : ''} · atualizado ${esc(fmtDateTime(d.geradoEm))}</p>`,
  ].join('');

  ctx.el.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-faixa]');
    if (!b || !ctx.el.contains(b)) return;
    if (b.dataset.act === 'atualizar') { b.disabled = true; try { desenhar(await carregar(true)); toast('Atualizado com o Asaas.', 'ok'); } catch (err) { toast(err.message || String(err), 'err', 7000); } b.disabled = false; return; }
    if (b.dataset.act === 'limpar') { f.faixa = ''; f.cli = ''; ctx.el.querySelectorAll('.al-row').forEach(x => x.classList.remove('on')); ctx.filtrar(); return; }
    if (b.dataset.faixa) { f.faixa = f.faixa === b.dataset.faixa ? '' : b.dataset.faixa; ctx.el.querySelectorAll('.al-row').forEach(x => x.classList.toggle('on', x.dataset.faixa === f.faixa)); ctx.filtrar(); return; }
    if (b.dataset.cli) { const c = porCliente(cache.cobrancas).find(x => x.id === b.dataset.cli); if (c) abrirCliente(c); return; }
    if (b.dataset.aba) { f.aba = b.dataset.aba; ctx.el.querySelectorAll('[data-aba]').forEach(x => x.classList.toggle('on', x === b)); ctx.filtrar(); return; }
    if (b.dataset.grav !== undefined) { f.grav = f.grav === b.dataset.grav && b.classList.contains('gr') ? '' : b.dataset.grav; ctx.el.querySelectorAll('[data-grav]').forEach(x => x.classList.toggle('on', x.dataset.grav === f.grav && (f.grav !== '' || !x.classList.contains('gr')))); ctx.filtrar(); if (b.classList.contains('gr')) ctx.el.querySelector('.inad-filtros')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  });
  // Dica ao passar sobre a barra de faixas.
  ctx.el.addEventListener('pointermove', (e) => {
    const s = e.target.closest('.aging-bar [data-faixa]');
    if (!s) return;
    const fa = FAIXAS.find(x => x.k === s.dataset.faixa), it = cache.cobrancas.filter(c => faixaDe(c.dias) === fa);
    showTip(e, fa.label, [{ color: corFaixa(fa), value: fmt(sum(it.map(c => c.valor))), name: plural(it.length, 'cobrança', 'cobranças') }]);
  });
  ctx.el.addEventListener('pointerout', (e) => { if (e.target.closest('.aging-bar')) hideTip(); });

  bindExport(ctx.el, () => ({ titulo: 'Inadimplentes Asaas', periodo: `vencidas até ${fmtDate(today())}`, cols: [
    { label: 'Cliente', value: c => c.nome }, { label: 'CPF/CNPJ', value: c => docFmt(c.doc) }, { label: 'Telefone', value: c => telFmt(c.telefone) }, { label: 'E-mail', value: c => c.email },
    { label: 'Fatura', value: c => c.fatura }, { label: 'Vencimento', type: 'date', value: c => c.vencimento }, { label: 'Dias de atraso', value: c => c.dias },
    { label: 'Forma', value: c => c.forma }, { label: 'Descrição', value: c => c.descricao }, { label: 'Valor', type: 'money', value: c => c.valor }, { label: 'Link', value: c => c.link }], rows: ctx.rows || [] }));

  try { desenhar(await carregar(false)); }
  catch (err) { body.innerHTML = notice('err', `<b>Não foi possível buscar no Asaas.</b> ${esc(err.message || String(err))}`); }
}
