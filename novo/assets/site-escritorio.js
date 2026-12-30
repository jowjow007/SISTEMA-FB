/* Administração › Site do escritório (29/12/2026): textos, contatos, fotos e chat do site novo.
   Grava em siteConteudo/atual só o que ficou diferente do original; cada foto fica em siteConteudo/foto-<nome>.
   Esses documentos são públicos (o site lê sem login): nada de quem alterou ou de cliente entra aqui. */
(function () {
  'use strict';
  function el(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function bt(x, c) { var b = el('button', 'rdr-bt' + (c || ''), x); b.type = 'button'; return b; }
  function motivo(e) { return e && e.code === 'permission-denied' ? 'as regras novas do Firestore ainda não foram publicadas' : (e && e.message || String(e)); }
  var CSS = '.site-g{border-top:1px solid var(--rt-divisor)}.site-g>summary{padding:13px 2px;cursor:pointer;font-weight:600}.site-g>summary small{font-weight:400;opacity:.65;margin-left:8px}.site-cs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:14px 18px;padding:4px 0 18px}'
    + '.site-c{display:flex;flex-direction:column;gap:5px;min-width:0}.site-c .site-r{display:flex;justify-content:space-between;align-items:center;gap:8px;min-height:22px;font-size:13px}.site-c small{opacity:.7}'
    + '.rdr .site-c input,.rdr .site-c textarea{width:100%!important;box-sizing:border-box;min-height:36px;padding:8px 10px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-grupo);color:inherit;font:inherit;line-height:1.4;resize:vertical}.rdr .site-c .ruim{border-color:#d9534f}'
    + '.site-c button.site-v{border:0;background:none;color:inherit;opacity:.75;text-decoration:underline;font:inherit;font-size:12px;cursor:pointer;padding:2px}.site-pe{position:sticky;bottom:0;z-index:2;padding:12px 0;background:var(--rt-interno)}'
    + '.site-auto{grid-column:1/-1;display:flex;flex-direction:column;gap:8px;padding:12px 14px;border-radius:12px;border:1px solid var(--rt-divisor);background:var(--rt-grupo);font-size:13px;margin-bottom:18px}.site-auto b{font-size:15px}.site-auto .rdr-lin{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.rdr .site-auto input{width:120px!important;min-height:34px;padding:6px 10px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-interno);color:inherit;font:inherit}.rdr .site-c input[readonly]{opacity:.75;cursor:default}'
    + '.site-ft{height:130px;border-radius:10px;border:1px solid var(--rt-divisor);background:var(--rt-grupo);display:grid;place-items:center;overflow:hidden;font-size:13px}.site-ft img{width:100%;height:100%;object-fit:cover}.site-chat{display:flex;gap:9px;align-items:center;margin:10px 0;cursor:pointer}';
  // reduz para no máximo 1400 px e baixa a qualidade até caber num documento
  function reduzir(arq) {
    return createImageBitmap(arq, { imageOrientation: 'from-image' }).then(function (b) {
      var k = Math.min(1, 1400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); if (b.close) b.close();
      var q = [.82, .7, .55, .4], s; for (var i = 0; i < q.length; i++) { s = c.toDataURL('image/webp', q[i]); if (s.indexOf('data:image/webp') !== 0) s = c.toDataURL('image/jpeg', q[i]); if (s.length < 600000) return s; }
      throw new Error('a foto ficou grande demais');
    }, function () { throw new Error('este arquivo não é uma foto que o navegador consiga abrir (use JPG, PNG ou WebP)'); });
  }
  window.FBAdmTelas = window.FBAdmTelas || {};
  window.FBAdmTelas.site = function (cx) {
    if (window.FBRadar && FBRadar.estilo) FBRadar.estilo();
    if (!document.getElementById('site-css')) { var st = el('style'); st.id = 'site-css'; st.textContent = CSS; document.head.append(st); }
    cx.innerHTML = ''; var vez = cx._rdr = (cx._rdr || 0) + 1, A = el('section'), B = el('section'), D = el('section'), col = firebase.firestore().collection('siteConteudo'), S = window.FBSite, TS = firebase.firestore.FieldValue.serverTimestamp;
    cx.append(A); A.append(el('p', '', 'Carregando…'));
    Promise.all([col.doc('atual').get(), col.doc('numeros').get().catch(function () { return null; })]).then(function (r) { if (cx._rdr !== vez) return; var d = r[0], v = d.exists ? d.data() : {}; cx.append(B, D); textos(v.textos || {}, r[1] && r[1].exists ? r[1].data() : {}); chat(v.chat !== false); fotos(v.fotos || {}); })
      .catch(function (e) { if (cx._rdr !== vez) return; A.innerHTML = ''; A.append(el('p', 'rdr-msg erro', 'Não consegui abrir: ' + motivo(e) + '.')); });

    function textos(salvo, nums) {
      A.innerHTML = ''; A.append(el('h3', '', 'Textos e contatos'), el('p', '', 'Vale para o site novo, a versão animada. O que você salvar aparece para quem abrir o site depois. Campo em branco volta ao texto original.'));
      var grupos = {}, itens = [];
      S.CAMPOS.forEach(function (c) {
        var g = grupos[c.g]; if (!g) { g = grupos[c.g] = { d: el('details', 'site-g'), n: el('small'), c: el('div', 'site-cs'), it: [] }; var s = el('summary', '', c.g); s.append(g.n); g.d.append(s, g.c); A.append(g.d); }
        if (c.auto) { auto(c, g); return; }
        var cx1 = el('div', 'site-c'), r = el('div', 'site-r'), lb = el('label', '', c.rot), v = bt('', ''), longo = c.tipo === 'l' || (c.tipo === 't' && c.padrao.length > 48), i = el(longo ? 'textarea' : 'input'); v.className = 'site-v'; v.textContent = 'Voltar ao original'; v.setAttribute('aria-label', 'Voltar ao original: ' + c.rot);
        i.id = 'site-' + c.k; lb.htmlFor = i.id; i.dataset.site = c.k; if (longo) i.rows = c.tipo === 'l' ? Math.min(8, c.padrao.split('\n').length + 1) : 2; else { i.type = 'text'; if (c.tipo === 'n') i.inputMode = 'numeric'; } i.maxLength = c.tipo === 'l' ? 1200 : 600;
        i.value = typeof salvo[c.k] === 'string' && salvo[c.k] ? salvo[c.k] : c.padrao; r.append(lb, v); cx1.append(r, i); var dica = c.dica || (c.tipo === 'l' ? 'Uma linha para cada item.' : ''); if (dica) cx1.append(el('small', '', dica)); g.c.append(cx1);
        var it = { c: c, i: i, v: v, g: g }; itens.push(it); g.it.push(it); v.addEventListener('click', function () { i.value = c.padrao; ver(it); i.focus(); }); i.addEventListener('input', function () { i.classList.remove('ruim'); ver(it); });
      });
      if (grupos['Números']) numerosAuto(grupos['Números'], nums);
      function mudou(it) { return it.i.value.trim() !== it.c.padrao; }
      function ver(it) { it.v.hidden = !mudou(it); var n = it.g.it.filter(mudou).length; it.g.n.textContent = n ? n + (n === 1 ? ' alterado' : ' alterados') : ''; }
      itens.forEach(ver);
      var pe = el('div', 'rdr-lin site-pe'), sv = bt('Salvar textos', ' cheio'), m = el('span', 'rdr-msg'); m.setAttribute('role', 'status'); pe.append(sv, m); A.append(pe);
      sv.addEventListener('click', function () {
        var novo = {}, ruim = null; m.classList.remove('erro');
        itens.forEach(function (it) { var v = S.arrumar(it.c, it.i.value); it.i.classList.toggle('ruim', v === null); if (v === null) { ruim = ruim || it; return; } if (!v) v = it.c.padrao; it.i.value = v; ver(it); if (v !== it.c.padrao) novo[it.c.k] = v; });
        if (ruim) { m.classList.add('erro'); m.textContent = 'Confira: ' + ruim.c.rot + ({ tel: ' (com DDD)', mail: ' (e-mail incompleto)', url: ' (precisa começar com https://)', n: ' (só números)' }[ruim.c.tipo] || '') + '.'; ruim.g.d.open = true; ruim.i.focus(); return; }
        sv.disabled = true; m.textContent = 'Salvando…';
        // mergeFields troca o mapa inteiro de textos, sem encostar em fotos e chat
        col.doc('atual').set({ textos: novo, atualizadoEm: TS() }, { mergeFields: ['textos', 'atualizadoEm'] }).then(function () { m.textContent = 'Salvo.'; }).catch(function (e) { m.classList.add('erro'); m.textContent = 'Não consegui salvar: ' + motivo(e) + '.'; }).then(function () { sv.disabled = false; });
      });
    }
    // Número 2, Número 3 e a linha acima das logomarcas vêm do FBJUR (site-numeros.js): aparecem só para leitura
    var autos = [];
    function auto(c, g) {
      var cx1 = el('div', 'site-c'), r = el('div', 'site-r'), lb = el('label', '', c.rot), i = el('input'); i.type = 'text'; i.readOnly = true; i.id = 'site-' + c.k; lb.htmlFor = i.id; i.dataset.site = c.k;
      r.append(lb, el('small', '', 'automático')); cx1.append(r, i, el('small', '', c.auto === 'casos' ? 'Casos de antes do sistema + processos e casos do FBJUR.' : 'Pessoas ligadas a pelo menos um processo ou caso do FBJUR.')); g.c.append(cx1); autos.push({ c: c, i: i });
    }
    function quando(t) { return t && t.toDate ? t.toDate().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : ''; }
    function numerosAuto(g, nums) {
      var bx = el('div', 'site-auto'), tit = el('b', '', 'Números automáticos'), info = el('span'), hora = el('small'), lin = el('div', 'rdr-lin'), lb = el('label', '', 'Casos antes do sistema'), base = el('input'), sb = bt('Salvar base'), ag = bt('Atualizar agora'), m = el('span', 'rdr-msg');
      base.id = 'site-base-casos'; lb.htmlFor = base.id; base.type = 'text'; base.inputMode = 'numeric'; base.maxLength = 9; m.setAttribute('role', 'status');
      lin.append(lb, base, sb, ag, m);
      bx.append(tit, el('span', '', 'Casos resolvidos e Clientes atendidos são contados no FBJUR de hora em hora, enquanto alguém da equipe está com o portal aberto. O site soma os casos de antes do sistema aos catalogados.'), info, hora, lin);
      g.c.prepend(bx);
      function mostra(n) {
        var t = S.totais(n) || { casos: 0, clientes: 0 }, b = typeof n.baseCasos === 'number' ? n.baseCasos : S.BASE_CASOS, f = function (x) { return x.toLocaleString('pt-BR'); };
        base.value = String(b);
        info.textContent = t.casos ? 'No site: ' + f(t.casos) + ' casos (' + f(b) + ' de antes do sistema + ' + f(n.casosCatalogados) + ' no FBJUR) e ' + (t.clientes ? f(t.clientes) : 'nenhum') + ' clientes.' : 'Ainda sem contagem: o site mostra os números escritos na página.';
        hora.textContent = n.atualizadoEm ? 'Última contagem: ' + quando(n.atualizadoEm) + (n.clientesEm ? ' · clientes recontados em ' + quando(n.clientesEm) : '') : '';
        autos.forEach(function (a) { var v = a.c.auto === 'linha' ? t.clientes : t[a.c.auto]; a.i.value = v ? (a.c.auto === 'linha' ? '+' + f(v) + ' Clientes atendidos' : String(v)) : 'Aguardando a primeira contagem'; });
      }
      function reler() { return col.doc('numeros').get().then(function (d) { mostra(d.exists ? d.data() : {}); }); }
      mostra(nums || {});
      sb.addEventListener('click', function () {
        var v = base.value.replace(/\./g, '').trim(); m.classList.remove('erro');
        if (!/^\d{1,7}$/.test(v) || +v > 1e6) { m.classList.add('erro'); m.textContent = 'Use só números (até 1.000.000).'; base.focus(); return; }
        sb.disabled = true; m.textContent = 'Salvando…';
        col.doc('numeros').set({ baseCasos: +v }, { merge: true }).then(reler).then(function () { m.textContent = 'Salvo.'; }).catch(function (e) { m.classList.add('erro'); m.textContent = 'Não consegui salvar: ' + motivo(e) + '.'; }).then(function () { sb.disabled = false; });
      });
      ag.addEventListener('click', function () {
        if (!window.FBSiteNumeros) { m.classList.add('erro'); m.textContent = 'Recarregue o portal e tente de novo.'; return; }
        ag.disabled = true; m.classList.remove('erro'); m.textContent = 'Contando…';
        FBSiteNumeros.agora().then(reler).then(function () { m.textContent = 'Atualizado.'; }).catch(function (e) { m.classList.add('erro'); m.textContent = 'Não consegui contar: ' + motivo(e) + '.'; }).then(function () { ag.disabled = false; });
      });
    }
    function chat(ligado) {
      B.append(el('h3', '', 'Chat do site'), el('p', '', 'As mensagens chegam no FB SAC com o selo Site.')); var l = el('label', 'site-chat'), i = el('input'), m = el('span', 'rdr-msg'); i.type = 'checkbox'; i.checked = ligado; i.dataset.site = 'chat'; m.setAttribute('role', 'status'); l.append(i, 'Mostrar o balão de chat no site'); B.append(l, m);
      i.addEventListener('change', function () { i.disabled = true; m.classList.remove('erro'); m.textContent = 'Salvando…'; col.doc('atual').set({ chat: i.checked, atualizadoEm: TS() }, { merge: true }).then(function () { m.textContent = 'Salvo.'; }).catch(function (e) { i.checked = !i.checked; m.classList.add('erro'); m.textContent = 'Não consegui salvar: ' + motivo(e) + '.'; }).then(function () { i.disabled = false; }); });
    }
    function fotos(tem) {
      D.append(el('h3', '', 'Fotos'), el('p', '', 'A foto é reduzida antes de ir para o site. Prefira imagens deitadas. Os vídeos das áreas e as logomarcas dos clientes não mudam por aqui.')); var g = el('div', 'site-cs'); D.append(g);
      S.FOTOS.forEach(function (f) {
        var c = el('div', 'site-c'), q = el('div', 'site-ft'), l = el('div', 'rdr-lin'), t = bt('Trocar'), o = bt('Voltar à original'), a = el('input'), m = el('span', 'rdr-msg'); c.dataset.foto = f.k; a.type = 'file'; a.accept = 'image/jpeg,image/png,image/webp'; a.hidden = true; m.setAttribute('role', 'status'); t.setAttribute('aria-label', 'Trocar a foto: ' + f.rot); o.setAttribute('aria-label', 'Voltar à foto original: ' + f.rot);
        function mostra(s) { q.innerHTML = ''; if (s) { var i = el('img'); i.src = s; i.alt = f.rot; q.append(i); } else q.append(el('span', '', 'Foto original do site')); o.hidden = !s; }
        mostra(''); if (tem[f.k]) { o.hidden = false; col.doc('foto-' + f.k).get().then(function (d) { var s = d.exists && d.data().dados; if (S.fotoBoa(s)) mostra(s); }).catch(function (e) { m.classList.add('erro'); m.textContent = 'Não consegui abrir a foto: ' + motivo(e) + '.'; }); }
        function fim(p, ok) { t.disabled = o.disabled = true; m.classList.remove('erro'); m.textContent = 'Salvando…'; p.then(function (s) { mostra(s); m.textContent = ok; }).catch(function (e) { m.classList.add('erro'); m.textContent = 'Não consegui: ' + motivo(e) + '.'; }).then(function () { t.disabled = o.disabled = false; a.value = ''; }); }
        function gravar(s) { var b = firebase.firestore().batch(), x = {}; x[f.k] = s ? Date.now() : firebase.firestore.FieldValue.delete(); if (s) b.set(col.doc('foto-' + f.k), { dados: s }); else b.delete(col.doc('foto-' + f.k)); b.set(col.doc('atual'), { fotos: x, atualizadoEm: TS() }, { merge: true }); return b.commit().then(function () { return s; }); }
        t.addEventListener('click', function () { a.click(); }); a.addEventListener('change', function () { if (a.files[0]) fim(reduzir(a.files[0]).then(gravar), 'Foto trocada.'); }); o.addEventListener('click', function () { fim(gravar(''), 'Voltou à original.'); });
        l.append(t, o, a, m); c.append(el('div', 'site-r', f.rot), q, l); g.append(c);
      });
    }
  };
})();
