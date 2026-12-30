/* Números do site (29/12/2026): "Casos resolvidos" e "Clientes atendidos" do site novo saem do FBJUR (agTeste_casos).
   Quem da equipe estiver com o portal aberto conta de hora em hora e grava em siteConteudo/numeros, que o site lê sem login.
   Casos = todos os processos e casos catalogados (ativos e arquivados); o site soma baseCasos (os casos de antes do sistema).
   Clientes = pessoas ligadas a pelo menos um processo ou caso. Para gastar pouco, a contagem dos casos é uma agregação
   (poucas leituras) e a dos clientes, que lê os processos, só roda quando o total de casos muda ou uma vez por dia.
   Vão para o documento público só números e horários, nunca nome ou id. Falhou ou sem permissão: sai calado, sem gravar nada. */
(function () {
  'use strict';
  var MIN = 60e3, HORA = 60 * MIN, DIA = 24 * HORA, RESERVA = 5 * MIN, BASE_PADRAO = 4000;
  var cx = null, corre = null, iniciado = false;

  function ms(t) { return t && typeof t.toMillis === 'function' ? t.toMillis() : 0; }
  function inteiro(v) { return typeof v === 'number' && v % 1 === 0 && v >= 0 && v <= 1e6; }
  // REST do Firestore com o token da pessoa: as regras valem como no portal (o SDK compat não tem contagem)
  function rest(caminho, corpo) {
    var proj = firebase.app().options.projectId, host = firebase.__fsRest || 'https://firestore.googleapis.com';
    return cx.auth.currentUser.getIdToken().then(function (t) {
      return fetch(host + '/v1/projects/' + proj + '/databases/(default)/documents' + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify(corpo) });
    }).then(function (r) { if (!r.ok) throw new Error('Firestore ' + r.status); return r.json(); });
  }
  function contarCasos() {
    return rest(':runAggregationQuery', { structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: 'agTeste_casos' }] }, aggregations: [{ alias: 'n', count: {} }] } }).then(function (j) {
      var f = Array.isArray(j) && j[0] && j[0].result && j[0].result.aggregateFields, n = f && f.n && +f.n.integerValue;
      if (!inteiro(n)) throw new Error('contagem sem resposta'); return n;
    });
  }
  // lê só o campo "clientes" de cada processo e conta as pessoas diferentes
  function contarClientes() {
    return rest(':runQuery', { structuredQuery: { from: [{ collectionId: 'agTeste_casos' }], select: { fields: [{ fieldPath: 'clientes' }] } } }).then(function (j) {
      if (!Array.isArray(j)) throw new Error('lista sem resposta');
      var ids = {};
      j.forEach(function (x) {
        if (x.error) throw new Error('lista interrompida');
        var c = x.document && x.document.fields && x.document.fields.clientes, v = c && c.arrayValue && c.arrayValue.values || [];
        v.forEach(function (y) { if (y && y.stringValue) ids[y.stringValue] = 1; });
      });
      var n = Object.keys(ids).length; if (!inteiro(n)) throw new Error('contagem sem resposta'); return n;
    });
  }

  // forcar: o administrador pediu "Atualizar agora" (ignora a hora e relê os clientes)
  function rodar(forcar) {
    if (corre) return corre;
    if (!cx || !cx.auth.currentUser) return Promise.resolve(null);
    var db = cx.db, ref = db.collection('siteConteudo').doc('numeros'), TS = firebase.firestore.FieldValue.serverTimestamp, antes = {}, admin = cx.perfil.role === 'admin';
    corre = db.runTransaction(function (t) {
      return t.get(ref).then(function (d) {
        antes = d.exists ? d.data() : {};
        if (!forcar && (ms(antes.atualizadoEm) > Date.now() - HORA || ms(antes.reservadoEm) > Date.now() - RESERVA)) return false;
        var x = { reservadoEm: TS() }; if (admin && !inteiro(antes.baseCasos)) x.baseCasos = BASE_PADRAO;
        t.set(ref, x, { merge: true }); return true;   // reserva: outra pessoa com o portal aberto não conta junto
      });
    }).then(function (vai) {
      if (!vai) return null;
      return contarCasos().then(function (casos) {
        var relerClientes = forcar || casos !== antes.casosCatalogados || !inteiro(antes.clientesComProcesso) || ms(antes.clientesEm) < Date.now() - DIA;
        return (relerClientes ? contarClientes() : Promise.resolve(null)).then(function (clientes) {
          var x = { casosCatalogados: casos, atualizadoEm: TS() };
          if (clientes !== null) { x.clientesComProcesso = clientes; x.clientesEm = TS(); }
          return ref.set(x, { merge: true }).then(function () { return { casos: casos, clientes: clientes === null ? antes.clientesComProcesso : clientes }; });
        });
      });
    }).catch(function (e) { if (forcar) throw e; return null; }).then(function (r) { corre = null; return r; }, function (e) { corre = null; throw e; });
    return corre;
  }

  window.FBSiteNumeros = {
    BASE_PADRAO: BASE_PADRAO,
    // depois do login, só para a equipe; a primeira conta espera o portal abrir e as outras pessoas se espalharem
    iniciar: function (op) {
      if (iniciado || !op || !op.perfil || ['admin', 'gestor', 'membro'].indexOf(op.perfil.role) < 0) return;
      iniciado = true; cx = op;
      var espera = typeof window.__siteNumerosEspera === 'number' ? window.__siteNumerosEspera : (20 + Math.random() * 40) * 1000;   // teste: outra espera
      setTimeout(function () { rodar(false); setInterval(function () { rodar(false); }, 10 * MIN); }, espera);
    },
    agora: function () { return cx ? rodar(true) : Promise.reject(new Error('o portal ainda está abrindo')); }
  };
})();
