/* ================================================================================================
   PORTAL NOVO (/novo/) — ABAS INTERNAS ACESSÍVEIS (22/11/2026)
   Os seletores de painel local das ferramentas (Agenda, Compras, Notificações, Administração, Senhas...) viram
   tablist/tab/tabpanel: aria-selected e aria-controls, só a aba ativa no Tab, setas/Home/End trocam de aba.
   Não muda o funcionamento: a troca continua sendo o clique da própria ferramenta (o mesmo evento de antes).
   Carregado pela casca (index.html) e, dentro das ferramentas, por ds-teste.js.
   ================================================================================================ */
(function () {
  'use strict';
  if (window.__fbAbas) return;
  // painel de cada grupo (o que a aba controla). Botões que são ações (ex.: "← Início") ficam fora do tablist.
  var GRUPOS = [
    { sel: '#tabs-nav', tab: 'button:not(.voltar-inicio)', rot: 'Seções', painel: function () { return 'main'; } },
    { sel: '#subnav', tab: 'button[data-sub]', rot: 'Seções da agenda', painel: function () { return 'pag'; } },
    { sel: '#subtabs-nav', tab: 'button[data-subtab-id]', rot: 'Módulos', painel: function (b) { return 'panel-' + b.dataset.subtabId; } },
    { sel: '.inner-nav', tab: 'button', rot: 'Visões', painel: function (b) {   // ex.: data-cp-view="aprovacao" → #cp-view-aprovacao
      for (var i = 0; i < b.attributes.length; i++) { var m = /^data-(\w+)-view$/.exec(b.attributes[i].name); if (m) return m[1] + '-view-' + b.attributes[i].value; }
      return '';
    } },
    { sel: '.admin-subtabs', tab: 'button[data-sub]', rot: 'Administração', painel: function (b) { return 'admin-sub-' + b.dataset.sub; } }
  ];
  var n = 0;
  function set(el, a, v) { if (el.getAttribute(a) !== v) el.setAttribute(a, v); }
  function ativa(b) { return b.classList.contains('active') || b.classList.contains('ativa') || b.classList.contains('on'); }
  function abasDe(c, g) { return Array.prototype.filter.call(c.querySelectorAll(g.tab), function (b) { return b.parentNode === c; }); }
  function preparar(c, g) {
    var tabs = abasDe(c, g); if (!tabs.length) return;
    set(c, 'role', 'tablist'); if (!c.getAttribute('aria-label')) set(c, 'aria-label', g.rot);
    var atual = null;
    tabs.forEach(function (b) {
      if (!b.id) b.id = 'fb-aba-' + (++n);
      set(b, 'role', 'tab');
      var on = ativa(b); if (on && !atual) atual = b;
      set(b, 'aria-selected', String(on)); set(b, 'tabindex', on ? '0' : '-1');
      var pid = g.painel(b), p = pid && document.getElementById(pid);
      if (p) { set(b, 'aria-controls', pid); set(p, 'role', 'tabpanel'); if (on) set(p, 'aria-labelledby', b.id); }
    });
    if (!atual) set(tabs[0], 'tabindex', '0');
    // botões que não são abas (ex.: voltar) não podem ficar dentro do tablist como "abas"
    Array.prototype.forEach.call(c.children, function (x) { if (x.tagName === 'BUTTON' && tabs.indexOf(x) < 0) set(x, 'role', 'presentation'); });
  }
  var vigiados = [];
  function varrer() {
    GRUPOS.forEach(function (g) {
      Array.prototype.forEach.call(document.querySelectorAll(g.sel), function (c) {
        preparar(c, g);
        if (vigiados.indexOf(c) >= 0) return;
        vigiados.push(c); c.__fbGrupo = g;
        new MutationObserver(function () { preparar(c, g); }).observe(c, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      });
    });
  }
  // teclado: setas (e Home/End) movem e ativam; o foco volta para a aba ativa se a ferramenta redesenhar a barra
  document.addEventListener('keydown', function (ev) {
    var b = ev.target; if (!b || b.getAttribute('role') !== 'tab') return;
    var c = b.parentNode, g = c && c.__fbGrupo; if (!g) return;
    var k = ev.key, tabs = abasDe(c, g).filter(function (x) { return x.offsetParent !== null; }), i = tabs.indexOf(b);
    if (i < 0 || ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(k) < 0) return;
    ev.preventDefault();
    var j = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length;
    var alvo = tabs[j]; alvo.focus(); alvo.click();
    setTimeout(function () {
      if (document.activeElement && document.activeElement.getAttribute('role') === 'tab') return;
      var cont = document.querySelector(g.sel), sel = cont && cont.querySelector('[role="tab"][aria-selected="true"]');
      if (sel) sel.focus();
    }, 30);
  }, true);
  var agendado = false;
  function agendar() { if (agendado) return; agendado = true; (window.requestAnimationFrame || setTimeout)(function () { agendado = false; varrer(); }); }
  function iniciar() { varrer(); new MutationObserver(agendar).observe(document.body, { childList: true, subtree: true }); }
  window.__fbAbas = { varrer: varrer };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
