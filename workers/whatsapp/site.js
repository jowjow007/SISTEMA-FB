// Chat do site institucional (29/12/2026): o visitante conversa com a equipe pelo balão do site e a conversa
// entra no FB SAC como canal "Site" (phone_number_id 'site'). Nada aqui chama a Meta: a resposta da equipe
// fica guardada e o balão do site busca. O WhatsApp informado pelo visitante NÃO é confirmado.
// Rotas públicas (sem login), só para as origens de SITE_ORIGINS:
//   POST /site/iniciar   {nome, whatsapp, mensagens:[...], consentimento:true, empresa:''}  -> {token, desde}
//   POST /site/mensagem  {token, texto, id}                                               -> {ok, id, at}
//   POST /site/mensagens {token, desde}                                                   -> {mensagens, encerrada, agora}
// O token fica só no navegador do visitante; aqui guardamos o hash. Ele só vê o que entrou depois de começar a
// sessão (outra pessoa digitando o mesmo número não lê o que já foi conversado).
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), uuid=()=>crypto.randomUUID(), now=()=>Date.now();
export const SITE='site';
export const SITE_NAME='Chat do site';
const MAX_TEXT=2000, HOUR=3600000, DAY=24*HOUR;
// Limites contra abuso (o balão manda bem menos que isso numa conversa normal).
export const LIMITS={startsPerIpHour:5,startsPerDay:300,msgsPer10Min:20,msgsPerSession:200,sessionDays:30};
export const siteOrigin=(env,origin)=>!!origin&&String(env.SITE_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean).includes(origin);
export const isSite=c=>c?.phone_number_id===SITE;
// Telefone guardado como 'site:55DDDNUMERO' (contato separado do WhatsApp de verdade, que vem da Meta).
export const sitePhone=p=>String(p||'').replace(/^site:/,'');
let ready;
export async function ensureSite(db){
 if(ready===db)return;
 await db.batch([
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_site_sessions (token_hash TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, ip_hash TEXT, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, msgs INTEGER NOT NULL DEFAULT 0, consent_at INTEGER NOT NULL)'),
  stmt(db,'CREATE INDEX IF NOT EXISTS wa_site_sessions_ip ON wa_site_sessions(ip_hash,created_at)'),
  stmt(db,'CREATE INDEX IF NOT EXISTS wa_site_sessions_created ON wa_site_sessions(created_at)'),
  // nome que aparece nas notas automáticas do canal (não entra na lista de pessoas da equipe: essa vem de wa_access)
  stmt(db,'INSERT INTO wa_team(uid,name,custom,updated_at) VALUES (?,?,1,?) ON CONFLICT(uid) DO NOTHING',SITE,SITE_NAME,now())
 ]);
 ready=db;
}
const hex=buf=>Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('');
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const newToken=()=>{const b=new Uint8Array(32);crypto.getRandomValues(b);return btoa(String.fromCharCode(...b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');};
const clean=(v,max)=>typeof v==='string'?v.replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g,'').trim().slice(0,max):'';
const okBody=(v,max)=>{const t=clean(v,max+1);return t&&t.length<=max?t:null;};
const resp=(value,status=200)=>({status,value}), err=(message,status=400)=>resp({error:message},status);
const fmtData=t=>new Date(t).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const fone=d=>d.length===11?`(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`:`(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
// IP só como hash com chave secreta (SITE_SALT ou, sem ele, o segredo do app que o servidor já tem): serve para o limite, não identifica ninguém.
async function ipHash(req,env){return sha('fbsac-site|'+(env.SITE_SALT||env.META_APP_SECRET||'')+'|'+(req.headers.get('CF-Connecting-IP')||'sem-ip'));}
async function session(db,token){
 if(typeof token!=='string'||!/^[A-Za-z0-9_-]{40,64}$/.test(token))return null;
 const s=await stmt(db,'SELECT s.*,c.status,c.contact_id FROM wa_site_sessions s JOIN wa_conversations c ON c.id=s.conversation_id WHERE s.token_hash=?',await sha(token)).first();
 if(!s||s.created_at<now()-LIMITS.sessionDays*DAY)return null;
 return s;
}
// Mensagem do visitante: entra como mensagem do cliente e reabre a conversa, como uma mensagem de WhatsApp.
async function inbound(db,convId,providerId,body,at){
 const r=await stmt(db,"INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES (?,?,?,'in','text',?,?) ON CONFLICT(provider_id) DO NOTHING",uuid(),convId,providerId,body,at).run();
 if(r.meta.changes)await stmt(db,"UPDATE wa_conversations SET last_inbound=?,updated_at=max(updated_at,?),status='open' WHERE id=?",at,at,convId).run();
 return r.meta.changes>0;
}
async function parse(req){
 if(Number(req.headers.get('Content-Length'))>12000)return null;
 const raw=await req.text();if(raw.length>12000)return null;
 try{const v=JSON.parse(raw);return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch{return null;}
}
// Texto que o visitante vê: a assinatura "*Ana:*" do começo vira o nome de quem respondeu (sem assinatura, sem nome).
export function forVisitor(m){
 let body=String(m.body||''),autor=null;
 if(m.direction==='out'){const a=/^\*([^*\n]{1,60}):\*\n/.exec(body);if(a){autor=a[1];body=body.slice(a[0].length);}}
 return {id:m.id,de:m.direction==='in'?'voce':'escritorio',autor,texto:body,at:m.created_at};
}
export async function siteApi(req,env,p,afterInbound){
 const db=env.DB;
 if(req.method!=='POST')return err('Método não permitido',405);
 const b=await parse(req);if(!b)return err('Pedido inválido');
 await ensureSite(db);
 if(p==='/site/iniciar'){
  // Campo escondido do formulário: gente não preenche, robô costuma preencher.
  if(typeof b.empresa==='string'&&b.empresa.trim())return err('Não foi possível iniciar a conversa.',400);
  if(b.consentimento!==true)return err('Marque a caixa de consentimento para continuar.');
  const nome=clean(b.nome,81).replace(/\s+/g,' ').replace(/[<>*_~]/g,'');
  if(nome.length<2||nome.length>80)return err('Escreva seu nome.');
  let d=String(b.whatsapp??'').replace(/\D/g,'');if(d.length===13&&d.startsWith('55'))d=d.slice(2);
  if(!/^[1-9]\d(9\d{8}|[2-8]\d{7})$/.test(d))return err('Confira o WhatsApp com DDD.');
  const msgs=Array.isArray(b.mensagens)?b.mensagens.slice(0,3).map(v=>okBody(v,MAX_TEXT)).filter(Boolean):[];
  const t=now(),ip=await ipHash(req,env);
  const porIp=(await stmt(db,'SELECT count(*) AS n FROM wa_site_sessions WHERE ip_hash=? AND created_at>?',ip,t-HOUR).first()).n;
  const noDia=(await stmt(db,'SELECT count(*) AS n FROM wa_site_sessions WHERE created_at>?',t-DAY).first()).n;
  if(porIp>=LIMITS.startsPerIpHour||noDia>=LIMITS.startsPerDay)return err('Muitas conversas iniciadas agora. Tente de novo mais tarde ou ligue para o escritório.',429);
  const phone='site:55'+d,cid=uuid(),conv=uuid(),token=newToken();
  await stmt(db,'INSERT INTO wa_contacts(id,phone,name) VALUES (?,?,?) ON CONFLICT(phone) DO NOTHING',cid,phone,nome).run();
  const ct=await stmt(db,'SELECT id,name FROM wa_contacts WHERE phone=?',phone).first();
  await stmt(db,"INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) VALUES (?,?,?,NULL,?) ON CONFLICT(contact_id,phone_number_id) DO UPDATE SET updated_at=excluded.updated_at",conv,ct.id,SITE,t).run();
  const c=await stmt(db,'SELECT id FROM wa_conversations WHERE contact_id=? AND phone_number_id=?',ct.id,SITE).first();
  await stmt(db,'INSERT INTO wa_site_sessions(token_hash,conversation_id,ip_hash,created_at,last_seen,msgs,consent_at) VALUES (?,?,?,?,?,?,?)',await sha(token),c.id,ip,t,t,msgs.length,t).run();
  await stmt(db,'INSERT INTO wa_notes VALUES (?,?,?,?,?)',uuid(),c.id,SITE,
   'Conversa iniciada pelo chat do site em '+fmtData(t)+'. Nome informado: '+nome+(ct.name!==nome?' (o contato já existia como '+ct.name+')':'')+'. WhatsApp informado: '+fone(d)+' (não confirmado). '
   +'O visitante marcou o consentimento para o escritório usar nome e WhatsApp para responder. Ele vê as respostas enquanto estiver com o site aberto ou quando voltar ao site no mesmo aparelho.',t).run();
  const sid=(await sha(token)).slice(0,16);
  for(let i=0;i<msgs.length;i++)await inbound(db,c.id,'site.'+sid+'.ini'+i,msgs[i],t+i);
  if(!msgs.length)await stmt(db,"UPDATE wa_conversations SET status='open',updated_at=? WHERE id=?",t,c.id).run();
  await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),SITE,'site_start',c.id,t).run();
  if(afterInbound)try{await afterInbound(db);}catch{}
  return resp({token,desde:t});
 }
 const s=await session(db,b.token);
 if(!s)return err('Sessão do chat encerrada. Comece uma nova conversa.',401);
 if(p==='/site/mensagem'){
  const texto=okBody(b.texto,MAX_TEXT);if(!texto)return err('Mensagem vazia ou grande demais (até 2.000 caracteres).');
  const id=String(b.id||'');if(!/^[A-Za-z0-9-]{8,64}$/.test(id))return err('Identificador inválido');
  const t=now();
  if(s.msgs>=LIMITS.msgsPerSession)return err('Esta conversa chegou ao limite de mensagens pelo site. Ligue ou escreva para o escritório.',429);
  const recentes=(await stmt(db,"SELECT count(*) AS n FROM wa_messages WHERE conversation_id=? AND direction='in' AND provider_id LIKE ? AND created_at>?",s.conversation_id,'site.'+s.token_hash.slice(0,16)+'.%',t-600000).first()).n;
  if(recentes>=LIMITS.msgsPer10Min)return err('Muitas mensagens seguidas. Aguarde um pouco.',429);
  const novo=await inbound(db,s.conversation_id,'site.'+s.token_hash.slice(0,16)+'.'+id,texto,t);
  if(novo){
   await stmt(db,'UPDATE wa_site_sessions SET msgs=msgs+1,last_seen=? WHERE token_hash=?',t,s.token_hash).run();
   if(afterInbound)try{await afterInbound(db);}catch{}
  }
  return resp({ok:true,at:t});
 }
 if(p==='/site/mensagens'){
  const desde=Number.isSafeInteger(b.desde)&&b.desde>0?b.desde:0,t=now();
  const rows=(await stmt(db,`SELECT m.id,m.direction,m.kind,m.body,m.created_at,m.author_uid,m.status FROM wa_messages m
    LEFT JOIN wa_msg_meta z ON z.message_id=m.id
    WHERE m.conversation_id=? AND m.created_at>=? AND m.created_at>? AND z.hidden_at IS NULL AND m.kind='text'
    ORDER BY m.created_at,m.id LIMIT 200`,s.conversation_id,s.created_at,desde).all()).results;
  // O que a equipe mandou e o visitante agora recebeu passa a "Lida" na tela do FB SAC.
  const vistas=rows.filter(r=>r.direction==='out'&&r.status==='site').map(r=>r.id);
  if(vistas.length)await stmt(db,"UPDATE wa_messages SET status='read' WHERE status='site' AND id IN ("+vistas.map(()=>'?').join(',')+')',...vistas).run();
  await stmt(db,'UPDATE wa_site_sessions SET last_seen=? WHERE token_hash=?',t,s.token_hash).run();
  return resp({mensagens:rows.map(forVisitor),encerrada:s.status==='resolved',agora:t});
 }
 return err('Rota não encontrada',404);
}
// Resposta da equipe numa conversa do site: fica guardada (status 'site') até o balão do visitante buscar.
export async function sendSite(db,u,c,input,prefix){
 const body=typeof input?.body==='string'?input.body.trim():'',requestId=typeof input?.requestId==='string'?input.requestId:'';
 if(!body||(prefix+body).length>4096)return err('Mensagem inválida');
 if(!/^[A-Za-z0-9-]{8,64}$/.test(requestId))return err('Identificador de envio inválido');
 if(c.status==='resolved')return err('Reabra o atendimento antes de enviar',409);
 if(!c.assigned_uid)await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,status='open' WHERE id=? AND assigned_uid IS NULL",u.uid,c.id).run();
 const mid='out-'+requestId;
 const r=await stmt(db,"INSERT OR IGNORE INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status,author_uid) VALUES (?,?,'out','text',?,?,'site',?)",mid,c.id,prefix+body,now(),u.uid).run();
 if(!r.meta.changes)return err('Envio já registrado; confira a linha do tempo',409);
 await stmt(db,'UPDATE wa_conversations SET updated_at=? WHERE id=?',now(),c.id).run();
 await stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),u.uid,'site_reply',mid,now()).run();
 return resp({ok:true,state:'site',messageId:mid});
}
