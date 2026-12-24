// Original FB demo model, inspired by Rito's inbox and handoff semantics.
export function initialState(){return {operator:'agent',selected:'1',filter:'all',mode:'message',conversations:[
{id:'1',name:'Condomínio Horizonte (teste)',department:'Condominial',status:'open',assigned:null,unread:2,paused:true,messages:[{direction:'in',body:'Bom dia! Podemos encaminhar os documentos da ocorrência?',time:'09:20'},{direction:'in',body:'Precisamos saber quais comprovantes enviar.',time:'09:21'}],draft:null},
{id:'2',name:'Empresa Exemplo (teste)',department:'Empresarial',status:'waiting',assigned:null,unread:1,paused:true,messages:[{direction:'in',body:'Gostaria de agendar uma reunião.',time:'09:15'}],draft:null},
{id:'3',name:'Contato fictício',department:'Recepção',status:'resolved',assigned:'agent',unread:0,paused:true,messages:[{direction:'in',body:'Obrigado pelo retorno!',time:'08:40'}],draft:null}
]};}
export function active(s){return s.conversations.find(c=>c.id===s.selected);}
export function append(c,direction,body){c.messages.push({direction,body,time:new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})});}
export function inbound(c,body){append(c,'in',body);c.unread++;c.status='open';if(c.draft)c.draft.state='stale';}
export function take(c,operator){c.assigned=operator;c.paused=true;c.status='open';}
export function makeDraft(c,operator){c.draft={body:'Bom dia! Recebemos sua mensagem. Gentileza encaminhar as informações e documentos disponíveis para que a equipe responsável possa conferir e retornar.',author:operator,state:'draft',context:c.messages.filter(m=>m.direction==='in').length};}
export function approve(c,operator){const d=c.draft;if(!d||d.state!=='draft'||operator!=='reviewer'||d.author===operator||d.context!==c.messages.filter(m=>m.direction==='in').length)return false;d.state='approved';return true;}
export function sendDraft(c){if(c.draft?.state!=='approved')return false;append(c,'out',c.draft.body);c.draft=null;return true;}
