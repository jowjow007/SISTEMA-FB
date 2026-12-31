import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {readLote,histId,PARTE,tamanhoParte} from '../../workers/whatsapp/history.js';

// Importação do histórico do celular antigo. Dados 100% fictícios; nenhuma chamada externa real.
let keySeq=0;
const DAY=86400000,number='1234567890';
function setup(){
 const kid='hist-fixture-'+(++keySeq);
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role] of [['admin','admin'],['agent','agent']])sql.prepare('INSERT INTO wa_access VALUES (?,?,1)').run(uid,role);
 const now=Date.now();
 // Contato que já escreveu hoje pelo número novo (conversa aberta, com janela de 24 h).
 sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct-a','5534900000001','Perfil Fictício',null);
 sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,status,last_inbound,updated_at) VALUES ('a','ct-a',?,'open',?,?)").run(number,now-60000,now-60000);
 sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES ('m-a','a','wamid.a','in','text','Oi de hoje',?)").run(now-60000);
 const store=new Map(),envios=new Map();
 const MEDIA={async put(k,v,o){const buf=v instanceof ArrayBuffer?v:await new Response(v).arrayBuffer();store.set(k,{buf,type:o?.httpMetadata?.contentType});},async get(k){const x=store.get(k);return x?{body:new Uint8Array(x.buf),size:x.buf.byteLength}:null;},async delete(k){store.delete(k);},
  async createMultipartUpload(k,o){const id='envio-'+(envios.size+1);envios.set(id,{k,type:o?.httpMetadata?.contentType,partes:new Map()});return {uploadId:id};},
  resumeMultipartUpload(k,id){const e=envios.get(id),ok=()=>{if(!e||e.k!==k)throw Error('NoSuchUpload');};return {
   async uploadPart(n,v){ok();const b=new Uint8Array(await new Response(v).arrayBuffer());e.partes.set(n,b);return {partNumber:n,etag:'e'+n};},async abort(){ok();envios.delete(id);},
   async complete(l){ok();const t=l.map(x=>{const b=e.partes.get(x.partNumber);if(!b||x.etag!=='e'+x.partNumber)throw Error('InvalidPart');return b;});if(t.slice(0,-1).some(b=>b.length!==t[0].length))throw Error('partes diferentes');
    const buf=await new Blob(t).arrayBuffer();store.set(k,{buf,type:e.type});envios.delete(id);return {size:buf.byteLength};}};}};
 const project='fb-synthetic-test',origin='https://portal-test.example';
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,OPEN_INBOX:'true',META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fake',META_API_VERSION:'v27.0',AI_DRAFT_ENABLED:'false',META_PHONE_NUMBER_ID:number,TEST_RECIPIENTS:'',MEDIA};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=uid=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const oldFetch=globalThis.fetch;const state={unexpected:0};
 globalThis.fetch=async url=>{
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(String(url).startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:uid==='admin'?'Ana Teste':'Carla Teste'},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  state.unexpected++;throw Error('External call forbidden');
 };
 const req=(uid,path,{body,raw,type,headers={}}={})=>worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined&&raw===undefined?'GET':'POST',
  headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body!==undefined?{'Content-Type':'application/json'}:type?{'Content-Type':type}:{}),...(raw!==undefined?{'Content-Length':String(raw.byteLength)}:{}),...headers},body:body!==undefined?JSON.stringify(body):raw}),env);
 const expect=async(uid,path,opts,status=200)=>{const res=await req(uid,path,opts);const data=res.headers.get('Content-Type')==='application/json'?await res.json():res;assert.equal(res.status,status,path+' '+JSON.stringify(data));return data;};
 return {sql,env,store,envios,state,req,expect,now,restore(){globalThis.fetch=oldFetch;sql.close();}};
}
// Pacote no formato de scratchpad/wa-import/preparar.py (campos k, d, t, kind, body, file).
function pacote(now){
 return [
  {phone:'5534900000001',name:'Fulano Fictício (agenda)',messages:[
   {k:'K1',d:'in',t:now-90*DAY,kind:'text',body:'Mensagem antiga do cliente'},
   {k:'K2',d:'out',t:now-89*DAY,kind:'document',body:'Segue o boleto',file:{path:'x/boleto.pdf',name:'boleto.pdf',mime:'application/pdf',size:9}}]},
  {phone:'5534900000002',name:null,messages:[
   {k:'K3',d:'in',t:now-80*DAY,kind:'audio',body:'',file:{path:'x/a.opus',name:'PTT-ficticio.opus',mime:'audio/ogg',size:4}},
   {k:'K4',d:'in',t:now-80*DAY+1000,kind:'image',body:'foto sem arquivo no backup'},
   {k:'K5',d:'in',t:now-79*DAY,kind:'text',body:'   '}]}
 ];
}

test('Histórico: entra como celular antigo, sem fila, sem não lidas e sem liberar resposta; repetir não duplica',async()=>{
 const h=setup();
 try{
  const r=await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  assert.equal(r.mensagens,4);assert.equal(r.novas,4);assert.equal(r.jaExistiam,0);
  assert.deepEqual(r.faltam.sort(),[histId('5534900000001','K2'),histId('5534900000002','K3')].sort());
  // Contato que já existia: ganha o nome da agenda; a conversa aberta de hoje continua igual.
  assert.equal(h.sql.prepare("SELECT name FROM wa_contacts WHERE phone='5534900000001'").get().name,'Fulano Fictício (agenda)');
  const a=h.sql.prepare("SELECT status,last_inbound FROM wa_conversations WHERE id='a'").get();
  assert.equal(a.status,'open');assert.ok(a.last_inbound>h.now-120000);
  // Contato novo: nome = número, conversa nasce resolvida e sem janela de 24 h.
  const b=h.sql.prepare("SELECT c.id,c.status,c.last_inbound,ct.name FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE ct.phone='5534900000002'").get();
  assert.equal(b.status,'resolved');assert.equal(b.last_inbound,null);assert.equal(b.name,'5534900000002');
  assert.equal(h.sql.prepare("SELECT count(*) n FROM wa_messages WHERE status='historico' AND author_uid IS NULL").get().n,4);
  // Repetir o mesmo lote: nada novo, os arquivos continuam faltando.
  const again=await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  assert.equal(again.novas,0);assert.equal(again.jaExistiam,4);assert.equal(again.faltam.length,2);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM wa_messages').get().n,5);
  // Lista: a conversa de hoje mostra só 1 não lida (a de hoje); a antiga resolvida (80 dias) só aparece na busca.
  const list=(await h.expect('agent','wa/list')).items;
  assert.equal(list.length,1);assert.equal(list[0].id,'a');assert.equal(list[0].unread,1);
  const found=(await h.expect('agent','wa/list?q=5534900000002')).items;
  assert.equal(found.length,1);assert.equal(found[0].unread,0);assert.equal(found[0].status,'resolved');
  // Conversa só de histórico, reaberta: continua sem liberar resposta (falta mensagem real).
  h.sql.prepare("UPDATE wa_conversations SET status='open' WHERE id=?").run(b.id);
  const d=await h.expect('admin','conversations/'+b.id);
  assert.equal(d.reply.canReply,false);assert.match(d.reply.reason,/ainda não escreveu por aqui/);
  assert.equal(d.messages.length,2);assert.ok(d.messages.every(m=>m.status==='historico'));
  // Na conversa de hoje, o histórico vem antes e a resposta continua liberada pela mensagem real.
  const da=await h.expect('admin','conversations/a');
  assert.deepEqual(da.messages.map(m=>m.id),[histId('5534900000001','K1'),histId('5534900000001','K2'),'m-a']);
  assert.equal(da.reply.canReply,true);
  assert.equal(h.state.unexpected,0);
 }finally{h.restore();}
});

test('Histórico: arquivo guardado no R2 do FB SAC, uma vez só, entregue só a quem vê a conversa',async()=>{
 const h=setup();
 try{
  await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  const id=histId('5534900000001','K2'),pdf=new TextEncoder().encode('%PDF-1.4 ficticio');
  const info={'X-Anexo':encodeURIComponent(JSON.stringify({name:'boleto.pdf'}))};
  await h.expect('admin','historico/arquivo/'+id,{raw:pdf,type:'application/pdf',headers:info});
  assert.ok(h.store.has('hist/a/'+id));
  const w=h.sql.prepare('SELECT mime,size,filename,origin FROM wa_media WHERE message_id=?').get(id);
  assert.deepEqual({...w},{mime:'application/pdf',size:pdf.byteLength,filename:'boleto.pdf',origin:'historico'});
  const again=await h.expect('admin','historico/arquivo/'+id,{raw:pdf,type:'application/pdf',headers:info});
  assert.equal(again.ja,true);
  // Depois de guardado, deixa de faltar no lote.
  const r=await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  assert.deepEqual(r.faltam,[histId('5534900000002','K3')]);
  // A equipe abre pelo caminho normal do anexo (mesmo escopo da conversa).
  const res=await h.req('agent','conversations/a/anexo/'+id);
  assert.equal(res.status,200);assert.equal(res.headers.get('Content-Type'),'application/pdf');
  assert.equal(new TextDecoder().decode(await res.arrayBuffer()),'%PDF-1.4 ficticio');
  const d=await h.expect('agent','conversations/a');
  const m=d.messages.find(x=>x.id===id);assert.equal(m.media_stored,1);assert.equal(m.media_name,'boleto.pdf');
  // Tipo perigoso vira download; mensagem que não é do histórico não aceita arquivo.
  await h.expect('admin','historico/arquivo/'+histId('5534900000002','K3'),{raw:new TextEncoder().encode('<script>'),type:'text/html',headers:info});
  const conv=h.sql.prepare("SELECT conversation_id FROM wa_messages WHERE id=?").get(histId('5534900000002','K3')).conversation_id;
  const html=await h.req('admin','conversations/'+conv+'/anexo/'+histId('5534900000002','K3'));
  assert.equal(html.headers.get('Content-Type'),'application/octet-stream');assert.match(html.headers.get('Content-Disposition'),/^attachment/);
  await h.expect('admin','historico/arquivo/hist-m-a',{raw:pdf,type:'application/pdf',headers:info},404);
  await h.expect('admin','historico/arquivo/'+histId('5534900000001','K1'),{raw:pdf,type:'application/pdf',headers:info},404);
  await h.expect('admin','historico/arquivo/'+histId('5534900000002','K4'),{raw:new Uint8Array(0),type:'image/jpeg',headers:info},400);
  const s=await h.expect('admin','historico');
  assert.deepEqual({...s},{conversas:2,mensagens:4,arquivos:2,bytes:pdf.byteLength+8,atendimento:0});
 }finally{h.restore();}
});

test('Histórico: só a administração importa; lote malformado é recusado inteiro',async()=>{
 const h=setup();
 try{
  await h.expect('agent','historico/lote',{body:{chats:pacote(h.now)}},403);
  await h.expect('agent','historico',undefined,403);
  await h.expect('admin','historico/lote',{body:{chats:[{phone:'abc',messages:[{k:'K',d:'in',t:h.now,kind:'text',body:'x'}]}]}},400);
  await h.expect('admin','historico/lote',{body:{chats:[{phone:'5534900000009',messages:[{k:'a/b',d:'in',t:h.now,kind:'text',body:'x'}]}]}},400);
  await h.expect('admin','historico/lote',{body:{chats:[{phone:'5534900000009',messages:[{k:'K',d:'x',t:h.now,kind:'text',body:'x'}]}]}},400);
  await h.expect('admin','historico/lote',{body:{chats:[{phone:'5534900000009',messages:[{k:'K',d:'in',t:h.now+3*DAY,kind:'text',body:'x'}]}]}},400);
  await h.expect('admin','historico/lote',{body:{chats:[{phone:'5534900000009',messages:[{k:'K',d:'in',t:h.now,kind:'location',body:'x'}]}]}},400);
  assert.equal(h.sql.prepare("SELECT count(*) n FROM wa_contacts WHERE phone='5534900000009'").get().n,0);
  const nome=readLote({chats:[{phone:'5534900000009',name:'<b>Nome</b>\u0007 com  espaço',messages:[{k:'K',d:'in',t:h.now,kind:'text',body:'x'}]}]});
  assert.equal(nome.chats[0].name,'b Nome /b com espaço');
  // Produção (fora de homologação) não importa.
  h.env.STAGE='producao';
  const res=await h.req('admin','historico/lote',{body:{chats:pacote(h.now)}});assert.notEqual(res.status,200);
 }finally{h.restore();}
});

test('Histórico: mensagem real depois da importação reabre a conversa e conta só ela como não lida',async()=>{
 const h=setup();
 try{
  await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  const {persistInbound}=await import('../../workers/whatsapp/worker.js');
  await persistInbound(h.env.DB,{id:'wamid.novo',phone:'5534900000002',name:'Perfil',kind:'text',body:'Voltei a escrever',mediaId:null,at:Date.now()},number);
  const list=(await h.expect('agent','wa/list')).items;
  const b=list.find(x=>x.phone==='5534900000002');
  assert.ok(b);assert.equal(b.status,'open');assert.equal(b.unread,1);assert.equal(b.last_body,'Voltei a escrever');
  assert.equal(h.sql.prepare("SELECT name FROM wa_contacts WHERE phone='5534900000002'").get().name,'5534900000002');
  const d=await h.expect('admin','conversations/'+b.id);
  assert.equal(d.reply.canReply,true);assert.equal(d.messages.length,3);
 }finally{h.restore();}
});

test('Conversa longa: 100 mensagens por vez e "Ver mensagens anteriores" até 1000',async()=>{
 const h=setup();
 try{
  const messages=Array.from({length:250},(_,i)=>({k:'L'+String(i).padStart(3,'0'),d:i%2?'out':'in',t:h.now-200*DAY+i*60000,kind:'text',body:'Mensagem fictícia '+i}));
  const r=await h.expect('admin','historico/lote',{body:{chats:[{phone:'5534900000003',name:'Longa',messages}]}});
  assert.equal(r.novas,250);
  const id=h.sql.prepare("SELECT c.id FROM wa_conversations c JOIN wa_contacts t ON t.id=c.contact_id WHERE t.phone='5534900000003'").get().id;
  const first=await h.expect('admin','conversations/'+id);
  assert.equal(first.messages.length,100);assert.equal(first.more,true);assert.equal(first.messages.at(-1).body,'Mensagem fictícia 249');
  const more=await h.expect('admin','conversations/'+id+'?limite=300');
  assert.equal(more.messages.length,250);assert.equal(more.more,false);assert.equal(more.messages[0].body,'Mensagem fictícia 0');
  const capped=await h.expect('admin','conversations/'+id+'?limite=99999');assert.equal(capped.limit,1000);
 }finally{h.restore();}
});

test('Conversa longa: "Ver mensagens anteriores" anda de 200 em 200 até a primeira, sem teto de 1000',async()=>{
 const h=setup();
 try{
  // 1.300 mensagens fictícias; de 10 em 10 com o mesmo horário (o desempate é pelo id)
  const all=Array.from({length:1300},(_,i)=>({k:'P'+String(i).padStart(4,'0'),d:i%2?'out':'in',t:h.now-300*DAY+Math.floor(i/10)*60000,kind:'text',body:'Fictícia '+i}));
  for(let i=0;i<all.length;i+=325)await h.expect('admin','historico/lote',{body:{numero:'atendimento',chats:[{phone:'5534900000009',name:'Longa',messages:all.slice(i,i+325)}]}});
  const id=h.sql.prepare("SELECT id FROM wa_conversations WHERE phone_number_id='atendimento'").get().id;
  const first=await h.expect('admin','conversations/'+id);
  assert.equal(first.messages.length,100);assert.equal(first.more,true);
  let vistas=[...first.messages],more=first.more,paginas=0;
  while(more){
   const p=vistas[0],r=await h.expect('admin','conversations/'+id+'?antes='+p.created_at+'_'+encodeURIComponent(p.id));
   assert.ok(r.messages.length<=200);assert.equal(r.notes,undefined);
   vistas=[...r.messages,...vistas];more=r.more;paginas++;
  }
  assert.equal(paginas,6);assert.equal(vistas.length,1300);assert.equal(new Set(vistas.map(m=>m.id)).size,1300);
  assert.deepEqual(vistas.map(m=>m.body),all.map(m=>m.body));
  await h.expect('admin','conversations/'+id+'?antes=abc',{},400);
  // a página anterior não traz mensagem de outra conversa
  const outra=h.sql.prepare("SELECT id FROM wa_conversations WHERE id<>?").get(id).id;
  const r=await h.expect('admin','conversations/'+outra+'?antes='+(h.now+DAY)+'_zzz');assert.ok(r.messages.every(m=>!m.body.startsWith('Fictícia')));
 }finally{h.restore();}
});

test('Atendimento: o histórico só preenche nome de quem está sem nome; o Financeiro continua trocando pelo da agenda',async()=>{
 const h=setup();
 try{
  h.sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct-b','5534900000005','5534900000005',null);
  const nome=p=>h.sql.prepare('SELECT name FROM wa_contacts WHERE phone=?').get(p).name;
  await h.expect('admin','historico/lote',{body:{numero:'atendimento',chats:[
   {phone:'5534900000001',name:'Nome da agenda',messages:[{k:'N1',d:'in',t:h.now-9*DAY,kind:'text',body:'oi'}]},
   {phone:'5534900000005',name:'Sem nome antes',messages:[{k:'N2',d:'in',t:h.now-9*DAY,kind:'text',body:'oi'}]},
   {phone:'5534900000006',name:'Contato novo',messages:[{k:'N3',d:'in',t:h.now-9*DAY,kind:'text',body:'oi'}]}]}});
  assert.equal(nome('5534900000001'),'Perfil Fictício');
  assert.equal(nome('5534900000005'),'Sem nome antes');
  assert.equal(nome('5534900000006'),'Contato novo');
  await h.expect('admin','historico/lote',{body:{chats:[{phone:'5534900000001',name:'Nome da agenda',messages:[{k:'N4',d:'in',t:h.now-9*DAY,kind:'text',body:'oi'}]}]}});
  assert.equal(nome('5534900000001'),'Nome da agenda');
 }finally{h.restore();}
});

test('Arquivo grande: vai direto do pedido para o R2 (caminho da Cloudflare) e arquivo incompleto é recusado',async()=>{
 // Imitação do FixedLengthStream da Cloudflare: erro se chegar mais ou menos bytes que o informado.
 globalThis.FixedLengthStream=class extends TransformStream{constructor(n){let c=0;super({transform(ch,ctl){c+=ch.byteLength;if(c>n)ctl.error(Error('excesso'));else ctl.enqueue(ch);},flush(ctl){if(c!==n)ctl.error(Error('incompleto'));}});}};
 const h=setup();
 try{
  await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  const id=histId('5534900000001','K2'),big=new Uint8Array(3*1048576).fill(37);
  const info={'X-Anexo':encodeURIComponent(JSON.stringify({name:'grande.pdf'}))};
  await h.expect('admin','historico/arquivo/'+id,{raw:big,type:'application/pdf',headers:info});
  assert.equal(h.store.get('hist/a/'+id).buf.byteLength,big.byteLength);
  assert.equal(h.sql.prepare('SELECT size FROM wa_media WHERE message_id=?').get(id).size,big.byteLength);
  // Tamanho informado maior que o arquivo: nada é registrado e a tela recebe o motivo.
  const id2=histId('5534900000002','K3');
  const r=await h.expect('admin','historico/arquivo/'+id2,{raw:new Uint8Array(10),type:'audio/ogg',headers:{...info,'Content-Length':'20'}},502);
  assert.match(r.error,/incompleto/);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM wa_media WHERE message_id=?').get(id2).n,0);
 }finally{h.restore();delete globalThis.FixedLengthStream;}
});

test('Limite de 100 MB por anexo do histórico (31/12/2026): 65 MiB entra inteiro; acima de 100 MB é recusado antes de ler',async()=>{
 globalThis.FixedLengthStream=class extends TransformStream{constructor(n){let c=0;super({transform(ch,ctl){c+=ch.byteLength;if(c>n)ctl.error(Error('excesso'));else ctl.enqueue(ch);},flush(ctl){if(c!==n)ctl.error(Error('incompleto'));}});}};
 const h=setup();
 try{
  await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  const info={'X-Anexo':encodeURIComponent(JSON.stringify({name:'video-grande.mp4'}))};
  // acima do limite antigo (64 MiB): agora sobe
  const id=histId('5534900000001','K2'),big=new Uint8Array(65*1048576).fill(7);
  await h.expect('admin','historico/arquivo/'+id,{raw:big,type:'video/mp4',headers:info});
  assert.equal(h.store.get('hist/a/'+id).buf.byteLength,big.byteLength);
  assert.equal(h.sql.prepare('SELECT size FROM wa_media WHERE message_id=?').get(id).size,big.byteLength);
  // 1 byte acima de 100 MB: recusado pelo tamanho informado, com o motivo, e nada registrado
  const id2=histId('5534900000002','K3');
  const r=await h.expect('admin','historico/arquivo/'+id2,{raw:new Uint8Array(10),type:'audio/ogg',headers:{...info,'Content-Length':String(100*1000*1000+1)}},413);
  assert.match(r.error,/em partes/);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM wa_media WHERE message_id=?').get(id2).n,0);
  assert.equal([...h.store.keys()].some(k=>k.endsWith('/'+id2)),false);
 }finally{h.restore();delete globalThis.FixedLengthStream;}
});

test('Atendimento (segundo número): histórico separado do Financeiro, só leitura, sem misturar nem duplicar',async()=>{
 const h=setup();
 try{
  const lote={numero:'atendimento',chats:pacote(h.now)};
  const cob=await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});assert.equal(cob.novas,4);
  // mesmo contato e mesmos IDs de mensagem nos dois celulares: entram nos dois, cada um na sua conversa
  const r=await h.expect('admin','historico/lote',{body:lote});assert.equal(r.novas,4);
  assert.ok(r.faltam.every(x=>x.startsWith('hist-at-')));
  assert.equal((await h.expect('admin','historico/lote',{body:lote})).novas,0);
  assert.equal(h.sql.prepare("SELECT count(*) n FROM wa_conversations WHERE phone_number_id='atendimento' AND status='resolved' AND last_inbound IS NULL").get().n,2);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM wa_contacts').get().n,2);
  await h.expect('admin','historico/lote',{body:{...lote,numero:'outro'}},400);
  await h.expect('agent','historico/lote',{body:lote},403);
  // listas separadas (sem o parâmetro = Financeiro, como a tela antiga pede)
  const l=async q=>(await h.expect('agent','wa/list?q=5534900000001'+q)).items.map(x=>x.phone_number_id);
  assert.deepEqual(await l(''),[number]);assert.deepEqual(await l('&numero=cobranca'),[number]);assert.deepEqual(await l('&numero=atendimento'),['atendimento']);
  await h.expect('agent','wa/list?numero=x',{},400);
  const meta=await h.expect('agent','wa/meta');assert.equal(meta.numbers[0].id,'principal');
  assert.equal(meta.numbers[1].id,'atendimento');assert.equal(meta.numbers[1].historico,2);assert.equal(meta.numbers[1].connected,false);
  assert.equal((await h.expect('admin','historico')).atendimento,2);
  // só leitura: não responde, não reabre, não puxa; nota interna pode; arquivo entra pelo mesmo caminho
  const id=h.sql.prepare("SELECT c.id FROM wa_conversations c JOIN wa_contacts t ON t.id=c.contact_id WHERE c.phone_number_id='atendimento' AND t.phone='5534900000001'").get().id;
  const d=await h.expect('admin','conversations/'+id);assert.equal(d.messages.length,2);assert.equal(d.reply.canReply,false);assert.match(d.reply.reason,/Atendimento ainda não está ligado/);
  for(const [a,b] of [['status',{status:'open'}],['assign',{}],['handover',{uid:'agent'}],['transfer',{department:'recepcao'}]])await h.expect('admin','conversations/'+id+'/'+a,{body:b},409);
  const env=await h.req('admin','conversations/'+id+'/messages',{body:{body:'Olá',requestId:'11111111-1111-4111-8111-111111111111'}});assert.ok(env.status>=400);
  await h.expect('admin','conversations/'+id+'/notes',{body:{body:'Nota fictícia'}});
  const pdf=new TextEncoder().encode('%PDF-1.4 ficticio');
  await h.expect('admin','historico/arquivo/'+histId('5534900000001','K2','atendimento'),{raw:pdf,type:'application/pdf',headers:{'X-Anexo':encodeURIComponent('{"name":"b.pdf"}')}});
  assert.ok(h.store.has('hist/'+id+'/'+histId('5534900000001','K2','atendimento')));
  assert.equal((await h.expect('agent','wa/pendentes')).conversas,1);
  assert.equal((await h.expect('admin','agora')).fila.length,1);
  assert.equal(h.state.unexpected,0);
 }finally{h.restore();}
});

test('Radar: quem espera resposta e desde quando; falha e assistente que passou para a equipe não contam como resposta',async()=>{
 const h=setup();
 try{
  await h.expect('agent','wa/meta');const t0=h.now-60000,esp=async()=>(await h.expect('agent','wa/esperando')).items;
  let l=await esp();assert.equal(l.length,1);assert.equal(l[0].id,'a');assert.equal(l[0].desde,t0);assert.equal(l[0].nome,'Perfil Fictício');assert.ok(!('phone' in l[0]));
  const out=h.sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at,status,author_uid) VALUES (?,'a',?,'out','text','x',?,?,?)");
  out.run('o1','wamid.o1',t0+1000,'failed','agent');assert.equal((await esp()).length,1);
  out.run('o2','wamid.o2',t0+2000,'sent','ia');assert.equal((await esp()).length,0);
  h.sql.prepare("INSERT INTO wa_ai_runs VALUES ('r1','a','sent',1,?)").run(t0+2000);assert.equal((await esp())[0].desde,t0);
  out.run('o3','wamid.o3',t0+3000,'read','agent');assert.equal((await esp()).length,0);
  // histórico importado não vira espera; encerrada também não
  await h.expect('admin','historico/lote',{body:{numero:'atendimento',chats:pacote(h.now)}});assert.equal((await esp()).length,0);
  h.sql.prepare("DELETE FROM wa_messages WHERE id='o3'").run();h.sql.prepare("UPDATE wa_conversations SET status='resolved' WHERE id='a'").run();assert.equal((await esp()).length,0);
 }finally{h.restore();}
});

test('Arquivo acima de 100 MB (31/12/2026): sobe em partes, sem limite de tamanho, e só registra se chegar inteiro',async()=>{
 const h=setup();
 try{
  await h.expect('admin','historico/lote',{body:{chats:pacote(h.now)}});
  const id=histId('5534900000001','K2'),size=2*PARTE+1234,file=new Uint8Array(size);for(let i=0;i<size;i+=4099)file[i]=i%251;
  const dados={size,mime:'video/mp4',name:'video-enorme.mp4'},r='historico/partes/'+id+'/';
  await h.expect('agent',r+'iniciar',{body:dados},403);
  await h.expect('admin','historico/partes/'+histId('5534900000001','K1')+'/iniciar',{body:dados},404);
  await h.expect('admin',r+'iniciar',{body:{...dados,size:0}},411);
  const ini=await h.expect('admin',r+'iniciar',{body:dados});assert.equal(ini.parte,PARTE);
  const parte=(n,raw,st=200,envio=ini.envio,rota=r,headers={})=>h.expect('admin',rota+'parte',{raw,type:'application/octet-stream',headers:{'X-Anexo':encodeURIComponent(JSON.stringify({envio,n})),...headers}},st);
  const partes=[];for(let n=1,de=0;de<size;n++,de+=PARTE)partes.push(await parte(n,file.slice(de,de+PARTE)));
  assert.equal(partes.length,3);
  await parte(1,new Uint8Array(5),200);partes[0]=await parte(1,file.slice(0,PARTE)); // repetir uma parte substitui a anterior
  await parte(0,new Uint8Array(5),400);await parte(1,new Uint8Array(5),502,'envio-inexistente');await parte(1,new Uint8Array(5),413,ini.envio,r,{'Content-Length':'100000001'});
  // o envio de uma mensagem não serve para outra
  await parte(1,new Uint8Array(5),502,ini.envio,'historico/partes/'+histId('5534900000002','K3')+'/');
  await h.expect('admin',r+'concluir',{body:{envio:ini.envio,partes:partes.slice(0,2),...dados}},400);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM wa_media').get().n,0);
  await h.expect('admin',r+'concluir',{body:{envio:ini.envio,partes,...dados}});
  const g=h.store.get('hist/a/'+id);assert.equal(Buffer.compare(Buffer.from(g.buf),Buffer.from(file)),0);assert.equal(g.type,'video/mp4');
  const w=h.sql.prepare('SELECT * FROM wa_media WHERE message_id=?').get(id);assert.equal(w.size,size);assert.equal(w.filename,'video-enorme.mp4');assert.equal(w.origin,'historico');
  assert.equal((await h.expect('admin',r+'iniciar',{body:dados})).ja,true,'já guardado não sobe de novo');
  // chegou menor do que o informado: nada fica guardado nem registrado
  const id2=histId('5534900000002','K3'),r2='historico/partes/'+id2+'/',d2={...dados,size:PARTE+50},i2=await h.expect('admin',r2+'iniciar',{body:d2});
  const p2=[await parte(1,new Uint8Array(PARTE),200,i2.envio,r2),await parte(2,new Uint8Array(20),200,i2.envio,r2)];
  await h.expect('admin',r2+'concluir',{body:{envio:i2.envio,partes:p2,...d2}},502);
  assert.equal(h.store.has('hist/'+h.sql.prepare('SELECT conversation_id c FROM wa_messages WHERE id=?').get(id2).c+'/'+id2),false);
  assert.equal(h.sql.prepare('SELECT count(*) n FROM wa_media').get().n,1);
  const i3=await h.expect('admin',r2+'iniciar',{body:d2});await h.expect('admin',r2+'cancelar',{body:{envio:i3.envio}});assert.equal(h.envios.has(i3.envio),false);
  assert.ok(tamanhoParte(1e12)*10000>=1e12,'1 TB cabe em 10.000 partes');
  assert.equal(h.state.unexpected,0);
 }finally{h.restore();}
});
