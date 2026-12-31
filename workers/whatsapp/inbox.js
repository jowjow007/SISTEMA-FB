// Atendimento no padrão do Rito (MIT; ver NOTICE.md): fila Fila/Meus/Abertas/Fim,
// puxar/soltar com nota automática, setores com cor, não lidas, "Sua vez",
// assinatura "*Nome:*", respostas rápidas com atalho e simulador de cliente.
// Tabelas novas são criadas aqui (CREATE TABLE IF NOT EXISTS), porque a
// implantação não aplica migrações D1. Nada aqui chama a Meta.
import {scope,scopeArgs} from './auth.js';
import {ensureSac} from './sac.js';
import {allowedTest} from './send.js';
import {atendimentoId} from './numeros.js';
import {withinWindow} from './meta.js';
import {ensureMedia} from './media.js';
import {ATENDIMENTO,conversasAtendimento,ensureHistory} from './history.js';
import {ensureActions} from './acoes.js';
import {SITE,sitePhone} from './site.js';
import {INSTAGRAM,igReplyState} from './instagram.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), uuid=()=>crypto.randomUUID(), now=()=>Date.now();
export const manager=u=>['admin','supervisor'].includes(u.role);
const response=(value,status=200)=>({status,value}), error=(message,status=400)=>response({error:message},status);
const str=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n?v.trim():null;
export const SECTOR_COLORS=['#17191e','#5d6068','#2f8a62','#b8323f','#8a6d3b','#4a5560'];
const DEFAULT_COLORS={recepcao:'#5d6068',condominial:'#2f8a62',empresarial:'#8a6d3b',contencioso:'#b8323f'};
export const SIMULATOR='simulador';
// Desde quando o cliente espera (vazio = já respondido): resposta que não saiu não conta, nem a da assistente virtual quando ela
// passou a conversa para a equipe; o histórico importado também não.
const DESDE=`(SELECT min(m.created_at) FROM wa_messages m WHERE m.conversation_id=c.id AND m.direction='in' AND coalesce(m.status,'')<>'historico' AND m.created_at>coalesce(
     (SELECT max(o.created_at) FROM wa_messages o WHERE o.conversation_id=c.id AND o.direction='out' AND coalesce(o.status,'')<>'failed'
      AND NOT (coalesce(o.author_uid,'')='ia' AND EXISTS(SELECT 1 FROM wa_ai_runs r WHERE r.conversation_id=c.id AND r.handoff=1))),0))`;
// Número que a tela mostra: sem o 'sim:' do simulador e sem o 'site:' do chat do site.
export const shownPhone=(numberId,phone)=>numberId===SIMULATOR?String(phone).replace(/^sim:/,''):numberId===SITE?sitePhone(phone):numberId===INSTAGRAM?'Instagram':phone;
// Resolved conversations older than this only show up through the search (keeps the list light).
export const RESOLVED_DAYS=45;
// Celular do Brasil com e sem o 9 da frente (28/12/2026): o WhatsApp pode identificar a mesma linha dos dois jeitos.
export function phoneAlt(p){
 let m=/^55(\d\d)9([6-9]\d{7})$/.exec(p||'');if(m)return '55'+m[1]+m[2];
 m=/^55(\d\d)([6-9]\d{7})$/.exec(p||'');if(m)return '55'+m[1]+'9'+m[2];
 return null;
}
const QUICK_DEFAULTS=[
 {shortcut:'recebi',category:'Atendimento',title:'Confirmar recebimento',body:'Olá, {nome}! Recebemos sua mensagem. A equipe do {escritorio} vai verificar e retorna em breve.'},
 {shortcut:'docs',category:'Documentos',title:'Pedir documentos',body:'Para encaminharmos sua solicitação, informe brevemente o assunto e quais documentos possui. Nossa equipe indicará a forma segura de envio.'},
 {shortcut:'reuniao',category:'Agenda',title:'Agendar reunião',body:'Por gentileza, indique duas opções de dia e horário para que nossa equipe possa verificar a disponibilidade.'},
 {shortcut:'advogado',category:'Atendimento',title:'Encaminhar ao advogado',body:'Sua solicitação será encaminhada ao advogado responsável para análise. A equipe retornará após a conferência.'}
];
let ready;
export async function ensureInbox(db){
 if(ready===db)return;
 await Promise.all([ensureSac(db),ensureMedia(db).then(()=>ensureHistory(db)),ensureActions(db)]);
 await db.batch([
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_team (uid TEXT PRIMARY KEY, name TEXT NOT NULL, custom INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL)'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_reads (uid TEXT NOT NULL, conversation_id TEXT NOT NULL, read_at INTEGER NOT NULL, PRIMARY KEY(uid,conversation_id))'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_dept_color (department_id TEXT PRIMARY KEY, color TEXT NOT NULL)'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_quick (id TEXT PRIMARY KEY, owner_uid TEXT, title TEXT NOT NULL, body TEXT NOT NULL, category TEXT, shortcut TEXT, uses INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)'),
  stmt(db,"CREATE UNIQUE INDEX IF NOT EXISTS wa_quick_shortcut ON wa_quick(coalesce(owner_uid,''),shortcut) WHERE shortcut IS NOT NULL")
 ]);
 if(!await stmt(db,"SELECT 1 FROM wa_settings WHERE key='quick_seeded'").first()){
  const t=now();
  // Primeira vez: as respostas que já existiam no FB SAC entram como do escritório.
  await db.batch([
   ...QUICK_DEFAULTS.map(q=>stmt(db,'INSERT OR IGNORE INTO wa_quick VALUES (?,NULL,?,?,?,?,0,?,?,?)','padrao-'+q.shortcut,q.title,q.body,q.category,q.shortcut,'sistema',t,t)),
   stmt(db,'INSERT OR IGNORE INTO wa_quick(id,owner_uid,title,body,category,shortcut,uses,created_by,created_at,updated_at) SELECT id,NULL,title,body,NULL,NULL,0,created_by,created_at,created_at FROM wa_sac_quick'),
   stmt(db,"INSERT OR IGNORE INTO wa_settings VALUES ('quick_seeded','1')")
  ]);
 }
 ready=db;
}
// Keeps the team name current (unless the person chose their own name in the screen).
export async function touchTeam(db,u){
 await stmt(db,'INSERT INTO wa_team(uid,name,custom,updated_at) VALUES (?,?,0,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name,updated_at=excluded.updated_at WHERE wa_team.custom=0 AND wa_team.name<>excluded.name',u.uid,u.name||'Equipe',now()).run();
}
export async function teamName(db,uid){
 if(!uid)return null;
 return (await stmt(db,'SELECT name FROM wa_team WHERE uid=?',uid).first())?.name||'outra pessoa';
}
export const firstName=n=>String(n||'').replace(/[*_~\p{Cc}]/gu,'').replace(/^((dr|dra|sr|sra)\.?\s+)+/i,'').trim().split(/\s+/)[0]||'Equipe';
export async function signing(db){
 const row=await stmt(db,"SELECT value FROM wa_settings WHERE key='sign'").first();
 return row?.value!=='0';
}
// "*Ana:*\n" antes do texto, como no Rito (só a mensagem que vai ao cliente).
export async function signaturePrefix(db,u){
 const [assina,me]=await Promise.all([signing(db),stmt(db,'SELECT name FROM wa_team WHERE uid=?',u.uid).first()]);
 if(!assina)return '';
 return '*'+firstName(me?.name||u.name)+':*\n';
}
export async function addNote(db,u,id,body){
 await stmt(db,'INSERT INTO wa_notes VALUES (?,?,?,?,?)',uuid(),id,u.uid,body.slice(0,4096),now()).run();
}
const audit=(db,u,action,id)=>stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),u.uid,action,id,now());
// Why the person cannot answer right now (empty = can answer). The server re-checks on send.
export async function replyState(db,env,u,c){
 const sim=c.phone_number_id===SIMULATOR;
 if(c.phone_number_id===ATENDIMENTO&&!atendimentoId(env))return {canReply:false,reason:'O número de Atendimento ainda não está ligado à API oficial: aqui fica só o histórico.'};
 if(c.status==='resolved')return {canReply:false,reason:'Reabra a conversa para responder.'};
 if(c.assigned_uid&&c.assigned_uid!==u.uid&&u.role!=='admin')return {canReply:false,reason:'Está com '+await teamName(db,c.assigned_uid)+'. Puxe para você para responder.',pull:true};
 if(sim)return env.STAGE==='homologacao'&&u.role==='admin'?{canReply:true,reason:'',simulated:true}:{canReply:false,reason:'Conversa de teste do simulador.'};
 // Chat do site: sem janela de 24 h (não passa pela Meta); o visitante vê a resposta no balão do site.
 if(c.phone_number_id===SITE)return {canReply:true,reason:'',site:true};
 if(c.phone_number_id===INSTAGRAM)return igReplyState(env,c);
 if(!allowedTest(env,c))return {canReply:false,reason:'Envio não habilitado para este contato.'};
 const lastIn=await stmt(db,"SELECT provider_id FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1",c.id).first();
 if(!lastIn?.provider_id?.startsWith('wamid.'))return {canReply:false,reason:'Este contato ainda não escreveu por aqui: a primeira mensagem só sai com um modelo aprovado.',modelo:true};
 if(!withinWindow(c.last_inbound))return {canReply:false,reason:'Passaram 24 h da última mensagem do cliente: o WhatsApp só deixa responder com modelo aprovado.',modelo:true};
 return {canReply:true,reason:''};
}
export async function markRead(db,u,id){
 await stmt(db,"INSERT INTO wa_reads(uid,conversation_id,read_at) VALUES (?,?,?) ON CONFLICT(uid,conversation_id) DO UPDATE SET read_at=max(wa_reads.read_at,excluded.read_at)",u.uid,id,now()).run();
}
export async function people(db,uids){
 const list=[...new Set(uids.filter(Boolean))].slice(0,200);if(!list.length)return {};
 const rows=(await stmt(db,'SELECT uid,name FROM wa_team WHERE uid IN ('+list.map(()=>'?').join(',')+')',...list).all()).results;
 return Object.fromEntries(rows.map(r=>[r.uid,r.name]));
}
// Pull ("Puxar para mim"): anyone who can see the conversation; a late click never overwrites someone else.
export async function pull(db,u,c){
 if(c.assigned_uid===u.uid)return error('A conversa já está com você.',409);
 const r=await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,ai_paused=1,status='open',updated_at=? WHERE id=? AND assigned_uid IS ?",u.uid,now(),c.id,c.assigned_uid).run();
 if(!r.meta.changes)return error('Outra pessoa acabou de mexer nesta conversa. Atualize e tente de novo.',409);
 const me=(await stmt(db,'SELECT name FROM wa_team WHERE uid=?',u.uid).first())?.name||u.name;
 await addNote(db,u,c.id,c.assigned_uid?me+' puxou a conversa (estava com '+await teamName(db,c.assigned_uid)+').':me+' puxou a conversa.');
 await audit(db,u,'assign',c.id).run();
 return response({ok:true});
}
export async function releaseNote(db,u,c){
 const me=(await stmt(db,'SELECT name FROM wa_team WHERE uid=?',u.uid).first())?.name||u.name;
 await addNote(db,u,c.id,me+' soltou a conversa'+(c.assigned_uid&&c.assigned_uid!==u.uid?' (estava com '+await teamName(db,c.assigned_uid)+')':'')+'.');
}
// Sector only (the header select), without taking the conversation from anyone.
export async function changeSector(db,u,c,department){
 if(c.assigned_uid&&c.assigned_uid!==u.uid&&!manager(u))return error('Está com outra pessoa; puxe para você antes de mudar o setor.',403);
 const d=department===''||department===null?null:await stmt(db,'SELECT id,name FROM wa_departments WHERE id=?',String(department)).first();
 if(department!==''&&department!==null&&!d)return error('Setor inválido');
 if((c.department_id||null)===(d?.id||null))return response({ok:true});
 const r=await stmt(db,'UPDATE wa_conversations SET department_id=?,updated_at=? WHERE id=? AND department_id IS ? AND assigned_uid IS ?',d?.id||null,now(),c.id,c.department_id||null,c.assigned_uid).run();
 if(!r.meta.changes)return error('Outra pessoa acabou de mexer nesta conversa. Atualize e tente de novo.',409);
 const me=(await stmt(db,'SELECT name FROM wa_team WHERE uid=?',u.uid).first())?.name||u.name;
 await addNote(db,u,c.id,d?me+' mudou o setor para '+d.name+'.':me+' tirou o setor da conversa.');
 await audit(db,u,'sector',c.id).run();
 return response({ok:true});
}
// Hand over to another person: management only (Rito: só o gestor passa a conversa).
export async function handOver(db,u,c,target){
 if(!manager(u))return error('Só a gestão passa a conversa para outra pessoa.',403);
 const uid=target===''||target===null?null:typeof target==='string'&&/^[\w-]{1,128}$/.test(target)?target:undefined;
 if(uid===undefined)return error('Responsável inválido');
 if(uid){
  const a=await stmt(db,'SELECT role FROM wa_access WHERE uid=? AND active=1',uid).first();
  if(!a)return error('Pessoa sem acesso ao atendimento');
  if(a.role!=='admin'&&c.client_id&&!await stmt(db,'SELECT 1 FROM wa_client_access WHERE uid=? AND client_id=?',uid,c.client_id).first())return error('Essa pessoa não tem acesso a este cliente',403);
 }
 if((c.assigned_uid||null)===uid)return response({ok:true});
 const r=await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,ai_paused=1,status=CASE WHEN ? IS NULL THEN status ELSE 'open' END,updated_at=? WHERE id=? AND assigned_uid IS ?",uid,uid,now(),c.id,c.assigned_uid).run();
 if(!r.meta.changes)return error('Outra pessoa acabou de mexer nesta conversa. Atualize e tente de novo.',409);
 const me=(await stmt(db,'SELECT name FROM wa_team WHERE uid=?',u.uid).first())?.name||u.name;
 await addNote(db,u,c.id,uid?me+' passou a conversa para '+await teamName(db,uid)+'.':me+' deixou a conversa sem responsável.');
 await audit(db,u,'handover',c.id).run();
 return response({ok:true});
}
// Reply in a simulator conversation: recorded on screen, never sent to Meta.
export async function sendSimulated(db,env,u,c,input,prefix){
 if(env.STAGE!=='homologacao'||u.role!=='admin'||c.phone_number_id!==SIMULATOR)return error('Simulador restrito à administração em homologação',403);
 const body=typeof input?.body==='string'?input.body.trim():'',requestId=typeof input?.requestId==='string'?input.requestId:'';
 if(!body||(prefix+body).length>4096)return error('Mensagem inválida');
 if(!/^[A-Za-z0-9-]{8,64}$/.test(requestId))return error('Identificador de envio inválido');
 if(c.status==='resolved')return error('Reabra o atendimento antes de enviar',409);
 if(!c.assigned_uid)await stmt(db,"UPDATE wa_conversations SET assigned_uid=?,status='open' WHERE id=? AND assigned_uid IS NULL",u.uid,c.id).run();
 const r=await stmt(db,"INSERT OR IGNORE INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status,author_uid) VALUES (?,?,'out','text',?,?,'simulated',?)",'out-'+requestId,c.id,prefix+body,now(),u.uid).run();
 if(!r.meta.changes)return error('Envio já registrado; confira a linha do tempo',409);
 await stmt(db,'UPDATE wa_conversations SET updated_at=? WHERE id=?',now(),c.id).run();
 await audit(db,u,'simulated_reply','out-'+requestId).run();
 return response({ok:true,state:'simulated',messageId:'out-'+requestId});
}
async function parse(req){
 const raw=await req.text();if(raw.length>12000)return null;
 try{const v=JSON.parse(raw);return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch{return null;}
}
const slug=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40);
function quickFields(b){
 const title=str(b.title,80),body=str(b.body,4000),category=b.category==null||b.category===''?null:str(b.category,40);
 const shortcut=b.shortcut==null||b.shortcut===''?null:String(b.shortcut).trim().toLowerCase().replace(/^\//,'');
 if(!title||!body)return {error:'Título e texto são obrigatórios.'};
 if(b.category&&!category)return {error:'Categoria: até 40 caracteres.'};
 if(shortcut!==null&&!/^[a-z0-9_-]{1,30}$/.test(shortcut))return {error:'Atalho: até 30 letras minúsculas, números, - ou _ (sem espaço nem acento).'};
 return {title,body,category,shortcut};
}
export async function inboxApi(req,env,u){
 const db=env.DB,url=new URL(req.url),p=url.pathname;
 if(p==='/api/wa/meta'&&req.method==='GET'){
  const departments=(await stmt(db,'SELECT d.id,d.name,dc.color FROM wa_departments d LEFT JOIN wa_dept_color dc ON dc.department_id=d.id ORDER BY d.name').all()).results
   .map((d,i)=>({id:d.id,name:d.name,color:d.color||DEFAULT_COLORS[d.id]||SECTOR_COLORS[i%SECTOR_COLORS.length]}));
  const team=(await stmt(db,'SELECT a.uid,a.role,coalesce(t.name,a.uid) AS name FROM wa_access a LEFT JOIN wa_team t ON t.uid=a.uid WHERE a.active=1 ORDER BY lower(coalesce(t.name,a.uid))').all()).results
   .map(x=>({uid:x.uid,name:x.name===x.uid?'Pessoa sem nome ('+x.uid.slice(0,6)+')':x.name,role:x.role}));
  const me=await stmt(db,'SELECT name FROM wa_team WHERE uid=?',u.uid).first();
  const sending=env.STAGE==='homologacao'&&env.META_SEND_ENABLED==='true'&&!!env.META_ACCESS_TOKEN;
  return response({me:{uid:u.uid,role:u.role,name:me?.name||u.name,manager:manager(u)},departments,team,sign:await signing(db),colors:SECTOR_COLORS,
   simulator:env.STAGE==='homologacao'&&u.role==='admin',
   numbers:[{id:'principal',name:'Principal',provider:'API oficial da Meta',connected:!!env.META_PHONE_NUMBER_ID,sending},
    {id:ATENDIMENTO,name:'Atendimento',provider:atendimentoId(env)?'API oficial da Meta':'Será ligado à API oficial depois',connected:!!atendimentoId(env),sending:sending&&!!atendimentoId(env),historico:await conversasAtendimento(db)}]});
 }
 // Contagem leve para o numerozinho da aba FB SAC na lateral do portal: conversas em aberto (dentro do que a
 // pessoa vê) com mensagem do cliente ainda não lida por ela. Não marca presença nem leitura.
 if(p==='/api/wa/pendentes'&&req.method==='GET'){
  const r=await stmt(db,`SELECT count(*) AS conversas,coalesce(sum(n),0) AS mensagens FROM (SELECT
    (SELECT count(*) FROM wa_messages x WHERE x.conversation_id=c.id AND x.direction='in' AND x.created_at>max(coalesce(r.read_at,0),coalesce(h.until,0))) AS n
   FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
   LEFT JOIN wa_reads r ON r.conversation_id=c.id AND r.uid=?
   LEFT JOIN wa_hist h ON h.conversation_id=c.id
   WHERE `+scope(u)+` AND c.status<>'resolved') WHERE n>0`,u.uid,...scopeArgs(u)).first();
  // 31/12/2026: conversas SEM RESPOSTA por botão da tela (Financeiro, Atendimento e Site/Instagram); o total é o número da aba.
  const sr={total:0,financeiro:0,atendimento:0,canais:0};
  for(const x of (await stmt(db,`SELECT phone_number_id AS n,count(*) AS q FROM (SELECT c.phone_number_id,`+DESDE+` AS desde
   FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
   WHERE `+scope(u)+` AND c.status<>'resolved' AND c.phone_number_id<>?) WHERE desde IS NOT NULL GROUP BY phone_number_id`,...scopeArgs(u),SIMULATOR).all()).results){
   const q=Number(x.q||0);sr[x.n===ATENDIMENTO?'atendimento':x.n===SITE||x.n===INSTAGRAM?'canais':'financeiro']+=q;sr.total+=q;
  }
  return response({conversas:Number(r?.conversas||0),mensagens:Number(r?.mensagens||0),semResposta:sr});
 }
 // Radar do portal (28/12/2026): conversas em aberto em que o cliente escreveu por último e desde quando ele espera. Resposta
 // que não saiu não conta; a da assistente virtual também não, quando ela passou a conversa para a equipe. Só o que a pessoa vê.
 if(p==='/api/wa/esperando'&&req.method==='GET'){
  const rows=(await stmt(db,`SELECT * FROM (SELECT c.id,ct.name AS nome,d.name AS setor,tm.name AS responsavel,
    `+DESDE+` AS desde
   FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id LEFT JOIN wa_departments d ON d.id=c.department_id LEFT JOIN wa_team tm ON tm.uid=c.assigned_uid
   WHERE `+scope(u)+` AND c.status<>'resolved' AND c.phone_number_id NOT IN (?,?)) WHERE desde IS NOT NULL ORDER BY desde LIMIT 200`,...scopeArgs(u),SIMULATOR,atendimentoId(env)?SIMULATOR:ATENDIMENTO).all()).results;
  return response({items:rows});
 }
 if(p==='/api/wa/list'&&req.method==='GET'){
  const q=(url.searchParams.get('q')||'').trim(),tag=(url.searchParams.get('tag')||'').trim();
  if(q.length>100||tag.length>40)return error('Filtro inválido');
  const numero=url.searchParams.get('numero')||'cobranca';if(!['cobranca','financeiro','canais',ATENDIMENTO].includes(numero))return error('Filtro inválido');
  // financeiro = só o WhatsApp; canais = chat do site e Instagram; cobranca = os dois juntos (telas de antes de 31/12/2026)
  const doNumero=numero===ATENDIMENTO?`='${ATENDIMENTO}'`:numero==='canais'?` IN ('${SITE}','${INSTAGRAM}')`:numero==='financeiro'?` NOT IN ('${ATENDIMENTO}','${SITE}','${INSTAGRAM}')`:`<>'${ATENDIMENTO}'`;
  const rows=(await stmt(db,`SELECT c.id,c.contact_id,c.status,c.department_id,c.assigned_uid,c.ai_paused,c.last_inbound,c.updated_at,c.phone_number_id,
    ct.name,ct.phone,ct.client_id,tm.name AS assigned_name,coalesce(p.priority,'normal') AS priority,
    CASE WHEN lx.hidden_at IS NULL THEN lm.body ELSE 'Mensagem apagada' END AS last_body,lm.kind AS last_kind,lm.direction AS last_dir,lm.created_at AS last_at,
    ph.updated_at AS foto,
    (SELECT count(*) FROM wa_messages x WHERE x.conversation_id=c.id AND x.direction='in' AND x.created_at>max(coalesce(r.read_at,0),coalesce(h.until,0))) AS unread
   FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
   LEFT JOIN wa_team tm ON tm.uid=c.assigned_uid
   LEFT JOIN wa_sac_profile p ON p.conversation_id=c.id
   LEFT JOIN wa_reads r ON r.conversation_id=c.id AND r.uid=?
   LEFT JOIN wa_hist h ON h.conversation_id=c.id
   LEFT JOIN wa_messages lm ON lm.id=(SELECT y.id FROM wa_messages y WHERE y.conversation_id=c.id ORDER BY y.created_at DESC,y.id DESC LIMIT 1)
   LEFT JOIN wa_msg_meta lx ON lx.message_id=lm.id
   LEFT JOIN wa_contact_photo ph ON ph.contact_id=c.contact_id
   WHERE `+scope(u)+` AND c.phone_number_id`+doNumero+` AND (?='' OR instr(lower(ct.name),lower(?))>0 OR instr(ct.phone,?)>0 OR EXISTS(SELECT 1 FROM wa_messages m WHERE m.conversation_id=c.id AND instr(lower(m.body),lower(?))>0 AND NOT EXISTS(SELECT 1 FROM wa_msg_meta z WHERE z.message_id=m.id AND z.hidden_at IS NOT NULL)))
   AND (?='' OR EXISTS(SELECT 1 FROM wa_sac_tag t WHERE t.conversation_id=c.id AND t.label=?))
   AND (c.status<>'resolved' OR c.updated_at>? OR ?<>'' OR ?<>'')
   ORDER BY coalesce(lm.created_at,c.updated_at) DESC LIMIT 200`,u.uid,...scopeArgs(u),q,q,q,q,tag,tag,now()-RESOLVED_DAYS*86400000,q,tag).all()).results;
  return response({items:rows.map(r=>({...r,simulated:r.phone_number_id===SIMULATOR,site:r.phone_number_id===SITE,instagram:r.phone_number_id===INSTAGRAM,phone:shownPhone(r.phone_number_id,r.phone)}))});
 }
 if(req.method!=='POST'&&!(p==='/api/wa/quick'&&req.method==='GET'))return error('Rota não encontrada',404);
 if(p==='/api/wa/quick'&&req.method==='GET'){
  const items=(await stmt(db,`SELECT id,owner_uid,title,body,category,shortcut,uses FROM wa_quick WHERE owner_uid IS NULL OR owner_uid=?
   ORDER BY (owner_uid IS NULL),lower(coalesce(category,'~')),uses DESC,lower(title) LIMIT 300`,u.uid).all()).results
   .map(({owner_uid,...q})=>({...q,office:owner_uid===null}));
  return response({items,canManageOffice:manager(u)});
 }
 const b=await parse(req);if(!b)return error('Dados inválidos');
 if(p==='/api/wa/quick'){
  const action=b.action||'create';
  if(action==='create'){
   const office=b.office===true;if(office&&!manager(u))return error('Só a gestão cria respostas do escritório.',403);
   const f=quickFields(b);if(f.error)return error(f.error);
   const id=uuid(),t=now();
   try{await db.batch([stmt(db,'INSERT INTO wa_quick VALUES (?,?,?,?,?,?,0,?,?,?)',id,office?null:u.uid,f.title,f.body,f.category,f.shortcut,u.uid,t,t),audit(db,u,'quick_create',id)]);}
   catch{return error('Já existe uma resposta com o atalho /'+f.shortcut+'.',409);}
   return response({id});
  }
  if(typeof b.id!=='string'||!/^[\w-]{1,64}$/.test(b.id))return error('Resposta inválida');
  const q=await stmt(db,'SELECT id,owner_uid FROM wa_quick WHERE id=? AND (owner_uid IS NULL OR owner_uid=?)',b.id,u.uid).first();
  if(!q)return error('Resposta não encontrada',404);
  if(action==='use'){await stmt(db,'UPDATE wa_quick SET uses=uses+1 WHERE id=?',q.id).run();return response({ok:true});}
  if(q.owner_uid===null&&!manager(u))return error('Só a gestão altera respostas do escritório.',403);
  if(action==='delete'){await db.batch([stmt(db,'DELETE FROM wa_quick WHERE id=?',q.id),audit(db,u,'quick_delete',q.id)]);return response({ok:true});}
  if(action==='update'){
   const f=quickFields(b);if(f.error)return error(f.error);
   try{await db.batch([stmt(db,'UPDATE wa_quick SET title=?,body=?,category=?,shortcut=?,updated_at=? WHERE id=?',f.title,f.body,f.category,f.shortcut,now(),q.id),audit(db,u,'quick_update',q.id)]);}
   catch{return error('Já existe uma resposta com o atalho /'+f.shortcut+'.',409);}
   return response({ok:true});
  }
  return error('Ação inválida');
 }
 if(p==='/api/wa/contato'){
  // Botão "+" do topo (28/12/2026): cadastra o contato e abre a conversa (vazia) no número ligado. A primeira mensagem
  // para quem não escreveu nas últimas 24 h só sai com modelo aprovado pela Meta; até lá a conversa espera o contato escrever.
  const name=str(b.name,80);let phone=String(b.phone??'').replace(/\D/g,'');
  if(!name||/[<>*_~\p{Cc}]/u.test(name))return error('Nome: até 80 letras, sem * _ ~ < >.');
  if(/^\d{10,11}$/.test(phone))phone='55'+phone;
  if(!/^[1-9]\d{11,14}$/.test(phone)||/^550/.test(phone))return error('WhatsApp: DDD + número, por exemplo 34 99999-8888.');
  const numero=b.numero===ATENDIMENTO?(atendimentoId(env)?ATENDIMENTO:''):/^\d+$/.test(env.META_PHONE_NUMBER_ID||'')?env.META_PHONE_NUMBER_ID:'';if(!numero)return error('O número do WhatsApp ainda não está ligado ao sistema.',503);
  const alt=phoneAlt(phone);
  let ct=await stmt(db,'SELECT id FROM wa_contacts WHERE phone=? OR phone=? ORDER BY phone=? DESC LIMIT 1',phone,alt||phone,phone).first();
  const novo=!ct;
  if(novo){await stmt(db,'INSERT INTO wa_contacts(id,phone,name) VALUES (?,?,?) ON CONFLICT(phone) DO NOTHING',uuid(),phone,name).run();ct=await stmt(db,'SELECT id FROM wa_contacts WHERE phone=?',phone).first();}
  await stmt(db,'INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) VALUES (?,?,?,NULL,?) ON CONFLICT(contact_id,phone_number_id) DO NOTHING',uuid(),ct.id,numero,now()).run();
  const c=await stmt(db,'SELECT c.id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.contact_id=? AND c.phone_number_id=? AND '+scope(u),ct.id,numero,...scopeArgs(u)).first();
  if(!c)return error('Esse número já está cadastrado num atendimento que você não acessa.',409);
  await audit(db,u,novo?'contact_create':'contact_open',c.id).run();
  return response({conversationId:c.id,existing:!novo});
 }
 if(p==='/api/wa/sectors'){
  if(u.role!=='admin')return error('Só a administração cria ou altera setores.',403);
  const name=str(b.name,60),color=SECTOR_COLORS.includes(b.color)?b.color:SECTOR_COLORS[0];
  if(!name||/[<>\p{Cc}]/u.test(name))return error('Nome do setor inválido');
  // editar (27/12/2026): muda nome e cor; o identificador continua o mesmo (conversas e filtros não se perdem)
  if(b.action==='update'){
   const d=typeof b.id==='string'&&/^[\w-]{1,64}$/.test(b.id)?await stmt(db,'SELECT id FROM wa_departments WHERE id=?',b.id).first():null;
   if(!d)return error('Setor não encontrado',404);
   if(await stmt(db,'SELECT 1 FROM wa_departments WHERE lower(name)=lower(?) AND id<>?',name,d.id).first())return error('Já existe um setor com esse nome.',409);
   await db.batch([stmt(db,'UPDATE wa_departments SET name=? WHERE id=?',name,d.id),stmt(db,'INSERT OR REPLACE INTO wa_dept_color VALUES (?,?)',d.id,color),audit(db,u,'sector_update',d.id)]);
   return response({ok:true,id:d.id});
  }
  const id=slug(name);if(!id)return error('Nome do setor inválido');
  if(await stmt(db,'SELECT 1 FROM wa_departments WHERE id=? OR lower(name)=lower(?)',id,name).first())return error('Já existe um setor com esse nome.',409);
  await db.batch([stmt(db,'INSERT INTO wa_departments(id,name) VALUES (?,?)',id,name),stmt(db,'INSERT OR REPLACE INTO wa_dept_color VALUES (?,?)',id,color),audit(db,u,'sector_create',id)]);
  return response({id});
 }
 if(p==='/api/wa/settings'){
  if(u.role!=='admin')return error('Só a administração muda a assinatura.',403);
  if(typeof b.sign!=='boolean')return error('Envie { "sign": true | false }.');
  await db.batch([stmt(db,"INSERT INTO wa_settings VALUES ('sign',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",b.sign?'1':'0'),audit(db,u,'sign_'+(b.sign?'on':'off'),'settings')]);
  return response({sign:b.sign});
 }
 if(p==='/api/wa/me'){
  const name=str(b.name,80);if(!name||/[<>*_~\p{Cc}]/u.test(name))return error('Nome inválido (até 80 letras, sem * _ ~ < >).');
  await stmt(db,'INSERT INTO wa_team(uid,name,custom,updated_at) VALUES (?,?,1,?) ON CONFLICT(uid) DO UPDATE SET name=excluded.name,custom=1,updated_at=excluded.updated_at',u.uid,name,now()).run();
  return response({ok:true,name});
 }
 return error('Rota não encontrada',404);
}
