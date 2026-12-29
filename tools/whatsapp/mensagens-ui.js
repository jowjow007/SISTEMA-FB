// Menu de cada mensagem (setinha no balão, como no WhatsApp) e a janela Encaminhar (28/12/2026).
// O que a API oficial não faz está escrito na tela: apagar e corrigir não mudam o que já está no celular do cliente.
export function createMensagensUI({$,el,icon,api,setStatus,phoneBr,initials,tone,foto,getMe,getDetail,corrigir,atualizar}){
 let menu=null,origem=null,msg=null,lista=[],marcados=new Set(),enviando=false;
 const semAssinatura=m=>m.direction==='out'?String(m.body||'').replace(/^\*[^*\n]{1,60}:\*\n?/,''):String(m.body||'');
 const FORA=new Set(['location','contacts','reaction','order','system','unsupported','unknown','sticker']);
 function fechar(volta){
  if(!menu)return;const m=menu;menu=null;m.classList.remove('aberto');setTimeout(()=>m.remove(),150);
  const b=origem&&document.querySelector('.msg-mais[data-id="'+CSS.escape(origem)+'"]');if(b){b.setAttribute('aria-expanded','false');if(volta)b.focus();}origem=null;
 }
 async function acao(caminho,ok){
  const d=getDetail();if(!d)return;
  try{await api('/api/conversations/'+d.conversation.id+'/mensagem/'+encodeURIComponent(caminho.id)+'/'+caminho.a,{});setStatus(ok);await atualizar();}catch(e){setStatus(e.message,true);}
 }
 function itens(m){
  const d=getDetail(),me=getMe(),c=d.conversation,gestao=me.manager||me.role==='admin',minha=m.author_uid===me.uid,out=[];
  const podeApagar=gestao||minha||c.assigned_uid===me.uid;
  if(m.hidden)return podeApagar?[['reabrir','Mostrar de novo',()=>acao({id:m.id,a:'desfazer'},'A mensagem voltou a aparecer.')]]:[];
  if(!FORA.has(m.kind)&&(m.kind!=='text'||m.body))out.push(['encaminhar','Encaminhar',()=>abrirEncaminhar(m)]);
  if(m.body)out.push(['copiar','Copiar texto',async()=>{try{await navigator.clipboard.writeText(semAssinatura(m));setStatus('Texto copiado.');}catch{setStatus('O navegador não deixou copiar.',true);}}]);
  if(m.direction==='out'&&m.kind==='text'&&(minha||gestao)&&['accepted','sent','delivered','read','simulated','site'].includes(m.status))out.push(['lapis','Corrigir',()=>corrigir(m,semAssinatura(m).replace(/^Correção: /,''))]);
  if(podeApagar)out.push(['lixo','Apagar da nossa tela',()=>{if(confirm('Apagar esta mensagem da tela da equipe?\n\nNo celular do cliente ela continua: a API oficial do WhatsApp não apaga mensagem já enviada.'))acao({id:m.id,a:'apagar'},'Mensagem apagada da nossa tela. No celular do cliente ela continua.');}]);
  return out;
 }
 function abrir(m,bt){
  if(origem===m.id){fechar(true);return;}fechar();const l=itens(m);if(!l.length)return;
  menu=el('div','menu-msg');menu.setAttribute('role','menu');origem=m.id;bt.setAttribute('aria-expanded','true');
  for(const[ic,rot,fn]of l){const b=el('button');b.type='button';b.setAttribute('role','menuitem');b.append(icon(ic),rot);b.addEventListener('click',()=>{fechar();fn();});menu.append(b);}
  document.body.append(menu);
  const r=bt.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
  menu.style.left=Math.max(8,Math.min(r.right-w,innerWidth-w-8))+'px';menu.style.top=(r.bottom+h+10>innerHeight?Math.max(8,r.top-h-4):r.bottom+4)+'px';
  void menu.offsetWidth;menu.classList.add('aberto');menu.querySelector('button').focus();
  menu.addEventListener('keydown',e=>{const b=[...menu.querySelectorAll('button')],i=b.indexOf(document.activeElement);
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();fechar(true);}else if(e.key==='Tab')fechar();
   else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();b[(i+(e.key==='ArrowDown'?1:-1)+b.length)%b.length].focus();}});
 }
 function botao(m){
  if(!itens(m).length)return null;
  const b=el('button','msg-mais');b.type='button';b.dataset.id=m.id;b.title='Opções da mensagem';b.setAttribute('aria-label','Opções da mensagem');b.setAttribute('aria-haspopup','menu');b.setAttribute('aria-expanded',String(origem===m.id));
  b.append(icon('seta'));b.addEventListener('click',ev=>{ev.stopPropagation();abrir(m,b);});return b;
 }
 // ---------- encaminhar ----------
 function impedimento(c){
  const me=getMe();
  if(c.status==='resolved')return 'Conversa encerrada';
  if(c.assigned_uid&&c.assigned_uid!==me.uid&&me.role!=='admin')return 'Está com '+(c.assigned_name||'outra pessoa');
  if(!c.simulated&&!c.site&&(!c.last_inbound||Date.now()-c.last_inbound>=86400000))return 'Passaram 24 h da última mensagem do contato';
  return '';
 }
 function desenhar(){
  const t=$('encBusca').value.trim().toLowerCase(),dig=t.replace(/\D/g,''),d=getDetail();
  const l=lista.filter(c=>c.id!==d?.conversation.id&&(!t||(c.name||'').toLowerCase().includes(t)||(dig&&String(c.phone).includes(dig)))).sort((a,b)=>!!impedimento(a)-!!impedimento(b));
  $('encLista').replaceChildren(...(l.length?l.map(c=>{
   const no=impedimento(c),r=el('label','enc-item'+(no?' nao':'')),ck=el('input'),av=el('span','avatar '+tone(c.name||c.phone),initials(c.name||c.phone)),tx=el('span','enc-txt');
   foto(av,c);ck.type='checkbox';ck.checked=marcados.has(c.id);ck.disabled=!!no||enviando||(!ck.checked&&marcados.size>=5);
   ck.addEventListener('change',()=>{ck.checked?marcados.add(c.id):marcados.delete(c.id);desenhar();});
   tx.append(el('strong','',c.name||phoneBr(c.phone)),el('small','',no||phoneBr(c.phone)));r.append(ck,av,tx);return r;
  }):[el('p','suave','Nenhuma conversa encontrada.')]));
  $('encEnviar').disabled=enviando||!marcados.size;$('encEnviar').lastChild.textContent=marcados.size>1?'Encaminhar ('+marcados.size+')':'Encaminhar';
 }
 async function abrirEncaminhar(m){
  msg=m;marcados=new Set();lista=[];$('encBusca').value='';$('encErro').hidden=true;
  $('encPrevia').textContent=semAssinatura(m).slice(0,220)||m.media_name||'Anexo';$('encLista').replaceChildren(el('p','suave','Carregando…'));$('encEnviar').disabled=true;
  $('encDlg').showModal();try{lista=(await api('/api/wa/list')).items;desenhar();$('encBusca').focus();}catch(e){$('encErro').textContent=e.message;$('encErro').hidden=false;}
 }
 async function enviar(ev){
  ev.preventDefault();if(enviando||!marcados.size||!msg)return;const src=getDetail()?.conversation.id;if(!src)return;
  enviando=true;desenhar();const falhas=[];let certos=0;
  for(const id of [...marcados]){
   try{await api('/api/conversations/'+src+'/mensagem/'+encodeURIComponent(msg.id)+'/encaminhar',{para:id,requestId:crypto.randomUUID()});certos++;marcados.delete(id);}
   catch(e){falhas.push((lista.find(c=>c.id===id)?.name||'Contato')+': '+e.message);}
  }
  enviando=false;
  if(falhas.length){desenhar();$('encErro').textContent=(certos?'Encaminhada para '+certos+'. ':'')+'Não foi: '+falhas.join(' · ');$('encErro').hidden=false;}
  else{$('encDlg').close();setStatus('Mensagem encaminhada para '+certos+(certos===1?' conversa.':' conversas.'));}
  atualizar().catch(()=>{});
 }
 function bind(){
  document.addEventListener('pointerdown',e=>{if(menu&&!menu.contains(e.target)&&!e.target.closest?.('.msg-mais'))fechar();});
  addEventListener('resize',()=>fechar());$('mensagens').addEventListener('scroll',()=>{if(menu)fechar();},{passive:true});
  $('encBusca').addEventListener('input',desenhar);$('encForm').addEventListener('submit',enviar);
 }
 return {bind,botao,fechar};
}
