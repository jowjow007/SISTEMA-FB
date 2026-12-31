// Menu principal e tabela de rotas (compartilhados pelo app e pelos testes de fumaça).

// Agrupamento no padrão do Meu Dinheiro (visão geral, gestão do negócio, movimentações e caixa, metas,
// relatórios, cadastros), com as áreas próprias do escritório (honorários, importações, administração).
export const MENU = [
  // Painel no padrão do Rito (31/12/2026): uma tela com indicadores, gráficos e a lista; abre por padrão.
  { g: 'Painel', ic: 'wallet', itens: [
    ['painel', 'Financeiro'], ['painel-contratos', 'Contratos e recebimentos'], ['painel-despesas', 'Despesas']] },
  { g: 'Visão geral', ic: 'dashboard', itens: [
    ['dashboard', 'Visão geral'], ['resumo', 'Resumo financeiro'], ['alertas', 'Pendências e alertas']] },
  { g: 'Gestão do negócio', ic: 'briefcase', itens: [
    ['dre', 'DRE'], ['dfc', 'DFC'], ['balanco', 'Balanço patrimonial'], ['indicadores', 'Indicadores'], ['planejamento', 'Planejamento'],
    ['custos', 'Custos operacionais'], ['rentabilidade', 'Rentabilidade'], ['comparacao', 'Comparação entre períodos'], ['projecoes', 'Projeções'], ['simulacoes', 'Simulações']] },
  { g: 'Movimentações e caixa', ic: 'wallet', itens: [
    ['lancamentos', 'Lançamentos'], ['fluxo-caixa', 'Fluxo'], ['a-pagar-receber', 'A pagar e receber'], ['pagas-recebidas', 'Pagas e recebidas'],
    ['a-pagar', 'Contas a pagar'], ['a-receber', 'Contas a receber'], ['agenda', 'Agenda de pagamentos'], ['extrato', 'Extrato de contas'],
    ['transferencias', 'Transferências'], ['cartoes', 'Cartões de crédito'], ['conciliacao', 'Conciliação bancária']] },
  { g: 'Metas', ic: 'target', itens: [
    ['orcamento', 'Orçamento'], ['centros-custo', 'Centros'], ['metas-receita', 'Metas de receitas'], ['metas-despesa', 'Metas de despesas'], ['centros-resultado', 'Centros de resultado']] },
  { g: 'Relatórios', ic: 'bars', itens: [
    ['relatorios', 'Todos os relatórios'], ['rel-receitas', 'Receitas'], ['rel-despesas', 'Despesas'], ['rel-categorias', 'Categorias'], ['rel-clientes', 'Clientes'],
    ['rel-contratos', 'Contratos'], ['rel-profissionais', 'Profissionais'], ['rel-projetos', 'Projetos e processos'], ['rel-contas', 'Contas bancárias'],
    ['rel-inadimplencia', 'Inadimplência'], ['rel-conciliacao', 'Conciliação'], ['rel-auditoria', 'Auditoria financeira']] },
  { g: 'Clientes e honorários', ic: 'scale', itens: [
    ['clientes', 'Clientes'], ['contratos', 'Contratos de assessoria'], ['honorarios-avulsos', 'Honorários avulsos'], ['honorarios-exito', 'Honorários de êxito'],
    ['sucumbenciais', 'Honorários sucumbenciais'], ['parcelamentos', 'Parcelamentos'], ['reembolsos', 'Reembolsos'], ['inadimplencia', 'Cobranças e inadimplência'],
    ['repasses', 'Repasses de parceiros'], ['resultados-cliente', 'Resultados por cliente']] },
  { g: 'Inadimplência', ic: 'alert', itens: [
    ['inadimplentes-asaas', 'Inadimplentes (Asaas)']] },
  { g: 'Importar lançamentos', ic: 'plug', itens: [
    ['importacoes', 'Central de importações'], ['importar-asaas', 'Importar dados do Asaas'], ['importar-extratos', 'Importar extratos bancários'], ['importar-meudinheiro', 'Migrar do Meu Dinheiro'],
    ['extrato-asaas', 'Extrato Asaas'], ['cobrancas-asaas', 'Cobranças Asaas'], ['nao-conciliadas', 'Movimentações não conciliadas'], ['regras', 'Regras de preenchimento'],
    ['historico-importacoes', 'Histórico de importações'], ['config-integracoes', 'Configuração de integrações']] },
  { g: 'Cadastros', ic: 'folder', itens: [
    ['cad-categorias', 'Categorias'], ['cad-centros', 'Centros'], ['cad-contas', 'Contas'], ['cad-contatos', 'Contatos'], ['cad-formas', 'Formas de pagamento'],
    ['cad-projetos', 'Projetos'], ['cad-tags', 'Tags'], ['cad-clientes', 'Clientes'], ['cad-fornecedores', 'Fornecedores'], ['cad-colaboradores', 'Colaboradores'],
    ['cad-advogados', 'Advogados'], ['cad-parceiros', 'Parceiros'], ['cad-contratos', 'Contratos'], ['cad-empresas', 'Pessoas jurídicas'], ['patrimonio', 'Patrimônio']] },
  { g: 'Administração', ic: 'shield', itens: [
    ['documentos', 'Documentos'], ['fechamento', 'Fechamento mensal'], ['configuracoes', 'Configurações de utilização'], ['usuarios', 'Usuários e permissões'],
    ['aprovacoes', 'Aprovações'], ['auditoria', 'Auditoria'], ['integracoes', 'Integrações'], ['backup', 'Backup e exportação'], ['assistente', 'Assistente Financeiro FB']] },
];
export const LABEL = Object.fromEntries(MENU.flatMap(g => g.itens.map(([id, l]) => [id, { label: l, grupo: g.g }])));

// Rotas: id → [módulo, função exportada, parâmetros fixos]
export const ROTAS = {
  'painel': ['painel', 'painel'], 'painel-contratos': ['painel', 'painel', { sub: 'contratos' }], 'painel-despesas': ['painel', 'painel', { sub: 'despesas' }],
  'dashboard': ['dashboard', 'dashboard'], 'resumo': ['dashboard', 'resumo'], 'alertas': ['dashboard', 'alertasView'],
  'lancamentos': ['lancamentos', 'lista', {}], 'nova-receita': ['lancamentos', 'lista', { novo: 'receita' }], 'nova-despesa': ['lancamentos', 'lista', { novo: 'despesa' }],
  'a-pagar': ['lancamentos', 'lista', { natureza: 'pagar', situacao: 'aberto' }], 'a-receber': ['lancamentos', 'lista', { natureza: 'receber', situacao: 'aberto' }],
  'pagas': ['lancamentos', 'lista', { natureza: 'pagar', situacao: 'quitado' }], 'recebidas': ['lancamentos', 'lista', { natureza: 'receber', situacao: 'quitado' }],
  'a-pagar-receber': ['lancamentos', 'lista', { situacao: 'aberto' }], 'pagas-recebidas': ['lancamentos', 'lista', { situacao: 'quitado' }],
  'agenda': ['lancamentos', 'agenda'],
  'fluxo-caixa': ['contas', 'fluxo'], 'extrato': ['contas', 'extrato'], 'transferencias': ['contas', 'transferencias'], 'cartoes': ['contas', 'cartoes'],
  'conciliacao': ['conciliacao', 'conciliacao'],
  'clientes': ['honorarios', 'clientes'], 'contratos': ['honorarios', 'contratos'], 'cad-contratos': ['honorarios', 'contratos'],
  'honorarios-avulsos': ['honorarios', 'porCategoria', { codigos: 'rec.judiciais,rec.extrajudiciais,rec.consultoria,rec.arbitragem,rec.paralegal', titulo: 'Honorários avulsos' }],
  'sucumbenciais': ['honorarios', 'porCategoria', { codigos: 'rec.sucumbencia', titulo: 'Honorários sucumbenciais' }],
  'reembolsos': ['honorarios', 'porCategoria', { codigos: 'rec.reembolso,desp.reembolsaveis', titulo: 'Reembolsos e despesas reembolsáveis' }],
  'honorarios-exito': ['honorarios', 'exito'], 'parcelamentos': ['honorarios', 'parcelamentos'], 'inadimplencia': ['honorarios', 'inadimplencia'],
  'inadimplentes-asaas': ['inadimplentes', 'inadimplentesAsaas'], 'repasses': ['honorarios', 'repasses'], 'resultados-cliente': ['honorarios', 'resultadosCliente'],
  'importacoes': ['importacao', 'central', {}], 'importar-asaas': ['importacao', 'central', { fonte: 'asaas' }], 'importar-extratos': ['importacao', 'central', { fonte: 'banco' }], 'importar-meudinheiro': ['importacao', 'central', { fonte: 'meudinheiro' }],
  'extrato-asaas': ['importacao', 'extratoImportado', { fonte: 'asaas' }], 'nao-conciliadas': ['importacao', 'extratoImportado', { status: 'pendente' }],
  'cobrancas-asaas': ['importacao', 'cobrancas'], 'historico-importacoes': ['importacao', 'historico'], 'config-integracoes': ['importacao', 'integracoes'], 'integracoes': ['importacao', 'integracoes'],
  'regras': ['cadastros', 'regras'],
  'dre': ['gestao', 'dreView'], 'dfc': ['gestao', 'dfcView'], 'balanco': ['gestao', 'balancoView'], 'indicadores': ['gestao', 'indicadoresView'], 'custos': ['gestao', 'custos'],
  'rentabilidade': ['gestao', 'rentabilidade'], 'comparacao': ['gestao', 'comparacao'], 'planejamento': ['gestao', 'planejamento'],
  'metas-receita': ['metas', 'metas', { tipo: 'receita' }], 'metas-despesa': ['metas', 'metas', { tipo: 'despesa' }], 'orcamento': ['metas', 'orcamento'],
  'centros-custo': ['metas', 'centros', { tipo: 'custo' }], 'centros-resultado': ['metas', 'centros', { tipo: 'resultado' }], 'projecoes': ['gestao', 'projecoes'], 'simulacoes': ['gestao', 'simulacoes'],
  'relatorios': ['relatorios', 'central'],
  'cad-empresas': ['cadastros', 'empresas'], 'cad-contas': ['cadastros', 'contas'], 'cad-clientes': ['cadastros', 'pessoas', { papel: 'cliente' }],
  'cad-contatos': ['cadastros', 'pessoas', { papel: 'todos' }], 'cad-fornecedores': ['cadastros', 'pessoas', { papel: 'fornecedor' }], 'cad-colaboradores': ['cadastros', 'pessoas', { papel: 'colaborador' }],
  'cad-advogados': ['cadastros', 'pessoas', { papel: 'advogado' }], 'cad-parceiros': ['cadastros', 'pessoas', { papel: 'parceiro' }],
  'cad-categorias': ['cadastros', 'categorias'], 'cad-centros': ['cadastros', 'simples', { store: 'centros' }], 'cad-projetos': ['cadastros', 'simples', { store: 'projetos' }],
  'cad-formas': ['cadastros', 'simples', { store: 'formas' }], 'cad-tags': ['cadastros', 'simples', { store: 'tags' }], 'patrimonio': ['cadastros', 'patrimonio'],
  'usuarios': ['admin', 'usuarios'], 'aprovacoes': ['admin', 'aprovacoes'], 'documentos': ['admin', 'documentos'], 'auditoria': ['admin', 'auditoria'],
  'fechamento': ['admin', 'fechamento'], 'configuracoes': ['admin', 'configuracoes'], 'backup': ['admin', 'backup'], 'assistente': ['admin', 'assistente'],
};
for (const r of ['rel-receitas', 'rel-despesas', 'rel-categorias', 'rel-clientes', 'rel-contratos', 'rel-profissionais', 'rel-projetos', 'rel-contas', 'rel-inadimplencia', 'rel-conciliacao', 'rel-auditoria']) ROTAS[r] = ['relatorios', 'relatorio', { id: r.slice(4) }];
ROTAS['rel'] = ['relatorios', 'relatorio', {}];

export const MODULOS = {
  painel: () => import('./views/painel.js'),
  dashboard: () => import('./views/dashboard.js'), lancamentos: () => import('./views/lancamentos.js'), contas: () => import('./views/contas.js'),
  conciliacao: () => import('./views/conciliacao.js'), honorarios: () => import('./views/honorarios.js'), importacao: () => import('./views/importacao.js'),
  gestao: () => import('./views/gestao.js'), metas: () => import('./views/metas.js'), relatorios: () => import('./views/relatorios.js'),
  cadastros: () => import('./views/cadastros.js'), admin: () => import('./views/admin.js'), inadimplentes: () => import('./views/inadimplentes.js'),
};

