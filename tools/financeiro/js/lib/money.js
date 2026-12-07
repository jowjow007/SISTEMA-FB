// Aritmética monetária em CENTAVOS INTEIROS.
// Nenhum valor financeiro é armazenado ou somado como ponto flutuante:
// toda entrada é convertida para inteiro de centavos na borda (formulário/importação).

const FMT = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const FMT_NUM = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Detecta o separador decimal predominante em uma coluna de valores textuais.
 * Retorna ',' (padrão brasileiro), '.' ou null (indeterminado).
 */
export function detectDecimalSeparator(values) {
  let comma = 0, dot = 0;
  for (const raw of values) {
    if (raw === null || raw === undefined || typeof raw === 'number') continue;
    const s = String(raw).replace(/[R$\s ()+-]/g, '');
    if (!s) continue;
    const m1 = s.match(/,(\d{1,2})$/);
    const m2 = s.match(/\.(\d{1,2})$/);
    if (m1) comma++;
    else if (m2) dot++;
    else if (/\.\d{3}(,|$)/.test(s) && s.includes(',')) comma++;
    else if (/,\d{3}(\.|$)/.test(s) && s.includes('.')) dot++;
  }
  if (comma === 0 && dot === 0) return null;
  return comma >= dot ? ',' : '.';
}

/** Converte string decimal exata (só dígitos e um ponto) em centavos, arredondando metade para longe de zero. */
function decimalStringToCents(intPart, fracPart, neg) {
  intPart = intPart.replace(/^0+(?=\d)/, '') || '0';
  fracPart = (fracPart || '');
  let cents = parseInt(intPart, 10) * 100 + parseInt((fracPart + '00').slice(0, 2), 10);
  if (fracPart.length > 2 && parseInt(fracPart[2], 10) >= 5) cents += 1;
  if (!Number.isSafeInteger(cents)) return null;
  return neg ? -cents : cents;
}

/**
 * Converte qualquer entrada monetária em centavos inteiros.
 * Aceita: números (de planilhas), "1.234,56", "1234.56", "R$ -1.234,56", "(1.234,56)", "1.234,56-", "1.234,56 D".
 * @param {*} v
 * @param {{decimal?: ','|'.'}} [opts] separador decimal da coluna, quando conhecido
 * @returns {number|null} centavos ou null quando inválido
 */
export function toCents(v, opts = {}) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    const s = String(v);
    if (/e/i.test(s)) return Math.round(v * 100);
    const neg = v < 0;
    const [i, f] = s.replace('-', '').split('.');
    return decimalStringToCents(i, f, neg);
  }
  let s = String(v).trim();
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  // Indicadores de débito/crédito usados por alguns bancos
  const dc = s.match(/\s*([DC])$/i);
  if (dc) { if (dc[1].toUpperCase() === 'D') neg = !neg; s = s.slice(0, -dc[0].length); }
  s = s.replace(/R\$|BRL|[\s ]/gi, '');
  if (s.endsWith('-')) { neg = !neg; s = s.slice(0, -1); }
  if (s.startsWith('-')) { neg = !neg; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  let dec = opts.decimal || null;
  const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
  if (!dec) {
    if (lc >= 0 && ld >= 0) dec = lc > ld ? ',' : '.';
    else if (lc >= 0) dec = (s.match(/,/g).length === 1) ? ',' : 'none';
    else if (ld >= 0) {
      const count = s.match(/\./g).length;
      const after = s.length - ld - 1;
      dec = (count === 1 && after !== 3) ? '.' : 'none';
    } else dec = 'none';
  }
  let intPart, fracPart = '';
  if (dec === 'none') {
    intPart = s.replace(/[.,]/g, '');
  } else {
    const idx = s.lastIndexOf(dec);
    if (idx < 0) { intPart = s.replace(/[.,]/g, ''); }
    else {
      intPart = s.slice(0, idx).replace(/[.,]/g, '');
      fracPart = s.slice(idx + 1);
      if (/[.,]/.test(fracPart)) return null;
    }
  }
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(fracPart)) return null;
  return decimalStringToCents(intPart || '0', fracPart, neg);
}

/** Formata centavos como moeda brasileira: R$ 1.234,56 */
export function fmt(cents, { sign = false, blankZero = false } = {}) {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '—';
  if (blankZero && cents === 0) return '';
  cents = cents || 0; // evita “-R$ 0,00”
  const s = FMT.format(cents / 100);
  if (sign && cents > 0) return '+' + s;
  return s;
}
/** Formata sem símbolo: 1.234,56 */
export function fmtNum(cents) {
  if (cents === null || cents === undefined) return '';
  return FMT_NUM.format(cents / 100);
}
/** Formato compacto para eixos e cartões estreitos: R$ 12,9 mil / R$ 1,2 mi */
export function fmtCompact(cents) {
  if (cents === null || cents === undefined) return '—';
  const v = cents / 100, a = Math.abs(v);
  const sg = v < 0 ? '-' : '';
  if (a >= 1e6) return `${sg}R$ ${(a / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mi`;
  if (a >= 1e3) return `${sg}R$ ${(a / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil`;
  return `${sg}R$ ${a.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}
/** Valor para campo de formulário (sem símbolo). */
export function toInput(cents) { return cents === null || cents === undefined ? '' : fmtNum(cents); }

/**
 * Distribui um total inteiro de centavos proporcionalmente a pesos, sem perder centavos
 * (método do maior resto). A soma do resultado é sempre exatamente `total`.
 */
export function allocate(total, weights) {
  const n = weights.length;
  if (!n) return [];
  const sw = weights.reduce((a, b) => a + Math.abs(b), 0);
  const sign = total < 0 ? -1 : 1;
  const T = Math.abs(total);
  if (sw === 0) return splitEven(total, n);
  const raw = weights.map(w => (T * Math.abs(w)) / sw);
  const base = raw.map(Math.floor);
  let rest = T - base.reduce((a, b) => a + b, 0);
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; k < order.length && rest > 0; k++, rest--) base[order[k][1]]++;
  return base.map(x => x * sign);
}
/** Divide igualmente; a diferença de centavos vai para as primeiras parcelas. */
export function splitEven(total, n) {
  const sign = total < 0 ? -1 : 1, T = Math.abs(total);
  const q = Math.floor(T / n), r = T % n;
  return Array.from({ length: n }, (_, i) => (q + (i < r ? 1 : 0)) * sign);
}
export function sum(arr) { let s = 0; for (const x of arr) s += x || 0; return s; }

/** Percentual a/b — retorna null quando não há denominador válido (nunca inventa percentual). */
export function pct(a, b) {
  if (!b || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  return (a / b) * 100;
}
export function fmtPct(p, digits = 1) {
  if (p === null || p === undefined || !Number.isFinite(p)) return '—';
  return p.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + '%';
}
/** Aplica percentual (em %, ex.: 12.5) sobre centavos, arredondando ao centavo. */
export function applyPct(cents, percent) {
  return Math.round((cents * percent) / 100);
}
