// Leitores de arquivos. Planilhas são tratadas exclusivamente como DADOS:
// nenhuma fórmula é avaliada e nenhum conteúdo é executado.

import { loadXLSX } from '../lib/export.js';
import { toCents } from '../lib/money.js';
import { parseDate } from '../lib/dates.js';

export const LIMITE_BYTES = 30 * 1024 * 1024;
const EXT_OK = ['csv', 'txt', 'xls', 'xlsx', 'ofx', 'qfx'];

export function extensao(nome) { return (nome.split('.').pop() || '').toLowerCase(); }
export function validarArquivo(file) {
  const ext = extensao(file.name);
  if (!EXT_OK.includes(ext)) throw new Error(`Formato “.${ext}” não suportado. Use XLSX, XLS, CSV ou OFX.`);
  if (file.size > LIMITE_BYTES) throw new Error(`Arquivo muito grande (${(file.size / 1048576).toFixed(1)} MB). Limite: 30 MB — divida o período em arquivos menores.`);
  if (file.size === 0) throw new Error('O arquivo está vazio.');
  return ext;
}

/** Decodifica texto detectando a codificação: BOM, UTF-8 válido ou Windows-1252 (padrão de bancos brasileiros). */
export function decodificar(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return { texto: new TextDecoder('utf-8').decode(b.subarray(3)), codificacao: 'UTF-8 (BOM)' };
  if (b[0] === 0xFF && b[1] === 0xFE) return { texto: new TextDecoder('utf-16le').decode(b.subarray(2)), codificacao: 'UTF-16 LE' };
  if (b[0] === 0xFE && b[1] === 0xFF) return { texto: new TextDecoder('utf-16be').decode(b.subarray(2)), codificacao: 'UTF-16 BE' };
  try { return { texto: new TextDecoder('utf-8', { fatal: true }).decode(b), codificacao: 'UTF-8' }; }
  catch (e) { return { texto: new TextDecoder('windows-1252').decode(b), codificacao: 'Windows-1252 (ANSI)' }; }
}

/** Detecta o delimitador mais consistente nas primeiras linhas. */
export function detectarDelimitador(texto) {
  const linhas = texto.split(/\r?\n/).filter(l => l.trim()).slice(0, 25);
  let melhor = ';', melhorScore = -1;
  for (const d of [';', ',', '\t', '|']) {
    const counts = linhas.map(l => contarForaDeAspas(l, d));
    const nonzero = counts.filter(c => c > 0);
    if (!nonzero.length) continue;
    const moda = moda_(nonzero);
    const consist = counts.filter(c => c === moda).length;
    const score = consist * 10 + moda;
    if (score > melhorScore) { melhorScore = score; melhor = d; }
  }
  return melhor;
}
function contarForaDeAspas(l, d) { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) n++; } return n; }
function moda_(arr) { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]; }

/** CSV conforme RFC 4180 (aspas, quebras de linha dentro de campos). */
export function parseCSV(texto, delim) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (q) {
      if (ch === '"') { if (texto[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
}

/** Converte célula de planilha em texto/número preservando identificadores longos. */
function celula(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return v;
  if (v instanceof Date) return v;
  return String(v).replace(/ /g, ' ').trim();
}

export async function lerPlanilha(buf) {
  const XLSX = await loadXLSX();
  const wb = XLSX.read(buf, { type: 'array', cellFormula: false, cellHTML: false, cellDates: false, raw: false, dense: true });
  const abas = wb.SheetNames.map(nome => {
    const ws = wb.Sheets[nome];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '', blankrows: false }).map(r => r.map(celula));
    return { nome, rows };
  }).filter(a => a.rows.length);
  if (!abas.length) throw new Error('A planilha não contém dados.');
  return abas;
}

// ---------- OFX ----------
function tag(bloco, nome) {
  const m = bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i'));
  return m ? m[1].trim() : '';
}
/** Lê extratos OFX 1.x (SGML) e 2.x (XML). */
export function parseOFX(buf) {
  let { texto, codificacao } = decodificar(buf);
  if (/CHARSET:\s*1252/i.test(texto) && codificacao === 'UTF-8' && /Ã[\x80-\xBF]/.test(texto) === false) {
    // já é UTF-8 válido; mantém.
  }
  if (!/<OFX>/i.test(texto)) throw new Error('Arquivo OFX inválido (marcação <OFX> ausente).');
  const org = tag(texto, 'ORG');
  const fid = tag(texto, 'FID');
  const bankId = tag(texto, 'BANKID');
  const acctId = tag(texto, 'ACCTID');
  const branch = tag(texto, 'BRANCHID');
  const dtStart = parseDate(tag(texto, 'DTSTART'));
  const dtEnd = parseDate(tag(texto, 'DTEND'));
  const ledger = texto.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>)/i);
  let saldoFinal = null, saldoData = null;
  if (ledger) {
    const amt = tag(ledger[1], 'BALAMT');
    saldoFinal = toCents(amt, { decimal: amt.includes(',') && !amt.includes('.') ? ',' : '.' });
    saldoData = parseDate(tag(ledger[1], 'DTASOF'));
  }
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map(b => b.split(/<\/STMTTRN>/i)[0]);
  const linhas = blocos.map((b, i) => {
    const amt = tag(b, 'TRNAMT');
    return {
      _linha: i + 1,
      tipoOFX: tag(b, 'TRNTYPE').toUpperCase(),
      data: parseDate(tag(b, 'DTPOSTED')),
      valor: toCents(amt, { decimal: amt.includes(',') && !amt.includes('.') ? ',' : '.' }),
      fitid: tag(b, 'FITID'),
      checknum: tag(b, 'CHECKNUM'),
      refnum: tag(b, 'REFNUM'),
      nome: decodeEntities(tag(b, 'NAME')),
      memo: decodeEntities(tag(b, 'MEMO')),
    };
  });
  return { org, fid, bankId, acctId, branch, dtStart, dtEnd, saldoFinal, saldoData, linhas, codificacao, asaas: /asaas/i.test(org) || bankId === '461' };
}
function decodeEntities(s) { return s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'"); }

/** Lê qualquer arquivo suportado e devolve abas tabulares ou dados OFX. */
export async function lerArquivo(file, buf) {
  const ext = validarArquivo(file);
  if (ext === 'ofx' || ext === 'qfx') return { formato: 'ofx', ofx: parseOFX(buf) };
  if (ext === 'csv' || ext === 'txt') {
    const { texto, codificacao } = decodificar(buf);
    if (/^\s*OFXHEADER|<OFX>/i.test(texto.slice(0, 2000))) return { formato: 'ofx', ofx: parseOFX(buf) };
    const delim = detectarDelimitador(texto);
    return { formato: 'csv', codificacao, delimitador: delim, abas: [{ nome: file.name, rows: parseCSV(texto, delim) }] };
  }
  // XLS/XLSX — alguns bancos exportam CSV ou HTML com extensão .xls; o SheetJS identifica pelo conteúdo.
  const head = new Uint8Array(buf.slice(0, 8));
  const isZip = head[0] === 0x50 && head[1] === 0x4B;
  const isOle = head[0] === 0xD0 && head[1] === 0xCF;
  if (!isZip && !isOle) {
    const { texto, codificacao } = decodificar(buf);
    if (!/<table|<html/i.test(texto.slice(0, 4000))) {
      const delim = detectarDelimitador(texto);
      return { formato: 'csv', codificacao, delimitador: delim, abas: [{ nome: file.name, rows: parseCSV(texto, delim) }], aviso: 'O arquivo tem extensão de planilha, mas é texto delimitado; foi lido como CSV.' };
    }
  }
  return { formato: ext, abas: await lerPlanilha(buf) };
}
