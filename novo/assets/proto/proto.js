/* ================================================================================================
   PORTAL NOVO (/novo/) — CASCA DO PROTÓTIPO 1 APROVADO (29/11/2026)
   Botão "Novo" (atalhos de criação), "Todas as páginas" (mapa de tudo o que a pessoa pode abrir) e Ctrl+K (busca).
   Não muda dados nem permissões: tudo abre pelos MESMOS botões do menu (layout-menu.js) e pelo portal (__fbPortal),
   então só aparece e só abre o que já está liberado para a pessoa.
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var IC = function (n, x) { return window.FBIcone ? window.FBIcone(n, x) : ''; };
  var P = function () { return window.__fbPortal; };
  var CFG = function () { return window.__fbMenuCfg; };
  var GL = function () { return window.__fbGlass || { icone: function () { return ''; }, iconeCategoria: function () { return 'folder'; }, intro: function () { return ''; } }; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var desktop = function () { return window.matchMedia('(min-width:861px)').matches; };

  // ---------------------------------------------------------------- ferramenta liberada pela pasta
  function abaDaPasta(f) {
    var p = P(), c = CFG(); if (!p || !c) return null;
    if (c.inativa && c.inativa(f)) return null;   // aba inativa (Organizar menu › Apagar): os atalhos do Novo também somem
    return p.abas().filter(function (t) { return c.pasta(t.url) === f && p.permitida(t.id); })[0] || null;
  }
  // botão do menu que abre o item (mesmas permissões e mesma lógica do portal)
  function botaoDoItem(it) {
    var m = $('vg-menu'); if (!m) return null;
    if (it.admin) return m.querySelector('.vg-cat .tab-btn[data-tab-id="__admin__"]');
    if (it.d) return m.querySelector('.vg-cat .vg-promo[data-vg-pasta="' + it.f + '"][data-vg-dest="' + it.d + '"]');
    var t = abaDaPasta(it.f); return t ? m.querySelector('.vg-cat .tab-btn[data-tab-id="' + t.id + '"]') : null;
  }
  function visivel(b) { return !!b && b.style.display !== 'none' && !b.classList.contains('vg-oculto') && !b.classList.contains('search-hidden'); }
  function rotulo(b) { var s = b && b.querySelector('span:not(.vg-aba-est)'); return s ? s.textContent.trim() : (b ? b.textContent.trim() : ''); }

  // ---------------------------------------------------------------- botão Novo
  var NOVOS = [
    { rot: 'Nova procuração', sub: 'Documentos', ic: 'file-signature', cor: 'var(--pt-prazo)', fundo: 'var(--pt-prazo-soft)', abrir: function () { var t = abaDaPasta('documentos'); if (!t) return false; P().selectTab(t.id, { destino: 'procuracao' }); } },
    { rot: 'Nova atividade', sub: 'Controle Jurídico', ic: 'calendar-plus', cor: 'var(--pt-tarefa)', fundo: 'var(--pt-tarefa-soft)', abrir: function () { var t = abaDaPasta('agenda-teste'); if (!t) return false; P().selectTab(t.id); } },
    { rot: 'Notificação de condomínio', sub: 'Condomínios', ic: 'file-warning', cor: 'var(--gl-warn)', fundo: 'var(--gl-warn-bg)', abrir: function () { var b = botaoDoItem({ f: 'condominios', d: 'notificacao' }); if (!visivel(b)) return false; b.click(); } },
    { rot: 'Contrato ou proposta', sub: 'Contratos e Propostas', ic: 'file-pen-line', cor: 'var(--pt-aud)', fundo: 'var(--pt-aud-soft)', abrir: function () { var t = abaDaPasta('contratos'); if (!t) return false; P().selectTab(t.id); } },
    { rot: 'Formatar petição', sub: 'Formatador F&B', ic: 'files', cor: 'var(--pt-comp)', fundo: 'var(--pt-comp-soft)', abrir: function () { var t = abaDaPasta('peticoes'); if (!t) return false; P().selectTab(t.id); } },
    { rot: 'Mensagem no chat', sub: 'Chat', ic: 'messages-square', cor: 'var(--gl-info)', fundo: 'var(--gl-info-bg)', abrir: function () { var t = abaDaPasta('chat'); if (!t) return false; P().selectTab(t.id); } }
  ];
  function disponivelNovo(n) {
    if (n.sub === 'Condomínios') return visivel(botaoDoItem({ f: 'condominios', d: 'notificacao' }));
    var mapa = { 'Documentos': 'documentos', 'Controle Jurídico': 'agenda-teste', 'Contratos e Propostas': 'contratos', 'Formatador F&B': 'peticoes', 'Chat': 'chat' };
    return !!abaDaPasta(mapa[n.sub]);
  }
  function montarNovo() {
    var ts = $('tabstrip'), lista = $('tabstrip-list'); if (!ts || !lista || $('pt-novo')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'pt-novo'; b.className = 'pt-novo';
    b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'pt-menu-novo');
    b.innerHTML = IC('plus') + '<span>Novo</span>';
    b.addEventListener('click', function (ev) { ev.stopPropagation(); alternarMenuNovo(b); });
    ts.insertBefore(b, ts.querySelector('.vg-home') || lista);
    var m = document.createElement('div'); m.id = 'pt-menu-novo'; m.className = 'pt-menu-novo'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Criar');
    m.addEventListener('click', function (ev) { ev.stopPropagation(); });
    document.body.appendChild(m);
    document.addEventListener('click', function () { fecharMenuNovo(); });
  }
  function fecharMenuNovo(devolver) {
    var m = $('pt-menu-novo'), b = $('pt-novo'); if (!m || !m.classList.contains('on')) return;
    m.classList.remove('on'); if (b) { b.setAttribute('aria-expanded', 'false'); if (devolver) b.focus(); }
  }
  function alternarMenuNovo(b) {
    var m = $('pt-menu-novo'); if (!m) return;
    if (m.classList.contains('on')) { fecharMenuNovo(); return; }
    var itens = NOVOS.filter(disponivelNovo);
    m.innerHTML = '<div class="pt-mn-t">Criar</div>' + (itens.length ? itens.map(function (n, i) {
      return '<button type="button" role="menuitem" data-i="' + NOVOS.indexOf(n) + '"><span class="pt-mn-ic" style="background:' + n.fundo + ';color:' + n.cor + '">' + IC(n.ic) + '</span><span>' + esc(n.rot) + '<small>' + esc(n.sub) + '</small></span></button>';
    }).join('') : '<p style="padding:8px 10px;color:var(--gl-muted-2);font-size:13px;margin:0">Nenhum atalho de criação liberado para você.</p>');
    m.querySelectorAll('button[data-i]').forEach(function (x) {
      x.addEventListener('click', function () { fecharMenuNovo(); fecharMapa(); var n = NOVOS[+x.dataset.i]; if (n.abrir() === false && window.console) console.warn('Novo: item indisponível', n.rot); });
    });
    var r = b.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 278)) + 'px';
    m.style.top = Math.min(r.bottom + 6, window.innerHeight - m.offsetHeight - 8) + 'px';
    m.classList.add('on'); b.setAttribute('aria-expanded', 'true');
    var r2 = m.getBoundingClientRect(); if (r2.bottom > window.innerHeight - 8) m.style.top = Math.max(8, window.innerHeight - r2.height - 8) + 'px';
    var f = m.querySelector('button'); if (f) f.focus();
  }
  document.addEventListener('keydown', function (ev) {
    var m = $('pt-menu-novo'); if (!m || !m.classList.contains('on')) return;
    var bs = Array.prototype.slice.call(m.querySelectorAll('button')), i = bs.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fecharMenuNovo(true); }
    else if (ev.key === 'ArrowDown') { ev.preventDefault(); (bs[i + 1] || bs[0]).focus(); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); (bs[i - 1] || bs[bs.length - 1]).focus(); }
    else if (ev.key === 'Tab') fecharMenuNovo();
  }, true);

  // ---------------------------------------------------------------- "Todas as páginas"
  function garantirItemMapa() {
    var ts = $('tabstrip'); if (!ts) return;
    var home = ts.querySelector('.vg-home'); if (!home) return;
    var sp = home.querySelector('span'); if (sp && sp.textContent !== 'Início') { sp.textContent = 'Início'; home.title = 'Início'; }
    var nv = $('pt-novo'); if (nv && nv.nextElementSibling !== home) ts.insertBefore(nv, home);
    if ($('pt-nav-mapa')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'pt-nav-mapa'; b.className = 'pt-nav-item';
    b.innerHTML = IC('layout-grid') + '<span>Todas as páginas</span>'; b.title = 'Todas as páginas';
    b.addEventListener('click', function () { abrirMapa(); var p = P(); if (p && p.fecharMenuMobile) p.fecharMenuMobile(); });
    home.parentNode.insertBefore(b, home.nextSibling);
    var sep = document.createElement('div'); sep.className = 'pt-sep'; sep.setAttribute('aria-hidden', 'true');
    b.parentNode.insertBefore(sep, b.nextSibling);
  }
  function paginas() {
    var c = CFG(); if (!c) return [];
    var promovidos = {}; c.menu().forEach(function (g) { g.itens.forEach(function (it) { if (it.d) promovidos[it.f + '|' + it.d] = 1; }); });
    var topo = c.noTopo ? c.noTopo() : [], casa = c.sobrasEm ? c.sobrasEm() : '';   // páginas que ficam no topo (ex.: Senhas) continuam nesta lista
    topo.forEach(function (it) { promovidos[it.f + '|' + it.d] = 1; });
    return c.menu().map(function (g) {
      var itens = [];
      (g.id === casa ? g.itens.concat(topo) : g.itens).forEach(function (it) {
        var b = botaoDoItem(it); if (!visivel(b)) return;
        var chave = it.admin ? '__admin__' : (it.d ? it.f + '|' + it.d : it.f);
        var subs = [];
        if (!it.admin) {
          subs = c.destinos(it.f).filter(function (de) {
            if (it.d) return de.id.indexOf(it.d + '.') === 0 || (it.f === 'condominios' && it.d === 'notificacao' && de.id === 'notificacao');
            return !promovidos[it.f + '|' + de.id.split('.')[0]];
          }).map(function (de) { return de.rot; });
          if (it.d && it.f === 'condominios' && it.d === 'notificacao') subs = subs.map(function (r) { return r; });
        }
        itens.push({ g: g, it: it, b: b, chave: chave, rot: rotulo(b), intro: GL().intro(chave) || GL().intro(it.f) || '', ic: GL().icone(chave, rotulo(b)) || 'folder', subs: subs });
      });
      return { g: g, itens: itens };
    }).filter(function (x) { return x.itens.length; });
  }
  function estrelaDe(b) { var l = b && b.closest('.vg-linha'); return l ? l.querySelector('.vg-aba-est') : null; }
  function montarPainelMapa() {
    var c = $('content'); if (!c || $('pt-mapa')) return;
    var d = document.createElement('section'); d.id = 'pt-mapa'; d.className = 'pt-mapa'; d.setAttribute('aria-labelledby', 'pt-mapa-tit'); d.hidden = true;
    d.innerHTML = '<div class="pt-mapa-in"><div class="pt-mapa-cab"><div><small>Portal</small><h1 id="pt-mapa-tit">Todas as páginas</h1><p id="pt-mapa-sub"></p></div>'
      + '<button type="button" class="gl-secundario" id="pt-mapa-fechar">' + IC('x') + '<span>Fechar</span></button></div>'
      + '<label class="pt-mapa-f">' + IC('search') + '<input id="pt-mapa-q" type="search" placeholder="Filtrar páginas…" aria-label="Filtrar páginas" autocomplete="off"></label><div id="pt-mapa-c"></div></div>';
    c.appendChild(d);
    $('pt-mapa-fechar').addEventListener('click', function () { fecharMapa(true); });
    $('pt-mapa-q').addEventListener('input', pintarMapa);
    d.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); fecharMapa(true); } });
  }
  var LISTA = [];
  function pintarMapa() {
    var q = norm(($('pt-mapa-q') || {}).value || ''), alvo = $('pt-mapa-c'); if (!alvo) return;
    LISTA = paginas();
    var total = LISTA.reduce(function (t, x) { return t + x.itens.length; }, 0);
    var sub = $('pt-mapa-sub'); if (sub) sub.textContent = total + ' páginas liberadas para você, em ' + LISTA.length + ' grupos. Toque na estrela para fixar nos Favoritos.';
    var h = LISTA.map(function (grp, gi) {
      var its = grp.itens.filter(function (x) { return !q || norm(x.rot + ' ' + x.intro + ' ' + x.subs.join(' ') + ' ' + grp.g.rot).indexOf(q) >= 0; });
      if (!its.length) return '';
      return '<section class="pt-mapa-g"><h2>' + IC(GL().iconeCategoria(grp.g.id)) + esc(grp.g.rot) + '<small>' + grp.itens.length + (grp.itens.length === 1 ? ' página' : ' páginas') + '</small></h2><div class="pt-mapa-c">'
        + its.map(function (x) {
          var est = estrelaDe(x.b), on = est && est.classList.contains('on');
          return '<div class="pt-pag" role="button" tabindex="0" data-g="' + gi + '" data-k="' + esc(x.chave) + '" aria-label="Abrir ' + esc(x.rot) + '">'
            + (est ? '<button type="button" class="pt-est' + (on ? ' on' : '') + '" data-k="' + esc(x.chave) + '" aria-pressed="' + !!on + '" aria-label="' + (on ? 'Tirar ' + esc(x.rot) + ' dos favoritos' : 'Adicionar ' + esc(x.rot) + ' aos favoritos') + '" title="' + (on ? 'Tirar dos favoritos' : 'Adicionar aos favoritos') + '">' + IC('star') + '</button>' : '')
            + '<b>' + IC(x.ic) + esc(x.rot) + '</b>' + (x.intro ? '<small>' + esc(x.intro) + '</small>' : '') + (x.subs.length ? '<span class="pt-subs">' + esc(x.subs.join(' · ')) + '</span>' : '') + '</div>';
        }).join('') + '</div></section>';
    }).join('');
    alvo.innerHTML = h || '<p class="pt-mapa-vazio">Nada encontrado.</p>';
  }
  function achar(k) { var r = null; LISTA.forEach(function (g) { g.itens.forEach(function (x) { if (x.chave === k) r = x; }); }); return r; }
  document.addEventListener('click', function (ev) {
    var est = ev.target.closest && ev.target.closest('#pt-mapa .pt-est');
    if (est) { ev.stopPropagation(); var x = achar(est.dataset.k), e2 = x && estrelaDe(x.b); if (e2) { e2.click(); setTimeout(pintarMapa, 400); setTimeout(pintarMapa, 1500); } return; }
    var card = ev.target.closest && ev.target.closest('#pt-mapa .pt-pag');
    if (card) { var y = achar(card.dataset.k); fecharMapa(); if (y && y.b) y.b.click(); }
  });
  document.addEventListener('keydown', function (ev) {
    var card = ev.target.closest && ev.target.closest('#pt-mapa .pt-pag');
    if (card && ev.target === card && (ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); card.click(); }
  });
  var mapaAberto = false;
  function abrirMapa() {
    montarPainelMapa(); var d = $('pt-mapa'); if (!d) return;
    if (!mapaAberto) { var q0 = $('pt-mapa-q'); if (q0) q0.value = ''; }   // cada abertura começa com todas as páginas (sem o filtro da vez anterior)
    pintarMapa(); d.hidden = false; d.classList.add('on'); mapaAberto = true;
    var it = $('pt-nav-mapa'); if (it) it.classList.add('on');
    var ts = $('tabstrip'); if (ts) ts.classList.add('pt-mapa-aberto');
    if (location.hash !== '#todas-as-paginas') { try { history.pushState({ ptMapa: 1 }, '', '#todas-as-paginas'); } catch (e) {} }
    document.title = 'Todas as páginas — Portal Fonseca e Braga';
    setTimeout(function () { var q = $('pt-mapa-q'); if (q && desktop()) q.focus(); }, 40);
  }
  function fecharMapa(voltar) {
    var d = $('pt-mapa'); if (!d || !mapaAberto) return;
    mapaAberto = false; d.classList.remove('on'); d.hidden = true;
    var it = $('pt-nav-mapa'); if (it) it.classList.remove('on');
    var ts = $('tabstrip'); if (ts) ts.classList.remove('pt-mapa-aberto');
    if (voltar && location.hash === '#todas-as-paginas') { try { history.back(); } catch (e) {} }
    if (window.__fbMenuOnde) window.__fbMenuOnde();
  }
  window.__ptMapa = { abrir: abrirMapa, fechar: fecharMapa };
  // qualquer navegação pelo menu fecha o painel
  document.addEventListener('click', function (ev) {
    if (!mapaAberto) return;
    var b = ev.target.closest && ev.target.closest('#tabstrip .tab-btn, #tabstrip .vg-home, #mobile-bottom-nav .mbn-item, #pt-menu-novo button');
    if (b && b.id !== 'pt-nav-mapa') fecharMapa();
  }, true);
  window.addEventListener('popstate', function () { if (location.hash === '#todas-as-paginas') { if (!mapaAberto) abrirMapa(); } else if (mapaAberto) fecharMapa(); });

  // ---------------------------------------------------------------- busca: Ctrl+K (a busca real do portal)
  function montarKbd() {
    var sb = document.querySelector('#topbar .search-box'); if (!sb || sb.querySelector('.pt-kbd')) return;
    var k = document.createElement('kbd'); k.className = 'pt-kbd'; k.textContent = 'Ctrl K'; k.setAttribute('aria-hidden', 'true'); sb.appendChild(k);
    var inp = $('global-search'); if (inp) { inp.placeholder = 'Buscar ferramenta ou página…'; inp.setAttribute('aria-keyshortcuts', 'Control+K'); }
  }
  function abrirBusca() {
    fecharMenuNovo();
    if (desktop()) { var i = $('global-search'); if (i) { i.focus(); i.select(); } }
    else { var b = $('mbn-pesquisa'); if (b) b.click(); }
  }
  function teclaBusca(ev) {
    if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && (ev.key === 'k' || ev.key === 'K')) { ev.preventDefault(); abrirBusca(); }
  }
  document.addEventListener('keydown', teclaBusca);
  // Ctrl+K também dentro das ferramentas (quadros do mesmo site)
  function ligarQuadros() {
    document.querySelectorAll('#content iframe').forEach(function (f) {
      if (f.dataset.ptK) return; f.dataset.ptK = '1';
      var ligar = function () { try { f.contentWindow.document.addEventListener('keydown', teclaBusca); } catch (e) {} };
      f.addEventListener('load', ligar); ligar();
    });
  }

  // ---------------------------------------------------------------- Agenda (07/12/2026): botão no topo, ao lado do Assistente
  // Abre a agenda em calendário (tools/agenda/, mesmos dados da Agenda (teste) / Controle Jurídico) cobrindo a área de conteúdo,
  // como "Todas as páginas". Só aparece para quem tem a aba Agenda (teste) liberada (mesma permissão; o banco confere de novo).
  var agAberta = false;
  function montarBotaoAgenda() {
    var ok = !!abaDaPasta('agenda-teste'), b = $('pt-agenda-btn');
    if (!ok) { if (b) b.style.display = 'none'; if (agAberta) fecharAgenda(); return; }
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.id = 'pt-agenda-btn'; b.className = 'gl-secundario';
      b.setAttribute('aria-controls', 'pt-agenda'); b.setAttribute('aria-expanded', 'false'); b.title = 'Agenda: calendário de reuniões, audiências, prazos e tarefas';
      b.innerHTML = IC('calendar-days') + '<span>Agenda</span>';
      b.addEventListener('click', function () { if (agAberta) fecharAgenda(true); else abrirAgenda(); });
    }
    if (b.style.display === 'none') b.style.display = '';
    // logo depois do Assistente, onde ele estiver (topo no computador, barra da página no celular); sem Assistente, depois da busca
    // (celular: a linha do Assistente fica escondida; a Agenda vai para o topo, como ícone, antes do megafone)
    var as = $('gl-assist-btn'), cel = !desktop(), meg = $('comunicados-btn');
    if (b.classList.contains('pt-ag-cel') !== cel) b.classList.toggle('pt-ag-cel', cel);
    if (cel && meg) { if (b.nextElementSibling !== meg) meg.parentNode.insertBefore(b, meg); b.setAttribute('aria-label', 'Agenda'); }
    else if (as && as.parentNode && as.style.display !== 'none') { if (as.nextElementSibling !== b) as.parentNode.insertBefore(b, as.nextSibling); }
    else { var sb = document.querySelector('#topbar .search-box'); if (sb && b.previousElementSibling !== sb) sb.parentNode.insertBefore(b, sb.nextSibling); }
  }
  function montarPainelAgenda() {
    var c = $('content'); if (!c) return null;
    var d = $('pt-agenda'); if (d) return d;
    d = document.createElement('section'); d.id = 'pt-agenda'; d.className = 'pt-agenda'; d.hidden = true; d.setAttribute('aria-label', 'Agenda');
    c.appendChild(d); return d;
  }
  function abrirAgenda() {
    if (!abaDaPasta('agenda-teste')) return;
    fecharMapa(); fecharMenuNovo();
    var d = montarPainelAgenda(); if (!d) return;
    if (!d.querySelector('iframe')) {
      var f = document.createElement('iframe'); f.title = 'Agenda'; f.src = 'tools/agenda/index.html';
      d.appendChild(f);
    }
    d.hidden = false; d.classList.add('on'); agAberta = true;
    var b = $('pt-agenda-btn'); if (b) { b.setAttribute('aria-expanded', 'true'); b.classList.add('on'); }
    var ts = $('tabstrip'); if (ts) ts.classList.add('pt-mapa-aberto');
    if (location.hash !== '#agenda') { try { history.pushState({ ptAgenda: 1 }, '', '#agenda'); } catch (e) {} }
    document.title = 'Agenda — Portal Fonseca e Braga';
    var p = P(); if (p && p.fecharMenuMobile) p.fecharMenuMobile();
    setTimeout(function () { var f = d.querySelector('iframe'); try { if (f) f.focus(); } catch (e) {} }, 60);
  }
  function fecharAgenda(voltar) {
    var d = $('pt-agenda'); if (!d || !agAberta) return;
    agAberta = false; d.classList.remove('on'); d.hidden = true;
    var b = $('pt-agenda-btn'); if (b) { b.setAttribute('aria-expanded', 'false'); b.classList.remove('on'); }
    var ts = $('tabstrip'); if (ts && !mapaAberto) ts.classList.remove('pt-mapa-aberto');
    if (voltar && location.hash === '#agenda') { try { history.back(); } catch (e) {} }
    if (window.__fbMenuOnde) window.__fbMenuOnde();
    if (voltar && b) b.focus();
  }
  window.__ptAgenda = { abrir: abrirAgenda, fechar: fecharAgenda };
  // qualquer navegação pelo menu (ou "Todas as páginas") fecha a agenda
  document.addEventListener('click', function (ev) {
    if (!agAberta) return;
    var b = ev.target.closest && ev.target.closest('#tabstrip .tab-btn, #tabstrip .vg-home, #pt-nav-mapa, #mobile-bottom-nav .mbn-item, #pt-menu-novo button');
    if (b) fecharAgenda();
  }, true);
  window.addEventListener('popstate', function () { if (location.hash === '#agenda') { if (!agAberta) abrirAgenda(); } else if (agAberta) fecharAgenda(); });

  function iniciar() {
    montarNovo(); montarKbd(); montarPainelMapa();
    var nAg = 0; (function esperarAgenda() { montarBotaoAgenda(); if (++nAg < 60) setTimeout(esperarAgenda, 1000); else setInterval(montarBotaoAgenda, 5000); })();
    window.addEventListener('resize', function () { setTimeout(montarBotaoAgenda, 50); });
    if (location.hash === '#agenda') { var na = 0; (function esperar() { if ($('vg-menu') && CFG() && P() && P().perfil() && abaDaPasta('agenda-teste')) abrirAgenda(); else if (++na < 60) setTimeout(esperar, 500); })(); }
    var lista = $('tabstrip-list'), tsx = $('tabstrip');
    if (tsx) new MutationObserver(garantirItemMapa).observe(tsx, { childList: true });
    if (lista) new MutationObserver(function () { garantirItemMapa(); if (mapaAberto) { var it = $('pt-nav-mapa'); if (it) it.classList.add('on'); } }).observe(lista, { childList: true, subtree: true });
    garantirItemMapa();
    var c = $('content'); if (c) new MutationObserver(ligarQuadros).observe(c, { childList: true });
    ligarQuadros();
    if (location.hash === '#todas-as-paginas') { var n = 0; (function esperar() { if ($('vg-menu') && CFG() && P() && P().perfil()) abrirMapa(); else if (++n < 60) setTimeout(esperar, 500); })(); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
