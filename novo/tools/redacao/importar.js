/* Importar para as Petições (v477): documento do Google Docs ou do Word (.docx) e Planilha Google viram o texto do editor.
   Regra: o conteúdo entra como está. Um número só vira a numeração automática do editor quando o resultado é o mesmo número;
   se não for, fica escrito no texto (referências como "conforme o item 12" continuam certas). */
(function () {
  'use strict';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const LIM_IMAGENS = 600000;   // a petição inteira precisa caber numa versão guardada
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  // ---------- zip ----------
  async function abrirZip(buf) {
    const u = new Uint8Array(buf), v = new DataView(buf); let f = u.length - 22;
    while (f >= 0 && v.getUint32(f, true) !== 0x06054b50) f--;
    if (f < 0) throw new Error('o arquivo não é um .docx válido');
    const n = v.getUint16(f + 10, true); let p = v.getUint32(f + 16, true); const m = new Map(), td = new TextDecoder();
    for (let i = 0; i < n && v.getUint32(p, true) === 0x02014b50; i++) {
      const met = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true), ln = v.getUint16(p + 28, true), le = v.getUint16(p + 30, true), lc = v.getUint16(p + 32, true), loc = v.getUint32(p + 42, true);
      m.set(td.decode(u.subarray(p + 46, p + 46 + ln)), { met: met, tam: tam, loc: loc }); p += 46 + ln + le + lc;
    }
    return {
      nomes: Array.from(m.keys()),
      bytes: async function (nome) {
        const x = m.get(nome); if (!x) return null;
        const ini = x.loc + 30 + v.getUint16(x.loc + 26, true) + v.getUint16(x.loc + 28, true), d = u.subarray(ini, ini + x.tam);
        if (x.met === 0) return d;
        return new Uint8Array(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      },
      texto: async function (nome) { const b = await this.bytes(nome); return b ? new TextDecoder().decode(b) : ''; }
    };
  }
  function xml(t) { return t ? new DOMParser().parseFromString(t, 'application/xml') : null; }
  function filho(el, nome) { if (el) for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === nome) return c; return null; }
  function val(el, nome) { const c = filho(el, nome); return c ? (c.getAttributeNS(W, 'val') || '') : null; }
  function liga(el, nome) { const c = filho(el, nome); if (!c) return null; const v = c.getAttributeNS(W, 'val'); return !(v === '0' || v === 'false' || v === 'none' || v === 'off'); }

  // ---------- imagem menor, para a petição não ficar pesada ----------
  function encolher(bytes, tipo) {
    return new Promise(function (ok) {
      const url = URL.createObjectURL(new Blob([bytes], { type: tipo })), im = new window.Image();
      im.onerror = function () { URL.revokeObjectURL(url); ok(''); };
      im.onload = function () {
        let lado = 1100, q = 0.82, r = '';
        for (let i = 0; i < 5; i++) {
          const e = Math.min(1, lado / Math.max(im.width, im.height)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.width * e)); c.height = Math.max(1, Math.round(im.height * e));
          const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
          r = c.toDataURL('image/jpeg', q); if (r.length < 200000) break; lado *= 0.8; q -= 0.08;
        }
        URL.revokeObjectURL(url); ok(r);
      };
      im.src = url;
    });
  }

  function romano(n) { let s = ''; [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].forEach(function (p) { while (n >= p[0]) { s += p[1]; n -= p[0]; } }); return s; }
  function letra(n) { return String.fromCharCode(97 + (n - 1) % 26).repeat(Math.floor((n - 1) / 26) + 1); }
  function num(fmt, n) { return fmt === 'lowerLetter' ? letra(n) : fmt === 'upperLetter' ? letra(n).toUpperCase() : fmt === 'lowerRoman' ? romano(n) : fmt === 'upperRoman' ? romano(n).toUpperCase() : fmt === 'decimalZero' && n < 10 ? '0' + n : String(n); }

  // ---------- .docx -> texto do editor ----------
  async function docx(buf) {
    const z = await abrirZip(buf), d = xml(await z.texto('word/document.xml')); if (!d || !d.documentElement || d.getElementsByTagName('parsererror').length) throw new Error('não consegui ler o texto deste arquivo');
    const corpo = filho(d.documentElement, 'body'); if (!corpo) throw new Error('não consegui ler o texto deste arquivo');
    const ds = xml(await z.texto('word/styles.xml')), dn = xml(await z.texto('word/numbering.xml')), dr = xml(await z.texto('word/_rels/document.xml.rels')), df = xml(await z.texto('word/footnotes.xml'));
    const EST = {}; let estPadrao = '';
    if (ds) Array.from(ds.getElementsByTagNameNS(W, 'style')).forEach(function (s) { const id = s.getAttributeNS(W, 'styleId'); EST[id] = s; if (s.getAttributeNS(W, 'type') === 'paragraph' && s.getAttributeNS(W, 'default') === '1') estPadrao = id; });
    const cadeia = function (id) { const l = []; while (id && EST[id] && l.length < 12 && l.indexOf(EST[id]) < 0) { l.push(EST[id]); id = val(EST[id], 'basedOn'); } return l; };
    const REL = {}; if (dr) Array.from(dr.documentElement.children).forEach(function (r) { REL[r.getAttribute('Id')] = r.getAttribute('Target'); });
    const ABS = {}, NUM = {};
    if (dn) {
      Array.from(dn.getElementsByTagNameNS(W, 'abstractNum')).forEach(function (a) {
        const lv = {}; Array.from(a.children).forEach(function (l) { if (l.localName === 'lvl') lv[l.getAttributeNS(W, 'ilvl')] = { fmt: val(l, 'numFmt') || 'decimal', txt: val(l, 'lvlText') || '', ini: Number(val(l, 'start') || 1), ppr: filho(l, 'pPr') }; });
        ABS[a.getAttributeNS(W, 'abstractNumId')] = lv;
      });
      Array.from(dn.documentElement.children).forEach(function (x) {
        if (x.localName !== 'num') return; const over = {};
        Array.from(x.children).forEach(function (o) { if (o.localName === 'lvlOverride') { const s = val(o, 'startOverride'); if (s != null) over[o.getAttributeNS(W, 'ilvl')] = Number(s); } });
        NUM[x.getAttributeNS(W, 'numId')] = { abs: val(x, 'abstractNumId'), over: over };
      });
    }
    const cont = {}, usado = {}, av = { imagensFora: 0, notas: 0 }, notas = []; let pesoImg = 0;
    function rotulo(id, nv) {   // devolve {fmt, n, txt} do item de lista e avança a contagem
      const N = NUM[id]; if (!N || !ABS[N.abs]) return null; const L = ABS[N.abs], l = L[nv]; if (!l) return null;
      const c = cont[N.abs] = cont[N.abs] || {};
      const ini = N.over[nv] != null ? N.over[nv] : l.ini;
      if (N.over[nv] != null && !usado[id + '|' + nv]) c[nv] = ini - 1;
      usado[id + '|' + nv] = 1;
      c[nv] = (c[nv] == null ? ini - 1 : c[nv]) + 1;
      for (let k = Number(nv) + 1; k < 9; k++) delete c[k];
      if (l.fmt === 'none') return null;
      return { fmt: l.fmt, n: c[nv], simples: /^%\d[.)]?$/.test(l.txt), txt: l.fmt === 'bullet' ? '•' : l.txt.replace(/%(\d)/g, function (_, k) { const q = L[k - 1] || l; return num(q.fmt, c[k - 1] || q.ini); }), ppr: l.ppr };
    }

    async function imagem(el) {
      const b = Array.from(el.getElementsByTagName('*')).find(function (x) { return x.localName === 'blip' || x.localName === 'imagedata'; }); if (!b) return '';
      const alvo = REL[b.getAttributeNS(R, 'embed') || b.getAttributeNS(R, 'id') || '']; if (!alvo) { av.imagensFora++; return ''; }
      const cam = alvo.charAt(0) === '/' ? alvo.slice(1) : 'word/' + alvo, ext = (cam.match(/\.(\w+)$/) || [])[1] || '', tipo = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }[ext.toLowerCase()];
      const by = tipo ? await z.bytes(cam) : null, url = by ? await encolher(by, tipo) : '';
      if (!url || pesoImg + url.length > LIM_IMAGENS) { av.imagensFora++; return ''; }
      pesoImg += url.length; return '<img src="' + url + '">';
    }
    // texto de um parágrafo: partes {t, b, i, u, s} e imagens à parte
    async function trechos(p, estP) {
      const out = [], imgs = []; let campo = 0;   // campo: códigos como PAGE não são texto
      async function run(r) {
        const rp = filho(r, 'rPr'), fontes = [rp].concat(cadeia(val(rp, 'rStyle')).concat(estP).map(function (s) { return filho(s, 'rPr'); })).filter(Boolean);
        const pega = function (n) { for (const f of fontes) { const v = liga(f, n); if (v != null) return v; } return false; };
        if (pega('vanish')) return;
        const f = { b: pega('b'), i: pega('i'), u: pega('u'), s: pega('strike'), cx: pega('caps') }; let t = '';
        for (const c of Array.from(r.children)) {
          const k = c.localName;
          if (k === 'fldChar') { const ty = c.getAttributeNS(W, 'fldCharType'); campo = ty === 'begin' ? 1 : ty === 'separate' ? 2 : 0; }
          else if (campo === 1) continue;
          else if (k === 't') t += c.textContent; else if (k === 'tab') t += ' '; else if (k === 'noBreakHyphen') t += '-'; else if (k === 'br' || k === 'cr') { if (c.getAttributeNS(W, 'type') !== 'page') t += '\n'; }
          else if (k === 'footnoteReference') { notas.push(c.getAttributeNS(W, 'id')); t += '[' + notas.length + ']'; }
          else if (k === 'drawing' || k === 'pict' || k === 'object') await grafico(c);
          else if (k === 'AlternateContent') { const e = Array.from(c.children).find(function (x) { return x.localName === 'Choice'; }) || c.firstElementChild; if (e) for (const g of Array.from(e.children)) await grafico(g); }
        }
        if (t) out.push(Object.assign({ t: f.cx ? t.toUpperCase() : t }, f));
      }
      async function grafico(g) {
        const cx = Array.from(g.getElementsByTagNameNS(W, 'txbxContent'))[0];   // caixa de texto: o texto entra no parágrafo
        if (cx) { for (const q of Array.from(cx.getElementsByTagNameNS(W, 'p'))) { if (out.length) out.push({ t: '\n' }); await andar(q); } return; }
        const h = await imagem(g); if (h) imgs.push(h);
      }
      async function andar(el) {
        for (const c of Array.from(el.children)) {
          if (c.localName === 'r') await run(c);
          else if (/^(hyperlink|ins|smartTag|sdt|sdtContent|fldSimple|moveTo|bdo|dir|customXml)$/.test(c.localName)) await andar(c);
        }
      }
      await andar(p);
      return { ts: out, imgs: imgs };
    }
    function html(ts, semNegrito) {
      const l = []; ts.forEach(function (x) { const u = l[l.length - 1]; if (u && u.b === x.b && u.i === x.i && u.u === x.u && u.s === x.s) u.t += x.t; else l.push(Object.assign({}, x)); });
      return l.map(function (x) {
        let h = esc(x.t).replace(/\n/g, '<br>'); if (!x.t.trim()) return h;
        if (x.s) h = '<s>' + h + '</s>'; if (x.u) h = '<u>' + h + '</u>'; if (x.i) h = '<em>' + h + '</em>'; if (x.b && !semNegrito) h = '<strong>' + h + '</strong>'; return h;
      }).join('');
    }
    function cortar(ts, n) { const r = ts.map(function (x) { return Object.assign({}, x); }); for (const x of r) { const k = Math.min(n, x.t.length); x.t = x.t.slice(k); n -= k; if (!n) break; } return r.filter(function (x) { return x.t; }); }

    const blocos = [];
    async function paragrafo(p, emTabela) {
      const pp = filho(p, 'pPr'), ce = cadeia(val(pp, 'pStyle') || estPadrao), fontes = [pp].concat(ce.map(function (s) { return filho(s, 'pPr'); })).filter(Boolean);
      const primeiro = function (fn) { for (const f of fontes) { const v = fn(f); if (v != null) return v; } return null; };
      const r = await trechos(p, ce); let ts = r.ts, texto = ts.map(function (x) { return x.t; }).join('');
      const np = primeiro(function (f) { return filho(f, 'numPr'); });
      let rot = null;
      if (np && texto.trim()) { const nid = val(np, 'numId') || fontes.map(function (f) { return val(filho(f, 'numPr'), 'numId'); }).find(Boolean); if (nid && nid !== '0') rot = rotulo(nid, val(np, 'ilvl') || '0'); }
      const ja = primeiro(function (f) { return val(f, 'jc'); }) || '';
      const ind = function (n) { const pega = function (f) { const i = filho(f, 'ind'); if (!i) return null; const v = i.getAttributeNS(W, n) || (n === 'left' ? i.getAttributeNS(W, 'start') : ''); return v ? Number(v) : null; }; let v = pega(pp); if (v == null && rot && rot.ppr) v = pega(rot.ppr); if (v == null) v = primeiro(pega); return v || 0; };
      let nivel = 0;
      for (const s of ce) { const nm = (val(s, 'name') || '').toLowerCase(); let m; if (nm === 'title') nivel = -1; else if ((m = nm.match(/^heading (\d)$/))) nivel = Number(m[1]); if (nivel) break; }
      if (!nivel) { const o = primeiro(function (f) { return val(f, 'outlineLvl'); }); if (o != null && Number(o) < 9) nivel = Number(o) + 1; }
      const ini = texto.length - texto.replace(/^\s+/, '').length; if (ini) { ts = cortar(ts, ini); texto = texto.slice(ini); }
      if (texto.trim()) blocos.push({ k: 'p', ts: ts, texto: texto.trim(), nivel: emTabela ? 0 : nivel, ja: ja, esq: ind('left'), rot: rot });
      r.imgs.forEach(function (h) { blocos.push({ k: 'img', h: h }); });
    }
    async function tabela(t) {
      const ls = []; const antes = blocos.length;
      for (const tr of Array.from(t.children).filter(function (x) { return x.localName === 'tr'; })) {
        const l = []; let col = 0;
        const cels = []; (function pega(e) { Array.from(e.children).forEach(function (x) { if (x.localName === 'tc') cels.push(x); else if (x.localName === 'sdt' || x.localName === 'sdtContent') pega(x); }); })(tr);
        for (const tc of cels) {
          const pr = filho(tc, 'tcPr'), vm = filho(pr, 'vMerge'), larg = Number(val(pr, 'gridSpan') || 1), cont_ = vm && (vm.getAttributeNS(W, 'val') || 'continue') !== 'restart';
          if (cont_) { for (let i = ls.length - 1; i >= 0; i--) { const a = ls[i].find(function (c) { return c.col === col; }); if (a) { a.rs++; break; } } col += larg; continue; }
          const ps = tc.getElementsByTagNameNS(W, 'p'), b0 = blocos.length; for (const p of Array.from(ps)) await paragrafo(p, true);
          const b = blocos.splice(b0); l.push({ col: col, cs: larg, rs: 1, h: b.map(function (x) { return x.k === 'img' ? x.h : solto(x); }).join('') || '<p></p>' }); col += larg;
        }
        if (l.length) ls.push(l);
      }
      blocos.length = antes;
      if (ls.length) blocos.push({ k: 'tab', h: '<table><tbody>' + ls.map(function (l) { return '<tr>' + l.map(function (c) { return '<td' + (c.cs > 1 ? ' colspan="' + c.cs + '"' : '') + (c.rs > 1 ? ' rowspan="' + c.rs + '"' : '') + '>' + c.h + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' });
    }
    function estilo(b) { return /^(center)$/.test(b.ja) ? 'centro' : /^(right|end)$/.test(b.ja) ? 'direita' : ''; }
    function solto(b) { return '<p data-estilo="' + (estilo(b) || 'esquerda') + '">' + (b.rot ? esc(b.rot.txt) + ' ' : '') + html(b.ts) + '</p>'; }
    async function andar(el) {
      for (const c of Array.from(el.children)) {
        if (c.localName === 'p') await paragrafo(c, false); else if (c.localName === 'tbl') await tabela(c);
        else if (/^(sdt|sdtContent|customXml|ins)$/.test(c.localName)) await andar(c);
      }
    }
    await andar(corpo);

    // títulos: um só "Título 1" é o nome da peça; vários são as seções
    const h1 = blocos.filter(function (b) { return b.nivel === 1; }).length, temT = blocos.some(function (b) { return b.nivel === -1; }), desce = h1 > 1 || temT;
    let par = 0, ali = 0; const out = [];
    blocos.forEach(function (b) {
      if (b.k !== 'p') { out.push(b.h); ali = 0; return; }
      if (b.nivel) {
        const n = b.nivel === -1 ? 1 : Math.min(3, b.nivel + (desce ? 1 : 0)), m = n > 1 && b.texto.match(/^(?:[IVXLC]+(?:\.\d+)*|\d+(?:\.\d+)*)\s*[-–—.)]\s*(?=\S)/);
        out.push('<h' + n + '>' + html(m ? cortar(b.ts, m[0].length) : b.ts, true) + '</h' + n + '>'); ali = 0; return;
      }
      const e = estilo(b), r = b.rot;
      if (!e) {
        if (r && r.fmt === 'decimal' && r.simples && r.n === par + 1) { par++; ali = 0; out.push('<p data-estilo="corpo">' + html(b.ts) + '</p>'); return; }
        if (r && r.fmt === 'lowerLetter' && r.simples && r.n === ali + 1) { ali++; out.push('<p data-estilo="alinea">' + html(b.ts) + '</p>'); return; }
        const m = !r && b.texto.match(/^(\d{1,3})\s?[.)]\s+(?=\S)/), a = !r && b.texto.match(/^([a-z])\s?\)\s+(?=\S)/);
        if (m && Number(m[1]) === par + 1) { par++; ali = 0; out.push('<p data-estilo="corpo">' + html(cortar(b.ts, m[0].length)) + '</p>'); return; }
        if (a && a[1].charCodeAt(0) - 96 === ali + 1) { ali++; out.push('<p data-estilo="alinea">' + html(cortar(b.ts, a[0].length)) + '</p>'); return; }
      }
      ali = 0;
      out.push('<p data-estilo="' + (e || (b.esq >= 1900 && !r ? 'citacao' : 'semnum')) + '">' + (r ? esc(r.txt) + ' ' : '') + html(b.ts) + '</p>');
    });
    if (notas.length && df) {
      const F = {}; Array.from(df.documentElement.children).forEach(function (f) { F[f.getAttributeNS(W, 'id')] = Array.from(f.getElementsByTagNameNS(W, 't')).map(function (t) { return t.textContent; }).join('').trim(); });
      out.push('<p data-estilo="esquerda"><strong>Notas</strong></p>'); notas.forEach(function (id, i) { out.push('<p data-estilo="esquerda">[' + (i + 1) + '] ' + esc(F[id] || '') + '</p>'); }); av.notas = notas.length;
    }
    const final = out.join(''); if (!final) throw new Error('o documento está vazio');
    return { html: final, avisos: av };
  }

  // ---------- Planilha Google (baixada como página da web, uma por aba) -> tabelas ----------
  const MAX_LIN = 400, MAX_COL = 14;
  async function planilha(buf) {
    const z = await abrirZip(buf), abas = [];
    for (const nome of z.nomes.filter(function (n) { return /\.html$/i.test(n); })) {
      const d = new DOMParser().parseFromString(await z.texto(nome), 'text/html'), t = d.querySelector('table'); if (!t) continue;
      let ls = Array.from(t.querySelectorAll('tbody tr')).map(function (tr) { return Array.from(tr.children).filter(function (c) { return c.tagName === 'TD' && !/freezebar/.test(c.className); }).map(function (c) { c.querySelectorAll('br').forEach(function (b) { b.replaceWith('\n'); }); return { t: c.textContent.trim(), cs: Number(c.getAttribute('colspan') || 1), rs: Number(c.getAttribute('rowspan') || 1) }; }); });
      // células juntadas: a tabela do editor fica regular (o texto na primeira e as outras vazias)
      const g = ls.map(function () { return []; });
      ls.forEach(function (l, i) { let c = 0; l.forEach(function (x) { while (g[i][c] !== undefined) c++; for (let a = 0; a < x.rs; a++) for (let b = 0; b < x.cs; b++) if (g[i + a]) g[i + a][c + b] = a || b ? '' : x.t; c += x.cs; }); });
      ls = g.map(function (l) { return Array.from(l, function (x) { return x || ''; }); }).filter(function (l) { return l.some(Boolean); });
      if (!ls.length) continue;
      const nc = Math.max.apply(null, ls.map(function (l) { return l.length; })), cols = []; for (let c = 0; c < nc; c++) if (ls.some(function (l) { return l[c]; })) cols.push(c);
      const fora = { lin: Math.max(0, ls.length - MAX_LIN), col: Math.max(0, cols.length - MAX_COL) }, cs = cols.slice(0, MAX_COL);
      abas.push({ nome: nome.replace(/^.*\//, '').replace(/\.html$/i, ''), linhas: ls.length, colunas: cols.length, fora: fora,
        html: '<table><tbody>' + ls.slice(0, MAX_LIN).map(function (l, i) { const T = i ? 'td' : 'th'; return '<tr>' + cs.map(function (c) { return '<' + T + '><p data-estilo="esquerda">' + esc(l[c] || '').replace(/\n/g, '<br>') + '</p></' + T + '>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>' });
    }
    if (!abas.length) throw new Error('a planilha está vazia');
    return abas;
  }
  window.FBImportar = { docx: docx, planilha: planilha };
})();
