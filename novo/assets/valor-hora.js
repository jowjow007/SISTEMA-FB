/* Administração › Cobrança e valor-hora (29/12/2026). Valor da hora de cada advogado, arredondamento e uma conta rápida.
   Fica em valorHora/tabela, que só administrador lê e grava (firestore.rules). Não vai em configPortal porque lá toda conta
   ativa lê, inclusive a de cliente. Valores em centavos e tempo em minutos, sempre inteiros. */
(function () {
  'use strict';
  var PASSOS = [[1, 'Não arredondar'], [6, 'De 6 em 6 minutos'], [10, 'De 10 em 10 minutos'], [15, 'De 15 em 15 minutos'], [30, 'De meia em meia hora'], [60, 'De hora em hora']];
  var MAX = 10000000; // R$ 100.000,00 por hora
  function centavos(t) {
    var s = String(t == null ? '' : t).replace(/R\$|\s/g, ''); if (!s) return 0;
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (!/^\d+\.\d{1,2}$/.test(s)) return null;
    var c = Math.round(parseFloat(s) * 100); return c <= MAX ? c : null;
  }
  function reais(c) { return 'R$ ' + (c / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function tempo(m) { var h = Math.floor(m / 60), r = m % 60; return h ? h + 'h' + (r ? String(r).padStart(2, '0') : '') : r + ' min'; }
  function inteiro(v, max) { var n = Math.floor(Number(v)); return isFinite(n) && n > 0 ? Math.min(n, max) : 0; }
  function limpar(c) {
    c = c || {}; var p = {}, o = c.pessoas || {};
    Object.keys(o).forEach(function (u) { var x = o[u] || {}, v = inteiro(x.valor, MAX); if (v) p[u] = { nome: String(x.nome || '').slice(0, 120), valor: v }; });
    return { pessoas: p, passo: PASSOS.some(function (x) { return x[0] === c.passo; }) ? c.passo : 1, minimo: inteiro(c.minimo, 480) };
  }
  // tempo cobrado: respeita o mínimo e sobe até o próximo passo
  function cobrar(min, valor, cfg) {
    var m = inteiro(min, 600000); if (!m) return { minutos: 0, total: 0 };
    m = Math.ceil(Math.max(m, cfg.minimo) / cfg.passo) * cfg.passo;
    return { minutos: m, total: Math.round(m * valor / 60) };
  }
  window.FBValorHora = { centavos: centavos, limpar: limpar, cobrar: cobrar, reais: reais, tempo: tempo };

  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function bt(x, c) { var b = el('button', 'rdr-bt' + (c || ''), x); b.type = 'button'; return b; }
  function cliente(r) { return /^(cliente|sindico|conselho|conselheiro)/.test(String(r || '')); }
  function motivo(e) { return e && e.code === 'permission-denied' ? 'as regras novas do Firestore ainda não foram publicadas' : (e && e.message || String(e)); }

  window.FBAdmTelas = window.FBAdmTelas || {};
  window.FBAdmTelas.valorhora = function (cx) {
    if (window.FBRadar && FBRadar.estilo) FBRadar.estilo();
    if (!document.getElementById('vh-css')) { var st = el('style'); st.id = 'vh-css'; st.textContent = '.rdr input.vh-val{width:120px;height:34px;padding:0 10px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-grupo);color:inherit;font:inherit;text-align:right}.rdr select.vh-sel{height:34px;padding:0 10px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-grupo);color:inherit;font:inherit;width:auto!important;min-width:230px!important;max-width:100%}.rdr .vh-tab{max-width:640px}.rdr .vh-tab td{vertical-align:middle}.vh-lin{margin-top:12px}.vh-res{margin-top:14px;font-size:20px;font-weight:600;font-variant-numeric:tabular-nums}.rdr p.vh-det{margin:2px 0 10px}'; document.head.append(st); }
    cx.innerHTML = ''; var vez = cx._rdr = (cx._rdr || 0) + 1, A = el('section'), B = el('section'), C = el('section'), db = firebase.firestore(), cfg, gente; cx.append(A); A.append(el('p', '', 'Carregando…'));
    function gravar(botao, msg) {
      botao.disabled = true; msg.classList.remove('erro'); msg.textContent = 'Salvando…';
      return db.collection('valorHora').doc('tabela').set({ pessoas: cfg.pessoas, passo: cfg.passo, minimo: cfg.minimo, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp(), por: firebase.auth().currentUser.uid })
        .then(function () { msg.textContent = 'Salvo.'; conta(); }).catch(function (e) { msg.classList.add('erro'); msg.textContent = 'Não consegui salvar: ' + motivo(e) + '.'; }).then(function () { botao.disabled = false; });
    }
    function tabela() {
      A.innerHTML = ''; A.append(el('h3', '', 'Valor da hora de cada advogado'), el('p', '', 'Só administradores veem estes valores. Deixe em branco quem não cobra por hora.'));
      var tb = el('table', 'rdr-tab vh-tab'), h = el('tr'), campos = []; ['Nome', 'Valor da hora (R$)'].forEach(function (x) { var th = el('th', '', x); th.scope = 'col'; h.append(th); }); tb.append(h);
      gente.forEach(function (p) {
        var tr = el('tr'), a = el('td', '', p.nome), b = el('td'), i = el('input', 'vh-val'); if (p.saiu) a.append(' ', el('small', '', '(não está mais no portal)'));
        i.type = 'text'; i.inputMode = 'decimal'; i.maxLength = 14; i.placeholder = '0,00'; i.dataset.vh = p.uid; i.setAttribute('aria-label', 'Valor da hora de ' + p.nome); var v = cfg.pessoas[p.uid]; i.value = v ? reais(v.valor).slice(3) : '';
        b.append(i); tr.append(a, b); tb.append(tr); campos.push([p, i]);
      });
      var l = el('div', 'rdr-lin'), sv = bt('Salvar', ' cheio'), msg = el('span', 'rdr-msg'); msg.setAttribute('role', 'status');
      sv.addEventListener('click', function () {
        var novo = {}, ruim = null; campos.forEach(function (c) { var v = centavos(c[1].value); if (v === null) ruim = ruim || c; else if (v) novo[c[0].uid] = { nome: c[0].nome, valor: v }; });
        if (ruim) { msg.classList.add('erro'); msg.textContent = 'Confira o valor de ' + ruim[0].nome + ' (ex.: 450,00).'; ruim[1].focus(); return; }
        cfg.pessoas = novo; campos.forEach(function (c) { var v = novo[c[0].uid]; c[1].value = v ? reais(v.valor).slice(3) : ''; }); gravar(sv, msg);
      });
      l.append(sv, msg); A.append(tb, l);
    }
    function regras() {
      B.append(el('h3', '', 'Arredondamento'), el('p', '', 'O tempo sempre sobe até o próximo intervalo. O mínimo vale para atendimentos curtos.'));
      var l = el('div', 'rdr-lin vh-lin'), s = el('select', 'vh-sel'), m = el('input'), sv = bt('Salvar', ' cheio'), msg = el('span', 'rdr-msg'), r = el('label', '', 'Mínimo cobrado (minutos)'); msg.setAttribute('role', 'status');
      PASSOS.forEach(function (x) { var o = el('option', '', x[1]); o.value = x[0]; s.append(o); }); s.value = cfg.passo; s.dataset.vh = 'passo'; s.setAttribute('aria-label', 'Arredondamento do tempo');
      m.type = 'number'; m.min = 0; m.max = 480; m.value = cfg.minimo; m.id = 'vh-min'; r.htmlFor = 'vh-min';
      sv.addEventListener('click', function () { cfg.passo = +s.value; cfg.minimo = inteiro(m.value, 480); m.value = cfg.minimo; gravar(sv, msg); });
      l.append(s, r, m, sv, msg); B.append(l);
    }
    function conta() {
      var antes = C._ler ? C._ler() : null; C.innerHTML = ''; C.append(el('h3', '', 'Conta rápida'));
      var com = gente.filter(function (p) { return cfg.pessoas[p.uid]; });
      if (!com.length) { C._ler = null; C.append(el('p', '', 'Preencha o valor de pelo menos um advogado para calcular.')); return; }
      var l = el('div', 'rdr-lin vh-lin'), s = el('select', 'vh-sel'), h = el('input'), m = el('input'), lh = el('label', '', 'horas'), lm = el('label', '', 'minutos'), r = el('div', 'vh-res'), d = el('p', 'vh-det'), cp = bt('Copiar'), texto = '';
      com.forEach(function (p) { var o = el('option', '', p.nome); o.value = p.uid; s.append(o); }); s.setAttribute('aria-label', 'Advogado'); s.dataset.vh = 'quem'; r.setAttribute('role', 'status');
      [[h, 'vh-h', 9999, lh], [m, 'vh-m', 59, lm]].forEach(function (x) { x[0].type = 'number'; x[0].min = 0; x[0].max = x[2]; x[0].id = x[1]; x[0].placeholder = '0'; x[3].htmlFor = x[1]; });
      if (antes) { if (cfg.pessoas[antes[0]]) s.value = antes[0]; h.value = antes[1]; m.value = antes[2]; }
      C._ler = function () { return [s.value, h.value, m.value]; };
      function calc() {
        var min = inteiro(h.value, 9999) * 60 + inteiro(m.value, 59), p = cfg.pessoas[s.value], x = cobrar(min, p.valor, cfg);
        r.textContent = reais(x.total); d.textContent = min ? tempo(x.minutos) + (x.minutos !== min ? ' cobrados (trabalhados: ' + tempo(min) + ')' : '') + ' × ' + reais(p.valor) + ' por hora' : 'Informe o tempo trabalhado.';
        cp.hidden = !min; texto = s.options[s.selectedIndex].text + ': ' + tempo(x.minutos) + ' × ' + reais(p.valor) + '/h = ' + reais(x.total);
      }
      [s, h, m].forEach(function (x) { x.addEventListener('input', calc); });
      cp.addEventListener('click', function () { navigator.clipboard.writeText(texto).then(function () { cp.textContent = 'Copiado'; }, function () { cp.textContent = 'Não consegui copiar'; }).then(function () { setTimeout(function () { cp.textContent = 'Copiar'; }, 1800); }); });
      l.append(s, h, lh, m, lm); C.append(l, r, d, cp); calc();
    }
    Promise.all([db.collection('valorHora').doc('tabela').get(), db.collection('users').get()]).then(function (z) {
      if (cx._rdr !== vez) return; cfg = limpar(z[0].exists ? z[0].data() : {}); gente = []; var ja = {};
      z[1].forEach(function (d) { var u = d.data(); if (cliente(u.role) || (u.acesso && u.acesso !== 'ativo')) return; ja[d.id] = 1; gente.push({ uid: d.id, nome: String(u.displayName || u.email || 'Sem nome') }); });
      Object.keys(cfg.pessoas).forEach(function (u) { if (!ja[u]) gente.push({ uid: u, nome: cfg.pessoas[u].nome || 'Sem nome', saiu: 1 }); });
      gente.sort(function (a, b) { return (a.saiu || 0) - (b.saiu || 0) || a.nome.localeCompare(b.nome, 'pt-BR'); });
      cx.append(B, C); tabela(); regras(); conta();
    }).catch(function (e) { if (cx._rdr !== vez) return; A.innerHTML = ''; A.append(el('p', 'rdr-msg erro', 'Não consegui abrir: ' + motivo(e) + '.')); });
  };
})();
