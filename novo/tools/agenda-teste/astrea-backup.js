/* Agenda (teste) — importação do BACKUP do Astrea (.zip com as planilhas .csv), 03/12/2026.
 *
 * Lê o .zip aqui no navegador (sem enviar a lugar nenhum), cruza com o que já está na Agenda e devolve um PLANO:
 * o que é novo (entra) e o que já existe (só ganha os campos que faltam). Nada é sobrescrito nem apagado.
 *
 * Como evita duplicar:
 *  - processos/casos: mesmo id das importações por planilha (astk_ + hash do nº CNJ ou do título), ou mesmo nº CNJ,
 *    ou mesmo título;
 *  - clientes/contatos: mesmo código do Astrea (astc_), mesmo CPF/CNPJ ou mesmo nome (quando só há um);
 *  - atividades: mesmo tipo + data + título + processo de uma atividade que já está na Agenda;
 *  - comentários: mesmo código ou mesmo texto na atividade;
 *  - publicações, andamentos e textos: um documento por código do Astrea (importar de novo não repete).
 *
 * Funções puras (sem tela): AstreaBackup.lerZip(arrayBuffer) → {arquivo: linhas}; AstreaBackup.preparar(tabelas, ctx) → plano;
 * AstreaBackup.montar(plano, ctx, mapaUsuarios, etqId) → documentos para gravar.
 */
(function(raiz){
  'use strict';

  // ---------------- .zip (só "stored" e "deflate", que é o que o Astrea gera) ----------------
  function u16(b, i){ return b[i] | (b[i + 1] << 8); }
  function u32(b, i){ return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }
  function inflar(dados){
    var ds = new DecompressionStream('deflate-raw');
    var s = new Blob([dados]).stream().pipeThrough(ds);
    return new Response(s).arrayBuffer().then(function(ab){ return new Uint8Array(ab); });
  }
  function lerZip(buf){
    var b = new Uint8Array(buf), fim = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 70000); i--) if (u32(b, i) === 0x06054b50){ fim = i; break; }
    if (fim < 0) return Promise.reject(new Error('o arquivo não é um .zip válido'));
    var n = u16(b, fim + 10), pos = u32(b, fim + 16), itens = [];
    for (var k = 0; k < n; k++){
      if (u32(b, pos) !== 0x02014b50) return Promise.reject(new Error('.zip corrompido'));
      var metodo = u16(b, pos + 10), comp = u32(b, pos + 20), lnome = u16(b, pos + 28), lext = u16(b, pos + 30), lcom = u16(b, pos + 32), loc = u32(b, pos + 42);
      var nome = new TextDecoder('utf-8').decode(b.subarray(pos + 46, pos + 46 + lnome));
      var ini = loc + 30 + u16(b, loc + 26) + u16(b, loc + 28);
      itens.push({nome:nome, metodo:metodo, dados:b.subarray(ini, ini + comp)});
      pos += 46 + lnome + lext + lcom;
    }
    var td = new TextDecoder('utf-8'), out = {};
    return itens.reduce(function(p, it){ return p.then(function(){
      if (!/\.csv$/i.test(it.nome)) return;
      var pr = it.metodo === 0 ? Promise.resolve(it.dados) : it.metodo === 8 ? inflar(it.dados) : Promise.reject(new Error('compressão não suportada em ' + it.nome));
      return pr.then(function(d){ out[it.nome.replace(/^.*\//, '').replace(/\.csv$/i, '')] = lerCsv(td.decode(d)); });
    }); }, Promise.resolve()).then(function(){ return out; });
  }

  // ---------------- .csv (aspas, vírgulas e quebras de linha dentro do campo) ----------------
  function lerCsv(t){
    if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1);
    var linhas = [], campo = '', linha = [], q = false, i = 0, n = t.length;
    while (i < n){
      var c = t[i];
      if (q){ if (c === '"'){ if (t[i + 1] === '"'){ campo += '"'; i += 2; continue; } q = false; i++; continue; } campo += c; i++; continue; }
      if (c === '"'){ q = true; i++; continue; }
      if (c === ','){ linha.push(campo); campo = ''; i++; continue; }
      if (c === '\r'){ i++; continue; }
      if (c === '\n'){ linha.push(campo); linhas.push(linha); linha = []; campo = ''; i++; continue; }
      campo += c; i++;
    }
    if (campo !== '' || linha.length){ linha.push(campo); linhas.push(linha); }
    var cab = linhas.shift() || [];
    return linhas.filter(function(l){ return l.length > 1 || l[0]; }).map(function(l){ var o = {}; cab.forEach(function(h, j){ o[h] = l[j] == null ? '' : l[j]; }); return o; });
  }

  // ---------------- utilidades ----------------
  function tx(v){ v = String(v == null ? '' : v).trim(); return v === '\\N' || v === 'null' ? '' : v; }
  function dataIso(v){   // 'dd/mm/aaaa[ hh:mm]' ou 'aaaa-mm-dd' → {d:'aaaa-mm-dd', h:'hh:mm'|''}
    v = tx(v); var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(v);
    if (m) return {d:m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2), h:m[4] ? ('0' + m[4]).slice(-2) + ':' + m[5] : ''};
    m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/.exec(v);
    return m ? {d:m[1] + '-' + m[2] + '-' + m[3], h:m[4] ? m[4] + ':' + m[5] : ''} : null;
  }
  function momento(v, hp){ var x = dataIso(v); return x ? x.d + 'T' + (x.h || hp || '12:00') + ':00-03:00' : ''; }
  function codigos(v){ return tx(v).split(/[,;\s]+/).filter(function(c){ return /^\d{6,}$/.test(c); }); }
  function semHtml(t){
    return tx(t).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  function corta(t, n){ t = String(t || ''); return t.length > n ? t.slice(0, n - 1) + '…' : t; }
  function porCodigo(L){ var m = {}; (L || []).forEach(function(r){ m[tx(r['Código'])] = r; }); return m; }
  function mais(d, dias){ var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + dias); return x.toISOString().slice(0, 10); }

  // ---------------- plano ----------------
  // ctx: {norm, soDig, hashAst, tribunalCnj, existente:{casos, clientes, atividades, publicacoes}, pubAstreaIds:{id:1}, agora}
  function preparar(T, ctx){
    var norm = ctx.norm, soDig = ctx.soDig, hashAst = ctx.hashAst, X = ctx.existente;
    function chaveTit(t){ return norm(t).replace(/\s+/g, ' ').trim(); }
    var P = {usuarios:{}, etiquetas:{}, casos:[], casosEnriq:[], clientes:[], clientesEnriq:[], atividades:[], atividadesEnriq:[],
             comentarios:0, andamentos:[], pubs:[], pubsNovas:[], docs:0, cont:{}};
    var U = porCodigo(T['Usuário']), E = porCodigo(T['Etiquetas']), PR = porCodigo(T['Processos']), CT = porCodigo(T['Contatos']);
    var VA = porCodigo(T['Varas']), TR = porCodigo(T['Juizados']);
    // usuários do Astrea (para ligar a pessoas do portal na tela)
    function usu(c){ c = tx(c); if (!c || !U[c]) return ''; if (!P.usuarios[c]){ var u = U[c]; P.usuarios[c] = {codigo:c, nome:u ? tx(u['Apelido']) || tx(u['Login']) : 'Usuário ' + c.slice(-4), login:u ? tx(u['Login']) : '', ativo:u ? /ativo/i.test(u['Status']) && !/inativo/i.test(u['Status']) : false, n:0}; } P.usuarios[c].n++; return c; }
    function etqs(v){ return codigos(v).map(function(c){ var e = E[c]; var nm = e ? tx(e['Texto']) : ''; if (nm){ P.etiquetas[nm] = P.etiquetas[nm] || {nome:nm, cor:tx(e['Cor'])}; } return nm; }).filter(Boolean); }

    // ---- contatos → clientes ----
    var exCli = {porId:{}, porDoc:{}, porNome:{}};
    // v391: cadastro juntado (Arquivos › Juntar repetidos) guarda os ids que absorveu: o código antigo do Astrea cai nele
    X.clientes.forEach(function(c){ (c.idsAntigos || []).forEach(function(v){ exCli.porId[v] = c; }); });
    X.clientes.forEach(function(c){ exCli.porId[c.id] = c; if (c.doc) exCli.porDoc[soDig(c.doc)] = c; var k = chaveTit(c.nome); (exCli.porNome[k] = exCli.porNome[k] || []).push(c); });
    var cliDe = {};   // código do contato → id do cliente na Agenda
    (T['Contatos'] || []).forEach(function(r){
      if (/usu/i.test(r['Classificação'])) return;
      var cod = tx(r['Código']), nome = tx(r['Nome']); if (!cod || !nome) return;
      var pj = /jur/i.test(r['Tipo do contato']), doc = soDig(r['CPF']); if (doc.length !== (pj ? 14 : 11)) doc = doc.length === 11 || doc.length === 14 ? doc : '';
      var id = 'astc_' + cod, porNome = exCli.porNome[chaveTit(nome)] || [];
      var ja = exCli.porId[id] || (doc && exCli.porDoc[doc]) || (porNome.length === 1 ? porNome[0] : null);
      var end = [tx(r['Ruas']), tx(r['Números']), tx(r['Complementos']), tx(r['Bairros']), [tx(r['Cidades']), tx(r['Estados'])].filter(Boolean).join('/'), tx(r['CEP']) ? 'CEP ' + tx(r['CEP']) : '']
        .filter(Boolean).join(', ');
      var dia = +tx(r['Dia de nascimento']), mes = +tx(r['Mês de nascimento']), ano = +tx(r['Ano de nascimento']);
      var nasc = dia && mes && ano > 1900 ? ano + '-' + ('0' + mes).slice(-2) + '-' + ('0' + dia).slice(-2) : '';
      var fone = tx(r['Número dos telefones']).split(/[;,]/)[0].trim(), email = tx(r['Endereços de email']).split(/[;,]/)[0].trim();
      var d = {tipo:pj ? 'PJ' : 'PF', nome:nome, doc:doc, fone:fone, email:email, endereco:end, nascimento:pj ? '' : nasc, profissao:pj ? '' : tx(r['Ocupação']),
        estadoCivil:pj ? '' : tx(r['Estado civil']), nacionalidade:pj ? '' : tx(r['Nacionalidade']), rg:pj ? '' : tx(r['RG']), obs:corta(tx(r['Comentário']), 2000),
        astreaTipo:/cliente/i.test(r['Classificação']) ? 'Cliente' : 'Contato', astrea:true, astreaId:cod};
      if (ja){
        cliDe[cod] = ja.id; var m = {};
        ['doc', 'fone', 'email', 'endereco', 'nascimento', 'profissao', 'estadoCivil', 'nacionalidade', 'rg'].forEach(function(f){ if (d[f] && !tx(ja[f])) m[f] = d[f]; });
        if (!ja.astreaId) m.astreaId = cod;
        if (Object.keys(m).length) P.clientesEnriq.push({id:ja.id, nome:ja.nome, mud:m});
      } else { cliDe[cod] = id; exCli.porId[id] = d; if (doc) exCli.porDoc[doc] = Object.assign({id:id}, d); P.clientes.push({id:id, dados:d, criado:momento(r['Data de criação'])}); }
    });
    function nomeContato(c){ var r = CT[c]; return r ? tx(r['Nome']) : ''; }

    // ---- processos → casos ----
    var exCaso = {porId:{}, porNum:{}, porTit:{}};
    X.casos.forEach(function(k){ (k.idsAntigos || []).forEach(function(v){ exCaso.porId[v] = k; }); });
    X.casos.forEach(function(k){ exCaso.porId[k.id] = k; var n = soDig(k.numero); if (n) exCaso.porNum[n] = k; if (!n){ var t = chaveTit(k.titulo); (exCaso.porTit[t] = exCaso.porTit[t] || []).push(k); } });
    var casoDe = {};   // código do processo → id do caso na Agenda
    var docsPorCaso = {};
    (T['Documentos'] || []).forEach(function(r){ var pc = tx(r['Código do processo']); if (!pc) return;
      (docsPorCaso[pc] = docsPorCaso[pc] || []).push({id:tx(r['Código']), desc:corta(semHtml(r['Descrição']), 300), arquivo:corta(tx(r['Anexos']), 300), link:tx(r['Link do documento']),
        em:momento(r['Data de criação']), por:usu(r['Quem criou']), origem:tx(r['Origem'])}); });
    (T['Processos'] || []).forEach(function(r){
      var cod = tx(r['Código']); if (!cod) return;
      var num = soDig(r['Número do processo']), tit = tx(r['Titulo']);
      var kch = num.length === 20 ? num : tit ? 't:' + norm(tit) : ''; if (!kch) return;
      var id = 'astk_' + hashAst(kch), porTit = exCaso.porTit[chaveTit(tit)] || [];
      var ja = exCaso.porId[id] || (num.length === 20 && exCaso.porNum[num]) || (num.length !== 20 && porTit.length === 1 ? porTit[0] : null);
      var clientes = codigos(r['Clientes']).map(function(c){ return cliDe[c]; }).filter(Boolean).slice(0, 6);
      var codCli = codigos(r['Clientes']), partes = codigos(r['Contatos das partes']).filter(function(c){ return codCli.indexOf(c) < 0; }).map(nomeContato).filter(Boolean);
      var vara = VA[tx(r['Nome da Vara'])] ? tx(VA[tx(r['Nome da Vara'])]['Nome']) : tx(r['Nome da Vara']);
      var orgao = [tx(r['Número da Vara']) ? tx(r['Número da Vara']) + 'ª' : '', vara].filter(Boolean).join(' ');
      var dist = dataIso(r['Data de distribuição']), enc = dataIso(r['Data de encerramento']);
      var docs = (docsPorCaso[cod] || []).slice(0, 400);
      var d = {tipo:num.length === 20 || /processo|recurso/i.test(r['Tipo']) ? 'processo' : 'caso', titulo:tit || 'Processo ' + num, clientes:clientes,
        contraria:corta(partes.join(', '), 400), numero:num.length === 20 ? num : '', tribunal:num.length === 20 ? ctx.tribunalCnj(num) : '', orgao:corta(orgao, 200),
        area:'', fase:'', status:/inativ/i.test(r['Status']) || enc ? 'arquivado' : 'ativo', valor:tx(r['Valor']) && +tx(r['Valor']) ? tx(r['Valor']) : '',
        responsavel:usu(r['Responsável']), obs:corta([tx(r['Descrição']), tx(r['Observação'])].filter(Boolean).join('\n'), 3000), etiquetas:etqs(r['Etiquetas']),
        distribuicao:dist ? dist.d : '', encerramento:enc ? enc.d : '', pasta:tx(r['Pasta']), url:tx(r['Url do Processo']), instancia:tx(r['Instância']),
        numOutro:num && num.length !== 20 ? tx(r['Número do processo']) : '', docsAstrea:docs, astrea:true, astreaId:cod};
      P.docs += docs.length;
      if (ja){
        casoDe[cod] = ja.id; var m = {};
        ['numero', 'orgao', 'valor', 'contraria', 'distribuicao', 'encerramento', 'pasta', 'url', 'instancia'].forEach(function(f){ if (d[f] && !tx(ja[f])) m[f] = d[f]; });
        if (d.numero && !tx(ja.tribunal)) m.tribunal = d.tribunal;
        if (!(ja.clientes || []).length && clientes.length) m.clientes = clientes;
        if (!ja.astreaId) m.astreaId = cod;
        var tem = {}; (ja.docsAstrea || []).forEach(function(x){ tem[x.id] = 1; });
        var novosDocs = docs.filter(function(x){ return !tem[x.id]; }); if (novosDocs.length) m.docsAstrea = (ja.docsAstrea || []).concat(novosDocs);
        if (Object.keys(m).length) P.casosEnriq.push({id:ja.id, titulo:ja.titulo, mud:m});
      } else { casoDe[cod] = id; exCaso.porId[id] = Object.assign({id:id}, d); if (d.numero) exCaso.porNum[d.numero] = exCaso.porId[id]; P.casos.push({id:id, dados:d, criado:momento(r['Data de criação'])}); }
    });

    // ---- atividades: prazos, tarefas, audiências e eventos ----
    // 1º mesma chave (tipo + data + título + processo); 2º mesmo tipo + data + processo e título parecido (25 primeiras
    // letras); 3º mesmo tipo + processo + data de criação (tarefas). Cada atividade da Agenda só casa com uma do backup.
    var exAt = {porId:{}, porChave:{}, porParecida:{}, porCriacao:{}}, usada = {};
    function chaveAt(tipo, data, tit, casoId){ return tipo + '|' + (data || '') + '|' + chaveTit(tit) + '|' + (casoId || ''); }
    function chaveParecida(tipo, data, tit, casoId){ return tipo + '|' + (data || '') + '|' + (casoId || '') + '|' + chaveTit(tit).replace(/[^a-z0-9]/g, '').slice(0, 25); }
    function chaveCriacao(tipo, criado, casoId){ return criado ? tipo + '|' + String(criado).slice(0, 16) + '|' + (casoId || '') : ''; }
    function poe(m, k, a){ if (k) (m[k] = m[k] || []).push(a); }
    X.atividades.forEach(function(a){ exAt.porId[a.id] = a; poe(exAt.porChave, chaveAt(a.tipo, a.data, a.titulo, a.casoId), a);
      poe(exAt.porParecida, chaveParecida(a.tipo, a.data, a.titulo, a.casoId), a); poe(exAt.porCriacao, chaveCriacao(a.tipo, a.criadoEm, a.casoId), a); });
    function livre(l){ l = l || []; for (var i = 0; i < l.length; i++) if (!usada[l[i].id]) return l[i]; return null; }
    var atDe = {};   // código do Astrea → id da atividade na Agenda (nova ou que já existia)
    var cmPorAt = {};   // id da atividade → comentários a incluir
    var substituir = {};   // id da atividade → ids de comentários antigos que dão lugar aos novos (o comentário "tudo junto" de antes)
    function addCm(atId, c){ (cmPorAt[atId] = cmPorAt[atId] || []).push(c); }
    var pend = [];
    function atividade(tipo, r, d, extra){
      var cod = tx(r['Código']); if (!cod) return;
      d.casoId = casoDe[tx(r['Processo'])] || '';
      P.cont[tipo] = (P.cont[tipo] || 0) + 1;
      pend.push({tipo:tipo, cod:cod, d:d, extra:extra, ja:exAt.porId['astb_' + cod] || null});
    }
    // casa em etapas (todas as exatas primeiro), para uma parecida não tomar o par exato de outra
    function casar(){
      pend.forEach(function(x){ if (x.ja) usada[x.ja.id || ('astb_' + x.cod)] = 1; });
      [function(x){ return exAt.porChave[chaveAt(x.tipo, x.d.data, x.d.titulo, x.d.casoId)]; },
       function(x){ return exAt.porParecida[chaveParecida(x.tipo, x.d.data, x.d.titulo, x.d.casoId)]; },
       function(x){ return exAt.porCriacao[chaveCriacao(x.tipo, x.d.criadoEm, x.d.casoId)]; }].forEach(function(lista){
        pend.forEach(function(x){ if (x.ja) return; var a = livre(lista(x)); if (a){ x.ja = a; usada[a.id] = 1; } }); });
      pend.forEach(function(x){ resolver(x.tipo, x.cod, x.d, x.extra, x.ja); });
    }
    function resolver(tipo, cod, d, extra, ja){
      var id = 'astb_' + cod;
      if (ja){
        atDe[cod] = ja.id; var m = {};
        ['astreaCriadoPor', 'astreaAlteradoPor', 'astreaRazao', 'astreaAlteradoEm', 'local'].forEach(function(f){ if (extra[f] && !ja[f]) m[f] = extra[f]; });
        if (!ja.astreaId) m.astreaId = cod;
        if (Object.keys(m).length) P.atividadesEnriq.push({id:ja.id, existente:ja, mud:m});
        else P.atividadesEnriq.push({id:ja.id, existente:ja, mud:{}});
      } else {
        atDe[cod] = id;
        var nova = {id:id, tipo:tipo, cod:cod, dados:Object.assign({tipo:tipo}, d, extra, {astreaId:cod, astrea:true})};
        exAt.porId[id] = nova.dados; P.atividades.push(nova);
      }
    }
    function situacao(st){ st = norm(st); return {concluida:/feito|conclu|realiz|cancel/.test(st), cancel:/cancel/.test(st)}; }
    function extrasDe(r){ return {astreaCriadoPor:usu(r['Quem criou']), astreaAlteradoPor:usu(r['Quem alterou o status']), astreaRazao:corta(tx(r['Razão mudança de status']), 300),
      astreaAlteradoEm:momento(r['Data da última alteração'])}; }
    (T['Prazos'] || []).forEach(function(r){ var dt = dataIso(r['Data de vencimento']), s = situacao(r['Status']);
      atividade('prazo', r, {titulo:tx(r['Nome']) || 'Prazo', data:dt ? dt.d : '', hora:/sim/i.test(r['Dia inteiro']) ? '' : (dt ? dt.h : ''), prioridade:'Baixa', descricao:corta(tx(r['Comentários']), 5000),
        concluida:s.concluida, concluidaEm:s.concluida ? momento(r['Data da última alteração']) || (dt ? dt.d + 'T12:00:00-03:00' : ctx.agora) : null, coluna:s.concluida ? 'Concluído' : 'A Fazer',
        envolvidos:'', responsavel:usu(r['Responsável']), etiquetas:etqs(r['Etiquetas']).concat(s.cancel ? ['Cancelada no Astrea'] : []), criadoEm:''}, extrasDe(r)); });
    (T['Audiências'] || []).forEach(function(r){ var dt = dataIso(r['Data de início']), s = situacao(r['Status']);
      var local = [tx(r['Fórum']), tx(r['Sala do Fórum']) ? 'sala ' + tx(r['Sala do Fórum']) : '', tx(r['Endereço'])].filter(Boolean).join(' · ');
      var ex = extrasDe(r); ex.local = corta(local, 300);
      atividade('audiencia', r, {titulo:tx(r['Nome']) || 'Audiência', data:dt ? dt.d : '', hora:(/^\d{1,2}:\d{2}/.exec(tx(r['Hora de início'])) || [''])[0], prioridade:'Alta',
        descricao:corta(tx(r['Comentários']), 5000), concluida:s.concluida, concluidaEm:s.concluida ? momento(r['Data da última alteração']) || (dt ? dt.d + 'T12:00:00-03:00' : ctx.agora) : null,
        coluna:s.concluida ? 'Concluído' : 'A Fazer', envolvidos:'', responsavel:usu(r['Responsável']), etiquetas:etqs(r['Etiquetas']).concat(s.cancel ? ['Cancelada no Astrea'] : []), criadoEm:''}, ex); });
    (T['Eventos'] || []).forEach(function(r){ var dt = dataIso(r['Data de início']), s = situacao(r['Status']);
      atividade('compromisso', r, {titulo:corta(tx(r['Descrição']), 200) || 'Compromisso', data:dt ? dt.d : '', hora:/sim/i.test(r['Dia inteiro']) ? '' : (/^\d{1,2}:\d{2}/.exec(tx(r['Hora de início'])) || [''])[0],
        prioridade:'Baixa', descricao:corta(tx(r['Detalhes']), 5000), concluida:s.concluida, concluidaEm:s.concluida ? momento(r['Data da última alteração']) || (dt ? dt.d + 'T12:00:00-03:00' : ctx.agora) : null,
        coluna:s.concluida ? 'Concluído' : 'A Fazer', envolvidos:'', responsavel:usu(r['Responsável']), etiquetas:etqs(r['Etiquetas']).concat(s.cancel ? ['Cancelada no Astrea'] : []), criadoEm:''}, extrasDe(r)); });
    var paiDe = {};
    (T['Tarefas'] || []).forEach(function(r){ var dt = dataIso(r['Data de vencimento']), feita = /sim/i.test(r['Realizada']), pr = norm(r['Prioridade']);
      atividade('tarefa', r, {titulo:corta(tx(r['Descrição']), 300) || 'Tarefa', data:dt ? dt.d : '', hora:'', prioridade:/urg/.test(pr) ? 'Urgente' : /alta/.test(pr) ? 'Alta' : /media/.test(pr) ? 'Média' : 'Baixa',
        descricao:'', concluida:feita, concluidaEm:feita ? momento(r['Data fim']) || (dt ? dt.d + 'T12:00:00-03:00' : ctx.agora) : null, coluna:feita ? 'Concluído' : 'A Fazer', envolvidos:'',
        responsavel:usu(r['Responsável']), etiquetas:etqs(r['Etiquetas']), criadoEm:momento(r['Data de criação'])}, extrasDe(r));
      var pz = codigos(r['Prazos'])[0]; if (pz) paiDe[tx(r['Código'])] = pz; });
    casar();
    // a tarefa traz todos os comentários num campo só ("txt1; txt2"), com autores ("cod1; cod2") e datas ("Thu Sep 24 18:35:07 UTC 2026; ...")
    // na mesma ordem: vira um comentário por pessoa (08/12/2026; antes ia tudo num comentário só, em nome de quem criou a tarefa)
    function dataJava(v){ var m = /\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) UTC (\d{4})/.exec(tx(v)); if (!m) return '';
      var mes = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3; if (mes < 0) return '';
      return new Date(Date.UTC(+m[6], mes, +m[2], +m[3], +m[4], +m[5])).toISOString(); }
    (T['Tarefas'] || []).forEach(function(r){ var cod = tx(r['Código']), alvo = atDe[cod], todo = tx(r['Comentários']); if (!todo || !alvo) return;
      var aut = tx(r['Autor comentário']).split(';').map(tx), dts = tx(r['Data comentário']).split(';').map(tx), partes = todo.split('; ');
      var reserva = momento(r['Data da última alteração']) || momento(r['Data de criação']);
      substituir[alvo] = substituir[alvo] || {}; substituir[alvo]['act' + cod] = 1;
      if (aut.length > 1 && partes.length === aut.length){
        partes.forEach(function(x, i){ if (!tx(x)) return; addCm(alvo, {id:'act' + cod + '_' + i, uid:usu(aut[i]) || usu(r['Quem criou']), em:dataJava(dts[i]) || reserva, txt:corta(tx(x), 5000), astrea:true}); });
      } else {
        // não dá para separar com segurança (o texto tem "; " dentro): um comentário só, em nome de quem comentou primeiro
        addCm(alvo, {id:'act' + cod + '_0', uid:usu(aut[0]) || usu(r['Quem criou']), em:dataJava(dts[0]) || reserva, txt:corta(todo, 5000), astrea:true}); } });
    // tarefa nova ligada ao prazo (pai) quando o prazo está na Agenda
    P.atividades.forEach(function(a){ if (a.tipo !== 'tarefa') return; var pz = paiDe[a.cod]; if (pz && atDe[pz]){ a.dados.paiId = atDe[pz]; a.dados.paiAstrea = true; } });
    // comentários do Astrea
    (T['Comentários'] || []).forEach(function(r){ var alvo = atDe[tx(r['Código da origem'])]; if (!alvo || !tx(r['Texto'])) return;
      addCm(alvo, {id:'ac' + tx(r['Código']), uid:usu(r['Quem criou']), em:momento(r['Data de criação']), txt:corta(tx(r['Texto']), 5000), astrea:true}); });
    var exPorId = {}; X.atividades.forEach(function(a){ exPorId[a.id] = a; });
    Object.keys(cmPorAt).forEach(function(atId){
      var ex = exPorId[atId], jaIds = {}, jaTxt = {};
      var sai = substituir[atId] || {}, antigos = ((ex && ex.comentarios) || []).filter(function(c){ return !(c.astrea && sai[c.id]); });
      var trocou = ((ex && ex.comentarios) || []).length - antigos.length;
      antigos.forEach(function(c){ jaIds[c.id] = 1; jaTxt[chaveTit(c.txt)] = 1; });
      var novos = cmPorAt[atId].filter(function(c){ var t = chaveTit(c.txt); if (jaIds[c.id] || jaTxt[t]) return false; jaIds[c.id] = jaTxt[t] = 1; return true; });
      if (!novos.length && !trocou) return; P.comentarios += novos.length; if (trocou) P.comentariosRefeitos = (P.comentariosRefeitos || 0) + 1;
      var nova = P.atividades.filter(function(a){ return a.id === atId; })[0];
      if (nova) nova.dados.comentarios = (nova.dados.comentarios || []).concat(novos);
      else { var en = P.atividadesEnriq.filter(function(e){ return e.id === atId; })[0]; if (en) en.mud.comentarios = antigos.concat(novos); }
    });
    P.atividadesEnriq = P.atividadesEnriq.filter(function(e){ return Object.keys(e.mud).length; });

    // ---- históricos → linha do tempo de cada processo ----
    var H = T['Históricos'] || [], HP = {};
    H.forEach(function(r){ var cid = casoDe[tx(r['Processo'])]; var dt = dataIso(r['Data']);
      var item = {id:'h' + tx(r['Código']), casoId:cid || '', data:dt ? dt.d + (dt.h ? 'T' + dt.h : '') : '', tipo:tx(r['Tipo']), resp:tx(r['Responsável']), processo:tx(r['Processo'])};
      HP[tx(r['Código'])] = item;
      if (cid) P.andamentos.push({id:item.id, dados:{casoId:cid, data:item.data, tipo:item.tipo, txt:corta(semHtml(r['Descrição']), 4000), por:usu(r['Responsável'])}}); });
    var hPorProc = {};
    H.forEach(function(r){ var t = tx(r['Tipo']); if (!/^(prazo|manual|tarefa realizada)$/i.test(t) || !tx(r['Responsável'])) return;
      (hPorProc[tx(r['Processo'])] = hPorProc[tx(r['Processo'])] || []).push(HP[tx(r['Código'])]); });

    // ---- publicações: histórico do Astrea + quem tratou (registrado ou estimado) ----
    var TA = porCodigo(T['Tarefas']), HR = porCodigo(H);
    var djen = {}; X.publicacoes.forEach(function(p){ if (p.numero && p.disponibilizacao) djen[soDig(p.numero) + '|' + p.disponibilizacao] = p.id; });
    (T['Publicações'] || []).forEach(function(r){
      var cod = tx(r['Código']); if (!cod) return;
      var pr = PR[tx(r['Processo'])], num = pr ? soDig(pr['Número do processo']) : '';
      var dv = dataIso(r['Data divulgacao']) || dataIso(r['Data publicacao']), dp = dataIso(r['Data publicacao']), lan = dataIso(r['Data de lançamento']);
      var st = norm(r['Status']), status = /tratad/.test(st) ? 'tratada' : /rejeit/.test(st) ? 'rejeitada' : 'recebida';
      var quem = '', quando = '', fonte = '', nota = '';
      codigos(r['Eventos']).some(function(c){
        var h = HP[c]; if (h && h.resp){ quem = usu(h.resp); quando = h.data; fonte = 'registro'; var hr = HR[c]; nota = hr ? corta(semHtml(hr['Descrição']), 600) : ''; return true; }
        var t = TA[c]; if (t && tx(t['Quem criou'])){ quem = usu(t['Quem criou']); var dc = dataIso(t['Data de criação']); quando = dc ? dc.d + (dc.h ? 'T' + dc.h : '') : ''; fonte = 'registro'; nota = 'Tarefa: ' + corta(tx(t['Descrição']), 300); return true; }
        return false; });
      if (!quem && status === 'tratada' && lan){
        var lim = mais(lan.d, 5), cand = (hPorProc[tx(r['Processo'])] || []).filter(function(h){ return h.data && h.data.slice(0, 10) >= lan.d && h.data.slice(0, 10) <= lim; })
          .sort(function(a, b){ return a.data.localeCompare(b.data); })[0];
        if (cand){ quem = usu(cand.resp); quando = cand.data; fonte = 'estimado'; }
      }
      var casoId = casoDe[tx(r['Processo'])] || '';
      var dj = num && dv ? djen[num + '|' + dv.d] || '' : '';
      var texto = semHtml(r['Matéria']);
      P.pubs.push({id:'p' + cod, dados:{casoId:casoId, numero:num, data:dv ? dv.d : '', dataPub:dp ? dp.d : '', lancamento:lan ? lan.d : '', orgao:corta(tx(r['Orgão']), 200), vara:corta(tx(r['Vara']), 200),
        status:status, quem:quem, quando:quando, quemFonte:fonte, nota:nota, expedicao:tx(r['Expedição']), djenId:dj, astreaId:cod, trecho:corta(texto.replace(/\s+/g, ' '), 220)},
        texto:corta(texto, 60000)});
      if (status === 'recebida' && !dj) P.pubsNovas.push({id:'astp' + cod, dados:{fonte:'Astrea', disponibilizacao:dv ? dv.d : '', tribunal:num ? ctx.tribunalCnj(num) : '', orgao:corta(tx(r['Orgão']) + (tx(r['Vara']) ? ' · ' + tx(r['Vara']) : ''), 300),
        tipoAto:'Publicação', classe:'', numero:num, link:'', texto:corta(texto, 60000), partes:[], status:'nova', atividadeId:null, tratadaPor:null, tratadaEm:null, obs:'', astreaId:cod}});
    });
    var jaNova = {}; X.publicacoes.forEach(function(p){ jaNova[p.id] = 1; });
    P.pubsNovas = P.pubsNovas.filter(function(p){ return !jaNova[p.id]; });
    P.pubsNovasIgnorar = 0;
    P.pubsExistentes = P.pubs.filter(function(p){ return ctx.pubAstreaIds && ctx.pubAstreaIds[p.id]; }).length;
    return P;
  }

  // Documentos finais. mapa: código do usuário do Astrea → uid do portal ou 'ex:Nome'; etqId: nome da etiqueta → id.
  function montar(P, ctx, mapa, etqId){
    var EU = ctx.eu, agora = ctx.agora, C = ctx.cols, docs = [], atual = [];
    function u(c){ return c ? (mapa[c] || 'ex:' + ((P.usuarios[c] || {}).nome || c)) : ''; }
    function et(l){ return (l || []).map(function(n){ return etqId[n]; }).filter(Boolean); }
    P.clientes.forEach(function(c){ docs.push([C.clientes, c.id, Object.assign({}, c.dados, {criadoPor:EU, criadoEm:c.criado || agora})]); });
    P.clientesEnriq.forEach(function(c){ atual.push([C.clientes, c.id, c.mud]); });
    P.casos.forEach(function(k){ var d = Object.assign({}, k.dados); d.responsavel = u(d.responsavel) || EU; d.etiquetas = et(d.etiquetas);
      d.docsAstrea = (d.docsAstrea || []).map(function(x){ return Object.assign({}, x, {por:u(x.por)}); }); d.criadoPor = EU; d.criadoEm = k.criado || agora; docs.push([C.casos, k.id, d]); });
    P.casosEnriq.forEach(function(k){ var m = Object.assign({}, k.mud); if (m.docsAstrea) m.docsAstrea = m.docsAstrea.map(function(x){ return Object.assign({}, x, {por:/^\d+$/.test(x.por || '') ? u(x.por) : x.por}); }); atual.push([C.casos, k.id, m]); });
    P.atividades.forEach(function(a){ var d = Object.assign({}, a.dados);
      d.responsavel = u(d.responsavel) || EU; d.etiquetas = et(d.etiquetas); d.astreaCriadoPor = u(d.astreaCriadoPor); d.astreaAlteradoPor = u(d.astreaAlteradoPor);
      d.comentarios = (d.comentarios || []).map(function(c){ return Object.assign({}, c, {uid:u(c.uid) || EU}); });
      d.paiId = d.paiId || null; d.paiAstrea = !!d.paiAstrea; d.checklist = []; d.pubId = null; d.criadoPor = EU; d.criadoEm = d.criadoEm || agora;
      d.historico = [{uid:EU, em:agora, txt:'importou do backup do Astrea' + (d.etiquetas.length && /cancel/i.test((a.dados.etiquetas || []).join(' ')) ? ' (cancelada no Astrea)' : '')}];
      docs.push([C.atividades, a.id, d]); });
    P.atividadesEnriq.forEach(function(e){ var m = Object.assign({}, e.mud);
      if (m.astreaCriadoPor) m.astreaCriadoPor = u(m.astreaCriadoPor); if (m.astreaAlteradoPor) m.astreaAlteradoPor = u(m.astreaAlteradoPor);
      if (m.comentarios) m.comentarios = m.comentarios.map(function(c){ return c.astrea && /^\d+$/.test(c.uid || '') ? Object.assign({}, c, {uid:u(c.uid) || EU}) : c; });
      atual.push([C.atividades, e.id, m]); });
    P.andamentos.forEach(function(h){ docs.push([C.andamentos, h.id, Object.assign({}, h.dados, {por:u(h.dados.por)})]); });
    P.pubs.forEach(function(p){ docs.push([C.pubAstrea, p.id, Object.assign({}, p.dados, {quem:u(p.dados.quem), quemNome:p.dados.quem ? (P.usuarios[p.dados.quem] || {}).nome || '' : ''})]);
      docs.push([C.pubTexto, p.id, {texto:p.texto}]); });
    P.pubsNovas.forEach(function(p){ docs.push([C.publicacoes, p.id, Object.assign({}, p.dados, {trazidaPor:EU, trazidaEm:agora})]); });
    return {novos:docs, atualizar:atual};
  }

  var api = {lerZip:lerZip, lerCsv:lerCsv, preparar:preparar, montar:montar, dataIso:dataIso, semHtml:semHtml};
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else raiz.AstreaBackup = api;
})(this);
