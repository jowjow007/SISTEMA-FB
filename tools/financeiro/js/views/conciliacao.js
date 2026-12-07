// Conciliação bancária: três painéis, sugestões com pontuação, resolução de linhas e divergências.

import * as db from '../lib/db.js';
import { esc, norm, uid } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, fmtPct } from '../lib/money.js';
import { today, fmtDate, fmtDateShort, diffDays, fmtDateTime, addDays } from '../lib/dates.js';
import { toast, toastErr, modal, confirmDialog, field, options, statusBadge, emptyState, notice, infoTip, combobox } from '../lib/ui.js';
import { can } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import * as E from '../recon/engine.js';
import { aplicarRegras } from '../domain/regras.js';
import { catByCodigo } from '../domain/seed.js';
import { salvarPessoa, matchPessoa } from '../domain/cadastros.js';
import { app, pageHead, money, contasOptions, categoriasOptions, nomeConta, nomePessoa, pessoasItems } from './common.js';

export async function conciliacao(ctx) {
  if (!can('conciliacao.executar') && !can('relatorio.gerencial')) throw new db.PermissionError('Sem acesso à conciliação.');
  const contas = db.all('contas').filter(c => c.ativa !== false && c.tipo !== 'cartao');
  if (!contas.length) { ctx.el.innerHTML = pageHead('Conciliação bancária') + emptyState({ ico: 'bank', title: 'Cadastre uma conta financeira', action: '<a class="btn primary" href="#/cad-contas">Cadastrar conta</a>' }); return; }
  const pend = (id) => db.all('extrato').filter(l => l.contaId === id && l.status === 'pendente').length;
  const conta = contas.find(c => c.id === ctx.params.conta) || contas.slice().sort((a, b) => pend(b.id) - pend(a.id))[0];
  const st = { selMov: new Set(), selLin: new Set(), qMov: '', qLin: '', sugestoes: null, todoPeriodo: ctx.params.todos !== '0' };
  const editavel = can('conciliacao.executar');
  const render = () => {
    const { inicio, fim } = app.periodo;
    const dentro = (d) => st.todoPeriodo || (d >= inicio && d <= fim);
    // Em “todo o histórico”, os lançamentos internos ficam limitados ao intervalo coberto pelos extratos
    // (a partir de 10 dias antes da primeira linha, por compensações, até a última linha importada).
    const datasExt = db.all('extrato').filter(l => l.contaId === conta.id).map(l => l.data).sort();
    const faixa = st.todoPeriodo && datasExt.length ? [addDays(datasExt[0], -10), datasExt[datasExt.length - 1]] : null;
    const dentroMov = (d) => faixa ? (d >= faixa[0] && d <= faixa[1]) : dentro(d);
    const movs = E.movimentosPendentes(conta.id).filter(m => dentroMov(m.data) && (!st.qMov || norm(`${m.descricao} ${nomePessoa(m.pessoaId)} ${fmt(m.valor)}`).includes(norm(st.qMov)))).sort((a, b) => a.data < b.data ? -1 : 1);
    const linhas = E.linhasPendentes(conta.id).filter(l => dentro(l.data) && (!st.qLin || norm(`${l.descricao} ${fmt(l.valor)}`).includes(norm(st.qLin)))).sort((a, b) => a.data < b.data ? -1 : 1);
    const res = E.resumo(conta.id, st.todoPeriodo ? (faixa ? faixa[0] : null) : inicio, st.todoPeriodo ? (faixa ? faixa[1] : null) : fim);
    const selM = [...st.selMov].map(id => db.get('movimentos', id)).filter(Boolean);
    const selL = [...st.selLin].map(id => db.get('extrato', id)).filter(Boolean);
    const sM = sum(selM.map(m => m.valor)), sL = sum(selL.map(l => l.valor));
    ctx.el.innerHTML = `${pageHead('Conciliação bancária', `Confronte os lançamentos internos com o extrato importado. Pagamento registrado ≠ conciliado: só é conciliado o que foi confirmado no extrato. ${infoTip('Correspondências inequívocas podem ser conciliadas automaticamente se a opção estiver habilitada em Configurações. Casos ambíguos sempre exigem revisão humana.')}`,
      `<a class="btn" href="#/importar-extratos">${icon('upload', 16)} Importar extrato</a>${editavel ? `<button class="btn" data-a="sugerir">${icon('sparkles', 16)} Sugerir correspondências</button><button class="btn" data-a="auto">${icon('zap', 16)} Conciliar automáticas</button>` : ''}<button class="btn primary" data-a="divergencias">${icon('alert', 16)} Resolver divergências</button>`)}
      <div class="filters"><select class="select" id="conta">${options(contas.map(c => ({ value: c.id, label: `${c.nome}${pend(c.id) ? ` (${pend(c.id)} pendentes)` : ''}` })), conta.id)}</select><label class="switch small"><input type="checkbox" id="todo" ${st.todoPeriodo ? 'checked' : ''}> Todo o histórico (desmarque para usar o período do topo)</label></div>
      <div class="stat-mini" style="margin-bottom:14px">
        <div class="sm"><div class="l">Linhas importadas</div><div class="v">${res.linhas}</div></div>
        <div class="sm pos"><div class="l">Conciliado</div><div class="v">${fmt(res.totalConciliado)}</div></div>
        <div class="sm warn"><div class="l">Pendente (${res.pendentes})</div><div class="v">${fmt(res.totalPendente)}</div></div>
        <div class="sm info"><div class="l">% conciliado/justificado</div><div class="v">${fmtPct(res.percentual)}</div></div>
        <div class="sm"><div class="l">Lançamentos sem extrato</div><div class="v">${res.movimentosSemExtrato}</div></div>
        ${res.saldo ? `<div class="sm ${res.saldo.diferenca ? 'neg' : 'pos'}"><div class="l">Saldo extrato × sistema (${fmtDateShort(res.saldo.data)})</div><div class="v" style="font-size:14px">${fmt(res.saldo.valor)} × ${fmt(res.saldo.calculado)}</div><div class="small ${res.saldo.diferenca ? 'neg' : 'pos'}">${res.saldo.diferenca ? `Diferença a investigar: ${fmt(res.saldo.diferenca)}` : 'Saldos conferem'}</div></div>` : '<div class="sm"><div class="l">Saldo informado</div><div class="v" style="font-size:14px">sem extrato</div></div>'}
      </div>
      <div class="recon">
        <div class="card"><div class="card-head"><div><h3>Registros internos</h3><div class="sub">${movs.length} não conciliado(s)${faixa ? ` · de ${fmtDateShort(faixa[0])} a ${fmtDateShort(faixa[1])}` : ''}</div></div></div>
          <div style="padding:0 12px 8px"><input class="input" id="qm" placeholder="Filtrar…" value="${esc(st.qMov)}"></div>
          <div class="list-scroll">${movs.map(m => `<div class="rc-item ${st.selMov.has(m.id) ? 'sel' : ''}" data-mov="${m.id}"><input type="checkbox" class="check" ${st.selMov.has(m.id) ? 'checked' : ''} ${editavel ? '' : 'disabled'}><div style="min-width:0"><div class="rc-d"></div><div class="rc-s">${fmtDate(m.data)} · ${esc(m.tipo === 'transferencia' ? 'Transferência' : nomePessoa(m.pessoaId) || (m.rateio?.[0] ? L.nomeCategoria(m.rateio[0].categoriaId, false) : m.tipo))}</div></div><b class="num ${m.valor < 0 ? 'neg' : 'pos'}">${fmt(m.valor)}</b></div>`).join('') || `<div class="empty"><p>Nenhum lançamento pendente de conciliação nesta conta.</p></div>`}</div></div>
        <div class="card"><div class="card-head"><div><h3>Extrato importado</h3><div class="sub">${linhas.length} pendente(s)</div></div></div>
          <div style="padding:0 12px 8px"><input class="input" id="ql" placeholder="Filtrar…" value="${esc(st.qLin)}"></div>
          <div class="list-scroll">${linhas.map(l => `<div class="rc-item ${st.selLin.has(l.id) ? 'sel' : ''}" data-lin="${l.id}"><input type="checkbox" class="check" ${st.selLin.has(l.id) ? 'checked' : ''} ${editavel ? '' : 'disabled'}><div style="min-width:0"><div class="rc-d"></div><div class="rc-s">${fmtDate(l.data)}${l.tipoOriginal ? ' · ' + esc(l.tipoOriginal) : ''}</div></div><b class="num ${l.valor < 0 ? 'neg' : 'pos'}">${fmt(l.valor)}</b></div>`).join('') || `<div class="empty"><p>Nenhuma linha de extrato pendente. ${res.linhas ? '' : 'Importe o extrato desta conta.'}</p></div>`}</div></div>
        <div class="card rc-detail"><div class="card-head"><h3>Correspondência e detalhes</h3></div><div class="card-body" style="overflow-y:auto">
          <table class="t compact" style="margin-bottom:10px"><tbody><tr><td>Internos selecionados (${selM.length})</td><td class="num"><b>${fmt(sM)}</b></td></tr><tr><td>Extrato selecionado (${selL.length})</td><td class="num"><b>${fmt(sL)}</b></td></tr><tr><td>Diferença</td><td class="num"><b class="${sM === sL ? 'pos' : 'neg'}">${fmt(sL - sM)}</b></td></tr></tbody></table>
          ${editavel ? `<div class="row" style="margin-bottom:12px"><button class="btn success" data-a="conciliar" ${selM.length && selL.length && sM === sL ? '' : 'disabled'}>${icon('link', 15)} Conciliar selecionados</button>${selL.length === 1 && !selM.length ? `<button class="btn" data-a="resolver">${icon('plus', 15)} Resolver linha</button>` : ''}${selL.length > 1 && !selM.length ? `<button class="btn" data-a="lote">${icon('plus', 15)} Criar lançamentos</button>` : ''}${selL.length ? `<button class="btn ghost" data-a="ignorar">${icon('eyeOff', 15)} Ignorar</button>` : ''}${selM.length || selL.length ? `<button class="btn ghost" data-a="limpar">Limpar</button>` : ''}</div>` : ''}
          ${selM.length && selL.length && sM !== sL ? notice('warn', `As somas diferem em ${fmt(sL - sM)}. Identifique a causa (tarifa, juros, desconto, estorno, outro lançamento) e registre-a antes de conciliar.`) : ''}
          <div id="cand"></div>
          <h4 style="margin:14px 0 6px">Sugestões ${st.sugestoes ? `(${st.sugestoes.length})` : ''}</h4>
          <div id="sug">${st.sugestoes ? '' : `<p class="small muted">Clique em “Sugerir correspondências” para o motor analisar valores, datas, identificadores, descrições e CPF/CNPJ.</p>`}</div>
          <h4 style="margin:14px 0 6px">Conciliações recentes</h4><div id="recentes"></div>
        </div></div>
      </div>`;
    ctx.el.querySelectorAll('[data-mov] .rc-d').forEach(el => { el.textContent = db.get('movimentos', el.closest('[data-mov]').dataset.mov)?.descricao || ''; });
    ctx.el.querySelectorAll('[data-lin] .rc-d').forEach(el => { el.textContent = db.get('extrato', el.closest('[data-lin]').dataset.lin)?.descricao || ''; });
    // Candidatos para a linha selecionada
    if (selL.length === 1 && !selM.length) {
      const c = E.candidatos(selL[0], E.movimentosPendentes(conta.id)).slice(0, 5);
      ctx.el.querySelector('#cand').innerHTML = c.length ? `<h4 style="margin:4px 0 6px">Candidatos para a linha selecionada</h4>${c.map(x => `<div class="alert-item info"><span class="score ${x.score >= 90 ? 'hi' : x.score >= 70 ? 'mid' : 'lo'}">${x.score}%</span><div style="flex:1;min-width:0"><div style="font-weight:600" class="ellipsis">${esc(x.mov.descricao)}</div><div class="small muted">${fmtDate(x.mov.data)} · ${fmt(x.mov.valor)} · ${esc(x.motivos.join(', '))}${x.divergencias.length ? ` · <span class="neg">${esc(x.divergencias.join('; '))}</span>` : ''}</div></div>${editavel && x.mov.valor === selL[0].valor ? `<button class="btn sm success" data-par="${x.mov.id}">Conciliar</button>` : ''}</div>`).join('')}` : `<p class="small muted">Nenhum lançamento interno corresponde a esta linha. Use “Resolver linha” para criar o lançamento, baixar uma conta em aberto ou marcar como transferência.</p>`;
      ctx.el.querySelectorAll('[data-par]').forEach(b => b.onclick = () => run(async () => { await E.conciliar({ linhas: selL, movs: [db.get('movimentos', b.dataset.par)], score: null }); st.selLin.clear(); toast('Conciliado.', 'ok'); }));
    }
    if (st.sugestoes) {
      const sug = st.sugestoes.filter(s => s.linhas.every(l => db.get('extrato', l.id)?.status === 'pendente') && s.movs.every(m => !db.get('movimentos', m.id)?.conciliacaoId));
      ctx.el.querySelector('#sug').innerHTML = sug.length ? sug.slice(0, 40).map((s, k) => `<div class="alert-item ${s.score >= 90 ? 'info' : 'warn'}"><span class="score ${s.score >= 90 ? 'hi' : s.score >= 70 ? 'mid' : 'lo'}">${s.score}%</span><div style="flex:1;min-width:0"><div class="small"><b>${s.tipo}</b> · extrato: ${s.linhas.map(l => `${fmtDateShort(l.data)} ${esc(l.descricao.slice(0, 40))} (${fmt(l.valor)})`).join(' + ')}</div><div class="small muted">interno: ${s.movs.map(m => `${fmtDateShort(m.data)} ${esc((m.descricao || '').slice(0, 40))} (${fmt(m.valor)})`).join(' + ')}</div><div class="small">${esc(s.motivos.join(', '))}${s.divergencias.length ? ` · <span class="neg">${esc(s.divergencias.join('; '))}</span>` : ''}</div></div>${editavel ? `<button class="btn sm success" data-sug="${k}">Aceitar</button>` : ''}</div>`).join('') + (sug.length ? `${editavel ? `<button class="btn sm" data-a="aceitar-altas" style="margin-top:8px">Aceitar todas com 90% ou mais, sem divergência</button>` : ''}` : '') : '<p class="small muted">Nenhuma sugestão pendente.</p>';
      ctx.el.querySelectorAll('[data-sug]').forEach(b => b.onclick = () => run(async () => { const s = sug[+b.dataset.sug]; await E.conciliar({ linhas: s.linhas.map(l => db.get('extrato', l.id)), movs: s.movs.map(m => db.get('movimentos', m.id)), score: s.score }); toast('Correspondência aceita.', 'ok'); }));
      ctx.el.querySelector('[data-a="aceitar-altas"]')?.addEventListener('click', () => run(async () => {
        const ops = [];
        for (const s of sug.filter(s => s.score >= 90 && !s.divergencias.length && !s.ambigua)) ops.push(...E.opsConciliar({ linhas: s.linhas.map(l => db.get('extrato', l.id)), movs: s.movs.map(m => db.get('movimentos', m.id)), score: s.score }).ops);
        if (!ops.length) { toast('Nenhuma sugestão elegível.', 'warn'); return; }
        await db.commit(ops, { perm: 'conciliacao.executar', acao: 'Conciliação em lote (sugestões aceitas)' });
        toast('Sugestões aceitas.', 'ok');
      }));
    }
    const rec = db.all('conciliacoes').filter(c => c.contaId === conta.id).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm)).slice(0, 8);
    ctx.el.querySelector('#recentes').innerHTML = rec.length ? rec.map(c => `<div class="alert-item info"><span class="a-ico">${icon('link', 14)}</span><div style="flex:1;min-width:0"><div class="small"><b>${fmt(c.valor)}</b> · ${c.tipo} · ${fmtDate(c.data)} ${c.auto ? '· automática' : ''}</div><div class="small muted">${esc(c.criadoPorNome || '')} · ${fmtDateTime(c.criadoEm)}</div></div>${editavel ? `<button class="btn sm ghost" data-desf="${c.id}" title="Desfazer">${icon('unlink', 14)}</button>` : ''}</div>`).join('') : '<p class="small muted">Nenhuma ainda.</p>';
    ctx.el.querySelectorAll('[data-desf]').forEach(b => b.onclick = async () => { const r = await confirmDialog({ title: 'Desfazer conciliação', message: 'Os itens voltam a ficar pendentes.', justificativa: true, confirmLabel: 'Desfazer' }); if (r.ok) run(async () => { await E.desfazerConciliacao(b.dataset.desf, r.justificativa); toast('Conciliação desfeita.', 'ok'); }); });
    // Eventos
    ctx.el.querySelector('#conta').onchange = (e) => { location.hash = `#/conciliacao?conta=${e.target.value}`; };
    ctx.el.querySelector('#todo').onchange = (e) => { st.todoPeriodo = e.target.checked; render(); };
    const qm = ctx.el.querySelector('#qm'), ql = ctx.el.querySelector('#ql');
    const refoco = (sel) => { const i = ctx.el.querySelector(sel); i.focus(); i.selectionStart = i.selectionEnd = i.value.length; };
    qm.oninput = deb(() => { st.qMov = qm.value; render(); refoco('#qm'); });
    ql.oninput = deb(() => { st.qLin = ql.value; render(); refoco('#ql'); });
    if (editavel) {
      ctx.el.querySelectorAll('[data-mov]').forEach(el => el.onclick = () => { const id = el.dataset.mov; st.selMov.has(id) ? st.selMov.delete(id) : st.selMov.add(id); render(); });
      ctx.el.querySelectorAll('[data-lin]').forEach(el => el.onclick = () => { const id = el.dataset.lin; st.selLin.has(id) ? st.selLin.delete(id) : st.selLin.add(id); render(); });
    }
    ctx.el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'sugerir') { st.sugestoes = E.sugerir(conta.id); render(); toast(`${st.sugestoes.length} sugestão(ões) encontrada(s).`, 'ok'); }
      if (a === 'auto') run(async () => {
        const habil = db.getConfig('geral', {}).autoConciliar;
        if (!habil) { const r = await confirmDialog({ title: 'Conciliação automática', message: 'A conciliação automática está desabilitada nas configurações. Executar agora, uma única vez, apenas para correspondências inequívocas (100% de identificador ou ≥ 95% sem concorrentes e sem divergência)?', confirmLabel: 'Executar' }); if (!r.ok) return; }
        const n = await E.autoConciliar(conta.id);
        toast(n ? `${n} conciliação(ões) automática(s).` : 'Nenhuma correspondência inequívoca encontrada.', n ? 'ok' : 'info');
      });
      if (a === 'conciliar') run(async () => { await E.conciliar({ linhas: selL, movs: selM }); st.selMov.clear(); st.selLin.clear(); toast('Conciliado.', 'ok'); });
      if (a === 'resolver') resolverLinha(selL[0], () => { st.selLin.clear(); });
      if (a === 'lote') criarEmLote(selL, () => { st.selLin.clear(); });
      if (a === 'ignorar') run(async () => { const r = await confirmDialog({ title: 'Ignorar linhas do extrato', message: 'Marque como ignoradas somente linhas que não devem gerar lançamento (ex.: movimentação já tratada em outra conta). Informe o motivo.', justificativa: true, confirmLabel: 'Ignorar' }); if (r.ok) { await E.ignorarLinhas([...st.selLin], r.justificativa); st.selLin.clear(); toast('Linhas ignoradas.', 'ok'); } });
      if (a === 'limpar') { st.selMov.clear(); st.selLin.clear(); render(); }
      if (a === 'divergencias') divergenciasModal(conta.id);
    });
  };
  const run = async (fn) => { try { await fn(); } catch (e) { toastErr(e); } };
  ctx.keepOnChange = true;
  ctx.onDataChange = () => render();
  render();
}
function deb(fn) { let t; return () => { clearTimeout(t); t = setTimeout(fn, 250); }; }

/** Resolve uma linha de extrato pendente: conciliar, baixar título, criar lançamento, transferência ou ignorar. */
export function resolverLinha(l, onDone) {
  if (!l) return;
  if (l.status !== 'pendente') { toast(`Linha ${l.status === 'conciliado' ? 'já conciliada' : 'ignorada'}.`, 'info'); return; }
  if (!can('conciliacao.executar')) { toast('Sem permissão para conciliar.', 'err'); return; }
  const entrada = l.valor > 0;
  const cands = E.candidatos(l, E.movimentosPendentes(l.contaId)).filter(c => c.mov.valor === l.valor).slice(0, 5);
  const abertos = db.all('titulos').filter(t => t.natureza === (entrada ? 'receber' : 'pagar')).map(t => ({ t, i: L.infoTitulo(t) })).filter(x => x.i.aberto && x.i.saldo > 0 && x.t.status !== 'aguardando_aprovacao')
    .sort((a, b) => (a.i.saldo === Math.abs(l.valor) ? 0 : 1) - (b.i.saldo === Math.abs(l.valor) ? 0 : 1) || Math.abs(diffDays(a.t.vencimento, l.data)) - Math.abs(diffDays(b.t.vencimento, l.data))).slice(0, 30);
  const regra = aplicarRegras({ descricao: l.descricao, valor: l.valor, tipoOriginal: l.tipoOriginal, contaId: l.contaId, fonte: l.fonte });
  const outras = db.all('extrato').filter(o => o.contaId !== l.contaId && o.status === 'pendente' && o.valor === -l.valor && Math.abs(diffDays(o.data, l.data)) <= 5);
  const m = modal({
    title: 'Resolver movimentação do extrato', size: 'lg',
    body: `<div class="notice info" style="margin-bottom:12px">${icon('bank', 18)}<div><b class="ld"></b><br>${fmtDate(l.data)} · ${esc(nomeConta(l.contaId))} · <b class="${entrada ? 'pos' : 'neg'}">${fmt(l.valor)}</b>${l.tipoOriginal ? ` · ${esc(l.tipoOriginal)}` : ''}</div></div>
      <div class="tabs" role="tablist">${[['criar', entrada ? 'Criar receita' : 'Criar despesa'], ['baixar', `Baixar conta em aberto (${abertos.length})`], ['conciliar', `Conciliar com lançamento (${cands.length})`], ['transf', 'Transferência'], ['ignorar', 'Ignorar']].map(([k, lb], i) => `<button class="${i === 0 ? 'on' : ''}" data-tab="${k}">${lb}</button>`).join('')}</div>
      <div data-pane="criar"><div class="form-grid">
        ${regra ? `<div class="field">${notice('ok', `Regra aplicável: “${esc(regra.regra.nome)}”.`)}</div>` : ''}
        ${field('Descrição', `<input class="input" id="r-desc">`, { req: true, cls: 'c8' })}
        ${field('Categoria', `<select class="select" id="r-cat">${categoriasOptions(entrada ? 'receita' : 'despesa', regra?.acao?.categoriaId || '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c4' })}
        <div class="field c6"><label>${entrada ? 'Cliente / pagador' : 'Fornecedor / favorecido'}</label><div id="r-pes"></div></div>
        <div class="field c6"><label class="switch" style="margin-top:26px"><input type="checkbox" id="r-regra"> Criar regra para as próximas linhas iguais</label></div>
      </div></div>
      <div data-pane="baixar" class="hidden">${abertos.length ? `<div class="table-wrap" style="max-height:340px"><table class="t compact"><thead><tr><th></th><th>Vencimento</th><th>Descrição</th><th class="num">Em aberto</th></tr></thead><tbody>${abertos.map(x => `<tr><td><input type="radio" name="tit" value="${x.t.id}" ${x.i.saldo === Math.abs(l.valor) ? '' : ''}></td><td>${fmtDate(x.t.vencimento)}</td><td class="desc-cell"><div class="d1">${esc(x.t.descricao)}</div><div class="d2">${esc(nomePessoa(x.t.pessoaId))}</div></td><td class="num ${x.i.saldo === Math.abs(l.valor) ? 'pos' : ''}">${fmt(x.i.saldo)}</td></tr>`).join('')}</tbody></table></div><p class="small muted" style="margin-top:6px">Valor do extrato acima do saldo = juros/multa; abaixo = recebimento parcial.</p>` : '<p class="muted">Nenhuma conta em aberto.</p>'}</div>
      <div data-pane="conciliar" class="hidden">${cands.length ? cands.map(c => `<label class="alert-item info" style="cursor:pointer"><input type="radio" name="mov" value="${c.mov.id}"><span class="score ${c.score >= 90 ? 'hi' : 'mid'}">${c.score}%</span><div style="flex:1"><div style="font-weight:600">${esc(c.mov.descricao)}</div><div class="small muted">${fmtDate(c.mov.data)} · ${esc(c.motivos.join(', '))}</div></div></label>`).join('') : '<p class="muted">Nenhum lançamento interno pendente com o mesmo valor nesta conta.</p>'}</div>
      <div data-pane="transf" class="hidden"><div class="form-grid">
        ${notice('info', 'Movimentação entre contas próprias: não é receita nem despesa.')}
        ${field(entrada ? 'Veio da conta' : 'Foi para a conta', `<select class="select" id="r-contra">${contasOptions(regra?.acao?.contaDestinoId || outras[0]?.contaId || '', { empty: 'Selecione…' })}</select>`, { req: true, cls: 'c6' })}
        ${outras.length ? `<div class="field c6">${notice('ok', `A outra ponta já está no extrato de ${esc(nomeConta(outras[0].contaId))} (${fmtDate(outras[0].data)}) e também será conciliada.`)}</div>` : ''}
      </div></div>
      <div data-pane="ignorar" class="hidden">${field('Motivo', '<textarea class="input" id="r-just" placeholder="Ex.: lançamento tratado na conta X / estorno do próprio banco"></textarea>', { req: true })}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Confirmar', cls: 'primary', icon: 'check', onClick: async (api) => {
      const b = api.body;
      const aba = b.querySelector('.tabs .on').dataset.tab;
      await executar(aba, b);
      toast('Linha resolvida.', 'ok');
      if (onDone) onDone();
    } }],
  });
  m.body.querySelector('.ld').textContent = l.descricao;
  m.body.querySelector('#r-desc').value = l.descricao;
  const sugestPes = matchPessoa({ nome: l.descricao.replace(/^.*?(?:- |para |de )/i, '').replace(/ - [\d./-]+$/, '') });
  const pesBox = combobox(m.body.querySelector('#r-pes'), {
    items: () => pessoasItems(), value: regra?.acao?.pessoaId || (sugestPes.confianca === 'alta' ? sugestPes.pessoa.id : ''),
    onCreate: async (nome) => { const p = await salvarPessoa({ nome, papeis: [entrada ? 'cliente' : 'fornecedor'] }); return { id: p.id, label: p.nome }; },
  });
  m.body.querySelectorAll('[data-tab]').forEach(t => t.onclick = () => {
    m.body.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === t));
    m.body.querySelectorAll('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== t.dataset.tab));
  });
  if (regra?.acao?.tratarComo === 'transferencia') m.body.querySelector('[data-tab="transf"]').click();
  else if (cands.length && cands[0].score >= 90) m.body.querySelector('[data-tab="conciliar"]').click();

  async function executar(aba, b) {
    if (aba === 'conciliar') {
      const id = b.querySelector('input[name="mov"]:checked')?.value;
      if (!id) throw new db.ValidationError('Escolha o lançamento.');
      await E.conciliar({ linhas: [l], movs: [db.get('movimentos', id)] });
    } else if (aba === 'baixar') {
      const id = b.querySelector('input[name="tit"]:checked')?.value;
      if (!id) throw new db.ValidationError('Escolha a conta em aberto.');
      const t = db.get('titulos', id);
      const i = L.infoTitulo(t);
      const valorPago = Math.abs(l.valor);
      const juros = Math.max(0, valorPago - i.saldo);
      const mov = L.novaBaixa(t, { data: l.data, contaId: l.contaId, valorPago, juros, idExterno: l.idExterno || null, refExterna: l.refKey || null, origem: 'conciliacao', saldoAtual: i.saldo });
      const { ops } = E.opsConciliar({ linhas: [l], movs: [mov] });
      await db.commit([{ type: 'put', store: 'movimentos', value: mov }, ...ops], { perm: 'conciliacao.executar', acao: 'Baixa a partir do extrato e conciliação' });
    } else if (aba === 'criar') {
      const cat = b.querySelector('#r-cat').value;
      if (!cat) throw new db.ValidationError('Escolha a categoria.');
      const desc = b.querySelector('#r-desc').value.trim() || l.descricao;
      const ops = opsCriarDaLinha(l, { categoriaId: cat, pessoaId: pesBox.value || null, descricao: desc });
      await db.commit(ops, { perm: 'conciliacao.executar', acao: 'Lançamento criado a partir do extrato' });
      if (b.querySelector('#r-regra').checked) {
        const { salvarRegra } = await import('../domain/regras.js');
        const trecho = l.descricao.replace(/\d{3,}[\d./-]*/g, '').replace(/\s+/g, ' ').trim().slice(0, 50);
        await salvarRegra({ nome: trecho, condicoes: [{ campo: 'descricao', op: 'contem', valor: trecho }, { campo: 'sinal', op: 'igual', valor: entrada ? 'entrada' : 'saida' }], acao: { tratarComo: entrada ? 'receita' : 'despesa', categoriaId: cat, pessoaId: pesBox.value || null }, prioridade: 30 });
      }
    } else if (aba === 'transf') {
      const contra = b.querySelector('#r-contra').value;
      if (!contra) throw new db.ValidationError('Escolha a outra conta.');
      const outra = outras.find(o => o.contaId === contra);
      const tr = L.opsTransferencia({ origemId: entrada ? contra : l.contaId, destinoId: entrada ? l.contaId : contra, valor: Math.abs(l.valor), data: l.data, descricao: l.descricao, origem: 'conciliacao' });
      const legAqui = tr.ops.find(o => o.value.contaId === l.contaId).value;
      const legLa = tr.ops.find(o => o.value.contaId === contra).value;
      const ops = [...tr.ops];
      const c1 = E.opsConciliar({ linhas: [l], movs: [legAqui] });
      ops.push(...c1.ops.filter(o => !(o.store === 'movimentos')));
      legAqui.conciliacaoId = c1.conc.id;
      if (outra) { const c2 = E.opsConciliar({ linhas: [outra], movs: [legLa] }); ops.push(...c2.ops.filter(o => o.store !== 'movimentos')); legLa.conciliacaoId = c2.conc.id; }
      await db.commit(ops, { perm: 'conciliacao.executar', acao: 'Transferência identificada a partir do extrato' });
    } else if (aba === 'ignorar') {
      const j = b.querySelector('#r-just').value.trim();
      if (j.length < 5) throw new db.ValidationError('Informe o motivo.');
      await E.ignorarLinhas([l.id], j);
    }
  }
}

/** Operações para criar título + baixa + conciliação a partir de uma linha do extrato. */
function opsCriarDaLinha(l, { categoriaId, pessoaId, descricao }) {
  const entrada = l.valor > 0;
  const t = L.novoTitulo({ natureza: entrada ? 'receber' : 'pagar', descricao: descricao || l.descricao, valor: Math.abs(l.valor), vencimento: l.data, competencia: l.data, categoriaId, pessoaId, contaPrevistaId: l.contaId, idExterno: l.refKey && !l.refKey.startsWith('asaas:cob:') ? l.refKey : null, origem: 'conciliacao' });
  t.status = 'pendente';
  const mov = L.novaBaixa(t, { data: l.data, contaId: l.contaId, valorPago: Math.abs(l.valor), refExterna: l.refKey || null, idExterno: l.idExterno || null, origem: 'conciliacao', saldoAtual: t.valor });
  const { ops } = E.opsConciliar({ linhas: [l], movs: [mov] });
  mov.conciliacaoId = ops[0].value.id;
  return [{ type: 'put', store: 'titulos', value: t }, { type: 'put', store: 'movimentos', value: mov }, ...ops.filter(o => o.store !== 'movimentos')];
}

/** Cria lançamentos para várias linhas de uma vez (aplicando regras quando houver). */
export function criarEmLote(linhas, onDone) {
  if (!linhas.length) { toast('Nenhuma linha pendente selecionada.', 'warn'); return; }
  const ent = linhas.filter(l => l.valor > 0), sai = linhas.filter(l => l.valor < 0);
  modal({
    title: `Criar ${linhas.length} lançamento(s) a partir do extrato`, size: '',
    body: `<div class="form-grid">${notice('info', 'Linhas cobertas por regras usam a categoria da regra; as demais recebem a categoria escolhida abaixo. Cada lançamento já nasce pago e conciliado com sua linha.')}
      ${ent.length ? field(`Categoria para ${ent.length} entrada(s) sem regra`, `<select class="select" id="ce">${categoriasOptions('receita', catByCodigo('rec.aclassificar')?.id || '')}</select>`, { cls: 'c6' }) : ''}
      ${sai.length ? field(`Categoria para ${sai.length} saída(s) sem regra`, `<select class="select" id="cs">${categoriasOptions('despesa', catByCodigo('desp.aclassificar')?.id || '')}</select>`, { cls: 'c6' }) : ''}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Criar lançamentos', cls: 'primary', onClick: async (api) => {
      const ops = [];
      let n = 0;
      for (const l of linhas) {
        const rg = aplicarRegras({ descricao: l.descricao, valor: l.valor, tipoOriginal: l.tipoOriginal, contaId: l.contaId, fonte: l.fonte });
        if (rg && (rg.acao.tratarComo === 'transferencia' || rg.acao.tratarComo === 'ignorar')) continue;
        const cat = rg?.acao?.categoriaId || (l.valor > 0 ? api.body.querySelector('#ce')?.value : api.body.querySelector('#cs')?.value);
        if (!cat) continue;
        ops.push(...opsCriarDaLinha(l, { categoriaId: cat, pessoaId: rg?.acao?.pessoaId || null, descricao: l.descricao }));
        n++;
      }
      if (!ops.length) throw new db.ValidationError('Nenhuma linha elegível (transferências e itens ignorados por regra devem ser resolvidos individualmente).');
      await db.commit(ops, { perm: 'conciliacao.executar', acao: `Lançamentos criados a partir do extrato (${n})` });
      toast(`${n} lançamento(s) criado(s) e conciliado(s).`, 'ok');
      if (onDone) onDone();
    } }],
  });
}

function divergenciasModal(contaId) {
  const divs = E.divergencias({ contaId });
  const explic = {
    cobranca_sem_registro: 'Uma cobrança consta como recebida no Asaas, mas não há recebimento registrado.',
    credito_sem_origem: 'Entrou dinheiro na conta e o sistema não sabe de onde veio.',
    debito_sem_origem: 'Saiu dinheiro da conta sem lançamento correspondente.',
    lancamento_sem_extrato: 'Há pagamento registrado no sistema que não aparece no extrato do período.',
    saldo_divergente: 'O saldo calculado pelo sistema difere do saldo informado pelo banco/Asaas.',
    duplicidade: 'Dois lançamentos iguais na mesma data e conta.',
    transferencia_como_receita: 'Uma entrada pode ser transferência entre contas próprias registrada como receita (inflaria o faturamento).',
    estorno_nao_refletido: 'O Asaas estornou a cobrança, mas o recebimento continua ativo no sistema.',
    aguardando_credito: 'Pagamento confirmado no Asaas, crédito ainda não identificado no extrato.',
  };
  modal({
    title: 'Resolver divergências', size: 'lg',
    body: divs.length ? `<p class="small muted">${divs.length} situação(ões). Nenhuma diferença é ajustada automaticamente: identifique e registre a causa.</p>${divs.slice(0, 120).map(d => `<div class="alert-item ${d.gravidade}"><span class="a-ico">${icon('alert', 15)}</span><div style="flex:1;min-width:0"><div style="font-weight:650">${esc(d.titulo)}</div><div class="small">${esc(d.detalhe)}</div><div class="small muted">${esc(explic[d.tipo] || '')} <b>O que fazer:</b> ${esc(d.acao || '')}</div></div>${d.tipo === 'credito_sem_origem' || d.tipo === 'debito_sem_origem' ? `<button class="btn sm" data-res="${d.ref}">Resolver</button>` : ''}${d.tipo === 'duplicidade' || d.tipo === 'lancamento_sem_extrato' || d.tipo === 'estorno_nao_refletido' ? `<button class="btn sm" data-mov="${d.ref}">Abrir</button>` : ''}${d.tipo === 'transferencia_como_receita' ? `<button class="btn sm" data-tit="${d.ref}">Abrir</button>` : ''}</div>`).join('')}` : `<div class="empty"><div class="e-ico">${icon('checkCircle', 22)}</div><h4>Nenhuma divergência</h4><p>Saldos e movimentações conferem com os dados importados.</p></div>`,
    footer: [{ label: 'Fechar', cls: 'primary' }],
    onMount: (api) => {
      api.body.querySelectorAll('[data-res]').forEach(b => b.onclick = () => { api.close(); resolverLinha(db.get('extrato', b.dataset.res)); });
      api.body.querySelectorAll('[data-mov]').forEach(b => b.onclick = async () => { api.close(); const { detalheMovimento } = await import('./lancamentos.js'); detalheMovimento(b.dataset.mov); });
      api.body.querySelectorAll('[data-tit]').forEach(b => b.onclick = async () => { api.close(); const { abrirDetalhe } = await import('./lancamentos.js'); abrirDetalhe(b.dataset.tit); });
    },
  });
}
export { uid, addDays, today };
