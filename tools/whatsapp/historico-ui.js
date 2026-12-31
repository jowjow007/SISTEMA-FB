// Importar as conversas do celular antigo (administração). Lê, no próprio navegador, a pasta
// "… - CONVERSAS" (pacote _importacao/historico.json, gerado no computador do escritório; o próprio
// pacote diz de qual número é: Financeiro ou Atendimento) e manda ao servidor do FB SAC em lotes; depois sobe só os arquivos que ainda faltam.
// Pode parar e rodar de novo: o servidor não repete o que já entrou. Nada vai para os clientes.
// Arquivo acima de 50 MB sobe em partes (a Cloudflare não aceita um pedido com mais de 100 MB), então não há limite de tamanho.
const LOTE_BYTES=350000,LOTE_MSGS=300,PARALELO=3,EM_PARTES=50*1048576;
const fmt=n=>Number(n||0).toLocaleString('pt-BR');
const mb=n=>(Number(n||0)/1048576).toLocaleString('pt-BR',{maximumFractionDigits:1})+' MB';
const enc=new TextEncoder();

export function lotes(chats){
 const out=[];let cur=[],bytes=0,msgs=0;
 const flush=()=>{if(cur.length)out.push(cur);cur=[];bytes=0;msgs=0;};
 for(const c of chats){
  for(let i=0;i<c.messages.length;i+=LOTE_MSGS){
   const part={phone:c.phone,name:c.name||null,messages:c.messages.slice(i,i+LOTE_MSGS).map(({file,...m})=>file?{...m,file:{name:file.name}}:m)};
   const size=enc.encode(JSON.stringify(part)).length;
   if(cur.length&&(bytes+size>LOTE_BYTES||msgs+part.messages.length>LOTE_MSGS||cur.length>=150))flush();
   cur.push(part);bytes+=size;msgs+=part.messages.length;
  }
 }
 flush();return out;
}

export function createHistoryUI({$,api,apiOrigin,token,setStatus,onDone}){
 let running=false,stopping=false;
 const show=t=>{$('histTexto').textContent=t;};
 async function resumo(){
  try{const r=await api('/api/historico');
   $('histJa').textContent=r.mensagens?'Já no sistema: '+fmt(r.conversas)+' conversas, '+fmt(r.mensagens)+' mensagens e '+fmt(r.arquivos)+' arquivos ('+mb(r.bytes)+')'+(r.atendimento?', sendo '+fmt(r.atendimento)+(r.atendimento===1?' conversa':' conversas')+' do Atendimento':'')+'.':'Nada importado ainda.';
  }catch(e){$('histJa').textContent=e.message;}
 }
 function open(){
  $('histEscolher').disabled=running;$('histParar').hidden=!running;
  if(!running){$('histProgresso').hidden=true;resumo();}
  $('historico').showModal();
 }
 async function emPartes(id,info,andou){
  const rota='/api/historico/partes/'+encodeURIComponent(id)+'/',size=info.f.size,dados={size,mime:info.mime||info.f.type||'application/octet-stream',name:info.name||info.f.name};
  const ini=await api(rota+'iniciar',dados);if(ini.ja)return;
  const {envio,parte}=ini,partes=[];
  try{
   for(let n=1,de=0;de<size;n++,de+=parte){
    const corpo=info.f.slice(de,de+parte);
    for(let t=1;;t++){
     if(stopping)throw new Error('parado');
     try{
      const r=await fetch(apiOrigin()+rota+'parte',{method:'POST',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/octet-stream','X-Anexo':encodeURIComponent(JSON.stringify({envio,n}))},body:corpo,signal:AbortSignal.timeout(600000)});
      const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'o servidor recusou (código '+r.status+')');
      partes.push({partNumber:d.partNumber,etag:d.etag});break;
     }catch(e){if(t>=4)throw e;await new Promise(ok=>setTimeout(ok,t*2000));}
    }
    andou(Math.min(size,de+parte));
   }
   await api(rota+'concluir',{envio,partes,...dados});
  }catch(e){api(rota+'cancelar',{envio}).catch(()=>{});throw e;}
 }
 async function sendFile(id,info,andou){
  if(info.f.size>EM_PARTES)return emPartes(id,info,andou);
  const r=await fetch(apiOrigin()+'/api/historico/arquivo/'+encodeURIComponent(id),{method:'POST',
   headers:{Authorization:'Bearer '+await token(),'Content-Type':info.mime||info.f.type||'application/octet-stream','X-Anexo':encodeURIComponent(JSON.stringify({name:info.name||info.f.name}))},
   body:info.f,signal:AbortSignal.timeout(600000)});
  if(!r.ok){let m='o servidor recusou (código '+r.status+')';try{m=(await r.json()).error||m;}catch{}throw new Error(m);}
 }
 async function run(fileList){
  const files=[...fileList];
  const pkg=files.find(f=>/(^|\/)_importacao\/historico\.json$/.test(f.webkitRelativePath||''));
  if(!pkg)throw new Error('Não achei o pacote (_importacao/historico.json) nessa pasta. Escolha a pasta que termina em "- CONVERSAS".');
  const base=pkg.webkitRelativePath.replace(/_importacao\/historico\.json$/,'');
  const byPath=new Map(files.map(f=>[f.webkitRelativePath,f]));
  let data;try{data=JSON.parse(await pkg.text());}catch{throw new Error('O pacote do histórico está corrompido.');}
  if(data?.versao!==1||!Array.isArray(data.chats))throw new Error('Pacote do histórico em formato desconhecido.');
  if(data.numero!==undefined&&!['cobranca','atendimento'].includes(data.numero))throw new Error('O pacote não diz de qual número é.');
  const numero=data.numero||'cobranca',rot=numero==='atendimento'?'Atendimento':'Financeiro',pre=numero==='atendimento'?'hist-at-':'hist-';
  if(!confirm('Importar as conversas para o número '+rot+'?'))return {cancelado:true};
  const fileOf=new Map();let totalMsgs=0;
  for(const c of data.chats)for(const m of c.messages||[]){totalMsgs++;if(m.file)fileOf.set(pre+c.phone+'-'+m.k,{...m.file,f:byPath.get(base+m.file.path)});}
  const batches=lotes(data.chats);
  let sent=0,novas=0,faltam=[];
  for(const b of batches){
   if(stopping)return {parado:true};
   const r=await api('/api/historico/lote',{origem:String(data.origem||'').slice(0,200),numero,chats:b});
   sent+=b.reduce((n,c)=>n+c.messages.length,0);novas+=r.novas;faltam.push(...r.faltam);
   $('histBarra').value=sent/totalMsgs*0.15;
   show(rot+' · Mensagens: '+fmt(sent)+' de '+fmt(totalMsgs)+'…');
  }
  const queue=faltam.filter(id=>fileOf.get(id)?.f),semArquivo=faltam.length-queue.length;
  const totalBytes=queue.reduce((n,id)=>n+(fileOf.get(id).f.size||0),0);
  let done=0,doneBytes=0,falhas=0,vazios=0;const motivos=[],andando=new Map(),subindo=()=>[...andando.values()].reduce((n,x)=>n+x,0);
  const tick=()=>{$('histBarra').value=0.15+(totalBytes?(doneBytes+subindo())/totalBytes:1)*0.85;
   show('Mensagens: '+fmt(sent)+' de '+fmt(totalMsgs)+' · Arquivos: '+fmt(done)+' de '+fmt(queue.length)+' ('+mb(doneBytes+subindo())+' de '+mb(totalBytes)+')'+(falhas?' · '+fmt(falhas)+' com falha':''));};
  tick();
  const worker=async()=>{
   while(queue.length&&!stopping){
    const id=queue.shift(),info=fileOf.get(id),andou=n=>{andando.set(id,n);tick();};
    try{try{await sendFile(id,info,andou);}catch(e){if(stopping)throw e;andando.delete(id);await sendFile(id,info,andou);}}
    catch(e){falhas++;if(!info.f.size)vazios++;motivos.push(mb(info.f.size)+': '+(e.name==='TimeoutError'?'demorou demais para subir':e.message));}
    andando.delete(id);done++;doneBytes+=info.f.size||0;tick();
   }
  };
  await Promise.all(Array.from({length:PARALELO},worker));
  return {parado:stopping,novas,totalMsgs,arquivos:done-falhas,falhas,vazios,semArquivo,motivos};
 }
 async function start(fileList){
  if(running||!fileList?.length)return;
  running=true;stopping=false;$('histEscolher').disabled=true;$('histParar').hidden=false;$('histParar').disabled=false;
  $('histProgresso').hidden=false;$('histBarra').value=0;show('Lendo a pasta…');
  try{
   const r=await run(fileList);
   if(r.cancelado){show('Nada foi importado.');return;}
   if(r.parado)show('Parado. Rode de novo quando quiser: o que já entrou não se repete.');
   else show('Pronto. '+fmt(r.novas)+' mensagens novas no sistema (de '+fmt(r.totalMsgs)+' no backup) e '+fmt(r.arquivos)+' arquivos guardados.'
    +(r.falhas?' '+fmt(r.falhas)+(r.falhas===1?' arquivo falhou':' arquivos falharam')+' ('+r.motivos.slice(0,3).join('; ')+'). '+(r.vazios===r.falhas?'Já estavam vazios no próprio celular: não adianta rodar de novo.':'Rode de novo para tentar outra vez.'):'')
    +(r.semArquivo?' '+fmt(r.semArquivo)+' arquivos não estavam na pasta escolhida.':''));
   if(!r.parado)$('histBarra').value=1;
   setStatus(r.parado?'Importação parada.':'Histórico do celular antigo importado.');
  }catch(e){show(e.message);setStatus(e.message,true);}
  finally{running=false;stopping=false;$('histEscolher').disabled=false;$('histParar').hidden=true;resumo();onDone?.();}
 }
 function bind(){
  $('histEscolher').addEventListener('click',()=>$('histPasta').click());
  $('histPasta').addEventListener('change',e=>{const f=e.target.files;start(f).finally(()=>{e.target.value='';});});
  $('histParar').addEventListener('click',()=>{stopping=true;$('histParar').disabled=true;show('Parando depois dos arquivos que já estão subindo…');});
 }
 return {open,bind,get running(){return running;}};
}
