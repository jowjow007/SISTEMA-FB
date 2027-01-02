/* ═══ DETALHES DE UX (15/12/2026) — vídeos "10 detalhes de design" e "19 princípios de UX e animação"
   Só na versão nova (/novo/). Acabamento por cima da casca: não muda dados nem regras.
   1. Pulsar pra confirmar ......... todo botão afunda no toque e volta com mola
   2. Números rolando .............. os números da Início giram até o valor
   3. Cegueira à mudança ........... número que mudou acende o cartão
   4. Entrada em sequência ......... cartões da Início entram um depois do outro (só 1ª vez da sessão)
   5. Uso frequente ................ depois disso a Início aparece na hora, sem animação
   6. Ilusão de trabalho / 400 ms .. ferramenta abrindo pela 1ª vez mostra barra + esqueleto
   7. Ícone com desfoque ........... sol/lua do tema e estrela dos favoritos trocam com desfoque
   8. Noção de origem + escurecer .. menu "Novo" nasce do botão e o fundo recua
   9. Lei de Fitts ................. área de toque maior nas estrelas e ícones pequenos (detalhes.css) ═══ */
(function () {
  'use strict';
  var $ = function (q, c) { return (c || document).querySelector(q); };
  var $$ = function (q, c) { return Array.prototype.slice.call((c || document).querySelectorAll(q)); };
  var MOLA = 'linear(0, .45 8%, .86 17%, 1.06 27%, 1.09 33%, 1.04 45%, .99 60%, 1)';
  var temWA = typeof Element !== 'undefined' && Element.prototype.animate;

  /* 1. Pulsar pra confirmar ---------------------------------------------------------------- */
  window.__fbPulso = function (doc) {
    if (!temWA || !doc || doc.__fbPulso) return; doc.__fbPulso = 1;
    var alvo = null;
    doc.addEventListener('pointerdown', function (ev) {
      if (ev.button > 0) return;
      var b = ev.target.closest && ev.target.closest('button,[role="button"],.tab-btn,a.btn,a.pt-link,label.btn');
      if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true' || b.closest('[data-sem-pulso]')) return;
      var r = b.getBoundingClientRect(); if (!r.width || r.width > 700) return;
      alvo = b;
      b.animate([{ scale: '1' }, { scale: r.width > 280 ? '.985' : '.95' }], { duration: 90, easing: 'ease-out', fill: 'forwards' });
    }, true);
    var soltar = function () {
      if (!alvo) return; var b = alvo; alvo = null;
      var r = b.getBoundingClientRect();
      var a = b.animate([{ scale: r.width > 280 ? '.985' : '.95' }, { scale: '1' }], { duration: 420, easing: MOLA, fill: 'forwards' });
      a.onfinish = function () { try { b.getAnimations().forEach(function (x) { if (x.effect && x.effect.getKeyframes().some(function (k) { return 'scale' in k; })) x.cancel(); }); } catch (e) {} };
    };
    doc.addEventListener('pointerup', soltar, true); doc.addEventListener('pointercancel', soltar, true);
    doc.defaultView && doc.defaultView.addEventListener('blur', soltar);
  };
  window.__fbPulso(document);

  /* 2–5. Início: números rolando, mudança que acende, entrada em sequência ----------------- */
  var VISTOS = {};           // rótulo do número → último valor mostrado
  var entrou = false; try { entrou = sessionStorage.getItem('ptEntrada') === '1'; } catch (e) {}
  var primeiraVisita = !entrou;
  function rolar(el, de, para) {
    var txt = el.textContent.trim(); if (!/\d/.test(txt) || !temWA) return;
    var deTxt = String(de == null ? '' : de);
    el.textContent = '';
    var wrap = document.createElement('span'); wrap.className = 'pt-odo'; wrap.setAttribute('aria-hidden', 'true');
    var colunas = [];
    txt.split('').forEach(function (ch, i) {
      if (!/\d/.test(ch)) { var s = document.createElement('span'); s.textContent = ch; wrap.appendChild(s); return; }
      var d = document.createElement('span'), st = document.createElement('span');
      d.className = 'pt-odo__d'; st.className = 'pt-odo__s';
      st.innerHTML = '01234567890123456789'.split('').map(function (x) { return '<i>' + x + '</i>'; }).join('');
      d.appendChild(st); wrap.appendChild(d); colunas.push([st, +ch, i]);
    });
    el.appendChild(wrap);
    var n = colunas.length, fim = 0;
    colunas.forEach(function (c, k) {
      // dígito de partida: o do valor antigo na mesma posição (contando da direita); sem valor antigo, do zero
      var dAnt = deTxt.replace(/\D/g, ''), pos = dAnt.length - (n - k);
      var ini = pos >= 0 ? +dAnt[pos] : 0;
      var alvo = c[1] + (c[1] < ini || de == null ? 10 : 0);   // sempre gira para frente
      if (de == null && n - k <= 2) alvo = c[1] + 10;              // os da direita dão uma volta inteira na 1ª vez
      var dur = 1100 + k * 110; fim = Math.max(fim, dur);
      c[0].animate([{ transform: 'translateY(' + (-ini * 5) + '%)' }, { transform: 'translateY(' + (-alvo * 5) + '%)' }],
        { duration: dur, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
    });
    setTimeout(function () { if (el.contains(wrap)) el.textContent = txt; }, fim + 60);
  }
  function chaveKpi(v) { var k = v.closest('.pt-kpi'), r = k && $('.pt-kpi-r', k); return r ? r.textContent.trim() : ''; }
  function naTela(v) {   // só anima o que a pessoa está vendo (a Início pode montar escondida, atrás do "Entrando…")
    var app = document.getElementById('app-screen'); if (app && app.style.display !== 'flex') return false;
    var r = v.getBoundingClientRect(); if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight)) return false;
    // nada por cima (tela de "Entrando…", avisos, janelas): o ponto do meio do número tem de ser o próprio cartão
    var card = v.closest('.pt-kpi') || v, el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!el && card.contains(el);
  }
  var reTenta = null, T0 = 0, tentativas = 0;   // até ~18 s tentando; qualquer número novo recomeça a conta
  function tratarInicio() {
    var todos = $$('.pt-kpi-v'), kpis = todos.filter(naTela);
    // número ainda coberto (tela de entrada ou aviso sumindo devagar): olha de novo daqui a pouco
    if (!reTenta && tentativas < 60 && todos.some(function (v) { return !v.__ptVisto && kpis.indexOf(v) < 0; })) { tentativas++; reTenta = setTimeout(function () { reTenta = null; agendar(); }, 300); }
    if (kpis.some(function (v) { return !v.__ptVisto; })) tentativas = 0;
    kpis.forEach(function (v) {
      if (v.__ptVisto) return; v.__ptVisto = 1;
      var k = chaveKpi(v), novo = v.textContent.trim(), ant = VISTOS[k];
      if (!T0) T0 = Date.now();
      if (ant === undefined || !/\d/.test(ant)) { if (!entrou || (primeiraVisita && ant !== undefined && /\d/.test(novo) && Date.now() - T0 < 5000)) rolar(v, null, novo); }   // 1ª vez ou "–" virando número na 1ª visita
      else if (ant !== novo) {
        rolar(v, ant, novo);
        // só acende o cartão quando o número muda com a página já aberta (não na carga inicial dos dados)
        var card = v.closest('.pt-kpi'); if (card && Date.now() - T0 > 5000) { card.classList.add('pt-mudou'); setTimeout(function () { card.classList.remove('pt-mudou'); }, 1600); }
      }
      VISTOS[k] = novo;
    });
    if (!entrou && kpis.length && temWA) {
      entrou = true; try { sessionStorage.setItem('ptEntrada', '1'); } catch (e) {}
      $$('.pt-kpi, .pt-grade .pt-card, .pt-col > .pt-card, .pt-favs').forEach(function (c, i) {
        c.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
          { duration: 360, delay: Math.min(i, 8) * 45, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
      });
    }
  }

  /* 6. Ilusão de trabalho: ferramenta abrindo ----------------------------------------------- */
  var carga = null, cargaT = null, esperando = null;
  function montarCarga(content) {
    carga = document.createElement('div'); carga.className = 'pt-carga'; carga.setAttribute('aria-hidden', 'true');
    carga.innerHTML = '<div class="pt-carga__barra"><i></i></div>'
      + '<div class="pt-carga__osso" style="width:34%;height:30px"></div>'
      + '<div class="pt-carga__osso" style="width:52%;height:14px;margin-bottom:28px"></div>'
      + '<div class="pt-carga__lin"><div class="pt-carga__osso" style="height:110px"></div><div class="pt-carga__osso" style="height:110px"></div><div class="pt-carga__osso" style="height:110px"></div></div>'
      + '<div class="pt-carga__osso" style="height:44px;margin-top:10px"></div><div class="pt-carga__osso" style="height:44px"></div><div class="pt-carga__osso" style="width:70%;height:44px"></div>';
    content.appendChild(carga);
  }
  function pronto(ifr) { try { return ifr.__ptPronto || (ifr.contentDocument && ifr.contentDocument.readyState === 'complete' && ifr.contentDocument.body && ifr.contentDocument.body.childElementCount > 0); } catch (e) { return true; } }
  function esconderCarga() { clearTimeout(cargaT); esperando = null;
    // só quando está ligado: classList.remove avisa o MutationObserver mesmo sem mudar nada, e isso refazia a varredura 60 vezes por segundo, sem parar
    if (carga && carga.classList.contains('on')) carga.classList.remove('on'); }
  function vigiarQuadro(ifr) {
    if (ifr.__ptVigiado) return; ifr.__ptVigiado = 1;
    ifr.addEventListener('load', function () {
      ifr.__ptPronto = 1;
      try { window.__fbPulso(ifr.contentDocument); } catch (e) {} try { if (window.__fbRapido) window.__fbRapido(ifr.contentDocument); } catch (e) {}
      if (esperando === ifr) setTimeout(esconderCarga, 120);
    });
  }
  function quadroAtivo(content) {
    var ifr = $('iframe.active', content); if (!ifr) { esconderCarga(); return; }
    vigiarQuadro(ifr);
    if (pronto(ifr)) { try { window.__fbPulso(ifr.contentDocument); } catch (e) {} try { if (window.__fbRapido) window.__fbRapido(ifr.contentDocument); } catch (e) {} esconderCarga(); return; }
    if (esperando === ifr) return;
    esperando = ifr; if (!carga) montarCarga(content);
    clearTimeout(cargaT); cargaT = setTimeout(function () { if (esperando === ifr && !pronto(ifr)) carga.classList.add('on'); }, 150);
    setTimeout(function () { if (esperando === ifr) esconderCarga(); }, 15000);   // nunca fica preso
  }

  /* 7. Ícone com desfoque ------------------------------------------------------------------- */
  var LUA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>';
  var SOL = null;
  function trocarIcone(el, html) {
    if (!el) return;
    if (!temWA) { el.innerHTML = html; return; }
    var velho = $('svg', el);
    var sai = velho ? velho.animate([{ opacity: 1, filter: 'blur(0)', scale: '1' }, { opacity: 0, filter: 'blur(4px)', scale: '.6' }], { duration: 120, easing: 'ease-in', fill: 'forwards' }) : null;
    var entra = function () { el.innerHTML = html; var s = $('svg', el); if (s) s.animate([{ opacity: 0, filter: 'blur(4px)', scale: '.6', rotate: '-30deg' }, { opacity: 1, filter: 'blur(0)', scale: '1', rotate: '0deg' }], { duration: 320, easing: MOLA }); };
    if (sai) sai.onfinish = entra; else entra();
  }
  function iconeTema(animar) {
    var b = document.getElementById('vg-tema'); if (!b || !b.dataset.gl || !window.FBIcone) return;   // espera a casca desenhar o botão
    var escuro = document.documentElement.getAttribute('data-theme') !== 'light';
    var html = window.FBIcone(escuro ? 'sun' : 'moon') || (escuro ? b.innerHTML : LUA);   // mostra o tema para onde o botão leva
    if (b.__ptEscuro === escuro) return;
    var primeira = b.__ptEscuro === undefined; b.__ptEscuro = escuro;
    if (animar && !primeira) trocarIcone(b, html); else b.innerHTML = html;
  }
  document.addEventListener('click', function (ev) {
    var est = ev.target.closest && ev.target.closest('.vg-aba-est, .pt-est');
    if (!est || !temWA) return;
    var k = est.getAttribute('data-k');
    setTimeout(function () {   // a estrela é redesenhada pelo menu: anima a nova
      var alvos = k ? $$('.vg-aba-est[data-k="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"], .pt-est[data-k="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]') : [est];
      if (!alvos.length) alvos = [est];
      alvos.forEach(function (e) { var s = $('svg', e) || e; s.animate([{ filter: 'blur(3px)', scale: '.4', opacity: .3 }, { filter: 'blur(0)', scale: '1.25', opacity: 1, offset: .55 }, { scale: '1' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' }); });
    }, 30);
  }, true);

  /* 8. Menu "Novo": véu atrás ----------------------------------------------------------------- */
  var veu = null;
  function veuMenu() {
    var m = document.getElementById('pt-menu-novo'); var on = !!(m && m.classList.contains('on'));
    if (!veu) { veu = document.createElement('div'); veu.className = 'pt-veu'; veu.setAttribute('aria-hidden', 'true'); document.body.appendChild(veu); }
    veu.classList.toggle('on', on);
  }

  /* ligação ---------------------------------------------------------------------------------- */
  var agendado = false;
  function varrer() {
    agendado = false;
    tratarInicio();
    var content = document.getElementById('content'); if (content) quadroAtivo(content);
    iconeTema(true);
    veuMenu();
  }
  function agendar() { if (!agendado) { agendado = true; requestAnimationFrame(varrer); } }
  // janela do portal em segundo plano: pausa o brilho e a bolinha (o foco dentro de uma ferramenta conta como portal em uso)
  function foco() { setTimeout(function () { document.documentElement.classList.toggle('fb-longe', !document.hasFocus()); }, 50); }
  function iniciar() {
    iconeTema(false); window.addEventListener('blur', foco); window.addEventListener('focus', foco);
    new MutationObserver(agendar).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
    new MutationObserver(agendar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    agendar();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
