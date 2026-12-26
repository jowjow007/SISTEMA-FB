import {validSignature,readMeta,sanitizedMeta} from './meta.js';
import {allowedTest,recordStatus,sendApproved} from './send.js';
import {aiEnabled,generateDraft} from './knowledge.js';
import {handleSyntheticLab} from './ai-lab.js';
import {authorize,canReview,scope,scopeArgs} from './auth.js';
import {sacApi} from './sac.js';
import {operationsApi} from './operations.js';
import {metaCheck} from './meta-check.js';
import {googleSettingsApi} from './google-settings.js';
const uuid=()=>crypto.randomUUID(), now=()=>Date.now();
const json=(value,status=200,origin='')=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Vary':'Origin','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}});
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
const text=(v,max=4096)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
async function audit(db,uid,action,id){await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),uid,action,id,now()).run();}
async function conversation(db,u,id){return stmt(db,'SELECT c.*,ct.name,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=? AND '+scope(u),id,...scopeArgs(u)).first();}
export async function persistInbound(db,m,phoneNumberId){
  const id=uuid(),conv=uuid(),at=m.at;
  // Provider message ID is unique; retries never create duplicate visible messages.
  await db.batch([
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
    return env.META_VERIFY_TOKEN&&q.get('hub.mode')==='subscribe'&&q.get('hub.verify_token')===env.META_VERIFY_TOKEN?new Response(q.get('hub.challenge')||''):new Response('Forbidden',{status:403});
  }
  if(req.method!=='POST')return new Response('Method',{status:405});
  if(!env.META_PHONE_NUMBER_ID)return new Response('Not configured',{status:503});
  if(Number(req.headers.get('Content-Length'))>3*1024*1024)return new Response('Too large',{status:413});
  const raw=await req.arrayBuffer();if(raw.byteLength>3*1024*1024)return new Response('Too large',{status:413});
  if(!await validSignature(env.META_APP_SECRET,raw,req.headers.get('X-Hub-Signature-256')))return new Response('Forbidden',{status:403});
  let payload;try{payload=JSON.parse(new TextDecoder().decode(raw));}catch{return new Response('Bad request',{status:400});}
  if(payload?.object!=='whatsapp_business_account')return new Response('Ignored');
  // Never retain events for other business numbers; test recipients are optionally restricted on inbound too.
  const allowed=new Set((env.TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(x=>/^\d{10,15}$/.test(x)));
  if(env.STAGE!=='homologacao'||!allowed.size)return new Response('Ignored');
  const sanitized=sanitizedMeta(payload,env.META_PHONE_NUMBER_ID,allowed);
  if(!sanitized.entry.length)return new Response('Ignored');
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
  // Recheck the current allowlist on queue retries and older stored events.
  const allowed=new Set((env.TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(x=>/^\d{10,15}$/.test(x)));
  if(env.STAGE!=='homologacao')throw Error('Wrong stage');
  const payload=sanitizedMeta(JSON.parse(e.payload),env.META_PHONE_NUMBER_ID,allowed);
  for(const m of readMeta(payload,env.META_PHONE_NUMBER_ID))if(env.STAGE==='homologacao'&&(env.TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).includes(m.phone))await persistInbound(env.DB,m,env.META_PHONE_NUMBER_ID);
  for(const entry of payload.entry||[])for(const change of entry.changes||[]){
    const v=change.value;if(v?.metadata?.phone_number_id!==env.META_PHONE_NUMBER_ID)continue;
    for(const s of v.statuses||[])if(['sent','delivered','read','failed'].includes(s.status)){
      await recordStatus(env.DB,s);
    }
  }
  await stmt(env.DB,'UPDATE wa_events SET processed_at=? WHERE id=?',now(),eventId).run();
}
export default {
 async fetch(req,env){
  const url=new URL(req.url),p=url.pathname,origin=req.headers.get('Origin')||'';
  if(p==='/webhook/meta')try{return await webhook(req,env,url);}catch{return new Response('Retry',{status:503});}
  if(p==='/health')return json({ok:true,stage:env.STAGE||'development'});
  if(!env.PORTAL_ORIGIN||origin!==env.PORTAL_ORIGIN)return json({error:'Origem não autorizada'},403);
  if(req.method==='OPTIONS')return json({},200,origin);
  const u=await authorize(req,env);if(!u)return json({error:'Acesso não autorizado'},403,origin);
  const db=env.DB,respond=(v,s=200)=>json(v,s,origin);
  try{
    if(p==='/api/meta-check'){if(req.method!=='GET'||u.role!=='admin'||env.STAGE!=='homologacao')return respond({error:'Diagnóstico restrito à administração'},403);return respond(await metaCheck(env));}
    if(p.startsWith('/api/google/')){const {status,value}=await googleSettingsApi(req,env,u);return respond(value,status);}
    if(p.startsWith('/api/ops/')){const {status,value}=await operationsApi(req,env,u);return respond(value,status);}
    if(p.startsWith('/api/sac/')){const {status,value}=await sacApi(req,env,u);return respond(value,status);}
    if(p==='/api/ai-lab'){const result=await handleSyntheticLab(req,env,u.role);const {status,...value}=result;return respond(value,status);}
    if(p==='/api/me'&&req.method==='GET')return respond({uid:u.uid,role:u.role,stage:env.STAGE||'development',sending:env.STAGE==='homologacao'&&env.META_SEND_ENABLED==='true'&&!!env.META_ACCESS_TOKEN,ai:env.STAGE==='homologacao'&&env.AI_DRAFT_ENABLED==='true'});
    if(p==='/api/departments'&&req.method==='GET')return respond({items:(await stmt(db,'SELECT id,name FROM wa_departments ORDER BY name').all()).results});
    if(p==='/api/inbox'&&req.method==='GET')return respond({items:(await stmt(db,'SELECT c.*,ct.name,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE '+scope(u)+' ORDER BY c.updated_at DESC LIMIT 100',...scopeArgs(u)).all()).results});
    const m=p.match(/^\/api\/conversations\/([\w-]+)(?:\/(messages|notes|assign|release|transfer|status|draft|generate|approve|reject))?$/);
    if(!m)return respond({error:'Rota não encontrada'},404);
    const [,id,action]=m,c=await conversation(db,u,id);if(!c)return respond({error:'Conversa não encontrada'},404);
    if(req.method==='GET'&&!action)return respond({conversation:c,messages:(await stmt(db,'SELECT * FROM wa_messages WHERE conversation_id=? ORDER BY created_at DESC LIMIT 100',id).all()).results.reverse(),notes:(await stmt(db,'SELECT * FROM wa_notes WHERE conversation_id=? ORDER BY created_at DESC LIMIT 100',id).all()).results,suggestions:(await stmt(db,'SELECT * FROM wa_suggestions WHERE conversation_id=? ORDER BY created_at DESC LIMIT 25',id).all()).results,canSend:allowedTest(env,c),canGenerate:aiEnabled(env,c)});
    if(req.method!=='POST')return respond({error:'Método não permitido'},405);
    const raw=await req.text();if(raw.length>20000)return respond({error:'Corpo grande demais'},413);let b;try{b=JSON.parse(raw);}catch{return respond({error:'JSON inválido'},400);}if(!b||typeof b!=='object'||Array.isArray(b))return respond({error:'JSON inválido'},400);
    if(action==='notes'){const t=text(b.body);if(!t)return respond({error:'Nota inválida'},400);await stmt(db,'INSERT INTO wa_notes VALUES (?,?,?,?,?)',uuid(),id,u.uid,t,now()).run();await audit(db,u.uid,'note',id);return respond({ok:true});}
    if(action==='assign'){const updated=await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,ai_paused=1,status=CASE WHEN status='waiting' THEN 'open' ELSE status END,updated_at=? WHERE id=? AND (assigned_uid IS NULL OR assigned_uid=? OR ?=1)",u.uid,now(),id,u.uid,['admin','supervisor'].includes(u.role)?1:0).run();if(!updated.meta.changes)return respond({error:'Já atribuído'},409);await audit(db,u.uid,'assign',id);return respond({ok:true});}
    if(action==='release'||action==='transfer'||action==='status'){
      if(c.assigned_uid!==u.uid&&!['admin','supervisor'].includes(u.role))return respond({error:'Assuma o atendimento primeiro'},403);
      let sql,args;
      if(action==='release'){sql="UPDATE wa_conversations SET assigned_uid=NULL,ai_paused=1,status='waiting',updated_at=? WHERE id=? AND assigned_uid IS ?";args=[now(),id,c.assigned_uid];}
      if(action==='transfer'){const d=await stmt(db,'SELECT id FROM wa_departments WHERE id=?',String(b.department)).first();if(!d)return respond({error:'Departamento inválido'},400);
        sql="UPDATE wa_conversations SET department_id=?,assigned_uid=NULL,ai_paused=1,status='waiting',updated_at=? WHERE id=? AND assigned_uid IS ?";args=[d.id,now(),id,c.assigned_uid];}
      if(action==='status'){if(!['open','waiting','resolved'].includes(b.status))return respond({error:'Status inválido'},400);
        sql='UPDATE wa_conversations SET status=?,ai_paused=1,updated_at=? WHERE id=? AND assigned_uid IS ?';args=[b.status,now(),id,c.assigned_uid];}
      const result=await stmt(db,sql,...args).run();if(!result.meta.changes)return respond({error:'Atendimento mudou'},409);
      await audit(db,u.uid,action,id);return respond({ok:true});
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
    if(action==='reject'){if(!canReview(u))return respond({error:'Revisor obrigatório'},403);
      const changed=await stmt(db,"UPDATE wa_suggestions SET state='rejected',approved_by=? WHERE id=? AND conversation_id=? AND state='draft' AND created_by<>?",u.uid,String(b.id),id,u.uid).run();
      if(!changed.meta.changes)return respond({error:'Revisão independente necessária'},409);await audit(db,u.uid,'reject',String(b.id));return respond({ok:true});}
    if(action==='draft'){
      if(c.assigned_uid!==u.uid&&u.role!=='admin')return respond({error:'Assuma o atendimento antes de redigir'},403);
      if(c.status==='resolved')return respond({error:'Reabra o atendimento antes de redigir'},409);
      const t=text(b.body);if(!t)return respond({error:'Rascunho inválido'},400);
      const sid=uuid(),at=now();
      // Snapshot context and assignment at insertion, not from a stale earlier read.
      const result=await db.batch([
        stmt(db,`INSERT INTO wa_suggestions(id,conversation_id,body,state,created_by,context_id,created_at)
          SELECT ?,c.id,?,'draft',?,(SELECT id FROM wa_messages WHERE conversation_id=c.id AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1),?
          FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
          WHERE c.id=? AND c.status<>'resolved' AND (?=1 OR c.assigned_uid=?) AND ct.client_id IS ? AND `+scope(u),
          sid,t,u.uid,at,id,u.role==='admin'?1:0,u.uid,c.client_id,...scopeArgs(u)),
        stmt(db,`INSERT INTO wa_audit SELECT ?,?,'draft',?,? WHERE EXISTS(SELECT 1 FROM wa_suggestions WHERE id=?)`,uuid(),u.uid,sid,at,sid)
      ]);
      if(!result[0].meta.changes)return respond({error:'Atendimento mudou; revise novamente'},409);
      return respond({id:sid});
    }
    if(action==='approve'){if(!canReview(u))return respond({error:'Revisor obrigatório'},403);const s=await stmt(db,"SELECT * FROM wa_suggestions WHERE id=? AND conversation_id=? AND state='draft'",String(b.id),id).first();if(!s||s.created_by===u.uid)return respond({error:'Revisão independente necessária'},409);const last=await stmt(db,"SELECT id FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1",id).first();if((last?.id||null)!==s.context_id){await stmt(db,"UPDATE wa_suggestions SET state='stale' WHERE id=?",s.id).run();return respond({error:'Nova mensagem; revise novamente'},409);}const changed=await stmt(db,"UPDATE wa_suggestions SET state='approved',approved_by=? WHERE id=? AND state='draft' AND context_id IS (SELECT id FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1)",u.uid,s.id,id).run();if(!changed.meta.changes)return respond({error:'Contexto ou revisão mudou'},409);await audit(db,u.uid,'approve',id);return respond({ok:true,sending:false});}
    if(action==='messages'){const sid=text(b.id,128);if(!sid)return respond({error:'ID de sugestão aprovada obrigatório'},400);const result=await sendApproved(db,env,u,c,sid);const {status,...value}=result;return respond(value,status);}
    return respond({error:'Rota não encontrada'},404);
  }catch{return respond({error:'Falha ao processar solicitação'},500);}
 },
 async queue(batch,env){for(const msg of batch.messages){try{await processEvent(env,msg.body.eventId);msg.ack();}catch{msg.retry();}}}
};
