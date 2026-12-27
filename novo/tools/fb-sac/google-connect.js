// Google REST adapter. Uses only short-lived browser tokens and resources
// created by the homologation app. No broad Drive/Calendar access.
export const SCOPES=['https://www.googleapis.com/auth/drive.file','https://www.googleapis.com/auth/calendar.app.created'];
const DRIVE='https://www.googleapis.com/drive/v3',CAL='https://www.googleapis.com/calendar/v3',UPLOAD='https://www.googleapis.com/upload/drive/v3';
export const MARKER='fb-sac-homologacao-v1';
export const FOLDER_NAME='Secretária FB — Homologação';
export const CALENDAR_NAME='Secretária FB — Agenda de homologação';
const folderValid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{10,200}$/.test(id);
const calValid=id=>typeof id==='string'&&/^[A-Za-z0-9_.@-]{10,250}$/.test(id)&&id.endsWith('@group.calendar.google.com');
const json=v=>JSON.stringify(v);
export function createGoogleConnection(token,fetcher=fetch){
 if(typeof token!=='string'||!token||/[\r\n]/.test(token))throw Error('Autorização Google inválida');
 async function request(url,method='GET',body,contentType='application/json'){
  const r=await fetcher(url,{method,headers:{Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':contentType})},body:body===undefined?undefined:contentType==='application/json'?json(body):body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});
  if(!r.ok){const e=Error(r.status===401?'Autorização Google expirada; conecte novamente.':r.status===403?'Google recusou o acesso; confira os escopos e as APIs do projeto.':'Operação Google não confirmada (HTTP '+r.status+').');e.status=r.status;throw e;}
  return r.json();
 }
 async function folder(id){
  if(!folderValid(id))throw Error('Pasta de teste inválida');
  const d=await request(DRIVE+'/files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,trashed,appProperties');
  if(d.id!==id||d.trashed||d.name!==FOLDER_NAME||d.mimeType!=='application/vnd.google-apps.folder'||d.appProperties?.fbSac!==MARKER)throw Error('Pasta não pertence à homologação');
  return d;
 }
 async function calendar(id){
  if(!calValid(id))throw Error('Agenda de teste inválida');
  const d=await request(CAL+'/calendars/'+encodeURIComponent(id));
  if(d.id!==id||d.summary!==CALENDAR_NAME||d.description!==MARKER)throw Error('Agenda não pertence à homologação');
  return d;
 }
 return {
  async createFolder(){
   const d=await request(DRIVE+'/files?fields=id,name,mimeType,appProperties','POST',{name:FOLDER_NAME,mimeType:'application/vnd.google-apps.folder',appProperties:{fbSac:MARKER}});
   if(!folderValid(d.id))throw Error('Google não confirmou a pasta');return d.id;
  },
  async createCalendar(){
   const d=await request(CAL+'/calendars','POST',{summary:CALENDAR_NAME,description:MARKER,timeZone:'America/Sao_Paulo'});
   if(!calValid(d.id))throw Error('Google não confirmou a agenda');return d.id;
  },
  async listFiles(id){
   await folder(id);
   const q=new URLSearchParams({q:"'"+id+"' in parents and trashed=false and appProperties has { key='fbSac' and value='"+MARKER+"' }",fields:'files(id,name,mimeType,createdTime),nextPageToken',pageSize:'50',orderBy:'createdTime desc'});
   const d=await request(DRIVE+'/files?'+q);return d.files||[];
  },
  async createTestFile(id){
   await folder(id);const boundary='fb_sac_'+crypto.randomUUID().replaceAll('-','');
   const meta={name:'TESTE FB SAC — registro fictício '+new Date().toISOString().slice(0,10)+'.txt',mimeType:'text/plain',parents:[id],appProperties:{fbSac:MARKER}};
   const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+json(meta)+'\r\n--'+boundary+'\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\nSecretária FB — documento produzido exclusivamente para testar a integração. Nenhum dado de cliente, documento jurídico ou mensagem real foi utilizado.\r\n--'+boundary+'--\r\n';
   return request(UPLOAD+'/files?uploadType=multipart&fields=id,name','POST',body,'multipart/related; boundary='+boundary);
  },
  async listEvents(id){
   await calendar(id);
   const q=new URLSearchParams({privateExtendedProperty:'fbSac='+MARKER,singleEvents:'true',orderBy:'startTime',maxResults:'50',timeMin:new Date().toISOString(),fields:'items(id,summary,start,end),nextPageToken'});
   const d=await request(CAL+'/calendars/'+encodeURIComponent(id)+'/events?'+q);return d.items||[];
  },
  async createTestEvent(id,localDate){
   if(typeof localDate!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localDate))throw Error('Escolha data e hora válidas');
   const start=new Date(localDate+'-03:00');
   if(!Number.isFinite(start.getTime())||start.getTime()<Date.now()||start.getTime()>Date.now()+180*86400000)throw Error('Escolha uma data futura nos próximos 180 dias');
   await calendar(id);
   const body={summary:'TESTE FB SAC — Reunião fictícia',description:'Evento criado exclusivamente para homologação. Nenhum cliente ou convidado.',start:{dateTime:start.toISOString(),timeZone:'America/Sao_Paulo'},end:{dateTime:new Date(start.getTime()+1800000).toISOString(),timeZone:'America/Sao_Paulo'},reminders:{useDefault:false},extendedProperties:{private:{fbSac:MARKER}}};
   return request(CAL+'/calendars/'+encodeURIComponent(id)+'/events?sendUpdates=none','POST',body);
  }
 };
}
