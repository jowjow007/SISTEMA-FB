/* ================================================================================================
   PORTAL NOVO (/novo/) — IDENTIDADE GLASS (22/11/2026). Casca: marca oficial na lateral, botão de recolher no
   cabeçalho, tema (sun-moon), perfil no rodapé e cabeçalho de página das ferramentas (caminho, título, descrição e
   Favoritar). Não muda dados nem permissões: lê o que o portal e a barra lateral (layout-menu.js) já sabem.
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var IC = function (n, x) { return window.FBIcone ? window.FBIcone(n, x) : ''; };
  var LOGO = 'assets/glass/logo-fb-horizontal.png';

  // ícone Lucide de cada ferramenta (pasta) ou item promovido (pasta|destino) — mapa completo também no relatório
  var ICONE = {
    'minhas-anotacoes': 'notebook-pen', 'chat': 'messages-square', 'gmail': 'mail', 'conferencia-emails': 'mail-check',
    'agenda-teste': 'calendar-days', 'matriz-demandas': 'kanban', 'peticoes': 'wand-sparkles', 'documentos': 'files', 'contratos': 'file-signature',
    'calculadoras': 'calculator', 'assistente-ia': 'bot', 'sistemas': 'app-window',
    'condominios|consultar': 'contact', 'condominios|notificacao': 'file-pen-line', 'condominios|sessoes': 'gavel', 'condominios|relatorios': 'clipboard-list',
    'condominios|procedimentos': 'workflow', 'treinamentos': 'book-open', 'pop': 'list-checks', 'academia-teste': 'school', 'noticias': 'newspaper',
    'organograma': 'network', 'aniversariantes': 'cake', 'sugestoes': 'lightbulb', 'numeros-escritorio': 'chart-line', 'gestao|colaboradores': 'id-card',
    'gestao|holerites': 'receipt', 'remuneracao': 'hand-coins', 'documentos|cobrancas': 'receipt-text', 'gestao|compras': 'shopping-cart',
    'gestao|patrimonio': 'package', '__admin__': 'shield', 'gestao|senhas': 'key-round', 'monitor-pcs': 'monitor', 'admin-seguranca': 'shield-alert',
    'perfil': 'user-round'
  };
  var ICONE_CATEGORIA = { rotina: 'layers', juridico: 'scale', condominios: 'building-2', conhecimento: 'graduation-cap', escritorio: 'users', gestao: 'chart-no-axes-combined', admin: 'settings-2' };
  // o que cada página faz (texto curto abaixo do título)
  var INTRO = {
    'minhas-anotacoes': 'Suas anotações e as tarefas enviadas e recebidas.',
    'chat': 'Conversas da equipe, com arquivos, áudios e tarefas.',
    'gmail': 'Sua caixa de e-mail do escritório, sem sair do portal.',
    'conferencia-emails': 'E-mails que chegam ao escritório: quem responde, o que falta e o histórico.',
    'agenda-teste': 'Agenda do escritório com clientes, processos e casos, publicações e relatórios.',
    'matriz-demandas': 'Quem faz, quem revisa e em quanto tempo, para cada tipo de demanda.',
    'peticoes': 'Petições, pareceres e notificações formatados no padrão do escritório.',
    'documentos': 'Modelos prontos. Seu padrão, em cada detalhe.',
    'contratos': 'Contratos e propostas de honorários para pessoa física, jurídica e condomínio.',
    'calculadoras': 'Parcelas, juros, débitos em atraso e conversão de taxas.',
    'assistente-ia': 'Assistente de inteligência artificial para o dia a dia.',
    'sistemas': 'Atalhos para os sistemas externos usados pelo escritório.',
    'condominios|consultar': 'Cadastro dos condomínios clientes e as calculadoras de apoio do setor.',
    'condominios|notificacao': 'Do modelo à aprovação, em um só lugar.',
    'condominios|sessoes': 'Recursos de multa para síndico e conselho: sessões, ementário e conselheiros.',
    'condominios|relatorios': 'Relatórios dos condomínios atendidos pelo setor.',
    'condominios|procedimentos': 'Por onde começar, POPs do setor e os sistemas usados com os condomínios.',
    'treinamentos': 'Manual, POP, vídeos e documentos de treinamento.',
    'pop': 'Procedimentos operacionais padrão do escritório.',
    'academia-teste': 'Cursos e trilhas de aprendizado da equipe.',
    'noticias': 'Notícias selecionadas para a equipe.',
    'organograma': 'Quem é quem no escritório.',
    'aniversariantes': 'Aniversários e tempo de casa da equipe.',
    'sugestoes': 'Ideias da equipe para melhorar o escritório e o portal.',
    'numeros-escritorio': 'Indicadores de clientes, juízo e ação, efetividade e agenda.',
    'gestao|colaboradores': 'Cadastro da equipe, pagamentos e holerites e guias.',
    'gestao|holerites': 'Holerites e guias da equipe.',
    'remuneracao': 'Remuneração variável: lançamento do mês, pessoas e cargos.',
    'documentos|cobrancas': 'Relatório de débitos a partir da planilha do Asaas.',
    'gestao|compras': 'Lista de compras e compras recebidas.',
    'gestao|patrimonio': 'Bens e equipamentos do escritório.',
    '__admin__': 'Usuários, abas e permissões do portal.',
    'gestao|senhas': 'Acessos compartilhados com quem está autorizado.',
    'monitor-pcs': 'Situação dos computadores do escritório.',
    'admin-seguranca': 'Migração de segurança das contas.',
    'perfil': 'Seus dados, foto e preferências.'
  };
  window.__fbGlass = { icone: function (chave) { return ICONE[chave] || ''; }, iconeCategoria: function (id) { return ICONE_CATEGORIA[id] || 'folder'; } };

  // ---------------------------------------------------------------- lateral: marca + perfil
  function montarLateral() {
    var ts = $('tabstrip'); if (!ts) return;
    if (!ts.querySelector('.gl-marca')) {
      var m = document.createElement('div'); m.className = 'gl-marca';
      m.innerHTML = '<span class="official-symbol"><img src="' + LOGO + '" alt="Fonseca e Braga"></span><span class="gl-marca-txt"><b>FONSECA E BRAGA</b><small>Sociedade de Advogados</small></span>';
      ts.insertBefore(m, ts.firstChild);
    }
    var rod = $('theme-toggle-row');
    if (rod && !$('gl-perfil')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'gl-perfil'; b.className = 'gl-perfil'; b.setAttribute('aria-label', 'Meu perfil e preferências');
      b.innerHTML = '<span class="gl-avatar" id="gl-perfil-av" aria-hidden="true"></span><div style="min-width:0"><div class="gl-nome" id="gl-perfil-nome">…</div><small>Meu perfil e preferências</small></div>';
      b.addEventListener('click', function (ev) { ev.stopPropagation(); var u = $('user-menu-btn'); if (u) u.click(); });
      var globo = rod.querySelector('.company-badge-wrap');
      rod.insertBefore(b, globo || null);
    }
  }
  function iniciais(nome) { var p = String(nome || '').trim().split(/\s+/); return ((p[0] || '')[0] || '').toUpperCase() + ((p.length > 1 ? p[p.length - 1][0] : '') || '').toUpperCase(); }
  function atualizarPerfil() {
    var p = window.__fbPortal, pf = p && p.perfil && p.perfil(); if (!pf) return;
    var nome = pf.displayName || pf.nome || (window.firebase && firebase.auth().currentUser && firebase.auth().currentUser.email) || '';
    var n = $('gl-perfil-nome'); if (n && n.textContent !== nome) n.textContent = nome;
    var av = $('gl-perfil-av'), ini = iniciais(nome); if (av && av.textContent !== ini && !av.querySelector('img')) av.textContent = ini;
  }

  // ---------------------------------------------------------------- cabeçalho: recolher menu, tema
  function montarTopo() {
    var tb = $('topbar'); if (!tb) return;
    if (!tb.querySelector('.gl-toggle')) {
      var t = document.createElement('button'); t.type = 'button'; t.className = 'gl-toggle'; t.setAttribute('aria-label', 'Recolher ou expandir o menu'); t.title = 'Recolher ou expandir o menu';
      t.innerHTML = IC('panel-left');
      t.addEventListener('click', function () { var o = $('sidebar-toggle'); if (o) o.click(); setTimeout(estadoToggle, 50); });
      tb.insertBefore(t, tb.firstChild);
      estadoToggle();
    }
    var tema = $('vg-tema');
    if (tema && !tema.dataset.gl) { tema.dataset.gl = '1'; tema.innerHTML = IC('sun-moon'); tema.setAttribute('aria-label', 'Alternar tema claro ou escuro'); tema.title = 'Tema claro / escuro'; }
    var busca = document.querySelector('#topbar .search-box');
    if (busca && !busca.dataset.gl) { busca.dataset.gl = '1'; var sv = busca.querySelector('svg'); if (sv) sv.outerHTML = IC('search'); var inp = $('global-search'); if (inp) { inp.placeholder = 'Buscar no portal'; inp.setAttribute('aria-label', 'Buscar no portal'); } }
  }
  function estadoToggle() {
    var t = document.querySelector('#topbar .gl-toggle'), ts = $('tabstrip'); if (!t || !ts) return;
    t.setAttribute('aria-expanded', String(!ts.classList.contains('collapsed')));
  }

  // ---------------------------------------------------------------- cabeçalho de página
  function montarCab() {
    var c = $('content'); if (!c || $('gl-cab')) return;
    var h = document.createElement('div'); h.id = 'gl-cab';
    h.innerHTML = '<div class="gl-cab-txt"><div class="gl-eyebrow" id="gl-cab-cam"></div><h1 id="gl-cab-tit"></h1><p class="gl-intro" id="gl-cab-intro"></p></div><div class="gl-cab-acoes" id="gl-cab-acoes"></div>';
    c.insertBefore(h, c.firstChild);
    if (window.ResizeObserver) new ResizeObserver(medirCab).observe(h);
  }
  function medirCab() {
    var h = $('gl-cab'), c = $('content'); if (!h || !c) return;
    var alt = h.classList.contains('on') ? Math.ceil(h.getBoundingClientRect().height) + 8 : 0;
    var v = alt + 'px'; if (c.style.getPropertyValue('--gl-cab-h') !== v) c.style.setProperty('--gl-cab-h', v);
  }
  function setTxt(el, t) { if (el && el.textContent !== t) el.textContent = t; }
  // chamado pela barra lateral (layout-menu.js) a cada troca de página ou de destino
  window.__fbGlassOnde = function (i) {
    var h = $('gl-cab'); if (!h) return;
    var on = !!(i && !i.home && (i.rot || i.admin));
    if (h.classList.contains('on') !== on) h.classList.toggle('on', on);
    if (on) {
      setTxt($('gl-cab-cam'), [i.cat, i.rot].filter(Boolean).join(' / ') + (i.det && i.det !== i.rot ? ' / ' + i.det : ''));
      setTxt($('gl-cab-tit'), i.rot);
      setTxt($('gl-cab-intro'), INTRO[i.chave] || INTRO[i.f] || '');
      document.title = i.rot + ' — Portal Fonseca e Braga';
    } else document.title = 'Visão geral — Portal Fonseca e Braga';
    medirCab();
    atualizarPerfil();
  };

  function iniciar() {
    montarLateral(); montarTopo(); montarCab();
    setTimeout(montarTopo, 0); setTimeout(montarTopo, 800);   // o botão de tema nasce em layout-visao-geral.js, que roda depois
    var ts = $('tabstrip'); if (ts) new MutationObserver(estadoToggle).observe(ts, { attributes: true, attributeFilter: ['class'] });
    var n = 0; (function esperar() { atualizarPerfil(); if (++n < 60 && !($('gl-perfil-nome') && $('gl-perfil-nome').textContent !== '…')) setTimeout(esperar, 500); })();
    window.addEventListener('resize', medirCab);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
