/*
 * Corrigir os clientes dos processos por uma lista conferida (31/12/2026, v456).
 * A primeira importação do Astrea ligou como cliente toda pessoa citada no título ("Fulano x Beltrano"), inclusive a parte
 * contrária. A lista (.csv, feita fora do portal comparando com os backups do Astrea) diz quem sai e quem entra em cada processo.
 *
 * Colunas: Código; Id interno; Título; Clientes antes; Tirar; Incluir   (as três últimas com ids separados por " | ")
 *
 * v466: 7ª coluna opcional "Levar arquivos para" (id de um cliente que fica): os arquivos do processo guardados na pasta de quem sai
 * vão junto para a pasta desse cliente. Sem ela, processo com arquivos na pasta de quem sairia fica de fora.
 *
 * ClientesProcessos.ler(texto)            → linhas (ou erro, se não for a lista)
 * ClientesProcessos.preparar(linhas, ctx) → {mudar:[{k, antes, depois, tirar, incluir}], prontas:[…], fora:[{l, k, motivo}]}
 *   ctx.caso(id), ctx.cliente(id) → registro ou nada
 * Funções puras: não mexem em nada. Quem mudou depois da planilha fica de fora; nenhum processo fica sem cliente.
 */
(function(raiz){
  'use strict';
  var COLS = ['Código', 'Id interno', 'Título', 'Clientes antes', 'Tirar', 'Incluir'];
  var LEVAR = 'Levar arquivos para';
  function ids(t){ return String(t || '').split('|').map(function(x){ return x.trim(); }).filter(Boolean); }
  function mesmos(a, b){ return a.length === b.length && a.every(function(x){ return b.indexOf(x) >= 0; }); }
  function campos(t){
    t = t.replace(/^\ufeff/, ''); var L = [], l = [], c = '', q = false;
    for (var i = 0; i < t.length; i++){ var x = t[i];
      if (q){ if (x === '"'){ if (t[i + 1] === '"'){ c += '"'; i++; } else q = false; } else c += x; }
      else if (x === '"') q = true;
      else if (x === ';'){ l.push(c); c = ''; }
      else if (x === '\n'){ l.push(c); L.push(l); l = []; c = ''; }
      else if (x !== '\r') c += x; }
    if (c || l.length){ l.push(c); L.push(l); }
    return L;
  }
  function ler(texto){
    var L = campos(String(texto || '')), cab = (L.shift() || []).map(function(x){ return x.trim(); }), pos = COLS.map(function(c){ return cab.indexOf(c); });
    if (pos.some(function(p){ return p < 0; })) throw new Error('Este arquivo não é a lista de correção dos clientes.');
    var pl = cab.indexOf(LEVAR), vistos = {};
    return L.filter(function(l){ return (l[pos[1]] || '').trim(); }).map(function(l){
      var o = {cod:l[pos[0]] || '', id:l[pos[1]].trim(), titulo:l[pos[2]] || '', antes:ids(l[pos[3]]), tirar:ids(l[pos[4]]), incluir:ids(l[pos[5]]), levar:pl < 0 ? '' : (l[pl] || '').trim()};
      if (vistos[o.id]) throw new Error('O processo ' + (o.cod || o.id) + ' aparece duas vezes na lista.');
      vistos[o.id] = 1; return o; });
  }
  function preparar(linhas, ctx){
    var R = {mudar:[], prontas:[], fora:[]};
    linhas.forEach(function(l){
      var k = ctx.caso(l.id); function fora(m){ R.fora.push({l:l, k:k, motivo:m}); }
      if (!k) return fora('processo não encontrado');
      var hoje = (k.clientes || []).slice(), depois = l.antes.filter(function(c){ return l.tirar.indexOf(c) < 0; });
      l.incluir.forEach(function(c){ if (depois.indexOf(c) < 0) depois.push(c); });
      if (mesmos(hoje, depois)) return R.prontas.push({l:l, k:k});
      if (!mesmos(hoje, l.antes)) return fora('os clientes mudaram depois da planilha');
      if (!depois.length) return fora('ficaria sem nenhum cliente');
      if (l.incluir.some(function(c){ return !ctx.cliente(c); })) return fora('o cliente que entraria não tem cadastro');
      if (l.levar && (depois.indexOf(l.levar) < 0 || !ctx.cliente(l.levar))) return fora('os arquivos iriam para quem não é cliente do processo');
      R.mudar.push({k:k, levar:l.levar || '', antes:hoje, depois:depois, tirar:hoje.filter(function(c){ return depois.indexOf(c) < 0; }), incluir:depois.filter(function(c){ return hoje.indexOf(c) < 0; })});
    });
    return R;
  }
  // desfazer: só volta o processo que continua como a correção deixou
  function podeVoltar(k){ return !!(k.clientesFix && mesmos(k.clientes || [], k.clientesFix.depois || [])); }
  raiz.ClientesProcessos = {ler:ler, preparar:preparar, podeVoltar:podeVoltar};
})(typeof window !== 'undefined' ? window : module.exports);
