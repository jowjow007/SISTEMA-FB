// Additional SAC features, isolated to homologation. No external calls, no real
// automated sending, and no changes to client authorization or existing tables.
import {scope,scopeArgs} from './auth.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a);
const uuid=()=>crypto.randomUUID(), now=()=>Date.now();
const labels=['Novo contato','Aguardando documentos','Reunião','Financeiro','Urgente'];
const priorities=['normal','alta','urgente'];
const defaults=[
 {id:'boas-vindas',title:'Boas-vindas',body:'Olá! Recebemos sua mensagem. Como podemos ajudar?'},
 {id:'documentos',title:'Solicitar documentos',body:'Para encaminharmos sua solicitação, informe brevemente o assunto e quais documentos possui. Nossa equipe indicará a forma segura de envio.'},
 {id:'reuniao',title:'Agendamento',body:'Por gentileza, indique duas opções de dia e horário para que nossa equipe possa verificar a disponibilidade.'},
 {id:'retorno',title:'Encaminhar ao advogado',body:'Sua solicitação será encaminhada ao advogado responsável para análise. A equipe retornará após a conferência.'}
];
const str=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n?v.trim():null;
const idOk=v=>typeof v==='string'&&/^[\w-]{1,128}$/.test(v);
const manager=u=>['admin','supervisor'].includes(u.role);
const response=(value,status=200)=>({status,value});
const error=(message,status=400)=>response({error:message},status);
let initialized;
export async function ensureSac(db){
 // Every statement is additive and idempotent. D1 binding is verified by the
 // existing deployment script against the dedicated homologation database.
 if(initialized===db)return;
 await db.batch([
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_sac_profile (conversation_id TEXT PRIMARY KEY REFERENCES wa_conversations(id), priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal','alta','urgente')), summary TEXT NOT NULL DEFAULT '', follow_up TEXT NOT NULL DEFAULT '', updated_by TEXT NOT NULL, updated_at INTEGER NOT NULL)"),
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_sac_tag (conversation_id TEXT NOT NULL REFERENCES wa_conversations(id), label TEXT NOT NULL, PRIMARY KEY(conversation_id,label))"),
  stmt(db,"CREATE TABLE IF NOT EXISTS wa_sac_quick (id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,created_by TEXT NOT NULL,created_at INTEGER NOT NULL)"),
  stmt(db,"CREATE INDEX IF NOT EXISTS wa_sac_tag_label ON wa_sac_tag(label,conversation_id)")
 ]);
 initialized=db;
}
export function triagePreview(message){
 const t=String(message||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const urgent=/\b(urgente|urgencia|prisao|agressao|audiencia|prazo|intimacao)\b/.test(t);
 const dept=urgent?'contencioso':/\b(condominio|condominial|sindico|assembleia)\b/.test(t)?'condominial':/\b(empresa|contrato|sociedade|cobranca)\b/.test(t)?'empresarial':'recepcao';
 return {department:dept,priority:urgent?'urgente':'normal',
  draft:urgent?'Recebemos sua mensagem. Vamos encaminhá-la para avaliação prioritária pelo advogado responsável. Não podemos confirmar prazos ou orientar sobre o caso sem análise.':'Olá! Recebemos sua solicitação. Nossa equipe vai conferir o assunto e encaminhar ao profissional responsável.',
  mode:'preview',sending:false};
}
async function visible(db,u,id){
 return stmt(db,'SELECT c.*,ct.name,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=? AND '+scope(u),id,...scopeArgs(u)).first();
}
const audit=(db,u,action,id)=>stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),u.uid,action,id,now());
async function parse(req){
 const raw=await req.text();if(raw.length>12000)return null;
 try{const v=JSON.parse(raw);return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch{return null;}
}
export async function sacApi(req,env,u){
 if(env.STAGE!=='homologacao')return error('Disponível somente em homologação',403);
 const db=env.DB,url=new URL(req.url),p=url.pathname;
 await ensureSac(db);
 if(p==='/api/sac/overview'&&req.method==='GET'){
  // The same visibility predicate as the inbox, before aggregations.
  const args=scopeArgs(u),where=scope(u);
  const totals=(await stmt(db,'SELECT c.status,count(*) AS n FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE '+where+' GROUP BY c.status',...args).all()).results;
  const sectors=(await stmt(db,"SELECT coalesce(d.name,'Sem departamento') AS name,c.status,count(*) AS n FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id LEFT JOIN wa_departments d ON c.department_id=d.id WHERE "+where+" GROUP BY d.name,c.status ORDER BY name",...args).all()).results;
  const priority=(await stmt(db,"SELECT coalesce(p.priority,'normal') AS priority,count(*) AS n FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id LEFT JOIN wa_sac_profile p ON p.conversation_id=c.id WHERE "+where+" GROUP BY p.priority",...args).all()).results;
  const review=await stmt(db,"SELECT count(*) AS n FROM wa_suggestions s JOIN wa_conversations c ON c.id=s.conversation_id JOIN wa_contacts ct ON ct.id=c.contact_id WHERE s.state='draft' AND "+where,...args).first();
  return response({totals,sectors,priority,pendingReview:review.n});
 }
 if(p==='/api/sac/catalog'&&req.method==='GET'){
  const custom=(await stmt(db,'SELECT id,title,body FROM wa_sac_quick ORDER BY title LIMIT 100').all()).results;
  return response({quick:[...defaults,...custom],labels,canManage:manager(u)});
 }
 if(p==='/api/sac/quick'&&req.method==='POST'){
  if(!manager(u))return error('Gerência obrigatória',403);
  const b=await parse(req);if(!b)return error('Dados inválidos');
  if(b.action==='delete'){
   if(!idOk(b.id))return error('ID inválido');
   const r=await stmt(db,'DELETE FROM wa_sac_quick WHERE id=?',b.id).run();
   if(!r.meta.changes)return error('Resposta não encontrada',404);
   await audit(db,u,'quick_delete',b.id).run();return response({ok:true});
  }
  const title=str(b.title,80),body=str(b.body,2000);if(!title||!body)return error('Título e texto obrigatórios');
  const id=uuid();await db.batch([stmt(db,'INSERT INTO wa_sac_quick VALUES (?,?,?,?,?)',id,title,body,u.uid,now()),audit(db,u,'quick_create',id)]);
  return response({id});
 }
 if(p==='/api/sac/search'&&req.method==='GET'){
  const term=(url.searchParams.get('q')||'').trim(),tag=(url.searchParams.get('tag')||'').trim();
  if(term.length>100||tag.length>40)return error('Filtro inválido');
  const rows=(await stmt(db,`SELECT c.id,c.status,c.department_id,c.assigned_uid,c.updated_at,ct.name,coalesce(p.priority,'normal') priority
   FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id LEFT JOIN wa_sac_profile p ON p.conversation_id=c.id
   WHERE `+scope(u)+` AND (?='' OR instr(lower(ct.name),lower(?))>0 OR EXISTS(SELECT 1 FROM wa_messages m WHERE m.conversation_id=c.id AND instr(lower(m.body),lower(?))>0))
   AND (?='' OR EXISTS(SELECT 1 FROM wa_sac_tag t WHERE t.conversation_id=c.id AND t.label=?))
   ORDER BY CASE coalesce(p.priority,'normal') WHEN 'urgente' THEN 0 WHEN 'alta' THEN 1 ELSE 2 END,c.updated_at DESC LIMIT 100`,...scopeArgs(u),term,term,term,tag,tag).all()).results;
  return response({items:rows});
 }
 const m=p.match(/^\/api\/sac\/conversations\/([\w-]+)(?:\/(profile|tag|triage))?$/);
 if(!m)return error('Rota não encontrada',404);
 const [,id,action]=m,c=await visible(db,u,id);if(!c)return error('Atendimento não encontrado',404);
 if(req.method==='GET'&&!action){
  const profile=await stmt(db,'SELECT priority,summary,follow_up FROM wa_sac_profile WHERE conversation_id=?',id).first();
  const tags=(await stmt(db,'SELECT label FROM wa_sac_tag WHERE conversation_id=? ORDER BY label',id).all()).results.map(x=>x.label);
  const activity=(await stmt(db,`SELECT action,created_at FROM wa_audit WHERE object_id=? OR object_id IN (SELECT id FROM wa_suggestions WHERE conversation_id=?) ORDER BY created_at DESC LIMIT 20`,id,id).all()).results;
  return response({profile:profile||{priority:'normal',summary:'',follow_up:''},tags,activity,canEdit:manager(u)||c.assigned_uid===u.uid});
 }
 if(req.method!=='POST')return error('Método não permitido',405);
 if(!manager(u)&&c.assigned_uid!==u.uid)return error('Assuma o atendimento primeiro',403);
 const b=await parse(req);if(!b)return error('Dados inválidos');
 if(action==='profile'){
  if(!priorities.includes(b.priority)||typeof b.summary!=='string'||b.summary.length>1000||typeof b.follow_up!=='string'||b.follow_up.length>80)return error('Ficha inválida');
  if(b.follow_up&&!/^\d{4}-\d{2}-\d{2}$/.test(b.follow_up))return error('Data de retorno inválida');
  await db.batch([stmt(db,`INSERT INTO wa_sac_profile VALUES (?,?,?,?,?,?) ON CONFLICT(conversation_id) DO UPDATE SET priority=excluded.priority,summary=excluded.summary,follow_up=excluded.follow_up,updated_by=excluded.updated_by,updated_at=excluded.updated_at`,id,b.priority,b.summary.trim(),b.follow_up,u.uid,now()),audit(db,u,'profile',id)]);
  return response({ok:true});
 }
 if(action==='tag'){
  const label=str(b.label,40);if(!label||/[<>\p{Cc}]/u.test(label)||typeof b.remove!=='boolean')return error('Etiqueta inválida');
  if(b.remove)await db.batch([stmt(db,'DELETE FROM wa_sac_tag WHERE conversation_id=? AND label=?',id,label),audit(db,u,'tag_remove',id)]);
  else await db.batch([stmt(db,'INSERT OR IGNORE INTO wa_sac_tag VALUES (?,?)',id,label),audit(db,u,'tag_add',id)]);
  return response({ok:true});
 }
 if(action==='triage'){
  // Preview only, no model provider, no mutation, no send.
  const latest=await stmt(db,"SELECT body FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1",id).first();
  return response(triagePreview(latest?.body||''));
 }
 return error('Rota não encontrada',404);
}
