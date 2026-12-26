// Diagnostics never send a message or return credentials, names or phone numbers.
export const TEST_META_ID='1462421340295416',TEST_WABA_ID='933560529784366',TEST_APP_ID='2431339657636941',TEST_BUSINESS_ID='2144156482903223';
export function metaTestConfigured(env){
 return env.STAGE==='homologacao'&&env.META_PHONE_NUMBER_ID===TEST_META_ID&&env.META_API_VERSION==='v27.0'&&/^\d{10,15}$/.test(env.TEST_RECIPIENTS||'');
}
const stmt=(db,q,...args)=>db.prepare(q).bind(...args);
export async function metaCheck(env,fetcher=fetch){
 const configured=metaTestConfigured(env),credential=!!env.META_ACCESS_TOKEN;
 const report={configured,credential,sending:configured&&credential&&env.META_SEND_ENABLED==='true',graph:'not_checked',subscription:'not_checked',inbound:0,latestInbound:null,windowOpen:false,outbound:0,delivered:0};
 if(!configured)return report;
 const data=await stmt(env.DB,`SELECT count(CASE WHEN m.direction='in' AND m.provider_id LIKE 'wamid.%' THEN 1 END) inbound,
 max(CASE WHEN m.direction='in' AND m.provider_id LIKE 'wamid.%' THEN m.created_at END) latest,
 count(CASE WHEN m.direction='out' AND m.provider_id LIKE 'wamid.%' THEN 1 END) outbound,
 count(CASE WHEN m.direction='out' AND m.status IN ('delivered','read') THEN 1 END) delivered
 FROM wa_messages m JOIN wa_conversations c ON c.id=m.conversation_id JOIN wa_contacts t ON t.id=c.contact_id
 WHERE c.phone_number_id=? AND t.phone=?`,TEST_META_ID,env.TEST_RECIPIENTS).first();
 report.inbound=data?.inbound||0;report.latestInbound=data?.latest||null;report.windowOpen=!!data?.latest&&data.latest<=Date.now()&&data.latest>Date.now()-86400000;report.outbound=data?.outbound||0;report.delivered=data?.delivered||0;
 if(!credential)return report;
 const get=async(path)=>{
  const r=await fetcher('https://graph.facebook.com/v27.0/'+path,{headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'});
  if(!r.ok)throw Error('HTTP '+r.status);return r.json();
 };
 try{
  const d=await get(TEST_META_ID+'?fields=health_status');
  const entities=d.health_status?.entities||[];
  const expected={PHONE_NUMBER:TEST_META_ID,WABA:TEST_WABA_ID,BUSINESS:TEST_BUSINESS_ID,APP:TEST_APP_ID};
  report.graph=d.id===TEST_META_ID&&d.health_status?.can_send_message==='AVAILABLE'&&Object.entries(expected).every(([type,id])=>entities.some(e=>e.entity_type===type&&e.id===id&&e.can_send_message==='AVAILABLE'))?'available':'blocked_or_unverified';
 }catch{report.graph='unavailable';}
 try{const d=await get(TEST_WABA_ID+'/subscribed_apps');report.subscription=d.data?.some(x=>x.whatsapp_business_api_data?.id===TEST_APP_ID)?'confirmed':'not_confirmed';}catch{report.subscription='unavailable';}
 return report;
}
