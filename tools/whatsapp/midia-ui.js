// Anexos e mensagem de voz na tela do FB SAC (26/12/2026). O arquivo vem do servidor com o login
// (Authorization) e vira um endereço blob: local; nunca existe link público. Nome e texto do cliente
// entram só como texto (textContent), nunca como HTML.
import {webmToOgg} from './webm-ogg.js';
export const ACCEPT='.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.jpg,.jpeg,.png,.mp4,.3gp,.mp3,.m4a,.aac,.ogg,.amr';
const EXT={pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
 xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',
 pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',txt:'text/plain',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',
 mp4:'video/mp4','3gp':'video/3gpp',mp3:'audio/mpeg',m4a:'audio/mp4',aac:'audio/aac',ogg:'audio/ogg',amr:'audio/amr'};
const LIMIT_MB={image:5,video:16,audio:16,document:25};
const KIND={image:'Imagem',sticker:'Figurinha',audio:'Áudio',video:'Vídeo',document:'Documento'};
// Tipo pelo nome do arquivo (o navegador às vezes não informa o tipo de .docx/.xlsx).
export function fileType(file){
 const ext=(String(file?.name||'').split('.').pop()||'').toLowerCase(),mime=EXT[ext];if(!mime)return null;
 const kind=mime.startsWith('image/')?'image':mime.startsWith('video/')?'video':mime.startsWith('audio/')?'audio':'document';
 return {mime,kind,max:LIMIT_MB[kind]};
}
export const fmtSize=n=>!n?'':n>=1048576?(n/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(n/1024))+' KB';

export function createMediaUI({apiOrigin,token,el,icon,setStatus}){
 const cache=new Map(),nodes=new Map();
 function clear(){for(const p of cache.values())p.then(r=>URL.revokeObjectURL(r.url)).catch(()=>{});cache.clear();nodes.clear();}
 function load(m){
  if(cache.has(m.id))return cache.get(m.id);
  const p=(async()=>{
   const r=await fetch(apiOrigin()+'/api/conversations/'+encodeURIComponent(m.conversation_id)+'/anexo/'+encodeURIComponent(m.id),
    {headers:{Authorization:'Bearer '+await token()},cache:'no-store',signal:AbortSignal.timeout(120000)});
   if(!r.ok){let msg='Arquivo indisponível.';try{msg=(await r.json()).error||msg;}catch{}throw new Error(msg);}
   const blob=await r.blob();let name=m.media_name||'';
   try{name=decodeURIComponent(r.headers.get('X-Nome-Arquivo')||'')||name;}catch{}
   return {url:URL.createObjectURL(blob),type:blob.type,name:name||'anexo',size:blob.size};
  })();
  cache.set(m.id,p);p.catch(()=>cache.delete(m.id));return p;
 }
 function save(r){const a=document.createElement('a');a.href=r.url;a.download=r.name;document.body.append(a);a.click();a.remove();}
 // The same element is reused on every refresh (every 5 s), so an audio keeps playing.
 function node(m,inn,label){
  if(!KIND[m.kind]||(!m.media_stored&&!m.media_id)){const at=el('div','anexo');at.append(icon('clipe'),label);return at;}
  const key=m.id+(m.media_stored?':ok':':pend');if(nodes.has(key))return nodes.get(key);
  const box=el('div','midia midia-'+m.kind),fail=e=>box.replaceChildren(el('span','midia-erro',e.message));
  if(m.kind==='image'||m.kind==='sticker'){
   const ph=el('span','midia-carregar');ph.append(icon('clipe'),KIND[m.kind]+' · carregando…');box.append(ph);
   const show=()=>load(m).then(r=>{
    const img=document.createElement('img');img.className='midia-img';img.alt=KIND[m.kind]+(inn?' recebida':' enviada');img.src=r.url;
    img.title='Clique para abrir em tamanho real';img.addEventListener('click',()=>window.open(r.url,'_blank','noopener'));box.replaceChildren(img);
   }).catch(fail);
   const io=new IntersectionObserver(es=>{if(es.some(e=>e.isIntersecting)){io.disconnect();show();}});io.observe(box);
  }else if(m.kind==='audio'||m.kind==='video'){
   const b=el('button','midia-carregar');b.type='button';
   b.append(icon(m.kind==='audio'?'mic':'clipe'),(m.kind==='audio'?'Ouvir áudio':'Ver vídeo')+(m.media_size?' · '+fmtSize(m.media_size):''));
   b.addEventListener('click',()=>{b.disabled=true;load(m).then(r=>{const p=document.createElement(m.kind);p.controls=true;p.src=r.url;p.className='midia-player';box.replaceChildren(p);p.play().catch(()=>{});}).catch(fail);});
   box.append(b);
  }else{
   const card=el('div','midia-doc'),txt=el('div','midia-doc-txt');
   txt.append(el('strong','',m.media_name||'Documento'),el('span','',[fmtSize(m.media_size),inn?'recebido':'enviado'].filter(Boolean).join(' · ')));
   const open=el('button','midia-acao','Abrir'),dl=el('button','midia-acao','Baixar');open.type=dl.type='button';
   open.addEventListener('click',()=>load(m).then(r=>{if(r.type==='application/pdf'||r.type.startsWith('image/'))window.open(r.url,'_blank','noopener');else save(r);}).catch(e=>setStatus(e.message,true)));
   dl.addEventListener('click',()=>load(m).then(save).catch(e=>setStatus(e.message,true)));
   card.append(icon('doc'),txt,open,dl);box.append(card);
  }
  if(!m.media_stored&&inn)box.append(el('small','midia-aviso','Guardando cópia no sistema…'));
  nodes.set(key,box);return box;
 }
 return {node,clear,load};
}

// Voice note: mono (WhatsApp only accepts one channel), Opus, converted to OGG before sending.
export function createRecorder({onTick}){
 let rec=null,stream=null,ctx=null,chunks=[],timer=null,started=0,cancelled=false;
 function cleanup(){clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());ctx?.close().catch(()=>{});stream=null;ctx=null;}
 async function start(){
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined')throw new Error('Este navegador não grava áudio.');
  const type=['audio/ogg;codecs=opus','audio/webm;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  if(!type)throw new Error('Este navegador não grava em Opus. Use o Chrome ou o Edge atualizado.');
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});}
  catch{throw new Error('Sem acesso ao microfone. Libere o microfone para este site no navegador.');}
  ctx=new AudioContext();const src=ctx.createMediaStreamSource(stream),dest=ctx.createMediaStreamDestination();
  dest.channelCount=1;dest.channelCountMode='explicit';dest.channelInterpretation='speakers';src.connect(dest);
  rec=new MediaRecorder(dest.stream,{mimeType:type,audioBitsPerSecond:24000});chunks=[];cancelled=false;
  rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  rec.start();started=Date.now();onTick(0);
  timer=setInterval(()=>{const s=Math.floor((Date.now()-started)/1000);onTick(s);if(s>=600)stop();},250);
 }
 function stop(){
  return new Promise((resolve,reject)=>{
   if(!rec||rec.state==='inactive'){cleanup();return resolve(null);}
   const seconds=(Date.now()-started)/1000;
   rec.onstop=async()=>{cleanup();
    if(cancelled)return resolve(null);
    if(seconds<1)return reject(new Error('Gravação curta demais.'));
    try{const buf=await new Blob(chunks).arrayBuffer();
     const ogg=rec.mimeType.startsWith('audio/ogg')?new Uint8Array(buf):webmToOgg(buf);
     resolve(new Blob([ogg],{type:'audio/ogg'}));}catch(e){reject(new Error('Não foi possível preparar o áudio: '+e.message));}
   };
   rec.stop();
  });
 }
 function cancel(){cancelled=true;return stop();}
 return {start,stop,cancel,get active(){return !!rec&&rec.state==='recording';}};
}
