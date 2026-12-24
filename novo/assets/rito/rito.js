/* ================================================================================================
   VERSÃO NOVA (/novo/) — peças do visual no padrão do Rito (23/12/2026). Estilos em rito.css.
   - Lateral: marca no topo, rótulo "Atendimento", alça de recolher na borda, cartão do usuário (foto, nome, cargo, sair),
     nome ao passar o mouse com o menu recolhido.
   - Topo: data, equipe online (verde/amarelo), chave sol/lua no centro, + Novo como botão principal.
   - Véu: janelas por cima escurecem e desfocam o que fica atrás.
   Não move os botões que outras partes da casca reposicionam sozinhas (busca, Assistente, Agenda, + Novo, marca):
   usa a ordem do CSS e, para o + Novo e a marca, uma cópia que aciona o original.
   Inspirado no Rito (MIT, © 2026 Matheus Bueno Mongarde e contribuidores do Rito).
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var DESK = window.matchMedia('(min-width:861px)');
  var IC = function (n, c) { return window.FBIcone ? window.FBIcone(n, c) : ''; };
  var P = function () { return window.__fbPortal; };
  var MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  var PAPEL = { admin: 'Administrador', gestor: 'Gestor', cliente: 'Cliente', membro: 'Membro', conselheiro: 'Conselheiro', sindico: 'Síndico' };
  var SOL = '<svg class="tema-icone-sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
  var LUA = '<svg class="tema-icone-lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

  function escuro() { return document.documentElement.getAttribute('data-theme') !== 'light'; }

  // ---------------------------------------------------------------- topo
  function montarTopo() {
    var tb = $('topbar'); if (!tb) return;
    if (!$('rt-top-esq')) {
      var esq = document.createElement('div'); esq.id = 'rt-top-esq'; esq.className = 'rt-top-esq';
      var d = new Date();
      esq.innerHTML = '<span class="rt-data" title="Hoje">' + IC('calendar-days') + d.getDate().toString().padStart(2, '0') + ' ' + MESES[d.getMonth()] + '</span><div class="rt-online" id="rt-online" aria-live="polite"></div>';
      tb.insertBefore(esq, tb.firstChild);
      var e1 = document.createElement('div'); e1.className = 'rt-esp rt-esp1'; tb.insertBefore(e1, esq.nextSibling);
      var meio = document.createElement('div'); meio.id = 'rt-top-meio'; meio.className = 'rt-top-meio';
      meio.innerHTML = '<button type="button" id="rt-tema" class="tema-switch-track" data-escuro="false" aria-pressed="false">'
        + '<span aria-hidden="true" class="tema-estrela" style="width:2.5px;height:2.5px;top:8px;left:20px;animation-delay:0ms"></span>'
        + '<span aria-hidden="true" class="tema-estrela" style="width:2px;height:2px;bottom:9px;left:29px;animation-delay:850ms"></span>'
        + '<span aria-hidden="true" class="tema-estrela" style="width:2px;height:2px;top:13px;left:34px;animation-delay:1650ms"></span>'
        + '<span aria-hidden="true" class="tema-switch-thumb"></span><span class="tema-lado">' + SOL + '</span><span class="tema-lado">' + LUA + '</span></button>';
      tb.insertBefore(meio, e1.nextSibling);
      var e2 = document.createElement('div'); e2.className = 'rt-esp rt-esp2'; tb.insertBefore(e2, meio.nextSibling);
      $('rt-tema').addEventListener('click', function () {
        var b = $('vg-tema');
        if (b) b.click();
        else document.documentElement.setAttribute('data-theme', escuro() ? 'light' : 'dark');
        setTimeout(pintarTema, 30);
      });
      new MutationObserver(pintarTema).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
      pintarTema();
    }
    // + Novo no topo: aciona o botão original (que continua na lateral, escondido) e põe o menu embaixo deste
    if (!$('rt-novo')) {
      var nv = document.createElement('button'); nv.type = 'button'; nv.id = 'rt-novo'; nv.className = 'rt-novo';
      nv.setAttribute('aria-haspopup', 'menu'); nv.setAttribute('aria-controls', 'pt-menu-novo');
      nv.innerHTML = IC('plus') + '<span>Novo</span>';
      nv.addEventListener('click', function (ev) {
        ev.stopPropagation(); var o = $('pt-novo'); if (!o) return; o.click();
        var m = $('pt-menu-novo'); if (!m || !m.classList.contains('on')) return;
        var r = nv.getBoundingClientRect();
        m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, window.innerWidth - m.offsetWidth - 8)) + 'px';
        m.style.top = Math.round(r.bottom + 6) + 'px';
      });
      tb.appendChild(nv);
    }
    var nvo = $('pt-novo'), nvt = $('rt-novo'); if (nvo && nvt) nvt.style.display = nvo.style.display === 'none' ? 'none' : '';
  }
  function pintarTema() {
    var b = $('rt-tema'); if (!b) return; var e = escuro();
    b.setAttribute('data-escuro', String(e)); b.setAttribute('aria-pressed', String(e));
    var t = e ? 'Alternar para modo claro' : 'Alternar para modo noturno'; b.title = t; b.setAttribute('aria-label', t);
  }
  // equipe online: copia a faixa do portal (só admin e gestor veem, a mesma regra do portal antigo)
  var ultimoOnline = '';
  function espelharOnline() {
    var src = $('online-strip'), dst = $('rt-online'); if (!dst) return;
    var h = src ? src.innerHTML : '';
    if (h === ultimoOnline) return; ultimoOnline = h; dst.innerHTML = h;
    dst.style.display = h ? '' : 'none';
  }

  // ---------------------------------------------------------------- lateral
  function montarLateral() {
    var ts = $('tabstrip'); if (!ts) return;
    if (!$('rt-marca')) {
      var orig = document.querySelector('#topbar .gl-titulo');
      if (orig) {
        var m = orig.cloneNode(true); m.id = 'rt-marca'; m.setAttribute('role', 'button'); m.tabIndex = 0; m.title = 'Início';
        m.addEventListener('click', function () { var h = ts.querySelector('.vg-home'); if (h) h.click(); });
        m.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); m.click(); } });
        ts.insertBefore(m, ts.firstChild);
      }
    }
    var home = ts.querySelector('.vg-home');
    if (home && !ts.querySelector('.rt-rot-inicio')) {
      var r = document.createElement('div'); r.className = 'rt-grupo-rot rt-rot-inicio'; r.textContent = 'Atendimento'; r.setAttribute('aria-hidden', 'true');
      ts.insertBefore(r, home);
    } else if (home) {
      var rot = ts.querySelector('.rt-rot-inicio'); if (rot.nextElementSibling !== home) ts.insertBefore(rot, home);
    }
    if (!ts.querySelector('.rt-alca')) {
      var a = document.createElement('button'); a.type = 'button'; a.className = 'rt-alca';
      a.addEventListener('click', function () { esconderDica(); var o = $('sidebar-toggle'); if (o) o.click(); setTimeout(pintarAlca, 30); });
      ts.appendChild(a);
      new MutationObserver(pintarAlca).observe(ts, { attributes: true, attributeFilter: ['class'] });
      pintarAlca();
    }
    // rodapé: cartão do usuário (a foto e o nome continuam sendo pintados pela casca no mesmo botão)
    var rod = $('rt-rodape');
    if (!rod) {
      rod = document.createElement('div'); rod.id = 'rt-rodape'; rod.className = 'rt-rodape';
      rod.innerHTML = '<div class="rt-cartao"><button type="button" class="rt-sair" id="rt-sair" title="Sair da conta" aria-label="Sair da conta">' + IC('log-out') + '</button></div>';
      ts.appendChild(rod);
      $('rt-sair').addEventListener('click', function () { var b = $('mobile-logout-btn'); if (b) b.click(); });
    }
    var av = $('gl-topo-perfil'), cartao = rod.querySelector('.rt-cartao');
    if (av && av.parentNode !== cartao) {
      cartao.insertBefore(av, cartao.firstChild);
      if (!av.dataset.rt) {
        av.dataset.rt = '1';
        // o painel do perfil abre para cima do cartão (antes abria embaixo do topo)
        av.addEventListener('click', function () { setTimeout(function () {
          var pop = $('gl-perfil-pop'); if (!pop || pop.hidden) return; var rr = av.getBoundingClientRect();
          pop.style.right = 'auto'; pop.style.left = Math.round(rr.left) + 'px';
          pop.style.top = Math.max(8, Math.round(rr.top - pop.offsetHeight - 10)) + 'px';
        }, 0); });
      }
    }
    if (av) {
      var nome = av.querySelector('.gl-topo-nome'), quem = av.querySelector('.rt-quem');
      if (!quem) { quem = document.createElement('span'); quem.className = 'rt-quem'; av.appendChild(quem); }
      if (nome && nome.parentNode !== quem) quem.insertBefore(nome, quem.firstChild);
      var cg = quem.querySelector('.rt-cargo'); if (!cg) { cg = document.createElement('span'); cg.className = 'rt-cargo'; quem.appendChild(cg); }
      var pf = P() && P().perfil && P().perfil();
      var txt = pf ? (pf.cargo || PAPEL[pf.role] || 'Membro') : '';
      if (cg.textContent !== txt) cg.textContent = txt;
    }
  }
  function pintarAlca() {
    var ts = $('tabstrip'), a = ts && ts.querySelector('.rt-alca'); if (!a) return;
    var curta = ts.classList.contains('collapsed'), t = curta ? 'Expandir barra lateral' : 'Recolher barra lateral';
    var ic = curta ? 'chevron-right' : 'arrow-left';
    if (a.dataset.ic !== ic) { a.dataset.ic = ic; a.innerHTML = curta ? IC('chevron-right') : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>'; }
    a.title = t; a.setAttribute('aria-label', t); a.setAttribute('aria-expanded', String(!curta));
  }

  // ---------------------------------------------------------------- menu recolhido: nome ao passar o mouse
  var dica = null;
  function esconderDica() { if (dica) { dica.remove(); dica = null; } }
  function mostrarDica(el, txt, sub) {
    var ts = $('tabstrip'); if (!ts || !txt) return;
    if (!dica) { dica = document.createElement('div'); dica.className = 'rt-dica'; dica.setAttribute('role', 'tooltip'); document.body.appendChild(dica); }
    dica.innerHTML = ''; var b = document.createElement('div'); b.textContent = txt; dica.appendChild(b);
    if (sub) { var s = document.createElement('small'); s.textContent = sub; dica.appendChild(s); }
    var r = el.getBoundingClientRect(), rt = ts.getBoundingClientRect();
    dica.style.left = Math.round(rt.right + 14) + 'px'; dica.style.top = Math.round(r.top + r.height / 2) + 'px';
  }
  document.addEventListener('mouseover', function (ev) {
    var ts = $('tabstrip'); if (!ts || !ts.classList.contains('collapsed') || !DESK.matches) { esconderDica(); return; }
    var t = ev.target.closest && ev.target.closest('#tabstrip .vg-grupo-itens > .vg-linha > .tab-btn, #tabstrip .vg-home, #tabstrip #pt-nav-mapa, #rt-marca, #gl-topo-perfil, #rt-sair, #tabstrip .vg-fav-item');
    if (!t || t.closest('.rt-area')) { esconderDica(); return; }
    if (t.id === 'rt-marca') return mostrarDica(t, 'Fonseca e Braga', 'Portal do escritório');
    if (t.id === 'gl-topo-perfil') { var pf = P() && P().perfil && P().perfil(); return mostrarDica(t, pf ? (pf.displayName || pf.email || '') : 'Meu perfil', pf ? (pf.cargo || PAPEL[pf.role] || '') : ''); }
    if (t.id === 'rt-sair') return mostrarDica(t, 'Sair da conta');
    var sp = t.querySelector(':scope > span'); mostrarDica(t, (sp && sp.textContent.trim()) || t.title || t.getAttribute('aria-label') || '');
  });
  document.addEventListener('scroll', esconderDica, true);
  document.addEventListener('click', esconderDica, true);

  // ---------------------------------------------------------------- véu: janelas por cima escurecem e desfocam o fundo
  var SEL_VEU = '[class*="ackdrop"],[id*="ackdrop"],[class*="verlay"],[id*="verlay"],[class*="fundo"],[id*="fundo"],[class*="modal"],[id*="modal"],[class*="ightbox"],.visor';
  var tVeu = 0;
  function alfa(cor) { var m = /rgba?\(([^)]+)\)/.exec(cor || ''); if (!m) return 0; var p = m[1].split(','); return p.length > 3 ? parseFloat(p[3]) : 1; }
  function marcarVeus() {
    tVeu = 0;
    var W = window.innerWidth, H = window.innerHeight;
    document.querySelectorAll(SEL_VEU).forEach(function (el) {
      if (el.classList.contains('rt-veu') || el.closest('#tabstrip')) return;
      var cs = getComputedStyle(el); if (cs.position !== 'fixed' || cs.display === 'none') return;
      var a = alfa(cs.backgroundColor); if (a < 0.08 || a > 0.97) return;
      var r = el.getBoundingClientRect(); if (r.width < W * 0.9 || r.height < H * 0.9) return;
      el.classList.add('rt-veu');
    });
  }
  window.__fbMarcarVeus = function () { if (!tVeu) tVeu = requestAnimationFrame(marcarVeus); };


  // ---------------------------------------------------------------- Administração: barra de seções no topo (como as Configurações do Rito)
  var ADM = [
    { id: 'conta', rot: 'Minha conta', ic: 'user-round', ajuda: 'Nome, foto, e-mail e senha da sua conta.', abrir: function () { var b = $('gl-topo-perfil'); if (b) b.click(); } },
    { sep: 1 },
    { sub: 'usuarios', rot: 'Usuários', ic: 'users', ajuda: 'Quem acessa o portal, tipo de usuário e quais abas cada pessoa vê.' },
    { sub: 'abas', rot: 'Abas', ic: 'layout-grid', ajuda: 'Ferramentas do portal: nome, endereço, ordem e quem pode abrir.' },
    { sel: '[data-vg-pasta="gestao"][data-vg-dest="senhas"]', rot: 'Senhas', ic: 'key-round' },
    { pasta: 'admin-seguranca', rot: 'Segurança', ic: 'shield-check' },
    { pasta: 'monitor-pcs', rot: 'Computadores', ic: 'monitor' },
    { sep: 1 },
    { sel: '[data-vg-pasta="agenda-teste"][data-vg-dest="publicacoes"]', rot: 'Intimações (DJEN)', ic: 'gavel' },
    { pasta: 'zapsign-teste', rot: 'Assinaturas (ZapSign)', ic: 'file-signature' },
    { pasta: 'sistemas', rot: 'Integrações e sistemas', ic: 'external-link' },
    // do Rito, ainda sem equivalente no portal: o menu fica pronto e avisa que falta configurar
    { sep: 1 },
    { pend: 'cobranca', rot: 'Cobrança e valor-hora', ic: 'wallet', ajuda: 'Categorias profissionais, tabelas de honorários e arredondamento das horas.' },
    { pend: 'radar', rot: 'Radar e urgência', ic: 'bell', ajuda: 'Quando cada pendência vira média, alta ou crítica.' },
    { pend: 'pje', rot: 'Tribunais (PJe)', ic: 'landmark', ajuda: 'Acesso aos tribunais para intimações e protocolo.' },
    { pend: 'whatsapp', rot: 'WhatsApp', ic: 'message-square-text', ajuda: 'Número do escritório, setores, respostas e lembretes.' },
    { pend: 'meta', rot: 'Instagram e anúncios', ic: 'megaphone', ajuda: 'Contatos vindos do Instagram e dos anúncios da Meta.' },
    { pend: 'site', rot: 'Site do escritório', ic: 'globe', ajuda: 'Textos, fotos e contatos da página do escritório.' },
    { pend: 'tokens', rot: 'Tokens de API', ic: 'key-round', ajuda: 'Chaves para outros sistemas lerem e escreverem no portal.' },
    { pend: 'webhooks', rot: 'Webhooks', ic: 'external-link', ajuda: 'Avisos automáticos para outros sistemas quando algo acontece.' }
  ];
  function botaoMenu(it) {
    var ts = $('tabstrip'); if (!ts) return null;
    if (it.sel) return ts.querySelector('.tab-btn' + it.sel);
    var P0 = P(), abas = P0 && P0.abas ? P0.abas() : [];
    var t = abas.find(function (a) { return (a.url || '').indexOf('tools/' + it.pasta + '/') >= 0; });
    return t ? ts.querySelector('.tab-btn[data-tab-id="' + t.id + '"]') : null;
  }
  function montarAdmin() {
    var av = $('admin-view'), bar = av && av.querySelector('.admin-subtabs'); if (!bar || bar.dataset.rt) return;
    bar.dataset.rt = '1'; bar.classList.add('rt-config-barra'); bar.setAttribute('role', 'navigation'); bar.setAttribute('aria-label', 'Seções da administração');
    var orig = {}; Array.from(bar.querySelectorAll('button[data-sub]')).forEach(function (b) { orig[b.dataset.sub] = b; });
    bar.innerHTML = '';
    var ajuda = document.createElement('p'); ajuda.className = 'rt-config-ajuda'; bar.parentNode.insertBefore(ajuda, bar.nextSibling);
    function marcarSub(b, it) { bar.querySelectorAll('button').forEach(function (x) { x.classList.toggle('active', x === b); x.removeAttribute('aria-current'); }); b.setAttribute('aria-current', 'page'); ajuda.textContent = it.ajuda || ''; }
    ADM.forEach(function (it) {
      if (it.sep) { var s = document.createElement('span'); s.className = 'rt-config-sep'; s.setAttribute('aria-hidden', 'true'); bar.appendChild(s); return; }
      var b = it.sub ? orig[it.sub] : document.createElement('button');
      if (!b) return;
      b.type = 'button'; b.innerHTML = IC(it.ic) + '<span>' + it.rot + '</span>'; b.title = it.ajuda || ('Abrir ' + it.rot);
      if (it.sub) { b.addEventListener('click', function () { marcarSub(b, it); mostrarPendente(null); }); if (b.classList.contains('active')) marcarSub(b, it); }
      else if (it.abrir) b.addEventListener('click', it.abrir);
      else if (it.pend) { b.classList.add('rt-pend'); b.addEventListener('click', function () { marcarSub(b, it); mostrarPendente(it); }); }
      else { b.dataset.rtIr = '1'; b.addEventListener('click', function () { var m = botaoMenu(it); if (m) m.click(); }); b._rt = it; }
      bar.appendChild(b);
    });
    function mostrarPendente(it) {
      var cx = $('rt-adm-pend');
      if (!cx) { cx = document.createElement('div'); cx.id = 'rt-adm-pend'; cx.className = 'rt-adm-pend'; ajuda.parentNode.insertBefore(cx, ajuda.nextSibling); }
      ['admin-sub-usuarios', 'admin-sub-abas'].forEach(function (id) { var e = $(id); if (!e) return;
        if (it) { if (!e.dataset.rtDisp) e.dataset.rtDisp = e.style.display || 'block'; e.style.display = 'none'; }
        else if (e.dataset.rtDisp) { delete e.dataset.rtDisp; } });
      if (!it) { cx.hidden = true; return; }
      cx.hidden = false;
      cx.innerHTML = '<div class="rt-adm-pend-ic">' + IC(it.ic) + '</div><h3></h3><p class="rt-adm-pend-txt"></p><p class="rt-adm-pend-aviso">Ainda não está configurado no portal.</p>';
      cx.querySelector('h3').textContent = it.rot; cx.querySelector('.rt-adm-pend-txt').textContent = it.ajuda;
    }
    // seções que levam a outra ferramenta só aparecem se a pessoa tem acesso a ela
    function conferir() { bar.querySelectorAll('button[data-rt-ir]').forEach(function (b) { var m = botaoMenu(b._rt); b.hidden = !(m && m.style.display !== 'none'); }); }
    conferir(); setTimeout(conferir, 3000); setTimeout(conferir, 10000);
  }

  // ---------------------------------------------------------------- início
  function ciclo() {
    if (!DESK.matches) return;
    montarTopo(); montarLateral(); espelharOnline(); montarAdmin();
  }
  function iniciar() {
    ciclo();
    setInterval(ciclo, 1500);
    new MutationObserver(window.__fbMarcarVeus).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
    DESK.addEventListener && DESK.addEventListener('change', function () { if (DESK.matches) ciclo(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
