/* ================================================================================================
   BASE ÚNICA DE PESSOAS (02/12/2026)
   Clientes e contatos do escritório num cadastro só: o da Agenda (coleção agTeste_clientes, com Cli-nº).
   - Documentos e Contratos BUSCAM aqui ("Buscar na base") e preenchem os campos.
   - Ao gerar um documento ou contrato, as pessoas com CPF/CNPJ são GUARDADAS aqui: quem não existe é cadastrado
     (perfil "cliente", sem Cli-nº — o administrador numera na Agenda); quem já existe só tem os campos vazios completados.
   - O cadastro NÃO guarda ligação com o documento/contrato (vale também para os contratos sigilosos).
   - Sem CPF/CNPJ a pessoa não é guardada (não daria para evitar cadastro repetido).
   Uso: BasePessoas.iniciar(db, uid, origem) · BasePessoas.campoBusca(caixa, {tipo, aoEscolher}) · BasePessoas.guardar(pessoas)
   ================================================================================================ */
(function () {
  'use strict';
  var COL = 'agTeste_clientes';
  var B = { db: null, uid: '', origem: '', lista: [], pronta: false, erro: '', ouvintes: [] };

  function soDig(s) { return String(s || '').replace(/\D/g, ''); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function txt(v) { return v == null ? '' : String(v).trim(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtDoc(d) {
    d = soDig(d);
    if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4');
    if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, '$1.$2.$3/$4-$5');
    return d;
  }
  function codCli(c) { return c && c.seq ? 'Cli-' + c.seq : ''; }
  function ehPJ(c) { return String(c.tipo || '').toUpperCase() === 'PJ' || soDig(c.doc).length === 14; }
  function end0(c) { return (c.enderecos && c.enderecos[0]) || null; }
  function enderecoTexto(c) {
    var e = end0(c);
    if (!e) return txt(c.endereco);
    return [txt(e.logradouro) + (e.numero ? ', nº ' + e.numero : ''), txt(e.complemento), txt(e.bairro) ? 'Bairro ' + e.bairro : '',
      [txt(e.cidade), txt(e.uf)].filter(Boolean).join('/'), e.cep ? 'CEP ' + e.cep : ''].filter(Boolean).join(', ');
  }

  // ---------------------------------------------------------------- leitura
  function iniciar(db, uid, origem) {
    if (B.db) return;
    B.db = db; B.uid = uid || ''; B.origem = origem || '';
    db.collection(COL).onSnapshot(function (snap) {
      B.lista = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); });
      B.pronta = true; B.erro = '';
      B.ouvintes.forEach(function (f) { try { f(); } catch (e) {} });
    }, function (e) { B.erro = e && e.code === 'permission-denied' ? 'A base de pessoas ainda não está liberada para o seu usuário.' : 'Base de pessoas indisponível.'; });
  }
  function buscar(q, tipo) {
    var n = norm(q), d = soDig(q), m = /^cli-?\s*(\d+)$/i.exec(String(q || '').trim());
    if (!n && !d) return [];
    return B.lista.filter(function (c) {
      if (tipo === 'pf' && ehPJ(c)) return false;
      if (tipo === 'pj' && !ehPJ(c)) return false;
      if (m) return String(c.seq || '') === m[1];
      if (d.length >= 3 && soDig(c.doc).indexOf(d) >= 0) return true;
      var nome = norm(c.nome);
      return n.split(' ').every(function (p) { return nome.indexOf(p) >= 0; });
    }).sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome), 'pt-BR'); }).slice(0, 8);
  }

  // ---------------------------------------------------------------- da base para os formulários
  function paraDocPessoa(c) {   // Criador de Documentos (novaPessoa)
    if (ehPJ(c)) {
      var e = end0(c) || {}, r = (c.representantes || [])[0] || {};
      var o = { tipo: 'pj', razaoSocial: txt(c.nome), cnpj: fmtDoc(c.doc),
        sedeEndereco: e.logradouro ? [txt(e.logradouro) + (e.numero ? ', nº ' + e.numero : ''), txt(e.complemento), txt(e.bairro), e.cep ? 'CEP ' + e.cep : ''].filter(Boolean).join(', ') : txt(c.endereco),
        repNome: txt(r.nome), repCpf: txt(r.cpf), repNacionalidade: txt(r.nacionalidade), repProfissao: txt(r.profissao),
        // campos separados do endereço (Criador de Documentos, 10/12/2026); sem endereço estruturado, a linha inteira vai na rua
        sedeLogradouro: e.logradouro ? txt(e.logradouro) : txt(c.endereco), sedeNumero: txt(e.numero), sedeComplemento: txt(e.complemento),
        sedeBairro: txt(e.bairro), sedeCep: txt(e.cep) };
      if (txt(e.cidade)) o.sedeCidade = txt(e.cidade);   // sem cidade na base, fica a do formulário (Uberlândia)
      return o;
    }
    var ep = end0(c) || {};
    return { tipo: 'pf', nome: txt(c.nome), nacionalidade: txt(c.nacionalidade), estadoCivil: txt(c.estadoCivil), profissao: txt(c.profissao),
      cpf: fmtDoc(c.doc), endereco: enderecoTexto(c),
      logradouro: ep.logradouro ? txt(ep.logradouro) : txt(c.endereco), numero: txt(ep.numero), complemento: txt(ep.complemento), bairro: txt(ep.bairro),
      cidadeUf: [txt(ep.cidade), txt(ep.uf)].filter(Boolean).join('/'), cep: txt(ep.cep) };
  }
  function paraContratante(c) {   // Contratos (contratante / representante)
    var e = end0(c) || {};
    return { nome: txt(c.nome), nacionalidade: txt(c.nacionalidade).toUpperCase() || 'BRASILEIRA', estadoCivil: txt(c.estadoCivil), profissao: txt(c.profissao),
      rg: txt(c.rg), rgOrgao: txt(c.rgOrgao), cpf: fmtDoc(c.doc), email: txt(c.email),
      logradouro: e.logradouro ? txt(e.logradouro) : txt(c.endereco), numero: txt(e.numero), complemento: txt(e.complemento), bairro: txt(e.bairro),
      cidadeUf: [txt(e.cidade), txt(e.uf)].filter(Boolean).join('/'), cep: txt(e.cep), cel: txt(c.fone) };
  }
  function paraEmpresa(c) {   // Contratos (contratante pessoa jurídica)
    var e = end0(c) || {};
    return { razaoSocial: txt(c.nome), nomeFantasia: txt(c.nomeFantasia), cnpj: fmtDoc(c.doc), email: txt(c.email),
      sedeEnd: e.logradouro ? txt(e.logradouro) : txt(c.endereco), sedeNum: txt(e.numero), sedeCompl: txt(e.complemento), bairro: txt(e.bairro),
      cidadeUf: [txt(e.cidade), txt(e.uf)].filter(Boolean).join('/'), cep: txt(e.cep), cel: txt(c.fone),
      representantes: (c.representantes || []).map(function (r) { return Object.assign({}, r); }) };
  }

  // ---------------------------------------------------------------- dos documentos para a base
  function endEstruturado(log, num, compl, bairro, cidadeUf, cep) {
    if (!txt(log) && !txt(cep)) return null;
    var cu = String(cidadeUf || '').split('/');
    return { rotulo: 'Residencial', cep: soDig(cep), logradouro: txt(log), numero: txt(num), complemento: txt(compl), bairro: txt(bairro), cidade: txt(cu[0]), uf: txt(cu[1]).toUpperCase() };
  }
  function pf(o) {
    return { tipo: 'PF', nome: txt(o.nome), doc: soDig(o.cpf), nacionalidade: txt(o.nacionalidade), estadoCivil: txt(o.estadoCivil), profissao: txt(o.profissao),
      rg: txt(o.rg), rgOrgao: txt(o.rgOrgao), email: txt(o.email), fone: txt(o.cel || o.whatsapp || o.tel),
      enderecos: (function () { var e = endEstruturado(o.logradouro, o.numero, o.complemento, o.bairro, o.cidadeUf, o.cep); return e ? [e] : []; })(),
      endereco: o.logradouro ? '' : txt(o.endereco) };
  }
  function pjDoc(o) {   // pessoa jurídica do Criador de Documentos
    var es = o.sedeNumero || o.sedeBairro || o.sedeCep ? endEstruturado(o.sedeLogradouro, o.sedeNumero, o.sedeComplemento, o.sedeBairro, o.sedeCidade, o.sedeCep) : null;
    return { tipo: 'PJ', nome: txt(o.razaoSocial), doc: soDig(o.cnpj), enderecos: es ? [es] : [], endereco: es ? '' : [txt(o.sedeEndereco), txt(o.sedeCidade), txt(o.sedeEstado)].filter(Boolean).join(', '),
      representantes: o.repNome ? [{ nome: txt(o.repNome), cpf: txt(o.repCpf), nacionalidade: txt(o.repNacionalidade), profissao: txt(o.repProfissao), cargo: txt(o.repCargo) }] : [] };
  }
  function pessoasDeDocumento(d) {   // dados de um item do Criador de Documentos
    var out = [], pr = d.procuracao || {}, rc = d.recibo || {}, hp = d.hipossuficiencia || {}, cp = d.cartaPreposicao || {}, tr = d.termoRepasse || {};
    var docPessoa = function (o) { if (!o) return; if (o.tipo === 'pj') { out.push(pjDoc(o)); if (o.repNome && o.repCpf) out.push(pf({ nome: o.repNome, cpf: o.repCpf, nacionalidade: o.repNacionalidade, profissao: o.repProfissao })); } else out.push(pf(o)); };
    if (d.tipo === 'procuracao') (pr.outorgantes || []).forEach(docPessoa);
    if (d.tipo === 'recibo') { docPessoa(rc.pagador); docPessoa(rc.recebedor); }
    if (d.tipo === 'hipossuficiencia' && hp.tipo === 'pj') docPessoa(Object.assign({}, hp.pj, { tipo: 'pj' }));
    else if (d.tipo === 'hipossuficiencia') out.push(pf({ nome: hp.nome, cpf: hp.cpf, nacionalidade: hp.nacionalidade, estadoCivil: hp.estadoCivil, rg: hp.rg, rgOrgao: hp.rgOrgao,
      profissao: (hp.profissoes || []).map(function (x) { return typeof x === 'string' ? x : (x && (x.nome || x.profissao)) || ''; }).filter(Boolean).join(', '), endereco: hp.endereco }));
    if (d.tipo === 'carta_preposicao' && cp.razao) {
      out.push({ tipo: 'PJ', nome: txt(cp.razao), doc: soDig(cp.cnpj), enderecos: [], endereco: [txt(cp.sedeEndereco), txt(cp.sedeCidade)].filter(Boolean).join(', '),
        representantes: cp.repNome ? [{ nome: txt(cp.repNome), cpf: txt(cp.repCpf), nacionalidade: txt(cp.repNacionalidade), estadoCivil: txt(cp.repEstadoCivil), cargo: txt(cp.repCargo) }] : [] });
    }
    if (d.tipo === 'termo_repasse' && tr.clienteNome) out.push(pf({ nome: tr.clienteNome, cpf: tr.clienteCpf }));
    return out;
  }
  function pessoasDeContrato(d) {   // dados de um item da aba Contratos
    var out = [];
    if (d.tipo === 'contrato_pf') (d.contratantes || []).forEach(function (c) { out.push(pf(c)); });
    if (d.tipo === 'contrato_pj' && d.pj) {
      var p = d.pj, e = endEstruturado(p.sedeEnd, p.sedeNum, p.sedeCompl, p.bairro, p.cidadeUf, p.cep);
      out.push({ tipo: 'PJ', nome: txt(p.razaoSocial), nomeFantasia: txt(p.nomeFantasia), doc: soDig(p.cnpj), email: txt(p.email), fone: txt(p.cel || p.whatsapp || p.tel),
        enderecos: e ? [e] : [], endereco: '',
        representantes: (p.representantes || []).map(function (r) { return { nome: txt(r.nome), cpf: txt(r.cpf), nacionalidade: txt(r.nacionalidade), estadoCivil: txt(r.estadoCivil), profissao: txt(r.profissao), cargo: txt(r.cargo) }; }) });
      (p.representantes || []).forEach(function (r) { out.push(pf(r)); });
    }
    if (d.tipo === 'proposta_pf_pj' && d.proposta && d.proposta.nome) {
      var pp = d.proposta;
      out.push(pp.subtipo === 'pf' ? pf({ nome: pp.nome, cpf: pp.cpf, profissao: pp.profissao }) : { tipo: 'PJ', nome: txt(pp.nome), doc: soDig(pp.cnpj), enderecos: [], endereco: txt(pp.cidadeUf), representantes: [] });
    }
    return out;
  }

  // ---------------------------------------------------------------- guardar (cria ou completa; nunca apaga nem sobrescreve)
  var CAMPOS = ['nome', 'nomeFantasia', 'nacionalidade', 'estadoCivil', 'profissao', 'rg', 'rgOrgao', 'email', 'fone', 'endereco'];
  // 01/01/2027: se a lista ainda não chegou, espera a leitura antes de gravar (sem ela, o mesmo CPF/CNPJ entraria duas vezes)
  function guardar(pessoas) {
    if (!B.db || !B.uid) return Promise.resolve({ novos: 0, completados: 0 });
    if (B.pronta) return guardarJa(pessoas);
    return B.db.collection(COL).get().then(function (snap) {
      if (!B.pronta) { B.lista = snap.docs.map(function (d) { return Object.assign({ id: d.id }, d.data()); }); B.pronta = true; }
      return guardarJa(pessoas);
    }).catch(function (e) { console.warn('base de pessoas:', e && e.message); return { novos: 0, completados: 0, erro: e && e.message }; });
  }
  function guardarJa(pessoas) {
    var vistos = {}, ops = [], novos = 0, completados = 0, criados = [];
    (pessoas || []).forEach(function (p) {
      var doc = soDig(p.doc);
      if (!txt(p.nome) || !(doc.length === 11 || doc.length === 14) || vistos[doc]) return;
      vistos[doc] = 1;
      var tipo = doc.length === 14 ? 'PJ' : 'PF';
      var ja = B.lista.filter(function (c) { return soDig(c.doc) === doc; })[0];
      if (ja) {
        var patch = {};
        CAMPOS.forEach(function (k) { if (!txt(ja[k]) && txt(p[k])) patch[k] = txt(p[k]); });
        if (!(ja.enderecos || []).length && (p.enderecos || []).length) { patch.enderecos = p.enderecos; if (ja.endereco && !patch.endereco) patch.endereco = ''; }
        if (tipo === 'PJ' && !(ja.representantes || []).length && (p.representantes || []).length) patch.representantes = p.representantes;
        if (Object.keys(patch).length) {
          patch.atualizadoPor = B.uid; patch.atualizadoEm = new Date().toISOString();
          ops.push({ ref: B.db.collection(COL).doc(ja.id), dados: patch, merge: true }); completados++;
          Object.assign(ja, patch);
        }
        return;
      }
      var id = 'c_' + B.db.collection(COL).doc().id;
      var novo = { tipo: tipo, perfil: 'cliente', nome: txt(p.nome), doc: doc, fone: txt(p.fone), email: txt(p.email), enderecos: p.enderecos || [], endereco: txt(p.endereco),
        nascimento: '', profissao: tipo === 'PF' ? txt(p.profissao) : '', estadoCivil: tipo === 'PF' ? txt(p.estadoCivil) : '', nacionalidade: tipo === 'PF' ? txt(p.nacionalidade) : '',
        rg: tipo === 'PF' ? txt(p.rg) : '', rgOrgao: tipo === 'PF' ? txt(p.rgOrgao) : '', pai: '', mae: '',
        banco: { banco: '', tipoConta: '', agencia: '', conta: '', pix: '' }, obs: '', criadoPor: B.uid, criadoEm: new Date().toISOString(), origem: B.origem };
      if (tipo === 'PJ') { novo.representantes = p.representantes || []; if (p.nomeFantasia) novo.nomeFantasia = txt(p.nomeFantasia); }
      ops.push({ ref: B.db.collection(COL).doc(id), dados: novo, merge: false }); novos++;
      var obj = Object.assign({ id: id }, novo); B.lista.push(obj); criados.push(obj);
    });
    if (!ops.length) return Promise.resolve({ novos: 0, completados: 0 });
    var lotes = [];
    for (var i = 0; i < ops.length; i += 400) {
      var b = B.db.batch();
      ops.slice(i, i + 400).forEach(function (o) { if (o.merge) b.set(o.ref, o.dados, { merge: true }); else b.set(o.ref, o.dados); });
      lotes.push(b.commit());
    }
    return Promise.all(lotes).then(function () { return { novos: novos, completados: completados }; })
      .catch(function (e) {
        // falhou: tira da lista local quem não chegou a ser gravado, para tentar de novo no próximo envio
        B.lista = B.lista.filter(function (c) { return criados.indexOf(c) < 0; });
        console.warn('base de pessoas:', e && e.message); return { novos: 0, completados: 0, erro: e && e.message }; });
  }

  // ---------------------------------------------------------------- campo "Buscar na base"
  var CSS = '.bp-busca{position:relative;margin:0 0 10px}.bp-busca input{width:100%;box-sizing:border-box}'
    + '.bp-lista{position:absolute;left:0;right:0;top:100%;z-index:50;background:var(--panel,#fff);border:1px solid var(--line-strong,#ccc);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.25);max-height:280px;overflow:auto}'
    + '.bp-item{display:block;width:100%;text-align:left;padding:8px 10px;border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;font-size:.82rem}'
    + '.bp-item:hover,.bp-item.on{background:var(--panel-2,rgba(0,0,0,.06))}.bp-item small{display:block;opacity:.7;font-size:.72rem}.bp-vazio{padding:8px 10px;font-size:.78rem;opacity:.75}';
  function campoBusca(caixa, cfg) {
    if (!caixa) return;
    if (!document.getElementById('bp-css')) { var st = document.createElement('style'); st.id = 'bp-css'; st.textContent = CSS; document.head.appendChild(st); }
    caixa.classList.add('bp-busca');
    caixa.innerHTML = '<input type="text" autocomplete="off" placeholder="🔎 Buscar na base de clientes e contatos (nome, CPF/CNPJ ou Cli-nº)"><div class="bp-lista" style="display:none"></div>';
    var inp = caixa.firstChild, ls = caixa.lastChild, itens = [], at = -1;
    function pintar() {
      var q = inp.value;
      if (!q.trim()) { ls.style.display = 'none'; return; }
      if (B.erro) { ls.innerHTML = '<div class="bp-vazio">' + esc(B.erro) + '</div>'; ls.style.display = ''; return; }
      if (!B.pronta) { ls.innerHTML = '<div class="bp-vazio">Carregando a base…</div>'; ls.style.display = ''; return; }
      itens = buscar(q, cfg.tipo); at = -1;
      ls.innerHTML = itens.length ? itens.map(function (c, i) {
        return '<button type="button" class="bp-item" data-i="' + i + '">' + esc(c.nome) + '<small>' + [esc(fmtDoc(c.doc)), esc(codCli(c)), c.perfil === 'contato' ? 'contato' : ''].filter(Boolean).join(' · ') + '</small></button>';
      }).join('') : '<div class="bp-vazio">Ninguém encontrado na base. Preencha os campos: ao gerar, a pessoa entra na base.</div>';
      ls.style.display = '';
    }
    function escolher(i) { var c = itens[i]; if (!c) return; inp.value = ''; ls.style.display = 'none'; cfg.aoEscolher(c); }
    inp.addEventListener('input', pintar);
    inp.addEventListener('focus', pintar);
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = Math.max(0, Math.min(itens.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))); Array.prototype.forEach.call(ls.querySelectorAll('.bp-item'), function (b, j) { b.classList.toggle('on', j === at); }); }
      else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); escolher(at); }
      else if (e.key === 'Escape') ls.style.display = 'none';
    });
    ls.addEventListener('mousedown', function (e) { var b = e.target.closest('.bp-item'); if (b) { e.preventDefault(); escolher(+b.getAttribute('data-i')); } });
    inp.addEventListener('blur', function () { setTimeout(function () { ls.style.display = 'none'; }, 150); });
    B.ouvintes.push(function () { if (document.activeElement === inp) pintar(); });
  }

  window.BasePessoas = { iniciar: iniciar, buscar: buscar, campoBusca: campoBusca, guardar: guardar,
    paraDocPessoa: paraDocPessoa, paraContratante: paraContratante, paraEmpresa: paraEmpresa,
    pessoasDeDocumento: pessoasDeDocumento, pessoasDeContrato: pessoasDeContrato, fmtDoc: fmtDoc, _estado: B };
})();
