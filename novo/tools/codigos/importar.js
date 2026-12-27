// Lê o que vem no QR Code: exportação do Google Authenticator (otpauth-migration://) ou o QR de um sistema só (otpauth://).
// Tudo na memória da página: a chave vai direto para o servidor dos códigos e não é gravada no navegador.
(function(raiz){
  'use strict';
  var B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  function paraBase32(b){
    var s = '', acc = 0, n = 0;
    b.forEach(function(x){ acc = (acc << 8) | x; n += 8; while (n >= 5) { n -= 5; s += B32[(acc >> n) & 31]; } acc &= (1 << n) - 1; });
    return n ? s + B32[(acc << (5 - n)) & 31] : s;
  }
  // leitor mínimo de protobuf: devolve [campo, valor] (número ou bytes)
  function campos(b){
    var i = 0, out = [];
    function varint(){
      var v = 0, m = 1, x;
      do { if (i >= b.length || m > 1e19) throw new Error('QR Code incompleto.'); x = b[i++]; v += (x & 127) * m; m *= 128; } while (x & 128);
      return v;
    }
    while (i < b.length) {
      var t = varint(), tipo = t % 8, c = Math.floor(t / 8);
      if (tipo === 0) out.push([c, varint()]);
      else if (tipo === 2) { var n = varint(); if (i + n > b.length) throw new Error('QR Code incompleto.'); out.push([c, b.slice(i, i + n)]); i += n; }
      else throw new Error('QR Code em formato desconhecido.');
    }
    return out;
  }
  function item(emissor, conta, segredo, alg, digitos, periodo, aceito){
    // "Emissor:conta" vira sistema e titular
    var p = conta.indexOf(':'); if (p > 0) { emissor = emissor || conta.slice(0, p); conta = conta.slice(p + 1); }
    return { nome: emissor.trim() || conta.trim(), titular: emissor.trim() ? conta.trim() : '', segredo: segredo, algoritmo: alg, digitos: digitos, periodo: periodo, aceito: aceito };
  }
  function ler(txt){
    txt = String(txt || '').trim();
    var u; try { u = new URL(txt); } catch (e) { throw new Error('Este QR Code não é do Google Authenticator.'); }
    if (u.protocol === 'otpauth-migration:') {
      var d = /[?&]data=([^&]+)/.exec(txt); if (!d) throw new Error('QR Code incompleto.');
      var bin = atob(decodeURIComponent(d[1]).replace(/ /g, '+').replace(/-/g, '+').replace(/_/g, '/'));
      var r = { itens: [], total: 1, parte: 0, lote: 0 };
      campos(Uint8Array.from(bin, function(c){ return c.charCodeAt(0); })).forEach(function(c){
        if (c[0] === 3) r.total = c[1]; if (c[0] === 4) r.parte = c[1]; if (c[0] === 5) r.lote = c[1];
        if (c[0] !== 1) return;
        var o = {}; campos(c[1]).forEach(function(x){ o[x[0]] = x[1]; });
        var t = function(b){ return b ? new TextDecoder().decode(b) : ''; };
        var alg = { 0:'SHA1', 1:'SHA1', 2:'SHA256', 3:'SHA512' }[o[4] || 0];
        r.itens.push(item(t(o[3]), t(o[2]), paraBase32(o[1] || new Uint8Array()), alg, o[5] === 2 ? 8 : 6, 30, !!alg && o[6] !== 1));
      });
      if (!r.itens.length) throw new Error('Nenhuma conta neste QR Code.');
      return r;
    }
    if (u.protocol === 'otpauth:') {
      var q = u.searchParams, nome = decodeURIComponent(txt.replace(/^otpauth:\/\/[^/]*\//i, '').split('?')[0]);
      if (!q.get('secret')) throw new Error('QR Code sem a chave.');
      return { itens: [item(q.get('issuer') || '', nome, q.get('secret'), (q.get('algorithm') || 'SHA1').toUpperCase().replace('-', ''), Number(q.get('digits')) || 6, Number(q.get('period')) || 30, /^otpauth:\/\/totp\//i.test(txt))], total: 1, parte: 0, lote: 0 };
    }
    throw new Error('Este QR Code não é do Google Authenticator.');
  }
  raiz.lerAutenticador = ler;
})(typeof window === 'undefined' ? globalThis : window);
