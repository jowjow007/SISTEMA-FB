// Diagnostics never send a message or return credentials, names or phone numbers.
// Número do financeiro registrado na API oficial em 26/12/2026 (conta nova do WhatsApp Business).
export const PHONE_ID='1457957514075499',WABA_ID='1483206954002977',APP_ID='2431339657636941';
export function metaConfigured(env){
 return env.STAGE==='homologacao'&&env.META_PHONE_NUMBER_ID===PHONE_ID&&env.META_API_VERSION==='v27.0'&&(env.OPEN_INBOX==='true'||/^\d{10,15}$/.test(env.TEST_RECIPIENTS||''));
}
const stmt=(db,q,...args)=>db.prepare(q).bind(...args);
export async function metaCheck(env,fetcher=fetch){
 const configured=metaConfigured(env),open=env.OPEN_INBOX==='true',credential=!!env.META_ACCESS_TOKEN;
 const report={configured,credential,sending:configured&&credential&&env.META_SEND_ENABLED==='true',graph:'not_checked',subscription:'not_checked',inbound:0,latestInbound:null,windowOpen:false,outbound:0,delivered:0};
 if(!configured)return report;
 const data=await stmt(env.DB,`SELECT count(CASE WHEN m.direction='in' AND m.provider_id LIKE 'wamid.%' THEN 1 END) inbound,
 max(CASE WHEN m.direction='in' AND m.provider_id LIKE 'wamid.%' THEN m.created_at END) latest,
 count(CASE WHEN m.direction='out' AND m.provider_id LIKE 'wamid.%' THEN 1 END) outbound,
 count(CASE WHEN m.direction='out' AND m.status IN ('delivered','read') THEN 1 END) delivered
 FROM wa_messages m JOIN wa_conversations c ON c.id=m.conversation_id JOIN wa_contacts t ON t.id=c.contact_id
 WHERE c.phone_number_id=?`+(open?'':' AND t.phone=?'),...(open?[PHONE_ID]:[PHONE_ID,env.TEST_RECIPIENTS])).first();
 report.inbound=data?.inbound||0;report.latestInbound=data?.latest||null;report.windowOpen=!!data?.latest&&data.latest<=Date.now()&&data.latest>Date.now()-86400000;report.outbound=data?.outbound||0;report.delivered=data?.delivered||0;
 if(!credential)return report;
 const get=async(path)=>{
  const r=await fetcher('https://graph.facebook.com/v27.0/'+path,{headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!r.ok)throw Error('HTTP '+r.status);return r.json();
 };
 try{
  const d=await get(PHONE_ID+'?fields=health_status');
  const entities=d.health_status?.entities||[],ok=x=>x==='AVAILABLE'||x==='LIMITED';
  // LIMITED still sends (e.g. display name under review, unverified business limits); BLOCKED does not.
  const expected={PHONE_NUMBER:PHONE_ID,WABA:WABA_ID,APP:APP_ID};
  const matched=d.id===PHONE_ID&&ok(d.health_status?.can_send_message)&&Object.entries(expected).every(([type,id])=>entities.some(e=>e.entity_type===type&&e.id===id&&ok(e.can_send_message)))&&entities.some(e=>e.entity_type==='BUSINESS'&&ok(e.can_send_message));
  const limited=[d.health_status?.can_send_message,...entities.map(e=>e.can_send_message)].includes('LIMITED');
  report.graph=matched?(limited?'limited':'available'):'blocked_or_unverified';
 }catch{report.graph='unavailable';}
 try{const d=await get(WABA_ID+'/subscribed_apps');report.subscription=d.data?.some(x=>x.whatsapp_business_api_data?.id===APP_ID)?'confirmed':'not_confirmed';}catch{report.subscription='unavailable';}
 return report;
}
