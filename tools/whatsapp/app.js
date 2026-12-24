import {initialState,active,append,inbound,take,makeDraft,approve,sendDraft} from './model.js';
const s=initialState(), $=id=>document.getElementById(id);
const el=(tag,cls,content)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(content!==undefined)n.textContent=content;return n;};
function button(label,handler,cls){const b=el('button',cls,label);b.type='button';b.addEventListener('click',handler);return b;}
function detail(label,value){const d=el('div','detail-row');d.append(el('strong','',label),el('div','',value));return d;}
function render(){
 const c=active(s),term=$('search').value.toLowerCase(),dept=$('dept').value;
 const metrics=[['Abertos',s.conversations.filter(x=>x.status!=='resolved').length],['Aguardando',s.conversations.filter(x=>x.status==='waiting').length],['Revisão',s.conversations.filter(x=>x.draft?.state==='draft').length]];
 $('metrics').replaceChildren(...metrics.map(([label,count])=>{const x=el('div','metric');x.append(el('b','',count),el('span','',label));return x;}));
 $('filters').replaceChildren(...[['all','Todos'],['mine','Meus'],['waiting','Fila'],['resolved','Resolvidos']].map(([key,label])=>button(label,()=>{s.filter=key;render();},s.filter===key?'active':'')));
 const list=s.conversations.filter(x=>(!dept||dept===x.department)&&(s.filter==='all'||s.filter==='mine'&&x.assigned===s.operator||s.filter==='waiting'&&x.status==='waiting'||s.filter==='resolved'&&x.status==='resolved')&&(!term||(x.name+' '+x.messages.map(m=>m.body).join(' ')).toLowerCase().includes(term)));
 $('inbox').replaceChildren(...list.map(x=>{const b=button('',()=>{s.selected=x.id;x.unread=0;render();},'contact'+(x.id===s.selected?' active':''));const txt=el('span');txt.append(el('span','',x.name),el('span','preview',x.messages.at(-1)?.body||''));b.append(el('span','avatar',x.name.slice(0,2).toUpperCase()),txt,el('span',x.unread?'count':'',x.unread||''));return b;}));
 const head=$('threadHead');head.replaceChildren(el('div','avatar',c.name.slice(0,2).toUpperCase()));
 const name=el('div');name.append(el('h2','',c.name),el('p','muted',c.department+' · '+(c.status==='resolved'?'Resolvido':c.assigned?'Em atendimento':'Sem responsável')));head.append(name);
 head.append(button(c.assigned===s.operator?'Soltar':'Assumir',()=>{if(c.assigned===s.operator){c.assigned=null;c.status='waiting';}else take(c,s.operator);render();},'right'));
 const tl=$('timeline');tl.replaceChildren(...c.messages.map(m=>{const b=el('div','bubble '+m.direction,m.body);b.append(el('small','',m.direction==='note'?'Nota privada · '+m.time:m.time));return b;}));tl.scrollTop=tl.scrollHeight;
 $('details').replaceChildren(detail('Cliente',c.name),detail('Responsável',c.assigned==='agent'?'Atendente de teste':c.assigned==='reviewer'?'Advogado revisor':'Não atribuído'),detail('IA','Pausada (modo de teste)'));
 const select=el('select');for(const dep of ['Recepção','Condominial','Empresarial','Contencioso']){const o=el('option','',dep);o.selected=dep===c.department;select.append(o);}select.addEventListener('change',()=>{c.department=select.value;render();});const row=detail('Transferir para','');row.append(select);$('details').append(row,button(c.status==='resolved'?'Reabrir':'Finalizar atendimento',()=>{c.status=c.status==='resolved'?'open':'resolved';render();}));
 const ap=$('approval');ap.replaceChildren();
 if(c.draft){const d=c.draft,card=el('div','approval');card.append(el('p','',d.body),el('p','muted',({draft:'Pendente de segunda pessoa',approved:'Aprovada',stale:'Contexto alterado — gere nova sugestão',rejected:'Rejeitada'})[d.state]||d.state));
 const a=el('div','actions');if(d.state==='draft'){const b=button('Aprovar',()=>{approve(c,s.operator);render();},'primary');b.disabled=s.operator!=='reviewer'||d.author===s.operator;a.append(b,button('Rejeitar',()=>{d.state='rejected';render();}));}if(d.state==='approved')a.append(button('Enviar simulação',()=>{sendDraft(c);render();},'primary'));card.append(a);ap.append(card);}else ap.append(el('p','muted','Nenhuma sugestão pendente.'));
 $('hint').textContent=s.mode==='note'?'Nota interna — não enviada ao contato.':'Mensagens não são enviadas ao WhatsApp.';
 $('send').textContent=s.mode==='note'?'Salvar nota':'Enviar simulação';
}
$('search').addEventListener('input',render);$('dept').addEventListener('change',render);$('operator').addEventListener('change',e=>{s.operator=e.target.value;render();});
$('simulate').addEventListener('click',()=>{inbound(active(s),'Nova mensagem de teste: segue uma informação complementar.');render();});
$('quick').addEventListener('click',()=>{$('body').value='Bom dia! Recebemos sua mensagem e retornaremos assim que possível.';$('body').focus();});
$('suggest').addEventListener('click',()=>{makeDraft(active(s),s.operator);render();});
$('note').addEventListener('click',()=>{s.mode=s.mode==='note'?'message':'note';render();$('body').focus();});
$('composer').addEventListener('submit',e=>{e.preventDefault();const body=$('body').value.trim();if(!body)return;append(active(s),s.mode==='note'?'note':'out',body);$('body').value='';s.mode='message';render();});
render();
