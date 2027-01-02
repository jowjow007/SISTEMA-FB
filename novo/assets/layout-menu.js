/* ================================================================================================
   VERSÃO NOVA (/novo/) — barra lateral organizada (21/11/2026)
   - Visão geral · Favoritos · categorias recolhíveis · abas principais · rodapé (o rodapé é de layout-visao-geral.js).
   - Sem sub-abas na lateral: as divisões internas ficam dentro de cada página.
   - Categoria e ordem vêm desta CONFIGURAÇÃO EXPLÍCITA, ligada à pasta da ferramenta (tools/<pasta>/), nunca ao nome
     da aba: renomear uma aba não muda a categoria.
   - Alguns itens abrem um destino dentro de uma ferramenta (ex.: Gestão › Compras). Eles só aparecem quando a própria
     ferramenta confirma o acesso (window.fbNav.disponivel) ou, nas sub-abas restritas, quando o portal confirma a
     liberação — promover um item à lateral não amplia permissão nenhuma.
   - Favoritos pessoais em perfis/{uid}.navFavoritos (a própria pessoa grava; regra já existente), com cópia local.
   ================================================================================================ */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var lerLS = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var gravarLS = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  var P = function () { return window.__fbPortal; };

  // ---------------------------------------------------------------- configuração do menu (ordem e categorias)
  // f = pasta da ferramenta; d = destino interno (só para itens promovidos); rot = nome do item (promovido ou renomeado).
  // Cada grupo tem itens soltos ou ÁREAS (area) que abrem submenu. Nenhuma aba some: aba fora da configuração entra no fim.
  // 24/12/2026: a organização é feita pelo administrador em Administração › Organizar menu e fica em configPortal/menuNovo
  // (regra já existente: todos os ativos leem, só o admin grava). Sem nada salvo vale MENU_PADRAO, a organização aprovada
  // em 24/12/2026. Mudar a organização não amplia permissão: cada item continua aparecendo só para quem tem a aba (e, nos
  // destinos internos, só com a liberação confirmada pela ferramenta).
  var MENU_PADRAO = [
    { id: 'atendimento', rot: 'Atendimento', itens: [
      { area: 'clientes', rot: 'Clientes', ic: 'users', itens: [{ f: 'agenda-teste', d: 'clientes', rot: 'Clientes' }, { f: 'documentos' }] },
      { area: 'emails', rot: 'E-mails', ic: 'mail', itens: [{ f: 'conferencia-emails' }, { f: 'gmail' }] },
      { f: 'zapsign-teste' }
    ] },
    { id: 'juridico', rot: 'Jurídico', itens: [
      { f: 'agenda-teste', d: 'agenda', rot: 'Tarefas' },
      { area: 'processos', rot: 'Processos', ic: 'briefcase-business', itens: [{ f: 'agenda-teste', d: 'processos', rot: 'Todos os processos' }] },
      { f: 'agenda-teste', d: 'publicacoes', rot: 'Publicações' },
      { f: 'validacoes' },
      { area: 'pecas', rot: 'Peças e petições', ic: 'file-signature', itens: [{ f: 'redacao' }, { f: 'peticoes' }] },
      { f: 'contratos' }, { f: 'matriz-demandas' }, { f: 'calculadoras' }, { f: 'assistente-ia' }
    ] },
    { id: 'condominios', rot: 'Condomínios', itens: [
      { f: 'condominios', d: 'consultar', rot: 'Condomínios Atendidos' }, { f: 'condominios', d: 'notificacao', rot: 'Notificações' },
      { f: 'condominios', d: 'sessoes', rot: 'Sessões de Julgamento' }, { f: 'condominios', d: 'procedimentos', rot: 'Procedimentos do Setor' }
    ] },
    { id: 'financeiro', rot: 'Financeiro', itens: [
      { f: 'financeiro' }, { f: 'documentos', d: 'cobrancas', rot: 'Relatório de Cobranças' }, { f: 'gestao', d: 'holerites', rot: 'Holerites' }, { f: 'remuneracao' }
    ] },
    { id: 'escritorio', rot: 'Escritório', itens: [
      { area: 'equipe', rot: 'Equipe', ic: 'users-round', itens: [{ f: 'organograma' }, { f: 'gestao', d: 'colaboradores', rot: 'Colaboradores' }, { f: 'gestao', d: 'rescisao', rot: 'Rescisões' }, { f: 'aniversariantes' }] },
      { f: 'sugestoes' }, { f: 'monitor-pcs' }, { f: 'admin-seguranca' },
      { area: 'compras', rot: 'Compras e patrimônio', ic: 'shopping-cart', itens: [{ f: 'gestao', d: 'compras', rot: 'Compras' }, { f: 'gestao', d: 'patrimonio', rot: 'Patrimônio' }] },
      { area: 'aprender', rot: 'Aprender', ic: 'graduation-cap', itens: [{ f: 'treinamentos' }, { f: 'pop' }, { f: 'academia-teste' }, { f: 'noticias' }, { fixo: 'paginas' }, { f: 'sistemas' }] }
    ] },
    { id: 'chat', rot: 'Chat', itens: [{ f: 'chat' }] },
    { id: 'minhas-anotacoes', rot: 'Minhas Anotações', itens: [{ f: 'minhas-anotacoes' }] },
    { id: 'administracao-do-portal', rot: 'Administração do Portal', itens: [{ admin: true, rot: 'Administração do Portal' }] },
    { id: 'arquivos', rot: 'Arquivos', itens: [{ f: 'arquivos' }] },
    { id: 'relatorios', rot: 'Relatórios', itens: [
      { area: 'condominiais', rot: 'Condominiais', ic: 'folder', itens: [{ f: 'condominios', d: 'relatorios', rot: 'Relatórios Condominiais' }] },
      { area: 'relatorios-2', rot: 'Empresariais', ic: 'chart-pie', itens: [] },
      { area: 'gerais', rot: 'Gerais', ic: 'folder', itens: [{ f: 'numeros-escritorio' }, { f: 'agenda-teste', d: 'relatorios', rot: 'Relatórios da agenda' }] }
    ] }
  ];
  // botões do topo e da engrenagem (não são abas): lado = de onde vêm; fixo = não pode sair do portal.
  // Topo em duas partes, como na tela: zona 'esq' (filhos de #topbar) e 'dir' (ícones dentro de #user-menu-wrap). A ordem é
  // aplicada só com CSS (order), sem mover os botões do portal: um botão do topo muda de ordem dentro da sua parte.
  // podeEng = o botão do topo também pode ficar na engrenagem (entrada que aciona o botão, escondido no topo);
  // podeTopo = o item da engrenagem também pode ficar no topo (em qualquer parte; botão criado aqui que aciona o item).
  // 27/12/2026: antes os botões do topo eram travados (só renomear ou tirar).
  var BOTOES = {
    busca: { lado: 'topo', zona: 'esq', rot: 'Busca', sel: '#topbar > .search-box' },
    assistente: { lado: 'topo', zona: 'esq', rot: 'Assistente', sel: '#gl-assist-btn', texto: 1, podeEng: 1, ic: 'sparkles' },
    agenda: { lado: 'topo', zona: 'esq', rot: 'Agenda', sel: '#pt-agenda-btn', texto: 1, podeEng: 1, ic: 'calendar-days' },
    tema: { lado: 'topo', zona: 'esq', rot: 'Tema claro / escuro', sel: '#rt-top-meio' },
    globo: { lado: 'topo', zona: 'dir', rot: 'Dados do escritório', sel: '#user-menu-wrap > .company-badge-wrap', clique: '#company-badge-btn', podeEng: 1, ic: 'globe' },
    sistemas: { lado: 'topo', zona: 'dir', rot: 'Sistemas liberados', sel: '#sistemas-status-btn', podeEng: 1, ic: 'shield-check' },
    comunicados: { lado: 'topo', zona: 'dir', rot: 'Comunicados', sel: '#comunicados-btn', podeEng: 1, ic: 'megaphone' },
    mencoes: { lado: 'topo', zona: 'dir', rot: 'Menções', sel: '#mencoes-btn', podeEng: 1, ic: 'bell' },
    engrenagem: { lado: 'topo', zona: 'dir', rot: 'Engrenagem', sel: '#user-menu-btn', fixo: 1 },
    'perfil-foto': { lado: 'topo', zona: 'dir', rot: 'Perfil (foto)', sel: '#gl-topo-perfil' },
    'tema-eng': { lado: 'eng', rot: 'Tema' },
    'sugestoes-eng': { lado: 'eng', rot: 'Sugestões', podeTopo: 1, ic: 'lightbulb' },
    'holerites-meus': { lado: 'eng', rot: 'Meus holerites', podeTopo: 1, ic: 'receipt-text' },
    logomarcas: { lado: 'eng', rot: 'Logomarcas e papéis de parede', podeTopo: 1, ic: 'layers' },
    'baixar-sistema': { lado: 'eng', rot: 'Baixar o sistema do escritório', podeTopo: 1, ic: 'monitor' },
    sair: { lado: 'eng', rot: 'Sair', fixo: 1 }
  };
  // onde cada botão pode ficar: 'esq' e 'dir' (as duas partes do topo) ou 'eng'
  // Início e Todas as páginas não são abas (o portal os monta no alto da lateral). Na organização são itens { fixo } dos grupos;
  // fora do lugar de sempre (alto do 1º grupo), o original fica escondido e um item igual, que aciona o original, aparece onde foi posto
  var FIXOS = { inicio: { rot: 'Início', ic: 'house', sel: '.vg-home' }, paginas: { rot: 'Todas as páginas', ic: 'layout-grid', sel: '#pt-nav-mapa' } };
  function cabeEm(k, onde) {
    var b = BOTOES[k]; if (!b) return false;
    if (onde === 'eng') return b.lado === 'eng' || !!b.podeEng;
    return b.zona === onde || !!b.podeTopo;
  }
  // padrão = como o topo já aparece na tela (esquerda: tema, busca, Assistente, Agenda; direita: ícones, engrenagem, perfil).
  // 27/12/2026: as bolinhas de quem está online saíram do lado esquerdo e ficam embaixo do nome, no perfil (não são mais um botão do topo)
  var TOPO_PADRAO = ['tema', 'busca', 'assistente', 'agenda'].map(function (k) { return { botao: k }; });
  var TOPO_DIR_PADRAO = ['sistemas', 'comunicados', 'mencoes', 'globo', 'engrenagem', 'perfil-foto'].map(function (k) { return { botao: k }; });
  // Senhas é uma página (Gestão › Senhas), mas fica no topo, ao lado de Sistemas liberados (01/01/2027)
  var SENHAS = { f: 'gestao', d: 'senhas', rot: 'Senhas' };
  function depoisDeSistemas(l, x) { var p = -1; l.forEach(function (y, i) { if (y.botao === 'sistemas') p = i; }); l.splice(p + 1, 0, x); return l; }
  var ENG_PADRAO = [{ botao: 'tema-eng' }, { f: 'perfil' }, { botao: 'sugestoes-eng' }, { botao: 'holerites-meus' }, { botao: 'logomarcas' }, { botao: 'baixar-sistema' }, { botao: 'sair' }];
  var CATEGORIA_SOBRAS = 'escritorio';
  // confere e limpa uma organização (vinda do banco, do cache ou do organizador): só formatos conhecidos, nomes curtos, sem repetir aba
  var RX_PASTA = /^[a-z0-9][a-z0-9-]{0,60}$/, RX_DEST = /^[a-z0-9_][a-z0-9_.-]{0,60}$/, RX_IC = /^[a-z0-9-]{1,40}$/;
  function txtCfg(s) { return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 48) : ''; }
  function limparCfg(c) {
    // cópia neste documento: o organizador roda num quadro (outro "realm"), e o banco só aceita objetos e listas daqui
    try { c = JSON.parse(JSON.stringify(c)); } catch (e) { return null; }
    if (!c || typeof c !== 'object' || !Array.isArray(c.menu)) return null;
    var vistos = {}, ids = {};
    function idUnico(s, pref) {
      var b = String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || pref, k = b, i = 2;
      while (ids[k]) k = b + '-' + (i++); ids[k] = 1; return k;
    }
    function aba(x) {
      if (!x || typeof x !== 'object') return null;
      if (x.admin === true) { if (vistos.__admin__) return null; vistos.__admin__ = 1; return { admin: true, rot: txtCfg(x.rot) || 'Administração do Portal' }; }
      if (typeof x.f !== 'string' || !RX_PASTA.test(x.f)) return null;
      var o = { f: x.f };
      if (x.d != null && x.d !== '') { if (typeof x.d !== 'string' || !RX_DEST.test(x.d)) return null; o.d = x.d; }
      var k = o.f + '|' + (o.d || ''); if (vistos[k]) return null; vistos[k] = 1;
      var r = txtCfg(x.rot); if (r) o.rot = r;
      return o;
    }
    function fixo(x) {   // Início / Todas as páginas: num grupo ou dentro de uma área (desde 27/12/2026), uma vez cada
      if (!FIXOS.hasOwnProperty(x.fixo) || vistos['fixo:' + x.fixo]) return null;
      vistos['fixo:' + x.fixo] = 1; return { fixo: x.fixo };
    }
    var ehFixo = function (x) { return !!x && typeof x === 'object' && typeof x.fixo === 'string'; };
    var menu = c.menu.slice(0, 40).map(function (g) {
      if (!g || typeof g !== 'object' || !Array.isArray(g.itens)) return null;
      var itens = g.itens.slice(0, 80).map(function (x) {
        if (x && typeof x === 'object' && x.area != null) {
          if (!Array.isArray(x.itens)) return null;
          return { area: idUnico(x.area, 'area'), rot: txtCfg(x.rot) || 'Área', ic: typeof x.ic === 'string' && RX_IC.test(x.ic) ? x.ic : 'folder',
            itens: x.itens.slice(0, 80).map(function (y) { return ehFixo(y) ? fixo(y) : aba(y); }).filter(Boolean) };
        }
        if (ehFixo(x)) return fixo(x);
        return aba(x);
      }).filter(Boolean);
      return { id: idUnico(g.id || g.rot, 'grupo'), rot: txtCfg(g.rot) || 'Grupo', itens: itens };
    }).filter(Boolean);
    if (!menu.length) return null;
    // Todas as páginas fica dentro de Aprender (pedido de 27/12/2026: "é uma espécie de aprendizado"). Organização salva antes
    // disso (sem o campo fixos: 2) com Todas as páginas no fim do último grupo: era só o lugar padrão de antes, então vai para
    // Aprender; o que o administrador puser em outro lugar depois fica onde ele pôs.
    if (!(c.fixos >= 2) && vistos['fixo:paginas']) {
      var ult = menu[menu.length - 1].itens, u = ult[ult.length - 1];
      if (u && u.fixo === 'paginas') { ult.pop(); delete vistos['fixo:paginas']; }
    }
    // organização salva antes de 01/01/2027 (fixos menor que 3): recebe uma vez as mudanças pedidas nesse dia; o que o
    // administrador mudar e salvar depois fica como ele deixar
    var senhasNoTopo = !(c.fixos >= 3) && reorganizar20270101(menu, vistos);
    // sem lugar dito: Início no alto do 1º grupo, como sempre; Todas as páginas no fim de Aprender (sem Aprender, no fim do último grupo)
    if (!vistos['fixo:inicio']) { menu[0].itens.unshift({ fixo: 'inicio' }); vistos['fixo:inicio'] = 1; }
    if (!vistos['fixo:paginas']) { (lugarAprender(menu) || menu[menu.length - 1]).itens.push({ fixo: 'paginas' }); vistos['fixo:paginas'] = 1; }
    function lado(lista, qual) {
      return (Array.isArray(lista) ? lista : []).slice(0, 40).map(function (x) {
        if (!x || typeof x !== 'object' || x.admin) return null;
        if (typeof x.botao === 'string') {
          var b = BOTOES.hasOwnProperty(x.botao) ? BOTOES[x.botao] : null;
          if (!b || !cabeEm(x.botao, qual) || vistos['b:' + x.botao]) return null;
          vistos['b:' + x.botao] = 1; var o = { botao: x.botao }, r = txtCfg(x.rot); if (r && r !== b.rot) o.rot = r; return o;
        }
        return aba(x);
      }).filter(Boolean);
    }
    var topo, topoDir, eng;
    if (c.versao === 3 && Array.isArray(c.topoDir)) { topo = lado(c.topo, 'esq'); topoDir = lado(c.topoDir, 'dir'); eng = lado(c.engrenagem, 'eng'); }
    else {
      // organização salva antes de 27/12/2026 (a ordem do topo ainda não valia): o topo fica como já aparece na tela, com os
      // nomes de antes; as abas levadas ao topo ficam logo depois da Agenda (onde deviam aparecer)
      var nomesAnt = {}, abasAnt = [], fora = {};
      (Array.isArray(c.topo) ? c.topo : []).forEach(function (x) { if (x && typeof x.botao === 'string') nomesAnt[x.botao] = x.rot; else if (x) abasAnt.push(x); });
      (Array.isArray(c.tirados) ? c.tirados : []).forEach(function (x) { if (x && typeof x.botao === 'string') fora[x.botao] = 1; });
      var comNome = function (x) { return { botao: x.botao, rot: nomesAnt[x.botao] }; }, dentro = function (x) { return !fora[x.botao]; };
      var esq = TOPO_PADRAO.filter(dentro).map(comNome), iAg = -1;
      esq.forEach(function (x, i) { if (x.botao === 'agenda') iAg = i; });
      esq.splice.apply(esq, [iAg >= 0 ? iAg + 1 : esq.length, 0].concat(abasAnt));
      topo = lado(esq, 'esq'); topoDir = lado(TOPO_DIR_PADRAO.filter(dentro).map(comNome), 'dir'); eng = lado(c.engrenagem, 'eng');
    }
    var tirados = (Array.isArray(c.tirados) ? c.tirados : []).map(function (x) {
      var k = x && typeof x.botao === 'string' && BOTOES.hasOwnProperty(x.botao) ? x.botao : '';
      if (!k || BOTOES[k].fixo || vistos['b:' + k]) return null; vistos['b:' + k] = 1; return { botao: k };
    }).filter(Boolean);
    // abas inativas (Organizar menu › Apagar, 27/12/2026): continuam no sistema, mas não aparecem para ninguém. Só abas (nunca a
    // Administração nem Início/Todas as páginas); a que também está em algum lugar do menu, do topo ou da engrenagem fica lá.
    var inativos = (Array.isArray(c.inativos) ? c.inativos : []).slice(0, 80).map(function (x) {
      return x && typeof x === 'object' && !x.admin && !ehFixo(x) ? aba(x) : null;
    }).filter(Boolean);
    // 01/01/2027: organização salva antes da página Rescisões existir: ela entra logo depois de Colaboradores
    if (!vistos['gestao|rescisao']) {
      var porRescisao = function (l) {
        for (var j = 0; j < l.length; j++) {
          if (l[j].area && porRescisao(l[j].itens)) return true;
          if (l[j].f === 'gestao' && l[j].d === 'colaboradores') { l.splice(j + 1, 0, aba({ f: 'gestao', d: 'rescisao', rot: 'Rescisões' })); return true; }
        }
        return false;
      };
      menu.some(function (g) { return porRescisao(g.itens); });
    }
    // botão que não está em lugar nenhum (ex.: botão novo do portal) fica no lugar de sempre: na engrenagem, antes de Sair,
    // ou na sua parte do topo, na posição do padrão
    Object.keys(BOTOES).forEach(function (k) {
      if (vistos['b:' + k]) return;
      var b = BOTOES[k], i;
      if (b.lado === 'eng') {
        var iSair = -1; eng.forEach(function (x, j) { if (x.botao === 'sair') iSair = j; });
        if (iSair >= 0) eng.splice(iSair, 0, { botao: k }); else eng.push({ botao: k });
        return;
      }
      var l = b.zona === 'esq' ? topo : topoDir, pd = (b.zona === 'esq' ? TOPO_PADRAO : TOPO_DIR_PADRAO).map(function (x) { return x.botao; });
      var minha = pd.indexOf(k), pos = l.length;
      for (i = 0; i < l.length; i++) { if (l[i].botao && pd.indexOf(l[i].botao) > minha) { pos = i; break; } }
      l.splice(pos, 0, { botao: k });
    });
    if (senhasNoTopo && !vistos['gestao|senhas']) { vistos['gestao|senhas'] = 1; depoisDeSistemas(topoDir, { f: SENHAS.f, d: SENHAS.d, rot: SENHAS.rot }); }
    return { versao: 3, fixos: 3, menu: menu, topo: topo, topoDir: topoDir, engrenagem: eng, tirados: tirados, inativos: inativos };
  }
  // 01/01/2027, pedido do escritório: Pessoas entra em Equipe (com Aniversariantes por último); Todas as páginas e Sistemas
  // entram em Aprender; a área Configurações sai: Senhas vira um ícone no topo e o que mais houver nela (Computadores,
  // Segurança) fica solto no mesmo grupo. Só muda o lugar: cada página continua só para quem já tem acesso.
  // Devolve true quando Senhas estava na lateral (quem chama a põe no topo).
  function reorganizar20270101(menu, vistos) {
    function area(nome, id) {
      var r = null;
      menu.forEach(function (g) { g.itens.forEach(function (x) { if (!r && x.area && (norm(x.rot) === nome || x.area === id)) r = { lista: g.itens, x: x }; }); });
      return r;
    }
    function tirar(teste) {   // tira da lateral (de grupo ou de área) o item que passa no teste
      var achado = null;
      var de = function (l) {
        for (var i = 0; i < l.length && !achado; i++) { if (l[i].area) de(l[i].itens); else if (teste(l[i])) achado = l.splice(i, 1)[0]; }
      };
      menu.forEach(function (g) { if (!achado) de(g.itens); });
      return achado;
    }
    var aba = function (f) { return function (x) { return x.f === f && !x.d; }; };
    var eq = area('equipe', 'equipe'), ps = area('pessoas', 'pessoas');
    if (ps && !eq) { ps.x.rot = 'Equipe'; eq = ps; }
    else if (ps && ps.x !== eq.x) { eq.x.itens = eq.x.itens.concat(ps.x.itens); ps.lista.splice(ps.lista.indexOf(ps.x), 1); }
    if (eq) { var an = tirar(aba('aniversariantes')) || { f: 'aniversariantes' }; vistos['aniversariantes|'] = 1; eq.x.itens.push(an); }
    var apr = lugarAprender(menu);
    if (apr) {
      tirar(function (x) { return x.fixo === 'paginas'; }); vistos['fixo:paginas'] = 1; apr.itens.push({ fixo: 'paginas' });
      var si = tirar(aba('sistemas')) || { f: 'sistemas' }; vistos['sistemas|'] = 1; apr.itens.push(si);
    }
    var tinha = !!tirar(function (x) { return x.f === SENHAS.f && x.d === SENHAS.d; });
    if (tinha) delete vistos['gestao|senhas'];
    var cf = area('configuracoes', 'config');
    if (cf) cf.lista.splice.apply(cf.lista, [cf.lista.indexOf(cf.x), 1].concat(cf.x.itens));
    return tinha;
  }
  // área (ou grupo) "Aprender", onde Todas as páginas fica quando não tem lugar dito
  function lugarAprender(menu) {
    var area = null, grupo = null;
    menu.forEach(function (g) {
      if (!grupo && (g.id === 'aprender' || norm(g.rot) === 'aprender')) grupo = g;
      g.itens.forEach(function (x) { if (!area && x.area && (x.area === 'aprender' || norm(x.rot) === 'aprender')) area = x; });
    });
    return area || grupo;
  }
  function padrao() { return limparCfg(JSON.parse(JSON.stringify({ versao: 3, fixos: 3, menu: MENU_PADRAO, topo: TOPO_PADRAO, topoDir: depoisDeSistemas(TOPO_DIR_PADRAO.slice(), SENHAS), engrenagem: ENG_PADRAO, tirados: [] }))); }
  // organização em uso: cópia do banco guardada neste navegador (o menu já abre certo) ou o padrão; o banco confirma em seguida
  var CFG = null, CFG_META = null, MENU = null, MENU_PLANO = null;
  var ROT_CFG = {}, POS_FIXO = {}, INATIVAS = {};
  function usarCfg(c) {
    CFG = c; ROT_CFG = {}; POS_FIXO = {}; INATIVAS = {};
    // o menu de uso não tem os fixos (quem lê os itens só quer abas); POS_FIXO guarda onde cada um fica (a = área, quando está
    // dentro de uma). noLugar: está onde o portal já o mostra (Início no alto do 1º grupo; Todas as páginas logo depois dele,
    // ou no alto sem o Início ali)
    MENU = c.menu.map(function (g) {
      var it = [];
      g.itens.forEach(function (x, r) {
        if (x.fixo) { POS_FIXO[x.fixo] = { g: g.id, i: it.length, r: r }; return; }
        if (x.area) {
          var sub = [];
          x.itens.forEach(function (y, r2) { if (y.fixo) POS_FIXO[y.fixo] = { g: g.id, a: x.area, i: sub.length, r: r2 }; else sub.push(y); });
          it.push({ area: x.area, rot: x.rot, ic: x.ic, itens: sub }); return;
        }
        it.push(x);
      });
      return { id: g.id, rot: g.rot, itens: it };
    });
    var r0 = c.menu[0] ? c.menu[0].itens : [], k0 = r0[0] && r0[0].fixo, k1 = r0[1] && r0[1].fixo;
    Object.keys(POS_FIXO).forEach(function (k) { POS_FIXO[k].noLugar = !POS_FIXO[k].a && (k === 'inicio' ? k0 === 'inicio' : (k0 === 'paginas' || (k0 === 'inicio' && k1 === 'paginas'))); });
    // abas inativas: a ferramenta some para todos (menu, celular, busca, Todas as páginas, favoritos, atalhos do Novo) quando
    // não está em nenhum outro lugar do menu, do topo ou da engrenagem
    var ativa = {}, marcaF = function (x) { if (x && x.f) ativa[x.f] = 1; };
    c.menu.forEach(function (g) { g.itens.forEach(function (x) { if (x.area) x.itens.forEach(marcaF); else marcaF(x); }); });
    c.topo.concat(c.topoDir, c.engrenagem).forEach(marcaF);
    (c.inativos || []).forEach(function (x) { if (x.f && !ativa[x.f]) INATIVAS[x.f] = 1; });
    var nomear = function (x) { if (x && x.f && !x.d && x.rot) ROT_CFG[x.f] = x.rot; };
    c.menu.forEach(function (g) { g.itens.forEach(function (x) { if (x.area) x.itens.forEach(nomear); else nomear(x); }); });
    c.topo.concat(c.topoDir, c.engrenagem).forEach(nomear);
    // visão "plana" (grupo > itens), usada por quem só precisa dos itens (Todas as páginas, Novo, cabeçalho)
    MENU_PLANO = MENU.map(function (g) {
      var it = []; g.itens.forEach(function (x) { if (x.area) x.itens.forEach(function (y) { it.push(y); }); else it.push(x); });
      return { id: g.id, rot: g.rot, itens: it };
    });
  }
  usarCfg(limparCfg(lerLS('vg-menu-cfg', null)) || padrao());
  var RENOMEAR = { 'agenda-teste': 'Controle Jurídico', 'peticoes': 'Formatador F&B', 'contratos': 'Contratos e Propostas', 'validacoes': 'Validações Processuais',
    'zapsign-teste': 'Assinaturas Digitais', 'academia-teste': 'Academia F&B', 'organograma': 'Equipe e Organograma', 'numeros-escritorio': 'Números do Escritório',
    'remuneracao': 'Remuneração Variável', 'monitor-pcs': 'Computadores', 'admin-seguranca': 'Segurança', 'minhas-anotacoes': 'Minhas Anotações', 'conferencia-emails': 'Conferência de E-mails' };
  // nome da aba: o da organização (renomeada em Organizar menu) > o desta lista > o cadastrado no portal
  function nomeAba(t) { var f = t ? pasta(t.url) : ''; return (f && ROT_CFG[f]) || (f && RENOMEAR[f]) || (t && t.label) || ''; }   // aba nova que ainda não está na configuração: entra no fim de Escritório (não some)

  // destinos internos (sub-abas) de cada ferramenta: favoritos, busca, link direto e "onde estou".
  // nav: a ferramenta tem window.fbNav (abre e diz se está liberado); sel: botão da própria página; sub: sub-aba restrita do portal
  var DESTINOS = {
    'chat': { sel: [['todos', 'Todas as conversas', '[data-tab="todos"]'], ['favoritos', 'Favoritos das conversas', '[data-tab="favoritos"]']] },
    'agenda-teste': { sel: [['agenda', 'Tarefas', '[data-sub="agenda"]'], ['clientes', 'Clientes', '[data-sub="clientes"]'], ['processos', 'Processos e casos', '[data-sub="processos"]'],
      ['publicacoes', 'Publicações', '[data-sub="publicacoes"]'], ['relatorios', 'Relatórios', '[data-sub="relatorios"]']] },
    'matriz-demandas': { sel: [['tipo', 'Atividade', '[data-mode="tipo"]'], ['responsavel', 'Responsável', '[data-mode="responsavel"]'], ['revisor', 'Revisor/Orientador', '[data-mode="revisor"]'],
      ['calculadora', 'Calculadora de Prazo', '[data-mode="calculadora"]'], ['prazotribunal', 'Prazo por tribunal', '[data-mode="prazotribunal"]'], ['guia', 'Como Usar', '[data-mode="guia"]'],
      ['calendario', 'Calendário Forense', '[data-mode="calendario"]']] },
    'peticoes': { sel: [['formatar', 'Formatar petição', '[data-view="formatar"]'], ['parecer', 'Formatar parecer', '[data-view="parecer"]'],
      ['notificacao', 'Formatar notificação', '[data-view="notificacao"]'], ['nomenclatura', 'Nomenclatura', '[data-view="nomenclatura"]']] },
    'documentos': { nav: [['procuracao', 'Procuração'], ['substabelecimento', 'Substabelecimento'], ['hipossuficiencia', 'Declaração de Hipossuficiência'],
      ['termo_repasse', 'Termo de Repasse'], ['recibo', 'Recibo'], ['carta_preposicao', 'Carta de Preposição'], ['peticao_ciencia', 'Petição de Ciência'], ['cobrancas', 'Relatório de Cobranças']] },
    'contratos': { sel: [['contrato_pf', 'Contrato — Pessoa Física', '[data-tipo="contrato_pf"]'], ['contrato_pj', 'Contrato — Pessoa Jurídica', '[data-tipo="contrato_pj"]'],
      ['contrato_condominio', 'Contrato — Condomínio', '[data-tipo="contrato_condominio"]'], ['proposta_pf_pj', 'Proposta — PF/PJ', '[data-tipo="proposta_pf_pj"]'],
      ['proposta_condominio', 'Proposta — Condomínio', '[data-tipo="proposta_condominio"]']] },
    'calculadoras': { sel: [['price', 'Parcelas (Price)', '[data-painel="panel-price"]'], ['taxa', 'Descobrir os juros', '[data-painel="panel-taxa"]'],
      ['atraso', 'Débito em atraso', '[data-painel="panel-atraso"]'], ['js', 'Juros simples × compostos', '[data-painel="panel-js"]'],
      ['conv', 'Converter taxa', '[data-painel="panel-conv"]'], ['condominio', 'Condomínio', '[data-painel="panel-cond"]'], ['atual', 'Calculadora', '[data-painel="panel-atual"]']] },
    'conferencia-emails': { sel: [['conf', 'Conferência', '[data-aba="conf"]'], ['env', 'Enviados', '[data-aba="env"]'], ['hist', 'Histórico', '[data-aba="hist"]'], ['rel', 'Relatório', '[data-aba="rel"]']] },
    'condominios': { nav: [['consultar', 'Condomínios Atendidos'], ['notificacao', 'Compor notificação'],
      ['notificacao.prontas', 'Notificações prontas'], ['notificacao.padrao', 'Padrão de Notificações'], ['notificacao.nomenclatura', 'Nomenclatura do setor'],
      ['relatorios', 'Relatórios Condominiais'], ['procedimentos', 'Comece por Aqui'], ['procedimentos.pops', 'POPs do setor'], ['procedimentos.astrea', 'ASTREA'],
      ['procedimentos.brcondos', 'BRCondos'], ['procedimentos.almahcondos', 'AlmahCondos'], ['procedimentos.fluxos', 'Fluxos'],
      ['sessoes', 'Sessões de Julgamento'], ['sessoes.ementario', 'Ementário', '[data-ir="ementario"]'], ['sessoes.conselheiros', 'Conselheiros', '[data-ir="conselheiros"]']],
      pagina: { sessoes: 'sessoes-julgamento' } },
    'treinamentos': { sel: [['manual', 'Manual', '[data-goto="manual"]'], ['pop', 'POP', '[data-goto="pop"]'], ['videos', 'Vídeos', '[data-goto="videos"]'], ['documentos', 'Documentos de treinamento', '[data-goto="documentos"]']] },
    'numeros-escritorio': { sel: [['geral', 'Visão Geral', '[data-tab="geral"]'], ['clientes', 'Clientes', '[data-tab="clientes"]', 'clientes'], ['juizo', 'Juízo & Ação', '[data-tab="juizo"]', 'juizo'],
      ['efetividade', 'Efetividade', '[data-tab="efetividade"]', 'efetividade'], ['qualidade', 'Qualidade de Cadastro', '[data-tab="qualidade"]'], ['agenda', 'Agenda — Astrea', '[data-tab="agenda"]']] },
    'remuneracao': { sel: [['mes', 'Lançamento do mês', '[data-aba="mes"]'], ['pessoas', 'Pessoas e cargos', '[data-aba="pessoas"]'], ['cargos', 'Cargos e percentuais', '[data-aba="cargos"]']] },
    'sugestoes': { sel: [['abertas', 'Abertas', '[data-view="abertas"]'], ['historico', 'Implantadas e excluídas', '[data-view="historico"]']] },
    'gestao': { nav: [['colaboradores', 'Colaboradores'], ['holerites', 'Holerites'], ['compras', 'Compras'], ['compras.lista', 'Lista de compras', '[data-cp-view="aprovacao"]'],
      ['compras.recebidas', 'Compras recebidas', '[data-cp-view="recebidas"]'], ['patrimonio', 'Patrimônio'], ['senhas', 'Senhas'], ['rescisao', 'Rescisões']] }
  };
  // ferramentas que só existem pelos itens promovidos (sem item principal): sem destino, abrem o primeiro liberado
  var SO_PROMOVIDOS = { condominios: 1, gestao: 1, 'agenda-teste': 1 };
  // 31/12/2026: FBJUR sempre abre nas Tarefas e o título da página é o mesmo em todas as abas dele
  var INICIO_DE = { 'agenda-teste': 'agenda' }, TITULO_DE = { 'agenda-teste': 'F&B-Jur' };
  var ehFbjur = function (r) { return /^fbjur/.test(norm(String(r || '')).replace(/[^a-z]/g, '')); };
  // nomes das seções (3º campo = nome curto na barra, para caber ao lado do título; o título continua com o nome inteiro)
  var SECOES = {
    condominios: [['consultar', 'Condomínios Atendidos', 'Condomínios'], ['notificacao', 'Notificações'], ['relatorios', 'Relatórios Condominiais', 'Relatórios'], ['sessoes', 'Sessões de Julgamento', 'Sessões'], ['procedimentos', 'Procedimentos do Setor', 'Procedimentos']],
    gestao: [['colaboradores', 'Colaboradores'], ['holerites', 'Holerites'], ['compras', 'Compras'], ['patrimonio', 'Patrimônio'], ['senhas', 'Senhas'], ['rescisao', 'Rescisões']]
  };
  function rotSecao(f, d) {
    var pr = promovidos(f).filter(function (i) { return i.d === d; })[0], s = (SECOES[f] || []).filter(function (x) { return x[0] === d; })[0];
    return (pr && pr.rot) || (s ? s[1] : '');
  }
  // 31/12/2026 (2ª versão): a barra à frente do título segue a LATERAL, não a ferramenta: mostra as páginas que estão na mesma
  // área (ou no mesmo grupo, quando ele não tem áreas) da página aberta. Ex.: Peças e petições, Financeiro, Condomínios.
  // Página sozinha na sua área e o grupo Relatórios não têm essa barra; o FBJUR usa a dele (as abas da própria ferramenta).
  var MAX_GRUPO = 8;
  function itemAtual(i) {   // { it, irmaos, grupo } da página aberta na organização em uso
    if (!i || !i.f) return null;
    var promo = promovidoDe(i.f, i.d); if (!promo && SO_PROMOVIDOS[i.f]) promo = promovidos(i.f)[0];
    var r = null, eh = function (x) { return x.f === i.f && (promo ? x.d === promo.d : !x.d); };
    MENU.forEach(function (g) {
      var temArea = g.itens.some(function (x) { return x.area; });
      g.itens.forEach(function (x) {
        if (r) return;
        if (x.area) { var y = x.itens.filter(eh)[0]; if (y) r = { it: y, irmaos: x.itens, grupo: g, area: x.area }; }
        else if (eh(x)) r = { it: x, irmaos: temArea || g.itens.length > MAX_GRUPO ? [x] : g.itens, grupo: g };
      });
    });
    return r;
  }
  function botaoLateral(it) {
    var t = abaDaPasta(it.f), l = $('tabstrip-list'); if (!t || !l) return null;
    return [].slice.call(l.querySelectorAll('.tab-btn')).filter(function (b) {
      if (b.classList.contains('vg-oculto') || b.classList.contains('vg-fav-item') || b.style.display === 'none') return false;
      return it.d ? b.classList.contains('vg-promo') && b.dataset.vgTab === t.id && b.dataset.vgDest === it.d : !b.classList.contains('vg-promo') && b.dataset.tabId === t.id;
    })[0] || null;
  }
  window.__fbSecoes = function () {
    var a = itemAtual(infoAtual()); if (!a || a.grupo.id === 'relatorios' || norm(a.grupo.rot) === 'relatorios') return null;
    if (a.irmaos.some(function (x) { return x.f === 'agenda-teste'; })) return null;
    // a ferramenta recarregando (ex.: voltando de Sessões) ainda não respondeu: vale a última permissão conhecida, para a barra não sumir
    var sabido = function (x) { var t = x.d ? abaDaPasta(x.f) : null; return !!t && destinoLiberado(t.id, x.f, x.d) === null && S.disp[t.id + '|' + x.d] === true; };
    var l = a.irmaos.filter(function (x) { return x.f && (x === a.it || botaoLateral(x) || sabido(x)); }).map(function (x) {
      var b = botaoLateral(x), nome = x.rot || (b ? b.innerText.trim() || b.title : '') || rotuloDestino(x.f, x.d), s = (SECOES[x.f] || []).filter(function (k) { return k[0] === x.d; })[0];
      return { chave: x.f + '|' + (x.d || ''), rot: s && s[2] && nome === s[1] ? s[2] : nome, ativo: x === a.it, abrir: function () { var t = abaDaPasta(x.f); if (t) P().selectTab(t.id, { destino: x.d || '' }); } };
    });
    // Todas as páginas não é uma ferramenta: entra na barra na posição em que está na área (ex.: Aprender)
    var fp = POS_FIXO.paginas;
    if (fp && a.area && fp.a === a.area) {
      var antes = a.irmaos.slice(0, fp.i).map(function (x) { return x.f + '|' + (x.d || ''); });
      l.splice(l.filter(function (x) { return antes.indexOf(x.chave) >= 0; }).length, 0, { chave: 'fixo|paginas', rot: FIXOS.paginas.rot, ativo: false, abrir: function () { acionarFixo('paginas'); } });
    }
    return l;
  };
  // página que é só um pedaço de outra ferramenta e mora em outro lugar da lateral (Relatórios da agenda, Relatório de Cobranças):
  // aparece só ela, sem as abas da ferramenta de origem. Quem chegou pela barra do FBJUR continua com a barra dele.
  var PELA_BARRA = '';
  function soPagina(i) {
    if (!i || !i.d || (i.f !== 'agenda-teste' && i.f !== 'documentos') || PELA_BARRA === i.f) return false;
    var a = itemAtual(i); if (!a || a.it.d !== i.d) return false;
    if (i.f === 'agenda-teste' && i.d !== 'relatorios') return false;
    return !a.irmaos.some(function (x) { return x !== a.it && x.f === i.f; });
  }
  window.__fbSoPagina = function () { return !admCtx() && soPagina(infoAtual()); };
  document.addEventListener('click', function (ev) {
    var t = ev.target; if (!t || !t.closest) return;
    if (t.closest('#gl-cab-ext [data-i], #gl-cab-ext2 [data-i]')) { var i = infoAtual(); PELA_BARRA = i && i.f === 'agenda-teste' && !soPagina(i) ? i.f : ''; }
    else if (t.closest('#tabstrip')) PELA_BARRA = '';
  }, true);
  // a casca do protótipo (assets/proto/proto.js) monta "Todas as páginas" e o botão Novo a partir desta mesma configuração
  window.__fbMenuCfg = { menu: function () { return MENU_PLANO; }, noTopo: function () { return noTopoComDestino(); }, sobrasEm: function () { return CATEGORIA_SOBRAS; }, areas: function () { return MENU; }, destinos: function (f) { return destinosDe(f); }, nomeAba: function (t) { return nomeAba(t); }, pasta: function (u) { return pasta(u); },
    // Administração › Organizar menu (organizar-menu.html): lê a organização em uso, grava a nova e mostra a tela de cada item
    config: function () { return JSON.parse(JSON.stringify(CFG)); }, padrao: function () { return padrao(); }, meta: function () { return CFG_META ? JSON.parse(JSON.stringify(CFG_META)) : null; },
    botoes: function () { return JSON.parse(JSON.stringify(BOTOES)); }, soPromovidos: function () { return Object.keys(SO_PROMOVIDOS); }, sobras: function () { return CATEGORIA_SOBRAS; },
    abas: function () { var p = P(); return p ? p.abas().map(function (t) { return { id: t.id, f: pasta(t.url), rot: nomeAba(t), label: t.label || '' }; }).filter(function (x) { return x.f; }) : []; },
    rotDestino: function (f, d) { return rotuloDestino(f, d); }, salvar: function (c) { return salvarCfg(c); }, previa: function (lista, i) { abrirPrevia(lista, i); }, limpar: function (c) { return limparCfg(c); },
    inativa: function (f) { return !!INATIVAS[f]; } };

  // ---------------------------------------------------------------- estado
  var S = { uid: null, favs: [], estado: {}, disp: {}, montando: false, abertas: lerLS('vg-cat-abertas', null) };
  var ICONE_ESTRELA = window.FB_ICONES ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + window.FB_ICONES.star + '</svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>';
  var lucide = function (n, x) { return window.FBIcone ? window.FBIcone(n, x) : ''; };
  var G = function () { return window.__fbGlass || { icone: function () { return ''; }, iconeCategoria: function () { return 'folder'; } }; };
  var ICONE_ESTRELA_CHEIA = ICONE_ESTRELA.replace('fill="none"', 'fill="currentColor"');
  var ICONE_SETA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';

  function pasta(url) { var m = /tools\/([^\/?#]+)/.exec(String(url || '')); return m ? m[1] : ''; }
  function abaDaPasta(f) {
    var p = P(); if (!p) return null;
    return p.abas().filter(function (t) { return pasta(t.url) === f && p.permitida(t.id); })[0] || null;
  }
  function destinosDe(f) {
    var c = DESTINOS[f]; if (!c) return [];
    return (c.nav || c.sel || []).map(function (x) { return { id: x[0], rot: x[1], sel: x[2] || '', sub: c.sel ? x[3] || '' : '', nav: !!c.nav }; });
  }
  function destino(f, id) { return destinosDe(f).filter(function (d) { return d.id === id; })[0] || null; }
  function promovidos(f) { var r = []; MENU_PLANO.forEach(function (c) { c.itens.forEach(function (i) { if (i.f === f && i.d) r.push(i); }); }); return r.concat(noTopoComDestino().filter(function (i) { return i.f === f; })); }
  // páginas internas levadas ao topo ou à engrenagem (ex.: Senhas): o botão delas continua na lateral, escondido no computador
  function noTopoComDestino() { return CFG.topo.concat(CFG.topoDir, CFG.engrenagem).filter(function (x) { return x.f && x.d; }); }
  function temItemPrincipal(f) { return MENU_PLANO.some(function (c) { return c.itens.some(function (i) { return i.f === f && !i.d; }); }); }
  function promovidoDe(f, d) {   // item promovido que contém o destino d (ex.: "notificacao.prontas" -> Gerar Notificação)
    if (!d) return null;
    return promovidos(f).filter(function (i) { return d === i.d || d.indexOf(i.d + '.') === 0; })[0] || null;
  }
  function quadro(tabId) { var p = P(); return p ? p.quadroSeExistir(tabId) : null; }
  function janela(tabId) { var q = quadro(tabId); try { return q && q.contentWindow && q.contentDocument && q.contentDocument.readyState === 'complete' ? q.contentWindow : null; } catch (e) { return null; } }

  // destino liberado? true / false / null (ferramenta ainda carregando)
  function destinoLiberado(tabId, f, d) {
    var p = P(); if (!p || !p.permitida(tabId)) return false;
    if (!d) return true;
    var de = destino(f, d);
    if (!de) return false;
    if (de.sub && !p.subabaPermitida(tabId, de.sub)) return false;
    if (!de.nav) return true;
    var w = janela(tabId), base = d.split('.')[0];
    var navOk = w && w.fbNav ? w.fbNav.disponivel(de.sel ? base : d) : undefined;   // destino com botão próprio (ex.: Compras recebidas): vale o módulo
    if (navOk === undefined) {
      // a página do quadro é outra (ex.: Sessões de Julgamento aberta dentro de Condomínios): vale o último resultado conhecido
      return S.disp[tabId + '|' + d] !== undefined ? S.disp[tabId + '|' + d] : (S.disp[tabId + '|' + base] !== undefined ? S.disp[tabId + '|' + base] : null);
    }
    if (navOk !== null) S.disp[tabId + '|' + d] = navOk;
    return navOk;
  }

  // ---------------------------------------------------------------- abrir destino dentro da ferramenta
  var execucao = 0;
  function aguardar(cond, ms, feito, falhou) {
    var t0 = Date.now(), meu = execucao;
    (function laco() {
      if (meu !== execucao) return;
      var r = null; try { r = cond(); } catch (e) { r = null; }
      if (r) return feito(r);
      if (Date.now() - t0 > ms) return falhou && falhou();
      setTimeout(laco, 150);
    })();
  }
  function visivel(el) { return !!el && el.getClientRects().length > 0; }
  function abrirDentro(tabId, f, d) {
    execucao++;
    var q = quadro(tabId); if (!q) return;
    var cfg = DESTINOS[f] || {};
    if (!d) {   // aba principal: volta ao começo quando a ferramenta tiver "início" (Documentos sai do Relatório de Cobranças)
      if (INICIO_DE[f]) { if (destinoLiberado(tabId, f, INICIO_DE[f]) === true) return abrirDentro(tabId, f, INICIO_DE[f]); }
      if (SO_PROMOVIDOS[f]) { var prim = promovidos(f).filter(function (i) { return destinoLiberado(tabId, f, i.d) === true; })[0]; if (prim) abrirDentro(tabId, f, prim.d); return; }
      aguardar(function () { var w = janela(tabId); return w && w.fbNav ? w : null; }, 8000, function (w) { if (w.fbNav.inicio) w.fbNav.inicio(); sincronizar(tabId); });
      return;
    }
    var de = destino(f, d); if (!de) return;
    if (destinoLiberado(tabId, f, d) === false) return;   // sem acesso: não abre (a página fica no começo)
    var partes = d.split('.'), base = partes[0];
    var paginaAlvo = (cfg.pagina || {})[base] || f;
    function naPagina(w) { try { return w.location.pathname.indexOf('/tools/' + paginaAlvo + '/') >= 0; } catch (e) { return false; } }
    function depois() {   // passo final por botão da página (ex.: Compras recebidas, Ementário)
      if (!de.sel) return sincronizar(tabId);
      aguardar(function () { var w = janela(tabId); var el = w && w.document.querySelector(de.sel); return visivel(el) ? el : null; }, 12000,
        function (el) { el.click(); setTimeout(function () { sincronizar(tabId); }, 300); }, function () { sincronizar(tabId); });
    }
    if (de.nav) {
      aguardar(function () {
        var w = janela(tabId); if (!w) return null;
        // o quadro está em outra página da ferramenta (ex.: voltou de Sessões de Julgamento): volta para a página certa
        if (!naPagina(w) && paginaAlvo === f) { try { w.location.replace(q.src); } catch (e) {} return null; }   // q.src já é o endereço completo
        if (paginaAlvo !== f && naPagina(w)) return w;
        return w.fbNav && w.fbNav.disponivel(de.sel ? base : d) !== null ? w : null;
      }, 20000, function (w) {
        if (paginaAlvo !== f && naPagina(w)) return depois();
        var alvo = de.sel ? base : d;
        if (w.fbNav.abrir(alvo) === false) return sincronizar(tabId);
        if (paginaAlvo !== f) { aguardar(function () { var w2 = janela(tabId); return w2 && naPagina(w2) ? w2 : null; }, 15000, depois); return; }
        setTimeout(depois, 200);
      });
      return;
    }
    aguardar(function () { var w = janela(tabId); var el = w && w.document.querySelector(de.sel); return visivel(el) ? el : null; }, 15000,
      function (el) { el.click(); setTimeout(function () { sincronizar(tabId); }, 300); });
  }

  // qual destino está aberto agora dentro da ferramenta
  function destinoAtual(tabId, f) {
    var w = janela(tabId); if (!w) return S.estado[tabId] || '';
    var cfg = DESTINOS[f] || {};
    try {
      var pg = (cfg.pagina || {}).sessoes;
      if (pg && w.location.pathname.indexOf('/tools/' + pg + '/') >= 0) {
        return 'sessoes';
      }
      if (cfg.nav && w.fbNav) {
        var a = w.fbNav.atual() || '';
        if (f === 'gestao' && a === 'compras') {
          var rec = w.document.querySelector('[data-cp-view="recebidas"]');
          if (rec && /\b(on|active|ativa|ativo)\b/.test(rec.className)) a = 'compras.recebidas';
        }
        return a;
      }
      var achou = '';
      destinosDe(f).some(function (de) {
        if (!de.sel) return false;
        var el = w.document.querySelector(de.sel);
        if (el && visivel(el) && (/\b(active|on|ativa|ativo|selected|sel)\b/.test(el.className) || el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-selected') === 'true')) { achou = de.id; return true; }
        return false;
      });
      return achou;
    } catch (e) { return S.estado[tabId] || ''; }
  }

  // ---------------------------------------------------------------- Administração: seção aberta pela pílula (28/12/2026)
  // Senhas, Segurança, Computadores, Intimações, Assinaturas e Integrações são outras ferramentas. Abertas pela pílula da
  // Administração, a página continua "dentro" da Administração: o cabeçalho mantém o título e a pílula (com a seção acesa,
  // para ir de uma seção a outra sem voltar) e a lateral mantém Administração acesa. Acaba ao abrir outra página ou ao tocar
  // num item da lateral; andar dentro da própria ferramenta (ex.: de uma intimação para o processo) continua na Administração
  // (a Agenda, por exemplo, abre na aba Agenda e só depois vai para Publicações). Não muda permissão nenhuma: a seção abre
  // pelo mesmo botão da lateral.
  var ADM_CTX = null;
  function admCtx() {
    var c = ADM_CTX, p = P(); if (!c || !p) return null;
    if (p.ativa() !== c.tabId) { if (Date.now() - c.desde > 1500) ADM_CTX = null; return null; }
    return c;
  }
  window.__fbAdmCtx = {
    // m = o botão da lateral que abre a seção; info = { rot, botao (o da pílula), semAbas }
    abrir: function (m, info) {
      ADM_CTX = null;
      var tabId = m.dataset.vgTab || m.dataset.tabId || '';
      pelaArea = true;   // aberta pela Administração: não abre (nem lembra aberta) a área da lateral onde a ferramenta mora
      try { m.click(); } finally { pelaArea = false; }
      if (tabId && tabId !== '__admin__' && tabId !== '__home__') ADM_CTX = { tabId: tabId, d: m.dataset.vgDest || '', rot: info.rot || '', botao: info.botao || null, semAbas: !!info.semAbas, desde: Date.now() };
      marcar();
      if (window.__fbPonte) window.__fbPonte.sincronizar();
    },
    atual: function () { return admCtx(); }
  };
  // tocar num item da lateral (abrir outra página, Início, favorito, Todas as páginas) sai da Administração
  document.addEventListener('click', function (ev) {
    if (!ADM_CTX || !ev.isTrusted) return;
    var t = ev.target && ev.target.closest ? ev.target.closest('#tabstrip .tab-btn, #tabstrip .vg-home, #tabstrip .vg-fixo-proxy, #tabstrip .rt-area-cab') : null;
    if (!t) return;
    ADM_CTX = null;
    setTimeout(marcar, 0);
  }, true);

  // ---------------------------------------------------------------- marcação, "onde estou", endereço
  function infoAtual() {
    var p = P(); if (!p) return null;
    var tabId = p.ativa(); if (!tabId || tabId === '__home__') return { home: true };
    if (tabId === '__admin__') return { tabId: tabId, f: '', d: '', rotAba: 'Administração' };
    var t = p.abas().filter(function (x) { return x.id === tabId; })[0]; if (!t) return null;
    var f = pasta(t.url);
    return { tabId: tabId, f: f, d: S.estado[tabId] || '', rotAba: nomeAba(t) };
  }
  function rotuloDestino(f, d) { var de = destino(f, d); return de ? de.rot : ''; }
  function marcar() {
    var lista = $('tabstrip-list'); if (!lista) return;
    var i = infoAtual() || {};
    var promo = i.f ? promovidoDe(i.f, i.d) : null;
    if (i.f && SO_PROMOVIDOS[i.f] && !promo) promo = promovidos(i.f)[0];
    var trocar = function (b, v) { if (b.classList.contains('active') !== v) b.classList.toggle('active', v); };
    lista.querySelectorAll('.vg-item[data-vg-tab]').forEach(function (b) {
      trocar(b, !!promo && b.dataset.vgTab === i.tabId && b.dataset.vgDest === promo.d);
    });
    // a aba principal (botão do portal) fica marcada só quando nenhum item promovido dela está aberto
    lista.querySelectorAll('.tab-btn[data-tab-id]').forEach(function (b) {
      if (b.dataset.tabId === i.tabId && promo && !b.classList.contains('vg-oculto')) b.classList.remove('active');
    });
    // favoritos: marca o favorito do lugar exato
    lista.querySelectorAll('.vg-fav-item').forEach(function (b) {
      trocar(b, !!i.f && b.dataset.chave === chave(i.f, i.d));
    });
    // seção aberta pela pílula da Administração: a lateral continua com Administração acesa
    if (admCtx()) {
      document.querySelectorAll('#tabstrip .tab-btn.active').forEach(function (b) { if (b.dataset.tabId !== '__admin__') b.classList.remove('active'); });
      var ba = document.querySelector('#tabstrip .tab-btn[data-tab-id="__admin__"]'); if (ba) trocar(ba, true);
    }
    // categoria da página aberta fica aberta
    aplicarAberturas();
    aplicarRecolhidos();
    onde();
  }
  function onde() {
    var el = $('vg-onde'); var i = infoAtual();
    if (el) {
      var txt = 'Visão geral';
      if (i && !i.home) {
        var promo = i.f ? promovidoDe(i.f, i.d) : null;
        var base = promo ? promo.rot : i.rotAba, det = i.d ? rotuloDestino(i.f, i.d) : '';
        txt = det && det !== base ? base + ' › ' + det : base;
        var ca = admCtx(); if (ca) txt = 'Administração › ' + ca.rot;
      }
      if (el.textContent !== txt) el.textContent = txt;
    }
    var vh = document.querySelector('.vg-home'), fora = !(i && i.home); if (vh && vh.classList.contains('fora') !== fora) vh.classList.toggle('fora', fora);
    estrela();
    if (window.__fbGlassOnde) window.__fbGlassOnde(infoCabecalho(i));
  }
  // categoria, título e destino da página aberta (cabeçalho de página da identidade glass)
  function infoCabecalho(i) {
    if (!i || i.home) return { home: true };
    if (i.tabId === '__admin__') return { cat: 'Administração do portal', rot: 'Administração', chave: '__admin__', admin: true };
    var ca = admCtx(); if (ca) return { cat: 'Administração do portal', rot: 'Administração', det: ca.rot, chave: '__admin__', f: i.f, admin: true };
    var promo = i.f ? promovidoDe(i.f, i.d) : null;
    if (!promo && i.f && SO_PROMOVIDOS[i.f]) promo = promovidos(i.f)[0];
    var cat = null;
    MENU_PLANO.forEach(function (c) { if (!cat && c.itens.some(function (it) { return promo ? it.f === i.f && it.d === promo.d : it.f === i.f && !it.d; })) cat = c; });
    if (!cat) cat = MENU_PLANO.filter(function (c) { return c.id === CATEGORIA_SOBRAS; })[0] || MENU_PLANO[MENU_PLANO.length - 1];
    var rot = promo ? promo.rot : i.rotAba, det = i.d ? rotuloDestino(i.f, i.d) : '';
    if (TITULO_DE[i.f] && !soPagina(i)) rot = TITULO_DE[i.f];
    else if (i.d && !promovidoDe(i.f, i.d) && rotSecao(i.f, i.d.split('.')[0])) rot = rotSecao(i.f, i.d.split('.')[0]);   // seção que não está na lateral
    return { cat: cat ? cat.rot : '', rot: rot, det: det && det !== rot ? det : '', f: i.f, d: i.d, chave: promo ? i.f + '|' + promo.d : i.f };
  }
  // categorias: aria-expanded acompanha o estado aberto/fechado (só mexe quando muda)
  function ariaCategorias() {
    document.querySelectorAll('#vg-menu .vg-cat').forEach(function (c) {
      var cab = c.querySelector('.vg-grupo-cab'), v = String(c.classList.contains('aberto'));
      if (cab && cab.getAttribute('aria-expanded') !== v) cab.setAttribute('aria-expanded', v);
    });
  }
  window.__fbMenuOnde = onde;
  function sincronizar(tabId) {
    var p = P(); if (!p) return;
    var t = p.abas().filter(function (x) { return x.id === tabId; })[0]; if (!t) return;
    var f = pasta(t.url), d = destinoAtual(tabId, f);
    S.estado[tabId] = d;
    if (p.ativa() === tabId) {
      var slug = p.slug(tabId), h = '#' + slug + (d ? '/' + d : '');
      if (slug && decodeURIComponent(location.hash) !== h) { try { history.replaceState(null, '', h); } catch (e) {} }
      marcar();
    }
  }
  // o portal chama depois de cada troca de aba (clique, favorito, link direto, voltar/avançar)
  window.__fbNovoAposAbrir = function (tabId, d, origem) {
    var p = P(); if (!p) return;
    if (tabId === '__home__' || tabId === '__admin__') { marcar(); return; }
    var t = p.abas().filter(function (x) { return x.id === tabId; })[0]; if (!t) return;
    var f = pasta(t.url);
    vigiarQuadro(tabId);
    var inicioPelaHistoria = false;
    if (d) S.estado[tabId] = d;
    else if (origem === 'historico' && DESTINOS[f] && DESTINOS[f].nav && !SO_PROMOVIDOS[f]) { S.estado[tabId] = ''; inicioPelaHistoria = true; }   // ex.: #documentos = grade de modelos
    else if (origem === 'historico' || origem === 'inicio') { /* sem destino no endereço: deixa a página como está */ }
    else S.estado[tabId] = '';
    marcar();
    if (d || !origem || inicioPelaHistoria) abrirDentro(tabId, f, d);
  };
  window.__fbNovoDestinoAtual = function (tabId) { return S.estado[tabId] || ''; };
  // cliques dentro da ferramenta (troca de sub-aba) atualizam endereço, marcação e estrela
  function vigiarQuadro(tabId) {
    var q = quadro(tabId); if (!q || q.dataset.vgVigiado) return;
    q.dataset.vgVigiado = '1';
    var ligar = function () {
      try {
        q.contentDocument.addEventListener('click', function () { setTimeout(function () { sincronizar(tabId); }, 350); }, true);
      } catch (e) {}
      setTimeout(function () { sincronizar(tabId); atualizarDisponiveis(); }, 600);
    };
    q.addEventListener('load', ligar);
    try { if (q.contentDocument && q.contentDocument.readyState === 'complete') ligar(); } catch (e) {}
  }

  // ---------------------------------------------------------------- favoritos
  function chave(f, d) { return f + (d ? '|' + d : ''); }
  function carregarFavoritos() {
    if (!S.uid) return;
    S.favs = lerLS('vg-favs-' + S.uid, []);
    desenharFavoritos();
    try {
      firebase.firestore().collection('perfis').doc(S.uid).get().then(function (doc) {
        var l = doc.exists && Array.isArray(doc.data().navFavoritos) ? doc.data().navFavoritos : null;
        if (l) { S.favs = l.filter(function (x) { return typeof x === 'string'; }); gravarLS('vg-favs-' + S.uid, S.favs); desenharFavoritos(); estrela(); estrelasAbas(); }
      }).catch(function () {});
    } catch (e) {}
  }
  function salvarFavoritos() {
    gravarLS('vg-favs-' + S.uid, S.favs);
    try { firebase.firestore().collection('perfis').doc(S.uid).set({ navFavoritos: S.favs }, { merge: true }).catch(function (e) { console.warn('favoritos:', e && e.message); }); } catch (e) {}
  }
  function alternarFavorito(k) {
    var i = S.favs.indexOf(k);
    if (i >= 0) S.favs.splice(i, 1); else S.favs.push(k);   // nunca duplica: a chave é única
    S.favs = S.favs.filter(function (x, j, a) { return a.indexOf(x) === j; }).slice(0, 40);
    salvarFavoritos(); desenharFavoritos(); estrela(); estrelasAbas();
  }
  // um favorito só aparece se a pessoa ainda tem acesso (aba liberada e, no destino, liberação confirmada)
  function resolverFavorito(k) {
    var p = k.split('|'), f = p[0], d = p[1] || '';
    if (INATIVAS[f]) return null;   // aba inativa (Organizar menu): some também dos favoritos
    var t = abaDaPasta(f); if (!t) return null;
    if (d && destinoLiberado(t.id, f, d) !== true) return null;
    var promo = d ? MENU.reduce(function (a, c) { return a || c.itens.filter(function (i) { return i.f === f && i.d === d; })[0]; }, null) : null;
    var rot = promo ? promo.rot : (d ? rotuloDestino(f, d) : nomeAba(t));
    var sec = promo ? '' : (d ? (promovidoDe(f, d) ? promovidoDe(f, d).rot : nomeAba(t)) : '');
    var icoBase = promovidoDe(f, d) ? promovidoDe(f, d).rot : t.label;
    return { k: k, tabId: t.id, f: f, d: d, rot: rot, sec: sec, ico: P().icone(icoBase) };
  }
  function desenharFavoritos() {
    var box = $('vg-favs'); if (!box) return;
    var itens = S.favs.map(resolverFavorito).filter(Boolean);
    var lista = box.querySelector('.vg-favs-lista');
    var html = itens.length ? itens.map(function (x) {
      var nome = x.rot + (x.sec ? ' — ' + x.sec : '');
      var ic = window.FBIcone ? lucide((G().icone(x.k) || G().icone(x.f, x.rot) || 'folder'), 'vg-fav-ic') : '';
      return '<div class="vg-linha vg-fav-linha">' + (ESTRELAS_NA_LATERAL ? estrelaAba(x.k, x.rot, true) : '') +
        '<button type="button" class="tab-btn vg-item vg-fav-item" data-chave="' + esc(x.k) + '" title="' + esc(nome) + '" aria-label="Abrir ' + esc(nome) + '">' + ic + x.ico +
        '<span class="vg-dois" aria-hidden="true"><span class="vg-l1">' + esc(x.rot) + '</span>' + (x.sec ? '<span class="vg-l2">' + esc(x.sec) + '</span>' : '') + '</span></button></div>';
    }).join('') : '<div class="vg-fav-vazio">Toque no + para adicionar páginas aqui.</div>';
    if (lista._vgHtml !== html) { lista._vgHtml = html; lista.innerHTML = html; }
    marcar();
  }
  // estrelinha antes do nome de cada aba da lateral; ao tocar, pede confirmação
  // botão próprio (irmão do botão que abre a aba): Tab/Enter/Espaço, aria-pressed e nome sem ambiguidade
  function rotuloEstrela(rot, on) { return on ? 'Remover ' + rot + ' dos favoritos' : 'Adicionar ' + rot + ' aos favoritos'; }
  function estrelaAba(k, rot, on) {
    var tit = esc(rotuloEstrela(rot, on));
    return '<button type="button" class="vg-aba-est' + (on ? ' on' : '') + '" data-k="' + esc(k) + '" data-rot="' + esc(rot) + '" aria-pressed="' + on + '" title="' + tit + '" aria-label="' + tit + '">' + (on ? ICONE_ESTRELA_CHEIA : ICONE_ESTRELA) + '</button>';
  }
  // põe o botão da aba numa linha com a estrela ao lado (os itens sem favorito ganham só o espaço, para alinhar)
  function linhaDe(b) {
    var l = b.parentNode;
    if (l && l.classList && l.classList.contains('vg-linha')) return l;
    l = document.createElement('div'); l.className = 'vg-linha';
    b.parentNode.insertBefore(l, b); l.appendChild(b);
    return l;
  }
  function chaveDoBotao(b) {
    if (b.classList.contains('vg-promo')) return chave(b.dataset.vgPasta, b.dataset.vgDest);
    var id = b.dataset.tabId; if (!id || id === '__admin__') return '';
    var t = P().abas().filter(function (x) { return x.id === id; })[0]; var f = t ? pasta(t.url) : '';
    return f && !SO_PROMOVIDOS[f] ? chave(f, '') : '';
  }
  // 22/11/2026: sem estrelinhas na lateral (pedido do escritório). Favoritar e desfavoritar ficam na estrela ao lado
  // do título da página; a lista de Favoritos continua no topo da lateral.
  var ESTRELAS_NA_LATERAL = true;   // protótipo 1 aprovado (29/11/2026): estrela à direita de cada página, aparece ao passar o mouse (proto.css)
  function estrelasAbas() {   // idempotente: só mexe no DOM quando algo muda
    var raiz = $('vg-menu'); if (!raiz || !P() || !ESTRELAS_NA_LATERAL) return;
    raiz.querySelectorAll('.vg-cat .tab-btn').forEach(function (b) {   // (nos submenus o CSS esconde o ícone)
      if (b.classList.contains('vg-oculto')) return;
      var l = linhaDe(b), k = chaveDoBotao(b);
      if (!k) { if (!l.querySelector('.vg-est-vaga')) l.insertAdjacentHTML('afterbegin', '<span class="vg-est-vaga" aria-hidden="true"></span>'); return; }
      var on = S.favs.indexOf(k) >= 0, e = l.querySelector(':scope > .vg-aba-est');
      if (!e) {
        var rot = (b.querySelector('span:not(.pending-badge):not(.tab-blink-dot)') || b).textContent.trim();
        l.insertAdjacentHTML('afterbegin', estrelaAba(k, rot, on)); return;
      }
      if (e.classList.contains('on') !== on) {
        e.classList.toggle('on', on); e.innerHTML = on ? ICONE_ESTRELA_CHEIA : ICONE_ESTRELA;
        var tit = rotuloEstrela(e.dataset.rot, on); e.title = tit; e.setAttribute('aria-label', tit); e.setAttribute('aria-pressed', String(on));
      }
    });
  }
  function confirmarFavorito(k, rot) {
    var on = S.favs.indexOf(k) >= 0;
    var box = $('vg-conf');
    if (!box) { box = document.createElement('div'); box.id = 'vg-conf'; box.className = 'vg-conf'; document.body.appendChild(box); }
    box.innerHTML = '<div class="vg-conf-caixa" role="dialog" aria-modal="true" aria-labelledby="vg-conf-tit">' +
      '<div class="vg-conf-ic' + (on ? '' : ' on') + '">' + ICONE_ESTRELA_CHEIA + '</div>' +
      '<div class="vg-conf-tit" id="vg-conf-tit">' + (on ? 'Remover dos favoritos?' : 'Favoritar esta aba?') + '</div>' +
      '<div class="vg-conf-txt">' + (on ? '<b>' + esc(rot) + '</b> sai da sua lista de Favoritos.' : '<b>' + esc(rot) + '</b> vai aparecer na sua lista de Favoritos, no topo do menu.') + '</div>' +
      (on && S.favs.length > 1 ? '<div class="vg-conf-mover-linha" role="group" aria-label="Ordem nos favoritos"><button type="button" class="vg-conf-mover" data-mover="-1"' + (S.favs.indexOf(k) === 0 ? ' disabled' : '') + '>Mover para cima</button>'
        + '<button type="button" class="vg-conf-mover" data-mover="1"' + (S.favs.indexOf(k) === S.favs.length - 1 ? ' disabled' : '') + '>Mover para baixo</button></div>' : '') +
      '<div class="vg-conf-bts"><button type="button" class="vg-conf-nao">Cancelar</button><button type="button" class="vg-conf-sim">' + (on ? 'Remover' : 'Favoritar') + '</button></div></div>';
    box.classList.add('aberto');
    var origem = document.activeElement;
    var fechar = function () {
      box.classList.remove('aberto'); document.removeEventListener('keydown', tecla, true);
      setTimeout(function () {
        var alvo = origem && document.contains(origem) ? origem : document.querySelector('#vg-menu .vg-aba-est[data-k="' + (window.CSS && CSS.escape ? CSS.escape(k) : k) + '"]');
        if (alvo && alvo.offsetParent !== null) alvo.focus();
      }, 0);
    };
    var tecla = function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); fechar(); } };
    document.addEventListener('keydown', tecla, true);
    box.onclick = function (ev) {
      if (ev.target === box || ev.target.closest('.vg-conf-nao')) { fechar(); return; }
      if (ev.target.closest('.vg-conf-sim')) { fechar(); if ((S.favs.indexOf(k) >= 0) === on) alternarFavorito(k); }
      var mv = ev.target.closest('[data-mover]');
      if (mv && !mv.disabled) {   // ordem estável e salva no perfil (mesmo armazenamento dos favoritos)
        var i = S.favs.indexOf(k), j = i + (+mv.dataset.mover);
        if (i >= 0 && j >= 0 && j < S.favs.length) { S.favs.splice(j, 0, S.favs.splice(i, 1)[0]); salvarFavoritos(); desenharFavoritos(); estrelasAbas(); }
        fechar();
      }
    };
    setTimeout(function () { var s = box.querySelector('.vg-conf-sim'); if (s) s.focus(); }, 0);
  }
  function abrirFavorito(k) {
    var x = resolverFavorito(k); if (!x) { desenharFavoritos(); return; }
    P().selectTab(x.tabId, { destino: x.d });
  }

  // estrela: favoritar a página aberta (ferramenta inteira e/ou o destino interno)
  function opcoesEstrela() {
    var i = infoAtual(); if (!i || i.home || !i.f || INATIVAS[i.f] || admCtx()) return [];
    var r = [], promo = promovidoDe(i.f, i.d) || (SO_PROMOVIDOS[i.f] ? promovidos(i.f)[0] : null);
    if (temItemPrincipal(i.f) && !promo) r.push({ k: chave(i.f, ''), rot: i.rotAba, tipo: 'Ferramenta inteira' });
    if (promo) r.push({ k: chave(i.f, promo.d), rot: promo.rot, tipo: 'Página' });
    if (i.d && (!promo || i.d !== promo.d) && destino(i.f, i.d)) r.push({ k: chave(i.f, i.d), rot: rotuloDestino(i.f, i.d), tipo: 'Seção desta página' });
    return r;
  }
  function estrela() {
    var b = $('vg-fav-btn'), m = $('vg-fav-pagina'); var ops = opcoesEstrela();
    var marcado = ops.some(function (o) { return S.favs.indexOf(o.k) >= 0; });
    // só mexe no que mudou: a casca observa a lista e qualquer mudança à toa viraria um laço sem fim
    [b, m].forEach(function (x) {
      if (!x) return;
      var vis = ops.length ? '' : 'none', est = marcado ? 'cheia' : 'vazia';
      if (x.style.display !== vis) x.style.display = vis;
      if (x.classList.contains('on') !== marcado) x.classList.toggle('on', marcado);
      if (x.getAttribute('aria-pressed') !== String(marcado)) x.setAttribute('aria-pressed', String(marcado));
      var rotE = marcado ? 'Remover dos favoritos' : 'Adicionar aos favoritos';
      if (x.getAttribute('aria-label') !== rotE) { x.setAttribute('aria-label', rotE); x.title = rotE; }
      var tx = x.querySelector('.gl-fav-txt'), t2 = marcado ? 'Favoritado' : 'Favoritar';
      if (tx && tx.textContent !== t2) tx.textContent = t2;
      var ic = x.querySelector('.vg-est');
      if (ic && ic.dataset.est !== est) { ic.dataset.est = est; ic.innerHTML = marcado ? ICONE_ESTRELA_CHEIA : ICONE_ESTRELA; }
    });
    var pop = $('vg-fav-pop'); if (pop && pop.classList.contains('aberto')) desenharPop();
  }
  function desenharPop() {
    var pop = $('vg-fav-pop'); var ops = opcoesEstrela();
    pop.innerHTML = '<div class="vg-pop-tit">Favoritos</div>' + ops.map(function (o) {
      var on = S.favs.indexOf(o.k) >= 0;
      return '<button type="button" class="vg-pop-op' + (on ? ' on' : '') + '" data-k="' + esc(o.k) + '"><span class="vg-est">' + (on ? ICONE_ESTRELA_CHEIA : ICONE_ESTRELA) + '</span>' +
        '<span class="vg-dois"><span class="vg-l1">' + esc(o.rot) + '</span><span class="vg-l2">' + esc(o.tipo) + (on ? ' · nos favoritos (toque para tirar)' : '') + '</span></span></button>';
    }).join('');
  }
  function abrirPop(ancora) {
    var pop = $('vg-fav-pop'); desenharPop();
    var r = ancora.getBoundingClientRect();
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.left = Math.round(Math.max(10, Math.min(window.innerWidth - 300, r.left - 10))) + 'px';
    pop.classList.add('aberto');
  }

  // ---------------------------------------------------------------- montar a barra lateral
  function categoriaAberta(id, padrao) { return S.abertas && S.abertas[id] !== undefined ? S.abertas[id] : padrao; }
  function montar() {
    var p = P(), lista = $('tabstrip-list'); if (!p || !lista || !p.perfil()) return;
    if (lista.querySelector('#vg-menu')) return;
    S.montando = true;
    var botoes = {};   // botões do portal por aba
    Array.prototype.forEach.call(lista.querySelectorAll('.tab-btn[data-tab-id]'), function (b) { botoes[b.dataset.tabId] = b; });
    var raiz = document.createElement('div'); raiz.id = 'vg-menu';
    // favoritos
    var favs = document.createElement('div'); favs.id = 'vg-favs'; favs.className = 'vg-favs';
    // título "Favoritos" com a estrela à frente; tocar nele recolhe ou mostra a lista (lembrado neste navegador)
    var recolhido = false; try { recolhido = localStorage.getItem('vg-favs-recolhido') === '1'; } catch (e) {}
    if (recolhido) favs.classList.add('recolhido');
    favs.innerHTML = '<div class="vg-favs-cab"><button type="button" class="vg-favs-tog" aria-expanded="' + !recolhido + '" aria-controls="vg-favs-lista" title="Mostrar ou recolher os favoritos">'
      + '<span class="vg-favs-est">' + ICONE_ESTRELA_CHEIA + '</span><span>Favoritos</span>' + (window.FBIcone ? lucide('chevron-down', 'vg-favs-chev') : '') + '</button><button type="button" class="vg-fav-pagina" id="vg-fav-pagina" title="Favoritar a página aberta" aria-label="Favoritar a página aberta"><span class="vg-est">' + ICONE_ESTRELA + '</span></button>'
      + '<button type="button" class="vg-favs-mais" id="vg-favs-mais" title="Adicionar páginas aos favoritos" aria-label="Adicionar páginas aos favoritos" aria-haspopup="dialog" aria-expanded="false">' + lucide('plus') + '</button>'
      + '</div><div class="vg-favs-g"><div class="vg-favs-lista" id="vg-favs-lista"></div></div>';
    favs.querySelector('.vg-favs-tog').addEventListener('click', function (ev) {
      ev.stopPropagation();
      var r = !favs.classList.contains('recolhido'), tog = this;
      animarAltura(favs.querySelector('.vg-favs-g'), !r, function () { favs.classList.toggle('recolhido', r); });
      tog.setAttribute('aria-expanded', String(!r));
      try { localStorage.setItem('vg-favs-recolhido', r ? '1' : '0'); } catch (e) {}
    });
    raiz.appendChild(favs);
    var achados = document.createElement('div'); achados.id = 'vg-achados'; achados.className = 'vg-achados'; raiz.appendChild(achados);
    var rotW = document.createElement('div'); rotW.className = 'gl-rot pt-sep-grupos'; rotW.setAttribute('aria-hidden', 'true'); raiz.appendChild(rotW);
    var usados = {};
    var abas = p.abas();
    var porPasta = {}; abas.forEach(function (t) { var f = pasta(t.url); if (f && !porPasta[f]) porPasta[f] = t; });
    function porItem(it, cx) {
      if (it.admin) { if (botoes.__admin__) { var sa = botoes.__admin__.querySelector('span'); if (sa && it.rot) sa.textContent = it.rot; cx.appendChild(botoes.__admin__); usados.__admin__ = 1; } return; }
      var t = porPasta[it.f]; if (!t || !p.permitida(t.id)) return;
      if (!it.d) {
        var b = botoes[t.id];
        if (!b) {   // abas que o portal põe na engrenagem (Aniversariantes, Sugestões, Meu Perfil)
          b = document.createElement('button'); b.type = 'button'; b.className = 'tab-btn'; b.dataset.tabId = t.id; b.dataset.vgCriado = '1';
          b.innerHTML = p.icone(t.label) + '<span>' + esc(t.label) + '</span>';
          b.title = t.label;
          b.addEventListener('click', function () { p.selectTab(t.id); });
        }
        var nm = it.rot || RENOMEAR[it.f];
        if (nm) { var sp = b.querySelector('span'); if (sp && sp.textContent !== nm) sp.textContent = nm; b.title = nm; }
        cx.appendChild(b); usados[t.id] = 1; return;
      }
      var bp = document.createElement('button'); bp.type = 'button'; bp.className = 'tab-btn vg-item vg-promo';
      var rp = it.rot || rotuloDestino(it.f, it.d) || it.d;
      bp.dataset.vgTab = t.id; bp.dataset.vgDest = it.d; bp.dataset.vgPasta = it.f; bp.title = rp;
      bp.innerHTML = p.icone(rp) + '<span>' + esc(rp) + '</span>';
      bp.style.display = 'none';   // aparece quando a ferramenta confirmar o acesso
      cx.appendChild(bp);
      if (SO_PROMOVIDOS[it.f]) usados[t.id] = 1;
    }
    var linhaFim = null;
    MENU.forEach(function (c, ci) {
      var fx = Object.keys(POS_FIXO).filter(function (k) { return POS_FIXO[k].g === c.id && !POS_FIXO[k].noLugar && !POS_FIXO[k].a; }).sort(function (a, b) { return POS_FIXO[a].r - POS_FIXO[b].r; });
      var cat = document.createElement('div'); cat.className = 'vg-grupo vg-cat aberto' + (ci === 0 ? ' vg-cat-primeira' : ''); cat.dataset.cat = c.id;
      if (!fx.length && c.itens.length === 1 && !c.itens[0].area && norm(nomeDoItem(c.itens[0], porPasta)) === norm(c.rot)) cat.classList.add('vg-cat-solo');
      var idItens = 'vg-cat-' + c.id;
      cat.innerHTML = '<button type="button" class="rt-grupo-rot rt-grupo-tog" data-cat="' + esc(c.id) + '" aria-expanded="true" aria-controls="' + idItens + '" title="Recolher ou mostrar o grupo"><span>' + esc(c.rot) + '</span>' + lucide('chevron-down', 'rt-grupo-chev') + '</button>'
        + '<div class="vg-grupo-itens" id="' + idItens + '" role="group" aria-label="' + esc(c.rot) + '"></div>';
      var cx = cat.querySelector('.vg-grupo-itens');
      var poeFixos = function (ate) { while (fx.length && POS_FIXO[fx[0]].i <= ate) cx.appendChild(itemFixo(fx.shift())); };
      c.itens.forEach(function (it, idx) {
        poeFixos(idx);
        if (!it.area) return porItem(it, cx);
        var ar = document.createElement('div'); ar.className = 'rt-area'; ar.dataset.area = it.area;
        var idSub = 'rt-sub-' + it.area;
        // 27/12/2026: tocar no nome abre a página (o submenu dela já aparece no alto); só a setinha mostra as páginas embaixo
        ar.innerHTML = '<button type="button" class="rt-area-cab" title="' + esc(it.rot) + '">' + lucide(icArea(it)) + '<span>' + esc(it.rot) + '</span></button>'
          + '<button type="button" class="rt-area-seta" aria-expanded="false" aria-controls="' + idSub + '" aria-label="Mostrar as páginas de ' + esc(it.rot) + '" title="Mostrar ou esconder as páginas">' + lucide('chevron-right', 'rt-chev') + '</button>'
          + '<div class="rt-subs-g"><div class="rt-subs" id="' + idSub + '" role="group" aria-label="' + esc(it.rot) + '"></div></div>';
        var sx = ar.querySelector('.rt-subs');
        // Início / Todas as páginas dentro da área (ex.: Todas as páginas em Escritório › Aprender)
        var fxa = Object.keys(POS_FIXO).filter(function (k) { return POS_FIXO[k].g === c.id && POS_FIXO[k].a === it.area; }).sort(function (a, b) { return POS_FIXO[a].r - POS_FIXO[b].r; });
        it.itens.forEach(function (y, j) { while (fxa.length && POS_FIXO[fxa[0]].i <= j) sx.appendChild(itemFixo(fxa.shift())); porItem(y, sx); });
        while (fxa.length) sx.appendChild(itemFixo(fxa.shift()));
        cx.appendChild(ar);
      });
      var antesDoFim = cx.lastChild;
      poeFixos(Infinity);
      if (ci === MENU.length - 1 && cx.lastChild && cx.lastChild !== antesDoFim && cx.lastChild.querySelector('.vg-fixo-proxy') && cx.children.length > 1) linhaFim = cx.lastChild;
      raiz.appendChild(cat);
    });
    // item fixo no fim do último grupo (padrão de Todas as páginas, 27/12/2026): fica num bloco próprio depois dos grupos, com
    // linha de separação, para aparecer para todos (mesmo quem não vê o último grupo) e não sumir quando o grupo é recolhido
    if (linhaFim) {
      var fimB = document.createElement('div'); fimB.className = 'vg-grupo vg-fim-bloco aberto';
      fimB.innerHTML = '<div class="vg-grupo-itens" role="group" aria-label="Fim do menu"></div>';
      linhaFim.classList.add('vg-fixo-fim'); fimB.firstChild.appendChild(linhaFim); raiz.appendChild(fimB);
    }
    // abas que não estão na configuração: entram no fim de Escritório (para não sumirem)
    var sobras = raiz.querySelector('.vg-cat[data-cat="' + CATEGORIA_SOBRAS + '"] .vg-grupo-itens') || [].slice.call(raiz.querySelectorAll('.vg-cat .vg-grupo-itens')).pop();
    var poeNasSobras = function (b) { sobras.appendChild(b); };
    // abas levadas para o topo ou a engrenagem (atalhos montados por aplicarTopo e pela engrenagem): saem da lateral no
    // computador; no celular (sem topo de atalhos nem engrenagem) continuam no menu, no fim de Escritório
    CFG.topo.concat(CFG.topoDir, CFG.engrenagem).forEach(function (x) {
      if (x.f && x.d) { var ant = sobras.lastChild; porItem(x, sobras); if (sobras.lastChild !== ant) sobras.lastChild.classList.add('vg-fora-lateral'); return; }
      if (!x.f) return; var t = porPasta[x.f]; if (!t || usados[t.id]) return;
      usados[t.id] = 1; if (botoes[t.id]) { botoes[t.id].classList.add('vg-fora-lateral'); poeNasSobras(botoes[t.id]); }
    });
    Object.keys(botoes).forEach(function (id) {
      var b = botoes[id];
      if (usados[id]) return;
      var t = abas.filter(function (x) { return x.id === id; })[0];
      if (t && SO_PROMOVIDOS[pasta(t.url)]) { b.classList.add('vg-oculto'); raiz.appendChild(b); return; }
      // aba inativa (Organizar menu › Apagar): continua no portal, escondida para todos (computador e celular)
      if (t && INATIVAS[pasta(t.url)]) { b.classList.add('vg-oculto'); b.classList.add('vg-inativa'); raiz.appendChild(b); return; }
      poeNasSobras(b);
    });
    // os botões das ferramentas que só existem pelos itens promovidos ficam escondidos (o portal ainda os usa)
    Object.keys(botoes).forEach(function (id) {
      var t = abas.filter(function (x) { return x.id === id; })[0];
      if (t && SO_PROMOVIDOS[pasta(t.url)] && botoes[id].parentNode !== raiz) { botoes[id].classList.add('vg-oculto'); raiz.appendChild(botoes[id]); }
    });
    // ícone Lucide de cada item (visível no menu recolhido, inclusive itens sem ícone próprio no portal)
    raiz.querySelectorAll('.vg-cat .tab-btn').forEach(function (b) {
      if (b.querySelector(':scope > .gl-ic')) return;
      var k = '';
      if (b.classList.contains('vg-promo')) k = b.dataset.vgPasta + '|' + b.dataset.vgDest;
      else if (b.dataset.tabId === '__admin__') k = '__admin__';
      else { var tb = abas.filter(function (x) { return x.id === b.dataset.tabId; })[0]; k = tb ? pasta(tb.url) : ''; }
      var sp0 = b.querySelector('span');
      b.insertAdjacentHTML('afterbegin', lucide(G().icone(k, sp0 ? sp0.textContent : b.title) || 'folder'));
    });
    // o que sobrou do portal (títulos e divisórias) sai da lista
    Array.prototype.slice.call(lista.children).forEach(function (n) { if (n !== raiz) n.remove(); });
    lista.appendChild(raiz);
    var tsF = $('tabstrip');   // originais fora do lugar ficam escondidos (o CSS esconde; continuam no portal e são eles que abrem)
    if (tsF) { tsF.classList.toggle('vg-sem-inicio', !!POS_FIXO.inicio && !POS_FIXO.inicio.noLugar); tsF.classList.toggle('vg-sem-paginas', !!POS_FIXO.paginas && !POS_FIXO.paginas.noLugar); }
    // ferramentas com itens promovidos: carrega o quadro em segundo plano para confirmar o que a pessoa pode abrir
    Object.keys(SO_PROMOVIDOS).concat(['documentos']).forEach(function (f) { if (!(DESTINOS[f] || {}).nav) return; var t = porPasta[f]; if (t && p.permitida(t.id)) { p.quadro(t.id); vigiarQuadro(t.id); } });
    S.montando = false;
    // animação de entrada das páginas de uma área só depois de montado (ao carregar, nada fica piscando)
    setTimeout(function () { var tm = $('tabstrip'); if (tm) tm.classList.add('rt-movimento'); }, 900);
    atualizarDisponiveis();
    desenharFavoritos();
    estrelasAbas();
    aplicarAberturas();
    marcar();
    aplicarRecolhidos();
    aplicarTopo();
  }
  // item igual ao Início / Todas as páginas, no lugar escolhido em Organizar menu: o clique aciona o original (mesmo comportamento,
  // inclusive fechar o menu do celular); acende pelo CSS, com o mesmo estado do original
  // área com a pasta (padrão de área nova no Organizar menu): ícone pelo nome; senão, o do primeiro item dela
  function icArea(it) {
    if (it.ic && it.ic !== 'folder') return it.ic;
    var n = G().iconeNome ? G().iconeNome(it.rot) : '';
    if (n) return n;
    var y = (it.itens || []).filter(function (x) { return x && x.f; })[0];
    return (y && G().icone(y.d ? y.f + '|' + y.d : y.f, y.rot)) || 'layers';
  }
  function itemFixo(k) {
    var f = FIXOS[k], l = document.createElement('div'); l.className = 'vg-linha';
    l.innerHTML = '<span class="vg-est-vaga" aria-hidden="true"></span><button type="button" class="pt-nav-item vg-fixo-proxy" data-vg-fixo="' + k + '" title="' + esc(f.rot) + '">' + lucide(f.ic) + '<span>' + esc(f.rot) + '</span></button>';
    l.querySelector('button').addEventListener('click', function () { acionarFixo(k); });
    return l;
  }
  function acionarFixo(k) {
    var o = document.querySelector(FIXOS[k].sel); if (o) { o.click(); return; }
    if (k === 'paginas') { if (window.__ptMapa) window.__ptMapa.abrir(); return; }
    var h = $('mbn-home'); if (h) h.click();
  }
  // nome que o item mostra na lateral (para comparar com o nome do grupo)
  function nomeDoItem(it, porPasta) {
    if (it.admin) return it.rot || 'Administração';
    if (it.rot) return it.rot;
    if (it.d) return rotuloDestino(it.f, it.d) || it.d;
    var t = porPasta[it.f]; return RENOMEAR[it.f] || (t && t.label) || it.f;
  }
  // nova organização (salva agora ou chegada do banco): troca a lateral sem recarregar a página
  function remontar() {
    var lista = $('tabstrip-list'), raiz = lista && lista.querySelector('#vg-menu'); if (!raiz) return;
    S.montando = true;
    [].slice.call(raiz.querySelectorAll('.tab-btn[data-tab-id]')).forEach(function (b) {
      if (b.dataset.vgCriado) return;   // criados para abas da engrenagem: a montagem cria de novo se precisar
      b.classList.remove('vg-oculto'); b.classList.remove('vg-fora-lateral'); b.classList.remove('vg-inativa'); lista.appendChild(b);
    });
    raiz.remove();
    S.montando = false;
    montar();
  }

  // ---------------------------------------------------------------- topo e engrenagem (Organizar menu)
  // Os botões continuam sendo os do portal: aqui só se esconde o que foi tirado ou levado para a engrenagem, troca o nome
  // mostrado, aplica a ordem (CSS order, sem mover os botões do portal) e cria os atalhos de abas e de itens da engrenagem.
  // Esconder ou mudar de lugar não muda permissão nenhuma (a janela e os dados continuam com as regras de sempre).
  // A ordem e os atalhos valem só no computador; no celular o topo continua como sempre.
  var NO_TOPO_PC = window.matchMedia('(min-width: 861px)');
  function lerOrig(el, k, v) { if (el.dataset[k] === undefined) el.dataset[k] = v == null ? '' : v; return el.dataset[k]; }
  function renomearBotao(el, b, rot) {
    var tit = lerOrig(el, 'vgTitOrig', el.getAttribute('title')), ar = lerOrig(el, 'vgAriaOrig', el.getAttribute('aria-label'));
    var sp = b.texto ? el.querySelector(':scope > span:last-of-type') : null, sTx = sp ? lerOrig(el, 'vgTxtOrig', sp.textContent) : '';
    var nt = rot || tit, na = rot || ar;
    if ((el.getAttribute('title') || '') !== nt) { if (nt) el.setAttribute('title', nt); else el.removeAttribute('title'); }
    if ((el.getAttribute('aria-label') || '') !== na) { if (na) el.setAttribute('aria-label', na); else el.removeAttribute('aria-label'); }
    if (sp) { var tx = rot || sTx; if (sp.textContent !== tx) sp.textContent = tx; }
  }
  function nomeDaAbaCfg(x, t) { return x.rot || (x.d ? rotuloDestino(x.f, x.d) || x.d : nomeAba(t)); }
  function chaveItem(x) { return x.botao ? 'b:' + x.botao : 'f:' + x.f + '|' + (x.d || ''); }
  function elBotao(k) { var b = BOTOES[k]; return b && b.sel ? document.querySelector(b.sel) : null; }
  // itens da engrenagem que o portal montou (os que foram levados para o topo são acionados por aqui)
  var ENG_ELS = {};
  function botaoDisponivel(k) {   // o botão existe para esta pessoa (ex.: holerites só para CLT, Agenda só com a aba)
    var b = BOTOES[k]; if (!b) return false;
    if (b.lado === 'eng') return !!ENG_ELS[k];
    var el = elBotao(k); return !!el && el.style.display !== 'none' && !el.hidden;
  }
  function acionarBotao(k) {
    var b = BOTOES[k], el = b && b.lado === 'eng' ? ENG_ELS[k] : (b && b.clique ? document.querySelector(b.clique) : elBotao(k));
    if (el) setTimeout(function () { el.click(); }, 0);   // depois do clique atual (que fecharia o menu recém-aberto)
  }
  function topoNaOrdemPadrao() {
    var k = function (l) { return l.map(chaveItem).join(','); };   // só os botões do portal: com Senhas no topo a ordem é aplicada
    return k(CFG.topo) === k(TOPO_PADRAO) && k(CFG.topoDir) === k(TOPO_DIR_PADRAO);
  }
  var topoObs = null, tTopo = 0;
  function aplicarTopo() {
    var p = P(), tb = $('topbar'), wrap = $('user-menu-wrap'); if (!p || !p.perfil() || !tb || !CFG) return;
    var pc = NO_TOPO_PC.matches;
    var fora = {}, naEng = {}, nomes = {};
    CFG.tirados.forEach(function (x) { fora[x.botao] = 1; });
    CFG.engrenagem.forEach(function (x) { if (x.botao && BOTOES[x.botao].lado === 'topo') naEng[x.botao] = 1; });
    CFG.topo.concat(CFG.topoDir).forEach(function (x) { if (x.botao) nomes[x.botao] = x.rot || ''; });
    Object.keys(BOTOES).forEach(function (k) {
      var b = BOTOES[k]; if (b.lado !== 'topo' || !b.sel) return;
      var el = document.querySelector(b.sel); if (!el) return;
      if (el.classList.contains('vg-cfg-oculto') !== !!fora[k]) el.classList.toggle('vg-cfg-oculto', !!fora[k]);
      if (el.classList.contains('vg-cfg-na-eng') !== !!naEng[k]) el.classList.toggle('vg-cfg-na-eng', !!naEng[k]);
      if (nomes[k] || el.dataset.vgTitOrig !== undefined) renomearBotao(el, b, nomes[k]);
    });
    // atalhos no topo: abas (só para quem tem a aba e, no destino interno, a liberação confirmada) e itens da engrenagem
    var abas = p.abas(), itens = { esq: [], dir: [] };
    [['esq', CFG.topo], ['dir', CFG.topoDir]].forEach(function (par) {
      par[1].forEach(function (x) {
        if (x.botao) {
          var b = BOTOES[x.botao]; if (b.lado === 'topo') return;   // botão do próprio topo: já existe
          itens[par[0]].push({ chave: chaveItem(x), bot: x.botao, rot: x.rot || b.rot, ic: b.ic || 'folder' });
          return;
        }
        var t = abas.filter(function (a) { return pasta(a.url) === x.f; })[0]; if (!t || !p.permitida(t.id)) return;
        itens[par[0]].push({ chave: chaveItem(x), tabId: t.id, f: x.f, d: x.d || '', rot: nomeDaAbaCfg(x, t), ic: G().icone(x.d ? x.f + '|' + x.d : x.f, nomeDaAbaCfg(x, t)) || 'folder' });
      });
    });
    var velho = $('vg-topo-atalhos'); if (velho) velho.remove();   // caixa única de antes (v415)
    function montarZona(zona, pai) {
      if (!pai) return;
      var lista = itens[zona], icone = zona === 'dir';
      var html = lista.map(function (a) {
        var dados = a.bot ? ' data-vg-bot="' + esc(a.bot) + '"' : ' data-vg-tab="' + esc(a.tabId) + '" data-vg-dest="' + esc(a.d) + '" data-vg-pasta="' + esc(a.f) + '"';
        var vidro = a.f === 'fb-sac' ? ' vg-topo-vidro' : '';   // 27/12/2026: FB SAC no topo com botão de vidro (estilo Apple)
        return '<button type="button" class="' + (icone ? 'user-menu-btn vg-topo-atalho vg-topo-icone' : 'gl-secundario vg-topo-atalho') + vidro + '" data-vg-chave="' + esc(a.chave) + '"' + dados
          + ' title="' + esc(a.rot) + '"' + (icone ? ' aria-label="' + esc(a.rot) + '">' + lucide(a.ic) : '>' + lucide(a.ic) + '<span>' + esc(a.rot) + '</span>') + '</button>';
      }).join('');
      var atuais = [].slice.call(pai.querySelectorAll(':scope > .vg-topo-atalho'));
      if (pai._vgHtml !== html || atuais.length !== lista.length) {
        atuais.forEach(function (b) { b.remove(); });
        pai._vgHtml = html;
        var tmp = document.createElement('div'); tmp.innerHTML = html;
        while (tmp.firstChild) pai.appendChild(tmp.firstChild);   // no fim (a posição na tela vem da ordem)
      }
      pai.querySelectorAll(':scope > .vg-topo-atalho').forEach(function (b) {
        var ok = b.dataset.vgBot ? botaoDisponivel(b.dataset.vgBot) : (!b.dataset.vgDest || destinoLiberado(b.dataset.vgTab, b.dataset.vgPasta, b.dataset.vgDest) === true);
        if (b.hidden !== !ok) b.hidden = !ok;
      });
    }
    montarZona('esq', tb); montarZona('dir', wrap);
    if (window.__fbMarcarFbsacTopo) window.__fbMarcarFbsacTopo();   // botão redesenhado: recoloca o número de conversas sem resposta
    // ordem: só quando difere do padrão (o padrão é a ordem em que o topo já aparece) e só no computador
    var usados = [];
    var ord = function (el, n) { if (!el) return; usados.push(el); if (el.dataset.vgOrd !== String(n)) { el.style.setProperty('order', String(n), 'important'); el.dataset.vgOrd = String(n); } };
    var elDe = function (pai, x) { return x.botao && BOTOES[x.botao].lado === 'topo' ? elBotao(x.botao) : pai && pai.querySelector(':scope > .vg-topo-atalho[data-vg-chave="' + chaveItem(x).replace(/["\\]/g, '') + '"]'); };
    if (pc && !topoNaOrdemPadrao()) {
      var n = 10, oTema = -1;
      CFG.topo.forEach(function (x) { ord(elDe(tb, x), n); if (x.botao === 'tema') oTema = n; n += 4; });
      // os dois espaços flexíveis do topo ficam em volta do tema (sem tema: no começo)
      var e1 = tb.querySelector(':scope > .rt-esp1'), e2 = tb.querySelector(':scope > .rt-esp2');
      if (oTema >= 0) { ord(e1, oTema - 1); ord(e2, oTema + 1); } else { ord(e1, 1); ord(e2, 2); }
      ord(wrap, 1000); ord(tb.querySelector(':scope > .logout-wrap'), 1001);
      var m = 10; CFG.topoDir.forEach(function (x) { ord(elDe(wrap, x), m); m += 2; });
    }
    [].slice.call(tb.querySelectorAll('[data-vg-ord]')).forEach(function (el) {
      if (usados.indexOf(el) >= 0) return; el.style.removeProperty('order'); delete el.dataset.vgOrd;
    });
    medirAperto();
    if (!topoObs) {   // o portal refaz partes do topo (sino, megafone, Agenda): reaplica, no máximo uma vez por quadro
      topoObs = new MutationObserver(function () { if (!tTopo) tTopo = requestAnimationFrame(function () { tTopo = 0; aplicarTopo(); }); });
      topoObs.observe(tb, { childList: true, subtree: true });
      var troca = function () { aplicarTopo(); };
      if (NO_TOPO_PC.addEventListener) NO_TOPO_PC.addEventListener('change', troca); else if (NO_TOPO_PC.addListener) NO_TOPO_PC.addListener(troca);
      if (window.ResizeObserver) new ResizeObserver(function () { medirAperto(); }).observe(tb);
      else window.addEventListener('resize', medirAperto);
    }
  }
  // tela estreita com atalhos a mais: os atalhos da esquerda ficam só com o ícone (o nome aparece ao parar o mouse),
  // para o topo não passar da largura da tela; o bloco de quem está online não encolhe por baixo da chave do tema
  function medirAperto() {
    var tb = $('topbar'); if (!tb) return;
    var tem = NO_TOPO_PC.matches && !!tb.querySelector(':scope > .vg-topo-atalho:not([hidden])');
    if (tb.classList.contains('vg-tem-atalho') !== tem) tb.classList.toggle('vg-tem-atalho', tem);
    var apertado = false;
    if (tem) {
      tb.classList.remove('vg-topo-aperto');
      apertado = tb.scrollWidth > tb.clientWidth + 1;
    }
    if (tb.classList.contains('vg-topo-aperto') !== apertado) tb.classList.toggle('vg-topo-aperto', apertado);
  }
  document.addEventListener('click', function (ev) {
    var a = ev.target.closest && ev.target.closest('.vg-topo-atalho'); if (!a) return;
    ev.preventDefault();
    if (a.dataset.vgBot) { var p0 = P(); if (p0 && p0.fecharEngrenagem) p0.fecharEngrenagem(); acionarBotao(a.dataset.vgBot); return; }
    P().selectTab(a.dataset.vgTab, a.dataset.vgDest ? { destino: a.dataset.vgDest } : {});
  });
  // engrenagem: o portal monta os botões de sempre; aqui ficam na ordem e com os nomes da organização. A engrenagem não repete
  // o que já está no topo (Tema, se a chave do tema está no topo; Perfil, se a foto do perfil está no topo).
  function iguais(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function repeteOTopo(x) {
    var tem = function (k) { return CFG.topo.concat(CFG.topoDir).some(function (y) { return y.botao === k; }); };
    if (x.botao === 'tema-eng') return tem('tema');
    if (!x.botao && x.f === 'perfil' && !x.d) return tem('perfil-foto');
    return false;
  }
  // divisórias da engrenagem como as do portal: tema | abas | holerites, logomarcas, instalador | voltar | sair
  var GRUPO_ENG = { 'tema-eng': 1, 'holerites-meus': 3, logomarcas: 3, 'baixar-sistema': 3, sair: 5 };
  window.__fbMenuEngrenagem = function (dd) {
    var p = P(); if (!dd || !p || !p.perfil() || !CFG) return;
    var abas = p.abas(), achados = {}, porAba = {};
    [].slice.call(dd.children).forEach(function (el) {
      var k = '', tx = (el.textContent || '').trim();
      if (el.id === 'theme-toggle') k = 'tema-eng';
      else if (el.classList.contains('logout-item')) k = 'sair';
      else if (el.dataset && el.dataset.tabId) {
        var t = abas.filter(function (a) { return a.id === el.dataset.tabId; })[0], f = t ? pasta(t.url) : '';
        if (f === 'sugestoes') k = 'sugestoes-eng'; else if (f) { porAba[f] = el; return; }
      }
      else if (/^Meus holerites/.test(tx)) k = 'holerites-meus';
      else if (/^Logomarcas/.test(tx)) k = 'logomarcas';
      else if (/^Baixar o sistema/.test(tx)) k = 'baixar-sistema';
      if (k) achados[k] = el;
    });
    ENG_ELS = achados;
    while (dd.firstChild) dd.removeChild(dd.firstChild);
    var divisoria = function () { var d = document.createElement('div'); d.className = 'user-menu-divider'; dd.appendChild(d); };
    var postos = [];
    CFG.engrenagem.forEach(function (x) {
      if (repeteOTopo(x)) return;
      if (x.botao) {
        var bt = BOTOES[x.botao];
        if (bt.lado === 'topo') {   // botão do topo levado para a engrenagem: entrada que aciona o botão (escondido no topo)
          var be = document.createElement('button'); be.type = 'button'; be.dataset.vgBot = x.botao;
          be.innerHTML = lucide(bt.ic || 'folder') + '<span>' + esc(x.rot || bt.rot) + '</span>';
          be.hidden = !botaoDisponivel(x.botao);
          be.addEventListener('click', function (ev) { ev.stopPropagation(); if (p.fecharEngrenagem) p.fecharEngrenagem(); acionarBotao(x.botao); });
          postos.push({ g: 2, el: be }); return;
        }
        var el = achados[x.botao]; if (!el) return;   // botão que essa pessoa não tem (ex.: holerites só para CLT)
        if (x.rot) { var sp = el.querySelector('span:last-of-type') || el.querySelector('span'); if (el.id === 'theme-toggle') sp = el.querySelector('#theme-label'); if (sp) sp.textContent = x.rot; }
        postos.push({ g: GRUPO_ENG[x.botao] || 2, el: el }); return;
      }
      var t = abas.filter(function (a) { return pasta(a.url) === x.f && p.permitida(a.id); })[0]; if (!t) return;
      var b = !x.d && porAba[x.f];
      if (!b) {
        b = document.createElement('button'); b.type = 'button'; if (!x.d) b.dataset.tabId = t.id;
        b.innerHTML = p.icone(t.label) + '<span></span>';
        b.addEventListener('click', function () { p.selectTab(t.id, x.d ? { destino: x.d } : {}); if (p.fecharEngrenagem) p.fecharEngrenagem(); });
      }
      var s2 = b.querySelector('span:last-of-type'); if (s2) s2.textContent = nomeDaAbaCfg(x, t);
      postos.push({ g: 2, el: b });
    });
    var ult = null;
    postos.forEach(function (x) { if (ult !== null && x.g !== ult) divisoria(); dd.appendChild(x.el); ult = x.g; });
    aplicarTopo();
  };
  // ao abrir a engrenagem, confere de novo quais entradas de botões do topo existem para esta pessoa (os botões aparecem depois)
  document.addEventListener('click', function (ev) {
    var g = ev.target.closest && ev.target.closest('#user-menu-btn'); if (!g) return;
    var dd = $('user-menu-dropdown'); if (!dd) return;
    dd.querySelectorAll(':scope > button[data-vg-bot]').forEach(function (b) { var ok = botaoDisponivel(b.dataset.vgBot); if (b.hidden !== !ok) b.hidden = !ok; });
  }, true);

  // ---------------------------------------------------------------- organização salva no banco (configPortal/menuNovo)
  var cfgUnsub = null;
  function aplicarNova(c) {
    if (!c) return;
    gravarLS('vg-menu-cfg', c);
    if (iguais(c, CFG)) return;
    usarCfg(c);
    remontar();
    var p = P(); if (p && p.refazerEngrenagem) p.refazerEngrenagem();
    aplicarTopo();
  }
  function ouvirCfg() {
    if (cfgUnsub) return;
    try {
      cfgUnsub = firebase.firestore().collection('configPortal').doc('menuNovo').onSnapshot(function (doc) {
        var d = doc.exists ? doc.data() : null;
        CFG_META = d ? { por: d.por && typeof d.por.nome === 'string' ? d.por.nome.slice(0, 80) : '', em: d.atualizadoEm && d.atualizadoEm.toMillis ? d.atualizadoEm.toMillis() : null } : null;
        aplicarNova((d && limparCfg(d)) || padrao());
      }, function (e) { console.warn('organização do menu:', e && e.message); });
    } catch (e) {}
  }
  function pararCfg() { if (cfgUnsub) { try { cfgUnsub(); } catch (e) {} cfgUnsub = null; } }
  function salvarCfg(c) {
    var p = P(), perf = p && p.perfil();
    if (!perf || perf.role !== 'admin') return Promise.reject(new Error('Só o administrador muda a organização do menu.'));
    var limpo = limparCfg(c);
    if (!limpo) return Promise.reject(new Error('A organização veio vazia ou com formato desconhecido.'));
    var u = firebase.auth().currentUser;
    return firebase.firestore().collection('configPortal').doc('menuNovo').set({
      versao: 3, fixos: 3, menu: limpo.menu, topo: limpo.topo, topoDir: limpo.topoDir, engrenagem: limpo.engrenagem, tirados: limpo.tirados, inativos: limpo.inativos,
      atualizadoEm: firebase.firestore.FieldValue.serverTimestamp(), por: { uid: u ? u.uid : '', nome: String(perf.displayName || perf.email || '').slice(0, 80) }
    }).then(function () { aplicarNova(limpo); return JSON.parse(JSON.stringify(limpo)); });
  }

  // ---------------------------------------------------------------- prévia: a ferramenta de verdade numa janela por cima (Organizar menu)
  function abrirPrevia(lista, i0) {
    if (!Array.isArray(lista) || !lista.length) return;
    var i = Math.max(0, Math.min(lista.length - 1, +i0 || 0)), p = P();
    var velho = $('vg-previa'); if (velho) velho.remove();
    var v = document.createElement('div'); v.id = 'vg-previa'; v.className = 'vg-previa';
    var origem = document.activeElement, vez = 0;
    function vazio(tit, txt) { return '<div class="vg-previa-vazio"><b>' + esc(tit) + '</b>' + esc(txt || '') + '</div>'; }
    function abrirDestinoNaPrevia(ifr, f, d, meu) {
      var de = destino(f, d); if (!de) return;
      var base = d.split('.')[0], t0 = Date.now();
      (function laco() {
        if (meu !== vez || !document.contains(ifr)) return;
        var w = null; try { w = ifr.contentWindow && ifr.contentDocument && ifr.contentDocument.readyState === 'complete' ? ifr.contentWindow : null; } catch (e) {}
        var feito = false;
        try {
          if (w && de.nav && w.fbNav && w.fbNav.disponivel(de.sel ? base : d) !== null) {
            if (w.fbNav.abrir(de.sel ? base : d) !== false && de.sel) setTimeout(function () { try { var el = ifr.contentDocument.querySelector(de.sel); if (el) el.click(); } catch (e) {} }, 400);
            feito = true;
          } else if (w && !de.nav && de.sel) { var el = w.document.querySelector(de.sel); if (visivel(el)) { el.click(); feito = true; } }
        } catch (e) {}
        if (!feito && Date.now() - t0 < 20000) setTimeout(laco, 200);
      })();
    }
    function mostrar() {
      vez++;
      var it = lista[i] || {}, rot = String(it.rot || ''), cam = String(it.cam || '');
      var t = it.f && RX_PASTA.test(it.f) ? abaDaPasta(it.f) : null, d = typeof it.d === 'string' && RX_DEST.test(it.d) ? it.d : '';
      var url = t && p.urlDaAba ? p.urlDaAba(t.id) : '';
      v.innerHTML = '<div class="vg-previa-caixa" role="dialog" aria-modal="true" aria-label="Prévia: ' + esc(rot) + '">'
        + '<div class="vg-previa-cab"><div class="vg-previa-tit"><b>' + esc(rot) + '</b><small>' + esc(cam) + (it.desc ? ' · ' + esc(it.desc) : '') + '</small></div>'
        + (t ? '<button type="button" class="gl-secundario" data-abrir>Abrir no portal</button>' : '')
        + '<button type="button" class="vg-previa-bt" data-ant title="Anterior (seta para a esquerda)" aria-label="Anterior">←</button>'
        + '<button type="button" class="vg-previa-bt" data-prox title="Próxima (seta para a direita)" aria-label="Próxima">→</button>'
        + '<button type="button" class="vg-previa-bt" data-fechar title="Fechar (Esc)" aria-label="Fechar">✕</button></div>'
        + '<div class="vg-previa-corpo"></div>'
        + '<div class="vg-previa-pe"><span>' + (i + 1) + ' de ' + lista.length + '</span><span>← → passa para a próxima · Esc fecha</span></div></div>';
      var corpo = v.querySelector('.vg-previa-corpo');
      if (it.admin) corpo.innerHTML = vazio('Administração do Portal', 'É a tela em que você está agora.');
      else if (url) {
        var ifr = document.createElement('iframe'); ifr.title = 'Prévia: ' + rot; ifr.src = url;
        corpo.appendChild(ifr);
        if (d) { var meu = vez; ifr.addEventListener('load', function () { abrirDestinoNaPrevia(ifr, it.f, d, meu); }); }
      } else if (it.botao) corpo.innerHTML = vazio('Este item não tem uma tela própria', it.desc ? String(it.desc).charAt(0).toUpperCase() + String(it.desc).slice(1) + '.' : '');
      else corpo.innerHTML = vazio('Aba não encontrada', 'Esta aba não existe no portal ou não está liberada para a sua conta.');
      var fc = v.querySelector('[data-fechar]'); if (fc) fc.focus();
    }
    function fechar() { vez++; v.remove(); document.removeEventListener('keydown', tecla, true); if (origem && document.contains(origem)) try { origem.focus(); } catch (e) {} }
    function tecla(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); }
      else if (e.key === 'ArrowRight' && !/input|textarea|select/i.test((e.target && e.target.tagName) || '')) { i = (i + 1) % lista.length; mostrar(); }
      else if (e.key === 'ArrowLeft' && !/input|textarea|select/i.test((e.target && e.target.tagName) || '')) { i = (i - 1 + lista.length) % lista.length; mostrar(); }
    }
    v.addEventListener('click', function (e) {
      if (e.target === v || e.target.closest('[data-fechar]')) return fechar();
      if (e.target.closest('[data-prox]')) { i = (i + 1) % lista.length; mostrar(); return; }
      if (e.target.closest('[data-ant]')) { i = (i - 1 + lista.length) % lista.length; mostrar(); return; }
      if (e.target.closest('[data-abrir]')) {
        var it = lista[i] || {}, t = abaDaPasta(it.f); fechar();
        if (t) p.selectTab(t.id, it.d ? { destino: it.d } : {});
      }
    });
    document.addEventListener('keydown', tecla, true);
    document.body.appendChild(v);
    mostrar();
  }
  window.__fbMenuPreviaAberta = function () { return !!$('vg-previa'); };
  function aplicarAberturas() {
    var lista = $('tabstrip-list'); if (!lista) return;
    S.areas = S.areas || lerLS('rt-areas', {});
    lista.querySelectorAll('.vg-cat').forEach(function (c) { c.classList.add('aberto'); });
    lista.querySelectorAll('.rt-area').forEach(function (ar) {
      var temAtivo = !!ar.querySelector('.rt-subs .tab-btn.active'), id = ar.dataset.area;
      var aberta = S.areas[id] === true;   // 27/12/2026: só abre pela setinha (a página em uso não abre a área sozinha)
      ar.classList.toggle('ativa', temAtivo);
      if (ar.classList.contains('aberta') !== aberta) ar.classList.toggle('aberta', aberta);
      var seta = ar.querySelector('.rt-area-seta');
      if (seta && seta.getAttribute('aria-expanded') !== String(aberta)) {
        seta.setAttribute('aria-expanded', String(aberta));
        var nm = (ar.querySelector('.rt-area-cab span') || {}).textContent || '';
        seta.setAttribute('aria-label', (aberta ? 'Esconder as páginas de ' : 'Mostrar as páginas de ') + nm);
      }
    });
  }
  // 27/12/2026: grupo inteiro recolhido (ex.: Jurídico) — tocar no nome do grupo esconde ou mostra as abas dele. Fica lembrado
  // neste navegador; com o menu recolhido (só ícones) tudo continua à vista. O 1º grupo tem o nome acima do Início (rito.js):
  // recolhido, some também o Início e o Todas as páginas que estão no lugar de sempre.
  var RECOLHIDOS = lerLS('vg-cat-recolhidos', {}) || {};
  function aplicarRecolhidos() {
    var ts = $('tabstrip'); if (!ts) return;
    var g1 = null;
    ts.querySelectorAll('#vg-menu .vg-cat').forEach(function (c) {
      if (c.classList.contains('vg-cat-primeira')) g1 = c;
      var r = !!RECOLHIDOS[c.dataset.cat] && !c.classList.contains('vg-cat-solo');
      if (c.classList.contains('vg-recolhido') !== r) c.classList.toggle('vg-recolhido', r);
      var at = r && !!c.querySelector('.tab-btn.active, .rt-area.ativa');
      if (c.classList.contains('vg-recolhido-ativo') !== at) c.classList.toggle('vg-recolhido-ativo', at);
      var b = c.querySelector(':scope > .rt-grupo-tog'); if (b && b.getAttribute('aria-expanded') !== String(!r)) b.setAttribute('aria-expanded', String(!r));
    });
    var prim = !!(g1 && g1.classList.contains('vg-recolhido'));
    if (ts.classList.contains('vg-prim-recolhido') !== prim) ts.classList.toggle('vg-prim-recolhido', prim);
    var ri = ts.querySelector('.rt-rot-inicio');
    if (ri && g1) {
      if (ri.dataset.cat !== g1.dataset.cat) ri.dataset.cat = g1.dataset.cat;
      if (ri.getAttribute('aria-expanded') !== String(!prim)) ri.setAttribute('aria-expanded', String(!prim));
    }
  }
  window.__fbMenuRecolhidos = aplicarRecolhidos;
  function alternarGrupo(id) {
    if (!id) return;
    var abrir = !!RECOLHIDOS[id];
    if (abrir) delete RECOLHIDOS[id]; else RECOLHIDOS[id] = 1;
    gravarLS('vg-cat-recolhidos', RECOLHIDOS);
    var c = document.querySelector('#vg-menu .vg-cat[data-cat="' + String(id).replace(/["\\]/g, '') + '"]');
    animarAltura(c && c.querySelector(':scope > .vg-grupo-itens'), abrir, aplicarRecolhidos);
  }
  // 27/12/2026: abrir e fechar com a altura animada (mola rápida, como no iPhone): abrir mede depois de mostrar; fechar
  // anima até zero e só então esconde. Sem animação disponível, só aplica.
  var MOLA = 'cubic-bezier(.32,.72,0,1)';
  function animarAltura(el, abrir, aplicar) {
    if (!el || !el.animate) { aplicar(); return; }
    (el.getAnimations ? el.getAnimations() : []).forEach(function (a) { if (a.__fbAltura) a.cancel(); });
    var fim = function () { el.style.overflow = ''; };
    if (abrir) {
      aplicar();
      var h = el.scrollHeight; if (!h) return;
      el.style.overflow = 'hidden';
      var a = el.animate([{ height: '0px', opacity: 0, transform: 'translateY(-4px)' }, { height: h + 'px', opacity: 1, transform: 'none' }], { duration: 380, easing: MOLA });
      a.__fbAltura = 1; a.onfinish = fim; a.oncancel = fim;
    } else {
      var h0 = el.offsetHeight; if (!h0) { aplicar(); return; }
      el.style.overflow = 'hidden';
      var b = el.animate([{ height: h0 + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 240, easing: MOLA });
      b.__fbAltura = 1; b.onfinish = function () { fim(); aplicar(); }; b.oncancel = fim;
    }
  }
  // mostra os itens promovidos já confirmados e esconde categorias vazias
  var tentativas = 0, tDisp = 0;   // um relógio só: chamadas repetidas não gastam as tentativas (ferramenta lenta ficava escondida)
  function atualizarDisponiveis() {
    var lista = $('tabstrip-list'); if (!lista) return;
    var pendente = false;
    lista.querySelectorAll('.vg-promo').forEach(function (b) {
      var ok = destinoLiberado(b.dataset.vgTab, b.dataset.vgPasta, b.dataset.vgDest);
      if (ok === null) pendente = true;
      b.style.display = ok === true ? '' : 'none';
    });
    esconderVazios(lista);
    desenharFavoritos();
    aplicarTopo();
    clearTimeout(tDisp); if (pendente && tentativas++ < 120) tDisp = setTimeout(atualizarDisponiveis, 1000);
  }

  var NO_COMPUTADOR = window.matchMedia('(min-width:861px)');
  function esconderVazios(lista) {
    var vis = function (b) { return b.style.display !== 'none' && !b.classList.contains('search-hidden') && !b.classList.contains('vg-oculto') && !(NO_COMPUTADOR.matches && b.classList.contains('vg-fora-lateral')); };
    lista.querySelectorAll('.rt-area').forEach(function (ar) {
      var tem = Array.prototype.some.call(ar.querySelectorAll('.rt-subs .tab-btn, .rt-subs .vg-fixo-proxy'), vis);
      ar.style.display = tem ? '' : 'none';
    });
    lista.querySelectorAll('.vg-cat').forEach(function (c) {
      var tem = Array.prototype.some.call(c.querySelectorAll('.tab-btn, .vg-fixo-proxy'), function (b) { return vis(b) && !(b.closest('.rt-area') && b.closest('.rt-area').style.display === 'none'); });
      c.style.display = tem ? '' : 'none';
    });
  }
  // ---------------------------------------------------------------- busca: ferramentas e destinos internos
  function buscar(termo) {
    var lista = $('tabstrip-list'), box = $('vg-achados'); if (!lista || !box) return;
    var q = norm(termo).trim();
    if (!q) { box.innerHTML = ''; atualizarDisponiveis(); aplicarAberturas(); return; }
    // itens promovidos e categorias seguem o mesmo filtro do portal
    lista.querySelectorAll('.vg-promo').forEach(function (b) { b.classList.toggle('search-hidden', norm(b.textContent).indexOf(q) < 0); });
    esconderVazios(lista);
    lista.querySelectorAll('.rt-area').forEach(function (ar) { if (ar.style.display !== 'none') ar.classList.add('aberta'); });
    ariaCategorias();
    var achou = [];
    Object.keys(DESTINOS).forEach(function (f) {
      if (INATIVAS[f]) return;
      var t = abaDaPasta(f); if (!t) return;
      destinosDe(f).forEach(function (de) {
        if (norm(de.rot).indexOf(q) < 0) return;
        if (destinoLiberado(t.id, f, de.id) !== true) return;
        var promo = promovidoDe(f, de.id);
        achou.push({ tabId: t.id, d: de.id, rot: de.rot, sec: promo && promo.d !== de.id ? promo.rot : (promo ? '' : nomeAba(t)), ico: P().icone(promo ? promo.rot : t.label) });
      });
    });
    box.innerHTML = achou.length ? '<div class="vg-achados-tit">Dentro das páginas</div>' + achou.slice(0, 12).map(function (x) {
      return '<button type="button" class="tab-btn vg-item vg-achado" data-tab="' + esc(x.tabId) + '" data-d="' + esc(x.d) + '">' + x.ico +
        '<span class="vg-dois"><span class="vg-l1">' + esc(x.rot) + '</span>' + (x.sec ? '<span class="vg-l2">' + esc(x.sec) + '</span>' : '') + '</span></button>';
    }).join('') : '';
    var semRes = lista.querySelector('.no-results');
    if (semRes && achou.length) semRes.remove();
  }

  // ---------------------------------------------------------------- menu recolhido: abas da categoria num painel ao lado
  function fecharVoo(foco) {
    var v = document.getElementById('vg-voo'); if (!v) return;
    var c = document.querySelector('#vg-menu .voa');
    if (c) { c.classList.remove('voa'); var cb = c.querySelector('.rt-area-cab, .vg-grupo-cab'); if (cb) { cb.setAttribute('aria-expanded', 'false'); if (foco) cb.focus(); } }
    v.remove();
  }
  function abrirVoo(c, cab, pelaPassagem) {
    vigiarRecolher(); var jaAberta = c.classList.contains('voa'); fecharVoo(false); if (jaAberta && !pelaPassagem) return;
    var bts = [].slice.call(c.querySelectorAll('.rt-subs .tab-btn, .rt-subs .vg-fixo-proxy, .vg-grupo-itens .tab-btn, .vg-grupo-itens .vg-fixo-proxy')).filter(function (b) { return !b.hidden && b.style.display !== 'none' && !(b.closest('.vg-linha') && b.closest('.vg-linha').style.display === 'none'); });
    if (!bts.length) return;
    var v = document.createElement('div'); v.id = 'vg-voo'; v.className = 'vg-voo'; v.setAttribute('role', 'menu');
    var tit = (cab.querySelector(':scope > span') || cab.querySelector('.gl-cat-tit span') || cab).textContent.trim();
    v.setAttribute('aria-label', tit);
    v.innerHTML = '<div class="vg-voo-t">' + esc(tit) + '</div>';
    bts.forEach(function (b) {
      var o = document.createElement('button'); o.type = 'button'; o.setAttribute('role', 'menuitem');
      if (b.classList.contains('active')) o.className = 'on';
      var ic = b.querySelector('svg.gl-ic'), sp = b.querySelector(':scope > span');
      o.innerHTML = '<span>' + esc((sp && sp.textContent.trim()) || b.title || b.getAttribute('aria-label') || '') + '</span>';
      o.addEventListener('click', function (e) { e.stopPropagation(); fecharVoo(false); b.click(); });
      v.appendChild(o);
    });
    document.body.appendChild(v);
    c.classList.add('voa'); cab.setAttribute('aria-expanded', 'true');
    var ts = document.getElementById('tabstrip').getBoundingClientRect(), r = cab.getBoundingClientRect();
    v.style.left = (ts.right + 14) + 'px';
    v.style.top = Math.max(8, Math.min(r.top + r.height / 2 - 22, innerHeight - v.offsetHeight - 8)) + 'px';
    if (!pelaPassagem) { var p = v.querySelector('button.on') || v.querySelector('button'); if (p) p.focus(); }
  }
  document.addEventListener('keydown', function (ev) {
    var v = document.getElementById('vg-voo'); if (!v) return;
    if (ev.key === 'Escape') { ev.preventDefault(); fecharVoo(true); return; }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      var l = [].slice.call(v.querySelectorAll('button')), i = l.indexOf(document.activeElement);
      if (i < 0 && !v.contains(document.activeElement)) return;
      ev.preventDefault(); l[(i + (ev.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus();
    }
  });
  window.addEventListener('resize', function () { fecharVoo(false); });
  document.addEventListener('click', function (ev) { var v = document.getElementById('vg-voo');
    if (v && !v.contains(ev.target) && !(ev.target.closest && ev.target.closest('.voa > .rt-area-cab, .vg-cat.voa > .vg-grupo-cab'))) fecharVoo(false); }, true);
  // menu recolhido: passar o mouse na área já mostra o submenu (e sai quando o mouse vai para outro lugar)
  var tVoo = null;
  document.addEventListener('mouseover', function (ev) {
    var ts = document.getElementById('tabstrip'); if (!ts || !ts.classList.contains('collapsed')) return;
    var cab = ev.target.closest && ev.target.closest('.rt-area > .rt-area-cab');
    var v = document.getElementById('vg-voo');
    if (cab) { clearTimeout(tVoo); if (!cab.parentNode.classList.contains('voa')) abrirVoo(cab.parentNode, cab, true); return; }
    if (v && (v.contains(ev.target))) { clearTimeout(tVoo); return; }
    if (v && ev.target.closest && ev.target.closest('#tabstrip')) { clearTimeout(tVoo); tVoo = setTimeout(function () { fecharVoo(false); }, 120); return; }
    if (v) { clearTimeout(tVoo); tVoo = setTimeout(function () { fecharVoo(false); }, 260); }
  });
  var vooObs = null;
  function vigiarRecolher() { var ts = document.getElementById('tabstrip'); if (vooObs || !ts) return;
    vooObs = new MutationObserver(function () { if (!ts.classList.contains('collapsed')) fecharVoo(false); }); vooObs.observe(ts, { attributes: true, attributeFilter: ['class'] }); }

  // ---------------------------------------------------------------- eventos
  var pelaArea = false;   // a página aberta pelo nome da área não conta como "escolhida no submenu" (não abre a área)
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    var ea = t.closest && t.closest('.vg-aba-est');
    if (ea) { ev.stopPropagation(); ev.preventDefault(); confirmarFavorito(ea.dataset.k, ea.dataset.rot); return; }
    var acab = t.closest && t.closest('.rt-area > .rt-area-cab');
    var ts0 = document.getElementById('tabstrip');
    if (acab && ts0 && ts0.classList.contains('collapsed')) { ev.stopPropagation(); abrirVoo(acab.parentNode, acab, false); return; }
    var aseta = t.closest && t.closest('.rt-area > .rt-area-seta');
    if (aseta && !(ts0 && ts0.classList.contains('collapsed'))) {   // setinha: só mostra ou esconde as páginas da área
      ev.stopPropagation();
      var ar0 = aseta.parentNode; S.areas = S.areas || {}; S.areas[ar0.dataset.area] = !ar0.classList.contains('aberta'); gravarLS('rt-areas', S.areas);
      aplicarAberturas();
      return;
    }
    if (acab) {   // nome da área: abre a página (a primeira da área, ou continua na que está aberta), sem abrir o submenu embaixo
      var ar = acab.parentNode;
      if (!ar.querySelector('.rt-subs .tab-btn.active')) {
        var prim = [].slice.call(ar.querySelectorAll('.rt-subs .tab-btn, .rt-subs .vg-fixo-proxy')).filter(function (b) { return b.style.display !== 'none' && !b.classList.contains('vg-oculto'); })[0];
        // grupo com o nome FBJUR (ou que tenha as Tarefas): abre sempre nas Tarefas
        var tar = ar.querySelector('.rt-subs .vg-promo[data-vg-pasta="agenda-teste"][data-vg-dest="agenda"]');
        if (prim && prim.dataset.vgPasta === 'agenda-teste' && (tar || ehFbjur(acab.textContent))) {
          pelaArea = true; try { P().selectTab(prim.dataset.vgTab, { destino: 'agenda' }); } finally { pelaArea = false; }
        } else if (prim) { pelaArea = true; try { prim.click(); } finally { pelaArea = false; } }
      }
      aplicarAberturas();
      return;
    }
    var tog = t.closest && t.closest('#tabstrip .rt-grupo-tog');
    if (tog && !(ts0 && ts0.classList.contains('collapsed'))) { ev.preventDefault(); alternarGrupo(tog.dataset.cat); return; }
    var cab = t.closest && t.closest('.vg-cat > .vg-grupo-cab');
    if (cab && ts0 && ts0.classList.contains('collapsed')) { ev.stopPropagation(); abrirVoo(cab.parentNode, cab); return; }
    if (cab) {
      var c = cab.parentNode; c.classList.toggle('aberto');
      S.abertas = S.abertas || {}; S.abertas[c.dataset.cat] = c.classList.contains('aberto'); gravarLS('vg-cat-abertas', S.abertas);
      ariaCategorias();
      return;
    }
    var subA = t.closest && t.closest('.rt-subs .tab-btn');   // escolher uma página do submenu deixa a área aberta
    if (subA && !pelaArea) { var arA = subA.closest('.rt-area'); if (arA) { S.areas = S.areas || {}; S.areas[arA.dataset.area] = true; gravarLS('rt-areas', S.areas); } }
    var promo = t.closest && t.closest('.vg-promo');
    if (promo) { P().selectTab(promo.dataset.vgTab, { destino: promo.dataset.vgPasta === 'agenda-teste' && ehFbjur(promo.textContent) ? 'agenda' : promo.dataset.vgDest }); return; }
    var fav = t.closest && t.closest('.vg-fav-item');
    if (fav) { abrirFavorito(fav.dataset.chave); return; }
    var ach = t.closest && t.closest('.vg-achado');
    if (ach) { P().selectTab(ach.dataset.tab, { destino: ach.dataset.d }); return; }
    var mais = t.closest && t.closest('#vg-favs-mais');
    if (mais) { ev.stopPropagation(); if ($('vg-favs-add')) fecharMaisFav(); else abrirMaisFav(mais); return; }
    var est = t.closest && t.closest('#vg-fav-btn, #vg-fav-pagina');
    if (est) {
      ev.stopPropagation();
      var ops = opcoesEstrela();
      var pop = $('vg-fav-pop');
      if (pop.classList.contains('aberto')) { pop.classList.remove('aberto'); return; }
      if (ops.length === 1) { alternarFavorito(ops[0].k); return; }
      abrirPop(est); return;
    }
    var op = t.closest && t.closest('.vg-pop-op');
    if (op) { alternarFavorito(op.dataset.k); return; }
    var pop2 = $('vg-fav-pop'); if (pop2 && pop2.classList.contains('aberto') && !t.closest('#vg-fav-pop')) pop2.classList.remove('aberto');
  }, true);

  // clicar dentro da ferramenta (outro documento) também fecha o painel da estrela
  window.addEventListener('blur', function () { var pop = $('vg-fav-pop'); if (pop) pop.classList.remove('aberto'); });
  // ---------------------------------------------------------------- "+" dos favoritos (27/12/2026)
  // Lista as páginas que a pessoa tem no menu (o que ela já vê) e ainda não favoritou; tocar adiciona. Busca pelo nome.
  function candidatosFav() {
    var raiz = $('vg-menu'), vistos = {}, r = []; if (!raiz) return r;
    raiz.querySelectorAll('.vg-cat .tab-btn').forEach(function (b) {
      if (b.classList.contains('vg-oculto') || b.style.display === 'none' || b.classList.contains('vg-fav-item')) return;
      var ar = b.closest('.rt-area'), cat = b.closest('.vg-cat');
      if ((ar && ar.style.display === 'none') || (cat && cat.style.display === 'none')) return;
      var k = chaveDoBotao(b); if (!k || vistos[k] || S.favs.indexOf(k) >= 0) return; vistos[k] = 1;
      var nome = ((b.querySelector('span') || {}).textContent || b.title || '').trim(); if (!nome) return;
      var grupo = ((cat && cat.querySelector(':scope > .rt-grupo-tog span')) || {}).textContent || '';
      var area = ar ? ((ar.querySelector('.rt-area-cab span') || {}).textContent || '') : '';
      var sv = b.querySelector(':scope > svg.gl-ic');
      r.push({ k: k, nome: nome, onde: [grupo, area].filter(Boolean).join(' › '), ic: sv ? sv.outerHTML : '' });
    });
    return r;
  }
  function desenharMaisFav(box) {
    var termo = norm((box.querySelector('input') || {}).value || ''), l = candidatosFav().filter(function (c) { return !termo || norm(c.nome + ' ' + c.onde).indexOf(termo) >= 0; });
    var ul = box.querySelector('.vg-add-lista');
    ul.innerHTML = l.length ? l.map(function (c) {
      return '<button type="button" class="vg-add-op" data-k="' + esc(c.k) + '">' + c.ic + '<span class="vg-add-t"><b>' + esc(c.nome) + '</b>' + (c.onde ? '<small>' + esc(c.onde) + '</small>' : '') + '</span>' + lucide('plus', 'vg-add-mais') + '</button>';
    }).join('') : '<div class="vg-add-vazio">' + (termo ? 'Nenhuma página com esse nome.' : 'Todas as suas páginas já estão nos favoritos.') + '</div>';
  }
  function abrirMaisFav(btn) {
    fecharMaisFav(true);
    var box = document.createElement('div'); box.id = 'vg-favs-add'; box.className = 'vg-favs-add'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Adicionar aos favoritos');
    box.innerHTML = '<div class="vg-add-cab"><b>Adicionar aos favoritos</b><button type="button" class="vg-add-fechar" aria-label="Fechar">' + lucide('x') + '</button></div>'
      + '<label class="vg-add-busca">' + lucide('search') + '<input type="search" placeholder="Buscar página" aria-label="Buscar página" autocomplete="off"></label><div class="vg-add-lista" role="list"></div>';
    document.body.appendChild(box);
    var r = btn.getBoundingClientRect(), w = Math.min(320, window.innerWidth - 16);
    box.style.width = w + 'px';
    box.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    var alto = Math.min(420, window.innerHeight - 24);
    box.style.maxHeight = alto + 'px';
    var top = r.bottom + 8; if (top + alto > window.innerHeight - 8) { top = Math.max(8, r.top - 8 - alto); box.dataset.origem = 'baixo'; }
    box.style.top = top + 'px';
    desenharMaisFav(box);
    btn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(function () { box.classList.add('aberto'); });
    var inp = box.querySelector('input');
    inp.addEventListener('input', function () { desenharMaisFav(box); });
    box.addEventListener('click', function (ev) {
      ev.stopPropagation();
      if (ev.target.closest('.vg-add-fechar')) { fecharMaisFav(); return; }
      var op = ev.target.closest('.vg-add-op'); if (!op) return;
      if (S.favs.indexOf(op.dataset.k) < 0) alternarFavorito(op.dataset.k);
      op.classList.add('feito'); setTimeout(function () { if (document.contains(box)) desenharMaisFav(box); }, 260);
    });
    box.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') { ev.preventDefault(); fecharMaisFav(); } });
    setTimeout(function () { try { inp.focus(); } catch (e) {} }, 30);
  }
  function fecharMaisFav(ja) {
    var box = $('vg-favs-add'), b = $('vg-favs-mais'); if (b) b.setAttribute('aria-expanded', 'false');
    if (!box) return;
    box.id = ''; box.classList.remove('aberto'); box.classList.add('fechando');
    setTimeout(function () { box.remove(); }, ja ? 0 : 160);
    if (!ja && b) try { b.focus(); } catch (e) {}
  }
  document.addEventListener('click', function (ev) { var box = $('vg-favs-add'); if (box && !box.contains(ev.target) && !(ev.target.closest && ev.target.closest('#vg-favs-mais'))) fecharMaisFav(); });
  window.addEventListener('resize', function () { if ($('vg-favs-add')) fecharMaisFav(true); });
  window.addEventListener('blur', function () { if ($('vg-favs-add')) fecharMaisFav(true); });   // clicar dentro da ferramenta (outro documento) também fecha
  function iniciar() {
    var lista = $('tabstrip-list'); if (!lista) return;
    // estrela no topo (ao lado de "onde estou") e o painel de opções
    var marca = $('gl-cab-acoes') || document.querySelector('.vg-marca');
    if (marca && !$('vg-fav-btn')) {
      var b = document.createElement('button'); b.type = 'button'; b.id = 'vg-fav-btn'; b.className = 'vg-fav-btn gl-secundario'; b.title = 'Adicionar aos favoritos'; b.setAttribute('aria-label', 'Adicionar aos favoritos');
      b.innerHTML = '<span class="vg-est">' + ICONE_ESTRELA + '</span><span class="gl-fav-txt">Favoritar</span>'; b.style.display = 'none';
      marca.appendChild(b);
    }
    if (!$('vg-fav-pop')) { var pop = document.createElement('div'); pop.id = 'vg-fav-pop'; pop.className = 'vg-fav-pop'; document.body.appendChild(pop); }
    new MutationObserver(function () { if (!S.montando && !lista.querySelector('#vg-menu')) setTimeout(montar, 0); }).observe(lista, { childList: true });
    ['global-search', 'drawer-global-search'].forEach(function (id) {
      var inp = $(id); if (inp) inp.addEventListener('input', function () { setTimeout(function () { buscar(inp.value); }, 0); });
    });
    if (window.firebase && firebase.auth) firebase.auth().onAuthStateChanged(function (u) {
      S.uid = u ? u.uid : null; S.favs = []; if (u) carregarFavoritos();
      if (u) ouvirCfg(); else pararCfg();   // organização do menu (Administração › Organizar menu): muda na hora para todos
      var t0 = Date.now();
      (function esperarPortal() { var p = P(); if (p && p.perfil()) { montar(); if (p.refazerEngrenagem) p.refazerEngrenagem(); return; } if (Date.now() - t0 < 30000) setTimeout(esperarPortal, 200); })();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
