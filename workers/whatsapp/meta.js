// Adapter independently adapted from Rito's wa-provedores.js (MIT; see NOTICE.md).
// No QR/WhatsApp Web integration, and no automatic sending in this initial branch.
export async function validSignature(secret, raw, header) {
  if (!secret || !/^sha256=[a-f0-9]{64}$/i.test(header || '')) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), {name:'HMAC',hash:'SHA-256'},false,['verify']);
  const sig = Uint8Array.from(header.slice(7).match(/../g), x => parseInt(x,16));
  return crypto.subtle.verify('HMAC', key, sig, raw);
}
export function readMeta(payload, expectedNumber) {
  const result=[];
  for (const entry of payload?.entry || []) for (const change of entry?.changes || []) {
    const v=change?.value;
    if (change.field !== 'messages' || !v || v.metadata?.phone_number_id !== expectedNumber) continue;
    const names=new Map((v.contacts||[]).map(c=>[c.wa_id,c.profile?.name]));
    for (const m of v.messages||[]) {
      if (!/^\d{10,15}$/.test(m.from||'') || !m.id || typeof m.id!=='string') continue;
      const type=m.type||'unknown', media=['image','video','audio','document','sticker'].includes(type)?m[type]:null;
      const body=type==='text'?m.text?.body:type==='interactive'?m.interactive?.button_reply?.title||m.interactive?.list_reply?.title:type==='button'?m.button?.text:media?.caption;
      result.push({id:m.id,phone:m.from,name:String(names.get(m.from)||m.from).slice(0,200),kind:type,body:String(body||'').slice(0,16000),mediaId:media?.id||null,at:Number(m.timestamp)*1000||Date.now()});
    }
  }
  return result;
}
export function textPayload(phone, body) {
  if (!/^\d{10,15}$/.test(phone) || !body.trim() || body.length>4096) throw new Error('Mensagem inválida');
  return {messaging_product:'whatsapp',recipient_type:'individual',to:phone,type:'text',text:{preview_url:false,body}};
}
export function withinWindow(lastInbound, now=Date.now()) {return Number.isFinite(lastInbound)&&lastInbound<=now&&now-lastInbound<86400000;}
