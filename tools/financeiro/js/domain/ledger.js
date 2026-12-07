// Motor financeiro (razão gerencial).
//
// Modelo:
//  - TÍTULO (store `titulos`): a obrigação — conta a receber ou a pagar. Tem valor, vencimento,
//    competência e rateio por categoria/centro/projeto. Não movimenta saldo.
//  - MOVIMENTO (store `movimentos`): o efeito real numa conta financeira, com data efetiva.
//    Tipos: 'baixa' (recebimento/pagamento de título), 'transferencia' (sempre em par, mesma
//    transferenciaId), 'ajuste' (justificado, fora do resultado) e 'estorno' (reverso de outro).
//  - Valores sempre em centavos inteiros. Movimento: valor > 0 entrada, < 0 saída.
//    `principal`, `acrescimo` e `desconto` têm o mesmo sinal de `valor`.
//  - Situação do título é DERIVADA dos movimentos (nunca digitada): pendente, parcial, quitado...
//  - Pagamento registrado ≠ conciliação: conciliação é o vínculo com a linha do extrato externo.

import * as db from '../lib/db.js';
import { uid, byId, groupBy, norm } from '../lib/util.js';
import { allocate, sum, fmt } from '../lib/money.js';
import { today, nowISO, isValidISO, addMonths, ym } from '../lib/dates.js';
import { catByCodigo, GRUPOS } from './seed.js';
import { can } from './auth.js';

const { ValidationError } = db;

// ---------- Índices memorizados (recalculados a cada gravação) ----------
let versao = 0;
db.onChange(() => { versao++; });
const memo = new Map();
export function memoize(key, fn) {
  const m = memo.get(key);
  const emp = db.getContext().empresaId + (db.getContext().consolidado ? '*' : '');
  if (m && m.v === versao && m.emp === emp) return m.val;
  const val = fn();
  memo.set(key, { v: versao, emp, val });
  return val;
}
export const idx = {
  movsPorTitulo: () => memoize('movsPorTitulo', () => groupBy(db.all('movimentos').filter(m => m.tituloId), m => m.tituloId)),
  movsPorConta: () => memoize('movsPorConta', () => groupBy(db.all('movimentos'), m => m.contaId)),
  categorias: () => memoize('categorias', () => byId(db.all('categorias'))),
  contas: () => memoize('contas', () => byId(db.all('contas'))),
  pessoas: () => memoize('pessoas', () => byId(db.all('pessoas'))),
  centros: () => memoize('centros', () => byId(db.all('centros'))),
  contratos: () => memoize('contratos', () => byId(db.all('contratos'))),
  projetos: () => memoize('projetos', () => byId(db.all('projetos'))),
  titulos: () => memoize('titulos', () => byId(db.all('titulos'))),
};

// ---------- Categorias ----------
export function grupoDe(catId) {
  const c = idx.categorias().get(catId);
  return c ? (c.grupo || null) : null;
}
export function entraNoResultado(catId) { const g = grupoDe(catId); return !!(g && GRUPOS[g]?.resultado); }
export function nomeCategoria(catId, completo = true) {
  const cats = idx.categorias();
  const c = cats.get(catId);
  if (!c) return 'Sem categoria';
  if (!completo || !c.paiId) return c.nome;
  const p = cats.get(c.paiId);
  return p ? `${p.nome} › ${c.nome}` : c.nome;
}
export function categoriaRaiz(catId) {
  const cats = idx.categorias();
  let c = cats.get(catId);
  for (let i = 0; c && c.paiId && i < 10; i++) c = cats.get(c.paiId);
  return c || null;
}
/** Lista de categorias para seletores (hierárquica). */
export function categoriasParaSelecao(tipo) {
  const all = db.all('categorias').filter(c => c.ativa !== false && (!tipo || c.tipo === tipo));
  const roots = all.filter(c => !c.paiId).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0));
  const out = [];
  const walk = (c, depth) => {
    out.push({ id: c.id, label: (depth ? '  '.repeat(depth) + '› ' : '') + c.nome, nome: c.nome, depth, tipo: c.tipo, grupo: c.grupo });
    all.filter(x => x.paiId === c.id).sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0)).forEach(x => walk(x, depth + 1));
  };
  roots.forEach(r => walk(r, 0));
  return out;
}

// ---------- Situação de títulos ----------
/** Informações derivadas de um título a partir dos seus movimentos. */
export function infoTitulo(t, hoje = today()) {
  const movs = idx.movsPorTitulo().get(t.id) || [];
  const s = t.natureza === 'receber' ? 1 : -1;
  const pago = s * sum(movs.map(m => m.principal || 0));
  const descontos = s * sum(movs.map(m => m.desconto || 0));
  const acrescimos = s * sum(movs.map(m => m.acrescimo || 0));
  const recebidoTotal = s * sum(movs.map(m => m.valor || 0));
  const saldo = (t.valor || 0) - pago - descontos;
  const validos = movs.filter(m => !m.estornadoPorId && m.tipo !== 'estorno');
  const conciliados = validos.length > 0 && validos.every(m => !!m.conciliacaoId);
  const ultimo = validos.map(m => m.data).sort().pop() || null;
  let status;
  if (t.status === 'cancelado') status = 'cancelado';
  else if (t.status === 'rascunho') status = 'rascunho';
  else if (t.status === 'aguardando_aprovacao') status = 'aguardando_aprovacao';
  else if (t.status === 'rejeitado') status = 'rejeitado';
  else if (saldo <= 0 && (pago > 0 || descontos > 0)) status = conciliados ? 'conciliado' : 'quitado';
  else if (pago > 0) status = 'parcial';
  else if (t.vencimento && t.vencimento < hoje) status = 'vencido';
  else status = t.status === 'agendado' ? 'agendado' : t.status === 'aprovado' ? 'aprovado' : 'pendente';
  const aberto = ['pendente', 'agendado', 'aprovado', 'vencido', 'parcial', 'aguardando_aprovacao'].includes(status);
  const vencido = aberto && saldo > 0 && t.vencimento && t.vencimento < hoje;
  const teveEstorno = movs.some(m => m.tipo === 'estorno');
  return { pago, descontos, acrescimos, recebidoTotal, saldo: Math.max(0, saldo), saldoBruto: saldo, status, aberto, vencido, conciliados, ultimoPagamento: ultimo, movimentos: movs, teveEstorno };
}
export function rotuloStatus(t, info) {
  if (info.status === 'quitado') return t.natureza === 'receber' ? 'Recebido' : 'Pago';
  if (info.status === 'parcial') return t.natureza === 'receber' ? 'Recebido parcialmente' : 'Pago parcialmente';
  return null;
}

// ---------- Validações ----------
function validarRateio(rateio, total, tipo) {
  if (!Array.isArray(rateio) || !rateio.length) throw new ValidationError('Informe a categoria.');
  const cats = idx.categorias();
  for (const r of rateio) {
    if (!r.categoriaId || !cats.get(r.categoriaId)) throw new ValidationError('Categoria inválida no rateio.');
    if (tipo && cats.get(r.categoriaId).tipo !== tipo) throw new ValidationError(`A categoria “${cats.get(r.categoriaId).nome}” não é de ${tipo}.`);
    if (!Number.isInteger(r.valor) || r.valor <= 0) throw new ValidationError('Cada parte do rateio deve ter valor positivo.');
  }
  const s = sum(rateio.map(r => r.valor));
  if (s !== total) throw new ValidationError(`O rateio soma ${fmt(s)}, mas o valor do lançamento é ${fmt(total)}. Ajuste as partes para que a soma seja igual ao total.`);
}
function exigirConta(contaId) {
  const c = idx.contas().get(contaId);
  if (!c) throw new ValidationError('Selecione a conta financeira.');
  if (c.ativa === false) throw new ValidationError('A conta selecionada está inativa.');
  return c;
}
function exigirData(d, nome = 'data') { if (!isValidISO(d)) throw new ValidationError(`Informe uma ${nome} válida.`); }

/** Rateio proporcional do valor de um título para um valor parcial (centavos exatos). */
export function ratearParcial(rateio, valorParcial) {
  const partes = allocate(Math.abs(valorParcial), rateio.map(r => r.valor));
  return rateio.map((r, i) => ({ categoriaId: r.categoriaId, centroId: r.centroId || null, projetoId: r.projetoId || null, valor: partes[i] })).filter(r => r.valor > 0);
}

// ---------- Títulos ----------
function precisaAprovacao(natureza, valor) {
  const cfg = db.getConfig('geral', {});
  return cfg.aprovacoesAtivas && natureza === 'pagar' && valor >= (cfg.limiteAprovacaoDespesa || 0);
}

/**
 * Monta um título a partir de dados de formulário/importação (sem gravar).
 */
export function novoTitulo(d) {
  const empresaId = d.empresaId || db.getContext().empresaId;
  const valor = d.valor;
  if (!['receber', 'pagar'].includes(d.natureza)) throw new ValidationError('Natureza inválida.');
  if (!Number.isInteger(valor) || valor <= 0) throw new ValidationError('Informe um valor maior que zero.');
  if (!d.descricao || !String(d.descricao).trim()) throw new ValidationError('Informe a descrição.');
  exigirData(d.vencimento, 'data de vencimento');
  const rateio = d.rateio && d.rateio.length ? d.rateio : (d.categoriaId ? [{ categoriaId: d.categoriaId, centroId: d.centroId || null, projetoId: d.projetoId || null, valor }] : []);
  validarRateio(rateio, valor, d.natureza === 'receber' ? 'receita' : 'despesa');
  const u = db.getContext().user;
  let status = d.status || 'pendente';
  if (status !== 'rascunho' && precisaAprovacao(d.natureza, valor) && !can('lancamento.aprovar')) status = 'aguardando_aprovacao';
  return {
    id: d.id || uid('tit'), empresaId, natureza: d.natureza, subtipo: d.subtipo || null,
    descricao: String(d.descricao).trim(), valor, vencimento: d.vencimento,
    competencia: d.competencia || d.vencimento, emissao: d.emissao || null,
    pessoaId: d.pessoaId || null, contaPrevistaId: d.contaPrevistaId || null, formaId: d.formaId || null,
    rateio, categoriaId: rateio[0].categoriaId, centroId: rateio[0].centroId || null,
    contratoId: d.contratoId || null, projetoId: d.projetoId || rateio[0].projetoId || null, profissionalId: d.profissionalId || null,
    documento: d.documento || null, idExterno: d.idExterno || null, cobrancaId: d.cobrancaId || null,
    obs: d.obs || '', tags: d.tags || [], status,
    recorrenciaId: d.recorrenciaId || null, recorrenciaSeq: d.recorrenciaSeq ?? null,
    parcelamentoId: d.parcelamentoId || null, parcela: d.parcela || null, totalParcelas: d.totalParcelas || null,
    origem: d.origem || 'manual', importacaoId: d.importacaoId || null, demo: d.demo || undefined,
    criadoPor: u?.id || null, criadoPorNome: u?.nome || null, criadoEm: nowISO(),
  };
}

/** Movimento de baixa (sem gravar). */
export function novaBaixa(t, { data, contaId, valorPago, juros = 0, multa = 0, desconto = 0, formaId = null, obs = '', refExterna = null, idExterno = null, origem = 'manual', importacaoId = null, conciliacaoId = null, saldoAtual = null, rateioAcrescimo = null }) {
  exigirData(data, 'data do pagamento');
  exigirConta(contaId);
  const acrescimo = (juros || 0) + (multa || 0);
  if (!Number.isInteger(valorPago) || valorPago <= 0) throw new ValidationError('Informe o valor pago/recebido.');
  if (acrescimo < 0 || desconto < 0) throw new ValidationError('Juros, multa e desconto não podem ser negativos.');
  const principal = valorPago - acrescimo;
  if (principal < 0) throw new ValidationError('Juros e multa não podem superar o valor pago.');
  const saldo = saldoAtual ?? infoTitulo(t).saldo;
  if (principal + desconto > saldo) {
    throw new ValidationError(`O valor principal (${fmt(principal)}) somado ao desconto excede o saldo em aberto (${fmt(saldo)}). Lance a diferença como juros/multa ou ajuste o título.`);
  }
  if (t.status === 'aguardando_aprovacao') throw new ValidationError('Este lançamento aguarda aprovação e ainda não pode ser baixado.');
  if (t.status === 'cancelado') throw new ValidationError('Lançamento cancelado não pode ser baixado.');
  const s = t.natureza === 'receber' ? 1 : -1;
  const rateio = principal > 0 ? ratearParcial(t.rateio, principal) : [];
  if (acrescimo > 0) {
    const codigo = t.natureza === 'receber' ? 'rec.fin.juros' : 'desp.tarifas.juros';
    const cat = catByCodigo(codigo, t.empresaId);
    rateio.push(...(rateioAcrescimo || [{ categoriaId: cat?.id || t.rateio[0].categoriaId, centroId: t.rateio[0].centroId || null, projetoId: null, valor: acrescimo, acrescimo: true }]));
  }
  const u = db.getContext().user;
  return {
    id: uid('mov'), empresaId: t.empresaId, contaId, data, tipo: 'baixa', tituloId: t.id,
    valor: s * valorPago, principal: s * principal, acrescimo: s * acrescimo, desconto: s * desconto,
    rateio, descricao: t.descricao, pessoaId: t.pessoaId || null, formaId: formaId || t.formaId || null,
    refExterna, idExterno, origem, importacaoId, conciliacaoId, obs,
    criadoPor: u?.id || null, criadoEm: nowISO(),
  };
}

/** Cria ou edita um lançamento (título), com recorrência, parcelamento e baixa imediata opcionais. */
export async function salvarTitulo(d, { escopo = 'esta' } = {}) {
  const ops = [];
  const existente = d.id ? db.get('titulos', d.id) : null;
  if (existente) {
    if (!can('lancamento.editar')) throw new db.PermissionError('Sem permissão para editar lançamentos.');
    const info = infoTitulo(existente);
    const novo = { ...novoTitulo({ ...existente, ...d, empresaId: existente.empresaId }), criadoPor: existente.criadoPor, criadoPorNome: existente.criadoPorNome, criadoEm: existente.criadoEm, atualizadoEm: nowISO(), atualizadoPor: db.getContext().user?.id };
    if (existente.recorrenciaId) novo.recEditado = true;
    if (novo.natureza !== existente.natureza && info.movimentos.length) throw new ValidationError('Não é possível trocar receita/despesa de um lançamento com pagamentos registrados.');
    if (info.pago + info.descontos > novo.valor) throw new ValidationError(`O novo valor (${fmt(novo.valor)}) é menor do que o já pago/recebido (${fmt(info.pago + info.descontos)}).`);
    if (existente.status === 'aguardando_aprovacao' && !can('lancamento.aprovar')) novo.status = 'aguardando_aprovacao';
    ops.push({ type: 'put', store: 'titulos', value: novo });
    if (escopo === 'futuras' && existente.recorrenciaId) {
      const rec = db.get('recorrencias', existente.recorrenciaId);
      if (rec) {
        const campos = { descricao: novo.descricao, valor: novo.valor, rateio: novo.rateio, categoriaId: novo.categoriaId, centroId: novo.centroId, pessoaId: novo.pessoaId, contaPrevistaId: novo.contaPrevistaId, formaId: novo.formaId, tags: novo.tags, obs: novo.obs, contratoId: novo.contratoId, projetoId: novo.projetoId };
        ops.push({ type: 'put', store: 'recorrencias', value: { ...rec, modelo: { ...rec.modelo, ...campos }, atualizadoEm: nowISO() } });
        for (const t of db.all('titulos').filter(x => x.recorrenciaId === rec.id && x.recorrenciaSeq > existente.recorrenciaSeq)) {
          const i = infoTitulo(t);
          if (!i.aberto || i.pago > 0 || t.status === 'cancelado') continue;
          ops.push({ type: 'put', store: 'titulos', value: { ...t, ...campos, rateio: novo.rateio.map(r => ({ ...r })), atualizadoEm: nowISO() } });
        }
      }
    }
    await db.commit(ops, { perm: 'lancamento.editar', acao: escopo === 'futuras' ? 'Edição de lançamento recorrente (esta e futuras)' : 'Edição de lançamento' });
    return novo;
  }

  if (!can('lancamento.criar')) throw new db.PermissionError('Sem permissão para criar lançamentos.');
  const base = novoTitulo(d);
  const titulos = [];
  if (d.parcelamento && d.parcelamento.n > 1) {
    const p = d.parcelamento;
    if (p.n > 360) throw new ValidationError('Quantidade de parcelas muito alta.');
    const parcId = uid('par');
    const valores = p.valores && p.valores.length === p.n ? p.valores : allocate(base.valor, Array(p.n).fill(1));
    if (sum(valores) !== base.valor) throw new ValidationError('A soma das parcelas difere do valor total.');
    ops.push({ type: 'put', store: 'parcelamentos', value: { id: parcId, empresaId: base.empresaId, descricao: base.descricao, natureza: base.natureza, valorTotal: base.valor, n: p.n, primeiroVencimento: base.vencimento, intervaloMeses: p.intervaloMeses || 1, pessoaId: base.pessoaId, criadoEm: nowISO(), juros: p.juros || 0 } });
    for (let i = 0; i < p.n; i++) {
      const venc = addMonths(base.vencimento, i * (p.intervaloMeses || 1), +base.vencimento.slice(8, 10));
      const rat = ratearParcial(base.rateio, valores[i]);
      titulos.push({ ...base, id: uid('tit'), valor: valores[i], rateio: rat, vencimento: venc, competencia: d.competenciaUnica ? base.competencia : venc, parcelamentoId: parcId, parcela: i + 1, totalParcelas: p.n, descricao: `${base.descricao} (${i + 1}/${p.n})` });
    }
  } else if (d.recorrencia && d.recorrencia.frequencia) {
    const { opsNovaRecorrencia } = await import('./recorrencia.js');
    const r = opsNovaRecorrencia(base, d.recorrencia);
    ops.push(...r.ops);
    titulos.push(...r.titulos);
  } else {
    titulos.push(base);
  }
  for (const t of titulos) ops.push({ type: 'put', store: 'titulos', value: t });
  if (titulos.some(t => t.status === 'aguardando_aprovacao')) {
    ops.push({ type: 'put', store: 'aprovacoes', value: { id: uid('apv'), empresaId: base.empresaId, tipo: 'despesa_acima_limite', entidade: 'titulos', entidadeIds: titulos.map(t => t.id), valor: sum(titulos.map(t => t.valor)), descricao: base.descricao, status: 'pendente', solicitadoPor: db.getContext().user?.id, solicitadoPorNome: db.getContext().user?.nome, solicitadoEm: nowISO() } });
  }
  // Baixa imediata (lançamento já pago/recebido): apenas o primeiro título/parcela.
  if (d.baixa && titulos[0].status !== 'aguardando_aprovacao') {
    const t0 = titulos[0];
    ops.push({ type: 'put', store: 'movimentos', value: novaBaixa(t0, { ...d.baixa, valorPago: d.baixa.valorPago || t0.valor, saldoAtual: t0.valor }) });
  }
  await db.commit(ops, { perm: 'lancamento.criar', acao: titulos.length > 1 ? `Criação de lançamento (${titulos.length} ocorrências)` : 'Criação de lançamento' });
  return titulos[0];
}

export async function registrarBaixa(tituloId, dados) {
  const t = db.get('titulos', tituloId);
  if (!t) throw new ValidationError('Lançamento não encontrado.');
  const mov = novaBaixa(t, dados);
  await db.commit([{ type: 'put', store: 'movimentos', value: mov }], { perm: 'lancamento.baixar', acao: t.natureza === 'receber' ? 'Registro de recebimento' : 'Registro de pagamento' });
  return mov;
}
/** Quita vários títulos pelo saldo em aberto, numa única transação. */
export async function baixarEmLote(ids, { data, contaId, formaId = null }) {
  const ops = [];
  for (const id of ids) {
    const t = db.get('titulos', id);
    if (!t) continue;
    const i = infoTitulo(t);
    if (!i.aberto || i.saldo <= 0 || t.status === 'aguardando_aprovacao') continue;
    ops.push({ type: 'put', store: 'movimentos', value: novaBaixa(t, { data, contaId: contaId || t.contaPrevistaId, valorPago: i.saldo, formaId, saldoAtual: i.saldo }) });
  }
  if (!ops.length) throw new ValidationError('Nenhum lançamento em aberto entre os selecionados.');
  await db.commit(ops, { perm: 'lancamento.baixar', acao: `Baixa em lote (${ops.length})` });
  return ops.length;
}

/** Estorna um movimento: cria o reverso (mantendo o original) — nunca apaga silenciosamente. */
export async function estornar(movId, justificativa) {
  const m = db.get('movimentos', movId);
  if (!m) throw new ValidationError('Movimento não encontrado.');
  if (m.estornadoPorId) throw new ValidationError('Este movimento já foi estornado.');
  if (m.tipo === 'estorno') throw new ValidationError('Não é possível estornar um estorno. Registre um novo lançamento.');
  if (!justificativa) throw new ValidationError('Informe a justificativa do estorno.');
  const ops = [];
  const pares = m.transferenciaId ? db.all('movimentos').filter(x => x.transferenciaId === m.transferenciaId && x.tipo === 'transferencia') : [m];
  const estornoTransfId = m.transferenciaId ? uid('trf') : null;
  for (const o of pares) {
    const rev = {
      ...o, id: uid('mov'), tipo: 'estorno', data: today() < o.data ? o.data : today(),
      valor: -o.valor, principal: -(o.principal || 0), acrescimo: -(o.acrescimo || 0), desconto: -(o.desconto || 0),
      estornoDeId: o.id, conciliacaoId: null, refExterna: null, idExterno: null, origem: 'estorno', importacaoId: null,
      transferenciaId: estornoTransfId, justificativa, descricao: `Estorno: ${o.descricao || ''}`,
      criadoPor: db.getContext().user?.id || null, criadoEm: nowISO(),
    };
    ops.push({ type: 'put', store: 'movimentos', value: rev });
    ops.push({ type: 'put', store: 'movimentos', value: { ...o, estornadoPorId: rev.id } });
  }
  await db.commit(ops, { perm: 'lancamento.estornar', acao: 'Estorno de movimento', justificativa });
}

/** Exclui movimento ainda não conciliado (ex.: baixa registrada por engano). Fica na auditoria. */
export async function excluirMovimento(movId, justificativa) {
  const m = db.get('movimentos', movId);
  if (!m) return;
  if (m.conciliacaoId) throw new ValidationError('Movimento conciliado: desfaça a conciliação antes, ou registre um estorno.');
  if (m.estornadoPorId || m.estornoDeId) throw new ValidationError('Movimentos envolvidos em estorno não podem ser excluídos.');
  const alvo = m.transferenciaId ? db.all('movimentos').filter(x => x.transferenciaId === m.transferenciaId) : [m];
  if (alvo.some(x => x.conciliacaoId)) throw new ValidationError('Uma das pernas da transferência está conciliada. Desfaça a conciliação antes.');
  await db.commit(alvo.map(x => ({ type: 'del', store: 'movimentos', id: x.id })), { perm: 'lancamento.excluir', acao: 'Exclusão de movimento', justificativa });
}

/** Cancela um título (exclusão lógica). Títulos com pagamentos exigem estorno prévio. */
export async function cancelarTitulo(tituloId, justificativa) {
  const t = db.get('titulos', tituloId);
  if (!t) return;
  const i = infoTitulo(t);
  if (i.movimentos.some(m => !m.estornadoPorId && m.tipo !== 'estorno')) throw new ValidationError('Há pagamentos/recebimentos registrados. Estorne-os antes de cancelar.');
  await db.commit([{ type: 'put', store: 'titulos', value: { ...t, status: 'cancelado', canceladoEm: nowISO(), canceladoPor: db.getContext().user?.id, motivoCancelamento: justificativa } }], { perm: 'lancamento.excluir', acao: 'Cancelamento de lançamento', justificativa });
}
/** Exclusão definitiva apenas para rascunhos sem movimento. */
export async function excluirRascunho(tituloId) {
  const t = db.get('titulos', tituloId);
  if (!t || t.status !== 'rascunho') throw new ValidationError('Somente rascunhos podem ser excluídos definitivamente. Use “Cancelar”.');
  if ((idx.movsPorTitulo().get(t.id) || []).length) throw new ValidationError('Rascunho com movimentos não pode ser excluído.');
  await db.commit([{ type: 'del', store: 'titulos', id: t.id }], { perm: 'lancamento.excluir', acao: 'Exclusão de rascunho' });
}

export async function duplicarTitulo(tituloId) {
  const t = db.get('titulos', tituloId);
  if (!t) return null;
  const { id, recorrenciaId, recorrenciaSeq, parcelamentoId, parcela, totalParcelas, idExterno, cobrancaId, importacaoId, ...rest } = t;
  return salvarTitulo({ ...rest, status: 'pendente', origem: 'manual', descricao: t.descricao.replace(/\s*\(\d+\/\d+\)$/, '') + ' (cópia)' });
}

/** Renegociação: altera vencimento e/ou valor, guardando histórico de cobrança. */
export async function renegociar(tituloId, { novoVencimento, novoValor, motivo }) {
  const t = db.get('titulos', tituloId);
  if (!t) throw new ValidationError('Lançamento não encontrado.');
  const i = infoTitulo(t);
  if (!i.aberto) throw new ValidationError('Apenas lançamentos em aberto podem ser renegociados.');
  exigirData(novoVencimento, 'novo vencimento');
  const valor = novoValor ?? t.valor;
  if (valor < i.pago + i.descontos) throw new ValidationError('O novo valor é menor do que o já recebido.');
  const hist = [...(t.historicoCobranca || []), { em: nowISO(), por: db.getContext().user?.nome, tipo: 'renegociacao', de: { vencimento: t.vencimento, valor: t.valor }, para: { vencimento: novoVencimento, valor }, motivo }];
  const rateio = valor === t.valor ? t.rateio : ratearParcial(t.rateio, valor);
  await db.commit([{ type: 'put', store: 'titulos', value: { ...t, vencimento: novoVencimento, vencimentoOriginal: t.vencimentoOriginal || t.vencimento, valor, rateio, historicoCobranca: hist, atualizadoEm: nowISO() } }], { perm: 'lancamento.editar', acao: 'Renegociação', justificativa: motivo });
}
export async function registrarCobranca(tituloId, { canal, nota }) {
  const t = db.get('titulos', tituloId);
  if (!t) return;
  const hist = [...(t.historicoCobranca || []), { em: nowISO(), por: db.getContext().user?.nome, tipo: 'contato', canal, nota }];
  await db.commit([{ type: 'put', store: 'titulos', value: { ...t, historicoCobranca: hist } }], { perm: 'lancamento.editar', acao: 'Registro de contato de cobrança' });
}

// ---------- Aprovações ----------
export async function decidirAprovacao(aprovId, aprovar, motivo = '') {
  const a = db.get('aprovacoes', aprovId);
  if (!a || a.status !== 'pendente') throw new ValidationError('Solicitação não encontrada ou já decidida.');
  const u = db.getContext().user;
  const cfg = db.getConfig('geral', {});
  if (cfg.aprovacaoDupla && a.solicitadoPor === u?.id) throw new ValidationError('A aprovação deve ser feita por pessoa diferente de quem solicitou.');
  const ops = [{ type: 'put', store: 'aprovacoes', value: { ...a, status: aprovar ? 'aprovado' : 'rejeitado', decididoPor: u?.id, decididoPorNome: u?.nome, decididoEm: nowISO(), motivo } }];
  for (const id of a.entidadeIds || []) {
    const t = db.get('titulos', id);
    if (t) ops.push({ type: 'put', store: 'titulos', value: { ...t, status: aprovar ? 'aprovado' : 'rejeitado', aprovadoPor: u?.nome, aprovadoEm: nowISO() } });
  }
  await db.commit(ops, { perm: 'lancamento.aprovar', acao: aprovar ? 'Aprovação de despesa' : 'Rejeição de despesa', justificativa: motivo || null });
}

// ---------- Transferências ----------
export function opsTransferencia({ origemId, destinoId, valor, data, descricao = '', transferenciaId = null, refExterna = null, origem = 'manual', importacaoId = null, conciliacaoOrigem = null, conciliacaoDestino = null }) {
  if (!origemId || !destinoId) throw new ValidationError('Informe as contas de origem e destino.');
  if (origemId === destinoId) throw new ValidationError('Origem e destino devem ser contas diferentes.');
  const o = exigirConta(origemId), de = exigirConta(destinoId);
  if (o.empresaId !== de.empresaId) throw new ValidationError('Transferência entre pessoas jurídicas diferentes não é transferência interna: registre como mútuo/repasse em cada empresa.');
  if (!Number.isInteger(valor) || valor <= 0) throw new ValidationError('Informe um valor maior que zero.');
  exigirData(data);
  const tid = transferenciaId || uid('trf');
  const u = db.getContext().user;
  const desc = descricao || `Transferência ${o.nome} → ${de.nome}`;
  const base = { empresaId: o.empresaId, data, tipo: 'transferencia', transferenciaId: tid, descricao: desc, rateio: [], principal: 0, acrescimo: 0, desconto: 0, origem, importacaoId, refExterna, criadoPor: u?.id || null, criadoEm: nowISO() };
  return {
    transferenciaId: tid,
    ops: [
      { type: 'put', store: 'movimentos', value: { ...base, id: uid('mov'), contaId: origemId, contraContaId: destinoId, valor: -valor, conciliacaoId: conciliacaoOrigem } },
      { type: 'put', store: 'movimentos', value: { ...base, id: uid('mov'), contaId: destinoId, contraContaId: origemId, valor, conciliacaoId: conciliacaoDestino } },
    ],
  };
}
export async function criarTransferencia(d) {
  const { ops } = opsTransferencia(d);
  await db.commit(ops, { perm: 'lancamento.criar', acao: 'Transferência entre contas' });
}
export async function editarTransferencia(transferenciaId, { valor, data, descricao, origemId, destinoId }) {
  const legs = db.all('movimentos').filter(m => m.transferenciaId === transferenciaId && m.tipo === 'transferencia');
  if (legs.length !== 2) throw new ValidationError('Transferência inconsistente (pernas ausentes).');
  if (legs.some(l => l.conciliacaoId)) throw new ValidationError('Transferência conciliada: desfaça a conciliação para editar.');
  const { ops } = opsTransferencia({ origemId, destinoId, valor, data, descricao, transferenciaId });
  ops[0].value.id = legs.find(l => l.valor < 0).id;
  ops[1].value.id = legs.find(l => l.valor > 0).id;
  await db.commit(ops, { perm: 'lancamento.editar', acao: 'Edição de transferência' });
}

// ---------- Ajuste de saldo ----------
export async function ajustarSaldo({ contaId, data, valor, justificativa }) {
  exigirConta(contaId);
  exigirData(data);
  if (!Number.isInteger(valor) || valor === 0) throw new ValidationError('Informe o valor do ajuste (positivo ou negativo).');
  if (!justificativa || justificativa.length < 10) throw new ValidationError('O ajuste exige justificativa detalhada (causa identificada).');
  const u = db.getContext().user;
  const m = { id: uid('mov'), empresaId: idx.contas().get(contaId).empresaId, contaId, data, valor, tipo: 'ajuste', rateio: [], principal: 0, acrescimo: 0, desconto: 0, descricao: 'Ajuste de saldo justificado', justificativa, origem: 'manual', criadoPor: u?.id, criadoEm: nowISO() };
  await db.commit([{ type: 'put', store: 'movimentos', value: m }], { perm: 'lancamento.estornar', acao: 'Ajuste de saldo', justificativa });
}

// ---------- Saldos ----------
/**
 * Saldo CONFIRMADO de uma conta numa data: saldo inicial + movimentos efetivos até a data.
 * Movimentos anteriores à data do saldo inicial não são somados (já estão no saldo inicial).
 */
export function saldoConta(contaId, ate = today(), { somenteConciliados = false } = {}) {
  const c = idx.contas().get(contaId);
  if (!c) return 0;
  const movs = idx.movsPorConta().get(contaId) || [];
  let s = c.saldoInicial || 0;
  for (const m of movs) {
    if (m.data > ate) continue;
    if (c.dataSaldoInicial && m.data < c.dataSaldoInicial) continue;
    if (somenteConciliados && !m.conciliacaoId) continue;
    s += m.valor;
  }
  return s;
}
/** Saldo PROJETADO: confirmado + títulos em aberto (receber +, pagar −) com vencimento até a data. */
export function saldoProjetado(contaIds, ate, { incluirVencidos = true, hoje = today() } = {}) {
  const set = new Set(contaIds);
  let s = 0;
  for (const id of set) s += saldoConta(id, ate < hoje ? ate : hoje);
  // movimentos futuros já registrados (agendados com data efetiva futura)
  for (const id of set) for (const m of (idx.movsPorConta().get(id) || [])) if (m.data > hoje && m.data <= ate) s += m.valor;
  for (const t of db.all('titulos')) {
    if (t.contaPrevistaId && !set.has(t.contaPrevistaId)) continue;
    const i = infoTitulo(t, hoje);
    if (!i.aberto || i.saldo <= 0 || t.status === 'aguardando_aprovacao') continue;
    if (t.vencimento > ate) continue;
    if (!incluirVencidos && t.vencimento < hoje) continue;
    s += t.natureza === 'receber' ? i.saldo : -i.saldo;
  }
  return s;
}
export function contasNoTotal() { return db.all('contas').filter(c => c.ativa !== false && c.noTotal !== false && c.tipo !== 'cartao'); }

// ---------- Linhas unificadas de lançamentos (para listagens) ----------
export function linhasLancamentos({ incluirTransferencias = true, hoje = today() } = {}) {
  const pessoas = idx.pessoas(), contas = idx.contas();
  const rows = [];
  for (const t of db.all('titulos')) {
    const i = infoTitulo(t, hoje);
    const ultimaConta = i.movimentos.filter(m => !m.estornadoPorId && m.tipo !== 'estorno').map(m => m.contaId).pop() || t.contaPrevistaId;
    rows.push({
      id: t.id, kind: 'titulo', t, info: i, natureza: t.natureza,
      data: i.ultimoPagamento && !i.aberto ? i.ultimoPagamento : t.vencimento,
      vencimento: t.vencimento, competencia: t.competencia, pagamento: i.ultimoPagamento,
      descricao: t.descricao, pessoa: pessoas.get(t.pessoaId)?.nome || '', pessoaId: t.pessoaId,
      categoria: t.rateio.length > 1 ? `Rateio (${t.rateio.length} categorias)` : nomeCategoria(t.categoriaId),
      categoriaId: t.categoriaId, conta: contas.get(ultimaConta)?.nome || '', contaId: ultimaConta,
      valor: t.natureza === 'receber' ? t.valor : -t.valor, saldo: i.saldo, status: i.status, vencido: i.vencido,
      origem: t.origem, tags: t.tags || [], centroId: t.centroId, contratoId: t.contratoId, projetoId: t.projetoId, profissionalId: t.profissionalId,
      conciliado: i.conciliados,
    });
  }
  if (incluirTransferencias) {
    const porTransf = groupBy(db.all('movimentos').filter(m => m.tipo === 'transferencia' || (m.tipo === 'estorno' && m.transferenciaId)), m => m.transferenciaId);
    for (const [tid, legs] of porTransf) {
      const saida = legs.find(l => l.valor < 0), entrada = legs.find(l => l.valor > 0);
      if (!saida || !entrada) continue;
      const estornado = legs.some(l => l.estornadoPorId) || legs.some(l => l.tipo === 'estorno');
      rows.push({
        id: tid, kind: 'transferencia', legs, natureza: 'transferencia', data: saida.data, vencimento: saida.data, competencia: saida.data, pagamento: saida.data,
        descricao: saida.descricao, pessoa: '', categoria: 'Transferência entre contas', conta: `${contas.get(saida.contaId)?.nome || '?'} → ${contas.get(entrada.contaId)?.nome || '?'}`,
        contaId: saida.contaId, valor: entrada.valor, saldo: 0, status: estornado ? 'estornado' : (legs.every(l => l.conciliacaoId) ? 'conciliado' : 'quitado'),
        origem: saida.origem, tags: [], conciliado: legs.every(l => l.conciliacaoId),
      });
    }
    for (const m of db.all('movimentos').filter(m => m.tipo === 'ajuste')) {
      rows.push({ id: m.id, kind: 'ajuste', m, natureza: 'ajuste', data: m.data, vencimento: m.data, competencia: m.data, pagamento: m.data, descricao: m.descricao, pessoa: '', categoria: 'Ajuste de saldo (fora do resultado)', conta: contas.get(m.contaId)?.nome || '', contaId: m.contaId, valor: m.valor, saldo: 0, status: m.conciliacaoId ? 'conciliado' : 'quitado', origem: 'manual', tags: [], conciliado: !!m.conciliacaoId });
    }
  }
  return rows;
}

/** Busca textual simples sobre linhas. */
export function filtrarTexto(rows, q) {
  const n = norm(q);
  if (!n) return rows;
  return rows.filter(r => norm(`${r.descricao} ${r.pessoa} ${r.categoria} ${r.conta} ${(r.tags || []).join(' ')} ${r.t?.documento || ''} ${r.t?.idExterno || ''}`).includes(n));
}

export function movimentosValidos() { return db.all('movimentos'); }
export function ymDe(d) { return ym(d); }
