/* ================================================================================================
   PORTAL NOVO (/novo/) — RADAR E URGÊNCIA (28/12/2026)
   Diz quando cada pendência vira média, alta ou crítica: prazo fatal chegando, processo parado, cliente do WhatsApp sem
   resposta e e-mail sem resposta. Os limites ficam em configPortal/radar (todos os ativos leem, só o administrador grava);
   ali vão SÓ números, nunca nome de cliente ou processo. Usado em Administração › Radar e urgência (FBAdmTelas.radar)
   e no quadro "Radar" do Início (layout-visao-geral.js), onde cada pessoa vê só o que já podia ver.
   ================================================================================================ */
(function () {
  'use strict';
  if (window.FBRadar) return;
  var NIVEIS = ['media', 'alta', 'critica'], ROT = { media: 'Média', alta: 'Alta', critica: 'Crítica' };
  // prazo: faltam até N dias (menos dias = mais urgente); os outros: há N ou mais (mais tempo = mais urgente)
  var TIPOS = [
    { id: 'prazo', rot: 'Prazo fatal', un: 'dias', frase: 'faltam até', max: 60, desce: true, pasta: 'numeros-escritorio' },
    { id: 'parado', rot: 'Processo parado', un: 'dias', frase: 'sem andamento há', max: 1000, pasta: 'agenda-teste' },
    { id: 'cliente', rot: 'Cliente sem resposta no WhatsApp', un: 'horas úteis', frase: 'esperando há', max: 200, pasta: 'fb-sac' },
    { id: 'email', rot: 'E-mail sem resposta', un: 'dias', frase: 'esperando há', max: 60, pasta: 'conferencia-emails' }
  ];
  var PADRAO = {
    prazo: { ligado: true, media: 3, alta: 1, critica: 0 }, parado: { ligado: true, media: 60, alta: 90, critica: 180 },
    cliente: { ligado: true, media: 4, alta: 8, critica: 16 }, email: { ligado: true, media: 1, alta: 2, critica: 4 },
    expediente: { ini: 8, fim: 18 }
  };
  var SAC = 'https://portal-fb-whatsapp-dev.jowjow07.workers.dev';
  function copia(o) { return JSON.parse(JSON.stringify(o)); }
  function erroDe(t, c) {
    var v = NIVEIS.map(function (n) { return c[n]; });
    if (v.some(function (x) { return !Number.isInteger(x) || x < 0 || x > t.max; })) return t.rot + ': use números inteiros de 0 a ' + t.max + '.';
    if (t.desce ? !(v[0] >= v[1] && v[1] >= v[2]) : !(v[0] <= v[1] && v[1] <= v[2]))
      return t.rot + ': ' + (t.desce ? 'a média precisa ter mais dias que a alta, e a alta mais que a crítica.' : 'a média precisa vir antes da alta, e a alta antes da crítica.');
    return '';
  }
  // o que vier do banco com formato estranho volta ao padrão, tipo por tipo
  function limpar(d) {
    var r = copia(PADRAO); if (!d || typeof d !== 'object') return r;
    TIPOS.forEach(function (t) { var x = d[t.id]; if (!x || typeof x !== 'object') return;
      var c = { ligado: x.ligado !== false, media: x.media, alta: x.alta, critica: x.critica }; if (!erroDe(t, c)) r[t.id] = c; });
    var e = d.expediente; if (e && Number.isInteger(e.ini) && Number.isInteger(e.fim) && e.ini >= 0 && e.fim <= 24 && e.ini < e.fim) r.expediente = { ini: e.ini, fim: e.fim };
    return r;
  }
  function nivel(cfg, tipo, v) {
    var c = cfg[tipo], t = TIPOS.find(function (x) { return x.id === tipo; }); if (!c || !c.ligado || v == null) return '';
    for (var i = 2; i >= 0; i--) if (t.desce ? v <= c[NIVEIS[i]] : v >= c[NIVEIS[i]]) return NIVEIS[i];
    return '';
  }
  // horas de expediente entre dois momentos (segunda a sexta; feriados contam como dia normal)
  function horasUteis(de, ate, exp) {
    if (!(ate > de)) return 0;
    var d = new Date(de); d.setHours(0, 0, 0, 0); var soma = 0;
    for (var i = 0; i < 400 && d.getTime() < ate; i++) {
      if (d.getDay() !== 0 && d.getDay() !== 6) {
        var a = new Date(d); a.setHours(exp.ini, 0, 0, 0); var b = new Date(d); b.setHours(exp.fim, 0, 0, 0);
        soma += Math.max(0, Math.min(ate, b.getTime()) - Math.max(de, a.getTime()));
      }
      d.setDate(d.getDate() + 1);
    }
    return soma / 36e5;
  }
  function ler() { return firebase.firestore().collection('configPortal').doc('radar').get().then(function (d) { return limpar(d.exists ? d.data() : null); }); }
  function aba(pasta) {
    var P = window.__fbPortal, t = P && P.abas().find(function (a) { return (a.url || '').indexOf('tools/' + pasta + '/') >= 0; });
    return t && (P.perfil().role === 'admin' || P.permitida(t.id)) ? t : null;
  }
  function abrir(pasta) { var t = aba(pasta); if (t) window.__fbPortal.selectTab(t.id); }
  // conversas do FB SAC em que o cliente escreveu por último (o servidor só devolve as que a pessoa vê)
  function clientes() {
    var u = firebase.auth().currentUser; if (!aba('fb-sac') || !u) return Promise.resolve(null);
    return u.getIdToken().then(function (tk) { return fetch(SAC + '/api/wa/esperando', { headers: { Authorization: 'Bearer ' + tk }, cache: 'no-store' }); })
      .then(function (r) { if (!r.ok) throw new Error('FB SAC respondeu ' + r.status); return r.json(); }).then(function (j) { return Array.isArray(j.items) ? j.items : []; });
  }
  function pl(n, a, b) { return n + ' ' + (n === 1 ? a : b); }
  function peso(n) { return NIVEIS.indexOf(n); }
  function item(tipo, n, tit, meta, v) { return { tipo: tipo, nivel: n, tit: tit, meta: meta, v: v }; }
  function ordenar(l) { return l.sort(function (a, b) { return peso(b.nivel) - peso(a.nivel) || (a.tipo === 'prazo' && b.tipo === 'prazo' ? a.v - b.v : b.v - a.v); }); }
  // cada lista entra no formato simples: prazos {tit,resp,dias} · emails {tit,de,em} · clientes (servidor) · parados {tit,cliente,dias,mais}
  function avaliar(cfg, x) {
    var agora = Date.now(), r = [];
    (x.prazos || []).forEach(function (p) { var n = nivel(cfg, 'prazo', p.dias); if (n) r.push(item('prazo', n, p.tit || 'Prazo fatal', [p.dias < 0 ? 'venceu há ' + pl(-p.dias, 'dia', 'dias') : p.dias === 0 ? 'vence hoje' : p.dias === 1 ? 'vence amanhã' : 'vence em ' + p.dias + ' dias', p.resp].filter(Boolean).join(' · '), p.dias)); });
    (x.clientes || []).forEach(function (c) { var h = horasUteis(+c.desde, agora, cfg.expediente), n = nivel(cfg, 'cliente', h); if (n) r.push(item('cliente', n, c.nome || 'Contato', ['esperando há ' + pl(Math.floor(h), 'hora útil', 'horas úteis'), c.responsavel || 'sem responsável', c.setor].filter(Boolean).join(' · '), h)); });
    (x.emails || []).forEach(function (e) { var d = Math.floor((agora - e.em) / 864e5), n = nivel(cfg, 'email', d); if (n) r.push(item('email', n, e.tit || '(sem assunto)', ['esperando há ' + pl(d, 'dia', 'dias'), e.de].filter(Boolean).join(' · '), d)); });
    (x.parados || []).forEach(function (p) { var n = nivel(cfg, 'parado', p.dias); if (n) r.push(item('parado', n, p.tit, 'sem andamento há ' + (p.mais ? 'mais de ' : '') + pl(p.dias, 'dia', 'dias'), p.dias)); });
    return ordenar(r);
  }
  function contar(l) { var c = { media: 0, alta: 0, critica: 0 }; l.forEach(function (x) { c[x.nivel]++; }); return c; }

  // ---------------------------------------------------------------- processos parados (só quem tem a Agenda; sob demanda, porque lê muita coisa)
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function diasDe(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); if (!m) return null; var h = new Date(); return Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - new Date(+m[1], +m[2] - 1, +m[3])) / 864e5); }
  function parados(cfg) {
    var db = firebase.firestore(), janela = cfg.parado.critica, h = new Date(), ini = iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() - janela));
    return Promise.all([db.collection('agTeste_casos').get(), db.collection('agTeste_andamentos').where('data', '>=', ini).get()]).then(function (s) {
      var ult = {}, max = null;
      s[1].forEach(function (d) { var x = d.data(), n = diasDe(x.data); if (n == null || n < 0 || !x.casoId) return; if (ult[x.casoId] == null || n < ult[x.casoId]) ult[x.casoId] = n; if (max == null || n < max) max = n; });
      var l = [], total = 0;
      s[0].forEach(function (d) {
        var k = d.data(); if (k.status === 'arquivado' || !k.numero) return; total++;
        var novo = k.criadoEm && k.criadoEm.toDate ? k.criadoEm.toDate() : k.criadoEm ? new Date(k.criadoEm) : null, nd = novo && !k.astrea && !isNaN(novo) ? diasDe(iso(novo)) : null, dt = diasDe(k.distribuicao);
        var v = [ult[d.id], nd, dt].filter(function (y) { return y != null && y >= 0; }), n = v.length ? Math.min.apply(null, v) : null;
        l.push(n == null || n > janela ? { tit: k.titulo || k.numero, dias: janela, mais: true } : { tit: k.titulo || k.numero, dias: n });
      });
      return { lista: l, total: total, base: max };
    });
  }

  window.FBRadar = { estilo: estilo, PADRAO: PADRAO, TIPOS: TIPOS, ROT: ROT, limpar: limpar, nivel: nivel, horasUteis: horasUteis, avaliar: avaliar, contar: contar, ler: ler, clientes: clientes, abrir: abrir, temAba: function (p) { return !!aba(p); } };

  // ================================================================ tela da Administração
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function estilo() {
    if (document.getElementById('fb-radar-css')) return;
    var s = document.createElement('style'); s.id = 'fb-radar-css';
    s.textContent = '.rdr{max-width:1100px;margin:0 auto 24px;display:grid;gap:16px;color:var(--rt-tinta);font-size:13px}'
      + '.rdr[hidden]{display:none!important}.rdr section{background:var(--rt-interno);border-radius:22px;padding:18px 20px}.rdr h3{margin:0 0 4px;font-size:16px;font-weight:600}.rdr p{margin:0;color:var(--rt-suave);line-height:1.5}'
      + '.rdr-tab{width:100%;border-collapse:collapse;margin:12px 0}.rdr-tab th{font-size:12px;font-weight:500;color:var(--rt-suave);text-align:left;padding:6px 8px}.rdr-tab td{padding:8px;border-top:1px solid var(--rt-divisor)}'
      + '.rdr-tab label{display:inline-flex;align-items:center;gap:8px;cursor:pointer}.rdr-tab small{color:var(--rt-suave)}.rdr input[type=number]{width:66px;height:34px;padding:0 8px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-grupo);color:inherit;font:inherit}'
      + '.rdr input[type=checkbox]{width:16px;height:16px;accent-color:#c8102e}.rdr-lin{display:flex;flex-wrap:wrap;align-items:center;gap:10px}.rdr-bt{height:36px;padding:0 16px;border-radius:999px;border:1px solid var(--rt-divisor);background:transparent;color:inherit;font:inherit;font-weight:500;cursor:pointer}'
      + '.rdr-bt.cheio{background:#c8102e;border-color:#c8102e;color:#fff}.rdr-bt:disabled{opacity:.5;cursor:default}.rdr-msg{font-size:12.5px}.rdr-msg.erro{color:#dc2626}'
      + '.rdr-cont{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}' + SELO
      + '.rdr-lista{display:grid;gap:0;margin:0;padding:0;list-style:none}.rdr-lista li{display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--rt-divisor)}.rdr-lista div{min-width:0;flex:1}.rdr-lista b{display:block;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rdr-lista small{color:var(--rt-suave)}.rdr-lista .rdr-selo{width:62px;justify-content:center}'
      + '.rdr-grupo{margin-top:16px}.rdr-grupo h4{margin:0 0 6px;font-size:13.5px;font-weight:600}.rdr-grupo .rdr-bt{height:30px;padding:0 12px;font-size:12px}.rdr-esp{flex:1}'
      + '.rdr input[type=text],.rdr input[type=url],.rdr select{height:36px;padding:0 10px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-interno);color:inherit;font:inherit;width:110px}.rdr select{width:72px}.rdr select option{background:var(--rt-interno);color:var(--rt-tinta)}.rdr input.trb-nome{width:240px}.rdr input.trb-cnj{width:250px}.rdr .trb-sites input[type=url]{width:100%}.trb-sites td{vertical-align:middle}.trb-sites td:last-child{width:60%}.trb-oab{padding:6px 0}';
    document.head.appendChild(s);
  }
  var SELO = '.rdr-selo{display:inline-flex;align-items:center;flex:0 0 auto;padding:3px 10px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}.rdr-selo.critica{background:#b91c1c;color:#fff}.rdr-selo.alta{background:#fed7aa;color:#7c2d12}.rdr-selo.media{background:#fef08a;color:#713f12}';
  window.FBRadar.SELO = SELO;
  function selo(n, txt) { return el('span', 'rdr-selo ' + n, txt || ROT[n]); }
  function grupo(t, l, extra) {
    var g = el('div', 'rdr-grupo'), c = el('div', 'rdr-lin'); c.append(el('h4', '', t.rot + ' (' + l.length + ')'), el('span', 'rdr-esp'));
    if (aba(t.pasta)) { var b = el('button', 'rdr-bt', 'Abrir'); b.type = 'button'; b.setAttribute('aria-label', 'Abrir ' + t.rot); b.addEventListener('click', function () { abrir(t.pasta); }); c.append(b); }
    g.append(c); if (extra) g.append(el('p', '', extra));
    if (l.length) { var u = el('ul', 'rdr-lista'); l.slice(0, 30).forEach(function (x) { var li = el('li'), d = el('div'), bt = el('b', '', x.tit); bt.title = x.tit; d.append(bt, el('small', '', x.meta)); li.append(selo(x.nivel), d); u.append(li); }); g.append(u);
      if (l.length > 30) g.append(el('p', '', 'Mostrando 30 de ' + l.length + ', dos mais urgentes para os menos urgentes.')); }
    else if (!extra) g.append(el('p', '', 'Nada nesses limites.'));
    return g;
  }
  function dia0(d) { return Math.round(new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() / 864e5); }
  // agenda do dia e e-mails: vêm da Visão geral (mesmos dados do Início); ela já leu, não lê de novo
  function fontes() { return window.FBRadarFontes ? window.FBRadarFontes() : { prazos: null, emails: null }; }

  function tela(cx) {
    estilo(); cx.innerHTML = ''; var vez = cx._rdr = (cx._rdr || 0) + 1, atual = function () { return cx._rdr === vez; };
    var A = el('section'), B = el('section'); cx.append(A, B); A.append(el('p', '', 'Carregando…'));
    var cfg = null, dados = { clientes: null, parados: null, base: null, total: 0 }, avisoSac = '', lendoP = false, erroP = '';
    function form() {
      A.innerHTML = ''; A.append(el('h3', '', 'Quando cada pendência fica urgente'), el('p', '', 'Vale para todos. Cada pessoa vê no Início só o que é dela ou o que já podia ver.'));
      var tb = el('table', 'rdr-tab'), hd = el('tr'); ['Pendência', 'Média', 'Alta', 'Crítica'].forEach(function (x) { var th = el('th', '', x); th.scope = 'col'; hd.append(th); }); tb.append(hd);
      var campos = {};
      TIPOS.forEach(function (t) {
        var tr = el('tr'), td = el('td'), lb = el('label'), ck = el('input'), nm = el('span'); ck.type = 'checkbox'; ck.checked = cfg[t.id].ligado; ck.dataset.rdr = t.id + '.ligado';
        nm.append(document.createTextNode(t.rot), el('br'), el('small', '', t.frase + ' … ' + t.un)); lb.append(ck, nm); td.append(lb); tr.append(td); campos[t.id] = { ligado: ck };
        NIVEIS.forEach(function (n) { var c = el('td'), i = el('input'); i.type = 'number'; i.min = 0; i.max = t.max; i.step = 1; i.value = cfg[t.id][n]; i.disabled = !ck.checked; i.dataset.rdr = t.id + '.' + n; i.setAttribute('aria-label', t.rot + ', ' + ROT[n].toLowerCase() + ', em ' + t.un); c.append(i); tr.append(c); campos[t.id][n] = i; });
        ck.addEventListener('change', function () { NIVEIS.forEach(function (n) { campos[t.id][n].disabled = !ck.checked; }); });
        tb.append(tr);
      });
      var ex = el('div', 'rdr-lin'), hi = el('input'), hf = el('input'); [[hi, 'ini', 'Início do expediente'], [hf, 'fim', 'Fim do expediente']].forEach(function (x) { x[0].type = 'number'; x[0].min = 0; x[0].max = 24; x[0].value = cfg.expediente[x[1]]; x[0].dataset.rdr = 'expediente.' + x[1]; x[0].setAttribute('aria-label', x[2]); });
      ex.append(el('span', '', 'Horas úteis: segunda a sexta, das'), hi, el('span', '', 'às'), hf, el('span', '', 'horas (feriados contam como dia normal).'));
      var pe = el('div', 'rdr-lin'), sv = el('button', 'rdr-bt cheio', 'Salvar'), pd = el('button', 'rdr-bt', 'Voltar ao sugerido'), msg = el('span', 'rdr-msg'); pe.style.marginTop = '14px'; sv.type = pd.type = 'button'; msg.setAttribute('role', 'status'); pe.append(sv, pd, msg);
      var diz = function (t, e) { msg.textContent = t; msg.classList.toggle('erro', !!e); }, num = function (i) { return i.value.trim() === '' ? NaN : Number(i.value); };
      pd.addEventListener('click', function () { cfg = copia(PADRAO); form(); A.querySelector('.rdr-msg').textContent = 'Valores sugeridos preenchidos. Toque em Salvar para valer.'; });
      sv.addEventListener('click', function () {
        var novo = { expediente: { ini: num(hi), fim: num(hf) } }, erro = '';
        TIPOS.forEach(function (t) { var c = { ligado: campos[t.id].ligado.checked }; NIVEIS.forEach(function (n) { c[n] = num(campos[t.id][n]); }); novo[t.id] = c; erro = erro || erroDe(t, c); });
        var e = novo.expediente; if (!erro && !(Number.isInteger(e.ini) && Number.isInteger(e.fim) && e.ini >= 0 && e.fim <= 24 && e.ini < e.fim)) erro = 'Confira o horário do expediente.';
        if (erro) { diz(erro, true); return; }
        sv.disabled = true; diz('Salvando…');
        firebase.firestore().collection('configPortal').doc('radar').set(Object.assign({}, novo, { atualizadoEm: firebase.firestore.FieldValue.serverTimestamp(), por: firebase.auth().currentUser.uid })).then(function () {
          var mudouJanela = novo.parado.critica !== cfg.parado.critica; cfg = novo; if (mudouJanela) dados.parados = null; diz('Salvo. Já vale para todos.'); lista(); if (window.FBRadarMudou) window.FBRadarMudou(cfg);
        }).catch(function (x) { diz('Não consegui salvar: ' + (x && x.message || x), true); }).then(function () { sv.disabled = false; });
      });
      A.append(tb, ex, pe);
    }
    function lista() {
      if (!cfg || !atual()) return;
      var f = fontes(), l = avaliar(cfg, { prazos: f.prazos, emails: f.emails, clientes: dados.clientes, parados: dados.parados }), c = contar(l);
      B.innerHTML = ''; var cab = el('div', 'rdr-lin'), at = el('button', 'rdr-bt', 'Atualizar'); at.type = 'button'; at.addEventListener('click', sac); cab.append(el('h3', '', 'O que está urgente agora'), el('span', 'rdr-esp'), at); B.append(cab);
      var ct = el('div', 'rdr-cont'); ['critica', 'alta', 'media'].forEach(function (n) { ct.append(selo(n, ROT[n] + ': ' + c[n])); }); B.append(ct);
      TIPOS.forEach(function (t) {
        if (!cfg[t.id].ligado) return; var x = l.filter(function (i) { return i.tipo === t.id; }), extra = '';
        if (t.id === 'prazo') extra = f.semPrazos ? 'A agenda do Astrea não está disponível agora.' : f.prazos ? (f.base ? 'Pela agenda do Astrea de ' + f.base + ', só o que tem a etiqueta "prazo fatal".' : '') : 'Carregando…';
        if (t.id === 'email') extra = f.semEmails ? 'Conferência de e-mails sem acesso.' : f.emails ? '' : 'Carregando…';
        if (t.id === 'cliente') extra = avisoSac || (dados.clientes ? '' : 'Carregando…');
        if (t.id === 'parado') extra = erroP || (lendoP ? 'Conferindo os processos…' : dados.parados ? dados.total + ' processos ativos conferidos. ' + (dados.base == null ? 'Nenhum andamento importado nesse período: importe o backup do Astrea na Agenda.' : 'O andamento mais novo importado do Astrea tem ' + pl(dados.base, 'dia', 'dias') + (dados.base > 7 ? '; importe o backup de novo para esta lista ficar certa.' : '.')) : 'Lê todos os processos da Agenda, por isso só roda quando você pede.');
        var g = grupo(t, x, extra);
        if (t.id === 'parado' && !dados.parados && !lendoP) { var b = el('button', 'rdr-bt', 'Conferir processos parados'); b.type = 'button'; b.style.marginTop = '8px'; b.addEventListener('click', function () { lendoP = true; erroP = ''; lista(); parados(cfg).then(function (r) { dados.parados = r.lista; dados.total = r.total; dados.base = r.base; }).catch(function (e) { erroP = 'Não consegui ler os processos: ' + (e && e.message || e); }).then(function () { lendoP = false; lista(); }); }); g.append(b); }
        B.append(g);
      });
    }
    function sac() { avisoSac = ''; dados.clientes = null; lista(); clientes().then(function (r) { dados.clientes = r; if (!r) avisoSac = 'A aba FB SAC não está liberada para você.'; }).catch(function () { avisoSac = 'Não consegui falar com o FB SAC agora.'; }).then(lista); }
    ler().then(function (c) { if (!atual()) return; cfg = c; form(); sac(); var n = 0, tm = setInterval(function () { var f = fontes(); if (!atual() || ++n > 20) { clearInterval(tm); return; } if ((f.prazos || f.semPrazos) && (f.emails || f.semEmails)) { clearInterval(tm); lista(); } }, 700); })
      .catch(function (e) { A.innerHTML = ''; A.append(el('p', '', 'Não consegui ler a configuração: ' + (e && e.message || e))); });
  }
  window.FBAdmTelas = window.FBAdmTelas || {}; window.FBAdmTelas.radar = tela;
})();
