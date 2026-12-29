import {pdfChamados} from './pdf-chamado.js';
// Histórico de atendimentos (chamados, filtros como no Digisac, exportação) e "Agora" (cartões por atendente com
// os clientes em atendimento). 27/12/2026. Todo conteúdo dinâmico entra por textContent; nada vira HTML.
const SITUACAO={encerrado:'Encerrado',atendimento:'Em atendimento',fila:'Na fila'};
const KIND={image:'Imagem',video:'Vídeo',audio:'Áudio',document:'Documento',sticker:'Figurinha',location:'Localização',contacts:'Contato'};
const dataHora=t=>t?new Date(t).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const curta=t=>{if(!t)return '';const d=new Date(t);return d.toDateString()===new Date().toDateString()?d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric'});};
function duracao(a,b){if(!a||!b||b<a)return '';const m=Math.round((b-a)/60000);if(m<60)return m+' min';const h=Math.floor(m/60);if(h<24)return h+' h '+String(m%60).padStart(2,'0')+' min';const d=Math.floor(h/24);return d+' d '+(h%24)+' h';}
const isoDia=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
// célula de planilha: separador ";" (Excel em português) e sem fórmula escondida (=, +, -, @ no começo)
export function celulaCsv(v){let s=v==null?'':String(v);if(/^[=+\-@\t\r]/.test(s))s="'"+s;return /[";\n\r]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;}
export function csvAtendimentos(items,phoneBr){
 const cab=['Chamado','Situação','Contato','Número','Setor','Atendente','Participantes','Aberto em','Encerrado em','Duração','Mensagens recebidas','Mensagens enviadas','Encerrado por'];
 const linhas=items.map(x=>[x.protocolo||'',SITUACAO[x.situacao]||x.situacao,x.contato||'',phoneBr(x.numero),x.setor||'',x.atendente||'',(x.participantesNomes||[]).join(', '),
  dataHora(x.aberto),dataHora(x.encerrado),duracao(x.aberto,x.encerrado),x.recebidas??'',x.enviadas??'',x.encerradoPor||'']);
 return '\ufeff'+[cab,...linhas].map(l=>l.map(celulaCsv).join(';')).join('\r\n');
}
export function createAtendimentosUI({$,el,icon,api,setStatus,phoneBr,initials,tone,getMeta,abrir}){
 let ultimos=[],buscando=false,agoraTimer=null;
 const td=(t,cls)=>el('td',cls||'',t==null?'':String(t));
 function preencherSelects(){
  const meta=getMeta();if(!meta)return;
  const s=$('haSetor'),a=$('haAtendente'),vs=s.value,va=a.value;
  s.replaceChildren(new Option('Todos',''),...meta.departments.map(d=>new Option(d.name,d.id)));s.value=vs;
  a.replaceChildren(new Option('Todos',''),...meta.team.map(p=>new Option(p.name,p.uid)));a.value=va;
 }
 function padrao(){
  const hoje=Date.now();$('haDe').value=isoDia(hoje-6*86400000);$('haAte').value=isoDia(hoje);
  for(const id of ['haTipo','haSituacao','haSetor','haAtendente','haPart','haOrdem'])$(id).selectedIndex=0;
  for(const id of ['haContato','haNumero','haProtocolo'])$(id).value='';
 }
 function consulta(){
  const q=new URLSearchParams();
  const put=(k,v)=>{if(v)q.set(k,v);};
  put('de',$('haDe').value);put('ate',$('haAte').value);put('tipo',$('haTipo').value);put('situacao',$('haSituacao').value);put('setor',$('haSetor').value);
  put('atendente',$('haAtendente').value);put('participacao',$('haPart').value);put('contato',$('haContato').value.trim());put('numero',$('haNumero').value.replace(/\D/g,''));
  put('protocolo',$('haProtocolo').value.replace(/\D/g,''));put('ordem',$('haOrdem').value);q.set('limite','2000');
  return '/api/atendimentos?'+q.toString();
 }
 async function buscar(){
  if(buscando)return;buscando=true;$('haBuscar').disabled=true;$('haResumo').textContent='Buscando…';
  try{
   const r=await api(consulta());ultimos=r.items||[];
   $('haResumo').textContent=ultimos.length?(ultimos.length+(ultimos.length===1?' atendimento':' atendimentos')+(r.mais?' (mostrando os '+r.limite+' primeiros; refine os filtros)':'')):'Nenhum atendimento com esses filtros.';
   $('haExportar').disabled=$('haPdf').disabled=!ultimos.length;desenhar();
  }catch(e){$('haResumo').textContent='';setStatus(e.message,true);}
  finally{buscando=false;$('haBuscar').disabled=false;}
 }
 function desenhar(){
  const alvo=$('haLista');
  if(!ultimos.length){alvo.replaceChildren(el('p','ha-vazio suave','Escolha os filtros e toque em Buscar.'));return;}
  const tab=el('table','ha-tabela'),cab=el('tr');
  for(const h of ['Chamado','Situação','Contato','Número','Setor','Atendente','Aberto em','Encerrado em','Duração',''])cab.append(el('th','',h));
  const thead=el('thead');thead.append(cab);const tb=el('tbody');
  for(const x of ultimos){
   const tr=el('tr','ha-linha');tr.tabIndex=0;tr.title='Abrir a conversa';
   const sit=el('td');sit.append(el('span','ha-sit '+x.situacao,SITUACAO[x.situacao]||x.situacao));
   const quem=el('td','ha-contato');quem.append(el('strong','',x.contato||'Sem nome'));if(x.simulado)quem.append(el('small','ha-sim','simulado'));if(x.site)quem.append(el('small','ha-sim','site'));if(x.instagram)quem.append(el('small','ha-sim','instagram'));
   const at=el('td');at.append(el('span','',x.atendente||'—'));if((x.participantesNomes||[]).length>1)at.append(el('small','ha-part','com '+x.participantesNomes.filter(n=>n!==x.atendente).join(', ')));
   tr.append(td(x.protocolo||'—','ha-proto'),sit,quem,td(phoneBr(x.numero),'ha-num'),td(x.setor||'—'),at,td(dataHora(x.aberto)),td(dataHora(x.encerrado)||'—'),td(duracao(x.aberto,x.encerrado)||'—'));
   const pd=el('td','ha-pdf');if(x.protocolo){const b=el('button','btn-borda pequeno');b.type='button';b.title='Baixar o chamado '+x.protocolo+' em PDF';b.setAttribute('aria-label',b.title);b.append(icon('baixar'),'PDF');
    b.addEventListener('click',async e=>{e.stopPropagation();b.disabled=true;await baixarPdf([x]);b.disabled=false;});b.addEventListener('keydown',e=>e.stopPropagation());pd.append(b);}tr.append(pd);
   const ir=()=>{$('histAt').close();abrir(x.conversa);};
   tr.addEventListener('click',ir);tr.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();ir();}});
   tb.append(tr);
  }
  tab.append(thead,tb);const caixa=el('div','ha-rolagem');caixa.append(tab);alvo.replaceChildren(caixa);
 }
 const PDF_MAX=60;
 async function baixarPdf(itens){
  const l=itens.filter(x=>x.protocolo);if(!l.length)return;
  if(l.length>PDF_MAX){setStatus('São '+l.length+' chamados. O PDF junta até '+PDF_MAX+' por vez: diminua o período ou use os filtros.',true);return;}
  try{
   const todos=[];for(const x of l){if(l.length>1)$('haResumo').textContent='Preparando PDF: '+(todos.length+1)+' de '+l.length+'…';todos.push(await api('/api/atendimentos/chamado?numero='+x.protocolo));}
   const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([pdfChamados(todos,phoneBr)],{type:'application/pdf'}));
   a.download=l.length===1?'chamado-'+l[0].protocolo+'.pdf':'chamados-fb-sac-'+isoDia(Date.now())+'.pdf';document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);
   setStatus(l.length===1?'PDF do chamado '+l[0].protocolo+' baixado.':'PDF com '+l.length+' chamados baixado.');
  }catch(e){setStatus(e.message,true);}
  finally{if(l.length>1)$('haResumo').textContent=ultimos.length+' atendimentos';}
 }
 function exportar(){
  if(!ultimos.length)return;
  const blob=new Blob([csvAtendimentos(ultimos,phoneBr)],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='atendimentos-fb-sac-'+isoDia(Date.now())+'.csv';
  document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},1000);
  setStatus('Planilha exportada ('+ultimos.length+' atendimentos).');
 }
 function abrirHistorico(){preencherSelects();if(!$('haDe').value)padrao();const d=$('histAt');if(!d.open)d.showModal();if(!ultimos.length)buscar();}
 // ---------- Agora ----------
 function previa(c){
  const p=el('span','ag-previa');
  if(c.ultimaDir==='out')p.append(icon('lidas','ag-lidas'));
  p.append(c.ultima||(c.ultimaTipo?KIND[c.ultimaTipo]||'Mensagem':''));return p;
 }
 function cartao(titulo,sub,online,convs,cls){
  const card=el('article','ag-card'+(cls?' '+cls:''));
  const topo=el('header','ag-cab'),av=el('span','avatar '+tone(titulo),initials(titulo));
  const q=el('div','ag-quem');q.append(el('strong','',titulo));
  if(sub!=null){const s=el('span','ag-st'+(online?' on':''),sub);q.append(s);}
  topo.append(av,q);card.append(topo);
  const lista=el('div','ag-lista');
  if(!convs.length)lista.append(el('p','ag-vazio','Nenhum chamado aberto para este atendente.'));
  for(const c of convs){
   const b=el('button','ag-conv');b.type='button';b.title='Abrir a conversa com '+(c.contato||'o cliente');
   const ca=el('span','avatar '+tone(c.contato||c.numero),initials(c.contato||c.numero));
   const meio=el('span','ag-meio'),l1=el('span','ag-l1');l1.append(el('strong','',c.contato||phoneBr(c.numero)),el('time','',curta(c.ultimaEm)));
   meio.append(l1,previa(c));b.append(ca,meio);
   b.addEventListener('click',()=>{$('agoraDlg').close();abrir(c.id);});lista.append(b);
  }
  card.append(lista,el('footer','ag-rod','Total de chamados abertos: '+convs.length));
  return card;
 }
 async function carregarAgora(){
  try{
   const r=await api('/api/agora');
   const cards=[];
   if(r.fila.length)cards.push(cartao('Fila',null,false,r.fila,'fila'));
   const pessoas=r.pessoas.slice().sort((a,b)=>(b.conversas.length>0)-(a.conversas.length>0)||a.nome.localeCompare(b.nome,'pt-BR'));
   for(const p of pessoas)cards.push(cartao(p.nome,p.fora?'Fora da equipe':p.online?'Online':'Offline',p.online,p.conversas));
   const fila=cards[0]&&r.fila.length?cards[0]:null;if(fila)fila.querySelector('.ag-quem').append(el('span','ag-st','Sem atendente'));
   $('agoraGrade').replaceChildren(...cards);
   $('agoraEm').textContent='Atualizado às '+new Date(r.em).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  }catch(e){setStatus(e.message,true);}
 }
 function abrirAgora(){const d=$('agoraDlg');if(!d.open)d.showModal();carregarAgora();clearInterval(agoraTimer);agoraTimer=setInterval(()=>{if(d.open&&!document.hidden)carregarAgora();},15000);}
 function bind(){
  $('openHistAt').addEventListener('click',abrirHistorico);
  $('openAgora').addEventListener('click',abrirAgora);
  $('agoraAtualizar').addEventListener('click',carregarAgora);
  $('agoraDlg').addEventListener('close',()=>clearInterval(agoraTimer));
  $('haForm').addEventListener('submit',e=>{e.preventDefault();buscar();});
  $('haLimpar').addEventListener('click',()=>{padrao();buscar();});
  $('haExportar').addEventListener('click',exportar);
  $('haPdf').addEventListener('click',async()=>{$('haPdf').disabled=true;await baixarPdf(ultimos);$('haPdf').disabled=!ultimos.length;});
 }
 return {bind,abrirHistorico,abrirAgora,preencherSelects};
}
