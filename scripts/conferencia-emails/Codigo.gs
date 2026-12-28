// Conferência de e-mails — Fonseca e Braga
//
// Roda no Google Apps Script (script.google.com) da conta jonathan@fonsecaebraga.com.br, de hora em hora.
// 1) Lê (somente leitura) os e-mails recebidos na caixa principal — inclusive os aliases condominio@ e juridico@.
// 2) Para cada e-mail ainda sem resposta, procura a resposta no mesmo fio: na caixa principal e nos
//    ENVIADOS do responsável (a cópia encaminhada é achada pelo Message-ID original).
// 3) Grava o resultado no Firestore do portal (coleção emailsConferencia), que a aba "Conferência de E-mails" mostra.
// 4) Guarda o texto do e-mail recebido e o da resposta (emailsConferenciaTextos — só o dono lê, nunca é apagado)
//    e a lista do que foi descartado (emailsConferenciaDescartes), para o Histórico e o Relatório do portal.
//
// Acesso: conta de serviço conferencia-emails@sistema-fb-7a811 com delegação em todo o domínio (escopo
// gmail.readonly) e papel "Usuário do Cloud Datastore" no projeto sistema-fb-4cce5. A chave JSON fica em
// Configurações do projeto › Propriedades do script › CHAVE_JSON — nunca neste arquivo nem no GitHub.
//
// 5) Atende os pedidos "Trazer para a conferência" feitos na tela Descartados do portal (emailsConferenciaResgates).
// 6) Cobertura (10/12/2026): conta, dia a dia, TODOS os e-mails que chegaram na caixa e diz para onde cada um foi
//    (conferência, descartados, enviados por você, spam, lixeira). O que não tiver destino aparece em vermelho
//    no portal (emailsConferenciaCobertura/{AAAA-MM-DD}).
// 7) Procurar e-mail (10/12/2026): o dono cola o link do Gmail no portal; o robô diz onde o e-mail está e por quê
//    (emailsConferenciaBuscas/{id}).
// Desde 10/12/2026 os e-mails enviados por colegas do escritório (@fonsecaebraga.com.br) também entram.
// 8) Condomínio com o Dr. Divino (28/12/2026): ele é o responsável pelos novos (a Dra. Yasmin saiu da caixa; as respostas
//    dela ainda contam e o que ela mandar para a caixa entra já fechado) e lê no portal o Arquivo do condomínio:
//    tudo o que o condominio@ já recebeu e enviou, desde o início (emailsArquivo).
//
// Funções para rodar pelo editor: testarAcessos (não grava nada), conferirAgora, instalarAgendamento,
// incluirCoResponsaveisNosParados (uma vez, depois de pôr alguém em coResponsaveis de uma caixa),
// passarCondominioParaDivino (uma vez, 28/12/2026) e arquivarTudo (uma vez: depois continua sozinho até acabar).

var CONFIG = {
  projetoFirestore: 'sistema-fb-4cce5',
  dominio: 'fonsecaebraga.com.br',
  caixaPrincipal: 'jonathan@fonsecaebraga.com.br',
  // Ordem importa: um e-mail endereçado ao condomínio e ao Jonathan entra como "condominio" (a caixa principal)
  // e guarda as outras em "tambemEm" — no portal ele aparece nas duas listas, avisando quem mais está no e-mail.
  caixas: [
    // coResponsaveis: também veem e podem marcar os e-mails desta caixa (piloto do jurídico com a Dra. Micaela, 19/11/2026;
    // condomínio com o Divino, 02/12/2026). antigos: quem cuidava da caixa antes — a resposta dela ainda conta e o que
    // ela mandar para a caixa entra já fechado. 28/12/2026: o condomínio passou a ser só do Dr. Divino.
    { id: 'condominio', endereco: 'condominio@fonsecaebraga.com.br', responsavel: 'divino@fonsecaebraga.com.br',
      coResponsaveis: [], antigos: ['yasmin@fonsecaebraga.com.br'] },
    { id: 'juridico',   endereco: 'juridico@fonsecaebraga.com.br',   responsavel: 'avsoares@fonsecaebraga.com.br',
      coResponsaveis: ['micaela@fonsecaebraga.com.br'] },
    { id: 'meu',        endereco: 'jonathan@fonsecaebraga.com.br',   responsavel: 'jonathan@fonsecaebraga.com.br' }
  ],
  nomes: {
    'jonathan@fonsecaebraga.com.br': 'Jonathan Fonseca',
    'yasmin@fonsecaebraga.com.br': 'Dra. Yasmin',
    'avsoares@fonsecaebraga.com.br': 'Ana Vitória',
    'micaela@fonsecaebraga.com.br': 'Dra. Micaela',
    'divino@fonsecaebraga.com.br': 'Divino Gonçalves'
  },
  // Únicas caixas que o robô abre. Responsável fora desta lista: só vale a resposta vista na caixa principal
  // (ou o botão "Marcar respondido" no portal).
  caixasLiberadas: ['jonathan@fonsecaebraga.com.br', 'yasmin@fonsecaebraga.com.br', 'avsoares@fonsecaebraga.com.br',
                    'micaela@fonsecaebraga.com.br', 'divino@fonsecaebraga.com.br'],
  // Arquivo (28/12/2026): além do dono, quem lê no portal tudo o que esta caixa já recebeu e enviou.
  arquivo: { caixa: 'condominio', leitores: ['divino@fonsecaebraga.com.br'] },
  diasNovos: 7,        // e-mails recebidos nos últimos N dias entram na conferência
  diasAcompanhar: 30,  // por quanto tempo se continua procurando a resposta
  // As abas do Gmail (Social, Atualizações…) NÃO entram no filtro: nesta caixa elas recebem e-mails de verdade.
  // O que é automático sai pelos cabeçalhos (função automatico) e pela lista remetentesIgnorados.
  // Colegas do escritório entram desde 10/12/2026 (antes havia -from:fonsecaebraga.com.br); só o que VOCÊ enviou fica fora.
  filtroGmail: '-in:sent -in:chats -in:drafts -in:spam -in:trash -from:me',
  diasCobertura: 7,    // dias contados na tela Cobertura do portal
  // Remetentes que nunca precisam de resposta: endereço inteiro, domínio ('@nubank.com.br') ou final do
  // domínio ('.jus.br' = qualquer tribunal). Lista inicial montada com o diagnóstico de 28/10/2026.
  remetentesIgnorados: [
    '.jus.br',                                   // tribunais (intimações, andamentos, e-SAJ, e-proc, PJe)
    'astrea@aurum.com.br', 'andamentos@jusbrasil.com.br', 'contato@sedep.com.br',
    'informativo@oab.com.br', 'informativo@oabuberlandia.org.br', 'regularize@oabsp.org.br',
    'informativo@comunicadocaamg.com.br', 'contact@cuoreplatform.com',
    '@nubank.com.br', '@novidades.nubank.com.br', '@atendimento.empresas.vivo.com.br', 'financeiro@ikatec.com.br',
    '@correios.com.br', '@autoavaliar.com.br', '@email.v4company.com', 'gemini-notes@google.com',
    'nfe-auto@prefeitura.sp.gov.br', 'comercial@clicleiloes.com.br'
  ]
};

var ESCOPO_GMAIL = 'https://www.googleapis.com/auth/gmail.readonly';
var ESCOPO_FIRESTORE = 'https://www.googleapis.com/auth/datastore';
var COLECAO = 'emailsConferencia';
var TEXTOS = 'emailsConferenciaTextos';
var DESCARTES = 'emailsConferenciaDescartes';
// Pedidos do dono (tela Descartados do portal): "trazer este e-mail descartado para a conferência".
var RESGATES = 'emailsConferenciaResgates';
var COBERTURA = 'emailsConferenciaCobertura';
var BUSCAS = 'emailsConferenciaBuscas';
var LIMITE_TEXTO = 3000;
var ARQUIVO = 'emailsArquivo';
var ARQ_ACESSO = 'emailsArquivoAcesso';
var LIMITE_TEXTO_ARQUIVO = 30000;
var CABECALHOS = ['From', 'To', 'Cc', 'Subject', 'Message-ID', 'Auto-Submitted', 'Precedence',
                  'List-Unsubscribe', 'List-Id', 'X-Autoreply', 'X-Autorespond'];

// ======================================================================
// Funções para rodar pelo editor
// ======================================================================

// Confere se a chave, a delegação e o Firestore estão funcionando. Não grava nada.
function testarAcessos() {
  CONFIG.caixasLiberadas.forEach(function(u) {
    var p = gmail(u, 'profile');
    Logger.log('✓ Gmail de ' + u + ': ' + p.messagesTotal + ' mensagens');
  });
  consultar(null, 1);
  Logger.log('✓ Firestore do portal acessível');

  // Quantos e-mails chegaram em cada alias (antes de qualquer filtro).
  CONFIG.caixas.forEach(function(cx) {
    if (cx.id === 'meu') return;
    var r = gmail(CONFIG.caixaPrincipal, 'messages', { q: 'newer_than:' + CONFIG.diasNovos + 'd to:' + cx.endereco + ' -from:me', maxResults: 500 });
    Logger.log('Recebidos em ' + cx.endereco + ': ' + (r.messages || []).length + (r.nextPageToken ? '+' : ''));
  });

  var lidos = lerMensagens(CONFIG.caixaPrincipal, listarRecebidos());
  var cont = {}, porAba = {}, remetentes = {};
  lidos.forEach(function(m) {
    var c = classificar(m);
    var k = c.motivo || c.caixa.id;
    cont[k] = (cont[k] || 0) + 1;
    if (!c.caixa) return;
    var aba = c.caixa.id + ' / aba ' + abaGmail(m.rotulos);
    porAba[aba] = (porAba[aba] || 0) + 1;
    var chave = c.caixa.id + ' | ' + c.de.email;
    remetentes[chave] = (remetentes[chave] || 0) + 1;
  });
  Logger.log('Últimos ' + CONFIG.diasNovos + ' dias: ' + lidos.length + ' e-mails lidos → ' + JSON.stringify(cont));
  Object.keys(porAba).sort().forEach(function(k) { Logger.log('  entrariam: ' + k + ' = ' + porAba[k]); });
  Logger.log('Remetentes que entrariam (mais frequentes primeiro):');
  Object.keys(remetentes).sort(function(a, b) { return remetentes[b] - remetentes[a]; }).slice(0, 40).forEach(function(k) {
    Logger.log('  ' + remetentes[k] + '× ' + k);
  });
}

// Uma conferência completa (é o que o agendamento roda de hora em hora).
function conferirAgora() {
  var resumo = { em: new Date(), novos: 0, respondidos: 0, pendentes: 0, textos: 0, erro: '' };
  try {
    migrarTextos();
    resumo.novos = registrarNovos();
    try { resumo.buscas = atenderBuscas(); } catch (e5) { Logger.log('Falha ao atender as buscas: ' + e5); }
    try { resumo.resgatados = atenderResgates(); } catch (e4) { Logger.log('Falha ao atender os pedidos de resgate: ' + e4); }
    try { completarTambemEm(); } catch (e3) { Logger.log('Falha ao completar tambemEm: ' + e3); }
    var r = atualizarRespostas();
    resumo.respondidos = r.respondidos;
    resumo.pendentes = r.pendentes;
    resumo.textos = completarTextos();
    try { resumo.semDestino = conferirCobertura(); } catch (e6) { Logger.log('Falha na cobertura: ' + e6); resumo.erroCobertura = String(e6).slice(0, 300); }
    try { resumo.arquivados = arquivarNovos(); } catch (e7) { Logger.log('Falha no arquivo: ' + e7); resumo.erroArquivo = String(e7).slice(0, 300); }
  } catch (e) {
    resumo.erro = String(e && e.message || e).slice(0, 500);
    throw e;
  } finally {
    try { gravar('emailsConferenciaMeta', 'ultima', resumo); } catch (e2) { Logger.log('Falha ao gravar o resumo: ' + e2); }
    Logger.log(JSON.stringify(resumo));
  }
}

// Varredura (02/12/2026): quem entrou em coResponsaveis de uma caixa passa a constar também nos e-mails dessa caixa
// que ainda estão parados (status "pendente"). Não mexe no responsável principal, nos já respondidos nem nos ignorados.
// Pode rodar mais de uma vez: quem já consta não é repetido.
function incluirCoResponsaveisNosParados() {
  var feitos = 0, nomes = [];
  consultar(filtroCampo('status', 'EQUAL', 'pendente')).forEach(function(d) {
    var cx = CONFIG.caixas.filter(function(c) { return c.id === d.caixa; })[0];
    if (!cx || !(cx.coResponsaveis || []).length) return;
    var atual = d.coResponsaveis || [];
    var faltam = cx.coResponsaveis.filter(function(u) { return u !== d.responsavelEmail && atual.indexOf(u) < 0; });
    if (!faltam.length) return;
    var co = atual.concat(faltam);
    var coNomes = co.map(function(u, i) { return (d.coResponsaveisNomes || [])[i] && atual.indexOf(u) >= 0 ? d.coResponsaveisNomes[i] : (CONFIG.nomes[u] || u); });
    atualizar(COLECAO, d._id, { coResponsaveis: co, coResponsaveisNomes: coNomes });
    feitos++;
    nomes.push((d.recebidoEm ? Utilities.formatDate(new Date(d.recebidoEm), 'America/Sao_Paulo', 'dd/MM/yyyy') : '') + ' · ' + (d.deNome || d.deEmail || '') + ' · ' + (d.assunto || ''));
  });
  Logger.log('✓ ' + feitos + ' e-mail(s) parado(s) passaram a ter os corresponsáveis da caixa.');
  nomes.forEach(function(n) { Logger.log('  ' + n); });
  return feitos;
}

// Uma vez (28/12/2026): os e-mails do condomínio ainda em aberto com a Dra. Yasmin passam para o Dr. Divino, e ela sai
// da lista de quem divide os do condomínio em aberto. Não mexe nos respondidos, nos ignorados nem nos que alguém
// enviou pelo portal para outra pessoa. Pode rodar mais de uma vez.
function passarCondominioParaDivino() {
  return transferirCaixa('condominio', 'yasmin@fonsecaebraga.com.br', 'divino@fonsecaebraga.com.br');
}
function transferirCaixa(caixa, de, para) {
  var feitos = 0, nomes = [];
  consultar(filtroCampo('status', 'EQUAL', 'pendente')).forEach(function(d) {
    if (d.caixa !== caixa) return;
    var dados = {};
    if (d.responsavelEmail === de) {
      dados.responsavelEmail = para;
      dados.responsavelNome = CONFIG.nomes[para] || para;
      dados.atribuidoPor = 'robô da conferência';
      dados.atribuidoEm = new Date();
    }
    var resp = dados.responsavelEmail || d.responsavelEmail, co = d.coResponsaveis || [], coNomes = d.coResponsaveisNomes || [];
    var co2 = [], coNomes2 = [];
    co.forEach(function(u, i) { if (u !== de && u !== resp) { co2.push(u); coNomes2.push(coNomes[i] || CONFIG.nomes[u] || u); } });
    if (co2.length !== co.length) { dados.coResponsaveis = co2; dados.coResponsaveisNomes = coNomes2; }
    if (!Object.keys(dados).length) return;
    atualizar(COLECAO, d._id, dados);
    feitos++;
    nomes.push((d.recebidoEm ? Utilities.formatDate(new Date(d.recebidoEm), 'America/Sao_Paulo', 'dd/MM/yyyy') : '') + ' · ' + (d.deNome || d.deEmail || '') + ' · ' + (d.assunto || ''));
  });
  Logger.log('✓ ' + feitos + ' e-mail(s) em aberto da caixa ' + caixa + ' passaram de ' + de + ' para ' + para + '.');
  nomes.forEach(function(n) { Logger.log('  ' + n); });
  return feitos;
}

function instalarAgendamento() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (t.getHandlerFunction() === 'conferirAgora') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('conferirAgora').timeBased().everyHours(1).create();
  Logger.log('✓ Agendado: conferência de hora em hora.');
}

// ======================================================================
// Conferência
// ======================================================================

function registrarNovos() {
  var desde = new Date(Date.now() - (CONFIG.diasNovos + 1) * 864e5);
  var existentes = {};
  consultar(filtroCampo('recebidoEm', 'GREATER_THAN_OR_EQUAL', desde)).forEach(function(d) { existentes[d._id] = true; });

  // E-mails já descartados (automáticos, só em cópia) ficam 6 h no cache para não serem relidos toda hora.
  var cache = CacheService.getScriptCache();
  var ids = listarRecebidos().filter(function(id) { return !existentes[id]; });
  var jaDescartados = ids.length ? cache.getAll(ids.map(function(id) { return 'desc|' + id; })) : {};
  ids = ids.filter(function(id) { return !jaDescartados['desc|' + id]; });

  var novos = [], textos = [], descartes = [], descartados = {}, manter = [];
  lerMensagens(CONFIG.caixaPrincipal, ids).forEach(function(m) {
    var c = classificar(m);
    if (c.caixa) { manter.push({ m: m, c: c }); return; }
    descartados['desc|' + m.id] = '1';
    descartes.push({ id: m.id, dados: {
      recebidoEm: new Date(m.internalDate),
      deNome: c.de.nome.slice(0, 150),
      deEmail: c.de.email.slice(0, 150),
      assunto: (m.h['subject'] || '(sem assunto)').slice(0, 300),
      para: (m.h['to'] || '').slice(0, 300),
      cc: (m.h['cc'] || '').slice(0, 300),
      motivo: c.motivo,
      motivoDetalhe: (c.detalhe || '').slice(0, 200)
    } });
  });
  var corpos = {};
  lerMensagens(CONFIG.caixaPrincipal, manter.map(function(x) { return x.m.id; }), 'full').forEach(function(m) {
    corpos[m.id] = textoDaMensagem(m.payload);
  });
  manter.forEach(function(x) {
    var m = x.m, c = x.c;
    textos.push({ id: m.id, dados: { recebidoTexto: corpos[m.id] || limparTrecho(m.snippet), criadoEm: new Date() } });
    novos.push({ id: m.id, dados: documentoConferencia(m, c) });
  });
  if (Object.keys(descartados).length) cache.putAll(descartados, 21600);
  criarVarios(DESCARTES, descartes);
  criarVarios(TEXTOS, textos);
  return criarVarios(COLECAO, novos);
}

// O documento de um e-mail na conferência (c = resultado de classificar, com a caixa já decidida).
function documentoConferencia(m, c) {
    var resp = c.caixa.responsavel, co = (c.caixa.coResponsaveis || []).filter(function(u) { return u !== resp; });
    var doc = {
      caixa: c.caixa.id,
      tambemEm: c.outras || [],
      assunto: (m.h['subject'] || '(sem assunto)').slice(0, 300),
      deNome: c.de.nome.slice(0, 150),
      deEmail: c.de.email.slice(0, 150),
      para: (m.h['to'] || '').slice(0, 300),
      trecho: limparTrecho(m.snippet),
      recebidoEm: new Date(m.internalDate),
      messageId: (m.h['message-id'] || '').replace(/[<>\s]/g, ''),
      threadId: m.threadId,
      responsavelEmail: resp,
      responsavelNome: CONFIG.nomes[resp] || resp,
      coResponsaveis: co,
      coResponsaveisNomes: co.map(function(u) { return CONFIG.nomes[u] || u; }),
      status: 'pendente',
      textos: false,
      criadoEm: new Date()
    };
    // Quem cuida da caixa mandou o e-mail para ela mesma (ex.: a Dra. Yasmin copiando condominio@ no que envia):
    // entra na conferência, mas já fechado — não há o que responder.
    if (c.de.email === resp || co.indexOf(c.de.email) >= 0 || (c.caixa.antigos || []).indexOf(c.de.email) >= 0) {
      doc.status = 'ignorado';
      doc.ignoradoPor = 'robô da conferência';
      doc.ignoradoEm = new Date();
      doc.ignoradoMotivo = 'Enviado pelo próprio responsável da caixa (' + (CONFIG.nomes[c.de.email] || c.de.email) + '); não precisa de resposta.';
    }
    return doc;
}

// Pedidos "Trazer para a conferência" (tela Descartados, só o dono): o e-mail entra na caixa escolhida como
// pendente, igual a um e-mail novo, e o pedido fica marcado como atendido (ou com o erro).
function atenderResgates() {
  var feitos = 0;
  consultar(filtroCampo('status', 'EQUAL', 'pedido'), 50, RESGATES).forEach(function(r) {
    var cx = CONFIG.caixas.filter(function(c) { return c.id === r.caixa; })[0];
    var m = gmail(CONFIG.caixaPrincipal, 'messages/' + r._id, { format: 'full' });
    if (!cx || !m) {
      atualizar(RESGATES, r._id, { status: 'erro', erro: !cx ? 'caixa desconhecida' : 'e-mail não encontrado no Gmail', atendidoEm: new Date() });
      return;
    }
    m = paraMensagem(m);
    var c = { caixa: cx, de: separarRemetente(m.h['from']),
              outras: caixasDoEmail((m.h['to'] || '').toLowerCase(), (m.h['cc'] || '').toLowerCase())
                .map(function(x) { return x.id; }).filter(function(id) { return id !== cx.id; }) };
    var dados = documentoConferencia(m, c);
    dados.resgatado = true;
    dados.resgatadoEm = new Date();
    criarVarios(TEXTOS, [{ id: m.id, dados: { recebidoTexto: textoDaMensagem(m.payload) || limparTrecho(m.snippet), criadoEm: new Date() } }]);
    var criado = criarVarios(COLECAO, [{ id: m.id, dados: dados }]);
    atualizar(RESGATES, r._id, { status: criado ? 'feito' : 'jaExistia', atendidoEm: new Date() });
    feitos++;
  });
  return feitos;
}

function atualizarRespostas() {
  var limite = Date.now() - CONFIG.diasAcompanhar * 864e5;
  var respondidos = 0, pendentes = 0;
  consultar(filtroCampo('status', 'EQUAL', 'pendente')).forEach(function(d) {
    if (!d.recebidoEm || d.recebidoEm.getTime() < limite) return;
    var achou = acharResposta(d);
    if (achou) {
      guardarResposta(d._id, achou);
      atualizar(COLECAO, d._id, { status: 'respondido', respondidoEm: new Date(achou.em), respondidoPor: achou.por, respondidoModo: 'auto', textos: true });
      respondidos++;
    } else {
      pendentes++;
    }
  });
  return { respondidos: respondidos, pendentes: pendentes };
}

// Procura a resposta no mesmo fio: na caixa principal e nas caixas do responsável atual e do responsável
// padrão da caixa (o e-mail pode ter sido respondido antes de o responsável ser trocado no portal).
function acharResposta(d) {
  var recebido = d.recebidoEm.getTime();
  var achou = respostaNoFio(CONFIG.caixaPrincipal, d.threadId, recebido, d.deEmail);
  if (achou) { achou.usuario = CONFIG.caixaPrincipal; return achou; }
  if (!d.messageId) return null;
  var padrao = [];
  CONFIG.caixas.forEach(function(cx) { if (cx.id === d.caixa) padrao = padrao.concat([cx.responsavel], cx.coResponsaveis || [], cx.antigos || []); });
  var outros = [d.responsavelEmail].concat(d.coResponsaveis || [], padrao).filter(function(u, i, a) {
    return u && u !== CONFIG.caixaPrincipal && a.indexOf(u) === i && CONFIG.caixasLiberadas.indexOf(u) >= 0;
  });
  for (var i = 0; i < outros.length; i++) {
    var tid = fioPorMessageId(outros[i], d.messageId);
    achou = tid && respostaNoFio(outros[i], tid, recebido, d.deEmail);
    if (achou) { achou.usuario = outros[i]; return achou; }
  }
  return null;
}

function guardarResposta(id, achou) {
  var m = gmail(achou.usuario, 'messages/' + achou.id, { format: 'full' });
  mesclar(TEXTOS, id, {
    respostaTexto: m ? textoDaMensagem(m.payload) : '',
    respostaEm: new Date(achou.em),
    respostaPor: achou.por
  });
}

// E-mails respondidos sem texto da resposta (marcados à mão, ou de antes de os textos existirem): procura a
// resposta no Gmail por até CONFIG.diasAcompanhar dias. Não muda quem marcou nem como.
function completarTextos() {
  var limite = Date.now() - CONFIG.diasAcompanhar * 864e5;
  var n = 0;
  consultar(filtroCampo('textos', 'EQUAL', false)).forEach(function(d) {
    if (d.status !== 'respondido' || !d.recebidoEm) return;
    var achou = d.recebidoEm.getTime() >= limite ? acharResposta(d) : null;
    if (achou) { guardarResposta(d._id, achou); n++; }
    if (achou || d.recebidoEm.getTime() < limite) atualizar(COLECAO, d._id, { textos: true });
  });
  return n;
}

// Uma vez só: os e-mails gravados antes de existir o texto ganham o texto recebido e entram na fila de completarTextos.
function migrarTextos() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('TEXTOS_MIGRADOS')) return;
  var faltam = consultar(null).filter(function(d) { return d.textos === undefined; });
  var corpos = {};
  lerMensagens(CONFIG.caixaPrincipal, faltam.map(function(d) { return d._id; }), 'full').forEach(function(m) {
    corpos[m.id] = textoDaMensagem(m.payload);
  });
  faltam.forEach(function(d) {
    mesclar(TEXTOS, d._id, { recebidoTexto: corpos[d._id] || d.trecho || '', criadoEm: new Date() });
    atualizar(COLECAO, d._id, { textos: false });
  });
  props.setProperty('TEXTOS_MIGRADOS', new Date().toISOString());
}

function listarRecebidos() {
  var q = 'newer_than:' + CONFIG.diasNovos + 'd ' + CONFIG.filtroGmail;
  var ids = [], pagina;
  do {
    var r = gmail(CONFIG.caixaPrincipal, 'messages', { q: q, maxResults: 500, pageToken: pagina });
    (r.messages || []).forEach(function(m) { ids.push(m.id); });
    pagina = r.nextPageToken;
  } while (pagina && ids.length < 2000);
  return ids;
}

// Lê várias mensagens, 25 requisições em paralelo por vez. Sem "formato", só os cabeçalhos; 'full' traz o corpo.
function lerMensagens(usuario, ids, formato) {
  var params = formato === 'full' ? { format: 'full' } : { format: 'metadata', metadataHeaders: CABECALHOS };
  var lidos = [];
  for (var i = 0; i < ids.length; i += 25) {
    var lote = ids.slice(i, i + 25);
    var reqs = lote.map(function(id) {
      return {
        url: 'https://gmail.googleapis.com/gmail/v1/users/me/messages/' + id + '?' + qs(params),
        headers: { Authorization: 'Bearer ' + token(ESCOPO_GMAIL, usuario) },
        muteHttpExceptions: true
      };
    });
    UrlFetchApp.fetchAll(reqs).forEach(function(r, j) {
      var c = r.getResponseCode(), m;
      if (c === 200) m = JSON.parse(r.getContentText());
      else if (c === 404) return;
      else { Utilities.sleep(1000); m = gmail(usuario, 'messages/' + lote[j], params); }
      if (m) lidos.push(paraMensagem(m));
    });
  }
  return lidos;
}

function paraMensagem(m) {
  return { id: m.id, threadId: m.threadId, internalDate: +m.internalDate, snippet: m.snippet || '', rotulos: m.labelIds || [], h: cabecalhos(m), payload: m.payload };
}

// Decide a caixa do e-mail, ou o motivo de ficar de fora.
function classificar(m) {
  var de = separarRemetente(m.h['from']);
  var auto = automatico(m.h, de.email);
  if (auto) return { motivo: 'automatico', detalhe: auto, de: de };
  var para = (m.h['to'] || '').toLowerCase();
  var cc = (m.h['cc'] || '').toLowerCase();
  var achadas = caixasDoEmail(para, cc);
  if (achadas.length) return { caixa: achadas[0], de: de, outras: achadas.slice(1).map(function(cx) { return cx.id; }) };
  return { motivo: 'foraDasCaixas', detalhe: para || cc ? 'Para/Cc sem as caixas conferidas (ou só em cópia)' : 'sem Para/Cc (cópia oculta?)', de: de };
}

// Todas as caixas a que o e-mail foi endereçado, na ordem de CONFIG.caixas.
// Aliases valem em Para ou Cc. O e-mail pessoal sozinho só entra quando está em Para (cópias ficam de fora);
// se o e-mail já entrou por um alias, o pessoal em Cc também conta (aparece na lista dele, "em cópia").
function caixasDoEmail(para, cc) {
  var tudo = para + ',' + cc;
  var porAlias = CONFIG.caixas.some(function(cx) { return cx.id !== 'meu' && tudo.indexOf(cx.endereco) >= 0; });
  return CONFIG.caixas.filter(function(cx) {
    var alvo = cx.id === 'meu' && !porAlias ? para : tudo;
    return alvo.indexOf(cx.endereco) >= 0;
  });
}

// E-mails registrados antes de existir "tambemEm" (até 30 dias): relê só os cabeçalhos e completa.
// Depois da primeira rodada não sobra nenhum, e esta função não lê mais nada.
function completarTambemEm() {
  var desde = new Date(Date.now() - CONFIG.diasAcompanhar * 864e5);
  var faltam = consultar(filtroCampo('recebidoEm', 'GREATER_THAN_OR_EQUAL', desde)).filter(function(d) { return d.tambemEm === undefined; });
  if (!faltam.length) return 0;
  var porId = {};
  faltam.forEach(function(d) { porId[d._id] = d; });
  var feitos = 0;
  lerMensagens(CONFIG.caixaPrincipal, faltam.map(function(d) { return d._id; })).forEach(function(m) {
    var d = porId[m.id]; if (!d) return;
    var outras = caixasDoEmail((m.h['to'] || '').toLowerCase(), (m.h['cc'] || '').toLowerCase())
      .map(function(cx) { return cx.id; }).filter(function(id) { return id !== d.caixa; });
    atualizar(COLECAO, m.id, { tambemEm: outras });
    feitos++;
  });
  return feitos;
}

function abaGmail(rotulos) {
  var nomes = { CATEGORY_PERSONAL: 'Principal', CATEGORY_SOCIAL: 'Social', CATEGORY_UPDATES: 'Atualizações',
                CATEGORY_FORUMS: 'Fóruns', CATEGORY_PROMOTIONS: 'Promoções' };
  for (var i = 0; i < rotulos.length; i++) if (nomes[rotulos[i]]) return nomes[rotulos[i]];
  return 'sem aba';
}

// Devolve o motivo (texto) quando o e-mail é automático; '' quando não é.
function automatico(h, email) {
  var ignorado = CONFIG.remetentesIgnorados.filter(function(r) {
    r = r.toLowerCase();
    return r.charAt(0) === '@' || r.charAt(0) === '.' ? email.slice(-r.length) === r : email === r;
  })[0];
  if (ignorado) return 'remetente na lista de ignorados (' + ignorado + ')';
  var auto = (h['auto-submitted'] || 'no').trim().toLowerCase();
  if (auto !== 'no') return 'cabeçalho Auto-Submitted: ' + auto;
  var prec = (h['precedence'] || '').trim();
  if (/^(bulk|list|junk|auto_reply)$/i.test(prec)) return 'cabeçalho Precedence: ' + prec;
  if (h['list-unsubscribe']) return 'tem link de cancelar inscrição (List-Unsubscribe)';
  if (h['list-id']) return 'veio de lista de e-mails (List-Id)';
  if (h['x-autoreply'] || h['x-autorespond']) return 'resposta automática (X-Autoreply)';
  return /(^|[._+-])(no-?reply|nao[._-]?respond[ae]r?|donotreply|do-not-reply|mailer-daemon|postmaster|newsletter|bounces?|notifica(coes|cao|tions?))([._+-]|@)/i.test(email)
    ? 'endereço do remetente parece automático (' + email + ')' : '';
}

// Primeira mensagem do fio, depois do recebimento, enviada por alguém do escritório (rascunhos não contam).
// Mensagem do próprio remetente não é resposta (e-mail de colega: ele mesmo pode escrever de novo no fio).
function respostaNoFio(usuario, threadId, depoisDe, remetente) {
  if (!threadId) return null;
  var t = gmail(usuario, 'threads/' + threadId, { format: 'metadata', metadataHeaders: ['From'] });
  if (!t) return null;
  var msgs = t.messages || [];
  for (var i = 0; i < msgs.length; i++) {
    var m = msgs[i], rot = m.labelIds || [];
    if (+m.internalDate <= depoisDe || rot.indexOf('DRAFT') >= 0) continue;
    var de = separarRemetente(cabecalhos(m)['from']);
    if (remetente && de.email === String(remetente).toLowerCase()) continue;
    if (rot.indexOf('SENT') >= 0 || de.email.slice(-CONFIG.dominio.length - 1) === '@' + CONFIG.dominio) {
      return { id: m.id, em: +m.internalDate, por: de.email || usuario };
    }
  }
  return null;
}

function fioPorMessageId(usuario, messageId) {
  var r = gmail(usuario, 'messages', { q: 'rfc822msgid:' + messageId, maxResults: 5 });
  return r && r.messages && r.messages.length ? r.messages[0].threadId : null;
}

// ======================================================================
// Cobertura: para onde foi cada e-mail que chegou (10/12/2026)
// ======================================================================

// Todos os ids de uma busca no Gmail da caixa principal (com spam e lixeira quando pedido).
function listarIds(q, comSpamLixeira) {
  var ids = [], pagina;
  do {
    var r = gmail(CONFIG.caixaPrincipal, 'messages', { q: q, maxResults: 500, pageToken: pagina, includeSpamTrash: comSpamLixeira ? true : undefined });
    (r.messages || []).forEach(function(m) { ids.push(m.id); });
    pagina = r.nextPageToken;
  } while (pagina && ids.length < 5000);
  return ids;
}

function resumoMsg(m) {
  var de = separarRemetente(m.h['from']);
  return { id: m.id, em: new Date(m.internalDate), de: (de.nome || de.email).slice(0, 120), deEmail: de.email.slice(0, 150),
           assunto: (m.h['subject'] || '(sem assunto)').slice(0, 200), para: (m.h['to'] || '').slice(0, 200) };
}

// Para cada um dos últimos CONFIG.diasCobertura dias (horário de Brasília), conta o que chegou e para onde foi.
// Grava emailsConferenciaCobertura/{AAAA-MM-DD}. Devolve quantos e-mails ficaram sem destino (deveria ser 0).
function conferirCobertura() {
  var N = CONFIG.diasCobertura, agora = new Date(), semDestinoTotal = 0;
  var hojeSP = Utilities.formatDate(agora, 'America/Sao_Paulo', 'yyyy-MM-dd').split('-').map(Number);
  var inicioHoje = Date.UTC(hojeSP[0], hojeSP[1] - 1, hojeSP[2], 3, 0, 0);   // 00:00 em Brasília (UTC−3)
  var desde = new Date(inicioHoje - (N - 1) * 864e5);
  var naConf = {}, desc = {};
  consultar(filtroCampo('recebidoEm', 'GREATER_THAN_OR_EQUAL', desde)).forEach(function(d) { naConf[d._id] = true; });
  consultar(filtroCampo('recebidoEm', 'GREATER_THAN_OR_EQUAL', desde), null, DESCARTES).forEach(function(d) { desc[d._id] = d.motivo || 'descartado'; });
  for (var i = 0; i < N; i++) {
    var ini = inicioHoje - i * 864e5, fim = ini + 864e5;
    var faixa = 'after:' + Math.floor(ini / 1000) + ' before:' + Math.floor(fim / 1000);
    var total = listarIds(faixa + ' -in:chats -in:drafts', true);
    var rec = {}; listarIds(faixa + ' ' + CONFIG.filtroGmail).forEach(function(id) { rec[id] = true; });
    var spam = {}; listarIds(faixa + ' in:spam', true).forEach(function(id) { spam[id] = true; });
    var lixo = {}; listarIds(faixa + ' in:trash', true).forEach(function(id) { lixo[id] = true; });
    var c = { conferencia: 0, descartados: 0, enviadosPorVoce: 0, spam: 0, lixeira: 0, semDestino: 0 };
    var listas = { spam: [], lixeira: [], semDestino: [] };
    total.forEach(function(id) {
      if (naConf[id]) c.conferencia++;
      else if (desc[id]) c.descartados++;
      else if (spam[id]) { c.spam++; listas.spam.push(id); }
      else if (lixo[id]) { c.lixeira++; listas.lixeira.push(id); }
      else if (rec[id]) { c.semDestino++; listas.semDestino.push(id); }
      else c.enviadosPorVoce++;
    });
    var det = {};
    ['spam', 'lixeira', 'semDestino'].forEach(function(k) {
      det[k] = lerMensagens(CONFIG.caixaPrincipal, listas[k].slice(0, 40)).map(resumoMsg);
    });
    var dia = Utilities.formatDate(new Date(ini), 'America/Sao_Paulo', 'yyyy-MM-dd');
    gravar(COBERTURA, dia, {
      dia: dia, total: total.length, conferencia: c.conferencia, descartados: c.descartados,
      enviadosPorVoce: c.enviadosPorVoce, spam: c.spam, lixeira: c.lixeira, semDestino: c.semDestino,
      listaSpam: det.spam, listaLixeira: det.lixeira, listaSemDestino: det.semDestino,
      atualizadoEm: new Date()
    });
    semDestinoTotal += c.semDestino;
  }
  return semDestinoTotal;
}

// ======================================================================
// Procurar e-mail (pedido do dono pelo portal, com o link do Gmail)
// ======================================================================

// Para cada pedido, lê o e-mail na caixa principal e grava onde ele está e por quê. Se ele não está na
// conferência, passa a constar nos Descartados (com o motivo), para o botão "Trazer para a conferência" funcionar.
function atenderBuscas() {
  var feitos = 0;
  consultar(filtroCampo('status', 'EQUAL', 'pedido'), 30, BUSCAS).forEach(function(b) {
    var id = b._id, r = { status: 'feito', atendidoEm: new Date() };
    var m = /^[0-9a-f]{16}$/.test(id) ? gmail(CONFIG.caixaPrincipal, 'messages/' + id, { format: 'metadata', metadataHeaders: CABECALHOS }) : null;
    if (!m) {
      r.achou = false;
      r.explicacao = 'Este e-mail não existe na caixa ' + CONFIG.caixaPrincipal + '. O link provavelmente é de outra conta do Gmail ' +
                     '(o "u/0", "u/1" do link é a ordem das contas no navegador), ou o e-mail foi apagado de vez.';
      atualizar(BUSCAS, id, r); feitos++; return;
    }
    m = paraMensagem(m);
    var rot = m.rotulos, de = separarRemetente(m.h['from']), c = classificar(m);
    r.achou = true;
    r.resumo = resumoMsg(m);
    r.cc = (m.h['cc'] || '').slice(0, 300);
    r.rotulos = rot.slice(0, 30);
    var conf = fs('get', '/' + COLECAO + '/' + id);
    if (conf.codigo === 200) {
      r.ondeEsta = 'conferencia';
    } else {
      var motivo, detalhe;
      if (rot.indexOf('SPAM') >= 0) { motivo = 'spam'; detalhe = 'O Gmail mandou este e-mail para o Spam.'; }
      else if (rot.indexOf('TRASH') >= 0) { motivo = 'lixeira'; detalhe = 'Este e-mail está na Lixeira (alguém apagou).'; }
      else if (rot.indexOf('SENT') >= 0 || de.email === CONFIG.caixaPrincipal) { motivo = 'enviadoPorVoce'; detalhe = 'Foi enviado por você (' + CONFIG.caixaPrincipal + ').'; }
      else if (c.motivo) { motivo = c.motivo; detalhe = c.detalhe; }
      else if (de.email.slice(-CONFIG.dominio.length - 1) === '@' + CONFIG.dominio) { motivo = 'interno'; detalhe = 'Enviado por colega do escritório — até 10/12/2026 esses e-mails ficavam fora da conferência.'; }
      else { motivo = 'foraDoPeriodo'; detalhe = 'Chegou antes de o robô passar a olhar este período (o robô registra o que chegou nos últimos ' + CONFIG.diasNovos + ' dias).'; }
      r.ondeEsta = 'fora';
      r.motivo = motivo;
      r.explicacao = detalhe;
      criarVarios(DESCARTES, [{ id: id, dados: { recebidoEm: new Date(m.internalDate), deNome: de.nome.slice(0, 150), deEmail: de.email.slice(0, 150),
        assunto: (m.h['subject'] || '(sem assunto)').slice(0, 300), para: (m.h['to'] || '').slice(0, 300), cc: (m.h['cc'] || '').slice(0, 300),
        motivo: motivo, motivoDetalhe: String(detalhe || '').slice(0, 200), porBusca: true } }]);
    }
    atualizar(BUSCAS, id, r);
    feitos++;
  });
  return feitos;
}

// ======================================================================
// Arquivo do condomínio (28/12/2026): tudo o que o condominio@ já recebeu e enviou, desde o início, guardado para
// leitura no portal (aba "Arquivo do condomínio" da Conferência). Só leitura: ninguém muda nada por lá.
// Quem lê: o dono e CONFIG.arquivo.leitores (o robô grava a lista em emailsArquivoAcesso/{caixa}; as regras consultam).
//   emailsArquivo/{caixa}/msgs/{id}   — data, sentido (recebido/enviado), de, para, cc, assunto, trecho, anexos, palavras
//   emailsArquivo/{caixa}/textos/{id} — o texto inteiro (até 30 mil caracteres)
// id = (9000000000000 − data em ms, com 13 dígitos) + '-' + id do Gmail: em ordem de id, o mais novo vem primeiro.
// arquivarTudo(): rodar pelo editor UMA vez. Ele guarda o que der em ~4 min e se reagenda a cada 30 min, semana por
// semana, do mais novo ao mais antigo, até antes do Gmail existir; aí apaga o próprio acionador. Depois disso, cada
// conferirAgora guarda os novos dos últimos 3 dias. O que já está guardado nunca é regravado.
// ======================================================================

var ARQ_PISO = 1080777600;   // 01/04/2004 (início do Gmail): mais antigo do que isso não há o que procurar
var ARQ_SEMANA = 7 * 86400;
var ARQ_RODADA_MS = 240000;   // tempo de cada rodada do arquivarTudo (o Apps Script corta em 6 min)

function arqCaixa() {
  return CONFIG.caixas.filter(function(c) { return c.id === CONFIG.arquivo.caixa; })[0];
}
function arqBusca() {
  var e = arqCaixa().endereco;
  return '{to:' + e + ' cc:' + e + ' bcc:' + e + ' from:' + e + ' deliveredto:' + e + '} -in:chats -in:drafts';
}
function idArquivo(ms, gmailId) {
  var n = String(9000000000000 - ms);
  while (n.length < 13) n = '0' + n;
  return n + '-' + gmailId;
}

function arquivarTudo() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('ARQ_CONCLUIDO')) {
    apagarAcionador('arquivarTudo');
    Logger.log('O arquivo já está completo (desde ' + props.getProperty('ARQ_CONCLUIDO') + '). Os novos entram a cada conferirAgora.');
    return;
  }
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(2000)) { Logger.log('Outra rodada do arquivo ainda está trabalhando.'); return; }
  try {
    var agora = Math.floor(Date.now() / 1000);
    if (!props.getProperty('ARQ_INICIO')) {
      props.setProperty('ARQ_INICIO', String(agora));
      props.setProperty('ARQ_FIM', String(agora + 60));
      props.setProperty('ARQ_PASSO', String(ARQ_SEMANA));
      props.setProperty('ARQ_TOTAL', '0');
    }
    // ~4 min a cada 30 min = ~3 h/dia de execução, abaixo do limite diário do Apps Script (6 h/dia no Workspace),
    // para sobrar folga à conferência de hora em hora
    var ate = Date.now() + ARQ_RODADA_MS, feitos = 0, acabou = false;
    while (Date.now() < ate) {
      var fim = +props.getProperty('ARQ_FIM'), passo = +props.getProperty('ARQ_PASSO') || ARQ_SEMANA;
      if (fim <= ARQ_PISO) { acabou = true; break; }
      var ini = Math.max(ARQ_PISO, fim - passo);
      var r = arquivarJanela(ini, fim, ate);
      feitos += r.feitos;
      if (!r.completa) break;
      // semana sem nada: a próxima janela dobra (até 1 ano); com e-mails, volta a ser de uma semana
      props.setProperty('ARQ_FIM', String(ini));
      props.setProperty('ARQ_PASSO', String(r.total ? ARQ_SEMANA : Math.min(passo * 2, 365 * 86400)));
    }
    var total = (+props.getProperty('ARQ_TOTAL') || 0) + feitos;
    props.setProperty('ARQ_TOTAL', String(total));
    if (acabou) {
      props.setProperty('ARQ_CONCLUIDO', new Date().toISOString());
      apagarAcionador('arquivarTudo');
    } else if (!temAcionador('arquivarTudo')) {
      ScriptApp.newTrigger('arquivarTudo').timeBased().everyMinutes(30).create();
    }
    var antigo = +props.getProperty('ARQ_MAIS_ANTIGO');
    gravarAcessoArquivo({ concluido: acabou, total: total, ate: new Date(Math.max(ARQ_PISO, +props.getProperty('ARQ_FIM')) * 1000),
                          maisAntigo: antigo ? new Date(antigo) : null });
    Logger.log('Arquivo: ' + feitos + ' e-mail(s) guardados nesta rodada; ' + total + ' no total; ' +
      (acabou ? 'COMPLETO.' : 'já chegou a ' + Utilities.formatDate(new Date(+props.getProperty('ARQ_FIM') * 1000), 'America/Sao_Paulo', 'dd/MM/yyyy') + ' (continua em 30 min).'));
  } finally {
    trava.releaseLock();
  }
}

// Chamado de hora em hora pelo conferirAgora, depois que o arquivo começou: guarda os e-mails dos últimos 3 dias.
function arquivarNovos() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ARQ_INICIO')) return 0;
  var agora = Math.floor(Date.now() / 1000);
  var r = arquivarJanela(agora - 3 * 86400, agora + 60, Date.now() + 90000);
  if (r.feitos) props.setProperty('ARQ_TOTAL', String((+props.getProperty('ARQ_TOTAL') || 0) + r.feitos));
  gravarAcessoArquivo({ total: +props.getProperty('ARQ_TOTAL') || 0 });
  return r.feitos;
}

// Guarda os e-mails da caixa entre ini e fim (segundos), pulando os já guardados. Se o tempo acabar no meio,
// devolve completa: false (a mesma janela é retomada na rodada seguinte).
function arquivarJanela(ini, fim, ate) {
  var ids = listarIds(arqBusca() + ' after:' + (ini - 1) + ' before:' + (fim + 1));
  if (!ids.length) return { completa: true, feitos: 0, total: 0 };
  var ja = idsJaArquivados(ini - 1, fim + 1);
  var faltam = ids.filter(function(id) { return !ja[id]; });
  var feitos = 0;
  for (var i = 0; i < faltam.length; i += 50) {
    if (Date.now() > ate) return { completa: false, feitos: feitos, total: ids.length };
    feitos += arquivarMensagens(faltam.slice(i, i + 50));
  }
  return { completa: true, feitos: feitos, total: ids.length };
}

// Ids do Gmail já guardados entre ini e fim (segundos): busca pela faixa de ids (que seguem a data), só o campo gmailId.
function idsJaArquivados(ini, fim) {
  var cx = arqCaixa().id;
  var base = 'projects/' + CONFIG.projetoFirestore + '/databases/(default)/documents/' + ARQUIVO + '/' + cx + '/msgs/';
  var q = { structuredQuery: {
    from: [{ collectionId: 'msgs' }],
    select: { fields: [{ fieldPath: 'gmailId' }] },
    where: { compositeFilter: { op: 'AND', filters: [
      { fieldFilter: { field: { fieldPath: '__name__' }, op: 'GREATER_THAN_OR_EQUAL', value: { referenceValue: base + idArquivo(fim * 1000, '') } } },
      { fieldFilter: { field: { fieldPath: '__name__' }, op: 'LESS_THAN_OR_EQUAL', value: { referenceValue: base + idArquivo(ini * 1000, '~') } } }
    ] } }
  } };
  var r = fs('post', '/' + ARQUIVO + '/' + cx + ':runQuery', q);
  if (r.codigo !== 200) throw new Error('Firestore (arquivo): ' + r.codigo + ' ' + r.corpo.slice(0, 300));
  var ja = {};
  JSON.parse(r.corpo).forEach(function(x) {
    if (x.document) { var f = x.document.fields || {}; ja[f.gmailId ? f.gmailId.stringValue : x.document.name.split('-').pop()] = true; }
  });
  return ja;
}

// Lê cada e-mail inteiro uma vez e grava o texto e depois o cabeçalho (o cabeçalho marca o e-mail como guardado).
function arquivarMensagens(ids) {
  var cx = arqCaixa().id, msgs = [], textos = [], props = PropertiesService.getScriptProperties();
  var antigo = +props.getProperty('ARQ_MAIS_ANTIGO') || Infinity;
  lerMensagens(CONFIG.caixaPrincipal, ids, 'full').forEach(function(m) {
    var id = idArquivo(m.internalDate, m.id);
    if (m.internalDate < antigo) antigo = m.internalDate;
    var texto = textoCompleto(m.payload) || limparTrecho(m.snippet);
    msgs.push({ id: id, dados: docArquivo(m, texto) });
    textos.push({ id: id, dados: { texto: texto, gmailId: m.id } });
  });
  criarVarios(ARQUIVO + '/' + cx + '/textos', textos, 40);
  var n = criarVarios(ARQUIVO + '/' + cx + '/msgs', msgs);
  if (antigo < Infinity) props.setProperty('ARQ_MAIS_ANTIGO', String(antigo));
  return n;
}

function docArquivo(m, texto) {
  var de = separarRemetente(m.h['from']), e = arqCaixa().endereco;
  var enviado = (m.rotulos || []).indexOf('SENT') >= 0 || de.email === e;
  var anexos = [];
  (function andar(p) {
    if (!p) return;
    if (p.filename && anexos.length < 30) anexos.push({ nome: String(p.filename).slice(0, 200), tamanho: +(p.body && p.body.size) || 0 });
    (p.parts || []).forEach(andar);
  })(m.payload);
  var assunto = (m.h['subject'] || '(sem assunto)').slice(0, 300), trecho = limparTrecho(m.snippet);
  return {
    data: new Date(m.internalDate), gmailId: m.id, threadId: m.threadId || '',
    sentido: enviado ? 'enviado' : 'recebido',
    deNome: de.nome.slice(0, 150), deEmail: de.email.slice(0, 150),
    para: (m.h['to'] || '').slice(0, 1000), cc: (m.h['cc'] || '').slice(0, 1000),
    assunto: assunto, trecho: trecho, anexos: anexos,
    auto: !enviado && !!automatico(m.h, de.email),
    // cabeçalhos primeiro (sempre cabem), depois os nomes dos anexos e o texto (já com a senha escondida)
    palavras: palavrasBusca([assunto, de.nome, de.email, m.h['to'], m.h['cc'], trecho,
                             anexos.map(function(a) { return a.nome; }).join(' '), texto || ''].join(' ')),
    arquivadoEm: new Date()
  };
}

// Palavras para a busca do portal: minúsculas, sem acento, 3+ letras; e-mails também em partes (nome, domínio).
// Até LIMITE_PALAVRAS por e-mail (o que passar disso no fim de um texto longo fica fora da busca).
// O portal normaliza o que a pessoa digita do mesmo jeito.
var LIMITE_PALAVRAS = 300;
var ACENTOS = { 'á': 'a', 'à': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e', 'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
                'ó': 'o', 'ò': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u', 'ç': 'c', 'ñ': 'n' };
function palavrasBusca(s) {
  var vistas = {}, lista = [];
  var por = function(w) { if (w.length >= 3 && w.length <= 60 && !vistas[w] && lista.length < LIMITE_PALAVRAS) { vistas[w] = 1; lista.push(w); } };
  String(s || '').toLowerCase().replace(/[áàâãäéèêëíìîïóòôõöúùûüçñ]/g, function(c) { return ACENTOS[c]; })
    .split(/[^a-z0-9@._-]+/).forEach(function(w) {
      w = w.replace(/^[._@-]+|[._@-]+$/g, '');
      if (!w) return;
      por(w);
      if (/[@._-]/.test(w)) w.split(/[@._-]+/).forEach(por);
    });
  return lista;
}

// Texto inteiro do e-mail (com o histórico citado e o encaminhado), só escondendo o que vier depois de "senha:".
function textoCompleto(payload) {
  var p = partesTexto(payload);
  var t = p.plano.length ? p.plano.join('\n') : htmlParaTexto(p.html.join('\n'), true);
  t = String(t || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  t = t.replace(/((?:senha|password|token)\s*[:=]\s*)\S+/gi, '$1•••');
  return t.length > LIMITE_TEXTO_ARQUIVO ? t.slice(0, LIMITE_TEXTO_ARQUIVO) + '…' : t;
}

// Grava (mescla) quem lê o arquivo e a situação dele, para o portal.
function gravarAcessoArquivo(dados) {
  var d = { leitores: CONFIG.arquivo.leitores, endereco: arqCaixa().endereco, atualizadoEm: new Date() };
  Object.keys(dados || {}).forEach(function(k) { d[k] = dados[k]; });
  mesclar(ARQ_ACESSO, CONFIG.arquivo.caixa, d);
}

function temAcionador(funcao) {
  return ScriptApp.getProjectTriggers().some(function(t) { return t.getHandlerFunction() === funcao; });
}
function apagarAcionador(funcao) {
  ScriptApp.getProjectTriggers().forEach(function(t) { if (t.getHandlerFunction() === funcao) ScriptApp.deleteTrigger(t); });
}

// ======================================================================
// Utilidades
// ======================================================================

function cabecalhos(m) {
  var h = {};
  ((m.payload && m.payload.headers) || []).forEach(function(x) {
    var k = x.name.toLowerCase();
    h[k] = h[k] ? h[k] + ', ' + x.value : x.value;
  });
  return h;
}

function separarRemetente(s) {
  s = String(s || '');
  var m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(s);
  if (m) return { nome: m[1].trim() || m[2].trim(), email: m[2].trim().toLowerCase() };
  return { nome: s.trim(), email: s.trim().toLowerCase() };
}

// O trecho fica guardado no portal: corta e esconde o que parecer senha ou código de acesso.
function limparTrecho(s) {
  return String(s || '')
    .replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/((?:senha|password|c[óo]digo|token|pin)\s*[:=]?\s*)\S+/gi, '$1•••')
    .slice(0, 220);
}

// Texto legível de uma mensagem: prefere text/plain, cai para o HTML sem tags; ignora anexos.
function textoDaMensagem(payload) {
  var p = partesTexto(payload);
  return limparCorpo(p.plano.length ? p.plano.join('\n') : htmlParaTexto(p.html.join('\n')));
}
function partesTexto(payload) {
  var plano = [], html = [];
  (function andar(p) {
    if (!p || p.filename) return;
    var tipo = String(p.mimeType || '').toLowerCase();
    if (p.body && p.body.data) {
      if (tipo === 'text/plain') plano.push(decodificarParte(p));
      else if (tipo === 'text/html') html.push(decodificarParte(p));
    }
    (p.parts || []).forEach(andar);
  })(payload);
  return { plano: plano, html: html };
}

function decodificarParte(p) {
  var dados = p.body.data;
  while (dados.length % 4) dados += '=';
  var bytes = Utilities.base64DecodeWebSafe(dados);
  var ct = ((p.headers || []).filter(function(h) { return h.name.toLowerCase() === 'content-type'; })[0] || {}).value || '';
  var cs = (/charset="?([\w-]+)/i.exec(ct) || [])[1] || 'UTF-8';
  try { return Utilities.newBlob(bytes).getDataAsString(cs); } catch (e) { return Utilities.newBlob(bytes).getDataAsString(); }
}

// completo (arquivo): mantém o histórico citado.
function htmlParaTexto(h, completo) {
  h = String(h || '').replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '');
  if (!completo) h = h.replace(/<div[^>]*class="?gmail_quote[\s\S]*$/i, '').replace(/<blockquote[\s\S]*?<\/blockquote>/gi, '');
  return h
    .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, function(m, n) { return String.fromCharCode(+n); }).replace(/&amp;/g, '&');
}

// Corta o histórico citado ("Em … escreveu:", "-----Mensagem original-----", linhas com ">"), limpa e limita o tamanho.
function limparCorpo(t) {
  t = '\n' + String(t || '').replace(/\r\n?/g, '\n');
  var marcas = [
    /\n[ \t>]*(Em|On)\s[\s\S]{0,250}?(escreveu|wrote)\s*:/i,
    /\n[ \t]*-{2,}\s*(Mensagem original|Original Message|Forwarded message|Mensagem encaminhada)/i,
    /\n[ \t]*_{5,}[ \t]*\n[ \t]*(De|From)\s*:/i,
    /\n[ \t]*\*?(De|From)\s*:\*?[^\n]*\n[ \t]*\*?(Enviad[oa]|Sent|Data|Date)\s*:/i
  ];
  var corte = t.length;
  marcas.forEach(function(re) { var m = re.exec(t); if (m && m.index < corte) corte = m.index; });
  t = t.slice(0, corte).split('\n').filter(function(l) { return !/^\s*>/.test(l); }).join('\n');
  t = t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  t = t.replace(/((?:senha|password|c[óo]digo|token|pin)\s*[:=]?\s*)\S+/gi, '$1•••');
  return t.length > LIMITE_TEXTO ? t.slice(0, LIMITE_TEXTO) + '…' : t;
}

function qs(p) {
  return Object.keys(p).filter(function(k) { return p[k] !== undefined && p[k] !== null; }).map(function(k) {
    return [].concat(p[k]).map(function(v) { return encodeURIComponent(k) + '=' + encodeURIComponent(v); }).join('&');
  }).join('&');
}

function gmail(usuario, caminho, params) {
  if (CONFIG.caixasLiberadas.indexOf(usuario) < 0) throw new Error('Caixa não liberada para o robô: ' + usuario);
  var url = 'https://gmail.googleapis.com/gmail/v1/users/me/' + caminho + (params ? '?' + qs(params) : '');
  var r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + token(ESCOPO_GMAIL, usuario) }, muteHttpExceptions: true });
  var c = r.getResponseCode();
  if (c === 404) return null;
  if (c !== 200) throw new Error('Gmail (' + usuario + ') ' + caminho + ': ' + c + ' ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText());
}

// Token de acesso da conta de serviço; com "usuario", age em nome dele (delegação em todo o domínio).
function token(escopo, usuario) {
  var cache = CacheService.getScriptCache();
  var chaveCache = 'tk|' + escopo + '|' + (usuario || '');
  var t = cache.get(chaveCache);
  if (t) return t;
  var k = chaveServico();
  var agora = Math.floor(Date.now() / 1000);
  var corpo = { iss: k.client_email, scope: escopo, aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600 };
  if (usuario) corpo.sub = usuario;
  var b64 = function(x) {
    var bytes = typeof x === 'string' ? Utilities.newBlob(x).getBytes() : x;
    return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
  };
  var entrada = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' })) + '.' + b64(JSON.stringify(corpo));
  var assinatura = b64(Utilities.computeRsaSha256Signature(entrada, k.private_key));
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: entrada + '.' + assinatura },
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) {
    throw new Error('Acesso negado para ' + (usuario || 'o Firestore') + ': ' + r.getContentText().slice(0, 300) +
      (usuario ? ' — confira a delegação em admin.google.com (ID do cliente e escopo gmail.readonly).' : ''));
  }
  t = JSON.parse(r.getContentText()).access_token;
  cache.put(chaveCache, t, 3000);
  return t;
}

function chaveServico() {
  var bruto = PropertiesService.getScriptProperties().getProperty('CHAVE_JSON');
  if (!bruto) throw new Error('Falta a propriedade CHAVE_JSON (Configurações do projeto › Propriedades do script).');
  return JSON.parse(bruto);
}

// ---------- Firestore (REST) ----------

var FS_BASE = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.projetoFirestore + '/databases/(default)/documents';

function fs(metodo, caminho, corpo) {
  var op = { method: metodo, headers: { Authorization: 'Bearer ' + token(ESCOPO_FIRESTORE) }, muteHttpExceptions: true };
  if (corpo) { op.contentType = 'application/json'; op.payload = JSON.stringify(corpo); }
  var r = UrlFetchApp.fetch(FS_BASE + caminho, op);
  return { codigo: r.getResponseCode(), corpo: r.getContentText() };
}

function paraFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: v.length ? { values: v.map(paraFs) } : {} };
  if (typeof v === 'object') return { mapValue: campos(v) };
  return { stringValue: String(v) };
}

function deFs(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return +v.integerValue;
  if ('doubleValue' in v) return v.doubleValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(deFs);
  if ('mapValue' in v) { var o = {}; var f = v.mapValue.fields || {}; Object.keys(f).forEach(function(k) { o[k] = deFs(f[k]); }); return o; }
  return null;
}

function campos(o) {
  var f = {};
  Object.keys(o).forEach(function(k) { f[k] = paraFs(o[k]); });
  return { fields: f };
}

function filtroCampo(campo, op, valor) {
  return { fieldFilter: { field: { fieldPath: campo }, op: op, value: paraFs(valor) } };
}

function consultar(onde, limite, colecao) {
  var q = { from: [{ collectionId: colecao || COLECAO }] };
  if (onde) q.where = onde;
  if (limite) q.limit = limite;
  var r = fs('post', ':runQuery', { structuredQuery: q });
  if (r.codigo !== 200) throw new Error('Firestore (consulta): ' + r.codigo + ' ' + r.corpo.slice(0, 300));
  return JSON.parse(r.corpo).filter(function(x) { return x.document; }).map(function(x) {
    var d = { _id: x.document.name.split('/').pop() };
    Object.keys(x.document.fields || {}).forEach(function(k) { d[k] = deFs(x.document.fields[k]); });
    return d;
  });
}

// Cria em lotes, só os que ainda não existem (nunca sobrescreve o responsável trocado no portal).
// Devolve quantos foram criados.
function criarVarios(colecao, itens, porVez) {
  var criados = 0, n = porVez || 200;
  var prefixo = 'projects/' + CONFIG.projetoFirestore + '/databases/(default)/documents/' + colecao + '/';
  for (var i = 0; i < itens.length; i += n) {
    var writes = itens.slice(i, i + n).map(function(it) {
      return { update: { name: prefixo + it.id, fields: campos(it.dados).fields }, currentDocument: { exists: false } };
    });
    var r = fs('post', ':batchWrite', { writes: writes });
    if (r.codigo !== 200) throw new Error('Firestore (criar): ' + r.codigo + ' ' + r.corpo.slice(0, 300));
    (JSON.parse(r.corpo).status || []).forEach(function(st) { if (!st.code) criados++; });
  }
  return criados;
}

function atualizar(colecao, id, dados) {
  var mascara = Object.keys(dados).map(function(k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
  var r = fs('patch', '/' + colecao + '/' + encodeURIComponent(id) + '?' + mascara + '&currentDocument.exists=true', campos(dados));
  if (r.codigo !== 200) throw new Error('Firestore (atualizar): ' + r.codigo + ' ' + r.corpo.slice(0, 300));
}

// Grava só os campos informados, criando o documento se ainda não existir.
function mesclar(colecao, id, dados) {
  var mascara = Object.keys(dados).map(function(k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
  var r = fs('patch', '/' + colecao + '/' + encodeURIComponent(id) + '?' + mascara, campos(dados));
  if (r.codigo !== 200) throw new Error('Firestore (mesclar): ' + r.codigo + ' ' + r.corpo.slice(0, 300));
}

function gravar(colecao, id, dados) {
  var r = fs('patch', '/' + colecao + '/' + encodeURIComponent(id), campos(dados));
  if (r.codigo !== 200) throw new Error('Firestore (gravar): ' + r.codigo + ' ' + r.corpo.slice(0, 300));
}
