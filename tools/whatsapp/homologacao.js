import {createSacUI} from './sac-ui.js';
const $=id=>document.getElementById(id);
const el=(tag,cls,body)=>{const e=document.createElement(tag);e.className=cls||'';if(body!==undefined)e.textContent=body;return e;};
const setStatus=(msg,error=false)=>{$('status').textContent=msg;$('status').classList.toggle('error',error);};
let settings,auth,firebase,me,selected=null,items=[],departments=[],busy=false,polling=false,epoch=0,selectionEpoch=0,departmentChoice=null;
let sac;
let labCases=[],labProviders=[],labEnabled=false,labGeneration=0,labBusy=false;
function clear(){
  sac?.clear();
  labGeneration++;labCases=[];labProviders=[];labEnabled=false;labBusy=false;$('openLab').hidden=true;if($('aiLab').open)$('aiLab').close();$('labResult').hidden=true;$('labOutput').textContent='';$('labSources').replaceChildren();
  epoch++;selectionEpoch++;selected=null;departmentChoice=null;items=[];departments=[];me=null;
  for(const id of ['inbox','timeline','details','approval'])$(id).replaceChildren();
  $('threadHead').textContent='Selecione uma conversa';$('compose').hidden=true;$('body').value='';
  $('inboxSummary').replaceChildren();$('queueFilter').value='';$('departmentFilter').replaceChildren(new Option('Todos',''));$('search').value='';$('sendState').textContent='';$('identity').textContent='';$('workspace').hidden=true;$('session').hidden=true;$('login').hidden=false;
}
async function api(path,body){
  const user=auth.currentUser;if(!user)throw new Error('Sessão encerrada.');
  const token=await user.getIdToken();
  const r=await fetch(settings.apiOrigin+path,{headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(30000)});
  let data;try{data=await r.json();}catch{throw new Error('Backend não respondeu corretamente.');}
  if(!r.ok){const msg=data.error||(data.code?'Meta recusou o envio (código '+data.code+').':data.state==='uncertain'?'Envio incerto: não reenvie antes de conferir.':'Falha na operação.');const err=new Error(msg);err.status=r.status;throw err;}
  return data;
}
function button(label,fn,disabled=false){const b=el('button','',label);b.type='button';b.disabled=disabled;b.addEventListener('click',fn);return b;}
function renderList(){
  const term=$('search').value.toLowerCase();
  const state=$('queueFilter').value,dept=$('departmentFilter').value;
  $('inboxSummary').replaceChildren(...[['Abertos','open'],['Fila','waiting'],['Finalizados','resolved']].map(([label,key])=>{const b=button(label+' '+items.filter(c=>c.status===key).length,()=>{$('queueFilter').value=key;renderList();});b.className='summary-count';return b;}));
  $('inbox').replaceChildren(...items.filter(c=>(sac?.enabled()||c.name.toLowerCase().includes(term))&&(!dept||c.department_id===dept)&&(!state||(state==='mine'?c.assigned_uid===me?.uid:c.status===state))).map(c=>{
    const b=button('',async()=>{selected=c.id;departmentChoice=null;selectionEpoch++;sac?.select(c.id);$('body').value='';$('timeline').replaceChildren();$('details').replaceChildren();$('approval').replaceChildren();$('compose').hidden=true;$('threadHead').textContent='Carregando…';renderList();try{await refreshThread();}catch(e){setStatus(e.message,true);}});
    b.className='contact'+(c.id===selected?' active':'');const label=el('span','contact-label',c.name);label.append(el('small','contact-status',({open:'Aberto',waiting:'Fila',resolved:'Finalizado'}[c.status]||c.status)));
    b.append(el('span','avatar',c.name.slice(0,2).toUpperCase()),label);if(c.priority==='urgente'||c.priority==='alta')b.append(el('span','priority '+c.priority,c.priority==='urgente'?'Urgente':'Alta'));return b;
  }));
  if(!$('inbox').children.length)$('inbox').append(el('p','empty','Nenhum atendimento corresponde aos filtros.'));
}
function detail(label,value){const d=el('div','detail-row');d.append(el('strong','',label),el('div','',value));return d;}
const dates=t=>new Date(t).toLocaleString('pt-BR');
const labels={pending:'Pendente',accepted:'Aceita pela API',sent:'Enviada',delivered:'Entregue',read:'Lida',failed:'Falhou',uncertain:'Entrega incerta',received:'Recebida'};
async function mutate(action,body={}){
  if(busy||!selected)return false;
  const id=selected,old=epoch;busy=true;
  try{await api('/api/conversations/'+id+'/'+action,body);if(old===epoch){if(id===selected&&action==='transfer')departmentChoice=null;setStatus(action==='messages'?'Mensagem enviada ao WhatsApp.':'Operação registrada.');}return true;}
  catch(e){if(old===epoch)setStatus(e.message,true);return false;}
  finally{busy=false;if(old===epoch)try{await refresh();}catch(e){setStatus(e.message,true);}}
}
function renderThread(data){
  const c=data.conversation,owner=c.assigned_uid===me.uid,manager=['admin','supervisor'].includes(me.role),canOperate=(owner||me.role==='admin')&&c.status!=='resolved';
  $('threadHead').replaceChildren(el('div','avatar',c.name.slice(0,2).toUpperCase()),el('h2','',c.name),button(owner?'Liberar':'Assumir',()=>mutate(owner?'release':'assign'),!owner&&!!c.assigned_uid&&!manager));
  const all=[...data.messages.map(m=>({...m,what:'message'})),...data.notes.map(m=>({...m,what:'note'}))].sort((a,b)=>a.created_at-b.created_at);
  const tl=$('timeline'),bottom=tl.scrollHeight-tl.clientHeight-tl.scrollTop<80;
  tl.replaceChildren(...all.map(m=>{const b=el('div','bubble '+(m.what==='note'?'note':m.direction),m.body||('Anexo '+m.kind+' (referência)'));b.append(el('small','',dates(m.created_at)+' · '+(m.what==='note'?'Nota privada':(labels[m.status]||m.status))+(m.error_code?' · Meta '+m.error_code:'')));return b;}));
  if(bottom)tl.scrollTop=tl.scrollHeight;
  $('details').replaceChildren(detail('Contato',c.name),detail('Responsável',owner?'Você':c.assigned_uid?'Outro operador':'Não atribuído'),detail('Cliente',c.client_id?'Vinculado':'Pendente de conferência'),detail('Situação',({open:'Aberto',waiting:'Fila',resolved:'Finalizado'}[c.status]||c.status)),detail('IA',data.canGenerate?'Rascunho local habilitado':'Desativada'));
  const dep=el('select');dep.setAttribute('aria-label','Departamento');dep.append(new Option('Selecione',''));for(const d of departments)dep.append(new Option(d.name,d.id));
  dep.value=departmentChoice??c.department_id??'';
  const transfer=button('Transferir',()=>mutate('transfer',{department:dep.value}),(!owner&&!manager)||!dep.value);
  dep.addEventListener('change',()=>{departmentChoice=dep.value;transfer.disabled=(!owner&&!manager)||!dep.value;});
  const d=detail('Departamento','');d.append(dep,transfer);$('details').append(d,button(c.status==='resolved'?'Reabrir':'Finalizar',()=>mutate('status',{status:c.status==='resolved'?'open':'resolved'}),!owner&&!manager));
  $('compose').hidden=false;sac?.canOperate(canOperate);$('generate').disabled=!canOperate||!data.canGenerate;
  // Direct reply (no second-person approval). The server re-checks every condition.
  const lastIn=data.messages.filter(m=>m.direction==='in').at(-1);
  const sendReason=c.status==='resolved'?'Reabra o atendimento para responder.':!canOperate?'Assuma o atendimento para responder.':!data.canSend?'Envio não habilitado para este contato.':!lastIn?.provider_id?.startsWith('wamid.')?'Aguardando uma mensagem real do contato.':(!Number.isFinite(c.last_inbound)||c.last_inbound>Date.now()||Date.now()-c.last_inbound>=86400000)?'Janela de 24 h fechada.':'';
  $('sendNow').disabled=!!sendReason;$('sendHint').textContent=sendReason;
  const ap=$('approval');ap.replaceChildren();
  for(const s of data.suggestions.filter(x=>x.state!=='rejected')){const box=el('div','approval');box.append(el('p','',s.body),el('small','',s.kind==='ai'?'Sugestão da IA':'Rascunho salvo'));
    if(s.kind==='ai'){let sources=[];try{sources=JSON.parse(s.source_ids);}catch{}box.append(el('p','muted',sources.length?'Fontes recuperadas: '+sources.join(', '):'Sem fontes recuperadas — confira com atenção.'));}
    const actions=el('div','actions');actions.append(button('Usar no texto',()=>{$('body').value=s.body;$('body').focus();},!canOperate));
    box.append(actions);ap.append(box);
  }
  if(!ap.children.length)ap.append(el('p','muted','Nenhuma sugestão.'));
}
async function refreshThread(){const id=selected,ver=selectionEpoch,e=epoch;if(!id)return;try{const data=await api('/api/conversations/'+id);if(e===epoch&&ver===selectionEpoch&&id===selected)renderThread(data);}catch(err){if(e===epoch&&ver===selectionEpoch){if([403,404].includes(err.status)){$('body').value='';sac?.select(null);}$('timeline').replaceChildren();$('details').replaceChildren();$('approval').replaceChildren();$('compose').hidden=true;$('threadHead').textContent='Atendimento indisponível';throw err;}}}
async function refresh(){
  if(!me||polling)return;polling=true;const e=epoch;
  try{const result=await api(sac?.enabled()?'/api/sac/search?'+new URLSearchParams({q:$('search').value.slice(0,100),tag:$('tagFilter').value.slice(0,40)}):'/api/inbox');if(e!==epoch)return;items=result.items;if(selected&&!items.some(i=>i.id===selected)&&!$('search').value&&!$('tagFilter').value){$('body').value='';selected=null;sac?.select(null);departmentChoice=null;selectionEpoch++;$('threadHead').textContent='Selecione uma conversa';$('timeline').replaceChildren();$('details').replaceChildren();$('approval').replaceChildren();$('compose').hidden=true;}
    renderList();await refreshThread();
  }catch(err){if(e===epoch&&err.status===403){clear();await firebase.signOut(auth);}throw err;}finally{polling=false;}
}
function labStatus(message,error=false){$('labStatus').textContent=message;$('labStatus').classList.toggle('error',error);}
function showCase(){
  const selected=labCases.find(c=>c.id===$('labCase').value);
  $('labMessage').textContent=selected?.message||'';
  $('labResult').hidden=true;$('labOutput').textContent='';$('labSources').replaceChildren();
  labEnabled=labProviders.some(p=>p.id===$('labProvider').value&&p.enabled);
  $('labRun').disabled=!selected||!labEnabled||labBusy;
}
async function openLab(){
  const ver=++labGeneration;labCases=[];labProviders=[];labEnabled=false;labBusy=false;$('labCase').replaceChildren();$('labProvider').replaceChildren();$('labProvider').disabled=false;$('labCase').disabled=false;$('labProvider').disabled=false;showCase();
  $('aiLab').showModal();labStatus('Consultando configuração…');
  try{
    const data=await api('/api/ai-lab');if(ver!==labGeneration||!$('aiLab').open)return;
    labCases=data.cases;labProviders=data.providers;
    for(const p of labProviders){const option=el('option','',p.label+(p.planned?' — infraestrutura pendente':!p.enabled?' — não configurado':''));option.value=p.id;option.disabled=!p.enabled;$('labProvider').append(option);}
    $('labProvider').value=(labProviders.find(p=>p.enabled)||{}).id||'';
    for(const c of labCases){const option=el('option','',c.title);option.value=c.id;$('labCase').append(option);}
    showCase();labStatus('Selecione um provedor disponível. Limite compartilhado: '+data.dailyLimit+' chamadas externas por dia UTC.');
  }catch(err){if(ver===labGeneration)labStatus(err.message,true);}
}
async function runLab(){
  if(labBusy||!labEnabled||!labCases.some(c=>c.id===$('labCase').value))return;
  labBusy=true;const ver=labGeneration,id=$('labCase').value,provider=$('labProvider').value;$('labCase').disabled=true;$('labProvider').disabled=true;showCase();labStatus('Gerando resposta fictícia…');
  try{
    const data=await api('/api/ai-lab',{caseId:id,provider});if(ver!==labGeneration||!$('aiLab').open)return;
    if(!data.synthetic||data.provider!==provider)throw new Error('Resposta fora do laboratório.');
    $('labResultTitle').textContent='Sugestão — '+labProviders.find(p=>p.id===provider).label;
    $('labOutput').textContent=data.output;
    $('labSources').replaceChildren(...data.sources.map(s=>el('li','',s.id+' — '+s.text)));
    if(!data.sources.length)$('labSources').append(el('li','','Nenhuma fonte recuperada.'));
    $('labUsage').textContent=provider==='none'?'Texto-modelo local · nenhuma chamada externa.':'Modelo: '+data.model+' · '+(data.usage.total_tokens??'—')+' tokens · '+data.attempts+'/'+data.dailyLimit+' tentativas de hoje (UTC).';
    $('labResult').hidden=false;labStatus('Teste concluído. Avalie o texto; não há opção de envio ao WhatsApp.');
  }catch(err){if(ver===labGeneration)labStatus(err.message,true);}
  finally{if(ver===labGeneration){labBusy=false;$('labCase').disabled=false;$('labProvider').disabled=false;$('labRun').disabled=!labEnabled;}}
}
async function start(){
  try{
    ({settings}=await import('./config.js'));
    if(!settings.firebase?.projectId||!settings.firebase?.apiKey||!/^https:\/\/[a-z0-9.-]+$/i.test(settings.apiOrigin))throw new Error();
    const app=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js');
    firebase=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js');
    auth=firebase.getAuth(app.initializeApp(settings.firebase,'wa-homologacao'));
    await firebase.setPersistence(auth,firebase.browserSessionPersistence);
    sac=createSacUI({api,el,button,setStatus,refresh,getCurrent:()=>({selected,me,epoch,selectionEpoch})});
    firebase.onAuthStateChanged(auth,async user=>{
      clear();const e=epoch;if(!user)return;
      try{const u=await api('/api/me'),ds=await api('/api/departments');if(e!==epoch)return;
        if(u.stage!=='homologacao')throw new Error('Backend não está em homologação.');
        me=u;departments=ds.items;for(const d of departments)$('departmentFilter').append(new Option(d.name,d.id));$('sendState').textContent=u.sending?'Envio de teste habilitado':'Envio WhatsApp desativado';$('openLab').hidden=u.role!=='admin';$('identity').textContent=user.email+' · '+me.role;$('workspace').hidden=false;$('session').hidden=false;$('login').hidden=true;setStatus('Ambiente de teste conectado.');await sac.load();await refresh();
      }catch(err){if(e===epoch){await firebase.signOut(auth);setStatus(err.message,true);}}
    });
    $('loginForm').addEventListener('submit',async ev=>{ev.preventDefault();const pass=$('password').value;$('password').value='';try{await firebase.signInWithEmailAndPassword(auth,$('email').value,pass);}catch{setStatus('Não foi possível entrar no ambiente de teste.',true);}});
    $('openLab').addEventListener('click',openLab);
    $('closeLab').addEventListener('click',()=>$('aiLab').close());
    $('aiLab').addEventListener('close',()=>{labGeneration++;labBusy=false;$('labCase').disabled=false;$('labProvider').disabled=false;showCase();labStatus('');});
    $('labCase').addEventListener('change',showCase);
    $('labProvider').addEventListener('change',showCase);
    $('labRun').addEventListener('click',runLab);
    $('logout').addEventListener('click',()=>firebase.signOut(auth));
    $('refresh').addEventListener('click',()=>refresh().catch(e=>setStatus(e.message,true)));
    $('search').addEventListener('input',()=>{if(sac?.enabled())sac.search();else renderList();});$('queueFilter').addEventListener('change',renderList);$('departmentFilter').addEventListener('change',renderList);
    $('generate').addEventListener('click',()=>mutate('generate'));
    $('composer').addEventListener('submit',async ev=>{ev.preventDefault();const body=$('body').value.trim();if(!body)return;const action=ev.submitter?.value;if(!['notes','send'].includes(action))return;const id=selected,ver=selectionEpoch,original=$('body').value;const ok=action==='send'?await mutate('messages',{body,requestId:crypto.randomUUID()}):await mutate('notes',{body});if(ok&&id===selected&&ver===selectionEpoch&&$('body').value===original)$('body').value='';});
    setInterval(()=>{if(!document.hidden&&!busy)refresh().catch(e=>setStatus(e.message,true));},5000);
  }catch{setStatus('Configure config.js no ambiente privado de homologação. A demonstração continua disponível.',true);$('loginForm').hidden=true;}
}
start();
