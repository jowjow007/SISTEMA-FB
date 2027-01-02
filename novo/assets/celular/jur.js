/* APP NO CELULAR — F&B-Jur: Agenda, Atividade, Processos, Processo e Publicações no desenho aprovado (02/01/2027).
   Entra dentro do quadro da ferramenta (telas.js) e só desenha: dados, permissões, gravação e menus são os da própria
   ferramenta (window.__fbjur). "Mais filtros" abre a tela completa de sempre. */
(function () {
  'use strict';
  var J = window.__fbjur, P = window.parent; if (!J || !P.FBTelas) return;
  var U = P.FBTelas.util, ic = U.ic, esc = J.esc, $ = J.$, $$ = J.$$, pasta = function () { return P.FBCelular; };
  var MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'], SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  var E = { dia: J.HOJE, ag: 'minhas', pr: 'todos', pu: 'nova', completa: '', busca: '', hist: false, lim: 40, rolar: true };
  var dt = function (s) { return new Date(s + 'T12:00:00'); };
  var curta = function (s) { var d = dt(s); return d.getDate() + ' ' + MES[d.getMonth()].slice(0, 3) + '. ' + d.getFullYear(); };
  var perto = function (s) { if (!s) return ''; s = s.slice(0, 10); var n = Math.round((dt(J.HOJE) - dt(s)) / 864e5); return n === 0 ? 'Hoje' : n === 1 ? 'Ontem' : n === -1 ? 'Amanhã' : n > 1 && n < 7 ? n + ' dias' : J.dataBR(s); };
  var quandoFoi = function (x) { var d = new Date(x); if (isNaN(d)) return ''; var i = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), h = String(d.getHours()).padStart(2, '0') + 'h' + String(d.getMinutes()).padStart(2, '0'); return i === J.HOJE ? h : perto(i) + (perto(i) === 'Ontem' ? ', ' + h : ''); };
  var etq = function (a, nome) { return (a.etiquetas || []).some(function (id) { var e = J.etiqueta(id); return e && J.norm(e.nome) === nome; }); };
  var fatal = function (a) { return etq(a, 'prazo fatal'); };
  var TIPO = { prazo: ['clock', 'prazo', 'Prazo'], audiencia: ['gavel', 'aud', 'Audiência'], compromisso: ['users', 'comp', 'Compromisso'], tarefa: ['list-checks', 'tar', 'Tarefa'] };
  var chip = function (c, t) { return '<span class="mfb-chip ' + c + '">' + esc(t) + '</span>'; };
  function chipAt(a) { if (a.concluida) return chip('ok', 'Feita'); if (fatal(a)) return chip('prazo', 'Prazo fatal'); if (a.data && a.data < J.HOJE) return chip('warn', 'Vencida'); if (etq(a, 'prazo interno')) return chip('warn', 'Prazo interno'); var t = TIPO[a.tipo] || TIPO.tarefa; return chip(t[1], t[2]); }
  var cliK = function (k) { return k ? J.nomesClientes(k).replace(/^\?$/, '') || k.titulo : ''; };
  var acaoK = function (k) { return k.acao || (k.astrea ? '' : k.titulo) || k.area || ''; };
  var grupo = function (tit, dir, corpo, mais) { return '<section class="mfb-grp"' + (mais || '') + '><header><h2>' + esc(tit) + '</h2>' + (dir || '') + '</header>' + corpo + '</section>'; };
  var pag = function (h) { var p = $('#pag'); p.classList.add('mfb-pag'); p.innerHTML = '<div id="mfb-topo-lista"></div><div class="mfb-col">' + h + '</div>'; return p; };
  var maisBt = function (n) { return n > E.lim ? '<button type="button" class="mfb-mais" id="mfb-mais">Mostrar mais (' + (n - E.lim).toLocaleString('pt-BR') + ')</button>' : ''; };
  var ligarMais = function () { var b = $('#mfb-mais'); if (b) b.onclick = function () { E.lim += 60; J.render(); }; };
  var campoBusca = function (ph, sempre) { return sempre || E.comBusca ? '<div class="mfb-procura"><input class="mfb-campo" id="mfb-q" placeholder="' + ph + '" aria-label="' + ph + '" value="' + esc(E.busca) + '"></div>' : ''; };
  function ligarBusca() { var q = $('#mfb-q'); if (!q) return; q.oninput = function () { E.busca = q.value; E.lim = 40; var n = q.selectionStart; J.render(); var x = $('#mfb-q'); x.focus(); x.setSelectionRange(n, n); }; }
  var pil = function (lista) { U.pilulas(document, 'mfb-pil', $('#mfb-topo-lista'), lista, true); };
  var completa = function (sub) { return { rot: 'Mais filtros', fn: function () { E.completa = sub; J.render(); window.scrollTo(0, 0); } }; };
  function sair(sub) { if (E.completa !== sub) { E.completa = ''; return false; } var p = $('#pag'); p.classList.remove('mfb-pag'); return true; }
  var troca = ''; function entrou(sub) { if (troca === sub) return; troca = sub; E.busca = ''; E.comBusca = false; E.lim = 40; if (sub === 'agenda') E.rolar = true; }

  // ---------------------------------------------------------------- Agenda
  function linhaAt(a, comData) {
    var k = J.casoDe(a), t = TIPO[a.tipo] || TIPO.tarefa, sub = [J.codAt(a), cliK(k), k && (k.orgao || k.vara), E.ag === 'equipe' || E.busca ? J.usuario(a.responsavel).nome.split(' ')[0] : ''].filter(Boolean).join(' · ');
    return '<button type="button" class="mfb-li solta mfb-at' + (a.concluida ? ' feita' : '') + '" data-mat="' + esc(a.id) + '"><span class="mfb-ico ' + t[1] + '">' + ic(t[0]) + '</span><span class="tx"><span class="cab"><b>' + esc((comData && a.data ? perto(a.data) + (a.hora ? ' · ' + a.hora : '') : a.hora) || 'Dia todo') + '</b>' + chipAt(a) + '</span><b class="ti">' + esc(a.titulo) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span></button>';
  }
  var ordem = function (x, y) { return (x.data || '9').localeCompare(y.data || '9') || (x.hora || '99').localeCompare(y.hora || '99'); };
  function agenda() {
    if (sair('agenda')) return false; entrou('agenda');
    var H = J.HOJE, eu = J.canon(J.EU), vale = J.D.atividades.filter(function (a) { return !a.cancelada && !a.duplicadaDe; }), minha = function (a) { return J.canon(a.responsavel) === eu; };
    if (E.dia < J.mais(-28) && J.PRONTO) { var i0 = J.mais(-3, E.dia), f0 = J.mais(3, E.dia); J.historico('p:' + i0 + '|' + f0, function () { return J.db().collection(J.COLS.atividades).where('data', '>=', i0).where('data', '<=', f0); }, J.render); }
    var doDia = function (d) { return vale.filter(function (a) { return a.data === d; }); }, seg = J.mais(-((dt(H).getDay() + 6) % 7)), dias = '', tem = {};
    vale.forEach(function (a) { if (!a.concluida && a.data && minha(a)) tem[a.data] = fatal(a) ? 2 : Math.max(tem[a.data] || 0, a.tipo === 'prazo' ? 2 : 1); });
    for (var i = -14; i < 42; i++) { var d = J.mais(i, seg), w = dt(d).getDay(); if (!w && d !== H && d !== E.dia && !tem[d]) continue; dias += '<button type="button" data-dia="' + d + '"' + (d === seg ? ' data-seg="1"' : '') + ' aria-pressed="' + (d === E.dia) + '" aria-label="' + curta(d) + '"><span>' + SEM[w] + '</span><b>' + dt(d).getDate() + '</b><i' + (tem[d] === 2 ? ' class="on"' : '') + '></i></button>'; }
    var ab = vale.filter(function (a) { return !a.concluida && a.data && minha(a); }), lista, tit, dir = '', q = E.busca.trim(), comData = false;
    if (q) { var nb = J.numeroBuscado(q); if (nb) J.buscarNumero(q, J.render);
      lista = vale.filter(function (a) { if (nb) { if (a.seq === nb.n) return true; if (nb.so) return false; } var k = J.casoDe(a); return J.casa(a.titulo + ' ' + (k ? J.textoBuscaCaso(k) : ''), q) || (J.soDig(q).length >= 4 && k && J.soDig(k.numero).indexOf(J.soDig(q)) >= 0); }).sort(function (x, y) { return (nb ? (y.seq === nb.n) - (x.seq === nb.n) : 0) || x.concluida - y.concluida || ordem(x, y); }); tit = 'Resultados'; dir = '<small>' + lista.length + '</small>'; comData = true; }
    else if (E.ag === 'fatal') { lista = ab.filter(fatal).sort(ordem); tit = 'Prazos fatais em aberto'; dir = '<small>' + lista.length + '</small>'; comData = true; }
    else if (E.ag === 'vencidas') { lista = ab.filter(function (a) { return a.data < H; }).sort(function (x, y) { return ordem(y, x); }); tit = 'Vencidas'; dir = '<small>' + lista.length + '</small>'; comData = true; }
    else { lista = doDia(E.dia).filter(function (a) { return E.ag === 'equipe' || minha(a); }).sort(function (x, y) { return x.concluida - y.concluida || (fatal(y) - fatal(x)) || ordem(x, y); }); var dd = dt(E.dia); tit = E.dia === H ? 'Hoje' : E.dia === J.mais(1) ? 'Amanhã' : ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][dd.getDay()] + ', ' + dd.getDate() + ' de ' + MES[dd.getMonth()]; if (lista.length) dir = '<small>' + lista.filter(function (a) { return a.concluida; }).length + ' de ' + lista.length + ' feitas</small>'; }
    var vazio = !J.PRONTO ? 'Carregando as atividades…' : q ? 'Nada encontrado.' : E.ag === 'vencidas' ? 'Nenhuma atividade vencida.' : E.ag === 'fatal' ? 'Nenhum prazo fatal em aberto.' : 'Nada marcado para este dia.';
    var antes = $('.mfb-dias'), rol = antes ? antes.scrollLeft : null;
    pag(J.AVISO + (q || E.ag === 'fatal' || E.ag === 'vencidas' ? '' : '') + grupo(tit, dir, lista.slice(0, E.lim).map(function (a) { return linhaAt(a, comData); }).join('') || '<p class="mfb-vazio">' + vazio + '</p>') + maisBt(lista.length));
    $('#mfb-topo-lista').innerHTML = campoBusca('Nº, atividade, cliente ou processo') + '<div class="mfb-dias">' + dias + '</div>';
    var n = doDia(E.dia).filter(minha).length, pp = document.createElement('div'); $('#mfb-topo-lista').appendChild(pp);
    var muda = function (v) { return function () { E.ag = v; E.lim = 40; J.render(); }; };
    U.pilulas(document, 'mfb-pil', pp, [{ rot: 'Minhas', n: n, on: E.ag === 'minhas', fn: muda('minhas') }, { rot: 'Equipe', on: E.ag === 'equipe', fn: muda('equipe') }, { rot: 'Prazo fatal', on: E.ag === 'fatal', fn: muda('fatal') }, { rot: 'Vencidas', on: E.ag === 'vencidas', fn: muda('vencidas') }, completa('agenda')]);
    var f = $('.mfb-dias'), s = $('[data-seg]', f); if (E.rolar || rol == null) { E.rolar = false; f.scrollLeft = s ? s.offsetLeft - 16 : 0; } else f.scrollLeft = rol;
    $$('[data-dia]', f).forEach(function (b) { b.onclick = function () { E.dia = b.dataset.dia; if (E.ag === 'fatal' || E.ag === 'vencidas') E.ag = 'minhas'; E.lim = 40; J.render(); }; });
    $$('[data-mat]').forEach(function (b) { b.onclick = function () { J.abrirDetalhe(b.dataset.mat); }; });
    ligarBusca(); ligarMais(); return true;
  }

  // ---------------------------------------------------------------- Atividade
  var dado = function (r, v) { return v ? '<div class="mfb-dado"><span>' + r + '</span><b>' + v + '</b></div>' : ''; };
  var campo = function (attr, id, pode, txt, cls) { return pode ? '<button type="button" class="mfb-ed ' + (cls || '') + '" ' + attr + '="' + esc(id) + '">' + txt + ic('chevron-down') + '</button>' : txt; };
  function detalhe(a, x) {
    var id = esc(a.id), nome = function (u) { return esc(J.usuario(u).nome); }, chips = '';
    if (a.concluida) chips += chip('ok', 'Feita'); else { if (fatal(a)) chips += chip('prazo', 'Prazo fatal'); else if (etq(a, 'prazo interno')) chips += chip('warn', 'Prazo interno'); else chips += chip((TIPO[a.tipo] || TIPO.tarefa)[1], J.TIPOS[a.tipo]);
      if (a.data) { if (a.data < J.HOJE) chips += chip('prazo', 'Vencida'); else if (a.data === J.HOJE) chips += chip('warn', 'Vence hoje'); else if (a.data === J.mais(1)) chips += chip('warn', 'Vence amanhã'); } }
    var outras = (a.etiquetas || []).filter(function (e) { var t = J.etiqueta(e); return t && !/^prazo (fatal|interno)$/.test(J.norm(t.nome)); });
    if (a.seq) chips += chip('', J.codAt(a));
    var h = '<div class="mfb-col mfb-det"><section class="mfb-cartao"><div class="mfb-chips">' + chips + '</div><h1>' + esc(a.titulo) + '</h1>'
      + (a.duplicadaDe ? '<p class="mfb-nota">Cópia antiga da planilha do Astrea. <a class="lk" href="#" id="d-dup">Abrir a atividade certa</a></p>' : '')
      + (x.k ? dado('Cliente', esc(cliK(x.k))) + dado(x.k.tipo === 'processo' ? 'Processo' : 'Caso', '<a class="lk" id="d-caso">' + esc(x.k.numero ? J.fmtCnj(x.k.numero) : x.k.titulo) + '</a>') : '')
      + (x.pai ? dado('Do ' + J.TIPOS[x.pai.tipo].toLowerCase(), '<a class="lk" id="d-pai">' + esc(x.pai.titulo) + '</a>') : '')
      + dado('Responsável', campo('data-resp', a.id, x.ed, nome(a.responsavel))) + dado(a.tipo === 'prazo' ? 'Prazo' : 'Data', campo('data-data', a.id, x.ed, a.data ? curta(a.data) + (a.hora ? ', ' + esc(a.hora) : '') : 'Sem data', x.atras ? 'verm' : ''))
      + dado('Prioridade', campo('data-prio', a.id, x.ed, esc(a.prioridade || 'Baixa'))) + dado('Andamento', campo('data-col', a.id, x.co, a.concluida ? 'Concluído' : esc(a.coluna || 'A Fazer')))
      + (x.pub ? dado('Origem', '<a class="lk" id="d-pub">Publicação de ' + J.dataBR(x.pub.disponibilizacao) + '</a>') : '') + dado('Criada por', nome(a.astreaCriadoPor || a.criadoPor)) + J.infoAstrea(a).replace('<div>', '<div class="mfb-nota">')
      + (outras.length ? '<div class="tags">' + J.tagsHtml(outras, x.ed) + '</div>' : '') + '</section>';
    var hT = ''; if (J.encadeia(a) || x.fs.length) hT = grupo('Tarefas', x.fs.length ? '<small>' + x.fs.filter(function (f) { return f.concluida; }).length + ' de ' + x.fs.length + '</small>' : '', x.fs.map(function (f) {
      return '<div class="mfb-li mfb-filha"><input type="checkbox" class="ck" data-conc="' + esc(f.id) + '"' + (f.concluida ? ' checked' : '') + (J.podeConcluir(f) ? '' : ' disabled') + ' aria-label="Concluir"><a class="tx" data-abrir-at="' + esc(f.id) + '"><b>' + esc(f.titulo) + '</b><small>' + (f.seq ? J.codAt(f) + ' · ' : '') + esc(J.usuario(f.responsavel).nome) + ' · ' + (f.data ? perto(f.data) : 'sem data') + (f.comentarios.length ? ' · ' + f.comentarios.length + ' coment.' : '') + '</small></a><span class="st">' + ic('chevron-right') + '</span></div>'; }).join('')
      + (J.podeCriarTarefa(a) ? '<div id="nt-area"><button type="button" class="mfb-bt" id="nt-abrir">' + ic('plus') + 'Nova tarefa</button></div>' : x.fs.length ? '' : '<p class="mfb-vazio">Nenhuma tarefa.</p>'));
    if (x.fs.length) h += hT;
    var cl = a.checklist || [];
    if (cl.length || x.co) h += grupo('Checklist', cl.length ? '<small>' + cl.filter(function (c) { return c.f; }).length + ' de ' + cl.length + '</small>' : '', (cl.length ? '<div class="mfb-in">' + cl.map(function (c, i) { return '<div class="mfb-ck2' + (c.f ? ' feito' : '') + '"><label><input type="checkbox" class="ck" data-cl="' + i + '"' + (c.f ? ' checked' : '') + (x.co ? '' : ' disabled') + '><span>' + esc(c.t) + '</span></label>' + (x.ed ? '<button type="button" data-cl-del="' + i + '" aria-label="Remover">' + ic('x') + '</button>' : '') + '</div>'; }).join('') + '</div>' : '')
      + (x.co ? '<div class="mfb-junto"><input class="mfb-campo" id="cl-novo" placeholder="Novo item" aria-label="Novo item do checklist"><button type="button" class="mfb-ico" id="cl-add" aria-label="Adicionar">' + ic('plus') + '</button></div>' : ''));
    var cm = a.comentarios || [];
    h += grupo('Comentários', cm.length ? '<small>' + cm.length + '</small>' : '', cm.map(function (c) { var n = J.usuario(c.uid).nome; return '<div class="mfb-li mfb-cm">' + U.avatar(n).replace('<span ', '<span data-foto="' + esc(c.uid) + '" ') + '<div class="tx"><b>' + esc(n) + '</b>' + (c.txt ? '<span>' + J.textoRico(c.txt, c.mencoes) + '</span>' : '') + J.anexosCm(c) + '</div><span class="lado"><small>' + quandoFoi(c.em) + '</small>' + (c.uid === J.EU || J.ehAdmin() ? '<button type="button" data-apagar-cm="' + id + '|' + esc(c.id) + '">apagar</button>' : '') + '</span></div>'; }).join('')
      + (J.podeComentar(a) ? J.rascAnexos(id) + '<div class="mfb-junto">' + J.botaoClipe(id, 'mfb-ico') + '<textarea class="mfb-campo" rows="1" data-cm-txt="' + id + '" placeholder="Escreva um comentário" aria-label="Comentário"' + (J.rasc(id).env ? ' disabled' : '') + '>' + esc(J.rasc(id).txt) + '</textarea><button type="button" class="mfb-ico env" data-cm-env="' + id + '" aria-label="Enviar comentário">' + ic('send') + '</button></div>' : cm.length ? '' : '<p class="mfb-vazio">Nenhum comentário.</p>'));
    if (!x.fs.length) h += hT;
    if (a.descricao || x.ed) h += grupo('Descrição', '', x.ed ? '<textarea class="mfb-campo alto" id="o-desc" rows="' + Math.min(9, Math.max(2, Math.ceil((a.descricao || '').length / 38))) + '" aria-label="Descrição">' + esc(a.descricao || '') + '</textarea><button type="button" class="mfb-bt" id="o-salvar" hidden>Salvar descrição</button>' : '<div class="mfb-in mfb-txt">' + esc(a.descricao) + '</div>');
    h += grupo('Histórico', '<button type="button" class="mfb-mais" id="mfb-hist">' + (E.hist ? 'Esconder' : 'Ver') + '</button>', E.hist ? '<div class="mfb-in mfb-linha">' + (a.historico || []).map(function (y) { return '<div class="mv"><small>' + quandoFoi(y.em) + '</small><b>' + esc(J.usuario(y.uid).nome) + '</b><span>' + esc(y.txt) + '</span></div>'; }).join('') + '</div>' : '');
    return h + '</div><div class="mfb-rodape">' + (J.podeComentar(a) ? '<button type="button" class="mfb-bt" id="mfb-comentar">' + ic('message-square-text') + 'Comentar</button>' : '') + (x.co ? '<button type="button" class="mfb-bt pri" data-conc="' + id + '">' + ic(a.concluida ? 'rotate-ccw' : 'circle-check') + (a.concluida ? 'Reabrir' : 'Concluir') + '</button>' : '') + '</div>'
      + '<div class="mfb-oculto"><button id="d-fechar"></button>' + (J.podeCriarTarefa(a) ? '<button id="d-add"></button>' : '') + (x.ed ? '<button id="d-editar"></button><button data-et="' + id + '"></button>' : '') + '<button data-zap="' + id + '"></button><button data-chat="' + id + '"></button><button data-kebab="' + id + '"></button></div>';
  }
  function ligar(f, a) {
    var c = $('#mfb-comentar', f); if (c) c.onclick = function () { var t = $('[data-cm-txt]', f); t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); };
    $('#mfb-hist', f).onclick = function () { E.hist = !E.hist; J.render(); J.redet(); };
    var d = $('#o-desc', f); if (d) d.oninput = function () { $('#o-salvar', f).hidden = d.value === (a.descricao || ''); };
  }

  // ---------------------------------------------------------------- Processos
  var FAV = 'fb-jur-cel-fav', favs = function () { try { return JSON.parse(localStorage.getItem(FAV)) || []; } catch (e) { return []; } };
  var ehCond = function (k) { return (k.clientes || []).some(function (id) { var c = J.cliente(id); return c && /\b(condominio|residencial|edificio|cond\.|associacao de moradores)\b/.test(J.norm(c.nome)); }); };
  function linhaProc(k, em) {
    return '<button type="button" class="mfb-li solta mfb-at" data-mk="' + esc(k.id) + '"><span class="tx"><span class="cab"><b class="ti">' + esc(cliK(k)) + '</b>' + (k.status === 'arquivado' ? chip('', 'Arquivado') : em ? chip(em === 'Hoje' ? 'tar' : '', em) : '') + '</span><small>' + esc([acaoK(k) || k.titulo, k.orgao || k.vara].filter(Boolean).join(' · ')) + '</small>' + (k.numero ? '<small>' + esc(J.fmtCnj(k.numero)) + '</small>' : '') + '</span></button>';
  }
  function processos() {
    if (sair('processos')) return false; entrou('processos');
    var eu = J.canon(J.EU), q = E.busca.trim(), dq = J.soDig(q), fv = favs(), arq = E.pr === 'arquivados', mov = {};
    J.D.publicacoes.forEach(function (p) { var n = J.soDig(p.numero), d = (p.disponibilizacao || '').slice(0, 10); if (n && d > (mov[n] || '')) mov[n] = d; });
    var ult = function (k) { return mov[J.soDig(k.numero)] || ''; };
    var lista = J.D.casos.filter(function (k) { if (!q && (k.status === 'arquivado') !== arq) return false; if (E.pr === 'meus' && J.canon(k.responsavel) !== eu) return false; if (E.pr === 'cond' && !ehCond(k)) return false; if (E.pr === 'fav' && fv.indexOf(k.id) < 0) return false;
      return !q || J.casa(J.textoBuscaCaso(k) + ' ' + (k.area || '') + ' ' + (k.acao || ''), q) || (dq.length >= 4 && J.soDig(k.numero).indexOf(dq) >= 0); }).sort(function (x, y) { return cliK(x).localeCompare(cliK(y)); });
    var rec = q || arq ? [] : lista.filter(function (k) { return ult(k) && ult(k) >= J.mais(-30); }).sort(function (x, y) { return ult(y).localeCompare(ult(x)); }).slice(0, 4), h = '';
    if (rec.length) h += grupo('Movimentados há pouco', '', rec.map(function (k) { return linhaProc(k, perto(ult(k))); }).join(''));
    h += grupo(q ? 'Resultados' : arq ? 'Arquivados' : 'Todos', '<small>' + lista.length.toLocaleString('pt-BR') + '</small>', lista.slice(0, E.lim).map(function (k) { return linhaProc(k, ''); }).join('') || '<p class="mfb-vazio">' + (J.PRONTO ? 'Nenhum processo encontrado.' : 'Carregando os processos…') + '</p>') + maisBt(lista.length);
    pag(h); var t = $('#mfb-topo-lista'); t.innerHTML = campoBusca('Cliente, número ou assunto', true); var pp = document.createElement('div'); t.appendChild(pp);
    var m = function (v) { return function () { E.pr = v; E.lim = 40; J.render(); }; }, l = [['todos', 'Todos'], ['meus', 'Meus'], ['cond', 'Condomínios']].concat(fv.length ? [['fav', 'Favoritos']] : [], [['arquivados', 'Arquivados']]).map(function (x) { return { rot: x[1], on: E.pr === x[0], fn: m(x[0]) }; });
    U.pilulas(document, 'mfb-pil', pp, l.concat([completa('processos')]));
    $$('[data-mk]').forEach(function (b) { b.onclick = function () { E.rolCaso = 0; J.abaCaso = 'linha'; J.abrirCaso(b.dataset.mk); }; }); ligarBusca(); ligarMais(); return true;
  }
  // dentro do processo: aproveita a janela pronta da ferramenta (com os botões dela) e só muda a arrumação
  function caso(f, k) {
    f.classList.add('mfb-cheio'); f._k = k; var m = $('.modal', f), campos = $('.campos', m), abas = $('.abas', m), aba = $('.aba', m), cab = document.createElement('div'); m.classList.add('mfb-det');
    cab.innerHTML = '<section class="mfb-cartao">' + (k.numero ? dado('Número', '<button type="button" class="mfb-ed" id="mfb-num" title="Copiar o número">' + esc(J.fmtCnj(k.numero)) + '</button>') : dado('Assunto', esc(k.titulo))) + dado('Vara', esc(k.orgao || k.vara || k.tribunal || '')) + dado('Responsável', esc(J.usuario(k.responsavel).nome)) + (k.status === 'arquivado' ? dado('Situação', 'Arquivado') : '') + (k.etiquetas && k.etiquetas.length ? '<div class="tags">' + J.tagsHtml(k.etiquetas) + '</div>' : '') + '</section>'
      + '<div class="mfb-atalhos">' + [['at', 'calendar-plus', 'Atividade', 'tar', J.podeCriarPrazo() || !!$('#k-novaat', f) || J.podeCadastro()], ['arq', 'folder-open', 'Arquivos', 'warn', J.ARQ], ['pet', 'pen-line', 'Petição', 'prazo', !!pasta().aba('redacao')], ['res', 'sparkles', 'Resumir', 'aud', !!pasta().aba('assistente-ia')]].filter(function (x) { return x[4]; }).map(function (x) { return '<button type="button" data-atalho="' + x[0] + '"><span class="mfb-ico ' + x[3] + '">' + ic(x[1]) + '</span>' + x[2] + '</button>'; }).join('') + '</div>';
    m.insertBefore(cab, campos); campos.remove(); ['.m-tit', ':scope > .tags'].forEach(function (s) { var e = $(s, m); if (e) e.remove(); });
    // abas na ordem do desenho
    var rot = { linha: 'Andamentos', atividades: 'Atividades', publicacoes: 'Publicações', cnj: 'Tribunal (CNJ)', dados: 'Partes' }; abas.classList.add('mfb-pil');
    Object.keys(rot).forEach(function (v) { var b = $('[data-ab="' + v + '"]', abas); if (!b) return; var n = $('.n', b); b.setAttribute('aria-pressed', b.classList.contains('on')); b.firstChild.textContent = rot[v]; if (n) n.outerHTML = '<b>' + esc(n.textContent) + '</b>'; abas.appendChild(b); });
    var at = J.abaCaso, on = $('[aria-pressed=true]', abas), g = document.createElement('section'); g.className = 'mfb-grp mfb-aba-' + at; g.innerHTML = '<header><h2>' + (at === 'dados' ? 'Partes e dados' : rot[at]) + '</h2></header>'; aba.parentNode.insertBefore(g, aba); g.appendChild(aba);
    if (on) abas.scrollLeft = on.offsetLeft - 20;
    if (at === 'linha' || at === 'cnj' || at === 'publicacoes') { var cs = $$('.cm', aba).filter(function (c) { return $('.q', c); }); if (cs.length) { var inn = document.createElement('div'); inn.className = 'mfb-in mfb-linha'; cs[0].parentNode.insertBefore(inn, cs[0]); cs.forEach(function (c) { inn.appendChild(c); c.onclick = function () { c.classList.toggle('inteiro'); }; }); } }
    if (at === 'atividades') { $$('[data-at]', aba).forEach(function (r) { var a = J.achar('atividades', r.dataset.at); if (!a) return; var x = document.createElement('div'); x.innerHTML = linhaAt(a, true); x.firstChild.onclick = r.onclick; r.replaceWith(x.firstChild); }); }
    $$('[data-atalho]', cab).forEach(function (b) { b.onclick = function () { var v = b.dataset.atalho;
      if (v === 'at') { var n = $('#k-novaat', f); if (n) n.click(); else { f.remove(); J.formAtividade(null, { casoId: k.id, responsavel: k.responsavel }); } }
      if (v === 'arq') J.abrirArquivos(k.clientes[0], k.id); if (v === 'pet') pasta().abrir('redacao');
      if (v === 'res') { var L = $$('.mfb-aba-linha .cm', f).slice(0, 12).map(function (c) { return c.innerText.replace(/\s+/g, ' ').trim().slice(0, 400); }); P.__mfbAssistente = 'Resuma em linguagem simples, para o cliente, a situação deste processo' + (k.acao ? ' (' + k.acao + ')' : '') + '.' + (L.length ? '\nAndamentos mais recentes:\n- ' + L.join('\n- ') : ''); pasta().abrir('assistente-ia'); } }; });
    var nu = $('#mfb-num', f); if (nu) nu.onclick = function () { navigator.clipboard.writeText(J.fmtCnj(k.numero)).then(function () { J.toast('Número copiado.'); }, function () {}); };
    if (E.casoId === k.id) f.scrollTop = E.rolCaso || 0; else { E.casoId = k.id; E.rolCaso = 0; } f.addEventListener('scroll', function () { E.rolCaso = f.scrollTop; });
  }

  // ---------------------------------------------------------------- Publicações
  function publicacoes() {
    if (sair('publicacoes')) return false; entrou('publicacoes'); var foco = J.pubFoco; if (foco) { J.pubFoco = null; E.pu = 'todas'; }
    var H = J.HOJE, q = J.norm(E.busca.trim()), dq = J.soDig(E.busca), nao = 0;
    var lista = J.D.publicacoes.filter(function (p) { if (p.status === 'nova') nao++; if (q) { var k = J.casoDaPub(p); return J.norm(p.texto + ' ' + p.orgao + ' ' + (k ? J.rotuloCaso(k) : '')).indexOf(q) >= 0 || (dq.length >= 4 && J.soDig(p.numero).indexOf(dq) >= 0); }
      return E.pu === 'nova' ? p.status === 'nova' : E.pu === 'hoje' ? p.disponibilizacao === H || (p.trazidaEm || '').slice(0, 10) === H : E.pu === 'tratada' ? p.status === 'tratada' : true; }).sort(function (x, y) { return (y.disponibilizacao || '').localeCompare(x.disponibilizacao || ''); });
    var st = { nova: ['prazo', 'Não lida'], tratada: ['ok', 'Tratada'], descartada: ['', 'Descartada'] }, pode = J.podeTratarPub();
    pag(lista.slice(0, E.lim).map(function (p) { var k = J.casoDaPub(p), s = st[p.status] || st.descartada;
      return '<section class="mfb-cartao mfb-pub" data-pub-id="' + esc(p.id) + '"><div class="cab" data-mpub="' + esc(p.id) + '"><b>' + esc(k ? cliK(k) : J.fmtCnj(p.numero) || 'Sem processo') + '</b>' + chip(s[0], s[1]) + '</div><div data-mpub="' + esc(p.id) + '"><small>' + esc([p.tribunal || p.fonte || 'DJEN', 'disponibilizada ' + (/^(Hoje|Ontem)$/.test(perto(p.disponibilizacao)) ? perto(p.disponibilizacao).toLowerCase() : 'em ' + J.dataBR(p.disponibilizacao))].join(' · ')) + '</small>' + (k ? '' : '<small class="verm">Processo não encontrado no cadastro</small>') + '<p>' + esc(p.texto) + '</p></div>'
        + (pode && p.status === 'nova' ? '<div class="mfb-dupla"><button type="button" class="mfb-bt pri" data-pz="' + esc(p.id) + '">' + ic('calendar-plus') + 'Criar prazo</button><button type="button" class="mfb-bt" data-tr="' + esc(p.id) + '">' + ic('check') + 'Tratada</button></div>' : '') + '</section>'; }).join('')
      || '<p class="mfb-vazio">' + (!J.PRONTO ? 'Carregando as publicações…' : E.pu === 'nova' && !q ? 'Nenhuma publicação esperando tratamento.' : 'Nenhuma publicação encontrada.') + '</p>');
    $('#pag .mfb-col').insertAdjacentHTML('beforeend', maisBt(lista.length));
    var t = $('#mfb-topo-lista'); t.innerHTML = campoBusca('Cliente, processo ou termo'); var pp = document.createElement('div'); t.appendChild(pp); var m = function (v) { return function () { E.pu = v; E.lim = 40; J.render(); }; };
    U.pilulas(document, 'mfb-pil', pp, [{ rot: 'Não lidas', n: nao, on: E.pu === 'nova', fn: m('nova') }, { rot: 'Hoje', on: E.pu === 'hoje', fn: m('hoje') }, { rot: 'Tratadas', on: E.pu === 'tratada', fn: m('tratada') }, { rot: 'Todas', on: E.pu === 'todas', fn: m('todas') }, completa('publicacoes')]);
    $$('[data-mpub]').forEach(function (b) { b.onclick = function () { J.abrirPub(b.dataset.mpub); }; }); $$('[data-pz]').forEach(function (b) { b.onclick = function () { J.acaoPub(J.achar('publicacoes', b.dataset.pz), 'prazo'); }; }); $$('[data-tr]').forEach(function (b) { b.onclick = function () { J.acaoPub(J.achar('publicacoes', b.dataset.tr), 'ciencia'); }; });
    ligarBusca(); ligarMais(); if (foco && J.achar('publicacoes', foco)) J.abrirPub(foco); return true;
  }

  // ---------------------------------------------------------------- topo de cada tela
  var fundo = function (s) { var l = $$(s); return l[l.length - 1]; };
  var abreBusca = function () { E.comBusca = !E.comBusca; if (!E.comBusca) E.busca = ''; J.render(); var q = $('#mfb-q'); if (q && E.comBusca) q.focus(); };
  function topo() {
    var t = function (s, r) { return function () { var e = $(s, r || document); if (e) e.click(); }; }, d = $('#fundo-det.mfb-cheio'), c = $('#fundo-caso.mfb-cheio'), p = $('.pb-modal'), lup = { icone: 'search', rot: 'Pesquisar', on: E.comBusca, fn: abreBusca };
    var topoDe = fundo('.fundo-modal'); if (topoDe && topoDe !== d && topoDe !== c && !topoDe.querySelector('.pb-modal')) return { titulo: U.limpo(($('h2,h3', topoDe) || {}).textContent) || 'F&B-Jur', cheia: 1, voltar: function () { var b = $('.m-topo .m-icos button[title=Fechar],#k-x,#c-x,#f-x', topoDe) || $$('button', topoDe).filter(function (x) { return /^(cancelar|fechar|✕|×)$/i.test(x.textContent.trim()) || x.title === 'Fechar'; })[0]; if (b) b.click(); else topoDe.remove(); } };
    if (d) return { titulo: 'Atividade', cheia: 1, voltar: t('#d-fechar', d), acoes: [{ icone: 'ellipsis-vertical', rot: 'Mais opções', fn: function () {
      var l = [['#d-editar', 'pencil', 'Editar'], ['#d-add', 'plus', 'Nova tarefa'], ['.mfb-oculto [data-et]', 'tags', 'Etiquetas'], ['.mfb-oculto [data-zap]', 'message-circle', 'Enviar pelo WhatsApp'], ['.mfb-oculto [data-chat]', 'messages-square', 'Enviar para o chat'], ['.mfb-oculto [data-kebab]', 'link', 'Copiar, duplicar ou excluir']].filter(function (x) { return $(x[0], d); });
      pasta().folha('Atividade', l.map(function (x) { return { icone: x[1], rot: x[2], fn: function () { setTimeout(t(x[0], d), 30); } }; })); } }] };
    if (c) { var k = c._k, fv = favs(), on = fv.indexOf(k.id) >= 0; return { titulo: cliK(k) || 'Processo', sub: acaoK(k) || k.titulo, voltar: t('#k-x', c), acoes: [{ icone: 'star', rot: on ? 'Tirar dos favoritos' : 'Favoritar', on: on, fn: function () { var l = favs(), i = l.indexOf(k.id); if (i >= 0) l.splice(i, 1); else l.push(k.id); try { localStorage.setItem(FAV, JSON.stringify(l)); } catch (e) {} if (E.pr === 'fav' && !l.length) E.pr = 'todos'; J.toast(i >= 0 ? 'Saiu dos favoritos.' : 'Nos favoritos deste aparelho.'); J.render(); pasta().marcar(); } },
      { icone: 'ellipsis-vertical', rot: 'Mais opções', fn: function () { pasta().folha('Processo', [['#k-ed', 'pencil', 'Editar'], ['#k-et', 'tags', 'Etiquetas']].filter(function (x) { var b = $(x[0], c); return b && !b.disabled; }).map(function (x) { return { icone: x[1], rot: x[2], fn: function () { setTimeout(t(x[0], c), 30); } }; })); } }] }; }
    if (p) return { titulo: 'Publicação', cheia: 1, voltar: t('#pb-x', p) };
    if (E.completa && E.completa === J.SUB) return { titulo: { agenda: 'Agenda', processos: 'Processos', publicacoes: 'Publicações' }[J.SUB], sub: 'Todos os filtros', voltar: function () { E.completa = ''; J.render(); } };
    if (J.SUB === 'agenda') { var ds = dt(E.dia); return { titulo: 'Agenda', sub: (P.__ptAgenda ? 'Google vinculado · ' : '') + MES[ds.getMonth()] + ' de ' + ds.getFullYear(), acoes: [lup].concat(P.__ptAgenda ? [{ icone: 'calendar', rot: 'Ver o mês', fn: function () { pasta().ir('#agenda'); } }] : []) }; }
    if (J.SUB === 'processos') return { titulo: 'Processos', acoes: J.podeCadastro() ? [{ icone: 'plus', rot: 'Novo processo', fn: function () { J.formCaso(null); } }] : [] };
    if (J.SUB === 'publicacoes') return { titulo: 'Publicações', sub: 'Diário de Justiça Eletrônico', acoes: [lup, { icone: 'ellipsis-vertical', rot: 'Mais opções', fn: function () { pasta().folha('Publicações', [{ icone: 'download', rot: 'Buscar no DJEN', fn: J.buscarDjen }, { icone: 'list-checks', rot: 'Conferir com o Astrea', fn: J.conferirPubsAstrea }, { icone: 'history', rot: 'Histórico do Astrea', fn: J.abrirHistPubAstrea }]); } }] };
    return null;
  }
  J.redet = function () { if (J.aberto) { var h = E.hist, id = J.aberto; J.redesenhar(id); E.hist = h; } };
  J.abaCaso = 'linha';
  window.__fbjurCel = { agenda: agenda, detalhe: detalhe, ligar: ligar, processos: processos, caso: caso, publicacoes: publicacoes, topo: topo };
  if (J.PRONTO || J.SUB === 'agenda') J.render(); if (J.PRONTO && J.aberto) J.redet(); pasta().marcar();
})();
