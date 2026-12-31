import {validSignature,readMeta,sanitizedMeta} from './meta.js';
import {allowedTest,recordStatus,sendDirect,sendMedia,inboundAllowed} from './send.js';
import {ensureMedia,queueInbound,storeInbound,serveMedia,SEND_TYPES,baseMime,safeName} from './media.js';
import {aiEnabled,generateDraft} from './knowledge.js';
import {handleSyntheticLab} from './ai-lab.js';
import {authorize,allowedOrigin,scope,scopeArgs} from './auth.js';
import {sacApi} from './sac.js';
import {operationsApi} from './operations.js';
import {metaCheck} from './meta-check.js';
import {googleSettingsApi} from './google-settings.js';
import {historyApi} from './history.js';
import {ATENDIMENTO,atendimentoId,numerosMeta} from './numeros.js';
import {modelosApi,enviarModelo} from './modelos.js';
import {protocolosApi,closeProtocol,touchPresence,numerarAbertos,chamadoDe} from './protocolos.js';
import {publicMessage,hideMessage,correctable,markSent,forwardMessage,setPhoto,getPhoto,loadMessage} from './acoes.js';
import {ensureAi,scheduleAuto,runAuto,aiApi} from './ai-auto.js';
import {inboxApi,ensureInbox,touchTeam,pull,releaseNote,changeSector,handOver,replyState,markRead,people,signaturePrefix,sendSimulated,teamName,manager,SIMULATOR,phoneAlt,shownPhone} from './inbox.js';
import {siteApi,siteOrigin,sendSite,SITE} from './site.js';
import {classifica,anotaAviso,igCheck} from './ig-check.js';
import {INSTAGRAM,igReceives,sanitizedInstagram,processInstagram,sendInstagram} from './instagram.js';
import {zapiWebhook,processZapi,zapiCheck} from './zapi.js';
const uuid=()=>crypto.randomUUID(), now=()=>Date.now();
const json=(value,status=200,origin='')=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Anexo','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}});
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
const text=(v,max=4096)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
async function audit(db,uid,action,id){await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),uid,action,id,now()).run();}
async function conversation(db,u,id){return stmt(db,'SELECT c.*,ct.name,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=? AND '+scope(u),id,...scopeArgs(u)).first();}
const SO_TEXTO_IG='No Instagram, por enquanto, só texto. Mande o arquivo pelo aplicativo.';
export async function persistInbound(db,m,phoneNumberId){
  const id=uuid(),conv=uuid(),at=m.at,alt=phoneAlt(m.phone);
  // Provider message ID is unique; retries never create duplicate visible messages.
  await db.batch([
    // Contato cadastrado pelo "+" com o 9 do celular diferente do jeito que o WhatsApp manda (28/12/2026): passa a usar o
    // número do WhatsApp, para a mensagem cair na conversa que já existe, com o nome que a equipe deu. Só contato sem mensagem.
    ...(alt?[stmt(db,`UPDATE wa_contacts SET phone=? WHERE phone=? AND NOT EXISTS(SELECT 1 FROM wa_contacts WHERE phone=?)
      AND NOT EXISTS(SELECT 1 FROM wa_messages WHERE provider_id=?)
      AND NOT EXISTS(SELECT 1 FROM wa_conversations c JOIN wa_messages x ON x.conversation_id=c.id WHERE c.contact_id=wa_contacts.id)`,m.phone,alt,m.phone,m.id)]:[]),
    stmt(db,'INSERT INTO wa_contacts(id,phone,name) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM wa_messages WHERE provider_id=?) ON CONFLICT(phone) DO NOTHING',id,m.phone,m.name,m.id),
    stmt(db,'INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) SELECT ?,id,?,?,? FROM wa_contacts WHERE phone=? AND NOT EXISTS(SELECT 1 FROM wa_messages WHERE provider_id=?) ON CONFLICT(contact_id,phone_number_id) DO UPDATE SET last_inbound=max(coalesce(last_inbound,0),excluded.last_inbound),updated_at=max(updated_at,excluded.updated_at),status=CASE WHEN EXISTS (SELECT 1 FROM wa_messages WHERE provider_id=?) THEN status ELSE \'open\' END',conv,phoneNumberId,at,at,m.phone,m.id,m.id),
    stmt(db,`UPDATE wa_suggestions SET state='stale' WHERE state IN ('draft','approved') AND NOT EXISTS(SELECT 1 FROM wa_messages WHERE provider_id=?)
      AND conversation_id IN (SELECT c.id FROM wa_conversations c JOIN wa_contacts t ON c.contact_id=t.id WHERE t.phone=? AND c.phone_number_id=?)`,m.id,m.phone,phoneNumberId),
    stmt(db,'INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,media_id,created_at) SELECT ?,c.id,?,\'in\',?,?,?,? FROM wa_conversations c JOIN wa_contacts t ON c.contact_id=t.id WHERE t.phone=? AND c.phone_number_id=? ON CONFLICT(provider_id) DO NOTHING',uuid(),m.id,m.kind,m.body,m.mediaId,at,m.phone,phoneNumberId)
  ]);
}
async function webhook(req,env,url){
  if(req.method==='GET'){
    const q=url.searchParams;
    const vt=q.get('hub.verify_token');
    return vt&&q.get('hub.mode')==='subscribe'&&(vt===env.META_VERIFY_TOKEN||vt===env.INSTAGRAM_VERIFY_TOKEN)?new Response(q.get('hub.challenge')||''):new Response('Forbidden',{status:403});
  }
  if(req.method!=='POST')return new Response('Method',{status:405});
  if(!env.META_PHONE_NUMBER_ID)return new Response('Not configured',{status:503});
  if(Number(req.headers.get('Content-Length'))>3*1024*1024)return new Response('Too large',{status:413});
  const raw=await req.arrayBuffer();if(raw.byteLength>3*1024*1024)return new Response('Too large',{status:413});
  if(!await validSignature(env.META_APP_SECRET,raw,req.headers.get('X-Hub-Signature-256'))){
    if(igReceives(env)&&/^\s*\{\s*"(object"\s*:\s*"instagram|entry)"/.test(new TextDecoder().decode(raw.slice(0,200))))await anotaAviso(env,'assinatura_invalida','',30000);
    return new Response('Forbidden',{status:403});
  }
  let payload;try{payload=JSON.parse(new TextDecoder().decode(raw));}catch{return new Response('Bad request',{status:400});}
  if(payload?.object==='instagram'){
    if(!igReceives(env))return new Response('Ignored');
    const ig=sanitizedInstagram(payload,env.INSTAGRAM_ACCOUNT_ID);
    const {tipo,formato}=classifica(payload,env.INSTAGRAM_ACCOUNT_ID,ig.messages.length);await anotaAviso(env,tipo,formato);
    return ig.messages.length?await storeEvent(env,raw,ig):new Response('Ignored');
  }
  if(payload?.object!=='whatsapp_business_account')return new Response('Ignored');
  // Never retain events for other business numbers. Open inbox: anyone; otherwise only the test list.
  const allowed=inboundAllowed(env);
  if(env.STAGE!=='homologacao'||(allowed&&!allowed.size))return new Response('Ignored');
  const sanitized=sanitizar(env,payload,allowed);
  return sanitized.entry.length?await storeEvent(env,raw,sanitized):new Response('Ignored');
}
// Só o que chegou nos números do escritório (Financeiro e, quando ligado, Atendimento).
const sanitizar=(env,payload,allowed)=>({object:'whatsapp_business_account',entry:numerosMeta(env).flatMap(([id])=>sanitizedMeta(payload,id,allowed).entry)});
async function storeEvent(env,raw,sanitized){
  const filtered=JSON.stringify(sanitized);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),x=>x.toString(16).padStart(2,'0')).join('');
  await stmt(env.DB,'INSERT OR IGNORE INTO wa_events(id,payload,received_at) VALUES (?,?,?)',hash,filtered,now()).run();
  if(!env.INBOUND_QUEUE)return new Response('Queue unavailable',{status:503});
  await env.INBOUND_QUEUE.send({eventId:hash});
  return new Response('OK');
}
async function processEvent(env,eventId){
  const e=await stmt(env.DB,'SELECT payload,processed_at FROM wa_events WHERE id=?',eventId).first();
  if(!e||e.processed_at)return;
  // Recheck the current allowlist (or open inbox) on queue retries and older stored events.
  const allowed=inboundAllowed(env);
  if(env.STAGE!=='homologacao')throw Error('Wrong stage');
  const stored=JSON.parse(e.payload);
  // Atendimento pela Z-API (31/12/2026): espelho, só recebimento (ver zapi.js).
  if(stored?.object==='zapi'){
    await processZapi(env,stored);
    await stmt(env.DB,'UPDATE wa_events SET processed_at=? WHERE id=?',now(),eventId).run();
    return;
  }
  if(stored?.object==='instagram'){
    await processInstagram(env,stored,persistInbound);
    try{await numerarAbertos(env.DB);}catch{}
    await stmt(env.DB,'UPDATE wa_events SET processed_at=? WHERE id=?',now(),eventId).run();
    return;
  }
  const payload=sanitizar(env,stored,allowed);
  const media=[];
  for(const [id,numero] of numerosMeta(env))for(const m of readMeta(payload,id))if(!allowed||allowed.has(m.phone)){
    await persistInbound(env.DB,m,numero);if(m.mediaId)media.push(m);
    // Número do chamado já na primeira mensagem (a lista também numera; falha aqui não atrapalha o recebimento).
    try{await numerarAbertos(env.DB);}catch{}
    // Assistente virtual: só agenda a conferência (fila com atraso). Falha aqui não atrapalha o recebimento.
    try{await scheduleAuto(env,m.id);}catch{}
  }
  for(const entry of payload.entry||[])for(const change of entry.changes||[]){
    const v=change.value;
    for(const s of v.statuses||[])if(['sent','delivered','read','failed'].includes(s.status)){
      await recordStatus(env.DB,s);
    }
  }
  // Attachments: the webhook media ID expires in 7 days, so the download is queued right away (own retries).
  for(const m of media)await queueInbound(env,m.id,m.filename);
  await stmt(env.DB,'UPDATE wa_events SET processed_at=? WHERE id=?',now(),eventId).run();
}
// "Testar atendimento": the attachment stays in the system (R2) and never goes to Meta.
async function simulatedMedia(db,env,u,c,input){
  const mime=baseMime(input.mime),type=SEND_TYPES[mime];
  if(env.STAGE!=='homologacao'||u.role!=='admin')return {error:'Simulador restrito à administração em homologação',status:403};
  if(!type)return {error:'Tipo de arquivo não aceito pelo WhatsApp.',status:415};
  if(!input.bytes.byteLength||input.bytes.byteLength>type[1]*1048576)return {error:'Arquivo vazio ou grande demais.',status:413};
  if(!env.MEDIA)return {error:'O depósito de anexos ainda não está configurado no servidor.',status:503};
  if(!/^[A-Za-z0-9-]{8,64}$/.test(input.requestId||''))return {error:'Identificador de envio inválido',status:400};
  if(c.status==='resolved')return {error:'Reabra o atendimento antes de enviar',status:409};
  const mid='out-'+input.requestId,key='out/'+c.id+'/'+mid,caption=type[0]==='audio'?'':(input.prefix+(input.caption||'').trim()).trim();
  const r=await stmt(db,"INSERT OR IGNORE INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status,author_uid) VALUES (?,?,'out',?,?,?,'simulated',?)",mid,c.id,type[0],caption.slice(0,1024),now(),u.uid).run();
  if(!r.meta.changes)return {error:'Envio já registrado; confira a linha do tempo',status:409};
  await env.MEDIA.put(key,input.bytes,{httpMetadata:{contentType:mime}});
  await stmt(db,'INSERT OR IGNORE INTO wa_media VALUES (?,?,?,?,?,?,?,?)',mid,key,mime,input.bytes.byteLength,safeName(input.name)||'anexo',null,'simulador',now()).run();
  await audit(db,u.uid,'simulated_media',mid);
  return {ok:true,state:'simulated',messageId:mid,status:200};
}
export default {
 async fetch(req,env){
  const url=new URL(req.url),p=url.pathname,origin=req.headers.get('Origin')||'';
  if(p==='/webhook/meta')try{return await webhook(req,env,url);}catch{return new Response('Retry',{status:503});}
  const zw=/^\/webhook\/zapi\/([0-9a-f]{48})$/.exec(p);
  if(zw)try{return await zapiWebhook(req,env,zw[1],storeEvent);}catch{return new Response('Retry',{status:503});}
  if(p==='/health')return json({ok:true,stage:env.STAGE||'development'});
  if(p.startsWith('/site/')){
   // Chat do site institucional (29/12/2026): sem login, só das origens em SITE_ORIGINS (ver site.js).
   if(!siteOrigin(env,origin))return json({error:'Origem não autorizada'},403);
   if(req.method==='OPTIONS')return json({},200,origin);
   try{await ensureInbox(env.DB);const {status,value}=await siteApi(req,env,p,numerarAbertos);return json(value,status,origin);}catch{return json({error:'Falha ao processar. Tente de novo.'},500,origin);}
  }
  if(!allowedOrigin(env,origin))return json({error:'Origem não autorizada'},403);
  if(req.method==='OPTIONS')return json({},200,origin);
  const u=await authorize(req,env);if(!u)return json({error:'Acesso não autorizado'},403,origin);
  const db=env.DB,respond=(v,s=200)=>json(v,s,origin);
  try{
    await ensureInbox(db);await ensureAi(db);
    if(p==='/api/ig-check'){if(req.method!=='GET'||u.role!=='admin'||env.STAGE!=='homologacao')return respond({error:'Diagnóstico restrito à administração'},403);return respond(await igCheck(env));}
    if(p==='/api/zapi-check'){if(req.method!=='GET'||u.role!=='admin'||env.STAGE!=='homologacao')return respond({error:'Diagnóstico restrito à administração'},403);return respond(await zapiCheck(env));}
    if(p==='/api/meta-check'){if(req.method!=='GET'||u.role!=='admin'||env.STAGE!=='homologacao')return respond({error:'Diagnóstico restrito à administração'},403);return respond(await metaCheck(env));}
    if(p.startsWith('/api/google/')){const {status,value}=await googleSettingsApi(req,env,u);return respond(value,status);}
    if(p.startsWith('/api/ops/')){const {status,value}=await operationsApi(req,env,u);return respond(value,status);}
    if(p.startsWith('/api/sac/')){const {status,value}=await sacApi(req,env,u);return respond(value,status);}
    if(p==='/api/ai-lab'){const result=await handleSyntheticLab(req,env,u.role);const {status,...value}=result;return respond(value,status);}
    if(p==='/api/wa/simulate'){
      // "Testar atendimento": fictitious client message, administration only, homologation only. Never reaches Meta.
      if(req.method!=='POST'||env.STAGE!=='homologacao'||u.role!=='admin')return respond({error:'Simulador restrito à administração em homologação'},403);
      const raw=await req.text();if(raw.length>6000)return respond({error:'Corpo grande demais'},413);let b;try{b=JSON.parse(raw);}catch{return respond({error:'JSON inválido'},400);}
      if(!b||typeof b!=='object'||Array.isArray(b))return respond({error:'JSON inválido'},400);
      const name=text(b.name,80)||'Cliente simulado',digits=String(b.phone??'').replace(/\D/g,''),body=text(b.body,2000);
      if(!body)return respond({error:'Escreva a mensagem do cliente simulado.'},400);
      if(!/^\d{10,13}$/.test(digits))return respond({error:'WhatsApp simulado: DDD + número (10 a 13 dígitos).'},400);
      const simId='sim.'+uuid();
      await persistInbound(db,{id:simId,phone:'sim:'+digits,name:name.replace(/[<>\p{Cc}]/gu,''),kind:'text',body,mediaId:null,at:now()},SIMULATOR);
      let ia=null;try{const d=await scheduleAuto(env,simId);if(d)ia=Math.max(1,Math.round(d/60));}catch{}
      const conv=await stmt(db,'SELECT c.id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE ct.phone=? AND c.phone_number_id=?','sim:'+digits,SIMULATOR).first();
      await audit(db,u.uid,'simulated_inbound',conv.id);return respond({conversationId:conv.id,ia});
    }
    if(p==='/api/atendimentos'||p==='/api/atendimentos/chamado'||p==='/api/agora'){if(p==='/api/agora')await touchPresence(db,u);const {status,value}=await protocolosApi(req,env,u,p);return respond(value,status);}
    if(p==='/api/historico'||p.startsWith('/api/historico/')){const {status,value}=await historyApi(req,env,u,p);return respond(value,status);}
    if(p==='/api/wa/modelos'&&req.method==='GET'){const {status,value}=await modelosApi(env);return respond(value,status);}
    if(p==='/api/wa/ia'){const {status,value}=await aiApi(req,env,u);return respond(value,status);}
    if(p.startsWith('/api/wa/')){if(p==='/api/wa/meta')await touchTeam(db,u);const [{status,value}]=await Promise.all([inboxApi(req,env,u),...(p==='/api/wa/list'?[touchPresence(db,u),numerarAbertos(db)]:[])]);return respond(value,status);}
    if(p==='/api/me'&&req.method==='GET'){await touchTeam(db,u);return respond({uid:u.uid,role:u.role,name:u.name,stage:env.STAGE||'development',sending:env.STAGE==='homologacao'&&env.META_SEND_ENABLED==='true'&&!!env.META_ACCESS_TOKEN,ai:env.STAGE==='homologacao'&&env.AI_DRAFT_ENABLED==='true'});}
    if(p==='/api/departments'&&req.method==='GET')return respond({items:(await stmt(db,'SELECT id,name FROM wa_departments ORDER BY name').all()).results});
    if(p==='/api/inbox'&&req.method==='GET')return respond({items:(await stmt(db,'SELECT c.*,ct.name,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE '+scope(u)+' ORDER BY c.updated_at DESC LIMIT 100',...scopeArgs(u)).all()).results});
    const file=p.match(/^\/api\/conversations\/([\w-]+)\/anexo(?:\/([\w.-]+))?$/);
    if(file){
      const c=await conversation(db,u,file[1]);if(!c)return respond({error:'Conversa não encontrada'},404);
      if(req.method==='GET'&&file[2]&&(await loadMessage(db,c.id,file[2]))?.hidden_at)return respond({error:'Mensagem apagada'},404);
      if(req.method==='GET'&&file[2])return await serveMedia(env,c,file[2],origin);
      if(req.method!=='POST'||file[2])return respond({error:'Método não permitido'},405);
      // File bytes in the body; small metadata (name, caption, request id) in the X-Anexo header, never in the URL.
      let info;try{info=JSON.parse(decodeURIComponent(req.headers.get('X-Anexo')||''));}catch{return respond({error:'Dados do anexo inválidos'},400);}
      if(!info||typeof info!=='object'||Array.isArray(info))return respond({error:'Dados do anexo inválidos'},400);
      if(Number(req.headers.get('Content-Length'))>26*1048576)return respond({error:'Arquivo grande demais (máximo 25 MB).'},413);
      const bytes=await req.arrayBuffer();if(bytes.byteLength>26*1048576)return respond({error:'Arquivo grande demais (máximo 25 MB).'},413);
      await ensureMedia(db);
      if(c.phone_number_id===SITE)return respond({error:'No chat do site, por enquanto, só texto.'},409);
      if(c.phone_number_id===INSTAGRAM)return respond({error:SO_TEXTO_IG},409);
      const input={requestId:String(info.requestId||''),name:info.name,caption:info.caption,voice:info.voice===true,mime:req.headers.get('Content-Type'),bytes,prefix:await signaturePrefix(db,u)};
      const result=c.phone_number_id===SIMULATOR?await simulatedMedia(db,env,u,c,input):await sendMedia(db,env,u,c,input);
      const {status,...value}=result;return respond(value,status);
    }
    // foto do contato colocada pela equipe (a Meta não entrega a do WhatsApp)
    const ft=p.match(/^\/api\/conversations\/([\w-]+)\/foto$/);
    if(ft){
      const c=await conversation(db,u,ft[1]);if(!c)return respond({error:'Conversa não encontrada'},404);
      if(req.method==='GET'){const r=await getPhoto(db,c);return respond(r.value,r.status);}
      if(req.method!=='POST')return respond({error:'Método não permitido'},405);
      const raw=await req.text();if(raw.length>62000)return respond({error:'Foto grande demais'},413);let b;try{b=JSON.parse(raw);}catch{return respond({error:'JSON inválido'},400);}
      if(!b||typeof b!=='object'||!('foto' in b))return respond({error:'Foto inválida'},400);
      const r=await setPhoto(db,u,c,b.foto);return respond(r.value,r.status);
    }
    // ações numa mensagem: apagar da nossa tela, desfazer e encaminhar para outra conversa
    const am=p.match(/^\/api\/conversations\/([\w-]+)\/mensagem\/([\w.:=+-]{1,200})\/(apagar|desfazer|encaminhar)$/);
    if(am){
      if(req.method!=='POST')return respond({error:'Método não permitido'},405);
      const c=await conversation(db,u,am[1]);if(!c)return respond({error:'Conversa não encontrada'},404);
      if(am[3]!=='encaminhar'){const r=await hideMessage(db,u,c,am[2],am[3]==='apagar');return respond(r.value,r.status);}
      const raw=await req.text();if(raw.length>2000)return respond({error:'Corpo grande demais'},413);let b;try{b=JSON.parse(raw);}catch{return respond({error:'JSON inválido'},400);}
      const dest=b&&typeof b.para==='string'?await conversation(db,u,b.para):null;if(!dest)return respond({error:'Conversa de destino não encontrada'},404);
      const st=await replyState(db,env,u,dest);if(!st.canReply)return respond({error:st.reason},409);
      const prefix=await signaturePrefix(db,u),requestId=String(b.requestId||''),sim=dest.phone_number_id===SIMULATOR,site=dest.phone_number_id===SITE,ig=dest.phone_number_id===INSTAGRAM;
      const r=await forwardMessage(db,env,u,c,dest,am[2],{
        text:async body=>{if(ig)return sendInstagram(db,env,u,dest,{body,requestId},prefix);if(site){const s=await sendSite(db,u,dest,{body,requestId},prefix);return {...s.value,status:s.status};}if(sim){const s=await sendSimulated(db,env,u,dest,{body,requestId},prefix);return {...s.value,status:s.status};}return sendDirect(db,env,u,dest,{body,requestId,prefix});},
        media:input=>ig?{error:SO_TEXTO_IG,status:409}:site?{error:'No chat do site, por enquanto, só texto.',status:409}:(sim?simulatedMedia:sendMedia)(db,env,u,dest,{...input,requestId,prefix})
      });
      return respond(r.value,r.status);
    }
    const m=p.match(/^\/api\/conversations\/([\w-]+)(?:\/(messages|notes|assign|release|transfer|status|generate|sector|handover|modelo))?$/);
    if(!m)return respond({error:'Rota não encontrada'},404);
    const [,id,action]=m,c=await conversation(db,u,id);if(!c)return respond({error:'Conversa não encontrada'},404);
    if(req.method==='GET'&&!action){
      await ensureMedia(db);
      // "Ver mensagens anteriores" (30/12/2026): página anterior à mensagem mais antiga que a tela já mostra
      // (?antes=<data>_<id>), sem teto — o histórico do Atendimento tem conversas com mais de 20 mil mensagens.
      const antes=url.searchParams.get('antes');
      if(antes!==null){
        const a=/^(\d{1,15})_(.{1,200})$/s.exec(antes);if(!a)return respond({error:'Parâmetro "antes" inválido'},400);
        const page=Math.min(500,Math.max(50,parseInt(url.searchParams.get('limite'),10)||200)),t=Number(a[1]);
        const older=(await stmt(db,`SELECT m.*,w.mime AS media_mime,w.size AS media_size,w.filename AS media_name,(w.message_id IS NOT NULL) AS media_stored,
          z.hidden_at,z.hidden_by,z.forwarded,z.corrects
          FROM wa_messages m LEFT JOIN wa_media w ON w.message_id=m.id LEFT JOIN wa_msg_meta z ON z.message_id=m.id
          WHERE m.conversation_id=? AND (m.created_at<? OR (m.created_at=? AND m.id<?)) ORDER BY m.created_at DESC,m.id DESC LIMIT ?`,id,t,t,a[2],page+1).all()).results;
        const messages=older.slice(0,page).reverse().map(publicMessage);
        return respond({messages,more:older.length>page,people:await people(db,[...messages.map(x=>x.author_uid),...messages.map(x=>x.hidden?.by)])});
      }
      // 100 most recent; "Ver mensagens anteriores" asks for more (up to 1000), e.g. the old phone's history.
      const limit=Math.min(1000,Math.max(100,parseInt(url.searchParams.get('limite'),10)||100));
      // Consultas independentes saem juntas (31/12/2026): cada ida e volta ao banco custa mais do que a consulta em si.
      const lista=async(q,...a)=>(await stmt(db,q,...a).all()).results;
      const [rows,notes,suggestions,chamado,foto,assigned,reply]=await Promise.all([
        lista(`SELECT m.*,w.mime AS media_mime,w.size AS media_size,w.filename AS media_name,(w.message_id IS NOT NULL) AS media_stored,
        z.hidden_at,z.hidden_by,z.forwarded,z.corrects
        FROM wa_messages m LEFT JOIN wa_media w ON w.message_id=m.id LEFT JOIN wa_msg_meta z ON z.message_id=m.id WHERE m.conversation_id=? ORDER BY m.created_at DESC,m.id DESC LIMIT ?`,id,limit+1),
        lista('SELECT * FROM wa_notes WHERE conversation_id=? ORDER BY created_at DESC LIMIT 100',id),
        lista('SELECT * FROM wa_suggestions WHERE conversation_id=? ORDER BY created_at DESC LIMIT 25',id),
        chamadoDe(db,c),stmt(db,'SELECT updated_at FROM wa_contact_photo WHERE contact_id=?',c.contact_id).first(),
        c.assigned_uid?teamName(db,c.assigned_uid):null,replyState(db,env,u,c),markRead(db,u,id)]);
      const more=rows.length>limit,messages=rows.slice(0,limit).reverse().map(publicMessage);
      const simulated=c.phone_number_id===SIMULATOR;
      return respond({chamado,conversation:{...c,foto:foto?.updated_at||null,phone:shownPhone(c.phone_number_id,c.phone),simulated,site:c.phone_number_id===SITE,instagram:c.phone_number_id===INSTAGRAM,assigned_name:assigned},messages,notes,suggestions,
        people:await people(db,[...messages.map(x=>x.author_uid),...messages.map(x=>x.hidden?.by),...notes.map(x=>x.author_uid),c.assigned_uid]),
        reply,canSend:allowedTest(env,c),canGenerate:aiEnabled(env,c),more,limit});
    }
    if(req.method!=='POST')return respond({error:'Método não permitido'},405);
    const raw=await req.text();if(raw.length>20000)return respond({error:'Corpo grande demais'},413);let b;try{b=JSON.parse(raw);}catch{return respond({error:'JSON inválido'},400);}if(!b||typeof b!=='object'||Array.isArray(b))return respond({error:'JSON inválido'},400);
    if(c.phone_number_id===ATENDIMENTO&&!atendimentoId(env)&&['assign','handover','release','transfer','status','generate'].includes(action))return respond({error:'O número de Atendimento ainda não está ligado à API oficial: aqui fica só o histórico.'},409);
    if(action==='assign')return (r=>respond(r.value,r.status))(await pull(db,u,c));
    if(action==='sector')return (r=>respond(r.value,r.status))(await changeSector(db,u,c,b.department));
    if(action==='handover')return (r=>respond(r.value,r.status))(await handOver(db,u,c,b.uid));
    if(action==='notes'){const t=text(b.body);if(!t)return respond({error:'Nota inválida'},400);await stmt(db,'INSERT INTO wa_notes VALUES (?,?,?,?,?)',uuid(),id,u.uid,t,now()).run();await audit(db,u.uid,'note',id);return respond({ok:true});}
    if(action==='release'||action==='transfer'||action==='status'){
      // Encerrar/Reabrir also works on a conversation without an owner (Rito); release/transfer need the owner or management.
      if(c.assigned_uid!==u.uid&&!manager(u)&&!(action==='status'&&!c.assigned_uid))return respond({error:'Assuma o atendimento primeiro'},403);
      let sql,args;
      if(action==='release'){sql="UPDATE wa_conversations SET assigned_uid=NULL,ai_paused=1,status='waiting',updated_at=? WHERE id=? AND assigned_uid IS ?";args=[now(),id,c.assigned_uid];}
      if(action==='transfer'){const d=await stmt(db,'SELECT id FROM wa_departments WHERE id=?',String(b.department)).first();if(!d)return respond({error:'Departamento inválido'},400);
        sql="UPDATE wa_conversations SET department_id=?,assigned_uid=NULL,ai_paused=1,status='waiting',updated_at=? WHERE id=? AND assigned_uid IS ?";args=[d.id,now(),id,c.assigned_uid];}
      if(action==='status'){if(!['open','waiting','resolved'].includes(b.status))return respond({error:'Status inválido'},400);
        sql='UPDATE wa_conversations SET status=?,ai_paused=1,updated_at=? WHERE id=? AND assigned_uid IS ?';args=[b.status,now(),id,c.assigned_uid];}
      const result=await stmt(db,sql,...args).run();if(!result.meta.changes)return respond({error:'Atendimento mudou'},409);
      if(action==='release')await releaseNote(db,u,c);
      if(action==='transfer')await stmt(db,'INSERT INTO wa_notes VALUES (?,?,?,?,?)',uuid(),id,u.uid,'Transferida para o setor '+(await stmt(db,'SELECT name FROM wa_departments WHERE id=?',String(b.department)).first()).name+' e devolvida à fila.',now()).run();
      // atendimento encerrado: número de protocolo e entrada no Histórico (27/12/2026)
      const protocolo=action==='status'&&b.status==='resolved'&&c.status!=='resolved'?await closeProtocol(db,u,c):null;
      await audit(db,u.uid,action,id);return respond(protocolo?{ok:true,protocolo}:{ok:true});
    }
    if(action==='generate'){
      if(c.status==='resolved')return respond({error:'Reabra o atendimento antes de gerar'},409);
      if(c.assigned_uid!==u.uid&&u.role!=='admin')return respond({error:'Assuma o atendimento antes de gerar'},403);
      const g=await generateDraft(db,env,c);if(g.error)return respond({error:g.error},g.status);
      const sid=uuid();
      const result=await stmt(db,`INSERT INTO wa_suggestions(id,conversation_id,body,state,source_ids,created_by,context_id,created_at,kind)
        SELECT ?,c.id,?,'draft',?,?,?,?,'ai' FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
        WHERE c.id=? AND c.status<>'resolved' AND ct.client_id IS ? AND (?=1 OR c.assigned_uid=?) AND ?=(SELECT count(*) FROM wa_messages WHERE conversation_id=c.id AND direction='in') AND ? IS
        (SELECT id FROM wa_messages WHERE conversation_id=c.id AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1)`,
        sid,g.body,JSON.stringify(g.sourceIds),u.uid,g.contextId,now(),id,c.client_id,u.role==='admin'?1:0,u.uid,g.inboundCount,g.contextId).run();
      if(!result.meta.changes)return respond({error:'Contexto mudou; gere novamente'},409);
      await audit(db,u.uid,'ai_draft',sid);return respond({id:sid});
    }
    if(action==='modelo'){const {status,...value}=await enviarModelo(db,env,u,c,b);return respond(value,status);}
    // Direct reply by the operator; no second-person approval (26/12/2026).
    if(action==='messages'){
      const prefix=await signaturePrefix(db,u);
      if(b.corrige!==undefined){
        // correção: nova mensagem respondendo à original (a API da Meta não edita o que já foi enviado)
        const k=await correctable(db,u,c,b.corrige);if(k.error)return respond({error:k.error},k.status);
        const novo=text(b.body);if(!novo)return respond({error:'Mensagem inválida'},400);
        const body='Correção: '+novo;
        const r=c.phone_number_id===SIMULATOR?await sendSimulated(db,env,u,c,{body,requestId:b.requestId},prefix).then(s=>({...s.value,status:s.status})):c.phone_number_id===INSTAGRAM?await sendInstagram(db,env,u,c,{body,requestId:b.requestId},prefix):c.phone_number_id===SITE?await sendSite(db,u,c,{body,requestId:b.requestId},prefix).then(s=>({...s.value,status:s.status})):await sendDirect(db,env,u,c,{body,requestId:b.requestId,prefix,replyTo:k.m.provider_id});
        const {status,...value}=r;if(value.messageId)await markSent(db,value.messageId,{corrects:k.m.id});return respond(value,status);
      }
      if(c.phone_number_id===SIMULATOR){const r=await sendSimulated(db,env,u,c,b,prefix);return respond(r.value,r.status);}
      if(c.phone_number_id===INSTAGRAM){const {status,...value}=await sendInstagram(db,env,u,c,b,prefix);return respond(value,status);}
      if(c.phone_number_id===SITE){const r=await sendSite(db,u,c,b,prefix);return respond(r.value,r.status);}
      const result=await sendDirect(db,env,u,c,{body:b.body,requestId:b.requestId,prefix});const {status,...value}=result;return respond(value,status);
    }
    return respond({error:'Rota não encontrada'},404);
  }catch{return respond({error:'Falha ao processar solicitação'},500);}
 },
 async queue(batch,env){for(const msg of batch.messages){try{if(msg.body?.media)await storeInbound(env,String(msg.body.media));else if(msg.body?.ai)await runAuto(env,String(msg.body.ai));else await processEvent(env,msg.body.eventId);msg.ack();}catch{msg.retry();}}}
};
