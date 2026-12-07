// Cadastros: pessoas (clientes, fornecedores, colaboradores, advogados, parceiros), contas,
// contratos, centros, projetos e categorias — com validações e correspondência inteligente.

import * as db from '../lib/db.js';
import { uid, norm, onlyDigits, tokens, jaccard, validaCPF, validaCNPJ } from '../lib/util.js';
import { nowISO, isValidISO, today } from '../lib/dates.js';
import { idx, infoTitulo } from './ledger.js';

const { ValidationError } = db;

export const PAPEIS = { cliente: 'Cliente', fornecedor: 'Fornecedor', colaborador: 'Colaborador', advogado: 'Advogado', parceiro: 'Parceiro' };
export const TIPOS_CONTA = {
  corrente: 'Conta corrente', pagamento: 'Conta de pagamento', asaas: 'Conta Asaas', caixa: 'Caixa físico',
  investimento: 'Conta de investimento', transitoria: 'Conta transitória de conciliação', terceiros: 'Conta de valores de terceiros', cartao: 'Cartão de crédito',
};
export const TIPOS_CONTRATO = {
  assessoria_mensal: 'Assessoria jurídica mensal', avulso: 'Honorários avulsos (processo/serviço)', exito: 'Honorários de êxito',
  consultoria: 'Consultoria / parecer', arbitragem: 'Arbitragem', outro: 'Outro',
};
export const INDICES = { nenhum: 'Sem reajuste', ipca: 'IPCA', igpm: 'IGP-M', inpc: 'INPC', incc: 'INCC', fixo: 'Percentual fixo' };

// ---------- Pessoas ----------
// Remove apenas formas jurídicas e prefixos condominiais — nunca palavras que distinguem pessoa física de sociedade.
const SUFIXOS = /\b(ltda|me|epp|eireli|s\/?a|sa|cia|condominio|cond|edificio|ed)\b/g;
export function nomeChave(nome) { return norm(nome).replace(/[^a-z0-9 ]+/g, ' ').replace(SUFIXOS, ' ').replace(/\s+/g, ' ').trim(); }

/**
 * Procura a pessoa correspondente. Confiança: 'alta' (CPF/CNPJ igual ou nome idêntico e único),
 * 'media' (nome muito parecido — exige confirmação), null (sem correspondência).
 */
export function matchPessoa({ documento, nome }, pessoas = null) {
  const lista = pessoas || db.all('pessoas');
  const doc = onlyDigits(documento);
  if (doc && doc.length >= 11) {
    const p = lista.find(x => x.documento && onlyDigits(x.documento) === doc);
    if (p) return { pessoa: p, confianca: 'alta', motivo: 'CPF/CNPJ idêntico' };
  }
  if (!nome) return { pessoa: null, confianca: null };
  const k = nomeChave(nome);
  const iguais = lista.filter(x => nomeChave(x.nome) === k || (x.apelidos || []).some(a => nomeChave(a) === k));
  if (iguais.length === 1) {
    const p = iguais[0];
    if (doc && p.documento && onlyDigits(p.documento) !== doc) return { pessoa: p, confianca: 'media', motivo: 'Nome idêntico, mas CPF/CNPJ diferente' };
    return { pessoa: p, confianca: 'alta', motivo: 'Nome idêntico' };
  }
  const tk = tokens(k);
  let best = null, bestS = 0;
  for (const x of lista) {
    const s = jaccard(tk, tokens(nomeChave(x.nome)));
    if (s > bestS) { bestS = s; best = x; }
  }
  if (best && bestS >= 0.6) return { pessoa: best, confianca: 'media', motivo: `Nome semelhante (${Math.round(bestS * 100)}%)`, score: bestS };
  return { pessoa: null, confianca: null };
}

export function novaPessoa(d) {
  const nome = String(d.nome || '').trim();
  if (!nome) throw new ValidationError('Informe o nome ou razão social.');
  const doc = onlyDigits(d.documento);
  if (doc && doc.length === 11 && !validaCPF(doc)) throw new ValidationError('CPF inválido.');
  if (doc && doc.length === 14 && !validaCNPJ(doc)) throw new ValidationError('CNPJ inválido.');
  if (doc && doc.length !== 11 && doc.length !== 14) throw new ValidationError('CPF deve ter 11 dígitos e CNPJ 14.');
  return {
    id: d.id || uid('pes'), empresaId: d.empresaId || db.getContext().empresaId, nome,
    tipoPessoa: doc.length === 14 ? 'PJ' : doc.length === 11 ? 'PF' : (d.tipoPessoa || ''), documento: doc,
    papeis: d.papeis && d.papeis.length ? d.papeis : ['cliente'], codigo: d.codigo || '', email: d.email || '', telefone: d.telefone || '',
    tipoCliente: d.tipoCliente || '', area: d.area || '', centroId: d.centroId || null, responsavel: d.responsavel || '',
    categoriaPadraoId: d.categoriaPadraoId || null, situacao: d.situacao || 'ativo', obs: d.obs || '', apelidos: d.apelidos || [],
    asaasCustomerId: d.asaasCustomerId || '', usuarioId: d.usuarioId || null, origem: d.origem || 'manual', demo: d.demo || undefined,
    criadoEm: d.criadoEm || nowISO(), atualizadoEm: nowISO(),
  };
}
export async function salvarPessoa(d) {
  const p = novaPessoa(d);
  const dup = p.documento && db.all('pessoas').find(x => x.id !== p.id && x.documento === p.documento);
  if (dup) throw new ValidationError(`Já existe cadastro com este CPF/CNPJ: ${dup.nome}.`);
  await db.put('pessoas', p, { perm: 'cadastro.editar', acao: d.id ? 'Edição de cadastro de pessoa' : 'Cadastro de pessoa' });
  return p;
}
export function pessoasPorPapel(papel) {
  return db.all('pessoas').filter(p => !papel || (p.papeis || []).includes(papel)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
/** Fornecedor interno usado para tarifas do Asaas. */
export function opsFornecedorAsaas(cache) {
  if (cache.asaas) return { pessoa: cache.asaas, ops: [] };
  let p = db.all('pessoas').find(x => x.sistema === 'asaas');
  if (p) { cache.asaas = p; return { pessoa: p, ops: [] }; }
  p = { ...novaPessoa({ nome: 'Asaas (tarifas da plataforma)', papeis: ['fornecedor'] }), sistema: 'asaas' };
  cache.asaas = p;
  return { pessoa: p, ops: [{ type: 'put', store: 'pessoas', value: p }] };
}

// ---------- Contas ----------
export async function salvarConta(d) {
  const nome = String(d.nome || '').trim();
  if (!nome) throw new ValidationError('Informe o nome da conta.');
  if (!TIPOS_CONTA[d.tipo]) throw new ValidationError('Tipo de conta inválido.');
  if (!isValidISO(d.dataSaldoInicial || '')) throw new ValidationError('Informe a data do saldo inicial.');
  const ant = d.id ? db.get('contas', d.id) : null;
  const v = {
    ...(ant || {}), id: d.id || uid('cta'), empresaId: ant?.empresaId || db.getContext().empresaId, nome, instituicao: d.instituicao || '', banco: d.banco || '',
    agencia: d.agencia || '', numero: d.numero || '', tipo: d.tipo, saldoInicial: d.saldoInicial || 0, dataSaldoInicial: d.dataSaldoInicial,
    ativa: d.ativa !== false, noTotal: d.noTotal !== false, cor: d.cor || '#681D32', limite: d.limite || null, diaFechamento: d.diaFechamento || null, diaVencimento: d.diaVencimento || null,
    contaPagamentoId: d.contaPagamentoId || null, ofxBankId: d.ofxBankId || ant?.ofxBankId || '', ofxAcctId: d.ofxAcctId || ant?.ofxAcctId || '',
    criadoEm: ant?.criadoEm || nowISO(), atualizadoEm: nowISO(),
  };
  const mudouSaldo = ant && (ant.saldoInicial !== v.saldoInicial || ant.dataSaldoInicial !== v.dataSaldoInicial);
  await db.put('contas', v, { perm: mudouSaldo ? 'conta.saldoInicial' : 'conta.editar', acao: !ant ? 'Cadastro de conta financeira' : mudouSaldo ? 'Alteração de saldo inicial' : 'Edição de conta financeira', justificativa: d.justificativa || null });
  return v;
}

// ---------- Contratos ----------
export function novoContrato(d) {
  if (!d.clienteId) throw new ValidationError('Selecione o cliente.');
  if (!TIPOS_CONTRATO[d.tipo]) throw new ValidationError('Tipo de contrato inválido.');
  if (!isValidISO(d.inicio || '')) throw new ValidationError('Informe a data de início.');
  if (d.fim && (!isValidISO(d.fim) || d.fim < d.inicio)) throw new ValidationError('Data de encerramento inválida.');
  if (d.tipo === 'assessoria_mensal' && !(d.valorMensal > 0)) throw new ValidationError('Informe o valor mensal da assessoria.');
  if (d.tipo === 'exito' && !(d.percentualExito > 0) && !(d.valorEstimado > 0)) throw new ValidationError('Informe o percentual pactuado ou o valor estimado do êxito.');
  const dia = Number(d.diaVencimento) || null;
  if (dia !== null && (dia < 1 || dia > 31)) throw new ValidationError('Dia de vencimento deve estar entre 1 e 31.');
  return {
    id: d.id || uid('ctr'), empresaId: d.empresaId || db.getContext().empresaId, clienteId: d.clienteId, tipo: d.tipo,
    descricao: d.descricao || '', valorMensal: d.valorMensal || 0, valorTotal: d.valorTotal || 0, inicio: d.inicio, fim: d.fim || null,
    diaVencimento: dia, indiceReajuste: d.indiceReajuste || 'nenhum', periodicidadeReajuste: Number(d.periodicidadeReajuste) || 12,
    percentualReajusteFixo: d.percentualReajusteFixo || null, proximoReajuste: d.proximoReajuste || null,
    responsavel: d.responsavel || '', profissionalId: d.profissionalId || null, centroId: d.centroId || null, categoriaId: d.categoriaId || null,
    situacao: d.situacao || 'ativo', asaasRef: d.asaasRef || '', gerarTitulos: !!d.gerarTitulos, recorrenciaId: d.recorrenciaId || null,
    // Êxito
    baseExito: d.baseExito || 0, percentualExito: d.percentualExito || 0, eventoExito: d.eventoExito || '', valorEstimado: d.valorEstimado || 0,
    statusExito: d.statusExito || 'expectativa', valorDevido: d.valorDevido || 0, processo: d.processo || '', projetoId: d.projetoId || null,
    obs: d.obs || '', criadoEm: d.criadoEm || nowISO(), atualizadoEm: nowISO(), demo: d.demo || undefined,
    encerradoEm: d.situacao === 'encerrado' ? (d.encerradoEm || today()) : null,
  };
}
export async function salvarContrato(d) {
  const ant = d.id ? db.get('contratos', d.id) : null;
  const c = novoContrato({ ...ant, ...d });
  const ops = [{ type: 'put', store: 'contratos', value: c }];
  // Assessoria com geração interna de títulos (cliente não cobrado pelo Asaas).
  if (c.tipo === 'assessoria_mensal' && c.gerarTitulos && !c.recorrenciaId && c.situacao === 'ativo') {
    const { novoTitulo } = await import('./ledger.js');
    const { opsNovaRecorrencia } = await import('./recorrencia.js');
    const { catByCodigo } = await import('./seed.js');
    const cat = c.categoriaId || catByCodigo('rec.assessoria')?.id;
    const primeiro = proximoVencimento(c);
    const base = novoTitulo({ natureza: 'receber', descricao: `Assessoria jurídica mensal — ${db.get('pessoas', c.clienteId)?.nome || ''}`, valor: c.valorMensal, vencimento: primeiro, pessoaId: c.clienteId, categoriaId: cat, centroId: c.centroId, contratoId: c.id, origem: 'contrato' });
    const r = opsNovaRecorrencia(base, { frequencia: 'mensal', fim: c.fim || null });
    c.recorrenciaId = r.rec.id;
    ops.push(...r.ops, ...r.titulos.map(t => ({ type: 'put', store: 'titulos', value: t })));
  }
  if (ant && ant.recorrenciaId && (c.situacao !== 'ativo' || c.fim !== ant.fim)) {
    const rec = db.get('recorrencias', ant.recorrenciaId);
    if (rec) ops.push({ type: 'put', store: 'recorrencias', value: { ...rec, ativa: c.situacao === 'ativo', fim: c.fim || rec.fim } });
  }
  await db.commit(ops, { perm: 'contrato.editar', acao: ant ? 'Edição de contrato' : 'Cadastro de contrato' });
  return c;
}
export function proximoVencimento(c, ref = today()) {
  const dia = c.diaVencimento || +c.inicio.slice(8, 10);
  const base = c.inicio > ref ? c.inicio : ref;
  const [y, m] = base.split('-').map(Number);
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let d = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(dia, dim)).padStart(2, '0')}`;
  if (d < base) {
    const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
    const dim2 = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
    d = `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(dia, dim2)).padStart(2, '0')}`;
  }
  return d;
}
/** Contrato está vigente no mês (AAAA-MM)? */
export function vigenteNoMes(c, mes) {
  if (c.situacao === 'suspenso') return false;
  const ini = c.inicio.slice(0, 7);
  const fim = c.fim ? c.fim.slice(0, 7) : (c.situacao === 'encerrado' && c.encerradoEm ? c.encerradoEm.slice(0, 7) : null);
  return ini <= mes && (!fim || fim >= mes);
}
export function contratosAtivosDoCliente(clienteId) {
  return db.all('contratos').filter(c => c.clienteId === clienteId && c.situacao === 'ativo');
}

// ---------- Categorias, centros, projetos, formas, tags ----------
export async function salvarCategoria(d) {
  if (!d.nome?.trim()) throw new ValidationError('Informe o nome da categoria.');
  if (!['receita', 'despesa'].includes(d.tipo)) throw new ValidationError('Tipo inválido.');
  if (d.paiId) {
    const pai = db.get('categorias', d.paiId);
    if (!pai || pai.tipo !== d.tipo) throw new ValidationError('A categoria-pai deve ser do mesmo tipo.');
    if (d.id && (pai.id === d.id || ancestrais(pai.id).includes(d.id))) throw new ValidationError('Uma categoria não pode ser subcategoria de si mesma.');
  }
  const ant = d.id ? db.get('categorias', d.id) : null;
  const v = { ...(ant || {}), id: d.id || uid('cat'), empresaId: ant?.empresaId || db.getContext().empresaId, nome: d.nome.trim(), tipo: d.tipo, paiId: d.paiId || null, grupo: d.grupo, ativa: d.ativa !== false, ordem: d.ordem ?? ant?.ordem ?? 999, codigo: ant?.codigo || null };
  const mudouNatureza = ant && ant.grupo !== v.grupo;
  await db.put('categorias', v, { perm: 'categoria.editar', acao: ant ? (mudouNatureza ? 'Alteração da natureza gerencial da categoria' : 'Edição de categoria') : 'Criação de categoria' });
  return v;
}
function ancestrais(id) { const out = []; let c = db.get('categorias', id); for (let i = 0; c && c.paiId && i < 20; i++) { out.push(c.paiId); c = db.get('categorias', c.paiId); } return out; }
export function categoriaEmUso(id) {
  return db.all('titulos').some(t => t.rateio?.some(r => r.categoriaId === id)) || db.all('movimentos').some(m => m.rateio?.some(r => r.categoriaId === id)) || db.all('categorias').some(c => c.paiId === id);
}

export async function salvarSimples(store, d, perm = 'cadastro.editar') {
  if (!String(d.nome || '').trim()) throw new ValidationError('Informe o nome.');
  const ant = d.id ? db.get(store, d.id) : null;
  const v = { ...(ant || {}), ...d, id: d.id || uid(store.slice(0, 3)), empresaId: ant?.empresaId || db.getContext().empresaId, nome: d.nome.trim(), atualizadoEm: nowISO(), criadoEm: ant?.criadoEm || nowISO() };
  await db.put(store, v, { perm, acao: ant ? `Edição de cadastro (${store})` : `Cadastro (${store})` });
  return v;
}

/** Resumo financeiro de um cliente (painel individual). */
export function resumoCliente(pessoaId, { inicio = null, fim = null } = {}) {
  const tits = db.all('titulos').filter(t => t.pessoaId === pessoaId && t.status !== 'cancelado');
  const contratos = db.all('contratos').filter(c => c.clienteId === pessoaId);
  let faturado = 0, recebido = 0, aReceber = 0, vencido = 0, reembolsos = 0, despesasDiretas = 0;
  const hoje = today();
  for (const t of tits) {
    const i = infoTitulo(t, hoje);
    const noPeriodo = (!inicio || t.competencia >= inicio) && (!fim || t.competencia <= fim);
    if (t.natureza === 'receber') {
      if (noPeriodo) faturado += t.valor;
      if (i.aberto) { aReceber += i.saldo; if (i.vencido) vencido += i.saldo; }
    }
  }
  const cats = idx.categorias();
  for (const m of db.all('movimentos')) {
    const t = m.tituloId ? db.get('titulos', m.tituloId) : null;
    const pid = m.pessoaId || t?.pessoaId;
    if (pid !== pessoaId) continue;
    if ((inicio && m.data < inicio) || (fim && m.data > fim)) continue;
    for (const r of m.rateio || []) {
      const c = cats.get(r.categoriaId);
      if (!c) continue;
      const d = Math.sign(m.valor);
      if (c.tipo === 'receita') {
        if (c.grupo === 'reembolso') reembolsos += d * r.valor;
        else recebido += d * r.valor;
      } else if (c.grupo !== 'reembolso') despesasDiretas += -d * r.valor;
    }
  }
  const repasses = db.all('repasses').filter(r => r.clienteId === pessoaId && r.status !== 'cancelado').reduce((a, r) => a + r.valor, 0);
  const contratado = contratos.filter(c => c.situacao === 'ativo').reduce((a, c) => a + (c.tipo === 'assessoria_mensal' ? c.valorMensal : (c.valorTotal || 0)), 0);
  return { faturado, recebido, aReceber, vencido, reembolsos, despesasDiretas, repasses, contratado, resultadoDireto: recebido - despesasDiretas - repasses, contratos, titulos: tits };
}
