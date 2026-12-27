// Assistente virtual (administração): liga/desliga, tempo de espera, quem recebe e o que ela pode
// informar sobre o escritório. As regras de verdade ficam no servidor (ai-auto.js); aqui só a tela.
const NOMES={1:'1 minuto (só para testar)',15:'15 minutos',30:'30 minutos',60:'1 hora',120:'2 horas'};
export function createIaUI({$,api,setStatus}){
 let cfg=null,saving=false;
 function paint(){
  const off=!cfg.available;
  $('iaAviso').hidden=!off;
  $('iaLigada').checked=cfg.on;$('iaLigada').disabled=off;
  $('iaEspera').replaceChildren(...cfg.delays.map(d=>{const o=document.createElement('option');o.value=String(d);o.textContent=NOMES[d]||d+' minutos';o.selected=d===cfg.delay;return o;}));
  $('iaTeste').checked=cfg.scope!=='todos';$('iaTodos').checked=cfg.scope==='todos';
  $('iaTodos').disabled=!cfg.allowAll;$('iaTodosNota').hidden=cfg.allowAll;
  $('iaTesteNota').textContent=cfg.testNumbers===1?'1 número de teste cadastrado no servidor, mais o simulador.':cfg.testNumbers+' números de teste cadastrados no servidor, mais o simulador.';
  $('iaNome').value=cfg.name||'';
  $('iaInfo').value=cfg.info||'';count();
  $('iaUso').textContent='Respostas nas últimas 24 h: '+cfg.today+' de '+cfg.dailyMax+' (no máximo '+cfg.convMax+' por conversa).';
 }
 async function open(){
  $('iaUso').textContent='Carregando…';$('ia').showModal();
  try{cfg=await api('/api/wa/ia');paint();}catch(e){$('iaUso').textContent=e.message;}
 }
 async function save(ev){
  ev.preventDefault();if(saving||!cfg)return;saving=true;$('iaSalvar').disabled=true;
  try{
   cfg=await api('/api/wa/ia',{on:$('iaLigada').checked,scope:$('iaTodos').checked?'todos':'teste',delay:Number($('iaEspera').value),info:$('iaInfo').value,name:$('iaNome').value.trim()});
   paint();setStatus(cfg.on?'Assistente virtual ligada.':'Assistente virtual desligada.');$('ia').close();
  }catch(e){setStatus(e.message,true);}
  finally{saving=false;$('iaSalvar').disabled=false;}
 }
 function count(){const n=$('iaInfo').value.length,max=Number($('iaInfo').maxLength)||20000;$('iaConta').textContent=n.toLocaleString('pt-BR')+' de '+max.toLocaleString('pt-BR')+' caracteres';}
 function bind(){$('iaForm').addEventListener('submit',save);$('iaInfo').addEventListener('input',count);}
 return {open,bind};
}
