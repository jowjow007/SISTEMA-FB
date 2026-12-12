// Texto dos arquivos (v380): tira o texto de PDFs e de .txt no próprio navegador, para a busca "dentro dos arquivos".
// Usado pela aba Arquivos (ao enviar) e pelo Organizar arquivos (para ler os que já estão guardados).
// PDF digitalizado (só imagem) não tem texto: fica guardado como "sem texto".
(function(){
  'use strict';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const MAX = 200000;          // o Worker guarda até 200 mil caracteres por arquivo
  const PAGINAS = 600;
  let carregando = null;
  function pdfjs(){
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return carregando || (carregando = new Promise(function(ok, nao){
      const sc = document.createElement('script');
      sc.src = PDFJS + 'pdf.min.js';
      sc.integrity = 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e';
      sc.crossOrigin = 'anonymous';
      sc.onload = function(){ window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
      sc.onerror = function(){ carregando = null; nao(new Error('Não foi possível carregar o leitor de PDF.')); };
      document.head.appendChild(sc);
    }));
  }
  function ehPdf(a){ return String(a.tipo || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(a.nome || ''); }
  function ehTxt(a){ return String(a.tipo || '').toLowerCase() === 'text/plain' || /\.txt$/i.test(a.nome || ''); }
  function legivel(a){ return ehPdf(a) || ehTxt(a); }
  // fonte: endereço (string), ArrayBuffer ou File
  async function extrair(a, fonte){
    if (fonte && typeof fonte !== 'string' && typeof fonte.arrayBuffer === 'function') fonte = await fonte.arrayBuffer();
    if (ehTxt(a) && !ehPdf(a)) {
      if (typeof fonte === 'string') { const r = await fetch(fonte); if (!r.ok) throw new Error('Erro ' + r.status + ' ao baixar.'); return (await r.text()).slice(0, MAX); }
      return new TextDecoder('utf-8').decode(fonte).slice(0, MAX);
    }
    const lib = await pdfjs();
    const doc = await lib.getDocument(typeof fonte === 'string' ? { url: fonte, disableAutoFetch: false, isEvalSupported: false } : { data: new Uint8Array(fonte), isEvalSupported: false }).promise;
    let out = '';
    try {
      const n = Math.min(doc.numPages, PAGINAS);
      for (let i = 1; i <= n && out.length < MAX; i++) {
        const pg = await doc.getPage(i);
        const tc = await pg.getTextContent();
        out += tc.items.map(function(x){ return (x.str || '') + (x.hasEOL ? '\n' : ' '); }).join('') + '\n\n';
        pg.cleanup();
      }
    } finally { try { doc.destroy(); } catch (e) {} }
    return out.slice(0, MAX);
  }
  window.FBTexto = { pdfjs: pdfjs, legivel: legivel, extrair: extrair };
})();
