/* ================================================================================================
   PORTAL NOVO (/novo/) — PONTE DO CABEÇALHO (22/11/2026)
   Cada página tem UM cabeçalho: o da casca (caminho, título, descrição). As abas e ações principais da ferramenta
   (que antes formavam um "segundo título" dentro do quadro) aparecem à direita do título, e o original fica
   escondido só visualmente. Nada é recriado: cada botão do cabeçalho aciona o controle REAL da ferramenta
   (o mesmo clique, a mesma troca de valor), então permissões, dados e regras continuam os da ferramenta.
   A configuração é por pasta da página aberta no quadro (tools/<pasta>/).
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var IC = function (n) { return window.FBIcone ? window.FBIcone(n) : ''; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // rótulo limpo: sem emojis/símbolos decorativos; quando só sobra símbolo, usa o title
  var ROT = {};
  function rotulo(el) {
    if (el.id && ROT[el.id]) return ROT[el.id];
    var t = (el.getAttribute('data-gl-rot') || el.innerText || el.textContent || '').replace(/[←-⇿⌀-➿⬀-⯿\u{1F000}-\u{1FAFF}️‍▦☰⬆✓✔]/gu, '').replace(/\s+/g, ' ').trim();
    if (t.length < 2) t = (el.getAttribute('title') || el.getAttribute('aria-label') || t).trim();
    return t;
  }
  function ativo(el) {
    return /(^|\s)(active|ativa|ativo|on|sel|selected)(\s|$)/.test(el.className || '') || el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true';
  }
  // visível para a ferramenta: nenhum ancestral com display:none (o nosso esconder é só visual, não conta)
  function liberado(el) {
    if (!el || el.disabled) return false;
    var w = el.ownerDocument.defaultView;
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      if (n.hidden || w.getComputedStyle(n).display === 'none') return false;
    }
    return true;
  }
  var todos = function (doc, sel) { return sel ? Array.prototype.slice.call(doc.querySelectorAll(sel)) : []; };
  function visivelSemDesativar(el) { var w = el.ownerDocument.defaultView; for (var n = el; n && n.nodeType === 1; n = n.parentElement) { if (n.hidden || w.getComputedStyle(n).display === 'none') return false; } return true; }
  // ícone que a própria ferramenta usa no botão (svg com <use href="#..."> vira um svg completo aqui fora do quadro)
  function icDoQuadro(el) {
    var sv = el && el.querySelector && el.querySelector('svg'); if (!sv) return '';
    var u = sv.querySelector('use'), ref = u && (u.getAttribute('href') || u.getAttribute('xlink:href'));
    if (!ref) return sv.outerHTML.replace('<svg', '<svg class="gl-ic"');
    var sym = el.ownerDocument.getElementById(ref.replace(/^#/, '')); if (!sym) return '';
    return '<svg class="gl-ic" viewBox="' + esc(sym.getAttribute('viewBox') || '0 0 24 24') + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + sym.innerHTML + '</svg>';
  }

  // ---------------------------------------------------------------- configuração por ferramenta
  // abas: grupos de abas (o primeiro com 2+ opções liberadas vai ao cabeçalho; com 1 só, a faixa some)
  // busca / selecao: campos espelhados; acoes: botões; ocultar: o que era o "segundo título"
  // 27/12/2026: naLinha = tudo fica logo à frente do título, na mesma linha (só desce se não couber); estilo 'pilula' = abas
  // na pílula de vidro com o fundo que desliza, igual à chave do tema; estado = selo de situação lido da página (texto + data-st);
  // comDesativado = botão desativado continua no cabeçalho (desativado), sem sumir e voltar
  var CFG = {
    'minhas-anotacoes': { abas: ['#viewBtnLista,#viewBtnKanban,#viewBtnEnviadas'], acoes: '#imprimirBtn', ocultar: '#topbar' },
    'chat': {
      busca: '#busca-conversas', icones: '#btn-notif', acoes: '#btn-nova-conversa, #btn-etiquetas-side',
      rotulos: { 'btn-nova-conversa': 'Nova conversa', 'btn-etiquetas-side': 'Etiquetas', 'btn-ver-arquivadas': 'Arquivadas' },
      abas: function (d) {
        var arq = d.getElementById('btn-ver-arquivadas'), vendoArq = !!(arq && ativo(arq));
        var r = todos(d, '#type-tabs > .type-tab').filter(liberado).map(function (b) {
          return { el: b, ativo: !vendoArq && ativo(b), antes: function () { if (arq && ativo(arq)) arq.click(); } };
        });
        if (arq && liberado(arq)) r.push({ el: arq, ativo: vendoArq, so: function () { if (!ativo(arq)) arq.click(); } });
        return r;
      },
      ocultar: '.sidebar-head-top, #type-tabs, .sidebar-actions-row', naLinha: true
    },
    // FB SAC (27/12/2026): o menu da tela (WhatsApp, Respostas rápidas, Painel gerencial, Operações, Laboratório de IA) à frente do
    // título, na pílula igual à chave do tema; cada botão é o da própria tela (abre a mesma janela, com as mesmas permissões)
    // 28/12/2026 (2): o ☰ foi para o fim da pílula e o menu ganhou os setores (com bolinha, quantidade e ✓), Números,
    // Testar atendimento e Avisos aos clientes; a linha de setores saiu da página.
    // 28/12/2026: o topo inteiro da página sobe para o cabeçalho do portal (a caixa de conversas começa logo abaixo do título):
    // ☰ (abre aqui fora o mesmo menu da página), Respostas rápidas, Histórico e Agora na pílula; Financeiro | Atendimento e o +
    // (novo contato) colados à direita; a situação da conexão pequena embaixo do título
    'fb-sac': {
      estilo: 'pilula', naLinha: true, ocultar: '.topo', sob: '#conexao', numeros: '#numeroSac > button[data-num]', mais: '#novoContato',
      menu: function (d) { return todos(d, '#menuSac [data-mi]').filter(function (b) { return !b.hidden && !b.disabled; }); },
      abas: function (d) {
        return todos(d, '#navSac > button').filter(liberado).map(function (b) {
          return b.id === 'menuSacBt' ? { el: b, ativo: ativo(b), soIcone: true, menu: true, so: function () { MENU.alternar(); } } : { el: b, ativo: ativo(b) };
        });
      }
    },
    // Assinaturas Digitais (27/12/2026): testar a conexão e a situação (ok ou não) à frente do título
    'zapsign-teste': { acoes: '#bt-plano', estado: '#st-conexao', naLinha: true, comDesativado: true },
    // Códigos de acesso (27/12/2026): seções na pílula igual à chave do tema e os botões da página, à frente do título
    'codigos': { estilo: 'pilula', naLinha: true, abas: ['#abas > button'], acoes: '#trancar, #novo' },
    'conferencia-emails': { abas: ['#abas > button'], ocultar: '#topo' },
    // Arquivos (02/01/2027): sem o segundo título; a busca e Links públicos na altura do título. As sugestões da busca continuam
    // na página (ela acha os clientes e processos) e abrem logo embaixo do campo daqui.
    'arquivos': { busca: '#busca-geral', sugestoes: '#sugest', acoes: '#b-links', icoNasAcoes: true, naLinha: true, larga: true, ocultar: '.topo' },
    'agenda-teste': { abas: ['#subnav > button'], encaixe: true },
    // "Sugestões" da Matriz (formulário antigo que manda e-mail) fica de fora: o portal já tem Escritório › Sugestões
    // Petições (02/01/2027): sem o segundo título; os botões da lista sobem para a linha do título
    'redacao': { acoes: '#v-lista > header .acoes > button', ocultar: '#v-lista > header', naLinha: true },
    'matriz-demandas': { abas: ['#modeTabs > .mode-tab'], acoes: '#syncRefreshBtn', icoAcoes: { syncRefreshBtn: 'refresh-cw' }, ocultar: 'header.masthead' },
    'peticoes': { abas: ['body > header .view-tabs > button'], ocultar: 'body > header' },
    // o Relatório de Cobranças só entra nesta barra quando não tem lugar próprio na lateral (hoje fica no Financeiro)
    'documentos': {
      abas: function (d) {
        var mora = window.__fbMenuCfg && window.__fbMenuCfg.menu().some(function (g) { return g.itens.some(function (x) { return x.f === 'documentos' && x.d === 'cobrancas'; }); });
        return todos(d, '#tipo-seg > button').filter(function (b) { return !b.disabled && !b.hidden && ((!mora && b.dataset.tipo === 'cobrancas') || b.style.display !== 'none'); })
          .map(function (b) { return { el: b, ativo: ativo(b) }; });
      },
      extras: [{ rot: 'Histórico', href: 'historico.html', icone: 'arrow-up-right' }],
      ocultar: '.card:has(> #tipo-seg), .gl-voltar, #gl-modelos', ocultarSempre: '.gl-voltar, #gl-modelos'
    },
    'contratos': {
      abas: function (d) {   // todos os tipos de documento + Contrato de associação, numa barra só
        var ger = d.querySelector('#ctr-subnav [data-sub="gerador"]'), assoc = d.querySelector('#ctr-subnav [data-sub="associacao"]');
        var noGerador = !ger || ativo(ger);
        var r = todos(d, '#tipo-seg > button').filter(liberado).map(function (b) {
          return { el: b, ativo: noGerador && ativo(b), antes: function () { if (ger && !ativo(ger)) ger.click(); } };
        });
        if (assoc && liberado(assoc)) r.push({ el: assoc, ativo: ativo(assoc) });
        return r;
      },
      ocultar: '#ctr-subnav, body > header, .card:has(> #tipo-seg)'
    },
    'calculadoras': { abas: ['main > .segmented > button'], ocultar: 'body > header' },
    'condominios': {
      quando: function (d) { return d.documentElement.classList.contains('fb-grupo'); },
      abas: ['#tabs-nav > button:not(.voltar-inicio)'], acoes: '[data-docs-enviar]', ocultar: 'header.topbar'
    },
    // na ocorrência aberta: data do julgamento, liberar, julgada e editar à frente do título; Resumo/Provas/Alegações/Decisão como abas
    'sessoes-julgamento': {
      selecao: '#sel-condo', abas: ['.passos > button', '.chips > .chip[data-condo]'],
      acoes: '[data-ir="ementario"], [data-ir="conselheiros"], #nova-ocorrencia, label.btn:has(> #importar), #oc-data, #oc-liberar, #oc-recolher, #oc-realizada, #oc-desfazer, .barra > [data-editar]',
      ocultar: 'body > header, .seletor-condo, .chips:has(> .chip[data-condo]), .barra:has(> #oc-data)'
    },
    'noticias': { abas: ['header .toolbar .chip'], acoes: '#refreshBtn', ocultar: 'body > header' },
    'sugestoes': { abas: ['header .toolbar .chip'], ocultar: 'body > header' },
    'numeros-escritorio': { abas: ['.tabnav-inner > .tab-btn'], ocultar: 'body > header h1, body > header .sub, body > header .brand-logo, nav.tabnav' },
    'remuneracao': { abas: ['#abas > button'] },
    'organograma': { acoes: '#btn-sync, #btn-add', ocultar: 'body > header' },
    'monitor-pcs': { ocultar: 'main > h1' },
    // 31/12/2026: toda aba com sub-abas mostra todas elas à frente do título (igual ao FBJUR)
    'treinamentos': {
      abas: function (d) {   // na tela de cartões a barra própria ainda está escondida: o clique vai no cartão, que abre tudo
        var hub = d.getElementById('hub-view'), noHub = !!hub && d.defaultView.getComputedStyle(hub).display !== 'none';
        return todos(d, '#subtabs-nav > button[data-subtab-id]').filter(function (b) { return b.style.display !== 'none'; }).map(function (b) {
          var cartao = noHub ? d.querySelector('#hub-view [data-goto="' + b.dataset.subtabId + '"]') : null;
          return { el: b, ativo: !noHub && ativo(b), so: function () { (cartao || b).click(); } };
        });
      },
      ocultar: '#subtabs-nav'
    },
    'sistemas': { abas: ['#subtabs-nav > button'], ocultar: '#subtabs-nav' },
    'financeiro': { abas: ['#ptabs > button'], abas2: '#pchips > a', ocultar: '#ptabs' },
    'academia-teste': { abas: ['#side-nav > button'], acoes: '#btn-reset-demo', ocultar: '#sidebar' },
    'gestao': {
      abas: ['#subtabs-nav > button[data-subtab-id]', '.panel.active #cp-inner-nav > button'],
      acoes: '.panel.active .mod-head button, .panel.active .mod-head label.btn, #colab-acoes button',
      ocultar: '.panel.active > .frame-toolbar'
    }
  };
  // ícone de cada sub-aba (modelo G, 11/12/2026): pelo nome da aba; aba sem ícone conhecido fica só com o texto
  var ICONE_ABA = {
    'agenda': 'calendar-days', 'tarefas': 'list-checks', 'clientes': 'users-round', 'processos e casos': 'briefcase-business', 'publicacoes': 'newspaper',
    'relatorios': 'chart-column', 'relatorio': 'chart-column', 'relatorios condominiais': 'chart-column',
    'todos': 'inbox', 'todas': 'inbox', 'nao lidas': 'mail', 'arquivadas': 'archive',
    'lista': 'list', 'kanban': 'square-kanban', 'enviadas': 'send', 'enviados': 'send',
    'direito geral': 'scale', 'direito condominial': 'building-2',
    'atividade': 'list-checks', 'responsavel': 'user-round', 'revisor/orientador': 'user-check', 'calculadora de prazo': 'calculator',
    'prazo por tribunal': 'landmark', 'como usar': 'circle-help', 'calendario': 'calendar-days',
    'formatar peticao': 'file-text', 'formatar parecer': 'file-pen-line', 'formatar notificacao': 'megaphone', 'formatar termo': 'file-signature', 'nomenclatura': 'tags',
    'procuracao': 'file-signature', 'substabelecimento': 'arrow-left-right', 'declaracao de hipossuficiencia': 'file-check', 'termo de repasse': 'hand-coins',
    'recibo': 'receipt-text', 'carta de preposicao': 'id-card', 'peticao de ciencia': 'eye', 'relatorio de cobrancas': 'file-chart-column',
    'informativo (whatsapp)': 'messages-square', 'historico': 'history',
    'contrato - pessoa fisica': 'user-round', 'contrato - pessoa juridica': 'building-2', 'contrato - condominio': 'building',
    'proposta - pessoa fisica/juridica': 'handshake', 'proposta - condominio': 'clipboard-list', 'contrato de associacao': 'users',
    'calculadora': 'calculator', 'calculadoras': 'calculator', 'parcelas (price)': 'list-ordered', 'descobrir os juros': 'percent', 'condominio': 'building-2', 'debito em atraso': 'clock-alert',
    'simples x compostos': 'trending-up', 'converter taxa': 'arrow-left-right',
    'clientes/calculadoras': 'users-round', 'comece por aqui': 'flag', 'pops': 'book-open', 'astrea': 'scale', 'brcondos': 'building-2', 'almahcondos': 'building-2',
    'almahcondo': 'building-2', 'notificacoes': 'bell', 'gerar notificacao': 'file-plus', 'fluxos': 'workflow',
    'colaboradores': 'users', 'rescisoes': 'file-text', 'patrimonio': 'package', 'controle de compras': 'shopping-cart', 'senhas diversas': 'key-round', 'senhas restritas': 'lock',
    'pagamentos': 'wallet', 'holerites e guias': 'receipt-text', 'lista de compras': 'clipboard-list', 'compras recebidas': 'package-check',
    'manual': 'book-open', 'videos': 'video', 'documentos': 'files', 'e-mail': 'mail', 'digisac': 'messages-square', 'zapsign': 'file-signature',
    'tribunais': 'landmark', 'contatos uteis': 'contact-round',
    'visao geral': 'layout-grid', 'qualidade de cadastro': 'badge-check', 'agenda - astrea': 'calendar-days',
    'abertas': 'lightbulb', 'implantadas e excluidas': 'circle-check',
    'conferencia': 'mail-check', 'lancamento do mes': 'calendar-clock', 'pessoas e cargos': 'users', 'cargos e percentuais': 'percent',
    'resumo': 'file-text', 'provas': 'paperclip', 'alegacoes do morador': 'message-square-text', 'decisao': 'gavel',
    'dados': 'info', 'fatos e fundamentos': 'scale', 'arquivos': 'paperclip', 'decisao e ementa': 'gavel',
    'usuarios': 'users', 'abas': 'panels-top-left',
    'codigos': 'key-round', 'quem tem acesso': 'user-check', 'registro': 'history'
  };
  function chaveAba(t) {
    return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[—–]/g, '-').replace(/×/g, 'x')
      .replace(/^\s*\d+\s*/, '').replace(/\s+/g, ' ').trim();
  }
  function icAba(el, rot) {
    var n = ICONE_ABA[chaveAba(rot)] || (el && el.hasAttribute && el.hasAttribute('data-condo') ? 'building-2' : '');
    return n && window.FB_ICONES && window.FB_ICONES[n] ? IC(n) : '';
  }
  // Administração (mesma página da casca). 27/12/2026: as seções (Minha conta, Usuários, Abas, Organizar menu...) ficam à
  // frente do título, na pílula igual à chave do tema. v433: todas com ícone e nome, numa faixa larga embaixo do título, em
  // duas linhas (dia a dia em cima, configurações embaixo); o último traço entre os blocos vira a quebra de linha.
  var ADMIN = {
    estilo: 'pilula', naLinha: true, compacta: true, ocultar: '#admin-view .rt-config-barra',
    abas: function (d) {
      return todos(d, '#admin-view .admin-subtabs > button').filter(liberado).map(function (b) {
        var ant = b.previousElementSibling;
        while (ant && ant.tagName === 'BUTTON' && !liberado(ant)) ant = ant.previousElementSibling;
        return { el: b, ativo: ativo(b), sep: !!(ant && ant.classList.contains('rt-config-sep')), pend: b.classList.contains('rt-pend') };
      });
    }
  };

  // 28/12/2026: seção da Administração que é outra ferramenta (Senhas, Segurança...) aberta pela pílula: a pílula continua à
  // frente do título, com essa seção acesa; tocar noutra seção da página da Administração (Usuários, Abas...) volta para ela
  function lerAdminFora(c) {
    var ok = function (b) { return !b.hidden && !b.disabled && b.style.display !== 'none'; };
    var abrirAdm = function () { var P0 = window.__fbPortal; if (P0 && P0.ativa() !== '__admin__') P0.selectTab('__admin__'); };
    var abas = todos(document, '#admin-view .admin-subtabs > button').filter(ok).map(function (b) {
      var ant = b.previousElementSibling;
      while (ant && ant.tagName === 'BUTTON' && !ok(ant)) ant = ant.previousElementSibling;
      var naPagina = !!b.dataset.sub || b.id === 'rt-adm-org-bt' || b.classList.contains('rt-pend');
      return { el: b, ativo: b === c.botao, sep: !!(ant && ant.classList.contains('rt-config-sep')), pend: b.classList.contains('rt-pend'), antes: naPagina ? abrirAdm : null };
    });
    return { abas: abas, acoes: [], icones: [], busca: null, sel: null, extras: [], ctx: { doc: document, pasta: '__admin__' }, estado: null, naLinha: true, pilula: true, compacta: true, icoAcoes: {} };
  }
  // 31/12/2026: ferramenta dividida em seções (Condomínios e Gestão: cada seção era uma página da lateral e o topo só mostrava as
  // abas da seção aberta). As seções liberadas vêm de layout-menu.js e ficam na barra à frente do título; as abas e os
  // botões da seção aberta vão para a linha de baixo. O clique abre pelo mesmo caminho da lateral (mesmas permissões).
  var BT_SECAO = {};
  function secoes() { return (window.__fbSecoes && !(window.__fbAdmCtx && window.__fbAdmCtx.atual()) && window.__fbSecoes()) || []; }
  function lerSecoes(l, ctx) {
    var r = vazio(); r.ctx = ctx;
    r.abas = l.map(function (s) {
      var b = BT_SECAO[s.chave] || (BT_SECAO[s.chave] = document.createElement('button'));
      if (b.textContent !== s.rot) b.textContent = s.rot;
      return { el: b, ativo: s.ativo, so: s.abrir };
    });
    return r;
  }
  function vazio() { return { abas: [], acoes: [], icones: [], busca: null, sel: null, extras: [], ctx: null, estado: null, naLinha: false, pilula: false, compacta: false, icoAcoes: {} }; }

  // ---------------------------------------------------------------- leitura da página aberta
  var E = { doc: null, obs: null, sinal: '', itens: [], timer: null, pol: null };
  var E2 = { sinal: '', itens: null, pol: null };   // segunda linha: botões da seção aberta pela pílula da Administração
  function quadroAtivo() {
    var P = window.__fbPortal; if (!P || !P.ativa) return null;
    var id = P.ativa(); if (!id || id === '__home__') return null;
    if (id === '__admin__') return { doc: document, cfg: ADMIN, pasta: '__admin__' };
    var f = P.quadro(id), d = null; try { d = f && f.contentDocument; } catch (e) {}
    if (!d || !d.body) return null;
    var m = /\/tools\/([^/]+)\//.exec(d.location.pathname); var pasta = m ? m[1] : '';
    return { doc: d, cfg: CFG[pasta] || null, pasta: pasta, quadro: f };
  }
  function estiloNoQuadro(d) {
    if (d === document || d.getElementById('gl-ponte-css')) return;
    var s = d.createElement('style'); s.id = 'gl-ponte-css';
    // escondido só visualmente: a ferramenta continua lendo/mostrando os controles como antes (estados, permissões)
    s.textContent = '.gl-na-casca{position:absolute!important;width:1px!important;height:1px!important;min-height:0!important;overflow:hidden!important;clip:rect(0 0 0 0)!important;'
      + 'clip-path:inset(50%)!important;visibility:hidden!important;margin:0!important;padding:0!important;border:0!important;white-space:nowrap!important;}'
      + '.gl-sumir-casca{display:none!important;}';
    (d.head || d.documentElement).appendChild(s);
  }
  function grupoDeAbas(d, cfg) {
    if (typeof cfg.abas === 'function') return cfg.abas(d);
    var fora = function (b) { return !(cfg.semAbas && b.matches(cfg.semAbas)); };
    var g = (cfg.abas || []).map(function (sel) { return todos(d, sel).filter(liberado).filter(fora).map(function (b) { return { el: b, ativo: ativo(b) }; }); });
    return g.filter(function (x) { return x.length >= 2; })[0] || [];
  }
  // 27/12/2026: a ferramenta às vezes esconde a própria barra ao trocar de tela (ex.: Contratos › Contrato de associação esconde
  // os tipos de contrato) e a pílula ficava com uma opção só e sumia, sem caminho de volta. Agora, se sobrar menos de 2
  // opções, a pílula continua com as últimas que a pessoa via, desde que esses botões ainda existam na página e não tenham
  // sido escondidos eles mesmos (botão tirado ou escondido por permissão sai da lista). Só a opção da tela atual fica acesa.
  var MEM = { doc: null, pasta: '', abas: null };
  function proprioVisivel(el) {
    if (!el || !el.isConnected || el.disabled || el.hidden) return false;
    return el.ownerDocument.defaultView.getComputedStyle(el).display !== 'none';
  }
  function lembrarAbas(q, abas) {
    if (MEM.doc !== q.doc || MEM.pasta !== q.pasta) { MEM.doc = q.doc; MEM.pasta = q.pasta; MEM.abas = null; }
    if (abas.length >= 2) { MEM.abas = abas; return abas; }
    if (!MEM.abas || !MEM.abas.every(function (a) { return proprioVisivel(a.el); })) { MEM.abas = null; return abas; }
    return MEM.abas.map(function (a) {
      var agora = abas.filter(function (x) { return x.el === a.el; })[0];
      return Object.assign({}, a, { ativo: !!(agora && agora.ativo) });
    });
  }
  function ler() {
    var q = quadroAtivo(); var it = { abas: [], acoes: [], icones: [], busca: null, sel: null, extras: [], ctx: q, estado: null, naLinha: false, pilula: false, compacta: false, sob: null, nums: [], mais: null, menu: null };
    if (!q || !q.cfg) return it;
    var d = q.doc, c = q.cfg;
    if (c.ocultarSempre) todos(d, c.ocultarSempre).forEach(function (x) { x.classList.add('gl-sumir-casca'); });
    ROT = c.rotulos || {};
    if (c.quando && !c.quando(d)) return it;
    estiloNoQuadro(d);
    // com as seções da ferramenta na barra (secoes), há sempre caminho de volta: não precisa lembrar as abas de antes
    it.abas = secoes().length > 1 ? grupoDeAbas(d, c) : lembrarAbas(q, grupoDeAbas(d, c));
    // grupos com uma opção só (já aberta) não precisam de faixa nenhuma
    (typeof c.abas === 'function' ? [] : (c.abas || [])).forEach(function (sel) {
      var g = todos(d, sel).filter(liberado); if (g.length) g.forEach(function (b) { if (b.parentElement) b.parentElement.classList.add('gl-na-casca'); });
    });
    if (c.busca) { var b = d.querySelector(c.busca); if (b && liberado(b)) { it.busca = b; b.classList.add('gl-na-casca'); } }
    if (c.selecao) { var s = d.querySelector(c.selecao); if (s && liberado(s)) it.sel = s; }
    it.icones = todos(d, c.icones).filter(liberado);
    it.icones.forEach(function (a) { a.classList.add('gl-na-casca'); });
    it.acoes = todos(d, c.acoes).filter(c.comDesativado ? function (a) { return liberado(a) || (a.disabled && visivelSemDesativar(a)); } : liberado);
    it.acoes.forEach(function (a) { a.classList.add('gl-na-casca'); });
    if (c.estado) { var st = d.querySelector(c.estado); if (st) { it.estado = { txt: (st.textContent || '').trim(), st: st.getAttribute('data-st') || '', tit: st.getAttribute('title') || '' }; st.classList.add('gl-na-casca'); } }
    it.naLinha = !!c.naLinha; it.pilula = c.estilo === 'pilula'; it.compacta = !!c.compacta;
    if (window.__fbSoPagina && window.__fbSoPagina()) { it.abas = []; it.soPagina = true; }
    if (c.ocultar) todos(d, c.ocultar).forEach(function (x) { x.classList.add('gl-na-casca'); });
    it.extras = it.soPagina ? [] : c.extras || [];
    it.icoAcoes = c.icoAcoes || {}; it.icoNasAcoes = !!c.icoNasAcoes; it.larga = !!c.larga;
    it.sugestoes = it.busca && c.sugestoes ? d.querySelector(c.sugestoes) : null;
    // sob = situação pequena embaixo do título; numeros = segunda pílula à direita; mais = botão redondo à direita; menu = itens do ☰
    if (c.sob) { var sb = d.querySelector(c.sob); if (sb && (sb.textContent || '').trim()) it.sob = { txt: sb.textContent.trim(), st: sb.getAttribute('data-st') || '' }; }
    if (c.numeros) it.nums = todos(d, c.numeros).filter(liberado).map(function (b) { return { el: b, ativo: ativo(b), cor: b.getAttribute('data-cor') || '', qtd: b.getAttribute('data-qtd') || '' }; });
    if (c.mais) { var mx = d.querySelector(c.mais); if (mx && liberado(mx)) it.mais = mx; }
    if (c.menu) it.menu = c.menu(d);
    return it;
  }

  // ---------------------------------------------------------------- desenho no cabeçalho
  function caixa() { return $('gl-cab-ext'); }
  function caixa2() {
    var x = $('gl-cab-ext2'); if (x) return x;
    var c1 = caixa(); if (!c1 || !c1.parentNode) return null;
    x = document.createElement('div'); x.id = 'gl-cab-ext2'; x.className = 'gl-cab-ext gl-cab-ext2';
    c1.parentNode.insertBefore(x, c1.nextSibling);
    return x;
  }
  function estadoDe(alvo) {
    var c1 = caixa(), c2 = $('gl-cab-ext2');
    if (c1 && c1.contains(alvo)) return E;
    if (c2 && c2.contains(alvo)) return E2;
    return null;
  }
  function sinal(it) {
    return JSON.stringify([it.pilula, it.compacta, it.estado, it.abas.map(function (a) { return [rotulo(a.el), a.ativo, !!a.sep]; }), it.acoes.map(function (a) { return [rotulo(a), a.className, !!a.disabled]; }),
      it.busca ? [it.busca.placeholder] : 0, it.icones.map(function (a) { return [a.title, a.className, a.innerHTML.length]; }), it.sel ? [it.sel.value, it.sel.options.length, it.sel.innerText.length] : 0, it.extras.map(function (x) { return x.rot; }),
      it.sob || 0, (it.nums || []).map(function (a) { return [rotulo(a.el), a.ativo, a.cor, a.qtd]; }), it.mais ? rotulo(it.mais) : 0, it.abas.map(function (a) { return !!a.soIcone; })]);
  }
  function principal(a) { return /(^|\s)(primary|btn-primary)(\s|$)/.test(a.className) || ['nova-ocorrencia', 'btn-add', 'oc-liberar', 'btn-nova-conversa', 'b-links', 'b-nova', 'b-pdf-lista'].indexOf(a.id) >= 0; }
  function desenhar(it, cx, st) {
    if (cx === undefined) cx = caixa(); st = st || E; if (!cx) return;
    var s = sinal(it);
    st.itens = it;
    if (st === E) cx.classList.toggle('gl-larga', !!it.larga);
    if (s === st.sinal) { if (it.busca && (it.sugestoes || document.activeElement !== cx.querySelector('.gl-ext-busca input'))) { var bi = cx.querySelector('.gl-ext-busca input'); if (bi && bi.value !== it.busca.value) bi.value = it.busca.value; } return; }
    st.sinal = s;
    var h = '';
    if (it.busca) h += '<label class="gl-ext-busca">' + IC('search') + '<input type="search" aria-label="' + esc(it.busca.placeholder || 'Buscar') + '" placeholder="' + esc(it.busca.placeholder || 'Buscar') + '" value="' + esc(it.busca.value) + '"></label>';
    // botões só de ícone da ferramenta (ex.: o sino do Chat), ao lado da busca
    h += it.icones.map(function (a, i) {
      var t = a.getAttribute('title') || a.getAttribute('aria-label') || rotulo(a), sv = a.querySelector('svg');
      return '<button type="button" class="gl-ext-ic' + (/(^|\s)muted(\s|$)/.test(a.className) ? ' apagado' : '') + '" data-c="' + i + '" title="' + esc(t) + '" aria-label="' + esc(t) + '">' + (sv ? sv.outerHTML : esc(rotulo(a))) + '</button>';
    }).join('');
    if (it.sel) h += '<label class="gl-ext-sel"><span class="gl-sr">' + esc(((it.sel.labels && it.sel.labels[0]) || {}).textContent || 'Escolher') + '</span><select>' + it.sel.innerHTML + '</select></label>';
    if (it.abas.length || it.extras.length) {
      var ultSep = -1; if (it.compacta) it.abas.forEach(function (a, i) { if (a.sep && i) ultSep = i; });
      h += '<div class="gl-ext-abas' + (it.pilula ? ' gl-ext-pilula' : '') + (it.compacta ? ' gl-pil-larga' : '') + '" role="tablist" aria-label="Seções desta página">' + (it.pilula ? '<span class="gl-pil-pol" aria-hidden="true"></span>' : '') + it.abas.map(function (a, i) {
        var ic = it.pilula ? (icDoQuadro(a.el) || icAba(a.el, rotulo(a.el))) : icAba(a.el, rotulo(a.el)), r = rotulo(a.el);
        // compacta: o nome fica no title e no aria-label (só a seção aberta mostra o nome na pílula)
        var nome = it.compacta || a.soIcone ? ' title="' + esc(r) + '" aria-label="' + esc(r) + '"' : '';
        if (a.menu) nome += ' aria-haspopup="menu" aria-expanded="' + MENU.aberto() + '" data-menu="1"';
        return (a.sep && i ? '<span class="gl-pil-sep' + (i === ultSep ? ' gl-pil-quebra' : '') + '" aria-hidden="true"></span>' : '') + '<button type="button" role="tab" data-i="' + i + '" aria-selected="' + a.ativo + '" tabindex="' + (a.ativo ? 0 : -1) + '" class="' + (a.ativo ? 'active' : '') + (a.pend ? ' gl-pil-pend' : '') + '"' + nome + (nome ? '' : ' title="' + esc(r) + '"') + '>' + ic + (a.soIcone ? '' : '<span>' + esc(r) + '</span>') + '</button>';
      }).join('') + it.extras.map(function (x, i) {
        return '<a class="gl-ext-link" data-x="' + i + '" href="' + esc(x.href) + '" target="_blank" rel="noopener">' + icAba(null, x.rot) + '<span>' + esc(x.rot) + '</span>' + (x.icone ? IC(x.icone, 'gl-ext-seta') : '') + '</a>';
      }).join('') + '</div>';
    }
    if (it.acoes.length) h += '<div class="gl-ext-acoes">' + it.acoes.map(function (a, i) {
      var arq = a.tagName === 'LABEL' && a.querySelector('input[type=file]'), ic = a.id && it.icoAcoes[a.id];
      if (ic) return '<button type="button" data-a="' + i + '" class="gl-ext-ic" title="' + esc(rotulo(a)) + '" aria-label="' + esc(rotulo(a)) + '">' + IC(ic) + '</button>';
      return '<button type="button" data-a="' + i + '" class="' + (principal(a) ? 'gl-primario' : 'gl-secundario') + '"' + (arq ? ' data-arquivo="1"' : '') + (a.disabled ? ' disabled' : '') + ' title="' + esc(a.title || rotulo(a)) + '">' + (it.icoNasAcoes ? icDoQuadro(a) : '') + esc(rotulo(a)) + '</button>';
    }).join('') + '</div>';
    if (it.estado && it.estado.txt) {
      var ics = { ok: 'circle-check', erro: 'circle-alert', espera: 'loader-circle' };
      h += '<span class="gl-ext-estado" data-st="' + esc(it.estado.st) + '" role="status"' + (it.estado.tit ? ' title="' + esc(it.estado.tit) + '"' : '') + '>' + (ics[it.estado.st] ? IC(ics[it.estado.st]) : '') + '<span>' + esc(it.estado.txt) + '</span></span>';
    }
    if ((it.nums && it.nums.length > 1) || it.mais) {
      var nAt = (it.nums || []).filter(function (a) { return a.ativo; })[0];
      h += '<div class="gl-ext-dir">';
      if (it.nums && it.nums.length > 1) h += '<div class="gl-ext-abas gl-ext-pilula gl-ext-num" role="tablist" aria-label="Número do WhatsApp" data-cor="' + esc(nAt ? nAt.cor : '') + '"><span class="gl-pil-pol" aria-hidden="true"></span>' + it.nums.map(function (a, i) {
        return '<button type="button" role="tab" data-n="' + i + '" data-cor="' + esc(a.cor) + '" aria-selected="' + a.ativo + '" tabindex="' + (a.ativo ? 0 : -1) + '" class="' + (a.ativo ? 'active' : '') + '" title="' + esc(a.el.getAttribute('title') || '') + '">' + icDoQuadro(a.el) + '<span>' + esc(rotulo(a.el)) + '</span>' + (a.qtd ? '<b class="gl-num-qtd" title="' + esc(a.qtd) + (a.qtd === '1' ? ' conversa' : ' conversas') + ' sem resposta">' + esc(a.qtd) + '</b>' : '') + '</button>';
      }).join('') + '</div>';
      if (it.mais) h += '<button type="button" class="gl-ext-mais" data-m="1" title="' + esc(it.mais.getAttribute('title') || rotulo(it.mais)) + '" aria-label="' + esc(it.mais.getAttribute('aria-label') || rotulo(it.mais)) + '">' + IC('plus') + '</button>';
      h += '</div>';
    }
    if (st === E) sobTitulo(it.sob);
    var polAntes = st.pol;
    cx.innerHTML = h;
    cx.classList.toggle('on', !!h);
    var ab = cx.querySelector('.gl-ext-abas'); if (ab && !ab.querySelector('[tabindex="0"]')) { var p = ab.querySelector('[role=tab]'); if (p) p.tabIndex = 0; }
    if (it.sel) { var sv = cx.querySelector('.gl-ext-sel select'); sv.value = it.sel.value; }
    // links do cabeçalho apontam para a pasta da ferramenta aberta
    Array.prototype.forEach.call(cx.querySelectorAll('.gl-ext-link'), function (l) {
      try { l.href = new URL(it.extras[+l.dataset.x].href, it.ctx.doc.location.href).href; } catch (e) {}
    });
    if (st === E) modoAbas();
    polegar(polAntes, cx, st);
  }
  // pílula (27/12/2026): o fundo branco desliza até a opção ativa, com a mesma mola da chave do tema. Depois de redesenhar o
  // cabeçalho, parte de onde estava e vai até a nova opção.
  function polegar(de, cx, st) {
    if (cx === undefined) cx = caixa(); st = st || E; if (!cx) return;
    // 28/12/2026: pode haver mais de uma pílula (FB SAC: seções e Financeiro | Atendimento); cada uma guarda a sua posição
    var novo = [];
    Array.prototype.forEach.call(cx.querySelectorAll('.gl-ext-pilula'), function (ab, k) {
      var pol = ab.querySelector(':scope > .gl-pil-pol'); if (!pol) { novo.push(null); return; }
      var at = ab.querySelector(':scope > [role=tab].active');
      if (!at) { pol.style.opacity = '0'; novo.push(null); return; }
      var alvo = { x: at.offsetLeft, w: at.offsetWidth, y: ab.classList.contains('gl-pil-larga') ? at.offsetTop - pol.offsetTop : 0 }, d0 = de && de[k];
      var por = function (v) { pol.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px)'; pol.style.width = v.w + 'px'; };
      pol.style.opacity = '1';
      if (d0 && (d0.x !== alvo.x || d0.w !== alvo.w || d0.y !== alvo.y)) {
        pol.style.transition = 'none'; por(d0); void pol.offsetWidth; pol.style.transition = ''; por(alvo);
      } else { pol.style.transition = 'none'; por(alvo); void pol.offsetWidth; pol.style.transition = ''; }
      novo.push(alvo);
    });
    st.pol = novo.length ? novo : null;
  }
  // situação pequena embaixo do título (FB SAC: "Conectado · API oficial da Meta"), lida da página (texto + data-st)
  function sobTitulo(s) {
    var el = $('gl-cab-sub'), cab = $('gl-cab');
    if (!s || !s.txt) { if (el) el.parentNode.removeChild(el); if (cab) cab.classList.remove('gl-com-sub'); return; }
    if (!el) { var h1 = $('gl-cab-tit'); if (!h1 || !h1.parentNode) return; el = document.createElement('div'); el.id = 'gl-cab-sub'; el.className = 'gl-cab-sub'; el.setAttribute('role', 'status'); h1.parentNode.insertBefore(el, h1.nextSibling); }
    el.setAttribute('data-st', s.st); if (el.textContent !== s.txt) el.textContent = s.txt;
    if (cab) cab.classList.add('gl-com-sub');
  }
  // menu de três tracinhos (FB SAC, 28/12/2026): a página tem o próprio menu, escondido junto com o topo dela. Aqui fora ele
  // abre embaixo do ☰ do cabeçalho com os mesmos itens, e cada item clica o botão real da página (mesmas permissões e janelas).
  var MENU = (function () {
    var el = null, itens = [], timer = 0;
    var botao = function () { return document.querySelector('#gl-cab-ext [data-menu]'); };
    var aberto = function () { return !!(el && el.classList.contains('aberto')); };
    function fechar(foco) {
      if (!aberto()) return;
      el.classList.remove('aberto'); el.classList.add('saindo');
      var b = botao(); if (b) b.setAttribute('aria-expanded', 'false');
      clearTimeout(timer); timer = setTimeout(function () { if (!aberto()) { el.hidden = true; el.classList.remove('saindo'); } }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150);
      if (foco && b) b.focus();
    }
    function ligar() {
      el.addEventListener('click', function (ev) {
        var t = ev.target.closest('[data-mi]'); if (!t) return;
        var x = itens[+t.dataset.mi]; fechar(false); if (x) x.click(); agendar(60); setTimeout(sincronizar, 400);
      });
      el.addEventListener('keydown', function (ev) {
        var l = [].slice.call(el.querySelectorAll('[data-mi]')), i = l.indexOf(document.activeElement), k = ev.key;
        if (k === 'Escape') { ev.preventDefault(); fechar(true); }
        else if (k === 'Tab') fechar(false);
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(k) >= 0 && l.length) {
          ev.preventDefault(); l[k === 'Home' ? 0 : k === 'End' ? l.length - 1 : (i + (k === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus();
        }
      });
      document.addEventListener('pointerdown', function (ev) { if (aberto() && !el.contains(ev.target) && !(ev.target.closest && ev.target.closest('[data-menu]'))) fechar(false); }, true);
      window.addEventListener('blur', function () { fechar(false); });   // clique dentro da página (outro documento)
      window.addEventListener('resize', function () { fechar(false); });
    }
    function abrir() {
      var b = botao(); itens = (E.itens && E.itens.menu) || []; if (!b || !itens.length) return;
      if (!el) { el = document.createElement('div'); el.id = 'gl-menu-ext'; el.className = 'gl-menu-ext'; el.setAttribute('role', 'menu'); el.hidden = true; document.body.appendChild(el); ligar(); }
      el.setAttribute('aria-label', b.getAttribute('aria-label') || 'Mais opções');
      // 28/12/2026 (2): itens de escolha (setores do FB SAC) vêm com a bolinha da cor, a quantidade e o ✓ do que está marcado;
      // data-grupo põe o título do grupo antes do item. O menu rola por dentro quando não cabe embaixo do botão.
      el.innerHTML = itens.map(function (x, i) {
        var radio = x.getAttribute('role') === 'menuitemradio', marcado = x.getAttribute('aria-checked') === 'true';
        var ponto = x.getAttribute('data-ponto'), grupo = x.getAttribute('data-grupo'), qtd = x.querySelector('.qtd');
        var ic = ponto ? '<span class="gl-menu-ponto' + (ponto === 'todos' ? ' todos' : '') + '"' + (/^#[0-9a-f]{3,8}$/i.test(ponto) ? ' style="background:' + ponto + '"' : '') + '></span>' : icDoQuadro(x);
        return (i && x.hasAttribute('data-sep') ? '<span class="gl-menu-sep" role="separator"></span>' : '') +
          (grupo ? '<div class="gl-menu-grupo" aria-hidden="true">' + esc(grupo) + '</div>' : '') +
          '<button type="button" role="' + (radio ? 'menuitemradio" aria-checked="' + marcado : 'menuitem') + '" data-mi="' + i + '">' + ic + '<span class="gl-menu-rot">' + esc(rotulo(x)) + '</span>' +
          (qtd ? '<span class="gl-menu-qtd">' + esc(qtd.textContent) + '</span>' : '') +
          (radio ? '<svg class="gl-menu-marca" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>' : '') + '</button>';
      }).join('');
      clearTimeout(timer); el.classList.remove('saindo'); el.hidden = false;
      var r = b.getBoundingClientRect();
      el.style.maxHeight = Math.max(180, window.innerHeight - r.bottom - 16) + 'px';
      el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - el.offsetWidth - 8)) + 'px'; el.style.top = (r.bottom + 8) + 'px';
      void el.offsetWidth; el.classList.add('aberto'); b.setAttribute('aria-expanded', 'true');
      var f = el.querySelector('[data-mi]'); if (f) f.focus();
    }
    return { alternar: function () { if (aberto()) fechar(false); else abrir(); }, fechar: fechar, aberto: aberto };
  })();
  // modelo G: as abas de pasta ficam à direita do título; se não couberem numa linha, espremerem a descrição ou dividirem
  // o espaço com busca e botões,
  // descem para uma linha só delas, embaixo da descrição. Mede sempre a partir da posição à direita (sem vaivém).
  var DESK_ABAS = window.matchMedia('(min-width:861px)');
  function modoAbas() {
    var cab = $('gl-cab'); if (!cab) return;
    var ab = cab.querySelector('.gl-ext-abas'), linha = false;
    var junto = DESK_ABAS.matches && !!(E.itens && E.itens.naLinha);
    if (cab.classList.contains('gl-ext-junto') !== junto) cab.classList.toggle('gl-ext-junto', junto);
    if (junto) {
      // logo à frente do título: só desce para a linha de baixo quando não cabe (os itens quebrariam a linha)
      cab.classList.remove('gl-abas-linha');
      var cx = $('gl-cab-ext'), filhos = cx ? [].slice.call(cx.children) : [];
      if (ab) filhos = filhos.concat([].slice.call(ab.querySelectorAll('[role=tab],.gl-ext-link')));
      // desceu = começa depois do pé do primeiro (a folga da moldura da pílula não conta)
      var t0 = filhos.length ? filhos[0].getBoundingClientRect().bottom : 0;
      linha = !!E.itens.compacta || filhos.some(function (x) { return x.getBoundingClientRect().top > t0 - 4; }) || (!!cx && cx.scrollWidth > cx.clientWidth + 1);
    } else if (DESK_ABAS.matches && ab && ab.children.length) {
      cab.classList.remove('gl-abas-linha');
      var t = ab.querySelectorAll('[role=tab],.gl-ext-link'), topo = function (x) { return x.getBoundingClientRect().top; };
      if (!t.length) t = ab.children;
      var intro = $('gl-cab-intro'), alt = intro ? intro.getBoundingClientRect().height : 0;
      var lh = intro ? (parseFloat(getComputedStyle(intro).lineHeight) || 21) : 21;
      linha = ab.parentNode.children.length > 1 || topo(t[t.length - 1]) > topo(t[0]) + 4 || (!!intro && !!intro.textContent.trim() && alt > lh * 1.5);
    }
    if (cab.classList.contains('gl-abas-linha') !== linha) cab.classList.toggle('gl-abas-linha', linha);
  }
  // v477: F&B-Jur com tudo na linha do título. A página sobe até o topo do quadro e a primeira linha dela (filtros e botões, que
  // continuam sendo os da página) começa depois do título e das abas. Mede o que cabe: abas com nome; só ícones; ícones e
  // filtros com nomes curtos; sem a estrela; e, por fim, a aba aberta também só com o ícone. Se nem assim couber, volta o desenho em duas linhas.
  var ENC = { q: null, sinal: '' };
  function soltarEncaixe() {
    if (!ENC.q) return; var q = ENC.q, cab = $('gl-cab'); ENC.q = null; ENC.sinal = '';
    q.classList.remove('gl-enc-q'); try { q.contentDocument.documentElement.classList.remove('gl-enc', 'gl-curto', 'gl-min'); } catch (e) {}
    if (cab) cab.classList.remove('gl-enc', 'gl-enc-ic', 'gl-enc-min', 'gl-enc-so', 'gl-enc-sob');
  }
  function encaixar(q) {
    var cab = $('gl-cab'), ext = $('gl-cab-ext'), f = q && q.quadro;
    if (!f || !cab || !q.cfg || !q.cfg.encaixe || !DESK_ABAS.matches) return soltarEncaixe();
    if (ENC.q && ENC.q !== f) soltarEncaixe();
    var d = q.doc, h = d.documentElement, topo = d.querySelector('#pag > .topo'); if (!topo || h.classList.contains('fb-cel')) return soltarEncaixe();
    // janela aberta na página: o título fica atrás dela, como o resto
    cab.classList.toggle('gl-enc-sob', !!d.querySelector('.fundo-modal, dialog[open]'));
    var s = [f.clientWidth, topo.textContent, topo.querySelectorAll('button,input').length, ext.textContent, $('gl-cab-tit').textContent].join('|');
    if (s === ENC.sinal) return; ENC.sinal = s; ENC.q = f;
    var fq = f.getBoundingClientRect(), soma = function (l, g) { return l.reduce(function (t, x) { var w = x.tagName === 'INPUT' ? (h.classList.contains('gl-min') ? 96 : h.classList.contains('gl-curto') ? 120 : 180) : x.getBoundingClientRect().width; return w ? t + w + g : t; }, 0); };
    f.classList.add('gl-enc-q'); cab.classList.add('gl-enc'); cab.classList.remove('gl-abas-linha'); h.classList.add('gl-enc');
    for (var n = 0; n < 5; n++) {
      cab.classList.toggle('gl-enc-ic', n > 0); h.classList.toggle('gl-curto', n > 1); cab.classList.toggle('gl-enc-min', n > 2); cab.classList.toggle('gl-enc-so', n > 3); h.classList.toggle('gl-min', n > 3);
      var esq = Math.round((ext.classList.contains('on') ? ext : $('gl-cab-acoes')).getBoundingClientRect().right - fq.left + 16);
      var fi = topo.querySelector('.filtros'), ac = topo.querySelector('.acoes');
      var quer = soma(fi ? [].slice.call(fi.children) : [], 8) + soma(ac ? [].slice.call(ac.children) : [], 8) + (fi ? 0 : 60) + 14;
      if (esq + quer <= f.clientWidth) { h.style.setProperty('--gl-enc-l', esq + 'px'); return; }
    }
    f.classList.remove('gl-enc-q'); cab.classList.remove('gl-enc', 'gl-enc-ic', 'gl-enc-min', 'gl-enc-so'); h.classList.remove('gl-enc', 'gl-curto', 'gl-min'); modoAbas();
  }
  var modoPendente = 0;
  function pedirModo() { if (!modoPendente) modoPendente = requestAnimationFrame(function () { modoPendente = 0; modoAbas(); ENC.sinal = ''; encaixar(quadroAtivo()); polegar(null); polegar(null, $('gl-cab-ext2'), E2); }); }
  function agendar(ms) { clearTimeout(E.timer); E.timer = setTimeout(sincronizar, ms == null ? 120 : ms); }
  function sincronizar() {
    var it = ler(), q = it.ctx;
    // observa a página aberta (troca de aba, de condomínio, de módulo) para manter o cabeçalho igual a ela
    if (q && q.doc !== E.doc) {
      if (E.obs) E.obs.disconnect();
      E.doc = q.doc;
      if (q.doc !== document) {
        E.obs = new MutationObserver(function () { agendar(); });
        E.obs.observe(q.doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-selected', 'aria-pressed', 'disabled'] });
        if (q.quadro && !q.quadro.__glPonte) { q.quadro.__glPonte = 1; q.quadro.addEventListener('load', function () { E.doc = null; agendar(60); }); }
      } else E.obs = null;
    }
    if (!q) E.doc = null;
    var adm = window.__fbAdmCtx ? window.__fbAdmCtx.atual() : null;
    if (adm) {
      if (adm.semAbas) it.abas = [];
      desenhar(lerAdminFora(adm));
      desenhar(it, caixa2(), E2);
    } else {
      var l = secoes(), c2 = q && q.cfg && q.cfg.abas2, seg = null;
      if (l.length > 1) {   // páginas da mesma área da lateral em cima; as abas da ferramenta embaixo (3º nível, se houver, fica na página)
        seg = it; seg.naLinha = false; it = lerSecoes(l, q);
      }
      else if (c2) { seg = vazio(); seg.ctx = q; seg.abas = todos(q.doc, c2).filter(liberado).map(function (b) { return { el: b, ativo: ativo(b) }; }); if (seg.abas.length < 2) seg.abas = []; }
      if (c2) todos(q.doc, c2).forEach(function (b) { if (b.parentElement) b.parentElement.classList.toggle('gl-na-casca', l.length <= 1); });
      desenhar(it);
      if (seg || $('gl-cab-ext2')) desenhar(seg || vazio(), caixa2(), E2);
      // só botões (Petições): ficam logo à frente do título, sem gastar outra linha
      var x2 = $('gl-cab-ext2'); if (x2) x2.classList.toggle('gl-no-tit', !!(seg && q && q.cfg && q.cfg.naLinha && !seg.abas.length && seg.acoes.length));
    }
    encaixar(q);
    if (MENU.aberto() && !(it.menu && it.menu.length && !adm)) MENU.fechar(false);
    var c = $('content'), largo = !!(q && q.pasta === 'fb-sac');
    // FB SAC (27/12/2026): painel mais largo, com a borda mais perto do menu lateral
    if (c && c.classList.contains('gl-largo') !== largo) c.classList.toggle('gl-largo', largo);
  }
  window.__fbPonte = { sincronizar: function () { agendar(30); } };

  // ---------------------------------------------------------------- ações do cabeçalho → controles reais da ferramenta
  document.addEventListener('click', function (ev) {
    var st = estadoDe(ev.target); if (!st) return;
    var it = st.itens; if (!it) return;
    var t = ev.target.closest('[data-i],[data-a],[data-c],[data-n],[data-m]'); if (!t) return;
    if (t.dataset.c != null) { var ic = it.icones[+t.dataset.c]; if (ic) ic.click(); }
    else if (t.dataset.i != null) { var a = it.abas[+t.dataset.i]; if (a) { if (a.so) a.so(); else { if (a.antes) a.antes(); a.el.click(); } } }
    else if (t.dataset.n != null) { var nb = (it.nums || [])[+t.dataset.n]; if (nb) nb.el.click(); }
    else if (t.dataset.m != null) { if (it.mais) it.mais.click(); }
    else {
      var b = it.acoes[+t.dataset.a]; if (!b) return;
      if (t.dataset.arquivo) {   // escolher arquivos aqui (o clique é da pessoa) e entregar ao campo real da ferramenta
        var orig = b.querySelector('input[type=file]'), fi = document.createElement('input'); fi.type = 'file';
        ['multiple', 'webkitdirectory', 'accept'].forEach(function (k) { if (orig.hasAttribute(k)) fi.setAttribute(k, orig.getAttribute(k)); });
        fi.addEventListener('change', function () {
          var dt = new DataTransfer(); Array.prototype.forEach.call(fi.files, function (f) { dt.items.add(f); });
          orig.files = dt.files; orig.dispatchEvent(new Event('change', { bubbles: true }));
        });
        fi.click();
      } else b.click();
    }
    agendar(60); setTimeout(sincronizar, 400);
  });
  document.addEventListener('input', function (ev) {
    var st = estadoDe(ev.target); if (!st || !st.itens || !st.itens.busca) return;
    var o = st.itens.busca; o.value = ev.target.value;
    o.dispatchEvent(new Event('input', { bubbles: true })); o.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true }));
  });
  // busca com sugestões (Arquivos): a lista da página fica alinhada ao campo daqui; setas, Enter e Esc valem para ela
  function buscaComSugestoes(alvo) {
    var st = alvo && alvo.matches && alvo.matches('.gl-ext-busca input') ? estadoDe(alvo) : null, it = st && st.itens;
    return it && it.busca && it.sugestoes ? it : null;
  }
  function alinharSugestoes(it, campo) {
    var q = it.ctx.quadro, r = campo.closest('.gl-ext-busca').getBoundingClientRect(), f = q.getBoundingClientRect(), e = f.width ? q.clientWidth / f.width : 1;
    it.sugestoes.style.left = Math.max(8, (r.left - f.left) * e) + 'px'; it.sugestoes.style.width = Math.min(r.width * e, q.clientWidth - 16) + 'px';
  }
  document.addEventListener('focusin', function (ev) { var it = buscaComSugestoes(ev.target); if (it) alinharSugestoes(it, ev.target); });
  document.addEventListener('input', function (ev) { var it = buscaComSugestoes(ev.target); if (it) alinharSugestoes(it, ev.target); });
  document.addEventListener('focusout', function (ev) { var it = buscaComSugestoes(ev.target); if (it) it.busca.dispatchEvent(new Event('blur')); });
  document.addEventListener('keydown', function (ev) {
    var it = buscaComSugestoes(ev.target); if (!it || ev.isComposing || ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].indexOf(ev.key) < 0) return;
    if (!it.busca.dispatchEvent(new KeyboardEvent('keydown', { key: ev.key, bubbles: true, cancelable: true }))) ev.preventDefault();
    if (ev.target.value !== it.busca.value) ev.target.value = it.busca.value;
  });
  document.addEventListener('change', function (ev) {
    var st = estadoDe(ev.target); if (!st || ev.target.tagName !== 'SELECT' || !st.itens || !st.itens.sel) return;
    var o = st.itens.sel; o.value = ev.target.value; o.dispatchEvent(new Event('change', { bubbles: true })); agendar(60);
  });
  // teclado nas abas do cabeçalho: setas, Home e End trocam de aba (o foco acompanha)
  document.addEventListener('keydown', function (ev) {
    var b = ev.target; if (!b || !b.getAttribute || b.getAttribute('role') !== 'tab' || !b.closest('.gl-cab-ext')) return;
    var cont = b.closest('.gl-cab-ext');
    var tabs = Array.prototype.slice.call(b.parentNode.querySelectorAll('[role=tab]')), i = tabs.indexOf(b), k = ev.key;
    if (['ArrowRight', 'ArrowLeft', 'Home', 'End'].indexOf(k) < 0) return;
    ev.preventDefault();
    var j = k === 'Home' ? 0 : k === 'End' ? tabs.length - 1 : (i + (k === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[j].click();
    var chave = tabs[j].hasAttribute('data-n') ? 'data-n' : 'data-i', val = tabs[j].getAttribute(chave);
    setTimeout(function () { var n = cont.querySelector('[role=tab][' + chave + '="' + val + '"]'); if (n) n.focus(); }, 200);
  }, true);

  function iniciar() {
    window.addEventListener('resize', pedirModo);
    (function vigiarCab() { var cab = $('gl-cab'); if (!cab) return setTimeout(vigiarCab, 500); if (window.ResizeObserver) new ResizeObserver(pedirModo).observe(cab); })();
    var n = 0; (function vigiar() { sincronizar(); if (++n < 3) setTimeout(vigiar, 1500); })();
    setInterval(function () { if (!document.hidden) sincronizar(); }, 2500);   // rede de segurança (quadros que trocam de página sozinhos)
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
