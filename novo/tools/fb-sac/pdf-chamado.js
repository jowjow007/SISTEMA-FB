// PDF do chamado (28/12/2026): escrito aqui mesmo, sem biblioteca e sem mandar nada para fora. Texto de verdade (dá para
// buscar e copiar), A4, Helvetica (letras acentuadas do português). Emoji não existe nessa fonte e vira "(emoji)".
// Notas internas não entram; anexo aparece pelo nome; mensagem apagada aparece só como apagada.
const R=[278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const B=[278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
// caracteres do Windows-1252 fora do Latin-1
const W1252={0x20ac:128,0x201a:130,0x201e:132,0x2026:133,0x2018:145,0x2019:146,0x201c:147,0x201d:148,0x2022:149,0x2013:150,0x2014:151,0x2122:153};
export function limpar(t){
 return String(t??'').normalize('NFC').replace(/\r\n?/g,'\n').replace(/\t/g,'  ').replace(/[\u202f\u2009\u00a0]/g,' ').replace(/[\u200b\u200e\u200f\u2060-\u2069\ufeff]/g,'')
  .replace(/(?:[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}](?:[\ufe0f\u200d\u20e3])*\s?)+/gu,m=>/^[©®™]\s?$/.test(m)?m:'(emoji) ')
  .replace(/[^\n]/gu,c=>{const n=c.codePointAt(0);return n>=32&&n<127||n>=160&&n<256||W1252[n]?c:n<32||n<160?'':'?';});
}
const byte=c=>{const n=c.charCodeAt(0);return W1252[n]||n;};
function larguraChar(c,neg){
 let n=c.charCodeAt(0);const T=neg?B:R;
 if(n>126){const base=c.normalize('NFD').charCodeAt(0);if(base<127)n=base;else return n===0x2014||n===0x2026?1000:n===0x2022?350:556;}
 return T[n-32]??556;
}
export const largura=(t,tam,neg)=>{let s=0;for(const c of t)s+=larguraChar(c,neg);return s*tam/1000;};
export function quebrar(texto,max,tam,neg){
 const out=[];
 for(const par of texto.split('\n')){
  let l='';
  for(let p of par.split(/(?<= )/)){
   if(largura(l+p.trimEnd(),tam,neg)<=max){l+=p;continue;}
   if(l.trim())out.push(l.trimEnd());l='';
   while(largura(p.trimEnd(),tam,neg)>max){let i=1;while(i<p.length&&largura(p.slice(0,i+1),tam,neg)<=max)i++;out.push(p.slice(0,i));p=p.slice(i);}
   l=p;
  }
  out.push(l.trimEnd());
 }
 return out;
}
const esc=t=>{let s='';for(const c of t){const b=byte(c);s+=b===40||b===41||b===92?'\\'+String.fromCharCode(b):b>126?'\\'+b.toString(8).padStart(3,'0'):String.fromCharCode(b);}return s;};
const KIND={image:'Imagem',video:'Vídeo',audio:'Áudio',document:'Documento',sticker:'Figurinha',location:'Localização',contacts:'Contato',reaction:'Reação'};
const SIT={encerrado:'Encerrado',atendimento:'Em atendimento',fila:'Na fila'};
const dh=t=>t?new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',',''):'';
const hora=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const dia=t=>new Date(t).toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});
const TINTA='0.11 0.125 0.15',CINZA='0.42 0.45 0.5',VINHO='0.42 0.12 0.17',LINHA='0.86 0.86 0.86';
const LARG=595,ALT=842,MARG=48,UTIL=LARG-2*MARG,PE=54;
// chamados: respostas de /api/atendimentos/chamado. Devolve os bytes do PDF.
export function pdfChamados(chamados,phoneBr=x=>x||''){
 const paginas=[];let pg=null,y=0,atual='';
 const nova=()=>{pg={o:[],chamado:atual};paginas.push(pg);y=ALT-MARG;};
 const cabe=h=>{if(y-h<PE)nova();};
 const escrever=(t,x,tam,{neg=false,cor=TINTA}={})=>{if(t)pg.o.push(`BT /${neg?'F2':'F1'} ${tam} Tf ${cor} rg ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(t)}) Tj ET`);};
 const linha=()=>pg.o.push(`${LINHA} RG 0.6 w ${MARG} ${y.toFixed(1)} m ${LARG-MARG} ${y.toFixed(1)} l S`);
 for(const c of chamados){
  atual=c.protocolo;nova();
  y-=8;escrever('FONSECA E BRAGA SOCIEDADE DE ADVOGADOS',MARG,8.5,{neg:true,cor:VINHO});
  y-=24;escrever('Chamado '+c.protocolo,MARG,18,{neg:true});
  y-=14;escrever('Atendimento por WhatsApp',MARG,9.5,{cor:CINZA});
  y-=12;linha();y-=16;
  const dados=[['Contato',c.contato],['Número',phoneBr(c.numero)],['Situação',SIT[c.situacao]||c.situacao],['Setor',c.setor],['Atendente',c.atendente],['Participantes',(c.participantesNomes||[]).join(', ')],['Aberto em',dh(c.aberto)],['Encerrado em',c.encerrado?dh(c.encerrado)+(c.encerradoPor?' por '+c.encerradoPor:''):'Em andamento']];
  for(const [k,v] of dados){const ls=quebrar(limpar(v||'-'),UTIL-90,9.5,false);cabe(13*ls.length);escrever(k,MARG,9.5,{cor:CINZA});for(const l of ls){escrever(l,MARG+90,9.5);y-=13;}}
  y-=2;linha();y-=8;
  let ult='';const ms=c.mensagens||[];
  if(!ms.length){y-=14;escrever('Nenhuma mensagem neste chamado.',MARG,10,{cor:CINZA});}
  for(const m of ms){
   const d=dia(m.em);
   if(d!==ult){cabe(60);y-=16;escrever(limpar(d.charAt(0).toUpperCase()+d.slice(1)),MARG,8.5,{neg:true,cor:CINZA});y-=4;ult=d;}
   const quem=limpar(m.entrada?c.contato||phoneBr(c.numero)||'Cliente':m.autor||'Equipe').replace(/\n/g,' ').slice(0,70);
   const extra=[hora(m.em),m.encaminhada?'encaminhada':'',m.falhou?'não entregue':''].filter(Boolean).join(' · ');
   let corpo=m.apagada?'(mensagem apagada pela equipe)':[m.tipo&&!['text','button','interactive'].includes(m.tipo)?'['+(KIND[m.tipo]||'Anexo')+(m.arquivo?': '+m.arquivo:'')+']':'',m.entrada?m.texto:String(m.texto||'').replace(/^\*[^*\n]{1,60}:\*\n?/,'')].filter(Boolean).join('\n');
   const ls=quebrar(limpar(corpo||'(sem texto)').trim(),UTIL-12,10,false);
   cabe(15+13*Math.min(2,ls.length));y-=15;
   escrever(quem,MARG,9.5,{neg:true,cor:m.entrada?TINTA:VINHO});escrever(extra,MARG+largura(quem,9.5,true)+7,8.5,{cor:CINZA});
   for(const l of ls){cabe(13);y-=13;escrever(l,MARG+12,10,{cor:m.apagada?CINZA:TINTA});}
   y-=3;
  }
  if(c.cortado){cabe(16);y-=16;escrever('Conversa muito longa: aqui estão as primeiras 3.000 mensagens.',MARG,9,{cor:CINZA});}
 }
 // montagem do arquivo
 const gerado='Gerado em '+dh(Date.now())+' pelo FB SAC',obj=[null,'<</Type/Catalog/Pages 2 0 R>>',null,'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>','<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>'],kids=[];
 paginas.forEach((p,i)=>{
  y=32;pg=p;escrever(gerado,MARG,8,{cor:CINZA});const n='Chamado '+p.chamado+' · página '+(i+1)+' de '+paginas.length;escrever(n,LARG-MARG-largura(n,8,false),8,{cor:CINZA});
  const s=p.o.join('\n');obj.push(`<</Length ${s.length}>>\nstream\n${s}\nendstream`);
  obj.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${LARG} ${ALT}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${obj.length-1} 0 R>>`);kids.push((obj.length-1)+' 0 R');
 });
 obj[2]=`<</Type/Pages/Count ${kids.length}/Kids[${kids.join(' ')}]>>`;
 const info=obj.push(`<</Title(${esc(limpar(chamados.length===1?'Chamado '+chamados[0].protocolo:'Chamados do FB SAC'))})/Producer(FB SAC)>>`)-1;
 let s='%PDF-1.4\n';const pos=[];
 for(let i=1;i<obj.length;i++){pos[i]=s.length;s+=`${i} 0 obj\n${obj[i]}\nendobj\n`;}
 const x=s.length;s+=`xref\n0 ${obj.length}\n0000000000 65535 f \n`+pos.slice(1).map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size ${obj.length}/Root 1 0 R/Info ${info} 0 R>>\nstartxref\n${x}\n%%EOF`;
 return Uint8Array.from(s,c=>c.charCodeAt(0));
}
