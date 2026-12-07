// Base de DEMONSTRAÇÃO — dados fictícios, numa pessoa jurídica separada e identificada como tal.
// Serve apenas para conhecer as telas. Pode ser excluída a qualquer momento sem afetar dados reais.

import * as db from '../lib/db.js';
import { uid } from '../lib/util.js';
import { today, addDays, addMonths, ym, ymAdd, nowISO, ymStart } from '../lib/dates.js';
import { allocate } from '../lib/money.js';
import { estruturaEmpresaOps, regrasPadraoOps } from './seed.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

export function existeDemo() { return db.all('empresas').some(e => e.demo); }

export async function gerarDemo() {
  if (existeDemo()) throw new db.ValidationError('A base de demonstração já existe.');
  const rnd = rng(20261020);
  const empresa = { id: uid('emp'), nome: 'DEMONSTRAÇÃO — dados fictícios', nomeFantasia: 'Demonstração', cnpj: '', ativa: true, demo: true, criadoEm: nowISO() };
  await db.commit(estruturaEmpresaOps(empresa), { acao: 'Base de demonstração: estrutura' });
  await db.commit(regrasPadraoOps(empresa.id), { acao: 'Base de demonstração: regras' });
  const E = empresa.id;
  const cat = (codigo) => db.all('categorias', { todasEmpresas: true }).find(c => c.empresaId === E && c.codigo === codigo).id;
  const centro = (nome) => db.all('centros', { todasEmpresas: true }).find(c => c.empresaId === E && c.nome === nome).id;
  const hoje = today();
  const inicio = ymStart(ymAdd(ym(hoje), -6));
  const ops = [];
  const P = (o) => { const { _store, ...v } = o; ops.push({ type: 'put', store: _store, value: { ...v, empresaId: E, demo: true } }); return v; };
  // Contas
  const contasExist = db.all('contas', { todasEmpresas: true }).filter(c => c.empresaId === E);
  const asaas = contasExist.find(c => c.tipo === 'asaas');
  const caixa = contasExist.find(c => c.tipo === 'caixa');
  ops.push({ type: 'put', store: 'contas', value: { ...asaas, saldoInicial: 320000, dataSaldoInicial: inicio } });
  ops.push({ type: 'put', store: 'contas', value: { ...caixa, saldoInicial: 50000, dataSaldoInicial: inicio } });
  const banco = P({ _store: 'contas', id: uid('cta'), nome: 'Banco Exemplo — conta corrente', instituicao: 'Banco Exemplo S.A.', tipo: 'corrente', saldoInicial: 6850000, dataSaldoInicial: inicio, ativa: true, noTotal: true, cor: '#681D32', criadoEm: nowISO() });
  const cartao = P({ _store: 'contas', id: uid('cta'), nome: 'Cartão empresarial Exemplo', instituicao: 'Banco Exemplo S.A.', tipo: 'cartao', saldoInicial: 0, dataSaldoInicial: inicio, ativa: true, noTotal: false, limite: 1500000, diaFechamento: 25, diaVencimento: 5, contaPagamentoId: null, cor: '#441321', criadoEm: nowISO() });
  // Pessoas
  const pessoa = (nome, papeis, extra = {}) => P({ _store: 'pessoas', id: uid('pes'), nome, papeis, documento: '', tipoPessoa: '', situacao: 'ativo', origem: 'demo', criadoEm: nowISO(), ...extra });
  const clientes = [
    pessoa('Condomínio Residencial Aurora (fictício)', ['cliente'], { centroId: centro('Condominial'), tipoCliente: 'Condomínio' }),
    pessoa('Condomínio Edifício Ipê Amarelo (fictício)', ['cliente'], { centroId: centro('Condominial'), tipoCliente: 'Condomínio' }),
    pessoa('Condomínio Jardim das Palmeiras (fictício)', ['cliente'], { centroId: centro('Condominial'), tipoCliente: 'Condomínio' }),
    pessoa('Condomínio Torre Solar (fictício)', ['cliente'], { centroId: centro('Condominial'), tipoCliente: 'Condomínio' }),
    pessoa('Alfa Comércio de Alimentos Ltda (fictícia)', ['cliente'], { centroId: centro('Empresarial'), tipoCliente: 'Empresa' }),
    pessoa('Beta Serviços Médicos Ltda (fictícia)', ['cliente'], { centroId: centro('Empresarial'), tipoCliente: 'Empresa' }),
    pessoa('Gama Engenharia Ltda (fictícia)', ['cliente'], { centroId: centro('Empresarial'), tipoCliente: 'Empresa' }),
    pessoa('Delta Transportes Ltda (fictícia)', ['cliente'], { centroId: centro('Trabalhista'), tipoCliente: 'Empresa' }),
    pessoa('Maria Exemplo da Silva (fictícia)', ['cliente'], { centroId: centro('Família e Sucessões'), tipoCliente: 'Pessoa física' }),
    pessoa('João Fictício Pereira', ['cliente'], { centroId: centro('Cível'), tipoCliente: 'Pessoa física' }),
  ];
  const forn = {
    aluguel: pessoa('Imobiliária Exemplo', ['fornecedor']), energia: pessoa('Companhia de Energia Exemplo', ['fornecedor']),
    internet: pessoa('Provedor de Internet Exemplo', ['fornecedor']), contab: pessoa('Contabilidade Exemplo', ['fornecedor']),
    software: pessoa('Software Jurídico Exemplo', ['fornecedor']), tel: pessoa('Operadora de Telefonia Exemplo', ['fornecedor']),
    papelaria: pessoa('Papelaria Exemplo', ['fornecedor']), receita: pessoa('Receita Federal (DAS)', ['fornecedor']),
  };
  const ana = pessoa('Dra. Ana Exemplo (associada)', ['advogado', 'colaborador']);
  const bruno = pessoa('Dr. Bruno Exemplo (parceiro)', ['advogado', 'parceiro']);
  const carla = pessoa('Carla Exemplo (estagiária)', ['colaborador']);
  // Contratos de assessoria
  const valores = [380000, 290000, 250000, 450000, 600000, 320000, 280000, 350000];
  const contratos = valores.map((v, i) => P({ _store: 'contratos', id: uid('ctr'), clienteId: clientes[i].id, tipo: 'assessoria_mensal', descricao: 'Assessoria jurídica mensal', valorMensal: v, inicio: i < 6 ? addMonths(inicio, -12) : addMonths(inicio, i - 4), fim: null, diaVencimento: 10, indiceReajuste: 'ipca', periodicidadeReajuste: 12, proximoReajuste: addDays(hoje, 10 + i * 9), responsavel: i % 2 ? 'Dra. Ana Exemplo' : 'Dr. Bruno Exemplo', profissionalId: i % 3 === 0 ? ana.id : null, centroId: clientes[i].centroId, categoriaId: null, situacao: 'ativo', gerarTitulos: false, criadoEm: nowISO() }));
  P({ _store: 'contratos', id: uid('ctr'), clienteId: clientes[9].id, tipo: 'exito', descricao: 'Ação indenizatória — honorários de êxito de 20%', valorMensal: 0, inicio: addMonths(inicio, -3), percentualExito: 20, baseExito: 8500000, valorEstimado: 1700000, eventoExito: 'Trânsito em julgado e levantamento do valor', statusExito: 'expectativa', processo: '0000000-00.0000.0.00.0000 (fictício)', situacao: 'ativo', centroId: centro('Cível'), criadoEm: nowISO() });
  P({ _store: 'regrasRepasse', id: uid('rrp'), profissionalId: bruno.id, escopo: 'cliente', escopoId: clientes[7].id, tipo: 'percentual_liquido', percentual: 30, deducaoPercentual: 6, inicio, ativa: true });
  P({ _store: 'regrasRepasse', id: uid('rrp'), profissionalId: ana.id, escopo: 'contrato', escopoId: contratos[0].id, tipo: 'percentual_recebido', percentual: 10, inicio, ativa: true });
  // Títulos e movimentos
  const tit = (natureza, descricao, valor, venc, catId, pessoaId, extra = {}) => {
    const t = { _store: 'titulos', id: uid('tit'), natureza, descricao, valor, vencimento: venc, competencia: extra.competencia || venc, pessoaId, rateio: [{ categoriaId: catId, centroId: extra.centroId || null, projetoId: null, valor }], categoriaId: catId, centroId: extra.centroId || null, contratoId: extra.contratoId || null, contaPrevistaId: extra.contaId || banco.id, status: 'pendente', origem: extra.origem || 'manual', tags: [], obs: '', criadoEm: nowISO(), idExterno: extra.idExterno || null };
    P(t);
    return t;
  };
  const pagar = (t, data, contaId, { juros = 0, refExterna = null } = {}) => {
    const s = t.natureza === 'receber' ? 1 : -1;
    const rateio = [{ ...t.rateio[0], valor: t.valor }];
    if (juros) rateio.push({ categoriaId: t.natureza === 'receber' ? cat('rec.fin.juros') : cat('desp.tarifas.juros'), centroId: null, projetoId: null, valor: juros, acrescimo: true });
    P({ _store: 'movimentos', id: uid('mov'), contaId, data, tipo: 'baixa', tituloId: t.id, valor: s * (t.valor + juros), principal: s * t.valor, acrescimo: s * juros, desconto: 0, rateio, descricao: t.descricao, pessoaId: t.pessoaId, origem: t.origem, refExterna, criadoEm: nowISO() });
  };
  const fim = addMonths(hoje, 2);
  let fatura = 900000000;
  for (let m = ym(inicio); m <= ym(fim); m = ymAdd(m, 1)) {
    const d = (dd) => `${m}-${String(dd).padStart(2, '0')}`;
    // Assessorias (cobradas pelo Asaas)
    contratos.forEach((c, i) => {
      if (c.inicio.slice(0, 7) > m) return;
      fatura++;
      const t = tit('receber', `${clientes[i].nome} — assessoria ${m.split('-').reverse().join('/')}`, c.valorMensal, d(10), cat('rec.assessoria'), clientes[i].id, { centroId: c.centroId, contratoId: c.id, contaId: asaas.id, origem: 'asaas', idExterno: `asaas:${fatura}` });
      const atraso = rnd();
      if (d(10) <= hoje && !(i === 6 && m >= ymAdd(ym(hoje), -2)) && !(i === 3 && m === ym(hoje))) {
        const dias = atraso < 0.75 ? 0 : atraso < 0.9 ? 3 : 12;
        const dp = addDays(d(10), dias);
        if (dp <= hoje) {
          pagar(t, dp, asaas.id, { juros: dias > 5 ? Math.round(c.valorMensal * 0.03) : 0, refExterna: `asaas:cob:${fatura}` });
          const tf = tit('pagar', `Tarifa Asaas — cobrança ${fatura}`, 199, dp, cat('desp.tarifas.boleto'), null, { contaId: asaas.id, origem: 'asaas', idExterno: `asaas:tarifa:${fatura}` });
          pagar(tf, dp, asaas.id, { refExterna: `asaas:tarifa:${fatura}` });
        }
      }
    });
    // Honorários avulsos
    if (rnd() < 0.8) {
      const v = Math.round((150000 + rnd() * 650000) / 100) * 100;
      const cli = clientes[8 + Math.floor(rnd() * 2)];
      const t = tit('receber', `Honorários — ${['ação de alimentos', 'inventário', 'ação de cobrança', 'parecer'][Math.floor(rnd() * 4)]} (${cli.nome.split(' ')[0]})`, v, d(18), cat(rnd() < 0.6 ? 'rec.judiciais' : 'rec.consultoria'), cli.id, { centroId: cli.centroId, contaId: banco.id });
      if (d(18) <= hoje) pagar(t, d(18), banco.id);
    }
    // Despesas fixas
    const fixas = [
      ['Aluguel do escritório', 450000, 5, 'desp.aluguel', forn.aluguel], ['Energia elétrica', 52000 + Math.round(rnd() * 18000), 12, 'desp.energia', forn.energia],
      ['Internet', 29900, 15, 'desp.agua_internet', forn.internet], ['Honorários contábeis', 120000, 10, 'desp.contabil', forn.contab],
      ['Software jurídico', 45000, 8, 'desp.sistemas', forn.software], ['Telefonia', 18000, 20, 'desp.telefonia', forn.tel],
      ['Salários', 640000, 5, 'desp.salarios.salarios', null], ['Bolsa-estágio', 140000, 5, 'desp.estagiarios', carla],
      ['Pró-labore', 800000, 5, 'desp.prolabore.prolabore', null], ['INSS e FGTS', 168000, 20, 'desp.salarios.inss', null],
    ];
    for (const [desc, v, dia, codigo, pes] of fixas) {
      const t = tit('pagar', desc, v, d(dia), cat(codigo), pes?.id || null, { centroId: centro('Estrutura administrativa') });
      if (d(dia) <= hoje && !(m === ym(hoje) && dia >= 15 && desc === 'Honorários contábeis')) pagar(t, d(dia), banco.id);
    }
    // Simples Nacional (6% sobre a receita do mês anterior, valor fixo aproximado)
    const das = tit('pagar', 'Simples Nacional (DAS)', 210000 + Math.round(rnd() * 40000), d(20), cat('desp.tributos.simples'), forn.receita.id);
    if (d(20) <= hoje) pagar(das, d(20), banco.id);
    // Material e deslocamentos no cartão
    if (d(14) <= hoje) {
      const v = 18000 + Math.round(rnd() * 40000);
      const t = tit('pagar', 'Material de escritório', v, d(14), cat('desp.material'), forn.papelaria.id, { contaId: cartao.id });
      pagar(t, d(14), cartao.id);
      const v2 = 9000 + Math.round(rnd() * 25000);
      const t2 = tit('pagar', 'Deslocamentos (aplicativos de transporte)', v2, d(22), cat('desp.deslocamentos'), null, { contaId: cartao.id });
      if (d(22) <= hoje) pagar(t2, d(22), cartao.id);
    }
    // Transferência Asaas → Banco e pagamento da fatura do cartão
    if (d(25) <= hoje) {
      const tid = uid('trf');
      const v = 2400000;
      P({ _store: 'movimentos', id: uid('mov'), contaId: asaas.id, contraContaId: banco.id, data: d(25), tipo: 'transferencia', transferenciaId: tid, valor: -v, rateio: [], principal: 0, acrescimo: 0, desconto: 0, descricao: 'Transferência Asaas → Banco Exemplo', origem: 'manual', criadoEm: nowISO() });
      P({ _store: 'movimentos', id: uid('mov'), contaId: banco.id, contraContaId: asaas.id, data: d(25), tipo: 'transferencia', transferenciaId: tid, valor: v, rateio: [], principal: 0, acrescimo: 0, desconto: 0, descricao: 'Transferência Asaas → Banco Exemplo', origem: 'manual', criadoEm: nowISO() });
    }
    if (d(5) <= hoje && m > ym(inicio)) {
      const tid = uid('trf');
      const v = 60000;
      P({ _store: 'movimentos', id: uid('mov'), contaId: banco.id, contraContaId: cartao.id, data: d(5), tipo: 'transferencia', transferenciaId: tid, valor: -v, rateio: [], principal: 0, acrescimo: 0, desconto: 0, descricao: 'Pagamento da fatura do cartão', origem: 'manual', criadoEm: nowISO() });
      P({ _store: 'movimentos', id: uid('mov'), contaId: cartao.id, contraContaId: banco.id, data: d(5), tipo: 'transferencia', transferenciaId: tid, valor: v, rateio: [], principal: 0, acrescimo: 0, desconto: 0, descricao: 'Pagamento da fatura do cartão', origem: 'manual', criadoEm: nowISO() });
    }
  }
  // Retirada de sócio (fora do resultado) e compra de equipamento (imobilizado)
  const ret = tit('pagar', 'Distribuição de lucros aos sócios', 1500000, addDays(hoje, -40), cat('desp.prolabore.retiradas'), null);
  pagar(ret, addDays(hoje, -40), banco.id);
  const note = tit('pagar', 'Notebook para o escritório', 520000, addDays(hoje, -70), cat('desp.equipamentos.imob'), null);
  pagar(note, addDays(hoje, -70), banco.id);
  P({ _store: 'patrimonio', id: uid('pat'), descricao: 'Notebook 14" (fictício)', identificador: 'PAT-0001', dataAquisicao: addDays(hoje, -70), valorAquisicao: 520000, vidaUtilMeses: 36, valorResidual: 50000, centroId: centro('Estrutura administrativa'), estado: 'novo', situacao: 'em uso', tituloId: note.id, responsavel: 'Dra. Ana Exemplo', criadoEm: nowISO() });
  // Metas
  const metaMes = ym(hoje);
  P({ _store: 'metas', id: uid('met'), tipo: 'receita', periodo: 'mensal', referencia: '*', categoriaId: null, centroId: null, valor: 3800000 });
  P({ _store: 'metas', id: uid('met'), tipo: 'despesa', periodo: 'mensal', referencia: '*', categoriaId: null, centroId: null, valor: 3300000 });
  P({ _store: 'metas', id: uid('met'), tipo: 'despesa', periodo: 'mensal', referencia: metaMes, categoriaId: cat('desp.tecnologia'), centroId: null, valor: 60000 });
  P({ _store: 'metas', id: uid('met'), tipo: 'despesa', periodo: 'mensal', referencia: '*', categoriaId: cat('desp.material'), centroId: null, valor: 40000 });
  P({ _store: 'metas', id: uid('met'), tipo: 'despesa', periodo: 'mensal', referencia: '*', categoriaId: cat('desp.deslocamentos'), centroId: null, valor: 30000 });
  // Extrato bancário fictício do último mês (para testar a conciliação)
  const mesPassado = ymAdd(ym(hoje), -1);
  const movsBanco = ops.filter(o => o.store === 'movimentos' && o.value.contaId === banco.id && o.value.data.startsWith(mesPassado));
  movsBanco.forEach((o, k) => {
    const m = o.value;
    const deslocado = k % 7 === 3 ? 1 : 0;
    P({ _store: 'extrato', id: uid('ext'), contaId: banco.id, chave: `demo:${m.id}`, data: addDays(m.data, deslocado), valor: m.valor, descricao: (m.valor < 0 ? 'PAGAMENTO ' : 'CREDITO ') + (m.descricao || '').toUpperCase().slice(0, 40), tipoOriginal: m.valor < 0 ? 'DEBIT' : 'CREDIT', idExterno: '', fonte: 'banco', status: 'pendente', conciliacaoId: null, criadoEm: nowISO() });
  });
  P({ _store: 'extrato', id: uid('ext'), contaId: banco.id, chave: `demo:tarifa:${mesPassado}`, data: `${mesPassado}-28`, valor: -3590, descricao: 'TARIFA PACOTE DE SERVICOS', tipoOriginal: 'DEBIT', fonte: 'banco', status: 'pendente', conciliacaoId: null, criadoEm: nowISO() });
  P({ _store: 'extrato', id: uid('ext'), contaId: banco.id, chave: `demo:pix:${mesPassado}`, data: `${mesPassado}-27`, valor: 120000, descricao: 'PIX RECEBIDO MARIA EXEMPLO', tipoOriginal: 'CREDIT', fonte: 'banco', status: 'pendente', conciliacaoId: null, criadoEm: nowISO() });
  await db.commit(ops, { acao: 'Base de demonstração: lançamentos fictícios' });
  return empresa;
}

/** Exclui a base de demonstração (somente registros da empresa marcada como demonstração). */
export async function excluirDemo() {
  const emp = db.all('empresas').find(e => e.demo);
  if (!emp) return;
  const ops = [];
  for (const store of Object.keys(db.STORES)) {
    if (store === 'empresas' || store === 'usuarios' || store === 'config') continue;
    for (const r of db.all(store, { todasEmpresas: true })) if (r.empresaId === emp.id) ops.push({ type: 'del', store, id: r.id });
  }
  ops.push({ type: 'del', store: 'empresas', id: emp.id });
  await db.commit(ops, { perm: 'empresa.gerenciar', acao: 'Exclusão da base de demonstração', ignorarPeriodo: true });
}
export { allocate };
