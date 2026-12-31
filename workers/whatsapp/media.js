// Anexos do WhatsApp (26/12/2026). Recebidos: baixados da Meta logo na chegada (o ID que vem no
// webhook só vale 7 dias) e guardados para sempre no R2 do FB SAC (binding MEDIA). Enviados: guardados
// no R2 antes de subir para a Meta, para o escritório ter a própria cópia. O arquivo só é entregue a
// quem já pode ver a conversa, nunca em link público.
import {metaIdDe} from './numeros.js';
import {arquivoZapi} from './zapi.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a);
const MB=1048576;
// Tipos aceitos pela Meta para envio (tabela oficial da Cloud API), com o limite usado aqui.
export const SEND_TYPES={
 'image/jpeg':['image',5],'image/png':['image',5],
 'video/mp4':['video',16],'video/3gpp':['video',16],
 'audio/ogg':['audio',16],'audio/mpeg':['audio',16],'audio/mp4':['audio',16],'audio/aac':['audio',16],'audio/amr':['audio',16],
 'application/pdf':['document',25],'text/plain':['document',25],
 'application/msword':['document',25],'application/vnd.ms-excel':['document',25],'application/vnd.ms-powerpoint':['document',25],
 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':['document',25],
 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['document',25],
 'application/vnd.openxmlformats-officedocument.presentationml.presentation':['document',25]
};
// Só estes tipos são devolvidos com o próprio tipo (a tela mostra); o resto vai como download.
const INLINE=new Set(['image/jpeg','image/png','image/webp','image/gif','audio/ogg','audio/mpeg','audio/mp4','audio/aac','audio/amr','video/mp4','video/3gpp','application/pdf']);
export const baseMime=v=>String(v||'').split(';')[0].trim().toLowerCase().slice(0,100);
export const safeName=v=>String(v||'').replace(/[\\/:*?"<>|\p{Cc}]/gu,'_').replace(/\s+/g,' ').trim().slice(0,120);
const META_HOST=/(^|\.)(fbsbx\.com|fbcdn\.net|facebook\.com|whatsapp\.net)$/i;
const graph=env=>'https://graph.facebook.com/'+(/^v\d+\.\d+$/.test(env.META_API_VERSION||'')?env.META_API_VERSION:'v27.0')+'/';

let ready;
export async function ensureMedia(db){
 if(ready===db)return;
 await db.batch([
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_media (message_id TEXT PRIMARY KEY, r2_key TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, filename TEXT, sha256 TEXT, origin TEXT NOT NULL, stored_at INTEGER NOT NULL)'),
  // Recebidos ainda não guardados (nome do documento vem só no webhook) e tentativas.
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_media_pending (message_id TEXT PRIMARY KEY, filename TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_at INTEGER, last_error TEXT)')
 ]);
 ready=db;
}

class MediaError extends Error{constructor(code){super(code);this.code=code;}}
async function metaFile(env,mediaId,fetcher,phoneId){
 const auth={Authorization:'Bearer '+env.META_ACCESS_TOKEN};
 const info=await fetcher(graph(env)+encodeURIComponent(mediaId)+'?phone_number_id='+encodeURIComponent(phoneId||env.META_PHONE_NUMBER_ID||''),{headers:auth,redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!info.ok)throw new MediaError('meta_info_'+info.status);
 const d=await info.json();
 if(Number(d.file_size)>100*MB)throw new MediaError('too_large');
 let url=d.url;
 for(let hop=0;hop<3;hop++){
  let u;try{u=new URL(url);}catch{throw new MediaError('bad_url');}
  if(u.protocol!=='https:'||!META_HOST.test(u.hostname))throw new MediaError('bad_host');
  const r=await fetcher(u.href,{headers:{...auth,'User-Agent':'FB-SAC/1.0'},redirect:'manual',signal:AbortSignal.timeout(90000)});
  if(r.status>=300&&r.status<400&&r.headers.get('Location')){url=new URL(r.headers.get('Location'),u).href;continue;}
  if(!r.ok)throw new MediaError('meta_file_'+r.status);
  return {response:r,mime:baseMime(d.mime_type||r.headers.get('Content-Type')),sha256:typeof d.sha256==='string'?d.sha256.slice(0,128):null};
 }
 throw new MediaError('redirects');
}
async function zapiFile(info,fetcher){
 const i=info.indexOf(' '),tipo=i>0&&info.slice(0,i)!=='-'?info.slice(0,i):'',url=i>=0?info.slice(i+1):info;
 const r=await arquivoZapi(url,fetcher),header=baseMime(r.headers.get('Content-Type'));
 return {response:r,mime:baseMime(tipo)||(header==='application/octet-stream'?'':header),sha256:null};
}
// Guarda um anexo recebido. Idempotente: se já está no R2, não baixa de novo.
export async function storeInbound(env,messageId,fetcher=fetch){
 const db=env.DB;await ensureMedia(db);
 const m=await stmt(db,`SELECT m.id,m.conversation_id,m.media_id,p.filename,(SELECT phone_number_id FROM wa_conversations c WHERE c.id=m.conversation_id) AS numero,(SELECT 1 FROM wa_media w WHERE w.message_id=m.id) stored
  FROM wa_messages m LEFT JOIN wa_media_pending p ON p.message_id=m.id WHERE m.id=? AND (m.direction='in' OR m.media_id LIKE 'zapi:%')`,messageId).first();
 if(!m?.media_id)return 'none';
 if(m.stored)return 'stored';
 // Atendimento pela Z-API (31/12/2026): media_id = 'zapi:<tipo> <endereço>'; o arquivo fica só 30 dias na Z-API.
 const zapi=String(m.media_id).startsWith('zapi:');
 if(!env.MEDIA||(!zapi&&!env.META_ACCESS_TOKEN))return 'unavailable';
 try{
  const f=zapi?await zapiFile(m.media_id.slice(5),fetcher):await metaFile(env,m.media_id,fetcher,metaIdDe(env,m.numero)),key='in/'+m.conversation_id+'/'+m.id;
  const len=Number(f.response.headers.get('Content-Length'));
  let body,size;
  if(len>0&&typeof FixedLengthStream==='function'){const s=new FixedLengthStream(len);f.response.body.pipeTo(s.writable);body=s.readable;size=len;}
  else{body=await f.response.arrayBuffer();size=body.byteLength;if(size>100*MB)throw new MediaError('too_large');}
  await env.MEDIA.put(key,body,{httpMetadata:{contentType:f.mime||'application/octet-stream'}});
  await db.batch([
   stmt(db,'INSERT OR IGNORE INTO wa_media VALUES (?,?,?,?,?,?,?,?)',m.id,key,f.mime||'application/octet-stream',size,m.filename?safeName(m.filename):null,f.sha256,zapi?'zapi':'whatsapp',Date.now()),
   stmt(db,'DELETE FROM wa_media_pending WHERE message_id=?',m.id)
  ]);
  return 'stored';
 }catch(e){
  await stmt(db,`INSERT INTO wa_media_pending(message_id,attempts,last_at,last_error) VALUES (?,1,?,?)
   ON CONFLICT(message_id) DO UPDATE SET attempts=attempts+1,last_at=excluded.last_at,last_error=excluded.last_error`,m.id,Date.now(),String(e?.code||'erro').slice(0,40)).run();
  throw e;
 }
}
// Chamado na fila depois que a mensagem foi gravada: registra o nome do documento e pede o download.
export async function queueInbound(env,providerId,filename){
 const db=env.DB;await ensureMedia(db);
 const m=await stmt(db,"SELECT id FROM wa_messages WHERE provider_id=? AND direction='in' AND media_id IS NOT NULL",providerId).first();
 if(!m)return;
 await stmt(db,'INSERT INTO wa_media_pending(message_id,filename) VALUES (?,?) ON CONFLICT(message_id) DO UPDATE SET filename=coalesce(wa_media_pending.filename,excluded.filename)',m.id,filename?safeName(filename):null).run();
 if(env.INBOUND_QUEUE)await env.INBOUND_QUEUE.send({media:m.id});
}

const cors=origin=>({'Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Expose-Headers':'Content-Disposition, X-Nome-Arquivo'});
// Entrega o arquivo de uma mensagem de conversa que a pessoa já pode ver (c vem do escopo).
export async function serveMedia(env,c,messageId,origin,fetcher=fetch){
 const db=env.DB;await ensureMedia(db);
 const find=()=>stmt(db,'SELECT m.id,m.media_id,w.r2_key,w.mime,w.filename,w.size FROM wa_messages m LEFT JOIN wa_media w ON w.message_id=m.id WHERE m.id=? AND m.conversation_id=?',messageId,c.id).first();
 let row=await find();
 const fail=(msg,status)=>new Response(JSON.stringify({error:msg}),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...cors(origin)}});
 if(!row)return fail('Arquivo não encontrado',404);
 if(!row.r2_key&&row.media_id){try{await storeInbound(env,row.id,fetcher);}catch{}row=await find();}
 if(!row.r2_key||!env.MEDIA)return fail(String(row.media_id||'').startsWith('zapi:')?'Arquivo indisponível. A Z-API só guarda anexos por 30 dias.':'Arquivo indisponível. A Meta só guarda anexos recebidos por 7 dias.',404);
 const obj=await env.MEDIA.get(row.r2_key);
 if(!obj)return fail('Arquivo indisponível',404);
 const mime=baseMime(row.mime),inline=INLINE.has(mime),name=row.filename||('anexo-'+row.id);
 return new Response(obj.body,{headers:{
  'Content-Type':inline?mime:'application/octet-stream',
  'Content-Disposition':(inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(name),
  'X-Nome-Arquivo':encodeURIComponent(name),
  'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store',
  'Content-Security-Policy':"default-src 'none'; sandbox",...cors(origin)}});
}
// Sem cálculo de SHA-256 aqui: custa ~100 ms por 30 MB de processamento no Worker; o R2 já guarda a verificação (etag) de cada arquivo.
// Sobe o arquivo para a Meta e devolve o ID da mídia (o envio da mensagem é feito por quem chamou).
export async function uploadToMeta(env,bytes,mime,filename,fetcher=fetch,phoneId=env.META_PHONE_NUMBER_ID){
 const form=new FormData();
 form.append('messaging_product','whatsapp');form.append('type',mime);
 form.append('file',new Blob([bytes],{type:mime}),filename);
 const r=await fetcher(graph(env)+phoneId+'/media',{method:'POST',headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN},body:form,signal:AbortSignal.timeout(60000),redirect:'error'});
 let d={};try{d=await r.json();}catch{}
 if(r.ok&&typeof d.id==='string'&&d.id)return {id:d.id};
 return {error:Number.isInteger(d.error?.code)?d.error.code:null};
}
