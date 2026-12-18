// Motor de conciliação bancária.
// Compara linhas de extrato externo (Asaas/banco) com movimentos internos, com pontuação de
// confiança, correspondências 1:1, 1:N e N:1, e detecção de divergências. Nunca ajusta saldo
// automaticamente: diferenças exigem causa identificada e registrada.

import * as db from '../lib/db.js';
import { uid, tokens, jaccard, onlyDigits, groupBy } from '../lib/util.js';
import { diffDays, nowISO, today } from '../lib/dates.js';
import { sum, fmt } from '../lib/money.js';
import { idx, saldoConta } from '../domain/ledger.js';

const { ValidationError } = db;

export const SITUACOES = {
  conciliado: 'Conciliado', sugerido: 'Correspondência sugerida', pendente: 'Pendente', div_valor: 'Divergência de valor',
  div_data: 'Divergência de data', sem_correspondencia: 'Sem correspondência', duplicidade: 'Possível duplicidade',
  estornado: 'Lançamento estornado', transferencia: 'Transferência identificada', aguardando: 'Aguardando crédito ou compensação', ignorado: 'Ignorado',
};

function cfg() { return db.getConfig('geral', {}); }

/** Pontua a correspondência entre uma linha de extrato e um movimento interno (0–100). */
export function pontuar(linha, mov, { toleranciaDias = cfg().toleranciaDias ?? 3 } = {}) {
  if (!mov || Math.sign(mov.valor) !== Math.sign(linha.valor)) return null;
  const motivos = [], divergencias = [];
  if (linha.refKey && mov.refExterna && linha.refKey === mov.refExterna) {
    motivos.push('Mesmo identificador externo');
    if (mov.valor !== linha.valor) divergencias.push(`Valor: extrato ${fmt(linha.valor)} × interno ${fmt(mov.valor)}`);
    return { score: mov.valor === linha.valor ? 100 : 80, motivos, divergencias };
  }
  let score = 0;
  const dv = Math.abs(mov.valor - linha.valor);
  if (dv === 0) { score += 50; motivos.push('Valor idêntico'); }
  else if (dv <= Math.max(100, Math.abs(linha.valor) * 0.01)) { score += 20; divergencias.push(`Diferença de valor de ${fmt(dv)}`); }
  else return null;
  const dd = Math.abs(diffDays(mov.data, linha.data));
  if (dd === 0) { score += 25; motivos.push('Mesma data'); }
  else if (dd <= 1) { score += 22; motivos.push('Data próxima (1 dia)'); }
  else if (dd <= 3) { score += 16; motivos.push(`Data próxima (${dd} dias)`); }
  else if (dd <= toleranciaDias) { score += 10; motivos.push(`Dentro da tolerância (${dd} dias)`); }
  else if (dd <= 10) { score += 4; divergencias.push(`Diferença de ${dd} dias na data`); }
  else divergencias.push(`Diferença de ${dd} dias na data`);
  const pessoa = mov.pessoaId ? idx.pessoas().get(mov.pessoaId) : null;
  const sim = jaccard(tokens(linha.descricao), tokens(`${mov.descricao || ''} ${pessoa?.nome || ''}`));
  if (sim > 0) { score += Math.round(15 * sim); if (sim >= 0.3) motivos.push('Descrição semelhante'); }
  const docLinha = (String(linha.descricao).match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/) || [])[0];
  if (docLinha && pessoa?.documento && onlyDigits(docLinha) === pessoa.documento) { score += 10; motivos.push('CPF/CNPJ do favorecido confere'); }
  return { score: Math.min(99, score), motivos, divergencias };
}

/** Movimentos internos ainda não conciliados de uma conta. */
export function movimentosPendentes(contaId) {
  return (idx.movsPorConta().get(contaId) || []).filter(m => !m.conciliacaoId && !m.estornadoPorId && m.tipo !== 'estorno');
}
export function linhasPendentes(contaId) {
  return db.all('extrato').filter(l => l.contaId === contaId && l.status === 'pendente');
}

/** Melhores candidatos 1:1 para uma linha. */
export function candidatos(linha, movs, opts) {
  const out = [];
  for (const m of movs) {
    const p = pontuar(linha, m, opts);
    if (p && p.score >= 40) out.push({ mov: m, ...p });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** Combinação de até `max` valores que somam exatamente o alvo (busca com poda). */
export function subconjuntoSoma(itens, alvo, max = 6) {
  const lista = itens.filter(i => Math.sign(i.valor) === Math.sign(alvo) && Math.abs(i.valor) <= Math.abs(alvo)).slice(0, 24);
  lista.sort((a, b) => Math.abs(b.valor) - Math.abs(a.valor));
  const A = Math.abs(alvo);
  let achado = null, passos = 0;
  const rec = (start, acc, escolhidos) => {
    if (achado || passos++ > 40000) return;
    if (acc === A && escolhidos.length >= 2) { achado = [...escolhidos]; return; }
    if (escolhidos.length >= max || acc > A) return;
    for (let i = start; i < lista.length; i++) {
      const v = Math.abs(lista[i].valor);
      if (acc + v > A) continue;
      escolhidos.push(lista[i]);
      rec(i + 1, acc + v, escolhidos);
      escolhidos.pop();
      if (achado) return;
    }
  };
  rec(0, 0, []);
  return achado;
}

/**
 * Gera sugestões para todas as linhas pendentes de uma conta.
 * Retorna [{tipo:'1:1'|'N:1'|'1:N', linhas:[...], movs:[...], score, motivos, divergencias}]
 */
export function sugerir(contaId) {
  const linhas = linhasPendentes(contaId);
  const movs = movimentosPendentes(contaId);
  const usadosMov = new Set(), usadosLin = new Set();
  const sugestoes = [];
  const pares = [];
  for (const l of linhas) for (const c of candidatos(l, movs)) pares.push({ l, ...c });
  pares.sort((a, b) => b.score - a.score);
  for (const p of pares) {
    if (usadosMov.has(p.mov.id) || usadosLin.has(p.l.id)) continue;
    const concorrentes = pares.filter(x => x.l.id === p.l.id && x.mov.id !== p.mov.id && !usadosMov.has(x.mov.id) && x.score >= p.score - 5).length;
    usadosMov.add(p.mov.id); usadosLin.add(p.l.id);
    sugestoes.push({ tipo: '1:1', linhas: [p.l], movs: [p.mov], score: concorrentes ? Math.min(p.score, 70) : p.score, motivos: p.motivos, divergencias: concorrentes ? [...p.divergencias, 'Há outro lançamento com o mesmo valor e data — confira.'] : p.divergencias, ambigua: !!concorrentes });
  }
  // N:1 — vários movimentos internos formam uma linha do extrato (ex.: lote, transferência agrupada).
  for (const l of linhas.filter(x => !usadosLin.has(x.id))) {
    const janela = movs.filter(m => !usadosMov.has(m.id) && Math.abs(diffDays(m.data, l.data)) <= 5);
    const comb = subconjuntoSoma(janela, l.valor);
    if (comb) {
      comb.forEach(m => usadosMov.add(m.id)); usadosLin.add(l.id);
      sugestoes.push({ tipo: 'N:1', linhas: [l], movs: comb, score: 65, motivos: [`${comb.length} lançamentos somam exatamente o valor do extrato`], divergencias: [] });
    }
  }
  // 1:N — um movimento interno corresponde a várias linhas (ex.: pagamento parcial em duas transferências).
  for (const m of movs.filter(x => !usadosMov.has(x.id))) {
    const janela = linhas.filter(l => !usadosLin.has(l.id) && Math.abs(diffDays(m.data, l.data)) <= 5);
    const comb = subconjuntoSoma(janela, m.valor);
    if (comb) {
      comb.forEach(l => usadosLin.add(l.id)); usadosMov.add(m.id);
      sugestoes.push({ tipo: '1:N', linhas: comb, movs: [m], score: 60, motivos: [`${comb.length} linhas do extrato somam exatamente o lançamento`], divergencias: [] });
    }
  }
  return sugestoes.sort((a, b) => b.score - a.score);
}

/** Operações de conciliação (sem gravar) — valida que as somas são idênticas. */
export function opsConciliar({ linhas, movs, score = null, auto = false, origem = 'manual', importacaoId = null, obs = '' }) {
  if (!linhas.length || !movs.length) throw new ValidationError('Selecione ao menos uma linha do extrato e um lançamento interno.');
  const contas = new Set([...linhas.map(l => l.contaId), ...movs.map(m => m.contaId)]);
  if (contas.size > 1) throw new ValidationError('Linhas e lançamentos devem ser da mesma conta.');
  const sl = sum(linhas.map(l => l.valor)), sm = sum(movs.map(m => m.valor));
  if (sl !== sm) throw new ValidationError(`As somas não conferem: extrato ${fmt(sl)} × lançamentos ${fmt(sm)} (diferença ${fmt(sl - sm)}). Registre a causa da diferença (tarifa, juros, estorno) antes de conciliar.`);
  if (linhas.some(l => l.status === 'conciliado' && l.conciliacaoId) || movs.some(m => m.conciliacaoId)) throw new ValidationError('Algum item já está conciliado.');
  const id = uid('con');
  const data = linhas.map(l => l.data).sort().pop();
  const conc = { id, empresaId: linhas[0].empresaId, contaId: linhas[0].contaId, data, extratoIds: linhas.map(l => l.id), movimentoIds: movs.map(m => m.id), tipo: `${movs.length > 1 ? 'N' : '1'}:${linhas.length > 1 ? 'N' : '1'}`, score, auto, origem, importacaoId, obs, valor: sl, criadoPor: db.getContext().user?.id || null, criadoPorNome: db.getContext().user?.nome || null, criadoEm: nowISO() };
  const ops = [{ type: 'put', store: 'conciliacoes', value: conc }];
  for (const l of linhas) ops.push({ type: 'put', store: 'extrato', value: { ...l, status: 'conciliado', conciliacaoId: id } });
  for (const m of movs) ops.push({ type: 'put', store: 'movimentos', value: { ...m, conciliacaoId: id } });
  return { ops, conc };
}
export async function conciliar(args) {
  const { ops } = opsConciliar(args);
  await db.commit(ops, { perm: 'conciliacao.executar', acao: args.auto ? 'Conciliação automática' : 'Conciliação manual' });
}
export async function desfazerConciliacao(concId, justificativa) {
  const c = db.get('conciliacoes', concId);
  if (!c) return;
  const ops = [{ type: 'del', store: 'conciliacoes', id: c.id }];
  for (const id of c.extratoIds) { const l = db.get('extrato', id); if (l) ops.push({ type: 'put', store: 'extrato', value: { ...l, status: 'pendente', conciliacaoId: null } }); }
  for (const id of c.movimentoIds) { const m = db.get('movimentos', id); if (m) ops.push({ type: 'put', store: 'movimentos', value: { ...m, conciliacaoId: null } }); }
  await db.commit(ops, { perm: 'conciliacao.executar', acao: 'Conciliação desfeita', justificativa });
}
export async function ignorarLinhas(ids, justificativa) {
  const ops = ids.map(id => db.get('extrato', id)).filter(Boolean).map(l => ({ type: 'put', store: 'extrato', value: { ...l, status: 'ignorado', motivoIgnorado: justificativa } }));
  await db.commit(ops, { perm: 'conciliacao.executar', acao: 'Linhas de extrato marcadas como ignoradas', justificativa });
}
export async function reativarLinhas(ids) {
  const ops = ids.map(id => db.get('extrato', id)).filter(Boolean).map(l => ({ type: 'put', store: 'extrato', value: { ...l, status: 'pendente', motivoIgnorado: null } }));
  await db.commit(ops, { perm: 'conciliacao.executar', acao: 'Linhas de extrato reativadas' });
}

/** Concilia automaticamente as sugestões inequívocas (somente se habilitado nas configurações). */
export async function autoConciliar(contaId, { limiar = 95 } = {}) {
  const sug = sugerir(contaId).filter(s => s.tipo === '1:1' && s.score >= limiar && !s.ambigua && !s.divergencias.length);
  const ops = [];
  for (const s of sug) ops.push(...opsConciliar({ linhas: s.linhas, movs: s.movs, score: s.score, auto: true, origem: 'automatica' }).ops);
  if (ops.length) await db.commit(ops, { perm: 'conciliacao.executar', acao: `Conciliação automática (${sug.length})` });
  return sug.length;
}

/** Saldo informado pelo extrato x saldo calculado no sistema. */
export function confrontoSaldo(contaId) {
  const linhas = db.all('extrato').filter(l => l.contaId === contaId && l.saldoInformado !== null && l.saldoInformado !== undefined);
  const imps = db.all('importacoes').filter(i => i.contaId === contaId && i.status !== 'desfeita' && i.saldoFinalInformado !== null && i.saldoFinalInformado !== undefined);
  let ref = null;
  for (const i of imps) if (!ref || i.saldoFinalData > ref.data) ref = { data: i.saldoFinalData, valor: i.saldoFinalInformado, fonte: `Importação ${i.arquivoNome}` };
  if (!ref && linhas.length) {
    const ult = linhas.sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.ordem || 0) - (b.ordem || 0)).pop();
    ref = { data: ult.data, valor: ult.saldoInformado, fonte: 'Última linha do extrato' };
  }
  if (!ref) return null;
  const calculado = saldoConta(contaId, ref.data);
  return { ...ref, calculado, diferenca: ref.valor - calculado };
}

/** Resumo da conciliação de uma conta num período. */
export function resumo(contaId, inicio, fim) {
  const linhas = db.all('extrato').filter(l => l.contaId === contaId && (!inicio || l.data >= inicio) && (!fim || l.data <= fim));
  const conc = linhas.filter(l => l.status === 'conciliado');
  const pend = linhas.filter(l => l.status === 'pendente');
  const ign = linhas.filter(l => l.status === 'ignorado');
  const movs = (idx.movsPorConta().get(contaId) || []).filter(m => (!inicio || m.data >= inicio) && (!fim || m.data <= fim) && !m.estornadoPorId && m.tipo !== 'estorno');
  const movsSem = movs.filter(m => !m.conciliacaoId);
  const totImp = sum(linhas.map(l => Math.abs(l.valor)));
  const totConc = sum(conc.map(l => Math.abs(l.valor)));
  return {
    linhas: linhas.length, conciliadas: conc.length, pendentes: pend.length, ignoradas: ign.length,
    totalImportado: totImp, totalConciliado: totConc, totalPendente: sum(pend.map(l => Math.abs(l.valor))),
    percentual: linhas.length ? (conc.length + ign.length) / linhas.length * 100 : null,
    movimentosSemExtrato: movsSem.length, valorMovimentosSemExtrato: sum(movsSem.map(m => Math.abs(m.valor))),
    saldo: confrontoSaldo(contaId),
  };
}

/** Detecção de divergências (seção 14.5). */
export function divergencias({ contaId = null } = {}) {
  const out = [];
  const hoje = today();
  const contas = db.all('contas').filter(c => !contaId || c.id === contaId);
  const cobs = db.all('cobrancas');
  const refs = new Set(db.all('movimentos').map(m => m.refExterna).filter(Boolean));
  for (const c of cobs) {
    if (['recebida', 'confirmada'].includes(c.efeito) && !refs.has(`asaas:cob:${c.fatura}`)) {
      out.push({ tipo: 'cobranca_sem_registro', gravidade: 'crit', titulo: 'Cobrança recebida sem registro financeiro', detalhe: `${c.clienteNome} — fatura ${c.fatura} (${fmt(c.valor)})`, ref: c.id, acao: 'Reimporte a planilha de cobranças ou registre o recebimento.' });
    }
  }
  for (const conta of contas) {
    const linhas = db.all('extrato').filter(l => l.contaId === conta.id);
    for (const l of linhas.filter(l => l.status === 'pendente')) {
      if (l.valor > 0) out.push({ tipo: 'credito_sem_origem', gravidade: 'warn', titulo: 'Crédito sem identificação de origem', detalhe: `${conta.nome}: ${l.descricao} (${fmt(l.valor)} em ${l.data.split('-').reverse().join('/')})`, ref: l.id, contaId: conta.id, acao: 'Concilie com um recebimento ou crie o lançamento a partir do extrato.' });
      else out.push({ tipo: 'debito_sem_origem', gravidade: 'warn', titulo: 'Débito do extrato sem lançamento correspondente', detalhe: `${conta.nome}: ${l.descricao} (${fmt(l.valor)})`, ref: l.id, contaId: conta.id, acao: 'Classifique como despesa, tarifa ou transferência.' });
    }
    // Lançamentos internos sem extrato (apenas contas que já têm extrato importado, e até a data do último extrato)
    if (linhas.length) {
      const ultima = linhas.map(l => l.data).sort().pop();
      const primeira = linhas.map(l => l.data).sort()[0];
      for (const m of movimentosPendentes(conta.id).filter(m => m.data >= primeira && m.data <= ultima)) {
        out.push({ tipo: 'lancamento_sem_extrato', gravidade: 'warn', titulo: 'Lançamento sem correspondência no extrato', detalhe: `${conta.nome}: ${m.descricao || ''} (${fmt(m.valor)} em ${m.data.split('-').reverse().join('/')})`, ref: m.id, contaId: conta.id, acao: 'Verifique se o pagamento ocorreu em outra data/conta ou se é duplicado.' });
      }
    }
    const sal = confrontoSaldo(conta.id);
    if (sal && sal.diferenca !== 0) out.push({ tipo: 'saldo_divergente', gravidade: 'crit', titulo: 'Saldo informado diferente do calculado', detalhe: `${conta.nome}: extrato ${fmt(sal.valor)} × sistema ${fmt(sal.calculado)} em ${sal.data.split('-').reverse().join('/')} (diferença ${fmt(sal.diferenca)})`, contaId: conta.id, acao: 'Investigue lançamentos ausentes, duplicados ou o saldo inicial. Nunca ajuste sem identificar a causa.' });
  }
  // Possíveis duplicidades internas: mesma conta, valor, data e descrição semelhante.
  const movs = db.all('movimentos').filter(m => (!contaId || m.contaId === contaId) && !m.estornadoPorId && m.tipo !== 'estorno' && m.tipo !== 'transferencia');
  const grupos = groupBy(movs, m => `${m.contaId}|${m.data}|${m.valor}`);
  for (const [, g] of grupos) {
    if (g.length < 2) continue;
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      if (g[i].refExterna && g[j].refExterna && g[i].refExterna !== g[j].refExterna) continue;
      if (jaccard(tokens(g[i].descricao), tokens(g[j].descricao)) >= 0.5) {
        out.push({ tipo: 'duplicidade', gravidade: 'warn', titulo: 'Possível lançamento duplicado', detalhe: `${g[i].descricao} — ${fmt(g[i].valor)} em ${g[i].data.split('-').reverse().join('/')} (2 registros)`, ref: g[i].id, ref2: g[j].id, acao: 'Confira e estorne/exclua o duplicado, se for o caso.' });
      }
    }
  }
  // Transferência interna classificada como receita: receita cuja descrição cita conta própria / mesmo titular.
  const titulares = db.all('empresas').map(e => tokens(e.nome)).filter(t => t.length);
  for (const t of db.all('titulos').filter(t => t.natureza === 'receber' && t.origem !== 'manual')) {
    const tk = tokens(t.descricao);
    if (titulares.some(tt => tt.length >= 2 && tt.every(x => tk.includes(x)))) out.push({ tipo: 'transferencia_como_receita', gravidade: 'warn', titulo: 'Possível transferência interna classificada como receita', detalhe: t.descricao, ref: t.id, acao: 'Se for transferência entre contas próprias, reclassifique como transferência.' });
  }
  // Estornos no Asaas não refletidos
  for (const c of cobs.filter(c => c.efeito === 'estornada')) {
    const m = db.all('movimentos').find(x => x.refExterna === `asaas:cob:${c.fatura}`);
    if (m && !m.estornadoPorId) out.push({ tipo: 'estorno_nao_refletido', gravidade: 'crit', titulo: 'Estorno não refletido', detalhe: `${c.clienteNome} — fatura ${c.fatura}`, ref: m.id, acao: 'Registre o estorno do recebimento.' });
  }
  // Cobranças confirmadas aguardando crédito há mais de 35 dias
  for (const c of cobs.filter(c => c.efeito === 'confirmada' && c.dataCreditoEstimada && c.dataCreditoEstimada < hoje)) {
    out.push({ tipo: 'aguardando_credito', gravidade: 'info', titulo: 'Crédito previsto não identificado', detalhe: `${c.clienteNome} — fatura ${c.fatura}: crédito previsto para ${c.dataCreditoEstimada.split('-').reverse().join('/')}`, ref: c.id, acao: 'Importe o extrato Asaas mais recente.' });
  }
  return out;
}
