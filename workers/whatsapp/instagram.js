// Direct do Instagram do escritório (29/12/2026): a mensagem entra no FB SAC como canal "Instagram"
// (phone_number_id 'instagram', contato 'ig:<id que a Meta dá à pessoa>') e a equipe responde em até 24 h.
// Só liga com INSTAGRAM_ACCOUNT_ID e INSTAGRAM_ACCESS_TOKEN no servidor. A assistente virtual não atua aqui.
// A Meta não publica o exemplo de aviso do "login unificado": aceitamos os dois formatos que ela usa (messaging[] e
// changes[]). O endereço de envio também precisa ser confirmado no primeiro teste de verdade.
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), uuid=()=>crypto.randomUUID(), now=()=>Date.now();
const arr=v=>Array.isArray(v)?v:[], cut=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const isId=v=>/^\d{5,25}$/.test(String(v??'')), isMid=v=>typeof v==='string'&&v.length>0&&v.length<=500;
export const INSTAGRAM='instagram', IG_MAX=1000;
const DAY=86400000;
export const isInstagram=c=>c?.phone_number_id===INSTAGRAM;
export const igReceives=env=>env.STAGE==='homologacao'&&isId(env.INSTAGRAM_ACCOUNT_ID);
export const igSends=env=>igReceives(env)&&!!env.INSTAGRAM_ACCESS_TOKEN&&/^v\d+\.\d+$/.test(env.META_API_VERSION||'');
const ANEXO={image:'uma foto',video:'um vídeo',audio:'um áudio',file:'um arquivo',share:'uma publicação',ig_post:'uma publicação',reel:'um reel',ig_reel:'um reel',story_mention:'uma menção em story',story:'um story',ig_story:'um story'};
// Só o necessário, e só da conta do escritório; ecos do que nós mandamos ficam de fora.
export function sanitizedInstagram(payload,account){
 const messages=[];
 for(const e of arr(payload?.entry)){
  if(String(e?.id??'')!==String(account))continue;
  for(const x of [...arr(e.messaging),...arr(e.changes).filter(c=>c?.field==='messages').map(c=>c.value)]){
   const m=x?.message,from=String(x?.sender?.id??'');
   if(!m||typeof m!=='object'||m.is_echo||!isId(from)||from===String(account)||String(x.recipient?.id??'')!==String(account)||!isMid(m.mid))continue;
   messages.push({id:m.mid,from,timestamp:Number(x.timestamp)||0,text:cut(m.text,16000),story:!!m.reply_to?.story,deleted:m.is_deleted===true,unsupported:m.is_unsupported===true,
    attachments:arr(m.attachments).slice(0,10).map(a=>Object.hasOwn(ANEXO,a?.type)?a.type:'outro')});
  }
 }
 return {object:'instagram',account:String(account),messages};
}
export function readInstagram(s){
 return arr(s?.messages).map(m=>{
  const at=m.timestamp>0?(m.timestamp<1e12?m.timestamp*1000:m.timestamp):now(),avisos=m.attachments.map(a=>'[Enviou '+(ANEXO[a]||'um anexo')+' pelo Instagram. Veja no aplicativo.]');
  if(m.unsupported&&!avisos.length)avisos.push('[Enviou algo que o Instagram não entrega ao sistema. Veja no aplicativo.]');
  const body=[m.story?'[Resposta a um story]':'',m.text,...avisos].filter(Boolean).join('\n');
  return {id:'ig.'+m.id,igsid:m.from,phone:'ig:'+m.from,deleted:m.deleted,kind:'text',body:body||'[Mensagem sem texto. Veja no aplicativo do Instagram.]',mediaId:null,at:Math.min(at,now())};
 });
}
// Nome e @ de quem escreveu. Sem resposta da Meta, fica um nome provisório: a mensagem nunca se perde por isso.
export async function igName(env,igsid,fetcher=fetch){
 const padrao='Instagram '+String(igsid).slice(-4);if(!igSends(env))return padrao;
 try{
  const r=await fetcher('https://graph.facebook.com/'+env.META_API_VERSION+'/'+igsid+'?fields=name,username',{headers:{Authorization:'Bearer '+env.INSTAGRAM_ACCESS_TOKEN},signal:AbortSignal.timeout(8000),redirect:'error'});
  if(!r.ok)return padrao;const d=await r.json(),user=/^[A-Za-z0-9._]{1,40}$/.test(d.username||'')?'@'+d.username:'',nome=cut(d.name,120).trim();
  return nome&&user?nome+' ('+user+')':nome||user||padrao;
 }catch{return padrao;}
}
export async function processInstagram(env,payload,persist,fetcher=fetch){
 const db=env.DB;if(!igReceives(env)||payload.account!==String(env.INSTAGRAM_ACCOUNT_ID))return;
 for(const m of readInstagram(payload)){
  // A pessoa apagou no Instagram: o texto sai daqui também.
  if(m.deleted){await stmt(db,"UPDATE wa_messages SET body='[Mensagem apagada pela pessoa no Instagram]' WHERE provider_id=? AND direction='in'",m.id).run();continue;}
  const ja=await stmt(db,'SELECT name FROM wa_contacts WHERE phone=?',m.phone).first();
  await persist(db,{...m,name:ja?ja.name:await igName(env,m.igsid,fetcher)},INSTAGRAM);
 }
}
const naJanela=t=>Number.isFinite(t)&&t<=now()&&now()-t<DAY;
export function igReplyState(env,c){
 if(!igSends(env))return {canReply:false,reason:'O envio pelo Instagram ainda não está ligado. Responda pelo aplicativo do Instagram.',instagram:true};
 if(!naJanela(c.last_inbound))return {canReply:false,reason:'Passaram 24 h da última mensagem da pessoa: o Instagram não deixa responder por aqui.',instagram:true};
 return {canReply:true,reason:'',instagram:true};
}
const MOTIVO={10:'O Instagram recusou: passou das 24 h ou o aplicativo ainda não tem liberação da Meta para responder a esta pessoa.',100:'O Instagram não encontrou esta pessoa.',190:'A chave do Instagram deixou de valer. Avise o administrador.',200:'O Instagram recusou por falta de permissão. Confira se "Permitir acesso às mensagens" está ligado no aplicativo.'};
// Um único envio por pedido; sem resposta clara fica "incerto" e nunca é repetido sozinho.
export async function sendInstagram(db,env,u,c,input,prefix='',fetcher=fetch){
 const err=(error,status)=>({error,status}),typed=typeof input?.body==='string'?input.body.trim():'',requestId=String(input?.requestId||'');
 if(!typed)return err('Mensagem inválida',400);
 const body=prefix+typed,texto=body.replace(/^\*([^*\n]{1,60}):\*\n/,'$1:\n'); // o Instagram não mostra negrito
 if(new TextEncoder().encode(texto).length>IG_MAX)return err('O Instagram aceita até 1.000 caracteres por mensagem (acentos contam em dobro). Divida o texto.',400);
 if(!/^[A-Za-z0-9-]{8,64}$/.test(requestId))return err('Identificador de envio inválido',400);
 if(c.status==='resolved')return err('Reabra o atendimento antes de enviar',409);
 const st=igReplyState(env,c),igsid=String(c.phone||'').replace(/^ig:/,'');if(!st.canReply)return err(st.reason,409);
 if(!isId(igsid))return err('Contato do Instagram inválido',409);
 if(!c.assigned_uid)await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,ai_paused=1,status='open' WHERE id=? AND assigned_uid IS NULL",u.uid,c.id).run();
 const dono=(await stmt(db,'SELECT assigned_uid FROM wa_conversations WHERE id=?',c.id).first())?.assigned_uid;
 if(u.role!=='admin'&&dono!==u.uid)return err('Esta conversa está com outra pessoa; puxe para você antes de responder',403);
 const mid='out-'+requestId;
 const novo=await stmt(db,"INSERT OR IGNORE INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status,author_uid) VALUES (?,?,'out','text',?,?,'pending',?)",mid,c.id,body,now(),u.uid).run();
 if(!novo.meta.changes)return err('Envio já registrado; confira a linha do tempo',409);
 let state='uncertain',provider=null,code=null;
 try{
  const r=await fetcher('https://graph.facebook.com/'+env.META_API_VERSION+'/'+env.INSTAGRAM_ACCOUNT_ID+'/messages',{method:'POST',headers:{Authorization:'Bearer '+env.INSTAGRAM_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({recipient:{id:igsid},message:{text:texto}}),signal:AbortSignal.timeout(15000),redirect:'error'});
  const d=await r.json();
  if(r.ok&&isMid(d.message_id)){state='instagram';provider='ig.'+d.message_id;}
  else if(r.status>=400&&r.status<500&&Number.isInteger(d.error?.code)){state='failed';code=d.error.code;}
 }catch{/* tempo esgotado: não repetir */}
 await db.batch([
  stmt(db,'UPDATE wa_messages SET provider_id=?,status=?,error_code=? WHERE id=?',provider,state==='instagram'?'sent':state,code,mid),
  stmt(db,'UPDATE wa_conversations SET updated_at=? WHERE id=?',now(),c.id),
  stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),u.uid,'instagram_'+state,mid,now())
 ]);
 if(state==='instagram')return {ok:true,state,messageId:mid,status:200};
 return {ok:false,state,code,messageId:mid,error:state==='failed'?MOTIVO[code]||'O Instagram recusou a mensagem (código '+code+').':'Envio incerto: não reenvie antes de conferir.',status:state==='failed'?422:503};
}
