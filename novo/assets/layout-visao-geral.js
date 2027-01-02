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
        if (window.__fbTrocarTema) window.__fbTrocarTema();   // troca completa: grava e avisa as ferramentas abertas
        else if (item) item.click();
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
          return { d: k.data ? dataBR(r[k.data]) : null, fatal: tags.indexOf('prazo fatal') >= 0, interno: tags.indexOf('prazo interno') >= 0, minha: !!(k.resp && primeiro && norm(r[k.resp]).indexOf(primeiro) >= 0),
            tit: k.tit ? String(r[k.tit] || '').trim() : '', hora: k.hora ? String(r[k.hora] || '').trim() : '', resp: k.resp ? String(r[k.resp] || '').trim() : '' };
        })
      };
    }).catch(function () { D.agenda = { semAcesso: true }; }).then(desenhar);
    // conferência de e-mails: o que é meu (admin vê os últimos 30 dias de todos)
    var q = db.collection('emailsConferencia');
    q = D.eu.role === 'admin' ? q.where('recebidoEm', '>=', new Date(Date.now() - 30 * 864e5)) : q.where('responsavelEmail', '==', D.eu.email);
    q.get().then(function (s) {
      var pend = 0, resp = 0, lista = []; s.forEach(function (x) { var m = x.data(), st = m.status, em = m.recebidoEm && m.recebidoEm.toDate ? m.recebidoEm.toDate().getTime() : 0; if (st === 'pendente') { pend++; if (em) lista.push({ tit: String(m.assunto || ''), de: String(m.deNome || ''), em: em }); } else if (st === 'respondido') resp++; });
      D.emails = { pend: pend, resp: resp, total: pend + resp, lista: lista };
    }).catch(function () { D.emails = { semAcesso: true }; }).then(desenhar);
    // radar (28/12/2026, assets/radar.js): limites do administrador e, para quem tem o FB SAC, os clientes esperando
    if (window.FBRadar) {
      FBRadar.ler().then(function (c) { D.radarCfg = c; desenhar(); }).catch(function () { D.radarCfg = null; });
      var esperar = function () { FBRadar.clientes().then(function (l) { D.radarSac = l; }).catch(function () {}).then(desenhar); };
      setTimeout(esperar, 5000); setInterval(function () { if (!document.hidden) esperar(); }, 300000);
      window.FBRadarMudou = function (c) { D.radarCfg = c; desenhar(); };
    }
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

  // o que o Radar usa do que já foi lido aqui: prazos fatais (administrador: todos; os demais: só os seus) e e-mails sem resposta
  window.FBRadarFontes = function () {
    var a = D.agenda, e = D.emails, h = dia(new Date());
    return { prazos: a && a.itens ? a.itens.filter(function (x) { return x.fatal && x.d != null && (x.minha || D.eu.role === 'admin'); }).map(function (x) { return { tit: x.tit, resp: x.resp, dias: x.d - h }; }) : null,
      semPrazos: !!(a && !a.itens), base: a && a.id ? a.id.split('-').reverse().join('/') : '', emails: e && e.lista ? e.lista : null, semEmails: !!(e && e.semAcesso) };
  };
  function quadroRadar() {
    if (!window.FBRadar || !D.radarCfg) return '';
    var f = window.FBRadarFontes(), l = FBRadar.avaliar(D.radarCfg, { prazos: f.prazos, emails: f.emails, clientes: D.radarSac }), c = FBRadar.contar(l), PASTA = { prazo: ['clock', 'agenda|controle juridico'], cliente: ['messages-square', 'fb ?sac'], email: ['mail', 'conferencia'] };
    if (!l.length && !(f.prazos || f.emails)) return '';
    return '<section class="pt-card" id="vg-radar"><style>' + FBRadar.SELO + '#vg-radar .rdr-cont{display:flex;gap:6px;flex-wrap:wrap;margin:0 18px 10px}#vg-radar .pt-li .rdr-selo{margin-left:auto}</style><div class="pt-card-cab"><h2>Radar</h2></div>'
      + (l.length ? '<div class="rdr-cont">' + ['critica', 'alta', 'media'].filter(function (n) { return c[n]; }).map(function (n) { return '<span class="rdr-selo ' + n + '">' + FBRadar.ROT[n] + ': ' + c[n] + '</span>'; }).join('') + '</div><div class="pt-lista">'
        + l.slice(0, 5).map(function (x) { var p = PASTA[x.tipo] || ['circle-alert', '']; return '<button type="button" class="pt-li" data-vg-abrir="' + p[1] + '"><span class="pt-li-ic">' + L(p[0]) + '</span><span class="pt-li-t"><b>' + esc(x.tit) + '</b><small>' + esc(x.meta) + '</small></span><span class="rdr-selo ' + x.nivel + '">' + FBRadar.ROT[x.nivel] + '</span></button>'; }).join('') + '</div>'
        : '<div class="pt-vazio">Nada urgente agora.</div>') + '</section>';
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

  // ---------------------------------------------------------------- INÍCIO NO PADRÃO DO PROTÓTIPO 1 (29/11/2026)
  // Mesmos dados de antes (agenda do Astrea, conferência de e-mails, tarefas recebidas, comunicados) — nada novo é lido do banco.
  function saudacao() { var hh = +new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }); return hh < 12 ? 'Bom dia' : hh < 18 ? 'Boa tarde' : 'Boa noite'; }
  function horaMin(s) { var m = /(\d{1,2})[:h](\d{2})/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function agoraMin() { return horaMin(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })); }
  function favoritosDom() {
    return Array.prototype.map.call(document.querySelectorAll('#vg-favs-lista .vg-fav-item'), function (b, i) { return { i: i, rot: (b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim(), b: b }; })
      .filter(function (x) { return x.rot && x.b.style.display !== 'none'; });
  }
  function onlineDom() { return Array.prototype.map.call(document.querySelectorAll('#topbar .online-strip .online-face'), function (f) { return f.outerHTML; }); }
  function desenhar() {
    var p = $('vg-painel'); if (!p || !D.eu) return;
    var r = resumoAgenda(), a = D.agenda || {}, e = D.emails || {}, nf = function (v) { return v == null ? '–' : String(v); };
    var temAba = function (re) { return Array.prototype.some.call(document.querySelectorAll('#tabstrip-list .tab-btn span'), function (s) { return re.test(norm(s.textContent)); }); };
    var temAgenda = temAba(/agenda|controle juridico/), h = '';
    var cel = window.FBCelular && window.FBCelular.ativo();   // no celular o Início é o do app (assets/celular)
    if (cel) {
      h = window.FBCelular.inicio({ D: D, hoje: dia(new Date()), agora: agoraMin(), min: horaMin, saudacao: saudacao(), prioridades: function () { return prioridades(r); } });
      if (p._glHtml !== h) { p._glHtml = h; p.innerHTML = h; }
    } else {
    var primeiro = String(D.eu.nome || '').trim().split(/\s+/)[0] || '';
    var fatalHoje = r ? r.fatalDia[0] : null, fatal7 = r ? r.fatal7 + r.fatalDia[0] : null;
    // 1) saudação com o resumo do dia (frase só com o que existe; nada inventado)
    var partes = [];
    if (r && fatal7) partes.push('<b>' + plural(fatal7, 'prazo fatal', 'prazos fatais') + '</b> nos próximos 7 dias');
    if (!e.semAcesso && e.pend) partes.push('<b>' + plural(e.pend, 'e-mail', 'e-mails') + '</b> esperando resposta');
    if (D.tarefas) partes.push('<b>' + plural(D.tarefas, 'tarefa', 'tarefas') + '</b> para fazer');
    var frase = partes.length ? 'Você tem ' + partes.slice(0, -1).join(', ') + (partes.length > 1 ? ' e ' : '') + partes[partes.length - 1] + '.' : (r || D.tarefas != null ? 'Tudo em dia por aqui. Bom trabalho!' : 'Carregando o resumo do seu dia…');
    var at = atalhos().slice(0, 3);
    h += '<section class="pt-boas"><div class="pt-boas-txt"><small>' + esc(dataHoje()) + '</small><h1>' + esc(saudacao()) + (primeiro ? ', ' + esc(primeiro) : '') + '</h1><p>' + frase + '</p></div>'
      + (at.length ? '<div class="pt-boas-acoes">' + at.map(function (x, i) { return '<button type="button" class="pt-bt-vidro" data-vg-atalho="' + i + '">' + L(x.ic) + '<span>' + esc(x.rot) + '</span></button>'; }).join('') + '</div>' : '') + '</section>';
    // 2) favoritos como atalhos
    var fv = favoritosDom();
    if (fv.length) h += '<div class="pt-favs" role="list" aria-label="Seus favoritos">' + fv.map(function (x) { return '<button type="button" role="listitem" class="pt-fav" data-pt-fav="' + x.i + '">' + L('star') + '<span>' + esc(x.rot) + '</span></button>'; }).join('') + '</div>';
    // 3) quatro números (clicáveis quando a pessoa tem a ferramenta)
    var met = [
      { rot: 'Prazos fatais', n: fatal7, sub: r ? 'nos próximos 7 dias' : (a.semAcesso ? 'agenda sem acesso' : a.vazio ? 'agenda não importada' : 'carregando…'), ic: 'clock', cor: 'prazo', badge: fatalHoje ? fatalHoje + ' hoje' : '', abrir: temAgenda ? 'agenda|controle juridico' : '' },
      { rot: 'E-mails sem resposta', n: e.semAcesso ? null : e.pend, sub: e.semAcesso ? 'conferência não liberada' : e.pend == null ? 'carregando…' : (D.eu.role === 'admin' ? 'todas as caixas · 30 dias' : 'encaminhados a você'), ic: 'mail', cor: 'warn', abrir: temAba(/e-?mail/) ? 'conferencia' : '' },
      { rot: 'Tarefas com você', n: D.tarefas, sub: D.tarefas == null ? 'carregando…' : 'para fazer ou corrigir', ic: 'list-checks', cor: 'tarefa', abrir: temAba(/anota/) ? 'anota' : '' },
      { rot: 'Atividades hoje', n: r ? r.hoje : null, sub: r ? (a.hoje ? 'pela agenda do Astrea' : 'base de ' + (a.id ? a.id.split('-').reverse().join('/') : '–')) : 'carregando…', ic: 'calendar-days', cor: 'comp', abrir: temAgenda ? 'agenda|controle juridico' : '' }
    ];
    h += '<div class="pt-kpis">' + met.map(function (m) {
      return '<button type="button" class="pt-kpi pt-c-' + m.cor + '"' + (m.abrir ? ' data-vg-abrir="' + m.abrir + '"' : ' disabled') + ' aria-label="' + esc(m.rot + ': ' + nf(m.n)) + '">'
        + (m.badge ? '<span class="pt-kpi-badge">' + esc(m.badge) + '</span>' : '') + '<span class="pt-kpi-ic">' + L(m.ic) + '</span><span class="pt-kpi-v">' + nf(m.n) + '</span><span class="pt-kpi-r">' + esc(m.rot) + '</span><span class="pt-kpi-d">' + esc(m.sub) + '</span></button>';
    }).join('') + '</div>';
    // 4) Seu dia (linha do tempo com a marca de AGORA) + próximos dias | comunicados, equipe e situação
    var pri = prioridades(r), agora = agoraMin(), marcou = false, tl = '';
    pri.slice(0, 7).forEach(function (x) {
      var mm = horaMin(x.hora);
      if (!marcou && mm != null && agora != null && mm > agora) { marcou = true; tl += '<div class="pt-agora"><i></i>AGORA · ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) + '</div>'; }
      var tipo = x.abrir === 'anota' ? 'aud' : x.chip[1] === 'pink' ? 'prazo' : 'tarefa';
      tl += '<div class="pt-ev pt-c-' + tipo + '"><span class="pt-ev-h">' + esc(x.hora || '–') + '</span><div class="pt-ev-c"><b>' + esc(x.tit) + '</b><small>' + esc(x.meta) + '</small></div><span class="pt-chip pt-c-' + tipo + '">' + esc(x.chip[0]) + '</span></div>';
    });
    if (!pri.length) tl = '<div class="pt-vazio">' + L('circle-check') + '<div><b>Nada pendente para hoje</b>Tarefas recebidas e atividades de hoje aparecem aqui.</div></div>';
    h += '<div class="pt-grade"><div class="pt-col">';
    h += '<section class="pt-card"><div class="pt-card-cab"><h2>Seu dia</h2><span class="pt-cont">' + plural(pri.length, 'item', 'itens') + '</span>' + (temAgenda ? '<button type="button" class="pt-link" data-vg-abrir="agenda|controle juridico">Ver agenda completa</button>' : '') + '</div><div class="pt-linha-tempo">' + tl + '</div></section>';
    // próximos dias em barras (total e prazos fatais), com os mesmos filtros de antes
    var barras = '';
    if (r) {
      var mx = Math.max(4, Math.max.apply(null, r.porDia)), nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], hojeD = new Date();
      barras = '<div class="pt-barras" role="img" aria-label="Atividades por dia nos próximos ' + D.janela + ' dias">' + r.porDia.map(function (v, i) {
        var dd = new Date(hojeD.getTime() + i * 864e5), rot = i === 0 ? 'hoje' : (D.janela > 15 ? String(dd.getDate()) : nomes[dd.getDay()]);
        var f = r.fatalDia[i], alt = Math.round(v / mx * 100), altF = v ? Math.round(f / v * 100) : 0;
        return '<div class="pt-bar' + (i === 0 ? ' hoje' : '') + '" title="' + esc(dd.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ': ' + plural(v, 'atividade', 'atividades') + (f ? ' · ' + plural(f, 'prazo fatal', 'prazos fatais') : '')) + '">'
          + '<div class="pt-bar-col"><i style="height:' + alt + '%"><em style="height:' + altF + '%"></em></i></div><small>' + rot + '</small></div>';
      }).join('') + '</div><div class="pt-legenda"><span><i class="t"></i>Atividades</span><span><i class="f"></i>Prazos fatais</span><span class="pt-sub-dir">' + (a.hoje ? 'Agenda importada do Astrea hoje' : a.id ? 'Base de ' + esc(a.id.split('-').reverse().join('/')) + ' (desatualizada)' : '') + (a.em ? ' · ' + esc(hora(a.em)) : '') + '</span></div>';
    } else barras = '<div class="pt-vazio">' + (a.semAcesso ? 'Sem acesso à agenda do Astrea.' : a.vazio ? 'A agenda do Astrea ainda não foi importada.' : 'Carregando…') + '</div>';
    h += '<section class="pt-card"><div class="pt-card-cab"><h2>Próximos dias</h2><div class="pt-chips" role="group" aria-label="Período">' + [7, 15, 30].map(function (n) { return '<button type="button" class="pt-chip-bt' + (D.janela === n ? ' on' : '') + '" aria-pressed="' + (D.janela === n) + '" data-vg-janela="' + n + '">' + n + ' dias</button>'; }).join('') + '</div>'
      + '<div class="pt-chips" role="group" aria-label="Filtro">' + [['todas', 'Todas'], ['minhas', 'Minhas'], ['fatal', 'Prazo fatal']].map(function (f) { return '<button type="button" class="pt-chip-bt' + (D.filtro === f[0] ? ' on' : '') + '" aria-pressed="' + (D.filtro === f[0]) + '" data-vg-filtro="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div></div>' + barras
      + (r ? '<div class="pt-resumo"><div><b>' + r.venc + '</b><span>com data vencida</span></div><div><b>' + r.hoje + '</b><span>para hoje</span></div><div><b>' + r.sete + '</b><span>próximos 7 dias</span></div><div><b>' + r.fatal7 + '</b><span>prazos fatais em 7 dias</span></div></div>' : '') + '</section>';
    h += '</div><div class="pt-col">';
    h += quadroRadar();
    // comunicados
    var coms = (D.comunicados || []).slice(0, 3);
    h += '<section class="pt-card"><div class="pt-card-cab"><h2>Comunicados</h2>' + (D.comunicadosPend ? '<span class="pt-badge">' + D.comunicadosPend + '</span>' : '') + '<button type="button" class="pt-link" data-vg-abrir="__comunicados">Ver todos</button></div>'
      + (coms.length ? '<div class="pt-lista">' + coms.map(function (c, i) { return '<button type="button" class="pt-li" data-vg-abrir="__comunicados"><span class="pt-li-ic">' + L('megaphone') + '</span><span class="pt-li-t"><b>' + esc(c.titulo) + '</b><small>' + esc(c.data.split('-').reverse().join('/')) + '</small></span>' + (i === 0 && D.comunicadosPend ? '<span class="pt-chip pt-c-prazo">Ciência</span>' : '') + '</button>'; }).join('') + '</div>'
        : '<div class="pt-vazio">Nenhum comunicado ainda.</div>') + '</section>';
    // equipe agora (a mesma faixa de presença do topo, quando o portal a mostra)
    var on = onlineDom();
    if (on.length) h += '<section class="pt-card"><div class="pt-card-cab"><h2>Equipe agora</h2><span class="pt-chip pt-c-ok">' + on.length + ' online</span></div><div class="pt-equipe">' + on.join('') + '</div></section>';
    // situação
    var mEm = D.emailsMeta && D.emailsMeta.em ? minutosDesde(D.emailsMeta.em) : null;
    var itens = [
      [!!a.hoje, 'Agenda do Astrea', a.hoje ? 'importada hoje' + (a.em ? ', ' + hora(a.em) : '') : a.id ? 'última base: ' + a.id.split('-').reverse().join('/') : 'ainda não importada'],
      [mEm != null && mEm <= 90, 'Conferência de e-mails', mEm == null ? 'sem registro da última rodada' : 'última rodada há ' + (mEm < 60 ? mEm + ' min' : Math.round(mEm / 60) + ' h')],
      [!D.comunicadosPend, 'Comunicados', D.comunicadosPend ? D.comunicadosPend + ' aguardando sua ciência' : 'nenhuma ciência pendente'],
      [!D.tarefas, 'Tarefas recebidas', D.tarefas ? D.tarefas + ' para fazer ou corrigir' : 'nenhuma pendente']
    ];
    h += '<section class="pt-card"><div class="pt-card-cab"><h2>Situação</h2></div><ul class="pt-saude">' + itens.map(function (i) { return '<li class="' + (i[0] ? 'ok' : 'pend') + '"><span class="pt-s-ic">' + L(i[0] ? 'circle-check' : 'circle-alert') + '</span><div><b>' + esc(i[1]) + '</b><small>' + esc(i[2]) + '</small></div></li>'; }).join('') + '</ul></section>';
    h += '</div></div>';
    var versao = document.querySelector('#topbar .version-tag');
    h += '<div class="pt-rodape"><span>Fonseca e Braga · Portal do escritório</span><span>' + (versao ? esc(versao.textContent) : '') + '</span></div>';
    if (p._glHtml !== h) { p._glHtml = h; p.innerHTML = h; }
    }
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
    var fvb = ev.target.closest('[data-pt-fav]');
    if (fvb) { var fx = favoritosDom()[+fvb.dataset.ptFav]; if (fx && fx.b) fx.b.click(); return; }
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
        if (perfil.role === 'cliente' || perfil.role === 'conselheiro' || perfil.role === 'sindico') return;   // clientes: tela de sempre
        carregar(db, user, perfil);
        if (window.FBCelular) {
          var feitas = function () { if (!document.hidden) window.FBCelular.lerFeitas(D, desenhar); };
          window.FBCelular.aoTrocar = function () { feitas(); desenhar(); };
          window.FBCelular.redesenhar = desenhar;
          setTimeout(feitas, 1500); setInterval(feitas, 300000);
        }
        if (D.aplicar) D.aplicar();
      }).catch(function (e) { console.warn('visão geral: cadastro indisponível agora', e && e.message); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
