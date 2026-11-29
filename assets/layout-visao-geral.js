/* ================================================================================================
   VERSÃO DE TESTE — layout "Visão geral" (07/11/2026). Ver layout-visao-geral.css.
   Não muda dados nem permissões: só reorganiza a casca do portal e monta o painel inicial com o que a
   pessoa já pode ler (agenda do Astrea, conferência de e-mails, tarefas e comunicados).
   ================================================================================================ */
(function () {
  'use strict';
  var IC = {
    casa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/></svg>',
    seta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    sol: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>',
    agenda: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
    tarefa: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/></svg>',
    megafone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5v3a1 1 0 0 0 1 1h2.5l6.5 4V5.5l-6.5 4H4a1 1 0 0 0-1 1z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/></svg>'
  };
  var L = function (n, x) { return window.FBIcone ? window.FBIcone(n, x) : ''; };
  if (window.FBIcone) { IC.casa = L('house'); IC.agenda = L('calendar-days'); IC.email = L('mail'); IC.tarefa = L('list-checks'); IC.megafone = L('megaphone'); }
  // identidade glass (22/11/2026): a Visão geral vale também no celular (antes só a partir de 861 px)
  var MEDIA = window.matchMedia('(min-width: 0px)');
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var lerLS = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var gravarLS = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  // ---------------------------------------------------------------- topo
  function montarTopo() {
    var wrap = document.querySelector('.topbar-logo-wrap');
    if (wrap && !wrap.querySelector('.vg-marca')) {
      var m = document.createElement('div'); m.className = 'vg-marca';
      m.innerHTML = '<span>Workspace</span><span class="gl-crumb-sep" aria-hidden="true">/</span><strong id="vg-onde">Visão geral</strong>';
      m.setAttribute('aria-label', 'Você está em');
      wrap.appendChild(m);
    }
    var menu = $('user-menu-wrap');
    if (menu && !$('vg-tema')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'vg-tema'; b.className = 'vg-tema'; b.title = 'Tema claro / escuro'; b.innerHTML = IC.sol;
      b.addEventListener('click', function () {
        var item = document.querySelector('#user-menu-dropdown .theme-switch-item');
        if (item) item.click();
        else { var claro = document.documentElement.getAttribute('data-theme') !== 'light'; document.documentElement.setAttribute('data-theme', claro ? 'light' : 'dark'); }
      });
      menu.insertBefore(b, menu.firstChild);
    }
    var sel = document.createElement('div'); sel.className = 'vg-selo-teste'; sel.textContent = 'Versão de teste · novo layout';
    document.body.appendChild(sel);
  }
  function atualizarOnde() {
    if (window.__fbMenuOnde) return window.__fbMenuOnde();   // a barra lateral nova mostra "Ferramenta › destino"
    var onde = $('vg-onde'); if (!onde) return;
    var home = $('mobile-home');
    var ativo = document.querySelector('#tabstrip-list .tab-btn.active span');
    onde.textContent = (home && home.classList.contains('active')) || !ativo ? 'Visão geral' : ativo.textContent;
    var vh = document.querySelector('.vg-home'); if (vh) vh.classList.toggle('fora', !(home && home.classList.contains('active')));
  }

  // ---------------------------------------------------------------- menu lateral (Visão geral + rodapé; categorias em layout-menu.js)
  function montarMenu() {
    var ts = $('tabstrip'), lista = $('tabstrip-list');
    if (!ts || !lista) return;
    if (!ts.querySelector('.vg-home')) {
      var h = document.createElement('button'); h.type = 'button'; h.className = 'vg-home'; h.innerHTML = IC.casa + '<span>Visão geral</span>';
      h.addEventListener('click', function () { var b = $('mbn-home'); if (b) b.click(); });
      ts.insertBefore(h, lista);
    }
    // as categorias, a ordem e os favoritos da barra lateral ficam em assets/layout-menu.js (configuração explícita)
    var redesenho = 0;
    new MutationObserver(function () { atualizarOnde(); if (!redesenho) redesenho = setTimeout(function () { redesenho = 0; desenhar(); }, 400); }).observe(lista, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    // rodapé: quadro de situação + mini indicadores
    var rodape = $('theme-toggle-row');
    if (rodape && !rodape.querySelector('.vg-situacao')) {
      var s = document.createElement('div'); s.className = 'vg-situacao'; s.id = 'vg-situacao';
      s.innerHTML = '<div class="t">Carregando a situação…</div><div class="d"></div>';
      var mi = document.createElement('div'); mi.className = 'vg-mini'; mi.id = 'vg-mini';
      mi.innerHTML = '<span>Agenda</span><b>–</b><span>E-mails</span><b>–</b><span>Tarefas</span><b>–</b>';
      rodape.insertBefore(mi, rodape.firstChild); rodape.insertBefore(s, mi);
    }
  }
  function abrirAbaPorRotulo(re) {
    var b = Array.prototype.find.call(document.querySelectorAll('#tabstrip-list .tab-btn'), function (x) { return re.test(norm((x.querySelector('span:not(.vg-aba-est)') || x).textContent)); });
    if (b) { b.click(); return true; }
    return false;
  }

  // ---------------------------------------------------------------- dados (só o que a pessoa já pode ler)
  var D = { eu: null, agenda: null, emails: null, emailsMeta: null, tarefas: null, comunicadosPend: null, janela: 15, filtro: 'todas' };
  function dia(d) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return Math.round(x.getTime() / 864e5); }
  function dataBR(s) {
    var m = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(s || '')); if (m) return dia(new Date(+m[3], +m[2] - 1, +m[1]));
    m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); if (m) return dia(new Date(+m[1], +m[2] - 1, +m[3]));
    return null;
  }
  function colunas(regs, cols) {
    var nomes = (cols && cols.length ? cols : Object.keys(regs[0] || {}));
    var achar = function (f) { return nomes.find(function (c) { return f(norm(c)); }) || null; };
    return {
      data: achar(function (c) { return /^data/.test(c) && !/criac|conclus|atualiz|moviment/.test(c); }),
      resp: achar(function (c) { return c.indexOf('respons') >= 0; }),
      tit: achar(function (c) { return /descri|titulo|assunto|atividade|tarefa|compromisso/.test(c); }),
      hora: achar(function (c) { return /^hora|horario/.test(c); }),
      tags: achar(function (c) { return c.indexOf('etiqueta') >= 0; })
    };
  }
  function carregar(db, user, perfil) {
    D.eu = { uid: user.uid, email: String(user.email || '').toLowerCase(), nome: perfil.displayName || user.email, role: perfil.role };
    var hoje = new Date(), id = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0') + '-' + String(hoje.getDate()).padStart(2, '0');
    var tarefas = [];
    // agenda do Astrea: o snapshot mais recente (o robô grava um por dia)
    var tentar = function (n) {   // hoje; se o robô ainda não rodou, ontem, anteontem… (até 7 dias)
      var t = new Date(Date.now() - n * 864e5), did = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
      return db.collection('astreaDiario').doc(did).get().then(function (x) { return x.exists ? x : (n < 7 ? tentar(n + 1) : null); });
    };
    tentar(0).then(function (doc) {
      if (!doc) { D.agenda = { vazio: true }; return; }
      var s = { docs: [doc] };
      var d = s.docs[0].data(), regs = d.registros || [], k = colunas(regs, d.colunas);
      var primeiro = norm(String(D.eu.nome).split(' ')[0]);
      D.agenda = {
        id: s.docs[0].id, hoje: s.docs[0].id === id, em: d.atualizadoEm || '',
        itens: regs.map(function (r) {
          var tags = k.tags ? String(r[k.tags] || '').split(',').map(function (t) { return norm(t.trim()); }) : [];
          return { d: k.data ? dataBR(r[k.data]) : null, fatal: tags.indexOf('prazo fatal') >= 0, minha: !!(k.resp && primeiro && norm(r[k.resp]).indexOf(primeiro) >= 0),
            tit: k.tit ? String(r[k.tit] || '').trim() : '', hora: k.hora ? String(r[k.hora] || '').trim() : '', resp: k.resp ? String(r[k.resp] || '').trim() : '' };
        })
      };
    }).catch(function () { D.agenda = { semAcesso: true }; }).then(desenhar);
    // conferência de e-mails: o que é meu (admin vê os últimos 30 dias de todos)
    var q = db.collection('emailsConferencia');
    q = D.eu.role === 'admin' ? q.where('recebidoEm', '>=', new Date(Date.now() - 30 * 864e5)) : q.where('responsavelEmail', '==', D.eu.email);
    q.get().then(function (s) {
      var pend = 0, resp = 0; s.forEach(function (x) { var st = x.data().status; if (st === 'pendente') pend++; else if (st === 'respondido') resp++; });
      D.emails = { pend: pend, resp: resp, total: pend + resp };
    }).catch(function () { D.emails = { semAcesso: true }; }).then(desenhar);
    db.collection('emailsConferenciaMeta').doc('ultima').get().then(function (d) { D.emailsMeta = d.exists ? d.data() : {}; }).catch(function () { D.emailsMeta = {}; }).then(desenhar);
    db.collection('tarefasEnviadas').where('destinatarioUid', '==', user.uid).get().then(function (s) {
      s.forEach(function (x) { var t = x.data(); if (t.status === 'pendente' || t.status === 'reprovada') tarefas.push(t); });
      D.tarefas = tarefas.length; D.tarefasLista = tarefas;
    }).catch(function () { D.tarefas = 0; }).then(desenhar);
    db.collection('comunicadosCiencia').where('uid', '==', user.uid).get().then(function (s) {
      var vistos = {}; s.forEach(function (x) { vistos[x.data().comunicadoId] = true; });
      var hojeISO = id;
      D.comunicados = (window.COMUNICADOS_FB || []).filter(function (c) { return c.data <= hojeISO; }).sort(function (a, b) { return b.data.localeCompare(a.data); });
      D.comunicadosPend = D.comunicados.filter(function (c) { return !vistos[c.id]; }).length;
    }).catch(function () { D.comunicados = []; D.comunicadosPend = 0; }).then(desenhar);
  }

  // ---------------------------------------------------------------- painel
  function resumoAgenda() {
    var a = D.agenda; if (!a || !a.itens) return null;
    var h = dia(new Date()), sel = a.itens.filter(function (r) { return D.filtro === 'minhas' ? r.minha : D.filtro === 'fatal' ? r.fatal : true; });
    var r = { venc: 0, hoje: 0, sete: 0, fatal7: 0, porDia: [], fatalDia: [] };
    for (var i = 0; i <= D.janela; i++) { r.porDia.push(0); r.fatalDia.push(0); }
    sel.forEach(function (x) {
      if (x.d == null) return;
      var dd = x.d - h;
      if (dd < 0) r.venc++; else if (dd === 0) r.hoje++;
      if (dd >= 1 && dd <= 7) { r.sete++; if (x.fatal) r.fatal7++; }
      if (dd >= 0 && dd <= D.janela) { r.porDia[dd]++; if (x.fatal) r.fatalDia[dd]++; }
    });
    return r;
  }
  function grafico(r) {
    var W = 760, H = 220, pl = 34, pr = 10, pt = 10, pb = 26, n = r.porDia.length;
    var max = Math.max(4, Math.max.apply(null, r.porDia));
    var x = function (i) { return pl + (W - pl - pr) * i / Math.max(1, n - 1); };
    var y = function (v) { return pt + (H - pt - pb) * (1 - v / max); };
    var linha = function (arr) { return arr.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' '); };
    var s = '';
    [max, Math.round(max / 2), 0].forEach(function (v) { s += '<line class="grade" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="eixo" x="' + (pl - 8) + '" y="' + (y(v) + 3) + '" text-anchor="end">' + v + '</text>'; });
    s += '<path class="a1" d="' + linha(r.porDia) + ' L' + x(n - 1) + ' ' + y(0) + ' L' + x(0) + ' ' + y(0) + ' Z"/>';
    s += '<path class="l1" d="' + linha(r.porDia) + '"/><path class="l2" d="' + linha(r.fatalDia) + '"/>';
    s += '<text class="eixo" x="' + x(0) + '" y="' + (H - 6) + '">hoje</text><text class="eixo" x="' + x(Math.round((n - 1) / 2)) + '" y="' + (H - 6) + '" text-anchor="middle">+' + Math.round((n - 1) / 2) + ' dias</text><text class="eixo" x="' + x(n - 1) + '" y="' + (H - 6) + '" text-anchor="end">+' + (n - 1) + ' dias</text>';
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Atividades da agenda por dia">' + s + '</svg>';
  }
  function anel(frac) {
    var r = 58, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, frac || 0));
    return '<svg viewBox="0 0 150 150"><circle class="fundo" cx="75" cy="75" r="' + r + '" fill="none" stroke-width="12"/>'
      + '<circle class="valor" cx="75" cy="75" r="' + r + '" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 75 75)"/>'
      + '<text x="75" y="82" text-anchor="middle" fill="currentColor" style="font:500 22px var(--vg-mono)">' + Math.round(f * 100) + '%</text></svg>';
  }
  function hora(iso) { if (!iso) return ''; var t = iso.toDate ? iso.toDate() : new Date(iso); return isNaN(t) ? '' : t.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  function minutosDesde(iso) { if (!iso) return null; var t = iso.toDate ? iso.toDate() : new Date(iso); return isNaN(t) ? null : Math.round((Date.now() - t.getTime()) / 60000); }

  function dois(n) { return n == null ? '–' : (n < 10 && n >= 0 ? '0' + n : String(n)); }
  function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
  function dataHoje() {
    var t = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  // atalhos: itens da barra lateral que a pessoa realmente tem (respeita permissões)
  function atalhos() {
    var quer = [['documentos', 'files'], ['gerar notificacao', 'file-pen-line'], ['condominios atendidos', 'building-2'], ['minhas anotacoes', 'notebook-pen'],
      ['controle juridico', 'calendar-clock'], ['chat', 'messages-square'], ['conferencia de e-mails', 'mail-check'], ['contratos', 'file-signature']];
    var botoes = Array.prototype.filter.call(document.querySelectorAll('#vg-menu .vg-cat .tab-btn'), function (b) { return b.style.display !== 'none' && !b.classList.contains('vg-oculto'); });
    var r = [];
    quer.forEach(function (q) {
      if (r.length >= 4) return;
      var b = botoes.filter(function (x) { var t = norm((x.querySelector('span:not(.vg-aba-est)') || x).textContent).trim(); return t === q[0] || t.indexOf(q[0]) === 0; })[0];
      if (b) r.push({ rot: (b.querySelector('span:not(.vg-aba-est)') || b).textContent.trim(), ic: q[1], b: b });
    });
    D.atalhos = r;
    return r;
  }
  function prioridades(r) {
    var itens = [];
    (D.tarefasLista || []).slice().sort(function (x, y) { return String(x.dataVencimento || '9').localeCompare(String(y.dataVencimento || '9')); }).forEach(function (t) {
      itens.push({ ic: 'list-checks', hora: 'Tarefa', tit: String(t.texto || 'Tarefa recebida'), meta: 'De ' + (t.remetenteNome || 'colega') + (t.dataVencimento ? ' · até ' + String(t.dataVencimento).split('-').reverse().join('/') : ''),
        chip: t.status === 'reprovada' ? ['Corrigir', 'pink'] : ['Tarefa', ''], abrir: 'anota' });
    });
    var a = D.agenda || {};
    if (a.itens) {
      var h = dia(new Date());
      a.itens.filter(function (x) { return x.d === h && (x.minha || D.eu.role !== 'admin'); }).sort(function (x, y) { return (y.fatal ? 1 : 0) - (x.fatal ? 1 : 0); }).forEach(function (x) {
        itens.push({ ic: 'calendar-days', hora: x.hora, tit: x.tit || 'Atividade da agenda', meta: ['Agenda do Astrea', x.resp].filter(Boolean).join(' · '), chip: x.fatal ? ['Prazo fatal', 'pink'] : ['Hoje', 'cyan'], abrir: 'agenda' });
      });
    }
    return itens;
  }

  function desenhar() {
    var p = $('vg-painel'); if (!p || !D.eu) return;
    var r = resumoAgenda(), a = D.agenda || {}, e = D.emails || {}, nf = function (v) { return v == null ? '–' : String(v); };
    var temAba = function (re) { return Array.prototype.some.call(document.querySelectorAll('#tabstrip-list .tab-btn span'), function (s) { return re.test(norm(s.textContent)); }); };
    var temAgenda = temAba(/agenda/), h = '';
    // 1) indicadores (dados reais; "–" quando a fonte falhou ou ainda não carregou — nunca um zero inventado)
    var met = [
      { rot: 'Atividades hoje', n: r ? r.hoje : null, sub: r ? plural(r.fatal7, 'prazo fatal', 'prazos fatais') + ' em 7 dias' + (a.hoje ? '' : ' · base de ' + (a.id ? a.id.split('-').reverse().join('/') : '–')) : (a.semAcesso ? 'agenda sem acesso' : a.vazio ? 'agenda não importada' : 'carregando…'), ic: 'calendar-days', abrir: temAgenda ? 'agenda' : '' },
      { rot: 'E-mails pendentes', n: e.semAcesso ? null : e.pend, sub: e.semAcesso ? 'conferência não liberada' : e.pend == null ? 'carregando…' : 'Aguardando resposta', ic: 'mail', abrir: temAba(/e-?mail/) ? 'conferencia' : '' },
      { rot: 'Tarefas recebidas', n: D.tarefas, sub: D.tarefas == null ? 'carregando…' : 'Para fazer ou corrigir', ic: 'list-checks', abrir: temAba(/anota/) ? 'anota' : '' }
    ];
    h += '<div class="gl-metrics">' + met.map(function (m) {
      return '<button type="button" class="gl-tile gl-metric"' + (m.abrir ? ' data-vg-abrir="' + m.abrir + '"' : ' disabled') + ' aria-label="' + esc(m.rot + ': ' + nf(m.n)) + '">'
        + '<span class="gl-metric-head"><span>' + esc(m.rot) + '</span>' + L(m.ic) + '</span><strong>' + dois(m.n) + '</strong><small>' + esc(m.sub) + '</small></button>';
    }).join('') + '</div>';
    // 2) na sua agenda (tarefas e atividades de hoje) + ferramentas
    var pri = prioridades(r).slice(0, 4);
    h += '<div class="gl-panels"><section class="gl-tile" aria-labelledby="vg-t-agenda"><div class="gl-panel-head"><h2 id="vg-t-agenda">Na sua agenda</h2><span class="gl-subtle">Hoje</span></div>'
      + (pri.length ? pri.map(function (x) {
        return '<div class="gl-task"><span class="gl-task-time">' + esc(x.hora || '–') + '</span><div style="min-width:0"><div class="gl-task-title">' + esc(x.tit) + '</div>'
          + '<div class="gl-task-meta">' + esc(x.meta) + '</div><span class="gl-tag' + (x.chip[1] === 'cyan' ? ' info' : '') + '">' + esc(x.chip[0]) + '</span></div></div>';
      }).join('') : '<div class="gl-vazio">' + L('circle-check') + '<div><b>Nada pendente para hoje</b>Tarefas recebidas e atividades de hoje aparecem aqui.</div></div>')
      + '</section>';
    var at = atalhos();
    h += '<section class="gl-tile" aria-labelledby="vg-t-ferr"><div class="gl-panel-head"><h2 id="vg-t-ferr">Ferramentas</h2><span class="gl-subtle">Acesso rápido</span></div><div class="gl-quick-grid">'
      + (at.length ? at.map(function (x, i) { return '<button type="button" class="gl-quick" data-vg-atalho="' + i + '">' + L(x.ic) + '<span>' + esc(x.rot) + '</span></button>'; }).join('')
        : '<div class="gl-vazio" style="grid-column:1/-1">Os atalhos aparecem conforme as ferramentas liberadas para você.</div>')
      + '</div></section></div>';
    // 3) comunicado mais recente
    var com = (D.comunicados || [])[0];
    if (com) h += '<section class="gl-tile gl-notice">' + L('megaphone') + '<div class="gl-notice-copy">' + esc(com.titulo) + '<small>' + (D.comunicadosPend ? esc(plural(D.comunicadosPend, 'comunicado aguarda', 'comunicados aguardam')) + ' a sua ciência · ' : 'Comunicado do escritório · ') + esc(com.data.split('-').reverse().join('/')) + '</small></div>'
      + '<button type="button" class="gl-secundario" data-vg-abrir="__comunicados">Ver comunicados' + L('arrow-up-right') + '</button></section>';
    // 4) agenda e situação
    h += '<div class="gl-secao-rot">Agenda e situação</div><div class="gl-extra">';
    h += '<section class="vg-bloco vg-graf"><div class="vg-topo-bloco"><div><div class="vg-rot">Agenda · próximos dias</div>'
      + '<div class="vg-sub">' + (a.semAcesso ? 'sem acesso à agenda do Astrea' : a.vazio ? 'nenhuma importação do Astrea ainda' : !a.itens ? 'carregando…' : 'importada do Astrea ' + (a.hoje ? 'hoje' : 'em ' + esc(a.id.split('-').reverse().join('/')) + ' (base desatualizada)') + (a.em ? ' · ' + esc(hora(a.em)) : '')) + '</div></div>'
      + '<div style="text-align:right"><div class="vg-rot">Prazos fatais</div><div class="vg-num" style="font-size:20px">' + (r ? r.fatalDia.reduce(function (t, v) { return t + v; }, 0) : '–') + '</div></div></div>'
      + '<div class="vg-topo-bloco" style="margin-top:14px;"><div class="vg-chips" role="group" aria-label="Período">' + [7, 15, 30].map(function (n) { return '<button type="button" class="vg-chip' + (D.janela === n ? ' on' : '') + '" aria-pressed="' + (D.janela === n) + '" data-vg-janela="' + n + '">' + n + ' dias</button>'; }).join('') + '</div>'
      + '<div class="vg-chips" role="group" aria-label="Filtro">' + [['todas', 'Todas'], ['minhas', 'Minhas'], ['fatal', 'Prazo fatal']].map(function (f) { return '<button type="button" class="vg-chip' + (D.filtro === f[0] ? ' on' : '') + '" aria-pressed="' + (D.filtro === f[0]) + '" data-vg-filtro="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div></div>'
      + (r ? grafico(r) + '<div class="vg-legenda"><span><i></i>Atividades</span><span><i class="tr"></i>Prazos fatais</span></div>' : '<div class="vg-vazio" style="height:220px;">' + (a.semAcesso || a.vazio ? 'Sem dados da agenda.' : 'Carregando…') + '</div>')
      + '</section>';
    h += '<section class="vg-bloco vg-resumo"><div class="vg-rot">Agenda · resumo' + (D.filtro === 'minhas' ? ' · minhas' : '') + '</div>'
      + '<div class="vg-num grande">' + (r ? r.venc : '–') + '</div><div class="vg-sub">atividades com a data da agenda vencida</div>'
      + '<div class="vg-linhas"><div><span>Para hoje</span><b>' + (r ? r.hoje : '–') + '</b></div><div><span>Próximos 7 dias</span><b>' + (r ? r.sete : '–') + '</b></div><div><span>Prazos fatais em 7 dias</span><b>' + (r ? r.fatal7 : '–') + '</b></div></div>'
      + '<div class="vg-caixa"><div><span>Pessoa</span><b>' + esc(D.eu.nome) + '</b></div><div><span>Base</span><b>' + (a.id ? esc(a.id.split('-').reverse().join('/')) : '–') + '</b></div></div>'
      + (temAba(/numero|agenda/) ? '<button type="button" class="vg-pilula" data-vg-abrir="numero|agenda">Abrir a agenda</button>' : '')
      + '</section>';
    var linhas = [];
    linhas.push({ ic: IC.agenda, nome: 'Agenda do Astrea', det: a.id ? 'snapshot de ' + a.id.split('-').reverse().join('/') : 'robô do PC do escritório', sit: a.hoje ? 'Atualizada hoje' : a.itens ? 'Desatualizada' : '–', pend: r ? r.venc + ' vencidas' : '–', quando: a.em ? hora(a.em) : '–', abrir: temAba(/numero|agenda/) ? 'numero|agenda' : '' });
    if (!e.semAcesso) linhas.push({ ic: IC.email, nome: 'Conferência de e-mails', det: D.eu.role === 'admin' ? 'todas as caixas · 30 dias' : 'e-mails encaminhados para você', sit: e.pend ? 'Aguardando resposta' : e.pend == null ? '–' : 'Em dia', pend: nf(e.pend) + ' sem resposta', quando: D.emailsMeta && D.emailsMeta.em ? hora(D.emailsMeta.em) : '–', abrir: temAba(/e-?mail/) ? 'conferencia' : '' });
    linhas.push({ ic: IC.tarefa, nome: 'Tarefas recebidas', det: 'enviadas a você para fazer ou corrigir', sit: D.tarefas ? 'Pendentes' : D.tarefas == null ? '–' : 'Em dia', pend: nf(D.tarefas), quando: '–', abrir: temAba(/anota/) ? 'anota' : '' });
    linhas.push({ ic: IC.megafone, nome: 'Comunicados do escritório', det: 'ciência obrigatória', sit: D.comunicadosPend ? 'Ciência pendente' : 'Em dia', pend: nf(D.comunicadosPend), quando: D.comunicados && D.comunicados[0] ? D.comunicados[0].data.split('-').reverse().join('/') : '–', abrir: '__comunicados' });
    h += '<section class="vg-bloco vg-tabela"><table><caption class="gl-sr">Situação das fontes de dados</caption><thead><tr><th scope="col">Item</th><th scope="col">Situação</th><th scope="col">Pendências</th><th scope="col">Atualizado</th><th scope="col" style="text-align:right">Ver</th></tr></thead><tbody>'
      + linhas.map(function (l) {
        return '<tr><td><div class="nome"><span class="ic">' + l.ic + '</span><div>' + esc(l.nome) + '<small>' + esc(l.det) + '</small></div></div></td>'
          + '<td>' + esc(l.sit) + '</td><td class="mono">' + esc(l.pend) + '</td><td class="mono">' + esc(l.quando) + '</td>'
          + '<td style="text-align:right">' + (l.abrir ? '<button type="button" class="ver" data-vg-abrir="' + esc(l.abrir) + '" aria-label="Abrir ' + esc(l.nome) + '">' + L('arrow-up-right') + '</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></section></div>';
    // 5) e-mails respondidos, quatro avisos recentes e saúde do escritório
    h += '<div class="gl-tres"><section class="vg-bloco"><div class="vg-rot">E-mails para responder</div>'
      + (e.semAcesso ? '<div class="vg-vazio">A conferência de e-mails não está liberada para você.</div>'
        : e.pend == null ? '<div class="vg-vazio">Carregando…</div>'
        : '<div class="vg-num grande">' + nf(e.pend) + '</div><div class="vg-sub">de ' + nf(e.total) + ' e-mails ' + (D.eu.role === 'admin' ? 'nos últimos 30 dias' : 'encaminhados a você') + '</div>'
          + '<div class="vg-anel">' + anel(e.total ? e.resp / e.total : 0) + '</div><div class="vg-sub" style="text-align:center">respondidos</div>')
      + '</section>';
    var ev = (D.comunicados || []).slice(0, 4);
    h += '<section class="vg-bloco"><h3>Avisos recentes</h3>'
      + (ev.length ? '<ul class="vg-eventos">' + ev.map(function (c) { return '<li>' + esc(c.titulo) + '<small>' + esc(c.data.split('-').reverse().join('/')) + '</small></li>'; }).join('') + '</ul>'
        : '<div class="vg-vazio">Nada ainda. Comunicados do escritório aparecem aqui.</div>') + '</section>';
    var mEm = D.emailsMeta && D.emailsMeta.em ? minutosDesde(D.emailsMeta.em) : null;
    var itens = [
      [!!a.hoje, 'Agenda do Astrea importada hoje', a.hoje ? 'Snapshot de hoje' + (a.em ? ', ' + hora(a.em) : '') + '.' : 'O robô do PC do escritório ainda não rodou hoje.'],
      [mEm != null && mEm <= 90, 'Conferência de e-mails em dia', mEm == null ? 'Sem registro da última rodada.' : 'Última rodada há ' + (mEm < 60 ? mEm + ' min' : Math.round(mEm / 60) + ' h') + '.'],
      [!D.comunicadosPend, 'Comunicados com ciência', D.comunicadosPend ? D.comunicadosPend + ' aguardando a sua ciência.' : 'Nenhuma ciência pendente.'],
      [!D.tarefas, 'Tarefas recebidas em dia', D.tarefas ? D.tarefas + ' tarefa(s) para fazer ou corrigir.' : 'Nenhuma tarefa pendente.']
    ];
    h += '<section class="vg-bloco"><h3>Saúde do escritório</h3><ul class="vg-saude">'
      + itens.map(function (i) { return '<li><span class="cx' + (i[0] ? ' ok' : '') + '" aria-label="' + (i[0] ? 'em dia' : 'pendente') + '">' + (i[0] ? IC.ok : '') + '</span><div>' + esc(i[1]) + '<small>' + esc(i[2]) + '</small></div></li>'; }).join('')
      + '</ul></section></div>';
    var versao = document.querySelector('#topbar .version-tag');
    h += '<div class="gl-footer"><span>Fonseca e Braga · Portal interno</span><span>Versão nova (teste)' + (versao ? ' · ' + esc(versao.textContent) : '') + '</span></div>';
    if (p._glHtml !== h) { p._glHtml = h; p.innerHTML = h; }
    // rodapé da lateral: estado real e mini indicadores
    var st = $('vg-situacao'), mi = $('vg-mini');
    if (st) {
      // o cartão é sempre o dos e-mails sem resposta; só quem não tem a Conferência liberada vê a situação da agenda
      var pior = !e.semAcesso
        ? [e.pend == null ? 'Carregando os e-mails…' : e.pend ? plural(e.pend, 'e-mail sem resposta', 'e-mails sem resposta') : 'Nenhum e-mail sem resposta',
            D.eu.role === 'admin' ? 'Todas as caixas, últimos 30 dias.' : 'Encaminhados para você na conferência.', 'conferencia']
        : !a.hoje && a.itens ? ['Agenda do Astrea desatualizada', 'O robô do PC do escritório não importou a agenda hoje.', 'numero|agenda']
          : r && r.hoje ? [plural(r.hoje, 'atividade para hoje', 'atividades para hoje'), 'Pela agenda do Astrea.', 'numero|agenda'] : ['Tudo em dia', 'Nenhuma pendência urgente agora.', ''];
      // o cartão inteiro é o botão (sem o "Abrir"): clique, Enter ou Espaço abrem o destino
      var sh = '<div class="t">' + esc(pior[0]) + '</div><div class="d">' + esc(pior[1]) + '</div>';
      if (st._glHtml !== sh) { st._glHtml = sh; st.innerHTML = sh; }
      var alvo = pior[2] && temAba(new RegExp(pior[2])) ? pior[2] : '';
      if ((st.dataset.vgAbrir || '') !== alvo) {
        if (alvo) { st.dataset.vgAbrir = alvo; st.setAttribute('role', 'button'); st.tabIndex = 0; st.classList.add('clicavel'); }
        else { delete st.dataset.vgAbrir; st.removeAttribute('role'); st.removeAttribute('tabindex'); st.removeAttribute('aria-label'); st.classList.remove('clicavel'); }
      }
      if (alvo && st.getAttribute('aria-label') !== pior[0] + ' — abrir') st.setAttribute('aria-label', pior[0] + ' — abrir');   // o número muda sem trocar o destino
      if (!st._glTecla) { st._glTecla = 1; st.addEventListener('keydown', function (ev) { if ((ev.key === 'Enter' || ev.key === ' ') && st.dataset.vgAbrir) { ev.preventDefault(); st.click(); } }); }
    }
    if (mi) { var mh = '<span>Agenda</span><b>' + (r ? r.hoje + ' hoje' : '–') + '</b><span>E-mails</span><b>' + (e.semAcesso ? '–' : nf(e.pend)) + '</b><span>Tarefas</span><b>' + nf(D.tarefas) + '</b>'; if (mi._glHtml !== mh) { mi._glHtml = mh; mi.innerHTML = mh; } }
  }

  document.addEventListener('click', function (ev) {
    var at = ev.target.closest('[data-vg-atalho]');
    if (at) { var x = (D.atalhos || [])[+at.dataset.vgAtalho]; if (x && x.b) x.b.click(); return; }
    var t = ev.target.closest('[data-vg-janela],[data-vg-filtro],[data-vg-abrir]'); if (!t) return;
    if (t.dataset.vgJanela) { D.janela = +t.dataset.vgJanela; desenhar(); }
    else if (t.dataset.vgFiltro) { D.filtro = t.dataset.vgFiltro; desenhar(); }
    else if (t.dataset.vgAbrir === '__comunicados') { var c = $('comunicados-btn'); if (c) c.click(); }
    else abrirAbaPorRotulo(new RegExp(t.dataset.vgAbrir));
  });

  function montarPainel() {
    var home = $('mobile-home'); if (!home || $('vg-painel')) return;
    var p = document.createElement('div'); p.id = 'vg-painel'; home.appendChild(p);
    var aplicar = function () { home.classList.toggle('vg-ativo', MEDIA.matches && !!D.eu && D.eu.role !== 'cliente'); atualizarOnde(); };
    new MutationObserver(aplicar).observe(home, { attributes: true, attributeFilter: ['class'] });
    if (MEDIA.addEventListener) MEDIA.addEventListener('change', aplicar);
    D.aplicar = aplicar;
  }

  function iniciar() {
    montarTopo(); montarMenu(); montarPainel();
    if (!window.firebase || !firebase.auth) return;
    firebase.auth().onAuthStateChanged(function (user) {
      if (!user) return;
      var db = firebase.firestore();
      db.collection('users').doc(user.uid).get().then(function (d) {
        var perfil = d.exists ? d.data() : {};
        // versão nova publicada em /novo/: só o administrador; os demais voltam ao portal de sempre
        if (/\/novo\//.test(location.pathname) && perfil.role !== 'admin') { location.replace('/'); return; }
        if (perfil.role === 'cliente' || perfil.role === 'conselheiro' || perfil.role === 'sindico') return;   // clientes: tela de sempre
        carregar(db, user, perfil);
        if (D.aplicar) D.aplicar();
      }).catch(function (e) { console.warn('visão geral: cadastro indisponível agora', e && e.message); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
