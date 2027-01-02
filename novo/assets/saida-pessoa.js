/* ================================================================================================
   SAÍDA DE UMA PESSOA DO PORTAL (v476, 02/01/2027)
   Antes de revogar, excluir ou lançar a rescisão de alguém da equipe, o administrador diz quem assume o que está em aberto.
   Só depois de tudo transferido (e conferido de novo no banco) o acesso é tirado.
   Passa: prazos, tarefas, audiências, compromissos e reuniões a concluir; participação em compromissos futuros; processos e casos
   não arquivados; e-mails pendentes da Conferência. Não mexe no que já foi concluído nem nos arquivados: é o histórico da pessoa.
   Usado pela casca (Administração › Usuários), por Gestão (Rescisões) e pelo F&B-Jur (quem já tinha saído).
   ================================================================================================ */
(function () {
  'use strict';
  var COL = { at: 'agTeste_atividades', ca: 'agTeste_casos', em: 'emailsConferencia', val: 'validacoes' };
  var TIPOS = [['prazo', 'Prazos'], ['tarefa', 'Tarefas'], ['audiencia', 'Audiências'], ['compromisso', 'Compromissos e reuniões'], ['caso', 'Processos e casos'], ['email', 'E-mails da Conferência']];
  var EQUIPE = ['admin', 'gestor', 'membro'];
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n(x) { return Number(x).toLocaleString('pt-BR'); }
  function hoje() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function FV() { return firebase.firestore.FieldValue; }
  function partes(l, q) { var r = []; for (var i = 0; i < l.length; i += q) r.push(l.slice(i, i + q)); return r; }
  function juntar(ps) { return Promise.all(ps).then(function (ss) { var m = {}; ss.forEach(function (s) { s.forEach(function (d) { m[d.id] = Object.assign({ id: d.id }, d.data()); }); }); return Object.keys(m).map(function (k) { return m[k]; }); }); }

  // pessoa: {ids:[uid e nomes antigos], nome, email}
  function levantar(db, pessoa) {
    var ids = pessoa.ids, blocos = partes(ids, 10), mail = String(pessoa.email || '').trim();
    return Promise.all([
      juntar(blocos.map(function (b) { return db.collection(COL.at).where('responsavel', 'in', b).where('concluida', '==', false).get(); })),
      juntar(blocos.map(function (b) { return db.collection(COL.at).where('participantes', 'array-contains-any', b).get(); })),
      juntar(blocos.map(function (b) { return db.collection(COL.ca).where('responsavel', 'in', b).get(); })),
      mail ? juntar([db.collection(COL.em).where('responsavelEmail', '==', mail).get(), db.collection(COL.em).where('coResponsaveis', 'array-contains', mail).get()]) : [],
      juntar(blocos.map(function (b) { return db.collection(COL.val).where('participantes', 'array-contains-any', b).get(); }))
    ]).then(function (r) {
      var D = { prazo: [], tarefa: [], audiencia: [], compromisso: [], caso: [], email: [], part: [], validacoes: 0 };
      r[0].forEach(function (a) { (D[a.tipo] && a.tipo !== 'caso' && a.tipo !== 'email' ? D[a.tipo] : D.compromisso).push(a); });
      D.part = r[1].filter(function (a) { return !a.concluida && !a.cancelada && (a.data || '') >= hoje(); });
      D.caso = r[2].filter(function (k) { return k.status !== 'arquivado'; });
      D.email = r[3].filter(function (m) { return m.status === 'pendente'; });
      D.validacoes = r[4].filter(function (v) { return v.status !== 'concluida'; }).length;
      D.total = TIPOS.reduce(function (s, t) { return s + D[t[0]].length; }, 0) + D.part.length;
      return D;
    });
  }
  // quem pode receber: equipe ativa, com acesso ao F&B-Jur
  function destinos(db, fora) {
    return Promise.all([db.collection('users').get(), db.collection('agTeste_config').doc('geral').get()]).then(function (r) {
      var mem = (r[1].exists && r[1].data().membros) || {}, l = [];
      r[0].forEach(function (d) { var u = d.data(); if (fora.indexOf(d.id) >= 0 || u.acesso !== 'ativo' || u.contaTeste || EQUIPE.indexOf(u.role) < 0 || (u.role !== 'admin' && (!mem[d.id] || mem[d.id] === 'fora'))) return;
        l.push({ uid: d.id, nome: u.displayName || u.email || 'Sem nome', email: u.email || '' }); });
      return l.sort(function (a, b) { return a.nome.localeCompare(b.nome); });
    });
  }
  // para: {tipo: destino}. Um documento entra uma vez só, com todas as mudanças dele. Cada gravação é por partes de 200.
  function aplicar(db, eu, pessoa, D, para, aoAvancar) {
    var em = new Date().toISOString(), ops = {}, ids = pessoa.ids;
    function op(col, o, campos, txt) { var k = col + '/' + o.id, x = ops[k] = ops[k] || { ref: db.collection(col).doc(o.id), o: o, d: {}, t: [] }; Object.assign(x.d, campos); if (txt) x.t.push(txt); }
    ['prazo', 'tarefa', 'audiencia', 'compromisso'].forEach(function (t) { D[t].forEach(function (a) { var p = para[t]; if (p) op(COL.at, a, { responsavel: p.uid }, 'transferiu de ' + pessoa.nome + ' para ' + p.nome + ' (saída do escritório)'); }); });
    D.part.forEach(function (a) { var p = para.compromisso; if (!p) return; var l = (a.participantes || []).map(function (u) { return ids.indexOf(u) >= 0 ? p.uid : u; });
      op(COL.at, a, { participantes: l.filter(function (u, i) { return l.indexOf(u) === i; }) }, 'trocou o participante ' + pessoa.nome + ' por ' + p.nome + ' (saída do escritório)'); });
    D.caso.forEach(function (k) { if (para.caso) op(COL.ca, k, { responsavel: para.caso.uid, responsavelAntes: { uid: k.responsavel || '', nome: pessoa.nome, em: em, por: eu.uid } }); });
    D.email.forEach(function (m) { var p = para.email; if (!p) return; var c = {}, mail = pessoa.email, co = m.coResponsaveis || [], cn = m.coResponsaveisNomes || [];
      var resp = m.responsavelEmail === mail ? p.email : m.responsavelEmail, pares = co.map(function (e, i) { return e === mail ? [p.email, p.nome] : [e, cn[i] || '']; }).filter(function (x, i, l) { return x[0] !== resp && l.findIndex(function (y) { return y[0] === x[0]; }) === i; });
      if (m.responsavelEmail === mail) Object.assign(c, { responsavelEmail: p.email, responsavelNome: p.nome, atribuidoPor: eu.email || '', atribuidoEm: FV().serverTimestamp() });
      if (co.length) Object.assign(c, { coResponsaveis: pares.map(function (x) { return x[0]; }), coResponsaveisNomes: pares.map(function (x) { return x[1]; }) });
      op(COL.em, m, c); });
    var l = Object.keys(ops).map(function (k) { return ops[k]; }), feito = 0;
    return partes(l, 200).reduce(function (p, bloco) {
      return p.then(function () {
        var lote = db.batch();
        bloco.forEach(function (x) { if (x.t.length) x.d.historico = x.t.map(function (t) { return { uid: eu.uid, em: em, txt: t }; }).concat(x.o.historico || []); lote.update(x.ref, x.d); });
        return lote.commit().then(function () { feito += bloco.length; if (aoAvancar) aoAvancar(feito, l.length); });
      });
    }, Promise.resolve());
  }
  // o F&B-Jur passa a tratar a pessoa como quem já saiu (fora da equipe; o nome fica no histórico)
  function marcarSaida(db, pessoa) {
    var ref = db.collection('agTeste_config').doc('geral');
    return db.runTransaction(function (t) { return t.get(ref).then(function (d) {
      if (!d.exists) return; var c = d.data(), lista = (c.desligados || []).map(function (x) { return Object.assign({}, x, { ids: (x.ids || []).slice() }); });
      var uid = pessoa.ids[0], x = lista.filter(function (y) { return pessoa.ids.some(function (i) { return y.id === i || y.ids.indexOf(i) >= 0; }); })[0];
      if (!x) lista.push(x = { id: uid, nome: pessoa.nome, ids: [] });
      pessoa.ids.forEach(function (i) { if (x.ids.indexOf(i) < 0) x.ids.push(i); });
      x.inativo = true; var m = c.membros || {}, perfil = pessoa.ids.map(function (i) { return m[i]; }).filter(Boolean)[0]; if (perfil && perfil !== 'fora') x.perfil = perfil;
      var upd = { desligados: lista, etiquetadores: (c.etiquetadores || []).filter(function (i) { return pessoa.ids.indexOf(i) < 0; }), membros: {} };
      Object.keys(m).forEach(function (i) { if (pessoa.ids.indexOf(i) < 0) upd.membros[i] = m[i]; });
      t.update(ref, upd);
    }); });
  }
  // acesso devolvido: volta para a equipe do F&B-Jur com o perfil que tinha
  function voltou(db, uid) {
    var ref = db.collection('agTeste_config').doc('geral');
    return db.runTransaction(function (t) { return t.get(ref).then(function (d) {
      var c = d.exists ? d.data() : {}, x = (c.desligados || []).filter(function (y) { return y.inativo && (y.ids || []).indexOf(uid) >= 0; })[0]; if (!x) return;
      var m = Object.assign({}, c.membros || {}); if (x.perfil && !m[uid]) m[uid] = x.perfil;
      // se também juntava nomes antigos (do Astrea), o registro fica, só sem a marca de inativo
      var lista = (c.desligados || []).filter(function (y) { return y !== x || (y.ids || []).length > 1; }).map(function (y) { if (y !== x) return y; var z = Object.assign({}, y); delete z.inativo; delete z.perfil; return z; });
      t.update(ref, { desligados: lista, membros: m });
    }); }).catch(function (e) { console.warn('voltou:', e.message); });
  }
  function idsDe(db, uid) { return db.collection('agTeste_config').doc('geral').get().then(function (d) { var l = [uid];
    ((d.exists && d.data().desligados) || []).forEach(function (x) { if (x.id === uid || (x.ids || []).indexOf(uid) >= 0) (x.ids || []).concat(x.id).forEach(function (i) { if (l.indexOf(i) < 0) l.push(i); }); }); return l; }); }

  function estilo() {
    if (document.getElementById('fbs-css')) return; var s = document.createElement('style'); s.id = 'fbs-css';
    s.textContent = '.fbs{--f:#fff;--t:#1c2230;--m:#5d6472;--l:#00000018;--a:#c8202f;width:600px;max-width:calc(100vw - 24px);max-height:calc(100vh - 32px);overflow:auto;border:0;border-radius:22px;padding:24px;background:var(--f);color:var(--t);font:400 14.5px/1.5 var(--gl-font,Inter,system-ui,sans-serif);box-shadow:0 30px 80px -20px rgba(0,0,0,.5);}' +
      'html:not([data-theme="light"]) .fbs{--f:#25262b;--t:#f2f2f4;--m:#a9aebb;--l:#ffffff1f;--a:#ff8a92;}.fbs::backdrop{background:rgba(10,8,12,.55);}' +
      '.fbs h2{margin:0 0 4px;font-size:20px;font-weight:600;color:var(--t);}.fbs p{margin:0 0 14px;color:var(--m);}.fbs .fbs-l{display:flex;align-items:center;gap:12px;padding:9px 0;border-top:1px solid var(--l);}.fbs .fbs-l>span{flex:1;}.fbs .fbs-l b{min-width:44px;text-align:right;font-variant-numeric:tabular-nums;}' +
      '.fbs select{font:inherit;min-height:42px;padding:8px 12px;border-radius:12px;border:1px solid var(--l);background:var(--f);color:var(--t);max-width:100%;}.fbs .fbs-l select{width:230px;min-height:38px;}.fbs .fbs-q{display:block;margin:16px 0 6px;font-weight:600;color:var(--t);}.fbs .fbs-q select{display:block;width:100%;margin-top:6px;font-weight:400;}' +
      '.fbs .fbs-tg{border:0;background:none;padding:6px 0;font:inherit;color:var(--a);text-decoration:underline;cursor:pointer;}.fbs .fbs-av{margin:12px 0 0;padding:10px 14px;border-radius:12px;background:var(--l);color:var(--t);}.fbs .fbs-er{color:var(--a);font-weight:600;min-height:22px;margin:12px 0 0;}' +
      '.fbs .fbs-pe{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:10px;margin-top:16px;}.fbs .fbs-pe button{font:inherit;font-weight:600;min-height:44px;padding:0 22px;border-radius:99px;border:1px solid var(--l);background:transparent;color:var(--t);cursor:pointer;}.fbs .fbs-pe .fbs-ok{background:#b81f30;border-color:transparent;color:#fff;}.fbs .fbs-pe button:disabled{opacity:.5;cursor:default;}' +
      '.fbs :focus-visible{outline:2px solid var(--a);outline-offset:2px;}@media (max-width:560px){.fbs{padding:18px;}.fbs .fbs-l{flex-wrap:wrap;}.fbs .fbs-l select{width:100%;}}';
    document.head.appendChild(s);
  }
  // abre a tela; resolve true (tudo transferido, pode seguir) ou false (desistiu)
  // o: {db, eu:{uid,email}, uid, nome, email, acao:'Revogar o acesso', nota, futura:true = só transfere, sem marcar a saída}
  function abrir(o) {
    estilo();
    var d = document.createElement('dialog'), D = null, P = null, pessoa = { ids: [o.uid], nome: o.nome || 'esta pessoa', email: o.email || '' }, ocupado = false, separado = false;
    d.className = 'fbs'; d.setAttribute('aria-labelledby', 'fbs-t');
    d.innerHTML = '<h2 id="fbs-t">Quem assume o que está com ' + esc(pessoa.nome) + '?</h2><p>' + esc(o.nota || 'O acesso só é tirado depois que tudo passar para outra pessoa.') + '</p><div class="fbs-c" aria-live="polite">Procurando o que está em aberto…</div><div class="fbs-er" role="alert"></div><div class="fbs-pe"><button type="button" class="fbs-no">Cancelar</button><button type="button" class="fbs-ok" disabled>' + esc(o.acao) + '</button></div>';
    document.body.appendChild(d); d.showModal();
    var q = function (s) { return d.querySelector(s); }, er = function (t) { q('.fbs-er').textContent = t; };
    function opcoes() { return '<option value="">Escolha…</option>' + P.map(function (p) { return '<option value="' + esc(p.uid) + '">' + esc(p.nome) + '</option>'; }).join(''); }
    function pintar() {
      var ok = q('.fbs-ok'), com = TIPOS.filter(function (t) { return D[t[0]].length || (t[0] === 'compromisso' && D.part.length); });
      if (!com.length) { q('.fbs-c').innerHTML = '<div class="fbs-av">Nada em aberto com esta pessoa.</div>' + val(); ok.textContent = o.acao; ok.disabled = false; return; }
      q('.fbs-c').innerHTML = com.map(function (t) { var so = t[0] === 'compromisso' ? D.part.filter(function (a) { return pessoa.ids.indexOf(a.responsavel) < 0; }).length : 0;
        return '<div class="fbs-l"><span>' + t[1] + (so ? ' <small>(em ' + n(so) + ' só participa)</small>' : '') + '</span><b>' + n(D[t[0]].length + so) + '</b>' + (separado ? '<select data-t="' + t[0] + '" aria-label="Quem assume: ' + t[1] + '">' + opcoes() + '</select>' : '') + '</div>'; }).join('') +
        (separado ? '' : '<label class="fbs-q">Passar tudo para<select data-t="*">' + opcoes() + '</select></label>') +
        '<button type="button" class="fbs-tg">' + (separado ? 'Passar tudo para a mesma pessoa' : 'Escolher uma pessoa para cada tipo') + '</button>' + val();
      ok.textContent = 'Transferir e ' + o.acao.charAt(0).toLowerCase() + o.acao.slice(1); ok.disabled = false;
      q('.fbs-tg').onclick = function () { separado = !separado; er(''); pintar(); };
    }
    function val() { return D.validacoes ? '<div class="fbs-av">' + n(D.validacoes) + (D.validacoes === 1 ? ' validação processual em aberto envolve' : ' validações processuais em aberto envolvem') + ' esta pessoa. Essas não trocam de dono: peça de novo a outro validador em Validações Processuais.</div>' : ''; }
    function ler() { return idsDe(o.db, o.uid).then(function (ids) { pessoa.ids = ids; return Promise.all([levantar(o.db, pessoa), destinos(o.db, ids)]); }).then(function (r) { D = r[0]; P = r[1]; }); }
    return new Promise(function (fim) {
      function sair(v) { d.close(); d.remove(); fim(v); }
      d.addEventListener('cancel', function (e) { e.preventDefault(); if (!ocupado) sair(false); });
      q('.fbs-no').onclick = function () { if (!ocupado) sair(false); };
      ler().then(pintar).catch(function (e) { console.error(e); q('.fbs-c').textContent = ''; er('Não foi possível ler o que está em aberto: ' + e.message); });
      q('.fbs-ok').onclick = function () {
        var para = {}, falta = false;
        Array.prototype.forEach.call(d.querySelectorAll('select[data-t]'), function (s) { var p = P.filter(function (x) { return x.uid === s.value; })[0]; if (!p) { falta = true; return; }
          (s.dataset.t === '*' ? TIPOS.map(function (t) { return t[0]; }) : [s.dataset.t]).forEach(function (t) { para[t] = p; }); });
        if (falta) { er('Escolha quem assume.'); return; }
        ocupado = true; er(''); Array.prototype.forEach.call(d.querySelectorAll('button,select'), function (b) { b.disabled = true; });
        var st = q('.fbs-ok');
        (D.total ? aplicar(o.db, o.eu, pessoa, D, para, function (f, t) { st.textContent = 'Transferindo ' + n(f) + ' de ' + n(t) + '…'; }).then(function () { return levantar(o.db, pessoa); }) : Promise.resolve(D))
          .then(function (R) {
            if (R.total) { D = R; ocupado = false; q('.fbs-no').disabled = false; pintar(); er('Ainda ' + (R.total === 1 ? 'há 1 item' : 'há ' + n(R.total) + ' itens') + ' com esta pessoa (entrou agora). Transfira de novo.'); return; }
            return (o.futura ? Promise.resolve() : marcarSaida(o.db, pessoa)).then(function () { sair(true); });
          }).catch(function (e) { console.error(e); ocupado = false; q('.fbs-no').disabled = false;
            return ler().then(pintar, function () {}).then(function () { er('Não terminou: ' + (e.code === 'permission-denied' ? 'sem permissão.' : e.message) + ' O acesso não foi tirado. Tente de novo.'); q('.fbs-ok').disabled = false; }); });
      };
    });
  }
  window.FBSaida = { abrir: abrir, levantar: levantar, destinos: destinos, aplicar: aplicar, marcarSaida: marcarSaida, voltou: voltou, EQUIPE: EQUIPE };
})();
