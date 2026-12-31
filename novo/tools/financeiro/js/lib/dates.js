// Datas como strings ISO 'AAAA-MM-DD' (sem fuso horário) — evita deslocamentos de dia.

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const MESES_ABR = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const pad = (n) => String(n).padStart(2, '0');
export function iso(y, m, d) { return `${y}-${pad(m)}-${pad(d)}`; }
export function today() { const d = new Date(); return iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
export function nowISO() { return new Date().toISOString(); }

export function parts(s) { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; }
export function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
export function isValidISO(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const { y, m, d } = parts(s);
  return y >= 1900 && y <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);
}

/**
 * Converte datas brasileiras e de outros formatos para ISO.
 * Aceita: 31/12/2025, 31/12/25, 31-12-2025, 31.12.2025, 2025-12-31, 20251231 (OFX), 20251231120000[-3:BRT],
 * números seriais do Excel e objetos Date.
 */
export function parseDate(v) {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) {
    if (isNaN(v)) return null;
    return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v === 'number') {
    if (v > 20000 && v < 80000) { // serial do Excel (1900)
      const ms = Math.round((v - 25569) * 86400000);
      const d = new Date(ms);
      return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    v = String(v);
  }
  const s = String(v).trim();
  let m;
  if ((m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:[ T].*)?$/))) {
    let [, d, mo, y] = m;
    y = +y; if (y < 100) y += y < 70 ? 2000 : 1900;
    const r = iso(y, +mo, +d);
    return isValidISO(r) ? r : null;
  }
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/))) {
    const r = iso(+m[1], +m[2], +m[3]);
    return isValidISO(r) ? r : null;
  }
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})(\d{0,6})(?:\.\d+)?(?:\[.*\])?$/))) {
    const r = iso(+m[1], +m[2], +m[3]);
    return isValidISO(r) ? r : null;
  }
  return null;
}

export function fmtDate(s) {
  if (!s) return '—';
  if (!isValidISO(s)) return s;
  const { y, m, d } = parts(s);
  return `${pad(d)}/${pad(m)}/${y}`;
}
export function fmtDateShort(s) {
  if (!isValidISO(s)) return s || '—';
  const { m, d } = parts(s);
  return `${pad(d)}/${pad(m)}`;
}
export function fmtDateTime(isoTs) {
  if (!isoTs) return '—';
  const d = new Date(isoTs);
  if (isNaN(d)) return isoTs;
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function toUTC(s) { const { y, m, d } = parts(s); return Date.UTC(y, m - 1, d); }
function fromUTC(ms) { const d = new Date(ms); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); }
export function addDays(s, n) { return fromUTC(toUTC(s) + n * 86400000); }
export function diffDays(a, b) { return Math.round((toUTC(a) - toUTC(b)) / 86400000); } // a - b
/** Soma meses mantendo o dia, limitado ao último dia do mês (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(s, n, diaFixo) {
  const { y, m, d } = parts(s);
  const total = (y * 12 + (m - 1)) + n;
  const ny = Math.floor(total / 12), nm = (total % 12) + 1;
  const dd = Math.min(diaFixo || d, daysInMonth(ny, nm));
  return iso(ny, nm, dd);
}
export function weekday(s) { return new Date(toUTC(s)).getUTCDay(); }

// ---------- Meses / períodos ----------
export function ym(s) { return s ? s.slice(0, 7) : ''; }
export function ymNow() { return today().slice(0, 7); }
export function ymAdd(ymStr, n) { return addMonths(ymStr + '-01', n).slice(0, 7); }
export function ymStart(ymStr) { return ymStr + '-01'; }
export function ymEnd(ymStr) { const [y, m] = ymStr.split('-').map(Number); return iso(y, m, daysInMonth(y, m)); }
export function ymLabel(ymStr, short = false) {
  if (!ymStr) return '';
  const [y, m] = ymStr.split('-').map(Number);
  return short ? `${MESES_ABR[m - 1]}/${String(y).slice(2)}` : `${MESES[m - 1]} de ${y}`;
}
export function monthName(m) { return MESES[m - 1]; }
export function monthsBetween(startYm, endYm) {
  const out = [];
  let c = startYm;
  for (let i = 0; i < 600 && c <= endYm; i++) { out.push(c); c = ymAdd(c, 1); }
  return out;
}
export function daysBetween(a, b) {
  const out = [];
  let c = a;
  for (let i = 0; i < 4000 && c <= b; i++) { out.push(c); c = addDays(c, 1); }
  return out;
}
export function between(s, a, b) { return !!s && s >= a && s <= b; }

/** Período padrão a partir de um preset. */
export function presetPeriod(preset, ref = today()) {
  const { y, m } = parts(ref);
  const cur = ref.slice(0, 7);
  switch (preset) {
    case 'hoje': return { inicio: ref, fim: ref, label: 'Hoje' };
    case 'semana': { const wd = weekday(ref); const i = addDays(ref, -wd); return { inicio: i, fim: addDays(i, 6), label: 'Esta semana' }; }
    case 'mes': return { inicio: ymStart(cur), fim: ymEnd(cur), label: ymLabel(cur) };
    case 'trimestre': { const q = Math.floor((m - 1) / 3); const a = iso(y, q * 3 + 1, 1); return { inicio: a, fim: ymEnd(ym(addMonths(a, 2))), label: `${q + 1}º trimestre de ${y}` }; }
    case 'semestre': { const s = m <= 6 ? 1 : 2; const a = iso(y, s === 1 ? 1 : 7, 1); return { inicio: a, fim: ymEnd(ym(addMonths(a, 5))), label: `${s}º semestre de ${y}` }; }
    case 'ano': return { inicio: iso(y, 1, 1), fim: iso(y, 12, 31), label: String(y) };
    case 'ult30': return { inicio: addDays(ref, -29), fim: ref, label: 'Últimos 30 dias' };
    case 'ult90': return { inicio: addDays(ref, -89), fim: ref, label: 'Últimos 90 dias' };
    case 'ult3m': return { inicio: ymStart(ymAdd(cur, -2)), fim: ymEnd(cur), label: 'Últimos 3 meses' };
    case 'ult6m': return { inicio: ymStart(ymAdd(cur, -5)), fim: ymEnd(cur), label: 'Últimos 6 meses' };
    case 'ult12m': return { inicio: ymStart(ymAdd(cur, -11)), fim: ymEnd(cur), label: 'Últimos 12 meses' };
    default: return { inicio: ymStart(cur), fim: ymEnd(cur), label: ymLabel(cur) };
  }
}
/** Período imediatamente anterior, de mesmo tamanho (para comparativos). */
export function previousPeriod(inicio, fim) {
  // Se for um mês cheio, compara com o mês anterior cheio.
  if (inicio.endsWith('-01') && fim === ymEnd(ym(inicio)) && ym(inicio) === ym(fim)) {
    const p = ymAdd(ym(inicio), -1);
    return { inicio: ymStart(p), fim: ymEnd(p) };
  }
  const len = diffDays(fim, inicio) + 1;
  return { inicio: addDays(inicio, -len), fim: addDays(inicio, -1) };
}
export function periodLabel(inicio, fim) {
  if (inicio === fim) return fmtDate(inicio);
  if (inicio.endsWith('-01') && fim === ymEnd(ym(inicio))) return ymLabel(ym(inicio));
  return `${fmtDate(inicio)} a ${fmtDate(fim)}`;
}
