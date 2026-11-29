/* ================================================================================================
   PORTAL NOVO (/novo/) — PONTE DO CABEÇALHO (22/11/2026)
   Cada página tem UM cabeçalho: o da casca (caminho, título, descrição). As abas e ações principais da ferramenta
   (que antes formavam um "segundo título" dentro do quadro) aparecem à direita do título, e o original fica
   escondido só visualmente. Nada é recriado: cada botão do cabeçalho aciona o controle REAL da ferramenta
   (o mesmo clique, a mesma troca de valor), então permissões, dados e regras continuam os da ferramenta.
   A configuração é por pasta da página aberta no quadro (tools/<pasta>/).
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var IC = function (n) { return window.FBIcone ? window.FBIcone(n) : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // rótulo limpo: sem emojis/símbolos decorativos; quando só sobra símbolo, usa o title
  var ROT = {};
  function rotulo(el) {
    if (el.id && ROT[el.id]) return ROT[el.id];
    var t = (el.getAttribute('data-gl-rot') || el.innerText || el.textContent || '').replace(/[←-⇿⌀-➿⬀-⯿\u{1F000}-\u{1FAFF}️‍▦☰⬆✓✔]/gu, '').replace(/\s+/g, ' ').trim();
    if (t.length < 2) t = (el.getAttribute('title') || el.getAttribute('aria-label') || t).trim();
    return t;
  }
  function ativo(el) {
    return /(^|\s)(active|ativa|ativo|on|sel|selected)(\s|$)/.test(el.className || '') || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true';
  }
  // visível para a ferramenta: nenhum ancestral com display:none (o nosso esconder é só visual, não conta)
  function liberado(el) {
    if (!el || el.disabled) return false;
    var w = el.ownerDocument.defaultView;
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hidden || w.getComputedStyle(n).display === 'none') return false;
    }
    return true;
  }
  var todos = function (doc, sel) { return sel ? Array.prototype.slice.call(doc.querySelectorAll(sel)) : []; };

  // ---------------------------------------------------------------- configuração por ferramenta
  // abas: grupos de abas (o primeiro com 2+ opções liberadas vai ao cabeçalho; com 1 só, a faixa some)
  // busca / selecao: campos espelhados; acoes: botões; ocultar: o que era o "segundo título"
  var CFG = {
    'minhas-anotacoes': { abas: ['#viewBtnLista,#viewBtnKanban,#viewBtnEnviadas'], acoes: '#imprimirBtn', ocultar: '#topbar' },
    'chat': {
      busca: '#busca-conversas', icones: '#btn-notif', acoes: '#btn-nova-conversa, #btn-etiquetas-side',
      rotulos: { 'btn-nova-conversa': 'Nova conversa', 'btn-etiquetas-side': 'Etiquetas', 'btn-ver-arquivadas': 'Arquivadas' },
      abas: function (d) {
        var arq = d.getElementById('btn-ver-arquivadas'), vendoArq = !!(arq && ativo(arq));
        var r = todos(d, '#type-tabs > .type-tab').filter(liberado).map(function (b) {
          return { el: b, ativo: !vendoArq && ativo(b), antes: function () { if (arq && ativo(arq)) arq.click(); } };
        });
        if (arq && liberado(arq)) r.push({ el: arq, ativo: vendoArq, so: function () { if (!ativo(arq)) arq.click(); } });
        return r;
      },
      ocultar: '.sidebar-head-top, #type-tabs, .sidebar-actions-row'
    },
    'conferencia-emails': { abas: ['#abas > button'], ocultar: '#topo' },
    'agenda-teste': { abas: ['#subnav > button'] },
    // "Sugestões" da Matriz (formulário antigo que manda e-mail) fica de fora: o portal já tem Escritório › Sugestões
    'matriz-demandas': { abas: ['#modeTabs > .mode-tab'], acoes: '#syncRefreshBtn', icoAcoes: { syncRefreshBtn: 'refresh-cw' }, ocultar: 'header.masthead' },
    'peticoes': { abas: ['body > header .view-tabs > button'], ocultar: 'body > header' },
    'documentos': {
      quando: function (d) { return !d.body.classList.contains('modo-cobrancas'); },
      abas: ['#tipo-seg > button'], extras: [{ rot: 'Histórico', href: 'historico.html', icone: 'arrow-up-right' }],
      ocultar: '.card:has(> #tipo-seg), .gl-voltar, #gl-modelos', ocultarSempre: '.gl-voltar, #gl-modelos'
    },
    'contratos': {
      abas: function (d) {   // todos os tipos de documento + Contrato de associação, numa barra só
        var ger = d.querySelector('#ctr-subnav [data-sub="gerador"]'), assoc = d.querySelector('#ctr-subnav [data-sub="associacao"]');
        var noGerador = !ger || ativo(ger);
        var r = todos(d, '#tipo-seg > button').filter(liberado).map(function (b) {
          return { el: b, ativo: noGerador && ativo(b), antes: function () { if (ger && !ativo(ger)) ger.click(); } };
        });
        if (assoc && liberado(assoc)) r.push({ el: assoc, ativo: ativo(assoc) });
        return r;
      },
      ocultar: '#ctr-subnav, body > header, .card:has(> #tipo-seg)'
    },
    'calculadoras': { abas: ['main > .segmented > button'], ocultar: 'body > header' },
    'condominios': {
      quando: function (d) { return d.documentElement.classList.contains('fb-grupo'); },
      abas: ['#tabs-nav > button:not(.voltar-inicio)'], acoes: '[data-docs-enviar]', ocultar: 'header.topbar'
    },
    // na ocorrência aberta: data do julgamento, liberar, julgada e editar à frente do título; Resumo/Provas/Alegações/Decisão como abas
    'sessoes-julgamento': {
      selecao: '#sel-condo', abas: ['.passos > button', '.chips > .chip[data-condo]'],
      acoes: '[data-ir="ementario"], [data-ir="conselheiros"], #nova-ocorrencia, label.btn:has(> #importar), #oc-data, #oc-liberar, #oc-recolher, #oc-realizada, #oc-desfazer, .barra > [data-editar]',
      ocultar: 'body > header, .seletor-condo, .chips:has(> .chip[data-condo]), .barra:has(> #oc-data)'
    },
    'noticias': { abas: ['header .toolbar .chip'], acoes: '#refreshBtn', ocultar: 'body > header' },
    'sugestoes': { abas: ['header .toolbar .chip'], ocultar: 'body > header' },
    'numeros-escritorio': { abas: ['.tabnav-inner > .tab-btn'], ocultar: 'body > header h1, body > header .sub, body > header .brand-logo, nav.tabnav' },
    'remuneracao': { abas: ['#abas > button'] },
    'organograma': { acoes: '#btn-sync, #btn-add', ocultar: 'body > header' },
    'monitor-pcs': { ocultar: 'main > h1' },
    'gestao': {
      abas: ['#subtabs-nav > button[data-subtab-id]', '.panel.active #cp-inner-nav > button'],
      acoes: '.panel.active .mod-head button, .panel.active .mod-head label.btn, #colab-acoes button',
      ocultar: '.panel.active > .frame-toolbar'
    }
  };
  // Administração (mesma página da casca)
  var ADMIN = { abas: ['#admin-view .admin-subtabs > button'] };

  // ---------------------------------------------------------------- leitura da página aberta
  var E = { doc: null, obs: null, sinal: '', itens: [], timer: null };
  function quadroAtivo() {
    var P = window.__fbPortal; if (!P || !P.ativa) return null;
    var id = P.ativa(); if (!id || id === '__home__') return null;
    if (id === '__admin__') return { doc: document, cfg: ADMIN, pasta: '__admin__' };
    var f = P.quadro(id), d = null; try { d = f && f.contentDocument; } catch (e) {}
    if (!d || !d.body) return null;
    var m = /\/tools\/([^/]+)\//.exec(d.location.pathname); var pasta = m ? m[1] : '';
    return { doc: d, cfg: CFG[pasta] || null, pasta: pasta, quadro: f };
  }
  function estiloNoQuadro(d) {
    if (d === document || d.getElementById('gl-ponte-css')) return;
    var s = d.createElement('style'); s.id = 'gl-ponte-css';
    // escondido só visualmente: a ferramenta continua lendo/mostrando os controles como antes (estados, permissões)
    s.textContent = '.gl-na-casca{position:absolute!important;width:1px!important;height:1px!important;min-height:0!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;'
      + 'clip-path:inset(50%)!important;visibility:hidden!important;margin:0!important;padding:0!important;border:0!important;white-space:nowrap!important;}'
      + '.gl-sumir-casca{display:none!important;}';
    (d.head || d.documentElement).appendChild(s);
  }
  function grupoDeAbas(d, cfg) {
    if (typeof cfg.abas === 'function') return cfg.abas(d);
    var fora = function (b) { return !(cfg.semAbas && b.matches(cfg.semAbas)); };
    var g = (cfg.abas || []).map(function (sel) { return todos(d, sel).filter(liberado).filter(fora).map(function (b) { return { el: b, ativo: ativo(b) }; }); });
    return g.filter(function (x) { return x.length >= 2; })[0] || [];
  }
  function ler() {
    var q = quadroAtivo(); var it = { abas: [], acoes: [], icones: [], busca: null, sel: null, extras: [], ctx: q };
    if (!q || !q.cfg) return it;
    var d = q.doc, c = q.cfg;
    if (c.ocultarSempre) todos(d, c.ocultarSempre).forEach(function (x) { x.classList.add('gl-sumir-casca'); });
    ROT = c.rotulos || {};
    if (c.quando && !c.quando(d)) return it;
    estiloNoQuadro(d);
    it.abas = grupoDeAbas(d, c);
    // grupos com uma opção só (já aberta) não precisam de faixa nenhuma
    (typeof c.abas === 'function' ? [] : (c.abas || [])).forEach(function (sel) {
      var g = todos(d, sel).filter(liberado); if (g.length) g.forEach(function (b) { if (b.parentElement) b.parentElement.classList.add('gl-na-casca'); });
    });
    if (c.busca) { var b = d.querySelector(c.busca); if (b && liberado(b)) { it.busca = b; b.classList.add('gl-na-casca'); } }
    if (c.selecao) { var s = d.querySelector(c.selecao); if (s && liberado(s)) it.sel = s; }
    it.icones = todos(d, c.icones).filter(liberado);
    it.icones.forEach(function (a) { a.classList.add('gl-na-casca'); });
    it.acoes = todos(d, c.acoes).filter(liberado);
    it.acoes.forEach(function (a) { a.classList.add('gl-na-casca'); });
    if (c.ocultar) todos(d, c.ocultar).forEach(function (x) { x.classList.add('gl-na-casca'); });
    it.extras = c.extras || [];
    it.icoAcoes = c.icoAcoes || {};
    return it;
  }

  // ---------------------------------------------------------------- desenho no cabeçalho
  function caixa() { return $('gl-cab-ext'); }
  function sinal(it) {
    return JSON.stringify([it.abas.map(function (a) { return [rotulo(a.el), a.ativo]; }), it.acoes.map(function (a) { return [rotulo(a), a.className]; }),
      it.busca ? [it.busca.placeholder] : 0, it.icones.map(function (a) { return [a.title, a.className, a.innerHTML.length]; }), it.sel ? [it.sel.value, it.sel.options.length, it.sel.innerText.length] : 0, it.extras.map(function (x) { return x.rot; })]);
  }
  function principal(a) { return /(^|\s)(primary|btn-primary)(\s|$)/.test(a.className) || ['nova-ocorrencia', 'btn-add', 'oc-liberar', 'btn-nova-conversa'].indexOf(a.id) >= 0; }
  function desenhar(it) {
    var cx = caixa(); if (!cx) return;
    var s = sinal(it);
    E.itens = it;
    if (s === E.sinal) { if (it.busca && document.activeElement !== cx.querySelector('.gl-ext-busca input')) { var bi = cx.querySelector('.gl-ext-busca input'); if (bi && bi.value !== it.busca.value) bi.value = it.busca.value; } return; }
    E.sinal = s;
    var h = '';
    if (it.busca) h += '<label class="gl-ext-busca">' + IC('search') + '<input type="search" aria-label="' + esc(it.busca.placeholder || 'Buscar') + '" placeholder="' + esc(it.busca.placeholder || 'Buscar') + '" value="' + esc(it.busca.value) + '"></label>';
    // botões só de ícone da ferramenta (ex.: o sino do Chat), ao lado da busca
    h += it.icones.map(function (a, i) {
      var t = a.getAttribute('title') || a.getAttribute('aria-label') || rotulo(a), sv = a.querySelector('svg');
      return '<button type="button" class="gl-ext-ic' + (/(^|\s)muted(\s|$)/.test(a.className) ? ' apagado' : '') + '" data-c="' + i + '" title="' + esc(t) + '" aria-label="' + esc(t) + '">' + (sv ? sv.outerHTML : esc(rotulo(a))) + '</button>';
    }).join('');
    if (it.sel) h += '<label class="gl-ext-sel"><span class="gl-sr">' + esc(((it.sel.labels && it.sel.labels[0]) || {}).textContent || 'Escolher') + '</span><select>' + it.sel.innerHTML + '</select></label>';
    if (it.abas.length || it.extras.length) {
      h += '<div class="gl-ext-abas" role="tablist" aria-label="Seções desta página">' + it.abas.map(function (a, i) {
        return '<button type="button" role="tab" data-i="' + i + '" aria-selected="' + a.ativo + '" tabindex="' + (a.ativo ? 0 : -1) + '" class="' + (a.ativo ? 'active' : '') + '">' + esc(rotulo(a.el)) + '</button>';
      }).join('') + it.extras.map(function (x, i) {
        return '<a class="gl-ext-link" data-x="' + i + '" href="' + esc(x.href) + '" target="_blank" rel="noopener">' + esc(x.rot) + (x.icone ? IC(x.icone) : '') + '</a>';
      }).join('') + '</div>';
    }
    if (it.acoes.length) h += '<div class="gl-ext-acoes">' + it.acoes.map(function (a, i) {
      var arq = a.tagName === 'LABEL' && a.querySelector('input[type=file]'), ic = a.id && it.icoAcoes[a.id];
      if (ic) return '<button type="button" data-a="' + i + '" class="gl-ext-ic" title="' + esc(rotulo(a)) + '" aria-label="' + esc(rotulo(a)) + '">' + IC(ic) + '</button>';
      return '<button type="button" data-a="' + i + '" class="' + (principal(a) ? 'gl-primario' : 'gl-secundario') + '"' + (arq ? ' data-arquivo="1"' : '') + ' title="' + esc(a.title || rotulo(a)) + '">' + esc(rotulo(a)) + '</button>';
    }).join('') + '</div>';
    cx.innerHTML = h;
    cx.classList.toggle('on', !!h);
    var ab = cx.querySelector('.gl-ext-abas'); if (ab && !ab.querySelector('[tabindex="0"]')) { var p = ab.querySelector('[role=tab]'); if (p) p.tabIndex = 0; }
    if (it.sel) { var sv = cx.querySelector('.gl-ext-sel select'); sv.value = it.sel.value; }
    // links do cabeçalho apontam para a pasta da ferramenta aberta
    Array.prototype.forEach.call(cx.querySelectorAll('.gl-ext-link'), function (l) {
      try { l.href = new URL(it.extras[+l.dataset.x].href, it.ctx.doc.location.href).href; } catch (e) {}
    });
  }
  function agendar(ms) { clearTimeout(E.timer); E.timer = setTimeout(sincronizar, ms == null ? 120 : ms); }
  function sincronizar() {
    var it = ler(), q = it.ctx;
    // observa a página aberta (troca de aba, de condomínio, de módulo) para manter o cabeçalho igual a ela
    if (q && q.doc !== E.doc) {
      if (E.obs) E.obs.disconnect();
      E.doc = q.doc;
      if (q.doc !== document) {
        E.obs = new MutationObserver(function () { agendar(); });
        E.obs.observe(q.doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-selected', 'aria-pressed', 'disabled'] });
        if (q.quadro && !q.quadro.__glPonte) { q.quadro.__glPonte = 1; q.quadro.addEventListener('load', function () { E.doc = null; agendar(60); }); }
      } else E.obs = null;
    }
    if (!q) E.doc = null;
    desenhar(it);
    var c = $('content'), tela = !!(q && q.pasta === 'sistemas');
    if (c && c.classList.contains('gl-tela-cheia') !== tela) c.classList.toggle('gl-tela-cheia', tela);
  }
  window.__fbPonte = { sincronizar: function () { agendar(30); } };

  // ---------------------------------------------------------------- ações do cabeçalho → controles reais da ferramenta
  document.addEventListener('click', function (ev) {
    var cx = caixa(); if (!cx || !cx.contains(ev.target)) return;
    var it = E.itens; if (!it) return;
    var t = ev.target.closest('[data-i],[data-a],[data-c]'); if (!t) return;
    if (t.dataset.c != null) { var ic = it.icones[+t.dataset.c]; if (ic) ic.click(); }
    else if (t.dataset.i != null) { var a = it.abas[+t.dataset.i]; if (a) { if (a.so) a.so(); else { if (a.antes) a.antes(); a.el.click(); } } }
    else {
      var b = it.acoes[+t.dataset.a]; if (!b) return;
      if (t.dataset.arquivo) {   // escolher arquivos aqui (o clique é da pessoa) e entregar ao campo real da ferramenta
        var orig = b.querySelector('input[type=file]'), fi = document.createElement('input'); fi.type = 'file';
        ['multiple', 'webkitdirectory', 'accept'].forEach(function (k) { if (orig.hasAttribute(k)) fi.setAttribute(k, orig.getAttribute(k)); });
        fi.addEventListener('change', function () {
          var dt = new DataTransfer(); Array.prototype.forEach.call(fi.files, function (f) { dt.items.add(f); });
          orig.files = dt.files; orig.dispatchEvent(new Event('change', { bubbles: true }));
        });
        fi.click();
      } else b.click();
    }
    agendar(60); setTimeout(sincronizar, 400);
  });
  document.addEventListener('input', function (ev) {
    var cx = caixa(); if (!cx || !cx.contains(ev.target) || !E.itens || !E.itens.busca) return;
    var o = E.itens.busca; o.value = ev.target.value;
    o.dispatchEvent(new Event('input', { bubbles: true })); o.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  });
  document.addEventListener('change', function (ev) {
    var cx = caixa(); if (!cx || !cx.contains(ev.target) || ev.target.tagName !== 'SELECT' || !E.itens || !E.itens.sel) return;
    var o = E.itens.sel; o.value = ev.target.value; o.dispatchEvent(new Event('change', { bubbles: true })); agendar(60);
  });
  // teclado nas abas do cabeçalho: setas, Home e End trocam de aba (o foco acompanha)
  document.addEventListener('keydown', function (ev) {
    var b = ev.target; if (!b || b.getAttribute('role') !== 'tab' || !b.closest('#gl-cab-ext')) return;
    var tabs = Array.prototype.slice.call(b.parentNode.querySelectorAll('[role=tab]')), i = tabs.indexOf(b), k = ev.key;
    if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].indexOf(k) < 0) return;
    ev.preventDefault();
    var j = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[j].click();
    setTimeout(function () { var n = document.querySelector('#gl-cab-ext [role=tab][data-i="' + j + '"]'); if (n) n.focus(); }, 200);
  }, true);

  function iniciar() {
    var n = 0; (function vigiar() { sincronizar(); if (++n < 3) setTimeout(vigiar, 1500); })();
    setInterval(function () { if (!document.hidden) sincronizar(); }, 2500);   // rede de segurança (quadros que trocam de página sozinhos)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
