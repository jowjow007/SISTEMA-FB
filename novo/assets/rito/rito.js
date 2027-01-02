/* ================================================================================================
   VERSÃO NOVA (/novo/) — peças do visual no padrão do Rito (23/12/2026). Estilos em rito.css.
   - Lateral: marca no topo, rótulo "Atendimento", alça de recolher na borda, cartão do usuário (foto, nome, cargo, sair),
     nome ao passar o mouse com o menu recolhido.
   - Topo: chave sol/lua; perfil com foto, nome e versão e, embaixo deles, as bolinhas de quem está online (verde) e
     ausente (amarelo) — 27/12/2026, antes ficavam no canto esquerdo. + Novo fica onde estava.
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
  var PAPEL = { admin: 'Administrador', gestor: 'Gestor', cliente: 'Cliente', membro: 'Membro', conselheiro: 'Conselheiro', sindico: 'Síndico' };
  var SOL = '<svg class="tema-icone-sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>';
  var LUA = '<svg class="tema-icone-lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>';

  function escuro() { return document.documentElement.getAttribute('data-theme') !== 'light'; }

  // ---------------------------------------------------------------- topo
  function montarTopo() {
    var tb = $('topbar'); if (!tb) return;
    if (!$('rt-top-esq')) {
      var esq = document.createElement('div'); esq.id = 'rt-top-esq'; esq.className = 'rt-top-esq';
      esq.innerHTML = '<div class="rt-online" id="rt-online" aria-live="polite"></div>';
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
  }
  function pintarTema() {
    var b = $('rt-tema'); if (!b) return; var e = escuro();
    b.setAttribute('data-escuro', String(e)); b.setAttribute('aria-pressed', String(e));
    var t = e ? 'Alternar para modo claro' : 'Alternar para modo noturno'; b.title = t; b.setAttribute('aria-label', t);
  }
  // equipe online: lê a faixa do portal (só admin e gestor veem, a mesma regra do portal antigo) e desenha bolinhas embaixo do
  // nome e da versão, no botão do perfil (27/12/2026). Cada bolinha tem a foto (ou a inicial) e o anel verde (online) ou
  // amarelo (ausente); o nome aparece ao parar o mouse. Tocar nas bolinhas não abre o perfil.
  var ultimoOnline = null;
  function montarEu() {
    var av = $('gl-topo-perfil'), n = av && av.querySelector('.gl-topo-nome'); if (!n) return null;
    var col = av.querySelector('.rt-eu-col');
    if (!col) {
      col = document.createElement('span'); col.className = 'rt-eu-col';
      col.innerHTML = '<span class="rt-eu-l1"></span><span class="rt-eu-qtd" id="rt-eu-qtd"></span><span class="rt-eu-on" id="rt-eu-on"></span><span class="gl-sr" id="rt-eu-resumo"></span>';
      av.insertBefore(col, n);
      var l1 = col.firstChild; l1.appendChild(n);
      var ver = document.createElement('span'); ver.className = 'rt-eu-ver'; l1.appendChild(ver);
      col.querySelector('.rt-eu-on').addEventListener('click', function (ev) { ev.stopPropagation(); ev.preventDefault(); });
      av.setAttribute('aria-describedby', 'rt-eu-resumo');
      ultimoOnline = null;
    }
    // versão do portal (e do app, dentro do PortalFB.exe): a mesma etiqueta do canto, que fica escondida no computador
    var vt = document.querySelector('#topbar .logout-wrap .version-tag'), vv = col.querySelector('.rt-eu-ver');
    if (vt && vv.textContent !== vt.textContent) vv.textContent = vt.textContent;
    if (vt && vv.title !== (vt.title || '')) vv.title = vt.title || '';
    return col;
  }
  function espelharOnline() {
    var col = montarEu(); if (!col) return;
    var src = $('online-strip'), h = src ? src.innerHTML : '';
    if (h === ultimoOnline) return; ultimoOnline = h;
    var dst = col.querySelector('.rt-eu-on'), out = '';
    if (src) Array.prototype.forEach.call(src.querySelectorAll('.online-face'), function (f) {
      var t = f.getAttribute('title') || '', esc = function (x) { return String(x).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
      if (f.classList.contains('mais')) { out += '<span class="rt-bol mais" title="' + esc(t) + '">' + esc(f.textContent) + '</span>'; return; }
      var bg = f.style.backgroundImage || '';
      out += '<span class="rt-bol' + (f.classList.contains('ausente') ? ' ausente' : '') + (bg ? ' com-foto' : '') + '" title="' + esc(t) + '"'
        + (bg ? ' style="background-image:' + esc(bg) + '"' : '') + '>' + (bg ? '' : esc(f.textContent)) + '</span>';
    });
    dst.innerHTML = out;
    var rot = src ? ((src.querySelector('.online-label') || {}).textContent || '').trim() : '';
    var nOn = src ? src.querySelectorAll('.online-face:not(.mais):not(.ausente)').length : 0, mais = src && src.querySelector('.online-face.mais'), rn = /(\d+)\s*online/i.exec(rot);
    $('rt-eu-qtd').textContent = src && (nOn || mais) ? (rn ? rn[1] : nOn) + ' online' : '';
    dst.title = rot; $('rt-eu-resumo').textContent = rot ? 'Equipe: ' + rot : '';
    var av = $('gl-topo-perfil'); if (av) av.classList.toggle('rt-eu-com-on', !!out);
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
      // 27/12/2026: o nome do 1º grupo também recolhe o grupo inteiro (o clique é tratado em layout-menu.js)
      var r = document.createElement('button'); r.type = 'button'; r.className = 'rt-grupo-rot rt-grupo-tog rt-rot-inicio'; r.title = 'Recolher ou mostrar o grupo';
      r.setAttribute('aria-expanded', 'true');
      r.innerHTML = '<span>Atendimento</span>' + IC('chevron-down', 'rt-grupo-chev');
      ts.insertBefore(r, home);
    } else if (home) {
      var rot = ts.querySelector('.rt-rot-inicio'); if (rot.nextElementSibling !== home) ts.insertBefore(rot, home);
    }
    // o rótulo acima do Início é o nome do 1º grupo do menu (Administração › Organizar menu pode renomear ou trocar a ordem)
    var ri = ts.querySelector('.rt-rot-inicio'), g1 = ts.querySelector('#vg-menu .vg-cat-primeira');
    if (ri && g1) {
      var n1 = g1.classList.contains('vg-cat-solo') ? '' : ((g1.querySelector(':scope > .rt-grupo-rot') || {}).textContent || '').trim();
      var sp = ri.querySelector('span') || ri;
      if (sp.textContent !== n1) sp.textContent = n1;
      if (ri.hidden !== !n1) ri.hidden = !n1;
      var ctl = (g1.querySelector(':scope > .vg-grupo-itens') || {}).id || ''; if (ctl && ri.getAttribute('aria-controls') !== ctl) ri.setAttribute('aria-controls', ctl);
      if (window.__fbMenuRecolhidos) window.__fbMenuRecolhidos();
    }
    if (!ts.querySelector('.rt-alca')) {
      var a = document.createElement('button'); a.type = 'button'; a.className = 'rt-alca';
      a.addEventListener('click', function () { esconderDica(); var o = $('sidebar-toggle'); if (o) o.click(); setTimeout(pintarAlca, 30); });
      ts.appendChild(a);
      new MutationObserver(pintarAlca).observe(ts, { attributes: true, attributeFilter: ['class'] });
      pintarAlca();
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
    var t = ev.target.closest && ev.target.closest('#tabstrip .vg-grupo-itens > .vg-linha > .tab-btn, #tabstrip .vg-grupo-itens > .vg-linha > .vg-fixo-proxy, #tabstrip .vg-home, #tabstrip #pt-nav-mapa, #rt-marca, #tabstrip .vg-fav-item');
    if (!t || t.closest('.rt-area')) { esconderDica(); return; }
    if (t.id === 'rt-marca') return mostrarDica(t, 'Fonseca e Braga', 'Portal do escritório');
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
    { org: 1, rot: 'Organizar menu', ic: 'workflow', ajuda: 'Grupos, áreas e nomes do menu lateral, do topo e da engrenagem. Ao salvar, muda para todos (cada pessoa continua vendo só o que tem liberado).' },
    { sel: '[data-vg-pasta="gestao"][data-vg-dest="senhas"]', rot: 'Senhas', ic: 'key-round' },
    { pasta: 'admin-seguranca', rot: 'Segurança', ic: 'shield-check' },
    { pasta: 'monitor-pcs', rot: 'Computadores', ic: 'monitor' },
    // 28/12/2026 (v430): Intimações (DJEN), ZapSign, Integrações e sistemas e WhatsApp saíram daqui; as ferramentas continuam no menu
    // do Rito, ainda sem equivalente no portal: o menu fica pronto e avisa que falta configurar
    { sep: 1 },
    { pend: 'cobranca', tela: 'valorhora', rot: 'Cobrança e valor-hora', ic: 'wallet', ajuda: 'Valor da hora de cada advogado, arredondamento e conta rápida. Só administradores veem.' },
    { pend: 'radar', tela: 'radar', rot: 'Radar e urgência', ic: 'bell', ajuda: 'Quando cada pendência vira média, alta ou crítica.' },
    { pend: 'pje', tela: 'tribunais', rot: 'Tribunais (PJe)', ic: 'landmark', ajuda: 'OABs acompanhadas no Diário, consulta ao CNJ e o site de cada tribunal.' },
    { pend: 'meta', rot: 'Instagram e anúncios', ic: 'megaphone', ajuda: 'Contatos vindos do Instagram e dos anúncios da Meta.' },
    { pend: 'site', tela: 'site', rot: 'Site do escritório', ic: 'globe', ajuda: 'Textos, contatos, fotos e chat da página do escritório.' },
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
      if (it.sub) { b.addEventListener('click', function () { marcarSub(b, it); mostrarPendente(null); mostrarOrganizar(false); }); if (b.classList.contains('active')) marcarSub(b, it); }
      else if (it.abrir) b.addEventListener('click', it.abrir);
      else if (it.org) { b.id = 'rt-adm-org-bt'; b.addEventListener('click', function () { marcarSub(b, it); mostrarPendente(null); mostrarOrganizar(true); }); }
      else if (it.pend) { if (!it.tela) b.classList.add('rt-pend'); b.addEventListener('click', function () { marcarSub(b, it); mostrarOrganizar(false); mostrarPendente(it); }); }
      // 28/12/2026: a seção abre "dentro" da Administração (layout-menu.js __fbAdmCtx): a pílula continua no cabeçalho
      else { b.dataset.rtIr = '1'; b.addEventListener('click', function () { var m = botaoMenu(it); if (!m) return; if (window.__fbAdmCtx) window.__fbAdmCtx.abrir(m, { rot: it.rot, botao: b, semAbas: !!it.semAbas }); else m.click(); }); b._rt = it; }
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
      // seções já configuradas (28/12/2026): cada uma desenha a própria tela (window.FBAdmTelas)
      var telaDe = it.tela && window.FBAdmTelas && window.FBAdmTelas[it.tela]; cx.className = telaDe ? 'rdr' : 'rt-adm-pend';
      if (telaDe) { telaDe(cx); return; }
      cx._rdr = (cx._rdr || 0) + 1;
      cx.innerHTML = '<div class="rt-adm-pend-ic">' + IC(it.ic) + '</div><h3></h3><p class="rt-adm-pend-txt"></p><p class="rt-adm-pend-aviso">Ainda não está configurado no portal.</p>';
      cx.querySelector('h3').textContent = it.rot; cx.querySelector('.rt-adm-pend-txt').textContent = it.ajuda;
    }
    // Organizar menu (24/12/2026): o organizador (organizar-menu.html) num quadro; ele lê e grava pela casca (layout-menu.js)
    function alturaOrg() { var q = $('rt-adm-org'); if (!q || q.hidden) return; var t = q.getBoundingClientRect().top; q.style.setProperty('--rt-org-h', Math.max(560, Math.round(innerHeight - t - 28)) + 'px'); }
    function mostrarOrganizar(sim) {
      var q = $('rt-adm-org');
      if (!sim) { if (q) { q.hidden = true; var f0 = q.querySelector('iframe'); if (f0) f0.remove(); } return; }
      if (!q) { q = document.createElement('div'); q.id = 'rt-adm-org'; q.className = 'rt-adm-org'; ajuda.parentNode.insertBefore(q, ajuda.nextSibling); }
      ['admin-sub-usuarios', 'admin-sub-abas'].forEach(function (id) { var e = $(id); if (e) e.style.display = 'none'; });
      var pd = $('rt-adm-pend'); if (pd) pd.hidden = true;
      q.hidden = false;
      if (!q.querySelector('iframe')) { var f = document.createElement('iframe'); f.className = 'rt-org-quadro'; f.title = 'Organizar o menu do portal'; f.src = 'organizar-menu.html?v=7'; q.appendChild(f); }
      alturaOrg();
    }
    window.addEventListener('resize', alturaOrg);
    // seções que levam a outra ferramenta só aparecem se a pessoa tem acesso a ela
    function conferir() { bar.querySelectorAll('button[data-rt-ir]').forEach(function (b) { var m = botaoMenu(b._rt); b.hidden = !(m && m.style.display !== 'none'); }); }
    conferir(); bar._conferir = conferir;
  }

  // ---------------------------------------------------------------- início
  function ciclo() {
    if (!DESK.matches) return;
    montarTopo(); montarLateral(); espelharOnline(); montarAdmin();
    var ba = document.querySelector('#admin-view .rt-config-barra'); if (ba && ba._conferir && $('admin-view').offsetParent) ba._conferir();
  }
  function iniciar() {
    ciclo();
    setInterval(ciclo, 1500);
    new MutationObserver(window.__fbMarcarVeus).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'open'] });
    DESK.addEventListener && DESK.addEventListener('change', function () { if (DESK.matches) ciclo(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
