// Copia o pdfmake (MIT) para tools/redacao/vendor/ com um ajuste na justificação:
// a sobra da linha só se espalha depois do pedaço marcado com fbTab (o espaço depois do número do parágrafo).
import { readFileSync, writeFileSync } from 'node:fs';
const origem = new URL('./node_modules/pdfmake/build/pdfmake.min.js', import.meta.url);
const destino = new URL('../tools/redacao/vendor/pdfmake.min.js', import.meta.url);
let s = readFileSync(origem, 'utf8').replace(/\n\/\/# sourceMappingURL=.*$/, '');
const antes = 'for(var y=(n-u)/(r.inlines.length-1),w=1,_=r.inlines.length;w<_;w++)g=w*y,r.inlines[w].x+=g,r.inlines[w].justifyShift=y}';
const depois = '{for(var s0=0,q0=0,L0=r.inlines.length;q0<L0;q0++)r.inlines[q0].fbTab&&(s0=q0+1);'
  // só há espaço para esticar onde a palavra anterior termina em espaço (negrito colado em vírgula não abre buraco)
  + 'for(var nG=0,q1=s0+1;q1<L0;q1++)/[ \\t\\n]$/.test(r.inlines[q1-1].text)&&nG++;'
  + 'if(nG>0)for(var y=(n-u)/nG,ac=0,w=s0+1;w<L0;w++){var gp=/[ \\t\\n]$/.test(r.inlines[w-1].text);gp&&(ac+=y);r.inlines[w].x+=ac;r.inlines[w].justifyShift=gp?y:0}}}';
if (s.split(antes).length !== 2) throw new Error('trecho da justificação não encontrado (versão do pdfmake mudou?)');
s = s.replace(antes, depois);
writeFileSync(destino, '/*! pdfmake 0.2.23 (MIT, github.com/bpampuch/pdfmake) — com ajuste do escritório na justificação (editor-src/pdfmake-ajuste.mjs) */\n' + s);
console.log('ok', s.length);
