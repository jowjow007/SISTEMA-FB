/* Petições — fase 3: PDF para protocolo, montado no próprio navegador (pdfmake, MIT).
   Texto de verdade (vetorial, pesquisável), timbrado do escritório em todas as páginas e "n/N" no lugar do "1/1" do papel.
   A fonte é a Century Gothic instalada no computador (o navegador pede licença uma vez); sem ela, usa a Poppins do portal.
   A numeração (1., 2.; a), b); I –; I.1 —) segue as mesmas regras do CSS da folha do editor.
   vendor/pdfmake.min.js tem UM ajuste (veja LEIA no fim deste arquivo): o espaço depois do número do parágrafo
   não estica na justificação, como a tabulação do Word. */
(function () {
  'use strict';
  const MM = 72 / 25.4;
  const A4 = { w: 595.28, h: 841.89 };
  const MARGENS = [25 * MM, 38 * MM, 25 * MM, 36 * MM];            // esquerda, topo, direita, base (igual à .folha)
  const LARGURA = A4.w - MARGENS[0] - MARGENS[2];
  const RECUO = 12.5 * MM;                                          // 1,25 cm
  const TAM = 11.5;
  const BASE = (function () {
    const s = document.currentScript && document.currentScript.src;
    return s ? s.slice(0, s.lastIndexOf('/') + 1) : './';
  })();
  const TIMBRADO = BASE + '../../assets/timbrado-bg.png';

  // ---------- carregamento ----------
  let pdfmakeP = null;
  function carregarPdfmake() {
    if (window.pdfMake && window.pdfMake.createPdf) return Promise.resolve(window.pdfMake);
    if (pdfmakeP) return pdfmakeP;
    pdfmakeP = new Promise(function (ok, falha) {
      const s = document.createElement('script');
      s.src = BASE + 'vendor/pdfmake.min.js?v=1';
      s.onload = function () { window.pdfMake ? ok(window.pdfMake) : falha(new Error('O gerador de PDF não carregou.')); };
      s.onerror = function () { pdfmakeP = null; falha(new Error('Não foi possível carregar o gerador de PDF. Verifique a internet.')); };
      document.head.appendChild(s);
    });
    return pdfmakeP;
  }
  function b64(buf) {
    const u = new Uint8Array(buf); let s = '';
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }
  async function buscar(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('Não foi possível baixar ' + url.split('/').pop() + ' (' + r.status + ').');
    return r.arrayBuffer();
  }
  // altura da linha do pdfkit = (ascendente − descendente) da tabela hhea; o CSS usa line-height × tamanho
  function razaoLinha(buf) {
    const v = new DataView(buf), n = v.getUint16(4);
    let upm = 1000, asc = 0, desc = 0;
    for (let i = 0; i < n; i++) {
      const o = 12 + 16 * i, tag = String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3)), off = v.getUint32(o + 8);
      if (tag === 'head') upm = v.getUint16(off + 18);
      if (tag === 'hhea') { asc = v.getInt16(off + 4); desc = v.getInt16(off + 6); }
    }
    return asc ? { razao: (asc - desc) / upm, asc: asc / upm } : { razao: 1.2, asc: 0.95 };
  }

  const NOMES_CG = { normal: 'CenturyGothic', bold: 'CenturyGothic-Bold', italics: 'CenturyGothic-Italic', bolditalics: 'CenturyGothic-BoldItalic' };
  let fontesP = null;
  // Precisa ser chamada logo depois de um clique (o navegador só pede a licença das fontes assim).
  function prepararFontes() {
    if (fontesP) return fontesP;
    fontesP = (async function () {
      let bufs = null, local = false;
      if (typeof window.queryLocalFonts === 'function') {
        try {
          const lista = await window.queryLocalFonts({ postscriptNames: Object.values(NOMES_CG) });
          const por = {}; lista.forEach(function (f) { por[f.postscriptName] = f; });
          if (por[NOMES_CG.normal] && por[NOMES_CG.bold]) {
            bufs = {};
            for (const k of Object.keys(NOMES_CG)) {
              const f = por[NOMES_CG[k]] || por[k.indexOf('bold') === 0 ? NOMES_CG.bold : NOMES_CG.normal];
              bufs[k] = await (await f.blob()).arrayBuffer();
            }
            local = true;
          }
        } catch (e) { console.warn('fontes do computador:', e); }
      }
      if (!bufs) {
        const r = await buscar(BASE + '../../assets/fonts/Poppins-Regular.ttf'), b = await buscar(BASE + '../../assets/fonts/Poppins-Bold.ttf');
        bufs = { normal: r, bold: b, italics: r, bolditalics: b };
      }
      const vfs = {}, def = {};
      Object.keys(bufs).forEach(function (k) { vfs['fb-' + k + '.ttf'] = b64(bufs[k]); def[k] = 'fb-' + k + '.ttf'; });
      // as mesmas fontes no documento, só para medir a largura do número do parágrafo (canvas)
      const medir = {};
      for (const k of ['normal', 'bold']) {
        const ff = new FontFace('FBPdf-' + k, bufs[k].slice(0));
        await ff.load(); document.fonts.add(ff); medir[k] = 'FBPdf-' + k;
      }
      const met = razaoLinha(bufs.bold);
      return { vfs: vfs, fontes: { FB: def }, razao: razaoLinha(bufs.normal).razao, ascNegrito: met.asc, local: local, medir: medir };
    })().catch(function (e) { fontesP = null; throw e; });
    return fontesP;
  }

  let ctxMedir = null;
  function largura(txt, familia, tam) {
    if (!ctxMedir) ctxMedir = document.createElement('canvas').getContext('2d');
    ctxMedir.font = tam + 'px "' + familia + '"';
    return ctxMedir.measureText(txt).width;
  }

  async function imagemComoDataUrl(src) {
    let url = src;
    if (!/^data:image\/(png|jpe?g);/i.test(src)) {
      // outros formatos (webp, gif…) ou endereço: redesenha em PNG
      const img = await carregarImg(src);
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      c.getContext('2d').drawImage(img, 0, 0); url = c.toDataURL('image/png');
    }
    const im = await carregarImg(url);
    return { url: url, w: im.naturalWidth, h: im.naturalHeight };
  }
  function carregarImg(src) {
    return new Promise(function (ok, falha) {
      const i = new Image(); i.crossOrigin = 'anonymous';
      i.onload = function () { ok(i); }; i.onerror = function () { falha(new Error('Uma imagem da petição não abriu.')); }; i.src = src;
    });
  }

  // ---------- numeração ----------
  function romano(n) {
    const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let s = ''; t.forEach(function (p) { while (n >= p[0]) { s += p[1]; n -= p[0]; } }); return s;
  }
  function letra(n) { let s = ''; while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; }

  // ---------- conversão do documento do editor (JSON do ProseMirror) ----------
  function converter(doc, F, imagens) {
    const lh = function (css) { return css / F.razao; };
    const c = { par: 0, sec: 0, sub: 0, alinea: 0 };
    const blocos = [];                       // { no, topo, base }
    let quebrar = false;
    const avisos = { colchetes: 0 };

    function textos(nos, maiusc) {
      const out = [];
      (nos || []).forEach(function (n) {
        if (n.type === 'hardBreak') { out.push({ text: '\n' }); return; }
        if (n.type !== 'text') return;
        const m = {}; (n.marks || []).forEach(function (k) { m[k.type] = true; });
        if (m.sugIns) return;               // sugestão de inserção ainda não aceita: não entra
        let t = n.text || '';
        if (/\[[^\]\n]{2,80}\]/.test(t)) avisos.colchetes++;
        if (maiusc) t = t.toLocaleUpperCase('pt-BR');
        const o = { text: t };
        if (m.bold) o.bold = true;
        if (m.italic) o.italics = true;
        const dec = []; if (m.underline) dec.push('underline'); if (m.strike) dec.push('lineThrough');
        if (dec.length) o.decoration = dec[0];
        out.push(o);
      });
      return out;
    }
    function vazio(n) { return !(n.content || []).some(function (x) { return x.type === 'hardBreak' || (x.type === 'text' && x.text && !(x.marks || []).some(function (m) { return m.type === 'sugIns'; })); }); }
    function alinhar(n, padrao) {
      const a = n.attrs && n.attrs.textAlign;
      return (a === 'center' || a === 'right' || a === 'justify') ? a : padrao;
    }
    function pushB(no, topo, base) {
      if (quebrar) { no.pageBreak = 'before'; quebrar = false; topo = 0; }
      blocos.push({ no: no, topo: topo, base: base });
    }

    function paragrafo(n) {
      const est = (n.attrs && n.attrs.estilo) || 'corpo';
      const t = textos(n.content, est === 'ender');
      const linha = t.length ? t : [{ text: '\u00a0' }];
      const base = { fontSize: TAM, lineHeight: lh(1.45), alignment: alinhar(n, 'justify') };
      if (est !== 'alinea') c.alinea = 0;
      if (est === 'corpo') {
        if (vazio(n)) return pushB(Object.assign(base, { text: linha }), 0, 3 * MM);
        c.par++;
        const num = c.par + '.';
        // dois espaços fixos: o pdfmake soma o espaçamento extra só entre caracteres (n - 1), então o 1º espaço leva a sobra
        const sobra = Math.max(0, RECUO - largura(num, F.medir.bold, TAM) - 2 * largura('\u00a0', F.medir.normal, TAM));
        return pushB(Object.assign(base, { text: [{ text: num, bold: true }, { text: '\u00a0\u00a0', fbTab: true, characterSpacing: sobra }].concat(t) }), 0, 3 * MM);
      }
      if (est === 'semnum') return pushB(Object.assign(base, { text: linha, leadingIndent: RECUO }), 0, 3 * MM);
      if (est === 'citacao') return pushB(Object.assign(base, { text: linha, fontSize: 10.5, lineHeight: lh(1.3), margin: [40 * MM, 0, 0, 0] }), 0, 3 * MM);
      if (est === 'alinea') {
        c.alinea++;
        return pushB({ columns: [
          { width: 8 * MM, text: letra(c.alinea) + ')', bold: true, fontSize: TAM, lineHeight: lh(1.45) },
          Object.assign(base, { width: '*', text: linha })
        ], columnGap: 0, margin: [RECUO, 0, 0, 0] }, 0, 3 * MM);
      }
      if (est === 'ender') return pushB(Object.assign(base, { text: linha, alignment: alinhar(n, 'center'), bold: true, lineHeight: lh(1.35) }), 0, 6 * MM);
      if (est === 'centro') return pushB(Object.assign(base, { text: linha, alignment: alinhar(n, 'center') }), 0, 3 * MM);
      if (est === 'direita') return pushB(Object.assign(base, { text: linha, alignment: alinhar(n, 'right') }), 0, 3 * MM);
      return pushB(Object.assign(base, { text: linha }), 0, 3 * MM);    // esquerda (sem recuo)
    }

    function titulo(n) {
      const nv = (n.attrs && n.attrs.level) || 1;
      c.alinea = 0;
      if (nv === 1) {
        const t = textos(n.content, true);
        return pushB({
          table: { widths: ['*'], body: [[{ text: t.length ? t : [{ text: '\u00a0' }], alignment: alinhar(n, 'center'), bold: true, fontSize: 13, characterSpacing: 0.03 * 13, lineHeight: lh(1.45) }]] },
          layout: { hLineWidth: function () { return 1.5; }, vLineWidth: function () { return 1.5; }, hLineColor: function () { return '#1a1a1a'; }, vLineColor: function () { return '#1a1a1a'; },
            paddingLeft: function () { return 4 * MM; }, paddingRight: function () { return 4 * MM; }, paddingTop: function () { return 2.5 * MM; }, paddingBottom: function () { return 2.5 * MM; } },
          headlineLevel: 1
        }, 5 * MM, 5 * MM);
      }
      if (nv === 2) {
        c.sec++; c.sub = 0;
        return pushB({ text: [{ text: romano(c.sec) + ' \u2013 ' }].concat(textos(n.content, true)), bold: true, fontSize: TAM, lineHeight: lh(1.45), alignment: alinhar(n, 'left'), headlineLevel: 1 }, 5 * MM, 2.5 * MM);
      }
      c.sub++;
      return pushB({ text: [{ text: romano(c.sec) + '.' + c.sub + ' \u2014 ' }].concat(textos(n.content, false)), bold: true, fontSize: TAM, lineHeight: lh(1.45), alignment: alinhar(n, 'left'), headlineLevel: 1 }, 4 * MM, 2 * MM);
    }

    function celulaTexto(cel) {
      const pars = (cel.content || []).filter(function (p) { return p.type === 'paragraph'; });
      const st = pars.map(function (p) { const t = textos(p.content, false); return { text: t.length ? t : [{ text: '\u00a0' }], alignment: alinhar(p, 'left') }; });
      return st.length === 1 ? st[0] : { stack: st.length ? st : [{ text: '' }] };
    }
    function tabela(n) {
      const linhas = (n.content || []).filter(function (r) { return r.type === 'tableRow'; });
      const ocup = [];                                  // células cobertas por rowspan
      const corpo = []; let ncol = 0;
      linhas.forEach(function (r, i) {
        const lin = []; ocup[i] = ocup[i] || [];
        let col = 0;
        (r.content || []).forEach(function (cel) {
          while (ocup[i][col]) { lin[col] = {}; col++; }
          const cs = (cel.attrs && cel.attrs.colspan) || 1, rs = (cel.attrs && cel.attrs.rowspan) || 1;
          const o = Object.assign(celulaTexto(cel), {});
          if (cs > 1) o.colSpan = cs;
          if (rs > 1) o.rowSpan = rs;
          if (cel.type === 'tableHeader') { o.bold = true; o.fillColor = '#f2f2f2'; }
          lin[col] = o;
          for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) {
            if (a === 0 && b === 0) continue;
            if (a === 0) lin[col + b] = {};
            else { ocup[i + a] = ocup[i + a] || []; ocup[i + a][col + b] = true; }
          }
          col += cs;
        });
        while (ocup[i][col]) { lin[col] = {}; col++; }
        ncol = Math.max(ncol, col);
        corpo.push(lin);
      });
      if (!corpo.length || !ncol) return;
      corpo.forEach(function (l) { for (let k = 0; k < ncol; k++) if (!l[k]) l[k] = {}; });
      const cab = linhas.length > 1 && (linhas[0].content || []).every(function (x) { return x.type === 'tableHeader'; }) ? 1 : 0;
      pushB({
        table: { headerRows: cab, dontBreakRows: true, widths: Array(ncol).fill('*'), body: corpo },
        fontSize: 10.5, lineHeight: lh(1.45),
        layout: { hLineWidth: function () { return 0.75; }, vLineWidth: function () { return 0.75; }, hLineColor: function () { return '#1a1a1a'; }, vLineColor: function () { return '#1a1a1a'; },
          paddingLeft: function () { return 3 * MM; }, paddingRight: function () { return 3 * MM; }, paddingTop: function () { return 1 * MM; }, paddingBottom: function () { return 1 * MM; } }
      }, 2 * MM, 4 * MM);
    }
    function lista(n, ordenada) {
      const itens = (n.content || []).map(function (li) {
        const st = [];
        (li.content || []).forEach(function (x) {
          if (x.type === 'paragraph') { const t = textos(x.content, false); st.push({ text: t.length ? t : [{ text: '\u00a0' }], alignment: alinhar(x, 'justify') }); }
          else if (x.type === 'bulletList' || x.type === 'orderedList') st.push(listaNo(x));
        });
        return st.length === 1 ? st[0] : { stack: st };
      });
      return itens;
    }
    function listaNo(n) {
      const o = n.type === 'orderedList';
      const d = { fontSize: TAM, lineHeight: lh(1.45), margin: [RECUO, 0, 0, 0] };
      if (o) { d.ol = lista(n, true); if (n.attrs && n.attrs.start > 1) d.start = n.attrs.start; } else d.ul = lista(n, false);
      return d;
    }

    (doc.content || []).forEach(function (n) {
      if (n.type === 'paragraph') return paragrafo(n);
      if (n.type === 'heading') return titulo(n);
      if (n.type === 'quebraPagina') {
        if (blocos.length) quebrar = true;
        if (n.attrs && n.attrs.reiniciar) { c.par = 0; c.sec = 0; c.sub = 0; c.alinea = 0; }
        return;
      }
      c.alinea = 0;
      if (n.type === 'table') return tabela(n);
      if (n.type === 'bulletList' || n.type === 'orderedList') return pushB(listaNo(n), 0, 3 * MM);
      if (n.type === 'image') {
        const im = imagens[n.attrs && n.attrs.src];
        if (!im) return;
        const w = Math.min(im.w * 0.75, LARGURA);
        return pushB({ image: im.url, width: w, alignment: 'center' }, 2 * MM, 4 * MM);
      }
    });
    // margens como no CSS (a maior entre o fim de um bloco e o começo do próximo)
    const conteudo = blocos.map(function (b, i) {
      const ant = i ? blocos[i - 1].base : 0;
      const topo = b.no.pageBreak ? b.topo : Math.max(ant, b.topo);
      const m = b.no.margin || [0, 0, 0, 0];
      b.no.margin = [m[0], i ? topo : b.topo, m[2], i === blocos.length - 1 ? b.base : 0];
      return b.no;
    });
    return { conteudo: conteudo, avisos: avisos };
  }

  function imagensDoDoc(doc) {
    const s = new Set();
    (function andar(n) { if (n.type === 'image' && n.attrs && n.attrs.src) s.add(n.attrs.src); (n.content || []).forEach(andar); })(doc);
    return Array.from(s);
  }

  // ---------- geração ----------
  // doc = editor.getJSON(); opts = { titulo, autor }
  async function gerar(doc, opts) {
    opts = opts || {};
    const [pm, F, timbrado] = await Promise.all([
      carregarPdfmake(), prepararFontes(),
      buscar(TIMBRADO).then(function (b) { return 'data:image/png;base64,' + b64(b); })
    ]);
    const imagens = {};
    for (const src of imagensDoDoc(doc)) { try { imagens[src] = await imagemComoDataUrl(src); } catch (e) { console.warn(e); } }
    const conv = converter(doc, F, imagens);
    let paginas = 0;
    const capaNum = { x: 172.8 * MM, y: 268.6 * MM, w: 18 * MM, h: 7 * MM };   // cobre o "1/1" impresso no papel
    const def = {
      pageSize: 'A4', pageMargins: MARGENS,
      info: { title: opts.titulo || 'Petição', author: 'Fonseca e Braga Sociedade de Advogados', creator: 'Portal Fonseca e Braga', producer: 'Portal Fonseca e Braga' },
      defaultStyle: { font: 'FB', fontSize: TAM, color: '#1a1a1a' },
      images: { timbrado: timbrado },
      background: function () {
        return [
          { image: 'timbrado', width: A4.w, height: A4.h, absolutePosition: { x: 0, y: 0 } },
          { canvas: [{ type: 'rect', x: capaNum.x, y: capaNum.y, w: capaNum.w, h: capaNum.h, color: '#ffffff' }], absolutePosition: { x: 0, y: 0 } }
        ];
      },
      footer: function (atual, total) {
        paginas = total;
        // mesma posição do "1/1" do papel timbrado (linha de base em 273,6 mm)
        const tam = 10.5, topo = 273.6 * MM - tam * F.ascNegrito;
        return { text: atual + '/' + total, bold: true, fontSize: tam, color: '#000000', margin: [174.2 * MM, topo - (A4.h - MARGENS[3]), 0, 0] };
      },
      pageBreakBefore: function (no, seguintes) { return !!no.headlineLevel && seguintes.length === 0; },
      content: conv.conteudo
    };
    const blob = await new Promise(function (ok, falha) {
      try { pm.createPdf(def, null, F.fontes, F.vfs).getBlob(ok); } catch (e) { falha(e); }
    });
    return { blob: blob, paginas: paginas, fonteLocal: F.local, avisos: conv.avisos };
  }

  window.FBPdf = { gerar: gerar, prepararFontes: prepararFontes, _converter: converter };
})();
/* LEIA — ajuste em vendor/pdfmake.min.js (pdfmake 0.2.23, ElementWriter.prototype.alignLine):
   na justificação, o pdfmake espalha a sobra da linha entre todas as palavras. O ajuste começa a espalhar só depois
   do pedaço marcado com fbTab (o espaço depois do número do parágrafo), para o texto de todos os parágrafos
   começar no mesmo ponto (1,25 cm), como na tabulação do Word. Para refazer: editor-src/pdfmake-ajuste.mjs. */
