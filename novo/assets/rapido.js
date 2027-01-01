/* RESPOSTA RÁPIDA (31/12/2026): vale na casca do /novo/ e em toda ferramenta aberta nela (detalhes.js chama __fbRapido em cada quadro).
   1. CPF, CNPJ e telefone se formatam enquanto a pessoa digita. Só mexe no que é digitado: valor já gravado fica como está até
      alguém editar. Campo de busca, texto com observação ("falar com Ana"), 0800 e número de outro país (+1…) ficam livres.
      CNPJ aceita letras (formato novo da Receita, 2026). Campos que já tinham formatação própria (data-mask ou tamanho fixo) ficam de fora.
   2. Clique que chama o servidor: faixa fina no alto da ferramenta enquanto a resposta não vem.
   3. "Carregando…", "Salvando…" etc.: depois de 3 s mostra há quanto tempo; depois de 20 s avisa que está demorando.
      É só aparência (atributo + CSS): o texto do elemento não muda. */
(function () {
  'use strict';
  var parte = function (s, cortes, seps) { var r = '', p = 0; cortes.forEach(function (n, i) { var x = s.slice(p, p + n); if (x) r += (i ? seps[i - 1] : '') + x; p += n; }); return r; };
  function cpf(d) { return parte(d.slice(0, 11), [3, 3, 3, 2], ['.', '.', '-']); }
  function cnpj(d) { return parte(d.slice(0, 14).toUpperCase(), [2, 3, 3, 4, 2], ['.', '.', '/', '-']); }
  function documento(v, tipo) {
    if (!/\d/.test(v) || !/^[\dA-Za-z.\/\-\s]+$/.test(v)) return v;
    var a = v.replace(/[^\dA-Za-z]/g, ''), letras = /[A-Za-z]/.test(a);
    if (a.length > 14 || (letras && (tipo === 'cpf' || (tipo === 'doc' && a.length < 3)))) return v;
    return tipo === 'cnpj' || letras || a.length > 11 ? cnpj(a) : cpf(a);
  }
  function telefone(v) {
    if (!/^[\d()+.\-\s]+$/.test(v)) return v;
    var d = v.replace(/\D/g, ''), mais = v.trim().charAt(0) === '+';
    if (d.charAt(0) === '0' || (mais && d.slice(0, 2) !== '55')) return v;
    var pais = '';
    if (mais || (d.length > 11 && d.slice(0, 2) === '55')) { pais = '+55 '; d = d.slice(2); if (!d) return v; }
    if (d.length > 11) return v;
    if (d.length < 3) return pais + d;
    var n = d.slice(2), m = n.length > 8 ? 5 : 4;
    return pais + '(' + d.slice(0, 2) + ') ' + n.slice(0, m) + (n.length > m ? '-' + n.slice(m) : '');
  }
  function rotulo(i) {
    var l = i.labels && i.labels[0], p = i.parentElement;
    if (!l && p) l = p.querySelector('label') && p.querySelectorAll('input,select,textarea').length === 1 ? p.querySelector('label') : null;
    return (l ? l.textContent : i.getAttribute('aria-label') || '').trim();
  }
  function tipoDe(i) {
    if (i.__fbTipo !== undefined) return i.__fbTipo;
    var t = '', nome = [i.id, i.name, i.dataset.f, i.dataset.campo].filter(Boolean), dica = i.placeholder || '', r = rotulo(i);
    var casa = function (re) { return nome.some(function (n) { return re.test(n); }); };
    var livre = i.tagName !== 'INPUT' || !/^(text|tel)$/.test(i.type) || i.readOnly || i.dataset.mask || (i.maxLength > 0 && i.maxLength < 18)
      || casa(/busca|search|filtro/i) || /busc|pesquis|digite o nome|nome,/i.test(dica) || /busc|pesquis/i.test(r) || i.closest('[role=search]') || i.getAttribute('list');
    if (!livre) {
      if (casa(/cpf.?cnpj|cnpj.?cpf/i) || /^(CPF\s*(\/|ou|e)\s*CNPJ|CNPJ\s*(\/|ou|e)\s*CPF)/i.test(r)) t = 'doc';
      else if (casa(/cnpj$/i) || /^CNPJ\b/i.test(r)) t = 'cnpj';
      else if (casa(/cpf$/i) || /^CPF\b/i.test(r)) t = 'cpf';
      else if (casa(/(whatsapp|telefone|celular|fone)$/i) || /^(telefone|celular|whatsapp|tel\.?)\b/i.test(r)) t = 'tel';
    }
    return (i.__fbTipo = t);
  }
  function formatar(i) {
    var t = tipoDe(i); if (!t) return;
    var v = i.value, novo = t === 'tel' ? telefone(v) : documento(v, t); if (novo === v) return;
    // o cursor fica depois do mesmo número em que estava
    var vale = t === 'tel' ? /\d/ : /[\dA-Za-z]/, ate = i.selectionStart, n = 0, k, extra = 0;
    for (k = 0; k < ate; k++) if (vale.test(v.charAt(k))) n++;
    var noFim = ate === v.length;
    i.value = novo;
    if (t === 'tel' && novo.slice(0, 3) === '+55' && v.replace(/\D/g, '').length !== novo.replace(/\D/g, '').length) extra = 2;
    for (k = 0, n += extra; k < novo.length && n > 0; k++) if (vale.test(novo.charAt(k))) n--;
    try { k = noFim ? novo.length : k; i.setSelectionRange(k, k); } catch (e) {}
  }

  var ESPERA = /^\W{0,3}(carregando|salvando|gerando|enviando|buscando|lendo|processando|calculando|importando|baixando|preparando|conferindo|consultando|abrindo|atualizando|exportando|montando|subindo)\b[^\n]{0,60}(…|\.\.\.)\s*$/i;
  var TALVEZ = /(…|\.\.\.)/;
  var FORA = /google\.firestore|identitytoolkit|securetoken|firebaseinstallations|fcmregistrations|\/api\/wa\/(list|pendentes)/;
  window.__fbRapidoTeste = { documento: documento, telefone: telefone };
  window.__fbRapido = function (doc) {
    if (!doc || !doc.body || doc.__fbRapido) return; doc.__fbRapido = 1;
    var win = doc.defaultView, st = doc.createElement('style');
    st.textContent = '[data-fb-seg]::after{content:attr(data-fb-seg);font-size:.9em;opacity:.75;font-variant-numeric:tabular-nums;}'
      + '.fb-faixa{position:fixed;left:0;right:0;top:0;height:3px;z-index:2147483000;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .18s;}'
      + '.fb-faixa.on{opacity:1;}.fb-faixa i{position:absolute;top:0;bottom:0;width:34%;border-radius:3px;background:linear-gradient(90deg,transparent,#c8202f 45%,#ff6b73);}.fb-faixa.on i{animation:fbFaixa 1.15s ease-in-out infinite;}'
      + '@keyframes fbFaixa{from{left:-36%}to{left:102%}}@media (prefers-reduced-motion:reduce){.fb-faixa.on i{animation:none;left:0;width:100%;opacity:.6;}}@media print{.fb-faixa{display:none}[data-fb-seg]::after{content:none}}';
    doc.head.appendChild(st);
    var faixa = doc.createElement('div'); faixa.className = 'fb-faixa'; faixa.setAttribute('aria-hidden', 'true'); faixa.innerHTML = '<i></i>'; doc.body.appendChild(faixa);
    doc.addEventListener('input', function (ev) { if (!ev.isComposing && ev.target && ev.target.tagName === 'INPUT') formatar(ev.target); }, true);

    // esperas à vista e pedidos nascidos de um clique
    var esperas = new Map(), pedidos = new Set(), tique = null, clique = 0;
    function visivel(e) { return e.isConnected && e.getClientRects().length > 0; }
    function pintar() {
      var agora = Date.now(), algum = false;
      esperas.forEach(function (ini, e) {
        if (!e.isConnected || !ESPERA.test(e.textContent)) { e.removeAttribute('data-fb-seg'); esperas.delete(e); return; }
        if (!visivel(e)) { esperas.set(e, agora); e.removeAttribute('data-fb-seg'); return; }
        var s = Math.floor((agora - ini) / 1000); if (s < 90) algum = true;
        if (s >= 3) e.setAttribute('data-fb-seg', ' ' + s + ' s' + (s >= 20 && e.tagName !== 'BUTTON' && !e.closest('button') ? ' · demorando mais que o normal' : ''));
      });
      pedidos.forEach(function (p) { if (agora - p.t > 90000) pedidos.delete(p); else if (agora - p.t >= 300) algum = true; });
      faixa.classList.toggle('on', algum);
      if (!esperas.size && !pedidos.size) { clearInterval(tique); tique = null; }
    }
    function ligar() { if (!tique) tique = setInterval(pintar, 250); }
    function olhar(n) {
      var e = n.nodeType === 3 ? n.parentElement : n; if (!e || e.nodeType !== 1 || !TALVEZ.test(e.textContent)) return;
      var w = doc.createTreeWalker(e, 4), t, q = 0;
      while ((t = w.nextNode()) && q++ < 6000) if (t.data.length < 90 && ESPERA.test(t.data)) {
        var p = t.parentElement;
        if (p && !esperas.has(p) && !/^(SCRIPT|STYLE|OPTION|TITLE|TEXTAREA)$/.test(p.tagName) && ESPERA.test(p.textContent) && !p.closest('[contenteditable=true]')) { esperas.set(p, Date.now()); ligar(); }
      }
    }
    olhar(doc.body);
    new win.MutationObserver(function (ms) { ms.forEach(function (m) { if (m.type === 'characterData') olhar(m.target); else m.addedNodes.forEach(olhar); }); })
      .observe(doc.body, { childList: true, subtree: true, characterData: true });
    var acao = function (ev) { if (ev.type !== 'keydown' || ev.key === 'Enter') clique = Date.now(); };
    ['click', 'submit', 'keydown'].forEach(function (t) { doc.addEventListener(t, acao, true); });
    var original = win.fetch;
    if (typeof original === 'function') win.fetch = function (u) {
      var r = original.apply(win, arguments);
      try {
        if (Date.now() - clique < 400 && !FORA.test(String(u && u.url || u))) { var p = { t: Date.now() }, sai = function () { pedidos.delete(p); }; pedidos.add(p); ligar(); r.then(sai, sai); }
      } catch (e) {}
      return r;
    };
  };
  if (document.body) window.__fbRapido(document); else document.addEventListener('DOMContentLoaded', function () { window.__fbRapido(document); });
})();
