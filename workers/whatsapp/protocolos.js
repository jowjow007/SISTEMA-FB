// Chamados e histórico de atendimentos (27/12/2026). Desde 28/12/2026 o número do chamado (AAAAMMDD + sequência do dia
// em que a conversa começou, horário de Brasília) nasce com a conversa e vale até alguém clicar em Encerrar; se o cliente
// escrever de novo depois disso, começa outro chamado. O encerrado entra no Histórico, que filtra
// por período, situação, setor, atendente, contato, número e protocolo (como o histórico do Digisac) e
// pode ser exportado. "Agora" mostra, por atendente, os atendimentos em aberto de cada pessoa da equipe.
// Tudo respeita o mesmo escopo da caixa de entrada (scope de auth.js). Tabelas criadas aqui, como nos
// outros módulos (a implantação não aplica migrações D1).
import {scope,scopeArgs} from './auth.js';
import {SIMULATOR,shownPhone} from './inbox.js';
import {SITE} from './site.js';
import {INSTAGRAM} from './instagram.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), uuid=()=>crypto.randomUUID(), now=()=>Date.now();
const response=(value,status=200)=>({status,value}), error=(message,status=400)=>response({error:message},status);
const BRT=3*3600000, DIA=86400000, ONLINE=3*60000, LIMITE_MAX=2000;
const UID=/^[\w:.-]{1,128}$/;

let ready;
export async function ensureProtocols(db){
 if(ready===db)return;
 await db.batch([
  stmt(db,`CREATE TABLE IF NOT EXISTS wa_protocols (protocol TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, contact_name TEXT, phone TEXT,
   phone_number_id TEXT, department_id TEXT, department_name TEXT, attendant_uid TEXT, attendant_name TEXT, participants TEXT NOT NULL DEFAULT '[]',
   opened_at INTEGER NOT NULL, closed_at INTEGER NOT NULL, closed_by TEXT, closed_by_name TEXT, msgs_in INTEGER NOT NULL DEFAULT 0, msgs_out INTEGER NOT NULL DEFAULT 0)`),
  stmt(db,'CREATE INDEX IF NOT EXISTS wa_protocols_closed ON wa_protocols(closed_at)'),
  stmt(db,'CREATE INDEX IF NOT EXISTS wa_protocols_conv ON wa_protocols(conversation_id,closed_at)'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_protocol_seq (day TEXT PRIMARY KEY, n INTEGER NOT NULL)'),
  // chamado em andamento de cada conversa aberta (sai daqui quando é encerrado)
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_protocol_open (conversation_id TEXT PRIMARY KEY, protocol TEXT NOT NULL UNIQUE, opened_at INTEGER NOT NULL)'),
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_presence (uid TEXT PRIMARY KEY, seen_at INTEGER NOT NULL)')
 ]);
 ready=db;
}
// dia no horário de Brasília (sem horário de verão desde 2019)
export const diaBrasilia=t=>new Date(t-BRT).toISOString().slice(0,10).replace(/-/g,'');
async function nomes(db,uids){
 const out={};for(const uid of new Set(uids.filter(Boolean))){out[uid]=(await stmt(db,'SELECT name FROM wa_team WHERE uid=?',uid).first())?.name||'Equipe';}
 return out;
}
// Dá número a uma conversa aberta que ainda não tem (idempotente: a primeira gravação vale).
async function abrirChamado(db,id){
 const ja=await stmt(db,'SELECT protocol,opened_at FROM wa_protocol_open WHERE conversation_id=?',id).first();if(ja)return ja;
 const t=now(),desde=(await stmt(db,'SELECT max(closed_at) AS t FROM wa_protocols WHERE conversation_id=?',id).first())?.t||0;
 const ini=(await stmt(db,"SELECT min(created_at) AS t FROM wa_messages WHERE conversation_id=? AND created_at>? AND coalesce(status,'')<>'historico'",id,desde).first())?.t||t;
 const dia=diaBrasilia(ini);
 const seq=await stmt(db,'INSERT INTO wa_protocol_seq(day,n) VALUES (?,1) ON CONFLICT(day) DO UPDATE SET n=n+1 RETURNING n',dia).first();
 await stmt(db,'INSERT OR IGNORE INTO wa_protocol_open VALUES (?,?,?)',id,dia+String(seq.n).padStart(4,'0'),ini).run();
 return stmt(db,'SELECT protocol,opened_at FROM wa_protocol_open WHERE conversation_id=?',id).first();
}
// Conversas abertas sem número (as que já existiam, as reabertas e as novas). Com id, só aquela conversa.
export async function numerarAbertos(db,id=null){
 await ensureProtocols(db);
 const rows=(await stmt(db,`SELECT c.id FROM wa_conversations c LEFT JOIN wa_protocol_open o ON o.conversation_id=c.id
  WHERE c.status<>'resolved' AND o.conversation_id IS NULL AND (? IS NULL OR c.id=?) ORDER BY c.updated_at LIMIT 50`,id,id).all()).results;
 for(const r of rows)await abrirChamado(db,r.id);
}
// Número para a tela da conversa: o que está em andamento ou o último encerrado.
export async function chamadoDe(db,c){
 await ensureProtocols(db);
 if(c.status!=='resolved'){await numerarAbertos(db,c.id);const o=await stmt(db,'SELECT protocol FROM wa_protocol_open WHERE conversation_id=?',c.id).first();return o?{numero:o.protocol,aberto:true}:null;}
 const p=await stmt(db,'SELECT protocol FROM wa_protocols WHERE conversation_id=? ORDER BY closed_at DESC LIMIT 1',c.id).first();return p?{numero:p.protocol,aberto:false}:null;
}
// Chamado quando a conversa é encerrada: grava o protocolo do atendimento que termina agora.
export async function closeProtocol(db,u,c){
 await ensureProtocols(db);
 const t=now();
 const desde=(await stmt(db,'SELECT max(closed_at) AS t FROM wa_protocols WHERE conversation_id=?',c.id).first())?.t||0;
 const msgs=await stmt(db,`SELECT min(created_at) AS ini,sum(direction='in') AS e,sum(direction='out') AS s FROM wa_messages
  WHERE conversation_id=? AND created_at>? AND coalesce(status,'')<>'historico'`,c.id,desde).first();
 const autores=(await stmt(db,`SELECT author_uid FROM wa_messages WHERE conversation_id=? AND created_at>? AND direction='out' AND author_uid IS NOT NULL
  GROUP BY author_uid ORDER BY min(created_at)`,c.id,desde).all()).results.map(r=>r.author_uid).filter(x=>UID.test(x));
 const atendente=c.assigned_uid||u.uid;
 const participantes=[...new Set([...autores,atendente])];
 const nm=await nomes(db,[...participantes,u.uid]);
 const ct=await stmt(db,'SELECT name,phone FROM wa_contacts WHERE id=?',c.contact_id).first()||{};
 const dep=c.department_id?await stmt(db,'SELECT name FROM wa_departments WHERE id=?',c.department_id).first():null;
 const protocolo=(await abrirChamado(db,c.id)).protocol;
 await db.batch([
  stmt(db,'INSERT INTO wa_protocols VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',protocolo,c.id,ct.name||null,ct.phone||null,c.phone_number_id||null,
   c.department_id||null,dep?.name||null,atendente,nm[atendente]||null,JSON.stringify(participantes),msgs?.ini||desde||c.updated_at||t,t,u.uid,nm[u.uid]||null,
   Number(msgs?.e||0),Number(msgs?.s||0)),
  stmt(db,'DELETE FROM wa_protocol_open WHERE conversation_id=?',c.id),
  stmt(db,'INSERT INTO wa_notes VALUES (?,?,?,?,?)',uuid(),c.id,u.uid,'Atendimento encerrado · chamado '+protocolo,t)
 ]);
 return protocolo;
}
// presença para o "Agora" (no máximo uma gravação por minuto por pessoa)
export async function touchPresence(db,u){
 await ensureProtocols(db);
 const t=now();
 await stmt(db,'INSERT INTO wa_presence VALUES (?,?) ON CONFLICT(uid) DO UPDATE SET seen_at=excluded.seen_at WHERE wa_presence.seen_at<?',u.uid,t,t-60000).run();
}
function quando(v,fim){
 if(v==null||v==='')return null;
 if(/^\d{4}-\d{2}-\d{2}$/.test(v)){const t=Date.parse(v+'T00:00:00Z')+BRT;return fim?t+DIA-1:t;}
 const n=Number(v);return Number.isFinite(n)&&n>0?n:NaN;
}
const txt=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
function filtros(url){
 const g=k=>url.searchParams.get(k)||'';
 const f={de:quando(g('de'),false),ate:quando(g('ate'),true),tipo:g('tipo')==='abertura'?'abertura':'encerramento',situacao:['encerrados','abertos'].includes(g('situacao'))?g('situacao'):'todos',
  setor:txt(g('setor'),64),atendente:txt(g('atendente'),128),participacao:g('participacao')==='qualquer'?'qualquer':'ultimo',contato:txt(g('contato'),80),
  numero:g('numero').replace(/\D/g,'').slice(0,15),protocolo:g('protocolo').replace(/\D/g,'').slice(0,16),ordem:g('ordem')==='antigos'?'antigos':'recentes',
  limite:Math.min(LIMITE_MAX,Math.max(1,parseInt(g('limite'),10)||500))};
 if(Number.isNaN(f.de)||Number.isNaN(f.ate))return {erro:'Período inválido'};
 if(f.atendente&&!UID.test(f.atendente))return {erro:'Atendente inválido'};
 if(f.setor&&!/^[\w-]{1,64}$/.test(f.setor))return {erro:'Setor inválido'};
 return f;
}
async function encerrados(db,u,f){
 const col=f.tipo==='abertura'?'p.opened_at':'p.closed_at';
 const rows=(await stmt(db,`SELECT p.*,c.status AS conv_status FROM wa_protocols p JOIN wa_conversations c ON c.id=p.conversation_id JOIN wa_contacts ct ON ct.id=c.contact_id
  WHERE ${scope(u)} AND (? IS NULL OR ${col}>=?) AND (? IS NULL OR ${col}<=?) AND (?='' OR p.department_id=?)
  AND (?='' OR p.attendant_uid=? OR (?='qualquer' AND instr(p.participants,?)>0))
  AND (?='' OR instr(lower(coalesce(p.contact_name,'')),lower(?))>0) AND (?='' OR instr(coalesce(p.phone,''),?)>0) AND (?='' OR instr(p.protocol,?)>0)
  ORDER BY ${col} ${f.ordem==='antigos'?'ASC':'DESC'} LIMIT ?`,...scopeArgs(u),f.de,f.de,f.ate,f.ate,f.setor,f.setor,f.atendente,f.atendente,f.participacao,'"'+f.atendente+'"',
  f.contato,f.contato,f.numero,f.numero,f.protocolo,f.protocolo,f.limite).all()).results;
 return rows.map(r=>({protocolo:r.protocol,situacao:'encerrado',conversa:r.conversation_id,contato:r.contact_name,numero:shownPhone(r.phone_number_id,r.phone),simulado:r.phone_number_id===SIMULATOR,site:r.phone_number_id===SITE,instagram:r.phone_number_id===INSTAGRAM,
  setor:r.department_name,setorId:r.department_id,atendente:r.attendant_name,atendenteUid:r.attendant_uid,participantes:safeJson(r.participants),aberto:r.opened_at,encerrado:r.closed_at,
  encerradoPor:r.closed_by_name,recebidas:r.msgs_in,enviadas:r.msgs_out}));
}
function safeJson(s){try{const v=JSON.parse(s);return Array.isArray(v)?v.filter(x=>typeof x==='string'):[];}catch{return [];}}
async function abertos(db,u,f){
 const rows=(await stmt(db,`SELECT * FROM (SELECT c.id,c.status,c.assigned_uid,c.department_id,c.phone_number_id,c.updated_at,ct.name,ct.phone,d.name AS dep,tm.name AS att,o.protocol,
   coalesce((SELECT min(m.created_at) FROM wa_messages m WHERE m.conversation_id=c.id AND coalesce(m.status,'')<>'historico'
    AND m.created_at>coalesce((SELECT max(x.closed_at) FROM wa_protocols x WHERE x.conversation_id=c.id),0)),c.updated_at) AS ini
  FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id LEFT JOIN wa_departments d ON d.id=c.department_id LEFT JOIN wa_team tm ON tm.uid=c.assigned_uid
  LEFT JOIN wa_protocol_open o ON o.conversation_id=c.id
  WHERE ${scope(u)} AND c.status<>'resolved' AND (?='' OR instr(coalesce(o.protocol,''),?)>0) AND (?='' OR c.department_id=?)
  AND (?='' OR c.assigned_uid=? OR (?='qualquer' AND EXISTS(SELECT 1 FROM wa_messages y WHERE y.conversation_id=c.id AND y.direction='out' AND y.author_uid=?)))
  AND (?='' OR instr(lower(ct.name),lower(?))>0) AND (?='' OR instr(ct.phone,?)>0)) q
  WHERE (? IS NULL OR q.ini>=?) AND (? IS NULL OR q.ini<=?) ORDER BY q.ini ${f.ordem==='antigos'?'ASC':'DESC'} LIMIT ?`,...scopeArgs(u),f.protocolo,f.protocolo,f.setor,f.setor,
  f.atendente,f.atendente,f.participacao,f.atendente,f.contato,f.contato,f.numero,f.numero,f.de,f.de,f.ate,f.ate,f.limite).all()).results;
 return rows.map(r=>({protocolo:r.protocol||null,situacao:r.assigned_uid?'atendimento':'fila',conversa:r.id,contato:r.name,numero:shownPhone(r.phone_number_id,r.phone),simulado:r.phone_number_id===SIMULATOR,site:r.phone_number_id===SITE,instagram:r.phone_number_id===INSTAGRAM,
  setor:r.dep,setorId:r.department_id,atendente:r.att,atendenteUid:r.assigned_uid,participantes:r.assigned_uid?[r.assigned_uid]:[],aberto:r.ini,encerrado:null,encerradoPor:null}));
}
// Um chamado inteiro, para o PDF: dados e mensagens do período dele. Notas internas não entram; mensagem apagada vai sem o texto.
async function chamadoCompleto(db,u,numero){
 if(!/^\d{12,16}$/.test(numero))return null;
 const f={de:null,ate:null,tipo:'abertura',setor:'',atendente:'',participacao:'ultimo',contato:'',numero:'',protocolo:numero,ordem:'recentes',limite:50};
 const x=[...await encerrados(db,u,f),...await abertos(db,u,f)].find(i=>i.protocolo===numero);if(!x)return null;
 const desde=(await stmt(db,'SELECT max(closed_at) AS t FROM wa_protocols WHERE conversation_id=? AND closed_at<?',x.conversa,x.encerrado||now()+1).first())?.t||0;
 const rows=(await stmt(db,`SELECT m.direction,m.kind,m.body,m.created_at,m.status,m.author_uid,w.filename,z.hidden_at,z.forwarded FROM wa_messages m LEFT JOIN wa_media w ON w.message_id=m.id
  LEFT JOIN wa_msg_meta z ON z.message_id=m.id WHERE m.conversation_id=? AND m.created_at>? AND m.created_at<=? AND coalesce(m.status,'')<>'historico'
  ORDER BY m.created_at,m.id LIMIT 3001`,x.conversa,desde,x.encerrado||now()).all()).results;
 const nm=await nomes(db,[...x.participantes,...rows.map(r=>r.author_uid).filter(a=>a&&a!=='ia')]);
 if(x.simulado&&x.numero)x.numero=String(x.numero).replace(/^sim:/,'');
 return {...x,participantesNomes:x.participantes.map(id=>nm[id]||'Equipe'),cortado:rows.length>3000,mensagens:rows.slice(0,3000).map(r=>({entrada:r.direction==='in',em:r.created_at,
  autor:r.direction==='in'?null:r.author_uid==='ia'?'Assistente virtual':nm[r.author_uid]||'Equipe',tipo:r.hidden_at?'text':r.kind,texto:r.hidden_at?'':r.body||'',arquivo:r.hidden_at?null:r.filename||null,
  apagada:!!r.hidden_at,encaminhada:!!r.forwarded,falhou:r.status==='failed'}))};
}
export async function protocolosApi(req,env,u,p){
 const db=env.DB,url=new URL(req.url);
 await ensureProtocols(db);
 if(req.method!=='GET')return error('Método não permitido',405);
 if(p==='/api/atendimentos/chamado'){
  const x=await chamadoCompleto(db,u,url.searchParams.get('numero')||'');return x?response(x):error('Chamado não encontrado',404);
 }
 await numerarAbertos(db);
 if(p==='/api/atendimentos'){
  const f=filtros(url);if(f.erro)return error(f.erro);
  let items=[];
  if(f.situacao!=='abertos')items=items.concat(await encerrados(db,u,f));
  if(f.situacao!=='encerrados')items=items.concat(await abertos(db,u,f));
  const data=x=>f.tipo==='abertura'||!x.encerrado?x.aberto:x.encerrado;
  items.sort((a,b)=>f.ordem==='antigos'?data(a)-data(b):data(b)-data(a));
  const mais=items.length>f.limite;items=items.slice(0,f.limite);
  const nm=await nomes(db,items.flatMap(x=>x.participantes));
  for(const x of items){x.participantesNomes=x.participantes.map(id=>nm[id]||'Equipe');if(x.simulado&&x.numero)x.numero=String(x.numero).replace(/^sim:/,'');}
  return response({items,mais,limite:f.limite});
 }
 if(p==='/api/agora'){
  const t=now();
  const equipe=(await stmt(db,`SELECT a.uid,a.role,coalesce(tm.name,a.uid) AS name,pr.seen_at FROM wa_access a LEFT JOIN wa_team tm ON tm.uid=a.uid
   LEFT JOIN wa_presence pr ON pr.uid=a.uid WHERE a.active=1 ORDER BY lower(coalesce(tm.name,a.uid))`).all()).results;
  const convs=(await stmt(db,`SELECT c.id,c.status,c.assigned_uid,c.department_id,c.phone_number_id,c.updated_at,ct.name,ct.phone,
    CASE WHEN lx.hidden_at IS NULL THEN lm.body ELSE 'Mensagem apagada' END AS last_body,lm.kind AS last_kind,lm.direction AS last_dir,lm.created_at AS last_at
   FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id
   LEFT JOIN wa_messages lm ON lm.id=(SELECT y.id FROM wa_messages y WHERE y.conversation_id=c.id ORDER BY y.created_at DESC,y.id DESC LIMIT 1)
   LEFT JOIN wa_msg_meta lx ON lx.message_id=lm.id
   WHERE ${scope(u)} AND c.status<>'resolved' ORDER BY coalesce(lm.created_at,c.updated_at) DESC LIMIT 500`,...scopeArgs(u)).all()).results
   .map(r=>({id:r.id,contato:r.name,numero:shownPhone(r.phone_number_id,r.phone),setorId:r.department_id,atendenteUid:r.assigned_uid,
    ultima:r.last_body?String(r.last_body).slice(0,140):null,ultimaTipo:r.last_kind,ultimaDir:r.last_dir,ultimaEm:r.last_at||r.updated_at}));
  const pessoas=equipe.map(e=>({uid:e.uid,nome:e.name===e.uid?'Pessoa sem nome ('+e.uid.slice(0,6)+')':e.name,online:!!e.seen_at&&t-e.seen_at<ONLINE,
   conversas:convs.filter(c=>c.atendenteUid===e.uid)}));
  // quem saiu da equipe mas ainda tem conversa no nome continua aparecendo
  const naEquipe=new Set(equipe.map(e=>e.uid));
  for(const uid of new Set(convs.map(c=>c.atendenteUid).filter(x=>x&&!naEquipe.has(x)))){
   pessoas.push({uid,nome:(await nomes(db,[uid]))[uid],online:false,fora:true,conversas:convs.filter(c=>c.atendenteUid===uid)});
  }
  return response({pessoas,fila:convs.filter(c=>!c.atendenteUid),em:t});
 }
 return error('Rota não encontrada',404);
}
