// Exportação de relatórios: CSV (padrão brasileiro), Excel XLSX (SheetJS, carregado sob demanda)
// e PDF via impressão A4 com cabeçalho institucional.

import { download, esc } from './util.js';
import { fmtDateTime, nowISO } from './dates.js';

const SHEETJS_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
let xlsxPromise = null;
/** Carrega a biblioteca SheetJS (leitura/escrita de XLS/XLSX) somente quando necessária. */
export function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!xlsxPromise) {
    xlsxPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SHEETJS_URL;
      s.async = true;
      s.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error('Biblioteca de planilhas indisponível.'));
      s.onerror = () => { xlsxPromise = null; reject(new Error('Não foi possível carregar o leitor de planilhas (sem conexão?). Arquivos CSV e OFX continuam funcionando.')); };
      document.head.appendChild(s);
    });
  }
  return xlsxPromise;
}

/**
 * @param {Array<{label:string, value:(row)=>any, type?:'money'|'date'|'text'|'number'}>} cols
 * Valores monetários devem vir em centavos; são convertidos para reais na exportação.
 */
function matrix(cols, rows, { forCSV = false } = {}) {
  const out = [cols.map(c => c.label)];
  for (const r of rows) {
    out.push(cols.map(c => {
      let v = c.value(r);
      if (v === null || v === undefined) return '';
      if (c.type === 'money') {
        const n = v / 100;
        return forCSV ? n.toFixed(2).replace('.', ',') : n;
      }
      if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const [y, m, d] = v.split('-');
        return `${d}/${m}/${y}`;
      }
      return v;
    }));
  }
  return out;
}
function csvCell(v) {
  let s = String(v ?? '');
  // Proteção contra injeção de fórmulas ao abrir no Excel.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(,\d+)?$/.test(s)) s = "'" + s;
  if (/[;"\n\r]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}
export function exportCSV(filename, cols, rows) {
  const m = matrix(cols, rows, { forCSV: true });
  const txt = '﻿' + m.map(r => r.map(csvCell).join(';')).join('\r\n');
  download(filename.endsWith('.csv') ? filename : filename + '.csv', txt, 'text/csv;charset=utf-8');
}
export async function exportXLSX(filename, sheets) {
  const XLSX = await loadXLSX();
  const wb = XLSX.utils.book_new();
  for (const sh of sheets) {
    const m = sh.matrix || matrix(sh.cols, sh.rows);
    if (sh.header) m.unshift(...sh.header.map(h => [h]), []);
    const ws = XLSX.utils.aoa_to_sheet(m);
    const firstData = sh.header ? sh.header.length + 1 : 0;
    // Formato monetário brasileiro nas colunas de valor.
    if (sh.cols) sh.cols.forEach((c, ci) => {
      if (c.type !== 'money') return;
      for (let ri = firstData + 1; ri < m.length; ri++) {
        const ref = XLSX.utils.encode_cell({ r: ri, c: ci });
        if (ws[ref] && typeof ws[ref].v === 'number') ws[ref].z = '"R$" #,##0.00;[Red]-"R$" #,##0.00';
      }
    });
    ws['!cols'] = (m[firstData] || []).map((_, ci) => ({ wch: Math.min(48, Math.max(10, ...m.slice(firstData).map(r => String(r[ci] ?? '').length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, (sh.name || 'Planilha').slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  }
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : filename + '.xlsx');
}

/**
 * Imprime (ou salva em PDF) um conteúdo HTML com cabeçalho institucional em A4.
 * @param {{titulo:string, periodo?:string, filtros?:string, responsavel?:string, html:string, orientacao?:'retrato'|'paisagem'}} r
 */
export function printReport(r) {
  const w = window.open('', '_blank');
  if (!w) { alert('Permita pop-ups para gerar o PDF.'); return; }
  const css = [...document.styleSheets].map(s => { try { return [...s.cssRules].map(x => x.cssText).join('\n'); } catch (e) { return ''; } }).join('\n');
  const base = location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '');
  w.document.write(`<!doctype html><html lang="pt-BR" data-theme="light"><head><meta charset="utf-8"><title>${esc(r.titulo)}</title>
  <base href="${esc(base)}">
  <style>${css}
  @page { size: A4 ${r.orientacao === 'paisagem' ? 'landscape' : 'portrait'}; margin: 12mm; }
  body{background:#fff;color:#111;padding:0;margin:0;font-size:11px}
  .rp-head{display:flex;align-items:center;gap:16px;border-bottom:2px solid #681D32;padding-bottom:8px;margin-bottom:12px}
  .rp-head img{height:36px}
  .rp-head .rp-info{margin-left:auto;text-align:right;font-size:10px;color:#444;line-height:1.5}
  .rp-title{font-size:16px;font-weight:700;margin:4px 0 2px;color:#441321}
  .rp-meta{font-size:10.5px;color:#555;margin-bottom:12px}
  .rp-foot{margin-top:14px;border-top:1px solid #ccc;padding-top:6px;font-size:9.5px;color:#666}
  .card{box-shadow:none!important;border-color:#ddd!important;break-inside:avoid}
  table.t th{position:static}
  .no-print,.btn{display:none!important}
  </style></head><body>
  <div class="rp-head"><img src="assets/logo-light-small.png" alt="Fonseca e Braga"><div class="rp-info">FINANCEIRO FB — Inteligência e Gestão Financeira<br>Emitido em ${esc(fmtDateTime(nowISO()))}${r.responsavel ? `<br>Responsável: ${esc(r.responsavel)}` : ''}</div></div>
  <div class="rp-title">${esc(r.titulo)}</div>
  <div class="rp-meta">${r.periodo ? `Período: ${esc(r.periodo)}` : ''}${r.filtros ? ` · Filtros: ${esc(r.filtros)}` : ''}</div>
  ${r.html}
  <div class="rp-foot">Relatório gerencial gerado pelo Financeiro FB. Não substitui demonstrações contábeis oficiais elaboradas por profissional de contabilidade.</div>
  <script>window.onload=function(){setTimeout(function(){window.print();},350);};<\/script>
  </body></html>`);
  w.document.close();
}
