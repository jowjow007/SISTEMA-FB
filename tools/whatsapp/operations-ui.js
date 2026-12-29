import {createGoogleUI} from './google-ui.js';
// Test-only operational center. All dynamic text goes through textContent.
export function createOperationsUI({api,el,button,setStatus,getCurrent}){
 const google=createGoogleUI({api,el,button});
 const $=id=>document.getElementById(id);
 let catalog=null,selected=null,view=0,blobUrl=null,tab='assistant';
 const depts={recepcao:'Recepção',condominial:'Condominial',empresarial:'Empresarial',contencioso:'Contencioso'};
 const segments={demo_condominio:'Condomínios fictícios',demo_empresa:'Empresas fictícias',demo_geral:'Contatos fictícios gerais'};
 const state={draft:'Aguardando revisão',approved:'Aprovada em teste',rejected:'Rejeitada',pending:'Pendente',reference_reviewed:'Referência conferida',needs_review:'Requer avaliação'};
 const error=e=>setStatus(e.message,true);
 const title=(s)=>el('h3','sac-subtitle',s);
 const note=s=>el('p','muted',s);
 const field=(name,x)=>{const l=el('label','',name);l.append(x);return l;};
 const input=(tag,props={})=>{const x=el(tag);Object.assign(x,props);return x;};
 const selectOptions=values=>{const x=el('select');x.append(...values.map(([id,label])=>new Option(label,id)));return x;};
 const isCurrent=n=>$('opsDialog').open&&n===view;
 function releasePreview(){if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null;}$('localPreview').replaceChildren();$('localMedia').value='';}
 function clear(){
  google.clear();view++;catalog=null;selected=null;
  for(const id of ['opsDialog','mediaDialog'])if($(id).open)$(id).close();
  for(const id of ['openOps','openMedia'])$(id).hidden=true;
  for(const id of ['opsContent','mediaContent','opsTabs'])$(id).replaceChildren();releasePreview();
 }
 async function load(){
  if(catalog)return;
  const epoch=getCurrent().epoch;try{const d=await api('/api/ops/catalog');if(epoch!==getCurrent().epoch)return;catalog=d;$('openOps').hidden=false;$('openMedia').hidden=!selected;}catch{/* core SAC remains usable until ops deployed */}
 }
 function select(id){selected=id;$('openMedia').hidden=!id||!catalog;if($('mediaDialog').open)$('mediaDialog').close();}
 function submitForm(fields,label,fn){
   const f=el('form','ops-form');f.append(...fields);const save=button(label,()=>{});save.type='submit';save.className='primary';f.append(save);
   f.addEventListener('submit',async e=>{e.preventDefault();save.disabled=true;try{await fn();}catch(e){error(e);}finally{save.disabled=false;}});
   return f;
 }
 async function render(name){
  if(name!=='google')google.clear();
  const n=++view;tab=name;const t=$('opsContent');t.replaceChildren(note('Carregando…'));
  for(const b of $('opsTabs').children)b.classList.toggle('active',b.dataset.tab===name);
  try{
   if(name==='assistant'){
    const scenario=selectOptions(catalog.scenarios.map(s=>[s.id,s.title])),out=el('div','ops-transcript');
    const start=button('Iniciar simulação',async()=>{start.disabled=true;try{const d=await api('/api/ops/assistant',{scenario:scenario.value});if(!isCurrent(n))return;
      out.replaceChildren(el('p','', 'Departamento: '+depts[d.department]+' · Prioridade: '+(d.priority==='urgente'?'Urgente':'Normal')));
      const next=button('Avançar conversa',()=>{},false),stop=button('Assumir atendimento',()=>{next.disabled=true;stop.disabled=true;out.append(note('Simulação interrompida: atendimento humano assumido. Nenhum envio.'));});
      let pos=0;const append=()=>{const msg=d.turns[pos++];if(msg){const b=el('div','ops-turn '+(msg.speaker==='Assistente'?'assistant':''));b.append(el('strong','',msg.speaker),el('p','',msg.text));out.insertBefore(b,controls);}if(pos>=d.turns.length){next.disabled=true;stop.disabled=true;out.append(note('Simulação concluída. Nenhum envio real ou reunião agendada.'));}};
      next.addEventListener('click',append);const controls=el('div','actions');controls.append(next,stop);out.append(controls);append();
     }catch(e){error(e);}finally{start.disabled=false;}});
    t.replaceChildren(title('Assistente virtual'),note('Cenários fictícios predefinidos, sem chamadas externas. Pode interromper a qualquer momento.'),field('Cenário',scenario),start,out);
   }else if(name==='campaigns'){
    const [campaigns,templates]=await Promise.all([api('/api/ops/campaigns'),api('/api/ops/templates')]);if(!isCurrent(n))return;
    t.replaceChildren(title('Campanhas e modelos'),note('Planejamento com segmentos exclusivamente fictícios. Nenhum destinatário real, disparo ou aprovação de modelo pela Meta.'));
    const templateTitle=input('input',{maxLength:80,required:true}),templateBody=input('textarea',{maxLength:2000,rows:3,required:true});
    if(catalog.canManage)t.append(title('Criar modelo de mensagem'),submitForm([field('Nome',templateTitle),field('Texto fictício',templateBody)],'Salvar modelo',async()=>{await api('/api/ops/templates',{title:templateTitle.value,body:templateBody.value});await render(name);}));
    const ctitle=input('input',{maxLength:80,required:true}),body=input('textarea',{maxLength:2000,rows:4,required:true}),seg=selectOptions(catalog.segments.map(x=>[x,segments[x]]));
    if(catalog.canManage){const tmpl=selectOptions([['','Escolha um modelo (opcional)'],...templates.items.map(x=>[x.id,x.title])]);tmpl.addEventListener('change',()=>{const m=templates.items.find(x=>x.id===tmpl.value);if(m)body.value=m.body;});
      t.append(title('Planejar campanha'),submitForm([field('Modelo',tmpl),field('Título',ctitle),field('Segmento de teste',seg),field('Mensagem fictícia',body)],'Criar rascunho',async()=>{await api('/api/ops/campaigns',{title:ctitle.value,body:body.value,segment:seg.value});await render(name);}));
    }
    t.append(title('Campanhas salvas'));
    if(!campaigns.items.length)t.append(note('Nenhuma campanha de teste cadastrada.'));
    for(const c of campaigns.items){const card=el('div','quick-card'),preview=el('div','ops-transcript');card.append(el('h3','',c.title),note(state[c.state]+' · '+segments[c.segment]+' · '+c.recipientCount+' destinatários fictícios'),el('p','',c.body));
     const controls=el('div','actions');
     controls.append(button('Simular prévia',async()=>{try{const d=await api('/api/ops/campaigns/'+c.id+'/preview',{});if(!isCurrent(n))return;preview.replaceChildren(note('Prévia sem envio'),...d.rows.map(row=>el('p','',row.label+' — '+row.body)));}catch(e){error(e);}}));
     if(catalog.canReview&&c.state==='draft'&&c.created_by!==catalog.uid){for(const [label,s] of [['Aprovar','approved'],['Rejeitar','rejected']])controls.append(button(label,async()=>{try{await api('/api/ops/campaigns/'+c.id+'/review',{state:s});await render(name);}catch(e){error(e);}}));}
     card.append(controls,preview);t.append(card);}
   }else if(name==='channels'){
    const d=await api('/api/ops/catalog');if(!isCurrent(n))return;catalog=d;
    t.replaceChildren(title('Canais de atendimento'),note('Somente o WhatsApp do financeiro está conectado (API oficial da Meta). Canais adicionais são representações fictícias, sem registro de telefone ou credencial.'));
    for(const c of d.channels){const card=el('div','quick-card');card.append(el('h3','',c.name),note(depts[c.department]+' · '+(c.mode==='test'?(c.configured?(d.integrations.sending?'Webhook configurado; envio pela equipe':'Webhook configurado; envio desativado'):'Configuração pendente'):'Canal simulado, não conectado')));t.append(card);}
    if(d.canManage){const label=input('input',{maxLength:60,required:true,placeholder:'Ex.: Canal empresarial fictício'}),dep=selectOptions(Object.entries(depts));t.append(title('Adicionar canal fictício'),submitForm([field('Nome do canal',label),field('Departamento',dep)],'Adicionar canal',async()=>{await api('/api/ops/channels',{name:label.value,department:dep.value});await render(name);}));}
   }else if(name==='meta'){
    const d=await api('/api/meta-check');if(!isCurrent(n))return;
    t.replaceChildren(title('Diagnóstico WhatsApp'),note('Somente consulta e contagem de mensagens do número autorizado. Não envia mensagens nem mostra credenciais.'));
    const rows=[['Ambiente e número',d.configured?'Confirmados':'Configuração pendente'],['Credencial de envio no Worker',d.credential?'Configurada':'Pendente — META_ACCESS_TOKEN'],['Saúde Meta',({available:'Disponível',limited:'Disponível com limitação (ex.: nome em análise)',blocked_or_unverified:'Bloqueio ou identidade não confirmada',unavailable:'Consulta indisponível',not_checked:'Aguardando credencial'})[d.graph]],['Inscrição do aplicativo',({confirmed:'Confirmada',not_confirmed:'Não confirmada',unavailable:'Consulta indisponível',not_checked:'Aguardando credencial'})[d.subscription]],['Mensagens recebidas (identificador Meta)',String(d.inbound)],['Janela de resposta',d.windowOpen?'Aberta':'Sem entrada recente confirmada'],['Envio autorizado no Worker',d.sending?'Habilitado':'Desativado'],['Mensagens enviadas / entregues',d.outbound+' / '+d.delivered]];
    for(const [label,value] of rows){const card=el('div','ops-integration');card.append(el('strong','',label),note(value));t.append(card);}
    let g=null;try{g=await api('/api/ig-check');}catch{/* servidor ainda sem este diagnóstico */}if(!isCurrent(n))return;
    if(g){
     const AVISO={aceito:'Mensagem aceita',assinatura_invalida:'Chegou, mas a assinatura da Meta não confere',outra_conta:'Chegou para outra conta do Instagram',formato_diferente:'Chegou mensagem em formato que o sistema não reconhece',eco:'Cópia do que o escritório enviou (não entra)',sem_mensagem:'Aviso sem mensagem (ex.: visualização)'};
     const CONTA={confirmada:'Confirmada pela Meta',outra:'A chave é de outra conta',recusada:'A Meta recusou a chave'+(g.codigo?' (código '+g.codigo+')':''),sem_resposta:'A Meta não respondeu',nao_consultada:'Chave ainda não cadastrada'};
     const ASSINA={confirmada:'Ligada para mensagens',sem_messages:'Ligada, mas sem o campo messages',nenhuma:'Nenhuma ligação ativa',sem_consulta:'A Meta não permite consultar por aqui',sem_resposta:'A Meta não respondeu',nao_consultada:'Não consultada'};
     t.append(title('Diagnóstico Instagram'),note('Conta os avisos que a Meta mandou, sem guardar texto, nome nem perfil de ninguém.'));
     for(const [label,value] of [['Recebimento no servidor',g.recebe?'Ligado':'Desligado'],['Conta e chave',CONTA[g.conta]||g.conta],['Ligação do aplicativo com a conta',ASSINA[g.assinatura]||g.assinatura],['Mensagens recebidas no FB SAC',String(g.mensagens)],...(g.avisos.length?g.avisos.map(a=>[AVISO[a.tipo]||a.tipo,a.total+' · último em '+new Date(a.ultimo).toLocaleString('pt-BR')+(a.formato?' · '+a.formato:'')]):[['Avisos da Meta','Nenhum aviso chegou ao servidor até agora']])]){const card=el('div','ops-integration');card.append(el('strong','',label),note(value));t.append(card);}
    }
    t.append(button('Atualizar diagnóstico',()=>render('meta')));
   }else if(name==='google'){
    await google.render(t,()=>isCurrent(n));
   }else{
    const d=await api('/api/ops/catalog');if(!isCurrent(n))return;
    t.replaceChildren(title('Integrações'),note('Estado configurado nesta homologação, sem consultar serviços externos.'));
    const list=[['WhatsApp Meta',d.integrations.meta],['Envio pela equipe',d.integrations.sending?'Habilitado (janela de 24 h da Meta)':'Desativado'],['IA nas conversas','Desativada'],['Gemini — laboratório fictício',d.integrations.geminiLab?'Habilitado':'Desativado'],['Google Drive',d.integrations.drive],['Agenda externa',d.integrations.calendar],['Anexos',d.integrations.media]];
    for(const [name,value] of list){const card=el('div','ops-integration');card.append(el('strong','',name),note(value));t.append(card);}
   }
  }catch(e){if(isCurrent(n))t.replaceChildren(el('p','error',e.message));}
 }
 async function open(){
  await load();if(!catalog)return;
  const names=[['assistant','Assistente'],...(catalog.canManage||catalog.canReview?[['campaigns','Campanhas']]:[]),['channels','Canais'],...(getCurrent().me?.role==='admin'?[['meta','Diagnóstico'],['google','Google Drive e Agenda']]:[]),['integrations','Integrações']];
  $('opsTabs').replaceChildren(...names.map(([id,label])=>{const b=button(label,()=>render(id));b.dataset.tab=id;return b;}));$('opsDialog').showModal();await render(names.some(x=>x[0]===tab)?tab:'assistant');
 }
 async function openMedia(){
  const id=selected,epoch=getCurrent().epoch;if(!id)return;if(!$('mediaDialog').open)$('mediaDialog').showModal();
  const t=$('mediaContent');t.replaceChildren(note('Carregando referências…'));
  try{const data=await api('/api/ops/conversations/'+id+'/media');if(selected!==id||epoch!==getCurrent().epoch||!$('mediaDialog').open)return;
   t.replaceChildren();if(!data.items.length)t.append(note('Nenhuma mídia referenciada neste atendimento.'));
   for(const m of data.items){const card=el('div','quick-card');card.append(el('h3','',({image:'Imagem',audio:'Áudio',document:'Documento',video:'Vídeo',sticker:'Figurinha'}[m.kind]||m.kind)),note(new Date(m.created_at).toLocaleString('pt-BR')+' · '+state[m.state]),el('p','',m.body||'Sem legenda'));
    if(data.canReview){const s=selectOptions([['pending',state.pending],['reference_reviewed',state.reference_reviewed],['needs_review',state.needs_review]]);s.value=m.state;card.append(field('Avaliação da referência',s),button('Registrar',async()=>{try{await api('/api/ops/conversations/'+id+'/media',{id:m.id,state:s.value});if(selected===id&&epoch===getCurrent().epoch){setStatus('Referência registrada. O arquivo não foi baixado nem verificado.');await openMedia();}}catch(e){error(e);}}));}
    t.append(card);}
  }catch(e){if(selected===id)t.replaceChildren(el('p','error',e.message));}
 }
 $('localMedia').addEventListener('change',()=>{
  const f=$('localMedia').files?.[0];if(blobUrl){URL.revokeObjectURL(blobUrl);blobUrl=null;}$('localPreview').replaceChildren();if(!f)return;
  const allowed=['image/png','image/jpeg','image/webp','audio/mpeg','audio/ogg','audio/wav','application/pdf'];
  if(f.size>10*1024*1024||!allowed.includes(f.type)){ $('localPreview').append(el('p','error','Formato ou tamanho não permitido.'));return;}
  $('localPreview').append(note(f.name+' · '+Math.ceil(f.size/1024)+' KB · '+f.type));
  if(f.type==='application/pdf'){$('localPreview').append(note('PDF identificado. Conteúdo não executado nem carregado; conferência documental permanece manual.'));return;}
  blobUrl=URL.createObjectURL(f);const x=el(f.type.startsWith('image/')?'img':'audio','local-media');x.src=blobUrl;if(x.tagName==='AUDIO')x.controls=true;else x.alt='Prévia local da imagem de teste';$('localPreview').append(x);
 });
 $('openOps').addEventListener('click',open);$('closeOps').addEventListener('click',()=>$('opsDialog').close());$('opsDialog').addEventListener('close',()=>{google.clear();view++;$('opsContent').replaceChildren();});
 $('openMedia').addEventListener('click',openMedia);$('closeMedia').addEventListener('click',()=>$('mediaDialog').close());$('mediaDialog').addEventListener('close',()=>{releasePreview();$('mediaContent').replaceChildren();});
 return {load,clear,select};
}
