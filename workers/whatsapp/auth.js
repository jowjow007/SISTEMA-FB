const decode = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0))));
const bytes = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
let cachedKeys, until=0;
export async function authorize(request,env) {
  const token=request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || !env.FIREBASE_PROJECT_ID) return null;
  try {
    const [h,p,s,...extra]=token.split('.'); if (!s || extra.length) return null;
    const header=decode(h), claim=decode(p), now=Math.floor(Date.now()/1000);
    if(header.alg!=='RS256'||!header.kid||claim.aud!==env.FIREBASE_PROJECT_ID||claim.iss!=='https://securetoken.google.com/'+env.FIREBASE_PROJECT_ID||typeof claim.sub!=='string'||!claim.sub||claim.sub.length>128||!Number.isSafeInteger(claim.exp)||claim.exp<=now||!Number.isSafeInteger(claim.iat)||claim.iat>now+60||claim.iat>claim.exp)return null;
    if(!cachedKeys||until<Date.now()||!cachedKeys.keys.some(k=>k.kid===header.kid)){
      const r=await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');if(!r.ok)return null;cachedKeys=await r.json();until=Date.now()+300000;
    }
    const jwk=cachedKeys.keys.find(k=>k.kid===header.kid);if(!jwk)return null;
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(s),new TextEncoder().encode(h+'.'+p)))return null;
    const r=await fetch('https://firestore.googleapis.com/v1/projects/'+env.FIREBASE_PROJECT_ID+'/databases/(default)/documents/users/'+encodeURIComponent(claim.sub),{headers:{Authorization:'Bearer '+token}});
    if(!r.ok)return null;
    const f=(await r.json()).fields||{}, role=f.role?.stringValue;
    if(f.acesso?.stringValue!=='ativo'||!['admin','gestor','membro'].includes(role))return null;
    if(role!=='admin'&&!(f.tabs?.arrayValue?.values||[]).some(v=>v.stringValue==='fb-whatsapp'))return null;
    const access=await env.DB.prepare('SELECT role FROM wa_access WHERE uid=? AND active=1').bind(claim.sub).first();
    if(!access||access.role==='admin'&&role!=='admin')return null;
    // Display name for the team (signature "*Nome:*", notes and the responsible list).
    const name=[f.nome?.stringValue,f.name?.stringValue,f.displayName?.stringValue,claim.name,typeof claim.email==='string'?claim.email.split('@')[0]:'']
      .find(v=>typeof v==='string'&&v.trim());
    return {uid:claim.sub,role:access.role,name:(name||'Equipe').trim().replace(/[\p{Cc}<>*_~]/gu,'').slice(0,80)||'Equipe'};
  } catch {return null;}
}
export const canReview = u => ['admin','reviewer','supervisor'].includes(u.role);
export const scope = u => u.role==='admin'?'1=1':'((ct.client_id IS NULL AND c.assigned_uid=?) OR EXISTS (SELECT 1 FROM wa_client_access a WHERE a.uid=? AND a.client_id=ct.client_id))';
export const scopeArgs = u => u.role==='admin'?[]:[u.uid,u.uid];
