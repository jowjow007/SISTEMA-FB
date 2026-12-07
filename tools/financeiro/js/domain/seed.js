// Estrutura inicial de cadastros (somente estrutura — nenhum valor financeiro é inventado).

import * as db from '../lib/db.js';
import { uid } from '../lib/util.js';
import { today, nowISO } from '../lib/dates.js';

/**
 * Grupos gerenciais (natureza) das categorias. Determinam a posição no DRE/DFC e se o valor
 * entra no resultado. Retiradas, imobilizado, investimentos, reembolsos, valores de terceiros,
 * empréstimos e aportes NÃO entram no resultado operacional (configurável por categoria).
 */
export const GRUPOS = {
  receita_operacional: { label: 'Receita bruta operacional', tipo: 'receita', resultado: true, dfc: 'operacional', ordem: 1 },
  deducao: { label: 'Deduções e tributos sobre a receita', tipo: 'despesa', resultado: true, dfc: 'operacional', ordem: 2 },
  custo_direto: { label: 'Custos diretos (repasses e custas)', tipo: 'despesa', resultado: true, dfc: 'operacional', ordem: 3 },
  pessoal: { label: 'Pessoal e remunerações', tipo: 'despesa', resultado: true, dfc: 'operacional', ordem: 4 },
  despesa_operacional: { label: 'Despesas operacionais e administrativas', tipo: 'despesa', resultado: true, dfc: 'operacional', ordem: 5 },
  receita_financeira: { label: 'Receitas financeiras', tipo: 'receita', resultado: true, dfc: 'operacional', ordem: 6 },
  despesa_financeira: { label: 'Despesas financeiras e tarifas', tipo: 'despesa', resultado: true, dfc: 'operacional', ordem: 7 },
  reembolso: { label: 'Reembolsos (por conta de clientes)', tipo: 'ambos', resultado: false, dfc: 'operacional', ordem: 8 },
  terceiros: { label: 'Valores de terceiros', tipo: 'ambos', resultado: false, dfc: 'operacional', ordem: 9 },
  imobilizado: { label: 'Aquisição de imobilizado', tipo: 'despesa', resultado: false, dfc: 'investimento', ordem: 10 },
  investimento: { label: 'Aplicações e investimentos', tipo: 'ambos', resultado: false, dfc: 'investimento', ordem: 11 },
  retirada: { label: 'Retiradas e distribuição de lucros', tipo: 'despesa', resultado: false, dfc: 'financiamento', ordem: 12 },
  aporte: { label: 'Aportes de sócios', tipo: 'receita', resultado: false, dfc: 'financiamento', ordem: 13 },
  emprestimo: { label: 'Empréstimos e financiamentos', tipo: 'ambos', resultado: false, dfc: 'financiamento', ordem: 14 },
};

const RECEITAS = [
  ['rec.assessoria', 'Assessoria jurídica mensal', 'receita_operacional', [
    ['rec.assessoria.cond', 'Assessoria condominial'], ['rec.assessoria.emp', 'Assessoria empresarial'], ['rec.assessoria.pf', 'Assessoria a pessoas físicas']]],
  ['rec.judiciais', 'Honorários judiciais avulsos', 'receita_operacional'],
  ['rec.extrajudiciais', 'Honorários extrajudiciais', 'receita_operacional'],
  ['rec.exito', 'Honorários de êxito', 'receita_operacional'],
  ['rec.sucumbencia', 'Honorários sucumbenciais', 'receita_operacional'],
  ['rec.consultoria', 'Consultorias e pareceres', 'receita_operacional'],
  ['rec.arbitragem', 'Honorários de arbitragem', 'receita_operacional'],
  ['rec.paralegal', 'Serviços paralegais', 'receita_operacional'],
  ['rec.outras', 'Outras receitas operacionais', 'receita_operacional'],
  ['rec.aclassificar', 'Receitas a classificar', 'receita_operacional'],
  ['rec.financeiras', 'Receitas financeiras', 'receita_financeira', [
    ['rec.fin.juros', 'Juros e multas recebidos'], ['rec.fin.rendimentos', 'Rendimentos de aplicações']]],
  ['rec.reembolso', 'Reembolso de despesas', 'reembolso'],
  ['rec.terceiros', 'Valores de terceiros recebidos', 'terceiros'],
  ['rec.aporte', 'Aportes de sócios', 'aporte'],
  ['rec.emprestimo', 'Empréstimos e financiamentos recebidos', 'emprestimo'],
  ['rec.resgate', 'Resgates de aplicações', 'investimento'],
];
const DESPESAS = [
  ['desp.pessoal', 'Pessoal e remunerações', 'pessoal', [
    ['desp.pessoal.beneficios', 'Benefícios (VA, VT, plano de saúde)'], ['desp.pessoal.treinamento', 'Treinamentos e cursos'], ['desp.pessoal.anuidades', 'Anuidades OAB']]],
  ['desp.associados', 'Advogados associados', 'pessoal'],
  ['desp.estagiarios', 'Estagiários', 'pessoal'],
  ['desp.salarios', 'Salários e encargos', 'pessoal', [
    ['desp.salarios.salarios', 'Salários'], ['desp.salarios.inss', 'INSS'], ['desp.salarios.fgts', 'FGTS'],
    ['desp.salarios.ferias', 'Férias e 13º salário'], ['desp.salarios.rescisoes', 'Rescisões']]],
  ['desp.prolabore', 'Pró-labore e retiradas', 'pessoal', [
    ['desp.prolabore.prolabore', 'Pró-labore', 'pessoal'], ['desp.prolabore.retiradas', 'Distribuição de lucros e retiradas de sócios', 'retirada']]],
  ['desp.repasses', 'Repasses e parcerias', 'custo_direto'],
  ['desp.aluguel', 'Aluguel e condomínio', 'despesa_operacional'],
  ['desp.energia', 'Energia elétrica', 'despesa_operacional'],
  ['desp.agua_internet', 'Água e internet', 'despesa_operacional'],
  ['desp.telefonia', 'Telefonia', 'despesa_operacional'],
  ['desp.tecnologia', 'Tecnologia e software', 'despesa_operacional'],
  ['desp.sistemas', 'Sistemas jurídicos', 'despesa_operacional'],
  ['desp.contabil', 'Serviços contábeis', 'despesa_operacional'],
  ['desp.tributos', 'Tributos', 'deducao', [
    ['desp.tributos.simples', 'Simples Nacional (DAS)'], ['desp.tributos.iss', 'ISS'], ['desp.tributos.irpj', 'IRPJ e CSLL'],
    ['desp.tributos.piscofins', 'PIS e COFINS'], ['desp.tributos.outros', 'Outros tributos e taxas', 'despesa_operacional']]],
  ['desp.marketing', 'Marketing', 'despesa_operacional'],
  ['desp.material', 'Material de escritório', 'despesa_operacional'],
  ['desp.consumo', 'Consumo interno', 'despesa_operacional'],
  ['desp.deslocamentos', 'Deslocamentos', 'despesa_operacional'],
  ['desp.viagens', 'Viagens', 'despesa_operacional'],
  ['desp.manutencao', 'Manutenção', 'despesa_operacional'],
  ['desp.equipamentos', 'Equipamentos', 'imobilizado', [
    ['desp.equipamentos.imob', 'Aquisição de equipamentos (imobilizado)', 'imobilizado'],
    ['desp.equipamentos.pequenos', 'Pequenos equipamentos e acessórios', 'despesa_operacional']]],
  ['desp.terceirizados', 'Serviços terceirizados', 'despesa_operacional'],
  ['desp.custas', 'Custas processuais', 'custo_direto'],
  ['desp.reembolsaveis', 'Despesas reembolsáveis (por conta de clientes)', 'reembolso'],
  ['desp.tarifas', 'Tarifas financeiras', 'despesa_financeira', [
    ['desp.tarifas.boleto', 'Tarifas de boleto, cartão e Pix'], ['desp.tarifas.mensageria', 'Tarifas de mensageria e notificações'],
    ['desp.tarifas.nf', 'Tarifas de emissão de nota fiscal'], ['desp.tarifas.bancarias', 'Tarifas bancárias'],
    ['desp.tarifas.juros', 'Juros, multas e IOF pagos']]],
  ['desp.outras', 'Outras despesas', 'despesa_operacional'],
  ['desp.aclassificar', 'Despesas a classificar', 'despesa_operacional'],
  ['desp.investimentos', 'Aplicações e investimentos', 'investimento'],
  ['desp.terceiros', 'Valores de terceiros repassados', 'terceiros'],
  ['desp.emprestimos', 'Pagamento de empréstimos', 'emprestimo'],
];

export const CONFIG_PADRAO = {
  regime: 'caixa',
  autoConciliar: false,
  toleranciaDias: 3,
  alertaVencimentoDias: 5,
  aprovacoesAtivas: false,
  limiteAprovacaoDespesa: 500000,
  orcamentoAlertaPct: 80,
  inadimplenciaLimitePct: 10,
  sessaoMinutos: 30,
  criterioRateioIndireto: 'receita',
};

function categoriasOps(empresaId) {
  const ops = [];
  let ordem = 0;
  const add = (tipo, [codigo, nome, grupo, filhos], paiId = null, grupoPai = null) => {
    const id = uid('cat');
    ops.push({ type: 'put', store: 'categorias', value: { id, empresaId, codigo, nome, tipo, paiId, grupo: grupo || grupoPai, ativa: true, ordem: ordem++, sistema: true } });
    if (Array.isArray(filhos)) for (const f of filhos) add(tipo, f, id, grupo || grupoPai);
  };
  for (const r of RECEITAS) add('receita', r);
  for (const d of DESPESAS) add('despesa', d);
  return ops;
}

/** Cria a estrutura inicial de uma pessoa jurídica. */
export function estruturaEmpresaOps(empresa) {
  const empresaId = empresa.id;
  const ops = [{ type: 'put', store: 'empresas', value: empresa }];
  ops.push(...categoriasOps(empresaId));
  const centros = [
    ['Condominial', 'resultado'], ['Empresarial', 'resultado'], ['Cível', 'resultado'], ['Trabalhista', 'resultado'],
    ['Família e Sucessões', 'resultado'], ['Tributário', 'resultado'], ['Criminal', 'resultado'], ['Estrutura administrativa', 'custo'],
  ];
  centros.forEach(([nome, tipo], i) => ops.push({ type: 'put', store: 'centros', value: { id: uid('cen'), empresaId, nome, tipo, ativo: true, ordem: i } }));
  ['Pix', 'Boleto bancário', 'Cartão de crédito', 'Cartão de débito', 'Transferência bancária (TED)', 'Dinheiro', 'Débito automático', 'Cheque']
    .forEach((nome, i) => ops.push({ type: 'put', store: 'formas', value: { id: uid('fp'), empresaId, nome, ativo: true, ordem: i } }));
  const hoje = today();
  ops.push({ type: 'put', store: 'contas', value: { id: uid('cta'), empresaId, nome: 'Conta Asaas', instituicao: 'Asaas Gestão Financeira IP S.A.', banco: '461', tipo: 'asaas', saldoInicial: 0, dataSaldoInicial: hoje, ativa: true, noTotal: true, cor: '#3478F6', criadoEm: nowISO() } });
  ops.push({ type: 'put', store: 'contas', value: { id: uid('cta'), empresaId, nome: 'Caixa físico', instituicao: '—', tipo: 'caixa', saldoInicial: 0, dataSaldoInicial: hoje, ativa: true, noTotal: true, cor: '#B49A68', criadoEm: nowISO() } });
  return ops;
}

/** Regras de classificação padrão (tarifas Asaas). Criadas após as categorias existirem. */
export function regrasPadraoOps(empresaId) {
  const cat = (codigo) => db.all('categorias', { todasEmpresas: true }).find(c => c.empresaId === empresaId && c.codigo === codigo)?.id || null;
  const r = (nome, condicoes, acao, prioridade) => ({ type: 'put', store: 'regras', value: { id: uid('rg'), empresaId, nome, condicoes, acao, prioridade, ativa: true, sistema: true, usos: 0, criadoEm: nowISO() } });
  return [
    r('Tarifa de boleto, cartão ou Pix (Asaas)', [{ campo: 'descricao', op: 'comeca', valor: 'Taxa de boleto' }, { campo: 'sinal', op: 'igual', valor: 'saida' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.boleto') }, 10),
    r('Tarifa do Pix (Asaas)', [{ campo: 'descricao', op: 'comeca', valor: 'Taxa do Pix' }, { campo: 'sinal', op: 'igual', valor: 'saida' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.boleto') }, 10),
    r('Tarifa de cartão (Asaas)', [{ campo: 'descricao', op: 'comeca', valor: 'Taxa do cartão' }, { campo: 'sinal', op: 'igual', valor: 'saida' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.boleto') }, 10),
    r('Tarifa de mensageria (Asaas)', [{ campo: 'descricao', op: 'contem', valor: 'Taxa de mensageria' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.mensageria') }, 10),
    r('Tarifa de notificação (Asaas)', [{ campo: 'descricao', op: 'contem', valor: 'Taxa de notificação' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.mensageria') }, 10),
    r('Tarifa de emissão de NFS-e (Asaas)', [{ campo: 'descricao', op: 'contem', valor: 'Taxa de emissão da nota fiscal' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.nf') }, 10),
    r('Tarifas bancárias', [{ campo: 'descricao', op: 'contem', valor: 'tarifa' }, { campo: 'sinal', op: 'igual', valor: 'saida' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.bancarias') }, 50),
    r('IOF', [{ campo: 'descricao', op: 'contem', valor: 'IOF' }, { campo: 'sinal', op: 'igual', valor: 'saida' }], { tratarComo: 'despesa', categoriaId: cat('desp.tarifas.juros') }, 50),
  ];
}

export async function criarEmpresa({ nome, cnpj = '', nomeFantasia = '' }, meta = {}) {
  const empresa = { id: uid('emp'), nome, cnpj, nomeFantasia, ativa: true, criadoEm: nowISO() };
  await db.commit(estruturaEmpresaOps(empresa), { acao: 'Criação de pessoa jurídica e estrutura inicial', ...meta });
  await db.commit(regrasPadraoOps(empresa.id), { acao: 'Regras de classificação padrão', ...meta });
  return empresa;
}

/** Busca categoria pelo código estável (ex.: 'desp.tarifas.boleto') na empresa atual. */
export function catByCodigo(codigo, empresaId) {
  const emp = empresaId || db.getContext().empresaId;
  return db.all('categorias', { todasEmpresas: true }).find(c => c.empresaId === emp && c.codigo === codigo) || null;
}
