// Only synthetic operations and authorized attachment references. No messaging
// provider calls, access tokens, customer lists, or external integrations.
import {scope,scopeArgs,canReview} from './auth.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a),now=()=>Date.now(),uuid=()=>crypto.randomUUID();
const manager=u=>['admin','supervisor'].includes(u.role);
const valid=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max?v.trim():null;
const response=(value,status=200)=>({status,value});
const error=(message,status=400)=>response({error:message},status);
const audit=(db,u,action,id)=>stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),u.uid,action,id,now());
const departments=['recepcao','condominial','empresarial','contencioso'];
const segments={demo_condominio:['DEMO-C01','DEMO-C02'],demo_empresa:['DEMO-E01','DEMO-E02','DEMO-E03'],demo_geral:['DEMO-G01']};
const scenarios={
 novo:{title:'Novo contato — condomínio',department:'condominial',priority:'normal',turns:[
 ['Contato fictício','Olá, preciso tratar de uma ocorrência no condomínio.'],
 ['Assistente','Olá! Sou a assistente virtual de atendimento. Você já é cliente ou é seu primeiro contato?'],
 ['Contato fictício','É meu primeiro contato. Tenho fotos e uma descrição.'],
 ['Assistente','Obrigado. A equipe vai orientar o encaminhamento seguro dos registros. Não é necessário repetir essas informações. Pode indicar duas opções de horário para uma reunião inicial?'],
 ['Contato fictício','Terça ou quarta, pela manhã.'],
 ['Assistente','Vou encaminhar suas preferências à recepção para confirmação. Nenhum horário está reservado.']]
 },
 urgente:{title:'Urgência jurídica — encaminhamento imediato',department:'contencioso',priority:'urgente',turns:[
 ['Contato fictício','Recebi uma intimação urgente e tenho dúvida sobre o prazo.'],
 ['Assistente','Recebemos sua solicitação prioritária. Vou encaminhar ao advogado responsável para análise; não posso confirmar prazos nem orientar sobre o caso sem conferência.'],
 ['Sistema','Atendimento humano necessário. Assistente interrompido.']]
 },
 existente:{title:'Cliente já cadastrado — atendimento humano',department:'recepcao',priority:'normal',turns:[
 ['Contato fictício','Já sou cliente e gostaria de falar com meu advogado.'],
 ['Assistente','Claro. Vou encaminhar sua solicitação à equipe responsável. Nenhuma informação do processo será compartilhada automaticamente.'],
 ['Sistema','Assistente interrompido; equipe deve conferir o vínculo.']]
 },
 cobranca:{title:'Negociação — encaminhamento financeiro',department:'empresarial',priority:'normal',turns:[
 ['Contato fictício','Gostaria de negociar um valor.'],
 ['Assistente','Recebi seu pedido. A equipe responsável verificará a solicitação. Não posso confirmar descontos, valores ou acordos sem autorização.'],
 ['Sistema','Encaminhamento humano; nenhum acordo realizado.']]
 }
};
export function intakeScenario(id){
 if(!Object.hasOwn(scenarios,id))return null;
 const s=scenarios[id];return {title:s.title,department:s.department,priority:s.priority,turns:s.turns.map(([speaker,text])=>({speaker,text})),mode:'synthetic',sending:false};
}
let initialized;
async function ensure(db){
 if(initialized===db)return;
 await db.batch([
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_ops_template(id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,created_by TEXT NOT NULL,created_at INTEGER NOT NULL)"),
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_ops_campaign(id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,segment TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('draft','approved','rejected')),created_by TEXT NOT NULL,reviewed_by TEXT,created_at INTEGER NOT NULL)"),
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_ops_channel(id TEXT PRIMARY KEY,name TEXT NOT NULL,department TEXT NOT NULL,created_by TEXT NOT NULL,created_at INTEGER NOT NULL)"),
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_ops_media(message_id TEXT PRIMARY KEY REFERENCES wa_messages(id),state TEXT NOT NULL CHECK(state IN ('pending','reference_reviewed','needs_review')),reviewed_by TEXT NOT NULL,updated_at INTEGER NOT NULL)")
 ]);initialized=db;
}
async function parse(req){
 const raw=await req.text();if(raw.length>10000)return null;
 try{const b=JSON.parse(raw);return b&&typeof b==='object'&&!Array.isArray(b)?b:null;}catch{return null;}
}
const mediaKinds="'image','video','audio','document','sticker'";
export async function operationsApi(req,env,u){
 if(env.STAGE!=='homologacao')return error('Somente homologação',403);
 const db=env.DB,p=new URL(req.url).pathname;
 await ensure(db);
 if(p==='/api/ops/catalog'&&req.method==='GET'){
  const channels=(await stmt(db,'SELECT id,name,department FROM wa_ops_channel ORDER BY name LIMIT 30').all()).results;
  return response({canManage:manager(u),canReview:canReview(u),uid:u.uid,scenarios:Object.entries(scenarios).map(([id,s])=>({id,title:s.title})),segments:Object.keys(segments),
   channels:[{id:'meta-test',name:'WhatsApp do financeiro (API oficial)',department:'recepcao',mode:'test',configured:!!env.META_PHONE_NUMBER_ID},...channels.map(c=>({...c,mode:'synthetic',configured:false}))],
   integrations:{meta:env.OPEN_INBOX==='true'?'atendimento aberto (API oficial)':'webhook de teste',sending:env.STAGE==='homologacao'&&env.META_SEND_ENABLED==='true'&&!!env.META_ACCESS_TOKEN,aiConversation:false,geminiLab:env.GEMINI_SYNTHETIC_LAB_ENABLED==='true',drive:'OAuth disponível; requer autorização no menu Google',calendar:'OAuth disponível; requer autorização no menu Google',media:'referências apenas'}});
 }
 if(p==='/api/ops/assistant'&&req.method==='POST'){
  const b=await parse(req);if(!b||Object.keys(b).length!==1||typeof b.scenario!=='string')return error('Somente cenário fictício predefinido');
  const output=intakeScenario(b.scenario);return output?response(output):error('Cenário inválido');
 }
 if(p==='/api/ops/templates'&&req.method==='GET'){
  if(!manager(u)&&!canReview(u))return error('Acesso restrito',403);
  return response({items:(await stmt(db,'SELECT id,title,body,created_at FROM wa_ops_template ORDER BY created_at DESC LIMIT 50').all()).results});
 }
 if(p==='/api/ops/templates'&&req.method==='POST'){
  if(!manager(u))return error('Gerência obrigatória',403);
  const b=await parse(req),title=valid(b?.title,80),body=valid(b?.body,2000);
  if(!title||!body)return error('Preencha título e texto fictícios');
  const id=uuid();await db.batch([stmt(db,'INSERT INTO wa_ops_template VALUES (?,?,?,?,?)',id,title,body,u.uid,now()),audit(db,u,'template_create',id)]);
  return response({id});
 }
 if(p==='/api/ops/campaigns'&&req.method==='GET'){
  if(!manager(u)&&!canReview(u))return error('Acesso restrito',403);
  const items=(await stmt(db,'SELECT * FROM wa_ops_campaign ORDER BY created_at DESC LIMIT 50').all()).results;
  return response({items:items.map(x=>({...x,synthetic:true,recipientCount:segments[x.segment]?.length||0,sending:false}))});
 }
 if(p==='/api/ops/campaigns'&&req.method==='POST'){
  if(!manager(u))return error('Gerência obrigatória',403);
  const b=await parse(req),title=valid(b?.title,80),body=valid(b?.body,2000);
  if(!title||!body||typeof b.segment!=='string'||!Object.hasOwn(segments,b.segment)||Object.keys(b).some(k=>!['title','body','segment'].includes(k)))return error('Somente segmentos e texto fictícios');
  const id=uuid();await db.batch([stmt(db,"INSERT INTO wa_ops_campaign VALUES (?,?,?,?,'draft',?,NULL,?)",id,title,body,b.segment,u.uid,now()),audit(db,u,'campaign_create',id)]);
  return response({id,sending:false});
 }
 const campaign=p.match(/^\/api\/ops\/campaigns\/([\w-]+)\/(review|preview)$/);
 if(campaign&&req.method==='POST'){
  const [,id,action]=campaign;if(!manager(u)&&!canReview(u))return error('Acesso restrito',403);
  const b=await parse(req);if(!b)return error('Dados inválidos');
  const c=await stmt(db,'SELECT * FROM wa_ops_campaign WHERE id=?',id).first();if(!c)return error('Campanha não encontrada',404);
  if(action==='preview'){
   if(Object.keys(b).length)return error('Prévia sem destinatários externos');
   return response({synthetic:true,sending:false,rows:(segments[c.segment]||[]).map(label=>({label,body:c.body}))});
  }
  if(!canReview(u))return error('Revisão obrigatória',403);
  if(!['approved','rejected'].includes(b.state)||Object.keys(b).length!==1)return error('Decisão inválida');
  const changed=await stmt(db,"UPDATE wa_ops_campaign SET state=?,reviewed_by=? WHERE id=? AND state='draft' AND created_by<>?",b.state,u.uid,id,u.uid).run();
  if(!changed.meta.changes)return error('Revisão independente e pendente obrigatória',409);
  await audit(db,u,'campaign_'+b.state,id).run();return response({ok:true,sending:false});
 }
 if(p==='/api/ops/channels'&&req.method==='POST'){
  if(!manager(u))return error('Gerência obrigatória',403);
  const b=await parse(req),name=valid(b?.name,60);
  if(!name||!departments.includes(b?.department)||Object.keys(b).some(k=>!['name','department'].includes(k))||/\d{5,}/.test(name))return error('Canal fictício sem número real');
  const id=uuid();await db.batch([stmt(db,'INSERT INTO wa_ops_channel VALUES (?,?,?,?,?)',id,name,b.department,u.uid,now()),audit(db,u,'channel_create',id)]);
  return response({id,configured:false});
 }
 const media=p.match(/^\/api\/ops\/conversations\/([\w-]+)\/media$/);
 if(media){
  const id=media[1],c=await stmt(db,'SELECT c.* FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=? AND '+scope(u),id,...scopeArgs(u)).first();
  if(!c)return error('Atendimento não encontrado',404);
  if(req.method==='GET'){
   const items=(await stmt(db,`SELECT m.id,m.kind,m.body,m.created_at,coalesce(r.state,'pending') state FROM wa_messages m LEFT JOIN wa_ops_media r ON r.message_id=m.id WHERE m.conversation_id=? AND m.kind IN (`+mediaKinds+`) AND m.media_id IS NOT NULL ORDER BY m.created_at DESC LIMIT 100`,id).all()).results;
   return response({items,canReview:manager(u)||c.assigned_uid===u.uid,downloadEnabled:false});
  }
  if(req.method!=='POST')return error('Método inválido',405);
  if(!manager(u)&&c.assigned_uid!==u.uid)return error('Assuma o atendimento primeiro',403);
  const b=await parse(req);if(!b||!['pending','reference_reviewed','needs_review'].includes(b.state)||typeof b.id!=='string'||Object.keys(b).some(k=>!['id','state'].includes(k)))return error('Referência inválida');
  const found=await stmt(db,`SELECT id FROM wa_messages WHERE id=? AND conversation_id=? AND media_id IS NOT NULL AND kind IN (`+mediaKinds+')',b.id,id).first();
  if(!found)return error('Referência não encontrada',404);
  await db.batch([stmt(db,'INSERT INTO wa_ops_media VALUES (?,?,?,?) ON CONFLICT(message_id) DO UPDATE SET state=excluded.state,reviewed_by=excluded.reviewed_by,updated_at=excluded.updated_at',b.id,b.state,u.uid,now()),audit(db,u,'media_reference',id)]);
  return response({ok:true,downloadEnabled:false});
 }
 return error('Rota não encontrada',404);
}
