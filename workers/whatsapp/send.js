import {textPayload,withinWindow} from './meta.js';
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
// Atendimento aberto (decisão de 26/12/2026, número do financeiro na API oficial): recebe de qualquer
// pessoa e a equipe responde dentro da janela de 24 h da Meta. Sem OPEN_INBOX, vale a lista de teste.
export const openInbox=env=>env.STAGE==='homologacao'&&env.OPEN_INBOX==='true';
export const testRecipients=env=>new Set((env.TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(x=>/^\d{10,15}$/.test(x)));
// null = qualquer número válido (atendimento aberto); Set = somente a lista de teste.
export const inboundAllowed=env=>openInbox(env)?null:testRecipients(env);
export function allowedTest(env,c){
  return env.STAGE==='homologacao' && env.META_SEND_ENABLED==='true' &&
    /^\d+$/.test(env.META_PHONE_NUMBER_ID||'') && c.phone_number_id===env.META_PHONE_NUMBER_ID &&
    !!env.META_ACCESS_TOKEN && /^v\d+\.\d+$/.test(env.META_API_VERSION||'') &&
    (openInbox(env)?/^\d{10,15}$/.test(c.phone||''):testRecipients(env).has(c.phone));
}
export async function recordStatus(db,s){
  if(typeof s.id!=='string'||!s.id||!['sent','delivered','read','failed'].includes(s.status))return;
  const at=Number(s.timestamp)*1000||Date.now(), code=Number.isInteger(s.errors?.[0]?.code)?s.errors[0].code:null;
  // Delivery/read are monotonic evidence. Preserve a failure over a late "sent".
  await db.batch([
    stmt(db,`INSERT INTO wa_delivery_status VALUES (?,?,?,?)
       ON CONFLICT(provider_id) DO UPDATE SET status=excluded.status,error_code=excluded.error_code,updated_at=excluded.updated_at
       WHERE CASE excluded.status WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 ELSE 1 END
       >= CASE wa_delivery_status.status WHEN 'read' THEN 4 WHEN 'delivered' THEN 3 WHEN 'failed' THEN 2 ELSE 1 END
       AND (excluded.status<>wa_delivery_status.status OR excluded.updated_at>=wa_delivery_status.updated_at)`,s.id,s.status,code,at),
    stmt(db,`UPDATE wa_messages SET status=(SELECT status FROM wa_delivery_status WHERE provider_id=?),
       error_code=(SELECT error_code FROM wa_delivery_status WHERE provider_id=?) WHERE provider_id=? AND direction='out'`,s.id,s.id,s.id)
  ]);
}
// Direct reply by the operator: no second-person approval (decision of 26/12/2026).
// Kept safeguards: homologation allowlist, real inbound (wamid) inside the 24 h window,
// assignment (or admin), open conversation, and one outbox per request id (never resent automatically).
export async function sendDirect(db,env,u,c,input,fetcher=fetch){
  // prefix: team signature ("*Ana:*\n"), computed by the Worker; it is part of what the client receives.
  const prefix=typeof input?.prefix==='string'&&input.prefix.length<=100?input.prefix:'';
  const typed=typeof input?.body==='string'?input.body.trim():'';
  const body=typed?prefix+typed:'';
  const requestId=typeof input?.requestId==='string'?input.requestId:'';
  if(!body||body.length>4096)return {error:'Mensagem inválida',status:400};
  if(!/^[A-Za-z0-9-]{8,64}$/.test(requestId))return {error:'Identificador de envio inválido',status:400};
  if(!allowedTest(env,c))return {error:'Envio não habilitado para este contato',status:403};
  if(c.status==='resolved')return {error:'Reabra o atendimento antes de enviar',status:409};
  const latest=await stmt(db,"SELECT provider_id FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1",c.id).first();
  if(!latest?.provider_id?.startsWith('wamid.'))return {error:'Este contato ainda não escreveu pelo WhatsApp; a resposta só é possível depois da mensagem dele',status:409};
  if(!withinWindow(c.last_inbound))return {error:'Janela de 24 h fechada; modelos ainda não habilitados',status:409};
  // Whoever answers a conversation without an owner becomes its owner (Rito model).
  if(!c.assigned_uid){
    const took=await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,ai_paused=1,status='open',updated_at=? WHERE id=? AND assigned_uid IS NULL AND status<>'resolved'",u.uid,Date.now(),c.id).run();
    if(took.meta.changes){c={...c,assigned_uid:u.uid,status:'open'};await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',crypto.randomUUID(),u.uid,'assign_on_reply',c.id,Date.now()).run();}
    else c={...c,assigned_uid:(await stmt(db,'SELECT assigned_uid FROM wa_conversations WHERE id=?',c.id).first())?.assigned_uid??null};
  }
  if(u.role!=='admin'&&c.assigned_uid!==u.uid)return {error:'Esta conversa está com outra pessoa; puxe para você antes de responder',status:403};
  const at=Date.now(), mid='out-'+requestId;
  // Atomic reservation: conversation still open, assigned to this user (or admin), latest inbound real and inside the window.
  await db.batch([
    stmt(db,`INSERT OR IGNORE INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status,author_uid)
      SELECT ?,c.id,'out','text',?,?,'pending',? FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
      WHERE c.id=? AND c.phone_number_id=? AND ct.phone=?
      AND c.status<>'resolved' AND (?=1 OR c.assigned_uid=?) AND c.last_inbound<=? AND c.last_inbound>?
      AND (SELECT provider_id FROM wa_messages WHERE conversation_id=c.id AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1) LIKE 'wamid.%'`,
      mid,body,at,u.uid,c.id,c.phone_number_id,c.phone,u.role==='admin'?1:0,u.uid,at,at-86400000),
    stmt(db,`INSERT OR IGNORE INTO wa_outbox(id,conversation_id,message_id,state,created_at)
      SELECT ?,conversation_id,id,'pending',? FROM wa_messages WHERE id=? AND conversation_id=? AND author_uid=? AND status='pending'`,mid,at,mid,c.id,u.uid)
  ]);
  const claimed=await stmt(db,`UPDATE wa_outbox SET state='sending',attempt_count=1 WHERE id=? AND state='pending' AND conversation_id=?
    AND EXISTS(SELECT 1 FROM wa_conversations c WHERE c.id=wa_outbox.conversation_id AND c.status<>'resolved' AND (?=1 OR c.assigned_uid=?) AND c.last_inbound<=? AND c.last_inbound>?)`,
    mid,c.id,u.role==='admin'?1:0,u.uid,Date.now(),Date.now()-86400000).run();
  if(!claimed.meta.changes)return {error:'Envio já registrado ou atendimento alterado; confira a linha do tempo',status:409};
  const sent=await stmt(db,'SELECT body FROM wa_messages WHERE id=?',mid).first();
  let state='uncertain',providerId=null,code=null;
  try{
    const r=await fetcher('https://graph.facebook.com/'+env.META_API_VERSION+'/'+env.META_PHONE_NUMBER_ID+'/messages',{
      method:'POST',headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN,'Content-Type':'application/json'},
      body:JSON.stringify(textPayload(c.phone,sent.body)),signal:AbortSignal.timeout(15000),redirect:'error'
    });
    const data=await r.json();
    if(r.ok&&typeof data.messages?.[0]?.id==='string'&&data.messages[0].id){providerId=data.messages[0].id;state='sent';}
    else if(r.status>=400&&r.status<500&&Number.isInteger(data.error?.code)){state='failed';code=data.error.code;}
  }catch{/* timeout or unknown response: never automatically resend */}
  await db.batch([
    stmt(db,`UPDATE wa_messages SET provider_id=?,status=COALESCE((SELECT status FROM wa_delivery_status WHERE provider_id=?),?),
      error_code=COALESCE((SELECT error_code FROM wa_delivery_status WHERE provider_id=?),?) WHERE id=?`,
      providerId,providerId,state==='sent'?'accepted':state,providerId,code,mid),
    stmt(db,'UPDATE wa_outbox SET state=? WHERE id=?',state,mid),
    stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',crypto.randomUUID(),u.uid,'test_send_'+state,mid,Date.now())
  ]);
  return {ok:state==='sent',state,code,messageId:mid,status:state==='sent'?200:state==='failed'?422:503};
}
