// Histórico do WhatsApp antigo do financeiro (backup do celular, decisão de 26/12/2026: "Importar
// para o FB SAC"). Entra só pela administração, em homologação, pela tela "Números" › "Importar
// conversas do celular antigo". As mensagens ficam com status 'historico': não abrem a janela de
// 24 h, não contam como não lidas, não liberam resposta e não mudam a situação de conversas que já
// existem. Conversa nova criada pelo histórico nasce resolvida (não entra na fila).
// Repetir a importação não duplica nada (ID fixo por contato + ID da mensagem no backup).
import {ensureMedia,baseMime,safeName} from './media.js';
import {ATENDIMENTO} from './numeros.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), now=()=>Date.now(), uuid=()=>crypto.randomUUID();
const MB=1048576;
// Anexo do histórico: até 100 MB (31/12/2026, eram 64), o teto da Cloudflare para um pedido no workers.dev.
// Em bytes decimais (100.000.000) para ficar abaixo desse teto qualquer que seja a conta dele; o arquivo vai
// direto do pedido para o R2 (FixedLengthStream), sem ocupar a memória do Worker.
// Arquivo maior que isso sobe em partes (importPartes), sem limite prático de tamanho.
export const LOTE_MAX=1*MB, ARQUIVO_MAX=100*1000*1000, PARTE=20*MB, PARTES_MAX=10000;
// Tamanho das partes: 20 MB; só cresce em arquivos com mais de ~195 GB (o R2 aceita até 10.000 partes iguais).
export const tamanhoParte=size=>Math.max(PARTE,Math.ceil(size/PARTES_MAX));
const KINDS=new Set(['text','image','sticker','audio','video','document','contacts']);
const FILE_KINDS=new Set(['image','sticker','audio','video','document']);
const PHONE=/^\d{10,15}$/, KEY=/^[\w.-]{1,100}$/;
const FIRST=Date.UTC(2009,0,1);
// Segundo número (28/12/2026): o histórico do Atendimento entra com a identificação 'atendimento', separado do Financeiro (numeros.js).
export {ATENDIMENTO};
export const histId=(phone,k,numero)=>(numero===ATENDIMENTO?'hist-at-':'hist-')+phone+'-'+k;
const response=(value,status=200)=>({status,value}), error=(message,status=400)=>response({error:message},status);
const clean=v=>String(v).replace(/[<>\p{Cc}]/gu,' ').replace(/\s+/g,' ').trim();

let ready;
export async function ensureHistory(db){
 if(ready===db)return;
 await ensureMedia(db);
 await db.batch([
  // Até quando vai o histórico de cada conversa: o que é anterior não conta como não lido.
  stmt(db,'CREATE TABLE IF NOT EXISTS wa_hist (conversation_id TEXT PRIMARY KEY, until INTEGER NOT NULL, imported_at INTEGER NOT NULL)'),
  // A lista deixa de ler conversas resolvidas antigas a cada atualização (só aparecem na busca).
  stmt(db,'CREATE INDEX IF NOT EXISTS wa_conv_updated ON wa_conversations(updated_at)'),
  stmt(db,'CREATE INDEX IF NOT EXISTS wa_conv_status ON wa_conversations(status,updated_at)')
 ]);
 ready=db;
}

// Confere um lote vindo da tela. Devolve {chats} limpo ou {error}.
export function readLote(b,at=now()){
 if(b?.numero!==undefined&&!['cobranca',ATENDIMENTO].includes(b.numero))return {error:'Número do lote inválido'};
 const numero=b?.numero===ATENDIMENTO?ATENDIMENTO:'cobranca';
 if(!Array.isArray(b?.chats)||!b.chats.length||b.chats.length>200)return {error:'Lote inválido'};
 const chats=[],seen=new Set();let total=0;
 for(const c of b.chats){
  if(!c||typeof c!=='object'||!PHONE.test(String(c.phone||'')))return {error:'Número inválido no lote'};
  if(!Array.isArray(c.messages)||!c.messages.length||c.messages.length>400)return {error:'Mensagens inválidas no lote'};
  const name=typeof c.name==='string'&&clean(c.name)?clean(c.name).slice(0,200):null;
  const messages=[];
  for(const m of c.messages){
   if(!m||typeof m!=='object'||!KEY.test(String(m.k||''))||!['in','out'].includes(m.d)||!KINDS.has(m.kind))return {error:'Mensagem inválida no lote'};
   if(!Number.isSafeInteger(m.t)||m.t<FIRST||m.t>at+86400000)return {error:'Data inválida no lote'};
   const body=typeof m.body==='string'?m.body.slice(0,16000):'';
   if(m.kind==='text'&&!body.trim())continue;
   const id=histId(c.phone,m.k,numero);if(seen.has(id))continue;seen.add(id);
   const file=m.file&&typeof m.file==='object'&&FILE_KINDS.has(m.kind)?{name:safeName(m.file.name)||null}:null;
   messages.push({id,k:m.k,d:m.d,t:m.t,kind:m.kind,body,file});
  }
  total+=messages.length;
  if(messages.length)chats.push({phone:c.phone,name,messages});
 }
 if(total>1000)return {error:'Lote grande demais'};
 return {chats,numero};
}

// Grava um lote. Cinco comandos numa transação só (json_each), qualquer que seja o tamanho do lote.
export async function importLote(db,env,u,chats,numero='cobranca'){
 await ensureHistory(db);
 const at=numero===ATENDIMENTO,number=at?ATENDIMENTO:env.META_PHONE_NUMBER_ID,t=now();
 const heads=chats.map(c=>({phone:c.phone,name:c.name,cid:uuid(),vid:uuid(),until:Math.max(...c.messages.map(m=>m.t))}));
 const rows=chats.flatMap(c=>c.messages.map(m=>({id:m.id,pid:(at?'hist.at.':'hist.')+c.phone+'.'+m.k,k:m.k,phone:c.phone,d:m.d,kind:m.kind,body:m.body,t:m.t})));
 const files=chats.flatMap(c=>c.messages.filter(m=>m.file).map(m=>m.id));
 const before=(await stmt(db,'SELECT count(*) AS n FROM json_each(?) j JOIN wa_messages m ON m.id=json_extract(j.value,\'$.id\')',JSON.stringify(rows)).first()).n;
 await db.batch([
  // Contato: nome da agenda do celular antigo quando existe (o nome do perfil do WhatsApp fica se não houver).
  // Atendimento (30/12/2026): o FB SAC já tem nomes acertados pela equipe; o histórico só preenche quem está sem nome.
  stmt(db,`INSERT INTO wa_contacts(id,phone,name) SELECT json_extract(j.value,'$.cid'),json_extract(j.value,'$.phone'),coalesce(json_extract(j.value,'$.name'),json_extract(j.value,'$.phone'))
   FROM json_each(?) j WHERE true ON CONFLICT(phone) DO UPDATE SET name=excluded.name
   WHERE excluded.name<>excluded.phone AND (?=1 OR wa_contacts.name IS NULL OR wa_contacts.name=wa_contacts.phone)`,JSON.stringify(heads),at?0:1),
  stmt(db,`INSERT INTO wa_conversations(id,contact_id,phone_number_id,status,ai_paused,last_inbound,updated_at)
   SELECT json_extract(j.value,'$.vid'),t.id,?,'resolved',1,NULL,json_extract(j.value,'$.until') FROM json_each(?) j JOIN wa_contacts t ON t.phone=json_extract(j.value,'$.phone') WHERE true
   ON CONFLICT(contact_id,phone_number_id) DO UPDATE SET updated_at=max(wa_conversations.updated_at,excluded.updated_at)`,number,JSON.stringify(heads)),
  stmt(db,`INSERT INTO wa_hist(conversation_id,until,imported_at) SELECT c.id,json_extract(j.value,'$.until'),? FROM json_each(?) j
   JOIN wa_contacts t ON t.phone=json_extract(j.value,'$.phone') JOIN wa_conversations c ON c.contact_id=t.id AND c.phone_number_id=? WHERE true
   ON CONFLICT(conversation_id) DO UPDATE SET until=max(wa_hist.until,excluded.until)`,t,JSON.stringify(heads),number),
  stmt(db,`INSERT OR IGNORE INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,media_id,created_at,status,author_uid)
   SELECT json_extract(j.value,'$.id'),c.id,json_extract(j.value,'$.pid'),json_extract(j.value,'$.d'),json_extract(j.value,'$.kind'),json_extract(j.value,'$.body'),NULL,json_extract(j.value,'$.t'),'historico',NULL
   FROM json_each(?) j JOIN wa_contacts t ON t.phone=json_extract(j.value,'$.phone') JOIN wa_conversations c ON c.contact_id=t.id AND c.phone_number_id=?
   WHERE NOT EXISTS(SELECT 1 FROM wa_messages z WHERE z.provider_id='zapi.'||json_extract(j.value,'$.k'))`,JSON.stringify(rows),number),
  stmt(db,'INSERT INTO wa_audit VALUES (?,?,?,?,?)',uuid(),u.uid,'history_batch',String(rows.length),t)
 ]);
 const after=(await stmt(db,'SELECT count(*) AS n FROM json_each(?) j JOIN wa_messages m ON m.id=json_extract(j.value,\'$.id\') AND m.status=\'historico\'',JSON.stringify(rows)).first()).n;
 // Arquivos que ainda precisam subir (os que já estão guardados não sobem de novo).
 const faltam=files.length?(await stmt(db,`SELECT m.id FROM json_each(?) j JOIN wa_messages m ON m.id=j.value AND m.status='historico'
  LEFT JOIN wa_media w ON w.message_id=m.id WHERE w.message_id IS NULL`,JSON.stringify(files)).all()).results.map(r=>r.id):[];
 return {conversas:chats.length,mensagens:rows.length,novas:Math.max(0,after-before),jaExistiam:before,faltam};
}

// Guarda o arquivo de uma mensagem do histórico no R2 (hist/{conversa}/{mensagem}).
// O arquivo vai direto do pedido para o R2 (sem ler tudo na memória do Worker): arquivos de 30 MB
// estouravam o limite de processamento quando eram lidos inteiros antes de guardar.
export async function importArquivo(db,env,u,messageId,input){
 await ensureHistory(db);
 if(!env.MEDIA)return error('O depósito de anexos ainda não está configurado no servidor.',503);
 const m=await stmt(db,`SELECT m.id,m.conversation_id,m.kind,(SELECT 1 FROM wa_media w WHERE w.message_id=m.id) AS stored
  FROM wa_messages m WHERE m.id=? AND m.status='historico'`,messageId).first();
 if(!m||!FILE_KINDS.has(m.kind))return error('Mensagem do histórico não encontrada',404);
 if(m.stored)return response({ok:true,ja:true});
 const size=input.size;
 if(!Number.isSafeInteger(size))return error('Tamanho do arquivo não informado.',411);
 if(!size)return error('Arquivo vazio');
 if(size>ARQUIVO_MAX)return error('Arquivo acima de 100 MB precisa subir em partes. Recarregue a página e tente de novo.',413);
 if(!input.body)return error('Arquivo vazio');
 const raw=baseMime(input.mime),mime=/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(raw)?raw:'application/octet-stream';
 const key='hist/'+m.conversation_id+'/'+m.id;
 let stored;
 try{
  if(typeof FixedLengthStream==='function'&&typeof input.body.pipeTo==='function'){
   const s=new FixedLengthStream(size),piping=input.body.pipeTo(s.writable);
   [stored]=await Promise.all([env.MEDIA.put(key,s.readable,{httpMetadata:{contentType:mime}}),piping]);
  }else{
   const bytes=await new Response(input.body).arrayBuffer();
   if(bytes.byteLength!==size)return error('O arquivo chegou incompleto; tente de novo.');
   stored=await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:mime}});
  }
 }catch{return error('O arquivo chegou incompleto; tente de novo.',502);}
 await stmt(db,'INSERT OR IGNORE INTO wa_media VALUES (?,?,?,?,?,?,?,?)',m.id,key,mime,Number(stored?.size)||size,safeName(input.name)||null,null,'historico',now()).run();
 return response({ok:true});
}

// Arquivo grande em partes (31/12/2026): a Cloudflare não aceita um pedido com mais de 100 MB, então a tela corta o arquivo e o
// R2 junta. iniciar → uma chamada por parte → concluir. O envio só vale para a mensagem que o abriu (a chave sai do ID dela), e o
// anexo só é registrado se o arquivo juntado tiver o tamanho esperado. Envio abandonado: o R2 apaga sozinho em 7 dias.
const ENVIO=/^[\w.~+\/=-]{1,2048}$/;
export async function importPartes(db,env,u,messageId,acao,b,input){
 await ensureHistory(db);
 if(!env.MEDIA)return error('O depósito de anexos ainda não está configurado no servidor.',503);
 const m=await stmt(db,`SELECT m.id,m.conversation_id,m.kind,(SELECT 1 FROM wa_media w WHERE w.message_id=m.id) AS stored
  FROM wa_messages m WHERE m.id=? AND m.status='historico'`,messageId).first();
 if(!m||!FILE_KINDS.has(m.kind))return error('Mensagem do histórico não encontrada',404);
 if(m.stored)return response({ok:true,ja:true});
 const key='hist/'+m.conversation_id+'/'+m.id,raw=baseMime(b?.mime),mime=/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(raw)?raw:'application/octet-stream';
 if(acao==='iniciar'){
  if(!Number.isSafeInteger(b?.size)||b.size<1)return error('Tamanho do arquivo não informado.',411);
  if(tamanhoParte(b.size)>ARQUIVO_MAX)return error('Arquivo grande demais para o depósito de anexos.',413);
  const up=await env.MEDIA.createMultipartUpload(key,{httpMetadata:{contentType:mime}});
  return response({envio:up.uploadId,parte:tamanhoParte(b.size)});
 }
 if(typeof b?.envio!=='string'||!ENVIO.test(b.envio))return error('Envio inválido');
 const up=env.MEDIA.resumeMultipartUpload(key,b.envio);
 if(acao==='parte'){
  const size=input.size;
  if(!Number.isInteger(b.n)||b.n<1||b.n>PARTES_MAX)return error('Parte inválida');
  if(!Number.isSafeInteger(size)||size<1||!input.body)return error('Tamanho da parte não informado.',411);
  if(size>ARQUIVO_MAX)return error('Parte grande demais.',413);
  try{
   let r;
   if(typeof FixedLengthStream==='function'&&typeof input.body.pipeTo==='function'){
    const s=new FixedLengthStream(size),piping=input.body.pipeTo(s.writable);
    [r]=await Promise.all([up.uploadPart(b.n,s.readable),piping]);
   }else{
    const bytes=await new Response(input.body).arrayBuffer();if(bytes.byteLength!==size)throw Error('incompleta');
    r=await up.uploadPart(b.n,bytes);
   }
   return response({partNumber:r.partNumber,etag:r.etag});
  }catch{return error('Uma parte do arquivo chegou incompleta; tente de novo.',502);}
 }
 if(acao==='cancelar'){try{await up.abort();}catch{/* o R2 apaga sozinho depois */}return response({ok:true});}
 const partes=Array.isArray(b.partes)?b.partes:[];
 if(!Number.isSafeInteger(b.size)||b.size<1||partes.length!==Math.ceil(b.size/tamanhoParte(b.size))||partes.some((x,i)=>x?.partNumber!==i+1||typeof x.etag!=='string'||!x.etag||x.etag.length>300))return error('Faltam partes do arquivo; tente de novo.');
 let obj;try{obj=await up.complete(partes.map(x=>({partNumber:x.partNumber,etag:x.etag})));}catch{return error('Não foi possível juntar as partes do arquivo; tente de novo.',502);}
 if(obj.size!==b.size){await env.MEDIA.delete(key);return error('O arquivo chegou incompleto; tente de novo.',502);}
 await stmt(db,'INSERT OR IGNORE INTO wa_media VALUES (?,?,?,?,?,?,?,?)',m.id,key,mime,obj.size,safeName(b.name)||null,null,'historico',now()).run();
 return response({ok:true});
}

// Quanto já entrou (para a tela mostrar antes de começar e retomar).
export async function resumo(db){
 await ensureHistory(db);
 const r=await stmt(db,`SELECT (SELECT count(*) FROM wa_hist) AS conversas,
  (SELECT count(*) FROM wa_messages WHERE status='historico') AS mensagens,
  (SELECT count(*) FROM wa_media WHERE origin='historico') AS arquivos,
  (SELECT coalesce(sum(size),0) FROM wa_media WHERE origin='historico') AS bytes`).first();
 return {...r,atendimento:await conversasAtendimento(db)};
}
export async function conversasAtendimento(db){
 return Number((await stmt(db,'SELECT count(*) AS n FROM wa_conversations WHERE phone_number_id=?',ATENDIMENTO).first())?.n||0);
}

export async function historyApi(req,env,u,p){
 if(env.STAGE!=='homologacao'||u.role!=='admin')return error('Importação restrita à administração',403);
 if(!env.META_PHONE_NUMBER_ID)return error('Número do escritório não configurado',503);
 const db=env.DB;
 if(p==='/api/historico'&&req.method==='GET')return response(await resumo(db));
 if(p==='/api/historico/lote'&&req.method==='POST'){
  if(Number(req.headers.get('Content-Length'))>LOTE_MAX)return error('Lote grande demais',413);
  const raw=await req.text();if(raw.length>LOTE_MAX)return error('Lote grande demais',413);
  let b;try{b=JSON.parse(raw);}catch{return error('JSON inválido');}
  const r=readLote(b);if(r.error)return error(r.error);
  if(!r.chats.length)return response({conversas:0,mensagens:0,novas:0,jaExistiam:0,faltam:[]});
  return response(await importLote(db,env,u,r.chats,r.numero));
 }
 const f=p.match(/^\/api\/historico\/arquivo\/(hist-[\w.-]{1,130})$/);
 if(f&&req.method==='POST'){
  let info={};try{info=JSON.parse(decodeURIComponent(req.headers.get('X-Anexo')||'{}'));}catch{return error('Dados do anexo inválidos');}
  const len=req.headers.get('Content-Length');
  return await importArquivo(db,env,u,f[1],{body:req.body,size:len===null||!/^\d{1,12}$/.test(len)?NaN:Number(len),mime:req.headers.get('Content-Type'),name:info?.name});
 }
 const g=p.match(/^\/api\/historico\/partes\/(hist-[\w.-]{1,130})\/(iniciar|parte|concluir|cancelar)$/);
 if(g&&req.method==='POST'){
  const parte=g[2]==='parte',len=req.headers.get('Content-Length');let b;
  if(!parte&&Number(len)>LOTE_MAX)return error('Pedido grande demais',413);
  try{b=JSON.parse(parte?decodeURIComponent(req.headers.get('X-Anexo')||'{}'):await req.text());}catch{return error('Dados do anexo inválidos');}
  return await importPartes(db,env,u,g[1],g[2],b,parte?{body:req.body,size:len===null||!/^\d{1,12}$/.test(len)?NaN:Number(len)}:null);
 }
 return error('Rota não encontrada',404);
}
