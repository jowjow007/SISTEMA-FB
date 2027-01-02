/* APP NO CELULAR (02/01/2027) — layout aprovado: barra de baixo, Início com a Órbita, menu em tela cheia e relevo.
   Só liga em tela de até 860 px (classe fb-cel no <html>); no computador nada muda.
   Não muda dados nem permissões: cada atalho abre a aba pelo próprio portal e some quando a pessoa não a tem. */
(function () {
  'use strict';
  var V = '3', raiz = document.documentElement, MQ = window.matchMedia('(max-width:860px)');
  var AVISO_ASTREA = true;   // enquanto a migração do Astrea não termina; para tirar a faixa e os triângulos, trocar por false
  var $ = function (id) { return document.getElementById(id); };
  var ic = function (n) { return window.FBIcone ? window.FBIcone(n) : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ativo = function () { return raiz.classList.contains('fb-cel'); };
  raiz.classList.toggle('fb-cel', MQ.matches);

  // ---------------------------------------------------------------- abas (mesmas permissões do portal)
  function aba(pasta) {
    var p = window.__fbPortal, c = window.__fbMenuCfg; if (!p || !c || !p.perfil()) return null;
    if (c.inativa && c.inativa(pasta)) return null;
    return p.abas().filter(function (t) { return c.pasta(t.url) === pasta && p.permitida(t.id); })[0] || null;
  }
  function abrir(pasta, destino) { var t = aba(pasta); if (!t) return false; window.__fbPortal.selectTab(t.id, destino ? { destino: destino } : {}); return true; }
  var AGENDA = function () { return aba('agenda-teste') ? 'agenda-teste/agenda' : aba('agenda') ? 'agenda' : ''; };
  var CALENDARIO = function () { return aba('agenda-teste') && window.__ptAgenda ? '#agenda' : ''; };   // o calendário com o Google Agenda (proto.js) cobre a tela
  function ir(onde) {
    if (onde === '#comunicados') { var c = $('comunicados-btn'); if (c) c.click(); return; }
    if (onde === '#agenda') { window.__ptAgenda.abrir(); marcar(); return; }
    if (onde === '#inicio') { $('mbn-home').click(); return; }
    if (onde === '#perfil') { $('mbn-perfil').click(); return; }
    var p = String(onde || '').split('/'); if (p[0]) abrir(p[0], p[1]);
  }

  // ---------------------------------------------------------------- Início (chamado por layout-visao-geral.js, que já leu os dados)
  var tri = function (nome) { return AVISO_ASTREA ? '<span class="mfb-tri" role="img" aria-label="' + (nome || 'Confira no Astrea') + '">' + ic('triangle-alert') + '</span>' : ''; };
  var pl = function (n, um, varios) { return n + ' ' + (n === 1 ? um : varios); };
  var botao = function (classe, onde, rot, dentro) { return '<button type="button" class="' + classe + '"' + (onde ? ' data-cel="' + esc(onde) + '"' : ' disabled') + ' aria-label="' + esc(rot) + '">' + dentro + '</button>'; };
  function orbita(n, carregou) {
    var k = Math.min(n || 0, 4), b = '', ini = k > 1 ? 100 - Math.min(28, 64 / k) : 72;
    for (var i = 0; i < k; i++) b += '<i class="bola" style="--g:' + (50 + i * 360 / k) + 'deg;--ini:' + ini + '%"><i></i></i>';
    var tx = !carregou ? '<small>Prazos fatais</small><b>–</b>' : n ? '<small>' + (n === 1 ? 'Falta' : 'Faltam') + '</small><b>' + n + '</b><em>' + (n === 1 ? 'prazo fatal' : 'prazos fatais') + '</em>' : '<em>Nenhum prazo fatal</em>';
    return botao('mfb-orb' + (carregou && !n ? ' zero' : ''), AGENDA(), !carregou ? 'Prazos fatais' : n ? (n === 1 ? 'Falta 1 prazo fatal' : 'Faltam ' + n + ' prazos fatais') : 'Nenhum prazo fatal',
      '<i class="canal"></i>' + b + '<i class="disco"></i><span class="tx">' + tx + '</span>' + tri());
  }
  function inicio(x) {
    var D = x.D, a = D.agenda || {}, e = D.emails || {}, h0 = x.hoje, itens = a.itens || null, agora = x.agora;
    var meus = (itens || []).filter(function (i) { return i.minha && i.d != null; });
    var perto = function (i) { return i.d - h0 <= 7; };   // próximos 7 dias e os vencidos sem baixa
    var fatais = meus.filter(function (i) { return i.fatal && perto(i); }).length;
    var internos = meus.filter(function (i) { return i.interno && !i.fatal && perto(i); }).length;
    var nome = String(D.eu.nome || '').trim().split(/\s+/)[0] || '', h = '';
    var hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });
    h += '<section class="mfb-oi"><small>' + esc(hoje.charAt(0).toUpperCase() + hoje.slice(1)) + '</small><h1>' + esc(x.saudacao + (nome ? ', ' + nome : '')) + '</h1></section>';
    if (AVISO_ASTREA) h += '<div class="mfb-faixa" role="note">' + ic('triangle-alert') + '<span><b>Dados desatualizados.</b> Até terminar a migração, confira prazos e tarefas no Astrea.</span></div>';
    // próximo compromisso com hora marcada
    var prox = meus.filter(function (i) { var m = x.min(i.hora); return m != null && (i.d > h0 || (i.d === h0 && m > agora)); }).sort(function (p, q) { return p.d - q.d || x.min(p.hora) - x.min(q.hora); })[0];
    var quando = prox ? (prox.d === h0 ? '' : prox.d === h0 + 1 ? 'Amanhã ' : new Date(Date.now() + (prox.d - h0) * 864e5).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) + ' ') + prox.hora + ' · ' + (prox.tit || 'Compromisso') : itens ? 'Nada marcado' : a.semAcesso || a.vazio ? 'Agenda indisponível' : 'Carregando…';
    var cal = CALENDARIO(), sac = aba('fb-sac'), nSac = D.radarSac ? D.radarSac.length : 0;
    h += '<section class="mfb-card mfb-res" aria-label="Resumo do dia">' + orbita(fatais, !!itens) + '<div class="mfb-lin">'
      + botao('', AGENDA(), 'Próximo compromisso: ' + quando, '<span class="mfb-b comp">' + ic('clock') + '</span><span class="mfb-2"><small>Próximo compromisso</small><span>' + esc(quando) + '</span></span>' + tri())
      + (cal ? botao('', cal, 'Abrir a agenda', '<span class="mfb-b tar">' + ic('calendar-days') + '</span><span class="mfb-2"><small>' + 'Google Agenda' + '</small><span>Ver agenda</span></span>' + ic('chevron-right')) : '')
      + (sac ? botao('', 'fb-sac', 'FB SAC' + (nSac ? ': ' + pl(nSac, 'conversa sem resposta', 'conversas sem resposta') : ''), '<span class="mfb-b ok">' + ic('message-square-text') + '</span><span class="mfb-2"><span>FB SAC</span></span><span class="mfb-n">' + (nSac || '') + '</span>')
        : D.tarefas != null && aba('minhas-anotacoes') ? botao('', 'minhas-anotacoes', pl(D.tarefas, 'tarefa com você', 'tarefas com você'), '<span class="mfb-b ok">' + ic('list-checks') + '</span><span class="mfb-2"><span>Tarefas com você ' + tri() + '</span></span><span class="mfb-n">' + (D.tarefas || '') + '</span>') : '')
      + '</div></section>';
    // mostradores
    var fh = D.feitasHoje, tot = fh ? fh.total : itens ? meus.filter(function (i) { return i.d === h0; }).length : null;
    var onda = '<svg viewBox="0 0 240 14" preserveAspectRatio="none" aria-hidden="true"><path fill="currentColor" d="M0 7C20 0 40 0 60 7s40 7 60 0 40-7 60 0 40 7 60 0v8H0z"></path></svg>';
    var nivel = fh ? (fh.total ? Math.round(fh.feitas / fh.total * 86) : 0) : Math.min(86, (tot || 0) * 12);
    var t1 = fh ? fh.feitas + ' de ' + fh.total : tot == null ? '–' : String(tot), s1 = fh ? 'feitas hoje' : 'para hoje';
    h += '<div class="mfb-tres">' + botao('mfb-m', AGENDA(), t1 + ' ' + s1, ic('calendar-days') + '<strong>' + t1 + '</strong><small>' + s1 + ' ' + tri() + '</small><span class="mfb-tanque" style="--n:' + nivel + '%">' + (nivel ? '<i>' + onda + '</i>' : '') + '</span>');
    var temEmail = !!aba('conferencia-emails') && !e.semAcesso, n2 = temEmail ? e.pend : D.tarefas;
    h += botao('mfb-m', temEmail ? 'conferencia-emails' : aba('minhas-anotacoes') ? 'minhas-anotacoes' : '', temEmail ? pl(n2 || 0, 'e-mail', 'e-mails') + ' sem resposta' : pl(n2 || 0, 'tarefa', 'tarefas') + ' com você',
      '<span class="t">' + (temEmail ? 'E-mails' : 'Tarefas') + '</span><small>' + (temEmail ? 'sem resposta' : 'com você ' + tri()) + '</small><span class="mfb-pulso' + (n2 ? '' : ' zero') + '"><i></i><b>' + (n2 == null ? '–' : n2) + '</b></span><span class="a">' + (temEmail && n2 ? 'Responder' : 'Abrir') + '</span>');
    var frac = meus.length ? internos / Math.max(internos + fatais, 1) : 0;
    h += '<div>' + (aba('codigos') ? botao('mfb-m p', 'codigos', 'Abrir o Authenticator', '<span class="mfb-chave">' + ic('key-round') + '</span><span class="t">Authenticator</span>')
        : botao('mfb-m p', '#perfil', 'Abrir o meu perfil', '<span class="mfb-chave">' + ic('user-round') + '</span><span class="t">Meu perfil</span>'))
      + botao('mfb-m p', AGENDA(), pl(internos, 'prazo interno em aberto', 'prazos internos em aberto'), '<span class="mfb-anel"><svg viewBox="0 0 62 62" aria-hidden="true">' + (frac ? '<circle cx="31" cy="31" r="26" fill="none" stroke="#D92D3A" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + (163.4 * frac).toFixed(1) + ' 200" transform="rotate(-90 31 31)"></circle>' : '') + '</svg><b>' + (itens ? internos : '–') + '</b></span><span class="t">Prazos internos ' + tri() + '</span>')
      + '</div></div>';
    // seu dia
    var pri = x.prioridades().slice(0, 5);
    h += '<section class="mfb-card mfb-dia"><header><h2>Seu dia ' + tri() + '</h2>' + (AGENDA() ? '<button type="button" data-cel="' + (cal || AGENDA()) + '">Ver agenda</button>' : '') + '</header>'
      + (pri.length ? pri.map(function (p) {
        var anota = p.abrir === 'anota', tipo = anota ? 'tar' : p.chip[1] === 'pink' ? 'prazo' : 'comp';
        return botao('mfb-ev', anota ? (aba('minhas-anotacoes') ? 'minhas-anotacoes' : '') : AGENDA(), p.tit, '<time>' + esc(anota ? '—' : p.hora || 'Hoje') + '</time><span class="mfb-2"><span>' + esc(p.tit) + '</span><small>' + esc(p.meta) + '</small></span><span class="mfb-chip ' + tipo + '">' + esc(p.chip[0]) + '</span>');
      }).join('') : '<div class="mfb-vazio">' + (itens || D.tarefas != null ? 'Nada pendente para hoje.' : 'Carregando…') + '</div>') + '</section>';
    var com = (D.comunicados || [])[0], pend = qtd().com;   // o mesmo ponto vermelho do megafone: muda na hora em que a pessoa dá ciência
    if (com) h += botao('mfb-com', '#comunicados', pend ? 'Dar ciência no comunicado' : 'Ler os comunicados', '<span class="mfb-b prazo">' + ic('megaphone') + '</span><span class="mfb-2"><span>' + (pend ? 'Dar ciência no comunicado' : 'Comunicados') + '</span><small>' + esc(com.titulo) + '</small></span>' + (pend ? '<em>Ler</em>' : ''));
    return '<div class="mfb-ini">' + h + '</div>';
  }
  // "N de M feitas hoje": só quem tem o Controle Jurídico pode ler as atividades (mesma regra do banco)
  function lerFeitas(D, desenhar) {
    if (!ativo() || !D.eu || !aba('agenda-teste')) return;
    var t = new Date(), iso = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    firebase.firestore().collection('agTeste_atividades').where('responsavel', '==', D.eu.uid).where('data', '==', iso).get().then(function (s) {
      var f = 0, n = 0; s.forEach(function (x) { var a = x.data(); if (a.excluida || a.excluido) return; n++; if (a.concluida) f++; });
      D.feitasHoje = { feitas: f, total: n }; desenhar();
    }).catch(function () { D.feitasHoje = null; });
  }

  // ---------------------------------------------------------------- casca
  var N = { chat: 0, notas: 0 };
  function montar() {
    var app = $('app-screen'), top = $('topbar'), ts = $('tabstrip'); if (!app || !top || $('mfb-nav')) return;
    var t = document.createElement('div'); t.id = 'mfb-topo';
    t.innerHTML = '<img class="mfb-logo so-inicio" src="assets/icons/icon-192.png" alt=""><button type="button" class="so-dentro" data-a="voltar" id="mfb-voltar" aria-label="Voltar ao Início">' + ic('arrow-left') + '</button><span id="mfb-av"></span><span class="mfb-tt" id="mfb-tt"><span class="mfb-t" id="mfb-t">Portal F&amp;B</span><small id="mfb-s"></small></span><span id="mfb-acoes"></span>'
      + '<button type="button" class="mfb-padrao" data-a="busca" aria-label="Pesquisar no portal">' + ic('search') + '</button><button type="button" class="mfb-padrao" data-a="avisos" id="mfb-sino" aria-label="Avisos">' + ic('bell') + '<span class="mfb-n" id="mfb-n-avisos"></span></button><button type="button" class="mfb-foto so-inicio" data-a="perfil" id="mfb-foto" aria-label="Meu perfil"></button>';
    top.insertBefore(t, top.firstChild);
    var b = function (a, icone, rot, n) { return '<button type="button" data-a="' + a + '" id="mfb-b-' + a + '"><span class="mfb-ic">' + ic(icone) + (n ? '<span class="mfb-n" id="mfb-n-' + a + '"></span>' : '') + '</span>' + rot + '</button>'; };
    var nav = document.createElement('nav'); nav.id = 'mfb-nav'; nav.setAttribute('aria-label', 'Principal');
    nav.innerHTML = b('inicio', 'house', 'Início') + b('chat', 'messages-square', 'Chat', 1) + '<button type="button" class="mfb-mais" data-a="novo" id="mfb-b-novo" aria-label="Criar">' + ic('plus') + '</button>' + b('notas', 'notebook-pen', 'Anotações', 1) + b('menu', 'menu', 'Menu');
    app.appendChild(nav);
    var mc = document.createElement('div'); mc.id = 'mfb-menu-cab'; mc.innerHTML = '<h2>Menu</h2><button type="button" data-a="menu" aria-label="Fechar o menu">' + ic('x') + '</button>'; ts.insertBefore(mc, ts.firstChild);
    var cx = $('company-modal-box'); if (cx) { var dx = document.createElement('button'); dx.type = 'button'; dx.id = 'mfb-dados-x'; dx.setAttribute('aria-label', 'Fechar os dados do escritório'); dx.innerHTML = ic('x'); dx.onclick = fecharDados; cx.insertBefore(dx, cx.firstChild); }
    var v = document.createElement('div'); v.id = 'mfb-veu'; document.body.appendChild(v);
    var av = document.createElement('div'); av.id = 'mfb-avisos'; av.setAttribute('role', 'dialog'); av.setAttribute('aria-label', 'Avisos'); document.body.appendChild(av);
    v.addEventListener('click', function () { av.classList.remove('on'); });   // o "Criar" já fecha com clique fora
    [t, nav, mc, av].forEach(function (el) { el.addEventListener('click', function (ev) { var x = ev.target.closest('[data-a]'); if (x) { ev.stopPropagation(); acao(x.dataset.a, x); } }); });
    document.addEventListener('click', function (ev) { var x = ev.target.closest('[data-cel]'); if (x) ir(x.dataset.cel); });
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { av.classList.remove('on'); if (ativo()) fecharMenu(); } });
    var ob = function (el, op, f) { if (el) new MutationObserver(f).observe(el, op); };
    ob($('mbn-avatar'), { childList: true, characterData: true, subtree: true }, foto); ob($('mh-avatar-inner'), { attributes: true, childList: true }, foto);
    ob($('mencoes-qtd'), { childList: true, characterData: true, subtree: true, attributes: true }, numeros);
    ob($('mencoes-btn'), { attributes: true }, numeros); ob($('comunicados-dot'), { attributes: true }, function () { numeros(); if (API.redesenhar) API.redesenhar(); });
    ob(document.body, { attributes: true, attributeFilter: ['class'] }, marcar);
    ob(ts, { attributes: true, attributeFilter: ['class'] }, marcar);
    ob($('gl-cab-tit'), { childList: true, characterData: true, subtree: true }, marcar);
    ob($('content'), { childList: true }, function () { var g = $('pt-agenda'); if (g && !g._mfb) { g._mfb = 1; ob(g, { attributes: true, attributeFilter: ['class'], childList: true }, function () { marcar(); quadros(); }); } quadros(); });
    ob(raiz, { attributes: true, attributeFilter: ['data-theme'] }, corDoTopo);
    foto(); numeros(); marcar(); quadros(); corDoTopo();
    // teclado aberto: a barra sai e a ferramenta usa a tela toda
    var alto = 0, largo = 0, vv = window.visualViewport;
    var teclado = function () { if (window.innerWidth !== largo) { largo = window.innerWidth; alto = 0; } var a = vv ? vv.height * vv.scale : window.innerHeight; alto = Math.max(alto, a, window.innerHeight); document.body.classList.toggle('mfb-teclado', ativo() && a < alto * .76); };
    (vv || window).addEventListener('resize', teclado); window.addEventListener('resize', teclado); teclado();
  }
  function fecharDados() { var d = $('company-modal-backdrop'); if (d) d.classList.remove('show'); }   // janela do globo (Dados do escritório)
  function fecharMenu() { var p = window.__fbPortal; if (p) p.fecharMenuMobile(); }
  function acao(a, el) {
    var av = $('mfb-avisos'), menuAberto = $('tabstrip').classList.contains('mobile-open'); av.classList.remove('on'); fecharDados();
    if (window.__ptAgenda && !/busca|avisos|comunicados|mencoes|menu|acao|nome/.test(a)) window.__ptAgenda.fechar();
    if (a === 'voltar') { if (TOPO && TOPO.voltar) TOPO.voltar(); else if (veioDoMenu) $('mbn-menu').click(); else $('mbn-home').click(); }
    else if (a === 'acao') { var x = TOPO && TOPO.acoes[+el.dataset.i]; if (x) x.fn(); }
    else if (a === 'nome') { if (TOPO && TOPO.nome) TOPO.nome(); }
    else if (a === 'inicio') $('mbn-home').click();
    else if (a === 'chat') abrir('chat');
    else if (a === 'notas') abrir('minhas-anotacoes');
    else if (a === 'perfil') $('mbn-perfil').click();
    else if (a === 'busca') $('mbn-pesquisa').click();
    else if (a === 'menu') { if (menuAberto) fecharMenu(); else $('mbn-menu').click(); }
    else if (a === 'novo') { fecharMenu(); if ($('pt-novo')) $('pt-novo').click(); }
    else if (a === 'comunicados') $('comunicados-btn').click();
    else if (a === 'mencoes') $('mencoes-btn').click();
    else if (a === 'avisos') {
      var q = qtd(), lin = function (ac, icone, cor, rot, sub, n) { return '<button type="button" data-a="' + ac + '"><span class="mfb-b ' + cor + '">' + ic(icone) + '</span><span>' + rot + '<small>' + sub + '</small></span><span class="mfb-n">' + (n || '') + '</span></button>'; };
      var temMen = $('mencoes-btn').style.display !== 'none', temCom = $('comunicados-btn').style.display !== 'none';
      av.innerHTML = '<h2>Avisos</h2>' + (temCom ? lin('comunicados', 'megaphone', 'prazo', 'Comunicados', q.com ? 'Há comunicado esperando a sua ciência' : 'Nenhum comunicado pendente', q.com) : '')
        + (temMen ? lin('mencoes', 'bell', 'tar', 'Menções e validações', q.men ? pl(q.men, 'aviso novo', 'avisos novos') : 'Nenhum aviso novo', q.men) : '') + (!temMen && !temCom ? '<div class="mfb-vazio">Nenhum aviso novo.</div>' : '');
      av.classList.add('on');
    }
  }
  function qtd() {
    var m = $('mencoes-qtd'), d = $('comunicados-dot'), men = m && $('mencoes-btn').style.display !== 'none' ? parseInt(m.textContent, 10) || 0 : 0;
    var c = d && $('comunicados-btn').style.display !== 'none' && d.classList.contains('show') ? 1 : 0;
    return { men: men, com: c };
  }
  var por = function (id, n) { var e = $(id), t = n ? (n > 99 ? '99+' : String(n)) : ''; if (e && e.textContent !== t) e.textContent = t; };
  function numeros() { var q = qtd(); por('mfb-n-avisos', q.men + q.com); por('mfb-n-chat', N.chat); por('mfb-n-notas', N.notas); var s = $('mfb-sino'); if (s) s.setAttribute('aria-label', 'Avisos' + (q.men + q.com ? ': ' + (q.men + q.com) + ' novos' : '')); }
  function foto() { var de = $('mh-avatar-inner'), f = $('mfb-foto'); if (!de || !f) return; var im = de.classList.contains('has-photo') && /url\(["']?(data:image[^"')]+|https?:[^"')]+)/.exec(de.style.backgroundImage), h = im ? '<img src="' + esc(im[1]) + '" alt="">' : esc(($('mbn-avatar').textContent || '').trim()); if (f._h !== h) { f._h = h; f.innerHTML = h; } }
  function marcar() {
    if (!$('mfb-nav')) return;
    var p = window.__fbPortal, c = window.__fbMenuCfg, ag = $('pt-agenda'), agenda = !!(ag && ag.classList.contains('on')), dentro = agenda || document.body.classList.contains('mobile-tool-open'), menu = $('tabstrip').classList.contains('mobile-open');
    var t = p && p.ativa && p.ativa(), tb = p && p.perfil && p.perfil() ? p.abas().filter(function (x) { return x.id === t; })[0] : null, pasta = tb && c ? c.pasta(tb.url) : '';
    if (document.body.classList.contains('mfb-dentro') !== dentro) document.body.classList.toggle('mfb-dentro', dentro);
    var on = menu ? 'menu' : agenda ? 'menu' : !dentro ? 'inicio' : pasta === 'chat' ? 'chat' : pasta === 'minhas-anotacoes' ? 'notas' : 'menu';
    ['inicio', 'chat', 'notas', 'menu'].forEach(function (k) { var b = $('mfb-b-' + k); if (b.classList.contains('on') !== (k === on)) b.classList.toggle('on', k === on); if (k === on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    var mostrar = function (id, v) { var b = $(id), d = v ? '' : 'none'; if (b.style.display !== d) b.style.display = d; };
    if (p && p.perfil && p.perfil()) {
      mostrar('mfb-b-chat', !!aba('chat')); mostrar('mfb-b-notas', !!aba('minhas-anotacoes'));
      mostrar('mfb-b-novo', ['cliente', 'sindico', 'conselheiro'].indexOf(p.perfil().role) < 0);
    }
    var c0 = dentro && !agenda && !menu && tb && window.FBTelas ? window.FBTelas.topo(pasta, p.quadro(t)) : null; topoDaTela(c0);
    if (menu && window.FBTelas && window.FBTelas.menu) window.FBTelas.menu();
    if (menu) veioDoMenu = true; else if (!dentro) veioDoMenu = false;
    var tit = c0 ? c0.titulo : agenda ? 'Agenda' : dentro ? (t === '__admin__' ? 'Administração' : ($('gl-cab-tit') || {}).textContent || (tb && tb.label) || '') : 'Portal F&B', e = $('mfb-t');
    if (e.textContent !== tit) e.textContent = tit;
  }
  // topo próprio da tela (telas.js): título, linha de baixo, foto e até três botões; "cheia" esconde a barra de baixo
  var TOPO = null, veioDoMenu = false;
  function topoDaTela(c) {
    TOPO = c; var b = document.body, cl = function (n, v) { if (b.classList.contains(n) !== !!v) b.classList.toggle(n, !!v); };
    cl('mfb-tela', c); cl('mfb-cheia', c && c.cheia); cl('mfb-grande', c && c.grande);
    var h = function (id, x) { var e = $(id); if (e._h !== x) { e._h = x; e.innerHTML = x; } };
    h('mfb-av', c && c.avatar ? c.avatar + (c.ponto ? '<i class="' + c.ponto + '"></i>' : '') : ''); h('mfb-s', c && c.sub ? esc(c.sub) : '');
    $('mfb-tt').classList.toggle('apertado', !!c && !c.cheia && (c.acoes || []).length > 2); $('mfb-tt').classList.toggle('longo', !!c && !c.grande && String(c.titulo || '').length > 15 && (c.acoes || []).length > 1); $('mfb-s').className = c && c.bem ? 'bem' : ''; var tt = $('mfb-tt'); if (c && c.nome) { tt.dataset.a = 'nome'; tt.setAttribute('role', 'button'); } else { delete tt.dataset.a; tt.removeAttribute('role'); }
    h('mfb-acoes', c ? (c.acoes || []).map(function (x, i) { return '<button type="button" data-a="acao" data-i="' + i + '" aria-label="' + esc(x.rot) + '"' + (x.on ? ' class="on"' : '') + '>' + ic(x.icone) + '</button>'; }).join('') : '');
    var v = $('mfb-voltar'), r = c && c.voltar ? 'Voltar' : veioDoMenu ? 'Voltar ao menu' : 'Voltar ao Início'; if (v.getAttribute('aria-label') !== r) v.setAttribute('aria-label', r);
  }
  // folha que sobe de baixo com uma lista de opções: [{icone, rot, sub, fn}]
  function folha(titulo, itens) {
    var av = $('mfb-avisos'); av.setAttribute('aria-label', titulo);
    av.innerHTML = '<h2>' + esc(titulo) + '</h2>' + (itens.length ? itens.map(function (x, i) { return '<button type="button" data-f="' + i + '"><span class="mfb-b' + (x.on ? ' prazo' : '') + '">' + ic(x.icone || 'chevron-right') + '</span><span>' + esc(x.rot) + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</span></button>'; }).join('') : '<div class="mfb-vazio">Nenhuma outra opção aqui.</div>');
    todosF(av, '[data-f]', function (b) { b.onclick = function (ev) { ev.stopPropagation(); av.classList.remove('on'); itens[+b.dataset.f].fn(); }; });
    av.classList.add('on');
  }
  function todosF(e, s, f) { Array.prototype.forEach.call(e.querySelectorAll(s), f); }
  function corDoTopo() { var m = document.querySelector('meta[name="theme-color"]'); if (!m) return; if (!m._orig) m._orig = m.content; var v = !ativo() ? m._orig : raiz.getAttribute('data-theme') === 'light' ? '#e1dfe4' : '#17181c'; if (m.content !== v) m.content = v; }

  // ---------------------------------------------------------------- relevo dentro das ferramentas (mesma origem)
  function vestir(ifr) {
    try {
      var d = ifr.contentDocument; if (!d || !d.head || !/\/tools\//.test(d.location.pathname)) return;
      var era = d.documentElement.classList.contains('fb-cel'); d.documentElement.classList.toggle('fb-cel', ativo());
      if (era !== ativo() && ifr.contentWindow.__celMudou) ifr.contentWindow.__celMudou();
      if (era && !ativo() && window.FBTelas) window.FBTelas.desfazer(d);
      if (ativo() && !d.getElementById('fb-mfb-css')) { var l = d.createElement('link'); l.id = 'fb-mfb-css'; l.rel = 'stylesheet'; l.href = new URL('assets/celular/ferramentas.css?v=' + V, document.baseURI).href; d.head.appendChild(l); }
      if (ativo() && window.FBTelas) window.FBTelas.vestir(ifr, V);
      if (ativo()) blocos(d);
    } catch (e) {}
  }
  // cartões de cada ferramenta (cada uma tem o seu nome de classe): reconhece pela cor de cartão e dá o relevo.
  // Cada elemento é olhado uma vez só, aos poucos, quando o aparelho está livre.
  var SEM_BLOCOS = /tools\/(chat|fb-sac|financeiro|minhas-anotacoes|agenda-teste|validacoes|conferencia-emails|assistente-ia|codigos|arquivos)\//, FORA = '#doc-pages,.doc-page,.preview,.paper,.folha,.pagina-a4,table,svg,button,a,label,[role=tablist],[role=tab]';
  function blocos(d) {
    var w = d.defaultView; if (!w || d._mfb || SEM_BLOCOS.test(d.location.pathname)) return; d._mfb = 1;
    var livre = w.requestIdleCallback ? function (f) { w.requestIdleCallback(f, { timeout: 900 }); } : function (f) { w.setTimeout(f, 60); };
    var marcado = 0;
    var olhar = function () {
      marcado = 0; if (!ativo() || d.hidden) return;
      var p = d.createElement('i'); p.style.cssText = 'position:absolute;background:var(--mfb-bg)'; d.body.appendChild(p); var cor = w.getComputedStyle(p).backgroundColor, liso = ''; if (d.documentElement.dataset.tela) { p.style.background = 'var(--mfb-fundo)'; liso = w.getComputedStyle(p).backgroundColor; } p.remove();
      var l = d.querySelectorAll('div:not([data-mfb]),section:not([data-mfb]),article:not([data-mfb]),form:not([data-mfb]),details:not([data-mfb]),li:not([data-mfb])'), n = Math.min(l.length, 400), i, r, c, vale = [];
      for (i = 0; i < n; i++) {
        r = l[i].getBoundingClientRect(); if (!r.width && !r.height) { vale.push([l[i], null]); continue; }
        c = w.getComputedStyle(l[i]);
        vale.push([l[i], (c.backgroundColor === cor || liso && c.backgroundColor === liso && parseFloat(c.borderTopWidth) >= 1 && parseFloat(c.borderBottomWidth) >= 1) && !/(^| )mfb-/.test(l[i].className) && r.width >= 120 && r.width < w.innerWidth && r.height >= 44 && !/fixed|sticky/.test(c.position) && (parseFloat(c.borderTopLeftRadius) >= 3 || parseFloat(c.borderTopWidth) >= 1) && !l[i].closest(FORA) ? 1 : 0]);
      }
      vale.forEach(function (x) { if (x[1] == null) return; var pai = x[1] && x[0].parentElement && x[0].parentElement.closest('[data-mfb="1"],[data-mfb="2"],.card,.panel,.painel'); x[0].setAttribute('data-mfb', !x[1] ? 0 : pai ? 2 : 1); });
      if (l.length > 400) pedir();
    };
    var pedir = function () { if (!marcado) { marcado = 1; livre(olhar); } };
    new w.MutationObserver(pedir).observe(d.body, { childList: true, subtree: true }); pedir();
  }
  function quadros() {
    Array.prototype.forEach.call(document.querySelectorAll('#content iframe'), function (f) { if (!f._cel) { f._cel = 1; f.addEventListener('load', function () { vestir(f); }); } vestir(f); });
  }
  function trocar() { raiz.classList.toggle('fb-cel', MQ.matches); if (!MQ.matches) { var a = $('mfb-avisos'); if (a) a.classList.remove('on'); document.body.classList.remove('mfb-teclado'); } quadros(); corDoTopo(); marcar(); if (API.aoTrocar) API.aoTrocar(); }
  if (MQ.addEventListener) MQ.addEventListener('change', trocar); else MQ.addListener(trocar);

  var API = window.FBCelular = { ativo: ativo, marcar: marcar, folha: folha, abrir: abrir, aba: aba, ir: ir, inicio: inicio, lerFeitas: lerFeitas, numeros: function (chat, notas) { N.chat = chat; N.notas = notas; numeros(); marcar(); } };
  // depois dos demais scripts da casca (ícones, menu e "Novo" já existem)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', montar); else montar();
})();
