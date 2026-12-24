/* =====================================================================
   SIGILO ANTES DA IA (v410, 23/12/2026)
   Antes de o texto sair do navegador para o Gemini, os dados pessoais viram marcadores
   ([CPF_1], [EMAIL_2]...). A resposta volta com os dados no lugar, então quem usa o Assistente
   não percebe diferença. O Google nunca vê CPF, CNPJ, RG, OAB, e-mail, telefone, CEP, cartão,
   conta bancária nem chave Pix. O mesmo dado vira sempre o mesmo marcador numa chamada, para a IA
   continuar entendendo que é a mesma pessoa.

   Fica de fora de propósito: o número do processo (público), datas e valores (é o conteúdo que a IA
   precisa). Nomes de pessoas não são detectados sozinhos: quem chama pode passar `nomes`.
   CPF, CNPJ e cartão só são tratados como documento se o dígito verificador conferir (CPF formatado
   com pontos e traço vale sempre). É uma camada de proteção, não uma garantia.

   Adaptado de api/src/sigilo.js do Rito (github.com/matheusmongarde/rito), licença MIT:
   Copyright (c) 2026 Matheus Bueno Mongarde e contribuidores do Rito.
   É concedida permissão, gratuitamente, a qualquer pessoa que obtenha uma cópia deste software, para
   usá-lo sem restrição, desde que este aviso de copyright seja mantido. O SOFTWARE É FORNECIDO "COMO
   ESTÁ", SEM GARANTIA DE QUALQUER TIPO.
   ===================================================================== */
(function(){
  'use strict';
  function so(s){ return String(s).replace(/\D/g, ''); }

  function cpfValido(d){
    d = so(d);
    if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    function dv(n){ var s = 0; for (var i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); var r = (s * 10) % 11; return r === 10 ? 0 : r; }
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
  }
  function cnpjValido(d){
    d = so(d);
    if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
    function dv(n){ var p = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; var s = 0; for (var i = 0; i < p.length; i++) s += p[i] * Number(d[i]); var r = s % 11; return r < 2 ? 0 : 11 - r; }
    return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
  }
  function luhn(d){ var s = 0; for (var i = 0; i < d.length; i++){ var n = Number(d[d.length - 1 - i]); if (i % 2){ n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; }

  // As regras usam "lookbehind" (?<!...), que todo navegador atual entende (Chrome, Edge, app do Windows,
  // Safari 16.4+). Montadas com new RegExp dentro de try: num navegador muito antigo o Assistente continua
  // funcionando, só sem o sigilo, e SIGILO.ativo fica false para a tela avisar.
  var REGRAS = null;
  try {
    // número que não encosta em outro dígito (não pega pedaço do número do processo nem de um valor maior)
    var N = function(corpo){ return new RegExp('(?<![\\d.\\-/])' + corpo + '(?![\\d]|[.\\-/]\\d)', 'g'); };
    // ordem importa: o mais específico primeiro (cartão antes de telefone, CNPJ antes de CPF)
    REGRAS = [
      {tipo:'EMAIL', re:/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g},
      {tipo:'PIX', re:/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi},
      {tipo:'CARTAO', re:N('\\d{4}(?:[ -]?\\d{4}){2}[ -]?\\d{1,7}'), aceitar:function(m){ var d = so(m); return d.length >= 13 && d.length <= 19 && luhn(d); }},
      {tipo:'CNPJ', re:N('\\d{2}\\.?\\d{3}\\.?\\d{3}/?\\d{4}-?\\d{2}'), aceitar:cnpjValido},
      {tipo:'CPF', re:N('\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}'), aceitar:function(m){ return /\d{3}\.\d{3}\.\d{3}-\d{2}/.test(m) || cpfValido(m); }},
      {tipo:'OAB', re:/\bOAB\s*(?:\/\s*)?[A-Z]{2}\s*(?:n[º°o.]?\s*)?\d{1,3}(?:\.?\d{3})*(?:-?[A-Z])?\b|\bOAB\s*(?:n[º°o.]?\s*)?\d{1,3}(?:\.?\d{3})*\s*\/\s*[A-Z]{2}\b/gi},
      {tipo:'RG', re:/\b(?:RG|R\.G\.|registro geral|identidade)\s*(?:n[º°o.]?\s*|sob o n[º°o.]?\s*)?[:]?\s*(?:[A-Z]{2}[\s-]?)?[\dXx][\dXx.\-/]{4,14}[\dXx](?:\s*[-/]?\s*[A-Z]{2,3}(?:\/[A-Z]{2})?)?/gi},
      {tipo:'CONTA', re:/\b(?:ag[êe]ncia|ag\.|conta(?:\s+corrente|\s+poupan[çc]a)?|c\/c|cc)\s*(?:n[º°o.]?\s*)?[:]?\s*\d[\d.\-]{2,14}\d(?:-[\dXx])?/gi},
      {tipo:'CEP', re:N('\\d{5}-\\d{3}')},
      // RG de MG costuma vir com a UF na frente ("RG MG-12.345.678"): a UF entra no marcador
      // telefone: com DDD entre parênteses, com +55, ou 10/11 dígitos com traço/espaço; celular começa com 9
      {tipo:'TELEFONE', re:new RegExp('(?<![\\d.\\-/])(?:\\+?55\\s?)?(?:\\(\\d{2}\\)\\s?|\\d{2}[\\s-])9?\\d{4}[\\s-]?\\d{4}(?![\\d]|[.\\-/]\\d)|(?<![\\d.\\-/])\\+?55\\d{10,11}(?!\\d)', 'g')}
    ];
  } catch (e) { REGRAS = null; }

  function novoMapa(){ return {porDado:{}, porMarcador:{}, contagem:{}}; }

  function marcar(mapa, tipo, dado){
    var chave = tipo + ':' + (tipo === 'NOME' ? dado.toLocaleLowerCase('pt-BR') : (so(dado) || dado.toLowerCase()));
    if (mapa.porDado[chave]) return mapa.porDado[chave];
    mapa.contagem[tipo] = (mapa.contagem[tipo] || 0) + 1;
    var m = '[' + tipo + '_' + mapa.contagem[tipo] + ']';
    mapa.porDado[chave] = m;
    mapa.porMarcador[m] = dado;
    return m;
  }

  /** Troca os dados pessoais por marcadores. opcoes.nomes: nomes de pessoas a ocultar também. */
  function ocultar(texto, mapa, opcoes){
    var s = String(texto == null ? '' : texto);
    if (!REGRAS) return s;
    mapa = mapa || novoMapa();
    REGRAS.forEach(function(r){
      s = s.replace(r.re, function(m){ return (m.charAt(0) === '[' || (r.aceitar && !r.aceitar(m))) ? m : marcar(mapa, r.tipo, m); });
    });
    var nomes = ((opcoes && opcoes.nomes) || []).map(function(n){ return String(n || '').trim(); }).filter(function(n, i, a){ return n.length >= 3 && a.indexOf(n) === i; })
      .sort(function(a, b){ return b.length - a.length; });   // "Maria da Silva" antes de "Maria"
    nomes.forEach(function(nome){
      try {
        var re = new RegExp('(?<![\\p{L}])' + nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+') + '(?![\\p{L}])', 'giu');
        s = s.replace(re, function(m){ return marcar(mapa, 'NOME', m); });
      } catch (e) {}
    });
    return s;
  }

  /** Devolve os dados no lugar dos marcadores (aceita o marcador sem colchetes, que a IA às vezes devolve assim). */
  function revelar(texto, mapa){
    if (!texto || !mapa || !Object.keys(mapa.porMarcador).length) return texto;
    return String(texto).replace(/\[?\b(EMAIL|PIX|CARTAO|CNPJ|CPF|OAB|RG|CONTA|CEP|TELEFONE|NOME)_(\d{1,4})\b\]?/g, function(todo, tipo, n){
      var v = mapa.porMarcador['[' + tipo + '_' + n + ']'];
      return v == null ? todo : v;
    });
  }

  /** Quantos dados de cada tipo foram escondidos (sem os dados). */
  function total(mapa){ var t = 0; Object.keys((mapa && mapa.contagem) || {}).forEach(function(k){ t += mapa.contagem[k]; }); return t; }

  // instrução para a IA: não tentar "adivinhar" o que há atrás do marcador
  var AVISO_MARCADORES = 'Alguns dados pessoais foram trocados por marcadores como [CPF_1], [EMAIL_1] ou [TELEFONE_1]. Mantenha os marcadores exatamente como estão quando precisar se referir a esses dados e não tente adivinhar o conteúdo.';

  window.SIGILO = {ativo: !!REGRAS, novoMapa: novoMapa, ocultar: ocultar, revelar: revelar, total: total, cpfValido: cpfValido, cnpjValido: cnpjValido, AVISO_MARCADORES: AVISO_MARCADORES};
})();
