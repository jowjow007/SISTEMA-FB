// Adapter independently adapted from Rito's wa-provedores.js (MIT; see NOTICE.md).
// No QR/WhatsApp Web integration, and no automatic sending in this initial branch.
export async function validSignature(secret, raw, header) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(header || '')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'},false,['verify']);
  const sig = Uint8Array.from(header.slice(7).match(/../g), x => parseInt(x,16));
  return crypto.subtle.verify('HMAC', key, sig, raw);
}
const array=v=>Array.isArray(v)?v:[];
const bounded=(v,max)=>typeof v==='string'?v.slice(0,max):'';
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=512;
// allowed: Set com os números autorizados, ou null no atendimento aberto (qualquer número válido).
const permitted=(allowed,v)=>typeof v==='string'&&/^\d{10,15}$/.test(v)&&(!allowed||allowed.has(v));
const types=new Set(['text','interactive','button','image','video','audio','document','sticker','location','contacts','reaction','order','system','unsupported','unknown']);
export function sanitizedMeta(payload,expectedNumber,allowed){
  const changes=[];
  for(const entry of array(payload?.entry))for(const change of array(entry?.changes)){
    const v=change?.value;
    if(change?.field!=='messages'||v?.metadata?.phone_number_id!==expectedNumber)continue;
    const messages=[];
    for(const m of array(v.messages)){
      if(!permitted(allowed,m?.from)||!validId(m?.id))continue;
      const type=types.has(m.type)?m.type:'unknown';
      const timestamp=bounded(m.timestamp,20);
      const safe={id:m.id,from:m.from,type,timestamp};
      if(type==='text')safe.text={body:bounded(m.text?.body,16000)};
      if(type==='interactive')safe.interactive={button_reply:{title:bounded(m.interactive?.button_reply?.title,16000)},list_reply:{title:bounded(m.interactive?.list_reply?.title,16000)}};
      if(type==='button')safe.button={text:bounded(m.button?.text,16000)};
      if(['image','video','audio','document','sticker'].includes(type))safe[type]={id:validId(m[type]?.id)?m[type].id:null,caption:bounded(m[type]?.caption,16000),mime_type:bounded(m[type]?.mime_type,100),...(type==='document'?{filename:bounded(m[type]?.filename,200)}:{})};
      if(type==='unsupported'&&/^[a-z_]{1,40}$/i.test(m.unsupported?.type||''))safe.unsupported={type:m.unsupported.type};
      messages.push(safe);
    }
    const phones=new Set(messages.map(m=>m.from));
    const contacts=array(v.contacts).filter(c=>phones.has(c?.wa_id)).map(c=>({wa_id:c.wa_id,profile:{name:bounded(c.profile?.name,200)}}));
    const statuses=array(v.statuses).filter(s=>permitted(allowed,s?.recipient_id)&&validId(s?.id)&&['sent','delivered','read','failed'].includes(s.status))
      .map(s=>({id:s.id,recipient_id:s.recipient_id,status:s.status,timestamp:bounded(s.timestamp,20),errors:Number.isInteger(s.errors?.[0]?.code)?[{code:s.errors[0].code}]:[]}));
    if(messages.length||statuses.length)changes.push({field:'messages',value:{metadata:{phone_number_id:expectedNumber},contacts,messages,statuses}});
  }
  return {object:'whatsapp_business_account',entry:changes.length?[{changes}]:[]};
}
export function readMeta(payload, expectedNumber) {
  const result=[];
  for (const entry of array(payload?.entry)) for (const change of array(entry?.changes)) {
    const v=change?.value;
    if (change?.field !== 'messages' || !v || v.metadata?.phone_number_id !== expectedNumber) continue;
    const names=new Map(array(v.contacts).filter(Boolean).map(c=>[c.wa_id,c.profile?.name]));
    for (const m of array(v.messages)) {
      if (!/^\d{10,15}$/.test(m?.from||'') || !validId(m?.id)) continue;
      const type=types.has(m.type)?m.type:'unknown', media=['image','video','audio','document','sticker'].includes(type)?m[type]:null;
      const body=type==='text'?m.text?.body:type==='interactive'?m.interactive?.button_reply?.title||m.interactive?.list_reply?.title:type==='button'?m.button?.text:type==='unsupported'&&m.unsupported?.type?'Tipo informado pelo WhatsApp: '+m.unsupported.type:media?.caption;
      result.push({id:m.id,phone:m.from,name:String(names.get(m.from)||m.from).slice(0,200),kind:type,body:String(body||'').slice(0,16000),mediaId:media?.id||null,filename:type==='document'&&typeof media?.filename==='string'?media.filename.slice(0,200):null,at:Math.min(Number.isFinite(Number(m.timestamp))&&Number(m.timestamp)>0?Number(m.timestamp)*1000:Date.now(),Date.now())});
    }
  }
  return result;
}
// replyTo: ID (wamid) da mensagem que esta responde; aparece citada no celular do cliente.
export function textPayload(phone, body, replyTo) {
  if (!/^\d{10,15}$/.test(phone) || !body.trim() || body.length>4096) throw new Error('Mensagem inválida');
  return {messaging_product:'whatsapp',recipient_type:'individual',to:phone,...(typeof replyTo==='string'&&replyTo.startsWith('wamid.')?{context:{message_id:replyTo}}:{}),type:'text',text:{preview_url:false,body}};
}
export function withinWindow(lastInbound, now=Date.now()) {return Number.isFinite(lastInbound)&&lastInbound<=now&&now-lastInbound<86400000;}
