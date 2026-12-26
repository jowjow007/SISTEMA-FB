import {SCOPES,createGoogleConnection} from './google-connect.js';
let library;
const loadGIS=()=>library??=(new Promise((resolve,reject)=>{
 if(globalThis.google?.accounts?.oauth2)return resolve(globalThis.google.accounts.oauth2);
 const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';s.async=true;
 const timeout=setTimeout(()=>reject(Error('Não foi possível carregar a autenticação Google.')),15000);
 s.onload=()=>{clearTimeout(timeout);globalThis.google?.accounts?.oauth2?resolve(globalThis.google.accounts.oauth2):reject(Error('Autenticação Google indisponível.'));};
 s.onerror=()=>{clearTimeout(timeout);reject(Error('Autenticação Google indisponível.'));};
 document.head.append(s);
})).catch(e=>{library=null;throw e;});
export function createGoogleUI({api,el,button}){
 let generation=0,token=null,connection=null,expiry=0,pending={};
 const clear=()=>{generation++;token=null;connection=null;expiry=0;pending={};};
 const note=text=>el('p','muted',text);
 const title=text=>el('h3','sac-subtitle',text);
 async function render(t,isCurrent){
  const g=++generation,active=()=>g===generation&&isCurrent();
  const status=el('p','', '');
  function message(text,err=false){if(active()){status.textContent=text;status.className=err?'error':'muted';}}
  const config=await api('/api/google/config');if(!active())return;
  const heading=()=>[title('Google Drive e Agenda'),note('Somente recursos criados pela Secretária FB em uma conta Google de teste. Nenhum arquivo de cliente, agenda principal ou convidado será acessado.'),status];
  function setup(){
   t.replaceChildren(...heading());
   const x=el('input');x.placeholder='Client ID terminado em .apps.googleusercontent.com';x.maxLength=200;
   const link=el('a','','Credenciais do projeto Google de teste');link.href='https://console.cloud.google.com/apis/credentials?project=fb-sac---teste';link.target='_blank';link.rel='noopener noreferrer';
   const save=button('Registrar Client ID',async()=>{save.disabled=true;try{await api('/api/google/config',{clientId:x.value.trim()});if(active())await render(t,isCurrent);}catch(e){message(e.message,true);}finally{save.disabled=false;}});
   t.append(note('Ative Google Drive API e Google Calendar API no projeto de teste. Cadastre uma credencial OAuth de aplicativo Web com origem https://portal-fb-sac-dev.pages.dev. O Client ID é público; não informe o segredo do cliente.'),link,x,save);
  }
  async function connected(){
   if(!active())return;
   if(!connection||Date.now()>=expiry){connection=null;token=null;return disconnected();}
   t.replaceChildren(...heading(),note('Google autorizado nesta sessão. A conexão expira; não há sincronização em segundo plano.'));
   const disconnect=button('Desconectar Google',()=>{const old=token;token=null;connection=null;expiry=0;if(old)globalThis.google?.accounts?.oauth2?.revoke(old,()=>{});disconnected();});t.append(disconnect);
   const files=el('div','quick-card'),events=el('div','quick-card');t.append(files,events);
   let busy=false;
   async function action(fn){if(busy||!active())return;busy=true;const buttons=[...t.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);
    try{if(Date.now()>=expiry)throw Error('Autorização expirada; reconecte o Google.');await fn();if(active())await connected();}
    catch(e){message(e.message,true);}finally{busy=false;buttons.forEach(b=>b.disabled=false);}}
   function resource(card,key,label,create){
    card.append(title(label));
    if(!config[key]){
     card.append(note('Ainda não criado.'),button(pending[key]?'Registrar recurso já criado':'Criar '+label.toLowerCase(),()=>action(async()=>{
      const id=pending[key]||await create();if(!active())return;pending[key]=id;
      try{await api('/api/google/config',{[key]:id});}catch{throw Error('Recurso criado no Google, mas não registrado no portal. Clique novamente para registrar; não crie outro recurso.');}
      if(!active())return;delete pending[key];config[key]=id;
     })));
     return false;
    }return true;
   }
   if(resource(files,'folderId','Pasta de teste',()=>connection.createFolder())){
    files.append(button('Criar documento fictício',()=>action(()=>connection.createTestFile(config.folderId))));
    try{const rows=await connection.listFiles(config.folderId);if(active())files.append(note(rows.length?'Arquivos de teste':'Nenhum arquivo de teste.'),...rows.map(r=>el('p','',r.name)));}catch(e){if(active())files.append(el('p','error',e.message));}
   }
   if(!active())return;
   if(resource(events,'calendarId','Agenda de teste',()=>connection.createCalendar())){
    const when=el('input');when.type='datetime-local';when.setAttribute('aria-label','Data e hora da reunião de teste');
    events.append(note('Data e hora de Brasília · 30 minutos · sem convidados ou notificações.'),when,button('Criar reunião fictícia',()=>action(()=>connection.createTestEvent(config.calendarId,when.value))));
    try{const rows=await connection.listEvents(config.calendarId);if(active())events.append(note(rows.length?'Próximos eventos de teste':'Nenhum evento futuro.'),...rows.map(r=>el('p','',r.summary+' — '+new Date(r.start.dateTime||r.start.date).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}))));}catch(e){if(active())events.append(el('p','error',e.message));}
   }
  }
  async function disconnected(){
   if(!active())return;
   t.replaceChildren(...heading(),note('Conecte uma conta Google destinada à homologação. O acesso solicitado é limitado a arquivos deste aplicativo e agendas criadas por ele.'));
   const connect=button('Conectar Google',()=>{},true);t.append(connect);
   try{const oauth=await loadGIS();if(!active())return;
    connect.disabled=false;
    connect.addEventListener('click',()=>{
     connect.disabled=true;
     try{const client=oauth.initTokenClient({client_id:config.clientId,scope:SCOPES.join(' '),include_granted_scopes:false,callback:r=>{
      if(!active())return;connect.disabled=false;
      if(r.error||!r.access_token||!oauth.hasGrantedAllScopes(r,...SCOPES)){message('Autorização Google não concluída para os dois serviços.',true);return;}
      token=r.access_token;expiry=Date.now()+Math.max(0,Number(r.expires_in)||0)*1000;connection=createGoogleConnection(token);connected().catch(e=>message(e.message,true));
     },error_callback:()=>{if(active()){connect.disabled=false;message('Janela de autorização Google não concluída.',true);}}});client.requestAccessToken({prompt:'select_account'});}
     catch{connect.disabled=false;message('Não foi possível abrir a autorização Google.',true);}
    });
   }catch(e){message(e.message,true);}
  }
  if(!config.clientId)setup();else if(connection&&Date.now()<expiry)await connected();else await disconnected();
 }
 return {render,clear};
}
