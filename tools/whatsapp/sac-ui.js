import {createOperationsUI} from './operations-ui.js';
// Original FB interface; all user content is rendered as text, not HTML.
export function createSacUI({api,el,button,setStatus,refresh,getCurrent}){
 const $=id=>document.getElementById(id);
 const ops=createOperationsUI({api,el,button,setStatus,getCurrent});
 let catalog=null,selected=null,revision=0,allowed=false,triageDraft='',timer=null;
 const labels={normal:'Normal',alta:'Alta',urgente:'Urgente',open:'Aberto',waiting:'Fila',resolved:'Finalizado'};
 const actions={assign:'Assumido',release:'Liberado',transfer:'Transferido',status:'Situação alterada',draft:'Rascunho criado',approve:'Resposta aprovada',reject:'Resposta rejeitada',note:'Nota interna',profile:'Ficha atualizada',tag_add:'Etiqueta adicionada',tag_remove:'Etiqueta removida',ai_draft:'Rascunho local'};
 const department={recepcao:'Recepção',condominial:'Condominial',empresarial:'Empresarial',contencioso:'Contencioso'};
 const text=(tag,cls,value)=>el(tag,cls,value);
 const showError=e=>setStatus(e.message,true);
 const current=(id,ver)=>id===selected&&ver===revision;
 const input=(tag,attrs={})=>{const x=el(tag);for(const [k,v] of Object.entries(attrs))x[k]=v;return x;};
 function addToDraft(body){
  if(!allowed||!getCurrent().selected)return;
  const field=$('body'),newValue=field.value.trim()?field.value+'\n'+body:body;
  if(newValue.length>4096){setStatus('O limite do rascunho é 4096 caracteres.',true);return;}
  field.value=newValue;field.focus();
 }
 function clear(){
  ops.clear();
  revision++;selected=null;catalog=null;allowed=false;triageDraft='';clearTimeout(timer);
  for(const id of ['sacReport','sacQuick','sacTriage'])if($(id).open)$(id).close();
  for(const id of ['openReport','openQuick','tagFilterWrap','sacProfile','insertQuick','triage'])$(id).hidden=true;
  for(const id of ['sacProfile','reportContent','quickList','triageContent','tagOptions'])$(id).replaceChildren();
  $('tagFilter').value='';$('quickName').value='';$('quickBody').value='';
 }
 async function load(){
  const epoch=getCurrent().epoch;
  try{const c=await api('/api/sac/catalog');if(epoch!==getCurrent().epoch)return;catalog=c;
   for(const id of ['openReport','openQuick','tagFilterWrap'])$(id).hidden=false;
   $('tagOptions').replaceChildren(...c.labels.map(x=>new Option(x,x)));
   await ops.load();
  }catch(e){if(epoch===getCurrent().epoch)setStatus('Recursos adicionais indisponíveis; atendimento básico preservado.',true);}
 }
 async function select(id){
  ops.select(id);
  if(id!==selected){allowed=false;$('insertQuick').disabled=true;$('triage').disabled=true;}selected=id;const ver=++revision;triageDraft='';$('sacProfile').replaceChildren();$('sacProfile').hidden=true;
  if(!id||!catalog)return;
  try{const data=await api('/api/sac/conversations/'+id);if(!current(id,ver))return;renderProfile(data,id,ver);}
  catch(e){if(current(id,ver))showError(e);}
 }
 function renderProfile(data,id,ver){
  const target=$('sacProfile');target.hidden=false;target.replaceChildren(text('h3','','Ficha do atendimento'));
  const form=el('form'),prio=input('select'),summary=input('textarea',{rows:3,maxLength:1000,placeholder:'Resumo administrativo (somente fictício)'}),follow=input('input',{type:'date'});
  prio.append(...['normal','alta','urgente'].map(x=>new Option(labels[x],x)));
  prio.value=data.profile.priority;summary.value=data.profile.summary;follow.value=data.profile.follow_up;
  for(const [name,field] of [['Prioridade',prio],['Resumo',summary],['Data de retorno',follow]]){const l=text('label','',name);l.append(field);form.append(l);field.disabled=!data.canEdit;}
  const save=button('Salvar ficha',()=>{},!data.canEdit);save.type='submit';save.className='primary';form.append(save);
  form.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await api('/api/sac/conversations/'+id+'/profile',{priority:prio.value,summary:summary.value,follow_up:follow.value});if(current(id,ver)){setStatus('Ficha registrada.');await select(id);await refresh();}}catch(e){showError(e);save.disabled=false;}});
  target.append(form,text('h3','sac-subtitle','Etiquetas'));
  const tags=el('div','tag-list');for(const label of data.tags){const b=button(label+(data.canEdit?' ×':''),async()=>{try{await api('/api/sac/conversations/'+id+'/tag',{label,remove:true});if(current(id,ver)){await select(id);await refresh();}}catch(e){showError(e);}},!data.canEdit);b.className='tag-chip';tags.append(b);}
  if(!data.tags.length)tags.append(text('p','muted','Sem etiquetas.'));
  target.append(tags);
  if(data.canEdit){const f=el('form','tag-form'),field=input('input',{maxLength:40,placeholder:'Nova etiqueta',required:true});field.setAttribute('list','tagOptions');const b=button('Adicionar',()=>{});b.type='submit';f.append(field,b);f.addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/sac/conversations/'+id+'/tag',{label:field.value,remove:false});if(current(id,ver)){await select(id);await refresh();}}catch(e){showError(e);}});target.append(f);}
  const history=el('details','sac-history');history.append(text('summary','','Histórico de operações'));
  for(const a of data.activity)history.append(text('p','muted',(actions[a.action]||a.action)+' · '+new Date(a.created_at).toLocaleString('pt-BR')));
  if(!data.activity.length)history.append(text('p','muted','Nenhuma operação registrada.'));target.append(history);
 }
 async function report(){
  $('sacReport').showModal();const target=$('reportContent');target.replaceChildren(text('p','muted','Carregando indicadores…'));
  try{const d=await api('/api/sac/overview');if(!$('sacReport').open)return;
   const stats=el('div','report-stats');
   for(const [label,n] of [['Abertos',d.totals.find(x=>x.status==='open')?.n||0],['Fila',d.totals.find(x=>x.status==='waiting')?.n||0],['Finalizados',d.totals.find(x=>x.status==='resolved')?.n||0],['Revisão',d.pendingReview],['Urgentes',d.priority.find(x=>x.priority==='urgente')?.n||0]]){const c=el('div','report-card');c.append(text('strong','',String(n)),text('span','',label));stats.append(c);}
   const table=el('table','report-table'),head=el('tr');for(const h of ['Departamento','Situação','Atendimentos'])head.append(text('th','',h));table.append(head);
   for(const s of d.sectors){const row=el('tr');for(const v of [s.name,labels[s.status]||s.status,String(s.n)])row.append(text('td','',v));table.append(row);}
   target.replaceChildren(stats,text('h3','sac-subtitle','Por departamento'),table);
  }catch(e){target.replaceChildren(text('p','error',e.message));}
 }
 function renderQuick(){
  const target=$('quickList');target.replaceChildren();if(!catalog)return;
  for(const q of catalog.quick){const card=el('div','quick-card');card.append(text('h3','',q.title),text('p','',q.body));
   const controls=el('div','actions');controls.append(button('Inserir no rascunho',()=>{addToDraft(q.body);$('sacQuick').close();},!allowed||!selected));
   if(catalog.canManage&&q.id.includes('-')&&q.id.length===36)controls.append(button('Excluir',async()=>{if(!confirm('Excluir esta resposta rápida?'))return;try{await api('/api/sac/quick',{action:'delete',id:q.id});await load();renderQuick();}catch(e){showError(e);}}));
   card.append(controls);target.append(card);
  }
  $('quickForm').hidden=!catalog.canManage;
 }
 async function openQuick(){await load();renderQuick();if(!$('sacQuick').open)$('sacQuick').showModal();}
 async function triage(){
  const id=selected,ver=revision;if(!id)return;$('triageContent').replaceChildren(text('p','muted','Analisando localmente…'));$('useTriage').disabled=true;triageDraft='';$('sacTriage').showModal();
  try{const d=await api('/api/sac/conversations/'+id+'/triage',{});if(!current(id,ver)||!$('sacTriage').open)return;
   const target=$('triageContent');target.replaceChildren(text('p','', 'Departamento sugerido: '+department[d.department]),text('p','','Prioridade: '+labels[d.priority]),text('p','triage-draft',d.draft));triageDraft=d.draft;$('useTriage').disabled=!allowed;
  }catch(e){$('triageContent').replaceChildren(text('p','error',e.message));}
 }
 $('openReport').addEventListener('click',report);$('closeReport').addEventListener('click',()=>$('sacReport').close());
 $('openQuick').addEventListener('click',openQuick);$('insertQuick').addEventListener('click',openQuick);$('closeQuick').addEventListener('click',()=>$('sacQuick').close());
 $('quickForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/sac/quick',{title:$('quickName').value,body:$('quickBody').value});$('quickName').value='';$('quickBody').value='';await load();renderQuick();}catch(e){showError(e);}});
 $('triage').addEventListener('click',triage);$('closeTriage').addEventListener('click',()=>$('sacTriage').close());
 $('useTriage').addEventListener('click',()=>{addToDraft(triageDraft);$('sacTriage').close();});
 function search(){clearTimeout(timer);timer=setTimeout(()=>refresh().catch(showError),250);}
 $('tagFilter').addEventListener('input',search);
 return {clear,load,select,search,enabled:()=>!!catalog,canOperate:v=>{allowed=v;$('insertQuick').hidden=!catalog;$('triage').hidden=!catalog;$('insertQuick').disabled=!v;$('triage').disabled=!v;}};
}
