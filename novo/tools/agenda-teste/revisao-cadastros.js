/* Agenda (teste) — atualizar cadastros de pessoas pela revisão dos documentos, 11/12/2026.
 *
 * Lê o pacote .json gerado a partir da planilha Cadastros_para_revisao (e, depois, as respostas da conferência
 * dos documentos pessoais) e compara com TODAS as pessoas da Agenda (clientes e contatos). Devolve um plano:
 *  - preencher:   campo vazio no portal + dado de documento da mesma pessoa (mesmo CPF/CNPJ ou código do Astrea)
 *                 que passou nos filtros de leitura → entra com o "Gravar";
 *  - confirmados: dado conferido no documento pessoal (respostas) → entra mesmo que o campo já tenha valor
 *                 (o valor antigo fica guardado no histórico do cadastro);
 *  - duvidas:     vários valores, identidade só pelo nome, leitura duvidosa ou valor diferente do cadastro → não grava;
 *                 sai na lista "Baixar dúvidas" para a conferência nos documentos;
 *  - iguais:      o portal já tem o mesmo valor.
 * Nada é apagado. Funções puras: RevisaoCadastros.preparar(pacote, clientes, ctx) e RevisaoCadastros.aplicar(plano, itens, clientes, ctx).
 */
(function(raiz){
  'use strict';
  var ROT = {nome:'Nome', doc:'CPF/CNPJ', fone:'Telefone', email:'E-mail', endereco:'Endereço', nascimento:'Nascimento', estadoCivil:'Estado civil',
    nacionalidade:'Nacionalidade', profissao:'Profissão', rg:'RG', ie:'Inscrição estadual', mae:'Nome da mãe', pai:'Nome do pai', naturalidade:'Naturalidade',
    cnh:'CNH', ctps:'CTPS', pis:'PIS', im:'Inscrição municipal', atividade:'Atividade econômica', site:'Site', perfil:'Tipo do cadastro'};
  var SO_PF = {nascimento:1, estadoCivil:1, nacionalidade:1, profissao:1, rg:1, mae:1, pai:1, naturalidade:1, cnh:1, ctps:1, pis:1};
  var SO_PJ = {ie:1, im:1, atividade:1};

  function tx(v){ return v == null ? '' : String(v).trim(); }

  function preparar(pac, clientes, ctx){
    if (!pac || pac.formato !== 'fb-cadastros-revisao') throw new Error('este arquivo não é o pacote de revisão de cadastros');
    var norm = ctx.norm, soDig = ctx.soDig, fmtEnd = ctx.fmtEnd;
    function chave(t){ return norm(t).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim(); }
    function atual(c, campo){
      if (campo === 'endereco') return (c.enderecos || []).length ? fmtEnd(c.enderecos[0]) : tx(c.endereco);
      if (campo === 'perfil') return c.perfil || (c.astreaTipo === 'Contato' ? 'contato' : 'cliente');
      return tx(c[campo]);
    }
    function igual(campo, a, b){
      if (!a || !b) return false;
      if (campo === 'fone' || campo === 'doc' || campo === 'cnh' || campo === 'pis' || campo === 'ctps') return soDig(a) === soDig(b);
      if (campo === 'rg' || campo === 'ie' || campo === 'im') return soDig(a) === soDig(b) && soDig(a).length > 0;
      if (campo === 'endereco'){ var x = chave(a), y = chave(b); return x === y || (x.length > 12 && y.indexOf(x) === 0) || (y.length > 12 && x.indexOf(y) === 0); }
      if (campo === 'estadoCivil' || campo === 'nacionalidade'){ return chave(a).slice(0, 6) === chave(b).slice(0, 6); }
      return chave(a) === chave(b);
    }
    function serve(c, campo){ var pj = c.tipo === 'PJ'; return !((SO_PF[campo] && pj) || (SO_PJ[campo] && !pj)); }

    var porAst = {}, porDoc = {}, porNome = {};
    clientes.forEach(function(c){
      if (c.astreaId) porAst[c.astreaId] = c;
      var d = soDig(c.doc); if (d.length === 11 || d.length === 14) (porDoc[d] = porDoc[d] || []).push(c);
      var k = chave(c.nome); if (k) (porNome[k] = porNome[k] || []).push(c);
    });
    // cadastros juntados (Arquivos › Juntar repetidos): o que ficou responde também pelos códigos do Astrea e ids antigos
    var porIdAnt = {};
    clientes.forEach(function(c){
      (c.astreaIds || []).forEach(function(a){ if (a && !porAst[a]) porAst[a] = c; });
      (c.idsAntigos || []).forEach(function(v){ if (v) porIdAnt[v] = c; });
    });
    function unico(l){ return l && l.length === 1 ? l[0] : null; }
    var P = {preencher:[], confirmados:[], duvidas:[], iguais:0, semCadastro:0, naoConfirmados:0, pessoas:{}, vistos:{}};
    function item(grupo, c, campo, o){
      var it = Object.assign({cid:c.id, nome:c.nome, perfil:c.perfil || (c.astreaTipo === 'Contato' ? 'contato' : 'cliente'), tipo:c.tipo || 'PF', doc:tx(c.doc),
        astreaId:tx(c.astreaId), campo:campo, rotulo:ROT[campo] || campo, atual:atual(c, campo)}, o);
      P[grupo].push(it); P.pessoas[c.id] = 1; return it;
    }
    function marca(c, campo){ var k = c.id + '|' + campo; if (P.vistos[k]) return false; P.vistos[k] = 1; return true; }

    // 1) respostas da conferência nos documentos pessoais (valem mais que tudo)
    (pac.respostas || []).forEach(function(r){
      var c = (r.cid && (clientes.filter(function(x){ return x.id === r.cid; })[0] || porIdAnt[r.cid])) || porAst[r.astreaId] || unico(porDoc[soDig(r.doc)]);
      if (!c || !ROT[r.campo]) { P.semCadastro++; return; }
      if (r.decisao !== 'confirmado' || !tx(r.valor) || (r.campo === 'perfil' && ['cliente', 'contato'].indexOf(r.valor) < 0)) { P.naoConfirmados++; return; }
      if (!marca(c, r.campo)) return;
      if (igual(r.campo, atual(c, r.campo), r.valor)) { P.iguais++; return; }
      item('confirmados', c, r.campo, {valor:tx(r.valor), fonte:tx(r.documento), pagina:tx(r.pagina), data:tx(r.dataDoc), origem:'documento', nota:tx(r.nota)});
    });

    // 2) propostas da planilha (pessoas que vieram do Astrea)
    var base = pac.base || {};
    (pac.propostas || []).forEach(function(p){
      var b = base[p.astreaId] || {};
      var c = porAst[p.astreaId] || unico(porDoc[soDig(b.doc)]);
      if (!c){ P.semCadastro++; return; }
      if (!serve(c, p.campo)) return;
      var a = atual(c, p.campo), vals = (p.valores || []).filter(Boolean);
      if (!vals.length) return;
      if (vals.some(function(v){ return igual(p.campo, a, v); })){ if (marca(c, p.campo)) P.iguais++; return; }
      if (P.vistos[c.id + '|' + p.campo]) return;
      var o = {valores:vals, fonte:p.fonte, pagina:p.pagina, data:p.data, origem:'planilha', idProposta:p.id};
      if (!a && p.auto){ marca(c, p.campo); item('preencher', c, p.campo, Object.assign(o, {valor:vals[0]})); return; }
      marca(c, p.campo);
      item('duvidas', c, p.campo, Object.assign(o, {motivo:a ? 'diferente do cadastro' : vals.length > 1 ? 'vários valores encontrados' : p.vinculo === 'nome' ? 'pessoa reconhecida só pelo nome' : 'leitura a conferir'}));
    });

    // 3) candidatos tirados dos documentos (servem para quem não veio do Astrea ou não tinha proposta)
    var porDocNovo = {};
    (pac.novos || []).forEach(function(n){ if (n.doc) (porDocNovo[n.doc] = porDocNovo[n.doc] || []).push(n); });
    clientes.forEach(function(c){
      var d = soDig(c.doc), lista = (d && porDocNovo[d]) || [];
      if (!lista.length) return;
      var junta = {};
      lista.forEach(function(n){ Object.keys(n.campos || {}).forEach(function(campo){
        var v = n.campos[campo], j = junta[campo] = junta[campo] || {vals:[], auto:true, fonte:n.fonte, pagina:n.pagina};
        if (!j.vals.some(function(x){ return igual(campo, x, v) || x === v; })) j.vals.push(v);
        if ((n.auto || []).indexOf(campo) < 0) j.auto = false; }); });
      Object.keys(junta).forEach(function(campo){
        if (!ROT[campo] || !serve(c, campo) || P.vistos[c.id + '|' + campo]) return;
        var j = junta[campo], a = atual(c, campo);
        if (a){ return; }   // de candidato só preenche o que está vazio; diferença não vira dúvida (documento pode ser antigo)
        marca(c, campo);
        var o = {valores:j.vals, fonte:j.fonte, pagina:j.pagina, data:'', origem:'documentos (mesmo CPF/CNPJ)'};
        if (j.auto && j.vals.length === 1) item('preencher', c, campo, Object.assign(o, {valor:j.vals[0]}));
        else item('duvidas', c, campo, Object.assign(o, {motivo:j.vals.length > 1 ? 'vários valores encontrados' : 'leitura a conferir'}));
      });
    });
    P.nPessoas = Object.keys(P.pessoas).length;
    return P;
  }

  // aplica os itens escolhidos nos objetos dos clientes (a tela grava depois com salvar()); devolve os clientes alterados
  function aplicar(itens, clientes, ctx){
    var porId = {}, mud = {};
    clientes.forEach(function(c){ porId[c.id] = c; });
    itens.forEach(function(it){
      var c = porId[it.cid]; if (!c) return;
      var v = it.valor, antes = it.atual || '';
      if (it.campo === 'fone') v = ctx.mascFone(v);
      if (it.campo === 'doc') v = ctx.soDig(v);
      if (it.campo === 'endereco'){
        if ((c.enderecos || []).length){ c.enderecos = [{rotulo:'Atualizado (documento)', logradouro:v, numero:'', complemento:'', bairro:'', cidade:'', uf:'', cep:''}].concat(c.enderecos); }
        else c.endereco = v;
      } else c[it.campo] = v;
      var h = (c.atualizacoes || []).slice(-60);
      h.push({campo:it.campo, antes:antes, depois:v, origem:it.origem, fonte:(it.fonte || '').slice(0, 300), pagina:it.pagina || '', em:ctx.agora, por:ctx.eu});
      c.atualizacoes = h; mud[c.id] = c;
    });
    return Object.keys(mud).map(function(k){ return mud[k]; });
  }

  raiz.RevisaoCadastros = {preparar:preparar, aplicar:aplicar, ROT:ROT};
})(typeof window !== 'undefined' ? window : globalThis);
