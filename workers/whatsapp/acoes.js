// Ações nas mensagens e foto do contato (28/12/2026).
// A API oficial da Meta não edita nem apaga mensagem já enviada, não marca "Encaminhada" e não entrega a foto de perfil
// do contato. Por isso, aqui: "Apagar" tira a mensagem só da tela da equipe (fica registrado quem apagou e dá para
// desfazer; o conteúdo continua guardado no banco); "Corrigir" manda uma nova mensagem respondendo à original;
// "Encaminhar" envia o conteúdo de novo na outra conversa, com as mesmas travas de qualquer envio (janela de 24 h,
// responsável, conversa aberta); e a foto do contato é colocada pela equipe.
import {SEND_TYPES,baseMime,ensureMedia,storeInbound} from './media.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), now=()=>Date.now();
const manager=u=>['admin','supervisor'].includes(u.role);
export const FOTO_MAX=60000;
let ready;
export async function ensureActions(db){
 if(ready===db)return;
 await db.batch([
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_msg_meta (message_id TEXT PRIMARY KEY, hidden_at INTEGER, hidden_by TEXT, forwarded INTEGER NOT NULL DEFAULT 0, corrects TEXT)'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_contact_photo (contact_id TEXT PRIMARY KEY, data TEXT NOT NULL, updated_by TEXT NOT NULL, updated_at INTEGER NOT NULL)')
 ]);
 ready=db;
}
const erro=(error,status=400)=>({value:{error},status}), ok=value=>({value,status:200});
export const loadMessage=(db,convId,id)=>stmt(db,`SELECT m.*,x.hidden_at FROM wa_messages m LEFT JOIN wa_msg_meta x ON x.message_id=m.id WHERE m.id=? AND m.conversation_id=?`,id,convId).first();
// O que vai para a tela: mensagem apagada nunca leva o conteúdo.
export function publicMessage(m){
 const {hidden_at,hidden_by,forwarded,corrects,...r}=m;
 const out={...r,forwarded:!!forwarded,corrects:corrects||null};
 // Anexo do espelho da Z-API: o endereço do arquivo na Z-API não vai para a tela (o arquivo sai só pelo FB SAC).
 if(typeof out.media_id==='string'&&out.media_id.startsWith('zapi:'))out.media_id='zapi';
 if(!hidden_at)return out;
 return {...out,body:'',kind:'text',media_id:null,media_name:null,media_stored:0,media_size:null,media_mime:null,error_code:null,hidden:{at:hidden_at,by:hidden_by}};
}
const canHide=(u,c,m)=>manager(u)||m.author_uid===u.uid||c.assigned_uid===u.uid;
export async function hideMessage(db,u,c,id,on){
 const m=await loadMessage(db,c.id,id);if(!m)return erro('Mensagem não encontrada',404);
 if(!canHide(u,c,m))return erro('Só quem enviou, o responsável pela conversa ou a gestão apaga esta mensagem.',403);
 await stmt(db,'INSERT INTO wa_msg_meta(message_id,hidden_at,hidden_by) VALUES (?,?,?) ON CONFLICT(message_id) DO UPDATE SET hidden_at=excluded.hidden_at,hidden_by=excluded.hidden_by',m.id,on?now():null,on?u.uid:null).run();
 await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',crypto.randomUUID(),u.uid,on?'message_hide':'message_unhide',m.id,now()).run();
 return ok({ok:true});
}
// Assinatura da equipe no começo do texto enviado ("*Ana:*\n"): sai antes de encaminhar ou corrigir.
export const semAssinatura=(m)=>m.direction==='out'?String(m.body||'').replace(/^\*[^*\n]{1,60}:\*\n?/,''):String(m.body||'');
export async function correctable(db,u,c,id){
 const m=typeof id==='string'?await loadMessage(db,c.id,id):null;
 if(!m||m.hidden_at)return {error:'Mensagem não encontrada',status:404};
 if(m.direction!=='out'||m.kind!=='text'||m.status==='historico')return {error:'Só dá para corrigir texto enviado pela equipe por aqui.',status:409};
 if(m.author_uid!==u.uid&&!manager(u))return {error:'Só quem enviou ou a gestão corrige esta mensagem.',status:403};
 if(['pending','failed','uncertain'].includes(m.status))return {error:'Essa mensagem não chegou ao cliente; não há o que corrigir.',status:409};
 return {m};
}
export async function markSent(db,messageId,{forwarded=0,corrects=null}){
 await stmt(db,'INSERT INTO wa_msg_meta(message_id,forwarded,corrects) VALUES (?,?,?) ON CONFLICT(message_id) DO UPDATE SET forwarded=excluded.forwarded,corrects=excluded.corrects',messageId,forwarded?1:0,corrects).run();
}
// Encaminhar uma mensagem de "src" para a conversa "dest" (as duas já conferidas no escopo da pessoa).
// send: {text(body), media(input)} — os mesmos caminhos do envio normal, montados pelo worker.
export async function forwardMessage(db,env,u,src,dest,id,send){
 const m=await loadMessage(db,src.id,id);
 if(!m||m.hidden_at)return erro('Mensagem não encontrada',404);
 if(dest.id===src.id)return erro('Escolha outra conversa.');
 const texto=semAssinatura(m).trim();let r;
 if(m.kind==='text'||m.kind==='button'||m.kind==='interactive'){
  if(!texto)return erro('Mensagem sem texto para encaminhar.',409);
  r=await send.text(texto);
 }else{
  if(!['image','video','audio','document','sticker'].includes(m.kind))return erro('Este tipo de mensagem não pode ser encaminhado.',415);
  await ensureMedia(db);
  const find=()=>stmt(db,'SELECT r2_key,mime,size,filename FROM wa_media WHERE message_id=?',m.id).first();
  let f=await find();
  if(!f&&m.media_id&&m.direction==='in'){try{await storeInbound(env,m.id);}catch{}f=await find();}
  if(!f||!env.MEDIA)return erro('O arquivo desta mensagem não está mais disponível.',404);
  const mime=baseMime(f.mime),tipo=SEND_TYPES[mime];
  if(!tipo)return erro(m.kind==='sticker'?'O WhatsApp não aceita encaminhar figurinha por aqui.':'O WhatsApp não aceita enviar este tipo de arquivo.',415);
  if(f.size>tipo[1]*1048576)return erro('Arquivo grande demais para encaminhar (máximo '+tipo[1]+' MB para este tipo).',413);
  const obj=await env.MEDIA.get(f.r2_key);if(!obj)return erro('O arquivo desta mensagem não está mais disponível.',404);
  r=await send.media({mime,name:f.filename||'anexo.'+(mime.split('/')[1]||'bin').replace('jpeg','jpg'),caption:texto.slice(0,1000),voice:mime==='audio/ogg',bytes:await new Response(obj.body).arrayBuffer()});
 }
 const {status,...value}=r;
 if(value.messageId)await markSent(db,value.messageId,{forwarded:1});
 return {value,status};
}
// Foto do contato (JPEG pequeno, já recortado na tela). Vale para todas as conversas do mesmo contato.
export async function setPhoto(db,u,c,data){
 if(data===null)await stmt(db,'DELETE FROM wa_contact_photo WHERE contact_id=?',c.contact_id).run();
 else{
  if(typeof data!=='string'||data.length>FOTO_MAX||!/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(data))return erro('Foto inválida');
  await stmt(db,'INSERT INTO wa_contact_photo VALUES (?,?,?,?) ON CONFLICT(contact_id) DO UPDATE SET data=excluded.data,updated_by=excluded.updated_by,updated_at=excluded.updated_at',c.contact_id,data,u.uid,now()).run();
 }
 await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',crypto.randomUUID(),u.uid,data===null?'photo_remove':'photo_set',c.id,now()).run();
 return ok({ok:true});
}
export async function getPhoto(db,c){
 const f=await stmt(db,'SELECT data,updated_at FROM wa_contact_photo WHERE contact_id=?',c.contact_id).first();
 return f?ok({data:f.data,versao:f.updated_at}):erro('Sem foto',404);
}
