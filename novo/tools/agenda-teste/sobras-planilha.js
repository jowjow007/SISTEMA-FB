/*
 * Sobras da planilha do Astrea (29/12/2026, v439; arquivo de conferência v442).
 * As planilhas do Astrea (importadas em nov/2026) não têm um código fixo por atividade. Quando a data, o responsável ou o
 * título mudou no Astrea antes do backup, a Agenda ficou com a cópia antiga (id ast_…, sem astreaId), e o backup criou a
 * certa (com o código do Astrea). Depois que o BACKUP_TOTAL foi importado, toda atividade que ainda existe no Astrea tem
 * astreaId; a que veio da planilha e continua sem código é cópia antiga ou não existe mais no Astrea.
 *
 * SobrasPlanilha.analisar(atividades, ctx) → {pares:[{l, b, como, certo, motivo}], semPar:[l]}
 *   ctx.norm(t)       → texto sem acento e em minúsculas
 *   ctx.caso(a)       → id do processo da atividade (já resolvido para o que ficou, se foi juntado); '' sem processo
 *   ctx.cancelada(a)  → true se já está cancelada (fica fora da lista "sem par")
 * Função pura: não mexe em nada.
 */
(function(raiz){
  'use strict';
  var LIMITE_MINUTO = 80;   // um mesmo minuto de criação em mais atividades que isso é hora de importação, não do Astrea
  var DIAS_CERTO = 120;     // par só pelo título: datas até esta distância contam como certas

  function temCodigo(a){ return !!(a.astreaId || (a.astreaIds || []).length); }
  function ehSobra(a){ return /^ast_/.test(a.id || '') && !temCodigo(a) && !a.duplicadaDe && !(a.sobra && a.sobra.semPar); }
  function dias(x, y){ if (!x || !y) return 9999; var a = Date.parse(x + 'T12:00:00Z'), b = Date.parse(y + 'T12:00:00Z'); return isNaN(a) || isNaN(b) ? 9999 : Math.abs(a - b) / 864e5; }

  function analisar(lista, ctx){
    var norm = ctx.norm, casoDe = ctx.caso || function(a){ return a.casoId || ''; }, cancelada = ctx.cancelada || function(a){ return !!a.cancelada; };
    function tit(t){ return norm(t || '').replace(/\s+/g, ' ').trim(); }
    function curto(t){ return tit(t).replace(/[^a-z0-9]/g, '').slice(0, 25); }
    var freq = {}, sobras = [], certas = [], grupos = {}, filhasDe = {}, certaPorId = {};
    lista.forEach(function(a){ var m = String(a.criadoEm || '').slice(0, 16); if (m) freq[m] = (freq[m] || 0) + 1; });
    function minuto(a){ var m = String(a.criadoEm || '').slice(0, 16); return m.length === 16 && freq[m] <= LIMITE_MINUTO ? m : ''; }
    lista.forEach(function(a){
      if (ehSobra(a)) sobras.push(a);
      else if (temCodigo(a) && !a.duplicadaDe){ certas.push(a); certaPorId[a.id] = a; var g = a.tipo + '|' + casoDe(a); (grupos[g] = grupos[g] || []).push(a); }
      if (a.paiId) (filhasDe[a.paiId] = filhasDe[a.paiId] || []).push(a);
    });
    var par = {};   // id da sobra → {b, como, certo, motivo}
    function cands(l){ return grupos[l.tipo + '|' + casoDe(l)] || []; }
    function maisPerto(l, c){ return c.slice().sort(function(x, y){ return dias(l.data, x.data) - dias(l.data, y.data); })[0]; }
    // entre vários candidatos: o de mesmo título; senão o de título parecido; senão o de data mais perto (para conferir)
    function escolher(l, c, como){
      if (c.length === 1) return {b:c[0], como:como, certo:true};
      var t = c.filter(function(b){ return tit(b.titulo) === tit(l.titulo); }); if (t.length === 1) return {b:t[0], como:como, certo:true};
      var p = (t.length ? t : c).filter(function(b){ return curto(b.titulo) === curto(l.titulo); }); if (p.length === 1) return {b:p[0], como:como, certo:true};
      return {b:maisPerto(l, p.length ? p : t.length ? t : c), como:como, certo:false, motivo:c.length + ' atividades criadas no mesmo minuto neste processo'};
    }
    // 1) mesmo tipo + mesmo processo + mesma data e hora de criação (as tarefas do backup trazem a criação do Astrea)
    sobras.forEach(function(l){ var m = minuto(l); if (!m || !casoDe(l)) return;
      var c = cands(l).filter(function(b){ return minuto(b) === m; }); if (c.length) par[l.id] = escolher(l, c, 'criação'); });
    // 2) prazos, audiências e compromissos (o backup não traz quando foram criados): pelas tarefas em comum, senão pelo título
    function peloTitulo(l, extra){
      var k = casoDe(l); if (!k) return null;
      var c = cands(l).filter(function(b){ return tit(b.titulo) === tit(l.titulo); });
      if (!c.length) c = cands(l).filter(function(b){ return curto(b.titulo) && curto(b.titulo) === curto(l.titulo); });
      if (extra) c = c.filter(extra);
      if (!c.length) return null;
      var b = maisPerto(l, c), d = dias(l.data, b.data);
      if (c.length === 1 && d <= DIAS_CERTO) return {b:b, como:'título', certo:true};
      return {b:b, como:'título', certo:false, motivo:c.length > 1 ? c.length + ' com o mesmo título no processo, ficou a de data mais perto' : 'datas distantes (' + Math.round(d) + ' dias)'};
    }
    sobras.forEach(function(l){ if (par[l.id] || l.tipo === 'tarefa') return;
      // tarefas desta sobra que já acharam par: o prazo delas no backup é o par deste
      var pais = {}; (filhasDe[l.id] || []).forEach(function(f){ var p = par[f.id], pb = p && p.certo && p.b.paiId; if (pb) pais[pb] = (pais[pb] || 0) + 1; });
      var ids = Object.keys(pais).filter(function(id){ return certaPorId[id] && certaPorId[id].tipo === l.tipo; });
      if (ids.length === 1){ par[l.id] = {b:certaPorId[ids[0]], como:'tarefas em comum', certo:true}; return; }
      var r = peloTitulo(l); if (r) par[l.id] = r; });
    // 3) tarefas sem a criação: dentro do prazo par do prazo dela, senão pelo título
    sobras.forEach(function(l){ if (par[l.id] || l.tipo !== 'tarefa') return;
      var pp = l.paiId && par[l.paiId];
      if (pp && pp.certo){ var r = peloTitulo(l, function(b){ return b.paiId === pp.b.id; }); if (r){ r.como = 'prazo em comum'; par[l.id] = r; return; } }
      var r2 = peloTitulo(l); if (r2) par[l.id] = r2; });
    var R = {pares:[], semPar:[]};
    sobras.forEach(function(l){ var p = par[l.id];
      if (p) R.pares.push({l:l, b:p.b, como:p.como, certo:p.certo, motivo:p.motivo || ''});
      else if (!cancelada(l)) R.semPar.push(l); });
    return R;
  }

  // o que a sobra tinha e passa para a certa (comentários, checklist, tarefas de dentro, publicações); guarda o que foi feito para desfazer
  function juntar(l, b, ctx){
    var s = {para:b.id, em:ctx.agora, por:ctx.eu, cms:[], cl:[], filhas:[], pubs:[],
      antes:{concluida:!!l.concluida, concluidaEm:l.concluidaEm || null, coluna:l.coluna || '', cancelada:!!l.cancelada, etiquetas:(l.etiquetas || []).slice()}};
    b.comentarios = b.comentarios || []; b.checklist = b.checklist || [];
    var tem = {}; b.comentarios.forEach(function(c){ tem[c.id] = 1; });
    (l.comentarios || []).forEach(function(c){ if (!c || tem[c.id]) return; b.comentarios.push(Object.assign({}, c, {deCopia:l.id})); s.cms.push(c.id); });
    if (s.cms.length) b.comentarios.sort(function(x, y){ return String(x.em || '').localeCompare(String(y.em || '')); });
    (l.checklist || []).forEach(function(i){ if (!i || b.checklist.some(function(j){ return ctx.norm(j.t || '').trim() === ctx.norm(i.t || '').trim(); })) return;
      b.checklist.push({t:i.t, f:!!i.f}); s.cl.push(i.t); });
    (ctx.filhas(l) || []).forEach(function(f){ if (ctx.vaiSair[f.id] || f.paiId !== l.id) return; f.paiId = b.id; s.filhas.push(f.id); });
    (ctx.publicacoes || []).forEach(function(p){ var mud = false;
      if (p.atividadeId === l.id){ p.atividadeId = b.id; mud = true; }
      (p.tratamentos || []).forEach(function(t){ if (t && t.atividadeId === l.id){ t.atividadeId = b.id; mud = true; } });
      if (mud) s.pubs.push(p.id); });
    if (!b.pubId && l.pubId) b.pubId = l.pubId;
    return s;
  }
  function desfazer(l, b, ctx){
    var s = l.sobra; if (!s) return;
    if (b){
      var cms = {}; (s.cms || []).forEach(function(id){ cms[id] = 1; });
      b.comentarios = (b.comentarios || []).filter(function(c){ return !(cms[c.id] && c.deCopia === l.id); });
      (s.cl || []).forEach(function(t){ for (var i = b.checklist.length - 1; i >= 0; i--) if (b.checklist[i].t === t){ b.checklist.splice(i, 1); break; } });
      (s.filhas || []).forEach(function(id){ var f = ctx.atv(id); if (f && f.paiId === b.id) f.paiId = l.id; });
      (ctx.publicacoes || []).forEach(function(p){ if ((s.pubs || []).indexOf(p.id) < 0) return;
        if (p.atividadeId === b.id) p.atividadeId = l.id; (p.tratamentos || []).forEach(function(t){ if (t && t.atividadeId === b.id) t.atividadeId = l.id; }); });
    }
    var a = s.antes || {};
    l.concluida = !!a.concluida; l.concluidaEm = a.concluidaEm || null; l.coluna = a.coluna || (a.concluida ? 'Concluído' : 'A Fazer'); l.etiquetas = (a.etiquetas || []).slice();
    if (a.cancelada) l.cancelada = true; else delete l.cancelada;
    delete l.duplicadaDe; delete l.sobra;
  }

  // Arquivo para conferir a Agenda com os backups do Astrea fora do portal (30/12/2026, v442). Só lê. Leva os códigos, as datas
  // de criação, quem/quando de cada comentário (sem o texto), a contagem do checklist e o que a análise acima propõe.
  // Não leva o texto dos comentários, das observações nem dos itens do checklist.
  var CAMPOS_AT = ['id', 'tipo', 'titulo', 'data', 'hora', 'responsavel', 'casoId', 'paiId', 'paiAstrea', 'astrea', 'astreaId', 'astreaIds', 'criadoEm', 'criadoPor',
    'astreaCriadoPor', 'astreaAlteradoPor', 'astreaAlteradoEm', 'astreaRazao', 'concluida', 'concluidaEm', 'cancelada', 'coluna', 'prioridade', 'duplicadaDe', 'pubId'];
  var CAMPOS_CASO = ['id', 'tipo', 'seq', 'titulo', 'numero', 'numOutro', 'tribunal', 'astrea', 'astreaId', 'astreaIds', 'status', 'criadoPor'];
  function copia(x, campos){ var o = {};
    campos.forEach(function(f){ var v = x[f]; if (v == null || v === '' || (Array.isArray(v) && !v.length)) return; o[f] = v; }); return o; }
  function curtoTxt(t, n){ t = String(t == null ? '' : t).replace(/\s+/g, ' '); return t.length > n ? t.slice(0, n) + '…' : t; }
  function conferencia(lista, casos, ctx){
    var etq = ctx.etiquetas || {}, A = analisar(lista, ctx);
    var atividades = lista.map(function(a){ var o = copia(a, CAMPOS_AT);
      if ((a.etiquetas || []).length) o.etiquetas = a.etiquetas.map(function(e){ return etq[e] || e; });
      o.comentarios = (a.comentarios || []).filter(Boolean).map(function(c){ var x = {id:c.id || '', uid:c.uid || '', em:c.em || ''};
        if (c.astrea) x.astrea = true; if (c.deCopia) x.deCopia = c.deCopia; return x; });
      if ((a.checklist || []).length) o.checklist = a.checklist.length;
      if (a.descricao) o.temObs = true;
      if (a.sobra) o.sobra = {para:a.sobra.para || '', semPar:!!a.sobra.semPar, em:a.sobra.em || '', cms:(a.sobra.cms || []).length, filhas:(a.sobra.filhas || []).length};
      o.historico = (a.historico || []).filter(Boolean).map(function(h){ return {em:h.em || '', uid:h.uid || '', txt:curtoTxt(h.txt, 160)}; });
      return o; });
    return {formato:'conferencia-agenda-1', geradoEm:ctx.agora || '', versao:ctx.versao || '', lidas:ctx.lidas == null ? null : ctx.lidas,
      contagem:{atividades:lista.length, casos:(casos || []).length, sobras:A.pares.length + A.semPar.length, pares:A.pares.length, certos:A.pares.filter(function(p){ return p.certo; }).length, semPar:A.semPar.length},
      usuarios:ctx.usuarios || {}, casos:(casos || []).map(function(k){ return copia(k, CAMPOS_CASO); }), atividades:atividades,
      analise:{pares:A.pares.map(function(p){ return {l:p.l.id, b:p.b.id, como:p.como, certo:!!p.certo, motivo:p.motivo || ''}; }), semPar:A.semPar.map(function(l){ return l.id; })}};
  }

  var api = {analisar:analisar, juntar:juntar, desfazer:desfazer, ehSobra:ehSobra, conferencia:conferencia};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.SobrasPlanilha = api;
})(this);
