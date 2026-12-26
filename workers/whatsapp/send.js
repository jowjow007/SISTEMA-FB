import {textPayload,withinWindow} from './meta.js';
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
export function allowedTest(env,c){
  return env.STAGE==='homologacao' && env.META_SEND_ENABLED==='true' &&
    /^\d+$/.test(env.META_PHONE_NUMBER_ID||'') && c.phone_number_id===env.META_PHONE_NUMBER_ID &&
    !!env.META_ACCESS_TOKEN && /^v\d+\.\d+$/.test(env.META_API_VERSION||'') &&
    (env.TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).filter(x=>/^\d{10,15}$/.test(x)).includes(c.phone);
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
export async function sendApproved(db,env,u,c,sid,fetcher=fetch){
  if(!allowedTest(env,c))return {error:'Envio não habilitado para este número de teste',status:403};
  if(c.status==='resolved')return {error:'Reabra o atendimento antes de enviar',status:409};
  const latest=await stmt(db,"SELECT provider_id FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1",c.id).first();
  if(!latest?.provider_id?.startsWith('wamid.'))return {error:'Recebimento real do número de teste ainda não confirmado',status:409};
  if(!withinWindow(c.last_inbound))return {error:'Janela de 24 h fechada; modelos ainda não habilitados',status:409};
  if(u.role!=='admin'&&c.assigned_uid!==u.uid)return {error:'Assuma o atendimento antes de enviar',status:403};
  const s=await stmt(db,"SELECT * FROM wa_suggestions WHERE id=? AND conversation_id=? AND state='approved' AND approved_by IS NOT NULL AND approved_by<>created_by",sid,c.id).first();
  if(!s)return {error:'Aprovação independente obrigatória',status:409};
  const at=Date.now(), mid='approved-'+sid;
  // Atomic reservation: only a current approved draft, assigned to this user or admin, may create one outbox.
  await db.batch([
    stmt(db,`INSERT OR IGNORE INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status,author_uid)
      SELECT ?,q.conversation_id,'out','text',q.body,?,'pending',? FROM wa_suggestions q
      JOIN wa_conversations c ON c.id=q.conversation_id JOIN wa_contacts ct ON ct.id=c.contact_id
      WHERE q.id=? AND c.id=? AND c.phone_number_id=? AND ct.phone=?
      AND q.state='approved' AND q.approved_by IS NOT NULL AND q.approved_by<>q.created_by
      AND c.status<>'resolved' AND (?=1 OR c.assigned_uid=?) AND c.last_inbound<=? AND c.last_inbound>?
      AND EXISTS(SELECT 1 FROM wa_messages m WHERE m.id=q.context_id AND m.direction='in' AND m.provider_id LIKE 'wamid.%')
      AND q.context_id IS (SELECT id FROM wa_messages WHERE conversation_id=c.id AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1)`,
      mid,at,u.uid,sid,c.id,c.phone_number_id,c.phone,u.role==='admin'?1:0,u.uid,at,at-86400000),
    stmt(db,`INSERT OR IGNORE INTO wa_outbox(id,conversation_id,message_id,state,created_at,suggestion_id)
      SELECT ?,conversation_id,id,'pending',?,? FROM wa_messages WHERE id=? AND status='pending'`,mid,at,sid,mid)
  ]);
  const claimed=await stmt(db,`UPDATE wa_outbox SET state='sending',attempt_count=1 WHERE id=? AND state='pending'
    AND EXISTS(SELECT 1 FROM wa_suggestions q JOIN wa_conversations c ON c.id=q.conversation_id
      WHERE q.id=? AND q.state='approved' AND c.status<>'resolved' AND (?=1 OR c.assigned_uid=?) AND c.last_inbound<=? AND c.last_inbound>?
      AND EXISTS(SELECT 1 FROM wa_messages m WHERE m.id=q.context_id AND m.direction='in' AND m.provider_id LIKE 'wamid.%')
      AND q.context_id IS (SELECT id FROM wa_messages WHERE conversation_id=c.id AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1))`,
    mid,sid,u.role==='admin'?1:0,u.uid,Date.now(),Date.now()-86400000).run();
  if(!claimed.meta.changes)return {error:'Envio já reservado ou contexto alterado; confira a linha do tempo',status:409};
  let state='uncertain',providerId=null,code=null;
  try{
    const r=await fetcher('https://graph.facebook.com/'+env.META_API_VERSION+'/'+env.META_PHONE_NUMBER_ID+'/messages',{
      method:'POST',headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN,'Content-Type':'application/json'},
      body:JSON.stringify(textPayload(c.phone,s.body)),signal:AbortSignal.timeout(15000),redirect:'error'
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
