// Gera tools/redacao/vendor/editor.js (um arquivo só, sem dependências externas).
import { build } from 'esbuild';
await build({
  entryPoints: ['entrada.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['chrome100', 'edge100', 'firefox100', 'safari15'],
  outfile: '../tools/redacao/vendor/editor.js',
  legalComments: 'eof',
  banner: { js: '/* Editor de petições — Fonseca e Braga. Gerado por editor-src/construir.mjs (TipTap, ProseMirror, Yjs: licença MIT). */' }
});
console.log('ok');
