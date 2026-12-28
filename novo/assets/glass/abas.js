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
    var b = ev.target; if (!b || !b.getAttribute || b.getAttribute('role') !== 'tab') return;   // Esc repassado pela ferramenta chega com o documento como alvo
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
  // ---------------------------------------------------------------- Esc fecha o pop-up aberto
  // Fecha apertando o próprio "Cancelar"/"Fechar" da janela: sem esse botão, nada acontece. Ficam de fora as confirmações
  // obrigatórias (contrato, aviso de tarefa, foto, aceite de patrimônio) e a janela com texto digitado (para não perder o que foi escrito).
  var OBRIGATORIOS = '#ca-bd, #ta-backdrop, #aviso-foto-backdrop, #pat-aceite-backdrop, #tabstrip-backdrop, #gl-assist, #gl-assist-fundo, #gl-perfil-modal, .vg-conf';
  var JANELAS = '[id$="backdrop"], [id$="Backdrop"], [id$="-overlay"], [id$="-modal"], #modal, #modal-back, .modal-backdrop, [role="dialog"][aria-modal="true"]';
  function aparece(el) {
    if (!el || !el.getClientRects().length) return false;
    var s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0;
  }
  function janelasAbertas() {
    return Array.prototype.filter.call(document.querySelectorAll(JANELAS), function (m) {
      return aparece(m) && getComputedStyle(m).position === 'fixed' && !m.closest(OBRIGATORIOS);
    }).sort(function (a, b) { return (parseInt(getComputedStyle(b).zIndex, 10) || 0) - (parseInt(getComputedStyle(a).zIndex, 10) || 0); });
  }
  function botaoFechar(m) {
    return Array.prototype.filter.call(m.querySelectorAll('button, [role="button"]'), function (b) {
      if (!aparece(b) || b.disabled) return false;
      var r = String(b.getAttribute('aria-label') || b.textContent || '').replace(/\s+/g, ' ').trim();
      return /^(cancelar|fechar|✕|×|x)$/i.test(r);
    })[0] || null;
  }
  function comTextoDigitado(m) {
    return Array.prototype.some.call(m.querySelectorAll('textarea, input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden])'), function (c) {
      return aparece(c) && !c.readOnly && c.value !== c.defaultValue;
    });
  }
  // true = havia uma janela aberta aqui (fechou, ou ficou aberta de propósito por ter texto digitado ou ser sem botão de fechar)
  function fecharJanela() {
    var m = janelasAbertas()[0]; if (!m) return false;
    if (comTextoDigitado(m)) return true;
    var b = botaoFechar(m); if (b) b.click();
    return true;
  }
  // na casca: o foco costuma ficar no botão do cabeçalho, então o Esc também alcança a janela da ferramenta aberta
  function fecharNaFerramenta() {
    var P = window.__fbPortal; if (!P || !P.ativa || !P.quadro) return false;
    try { var f = P.quadro(P.ativa()), w = f && f.contentWindow; return !!(w && w.__fbAbas && w.__fbAbas.fecharJanela && w.__fbAbas.fecharJanela()); } catch (e) { return false; }
  }
  function painelDaCascaAberto() {
    var pop = document.getElementById('gl-perfil-pop'), fav = document.getElementById('vg-fav-pop');
    return !!document.querySelector('#user-menu-wrap [aria-expanded="true"]') || !!(pop && !pop.hidden) || !!(fav && fav.classList.contains('aberto'));
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Escape' || ev.defaultPrevented) return;
    if (janelasAbertas()[0]) {
      var aqui = janelasAbertas()[0], bt = comTextoDigitado(aqui) ? null : botaoFechar(aqui);
      if (bt) { ev.preventDefault(); ev.stopImmediatePropagation(); bt.click(); }
      return;
    }
    if (window.parent === window) {
      if (!painelDaCascaAberto() && fecharNaFerramenta()) { ev.preventDefault(); ev.stopImmediatePropagation(); }
      return;
    }
    // dentro de uma ferramenta, sem pop-up próprio: avisa a casca (fecha menu, sino, perfil...)
    if (ev.isTrusted) {
      try { window.parent.document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } catch (e) {}
    }
  }, true);

  window.__fbAbas = { varrer: varrer, fecharJanela: fecharJanela };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
