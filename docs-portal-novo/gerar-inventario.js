// Gera inventario-funcional.md e mapeamento-de-rotas.md a partir da configuração REAL da barra lateral
// (assets/layout-menu.js: MENU, DESTINOS, SO_PROMOVIDOS) + itens transversais levantados no código (index.html).
// Uso: node docs-portal-novo/gerar-inventario.js
const fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const js = fs.readFileSync(path.join(raiz, 'assets', 'layout-menu.js'), 'utf8');
const pegar = (ini, fim) => { const i = js.indexOf(ini); const j = js.indexOf(fim, i); return eval('(' + js.slice(i + ini.length - 1, j + fim.length - 1) + ')'); };
const MENU = pegar('var MENU = [', '\n  ];');
const DESTINOS = pegar('var DESTINOS = {', '\n  };');
const ICONES = {}; (fs.readFileSync(path.join(raiz, 'assets', 'glass', 'glass.js'), 'utf8').match(/var ICONE = \{([\s\S]*?)\};/)[1].match(/'([^']+)': '([^']+)'/g) || [])
  .forEach(p => { const m = /'([^']+)': '([^']+)'/.exec(p); ICONES[m[1]] = m[2]; });
const ARQ = f => 'tools/' + f + '/index.html';
const RESTRITO = { 'gestao|colaboradores': 'admin ou permissão de Colaboradores (gestão)', 'gestao|holerites': 'admin ou permissão de Colaboradores (gestão)',
  'gestao|senhas': 'permissão de Senhas (cadastro da Gestão)', 'condominios|sessoes': 'liberação explícita de Sessões de Julgamento (Editar abas)',
  'numeros-escritorio|clientes': 'sub-aba restrita (Editar abas)', 'numeros-escritorio|juizo': 'sub-aba restrita (Editar abas)', 'numeros-escritorio|efetividade': 'sub-aba restrita (Editar abas)',
  'remuneracao': 'restrita ao sócio administrador (e-mail travado nas regras)', 'contratos': 'aba liberada + regras de contratos', 'admin-seguranca': 'somente administrador' };
const NOMES_ATUAIS = { peticoes: 'Formatador (cadastro antigo: Petições)', contratos: 'Contratos (alias: Contratos e Propostas)', 'agenda-teste': 'Agenda (teste)', 'minhas-anotacoes': 'Minhas Anotações',
  gmail: 'E-mail', 'conferencia-emails': 'Conferência de E-mails', 'matriz-demandas': 'Matriz de Demandas', calculadoras: 'Calculadoras', 'assistente-ia': 'Assistente IA', sistemas: 'Sistemas',
  documentos: 'Documentos', chat: 'Chat', treinamentos: 'Treinamentos', pop: 'POPs', 'academia-teste': 'Academia FB', noticias: 'Notícias', organograma: 'Organograma',
  aniversariantes: 'Aniversariantes', sugestoes: 'Sugestões', 'numeros-escritorio': 'Números do Escritório', remuneracao: 'Remuneração', 'monitor-pcs': 'Painel dos Computadores',
  'admin-seguranca': 'Migração de segurança', condominios: 'Condomínios', gestao: 'Gestão' };
const TESTADO = { 'documentos': 'teste automatizado (emulador): abre grade; favorito; endereço', 'documentos|procuracao': 'teste: favorito e busca abrem o modelo',
  'documentos|recibo': 'teste: troca de modelo atualiza endereço; voltar/avançar', 'documentos|cobrancas': 'teste: abre sozinho em Gestão; voltar reabre',
  'condominios|sessoes': 'teste: abre dentro de Condomínios (#condominios/sessoes)', 'condominios|consultar': 'teste: volta de Sessões para Consultar Clientes',
  'condominios|notificacao': 'captura + teste de favorito de item promovido', 'condominios|notificacao.prontas': 'captura (favorito abre a sub-aba)',
  'gestao|colaboradores': 'teste: membro sem permissão não vê; captura', 'minhas-anotacoes': 'captura', 'agenda-teste': 'captura', 'conferencia-emails': 'captura (dados não carregaram no emulador saturado)', '__admin__': 'captura' };
const linhas = [], rotas = [];
const slug = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
MENU.forEach(c => c.itens.forEach(it => {
  if (it.admin) {
    linhas.push(['admin', 'Administração', '/#administracao', c.rot, 'Administração', '—', 'somente administrador', 'index.html (#admin-view)', 'Usuários, Abas (cadastro, ordem, sub-abas, editar abas por usuário)', TESTADO.__admin__]);
    rotas.push(['/#administracao', '/novo/#administracao', c.rot + ' › Administração', 'somente administrador']);
    ['Usuários', 'Abas'].forEach(n => linhas.push(['admin.' + slug(n), n, '/#administracao (sub-aba)', c.rot, 'Administração', n, 'somente administrador', 'index.html (.admin-subtabs)', n === 'Usuários' ? 'criar, editar tipo/abas, senha temporária, data de entrada, pendentes' : 'criar, renomear, ordenar (arrastar ou número), sub-abas, excluir', 'captura']));
    return;
  }
  const chave = it.f + (it.d ? '|' + it.d : '');
  const nome = it.rot || NOMES_ATUAIS[it.f] || it.f;
  const perm = RESTRITO[chave] || RESTRITO[it.f] || 'aba "' + (NOMES_ATUAIS[it.f] || it.f) + '" liberada no cadastro do usuário';
  const rotaNova = '/novo/#' + (it.d ? slug(NOMES_ATUAIS[it.f] || it.f) + '/' + it.d : slug(NOMES_ATUAIS[it.f] || it.f));
  linhas.push([chave, nome, '/#' + slug(NOMES_ATUAIS[it.f] || it.f) + (it.d ? ' (sub-aba ' + it.d + ')' : ''), c.rot, nome, it.d ? it.d : '—', perm, ARQ(it.f), 'ícone ' + (ICONES[chave] || ICONES[it.f] || 'folder'), TESTADO[chave] || TESTADO[it.f] || 'inspeção de código + varredura visual (2 temas)']);
  rotas.push(['/#' + slug(NOMES_ATUAIS[it.f] || it.f) + (it.d ? ' › ' + it.d : ''), rotaNova, c.rot + ' › ' + nome, perm]);
  const ds = DESTINOS[it.f]; if (!ds) return;
  (ds.nav || ds.sel || []).forEach(d => {
    const id = d[0]; if (it.d && !(id === it.d || id.indexOf(it.d + '.') === 0)) return;
    if (!it.d && MENU.some(cc => cc.itens.some(o => o.f === it.f && o.d && (id === o.d || id.indexOf(o.d + '.') === 0)))) return;
    if (it.d && id === it.d) return;
    const sub = ds.sel ? d[3] : '';
    linhas.push([it.f + '|' + id, d[1], '/#' + slug(NOMES_ATUAIS[it.f] || it.f) + ' (dentro da página)', c.rot, nome, d[1] + ' (sub-aba dentro da página)', sub ? 'sub-aba restrita (Editar abas)' : perm, ARQ(ds.pagina && ds.pagina[id.split('.')[0]] ? ds.pagina[id.split('.')[0]] : it.f), ds.nav ? 'abre por window.fbNav da ferramenta' : 'abre pelo botão real ' + d[2], TESTADO[it.f + '|' + id] || 'configuração + busca interna']);
    rotas.push(['(sub-aba) ' + d[1], '/novo/#' + slug(NOMES_ATUAIS[it.f] || it.f) + '/' + id, c.rot + ' › ' + nome + ' › ' + d[1], sub ? 'sub-aba restrita' : perm]);
  });
}));
const EXTRA = [
  ['inicio', 'Visão geral', '/ (tela inicial)', 'Início', 'Visão geral', '—', 'todos que entram no /novo/ (administrador)', 'assets/layout-visao-geral.js', 'indicadores, agenda de hoje, ferramentas, comunicado, gráfico 7/15/30 e Todas/Minhas/Prazo fatal, resumo, tabela de situação, e-mails respondidos, 4 avisos, saúde', 'capturas 2 temas, 1024/1440/375'],
  ['favoritos', 'Favoritos pessoais', '— (novo)', 'Favoritos', '—', 'ferramenta ou destino interno', 'por usuário (perfis/{uid}.navFavoritos); não concedem acesso', 'assets/layout-menu.js', 'estrela, confirmar, remover, mover para cima/baixo', 'testes: gravar, sem duplicar, outra sessão, revogação'],
  ['contratos|historico', 'Histórico de contratos', '/#contratos › histórico', 'Jurídico', 'Contratos e Propostas', 'Histórico (página própria)', 'aba Contratos', 'tools/contratos/historico.html', 'consultar e reaproveitar', 'inspeção de código'],
  ['documentos|historico', 'Histórico de documentos', '/#documentos › Ver todos', 'Jurídico', 'Documentos', 'Histórico (aba "Histórico" na grade abre a página)', 'aba Documentos', 'tools/documentos/historico.html', 'consultar e reaproveitar', 'inspeção de código'],
  ['peticoes|historico', 'Histórico do Formatador', '/#peticoes › histórico', 'Jurídico', 'Formatador', 'Histórico (página própria)', 'aba Formatador', 'tools/peticoes/historico.html', 'consultar', 'inspeção de código'],
  ['calculadoras|historico', 'Histórico (Calculadoras)', '—', 'Jurídico', 'Calculadoras', 'NÃO EXISTE como aba no código atual (há menções dentro dos painéis)', '—', 'tools/calculadoras/index.html', 'nada criado (não inventar)', 'inspeção de código'],
  ['cobrancas|planilha', 'Planilha do Asaas', '/#documentos?tipo=cobrancas', 'Gestão', 'Relatório de Cobranças', 'forma interna', 'aba Documentos', 'tools/cobrancas/index.html', 'importar, selecionar vencidos, abatimentos, gerar', 'inspeção de código'],
  ['cobrancas|manual', 'Entrada manual', '/#documentos?tipo=cobrancas', 'Gestão', 'Relatório de Cobranças', 'forma interna', 'aba Documentos', 'tools/cobrancas/index.html', 'lançar débitos à mão', 'inspeção de código'],
  ['topo.busca', 'Pesquisa global', 'topo', 'Barra de ferramentas', '—', '—', 'respeita abas liberadas', 'index.html #global-search + layout-menu.js buscar()', 'abas, destinos internos, sem acento/maiúsculas', 'teste: busca encontra Procuração e filtra'],
  ['topo.tema', 'Tema claro/escuro', 'menu pessoal', 'Barra de identificação', '—', '—', 'todos', 'index.html applyTheme + glass.js', 'alternar; salvo em fb-portal-theme; sem escolha segue o sistema', 'capturas 2 temas'],
  ['topo.online', 'Pessoas online', 'topo', 'Barra de identificação', '—', '—', 'admin/gestor', 'index.html desenharOnline', 'avatares online', 'captura'],
  ['topo.sistemas', 'Sistemas liberados', 'topo', 'Barra de identificação', '—', '—', 'todos', 'index.html #sistemas-status-btn', 'todos/alguns/nenhum', 'inspeção'],
  ['topo.comunicados', 'Comunicados e ciência', 'topo', 'Barra de identificação', '—', '—', 'todos', 'comunicados.js', 'ciência obrigatória (modal)', 'observado no emulador (modal real)'],
  ['topo.mencoes', 'Menções da Agenda', 'topo', 'Barra de identificação', '—', '—', 'quem usa a Agenda (teste)', 'index.html #mencoes-btn', 'abrir atividade', 'inspeção'],
  ['topo.versao', 'Versão', 'topo', 'Barra de identificação', '—', '—', 'todos', 'index.html .version-tag', 'v271 (some < 1200px; fica no rodapé da Visão geral)', 'captura'],
  ['menu.perfil', 'Meu Perfil', 'menu pessoal', 'Menu pessoal', '—', '—', 'todos', 'tools/perfil', 'foto, nascimento, contatos, PIX', 'varredura visual'],
  ['menu.holerites', 'Meus holerites', 'menu pessoal', 'Menu pessoal', '—', '—', 'cada pessoa (CLT)', 'index.html', 'baixar os próprios', 'inspeção'],
  ['menu.logomarcas', 'Logomarcas e papéis de parede', 'menu pessoal', 'Menu pessoal', '—', '—', 'todos', 'index.html', 'baixar', 'inspeção'],
  ['menu.baixar', 'Baixar o sistema do escritório', 'menu pessoal', 'Menu pessoal', '—', '—', 'todos', 'index.html (app Windows, Verificador)', 'downloads', 'inspeção'],
  ['menu.voltar', 'Voltar ao portal atual', 'menu pessoal', 'Menu pessoal', '—', '—', 'admin', 'index.html', 'ir para /', 'inspeção'],
  ['menu.sair', 'Sair', 'menu pessoal', 'Menu pessoal', '—', '—', 'todos', 'index.html (signOut)', 'encerrar sessão', 'inspeção'],
  ['rodape.situacao', 'Estado real dos sistemas', 'menu (rodapé)', 'Rodapé da lateral', '—', '—', 'conforme dados que a pessoa lê', 'layout-visao-geral.js', 'agenda desatualizada / e-mails sem resposta / tudo em dia; Abrir', 'captura'],
  ['rodape.mini', 'Mini indicadores', 'menu (rodapé)', 'Rodapé da lateral', '—', '—', 'idem', 'layout-visao-geral.js', 'Agenda / E-mails / Tarefas', 'captura'],
  ['rodape.dados', 'Dados oficiais do escritório', 'globo do menu', 'Rodapé da lateral', '—', '—', 'todos (como hoje)', 'index.html #company-modal', 'CNPJ, OAB, contato, conta, copiar', 'inspeção (globo agora estático)'],
  ['assistente.painel', 'Assistente flutuante', '— (novo)', 'Barra de ferramentas', 'Assistente IA', 'painel', 'só quem tem a aba Assistente IA', 'glass.js (iframe da ferramenta real)', 'abrir, minimizar, fechar, Esc; estado por usuário', 'captura (no teste o conteúdo fica em branco por bloqueio de rede do teste)'],
  ['login.contrato', 'Barreira do contrato de associação', 'login', '—', '—', '—', 'conforme contrato-associacao.js', 'contrato-associacao.js', 'assinar; lembrete da Diretoria', 'observado no emulador (janela real)'],
  ['novo.trava', 'Restrição do /novo/ a administradores', '—', '—', '—', '—', 'admin', 'layout-visao-geral.js + ds-teste.js', 'demais perfis voltam ao portal atual', 'inspeção (mantida)']
];
const md = (cab, ls) => '| ' + cab.join(' | ') + ' |\n|' + cab.map(() => '---').join('|') + '|\n' + ls.map(l => '| ' + l.map(x => String(x).replace(/\|/g, '/')).join(' | ') + ' |').join('\n') + '\n';
const todos = EXTRA.slice(0, 2).concat(linhas, EXTRA.slice(2));
fs.writeFileSync(path.join(__dirname, 'inventario-funcional.md'),
  '# Inventário funcional — portal novo (/novo/), identidade Windows 11 / acrílico\n\nGerado de `assets/layout-menu.js` (configuração real por IDs) e de itens transversais levantados no código. ' + todos.length + ' linhas.\n' +
  'As permissões são as do portal atual (nada foi ampliado): o item só aparece quando a aba está liberada e, nos destinos internos, quando a própria ferramenta confirma (window.fbNav) ou o portal libera a sub-aba restrita.\n\n' +
  md(['ID estável', 'Nome atual', 'Rota atual (portal)', 'Categoria', 'Aba principal', 'Destino interno', 'Permissões', 'Componente/arquivo', 'Ações / observação', 'Validação'], todos));
fs.writeFileSync(path.join(__dirname, 'mapeamento-de-rotas.md'),
  '# Mapeamento de rotas — antigo → novo\n\nEndereço novo: `/novo/#<aba>/<destino>`. Recarregar, voltar/avançar, favorito e link direto abrem o mesmo destino. ' +
  'Links antigos continuam: `?tipo=cobrancas` em Documentos, `#condominios` (abre o primeiro item liberado), `?agenda=ID` da Agenda. O portal atual (`/`) não muda.\n\n' +
  md(['Rota antiga', 'Rota nova', 'Caminho no menu', 'Permissão'], rotas) +
  '\n## Reconciliação\n\n- Destinos na configuração (abas principais + internos): ' + rotas.length + '\n- Linhas do inventário (com itens transversais): ' + todos.length + '\n' +
  '- Divergências justificadas: Calculadoras › Histórico não existe no código (não foi criado); Suporte (botão da referência) não tem canal cadastrado no código (não foi criado); ' +
  'Contratos/Contratos e Propostas e Petições/Formatador são o mesmo destino (nome vem do cadastro de abas).\n');
console.log('inventário:', todos.length, 'linhas; rotas:', rotas.length);
