const decode = s => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0))));
const bytes = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
let cachedKeys, until=0;
// Aba "FB SAC" do portal do escritório (27/12/2026): o Worker aceita dois logins.
// - Teste: projeto FIREBASE_PROJECT_ID, tela PORTAL_ORIGIN, acesso por wa_access gravado à mão.
// - Portal: projeto PORTAL_FIREBASE_PROJECT_ID, tela PORTAL_APP_ORIGIN; quem pode entrar é decidido pela
//   aba do portal (endereço tools/fb-sac/), liberada pelo admin em Editar abas. Cada login só vale na sua tela.
export const allowedOrigin=(env,origin)=>!!origin&&(origin===env.PORTAL_ORIGIN||origin===env.PORTAL_APP_ORIGIN);
const FS=project=>'https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/';
const TAB_URL=/(^|\/)tools\/fb-sac(\/|$)/;
let tabCache={project:'',ids:null,until:0};
// Ids das abas do portal que abrem o FB SAC (o id é gerado quando o admin cria a aba). Lido com o login da
// própria pessoa: o catálogo de abas é legível para quem está logado e só o admin grava.
async function portalTabIds(project,token){
  if(tabCache.ids&&tabCache.project===project&&tabCache.until>Date.now())return tabCache.ids;
  const r=await fetch(FS(project)+'tabs?pageSize=300',{headers:{Authorization:'Bearer '+token}});
  if(!r.ok)return null;
  const ids=((await r.json()).documents||[]).filter(d=>TAB_URL.test(String(d.fields?.url?.stringValue||''))).map(d=>String(d.name||'').split('/').pop()).filter(Boolean);
  tabCache={project,ids,until:Date.now()+60000};
  return ids;
}
const portalRole=role=>role==='admin'?'admin':role==='gestor'?'supervisor':'agent';
export async function authorize(request,env) {
  const token=request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || !env.FIREBASE_PROJECT_ID && !env.PORTAL_FIREBASE_PROJECT_ID) return null;
  try {
    const [h,p,s,...extra]=token.split('.'); if (!s || extra.length) return null;
    const header=decode(h), claim=decode(p), now=Math.floor(Date.now()/1000);
    const project=claim.aud, portal=!!env.PORTAL_FIREBASE_PROJECT_ID&&project===env.PORTAL_FIREBASE_PROJECT_ID&&project!==env.FIREBASE_PROJECT_ID;
    if(!portal&&(!env.FIREBASE_PROJECT_ID||project!==env.FIREBASE_PROJECT_ID))return null;
    const origin=request.headers.get('Origin')||'';
    if(!origin||origin!==(portal?env.PORTAL_APP_ORIGIN:env.PORTAL_ORIGIN))return null;
    if(header.alg!=='RS256'||!header.kid||claim.iss!=='https://securetoken.google.com/'+project||typeof claim.sub!=='string'||!claim.sub||claim.sub.length>128||!Number.isSafeInteger(claim.exp)||claim.exp<=now||!Number.isSafeInteger(claim.iat)||claim.iat>now+60||claim.iat>claim.exp)return null;
    if(!cachedKeys||until<Date.now()||!cachedKeys.keys.some(k=>k.kid===header.kid)){
      const r=await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');if(!r.ok)return null;cachedKeys=await r.json();until=Date.now()+300000;
    }
    const jwk=cachedKeys.keys.find(k=>k.kid===header.kid);if(!jwk)return null;
    const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
    if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,bytes(s),new TextEncoder().encode(h+'.'+p)))return null;
    // Cadastro, abas e acesso são conferidos em todo pedido, mas lidos ao mesmo tempo (31/12/2026): menos espera, mesma trava.
    const [r,abas,linha]=await Promise.all([
      fetch(FS(project)+'users/'+encodeURIComponent(claim.sub),{headers:{Authorization:'Bearer '+token}}),
      portal&&tabCache.ids&&tabCache.project===project&&tabCache.until>Date.now()?tabCache.ids:null,
      portal?env.DB.prepare('SELECT role,active FROM wa_access WHERE uid=?').bind(claim.sub).first():null]);
    if(!r.ok)return null;
    const f=(await r.json()).fields||{}, role=f.role?.stringValue;
    if(f.acesso?.stringValue!=='ativo'||!['admin','gestor','membro'].includes(role))return null;
    const tabs=(f.tabs?.arrayValue?.values||[]).map(v=>v.stringValue).filter(v=>typeof v==='string');
    let access;
    if(portal){
      if(role!=='admin'){const ids=abas||await portalTabIds(project,token);if(!ids||!tabs.some(t=>ids.includes(t)))return null;}
      // O papel no FB SAC acompanha o do portal; uma linha desligada à mão (active=0) continua barrando.
      const want=portalRole(role), row=linha;
      if(row&&row.active!==1)return null;
      if(!row||row.role!==want)await env.DB.prepare('INSERT INTO wa_access(uid,role,active) VALUES (?,?,1) ON CONFLICT(uid) DO UPDATE SET role=excluded.role WHERE active=1').bind(claim.sub,want).run();
      access={role:want};
    }else{
      if(role!=='admin'&&!tabs.includes('fb-whatsapp'))return null;
      access=await env.DB.prepare('SELECT role FROM wa_access WHERE uid=? AND active=1').bind(claim.sub).first();
      if(!access||access.role==='admin'&&role!=='admin')return null;
    }
    // Display name for the team (signature "*Nome:*", notes and the responsible list).
    const name=[f.nome?.stringValue,f.name?.stringValue,f.displayName?.stringValue,claim.name,typeof claim.email==='string'?claim.email.split('@')[0]:'']
      .find(v=>typeof v==='string'&&v.trim());
    return {uid:claim.sub,role:access.role,name:(name||'Equipe').trim().replace(/[\p{Cc}<>*_~]/gu,'').slice(0,80)||'Equipe'};
  } catch {return null;}
}
export const canReview = u => ['admin','reviewer','supervisor'].includes(u.role);
// Modelo do Rito (decisão do escritório, 26/12/2026): a equipe toda vê a fila e as
// conversas dos colegas. Conversa ligada a um cliente continua só para quem tem
// acesso a esse cliente; o "Testar atendimento" da administração ('simulador') não
// aparece para a equipe.
export const scope = u => u.role==='admin'?'1=1':"(coalesce(c.phone_number_id,'')<>'simulador' AND (ct.client_id IS NULL OR EXISTS (SELECT 1 FROM wa_client_access a WHERE a.uid=? AND a.client_id=ct.client_id)))";
export const scopeArgs = u => u.role==='admin'?[]:[u.uid];
