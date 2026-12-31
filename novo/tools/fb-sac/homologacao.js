// FB SAC — atendimento WhatsApp no padrão do Rito (MIT; ver workers/whatsapp/NOTICE.md).
// Resposta direta pelo atendente, sem aprovação por segunda pessoa (26/12/2026).
// Todo conteúdo dinâmico entra por textContent/nós de texto; nada vira HTML.
import {createSacUI} from './sac-ui.js';
import {createMediaUI,createRecorder,ACCEPT,fileType,fmtSize} from './midia-ui.js';
import {createHistoryUI} from './historico-ui.js';
import {createIaUI} from './ia-ui.js';
import {createAtendimentosUI} from './atendimentos-ui.js';
import {createMensagensUI} from './mensagens-ui.js';
const $=id=>document.getElementById(id);
const el=(tag,cls,body)=>{const e=document.createElement(tag);e.className=cls||'';if(body!==undefined)e.textContent=body;return e;};
const SVGNS='http://www.w3.org/2000/svg';
const icon=(name,cls='')=>{const s=document.createElementNS(SVGNS,'svg');s.setAttribute('class',('i '+cls).trim());s.setAttribute('aria-hidden','true');const u=document.createElementNS(SVGNS,'use');u.setAttribute('href','#i-'+name);s.append(u);return s;};
const ESCRITORIO='Fonseca e Braga';
const ROLE={admin:'Administração',supervisor:'Gestão',agent:'Atendimento',reviewer:'Atendimento'};
const TABS=[['aguardando','Fila'],['minhas','Meus'],['abertas','Abertas'],['resolvidas','Fim']];
const KIND={image:'Imagem',video:'Vídeo',audio:'Áudio',document:'Documento',sticker:'Figurinha',location:'Localização',contacts:'Contato',reaction:'Reação',call:'Ligação',interactive:'Resposta de botão',button:'Resposta de botão',unknown:'Mensagem que o WhatsApp não entregou ao sistema',unsupported:'Mensagem que o WhatsApp não entregou ao sistema'};
const SEM_ENTREGA=new Set(['unknown','unsupported']);
// Motivos mais comuns de recusa da Meta, em português simples.
const META_ERRO={
 130497:'A Meta não deixa este número mandar mensagem para clientes deste país. Acontece com o número de teste da Meta; com o número do escritório registrado, isso não deve ocorrer.',
 131030:'O celular do cliente não está na lista de destinatários permitidos do número de teste (painel da Meta → WhatsApp → Configuração da API → Para).',
 131047:'Passaram 24 h da última mensagem do cliente: o WhatsApp só deixa responder com modelo aprovado.',
 131026:'O WhatsApp não conseguiu entregar: o número pode não ter WhatsApp ou o aplicativo do cliente está desatualizado.',
 131056:'Muitas mensagens seguidas para o mesmo cliente. Espere um pouco antes de tentar de novo.',
 131031:'A conta do WhatsApp da empresa está bloqueada na Meta.',
 133010:'O número do escritório ainda não está registrado na API da Meta.',
 190:'O acesso do sistema à Meta venceu ou foi revogado (token).',
 131000:'Erro interno da Meta. Tente de novo mais tarde.'
};
const metaErro=code=>META_ERRO[code]||'A Meta recusou a mensagem (código '+code+').';
// Aba do portal (27/12/2026): quem não tem a aba liberada vê o motivo; a tela nunca desconecta o portal.
const SEM_ACESSO='Seu usuário ainda não tem acesso ao FB SAC. Peça ao administrador para liberar a aba FB SAC no seu cadastro.';
const STATUS={pending:'Enviando…',accepted:'Aceita pela API',sent:'Enviada',delivered:'Entregue',read:'Lida',simulated:'Simulada · não sai do sistema',site:'Enviada ao site'};
const EXEMPLOS=['Oi, como está o andamento do meu processo?','Recebi uma notificação do condomínio e preciso falar com um advogado','Quanto custa uma consulta para revisar um contrato?','Pode me mandar o boleto dos honorários deste mês?','Quero falar com uma pessoa da equipe'];

let settings,auth,firebase,sac;
let me=null,meta=null,items=[],selected=null,detail=null;
let view='abertas',sector='todos',mode='mensagem',busy=false,polling=false,denovo=false,epoch=0,selEpoch=0,newColor=null,searchTimer=null;
let quick=[],quickLoaded=false,quickOffice=false,editingQuick=null,barMatches=[];
let labCases=[],labProviders=[],labEnabled=false,labGeneration=0,labBusy=false;
let media=null,recorder=null,anexo=null,recording=false;
// Conversa longa (ex.: histórico do celular antigo): 100 mensagens e "Ver mensagens anteriores".
let limite=100,keepScroll=null,antigas=null,hist=null,ia=null,atend=null,editSector=null,msgs=null,corrigindo=null;
// Mensagens que já aparecem na tela enquanto o servidor confirma (31/12/2026), por conversa; e a última cópia de cada conversa
// aberta, para voltar nela sem "Carregando…". Só na memória desta página; saem ao trocar de conta.
const saindo=new Map(),vistas=new Map();
const FILE_KINDS=new Set(['image','sticker','audio','video','document']);

function setStatus(msg,error=false){
 if($('app').hidden){$('loginStatus').textContent=msg||'';$('loginStatus').hidden=!msg;return;}
 const s=$('status');$('statusText').textContent=msg||'';s.classList.toggle('erro',!!error);s.hidden=!msg;
 clearTimeout(setStatus.t);if(msg&&!error)setStatus.t=setTimeout(()=>{s.hidden=true;},6000);
}
async function api(path,body){
 const user=auth.currentUser;if(!user)throw new Error('Sessão encerrada.');
 const token=await user.getIdToken();
 const r=await fetch(settings.apiOrigin+path,{headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(30000)});
 let data;try{data=await r.json();}catch{throw new Error('O servidor não respondeu corretamente.');}
 if(!r.ok){const msg=settings.portal&&r.status===403&&data.error==='Acesso não autorizado'?SEM_ACESSO:data.error||(data.code?metaErro(data.code):data.state==='uncertain'?'Envio incerto: não reenvie antes de conferir.':'Falha na operação.');const err=new Error(msg);err.status=r.status;throw err;}
 return data;
}
function button(label,fn,disabled=false){const b=el('button','',label);b.type='button';b.disabled=disabled;b.addEventListener('click',fn);return b;}

// ---------- formatação (como no Rito) ----------
function initials(n){
 const parts=String(n||'').replace(/\([^)]*\)/g,' ').replace(/[^\p{L}\s]/gu,' ').trim().split(/\s+/).filter(Boolean);
 if(!parts.length)return (String(n||'').trim().slice(0,2)||'??').toUpperCase();
 return parts.length===1?parts[0].slice(0,2).toUpperCase():(parts[0][0]+parts.at(-1)[0]).toUpperCase();
}
function tone(seed){let h=0;for(const ch of String(seed))h=(h*31+ch.charCodeAt(0))>>>0;return 'tom'+(h%6);}
function avatar(target,name,c){target.textContent=initials(name);target.className='avatar '+tone(name);target.style.backgroundImage='';foto(target,c);}
// Foto do contato, colocada pela equipe (a API oficial do WhatsApp só entrega o nome). A lista manda só a versão; a imagem
// é buscada uma vez por contato e fica na memória.
const fotos=new Map();
function foto(target,c){
 if(!c?.foto){delete target.dataset.foto;return;}
 const k=c.contact_id+':'+c.foto;target.dataset.foto=k;
 const por=d=>{if(target.dataset.foto!==k)return;target.textContent='';target.classList.add('com-foto');target.style.backgroundImage='url("'+d+'")';};
 let f=fotos.get(k);if(typeof f==='string'){por(f);return;}
 if(!f){f=api('/api/conversations/'+c.id+'/foto').then(r=>{fotos.set(k,r.data);return r.data;});fotos.set(k,f);f.catch(()=>setTimeout(()=>fotos.delete(k),30000));}
 f.then(por).catch(()=>{});
}
async function mudarFoto(origem,ajustar){
 const c=detail?.conversation,id=selected;if(!c||!origem||!window.FBRecorteFoto)return;
 try{
  const d=await window.FBRecorteFoto.abrir(origem,{lado:200,qualidade:ajustar?.9:.84});if(!d||id!==selected)return;
  await api('/api/conversations/'+id+'/foto',{foto:d});setStatus('Foto do contato salva.');await refresh();
 }catch(e){setStatus(e.message,true);}
}
function phoneBr(p){
 const d=String(p||'').replace(/\D/g,'');
 if(d.length===13&&d.startsWith('55'))return '+55 ('+d.slice(2,4)+') '+d.slice(4,9)+'-'+d.slice(9);
 if(d.length===12&&d.startsWith('55'))return '+55 ('+d.slice(2,4)+') '+d.slice(4,8)+'-'+d.slice(8);
 if(d.length===11)return '('+d.slice(0,2)+') '+d.slice(2,7)+'-'+d.slice(7);
 if(d.length===10)return '('+d.slice(0,2)+') '+d.slice(2,6)+'-'+d.slice(6);
 return String(p||'');
}
const firstName=n=>String(n||'').replace(/[*_~]/g,'').replace(/^((dr|dra|sr|sra)\.?\s+)+/i,'').trim().split(/\s+/)[0]||'Equipe';
const clock=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
function shortTime(t){if(!t)return '';const d=new Date(t);return d.toDateString()===new Date().toDateString()?clock(t):d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'});}
function dayLabel(t){const d=new Date(t),today=new Date(),y=new Date(Date.now()-86400000);if(d.toDateString()===today.toDateString())return 'Hoje';if(d.toDateString()===y.toDateString())return 'Ontem';return d.toLocaleDateString('pt-BR',{day:'2-digit',month:'long',year:d.getFullYear()===today.getFullYear()?undefined:'numeric'});}
function waitText(t){const min=Math.max(0,Math.floor((Date.now()-t)/60000));if(min<1)return 'agora';if(min<60)return min+' min';const h=Math.floor(min/60);return h<24?h+' h':Math.floor(h/24)+' d';}
// *negrito* _itálico_ ~riscado~ (formatação do WhatsApp), sem HTML.
function waText(text){
 const frag=document.createDocumentFragment(),re=/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g;let last=0,m;
 while((m=re.exec(text))){if(m.index>last)frag.append(text.slice(last,m.index));frag.append(el(m[0][0]==='*'?'strong':m[0][0]==='_'?'em':'s','',m[0].slice(1,-1)));last=m.index+m[0].length;}
 if(last<text.length)frag.append(text.slice(last));return frag;
}
const selo=(cls,label,ico)=>{const s=el('span','selo '+cls);if(ico)s.append(icon(ico));s.append(label);return s;};
const open=c=>c.status!=='resolved';
const dept=id=>meta?.departments.find(d=>d.id===id);

// Fita neon por canal (31/12/2026): uma linha fina acesa por dentro da borda da página. WhatsApp verde, site azul, Instagram rosa;
// sem conversa aberta, Financeiro e Atendimento são WhatsApp e Site/Instagram fica sem fita.
const canalDe=c=>c?.site?'site':c?.instagram?'instagram':'whats';
function pintarCanal(c){const k=c?canalDe(c):numero==='canais'?'':'whats',r=document.documentElement;if(k)r.dataset.canal=k;else delete r.dataset.canal;}
// Selo do canal, em todas as conversas (a de teste já tem o selo dela).
const SELO_CANAL={whats:['whats','WhatsApp'],site:['site','Site'],instagram:['instagram','Instagram']};
const seloCanal=c=>selo(...SELO_CANAL[canalDe(c)],'msg');

// ---------- lista ----------
function inSector(c){return sector==='todos'||c.department_id===sector;}
function inView(c,v=view){return v==='aguardando'?open(c)&&!c.assigned_uid:v==='minhas'?open(c)&&c.assigned_uid===me.uid:v==='abertas'?open(c):!open(c);}
// 28/12/2026 (pedido dele): a linha de setores saiu da tela para a caixa de conversas subir. Os setores ficam no menu ☰
// (o marcado é o que está filtrando), junto com Números, Testar atendimento e Avisos aos clientes; filtrando um setor,
// o chip no alto da lista mostra qual é e volta para todos.
function renderSectors(){
 if(sector!=='todos'&&!dept(sector))sector='todos';
 const ligado=numeroLigado(numero),nodes=[];
 const radio=(rot,qtd,cor,on,fn)=>{const b=el('button');b.type='button';b.dataset.mi='';b.dataset.glRot=rot;b.setAttribute('role','menuitemradio');b.setAttribute('aria-checked',on?'true':'false');
  const p=el('span','ponto'+(cor?'':' todos'));if(cor)p.style.background=cor;b.dataset.ponto=cor||'todos';
  b.append(p,el('span','mi-rot',rot),el('span','qtd',String(qtd)),icon('certo','marca'));b.addEventListener('click',fn);return b;};
 const acao=(ico,rot,fn)=>{const b=el('button');b.type='button';b.dataset.mi='';b.setAttribute('role','menuitem');b.append(icon(ico),rot);b.addEventListener('click',fn);return b;};
 if(ligado){
  nodes.push(el('div','menu-rot','Setores'));
  const todos=radio('Todos os setores',items.filter(open).length,'',sector==='todos',()=>{sector='todos';renderAll();});todos.dataset.grupo='Setores';nodes.push(todos);
  for(const d of meta.departments)nodes.push(radio(d.name,items.filter(c=>open(c)&&c.department_id===d.id).length,d.color,sector===d.id,()=>{sector=d.id;renderAll();}));
  if(me.role==='admin'){const d=dept(sector);if(d)nodes.push(acao('lapis','Editar o setor '+d.name,()=>toggleNewSector(d)));nodes.push(acao('mais','Novo setor',()=>toggleNewSector()));}
 }
 $('menuSetores').replaceChildren(...nodes);
 $('miNumeros').replaceChildren(icon('phone'),'Números'+(meta.numbers.length>1?' ('+meta.numbers.length+')':''));
 $('miTestar').hidden=!meta.simulator;
 const d=ligado?dept(sector):null,sa=$('setorAtivo');sa.hidden=!d;sa.replaceChildren();
 if(d){const p=el('span','ponto');p.style.background=d.color;sa.append(p,el('span','','Setor: '+d.name),icon('x'));sa.title='Mostrar todos os setores';sa.setAttribute('aria-label','Filtrando o setor '+d.name+'. Mostrar todos os setores');}
}
function renderTabs(){
 const base=items.filter(inSector);
 $('abas').replaceChildren(...TABS.map(([id,label])=>{const b=el('button',view===id?'ativo':'',label+' ('+base.filter(c=>inView(c,id)).length+')');b.type='button';b.setAttribute('role','tab');b.setAttribute('aria-selected',String(view===id));b.addEventListener('click',()=>{view=id;renderAll();});return b;}));
}
function preview(c){const p=c.last_body||(c.last_kind&&c.last_kind!=='text'?'📎 '+(KIND[c.last_kind]||'Anexo'):'Sem mensagens');return p.replace(/\s+/g,' ');}
function card(c){
 const b=el('button','cartao'+(c.id===selected?' sel':''));b.type='button';
 const av=el('span');avatar(av,c.name||c.phone,c);
 const body=el('div','cartao-corpo'),line=el('div','cartao-linha'),chips=el('div','cartao-selos');
 line.append(el('span','cartao-nome',c.name||phoneBr(c.phone)),el('span','cartao-hora',shortTime(c.last_at||c.updated_at)));
 if(c.simulated)chips.append(selo('teste','Teste','cel'));
 else chips.append(seloCanal(c));
 const d=dept(c.department_id);if(d){const s=el('span','selo setor'),dot=el('span','ponto');dot.style.background=d.color;s.append(dot,d.name);chips.append(s);}
 if(open(c)&&c.last_dir==='in')chips.append(selo('vez','Sua vez · '+waitText(c.last_at),'relogio'));
 if(c.assigned_uid)chips.append(selo('cinza',c.assigned_uid===me.uid?'Com você':(c.assigned_name||'Com a equipe')));
 if(c.priority==='urgente'||c.priority==='alta')chips.append(selo(c.priority,c.priority==='urgente'?'Urgente':'Alta'));
 if(c.unread>0&&c.id!==selected)chips.append(el('span','naolidas',c.unread>99?'99+':String(c.unread)));
 body.append(line,el('p','cartao-previa',preview(c)),chips);b.append(av,body);
 b.addEventListener('click',()=>select(c.id));
 return b;
}
function renderList(){
 const list=items.filter(c=>inSector(c)&&inView(c));
 if(!list.length){
  const v=el('div','lista-vazia');v.append(icon('caixa'),el('div','',$('busca').value.trim()?'Nenhuma conversa com essa busca.':numero==='atendimento'&&!numeroLigado(numero)?'Nada nos últimos 45 dias. Busque pelo nome, número ou assunto para ver as mais antigas.':'Nenhuma conversa nesta fila.'));
  if(meta.simulator&&numero!=='canais'){const b=el('button','chip');b.type='button';b.append(icon('cel'),'Simular mensagem de cliente');b.addEventListener('click',openSimulator);v.append(b);}
  $('conversas').replaceChildren(v);return;
 }
 $('conversas').replaceChildren(...list.map(card));
}
function renderConnection(){
 const n=meta.numbers[0],p=$('conexao');
 if(numero==='canais'){p.className='pill-conexao';p.dataset.st='';p.textContent='Chat do site e Instagram';return;}
 if(numero==='atendimento'&&!numeroLigado(numero)){p.className='pill-conexao alerta';p.dataset.st='espera';p.textContent=numeroAberto(numero)?'Atendimento · só histórico':'Atendimento · ainda no Digisac';return;}
 p.className='pill-conexao '+(n?.connected&&n.sending?'ok':'alerta');p.dataset.st=n?.connected&&n.sending?'ok':'erro';
 p.textContent=!n?.connected?'WhatsApp desconectado':n.sending?'Conectado · API oficial da Meta':'Conectado · envio desativado';
}
// Número (27/12/2026): Cobrança (Financeiro desde 28/12) = o número ligado hoje (o primeiro do servidor); Atendimento = o que hoje está no Digisac e
// ainda não foi ligado: mostra o aviso no lugar da caixa. Quando o servidor mandar o número de atendimento ligado, ele abre aqui.
// 31/12/2026: "canais" = chat do site e Instagram, que antes apareciam junto com o Financeiro.
const NUMEROS=['cobranca','atendimento','canais'];
let numero=(()=>{try{const n=localStorage.getItem('fbsac-numero');return NUMEROS.includes(n)?n:'cobranca';}catch{return 'cobranca';}})();
const numeroLigado=id=>id==='cobranca'||id==='canais'||!!meta?.numbers.find(n=>n.id===id&&n.connected);
// com o histórico do celular já importado, o Atendimento abre para consulta mesmo antes de ligar a API
const numeroAberto=id=>numeroLigado(id)||!!meta?.numbers.find(n=>n.id===id&&n.historico>0);
function numPolegar(){const n=$('numeroSac'),p=n&&n.querySelector('.seg-pol'),a=n&&n.querySelector(':scope>button.ativo');if(!p)return;if(!a||!a.offsetWidth){p.style.opacity='0';return;}p.style.opacity='';p.style.width=a.offsetWidth+'px';p.style.transform='translateX('+a.offsetLeft+'px)';}
// Conversas sem resposta em cada botão: pergunta ao servidor quando a lista muda e, sem mudança, a cada 30 s. Se falhar, fica o último número.
let contado='',contadoEm=0,contando=false;
async function contarSemResposta(forcar){
 if(contando||!me||!meta)return;
 const marca=numero+':'+items.filter(c=>open(c)&&c.last_dir==='in').map(c=>c.id).sort().join();
 if(!forcar&&marca===contado&&Date.now()-contadoEm<30000)return;
 contando=true;const e=epoch;
 try{
  const r=(await api('/api/wa/pendentes')).semResposta;if(e!==epoch||!r)return;
  contado=marca;contadoEm=Date.now();let mudou=false;
  for(const [id,q] of [['cobranca',r.financeiro],['atendimento',r.atendimento],['canais',r.canais]]){
   const b=$('numeroSac').querySelector('[data-num="'+id+'"]'),s=b.querySelector('.num-qtd'),n=Math.max(0,Number(q)||0),t=n>99?'99+':n?String(n):'';
   if((b.dataset.qtd||'')===t)continue;mudou=true;
   if(t)b.dataset.qtd=t;else delete b.dataset.qtd;s.textContent=t;s.hidden=!t;s.title=n===1?'1 conversa sem resposta':n+' conversas sem resposta';
  }
  if(mudou){numPolegar();try{window.parent!==window&&window.parent.__fbFbsacPendentes?.();}catch{/* fora do portal */}}
 }catch{/* o número é só um aviso: não atrapalha a caixa */}finally{contando=false;}
}
function renderNumero(){
 for(const b of $('numeroSac').querySelectorAll(':scope>button')){const on=b.dataset.num===numero;b.classList.toggle('ativo',on);b.setAttribute('aria-pressed',on?'true':'false');if(on)$('numeroSac').dataset.cor=b.dataset.cor||'';}
 const fora=!numeroAberto(numero);
 $('numeroFora').hidden=!fora;$('inbox').hidden=fora;if(me&&meta)renderSectors();
 if(fora&&selected)deselect();
 numPolegar();if(!selected)pintarCanal(null);if(meta)renderConnection();
}
function trocarNumero(id){
 if(!NUMEROS.includes(id)||id===numero)return;
 numero=id;try{localStorage.setItem('fbsac-numero',id);}catch{}
 if(selected)deselect();items=[];view=numeroLigado(id)?'abertas':'resolvidas';sector='todos';renderNumero();renderAll();
 if(me&&meta&&numeroAberto(id))refresh().catch(e=>setStatus(e.message,true));
}
function renderAll(){if(!me||!meta)return;renderSectors();renderTabs();renderList();}

// ---------- conversa ----------
function deselect(){
 selected=null;selEpoch++;detail=null;limite=100;keepScroll=null;antigas=null;closePicker();resetMedia();pararCorrecao();pintarCanal(null);$('conv').hidden=true;$('vazio').hidden=false;$('inbox').classList.remove('com-conversa');$('gaveta').hidden=true;sac?.select(null);renderList();
}
async function select(id){
 if(id===selected){$('inbox').classList.add('com-conversa');return;}
 selected=id;selEpoch++;detail=null;limite=100;keepScroll=null;antigas=null;closePicker();resetMedia();pararCorrecao();$('body').value='';autoGrow();setMode('mensagem',false);
 const c=items.find(x=>x.id===id);if(c)c.unread=0;pintarCanal(c);
 $('inbox').classList.add('com-conversa');$('vazio').hidden=true;$('conv').hidden=false;
 avatar($('convAvatar'),c?.name||'',c);$('convNome').textContent=c?.name||'Carregando…';$('convSub').textContent='';$('convSelos').replaceChildren();
 $('mensagens').replaceChildren(el('div','lista-vazia','Carregando conversa…'));$('mensagens').dataset.conv='';
 renderList();sac?.select(id);
 const vista=vistas.get(id);if(vista)renderThread(vista);
 try{await refreshThread();}catch(e){setStatus(e.message,true);}
}
function renderThread(data){
 vistas.delete(data.conversation.id);vistas.set(data.conversation.id,data);if(vistas.size>30)vistas.delete(vistas.keys().next().value);
 detail=data;pintarCanal(data.conversation);const c=data.conversation,mine=c.assigned_uid===me.uid,other=!!c.assigned_uid&&!mine;
 avatar($('convAvatar'),c.name||c.phone,c);$('convNome').textContent=c.name||phoneBr(c.phone);
 const selos=[];if(c.client_id)selos.push(selo('verde','Cliente vinculado'));if(c.simulated)selos.push(selo('teste','Simulador','cel'));else selos.push(c.site?selo('site','Chat do site','msg'):seloCanal(c));$('convSelos').replaceChildren(...selos);
 $('convSub').textContent=phoneBr(c.phone)+(c.assigned_uid?' · Responsável: '+(mine?'você':c.assigned_name):' · Sem responsável')+(data.chamado?' · Chamado '+data.chamado.numero+(data.chamado.aberto?'':' (encerrado)'):'');$('convSub').title=$('convSub').textContent;
 const s=$('convSetor');
 if(document.activeElement!==s){s.replaceChildren(new Option('Sem setor',''),...meta.departments.map(d=>new Option('Setor: '+d.name,d.id)));s.value=c.department_id||'';}
 s.disabled=busy||(other&&!me.manager);
 const p=$('puxar');p.className=mine?'acao-clara':'acao-escura';p.replaceChildren(icon(mine?'pessoa':'mao'),el('span','',mine?'Soltar conversa':'Puxar para mim'));p.setAttribute('aria-label',mine?'Soltar conversa':'Puxar para mim');
 p.title=mine?'Devolve a conversa para a fila':other?'Está com '+c.assigned_name+': puxar tira dela(e) e passa para você':'Fica com você';p.disabled=busy;
 const r=$('convResp');r.hidden=!me.manager;
 if(me.manager&&document.activeElement!==r){r.replaceChildren(new Option('Sem responsável',''),...meta.team.map(m=>new Option(m.name,m.uid)));r.value=c.assigned_uid||'';}
 r.disabled=busy;
 const soHist=c.phone_number_id==='atendimento'&&!numeroLigado('atendimento');p.hidden=soHist;if(soHist)r.hidden=true;
 const done=c.status==='resolved',rv=$('resolver');rv.hidden=soHist;rv.className=done?'acao-ambar':'acao-verde';rv.replaceChildren(icon(done?'reabrir':'ok'),el('span','',done?'Reabrir':'Encerrar'));rv.setAttribute('aria-label',done?'Reabrir':'Encerrar');rv.title=done?'Começa um novo chamado com este contato':'Encerra o chamado'+(data.chamado?' '+data.chamado.numero:'')+' e guarda no Histórico';rv.disabled=busy||(other&&!me.manager);
 renderTimeline(data);renderComposer();renderDrawer();
 sac?.canOperate(!done);
}
// Mensagens anteriores já buscadas desta conversa (30/12/2026): páginas de 200 por "Ver mensagens anteriores",
// sem teto. A atualização automática continua pedindo só as 100 mais recentes; as antigas ficam guardadas aqui.
async function carregarAnteriores(data,btn){
 const id=data.conversation.id,ant=antigas?.id===id?antigas:null,ver=selEpoch;
 const primeira=(ant?.msgs[0])||data.messages[0];if(!primeira)return;
 btn.disabled=true;btn.textContent='Carregando…';
 try{
  const r=await api('/api/conversations/'+id+'?antes='+primeira.created_at+'_'+encodeURIComponent(primeira.id));
  if(ver!==selEpoch||selected!==id)return;
  antigas={id,msgs:[...r.messages,...(ant?.msgs||[])],more:!!r.more,people:{...(ant?.people||{}),...(r.people||{})}};
  const box=$('mensagens');keepScroll={h:box.scrollHeight,t:box.scrollTop,id};
  renderTimeline(detail?.conversation?.id===id?detail:data);
 }catch(e){btn.disabled=false;btn.textContent='Ver mensagens anteriores';setStatus(e.message,true);}
}
function renderTimeline(data){
 const box=$('mensagens'),atBottom=box.scrollHeight-box.scrollTop-box.clientHeight<80;
 const ant=antigas?.id===data.conversation.id?antigas:null,recentes=new Set(data.messages.map(m=>m.id));
 const lista=ant?[...ant.msgs.filter(m=>!recentes.has(m.id)),...data.messages]:data.messages;
 if(ant)data={...data,people:{...ant.people,...data.people}};
 const more=ant?ant.more:data.more;
 const fila=(saindo.get(data.conversation.id)||[]).filter(m=>!recentes.has(m.id));
 if(fila.length){saindo.set(data.conversation.id,fila);data={...data,people:{...data.people,[me.uid]:me.name}};}else saindo.delete(data.conversation.id);
 const all=[...[...lista,...fila].map(m=>({t:m.created_at,n:false,m})),...data.notes.map(m=>({t:m.created_at,n:true,m}))].sort((a,b)=>a.t-b.t);
 const nodes=[];let lastDay='';
 for(const it of all){
  const day=new Date(it.t).toDateString();if(day!==lastDay){nodes.push(el('div','dia',dayLabel(it.t)));lastDay=day;}
  const m=it.m;
  if(it.n){const w=el('div','nota'),b=el('div','nota-caixa'),top=el('div','nota-topo'),l=el('span');l.append(icon('nota'),'Nota interna · '+(data.people[m.author_uid]||'Equipe')+' (não enviada ao cliente)');top.append(l,el('span','',clock(m.created_at)));b.append(top,el('p','',m.body));w.append(b);nodes.push(w);continue;}
  const inn=m.direction==='in',old=m.status==='historico',bot=!inn&&m.author_uid==='ia',w=el('div','msg '+(inn?'entrada':'saida')+(['failed','nao_enviada'].includes(m.status)?' falhou':'')+(old?' antiga':'')+(bot?' ia':'')+(m.hidden?' apagada':'')),b=el('div','bolha');
  if(!inn){const a=el('div','bolha-autor');a.append(icon(bot?'brilho':'pessoa'),old?'Celular antigo':data.people[m.author_uid]||(bot?'Assistente virtual':'Equipe'));b.append(a);}
  if(m.forwarded&&!m.hidden){const f=el('div','bolha-marca');f.append(icon('encaminhar'),'Encaminhada');b.append(f);}
  if(m.corrects&&!m.hidden){const f=el('div','bolha-marca');f.append(icon('lapis'),'Correção de uma mensagem anterior');b.append(f);}
  if(m.hidden)b.append(el('div','bolha-texto','Mensagem apagada por '+(m.hidden.by===me.uid?'você':data.people[m.hidden.by]||'alguém da equipe')+(inn?'':' · no celular do cliente ela continua')));
  if(inn&&SEM_ENTREGA.has(m.kind)&&!m.hidden)b.append(el('div','bolha-texto sem-entrega','O WhatsApp não entregou esta mensagem ao sistema (acontece, por exemplo, com foto, vídeo ou áudio de visualização única). Peça para a pessoa reenviar do jeito normal.'));
  else if(m.kind&&m.kind!=='text')b.append(media.node(m,inn,(KIND[m.kind]||'Anexo')+(inn?' recebido':' enviado')+(old&&!m.media_stored&&FILE_KINDS.has(m.kind)?' · arquivo não veio no backup':'')));
  if(m.body){const tx=el('div','bolha-texto');tx.append(waText(m.body));b.append(tx);}
  const foot=el('div','bolha-pe');foot.append(el('span','',clock(m.created_at)));
  if(old)foot.append(el('span','','· celular antigo'));
  else if(!inn){if(m.status==='nao_enviada')foot.append(el('span','erro','· Não enviada'));else if(m.status==='failed')foot.append(el('span','erro','· Não entregue'+(m.error_code?' · Meta '+m.error_code:'')));else if(m.status==='uncertain')foot.append(el('span','erro','· Entrega incerta — não reenvie sem conferir'));else{if(STATUS[m.status])foot.append(el('span','','· '+STATUS[m.status]));if(m.status!=='pending')foot.append(icon('lidas'));}}
  if(!inn&&m.status==='failed'&&m.error_code)b.append(el('div','bolha-erro',metaErro(m.error_code)));
  b.append(foot);if(m.status==='nao_enviada'){b.append(el('div','bolha-erro',m.motivo));const v=button('Voltar o texto para a caixa',()=>devolver(data.conversation.id,m));v.className='btn-borda pequeno';b.append(v);}
  const mais=m.local?null:msgs.botao(m);if(mais)b.append(mais);w.append(b);nodes.push(w);
 }
 if(!all.length)nodes.push(el('div','lista-vazia','Nenhuma mensagem nesta conversa ainda.'));
 if(more){const b=button('Ver mensagens anteriores',()=>carregarAnteriores(data,b));b.className='mais-antigas';nodes.unshift(b);}
 box.replaceChildren(...nodes);
 if(keepScroll&&keepScroll.id===data.conversation.id){box.scrollTop=box.scrollHeight-keepScroll.h+keepScroll.t;keepScroll=null;}
 else if(atBottom||box.dataset.conv!==data.conversation.id){box.scrollTop=box.scrollHeight;box.dataset.conv=data.conversation.id;}
}
function renderComposer(){
 const rep=detail?.reply||{canReply:false,reason:''};
 document.querySelector('.composer').classList.toggle('modo-nota',mode==='nota');
 $('modoMsg').classList.toggle('ativo',mode==='mensagem');$('modoNota').classList.toggle('ativo',mode==='nota');
 // o botão diz por onde a resposta sai: era sempre "Mensagem WhatsApp", até no chat do site (31/12/2026)
 const rot=detail?.conversation?'Mensagem '+SELO_CANAL[canalDe(detail.conversation)][1]:'Mensagem WhatsApp';if($('modoMsgRotulo').textContent!==rot)$('modoMsgRotulo').textContent=rot;
 $('btnRapidas').hidden=mode!=='mensagem';$('assinatura').hidden=mode!=='mensagem';
 $('assinaturaTexto').textContent=meta.sign?'Sai como "*'+firstName(me.name)+':* ..."':'Sai sem o seu nome';
 const t=$('assinaturaTroca');t.hidden=me.role!=='admin';t.textContent=meta.sign?'tirar o nome':'assinar com o nome';
 $('body').placeholder=mode==='nota'?'Escreva uma nota interna para os colegas do escritório (não vai para o cliente)...':'Escreva sua resposta... (Enter envia, Shift+Enter quebra linha, / ou Ctrl+/ para respostas rápidas)';
 $('sendLabel').textContent=mode==='nota'?'Salvar nota':'Enviar';
 const blocked=mode==='mensagem'&&!rep.canReply;
 $('btnAnexo').hidden=$('btnVoz').hidden=mode!=='mensagem';
 $('btnAnexo').disabled=$('btnVoz').disabled=busy||blocked||recording;
 $('anexoBarra').hidden=!anexo||mode!=='mensagem';
 if(anexo){$('anexoNome').textContent=anexo.file.name;$('anexoInfo').textContent=fmtSize(anexo.file.size)+(anexo.kind==='audio'?' · áudio não leva legenda':' · o texto abaixo vai como legenda');}
 if(anexo&&mode==='mensagem'){$('body').placeholder=anexo.kind==='audio'?'Áudio não leva legenda no WhatsApp':'Legenda do anexo (opcional)';$('sendLabel').textContent='Enviar anexo';}
 $('sendNow').disabled=busy||blocked||recording||!($('body').value.trim()||(anexo&&mode==='mensagem'));
 $('corrigeBarra').hidden=!corrigindo||mode!=='mensagem';if(corrigindo&&mode==='mensagem'){$('corrigeTexto').textContent=corrigindo.texto;$('sendLabel').textContent='Enviar correção';$('btnAnexo').disabled=$('btnVoz').disabled=true;}
 $('sendHint').hidden=!blocked||!detail;$('sendHintText').textContent=rep.reason||'';$('sendHintPull').hidden=!rep.pull;$('sendHintModelo').hidden=!rep.modelo||!blocked;
}
function pararCorrecao(){corrigindo=null;if($('corrigeBarra'))$('corrigeBarra').hidden=true;}
function comecarCorrecao(m,texto){anexo=null;$('arquivo').value='';corrigindo={id:m.id,texto};$('body').value=texto;setMode('mensagem');autoGrow();renderComposer();const b=$('body');b.setSelectionRange(b.value.length,b.value.length);}
function setMode(m,focus=true){mode=m;closePicker();renderBar();if(detail)renderComposer();if(focus)$('body').focus();}
function renderDrawer(){
 if(!detail)return;const c=detail.conversation;
 const head=el('div','contato-cab'),av=el('span'),t=el('div');avatar(av,c.name||c.phone,c);t.append(el('strong','',c.name||phoneBr(c.phone)),el('span','',phoneBr(c.phone)));head.append(av,t);
 const fa=el('div','foto-acoes'),mini=(rot,fn)=>{const b=button(rot,fn);b.className='btn-borda pequeno';return b;};
 fa.append(mini(c.foto?'Trocar foto':'Colocar foto',()=>$('fotoArquivo').click()));
 if(c.foto){const k=c.contact_id+':'+c.foto;fa.append(mini('Ajustar corte',async()=>{try{mudarFoto(await fotos.get(k),true);}catch(e){setStatus(e.message,true);}}),
  mini('Tirar foto',async()=>{if(!confirm('Tirar a foto deste contato?'))return;try{await api('/api/conversations/'+selected+'/foto',{foto:null});await refresh();}catch(e){setStatus(e.message,true);}}));}
 else fa.append(el('small','suave','O WhatsApp oficial não entrega a foto do contato; dá para colocar uma aqui.'));
 const dl=el('div','contato-dados'),row=(k,v)=>{const r=el('div');r.append(el('b','',k),el('span','',v));return r;};
 dl.append(row('Cliente',c.client_id?'Vinculado':'Sem cliente vinculado'),row('Setor',dept(c.department_id)?.name||'Sem setor'),row('Responsável',c.assigned_uid?(c.assigned_uid===me.uid?'Você':c.assigned_name):'Sem responsável'),row('Situação',{open:'Aberta',waiting:'Na fila',resolved:'Encerrada'}[c.status]||c.status),row('Chamado',detail.chamado?detail.chamado.numero+(detail.chamado.aberto?'':' (encerrado)'):'—'),row('Última mensagem do cliente',c.last_inbound?new Date(c.last_inbound).toLocaleString('pt-BR'):'—'));
 $('details').replaceChildren(head,fa,dl);
 const owner=c.assigned_uid===me.uid||me.role==='admin';
 $('generate').hidden=!detail.canGenerate;$('generate').disabled=busy||c.status==='resolved'||!owner;
 const ap=$('approval');ap.replaceChildren();
 for(const s of detail.suggestions.filter(x=>x.state!=='rejected'&&x.state!=='stale')){
  const box=el('div','approval');box.append(el('p','',s.body),el('small','',s.kind==='ai'?'Sugestão da IA':'Rascunho salvo'));
  if(s.kind==='ai'){let sources=[];try{sources=JSON.parse(s.source_ids);}catch{}box.append(el('small','',sources.length?'Fontes: '+sources.join(', '):'Sem fontes recuperadas — confira com atenção.'));}
  const actions=el('div','actions');actions.append(button('Usar no texto',()=>{setMode('mensagem');$('body').value=s.body;autoGrow();renderComposer();$('gaveta').hidden=true;$('body').focus();},c.status==='resolved'));box.append(actions);ap.append(box);
 }
 if(!ap.children.length)ap.append(el('p','muted pequeno',detail.canGenerate?'Nenhuma sugestão ainda.':'A IA ainda não está ligada neste ambiente.'));
}
async function mutate(action,body={},okMsg,semEsperar=false){
 if(busy||!selected)return false;const id=selected,old=epoch;busy=true;if(detail)renderComposer();
 try{const r=await api('/api/conversations/'+id+'/'+action,body);if(old===epoch&&okMsg)setStatus(okMsg);return r||{ok:true};}
 catch(e){if(old===epoch)setStatus(e.message,true);return false;}
 finally{busy=false;if(old===epoch){const at=refresh().catch(e=>setStatus(e.message,true));if(!semEsperar)await at;}}
}
function resetMedia(){
 media?.clear();anexo=null;if($('arquivo'))$('arquivo').value='';
 if(recorder?.active)recorder.cancel();recording=false;if($('vozBarra')){$('vozBarra').hidden=true;$('composer').hidden=false;}
}
async function upload(blob,mime,name,caption,voice){
 if(busy||!selected)return false;
 const id=selected,old=epoch;busy=true;if(detail)renderComposer();
 try{
  const info=encodeURIComponent(JSON.stringify({requestId:crypto.randomUUID(),name,caption,voice}));
  const r=await fetch(settings.apiOrigin+'/api/conversations/'+id+'/anexo',{method:'POST',headers:{Authorization:'Bearer '+await auth.currentUser.getIdToken(),'Content-Type':mime,'X-Anexo':info},body:blob,signal:AbortSignal.timeout(180000)});
  let data={};try{data=await r.json();}catch{}
  if(!r.ok)throw new Error(data.error||(data.code?metaErro(data.code):data.state==='uncertain'?'Envio incerto: não reenvie antes de conferir.':'Falha ao enviar o anexo.'));
  if(old===epoch)setStatus(data.state==='simulated'?'Anexo registrado no simulador (não sai do sistema).':voice?'Mensagem de voz enviada.':'Anexo enviado ao WhatsApp.');
  return true;
 }catch(e){if(old===epoch)setStatus(e.name==='TimeoutError'?'O envio demorou demais. Confira a conversa antes de tentar de novo.':e.message,true);return false;}
 finally{busy=false;if(old===epoch)try{await refresh();}catch(e){setStatus(e.message,true);}}
}
function chooseFile(file){
 if(!file)return;const t=fileType(file);
 if(!t){setStatus('Tipo de arquivo não aceito pelo WhatsApp. Use PDF, Word, Excel, PowerPoint, TXT, JPG, PNG, MP4 ou áudio.',true);return;}
 if(file.size>t.max*1048576){setStatus('Arquivo grande demais para o WhatsApp (máximo '+t.max+' MB para este tipo).',true);return;}
 if(!file.size){setStatus('Arquivo vazio.',true);return;}
 anexo={file,...t};setMode('mensagem');
}
async function startVoice(){
 if(busy||recording||!selected)return;
 recorder??=createRecorder({onTick:s=>{$('vozTempo').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}});
 try{await recorder.start();recording=true;$('vozBarra').hidden=false;$('composer').hidden=true;renderComposer();}
 catch(e){recording=false;setStatus(e.message,true);}
}
async function finishVoice(send){
 if(!recording)return;
 const id=selected,ver=selEpoch;recording=false;$('vozBarra').hidden=true;$('composer').hidden=false;
 try{
  const blob=send?await recorder.stop():await recorder.cancel();
  if(blob&&id===selected&&ver===selEpoch)await upload(blob,'audio/ogg','mensagem-de-voz.ogg','',true);
 }catch(e){setStatus(e.message,true);}
 if(detail)renderComposer();
}
async function submit(){
 const body=$('body').value.trim();
 if(mode==='mensagem'&&anexo&&!busy&&selected){
  if(!detail?.reply?.canReply){setStatus(detail?.reply?.reason||'Não é possível responder agora.',true);return;}
  const a=anexo,ver=selEpoch,original=$('body').value;
  const ok=await upload(a.file,a.mime,a.file.name,a.kind==='audio'?'':body,false);
  if(ok&&ver===selEpoch){anexo=null;$('arquivo').value='';if($('body').value===original){$('body').value='';autoGrow();}renderBar();if(detail)renderComposer();}
  return;
 }
 if(!body||busy||!selected)return;
 if(mode==='mensagem'&&!detail?.reply?.canReply){setStatus(detail?.reply?.reason||'Não é possível responder agora.',true);return;}
 if(mode==='mensagem'){enviarTexto(body);return;}
 const id=selected,ver=selEpoch,original=$('body').value;
 const ok=await mutate('notes',{body},'Nota interna salva.',true);
 if(ok&&id===selected&&ver===selEpoch&&$('body').value===original){$('body').value='';autoGrow();renderBar();if(detail)renderComposer();}
}
// Resposta de texto (31/12/2026): a caixa limpa e a mensagem aparece na conversa na hora; o envio segue em segundo plano, uma de
// cada vez por conversa (a ordem não muda). Se o servidor recusar, o texto volta para a caixa; nada é reenviado sozinho.
const ENVIADA={simulated:'Resposta registrada no simulador (não sai do sistema).',site:'Resposta enviada ao chat do site.',instagram:'Resposta enviada pelo Instagram.'},CORRIGIDA={site:'Correção enviada ao chat do site.',instagram:'Correção enviada pelo Instagram.'};
const envios=new Map();
function redesenhar(id){if(detail?.conversation?.id===id&&selected===id)renderTimeline(detail);}
function enviarTexto(body){
 const id=selected,e=epoch,corr=corrigindo,requestId=crypto.randomUUID(),nome=detail.conversation.name||'este contato';
 const m={id:'out-'+requestId,local:true,texto:body,direction:'out',kind:'text',status:'pending',author_uid:me.uid,corrects:corr?.id||null,created_at:Math.max(Date.now(),(detail.messages.at(-1)?.created_at||0)+1),body:(meta.sign?'*'+firstName(me.name)+':*\n':'')+(corr?'Correção: ':'')+body};
 saindo.set(id,[...(saindo.get(id)||[]),m]);
 $('body').value='';pararCorrecao();autoGrow();renderBar();renderComposer();redesenhar(id);$('mensagens').scrollTop=$('mensagens').scrollHeight;
 const passo=(envios.get(id)||Promise.resolve()).then(async()=>{
  if(e!==epoch)return;
  try{
   const r=await api('/api/conversations/'+id+'/messages',{body,requestId,...(corr?{corrige:corr.id}:{})});if(e!==epoch)return;
   m.status='accepted';redesenhar(id);
   setStatus(corr?CORRIGIDA[r.state]||'Correção enviada ao WhatsApp.':ENVIADA[r.state]||'Mensagem enviada ao WhatsApp.');
  }catch(err){
   if(e!==epoch)return;
   // 422/503: o servidor registrou a mensagem com o resultado (recusada ou incerta) e ela aparece na conversa. Sem resposta: não dá para saber.
   if(!err.status||[422,503].includes(err.status)||err.status>=500){m.status='uncertain';redesenhar(id);}
   else{m.status='nao_enviada';m.motivo=err.message;if(selected===id&&!$('body').value.trim()&&mode==='mensagem'&&!corrigindo)devolver(id,m);else redesenhar(id);}
   setStatus((selected===id?'':'Mensagem para '+nome+': ')+err.message,true);
  }
  if(e===epoch)refresh().catch(x=>setStatus(x.message,true));
 });
 envios.set(id,passo);passo.finally(()=>{if(envios.get(id)===passo)envios.delete(id);});
}
function devolver(id,m){
 if(id!==selected)return;
 if($('body').value.trim()){setStatus('A caixa já tem um texto. Envie ou apague antes de trazer este de volta.',true);return;}
 const resto=(saindo.get(id)||[]).filter(x=>x!==m);if(resto.length)saindo.set(id,resto);else saindo.delete(id);
 setMode('mensagem',false);$('body').value=m.texto;autoGrow();renderBar();renderComposer();redesenhar(id);$('body').focus();
}
window.addEventListener('beforeunload',ev=>{if(envios.size){ev.preventDefault();ev.returnValue='';}});
function autoGrow(){const t=$('body');t.style.height='auto';t.style.height=Math.min(180,Math.max(44,t.scrollHeight+2))+'px';}

// ---------- respostas rápidas (/atalho, Ctrl+/) ----------
async function loadQuick(force=false){
 if(quickLoaded&&!force)return;
 const r=await api('/api/wa/quick');quick=r.items;quickOffice=r.canManageOffice;quickLoaded=true;
}
function filterQuick(list,term){
 const t=String(term||'').trim().toLowerCase().replace(/^\//,'');if(!t)return list;
 const pts=r=>(r.shortcut?.startsWith(t)?4:0)+(r.title.toLowerCase().includes(t)?2:0)+(r.body.toLowerCase().includes(t)||(r.category||'').toLowerCase().includes(t)?1:0);
 return list.map(r=>[r,pts(r)]).filter(([,p])=>p>0).sort((a,b)=>b[1]-a[1]||b[0].uses-a[0].uses).map(([r])=>r);
}
function groupQuick(list){const g=new Map();for(const r of list){const k=r.category?.trim()||'Geral';if(!g.has(k))g.set(k,[]);g.get(k).push(r);}return [...g.entries()].sort(([a],[b])=>a==='Geral'?1:b==='Geral'?-1:a.localeCompare(b,'pt-BR'));}
function fillQuick(text){
 const c=detail?.conversation,first=s=>String(s||'').trim().split(/\s+/)[0]||'';
 const v={nome:first(c?.name),cliente:String(c?.name||'').trim(),atendente:firstName(me.name),escritorio:ESCRITORIO};
 return String(text).replace(/\{(nome|cliente|atendente|escritorio|escritório)\}/gi,(_,k)=>v[k.toLowerCase().replace('ó','o')]);
}
function quickItem(r,first){
 const b=el('button','resposta'+(first?' primeira':''));b.type='button';const top=el('span');top.append(el('b','',r.title));if(r.shortcut)top.append(el('code','','/'+r.shortcut));b.append(top,el('small','',r.body));
 b.addEventListener('click',()=>chooseQuick(r));return b;
}
function chooseQuick(r){
 const text=fillQuick(r.body),field=$('body'),cur=field.value;
 const value=/^\/\S*$/.test(cur.trim())?text:cur.trim()?cur.replace(/\s+$/,'')+'\n'+text:text;
 if(value.length>4096){setStatus('O limite da resposta é 4096 caracteres.',true);return;}
 field.value=value;closePicker();renderBar();autoGrow();if(detail)renderComposer();field.focus();
 api('/api/wa/quick',{action:'use',id:r.id}).then(()=>{r.uses++;}).catch(()=>{});
}
const slashTerm=()=>{if(mode!=='mensagem')return null;const m=/^\/(\S*)$/.exec($('body').value);return m?m[1]:null;};
async function renderBar(){
 const term=slashTerm(),bar=$('barra');
 if(term===null||!$('seletor').hidden){bar.hidden=true;barMatches=[];return;}
 if(!quickLoaded){bar.replaceChildren(el('div','seletor-vazio','Carregando respostas...'));bar.hidden=false;try{await loadQuick();}catch(e){setStatus(e.message,true);}if(slashTerm()!==term)return;}
 barMatches=filterQuick(quick,term).slice(0,6);
 bar.replaceChildren(...(barMatches.length?barMatches.map((r,i)=>quickItem(r,i===0)):[el('div','seletor-vazio','Nenhuma resposta com /'+term+'.')]));bar.hidden=false;
}
function renderPicker(){
 const list=filterQuick(quick,$('seletorBusca').value),box=$('seletorLista');
 if(!list.length){const v=el('div','seletor-vazio');v.append(icon('raio'),el('div','',quick.length?'Nenhuma resposta com essa busca.':'Nenhuma resposta rápida ainda.'));box.replaceChildren(v);return list;}
 const nodes=[];let first=true;for(const [g,rs] of groupQuick(list)){nodes.push(el('div','seletor-grupo',g));for(const r of rs){nodes.push(quickItem(r,first));first=false;}}
 box.replaceChildren(...nodes);return list;
}
async function togglePicker(){
 if(!$('seletor').hidden){closePicker();return;}
 if(mode!=='mensagem')return;
 $('seletor').hidden=false;$('barra').hidden=true;$('seletorBusca').value='';$('seletorLista').replaceChildren(el('div','seletor-vazio','Carregando...'));
 try{await loadQuick();}catch(e){setStatus(e.message,true);}
 renderPicker();$('seletorBusca').focus();
}
function closePicker(){$('seletor').hidden=true;}
async function openQuickManager(){
 try{await loadQuick(true);}catch(e){setStatus(e.message,true);return;}
 closePicker();resetQuickForm();renderQuickManager();if(!$('gerenciarRespostas').open)$('gerenciarRespostas').showModal();
}
function renderQuickManager(){
 const box=$('grLista');box.replaceChildren();
 for(const [g,rs] of groupQuick(quick)){
  const sec=el('div','gr-grupo');sec.append(el('h4','',g));
  for(const r of rs){
   const it=el('div','gr-item'),txt=el('div'),title=el('div');title.append(el('b','',r.title));if(r.shortcut)title.append(el('code','','/'+r.shortcut));title.append(selo(r.office?'cinza':'teste',r.office?'Escritório':'Só minha'));
   txt.append(title,el('p','',r.body));it.append(txt);
   const canEdit=!r.office||quickOffice;
   if(canEdit){const e=el('button','icone-btn');e.type='button';e.title='Editar';e.setAttribute('aria-label','Editar '+r.title);e.append(icon('lapis'));e.addEventListener('click',()=>editQuick(r));
    const d=el('button','icone-btn');d.type='button';d.title='Excluir';d.setAttribute('aria-label','Excluir '+r.title);d.append(icon('lixo'));d.addEventListener('click',async()=>{if(!confirm('Excluir a resposta "'+r.title+'"?'))return;try{await api('/api/wa/quick',{action:'delete',id:r.id});await loadQuick(true);renderQuickManager();}catch(err){setStatus(err.message,true);}});
    it.append(e,d);}
   sec.append(it);
  }
  box.append(sec);
 }
 if(!quick.length)box.append(el('p','muted pequeno','Nenhuma resposta rápida ainda.'));
 $('grEscritorioRot').hidden=!quickOffice||!!editingQuick;
}
function resetQuickForm(){editingQuick=null;$('grFormTitulo').textContent='Nova resposta';$('grCancelar').hidden=true;for(const id of ['grTituloCampo','grAtalho','grCategoria','grTexto'])$(id).value='';$('grEscritorio').checked=false;$('grEscritorioRot').hidden=!quickOffice;}
function editQuick(r){editingQuick=r;$('grFormTitulo').textContent='Editar resposta';$('grCancelar').hidden=false;$('grTituloCampo').value=r.title;$('grAtalho').value=r.shortcut||'';$('grCategoria').value=r.category||'';$('grTexto').value=r.body;$('grEscritorioRot').hidden=true;$('grTituloCampo').focus();}

// ---------- setores, números, simulador, nome ----------
// sem argumento: novo setor; com o setor: editar nome e cor (27/12/2026)
function toggleNewSector(d){
 const f=$('novoSetor'),mesmo=!f.hidden&&(editSector||null)===(d?.id||null);
 if(mesmo){f.hidden=true;editSector=null;return;}
 f.hidden=false;editSector=d?d.id:null;
 newColor=d&&meta.colors.includes(d.color)?d.color:meta.colors[0];$('novoSetorNome').value=d?d.name:'';$('salvarSetor').disabled=!d;
 $('salvarSetor').textContent=d?'Salvar alterações':'Salvar setor';$('novoSetorNome').setAttribute('aria-label',d?'Novo nome do setor '+d.name:'Nome do novo setor');
 $('novoSetorCores').replaceChildren(...meta.colors.map(c=>{const b=el('button',c===newColor?'ativo':'');b.type='button';b.style.background=c;b.setAttribute('aria-label','Cor '+c);b.addEventListener('click',()=>{newColor=c;for(const x of $('novoSetorCores').children)x.classList.toggle('ativo',x===b);});return b;}));
 $('novoSetorNome').focus();
}
function openNumbers(){
 const box=$('numLista');box.replaceChildren();
 // o primeiro número do servidor é o de cobrança; o de atendimento (Digisac) aparece como "ainda não ligado"
 const nums=meta.numbers.map((n,i)=>i===0&&n.id==='principal'?{...n,name:'Financeiro'}:n);
 for(const n of nums)if(n.id==='atendimento'&&!n.connected){n.futuro=true;n.provider=n.historico?n.historico.toLocaleString('pt-BR')+' conversas do celular para consulta; será ligado à API oficial depois':'Hoje no Digisac; será ligado à API oficial depois';}
 for(const n of nums){const r=el('div','num-linha'),t=el('div');t.append(el('b','',n.name),el('small','',n.provider));r.append(t,n.futuro?selo('teste','Ainda não ligado'):selo(n.connected&&n.sending?'verde':'alta',!n.connected?'Desconectado':n.sending?'Envio habilitado':'Só recebimento'));box.append(r);}
 if(meta.simulator){const r=el('div','num-linha'),t=el('div');t.append(el('b','','Simulador'),el('small','','Para testar o atendimento sem sair do sistema'));r.append(t,selo('teste','Só administração'));box.append(r);}
 if(me.role==='admin'&&meta.numbers[0]?.connected){const r=el('div','num-linha'),t=el('div');t.append(el('b','','Conversas do celular antigo'),el('small','','Traz o backup do WhatsApp antigo para o histórico de cada contato'));
  r.append(t,button('Importar',()=>{$('numeros').close();hist.open();}));box.append(r);}
 if(me.role==='admin'){const r=el('div','num-linha'),t=el('div');t.append(el('b','','Assistente virtual (IA)'),el('small','','Responde quando a equipe não responde a tempo'));
  r.append(t,button('Configurar',()=>{$('numeros').close();ia.open();}));box.append(r);}
 if(!numeroLigado('atendimento'))box.append(el('p','suave pequeno','Para incluir outro número oficial (por exemplo, o de atendimento), ele precisa ser registrado na Meta e ligado ao sistema pela administração.'));
 $('numeros').showModal();
}
function openSimulator(){
 $('simExemplos').replaceChildren(...EXEMPLOS.map(x=>{const b=el('button','',x);b.type='button';b.addEventListener('click',()=>simulate(x));return b;}));
 $('simCaminho').hidden=true;$('simTexto').value='';$('simulador').showModal();$('simTexto').focus();
}
async function simulate(text){
 const body=String(text||'').trim();if(!body)return;$('simEnviar').disabled=true;
 try{
  const r=await api('/api/wa/simulate',{name:$('simNome').value,phone:$('simNumero').value,body});$('simTexto').value='';
  const box=$('simCaminho'),title=el('strong');title.append(icon('brilho','laranja'),'Caminho da mensagem');
  const step=(ico,t)=>{const s=el('div','sim-passo');s.append(icon(ico),t);return s;};
  const go=el('button','btn-escuro pequeno','Abrir conversa no atendimento →');go.type='button';
  go.addEventListener('click',async()=>{$('simulador').close();if(view==='minhas'||view==='resolvidas')view='aguardando';sector='todos';await refresh().catch(()=>{});select(r.conversationId);});
  box.replaceChildren(title,step('caixa','Entrou no atendimento, na fila e sem responsável.'),step('mao','Quem responder primeiro fica com a conversa (ou alguém puxa para si).'),step('brilho',r.ia?'Se ninguém responder em '+(r.ia===1?'1 minuto':r.ia>=60?(r.ia===60?'1 hora':r.ia/60+' horas'):r.ia+' minutos')+', a assistente virtual responde.':'A assistente virtual está desligada (ligue em Números do escritório).'),go);box.hidden=false;
  refresh().catch(()=>{});
 }catch(e){setStatus(e.message,true);}finally{$('simEnviar').disabled=false;}
}
function renderMe(){$('euNome').textContent=me.name;$('euPapel').textContent=ROLE[me.role]||me.role;avatar($('euAvatar'),me.name);$('euAvatar').classList.add('avatar');}

// ---------- laboratório de IA (exemplos fictícios) ----------
function labStatus(message,error=false){$('labStatus').textContent=message;$('labStatus').classList.toggle('error',error);}
function showCase(){
 const c=labCases.find(x=>x.id===$('labCase').value);
 $('labMessage').textContent=c?.message||'';$('labResult').hidden=true;$('labOutput').textContent='';$('labSources').replaceChildren();
 labEnabled=labProviders.some(p=>p.id===$('labProvider').value&&p.enabled);$('labRun').disabled=!c||!labEnabled||labBusy;
}
async function openLab(){
 const ver=++labGeneration;labCases=[];labProviders=[];labEnabled=false;labBusy=false;$('labCase').replaceChildren();$('labProvider').replaceChildren();$('labProvider').disabled=false;$('labCase').disabled=false;showCase();
 $('aiLab').showModal();labStatus('Consultando configuração…');
 try{
  const data=await api('/api/ai-lab');if(ver!==labGeneration||!$('aiLab').open)return;
  labCases=data.cases;labProviders=data.providers;
  for(const p of labProviders){const o=el('option','',p.label+(p.planned?' — infraestrutura pendente':!p.enabled?' — não configurado':''));o.value=p.id;o.disabled=!p.enabled;$('labProvider').append(o);}
  $('labProvider').value=(labProviders.find(p=>p.enabled)||{}).id||'';
  for(const c of labCases){const o=el('option','',c.title);o.value=c.id;$('labCase').append(o);}
  showCase();labStatus('Selecione um provedor disponível. Limite compartilhado: '+data.dailyLimit+' chamadas externas por dia UTC.');
 }catch(err){if(ver===labGeneration)labStatus(err.message,true);}
}
async function runLab(){
 if(labBusy||!labEnabled||!labCases.some(c=>c.id===$('labCase').value))return;
 labBusy=true;const ver=labGeneration,id=$('labCase').value,provider=$('labProvider').value;$('labCase').disabled=true;$('labProvider').disabled=true;showCase();labStatus('Gerando resposta fictícia…');
 try{
  const data=await api('/api/ai-lab',{caseId:id,provider});if(ver!==labGeneration||!$('aiLab').open)return;
  if(!data.synthetic||data.provider!==provider)throw new Error('Resposta fora do laboratório.');
  $('labResultTitle').textContent='Sugestão — '+labProviders.find(p=>p.id===provider).label;$('labOutput').textContent=data.output;
  $('labSources').replaceChildren(...data.sources.map(s=>el('li','',s.id+' — '+s.text)));if(!data.sources.length)$('labSources').append(el('li','','Nenhuma fonte recuperada.'));
  $('labUsage').textContent=provider==='none'?'Texto-modelo local · nenhuma chamada externa.':'Modelo: '+data.model+' · '+(data.usage.total_tokens??'—')+' tokens · '+data.attempts+'/'+data.dailyLimit+' tentativas de hoje (UTC).';
  $('labResult').hidden=false;labStatus('Teste concluído. Avalie o texto; não há opção de envio ao WhatsApp.');
 }catch(err){if(ver===labGeneration)labStatus(err.message,true);}
 finally{if(ver===labGeneration){labBusy=false;$('labCase').disabled=false;$('labProvider').disabled=false;$('labRun').disabled=!labEnabled;}}
}

// ---------- ciclo ----------
function clear(){
 sac?.clear();msgs?.fechar();fotos.clear();
 labGeneration++;labCases=[];labProviders=[];labEnabled=false;labBusy=false;$('openLab').hidden=true;
 for(const d of document.querySelectorAll('dialog'))if(d.open)d.close();
 saindo.clear();vistas.clear();epoch++;selEpoch++;selected=null;detail=null;limite=100;keepScroll=null;antigas=null;resetMedia();items=[];me=null;meta=null;quick=[];quickLoaded=false;view='abertas';sector='todos';
 for(const id of ['conversas','mensagens','details','approval','menuSetores','abas','setorAtivo'])$(id).replaceChildren();$('setorAtivo').hidden=true;$('miTestar').hidden=true;
 $('conv').hidden=true;$('vazio').hidden=false;$('gaveta').hidden=true;$('novoSetor').hidden=true;$('body').value='';$('busca').value='';
 $('app').hidden=true;$('login').hidden=false;
}
async function refreshThread(){
 const id=selected,ver=selEpoch,e=epoch;if(!id)return;
 try{const data=await api('/api/conversations/'+id+(limite>100?'?limite='+limite:''));if(e===epoch&&ver===selEpoch&&id===selected)renderThread(data);}
 catch(err){if(e===epoch&&ver===selEpoch&&id===selected){if([403,404].includes(err.status))deselect();throw err;}}
}
async function refresh(){
 if(!me)return;if(polling){denovo=true;return;}polling=true;denovo=false;const e=epoch,num=numero;
 try{
  const q=new URLSearchParams({q:$('busca').value.trim().slice(0,100),tag:$('tagFilter').value.slice(0,40),numero:num==='cobranca'?'financeiro':num});
  // lista e conversa aberta são pedidas juntas (31/12/2026)
  const conversa=refreshThread();conversa.catch(()=>{});
  const r=await api('/api/wa/list?'+q);if(e!==epoch||num!==numero)return;
  items=r.items;if(selected){const c=items.find(x=>x.id===selected);if(c)c.unread=0;}
  renderAll();contarSemResposta();await conversa;
 }catch(err){if(e===epoch&&err.status===403){clear();await firebase.signOut(auth);}throw err;}
 finally{polling=false;if(denovo&&e===epoch)refresh().catch(x=>setStatus(x.message,true));}
}
// No portal a aba continua aberta, escondida, quando a pessoa vai para outra página: só atualiza quando está na tela.
function naTela(){if(document.hidden)return false;try{const f=window.frameElement;return !f||getComputedStyle(f).visibility!=='hidden'&&f.getClientRects().length>0;}catch{return true;}}
async function loadMeta(){meta=await api('/api/wa/meta');me={...me,name:meta.me.name,manager:meta.me.manager};renderMe();renderNumero();if(numero==='atendimento'&&!numeroLigado(numero)&&view==='abertas')view='resolvidas';}
function bind(){
 $('loginForm').addEventListener('submit',async ev=>{ev.preventDefault();const pass=$('password').value;$('password').value='';try{await firebase.signInWithEmailAndPassword(auth,$('email').value,pass);}catch{setStatus('Não foi possível entrar no ambiente de teste.',true);}});
 $('logout').addEventListener('click',()=>firebase.signOut(auth));
 $('refresh').addEventListener('click',()=>refresh().catch(e=>setStatus(e.message,true)));
 $('statusClose').addEventListener('click',()=>setStatus(''));
 for(const b of document.querySelectorAll('[data-fechar]'))b.addEventListener('click',()=>b.closest('dialog').close());
 $('busca').addEventListener('input',()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>refresh().catch(e=>setStatus(e.message,true)),250);});
 $('tagFilter').addEventListener('change',()=>refresh().catch(e=>setStatus(e.message,true)));
 $('novoSetorNome').addEventListener('input',()=>{$('salvarSetor').disabled=!$('novoSetorNome').value.trim();});
 $('novoSetorNome').addEventListener('keydown',e=>{if(e.key==='Escape')$('novoSetor').hidden=true;});
 $('cancelarSetor').addEventListener('click',()=>{$('novoSetor').hidden=true;editSector=null;});
 $('novoSetor').addEventListener('submit',async e=>{e.preventDefault();$('salvarSetor').disabled=true;const ed=editSector;try{await api('/api/wa/sectors',ed?{action:'update',id:ed,name:$('novoSetorNome').value,color:newColor}:{name:$('novoSetorNome').value,color:newColor});$('novoSetor').hidden=true;editSector=null;await loadMeta();renderAll();setStatus(ed?'Setor alterado.':'Setor criado.');}catch(err){setStatus(err.message,true);$('salvarSetor').disabled=false;}});
 $('puxar').addEventListener('click',()=>{if(!detail)return;const mine=detail.conversation.assigned_uid===me.uid;mutate(mine?'release':'assign',{},mine?'Conversa devolvida à fila.':'A conversa está com você.');});
 $('sendHintPull').addEventListener('click',()=>mutate('assign',{},'A conversa está com você.'));
 $('convSetor').addEventListener('change',e=>mutate('sector',{department:e.target.value},'Setor atualizado.'));
 $('convResp').addEventListener('change',e=>mutate('handover',{uid:e.target.value},'Responsável atualizado.'));
 $('resolver').addEventListener('click',async()=>{if(!detail)return;const done=detail.conversation.status==='resolved';const r=await mutate('status',{status:done?'open':'resolved'},done?'Conversa reaberta.':'Conversa encerrada.');if(r&&r.protocolo)setStatus('Atendimento encerrado · chamado '+r.protocolo+'. Fica no Histórico.');});
 $('modoMsg').addEventListener('click',()=>setMode('mensagem'));$('modoNota').addEventListener('click',()=>setMode('nota'));
 $('assinaturaTroca').addEventListener('click',async()=>{try{const r=await api('/api/wa/settings',{sign:!meta.sign});meta.sign=r.sign;renderComposer();setStatus(r.sign?'As mensagens voltam a sair com o nome de quem responde.':'As mensagens passam a sair sem o nome.');}catch(e){setStatus(e.message,true);}});
 $('composer').addEventListener('submit',e=>{e.preventDefault();submit();});
 $('body').addEventListener('input',()=>{autoGrow();renderBar();if(detail)renderComposer();});
 $('body').addEventListener('keydown',e=>{
  if(slashTerm()!==null&&barMatches[0]&&(e.key==='Enter'||e.key==='Tab')){e.preventDefault();chooseQuick(barMatches[0]);return;}
  if(e.key==='Escape'&&slashTerm()!==null){$('body').value='';renderBar();return;}
  if((e.ctrlKey||e.metaKey)&&e.key==='/'){e.preventDefault();togglePicker();return;}
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit();}
 });
 $('btnRapidas').addEventListener('click',togglePicker);
 $('arquivo').accept=ACCEPT;
 $('btnAnexo').addEventListener('click',()=>$('arquivo').click());
 $('arquivo').addEventListener('change',e=>{chooseFile(e.target.files[0]);e.target.value='';});
 $('anexoTirar').addEventListener('click',()=>{anexo=null;if(detail)renderComposer();$('body').focus();});
 $('btnVoz').addEventListener('click',startVoice);
 $('corrigeTirar').addEventListener('click',()=>{pararCorrecao();$('body').value='';autoGrow();renderComposer();$('body').focus();});
 $('fotoArquivo').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)mudarFoto(f,false);});
 $('vozEnviar').addEventListener('click',()=>finishVoice(true));
 $('vozCancelar').addEventListener('click',()=>finishVoice(false));
 $('seletorFechar').addEventListener('click',closePicker);
 $('seletorBusca').addEventListener('input',renderPicker);
 $('seletorBusca').addEventListener('keydown',e=>{if(e.key==='Escape'){closePicker();$('body').focus();}if(e.key==='Enter'){e.preventDefault();const l=filterQuick(quick,$('seletorBusca').value);if(l[0])chooseQuick(l[0]);}});
 $('seletorGerenciar').addEventListener('click',openQuickManager);$('openQuickMgr').addEventListener('click',openQuickManager);
 $('grCancelar').addEventListener('click',()=>{resetQuickForm();renderQuickManager();});
 $('grForm').addEventListener('submit',async e=>{e.preventDefault();
  const payload={title:$('grTituloCampo').value,body:$('grTexto').value,category:$('grCategoria').value,shortcut:$('grAtalho').value};
  try{if(editingQuick)await api('/api/wa/quick',{action:'update',id:editingQuick.id,...payload});else await api('/api/wa/quick',{action:'create',office:$('grEscritorio').checked,...payload});
   await loadQuick(true);resetQuickForm();renderQuickManager();setStatus('Resposta rápida salva.');}catch(err){setStatus(err.message,true);}});
 $('simForm').addEventListener('submit',e=>{e.preventDefault();simulate($('simTexto').value);});
 $('meuNome').addEventListener('click',()=>{$('nomeCampo').value=me.name;$('nomeDlg').showModal();$('nomeCampo').focus();});
 $('nomeForm').addEventListener('submit',async e=>{e.preventDefault();try{const r=await api('/api/wa/me',{name:$('nomeCampo').value});me.name=r.name;$('nomeDlg').close();await loadMeta();renderAll();if(detail)renderComposer();setStatus('Nome atualizado.');}catch(err){setStatus(err.message,true);}});
 $('abrirContato').addEventListener('click',()=>{$('gaveta').hidden=false;});$('fecharGaveta').addEventListener('click',()=>{$('gaveta').hidden=true;});
 $('voltarLista').addEventListener('click',deselect);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('gaveta').hidden&&!document.querySelector('dialog[open]'))$('gaveta').hidden=true;});
 document.addEventListener('click',e=>{if(!$('seletor').hidden&&!$('seletor').contains(e.target)&&!$('btnRapidas').contains(e.target))closePicker();});
 $('generate').addEventListener('click',()=>mutate('generate',{},'Sugestão gerada. Confira antes de usar.'));
 $('openLab').addEventListener('click',openLab);$('closeLab').addEventListener('click',()=>$('aiLab').close());
 $('aiLab').addEventListener('close',()=>{labGeneration++;labBusy=false;$('labCase').disabled=false;$('labProvider').disabled=false;showCase();labStatus('');});
 $('labCase').addEventListener('change',showCase);$('labProvider').addEventListener('change',showCase);$('labRun').addEventListener('click',runLab);
}
// Seções no alto (27/12/2026): o menu lateral virou uma pílula à frente do título. Cada botão abre a sua janela;
// o botão aceso acompanha a janela aberta (fechou: volta para WhatsApp). No portal novo a pílula aparece no título da página.
// 28/12/2026: na pílula ficam Respostas rápidas, Histórico e Agora; WhatsApp, Painel gerencial, Operações e Laboratório de IA
// foram para o menu de três tracinhos, que fica aceso enquanto uma dessas janelas está aberta. Ainda no 28/12 o ☰ passou para o fim
// da pílula e Operações virou "Avisos aos clientes" no menu (era o mesmo botão da linha de setores, que saiu).
const NAV_DLG={openQuickMgr:'gerenciarRespostas',openHistAt:'histAt',openAgora:'agoraDlg',openReport:'sacReport',openOps:'opsDialog',openLab:'aiLab'};
const NAV_MENU=new Set(['openReport','openOps','openLab']);
function navPolegar(){const n=$('navSac'),p=n&&n.querySelector('.seg-pol'),a=n&&n.querySelector(':scope>button.ativo:not([hidden])');if(!p)return;if(!a||!a.offsetWidth){p.style.opacity='0';return;}p.style.opacity='';p.style.width=a.offsetWidth+'px';p.style.transform='translateX('+a.offsetLeft+'px)';}
function navMarcar(){let at='';for(const[b,d]of Object.entries(NAV_DLG)){const dl=$(d);if(dl&&dl.open)at=NAV_MENU.has(b)?'menuSacBt':b;}
 for(const b of $('navSac').querySelectorAll(':scope>button')){const on=b.id===at;b.classList.toggle('ativo',on);if(b.id!=='menuSacBt')b.setAttribute('aria-pressed',on?'true':'false');}navPolegar();}
// menu de três tracinhos (28/12/2026): abre embaixo do botão, com Esc, clique fora e setas; escolher um item fecha o menu
const menuItens=()=>[...$('menuSac').querySelectorAll('[data-mi]')].filter(b=>!b.hidden&&!b.disabled);
let menuTimer=0;
function menuAbrir(on,foco){
 const m=$('menuSac'),bt=$('menuSacBt'),aberto=!m.hidden&&!m.classList.contains('saindo');if(on===aberto)return;clearTimeout(menuTimer);
 if(on){
  const r=bt.getBoundingClientRect();m.style.maxHeight=Math.max(180,innerHeight-r.bottom-16)+'px';m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8||r.left))+'px';m.style.top=(r.bottom+8)+'px';
  m.classList.remove('saindo');m.hidden=false;const w=m.offsetWidth;if(parseFloat(m.style.left)+w>innerWidth-8)m.style.left=Math.max(8,innerWidth-w-8)+'px';
  void m.offsetWidth;m.classList.add('aberto');bt.setAttribute('aria-expanded','true');if(foco!==false){const f=menuItens()[0];if(f)f.focus();}
 }else{
  m.classList.remove('aberto');m.classList.add('saindo');bt.setAttribute('aria-expanded','false');
  menuTimer=setTimeout(()=>{m.hidden=true;m.classList.remove('saindo');},matchMedia('(prefers-reduced-motion:reduce)').matches?0:150);
  if(foco)bt.focus();
 }
}
function menuBind(){
 const m=$('menuSac'),bt=$('menuSacBt');
 bt.addEventListener('click',()=>menuAbrir(m.hidden||m.classList.contains('saindo')));
 m.addEventListener('click',ev=>{if(ev.target.closest('[data-mi]'))menuAbrir(false);});
 document.addEventListener('pointerdown',ev=>{if(!m.hidden&&!m.contains(ev.target)&&!bt.contains(ev.target))menuAbrir(false);});
 m.addEventListener('keydown',ev=>{
  const l=menuItens(),i=l.indexOf(document.activeElement);
  if(ev.key==='Escape'){ev.preventDefault();menuAbrir(false,true);}
  else if(ev.key==='Tab')menuAbrir(false);
  else if(['ArrowDown','ArrowUp','Home','End'].includes(ev.key)&&l.length){ev.preventDefault();const j=ev.key==='Home'?0:ev.key==='End'?l.length-1:(i+(ev.key==='ArrowDown'?1:-1)+l.length)%l.length;l[j].focus();}
 });
 bt.addEventListener('keydown',ev=>{if(ev.key==='ArrowDown'){ev.preventDefault();menuAbrir(true);}});
 addEventListener('resize',()=>menuAbrir(false));
}
// Modelo aprovado pela Meta (31/12/2026): para quem não escreveu nas últimas 24 h. A lista vem da Meta na hora; a tela só preenche os campos.
let modelos=[],modeloAlvo=null;
const moAtual=()=>modelos[$('moLista').selectedIndex]||null;
const moValores=()=>Object.fromEntries([...$('moCampos').querySelectorAll('input')].map(i=>[i.dataset.k,i.value.replace(/\s+/g,' ').trim()]));
function moPrevia(){
 const m=moAtual(),p=$('moPrevia');p.replaceChildren();if(!m){$('moEnviar').disabled=true;return;}
 const v=moValores();if(m.titulo)p.append(el('strong','',m.titulo),'\n');
 let last=0;for(const x of m.corpo.matchAll(/\{\{\s*([A-Za-z0-9_]{1,40})\s*\}\}/g)){p.append(m.corpo.slice(last,x.index),v[x[1]]?v[x[1]]:el('mark','',moRotulo(x[1])));last=x.index+x[0].length;}
 p.append(m.corpo.slice(last));if(m.rodape)p.append('\n',el('small','',m.rodape));
 $('moEnviar').disabled=!m.campos.every(k=>v[k]);
}
const moRotulo=k=>/^\d+$/.test(k)?'Campo '+k:k[0].toUpperCase()+k.slice(1).replace(/_/g,' ');
function moCampos(){
 const m=moAtual(),nome=modeloAlvo?.nome||'';
 $('moCampos').replaceChildren(...(m?.campos||[]).map(k=>{const l=el('label','',moRotulo(k)),i=el('input');i.maxLength=300;i.required=true;i.autocomplete='off';i.dataset.k=k;if(/^nome$/i.test(k)||(k==='1'&&/(ol[áa]|oi|prezad[oa](\(a\))?|bom dia|boa tarde|sr\.?|sra\.?)[,\s]*\{\{\s*1/i.test(m.corpo)))i.value=nome;i.addEventListener('input',moPrevia);l.append(i);return l;}));
 moPrevia();
}
async function modeloAbrir(){
 const c=detail?.conversation;if(!c)return;const nome=c.name&&c.name!==c.phone?c.name:'';
 const alvo=modeloAlvo={id:c.id,nome:nome.replace(/\s*\(.*\)\s*$/,'').split(/\s+/)[0]||''};modelos=[];
 $('moPara').textContent='Para '+(nome||phoneBr(c.phone))+', pelo número do '+(c.phone_number_id==='atendimento'?'Atendimento':'Financeiro')+'.';
 $('moCorpo').hidden=true;$('moErro').hidden=true;$('moEnviar').disabled=true;$('moEspera').hidden=false;$('moEspera').textContent='Buscando os modelos aprovados…';$('modeloDlg').showModal();
 try{
  const r=await api('/api/wa/modelos');if(modeloAlvo!==alvo)return;modelos=r.items;
  if(!modelos.length){$('moEspera').textContent='Ainda não há modelo aprovado. A administração cria no Gerenciador do WhatsApp, em Modelos de mensagem, e a Meta aprova.';return;}
  $('moLista').replaceChildren(...modelos.map(m=>new Option(m.nome.replace(/_/g,' ').replace(/^./,x=>x.toUpperCase()))));$('moEspera').hidden=true;$('moCorpo').hidden=false;moCampos();
 }catch(e){if(modeloAlvo===alvo){$('moEspera').hidden=true;$('moErro').textContent=e.message;$('moErro').hidden=false;}}
}
async function modeloEnviar(ev){
 ev.preventDefault();const m=moAtual(),bt=$('moEnviar'),alvo=modeloAlvo;if(!m||!alvo||bt.disabled)return;bt.disabled=true;$('moErro').hidden=true;
 try{
  await api('/api/conversations/'+alvo.id+'/modelo',{nome:m.nome,idioma:m.idioma,valores:moValores(),requestId:crypto.randomUUID()});
  $('modeloDlg').close();setStatus('Modelo enviado ao WhatsApp.');
 }catch(e){
  // sem resposta certa da Meta não deixa repetir pela mesma janela: a conversa mostra o que ficou registrado
  if(!e.status||e.status===422||e.status>=500&&e.status!==502){$('modeloDlg').close();setStatus(e.message+' Confira a conversa antes de tentar de novo.',true);}
  else{$('moErro').textContent=e.message;$('moErro').hidden=false;bt.disabled=false;}
 }
 refresh().catch(()=>{});
}
// + do topo (28/12/2026): cadastra o contato no número escolhido (Financeiro ou, quando ligado, Atendimento) e abre a conversa
function novoContatoAbrir(){const dois=numeroLigado('atendimento');$('ncNumeroCaixa').hidden=!dois;$('ncNumero').value=dois&&numero==='atendimento'?'atendimento':'cobranca';$('ncOnde').textContent=dois?'A conversa abre na hora, no número que você escolher.':'Fica no número do financeiro e a conversa abre na hora.';$('ncNome').value='';$('ncFone').value='';$('ncErro').hidden=true;$('novoContatoDlg').showModal();$('ncNome').focus();}
async function novoContatoSalvar(ev){
 ev.preventDefault();const bt=$('ncSalvar');if(bt.disabled)return;bt.disabled=true;$('ncErro').hidden=true;
 const onde=$('ncNumeroCaixa').hidden?'cobranca':$('ncNumero').value;
 try{
  const r=await api('/api/wa/contato',{name:$('ncNome').value,phone:$('ncFone').value,...(onde==='atendimento'?{numero:onde}:{})});
  $('novoContatoDlg').close();if(numero!==onde)trocarNumero(onde);
  if(view==='minhas'||view==='resolvidas')view='abertas';sector='todos';
  await refresh().catch(()=>{});await select(r.conversationId);
  setStatus(r.existing?'Esse número já estava cadastrado: a conversa dele está aberta.':'Contato adicionado. A conversa está aberta.');
 }catch(e){$('ncErro').textContent=e.message;$('ncErro').hidden=false;}finally{bt.disabled=false;}
}
function numBind(){
 $('numeroSac').addEventListener('click',ev=>{const b=ev.target.closest('button[data-num]');if(b)trocarNumero(b.dataset.num);});
 $('voltarCobranca').addEventListener('click',()=>trocarNumero('cobranca'));
 if(window.ResizeObserver)new ResizeObserver(numPolegar).observe($('numeroSac'));
 renderNumero();
}
function navBind(){
 // trocar de seção fecha a janela da seção anterior (uma por vez); o ☰ só abre o menu
 const trocaSecao=ev=>{const b=ev.target.closest('button');if(!b||!(b.id in NAV_DLG||b.id==='navWhats'))return;for(const[bt,d]of Object.entries(NAV_DLG)){const dl=$(d);if(bt!==b.id&&dl&&dl.open)dl.close();}};
 $('navSac').addEventListener('click',trocaSecao,true);$('menuSac').addEventListener('click',trocaSecao,true);
 $('navWhats').addEventListener('click',navMarcar);
 const mo=new MutationObserver(navMarcar);for(const d of Object.values(NAV_DLG)){const dl=$(d);if(dl)mo.observe(dl,{attributes:true,attributeFilter:['open']});}
 new MutationObserver(navPolegar).observe($('navSac'),{attributes:true,subtree:true,attributeFilter:['hidden']});
 if(window.ResizeObserver)new ResizeObserver(navPolegar).observe($('navSac'));
 navMarcar();
}
async function start(){
 const d=new Date();$('hoje').textContent=String(d.getDate()).padStart(2,'0')+' '+d.toLocaleDateString('pt-BR',{month:'short'}).replace('.','');
 try{
  // Dentro do portal (tools/fb-sac/), portal-boot.js entrega o login do próprio portal: sem segunda senha.
  const portal=typeof window.FBSAC_PORTAL==='function'?window.FBSAC_PORTAL():null;
  if(portal){
   ({settings,auth,firebase}=portal);
   if(!/^https:\/\/[a-z0-9.-]+$/i.test(settings.apiOrigin))throw new Error();
   $('loginForm').hidden=true;$('logout').hidden=true;document.documentElement.classList.add('em-portal');
  }else{
   ({settings}=await import('./config.js'));
   if(!settings.firebase?.projectId||!settings.firebase?.apiKey||!/^https:\/\/[a-z0-9.-]+$/i.test(settings.apiOrigin))throw new Error();
   const app=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js');
   firebase=await import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js');
   auth=firebase.getAuth(app.initializeApp(settings.firebase,'wa-homologacao'));
   await firebase.setPersistence(auth,firebase.browserSessionPersistence);
  }
  sac=createSacUI({api,el,button,setStatus,refresh,getCurrent:()=>({selected,me,epoch,selectionEpoch:selEpoch})});
  media=createMediaUI({apiOrigin:()=>settings.apiOrigin,token:()=>auth.currentUser.getIdToken(),el,icon,setStatus});
  hist=createHistoryUI({$,api,apiOrigin:()=>settings.apiOrigin,token:()=>auth.currentUser.getIdToken(),setStatus,onDone:()=>loadMeta().then(()=>{renderNumero();return refresh();}).catch(e=>setStatus(e.message,true))});
  ia=createIaUI({$,api,setStatus});
  atend=createAtendimentosUI({$,el,icon,api,setStatus,phoneBr,initials,tone,getMeta:()=>meta,abrir:id=>select(id).catch(e=>setStatus(e.message,true))});
  msgs=createMensagensUI({$,el,icon,api,setStatus,phoneBr,initials,tone,foto,getMe:()=>me,getDetail:()=>detail,corrigir:comecarCorrecao,atualizar:refresh});
  bind();msgs.bind();hist.bind();ia.bind();atend.bind();navBind();numBind();menuBind();
  $('novoContato').addEventListener('click',novoContatoAbrir);$('miNumeros').addEventListener('click',()=>openNumbers());$('miTestar').addEventListener('click',()=>openSimulator());$('setorAtivo').addEventListener('click',()=>{sector='todos';renderAll();});$('ncForm').addEventListener('submit',novoContatoSalvar);$('sendHintModelo').addEventListener('click',modeloAbrir);$('moLista').addEventListener('change',moCampos);$('moForm').addEventListener('submit',modeloEnviar);
  // FB SAC sozinho numa guia do navegador (tela grande): o botão só aparece dentro do portal
  const sozinho=window.top===window;document.documentElement.classList.toggle('sozinho',sozinho);$('abrirGuia').hidden=sozinho;
  $('abrirGuia').addEventListener('click',()=>{const w=window.open(location.href,'_blank');if(w){try{w.opener=null;}catch{}}else setStatus('O navegador bloqueou a nova guia. Permita janelas deste site e tente de novo.',true);});
  firebase.onAuthStateChanged(auth,async user=>{
   clear();const e=epoch;if(!user){if(settings.portal)setStatus('Entre no portal para usar o FB SAC.',true);return;}
   try{
    const u=await api('/api/me');if(e!==epoch)return;
    if(u.stage!=='homologacao')throw new Error('O servidor não está em homologação.');
    me=u;await loadMeta();if(e!==epoch)return;
    $('openLab').hidden=u.role!=='admin';$('app').hidden=false;$('login').hidden=true;
    await sac.load();renderAll();await refresh();
   }catch(err){if(e===epoch){await firebase.signOut(auth);setStatus(err.message,true);}}
  });
  setInterval(()=>{if(naTela()&&!busy&&!polling&&!recording&&me)refresh().catch(e=>setStatus(e.message,true));},5000);
 }catch{setStatus(window.FBSAC_PORTAL?'Não foi possível carregar o login do portal. Recarregue a página.':'Configure config.js no ambiente privado de homologação. A demonstração continua disponível.',true);$('loginForm').hidden=true;}
}
start();
