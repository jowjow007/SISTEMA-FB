// Store only public OAuth client identifier and IDs of app-created test resources.
// Google access tokens never reach this Worker or D1.
const stmt=(db,q,...a)=>db.prepare(q).bind(...a);
const validClient=v=>typeof v==='string'&&/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(v)&&v.length<=200;
const validFolder=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{10,200}$/.test(v);
const validCalendar=v=>typeof v==='string'&&/^[A-Za-z0-9_.@-]{10,250}$/.test(v)&&v.endsWith('@group.calendar.google.com');
const response=(value,status=200)=>({value,status});
const error=(message,status=400)=>response({error:message},status);
let initialized;
async function ensure(db){
 if(initialized===db)return;
 await stmt(db,"CREATE TABLE IF NOT EXISTS wa_google_test(uid TEXT PRIMARY KEY,client_id TEXT NOT NULL,folder_id TEXT,calendar_id TEXT,updated_at INTEGER NOT NULL)").run();
 initialized=db;
}
export async function googleSettingsApi(req,env,u){
 if(env.STAGE!=='homologacao'||u.role!=='admin')return error('Integração disponível somente ao administrador de homologação',403);
 if(new URL(req.url).pathname!=='/api/google/config')return error('Rota não encontrada',404);
 const db=env.DB;await ensure(db);
 const row=await stmt(db,'SELECT client_id,folder_id,calendar_id FROM wa_google_test WHERE uid=?',u.uid).first();
 if(req.method==='GET')return response({clientId:row?.client_id||'',folderId:row?.folder_id||null,calendarId:row?.calendar_id||null});
 if(req.method!=='POST')return error('Método inválido',405);
 const raw=await req.text();if(raw.length>2000)return error('Dados inválidos',413);
 let b;try{b=JSON.parse(raw);}catch{return error('Dados inválidos');}
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==1)return error('Somente identificadores públicos permitidos');
 if(Object.hasOwn(b,'clientId')){
  if(!validClient(b.clientId))return error('Client ID OAuth inválido');
  if(row&&row.client_id!==b.clientId)return error('Já existe Client ID cadastrado; troca exige revisão administrativa',409);
  await stmt(db,'INSERT OR IGNORE INTO wa_google_test(uid,client_id,updated_at) VALUES (?,?,?)',u.uid,b.clientId,Date.now()).run();
  return response({ok:true});
 }
 if(!row)return error('Cadastre o Client ID primeiro',409);
 if(Object.hasOwn(b,'folderId')||Object.hasOwn(b,'calendarId')){
  const folder=Object.hasOwn(b,'folderId'),value=folder?b.folderId:b.calendarId,column=folder?'folder_id':'calendar_id';
  if(!(folder?validFolder(value):validCalendar(value)))return error('Identificador de recurso inválido');
  const changed=await stmt(db,`UPDATE wa_google_test SET ${column}=?,updated_at=? WHERE uid=? AND (${column} IS NULL OR ${column}=?)`,value,Date.now(),u.uid,value).run();
  if(!changed.meta.changes)return error('Recurso já registrado; não será substituído',409);
  return response({ok:true});
 }
 return error('Campo não permitido');
}
