/* ================================================================================================
   ANEXOS PELO ARMAZENAMENTO DO PORTAL (v476, 02/01/2027)
   Envia um arquivo para a mesma pasta do cliente/processo da aba Arquivos (R2 + ficha em "arquivos") e abre pelo link de 15 min.
   Quem decide o acesso continua sendo o armazenamento: só a equipe com a aba Arquivos envia e abre.
   ================================================================================================ */
(function () {
  'use strict';
  var BASE = 'https://portal-fb-arquivos.jowjow07.workers.dev', MAX = 90 * 1024 * 1024;
  function token() { var u = firebase.auth().currentUser; return u ? u.getIdToken() : Promise.reject(new Error('Sessão encerrada. Recarregue o portal.')); }
  function idOk(s) { return /^[A-Za-z0-9_-]{1,80}$/.test(s || ''); }
  function nomeLimpo(n) { n = String(n || 'arquivo').normalize('NFC').replace(/[\/\\\u0000-\u001f\u007f]/g, '_').trim() || 'arquivo'; if (n.length > 150) { var e = (n.match(/\.[^.]{1,8}$/) || [''])[0]; n = n.slice(0, 150 - e.length) + e; } return n; }
  function chave(cli, caso, nome) {
    var d = new Date(), p = function (x) { return String(x).padStart(2, '0'); }, al = 'abcdefghijklmnopqrstuvwxyz0123456789', s = '';
    Array.prototype.forEach.call(crypto.getRandomValues(new Uint8Array(6)), function (x) { s += al[x % 36]; });
    return 'c/' + cli + '/' + (caso || 'geral') + '/outros/' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds()) + '-' + s + '-' + nomeLimpo(nome);
  }
  // o: {db, eu:{uid,nome}, cli, cliNome, caso, casoTitulo, pasta}; devolve {arq, chave, nome, tamanho, tipo}
  function enviar(file, o, prog) {
    if (!idOk(o.cli) || (o.caso && !idOk(o.caso))) return Promise.reject(new Error('Este cadastro tem um código que o armazenamento não aceita.'));
    if (!file.size) return Promise.reject(new Error('"' + file.name + '" está vazio.'));
    if (file.size > MAX) return Promise.reject(new Error('"' + file.name + '" passa de 90 MB. Envie pela aba Arquivos e escolha em Arquivos do sistema.'));
    var k = chave(o.cli, o.caso, file.name), nome = file.name.slice(0, 200), tipo = (file.type || '').slice(0, 120);
    return token().then(function (t) { return new Promise(function (ok, nao) {
      var x = new XMLHttpRequest(); x.open('POST', BASE + '/enviar?k=' + encodeURIComponent(k));
      x.setRequestHeader('Authorization', 'Bearer ' + t); x.setRequestHeader('Content-Type', file.type || 'application/octet-stream'); x.setRequestHeader('X-Nome', encodeURIComponent(file.name));
      x.upload.onprogress = function (e) { if (e.lengthComputable && prog) prog(Math.min(99, Math.round(e.loaded / e.total * 100))); };
      x.onload = function () { var d = null; try { d = JSON.parse(x.responseText); } catch (e) {} if (x.status >= 200 && x.status < 300) ok(d || {}); else nao(new Error((d && d.error) || ('Erro ' + x.status + ' no armazenamento.'))); };
      x.onerror = function () { nao(new Error('A conexão caiu durante o envio.')); }; x.send(file);
    }); }).then(function (r) {
      var tam = Math.round(Number(r.tamanho) || file.size);
      return o.db.collection('arquivos').add({ chave: k, nome: nome, tamanho: tam, tipo: tipo, clienteId: o.cli, clienteNome: String(o.cliNome || '').slice(0, 200), casoId: o.caso || '', casoTitulo: String(o.casoTitulo || '').slice(0, 300),
        pasta: o.pasta || '', categoria: 'outros', obs: '', enviadoPor: o.eu.uid, enviadoPorNome: o.eu.nome, enviadoEm: firebase.firestore.FieldValue.serverTimestamp(), excluido: false, origem: 'portal' })
        .then(function (ref) { return { arq: ref.id, chave: k, nome: nome, tamanho: tam, tipo: tipo }; });
    });
  }
  function link(k, baixar) {
    return token().then(function (t) { return fetch(BASE + '/link', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(baixar ? { k: k, baixar: true } : { k: k }) }); })
      .catch(function (e) { throw /Sessão/.test(e.message) ? e : new Error('Não foi possível falar com o armazenamento. Verifique a internet.'); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || !d.url) throw new Error(d.error || 'Erro ' + r.status + ' no armazenamento.'); return d.url; }); });
  }
  window.FBAnexos = { enviar: enviar, link: link, idOk: idOk, MAX: MAX };
})();
