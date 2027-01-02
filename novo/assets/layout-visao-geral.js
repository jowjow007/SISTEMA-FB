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
  var D = { eu: null, agenda: null, emails: null, emailsMeta: null, tarefas: null, comunicadosPend: null, janela: 7, filtro: 'todas', jur: null, jurMsg: {} };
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

  // ---------------------------------------------------------------- F&B-Jur no "Seu dia" (02/01/2027): as atividades de hoje de quem está
  // logado, só para quem tem o F&B-Jur liberado (o banco confere de novo). Marcar o quadradinho conclui lá, com registro no histórico.
  var TIPO_JUR = { prazo: ['Prazo', 'prazo'], audiencia: ['Audiência', 'warn'], tarefa: ['Tarefa', 'tarefa'], compromisso: ['Compromisso', 'comp'] };
  function hojeISO() { var h = new Date(); return h.getFullYear() + '-' + String(h.getMonth() + 1).padStart(2, '0') + '-' + String(h.getDate()).padStart(2, '0'); }
  function temFbjur() { var P = window.__fbPortal; return !!(P && P.abas && P.abas().some(function (a) { return /tools\/agenda-teste\//.test(a.url || '') && P.permitida(a.id); })); }
  var jurDia = '', jurParar = null;
  function ouvirJur() {
    if (!D.eu || !temFbjur()) return;
    var h = hojeISO(); if (jurDia === h) return;
    jurDia = h; if (jurParar) jurParar();
    jurParar = firebase.firestore().collection('agTeste_atividades').where('responsavel', '==', D.eu.uid).where('data', '==', h).onSnapshot(function (s) {
      D.jur = s.docs.map(function (x) { var a = x.data(); return { id: x.id, tipo: a.tipo, tit: String(a.titulo || ''), hora: a.hora || '', casoId: a.casoId || '', feita: !!a.concluida, cancelada: !!a.cancelada }; }).filter(function (a) { return !a.cancelada; });
      nomesCasos(); desenhar();
    }, function () { D.jur = null; jurDia = ''; if (jurParar) { jurParar(); jurParar = null; } setTimeout(ouvirJur, 300000); });
  }
  var casos = {};
  function nomesCasos() {
    (D.jur || []).forEach(function (a) {
      if (!a.casoId || casos[a.casoId] != null) return; casos[a.casoId] = '';
      firebase.firestore().collection('agTeste_casos').doc(a.casoId).get().then(function (d) { casos[a.casoId] = d.exists ? String(d.data().titulo || '') : ''; desenhar(); }).catch(function () {});
    });
  }
  function mudarJur(id, feita) {
    var db = firebase.firestore(), ref = db.collection('agTeste_atividades').doc(id);
    D.jurMsg[id] = { salvando: 1 }; desenhar();
    return db.runTransaction(function (tr) {
      return tr.get(ref).then(function (d) {
        if (!d.exists) throw new Error('a atividade não existe mais');
        var a = d.data(); if (!!a.concluida === feita) return;
        var agora = new Date().toISOString();
        tr.update(ref, { concluida: feita, concluidaEm: feita ? agora : null, historico: [{ uid: D.eu.uid, em: agora, txt: feita ? 'concluiu' : 'reabriu' }].concat(a.historico || []) });
      });
    }).then(function () {
      D.jurMsg[id] = feita ? { desfazer: 1 } : null; desenhar();
      if (feita) setTimeout(function () { if (D.jurMsg[id] && D.jurMsg[id].desfazer) { D.jurMsg[id] = null; desenhar(); } }, 10000);
    }).catch(function (e) { D.jurMsg[id] = { erro: 'Não foi possível salvar agora. Tente de novo.' }; console.warn('seu dia:', e && e.message); desenhar(); });
  }
  function marcarJur(id) {
    var a = (D.jur || []).filter(function (x) { return x.id === id; })[0]; if (!a || (D.jurMsg[id] && D.jurMsg[id].salvando)) return;
    if (a.feita) { mudarJur(id, false); return; }
    D.jurMsg[id] = { salvando: 1 }; desenhar();
    firebase.firestore().collection('agTeste_atividades').where('paiId', '==', id).where('concluida', '==', false).get().then(function (s) { return s.size; }).catch(function () { return 0; }).then(function (n) {
      if (a.tipo === 'prazo' || n) { D.jurMsg[id] = { pergunta: (a.tipo === 'prazo' ? 'O prazo foi mesmo cumprido?' : 'Concluir mesmo assim?') + (n ? ' Ainda há ' + plural(n, 'tarefa em aberto', 'tarefas em aberto') + ' nele.' : '') }; desenhar(); var b = document.querySelector('[data-vg-sim="' + id + '"]'); if (b) b.focus(); }
      else mudarJur(id, true);
    });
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
    var r = { venc: 0, hoje: 0, sete: 0, fatal7: 0, porDia: [], fatalDia: [], internoDia: [] };
    for (var i = 0; i <= D.janela; i++) { r.porDia.push(0); r.fatalDia.push(0); r.internoDia.push(0); }
    sel.forEach(function (x) {
      if (x.d == null) return;
      var dd = x.d - h;
      if (dd < 0) r.venc++; else if (dd === 0) r.hoje++;
      if (dd >= 1 && dd <= 7) { r.sete++; if (x.fatal) r.fatal7++; }
      if (dd >= 0 && dd <= D.janela) { r.porDia[dd]++; if (x.fatal) r.fatalDia[dd]++; if (x.interno) r.internoDia[dd]++; }
    });
    return r;
  }
  // anel de cada número: a parte preenchida é uma fração de verdade, explicada na dica do cartão
  function anel(frac, ic) {
    var c = 2 * Math.PI * 34, f = Math.max(0, Math.min(1, frac || 0));
    return '<span class="pt-anel" aria-hidden="true"><svg viewBox="0 0 86 86"><circle cx="43" cy="43" r="34" stroke-dasharray="' + (c * f).toFixed(1) + ' 999" transform="rotate(-90 43 43)"' + (f ? '' : ' style="opacity:0"') + '/></svg><i>' + L(ic) + '</i></span>';
  }
  var DESATUAL = 'Dados desatualizados: confira no Astrea';
  // enquanto a migração do Astrea não termina; para tirar a faixa e os triângulos, deixar o texto vazio
  var AVISO_MIGRACAO = '<b>Dados desatualizados.</b> Até terminar a migração, confira prazos e tarefas no Astrea.';
  var TRI = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 22 20.5H2zM12 10v4.5M12 17.5h.01"/></svg>';
  function tri() { return AVISO_MIGRACAO ? '<span class="pt-tri" role="img" aria-label="' + DESATUAL + '" title="' + DESATUAL + '">' + TRI + '</span>' : ''; }
  function hora(iso) { if (!iso) return ''; var t = iso.toDate ? iso.toDate() : new Date(iso); return isNaN(t) ? '' : t.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  function minutosDesde(iso) { if (!iso) return null; var t = iso.toDate ? iso.toDate() : new Date(iso); return isNaN(t) ? null : Math.round((Date.now() - t.getTime()) / 60000); }

  function quandoDia(iso) { var n = dia(new Date()) - dataBR(iso); return n === 0 ? 'Hoje' : n === 1 ? 'Ontem' : String(iso).split('-').reverse().join('/'); }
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
  function prioridades() {
    var itens = [], ja = {};
    (D.jur || []).forEach(function (x) {
      var t = TIPO_JUR[x.tipo] || ['Atividade', 'tarefa']; ja[norm(x.tit).trim()] = 1;
      itens.push({ id: x.id, feita: x.feita, hora: x.hora, tit: x.tit || 'Atividade', meta: casos[x.casoId] || '', chip: t, tipo: x.tipo });
    });
    var a = D.agenda || {};
    if (a.itens) {
      var h = dia(new Date());
      a.itens.filter(function (x) { return x.d === h && (x.minha || (D.eu.role !== 'admin' && !D.jur)); }).forEach(function (x) {
        var k = norm(x.tit).trim(), igual = ja[k] && itens.filter(function (i) { return i.id && norm(i.tit).trim() === k; })[0];
        if (igual) { if (x.fatal) igual.chip = ['Prazo fatal', 'prazo']; return; }   // a mesma atividade nos dois lugares aparece uma vez só
        itens.push({ ic: 'calendar-days', hora: x.hora, tit: x.tit || 'Atividade da agenda', meta: ['Agenda do Astrea', x.resp].filter(Boolean).join(' · '), chip: x.fatal ? ['Prazo fatal', 'prazo'] : x.interno ? ['Prazo interno', 'prazo'] : ['Hoje', 'comp'], abrir: 'agenda|controle juridico|f&b-jur' });
      });
    }
    (D.tarefasLista || []).slice().sort(function (x, y) { return String(x.dataVencimento || '9').localeCompare(String(y.dataVencimento || '9')); }).forEach(function (t) {
      itens.push({ ic: 'list-checks', tit: String(t.texto || 'Tarefa recebida'), meta: 'De ' + (t.remetenteNome || 'colega') + (t.dataVencimento ? ' · até ' + String(t.dataVencimento).split('-').reverse().join('/') : ''), chip: t.status === 'reprovada' ? ['Corrigir', 'prazo'] : ['Recebida', 'aud'], abrir: 'anota' });
    });
    var peso = function (x) { return x.feita ? 3 : x.abrir === 'anota' ? 2 : 1; }, min = function (x) { var m = horaMin(x.hora); return m == null ? 9999 : m; };
    return itens.map(function (x, i) { x.i = i; return x; }).sort(function (x, y) { return peso(x) - peso(y) || min(x) - min(y) || x.i - y.i; });
  }

  // ---------------------------------------------------------------- INÍCIO NO PADRÃO DO PROTÓTIPO 1 (29/11/2026)
  // Mesmos dados de antes (agenda do Astrea, conferência de e-mails, tarefas recebidas, comunicados) — nada novo é lido do banco.
  function saudacao() { var hh = +new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }); return hh < 12 ? 'Bom dia' : hh < 18 ? 'Boa tarde' : 'Boa noite'; }
  function agoraMin() { return horaMin(new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })); }
  function horaMin(s) { var m = /(\d{1,2})[:h](\d{2})/.exec(String(s || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function favoritosDom() {
    return Array.prototype.map.call(document.querySelectorAll('#vg-favs-lista .vg-fav-item'), function (b, i) { return { i: i, rot: (b.getAttribute('title') || b.textContent || '').replace(/\s+/g, ' ').trim(), b: b }; })
      .filter(function (x) { return x.rot && x.b.style.display !== 'none'; });
  }
  function onlineDom() { return Array.prototype.map.call(document.querySelectorAll('#topbar .online-strip .online-face'), function (f) { return f.outerHTML; }); }
  function desenhar() {
    var p = $('vg-painel'); if (!p || !D.eu) return;
    ouvirJur();
    var r = resumoAgenda(), a = D.agenda || {}, e = D.emails || {}, nf = function (v) { return v == null ? '–' : String(v); };
    var temAba = function (re) { return Array.prototype.some.call(document.querySelectorAll('#tabstrip-list .tab-btn span'), function (s) { return re.test(norm(s.textContent)); }); };
    var temAgenda = temAba(/agenda|controle juridico|f&b-jur/), h = '';
    var cel = window.FBCelular && window.FBCelular.ativo();   // no celular o Início é o do app (assets/celular)
    if (cel) {
      h = window.FBCelular.inicio({ D: D, hoje: dia(new Date()), agora: agoraMin(), min: horaMin, saudacao: saudacao(), prioridades: function () {   // no celular: só o que falta fazer; 'pink' é o nome que ele usa para prazo
        return prioridades(r).filter(function (x) { return !x.feita; }).map(function (x) { return Object.assign({}, x, { chip: [x.chip[0], x.chip[1] === 'prazo' ? 'pink' : x.chip[1]] }); }); } });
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
    h += '<div class="pt-linha2">' + (fv.length ? '<div class="pt-favs" role="list" aria-label="Seus favoritos">' + fv.map(function (x) { return '<button type="button" role="listitem" class="pt-fav" data-pt-fav="' + x.i + '">' + L('star') + '<span>' + esc(x.rot) + '</span></button>'; }).join('') + '</div>' : '') + '<!--favs--></div>';
    // 3) quatro números com anel (clicáveis quando a pessoa tem a ferramenta)
    if (AVISO_MIGRACAO) h = h.replace(/<!--favs-->/, '<div class="pt-desat" role="note">' + TRI + '<span>' + AVISO_MIGRACAO + '</span></div>');
    var jur = D.jur, feitas = jur ? jur.filter(function (x) { return x.feita; }).length : 0, vencT = (D.tarefasLista || []).filter(function (x) { return x.dataVencimento && String(x.dataVencimento) <= hojeISO(); }).length;
    var total7 = r ? r.sete + r.hoje : 0;
    var met = [
      { rot: 'Prazos fatais', v: nf(fatal7), fr: total7 ? fatal7 / total7 : 0, dica: r ? fatal7 + ' de ' + total7 + ' atividades dos próximos 7 dias' : '', sub: r ? 'nos próximos 7 dias' : (a.semAcesso ? 'agenda sem acesso' : a.vazio ? 'agenda não importada' : 'carregando…'), ic: 'clock', cor: 'prazo', badge: fatalHoje ? fatalHoje + ' hoje' : '', tri: 1, abrir: temAgenda ? 'agenda|controle juridico|f&b-jur' : '' },
      jur ? { rot: 'Feitas hoje', v: feitas + ' de ' + jur.length, fr: jur.length ? feitas / jur.length : 0, dica: 'suas atividades de hoje no F&B-Jur', sub: 'suas atividades', ic: 'calendar-days', cor: 'comp', tri: 1, abrir: 'agenda|controle juridico|f&b-jur' }
        : { rot: 'Atividades hoje', v: nf(r ? r.hoje : null), fr: total7 ? r.hoje / total7 : 0, dica: r ? r.hoje + ' de ' + total7 + ' atividades dos próximos 7 dias' : '', sub: r ? (a.hoje ? 'pela agenda do Astrea' : 'base de ' + (a.id ? a.id.split('-').reverse().join('/') : '–')) : 'carregando…', ic: 'calendar-days', cor: 'comp', tri: 1, abrir: temAgenda ? 'agenda|controle juridico|f&b-jur' : '' },
      { rot: 'E-mails', v: e.semAcesso ? '–' : nf(e.pend), fr: e.total ? e.pend / e.total : 0, dica: e.total ? e.pend + ' de ' + e.total + ' e-mails sem resposta' : '', sub: e.semAcesso ? 'conferência não liberada' : e.pend == null ? 'carregando…' : 'sem resposta', ic: 'mail', cor: 'warn', abrir: temAba(/e-?mail/) ? 'conferencia' : '' },
      { rot: 'Tarefas com você', v: nf(D.tarefas), fr: D.tarefas ? vencT / D.tarefas : 0, dica: D.tarefas ? vencT + ' de ' + D.tarefas + ' para hoje ou atrasadas' : '', sub: D.tarefas == null ? 'carregando…' : 'para fazer', ic: 'list-checks', cor: 'tarefa', tri: 1, abrir: temAba(/anota/) ? 'anota' : '' }
    ];
    h += '<div class="pt-kpis">' + met.map(function (m) {
      return '<button type="button" class="pt-kpi pt-c-' + m.cor + '"' + (m.abrir ? ' data-vg-abrir="' + esc(m.abrir) + '"' : ' disabled') + ' aria-label="' + esc(m.rot + ': ' + m.v) + '" title="' + esc(m.dica || '') + '">' + anel(m.fr, m.ic)
        + '<span class="pt-kpi-t"><span class="pt-kpi-v">' + esc(m.v) + '</span><span class="pt-kpi-r">' + esc(m.rot) + '</span><span class="pt-kpi-d">' + esc(m.sub) + (m.badge ? ' · <b>' + esc(m.badge) + '</b>' : '') + '</span></span>' + (m.tri ? tri() : '') + '</button>';
    }).join('') + '</div>';
    // 4) Seu dia | Próximos dias | Comunicados
    var pri = prioridades(), tl = '';
    pri.slice(0, D.diaTodo ? 200 : 6).forEach(function (x) {
      var m = x.id && D.jurMsg[x.id] || {}, marca = x.id
        ? '<button type="button" class="pt-ck" role="checkbox" aria-checked="' + x.feita + '" data-vg-ck="' + esc(x.id) + '"' + (m.salvando ? ' disabled' : '') + ' aria-label="' + esc((x.feita ? 'Reabrir: ' : 'Concluir: ') + x.tit) + '" title="' + (x.feita ? 'Reabrir' : 'Concluir no F&amp;B-Jur') + '">' + IC.ok + '</button>'
        : '<span class="pt-ck-ic">' + L(x.ic) + '</span>';
      tl += '<div class="pt-ev pt-c-' + x.chip[1] + (x.feita ? ' feita' : '') + '">' + marca + (x.hora ? '<span class="pt-ev-h">' + esc(x.hora) + '</span>' : '')
        + '<button type="button" class="pt-ev-c" ' + (x.id ? 'data-vg-at="' + esc(x.id) + '"' : 'data-vg-abrir="' + esc(x.abrir) + '"') + '><b>' + esc(x.tit) + '</b>' + (x.meta ? '<small>' + esc(x.meta) + '</small>' : '') + '</button>'
        + (m.desfazer ? '<button type="button" class="pt-link" data-vg-ck="' + esc(x.id) + '">Desfazer</button>' : '<span class="pt-chip pt-c-' + x.chip[1] + '">' + esc(x.chip[0]) + '</span>')
        + (m.pergunta ? '<div class="pt-perg" role="alert"><span>' + esc(m.pergunta) + '</span><button type="button" class="pt-b v" data-vg-sim="' + esc(x.id) + '">Sim, concluir</button><button type="button" class="pt-b" data-vg-nao="' + esc(x.id) + '">Não</button></div>' : '')
        + (m.erro ? '<div class="pt-perg" role="alert"><span>' + esc(m.erro) + '</span></div>' : '') + '</div>';
    });
    if (!pri.length) tl = '<div class="pt-vazio">' + L('circle-check') + '<div><b>Nada pendente para hoje</b>Tarefas recebidas e atividades de hoje aparecem aqui.</div></div>';
    else if (pri.length > 6) tl += '<button type="button" class="pt-link pt-mais" data-vg-dia="1">' + (D.diaTodo ? 'Mostrar menos' : 'Ver mais ' + (pri.length - 6)) + '</button>';
    h += '<div class="pt-grade"><section class="pt-card"><div class="pt-card-cab"><h2>Seu dia</h2>' + tri() + (temAgenda ? '<button type="button" class="pt-link" data-vg-abrir="agenda|controle juridico|f&amp;b-jur">Ver agenda</button>' : '') + '</div><div class="pt-linha-tempo">' + tl + '</div></section>';
    var barras = '';
    if (r) {
      var mx = Math.max(4, Math.max.apply(null, r.porDia.slice(0, D.janela))), nomes = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'], hojeD = new Date();
      barras = '<div class="pt-barras' + (D.janela > 7 ? ' muitas' : '') + '" role="img" aria-label="Atividades por dia nos próximos ' + D.janela + ' dias">' + r.porDia.slice(0, D.janela).map(function (v, i) {
        var dd = new Date(hojeD.getFullYear(), hojeD.getMonth(), hojeD.getDate() + i), n = r.internoDia[i], f = r.fatalDia[i];
        return '<div class="pt-bar' + (i === 0 ? ' hoje' : '') + (n ? ' interno' : '') + '" title="' + esc(dd.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ': ' + plural(v, 'atividade', 'atividades') + (n ? ' · ' + plural(n, 'prazo interno', 'prazos internos') : '') + (f ? ' · ' + plural(f, 'prazo fatal', 'prazos fatais') : '')) + '">'
          + '<div class="pt-bar-col"><b>' + (v || '') + '</b><i style="height:' + Math.round(v / mx * 82) + '%"></i></div><small>' + (i === 0 ? 'hoje' : D.janela > 7 ? String(dd.getDate()) : nomes[dd.getDay()]) + '</small></div>';
      }).join('') + '</div><p class="pt-legenda">Em vermelho, dia com <b>prazo interno</b>.</p>';
    } else barras = '<div class="pt-vazio">' + (a.semAcesso ? 'Sem acesso à agenda do Astrea.' : a.vazio ? 'A agenda do Astrea ainda não foi importada.' : 'Carregando…') + '</div>';
    h += '<section class="pt-card"><div class="pt-card-cab"><h2>Próximos dias</h2>' + tri() + '<div class="pt-chips" role="group" aria-label="Período">' + [7, 15].map(function (n) { return '<button type="button" class="pt-chip-bt' + (D.janela === n ? ' on' : '') + '" aria-pressed="' + (D.janela === n) + '" data-vg-janela="' + n + '">' + n + ' dias</button>'; }).join('') + '</div></div>' + barras + '</section>';
    var coms = (D.comunicados || []).slice(0, 4);
    h += '<section class="pt-card"><div class="pt-card-cab"><h2>Comunicados</h2><button type="button" class="pt-link" data-vg-abrir="__comunicados">Ver todos</button></div>'
      + (coms.length ? '<div class="pt-lista">' + coms.map(function (c) { return '<button type="button" class="pt-li" data-vg-com="' + esc(c.id) + '"><span class="pt-li-ic">' + L('megaphone') + '</span><span class="pt-li-t"><b>' + esc(c.titulo) + '</b><small>' + esc(quandoDia(c.data)) + '</small></span></button>'; }).join('') + '</div>'
        : '<div class="pt-vazio">Nenhum comunicado ainda.</div>') + '</section></div>';
    h += quadroRadar();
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
    var t = ev.target.closest('[data-vg-janela],[data-vg-abrir],[data-vg-ck],[data-vg-sim],[data-vg-nao],[data-vg-at],[data-vg-dia],[data-vg-com]'); if (!t) return;
    if (t.dataset.vgCk) marcarJur(t.dataset.vgCk);
    else if (t.dataset.vgSim) mudarJur(t.dataset.vgSim, true);
    else if (t.dataset.vgNao) { D.jurMsg[t.dataset.vgNao] = null; desenhar(); }
    else if (t.dataset.vgAt) window.postMessage({ fbAbrirAgenda: t.dataset.vgAt }, location.origin);
    else if (t.dataset.vgDia) { D.diaTodo = !D.diaTodo; desenhar(); }
    else if (t.dataset.vgCom) { if (window.__fbComunicado) window.__fbComunicado(t.dataset.vgCom); }
    else if (t.dataset.vgJanela) { D.janela = +t.dataset.vgJanela; desenhar(); }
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
