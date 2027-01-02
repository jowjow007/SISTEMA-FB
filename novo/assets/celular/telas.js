/* APP NO CELULAR — telas internas no desenho aprovado (02/01/2027). Só com a classe fb-cel (tela de até 860 px).
   Cada ferramenta continua a mesma (dados, permissões e cliques são os dela); aqui cada tela ganha o topo próprio, as
   pílulas e os cartões do esboço. celular.js chama: vestir(quadro) ao abrir a ferramenta e topo(pasta) para o cabeçalho. */
(function () {
  'use strict';
  var novos = { 'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>', image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    play: '<path d="m7 4 13 8-13 8z"/>', pause: '<path d="M8 5v14M16 5v14"/>', pencil: '<path d="M21.2 6.8a2.8 2.8 0 0 0-4-4L3.8 16.2a2 2 0 0 0-.5.8L2 21.4a.5.5 0 0 0 .6.6L7 20.7a2 2 0 0 0 .8-.5z"/>', send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>', download: '<path d="M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5"/>', 'message-circle': '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/>', 'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>', 'calendar': '<path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/>', 'trash-2': '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/>', 'sliders-horizontal': '<path d="M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4"/>', link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'
  };
  document.addEventListener('DOMContentLoaded', function () { var I = window.FB_ICONES || {}; Object.keys(novos).forEach(function (k) { if (!I[k]) I[k] = novos[k]; }); });   // icones.js carrega depois
  var ic = function (n) { return window.FBIcone ? window.FBIcone(n) : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var limpo = function (t) { return String(t || '').replace(/[←-⇿⌀-➿⬀-⯿\u{1F000}-\u{1FAFF}️‍]/gu, '').replace(/\s+/g, ' ').trim(); };
  var todos = function (d, s) { return Array.prototype.slice.call(d.querySelectorAll(s)); };
  // visível para a ferramenta (o que o celular esconde por desenho não conta)
  var tem = function (e) { return !!e && !e.hidden && !e.disabled && e.style.display !== 'none'; };
  var tocar = function (d, s) { var e = typeof s === 'string' ? d.querySelector(s) : s; if (e) e.click(); };
  var cel = function () { return window.FBCelular; };
  var CORES = ['aud', 'tar', 'comp', 'warn', 'ok', 'prazo'];
  function cor(t) { var n = 0; for (var i = 0; i < t.length; i++) n = (n * 31 + t.charCodeAt(i)) >>> 0; return CORES[n % CORES.length]; }
  function iniciais(t) { var p = limpo(t).replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(function (x, i, l) { return l.length < 3 || !/^(de|da|do|das|dos|e)$/i.test(x); }); return ((p[0] || '?')[0] + (p[1] ? p[1][0] : (p[0] || '')[1] || '')).toUpperCase(); }
  function avatar(t, foto) { return foto ? '<span class="mfb-avt" style="background-image:' + esc(foto) + '"></span>' : '<span class="mfb-avt ' + cor(t) + '">' + esc(iniciais(t)) + '</span>'; }

  // pílulas que passam para o lado: lista = [{rot, n, on, fn}]
  function pilulas(d, id, antesDe, lista, dentro) {
    var p = d.getElementById(id);
    if (!p) { if (!antesDe) return; p = d.createElement('div'); p.id = id; p.className = 'mfb-pil'; p.addEventListener('click', function (ev) { var b = ev.target.closest('button'); if (b && p._l[b.dataset.i]) { ev.stopPropagation(); p._l[b.dataset.i].fn(); } }); if (dentro) antesDe.insertBefore(p, antesDe.firstChild); else antesDe.parentNode.insertBefore(p, antesDe); }
    p._l = lista; var h = lista.map(function (x, i) { return '<button type="button" data-i="' + i + '" aria-pressed="' + !!x.on + '">' + esc(x.rot) + (x.n ? '<b>' + x.n + '</b>' : '') + '</button>'; }).join('');
    if (p._h !== h) { var ro = p.scrollLeft; p._h = h; p.innerHTML = h; p.scrollLeft = ro; var on = p.querySelector('[aria-pressed=true]'); if (on && (on.offsetLeft < p.scrollLeft || on.offsetLeft + on.offsetWidth > p.scrollLeft + p.clientWidth)) p.scrollLeft = on.offsetLeft - 20; }
  }
  // folha de opções com botões que já existem na ferramenta
  function itensDe(d, sel, icone) { return todos(d, sel).filter(tem).map(function (b) { return { icone: b.dataset.mfbIc || icone || 'chevron-right', rot: limpo(b.textContent).length > 1 ? limpo(b.textContent) : (b.title || b.getAttribute('aria-label') || ''), fn: function () { b.click(); } }; }); }
  function maisOpcoes(itens, titulo) { return { icone: 'ellipsis-vertical', rot: 'Mais opções', fn: function () { cel().folha(titulo || 'Mais opções', itens()); } }; }
  // pesquisa da própria ferramenta: a lupa do topo mostra e esconde o campo
  function lupa(d, campo, rot) { return { icone: 'search', rot: rot || 'Pesquisar', on: d.documentElement.classList.contains('mfb-busca'), fn: function () { var on = d.documentElement.classList.toggle('mfb-busca'), c = d.querySelector(campo); if (c && on) c.focus(); if (c && !on && c.value) { c.value = ''; c.dispatchEvent(new d.defaultView.Event('input', { bubbles: true })); } cel().marcar(); } }; }

  var T = {};

  // ================================================================ Chat e conversa
  T.chat = {
    topo: function (d) {
      var sh = d.getElementById('shell'), aberta = sh && sh.classList.contains('thread-open') && d.getElementById('thread-active').style.display !== 'none';
      if (!aberta) return { titulo: 'Chat', grande: 1, acoes: [{ icone: 'tags', rot: 'Etiquetas', fn: function () { tocar(d, '#btn-etiquetas-side'); } }, { icone: 'plus', rot: 'Nova conversa', fn: function () { tocar(d, '#btn-nova-conversa'); } }] };
      var nome = limpo(d.getElementById('thread-title').textContent).replace(/^#\s*/, ''), grupo = d.getElementById('thread-info').classList.contains('grupo'), av = d.querySelector('.conv-item.active .avatar'), pt = av && av.querySelector('.presence-dot');
      var on = pt && pt.classList.contains('online'), aus = pt && pt.classList.contains('ausente'), ac = [];
      if (tem(d.getElementById('btn-ligar'))) ac.push({ icone: 'phone', rot: 'Ligar', fn: function () { tocar(d, '#btn-ligar'); } });
      if (tem(d.getElementById('btn-video'))) ac.push({ icone: 'video', rot: 'Chamada de vídeo', fn: function () { tocar(d, '#btn-video'); } });
      if (grupo || !ac.length) ac.push({ icone: 'ellipsis-vertical', rot: 'Mais opções', fn: function () { tocar(d, '#btn-mais-conv'); } });
      return { titulo: nome, sub: grupo ? limpo(d.getElementById('thread-sub').textContent).replace(/[·›].*$/, '').trim() : on ? 'Online agora' : aus ? 'Ausente' : 'Opções da conversa', bem: on, avatar: avatar(nome, av && av.style.backgroundImage), ponto: on ? 'on' : aus ? 'aus' : '', cheia: 1, acoes: ac,
        voltar: function () { tocar(d, '#btn-voltar'); }, nome: function () { tocar(d, grupo ? '#thread-info' : '#btn-mais-conv'); } };
    },
    arrumar: function (d, w) {
      var arq = d.getElementById('btn-ver-arquivadas'), prio = d.getElementById('btn-prioritarias'), vendo = arq.classList.contains('on-arq'), soP = prio.classList.contains('on'), nl = todos(d, '.conv-item.nao-lida').length;
      var tipo = function (t) { return { el: d.querySelector('.type-tab[data-tipo=' + t + ']') }; }, na = function (t) { return !vendo && !soP && tipo(t).el.classList.contains('active'); };
      var ir = function (t) { return function () { if (vendo) arq.click(); if (soP) prio.click(); tipo(t).el.click(); }; }, qa = parseInt((arq.querySelector('.arq-qtd').textContent || '').replace(/\D/g, ''), 10) || 0;
      if (na('todos')) d._nl = nl;
      pilulas(d, 'mfb-pil', d.getElementById('tag-filter-row'), [{ rot: 'Todas', on: na('todos'), fn: ir('todos') }, { rot: 'Não lidas', n: d._nl, on: na('naolidas'), fn: ir('naolidas') }, { rot: 'Grupos', on: na('grupos'), fn: ir('grupos') },
        { rot: 'Arquivadas', n: qa, on: vendo, fn: function () { if (soP) prio.click(); arq.click(); } }, { rot: 'Prioritárias', on: soP, fn: function () { if (vendo) arq.click(); prio.click(); } }]);
      d.documentElement.classList.toggle('mfb-grupo', d.getElementById('thread-info').classList.contains('grupo'));
      var b = d.getElementById('busca-conversas'); if (b.placeholder !== 'Pesquisar conversa') b.placeholder = 'Pesquisar conversa';
      todos(d, '.conv-item .avatar:not([data-cor])').forEach(function (a) { var n = a.closest('.conv-item').querySelector('.conv-name').textContent; a.dataset.cor = cor(limpo(n).replace(/^#\s*/, '')); if (a.classList.contains('hash')) a.textContent = iniciais(n); });
      todos(d, '.conv-name:not([data-ok])').forEach(function (e) { e.dataset.ok = 1; e.textContent = e.textContent.replace(/^#\s*/, ''); });
      if (!d.getElementById('mfb-clipe')) {
        var c = d.createElement('button'); c.type = 'button'; c.id = 'mfb-clipe'; c.className = 'icon-btn'; c.setAttribute('aria-label', 'Anexar'); c.innerHTML = ic('paperclip');
        c.addEventListener('click', function () { cel().folha('Anexar', [{ icone: 'image', rot: 'Fotos', sub: 'Da galeria ou da câmera', fn: function () { tocar(d, '#btn-anexar'); } }, { icone: 'file-text', rot: 'Documento', sub: 'PDF, Word, Excel e outros', fn: function () { tocar(d, '#btn-anexar-doc'); } }]); });
        d.getElementById('btn-anexar').before(c);
      }
      todos(d, '.msg-audio-linha:not([data-mfb-som])').forEach(function (l) { som(d, w, l); });
    }
  };
  // tocador de áudio do esboço: botão, desenho da onda (o toque na onda avança) e o tempo
  function som(d, w, linha) {
    var a = linha.querySelector('audio'); if (!a) return; linha.dataset.mfbSom = 1;
    var x = d.createElement('span'); x.className = 'mfb-som'; var alt = [8, 14, 20, 12, 24, 16, 10, 22, 14, 18, 9, 15, 21, 12, 8, 17, 11], dur = linha.querySelector('.msg-audio-dur'), txt = dur ? limpo(dur.textContent) : '';
    x.innerHTML = '<button type="button" aria-label="Ouvir o áudio">' + ic('play') + '</button><span class="onda" aria-hidden="true">' + alt.map(function (h) { return '<i style="height:' + h + 'px"></i>'; }).join('') + '</span><small>' + esc(txt) + '</small>';
    var b = x.firstChild, o = x.children[1], s = x.lastChild, hora = function (n) { return Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0'); };
    b.addEventListener('click', function (ev) { ev.stopPropagation(); if (a.paused) { todos(d, 'audio').forEach(function (y) { if (y !== a) y.pause(); }); a.play().catch(function () {}); } else a.pause(); });
    o.addEventListener('click', function (ev) { ev.stopPropagation(); if (isFinite(a.duration)) { var r = o.getBoundingClientRect(); a.currentTime = a.duration * (ev.clientX - r.left) / r.width; } });
    var pinta = function () { b.innerHTML = ic(a.paused ? 'play' : 'pause'); b.setAttribute('aria-label', a.paused ? 'Ouvir o áudio' : 'Parar o áudio'); var f = isFinite(a.duration) && a.duration ? a.currentTime / a.duration : 0; todos(x, '.onda i').forEach(function (e, i) { e.style.opacity = f && i / alt.length >= f ? .35 : 1; }); if (a.currentTime) s.textContent = hora(a.currentTime); else if (txt) s.textContent = txt; else if (isFinite(a.duration)) s.textContent = hora(a.duration); };
    ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata'].forEach(function (e) { a.addEventListener(e, pinta); });
    linha.insertBefore(x, a);
  }

  // ================================================================ Minhas Anotações e tarefa recebida
  T['minhas-anotacoes'] = {
    topo: function (d) {
      var f = d.getElementById('detalheBackdrop');
      if (f.classList.contains('open')) { var env = /^Tarefa enviada/.test(d.getElementById('detalheTitulo').textContent); return { titulo: env ? 'Tarefa enviada' : 'Tarefa recebida', cheia: 1, voltar: function () { tocar(d, '#detalheFechar'); }, acoes: [maisOpcoes(function () { return itensDe(d, '#detalheAcoes .link-btn', 'link'); })] }; }
      return { titulo: 'Minhas Anotações', grande: 1, acoes: [{ icone: 'search', rot: 'Pesquisar tarefa', on: d.documentElement.classList.contains('mfb-busca'), fn: function () { var w = d.defaultView; if (!d.getElementById('viewBtnLista').classList.contains('active')) tocar(d, '#viewBtnLista'); if (w.__mfbBuscar) w.__mfbBuscar(); cel().marcar(); } }, { icone: 'plus', rot: 'Nova lista', fn: function () { tocar(d, '#novaListaBtn'); } }] };
    },
    arrumar: function (d) {
      var l = [['viewBtnLista', 'Lista'], ['viewBtnKanban', 'Kanban'], ['viewBtnEnviadas', 'Enviadas']].map(function (x) { var b = d.getElementById(x[0]); return tem(b) ? { rot: x[1], on: b.classList.contains('active'), fn: function () { b.click(); }, n: x[0] === 'viewBtnEnviadas' ? d.defaultView.__mfbEnviadas || 0 : 0 } : null; }).filter(Boolean);
      l.push({ rot: 'Imprimir', fn: function () { tocar(d, '#imprimirBtn'); } });
      pilulas(d, 'mfb-pil', d.getElementById('recebidasBanner'), l);
    }
  };

  // ================================================================ F&B-Jur (Agenda, Atividade, Processos, Processo, Publicações: jur.js)
  T['agenda-teste'] = { script: 'jur.js', topo: function (d, w) { return w.__fbjurCel ? w.__fbjurCel.topo() : null; } };

  window.FBTelas = {
    T: T, util: { ic: ic, esc: esc, limpo: limpo, todos: todos, tem: tem, tocar: tocar, cor: cor, iniciais: iniciais, avatar: avatar, pilulas: pilulas, itensDe: itensDe, maisOpcoes: maisOpcoes, lupa: lupa, cel: cel },
    tem: function (pasta) { return !!T[pasta]; },
    // põe o desenho no quadro e repete quando a ferramenta redesenhar (sem laço: o que já está certo não é mexido)
    vestir: function (ifr, v) {
      var d = ifr.contentDocument, w = ifr.contentWindow, m = /\/tools\/([^/]+)\//.exec(d.location.pathname), p = m && m[1], t = T[p]; if (!t || !d.body) return;
      d.documentElement.dataset.tela = p;
      if (!d.getElementById('fb-mfb-telas')) { var l = d.createElement('link'); l.id = 'fb-mfb-telas'; l.rel = 'stylesheet'; l.href = new URL('assets/celular/telas.css?v=' + v, document.baseURI).href; d.head.appendChild(l); }
      if (t.script && !d.getElementById('fb-mfb-js')) { var s = d.createElement('script'); s.id = 'fb-mfb-js'; s.src = new URL('assets/celular/' + t.script + '?v=' + v, document.baseURI).href; d.head.appendChild(s); }
      if (d._telas) return; var esp = 0;
      var faz = function () { esp = 0; if (!cel().ativo()) return; try { if (t.arrumar) t.arrumar(d, w); } catch (e) { if (window.console) console.warn('tela ' + p, e); } cel().marcar(); };
      // nas telas leves a arrumação entra antes de a tela ser pintada (sem piscar); no Chat, que muda muito, espera um instante
      var ob = new w.MutationObserver(function () { if (p === 'chat') { if (!esp) esp = setTimeout(faz, 40); } else { faz(); ob.takeRecords(); } });
      d._telas = faz; ob.observe(d.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-st', 'aria-selected'] }); faz();
    },
    topo: function (pasta, ifr) {
      if (!ifr) return null;
      try {
        var d = ifr.contentDocument, w = ifr.contentWindow, m = d && /\/tools\/([^/]+)\//.exec(d.location.pathname), p = m ? m[1] : pasta, t = T[p]; if (!t || !d || !d._telas) return null;
        var r = t.topo(d, w); if (r && p !== pasta && T[pasta] && !r.voltar) r.voltar = function () { w.location.href = new URL('../' + pasta + '/index.html' + w.location.search, w.location.href).href; };   // ferramenta aberta por dentro de outra (Condomínios › Sessões): volta para ela
        return r;
      } catch (e) { return null; }
    }
  };
})();
