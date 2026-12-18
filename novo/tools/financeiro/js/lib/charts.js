// Gráficos SVG próprios (sem dependências), ligados aos dados reais.
// Regras aplicadas: paleta categórica em ordem fixa (cor segue a entidade), máximo de 6 fatias
// na rosca (o restante vira "Outras"), um único eixo, linhas de 2px, colunas ≤ 24px com
// ponta arredondada de 4px, grade discreta, dica com valor em destaque e camada de toque maior que a marca.

import { fmt, fmtCompact, fmtPct } from './money.js';

export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
export const OTHER = 'var(--s-other)';

// ---------- Dica flutuante ----------
const tip = () => document.getElementById('tooltip');
export function showTip(evt, title, rows) {
  const t = tip();
  if (!t) return;
  t.replaceChildren();
  if (title) { const d = document.createElement('div'); d.className = 'tt-title'; d.textContent = title; t.appendChild(d); }
  for (const r of rows) {
    const row = document.createElement('div'); row.className = 'tt-row';
    if (r.color) { const k = document.createElement('span'); k.className = 'key'; k.style.background = r.color; row.appendChild(k); }
    const v = document.createElement('span'); v.className = 'v'; v.textContent = r.value; row.appendChild(v);
    if (r.name) { const n = document.createElement('span'); n.className = 'n'; n.textContent = r.name; row.appendChild(n); }
    t.appendChild(row);
  }
  t.hidden = false;
  const x = evt.clientX ?? 0, y = evt.clientY ?? 0;
  const w = t.offsetWidth, h = t.offsetHeight;
  let left = x + 14, top = y + 14;
  if (left + w > window.innerWidth - 8) left = x - w - 14;
  if (top + h > window.innerHeight - 8) top = y - h - 14;
  t.style.left = Math.max(8, left) + 'px';
  t.style.top = Math.max(8, top) + 'px';
}
export function hideTip() { const t = tip(); if (t) t.hidden = true; }
function tipFromElement(el) { const r = el.getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top }; }

// ---------- Escalas ----------
function niceStep(range, count) {
  const raw = range / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / mag;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return step * mag;
}
export function niceTicks(min, max, count = 4) {
  if (min === max) { if (max === 0) return [0, 100]; min = Math.min(0, min); max = max * 1.2 || 1; }
  const step = niceStep(max - min, count);
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v));
  return out;
}

function svgEl(w, h, inner, label) {
  return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${label ? label.replace(/"/g, '') : 'Gráfico'}">${inner}</svg>`;
}
function observe(host, draw) {
  if (host._ro) host._ro.disconnect();
  let last = host.clientWidth;
  const ro = new ResizeObserver(() => {
    if (!host.isConnected) { ro.disconnect(); return; }
    if (Math.abs(host.clientWidth - last) > 4) { last = host.clientWidth; draw(); }
  });
  ro.observe(host);
  host._ro = ro;
}
const escTxt = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------- Minigráfico (tendência de 12 pontos) ----------
export function sparkline(values, { w = 84, h = 26, color = 'var(--text-3)', accent = 'var(--brand)' } = {}) {
  const v = values.filter(x => x !== null && x !== undefined);
  if (v.length < 2) return '';
  const min = Math.min(...v), max = Math.max(...v);
  const r = max - min || 1;
  const pts = values.map((x, i) => [2 + (i * (w - 6)) / (values.length - 1), h - 3 - ((x - min) / r) * (h - 6)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const last = pts[pts.length - 1];
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3" fill="${accent}" stroke="var(--surface)" stroke-width="1.5"/></svg>`;
}

// ---------- Rosca (parte do todo) ----------
/**
 * @param {HTMLElement} host
 * @param {{items:Array<{key,label,value,color?}>, centerLabel?:string, onClick?:(key)=>void, max?:number}} cfg
 * valores em centavos (positivos)
 */
export function donut(host, cfg) {
  const max = cfg.max || 6;
  let items = cfg.items.filter(i => i.value > 0).sort((a, b) => b.value - a.value);
  if (items.length > max) {
    const head = items.slice(0, max - 1);
    const rest = items.slice(max - 1);
    items = [...head, { key: '__outras', label: `Outras (${rest.length})`, value: rest.reduce((a, b) => a + b.value, 0), color: OTHER, children: rest.map(r => r.key) }];
  }
  const total = items.reduce((a, b) => a + b.value, 0);
  if (!total) {
    host.innerHTML = `<div class="empty" style="padding:24px 8px"><p>Sem valores no período selecionado.</p></div>`;
    return;
  }
  const size = 170, R = 78, r = 54, cx = size / 2, cy = size / 2;
  let a0 = -Math.PI / 2;
  const gap = items.length > 1 ? 0.012 : 0;
  let paths = '';
  items.forEach((it, i) => {
    const color = it.color || SERIES[i % SERIES.length];
    it._color = color;
    const frac = it.value / total;
    const a1 = a0 + frac * Math.PI * 2;
    const s = a0 + gap, e = Math.max(s + 0.0001, a1 - gap);
    const large = e - s > Math.PI ? 1 : 0;
    const p = (ang, rad) => `${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    const d = frac >= 0.9999
      ? `M${cx},${cy - R}A${R},${R} 0 1 1 ${cx - 0.01},${cy - R}L${cx - 0.01},${cy - r}A${r},${r} 0 1 0 ${cx},${cy - r}Z`
      : `M${p(s, R)}A${R},${R} 0 ${large} 1 ${p(e, R)}L${p(e, r)}A${r},${r} 0 ${large} 0 ${p(s, r)}Z`;
    paths += `<path class="mark" data-i="${i}" d="${d}" fill="${color}" tabindex="0" style="cursor:pointer;outline:none"></path>`;
    // Percentual escrito dentro da fatia (quando ela tem espaço).
    if (cfg.pctLabels && frac >= 0.06) {
      const m = (a0 + a1) / 2, rm = (R + r) / 2;
      paths += `<text x="${(cx + rm * Math.cos(m)).toFixed(1)}" y="${(cy + rm * Math.sin(m) + 3.5).toFixed(1)}" text-anchor="middle" class="donut-pct">${Math.round(frac * 100)}%</text>`;
    }
    a0 = a1;
  });
  const center = cfg.centerLabel === false ? '' : `<text x="${cx}" y="${cy - 2}" text-anchor="middle" class="donut-center">${escTxt(fmtCompact(total))}</text><text x="${cx}" y="${cy + 15}" text-anchor="middle" class="donut-center-l">${escTxt(cfg.centerLabel || 'Total')}</text>`;
  const fv = cfg.fmtValue || fmt;
  const legend = items.map((it, i) => `<div class="li" data-i="${i}" tabindex="0"><span class="sw" style="background:${it._color}"></span><span class="nm"></span><span class="pc">${fmtPct((it.value / total) * 100)}</span><span class="vl">${fv(it.value)}</span></div>`).join('');
  host.innerHTML = `<div class="donut-wrap ${cfg.vertical ? 'vertical' : ''}"><div class="viz">${svgEl(size, size, paths + center, cfg.label || 'Gráfico circular')}</div><div class="legend">${legend}</div></div>`;
  host.querySelectorAll('.legend .li .nm').forEach((el, i) => { el.textContent = items[i].label; el.title = items[i].label; });
  const marks = [...host.querySelectorAll('path.mark')];
  const hl = (i) => marks.forEach((m, k) => m.classList.toggle('dim', i !== null && k !== i));
  const show = (i, evt) => {
    const it = items[i];
    hl(i);
    showTip(evt, it.label, [{ color: it._color, value: fv(it.value), name: fmtPct((it.value / total) * 100) }]);
  };
  const click = (i) => { if (cfg.onClick) cfg.onClick(items[i].key, items[i]); };
  host.querySelectorAll('[data-i]').forEach(el => {
    const i = +el.dataset.i;
    el.addEventListener('pointermove', (e) => show(i, e));
    el.addEventListener('pointerleave', () => { hl(null); hideTip(); });
    el.addEventListener('focus', () => show(i, tipFromElement(el)));
    el.addEventListener('blur', () => { hl(null); hideTip(); });
    el.addEventListener('click', () => click(i));
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') click(i); });
  });
}

// ---------- Linhas (evolução) ----------
/**
 * @param {{labels:string[], series:Array<{name,values:number[],color?,area?,dashed?}>, height?:number, fmtY?:(v)=>string, onClick?:(i)=>void, zeroLine?:boolean}} cfg
 */
export function lineChart(host, cfg) {
  const draw = () => {
    const W = Math.max(280, host.clientWidth || 600), H = cfg.height || 220;
    const n = cfg.labels.length;
    if (!n) { host.innerHTML = '<div class="empty"><p>Sem dados.</p></div>'; return; }
    const all = cfg.series.flatMap(s => s.values.filter(v => v !== null && v !== undefined));
    const ticks = niceTicks(Math.min(0, ...all), Math.max(0, ...all));
    const fy = cfg.fmtY || fmtCompact;
    const ml = Math.max(...ticks.map(t => fy(t).length)) * 6.3 + 12, mr = 12, mt = 10, mb = 26;
    const pw = W - ml - mr, ph = H - mt - mb;
    const yMin = ticks[0], yMax = ticks[ticks.length - 1];
    const X = (i) => ml + (n === 1 ? pw / 2 : (i * pw) / (n - 1));
    const Y = (v) => mt + ph - ((v - yMin) / (yMax - yMin || 1)) * ph;
    let g = '';
    for (const t of ticks) g += `<line class="gridline" x1="${ml}" x2="${W - mr}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${ml - 8}" y="${Y(t) + 4}" text-anchor="end">${escTxt(fy(t))}</text>`;
    if (yMin < 0) g += `<line class="axisline" x1="${ml}" x2="${W - mr}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    const every = Math.ceil(n / Math.max(2, Math.floor(pw / 64)));
    cfg.labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${escTxt(l)}</text>`; });
    let s = '';
    cfg.series.forEach((se, k) => {
      const color = se.color || SERIES[k % SERIES.length];
      se._color = color;
      const pts = se.values.map((v, i) => v === null || v === undefined ? null : [X(i), Y(v)]);
      let d = '', started = false;
      pts.forEach((p) => { if (!p) { started = false; return; } d += `${started ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`; started = true; });
      if (se.area) {
        const valid = pts.filter(Boolean);
        if (valid.length > 1) s += `<path d="${d}L${valid[valid.length - 1][0].toFixed(1)},${Y(Math.max(0, yMin))}L${valid[0][0].toFixed(1)},${Y(Math.max(0, yMin))}Z" fill="${color}" opacity=".10"/>`;
      }
      s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${se.dashed ? 'stroke-dasharray="5 4"' : ''}/>`;
      const lastI = pts.map((p, i) => p ? i : -1).filter(i => i >= 0).pop();
      if (lastI !== undefined && lastI >= 0) s += `<circle cx="${pts[lastI][0]}" cy="${pts[lastI][1]}" r="4" fill="${color}" stroke="var(--surface)" stroke-width="2"/>`;
    });
    const cross = `<line class="crosshair" x1="0" x2="0" y1="${mt}" y2="${mt + ph}" visibility="hidden"/>`;
    const hit = `<rect class="hit" x="${ml}" y="${mt}" width="${pw}" height="${ph}"/>`;
    host.innerHTML = `<div class="viz">${svgEl(W, H, g + s + cross + hit, cfg.label)}</div>`;
    const svg = host.querySelector('svg');
    const ch = svg.querySelector('.crosshair');
    const rect = svg.querySelector('.hit');
    const idxAt = (e) => {
      const b = svg.getBoundingClientRect();
      const x = ((e.clientX - b.left) / b.width) * W;
      return Math.max(0, Math.min(n - 1, Math.round(n === 1 ? 0 : ((x - ml) / pw) * (n - 1))));
    };
    rect.addEventListener('pointermove', (e) => {
      const i = idxAt(e);
      ch.setAttribute('x1', X(i)); ch.setAttribute('x2', X(i)); ch.setAttribute('visibility', 'visible');
      showTip(e, cfg.tipTitle ? cfg.tipTitle(i) : cfg.labels[i], cfg.series.map(se => ({ color: se._color, value: se.values[i] === null || se.values[i] === undefined ? '—' : (cfg.fmtTip || fmt)(se.values[i]), name: se.name })));
    });
    rect.addEventListener('pointerleave', () => { ch.setAttribute('visibility', 'hidden'); hideTip(); });
    if (cfg.onClick) { rect.style.cursor = 'pointer'; rect.addEventListener('click', (e) => cfg.onClick(idxAt(e))); }
  };
  draw();
  observe(host, draw);
}

// ---------- Colunas (comparação) ----------
/**
 * @param {{labels:string[], series:Array<{name,values:number[],color?}>, stacked?:boolean, height?:number, onClick?:(i,k)=>void, line?:{name,values,color}}} cfg
 * `line` desenha uma linha no MESMO eixo (mesma unidade) — usado no fluxo de caixa (saldo).
 */
export function barChart(host, cfg) {
  const draw = () => {
    const W = Math.max(280, host.clientWidth || 600), H = cfg.height || 230;
    const n = cfg.labels.length;
    if (!n) { host.innerHTML = '<div class="empty"><p>Sem dados.</p></div>'; return; }
    const S = cfg.series;
    let vals = [];
    if (cfg.stacked) {
      for (let i = 0; i < n; i++) {
        let pos = 0, neg = 0;
        for (const se of S) { const v = se.values[i] || 0; if (v >= 0) pos += v; else neg += v; }
        vals.push(pos, neg);
      }
    } else vals = S.flatMap(se => se.values.map(v => v || 0));
    if (cfg.line) vals = vals.concat(cfg.line.values.filter(v => v !== null && v !== undefined));
    const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals));
    const fy = cfg.fmtY || fmtCompact;
    const ml = Math.max(...ticks.map(t => fy(t).length)) * 6.3 + 12, mr = 12, mt = 10, mb = 26;
    const pw = W - ml - mr, ph = H - mt - mb;
    const yMin = ticks[0], yMax = ticks[ticks.length - 1];
    const Y = (v) => mt + ph - ((v - yMin) / (yMax - yMin || 1)) * ph;
    const band = pw / n;
    const groups = cfg.stacked ? 1 : S.length;
    const bw = Math.min(24, Math.max(3, (band * 0.72 - (groups - 1) * 2) / groups));
    let g = '';
    for (const t of ticks) g += `<line class="gridline" x1="${ml}" x2="${W - mr}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${ml - 8}" y="${Y(t) + 4}" text-anchor="end">${escTxt(fy(t))}</text>`;
    g += `<line class="axisline" x1="${ml}" x2="${W - mr}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    const every = Math.ceil(n / Math.max(2, Math.floor(pw / 56)));
    cfg.labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) g += `<text x="${ml + band * i + band / 2}" y="${H - 8}" text-anchor="middle">${escTxt(l)}</text>`; });
    const bar = (x, v0, v1, color, attrs) => {
      // Ponta arredondada (4px) no lado oposto à linha de base.
      const yA = Y(v0), yB = Y(v1);
      const top = Math.min(yA, yB), h = Math.max(0.5, Math.abs(yB - yA));
      const rr = Math.min(4, h, bw / 2);
      const up = v1 >= v0;
      const d = up
        ? `M${x},${top + h}V${top + rr}Q${x},${top} ${x + rr},${top}H${x + bw - rr}Q${x + bw},${top} ${x + bw},${top + rr}V${top + h}Z`
        : `M${x},${top}V${top + h - rr}Q${x},${top + h} ${x + rr},${top + h}H${x + bw - rr}Q${x + bw},${top + h} ${x + bw},${top + h - rr}V${top}Z`;
      return `<path class="mark" d="${d}" fill="${color}" ${attrs}/>`;
    };
    let b = '';
    S.forEach((se, k) => { se._color = se.color || SERIES[k % SERIES.length]; });
    for (let i = 0; i < n; i++) {
      const x0 = ml + band * i + (band - (cfg.stacked ? bw : groups * bw + (groups - 1) * 2)) / 2;
      if (cfg.stacked) {
        let pos = 0, neg = 0;
        S.forEach((se, k) => {
          const v = se.values[i] || 0;
          if (!v) return;
          if (v >= 0) { b += bar(x0, pos, pos + v - (pos ? 0 : 0), se._color, `data-i="${i}" data-k="${k}"`); pos += v; }
          else { b += bar(x0, neg, neg + v, se._color, `data-i="${i}" data-k="${k}"`); neg += v; }
        });
      } else {
        S.forEach((se, k) => {
          const v = se.values[i] || 0;
          if (!v) return;
          b += bar(x0 + k * (bw + 2), 0, v, se._color, `data-i="${i}" data-k="${k}"`);
        });
      }
    }
    let ln = '';
    if (cfg.line) {
      const lc = cfg.line.color || 'var(--text)';
      const pts = cfg.line.values.map((v, i) => v === null || v === undefined ? null : [ml + band * i + band / 2, Y(v)]);
      let d = '', st = false;
      pts.forEach(p => { if (!p) { st = false; return; } d += `${st ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`; st = true; });
      ln = `<path d="${d}" fill="none" stroke="${lc}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
      const last = pts.filter(Boolean).pop();
      if (last) ln += `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${lc}" stroke="var(--surface)" stroke-width="2"/>`;
    }
    let hits = '';
    for (let i = 0; i < n; i++) hits += `<rect class="hit" data-col="${i}" x="${ml + band * i}" y="${mt}" width="${band}" height="${ph}"/>`;
    host.innerHTML = `<div class="viz">${svgEl(W, H, g + b + ln + hits, cfg.label)}</div>`;
    const marks = [...host.querySelectorAll('path.mark')];
    host.querySelectorAll('rect.hit').forEach(r => {
      const i = +r.dataset.col;
      r.addEventListener('pointermove', (e) => {
        marks.forEach(m => m.classList.toggle('dim', +m.dataset.i !== i));
        const rows = S.map(se => ({ color: se._color, value: (cfg.fmtTip || fmt)(se.values[i] || 0), name: se.name }));
        if (cfg.line) rows.push({ color: cfg.line.color || 'var(--text)', value: (cfg.fmtTip || fmt)(cfg.line.values[i] ?? 0), name: cfg.line.name });
        showTip(e, cfg.tipTitle ? cfg.tipTitle(i) : cfg.labels[i], rows);
      });
      r.addEventListener('pointerleave', () => { marks.forEach(m => m.classList.remove('dim')); hideTip(); });
      if (cfg.onClick) { r.style.cursor = 'pointer'; r.addEventListener('click', () => cfg.onClick(i)); }
    });
  };
  draw();
  observe(host, draw);
}

/** Barras horizontais (ranking): uma série, cor única (slot 1), valor na ponta. */
export function hbar(host, cfg) {
  const items = cfg.items.filter(i => i.value).slice(0, cfg.max || 10);
  if (!items.length) { host.innerHTML = '<div class="empty" style="padding:20px"><p>Sem valores no período.</p></div>'; return; }
  const maxV = Math.max(...items.map(i => Math.abs(i.value)));
  host.innerHTML = `<div class="stack" style="gap:8px">${items.map((it, k) => `
    <div class="hb" data-k="${k}" style="cursor:${cfg.onClick ? 'pointer' : 'default'}">
      <div class="meter-row"><span class="ellipsis hb-l"></span><b class="num">${fmt(it.value)}</b></div>
      <div class="progress"><span style="width:${Math.max(1.5, (Math.abs(it.value) / maxV) * 100)}%;background:${cfg.color || 'var(--s1)'}"></span></div>
    </div>`).join('')}</div>`;
  host.querySelectorAll('.hb').forEach(el => {
    const it = items[+el.dataset.k];
    el.querySelector('.hb-l').textContent = it.label + (it.sub ? ` · ${it.sub}` : '');
    if (cfg.onClick) el.addEventListener('click', () => cfg.onClick(it.key, it));
  });
}

/** Medidor (meta x realizado). */
export function meter({ label, atual, meta, inverso = false }) {
  const p = meta ? (atual / meta) * 100 : null;
  let cls = 'pos';
  if (p !== null) {
    if (inverso) cls = p > 100 ? 'neg' : p > 85 ? 'warn' : 'pos';
    else cls = p >= 100 ? 'pos' : p >= 70 ? 'warn' : 'neg';
  }
  return `<div style="margin-bottom:14px">
    <div class="meter-row"><span>${escTxt(label)}</span><span><b>${fmt(atual)}</b> <span class="muted">de ${meta ? fmt(meta) : '—'}</span></span></div>
    <div class="progress lg ${cls}"><span style="width:${p === null ? 0 : Math.min(100, p)}%"></span></div>
    <div class="meter-row small muted" style="margin-top:4px"><span>${p === null ? 'Meta não definida' : fmtPct(p) + ' da meta'}</span><span>${meta ? (inverso ? `Disponível: ${fmt(Math.max(0, meta - atual))}` : `Faltam: ${fmt(Math.max(0, meta - atual))}`) : ''}</span></div>
  </div>`;
}
