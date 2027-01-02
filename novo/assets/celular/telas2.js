/* APP NO CELULAR — telas do desenho aprovado (parte 2): Menu, Validações, E-mails, Assistente, Perfil, Condomínios,
   Sessões, Arquivos e Códigos. Mesmo princípio de telas.js: os dados e os botões são os da ferramenta; aqui muda a arrumação. */
(function () {
  'use strict';
  if (!window.FBTelas) return;
  var T = FBTelas.T, U = FBTelas.util, ic = U.ic, esc = U.esc, limpo = U.limpo, todos = U.todos, tem = U.tem, tocar = U.tocar, cel = U.cel;
  var $ = function (i) { return document.getElementById(i); };
  var norm = function (s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); };
  var chip = function (c, t) { return '<span class="mfb-chip ' + c + '">' + esc(t) + '</span>'; };
  var no = function (d, h) { var x = d.createElement('div'); x.innerHTML = h; return x.firstElementChild; };
  var txt = function (e) { return e ? limpo(e.textContent) : ''; };
  var mudou = function (d, e, v) { e.value = v; e.dispatchEvent(new d.defaultView.Event('change', { bubbles: true })); };
  var escreve = function (d, e, v) { e.value = v; e.dispatchEvent(new d.defaultView.Event('input', { bubbles: true })); };
  var deSelect = function (d, sel, titulo) { cel().folha(titulo, todos(sel, 'option').filter(function (o) { return !o.disabled; }).map(function (o) { return { icone: o.selected ? 'circle-check' : 'chevron-right', on: o.selected, rot: limpo(o.textContent), fn: function () { mudou(d, sel, o.value); } }; })); };
  var li = function (icone, rot, sub, cls) { return '<button type="button" class="mfb-li ' + (cls || '') + '"><span class="mfb-ico">' + ic(icone) + '</span><span class="tx"><b>' + esc(rot) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><span class="st">' + ic('chevron-right') + '</span></button>'; };

  // ================================================================ Validações
  T.validacoes = {
    topo: function (d) {
      var ac = [U.lupa(d, '#busca', 'Pesquisar validação')]; if (tem(d.getElementById('b-nova'))) ac.push({ icone: 'plus', rot: 'Nova validação', fn: function () { tocar(d, '#b-nova'); } });
      var adm = function () { return U.itensDe(d, '#b-perm,#b-aba', 'settings-2').concat([{ icone: 'triangle-alert', rot: d.getElementById('f-urg').checked ? 'Mostrar todas' : 'Só as urgentes', fn: function () { tocar(d, '#f-urg'); } }]); };
      ac.push(U.maisOpcoes(adm)); return { titulo: 'Validações', acoes: ac };
    },
    arrumar: function (d) {
      var c = todos(d, '#cards .card'); if (c.length) U.pilulas(d, 'mfb-pil', d.getElementById('cards'), c.map(function (b) { var k = b.dataset.f; return { rot: txt(b.querySelector('span')), n: k === 'vez' ? +txt(b.querySelector('b')) : 0, on: b.classList.contains('on'), fn: function () { d.querySelector('#cards [data-f="' + k + '"]').click(); } }; }));
      var V = { vez: ['prazo', 'Sua resposta'], analisar: ['tar', 'Solução recebida'], agu: ['warn', 'Aguardando'], ok: ['ok', 'Concluída'] };
      todos(d, '#lista .val:not([data-feito])').forEach(function (v) {
        v.dataset.feito = 1; var t = v.querySelector('.topo-val'), k = Object.keys(V).filter(function (x) { return v.classList.contains(x); })[0] || 'agu', q = /^(.*?) → (.*?) ·/.exec(txt2(v.querySelector('.lado .quando:last-child'))) || [], aberta = t.getAttribute('aria-expanded') === 'true';
        var pz = todos(v, '.quando').map(txt).filter(function (x) { return /^Prazo fatal/.test(x); })[0], cli = (txt2(v.querySelector('.proc')).split(' · ')[1] || '').trim();
        t.insertBefore(no(d, '<div class="mfb-cab"><div class="cab"><b>' + esc(txt(v.querySelector('.pergunta'))) + '</b>' + (v.querySelector('.urg') ? chip('prazo', 'Urgente') : '') + chip(V[k][0], V[k][1]) + '</div><small>' + esc([cli, k === 'ok' ? '' : k === 'vez' ? (q[1] ? 'de ' + q[1] : '') : q[2] ? 'com ' + q[2] : ''].filter(Boolean).join(' · ')) + '</small>' + (pz ? '<small class="verm">' + esc(pz) + '</small>' : '') + '</div>'), t.firstChild);
        if (!aberta && (k === 'vez' || k === 'analisar')) { var b = no(d, '<button type="button" class="mfb-bt pri">' + ic('message-square-text') + (k === 'vez' ? 'Responder' : 'Ver a solução') + '</button>'); b.onclick = function () { t.click(); setTimeout(function () { var r = d.querySelector('[data-resp="' + v.dataset.id + '"]'); if (r) { r.scrollIntoView({ block: 'center' }); r.focus({ preventScroll: true }); } }, 350); }; v.appendChild(b); }
      });
    }
  };
  function txt2(e) { return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; }

  // ================================================================ Conferência de e-mails
  T['conferencia-emails'] = {
    topo: function (d) {
      var m = /\((há[^)]*|agora[^)]*)\)/.exec(txt2(d.getElementById('sub'))), ac = [], conf = d.getElementById('painel-conf'), on = d.querySelector('#abas .ativa');
      var naConf = !on || on.dataset.aba === 'conf'; if (naConf && conf) ac.push(U.lupa(d, '#busca', 'Pesquisar e-mail'));
      if (naConf) ac.push(U.maisOpcoes(function () { var l = todos(d, '#filtros .chip').map(function (b) { return { icone: b.classList.contains('on') ? 'circle-check' : 'inbox', on: b.classList.contains('on'), rot: txt(b), fn: function () { b.click(); } }; }), s = d.getElementById('filtro-resp'); if (s) l.push({ icone: 'user-round', rot: 'Responsável', sub: txt(s.options[s.selectedIndex]), fn: function () { deSelect(d, s, 'Responsável'); } }); var lo = d.querySelector('#lote-abrir,#lote-fechar'); l.push({ icone: 'circle-help', rot: d.documentElement.classList.contains('mfb-ajuda') ? 'Esconder a explicação' : 'Como funciona a conferência', fn: function () { if (d.documentElement.classList.toggle('mfb-ajuda')) d.getElementById('rodape').scrollIntoView({ behavior: 'smooth', block: 'center' }); } }); if (lo) l.push({ icone: 'list-checks', rot: lo.id === 'lote-abrir' ? 'Ações em lote' : 'Sair das ações em lote', fn: function () { lo.click(); } }); return l; }));
      return { titulo: 'Conferência de e-mails', sub: m ? 'Última rodada ' + m[1] : '', acoes: ac };
    },
    arrumar: function (d) {
      var abas = todos(d, '#abas button').filter(tem), cs = todos(d, '#cards .card'), on = d.querySelector('#abas .ativa'), conf = !on || on.dataset.aba === 'conf'; if (!cs.length && !abas.length) return;
      var C = function (st, rot, n) { var e = d.querySelector('#cards [data-st="' + st + '"]'); return e ? { rot: rot, n: n ? +txt(e.querySelector('b')) : 0, on: conf && e.classList.contains('on'), fn: function () { if (!conf) tocar(d, '#abas [data-aba=conf]'); var x = d.querySelector('#cards [data-st="' + st + '"]'); if (x && !x.classList.contains('on')) x.click(); } } : null; };
      var l = [C('abertos', 'Sem resposta', 1)].concat(abas.filter(function (b) { return b.dataset.aba !== 'conf'; }).map(function (b) { return { rot: txt(b), on: b.classList.contains('ativa'), fn: function () { b.click(); } }; }), [C('atrasados', 'Há mais de 24 h', 1), C('respondidos', 'Respondidos'), C('ignorados', 'Ignorados')]).filter(Boolean);
      var m = d.querySelector('main'); U.pilulas(d, 'mfb-pil', m, l, true);
      todos(d, '#lista .mail:not([data-feito])').forEach(function (v) {
        v.dataset.feito = 1; var st = txt(v.querySelector('.st')), de = (v.querySelector('.de') || {}).innerText || '', nome = limpo(de.split(/\s*<|\s+· recebido/)[0]), h = /há (\d+) d/.exec(st), sel = v.querySelector('select[data-resp]'), cx = txt(v.querySelector('.caixa'));
        var aberto = !v.classList.contains('respondido') && !v.classList.contains('manual') && !v.classList.contains('ignorado'), com = sel && sel.selectedIndex >= 0 ? txt(sel.options[sel.selectedIndex]) : '';
        var c = !aberto ? chip(v.classList.contains('ignorado') ? '' : 'ok', v.classList.contains('ignorado') ? 'Ignorado' : 'Respondido') : h ? chip(+h[1] > 1 ? 'prazo' : 'warn', 'há ' + h[1] + (h[1] === '1' ? ' dia' : ' dias')) : chip(v.classList.contains('atrasado') ? 'warn' : '', /há \d+ h/.test(st) ? /há \d+ h/.exec(st)[0] : 'hoje');
        var cab = no(d, '<div class="mfb-cab"><div class="cab"><b>' + esc(nome) + '</b>' + c + '<button type="button" class="mfb-pts" aria-label="Mais opções">' + ic('ellipsis-vertical') + '</button></div><small class="as">' + esc(txt(v.querySelector('.assunto'))) + '</small><small>' + esc(['Caixa ' + cx, com ? 'com ' + com : ''].filter(Boolean).join(' · ')) + '</small></div>'), ck = v.querySelector('.sel');
        if (ck) cab.firstElementChild.insertBefore(ck, cab.firstElementChild.firstChild);
        cab.onclick = function (ev) { if (!ev.target.closest('.mfb-pts,.sel')) v.classList.toggle('aberta'); };
        cab.querySelector('.mfb-pts').onclick = function () { cel().folha(nome, todos(v, '.bts .bt').filter(function (b) { return !b.dataset.ok && !b.dataset.env; }).map(function (b) { return { icone: b.tagName === 'A' ? 'external-link' : b.dataset.ign ? 'x' : 'chevron-right', rot: txt(b), fn: function () { b.click(); } }; })); };
        v.insertBefore(cab, v.firstChild);
        var ok = v.querySelector('[data-ok]'), env = v.querySelector('[data-env]');
        if (ok) { var du = no(d, '<div class="mfb-dupla"><button type="button" class="mfb-bt">' + ic('check') + 'Respondido</button>' + (env || sel ? '<button type="button" class="mfb-bt">' + ic('user-round') + 'Enviar para</button>' : '') + '</div>'); du.children[0].onclick = function () { ok.click(); }; if (du.children[1]) du.children[1].onclick = function () { if (env) env.click(); else deSelect(d, sel, 'Enviar para'); }; v.appendChild(du); }
      });
    }
  };

  // ================================================================ Assistente
  var SUG = [['file-search', 'Resumir um documento', 'Resuma o texto abaixo em linguagem simples, com os pontos principais:\n\n'], ['mail', 'Escrever um e-mail ao cliente', 'Escreva um e-mail curto e cordial ao cliente sobre: '], ['scale', 'Explicar uma decisão', 'Explique em linguagem simples, para o cliente, a decisão abaixo:\n\n']];
  T['assistente-ia'] = {
    topo: function (d) { return { titulo: 'Assistente IA', sub: 'Dados do cliente protegidos', cheia: 1, acoes: [{ icone: 'square-pen', rot: 'Nova conversa', fn: function () { tocar(d, '#btn-nova'); } }] }; },
    arrumar: function (d) {
      var i = d.getElementById('composer-input'), v = d.getElementById('msg-empty'); if (!i || !tem(d.getElementById('shell'))) return;
      if (i.placeholder !== 'Escrever') i.placeholder = 'Escrever';
      if (window.__mfbAssistente) { var t = window.__mfbAssistente; window.__mfbAssistente = ''; escreve(d, i, t); i.focus(); }
      if (v && d.contains(v) && !v.querySelector('.mfb-sug')) { var s = no(d, '<div class="mfb-sug"><span>Sugestões</span>' + SUG.map(function (x) { return '<button type="button" class="mfb-li solta">' + ic(x[0]) + '<span class="tx"><b>' + x[1] + '</b></span></button>'; }).join('') + '</div>'); todos(s, 'button').forEach(function (b, n) { b.onclick = function () { escreve(d, i, SUG[n][2]); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }; }); v.appendChild(s); }
      todos(d, '.msg-row.other:not([data-feito]):not(.err)').forEach(function (r) {
        var b = r.querySelector('.msg-bubble'); if (!b || b.querySelector('.typing-dots')) return; r.dataset.feito = 1;
        var a = r.querySelector('.msg-author'); if (a) a.innerHTML = ic('sparkles') + 'Assistente';
        var du = no(d, '<div class="mfb-dupla"><button type="button" class="mfb-bt">' + ic('copy') + 'Copiar</button>' + (cel().aba('chat') ? '<button type="button" class="mfb-bt">' + ic('messages-square') + 'Enviar no chat</button>' : '') + '</div>'), k = du.children[0];
        k.onclick = function () { navigator.clipboard.writeText(b.textContent).then(function () { k.innerHTML = ic('check') + 'Copiado'; setTimeout(function () { k.innerHTML = ic('copy') + 'Copiar'; }, 1600); }, function () {}); };
        if (du.children[1]) du.children[1].onclick = function () { window.__mfbChat = b.textContent; cel().abrir('chat'); };
        r.appendChild(du);
      });
    }
  };
  // texto vindo do Assistente: a pessoa escolhe a conversa e ele já está no campo, para conferir e enviar
  var chat = T.chat, chatTopo = chat.topo, chatArr = chat.arrumar;
  chat.topo = function (d) { var t = chatTopo(d); if (window.__mfbChat && !t.cheia) { t.sub = 'Escolha a conversa para enviar o texto'; t.bem = 1; } return t; };
  chat.arrumar = function (d, w) { chatArr(d, w); var i = d.getElementById('composer-input'); if (window.__mfbChat && i && d.getElementById('shell').classList.contains('thread-open') && d.getElementById('thread-active').style.display !== 'none' && !i.disabled) { var t = window.__mfbChat; window.__mfbChat = ''; escreve(d, i, (i.value ? i.value + '\n' : '') + t); } };

  // ================================================================ Perfil
  T.perfil = {
    topo: function (d) { var ed = d.documentElement.classList.contains('mfb-edita'); return { titulo: ed ? 'Editar perfil' : 'Meu perfil', voltar: ed ? function () { d.documentElement.classList.remove('mfb-edita'); cel().marcar(); } : null, acoes: [] }; },
    arrumar: function (d) {
      var app = d.getElementById('app'); if (!app || app.style.display === 'none') return;
      var x = d.getElementById('mfb-perfil'); if (!x) { x = d.createElement('div'); x.id = 'mfb-perfil'; app.parentNode.insertBefore(x, app); d._perfil = function () { x._h = ''; T.perfil.arrumar(d); }; }
      var p = (window.__fbPortal && window.__fbPortal.perfil()) || {}, nome = ((d.getElementById('nome-input').value || '') + ' ' + (d.getElementById('sobrenome-input').value || '')).trim() || p.displayName || 'Seu perfil', f = d.getElementById('photo-preview').firstElementChild || d.getElementById('photo-preview'), bg = f.src ? 'url("' + f.src + '")' : f.style.backgroundImage;
      var CARGO = { advogado: 'Advocacia', estagiario: 'Estágio', assistente: 'Assistente' }, cargo = p.cargo || p.funcao || CARGO[p.tipoColaborador] || (p.role === 'admin' ? 'Administração' : p.role === 'gestor' ? 'Gestão' : /cliente|sindico|conselheiro/.test(p.role || '') ? 'Cliente' : 'Equipe');
      var falta = todos(d, '#nome-input,#sobrenome-input,#birthdate-input,#cpf-input,#rg-input,#telefone-input,#endereco-input').some(function (e) { return !e.value; });
      var mm = todos(document, '#mobile-mais .mm-itens > button'), acha = function (re) { return mm.filter(function (b) { return re.test(norm(b.textContent)); })[0]; }, av = acha(/notificac|numero de mensagens|no de mensagens/), claro = document.documentElement.getAttribute('data-theme') === 'light', avOn = av && /ativas/.test(av.textContent);
      var ICN = [[/tema/, 'moon'], [/atualizar/, 'refresh-cw'], [/sistemas/, 'shield-check'], [/holerite/, 'receipt-text'], [/logomarca/, 'image'], [/sugest/, 'lightbulb'], [/anivers/, 'cake'], [/organograma/, 'network']];
      var outros = mm.filter(function (b) { return b !== av && !/^tema|perfil/.test(norm(b.textContent)); });
      var lin = function (i, icone, rot, sub, lig) { return '<button type="button" class="mfb-li" data-p="' + i + '"' + (lig == null ? '' : ' role="switch" aria-checked="' + !!lig + '"') + '><span class="mfb-ico">' + ic(icone) + '</span><span class="tx"><b>' + esc(rot) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (lig == null ? '<span class="st">' + ic('chevron-right') + '</span>' : '<i class="mfb-chave2"></i>') + '</button>'; };
      var h = '<section class="mfb-cartao mfb-eu">' + U.avatar(nome, bg) + '<span class="tx"><b>' + esc(nome) + '</b><small>' + esc(cargo) + '</small><em>Online agora</em></span><button type="button" class="mfb-ico" data-p="ed" aria-label="Editar perfil">' + ic('square-pen') + '</button></section>'
        + (falta ? '<section class="mfb-grp">' + lin('ed', 'circle-alert', 'Complete o seu cadastro', 'Faltam dados obrigatórios') + '</section>' : '')
        + '<section class="mfb-grp"><header><h2>Neste celular</h2></header>' + (av ? lin('av', 'bell', 'Avisos do Chat', avOn ? 'Com o portal fechado' : limpo(av.textContent), avOn) : '') + lin('te', 'moon', 'Tema escuro', '', !claro) + '</section>'
        + (outros.length ? '<section class="mfb-grp"><header><h2>Para você</h2></header>' + outros.map(function (b, i) { var t = limpo(b.textContent), k = ICN.filter(function (y) { return y[0].test(norm(t)); })[0]; return lin(i, k ? k[1] : 'folder', t); }).join('') + '</section>' : '') + '<button type="button" class="mfb-bt" data-p="sair">' + ic('log-out') + 'Sair do portal</button>';
      if (x._h === h) return; x._h = h; x.innerHTML = h;
      var repete = function () { setTimeout(d._perfil, 60); setTimeout(d._perfil, 900); setTimeout(d._perfil, 3500); };
      todos(x, '[data-p]').forEach(function (b) { b.onclick = function () { var k = b.dataset.p; if (k === 'ed') { d.documentElement.classList.add('mfb-edita'); d.defaultView.scrollTo(0, 0); cel().marcar(); } else if (k === 'av') { av.click(); repete(); } else if (k === 'te') { acha(/^tema/).click(); repete(); } else if (k === 'sair') $('mobile-logout-btn').click(); else outros[+k].click(); }; });
    }
  };

  // ================================================================ Condomínios
  T.condominios = {
    topo: function (d, w) {
      var s = w.state, det = s.section === 'condominios' && s.condoIdx !== null; if (/cliente|sindico|conselheiro/.test(((window.__fbPortal.perfil() || {}).role) || '')) return null;
      if (det) return { titulo: txt(d.querySelector('#main h1')) || 'Condomínio', sub: txt2(d.querySelector('#main .lead')).replace(/^Síndico\(a\): ?$/, ''), voltar: function () { w.closeCondo(); } };
      if (raizCond(s)) return { titulo: 'Condomínios', acoes: [U.maisOpcoes(function () { var l = U.itensDe(d, '.cc-acoes .btn', 'settings-2'); l.push({ icone: 'calculator', rot: 'Calculadoras', fn: function () { w.setCondoView('calc'); } }); if (w.fbNav.disponivel('relatorios')) l.push({ icone: 'chart-pie', rot: 'Relatórios Condominiais', fn: function () { w.fbNav.abrir('relatorios'); } }); return l; })] };
      var g = { notificacao: 'Notificações', procedimentos: 'Procedimentos do setor', relatorios: 'Relatórios Condominiais' }[s.grupo], b = d.querySelector('#tabs-nav button.active'); return { titulo: g || txt(b) || 'Condomínios', voltar: function () { if (w.fbNav.disponivel('consultar')) w.fbNav.abrir('consultar'); else cel().ir('#inicio'); } };
    },
    arrumar: function (d, w) {
      var s = w.state, m = d.getElementById('main'), cli = /cliente|sindico|conselheiro/.test(((window.__fbPortal.perfil() || {}).role) || ''); d.documentElement.classList.toggle('mfb-hub', !cli && raizCond(s)); if (cli) return;
      if (s.section === 'inicio' && !s.grupo && w.fbNav.disponivel('consultar') === true) { w.fbNav.abrir('consultar'); return; }
      var bs = todos(d, '#tabs-nav button:not(.voltar-inicio)'), pil = d.getElementById('mfb-pil');
      if (!raizCond(s) && s.condoIdx === null && bs.length > 1 && s.grupo && s.section !== 'condominios') U.pilulas(d, 'mfb-pil', m, bs.map(function (b) { return { rot: txt(b), on: b.classList.contains('active'), fn: function () { var k = b.dataset.fbItem; w.fbNav.abrir(k); } }; })); else if (pil) pil.remove();
      var st = s.condoIdx !== null ? todos(m, '.subtabs [data-subtab]') : []; if (st.length) U.pilulas(d, 'mfb-pil-s', m, st.map(function (b) { return { rot: txt(b), on: b.classList.contains('active'), fn: function () { d.querySelector('.subtabs [data-subtab="' + b.dataset.subtab + '"]').click(); } }; })); else if (d.getElementById('mfb-pil-s')) d.getElementById('mfb-pil-s').remove(); d.documentElement.classList.toggle('mfb-ficha', st.length > 0);
      if (!raizCond(s) || m.querySelector('.mfb-hub')) return;
      var L = w.CONDOMINIOS || [], ok = function (k) { return w.fbNav.disponivel(k) === true; };
      var bl = [['', 'building-2', 'Condomínios atendidos', 'tar', 1], ['notificacao', 'file-warning', 'Gerar notificação', 'warn', ok('notificacao')], ['sessoes', 'gavel', 'Sessões de julgamento', 'aud', ok('sessoes')], ['procedimentos', 'workflow', 'Procedimentos do setor', 'comp', ok('procedimentos')]].filter(function (x) { return x[4]; });
      var h = no(d, '<div class="mfb-hub"><div class="mfb-blocos">' + bl.map(function (x) { return '<button type="button" data-h="' + x[0] + '"><span class="mfb-ico ' + x[3] + '">' + ic(x[1]) + '</span><b>' + x[2] + '</b></button>'; }).join('') + '</div><div class="mfb-procura solta"><input class="mfb-campo" placeholder="Pesquisar condomínio" aria-label="Pesquisar condomínio"></div><section class="mfb-grp"><header><h2>Condomínios atendidos</h2><small>' + (L.length || '') + '</small></header>' + (L.map(function (c, i) { return '<button type="button" class="mfb-li" data-i="' + i + '">' + U.avatar(w.nomeCondo ? w.nomeCondo(c) : c.nome) + '<span class="tx"><b>' + esc(w.nomeCondo ? w.nomeCondo(c) : c.nome) + '</b><small>Ficha, convenção e notificações</small></span><span class="st">' + ic('chevron-right') + '</span></button>'; }).join('') || '<p class="mfb-vazio">Carregando os condomínios…</p>') + '</section></div>');
      var q = h.querySelector('input'); q.value = d._qc || ''; var filtra = function () { d._qc = q.value; var t = norm(q.value); todos(h, '[data-i]').forEach(function (b) { b.hidden = t && norm(b.textContent).indexOf(t) < 0; }); }; q.oninput = filtra; filtra();
      todos(h, '[data-i]').forEach(function (b) { b.onclick = function () { w.openCondo(+b.dataset.i); }; });
      todos(h, '[data-h]').forEach(function (b) { b.onclick = function () { if (b.dataset.h) w.fbNav.abrir(b.dataset.h); else h.querySelector('.mfb-grp').scrollIntoView({ behavior: 'smooth' }); }; });
      m.insertBefore(h, m.firstChild);
    }
  };
  function raizCond(s) { return s.section === 'condominios' && s.condoIdx === null && s.condoView !== 'calc'; }

  // ================================================================ Sessões de julgamento
  T['sessoes-julgamento'] = {
    topo: function (d) {
      var v = d.querySelector('#app .voltar'), t = { titulo: 'Sessões de julgamento', sub: 'Recursos de multa', acoes: [] }, n = d.getElementById('nova-ocorrencia');
      if (v) { var h = txt(d.querySelector('#app h2')); return { titulo: h.replace(/^Ocorrência #\d+ — /, '') || 'Sessões de julgamento', sub: txt2(d.querySelector('#app > .barra .muted')) || (/^Ocorrência (#\d+)/.exec(h) || [])[0] || '', voltar: function () { v.click(); }, acoes: todos(d, '#app > .barra .btn').length ? [U.maisOpcoes(function () { return todos(d, '#app > .barra .btn').map(function (b) { return { icone: 'chevron-right', rot: txt(b), fn: function () { b.click(); } }; }); })] : [] }; }
      if (n) t.acoes.push({ icone: 'plus', rot: 'Nova ocorrência', fn: function () { n.click(); } });
      t.acoes.push(U.maisOpcoes(function () { var p = U.lupa(d, '#ed-busca-oc', 'Pesquisar recurso'); return (d.getElementById('ed-busca-oc') ? [p] : []).concat(U.itensDe(d, '#app > .barra .btn:not(#nova-ocorrencia)', 'folder')); })); return t;
    },
    arrumar: function (d) {
      var f = todos(d, '[data-filtro-sessao]'), app = d.getElementById('app'), pil = d.getElementById('mfb-pil'), ps = todos(app, '.passos button'); if (ps.length) { U.pilulas(d, 'mfb-pil-p', app, ps.map(function (b) { return { rot: b.dataset.glRot || txt(b), on: b.classList.contains('on'), fn: function () { b.click(); } }; })); } else if (d.getElementById('mfb-pil-p')) d.getElementById('mfb-pil-p').remove();
      d.documentElement.classList.toggle('mfb-dentro', !!app.querySelector('.voltar')); if (!f.length) { if (pil) pil.remove(); return; }
      if (!f[0].classList.contains('on')) { f[0].click(); return; }
      var N = {}; f.forEach(function (b) { N[b.dataset.filtroSessao] = +txt(b.querySelector('.n')) || 0; }); var v = d._pil || 'julgar';
      var ch = todos(app, '.chips [data-condo]'); if (ch.length > 1 && !d.getElementById('mfb-condo')) { var atual = ch.filter(function (b) { return b.classList.contains('on'); })[0], tr = no(d, li('building-2', atual ? txt(atual) : 'Escolher o condomínio', 'Trocar de condomínio', 'solta')); tr.id = 'mfb-condo'; tr.onclick = function () { cel().folha('Condomínio', todos(d, '.chips [data-condo]').map(function (b) { var on = b.classList.contains('on'); return { icone: on ? 'circle-check' : 'building-2', on: on, rot: txt(b), fn: function () { b.click(); } }; })); }; d.querySelector('.filtros-sessao').parentNode.insertBefore(tr, d.querySelector('.filtros-sessao')); }
      U.pilulas(d, 'mfb-pil', d.querySelector('.filtros-sessao'), [['julgar', 'Para julgar', N.agendadas + N.aguardando], ['julgados', 'Julgados', 0], ['todos', 'Todos', 0]].map(function (x) { return { rot: x[1], n: x[2], on: v === x[0], fn: function () { d._pil = x[0]; T['sessoes-julgamento'].arrumar(d); } }; }));
      var algum = 0; todos(app, '.grupo-sessao').forEach(function (g) { var feita = /^Realizadas/i.test(txt(g)), some = v === 'julgar' ? feita : v === 'julgados' ? !feita : false; if (g.hidden !== some) { g.hidden = some; } var c = g.nextElementSibling; if (c && c.hidden !== some) c.hidden = some; if (!some) algum++; });
      var vz = app.querySelector('.mfb-vz'); if (!algum && !app.querySelector('.vazio')) { if (!vz) app.appendChild(no(d, '<p class="mfb-vazio mfb-vz">' + (v === 'julgados' ? 'Nenhum recurso julgado ainda.' : 'Nenhum recurso para julgar.') + '</p>')); } else if (vz) vz.remove();
      todos(app, '.card-oc:not([data-feito])').forEach(function (c) { c.dataset.feito = 1; var feita = /^Realizadas/i.test(txt((c.parentElement || {}).previousElementSibling)), tg = todos(c, '.tags .tag').map(txt), ras = tg.some(function (x) { return /rascunho/i.test(x); }); c.insertBefore(no(d, '<div class="mfb-cab"><div class="cab"><b>' + esc(txt(c.querySelector('h3'))) + '</b>' + (ras ? chip('', 'Rascunho') : '') + chip(feita ? 'ok' : 'warn', feita ? 'Julgado' : 'Para julgar') + '</div><small>' + esc(txt(c.querySelector('.muted.small:not(.topo *)')).replace(/^ · /, '')) + '</small><small>' + esc([txt(c.querySelector('.num')), txt(c.querySelector('.sess'))].filter(Boolean).join(' · ')) + '</small></div>'), c.firstChild); });
    }
  };

  // ================================================================ Arquivos
  T.arquivos = {
    topo: function (d) {
      var on = d.querySelector('.lado .item.ativo'), cam = todos(d, '#principal .caminho button'), pa = d.getElementById('painel');
      if (pa.classList.contains('aberto')) return null;
      var mais = U.maisOpcoes(function () { var F = d.querySelector('#principal .filtros'), f = d.documentElement.classList.contains('mfb-filtros'); return (F ? [{ icone: 'sliders-horizontal', on: f, rot: f ? 'Esconder ordem e filtros' : 'Ordem e filtros', fn: function () { d.documentElement.classList.toggle('mfb-filtros'); } }] : []).concat([{ icone: 'link', rot: 'Links públicos', fn: function () { tocar(d, '#b-links'); } }], U.itensDe(d, '#item-lixeira', 'trash-2'), d.getElementById('rodape-adm').style.display === 'none' ? [] : U.itensDe(d, '#rodape-adm .item', 'folder')); });
      if (on && on.dataset.v === 'recentes') return { titulo: 'Arquivos', acoes: [{ icone: 'plus', rot: 'Novo', fn: function () { var l = todos(d, '#lista-cli .cli').filter(function (b, i, t) { return t.findIndex(function (x) { return x.dataset.c === b.dataset.c; }) === i; }).slice(0, 6); cel().folha('Em qual pasta?', l.map(function (b) { return { icone: 'folder', rot: txt(b.querySelector('span')), fn: function () { b.click(); setTimeout(function () { tocar(d, '#b-novo'); }, 700); } }; }).concat([{ icone: 'search', rot: 'Procurar outra pasta', fn: function () { d.getElementById('busca-geral').focus(); } }])); } }, mais] };
      if (on && on.dataset.v === 'lixeira') return { titulo: 'Lixeira', voltar: function () { tocar(d, '.lado [data-v=recentes]'); } };
      var t = cam.length ? txt(cam[cam.length - 1]) : 'Arquivos', ant = cam[cam.length - 2];
      return { titulo: t, sub: cam.length > 2 ? txt(cam[1]) : '', voltar: function () { if (ant) ant.click(); else tocar(d, '.lado [data-v=recentes]'); }, acoes: (d.getElementById('b-novo').disabled ? [] : [{ icone: 'plus', rot: 'Novo', fn: function () { tocar(d, '#b-novo'); } }]).concat([mais]) };
    },
    arrumar: function (d) {
      var on = d.querySelector('.lado .item.ativo'), v = on ? on.dataset.v : 'pasta', r = d.documentElement; if (r.dataset.vista !== v) r.dataset.vista = v;
      var b = d.getElementById('busca-geral'); if (b.placeholder !== 'Pesquisar pasta ou arquivo') b.placeholder = 'Pesquisar pasta ou arquivo';
      var ab = todos(d, '.abas-cli button'); U.pilulas(d, 'mfb-pil', d.querySelector('.corpo'), ab.map(function (x) { return { rot: txt(x), on: x.classList.contains('ativo'), fn: function () { x.click(); } }; }));
      todos(d, '#lista-cli .cli:not([data-feito])').forEach(function (c) { c.dataset.feito = 1; c.classList.add('mfb-li'); c.insertBefore(no(d, '<i class="mfb-ico warn">' + ic('folder') + '</i>'), c.firstChild); c.appendChild(no(d, '<i class="st">' + ic('chevron-right') + '</i>')); });
      var pr = d.getElementById('principal'), g = pr.querySelector('.grade-arqs,.lista-arqs'); if (v === 'recentes' && g && !pr.querySelector('.mfb-tit')) { pr.insertBefore(no(d, '<h2 class="mfb-tit">Enviados há pouco</h2>'), pr.firstChild); var n = todos(g, '.arq').length; if (n > 3) { var m = no(d, '<button type="button" class="mfb-mais">' + (d._todosRec ? 'Mostrar menos' : 'Ver todos') + '</button>'); m.onclick = function () { d._todosRec = !d._todosRec; m.textContent = d._todosRec ? 'Mostrar menos' : 'Ver todos'; r.classList.toggle('mfb-todos', d._todosRec); }; pr.appendChild(m); } }
      r.classList.toggle('mfb-todos', !!d._todosRec);
      todos(d, '.arq .rod .tipo:not([data-feito])').forEach(function (t) { t.dataset.feito = 1; var rt = txt(t); t.setAttribute('title', rt); t.dataset.cor = /pdf/i.test(t.className + t.textContent) ? 'prazo' : /xls|csv|plan/i.test(t.className + t.textContent) ? 'ok' : /img|jpg|jpeg|png|foto|imag/i.test(t.className + t.textContent) ? 'comp' : 'tar'; t.innerHTML = ic(t.dataset.cor === 'comp' ? 'image' : 'file-text');
        var sm = t.parentNode.querySelector('b small'); if (sm && v === 'recentes') { var ps = txt(sm).split(' · '), dt = /(\d\d)\/(\d\d)\/(\d{4})/.exec(txt(sm)), h = new Date(), n = dt ? Math.round((new Date(h.getFullYear(), h.getMonth(), h.getDate()) - new Date(+dt[3], dt[2] - 1, +dt[1])) / 864e5) : -1; sm.title = txt(sm); sm.textContent = [ps[0].split(' › ')[0], n === 0 ? 'hoje' : n === 1 ? 'ontem' : dt ? dt[0] : ''].filter(Boolean).join(' · '); } });
    }
  };

  // ================================================================ Códigos de acesso
  T.codigos = {
    topo: function (d) {
      var ab = d.getElementById('aberto'), ac = []; if (ab && !ab.hidden) { if (tem(d.getElementById('novo'))) ac.push({ icone: 'plus', rot: 'Adicionar sistema', fn: function () { tocar(d, '#novo'); } }); ac.push({ icone: 'lock', rot: 'Bloquear agora', fn: function () { tocar(d, '#trancar'); } }); }
      return { titulo: 'Códigos de acesso', sub: 'Mudam a cada 30 segundos', acoes: ac };
    },
    arrumar: function (d, w) {
      var ab = todos(d, '#abas button').filter(tem), b = d.getElementById('busca'); if (b.placeholder !== 'Pesquisar sistema') b.placeholder = 'Pesquisar sistema';
      if (ab.length > 1 && tem(d.getElementById('abas'))) U.pilulas(d, 'mfb-pil', d.getElementById('abas'), ab.map(function (x) { return { rot: txt(x), on: x.getAttribute('aria-selected') === 'true' || x.classList.contains('on'), fn: function () { x.click(); } }; }));
      todos(d, '#grade .card:not([data-feito])').forEach(function (c) { c.dataset.feito = 1; c.insertBefore(no(d, '<i class="mfb-ico">' + ic('key-round') + '</i>'), c.firstChild); c.appendChild(no(d, '<span class="mfb-aro" aria-hidden="true"><svg viewBox="0 0 58 58"><circle cx="29" cy="29" r="25"/></svg><b></b></span>')); });
      if (!d._aro) d._aro = w.setInterval(function () { todos(d, '#grade .card').forEach(function (c) { var t = c.querySelector('.tempo'), i = t && t.firstElementChild, a = i && i.getAnimations()[0], e = c.querySelector('.mfb-aro'); if (!e) return; var vivo = t.style.visibility !== 'hidden' && a; if (c.classList.contains('mfb-ver') !== !!vivo) c.classList.toggle('mfb-ver', !!vivo); if (!vivo) return; var q = a.effect.getComputedTiming(), f = Math.max(0, q.duration * (1 - (q.progress == null ? 1 : q.progress))) / 1000, s = String(Math.ceil(f)); if (e.lastChild.textContent !== s) { e.lastChild.textContent = s; e.querySelector('circle').style.strokeDasharray = (157 * Math.min(1, f / 30)).toFixed(0) + ' 200'; } }); }, 250);
      var g = d.getElementById('p-codigos'); if (!g.querySelector('.mfb-nota')) g.appendChild(no(d, '<p class="mfb-nota">Cada consulta fica anotada no registro.</p>'));
    }
  };

  // ================================================================ Menu: Favoritos e Áreas; a área abre a própria página
  var ICAT = { atendimento: 'inbox', juridico: 'scale', condominios: 'building-2', financeiro: 'wallet', escritorio: 'briefcase-business', chat: 'messages-square', 'minhas anotacoes': 'notebook-pen', 'administracao do portal': 'settings-2', arquivos: 'folder-open', relatorios: 'chart-pie' };
  var CAMINHO = [];
  var visivel = function (b) { return b.style.display !== 'none' && !b.classList.contains('vg-oculto') && !b.hidden; };
  var rotulo = function (b) { var s = b.querySelector(':scope > span:not(.gl-ic):not(.tab-badge):not(.vg-aba-est):not([class*=badge])'); return limpo(b.title || (s || b).textContent).replace(/\s+\d+$/, ''); };
  function itensDe(cx) {   // itens de um grupo ou de uma área, na ordem do menu
    var l = []; todos(cx, '.tab-btn,.rt-area').forEach(function (e) {
      var ar = e.parentElement.closest('.rt-area'); if (ar && ar !== cx) return; 
      if (e.classList.contains('rt-area')) { var f = itensDe(e); if (f.length) l.push({ rot: limpo(e.querySelector('.rt-area-cab span').textContent), svg: e.querySelector('.rt-area-cab svg'), filhos: f, el: e }); return; }
      if (!visivel(e) || e.closest('.vg-favs')) return; l.push({ rot: rotulo(e), svg: e.querySelector('.gl-ic svg,svg.gl-ic,svg'), el: e });
    }); return l;
  }
  function menu() {
    var vm = $('vg-menu'), ts = $('tabstrip'); if (!vm || !ts || !cel().ativo()) return; var box = $('mfb-areas');
    if (!box) { box = document.createElement('div'); box.id = 'mfb-areas'; var tl = $('tabstrip-list'); tl.parentNode.insertBefore(box, tl.nextSibling); var bu = $('drawer-global-search'); if (bu) { bu.placeholder = 'Pesquisar no portal'; bu.addEventListener('input', menu); } new MutationObserver(function () { clearTimeout(box._t); box._t = setTimeout(menu, 60); }).observe($('tabstrip-list'), { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] }); new MutationObserver(function () { if (!ts.classList.contains('mobile-open') && CAMINHO.length) setTimeout(function () { if (!ts.classList.contains('mobile-open')) { CAMINHO = []; menu(); } }, 250); }).observe(ts, { attributes: true, attributeFilter: ['class'] }); }
    var q = $('drawer-global-search'), busca = q && q.value.trim(); ts.classList.toggle('mfb-pesquisa', !!busca);
    var cats = todos(vm, '.vg-cat,.vg-fim-bloco').map(function (c) { var r = c.querySelector('.rt-grupo-rot span'), i = itensDe(c); return { rot: r ? limpo(r.textContent) : '', itens: i }; }).filter(function (c) { return c.itens.length; });
    var nivel = { itens: cats }, ok = true; CAMINHO.forEach(function (n) { var x = (nivel.itens || nivel.filhos || []).filter(function (y) { return y.rot === n; })[0]; if (x) nivel = x; else ok = false; }); if (!ok) { CAMINHO = []; nivel = { itens: cats }; }
    var dentro = CAMINHO.length > 0, L = nivel.itens || nivel.filhos; ts.classList.toggle('mfb-area', dentro);
    var cab = $('mfb-menu-cab'); if (cab) { var h = cab.querySelector('h2'), t = dentro ? CAMINHO[CAMINHO.length - 1] : 'Menu'; if (h.textContent !== t) h.textContent = t; if (!$('mfb-menu-volta')) { var vb = no(document, '<button type="button" id="mfb-menu-volta" aria-label="Voltar ao menu">' + ic('arrow-left') + '</button>'); vb.onclick = function (ev) { ev.stopPropagation(); CAMINHO.pop(); menu(); ts.scrollTop = 0; }; cab.insertBefore(vb, h); } }
    var linhas = []; L.forEach(function (x) { if (!x.rot && x.itens) x.itens.forEach(function (y) { linhas.push(y); }); else linhas.push(x.itens && x.itens.length === 1 && !x.itens[0].filhos ? { rot: x.rot, icone: ICAT[norm(x.rot)], svg: x.itens[0].svg, el: x.itens[0].el } : x); });
    var html = (dentro ? '' : '<header><h2>Áreas</h2></header>') + linhas.map(function (x, i) { var f = x.itens || x.filhos, n = x.el && !f && x.el.querySelector('.tab-badge,[class*=badge]'), sub = f ? f.map(function (y) { return y.rot; }).slice(0, 4).join(', ') : ''; return '<button type="button" class="mfb-li" data-i="' + i + '"><span class="mfb-ico">' + (ICAT[norm(x.rot)] && !dentro ? ic(ICAT[norm(x.rot)]) : x.svg ? x.svg.outerHTML.replace(/\sid="[^"]*"/g, '') : ic('folder')) + '</span><span class="tx"><b>' + esc(x.rot) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>' + (n && /[1-9]/.test(n.textContent) ? '<span class="mfb-n">' + esc(limpo(n.textContent)) + '</span>' : '') + '<span class="st">' + ic('chevron-right') + '</span></button>'; }).join('');
    if (box._h !== html) { box._h = html; box.innerHTML = '<section class="mfb-grp">' + html + '</section>'; }
    todos(box, '[data-i]').forEach(function (b) { b.onclick = function (ev) { ev.stopPropagation(); var x = linhas[+b.dataset.i]; if (x.itens || x.filhos) { CAMINHO.push(x.rot); menu(); ts.scrollTop = 0; } else x.el.click(); }; });
  }
  FBTelas.menu = menu;
})();

// ================================================================== FB SAC: lista e atendimento
(function () {
  'use strict';
  if (!window.FBTelas) return;
  var T = FBTelas.T, U = FBTelas.util, ic = U.ic, esc = U.esc, limpo = U.limpo, todos = U.todos, tocar = U.tocar, cel = U.cel;
  var no = function (d, h) { var x = d.createElement('div'); x.innerHTML = h; return x.firstElementChild; };
  var txt = function (e) { return e ? limpo(e.textContent) : ''; }, vis = function (e) { return !!e && !e.hidden && !e.disabled; };
  var ICO = { openQuickMgr: 'sparkles', openHistAt: 'history', openAgora: 'users', openReport: 'chart-pie', miNumeros: 'smartphone', openOps: 'bell', meuNome: 'pencil', refresh: 'rotate-ccw', abrirGuia: 'external-link' };
  var escolher = function (d, sel, titulo) { cel().folha(titulo, todos(sel, 'option').map(function (o) { return { icone: o.selected ? 'circle-check' : 'chevron-right', on: o.selected, rot: limpo(o.textContent).replace(/^Setor: /, ''), fn: function () { sel.value = o.value; sel.dispatchEvent(new d.defaultView.Event('change', { bubbles: true })); } }; })); };
  var aberta = function (d) { var c = d.getElementById('conv'); return d.getElementById('inbox').classList.contains('com-conversa') && !c.hidden; };
  T['fb-sac'] = {
    topo: function (d) {
      var $ = function (i) { return d.getElementById(i); }; if (!$('app') || $('app').hidden) return null;
      if (aberta(d)) {
        var av = $('convAvatar'), nome = txt($('convNome')), canal = { site: 'Site', instagram: 'Instagram' }[d.documentElement.dataset.canal] || 'WhatsApp', num = txt(d.querySelector('#numeroSac > .ativo')).replace(/\d+\+?$/, '');
        var meu = $('puxar').className === 'acao-clara', ac = [];
        if (vis($('puxar'))) ac.push({ icone: meu ? 'user-check' : 'user-plus', rot: meu ? 'Soltar a conversa' : 'Puxar para mim', on: meu, fn: function () { tocar(d, '#puxar'); } });
        ac.push(U.maisOpcoes(function () {
          var l = [{ icone: 'user-round', rot: 'Ver o contato', fn: function () { tocar(d, '#abrirContato'); } }], s = $('convSetor'), r = $('convResp'), nota = d.querySelector('.composer').classList.contains('modo-nota');
          if (vis(s)) l.push({ icone: 'tags', rot: 'Setor', sub: txt(s.options[s.selectedIndex]).replace(/^Setor: /, ''), fn: function () { escolher(d, s, 'Setor da conversa'); } });
          if (vis(r)) l.push({ icone: 'users', rot: 'Responsável', sub: txt(r.options[r.selectedIndex]), fn: function () { escolher(d, r, 'Responsável pela conversa'); } });
          l.push({ icone: nota ? 'message-circle' : 'notebook-pen', rot: nota ? 'Voltar à mensagem para o cliente' : 'Escrever nota interna', fn: function () { tocar(d, nota ? '#modoMsg' : '#modoNota'); } });
          if (vis($('assinaturaTroca'))) l.push({ icone: 'pencil', rot: txt($('assinaturaTroca')).replace(/^./, function (x) { return x.toUpperCase(); }), sub: txt($('assinaturaTexto')), fn: function () { tocar(d, '#assinaturaTroca'); } });
          if (vis($('resolver'))) l.push({ icone: 'circle-check', rot: txt($('resolver')) + ' o atendimento', fn: function () { tocar(d, '#resolver'); } });
          return l;
        }));
        return { titulo: nome, sub: canal + (num && num !== 'Site/Instagram' ? ' · ' + num : ''), bem: 1, cheia: 1, avatar: U.avatar(nome, av.style.backgroundImage), voltar: function () { tocar(d, '#voltarLista'); }, nome: function () { tocar(d, '#abrirContato'); }, acoes: ac };
      }
      var st = $('conexao'), acs = [U.lupa(d, '#busca', 'Pesquisar conversa')]; if (vis($('novoContato'))) acs.push({ icone: 'plus', rot: 'Novo contato', fn: function () { tocar(d, '#novoContato'); } });
      acs.push(U.maisOpcoes(function () {
        var it = function (b) { var on = b.getAttribute('aria-checked') === 'true'; return { icone: on ? 'circle-check' : ICO[b.id] || (b.dataset.ponto ? 'tags' : 'chevron-right'), on: on, rot: b.dataset.glRot || txt(b), fn: function () { b.click(); } }; };
        var setor = todos(d, '#menuSetores [data-mi]').filter(vis), l = todos(d, '#navSac > button:not(#menuSacBt)').filter(vis).map(it);
        if (setor.length) { var at = setor.filter(function (b) { return b.getAttribute('aria-checked') === 'true'; })[0]; l.push({ icone: 'tags', rot: 'Setores', sub: at ? at.dataset.glRot : '', fn: function () { cel().folha('Setores', setor.map(it)); } }); }
        return l.concat(todos(d, '#menuSac > [data-mi]').filter(function (b) { return vis(b) && b.id !== 'navWhats' && !/Sair/.test(txt(b)) && b.id !== 'abrirGuia'; }).map(it));
      }));
      return { titulo: 'FB SAC', sub: st && st.dataset.st && st.dataset.st !== 'ok' ? txt(st) : 'WhatsApp, Instagram e site', acoes: acs };
    },
    arrumar: function (d) {
      var $ = function (i) { return d.getElementById(i); }, lista = d.querySelector('.coluna.lista'); if (!lista || !$('app') || $('app').hidden) return;
      // número: Financeiro | Atendimento | Site/Instagram, na chave
      var seg = $('mfb-seg'), ns = todos(d, '#numeroSac > button[data-num]'); if (!seg) { seg = d.createElement('div'); seg.id = 'mfb-seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Número'); var palco = d.querySelector('.palco'); palco.insertBefore(seg, palco.firstChild); }
      var hs = ns.map(function (b) { return '<button type="button" data-n="' + b.dataset.num + '" aria-pressed="' + b.classList.contains('ativo') + '">' + esc(b.dataset.glRot || '') + (b.dataset.qtd ? '<b class="mfb-n">' + esc(b.dataset.qtd) + '</b>' : '') + '</button>'; }).join('');
      if (seg._h !== hs) { seg._h = hs; seg.innerHTML = hs; todos(seg, 'button').forEach(function (b) { b.onclick = function () { d._semResp = null; tocar(d, '#numeroSac [data-num=' + b.dataset.n + ']'); }; }); }
      // filas
      var ab = todos(d, '#abas button'), iAtiva = ab.map(function (b) { return b.classList.contains('ativo'); }).indexOf(true), cards = todos(d, '#conversas .cartao');
      if (ab.length > 3) {
        if (d._semResp == null) d._semResp = iAtiva === 2;
        if (iAtiva !== 2) d._semResp = false;
        var vai = function (i, sr) { return function () { d._semResp = sr; var b = todos(d, '#abas button')[i]; if (b) b.click(); T['fb-sac'].arrumar(d); }; };
        var nSem = iAtiva === 2 ? cards.filter(function (c) { return c.querySelector('.selo.vez') || c.dataset.vez; }).length : 0, qt = function (i) { return +(/\((\d+)\)/.exec(txt(ab[i])) || [])[1] || 0; };
        U.pilulas(d, 'mfb-pil', d.querySelector('.inbox'), [{ rot: 'Sem resposta', n: nSem, on: d._semResp, fn: vai(2, true) }, { rot: 'Comigo', n: qt(1), on: iAtiva === 1, fn: vai(1, false) }, { rot: 'Todas', on: iAtiva === 2 && !d._semResp, fn: vai(2, false) }, { rot: 'Sem responsável', n: qt(0), on: iAtiva === 0, fn: vai(0, false) }, { rot: 'Encerradas', on: iAtiva === 3, fn: vai(3, false) }]);
      }
      cards.forEach(function (c) {
        if (!c.dataset.feito) {
          c.dataset.feito = 1; c.dataset.cn = c.querySelector('.selo.instagram') ? 'instagram' : c.querySelector('.selo.site') ? 'site' : 'whats'; var v = c.querySelector('.selo.vez'), hr = c.querySelector('.cartao-hora'), n = c.querySelector('.naolidas'), resp = c.querySelector('.selo.cinza'), ch = c.querySelector('.cartao-selos'), pv = c.querySelector('.cartao-previa');
          if (v) { c.dataset.vez = 1; var t = txt(v).replace(/^Sua vez · /, ''); hr.textContent = t === 'agora' ? 'agora' : 'há ' + t; hr.classList.add('verm'); }
          ch.appendChild(no(d, '<span class="mfb-sit">' + esc(resp ? txt(resp).replace(/^Com você$/, 'Com você') : 'Sem responsável') + '</span>'));
          if (resp && !/^Com /.test(txt(resp))) ch.lastChild.textContent = 'Com ' + txt(resp).split(' ')[0];
          if (n) { n.className = 'mfb-n'; var l2 = no(d, '<span class="mfb-l2"></span>'); pv.parentNode.insertBefore(l2, pv); l2.appendChild(pv); l2.appendChild(n); c.classList.add('nova'); }
        }
        var some = !!d._semResp && !c.dataset.vez; if (c.hidden !== some) c.hidden = some;
      });
      var vz = d.querySelector('.mfb-vz'), falta = d._semResp && cards.length && !cards.some(function (c) { return !c.hidden; }); if (falta && !vz) $('conversas').appendChild(no(d, '<p class="mfb-vazio mfb-vz">Nenhuma conversa esperando resposta.</p>')); else if (!falta && vz) vz.remove();
      if (!aberta(d)) return;
      // atendimento: etiquetas e a sugestão da IA ficam logo acima das mensagens e do campo
      var b = $('body'), ph = d.querySelector('.composer').classList.contains('modo-nota') ? 'Nota interna (não vai para o cliente)' : 'Escrever'; if (b.placeholder !== ph) b.placeholder = ph;
      var sel = d.querySelector('#conversas .cartao.sel'), vz2 = sel && sel.dataset.vez ? txt(sel.querySelector('.cartao-hora')) : '', s = $('convSetor'), set = s && s.selectedIndex >= 0 ? txt(s.options[s.selectedIndex]) : '';
      var h = (vz2 ? '<span class="mfb-chip warn">' + esc(vz2 === 'agora' ? 'Chegou agora' : 'Esperando ' + vz2) + '</span>' : '') + '<span class="mfb-chip fora">' + esc(set || 'Sem setor') + '</span>', e = $('mfb-etq'); if (!e) { e = d.createElement('div'); e.id = 'mfb-etq'; $('mensagens').parentNode.insertBefore(e, $('mensagens')); } if (e._h !== h) { e._h = h; e.innerHTML = h; }
      var ia = $('mfb-ia'), ap = $('approval').querySelector('.approval'), gera = vis($('generate')), rap = !$('btnRapidas').hidden; if (!ia) { ia = d.createElement('section'); ia.id = 'mfb-ia'; $('mensagens').parentNode.insertBefore(ia, d.querySelector('.composer')); }
      var texto = ap ? txt(ap.querySelector('p')) : '', hi = d._iaFora === $('convNome').textContent || !(gera || ap) ? '' : '<header>' + ic('sparkles') + '<b>Sugestão da IA</b>' + (ap ? '<span class="mfb-chip aud">Para revisar</span>' : '') + '<button type="button" class="mfb-pts" data-i="x" aria-label="Esconder">' + ic('x') + '</button></header>' + (ap ? '<p>' + esc(texto) + '</p>' : '') + '<div class="mfb-dupla"><button type="button" class="mfb-bt pri" data-i="' + (ap ? 'usar' : 'gerar') + '">' + ic(ap ? 'square-pen' : 'sparkles') + (ap ? 'Usar e editar' : 'Gerar') + '</button>' + (rap ? '<button type="button" class="mfb-bt" data-i="rap">Respostas rápidas</button>' : '') + '</div>';
      if (ia._h !== hi) { ia._h = hi; ia.innerHTML = hi; ia.hidden = !hi; todos(ia, '[data-i]').forEach(function (x) { x.onclick = function () { var k = x.dataset.i; if (k === 'x') { d._iaFora = $('convNome').textContent; T['fb-sac'].arrumar(d); } else if (k === 'gerar') tocar(d, '#generate'); else if (k === 'rap') tocar(d, '#btnRapidas'); else ap.querySelector('.actions button').click(); }; }); }
    }
  };
  // aparelho deitado ou janela alargada: devolve o que a arrumação mexeu no que já era da ferramenta
  FBTelas.desfazer = function (d) {
    todos(d, '[data-feito][hidden],.grupo-sessao[hidden],.grid-oc[hidden]').forEach(function (e) { e.hidden = false; });
    todos(d, '.mail .mfb-cab .sel').forEach(function (e) { var l = e.closest('.mail').querySelector('.linha1'); if (l) l.insertBefore(e, l.firstChild); });
    todos(d, '.cartao .mfb-l2').forEach(function (e) { e.parentNode.insertBefore(e.firstChild, e); });
    todos(d, '.arq .tipo[data-cor]').forEach(function (e) { e.textContent = e.title; });
    todos(d, '[data-feito]').forEach(function (e) { delete e.dataset.feito; todos(e, '.mfb-cab,.mfb-aro,.mfb-dupla,.mfb-sit,.mfb-l2,:scope > .mfb-ico,:scope > .mfb-bt,:scope > .st').forEach(function (x) { x.remove(); }); });
    todos(d, '.mfb-sug,.mfb-vz,.mfb-nota,.mfb-tit,.mfb-hub,#mfb-condo').forEach(function (x) { x.remove(); });
  };
})();
