// Recorrências: geração idempotente de ocorrências (cada ocorrência tem id determinístico
// `${recorrenciaId}-${seq}`), portanto reprocessar nunca duplica lançamentos.

import * as db from '../lib/db.js';
import { uid } from '../lib/util.js';
import { addDays, addMonths, today, nowISO, isValidISO } from '../lib/dates.js';
import { ratearParcial } from './ledger.js';

export const FREQUENCIAS = {
  semanal: { label: 'Semanal', dias: 7 },
  quinzenal: { label: 'Quinzenal', dias: 14 },
  mensal: { label: 'Mensal', meses: 1 },
  bimestral: { label: 'Bimestral', meses: 2 },
  trimestral: { label: 'Trimestral', meses: 3 },
  semestral: { label: 'Semestral', meses: 6 },
  anual: { label: 'Anual', meses: 12 },
  personalizada: { label: 'Personalizada (a cada N dias)', dias: null },
};

/** Datas das ocorrências a partir do início, até `ate` (inclusive), respeitando fim/quantidade. */
export function datasOcorrencias(rec, ate) {
  const f = FREQUENCIAS[rec.frequencia];
  if (!f) return [];
  const out = [];
  const limite = rec.fim && rec.fim < ate ? rec.fim : ate;
  const maxQ = rec.quantidade || 600;
  const dia = +rec.inicio.slice(8, 10);
  for (let seq = 1; seq <= maxQ; seq++) {
    let data;
    if (f.meses) data = addMonths(rec.inicio, (seq - 1) * f.meses, dia);
    else data = addDays(rec.inicio, (seq - 1) * (f.dias || rec.intervaloDias || 30));
    if (data > limite) break;
    out.push({ seq, data });
  }
  return out;
}

function horizonte(rec) {
  const meses = db.getConfig('geral', {}).horizonteRecorrenciaMeses || 6;
  const f = FREQUENCIAS[rec.frequencia];
  const m = f?.meses && f.meses > meses ? f.meses : meses;
  return addMonths(today(), m);
}

function tituloDaOcorrencia(rec, seq, data) {
  const mod = rec.modelo;
  return {
    ...mod, id: `${rec.id}-${seq}`, vencimento: data, competencia: data,
    rateio: mod.rateio.map(r => ({ ...r })), recorrenciaId: rec.id, recorrenciaSeq: seq,
    status: mod.status === 'rascunho' ? 'rascunho' : 'pendente', criadoEm: nowISO(),
  };
}

/** Cria a recorrência e as ocorrências até o horizonte (sem gravar). */
export function opsNovaRecorrencia(base, cfg) {
  if (!FREQUENCIAS[cfg.frequencia]) throw new db.ValidationError('Frequência inválida.');
  if (cfg.frequencia === 'personalizada' && !(cfg.intervaloDias > 0)) throw new db.ValidationError('Informe o intervalo em dias.');
  if (cfg.fim && !isValidISO(cfg.fim)) throw new db.ValidationError('Data final da recorrência inválida.');
  const rec = {
    id: uid('rec'), empresaId: base.empresaId, frequencia: cfg.frequencia, intervaloDias: cfg.intervaloDias || null,
    inicio: base.vencimento, fim: cfg.fim || null, quantidade: cfg.quantidade || null, ativa: true,
    modelo: { ...base, id: undefined }, contratoId: base.contratoId || null, criadoEm: nowISO(),
  };
  const ate = horizonte(rec);
  const titulos = datasOcorrencias(rec, ate).map(o => tituloDaOcorrencia(rec, o.seq, o.data));
  if (!titulos.length) titulos.push(tituloDaOcorrencia(rec, 1, rec.inicio));
  rec.geradaAte = titulos[titulos.length - 1].vencimento;
  return { ops: [{ type: 'put', store: 'recorrencias', value: rec }], titulos, rec };
}

/** Gera ocorrências pendentes de todas as recorrências ativas (idempotente). */
export async function sincronizarRecorrencias() {
  const ops = [];
  for (const rec of db.all('recorrencias')) {
    if (!rec.ativa) continue;
    const ate = horizonte(rec);
    let ultima = rec.geradaAte;
    for (const o of datasOcorrencias(rec, ate)) {
      const id = `${rec.id}-${o.seq}`;
      if (db.get('titulos', id)) continue;
      ops.push({ type: 'put', store: 'titulos', value: tituloDaOcorrencia(rec, o.seq, o.data) });
      ultima = o.data;
    }
    if (ultima !== rec.geradaAte) ops.push({ type: 'put', store: 'recorrencias', value: { ...rec, geradaAte: ultima } });
  }
  if (ops.length) await db.commit(ops, { acao: 'Geração automática de ocorrências recorrentes', origem: 'rotina' });
  return ops.length;
}

/** Encerra a recorrência a partir de uma ocorrência (cancela as futuras em aberto, sem pagamento). */
export async function encerrarRecorrencia(recId, aPartirSeq, justificativa) {
  const rec = db.get('recorrencias', recId);
  if (!rec) return;
  const { infoTitulo } = await import('./ledger.js');
  const ops = [];
  let fim = null;
  for (const t of db.all('titulos').filter(x => x.recorrenciaId === recId)) {
    if (t.recorrenciaSeq < aPartirSeq) { if (!fim || t.vencimento > fim) fim = t.vencimento; continue; }
    const i = infoTitulo(t);
    if (i.pago > 0 || !i.aberto) continue;
    ops.push({ type: 'put', store: 'titulos', value: { ...t, status: 'cancelado', motivoCancelamento: justificativa || 'Recorrência encerrada' } });
  }
  ops.push({ type: 'put', store: 'recorrencias', value: { ...rec, ativa: false, fim: fim || rec.inicio, encerradaEm: nowISO() } });
  await db.commit(ops, { perm: 'lancamento.editar', acao: 'Encerramento de recorrência', justificativa });
}

export { ratearParcial };
