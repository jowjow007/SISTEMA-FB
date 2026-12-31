// Financeiro FB — inicialização, autenticação, menu, rotas e busca global.

import * as db from './lib/db.js';
import { esc, norm, debounce } from './lib/util.js';
import { icon } from './lib/icons.js';
import { toast, toastErr, modal, field, options, emptyState, deniedState, errorState, val } from './lib/ui.js';
import { today, ym, ymAdd, ymStart, ymEnd, ymLabel, presetPeriod, periodLabel, isValidISO } from './lib/dates.js';
import * as auth from './domain/auth.js';
import { criarEmpresa } from './domain/seed.js';
import { CONFIG_PADRAO } from './domain/seed.js';
import { sincronizarRecorrencias } from './domain/recorrencia.js';
import { app } from './views/common.js';

const VERSAO = '1.0.0-portal';

import { MENU, LABEL, ROTAS, MODULOS } from './rotas.js';
import * as portal from './portal.js';

// ---------------- Inicialização ----------------
// No Portal FB: o login é o do Portal (Firebase Auth); quem entra e com qual perfil vem de
// financeiroAcesso (o dono é sempre sócio); os dados ficam no Firestore do Portal (área travada nas regras).
const root = document.getElementById('app');
let rotaAtual = null, viewCtx = null, sessaoPortal = null;

function telaAviso(titulo, texto, ico = 'shield') {
  root.innerHTML = `<div class="content" style="max-width:620px;margin-top:8vh">${emptyState({ ico, title: titulo, text: texto })}</div>`;
}

async function boot() {
  root.innerHTML = `<div class="boot"><div class="boot-mark">FB</div><div class="boot-text">Conferindo o seu acesso ao Financeiro…</div></div>`;
  try { sessaoPortal = await portal.conectar(); }
  catch (e) {
    if (e instanceof portal.SemAcesso) return telaAviso(e.motivo === 'liberacao' ? 'Acesso ainda não liberado' : 'Financeiro indisponível', e.message);
    return telaAviso('Financeiro indisponível', 'Não foi possível conferir o seu acesso. Verifique a internet e recarregue a página.');
  }
  const txt = root.querySelector('.boot-text');
  if (txt) txt.textContent = 'Carregando os dados do Financeiro…';
  try { await db.init(); }
  catch (e) {
    console.error(e);
    const negado = /permission|insufficient/i.test(String(e?.code || e?.message || ''));
    return telaAviso('Não foi possível carregar os dados', negado
      ? 'O servidor recusou a leitura. Se o Financeiro acabou de ser instalado, falta publicar as regras do Firestore (README-SETUP, seção 17).'
      : 'Verifique a internet e recarregue a página.');
  }
  auth.entrarPortal(sessaoPortal);
  if (auth.can('lancamento.criar')) {
    try {
      const g = db.getConfig('geral');
      if (!g) await db.commit([{ type: 'put', store: 'config', value: { id: 'geral', valor: { ...CONFIG_PADRAO } } }], { semAuditoria: true });
      else {
        const faltam = Object.keys(CONFIG_PADRAO).filter(k => !(k in g));
        if (faltam.length) await db.commit([{ type: 'put', store: 'config', value: { id: 'geral', valor: { ...CONFIG_PADRAO, ...g } } }], { semAuditoria: true });
      }
    } catch (e) { console.warn('Configuração inicial:', e); }
  }
  if (!db.all('empresas', { todasEmpresas: true }).length) {
    if (auth.can('empresa.gerenciar')) return telaPrimeiroAcesso();
    return telaAviso('Financeiro ainda vazio', 'O sócio administrador ainda não fez a configuração inicial do Financeiro.', 'info');
  }
  entrar(auth.usuarioAtual());
}

function authShell(inner) {
  root.innerHTML = `<div class="content" style="max-width:640px;margin-top:5vh"><div class="card" style="padding:26px">${inner}</div></div>`;
}

function telaPrimeiroAcesso() {
  authShell(`<h2 style="margin-top:0">Primeiro acesso ao Financeiro</h2>
    <div class="desc muted" style="margin-bottom:16px">O Financeiro ainda não tem dados. Você pode <b>carregar o arquivo de dados</b> (migração do Meu Dinheiro ou backup) ou começar do zero criando a pessoa jurídica principal.</div>
    <button class="btn primary" id="carregar" style="width:100%;min-height:42px">${icon('upload', 16)} Carregar arquivo de dados</button>
    <input type="file" id="arq" accept=".json,application/json" hidden>
    <hr class="sep">
    <div class="small muted" style="margin-bottom:8px">Ou comece do zero (categorias, centros e formas de pagamento iniciais são criados automaticamente, sem valores):</div>
    <form id="f" class="form-grid" autocomplete="off">
      ${field('Pessoa jurídica', '<input class="input" id="empresa" value="Fonseca e Braga Sociedade de Advogados" required>', { req: true, cls: 'c8' })}
      ${field('CNPJ', '<input class="input" id="cnpj" placeholder="opcional">', { cls: 'c4' })}
      <div class="field"><button class="btn" style="width:100%">Começar do zero</button></div>
    </form>`);
  const arq = document.getElementById('arq');
  document.getElementById('carregar').onclick = () => arq.click();
  arq.onchange = async () => {
    const f = arq.files[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (data?.formato !== 'financeiro-fb-backup' || !data.stores) throw new Error('Este arquivo não é um arquivo de dados do Financeiro FB.');
      telaCarregarDados(data, f.name);
    } catch (err) { toastErr(err instanceof SyntaxError ? new Error('Arquivo ilegível: não é um arquivo de dados do Financeiro FB.') : err); }
    arq.value = '';
  };
  document.getElementById('f').onsubmit = async (e) => {
    e.preventDefault();
    const f = e.target;
    const b = f.querySelector('button'); b.disabled = true;
    try { await criarEmpresa({ nome: val(f, '#empresa'), cnpj: val(f, '#cnpj') }); entrar(auth.usuarioAtual()); }
    catch (err) { toastErr(err); b.disabled = false; }
  };
}

/** Primeiro acesso a partir de um arquivo de dados: confere o conteúdo e grava no banco do Portal. */
function telaCarregarDados(data, nomeArquivo) {
  const st = data.stores;
  const n = (k) => (st[k] || []).length;
  const emps = (st.empresas || []).filter(e => !e.demo);
  const imps = (st.importacoes || []).filter(i => i.status !== 'desfeita');
  authShell(`<h2 style="margin-top:0">Carregar arquivo de dados</h2><div class="desc muted">${esc(nomeArquivo)} · gerado em ${data.geradoEm ? esc(new Date(data.geradoEm).toLocaleString('pt-BR')) : '—'}</div>
    <dl class="dl"><dt>Pessoa jurídica</dt><dd>${emps.map(e => esc(e.nome)).join('<br>') || '—'}</dd>
      <dt>Lançamentos</dt><dd>${n('titulos').toLocaleString('pt-BR')} (${n('movimentos').toLocaleString('pt-BR')} pagamentos/recebimentos)</dd>
      <dt>Cadastros</dt><dd>${n('pessoas').toLocaleString('pt-BR')} pessoas · ${n('contas')} contas · ${n('categorias')} categorias</dd>
      ${imps.length ? `<dt>Importações</dt><dd>${imps.map(i => `${esc(i.tipoLabel || i.tipo)} — ${esc(i.arquivoNome)}`).join('<br>')}</dd>` : ''}</dl>
    <div class="notice info" style="margin-top:12px">${icon('info', 18)}<div>Os dados vão para o banco do Portal, numa área que só você e as pessoas que você liberar podem abrir. Pode levar alguns minutos.</div></div>
    <div class="progress" id="prog" style="margin-top:12px;display:none"><div class="small muted" id="prog-t"></div></div>
    <div class="row" style="margin-top:16px"><button class="btn ghost" id="voltar">Voltar</button><span class="spacer"></span><button class="btn primary" id="gravar">Carregar estes dados</button></div>`);
  document.getElementById('voltar').onclick = () => telaPrimeiroAcesso();
  document.getElementById('gravar').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true; b.textContent = 'Carregando…';
    document.getElementById('voltar').disabled = true;
    const prog = document.getElementById('prog'), pt = document.getElementById('prog-t');
    prog.style.display = '';
    try {
      if (db.all('empresas', { todasEmpresas: true }).length) throw new Error('O Financeiro já tem dados. Para substituir, use Administração › Backup e exportação.');
      await db.importAll(data, { onProgress: (feito, total) => { pt.textContent = `Gravando… ${Math.round(feito / Math.max(1, total) * 100)}%`; } });
      toast('Dados carregados.', 'ok');
      entrar(auth.usuarioAtual());
    } catch (err) { toastErr(err); b.disabled = false; b.textContent = 'Carregar estes dados'; document.getElementById('voltar').disabled = false; }
  };
}

let ouvindo = false;
async function entrar(u) {
  const emps = auth.empresasDoUsuario();
  if (!emps.length) { root.innerHTML = `<div class="content">${deniedState('Seu acesso não inclui nenhuma pessoa jurídica ativa.')}</div>`; return; }
  const ultima = db.getConfig(`ultimaEmpresa:${u.id}`);
  const emp = emps.find(e => e.id === ultima) || emps.find(e => !e.demo) || emps[0];
  db.setContext({ empresaId: emp.id, empresasPermitidas: emps.map(e => e.id), consolidado: false });
  const per = (() => { try { return JSON.parse(sessionStorage.getItem('ffb-periodo') || 'null'); } catch (e) { return null; } })();
  app.periodo = per && isValidISO(per.inicio) ? per : { ...presetPeriod('mes'), preset: 'mes' };
  renderShell();
  if (auth.can('lancamento.criar')) { try { await sincronizarRecorrencias(); } catch (e) { console.warn('Recorrências:', e); } }
  if (!ouvindo) {
    ouvindo = true;
    db.onChange(debounce((stores) => {
      if (!viewCtx || viewCtx.keepOnChange) { if (viewCtx?.onDataChange) viewCtx.onDataChange(stores); return; }
      if (stores.every(s => s === 'config' || s === 'auditoria')) return;
      if (stores.includes('empresas')) renderShell();
      renderRota(true);
    }, 200));
    window.addEventListener('hashchange', () => renderRota());
  }
  renderRota();
}

// ---------------- Shell (sub-abas no padrão do Portal) ----------------
function rotaDoHash() { return (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'painel'; }
function grupoDe(id) { return LABEL[id]?.grupo || MENU.find(g => g.itens.some(([i]) => i === id))?.g || MENU[0].g; }
function ultimaDoGrupo(g) { try { return JSON.parse(sessionStorage.getItem('ffb-ultima-grupo') || '{}')[g] || null; } catch (e) { return null; } }
function lembrarDoGrupo(g, id) {
  try { const m = JSON.parse(sessionStorage.getItem('ffb-ultima-grupo') || '{}'); m[g] = id; sessionStorage.setItem('ffb-ultima-grupo', JSON.stringify(m)); } catch (e) { /* opcional */ }
}

function renderShell() {
  const u = auth.usuarioAtual();
  const emps = auth.empresasDoUsuario();
  const emp = db.get('empresas', db.getContext().empresaId);
  root.innerHTML = `<div class="pshell" id="shell">
    <header class="ptop">
      <div class="top-title"><span class="crumb" id="crumb"></span><h1><span class="brandname">Financeiro</span> <span class="muted" style="font-weight:500">|</span> <span id="ptitle">Visão geral</span></h1></div>
      <div class="top-actions">
        ${emps.length > 1 || auth.can('consolidado.ver') ? `<select class="select" id="emp-sel" style="width:auto;max-width:240px" title="Pessoa jurídica">${options(emps.map(e => ({ value: e.id, label: e.nome })), emp?.id)}${auth.can('consolidado.ver') && emps.length > 1 ? '<option value="*">Consolidado (todas)</option>' : ''}</select>` : ''}
        <div class="month-nav" role="group" aria-label="Período">
          <button id="m-prev" title="Mês anterior" aria-label="Mês anterior">${icon('chevL', 16)}</button>
          <span class="lbl" id="m-lbl" title="Escolher período" tabindex="0"></span>
          <button id="m-next" title="Próximo mês" aria-label="Próximo mês">${icon('chevR', 16)}</button>
        </div>
        <button class="btn icon ghost" id="btn-busca" title="Buscar (Ctrl K)" aria-label="Buscar">${icon('search', 17)}</button>
        <button class="btn icon ghost hide-mobile" id="btn-refresh" title="Atualizar">${icon('refresh', 17)}</button>
        <button class="btn icon ghost hide-mobile" id="btn-print" title="Gerar relatório desta tela (PDF)">${icon('printer', 17)}</button>
        <button class="btn ghost" id="btn-user" title="${esc(u.email)}">${icon('user', 17)}<span class="hide-mobile">${esc(String(u.nome || '').split(' ')[0])}</span></button>
      </div>
    </header>
    <nav class="ptabs" id="ptabs" aria-label="Áreas do Financeiro"></nav>
    <nav class="pchips" id="pchips" aria-label="Telas da área"></nav>
    <section class="content" id="view"></section>
  </div>`;
  renderMenu();
  atualizarPeriodoLabel();
  document.getElementById('m-prev').onclick = () => moverMes(-1);
  document.getElementById('m-next').onclick = () => moverMes(1);
  document.getElementById('m-lbl').onclick = escolherPeriodo;
  document.getElementById('m-lbl').onkeydown = (e) => { if (e.key === 'Enter') escolherPeriodo(); };
  document.getElementById('btn-busca').onclick = buscaGlobal;
  document.getElementById('btn-refresh').onclick = () => { renderRota(true); toast('Dados atualizados.', 'ok', 1500); };
  document.getElementById('btn-print').onclick = imprimirTela;
  document.getElementById('btn-user').onclick = menuUsuario;
  const es = document.getElementById('emp-sel');
  if (es) es.onchange = async () => {
    if (es.value === '*') db.setContext({ consolidado: true });
    else { db.setContext({ empresaId: es.value, consolidado: false }); await db.setConfig(`ultimaEmpresa:${u.id}`, es.value); }
    renderRota(true);
  };
}
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && document.getElementById('shell')) { e.preventDefault(); buscaGlobal(); } });

function renderMenu() {
  const tabs = document.getElementById('ptabs'), chips = document.getElementById('pchips');
  if (!tabs || !chips) return;
  const atual = rotaDoHash();
  const grupo = grupoDe(atual);
  tabs.innerHTML = MENU.map(g => `<button type="button" class="${g.g === grupo ? 'active' : ''}" data-g="${esc(g.g)}" aria-current="${g.g === grupo ? 'page' : 'false'}">${icon(g.ic, 15)}<span>${esc(g.g)}</span></button>`).join('');
  const g = MENU.find(x => x.g === grupo) || MENU[0];
  chips.innerHTML = g.itens.map(([id, label]) => `<a href="#/${id}" class="${id === atual ? 'active' : ''}" ${id === atual ? 'aria-current="page"' : ''}>${esc(label)}</a>`).join('');
  tabs.querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
    const alvo = MENU.find(x => x.g === b.dataset.g);
    if (!alvo) return;
    const ult = ultimaDoGrupo(alvo.g);
    location.hash = '#/' + (ult && alvo.itens.some(([i]) => i === ult) ? ult : alvo.itens[0][0]);
  });
  tabs.querySelector('button.active')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  if (LABEL[atual]) lembrarDoGrupo(grupo, atual);
}

// ---------------- Período ----------------
function salvarPeriodo() { try { sessionStorage.setItem('ffb-periodo', JSON.stringify(app.periodo)); } catch (e) { /* opcional */ } }
function atualizarPeriodoLabel() {
  const el = document.getElementById('m-lbl');
  if (el) el.textContent = periodLabel(app.periodo.inicio, app.periodo.fim);
}
/** Usado pelo Painel (botões Este mês / 3 / 6 / 12 meses): o período é um só para todas as telas. */
app.definirPeriodo = (p) => { app.periodo = p; salvarPeriodo(); atualizarPeriodoLabel(); renderRota(true); };
function moverMes(n) {
  const p = app.periodo;
  if (p.inicio.endsWith('-01') && p.fim === ymEnd(ym(p.inicio))) {
    const m = ymAdd(ym(p.inicio), n);
    app.periodo = { inicio: ymStart(m), fim: ymEnd(m), preset: 'mes' };
  } else {
    const m = ymAdd(ym(p.inicio), n);
    app.periodo = { inicio: ymStart(m), fim: ymEnd(m), preset: 'mes' };
  }
  salvarPeriodo(); atualizarPeriodoLabel(); renderRota(true);
}
function escolherPeriodo() {
  const presets = [['mes', 'Mês atual'], ['hoje', 'Hoje'], ['semana', 'Esta semana'], ['trimestre', 'Trimestre atual'], ['semestre', 'Semestre atual'], ['ano', 'Ano atual'], ['ult30', 'Últimos 30 dias'], ['ult90', 'Últimos 90 dias'], ['ult12m', 'Últimos 12 meses']];
  const m = modal({
    title: 'Período', size: 'sm',
    body: `<div class="stack" style="gap:6px">${presets.map(([k, l]) => `<button class="btn ${app.periodo.preset === k ? 'primary' : ''}" data-p="${k}" style="justify-content:flex-start">${app.periodo.preset === k ? icon('check', 16) : '<span style="width:16px"></span>'}${l}</button>`).join('')}</div>
      <hr class="sep"><div class="form-grid">${field('Início', `<input type="date" class="input" id="pi" value="${app.periodo.inicio}">`, { cls: 'c6' })}${field('Fim', `<input type="date" class="input" id="pf" value="${app.periodo.fim}">`, { cls: 'c6' })}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, {
      label: 'Aplicar intervalo', cls: 'primary', onClick: (api) => {
        const i = api.body.querySelector('#pi').value, f = api.body.querySelector('#pf').value;
        if (!isValidISO(i) || !isValidISO(f) || f < i) { toast('Intervalo inválido.', 'warn'); return false; }
        app.periodo = { inicio: i, fim: f, preset: 'custom' }; salvarPeriodo(); atualizarPeriodoLabel(); renderRota(true);
      },
    }],
  });
  m.body.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { app.periodo = { ...presetPeriod(b.dataset.p), preset: b.dataset.p }; salvarPeriodo(); atualizarPeriodoLabel(); m.close(); renderRota(true); });
}

// ---------------- Rotas ----------------
async function renderRota(manterScroll = false) {
  const hash = location.hash.replace(/^#\/?/, '');
  const [id0, qs] = hash.split('?');
  const id = id0 || 'painel';
  const def = ROTAS[id];
  const view = document.getElementById('view');
  if (!view) return;
  const info = LABEL[id] || (id === 'nova-receita' || id === 'nova-despesa' ? LABEL.lancamentos : null) || { label: 'Página', grupo: '' };
  document.getElementById('ptitle').textContent = info.label;
  document.getElementById('crumb').textContent = info.grupo + (db.getContext().consolidado ? ' · Consolidado' : ` · ${db.get('empresas', db.getContext().empresaId)?.nome || ''}`);
  document.title = `${info.label} — Financeiro`;
  if (rotaAtual !== hash) renderMenu();
  // No Painel (padrão do Rito) o título fica na própria tela, com o período e o botão Novo.
  document.getElementById('shell')?.classList.toggle('rf-modo', def?.[0] === 'painel');
  const scroll = window.scrollY;
  const mesmaRota = rotaAtual === hash;
  rotaAtual = hash;
  if (!def) { view.innerHTML = emptyState({ ico: 'search', title: 'Página não encontrada', text: 'Use as abas acima ou a busca (Ctrl K).' }); return; }
  if (viewCtx?.destroy) try { viewCtx.destroy(); } catch (e) { /* ignore */ }
  const [mod, fn, fixos] = def;
  const params = { ...Object.fromEntries(new URLSearchParams(qs || '')), ...(fixos || {}) };
  const ctx = { el: view, params, rota: id, periodo: app.periodo, keepOnChange: false, onDataChange: null, destroy: null };
  viewCtx = ctx;
  app.refresh = () => renderRota(true);
  app.replaceHash = (h) => { history.replaceState(null, '', h); rotaAtual = h.replace(/^#\/?/, ''); renderMenu(); };
  try {
    if (!view.children.length || !mesmaRota) view.innerHTML = `<div class="skeleton" style="height:28px;width:260px;margin-bottom:16px"></div><div class="kpis">${'<div class="card kpi"><div class="skeleton" style="height:70px"></div></div>'.repeat(4)}</div>`;
    else view.style.opacity = '.6';
    const m = await MODULOS[mod]();
    if (viewCtx !== ctx) return;
    view.style.opacity = '';
    await m[fn](ctx);
    if (manterScroll && mesmaRota) window.scrollTo(0, scroll); else window.scrollTo(0, 0);
  } catch (e) {
    view.style.opacity = '';
    if (e instanceof db.PermissionError) view.innerHTML = deniedState(e.message);
    else { console.error(e); view.innerHTML = errorState(e); }
  }
}
export { renderRota };

// ---------------- Busca global ----------------
function buscaGlobal() {
  const m = modal({ title: 'Buscar no Financeiro', size: 'cmdk', footer: false, closeOnBackdrop: true, body: `<input class="input" id="cq" placeholder="Telas, clientes, lançamentos, contas…" autocomplete="off"><div class="cmdk-list" id="cl"></div>` });
  const inp = m.body.querySelector('#cq'), list = m.body.querySelector('#cl');
  let itens = [], hl = 0;
  const render = () => {
    const q = norm(inp.value);
    const telas = Object.entries(LABEL).map(([id, v]) => ({ t: v.label, g: v.grupo, h: `#/${id}`, ic: 'chevR' }));
    let res = telas.filter(x => !q || norm(x.t + ' ' + x.g).includes(q)).slice(0, q ? 8 : 12);
    if (q.length >= 2) {
      res = res.concat(db.all('pessoas').filter(p => norm(p.nome).includes(q) || (p.documento || '').includes(q)).slice(0, 6).map(p => ({ t: p.nome, g: 'Pessoa', h: `#/clientes?id=${p.id}`, ic: 'user' })));
      res = res.concat(db.all('titulos').filter(t => norm(t.descricao).includes(q) || (t.documento || '').includes(q)).slice(0, 8).map(t => ({ t: t.descricao, g: `Lançamento · ${t.vencimento.split('-').reverse().join('/')}`, h: `#/lancamentos?id=${t.id}`, ic: t.natureza === 'receber' ? 'income' : 'expense' })));
      res = res.concat(db.all('contas').filter(c => norm(c.nome).includes(q)).map(c => ({ t: c.nome, g: 'Conta', h: `#/extrato?conta=${c.id}`, ic: 'bank' })));
    }
    itens = res; hl = Math.min(hl, Math.max(0, res.length - 1));
    list.innerHTML = res.length ? res.map((x, i) => `<div class="cmdk-item ${i === hl ? 'hl' : ''}" data-i="${i}">${icon(x.ic, 15)}<span class="ellipsis"></span><span class="g"></span></div>`).join('') : '<div class="empty"><p>Nada encontrado.</p></div>';
    list.querySelectorAll('.cmdk-item').forEach((el, i) => { el.querySelector('.ellipsis').textContent = res[i].t; el.querySelector('.g').textContent = res[i].g; el.onclick = () => { m.close(); location.hash = res[i].h; }; });
  };
  inp.oninput = () => { hl = 0; render(); };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { hl = Math.min(hl + 1, itens.length - 1); render(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { hl = Math.max(0, hl - 1); render(); e.preventDefault(); }
    if (e.key === 'Enter' && itens[hl]) { m.close(); location.hash = itens[hl].h; }
  };
  render();
  setTimeout(() => inp.focus(), 30);
}

// ---------------- Tema, impressão e usuário ----------------
function imprimirTela() {
  import('./lib/export.js').then(({ printReport }) => {
    const view = document.getElementById('view');
    const clone = view.cloneNode(true);
    clone.querySelectorAll('.no-print, .filters, .page-head .actions, button').forEach(e => e.remove());
    printReport({ titulo: document.getElementById('ptitle').textContent, periodo: periodLabel(app.periodo.inicio, app.periodo.fim), responsavel: auth.usuarioAtual()?.nome, html: clone.innerHTML, orientacao: 'paisagem' });
  });
}
function menuUsuario() {
  const u = auth.usuarioAtual();
  const m = modal({
    title: u.nome, size: 'sm',
    body: `<dl class="dl"><dt>E-mail</dt><dd>${esc(u.email)}</dd><dt>Perfil no Financeiro</dt><dd>${esc(auth.PERFIS[u.perfil]?.label || u.perfil)}</dd></dl>
      <div class="small muted" style="margin:10px 0">O login e a senha são os do Portal.${sessaoPortal?.dono ? '' : ' Para mudar o seu perfil, fale com o Dr. Jonathan.'}</div>
      <div class="stack" style="gap:8px">
      <button class="btn" id="u-tema">${icon('sun', 16)} Tema: <span id="u-tema-l"></span></button>
      ${sessaoPortal?.dono ? `<a class="btn" href="#/usuarios" id="u-acessos">${icon('users', 16)} Quem pode abrir o Financeiro</a>` : ''}</div>`,
    footer: false,
  });
  const temaAtual = () => { try { return localStorage.getItem('ffb-theme') || 'system'; } catch (e) { return 'system'; } };
  const nomes = { system: 'Igual ao Portal', light: 'Claro', dark: 'Escuro' };
  m.body.querySelector('#u-tema-l').textContent = nomes[temaAtual()];
  m.body.querySelector('#u-tema').onclick = () => {
    const ordem = ['system', 'light', 'dark'];
    const n = ordem[(ordem.indexOf(temaAtual()) + 1) % 3];
    try { localStorage.setItem('ffb-theme', n); } catch (e) { /* opcional */ }
    window.__aplicarTema(); m.body.querySelector('#u-tema-l').textContent = nomes[n];
    renderRota(true);
  };
  m.body.querySelector('#u-acessos')?.addEventListener('click', () => m.close());
}

window.addEventListener('unhandledrejection', (e) => { if (e.reason instanceof db.PermissionError || e.reason instanceof db.ValidationError || e.reason instanceof db.PeriodoFechadoError) { toastErr(e.reason); e.preventDefault(); } });
boot();
