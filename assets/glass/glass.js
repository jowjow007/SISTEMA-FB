/* ================================================================================================
   PORTAL NOVO (/novo/) — WINDOWS 11 / ACRÍLICO (22/11/2026). Casca: fundo com dobras, barra de identificação,
   barra de ferramentas (busca real + Assistente), cabeçalho de página (caminho, título, estrela, descrição),
   perfil no rodapé e assistente flutuante. Não muda dados nem permissões: usa o que o portal e a barra lateral
   (layout-menu.js) já sabem. O painel do assistente reaproveita a ferramenta Assistente IA real (sem respostas fixas).
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var IC = function (n, x) { return window.FBIcone ? window.FBIcone(n, x) : ''; };
  var LOGO = 'assets/glass/logo-fb-horizontal.png';
  var lerLS = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var gravarLS = function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} };

  // ícone Lucide de cada ferramenta (pasta) ou item promovido (pasta|destino) — PROMPT seção 3
  var ICONE = {
    'minhas-anotacoes': 'notebook-pen', 'chat': 'messages-square', 'gmail': 'mail', 'conferencia-emails': 'mail-check',
    'agenda-teste': 'calendar-clock', 'matriz-demandas': 'git-branch', 'peticoes': 'file-pen-line', 'documentos': 'files', 'contratos': 'file-signature',
    'calculadoras': 'calculator', 'assistente-ia': 'sparkles', 'sistemas': 'external-link',
    'condominios|consultar': 'contact-round', 'condominios|notificacao': 'file-warning', 'condominios|sessoes': 'gavel',
    'condominios|relatorios': 'chart-no-axes-combined', 'condominios|procedimentos': 'workflow',
    'treinamentos': 'presentation', 'pop': 'network', 'academia-teste': 'trophy', 'noticias': 'newspaper',
    'organograma': 'users-round', 'aniversariantes': 'cake', 'sugestoes': 'lightbulb',
    'numeros-escritorio': 'chart-pie', 'gestao|colaboradores': 'users', 'gestao|holerites': 'receipt-text', 'remuneracao': 'wallet',
    'documentos|cobrancas': 'file-chart-column', 'gestao|compras': 'shopping-cart', 'gestao|patrimonio': 'package',
    '__admin__': 'shield-check', 'gestao|senhas': 'key-round', 'monitor-pcs': 'monitor', 'admin-seguranca': 'database-backup', 'perfil': 'user-round'
  };
  var ICONE_CATEGORIA = { rotina: 'layers', juridico: 'scale', condominios: 'building-2', conhecimento: 'graduation-cap', escritorio: 'briefcase-business', gestao: 'chart-column', admin: 'settings-2' };
  var INTRO = {
    'minhas-anotacoes': 'Suas listas, anotações e as tarefas enviadas e recebidas.',
    'chat': 'Conversas da equipe, com arquivos, áudios e tarefas.',
    'gmail': 'Sua caixa de e-mail do escritório, sem sair do portal.',
    'conferencia-emails': 'E-mails que chegam ao escritório: quem responde, o que falta e o histórico.',
    'agenda-teste': '',   // cada seção da Agenda tem a própria descrição, logo abaixo das abas
    'matriz-demandas': 'Quem faz, quem revisa e em quanto tempo, para cada tipo de demanda.',
    'peticoes': 'Petições, pareceres e notificações formatados no padrão do escritório. Preencha os campos, veja o preview em A4 e exporte para o Google Docs ou em PDF.',
    'documentos': 'Modelos do escritório, preenchidos e gerados no timbrado.',
    'contratos': 'Contratos e propostas de honorários para pessoa física, jurídica e condomínio.',
    'calculadoras': 'Parcelas, juros, débitos em atraso e conversão de taxas.',
    'assistente-ia': 'Assistente de inteligência artificial para o dia a dia (não acessa dados internos).',
    'sistemas': 'Atalhos para os sistemas externos usados pelo escritório.',
    'condominios|consultar': 'Cadastro dos condomínios clientes e as calculadoras do setor.',
    'condominios|notificacao': '',   // cada aba (Compor, Prontas, Padrão, Nomenclatura) tem a própria descrição
    'condominios|sessoes': 'Recursos de multa para síndico e conselho: sessões, ementário e conselheiros.',
    'condominios|relatorios': 'Relatórios dos condomínios atendidos pelo setor.',
    'condominios|procedimentos': 'Por onde começar, POPs do setor e os sistemas usados com os condomínios.',
    'treinamentos': 'Manual, POP, vídeos e documentos de treinamento.',
    'pop': 'Procedimentos operacionais padrão do escritório.',
    'academia-teste': 'Missões, trilhas e ranking de aprendizado (em teste).',
    'noticias': 'Notícias selecionadas para a equipe.',
    'organograma': 'Quem é quem no escritório.',
    'aniversariantes': 'Aniversários e tempo de casa da equipe.',
    'sugestoes': 'Ideias da equipe para melhorar o escritório e o portal.',
    'numeros-escritorio': 'Indicadores de clientes, juízo e ação, efetividade e agenda.',
    'gestao|colaboradores': 'Cadastro da equipe, pagamentos e holerites e guias.',
    'gestao|holerites': 'Holerites e guias da equipe.',
    'remuneracao': 'Remuneração variável: lançamento do mês, pessoas e cargos.',
    'documentos|cobrancas': 'Relatório de débitos a partir da planilha do Asaas ou de entrada manual.',
    'gestao|compras': 'Monte sua lista, envie tudo de uma vez para aprovação e depois registre a chegada em Compras recebidas.',
    'gestao|patrimonio': 'Bens e equipamentos do escritório.',
    '__admin__': 'Usuários, abas e permissões do portal.',
    'gestao|senhas': 'Acessos compartilhados com quem está autorizado.',
    'monitor-pcs': 'Situação dos computadores do escritório.',
    'admin-seguranca': 'Migração de segurança das contas.',
    'perfil': 'Seus dados, foto e preferências.'
  };
  window.__fbGlass = { icone: function (k) { return ICONE[k] || ''; }, iconeCategoria: function (id) { return ICONE_CATEGORIA[id] || 'folder'; } };

  function dataHoje() {
    var t = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Sao_Paulo' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  // ---------------------------------------------------------------- fundo abstrato (decoração estática)
  function montarFundo() {
    if (document.querySelector('.gl-fundo')) return;
    var f = document.createElement('div'); f.className = 'gl-fundo'; f.setAttribute('aria-hidden', 'true');
    f.innerHTML = '<i class="gl-bloom um"></i><i class="gl-bloom dois"></i><i class="gl-bloom tres"></i>';
    document.body.insertBefore(f, document.body.firstChild);
  }

  // ---------------------------------------------------------------- barra de identificação
  function montarTopo() {
    var tb = $('topbar'); if (!tb) return;
    if (!tb.querySelector('.gl-titulo')) {
      var t = document.createElement('div'); t.className = 'gl-titulo';
      t.innerHTML = '<span class="gl-simbolo" aria-hidden="true"><img class="gl-simb-prata" src="assets/glass/simbolo-prata.png" alt=""><img class="gl-simb-vinho" src="assets/glass/simbolo-vinho.png" alt=""></span><span><b>Fonseca e Braga</b> · Portal do escritório</span>';
      tb.insertBefore(t, tb.firstChild);
    }
    if (!tb.querySelector('.gl-toggle')) {
      var g = document.createElement('button'); g.type = 'button'; g.className = 'gl-toggle'; g.setAttribute('aria-label', 'Recolher ou expandir o menu'); g.title = 'Recolher ou expandir o menu';
      g.innerHTML = IC('panel-left');
      g.addEventListener('click', function () { var o = $('sidebar-toggle'); if (o) o.click(); setTimeout(estadoToggle, 50); });
      tb.insertBefore(g, tb.firstChild);
      estadoToggle();
    }
    var tema = $('vg-tema');
    if (tema && !tema.dataset.gl) { tema.dataset.gl = '1'; tema.innerHTML = IC('sun-moon'); tema.setAttribute('aria-label', 'Alternar tema claro ou escuro'); tema.title = 'Tema claro / escuro'; }
  }
  function estadoToggle() {
    var t = document.querySelector('#topbar .gl-toggle'), ts = $('tabstrip'); if (!t || !ts) return;
    t.setAttribute('aria-expanded', String(!ts.classList.contains('collapsed')));
  }

  // ---------------------------------------------------------------- perfil no rodapé da lateral
  function montarPerfil() {
    var rod = $('theme-toggle-row'); if (!rod || $('gl-perfil')) return;
    var b = document.createElement('button'); b.type = 'button'; b.id = 'gl-perfil'; b.className = 'gl-perfil'; b.setAttribute('aria-label', 'Meu perfil e preferências');
    b.innerHTML = '<span class="gl-avatar" id="gl-perfil-av" aria-hidden="true"></span><div style="min-width:0"><div class="gl-nome" id="gl-perfil-nome">…</div><small>Meu perfil e preferências</small></div>';
    b.addEventListener('click', function (ev) { ev.stopPropagation(); var u = $('user-menu-btn'); if (u) u.click(); });
    rod.insertBefore(b, rod.querySelector('.company-badge-wrap') || null);
    var lbl = rod.querySelector('.globe-pill-label'); if (lbl) lbl.textContent = 'Dados do escritório';
    var gp = $('company-badge-btn'); if (gp) { gp.setAttribute('aria-label', 'Dados oficiais do escritório'); gp.title = 'Dados oficiais do escritório'; }
  }
  function iniciais(nome) { var p = String(nome || '').trim().split(/\s+/); return ((p[0] || '')[0] || '').toUpperCase() + ((p.length > 1 ? p[p.length - 1][0] : '') || '').toUpperCase(); }
  function atualizarPerfil() {
    var p = window.__fbPortal, pf = p && p.perfil && p.perfil(); if (!pf) return;
    var nome = pf.displayName || pf.nome || '';
    var n = $('gl-perfil-nome'); if (n && nome && n.textContent !== nome) n.textContent = nome;
    var av = $('gl-perfil-av'), ini = iniciais(nome); if (av && ini && av.textContent !== ini) av.textContent = ini;
  }

  // ---------------------------------------------------------------- barra de ferramentas + cabeçalho de página
  function montarCab() {
    var c = $('content'); if (!c || $('gl-cab')) return;
    var h = document.createElement('div'); h.id = 'gl-cab';
    // as abas e ações da página (ponte.js) ficam na MESMA linha do título, à frente dele; a descrição vem embaixo
    h.innerHTML = '<div class="gl-toolbar" role="toolbar" aria-label="Ferramentas do portal"><div class="gl-toolbar-acoes" id="gl-toolbar-acoes"></div></div>'
      + '<div class="gl-cab-pagina"><div class="gl-cab-txt"><div class="gl-eyebrow" id="gl-cab-cam"></div><div class="gl-h1linha"><h1 id="gl-cab-tit"></h1><span id="gl-cab-acoes"></span>'
      + '<div id="gl-cab-ext" class="gl-cab-ext"></div></div><p class="gl-intro" id="gl-cab-intro"></p></div></div>';
    c.insertBefore(h, c.firstChild);
    // a busca real do portal (mesmos eventos) fica na barra de título, logo depois do nome do escritório
    var busca = document.querySelector('#topbar .search-box');
    if (busca) {
      var sv = busca.querySelector('svg'); if (sv) sv.outerHTML = IC('search');
      var inp = $('global-search'); if (inp) { inp.placeholder = 'Pesquisar ferramentas…'; inp.setAttribute('aria-label', 'Pesquisar ferramentas e destinos'); }
    }
    if (window.ResizeObserver) new ResizeObserver(medirCab).observe(h);
  }
  // computador: Assistente ao lado da busca (barra de título) e globo dos dados do escritório ao lado da engrenagem.
  // celular: o Assistente volta para a barra de ferramentas do conteúdo e o globo volta para o menu.
  var DESKTOP = '(min-width:861px)';
  function posicionar() {
    var desk = window.matchMedia(DESKTOP).matches, tb = $('topbar'); if (!tb) return;
    var sb = tb.querySelector('.search-box'), bt = $('gl-assist-btn');
    if (bt) {
      if (desk) { if (bt.parentNode !== tb) { if (sb && sb.parentNode === tb) tb.insertBefore(bt, sb.nextSibling); else tb.appendChild(bt); } }
      else { var ac = $('gl-toolbar-acoes'); if (ac && bt.parentNode !== ac) ac.appendChild(bt); }
    }
    var gw = document.querySelector('.company-badge-wrap'), gear = $('user-menu-btn');
    if (gw && gear) {
      if (desk) { if (gw.nextElementSibling !== gear) gear.parentNode.insertBefore(gw, gear); }
      else { var rod = $('theme-toggle-row'); if (rod && gw.parentNode !== rod) rod.appendChild(gw); }
    }
  }
  function medirCab() {
    var h = $('gl-cab'), c = $('content'); if (!h || !c) return;
    // computador: o conteúdo começa logo abaixo da faixa do título; celular: pequeno respiro
    var v = (Math.ceil(h.getBoundingClientRect().height) + (window.matchMedia(DESKTOP).matches ? 0 : 8)) + 'px';
    if (c.style.getPropertyValue('--gl-cab-h') !== v) c.style.setProperty('--gl-cab-h', v);
  }
  function setTxt(el, t) { if (el && el.textContent !== t) el.textContent = t; }
  // chamado pela barra lateral (layout-menu.js) a cada troca de página ou de destino
  window.__fbGlassOnde = function (i) {
    var h = $('gl-cab'); if (!h) return;
    if (!h.classList.contains('on')) h.classList.add('on');
    if (i && !i.home && (i.rot || i.admin)) {
      setTxt($('gl-cab-cam'), [i.cat, i.rot].filter(Boolean).join(' / ') + (i.det && i.det !== i.rot ? ' / ' + i.det : ''));
      setTxt($('gl-cab-tit'), i.rot);
      setTxt($('gl-cab-intro'), INTRO[i.chave] || INTRO[i.f] || '');
      document.title = i.rot + ' — Portal Fonseca e Braga';
    } else {
      setTxt($('gl-cab-cam'), dataHoje() + ' · Seu escritório, em um só lugar');
      setTxt($('gl-cab-tit'), 'Visão geral');
      setTxt($('gl-cab-intro'), 'Acompanhe as prioridades e continue de onde parou.');
      document.title = 'Visão geral — Portal Fonseca e Braga';
    }
    medirCab(); atualizarPerfil(); atualizarAssistente(); atualizarAtalhosTopo();
    if (window.__fbPonte) window.__fbPonte.sincronizar();
  };

  // ---------------------------------------------------------------- atalhos no topo, ao lado da engrenagem
  // Calculadoras e Senhas saem da lateral e ficam aqui; cada um só aparece se o item da lateral estiver liberado
  // (o clique é o do próprio item: mesmas permissões). O perfil (iniciais) abre Meu Perfil.
  var TOPO = [
    { id: 'gl-topo-calc', icone: 'calculator', rot: 'Calculadoras', item: function () { return achaAba('calculadoras'); } },
    { id: 'gl-topo-senhas', icone: 'key-round', rot: 'Senhas', item: function () { return document.querySelector('#vg-menu .vg-promo[data-vg-pasta="gestao"][data-vg-dest="senhas"]'); } }
  ];
  function achaAba(pasta) {
    var p = window.__fbPortal; if (!p || !p.abas) return null;
    var t = p.abas().filter(function (x) { return new RegExp('tools/' + pasta + '/').test(x.url || '') && p.permitida(x.id); })[0];
    return t ? document.querySelector('#vg-menu .tab-btn[data-tab-id="' + t.id + '"]') : null;
  }
  function atualizarAtalhosTopo() {
    var gear = $('user-menu-btn'); if (!gear) return;
    TOPO.forEach(function (c) {
      var it = c.item(), b = $(c.id);
      if (it && !it.classList.contains('gl-no-topo')) it.classList.add('gl-no-topo');
      var ok = !!it && it.style.display !== 'none';
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; b.id = c.id; b.className = 'user-menu-btn gl-topo-btn'; b.title = c.rot; b.setAttribute('aria-label', c.rot);
        b.innerHTML = IC(c.icone);
        b.addEventListener('click', function () { var x = c.item(); if (x) x.click(); });
        gear.parentNode.insertBefore(b, gear);
      }
      if (b.hidden !== !ok) b.hidden = !ok;
      var on = !!it && it.classList.contains('active'); if (b.classList.contains('on') !== on) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    });
    var av = $('gl-topo-perfil');
    if (!av) {
      av = document.createElement('button'); av.type = 'button'; av.id = 'gl-topo-perfil'; av.className = 'gl-topo-perfil';
      av.innerHTML = '<span class="gl-avatar" aria-hidden="true"></span><span class="gl-topo-nome"></span>';
      av.addEventListener('click', function () {
        var p = window.__fbPortal, t = p && p.abas && p.abas().filter(function (x) { return /tools\/perfil\//.test(x.url || ''); })[0];
        if (t) p.selectTab(t.id); else { var u = $('user-menu-btn'); if (u) u.click(); }
      });
      gear.parentNode.insertBefore(av, gear);
    }
    var pf = window.__fbPortal && window.__fbPortal.perfil && window.__fbPortal.perfil();
    if (pf) {
      var nome = pf.displayName || pf.nome || '', ini = iniciais(nome), prim = String(nome).trim().split(/\s+/)[0] || '';
      var a = av.querySelector('.gl-avatar'), n = av.querySelector('.gl-topo-nome');
      if (a.textContent !== ini) a.textContent = ini; if (n.textContent !== prim) n.textContent = prim;
      var rot = 'Meu perfil e preferências — ' + nome; if (av.getAttribute('aria-label') !== rot) { av.setAttribute('aria-label', rot); av.title = rot; }
    }
  }

  // ---------------------------------------------------------------- assistente flutuante (ferramenta Assistente IA real)
  var A = { uid: null };
  function abaAssistente() {
    var p = window.__fbPortal; if (!p || !p.abas) return null;
    return p.abas().filter(function (t) { return /tools\/assistente-ia\//.test(t.url || '') && p.permitida(t.id); })[0] || null;
  }
  function estadoA() { return A.uid ? (lerLS('gl-assist-' + A.uid) || 'fechado') : 'fechado'; }
  // ≥ 1024 px: coluna à direita que empurra o conteúdo (nada fica coberto). Abaixo disso: janela modal (fundo escurecido,
  // portal por baixo inerte, Esc/✕/clique fora fecham e o foco volta ao botão). Minimizado: só a barra, no canto de baixo.
  var LATERAL = '(min-width:1024px)';
  function modoLateral() { return window.matchMedia(LATERAL).matches; }
  function aplicarA(est, focar) {
    var pn = $('gl-assist'), bt = $('gl-assist-btn'), app = $('app-screen'), fundo = $('gl-assist-fundo'); if (!pn) return;
    if (A.uid) gravarLS('gl-assist-' + A.uid, est);
    var aberto = est === 'aberto', lateral = modoLateral(), modal = aberto && !lateral;
    pn.classList.toggle('aberto', est !== 'fechado'); pn.classList.toggle('min', est === 'min'); pn.classList.toggle('modal', modal);
    if (modal) { pn.setAttribute('role', 'dialog'); pn.setAttribute('aria-modal', 'true'); } else { pn.removeAttribute('role'); pn.removeAttribute('aria-modal'); }
    if (fundo) fundo.hidden = !modal;
    if (app) { app.classList.toggle('gl-assist-reserva', aberto && lateral); if (modal) app.setAttribute('inert', ''); else app.removeAttribute('inert'); }
    if (bt) bt.setAttribute('aria-expanded', String(aberto));
    var mn = pn.querySelector('.min'); if (mn) { var r = est === 'min' ? 'Restaurar o assistente' : 'Minimizar o assistente'; mn.setAttribute('aria-label', r); mn.title = r; mn.innerHTML = IC(est === 'min' ? 'chevron-up' : 'minus'); }
    if (est !== 'fechado') {
      var corpo = pn.querySelector('.gl-assist-corpo'), t = abaAssistente();
      if (t && !corpo.querySelector('iframe')) {
        var f = document.createElement('iframe'); f.title = 'Conversa com o Assistente IA'; f.src = 'tools/assistente-ia/index.html?painel=1';
        corpo.innerHTML = ''; corpo.appendChild(f);
      } else if (!t && !corpo.querySelector('.gl-assist-aviso')) corpo.innerHTML = '<p class="gl-assist-aviso">O Assistente IA não está liberado para o seu usuário.</p>';
      var nv = pn.querySelector('.nova'); if (nv) nv.hidden = !t;
      if (focar) { var alvo = pn.querySelector(modal ? '.fechar' : '.gl-assist-cab button:not([hidden])'); if (alvo) alvo.focus(); }
    }
    setTimeout(medirCab, 0);
  }
  function fecharA() { aplicarA('fechado'); var b = $('gl-assist-btn'); if (b) b.focus(); }
  function montarAssistente() {
    if ($('gl-assist')) return;
    var fundo = document.createElement('div'); fundo.id = 'gl-assist-fundo'; fundo.className = 'gl-assist-fundo'; fundo.hidden = true;
    fundo.addEventListener('click', fecharA);
    document.body.appendChild(fundo);
    var pn = document.createElement('aside'); pn.id = 'gl-assist'; pn.className = 'gl-assist'; pn.setAttribute('aria-labelledby', 'gl-assist-titulo');
    pn.innerHTML = '<div class="gl-assist-cab"><div class="gl-assist-tit" id="gl-assist-titulo"><span class="gl-assist-av" aria-hidden="true">' + IC('sparkles') + '</span>Assistente F&amp;B</div>'
      + '<div class="gl-assist-ctl"><button type="button" class="nova" aria-label="Nova conversa" title="Nova conversa">' + IC('square-pen') + '</button>'
      + '<button type="button" class="min" aria-label="Minimizar o assistente" title="Minimizar o assistente">' + IC('minus') + '</button>'
      + '<button type="button" class="fechar" aria-label="Fechar o assistente" title="Fechar o assistente">' + IC('x') + '</button></div></div><div class="gl-assist-corpo"></div>';
    document.body.appendChild(pn);
    // Nova conversa: a mesma ação da ferramenta (pede confirmação e só então apaga o histórico deste navegador)
    pn.querySelector('.nova').addEventListener('click', function () {
      var f = pn.querySelector('iframe'), d = null; try { d = f && f.contentDocument; } catch (e) {}
      var b = d && d.getElementById('btn-nova'); if (b) b.click();
      if (estadoA() === 'min') aplicarA('aberto');
    });
    pn.querySelector('.min').addEventListener('click', function () { aplicarA(estadoA() === 'min' ? 'aberto' : 'min', true); });
    pn.querySelector('.fechar').addEventListener('click', fecharA);
    pn.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') { fecharA(); return; }
      if (ev.key === 'Tab' && pn.classList.contains('modal')) {   // foco preso na janela enquanto ela é modal
        var fs = Array.prototype.filter.call(pn.querySelectorAll('button:not([hidden]),iframe'), function (x) { return x.offsetParent !== null; });
        if (!fs.length) return;
        if (ev.shiftKey && document.activeElement === fs[0]) { ev.preventDefault(); fs[fs.length - 1].focus(); }
        else if (!ev.shiftKey && document.activeElement === fs[fs.length - 1]) { ev.preventDefault(); fs[0].focus(); }
      }
    });
    // Esc também fecha quando o foco está dentro da conversa (iframe do mesmo site)
    pn.addEventListener('load', function (ev) {
      var f = ev.target; if (!f || f.tagName !== 'IFRAME') return;
      try { f.contentWindow.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.defaultPrevented) fecharA(); }); } catch (e) {}
    }, true);
    var mq = window.matchMedia(LATERAL), trocar = function () { aplicarA(estadoA()); };
    if (mq.addEventListener) mq.addEventListener('change', trocar); else if (mq.addListener) mq.addListener(trocar);
  }
  function atualizarAssistente() {
    var acoes = $('gl-toolbar-acoes'); if (!acoes) return;
    var t = abaAssistente(), bt = $('gl-assist-btn');
    if (t && !bt) {
      bt = document.createElement('button'); bt.type = 'button'; bt.id = 'gl-assist-btn'; bt.className = 'gl-secundario'; bt.setAttribute('aria-controls', 'gl-assist'); bt.setAttribute('aria-expanded', 'false');
      bt.innerHTML = IC('sparkles') + '<span>Assistente</span>';
      bt.addEventListener('click', function () { if (estadoA() === 'aberto') fecharA(); else aplicarA('aberto', true); });
      acoes.appendChild(bt);
      posicionar();
    }
    if (bt) bt.style.display = t ? '' : 'none';
    var u = window.firebase && firebase.auth && firebase.auth().currentUser;
    // ao entrar, a janela modal nunca reabre sozinha (só a coluna lateral ou o minimizado voltam como estavam)
    if (u && A.uid !== u.uid) { A.uid = u.uid; if (t) { var e0 = estadoA(); aplicarA(e0 === 'aberto' && !modoLateral() ? 'fechado' : e0); } }
  }


  // ---------------------------------------------------------------- gaveta do celular: gatilho com estado, foco preso, Esc e foco devolvido
  var G = { origem: null, aberta: false };
  function gatilhos() { return [$('mobile-menu-btn'), $('mobile-history-back-btn')].filter(Boolean); }
  function estadoGaveta() {
    var ts = $('tabstrip'); if (!ts) return;
    var aberta = ts.classList.contains('mobile-open') && window.matchMedia('(max-width:860px)').matches;
    gatilhos().forEach(function (b) {
      b.setAttribute('aria-controls', 'tabstrip'); b.setAttribute('aria-expanded', String(aberta));
      var r = aberta ? 'Fechar menu' : 'Abrir menu'; if (b.getAttribute('aria-label') !== r) b.setAttribute('aria-label', r);
    });
    if (aberta === G.aberta) return;
    G.aberta = aberta;
    ['content', 'mobile-bottom-nav'].forEach(function (id) { var e = $(id); if (e) { if (aberta) e.setAttribute('inert', ''); else e.removeAttribute('inert'); } });
    if (aberta) {
      ts.setAttribute('role', 'dialog'); ts.setAttribute('aria-modal', 'true'); ts.setAttribute('aria-label', 'Menu do portal');
      var a = document.activeElement; G.origem = gatilhos().indexOf(a) >= 0 ? a : (gatilhos().filter(function (b) { return b.offsetParent !== null; })[0] || null);
      setTimeout(function () { var f = ts.querySelector('#drawer-global-search, button:not([disabled])'); if (f) f.focus(); }, 60);
    } else {
      ts.removeAttribute('role'); ts.removeAttribute('aria-modal'); ts.removeAttribute('aria-label');
      if (G.origem && G.origem.offsetParent !== null) { try { G.origem.focus(); } catch (e) {} }
      G.origem = null;
    }
  }
  function fecharGaveta() { var bd = $('tabstrip-backdrop'); if (bd && bd.classList.contains('show')) bd.click(); }
  document.addEventListener('keydown', function (ev) {
    if (!G.aberta) return;
    var ts = $('tabstrip');
    if (ev.key === 'Escape') { ev.preventDefault(); fecharGaveta(); return; }
    if (ev.key !== 'Tab' || !ts) return;
    var fs = Array.prototype.filter.call(ts.querySelectorAll('button:not([disabled]),input,a[href],[tabindex="0"]'), function (x) { return x.offsetParent !== null; });
    if (!fs.length) return;
    if (!ts.contains(document.activeElement)) { ev.preventDefault(); fs[0].focus(); return; }
    if (ev.shiftKey && document.activeElement === fs[0]) { ev.preventDefault(); fs[fs.length - 1].focus(); }
    else if (!ev.shiftKey && document.activeElement === fs[fs.length - 1]) { ev.preventDefault(); fs[0].focus(); }
  }, true);

  function iniciar() {
    montarFundo(); montarTopo(); montarPerfil(); montarCab(); montarAssistente();
    setTimeout(montarTopo, 0); setTimeout(montarTopo, 800);   // o botão de tema nasce em layout-visao-geral.js, que roda depois
    var ts = $('tabstrip'); if (ts) new MutationObserver(function () { estadoToggle(); estadoGaveta(); }).observe(ts, { attributes: true, attributeFilter: ['class'] });
    estadoGaveta(); window.addEventListener('resize', estadoGaveta);
    var n = 0; (function esperar() { atualizarPerfil(); atualizarAssistente(); atualizarAtalhosTopo(); if (++n < 60) setTimeout(esperar, 1000); })();
    setInterval(atualizarAtalhosTopo, 3000);
    posicionar();
    var mqD = window.matchMedia(DESKTOP), trocarD = function () { posicionar(); medirCab(); };
    if (mqD.addEventListener) mqD.addEventListener('change', trocarD); else if (mqD.addListener) mqD.addListener(trocarD);
    window.addEventListener('resize', medirCab);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
