/* Administração › Tribunais (28/12/2026). OABs acompanhadas no Diário (DJEN), situação do DJEN e do DataJud e o endereço
   de cada tribunal. Guarda só isso em configPortal/tribunais {oabs:[{num,uf,nome}], links:{tjmg:'https://…'}}, que a Agenda lê.
   Nenhuma senha ou certificado passa por aqui: entrar no PJe e protocolar continuam no site do tribunal. */
(function () {
  'use strict';
  var UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SE', 'SP', 'TO'];
  var PADRAO_OABS = [{ num: '163443', uf: 'MG', nome: '' }];
  // endereços oficiais conferidos em 28/12/2026; os demais o administrador preenche
  var PADRAO_LINKS = { tjmg: 'https://pje.tjmg.jus.br/pje/login.seam', trt3: 'https://pje.trt3.jus.br/primeirograu/login.seam', trf6: 'https://eproc1g.trf6.jus.br/eproc/', trf1: 'https://pje1g.trf1.jus.br/pje/login.seam', tjsp: 'https://esaj.tjsp.jus.br/esaj/portal.do' };
  var DATAJUD = 'https://portal-fb-datajud.jowjow07.workers.dev', DJEN = 'https://comunicaapi.pje.jus.br/api/v1/comunicacao';

  function dig(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }
  // segmento e tribunal pelo número único (Resolução CNJ 65/2008): NNNNNNN-DD.AAAA.J.TR.OOOO
  function tribunalDe(numero) {
    var d = dig(numero); if (d.length !== 20) return null;
    var j = +d[13], t = +d.slice(14, 16), uf = UFS[t - 1];
    if (j === 1) return 'stf'; if (j === 3) return 'stj'; if (j === 7) return 'stm';
    if (j === 4) return t >= 1 && t <= 6 ? 'trf' + t : null;
    if (j === 5) return t === 0 ? 'tst' : t <= 24 ? 'trt' + t : null;
    if (j === 6) return t === 0 ? 'tse' : uf ? 'tre-' + (uf === 'DF' ? 'dft' : uf.toLowerCase()) : null;
    if (j === 8) return uf ? (uf === 'DF' ? 'tjdft' : 'tj' + uf.toLowerCase()) : null;
    if (j === 9) return { 13: 'tjmmg', 21: 'tjmrs', 26: 'tjmsp' }[t] || null;
    return null;
  }
  function linkBom(u) { try { var x = new URL(String(u || '')); return x.protocol === 'https:' && !x.username && !x.password ? x.href : ''; } catch (e) { return ''; } }
  function limpar(c) {
    c = c || {}; var ja = {}, oabs = [], links = {};
    (Array.isArray(c.oabs) ? c.oabs : []).forEach(function (o) { var n = dig(o && o.num).replace(/^0+/, ''), u = String(o && o.uf || ''); if (!n || n.length > 7 || UFS.indexOf(u) < 0 || ja[n + u]) return; ja[n + u] = 1; oabs.push({ num: n, uf: u, nome: String(o.nome || '').slice(0, 80) }); });
    Object.keys(PADRAO_LINKS).forEach(function (k) { links[k] = PADRAO_LINKS[k]; });
    Object.keys(c.links || {}).forEach(function (k) { if (!/^[a-z0-9-]{2,8}$/.test(k)) return; var l = linkBom(c.links[k]); if (l) links[k] = l; });
    return { oabs: oabs.length ? oabs : PADRAO_OABS.slice(), links: links };
  }
  window.FBTribunais = { limpar: limpar, tribunalDe: tribunalDe, linkBom: linkBom };

  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function bt(x, c) { var b = el('button', 'rdr-bt' + (c || ''), x); b.type = 'button'; return b; }
  function iso(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function pedir(url, op, ms) { var c = new AbortController(), t = setTimeout(function () { c.abort(); }, ms); return fetch(url, Object.assign({ signal: c.signal, cache: 'no-store' }, op || {})).finally(function () { clearTimeout(t); }); }
  function motivo(e) { return e && e.name === 'AbortError' ? 'demorou demais para responder' : /Failed to fetch|NetworkError|Load failed/i.test(e && e.message || '') ? 'sem resposta (confira a internet)' : (e && e.message || String(e)); }

  window.FBAdmTelas = window.FBAdmTelas || {};
  window.FBAdmTelas.tribunais = function (cx) {
    if (window.FBRadar && FBRadar.estilo) FBRadar.estilo();
    cx.innerHTML = ''; var vez = cx._rdr = (cx._rdr || 0) + 1, atual = function () { return cx._rdr === vez; };
    var A = el('section'), B = el('section'), C = el('section'), db = firebase.firestore(), cfg, conta = null; cx.append(A, B, C); A.append(el('p', '', 'Carregando…'));
    function gravar(parte) { return db.collection('configPortal').doc('tribunais').set(Object.assign({}, parte, { atualizadoEm: firebase.firestore.FieldValue.serverTimestamp(), por: firebase.auth().currentUser.uid }), { merge: true }); }

    function oabs() {
      A.innerHTML = ''; A.append(el('h3', '', 'OABs acompanhadas no Diário (DJEN)'), el('p', '', 'A Agenda busca as publicações destes números em Publicações › Buscar no DJEN. Ao incluir um advogado, faça a primeira busca com uma data inicial mais antiga.'));
      var l = el('div'), linhas = []; l.style.margin = '12px 0';
      function linha(o) {
        var d = el('div', 'rdr-lin trb-oab'), n = el('input'), u = el('select'), m = el('input'), t = bt('Testar'), x = bt('Tirar'), s = el('span', 'rdr-msg'); s.setAttribute('role', 'status');
        n.type = m.type = 'text'; n.inputMode = 'numeric'; n.maxLength = 9; n.placeholder = 'Número'; n.value = o.num; n.setAttribute('aria-label', 'Número da OAB'); n.dataset.trb = 'num'; m.maxLength = 80; m.placeholder = 'Nome do advogado'; m.value = o.nome; m.setAttribute('aria-label', 'Nome do advogado'); m.className = 'trb-nome';
        UFS.forEach(function (z) { var op = el('option', '', z); op.value = z; u.append(op); }); u.value = o.uf; u.setAttribute('aria-label', 'Estado da OAB');
        var it = { ler: function () { return { num: dig(n.value).replace(/^0+/, ''), uf: u.value, nome: m.value.trim() }; } }; linhas.push(it);
        x.addEventListener('click', function () { linhas.splice(linhas.indexOf(it), 1); d.remove(); });
        t.addEventListener('click', function () {
          var v = it.ler(); if (!v.num) { s.textContent = 'Preencha o número.'; s.classList.add('erro'); return; } s.classList.remove('erro'); t.disabled = true; s.textContent = 'Consultando…';
          pedir(DJEN + '?numeroOab=' + v.num + '&ufOab=' + v.uf + '&dataDisponibilizacaoInicio=' + iso(-7) + '&dataDisponibilizacaoFim=' + iso(0) + '&itensPorPagina=100&pagina=1', null, 25000).then(function (r) { if (!r.ok) throw new Error('o DJEN respondeu ' + r.status + (r.status >= 500 ? ', instável agora; tente de novo' : '')); return r.json(); })
            .then(function (j) { var q = (j.items || []).length; s.textContent = q ? (q === 100 ? '100 ou mais' : q) + (q === 1 ? ' publicação' : ' publicações') + ' nos últimos 7 dias' : 'Funcionou: nenhuma publicação nos últimos 7 dias'; }).catch(function (e) { s.textContent = 'Não consegui: ' + motivo(e); s.classList.add('erro'); }).then(function () { t.disabled = false; });
        });
        d.append(el('span', '', 'OAB/'), u, n, m, t, x, s); l.append(d); return n;
      }
      cfg.oabs.forEach(linha);
      var p = el('div', 'rdr-lin'), mais = bt('Incluir OAB'), sv = bt('Salvar', ' cheio'), msg = el('span', 'rdr-msg'); msg.setAttribute('role', 'status'); mais.addEventListener('click', function () { linha({ num: '', uf: 'MG', nome: '' }).focus(); });
      sv.addEventListener('click', function () {
        var v = linhas.map(function (i) { return i.ler(); }), ja = {}, erro = !v.length ? 'Deixe pelo menos uma OAB.' : ''; v.forEach(function (o) { if (!o.num || o.num.length > 7) erro = erro || 'Confira o número da OAB.'; if (ja[o.num + o.uf]) erro = erro || 'A OAB ' + o.uf + ' ' + o.num + ' está repetida.'; ja[o.num + o.uf] = 1; });
        msg.classList.toggle('erro', !!erro); if (erro) { msg.textContent = erro; return; } sv.disabled = true; msg.textContent = 'Salvando…';
        gravar({ oabs: v }).then(function () { cfg.oabs = v; msg.textContent = 'Salvo. A Agenda já usa esta lista.'; }).catch(function (e) { msg.classList.add('erro'); msg.textContent = 'Não consegui salvar: ' + motivo(e); }).then(function () { sv.disabled = false; });
      });
      p.append(sv, mais, msg); A.append(l, p);
    }
    function datajud() {
      B.append(el('h3', '', 'Andamentos pelo CNJ (DataJud)'), el('p', '', 'É a consulta da aba "Tribunal (CNJ)" de cada processo na Agenda. Para testar, cole o número de um processo.'));
      var d = el('div', 'rdr-lin'), n = el('input', 'trb-cnj'), t = bt('Testar'), s = el('span', 'rdr-msg'); d.style.marginTop = '12px'; s.setAttribute('role', 'status'); n.type = 'text'; n.maxLength = 30; n.placeholder = '0000000-00.0000.0.00.0000'; n.setAttribute('aria-label', 'Número do processo');
      t.addEventListener('click', function () {
        var v = dig(n.value); s.classList.toggle('erro', v.length !== 20); if (v.length !== 20) { s.textContent = 'O número precisa ter 20 dígitos.'; return; } t.disabled = true; s.textContent = 'Consultando… às vezes leva até meio minuto.';
        firebase.auth().currentUser.getIdToken().then(function (tk) { return pedir(DATAJUD, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk }, body: JSON.stringify({ numero: v, novo: true }) }, 60000); })
          .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'erro ' + r.status); return j; }); })
          .then(function (j) { s.textContent = j.encontrado ? 'Funcionou: ' + j.tribunal + ', ' + (j.movimentos || []).length + ((j.movimentos || []).length === 1 ? ' andamento.' : ' andamentos.') : 'O CNJ respondeu, mas não encontrou este número (' + j.tribunal + ').'; }).catch(function (e) { s.classList.add('erro'); s.textContent = 'Não consegui: ' + motivo(e); }).then(function () { t.disabled = false; });
      });
      d.append(n, t, s); B.append(d);
    }
    function sites(aviso) {
      C.innerHTML = ''; C.append(el('h3', '', 'Site de cada tribunal'), el('p', '', 'O endereço aparece na aba "Tribunal (CNJ)" do processo, na Agenda. O portal não guarda senha nem certificado: entrar e protocolar continuam no site do tribunal.'));
      var chaves = Object.keys(cfg.links); if (conta) Object.keys(conta.por).forEach(function (k) { if (chaves.indexOf(k) < 0) chaves.push(k); });
      chaves.sort(function (a, b) { return (conta ? (conta.por[b] || 0) - (conta.por[a] || 0) : 0) || a.localeCompare(b); });
      var tb = el('table', 'rdr-tab trb-sites'), h = el('tr'); ['Tribunal', 'Processos ativos', 'Endereço'].forEach(function (x) { var th = el('th', '', x); th.scope = 'col'; h.append(th); }); tb.append(h); var campos = {};
      chaves.forEach(function (k) { var tr = el('tr'), i = el('input'), c = el('td'); i.type = 'url'; i.maxLength = 300; i.value = cfg.links[k] || ''; i.placeholder = 'https://'; i.dataset.trb = 'link.' + k; i.setAttribute('aria-label', 'Endereço do ' + k.toUpperCase()); campos[k] = i; c.append(i); tr.append(el('td', '', k.toUpperCase()), el('td', '', conta ? String(conta.por[k] || 0) : '–'), c); tb.append(tr); });
      var p = el('div', 'rdr-lin'), sv = bt('Salvar', ' cheio'), ct = bt('Contar os processos'), msg = el('span', 'rdr-msg', aviso || ''); msg.setAttribute('role', 'status');
      if (conta) C.append(el('p', '', conta.total + ' processos ativos' + (conta.sem ? ', ' + conta.sem + ' sem número completo no cadastro.' : '.')));
      sv.addEventListener('click', function () {
        var v = {}, erro = ''; Object.keys(campos).forEach(function (k) { var x = campos[k].value.trim(); if (!x) { v[k] = ''; return; } var b = linkBom(x); if (!b) erro = erro || 'O endereço do ' + k.toUpperCase() + ' precisa começar com https://'; v[k] = b; });
        msg.classList.toggle('erro', !!erro); if (erro) { msg.textContent = erro; return; } sv.disabled = true; msg.textContent = 'Salvando…';
        gravar({ links: v }).then(function () { cfg = limpar({ oabs: cfg.oabs, links: v }); sites('Salvo.'); }).catch(function (e) { sv.disabled = false; msg.classList.add('erro'); msg.textContent = 'Não consegui salvar: ' + motivo(e); });
      });
      ct.addEventListener('click', function () { ct.disabled = true; msg.textContent = 'Lendo os processos…'; db.collection('agTeste_casos').get().then(function (s) { var r = { por: {}, total: 0, sem: 0 }; s.forEach(function (d) { var k = d.data(); if (k.status === 'arquivado' || !k.numero) return; r.total++; var t = tribunalDe(k.numero); if (t) r.por[t] = (r.por[t] || 0) + 1; else r.sem++; }); conta = r; if (atual()) sites(); }).catch(function (e) { ct.disabled = false; msg.classList.add('erro'); msg.textContent = 'Não consegui ler: ' + motivo(e); }); });
      p.append(sv, ct, msg); C.append(tb, p);
    }
    db.collection('configPortal').doc('tribunais').get().then(function (d) { if (!atual()) return; cfg = limpar(d.exists ? d.data() : {}); oabs(); datajud(); sites(); }).catch(function (e) { if (!atual()) return; A.innerHTML = ''; A.append(el('p', 'rdr-msg erro', 'Não consegui ler a configuração: ' + motivo(e))); });
  };
})();
