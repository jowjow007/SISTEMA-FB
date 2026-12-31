import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {segredoZapi,lerZapi} from '../../workers/whatsapp/zapi.js';
import {importLote,histId} from '../../workers/whatsapp/history.js';

// Atendimento pela Z-API, fase espelho (só recebimento). Dados 100% fictícios; nenhuma chamada externa real.
let keySeq=0;
const INST='INSTANCIAFICTICIA0123456789ABCDEF',TOKEN='TokenFicticio0123456789',CLIENT='ClienteFicticio0123456789';
function setup(extra={}){
 const kid='zapi-fixture-'+(++keySeq),number='11111111111';
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role] of [['admin','admin'],['agent','agent']])sql.prepare('INSERT INTO wa_access VALUES (?,?,1)').run(uid,role);
 const now=Date.now();
 // Contato do histórico do Atendimento, gravado SEM o 9 (como o WhatsApp antigo identificava a linha).
 sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct-h','553499990001','Cliente do Histórico',null);
 sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,status,ai_paused,updated_at) VALUES ('h','ct-h','atendimento','resolved',1,?)").run(now-90*86400000);
 sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at,status) VALUES ('hist-at-553499990001-K1','h','hist.at.553499990001.K1','in','text','Mensagem antiga',?,'historico')").run(now-90*86400000);
 const store=new Map(),fila=[];
 const MEDIA={async put(k,v,o){const buf=v instanceof ArrayBuffer?v:await new Response(v).arrayBuffer();store.set(k,{buf,type:o?.httpMetadata?.contentType});},async get(k){const x=store.get(k);return x?{body:new Uint8Array(x.buf),size:x.buf.byteLength}:null;}};
 const project='fb-synthetic-test',origin='https://portal-test.example';
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,OPEN_INBOX:'true',META_SEND_ENABLED:'false',META_API_VERSION:'v27.0',AI_DRAFT_ENABLED:'false',
  META_PHONE_NUMBER_ID:number,META_APP_SECRET:'segredo-ficticio',TEST_RECIPIENTS:'',MEDIA,INBOUND_QUEUE:{send:async x=>{fila.push(x);}},
  ZAPI_INSTANCE_ID:INST,ZAPI_TOKEN:TOKEN,ZAPI_CLIENT_TOKEN:CLIENT,ZAPI_NUMERO:'5534988887777',...extra};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=uid=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const oldFetch=globalThis.fetch;const state={unexpected:0,arquivos:[],status:[]};
 globalThis.fetch=async(url,o)=>{
  url=String(url);
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(url.startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:uid==='admin'?'Ana Teste':'Carla Teste'},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  if(url.startsWith('https://arquivos.zapi-ficticia.example/')){state.arquivos.push(url);return new Response(new TextEncoder().encode('%PDF-ficticio'),{headers:{'Content-Type':'application/octet-stream'}});}
  if(url==='https://api.z-api.io/instances/'+INST+'/token/'+TOKEN+'/status'){state.status.push(o?.headers?.['Client-Token']);return Response.json({connected:true,error:'You are already connected',smartphoneConnected:true});}
  state.unexpected++;throw Error('External call forbidden: '+url);
 };
 const call=async(uid,path,body)=>{const res=await worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:res.status,data:await res.json()};};
 // Aviso da Z-API pelo endereço com segredo; depois roda a fila como o Cloudflare faria.
 const aviso=async(ev,segredo)=>{
  const s=segredo??await segredoZapi(env);
  const r=await worker.fetch(new Request('https://worker.example/webhook/zapi/'+s,{method:'POST',body:JSON.stringify({instanceId:INST,...ev})}),env);
  const txt=await r.text();
  while(fila.length){const body=fila.shift();await worker.queue({messages:[{body,ack(){},retry(){throw Error('fila falhou');}}]},env);}
  return {status:r.status,txt};
 };
 return {sql,db,env,call,aviso,state,store,jwt,restore(){globalThis.fetch=oldFetch;sql.close();}};
}
const texto=(id,phone,msg,extra={})=>({type:'ReceivedCallback',messageId:id,phone,fromMe:false,momment:Date.now(),status:'RECEIVED',senderName:'Pessoa Fictícia',chatName:'Pessoa Fictícia',connectedPhone:'5534988887777',isGroup:false,isNewsletter:false,broadcast:false,text:{message:msg},...extra});
const msgs=(t,where='1=1',...a)=>t.sql.prepare('SELECT * FROM wa_messages WHERE provider_id LIKE \'zapi.%\' AND '+where+' ORDER BY created_at,id').all(...a);

test('endereço sem o segredo certo, instância errada ou Z-API desligada não gravam nada', async()=>{
 const t=setup();
 try{
  assert.equal((await t.aviso(texto('3EB0FICA1','5534911112222','oi'),'0'.repeat(48))).status,403);
  const r=await worker.fetch(new Request('https://worker.example/webhook/zapi/'+await segredoZapi(t.env),{method:'POST',body:JSON.stringify({...texto('3EB0FICA2','5534911112222','oi'),instanceId:'OUTRAINSTANCIA000000'})}),t.env);
  assert.equal(r.status,403);
  const off=await worker.fetch(new Request('https://worker.example/webhook/zapi/'+'a'.repeat(48),{method:'POST',body:'{}'}),{...t.env,ZAPI_TOKEN:''});
  assert.equal(off.status,503);
  assert.equal(msgs(t).length,0);
  assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

test('mensagem do cliente entra no Atendimento como espelho: conversa nova encerrada, sem fila e sem "sem resposta"', async()=>{
 const t=setup();
 try{
  assert.equal((await t.aviso(texto('3EB0FICB1','5534911112222','Bom dia, tenho uma dúvida'))).status,200);
  const [m]=msgs(t);assert.equal(m.direction,'in');assert.equal(m.body,'Bom dia, tenho uma dúvida');assert.equal(m.status,'received');
  const c=t.sql.prepare('SELECT c.*,ct.phone,ct.name FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=?').get(m.conversation_id);
  assert.equal(c.phone_number_id,'atendimento');assert.equal(c.status,'resolved');assert.equal(c.ai_paused,1);assert.equal(c.phone,'5534911112222');assert.equal(c.name,'Pessoa Fictícia');
  const p=await t.call('agent','wa/pendentes');assert.equal(p.status,200);assert.equal(p.data.semResposta.atendimento,0);assert.equal(p.data.conversas,0);
  // Continua só para consulta: o FB SAC não responde pelo Atendimento nesta fase.
  const v=await t.call('admin','conversations/'+c.id);assert.equal(v.status,200);
  assert.equal(v.data.reply.canReply,false);assert.match(v.data.reply.reason,/ainda não está ligado/);
  const e=await t.call('admin','conversations/'+c.id+'/messages',{body:'teste',requestId:'req-zapi-0001'});
  assert.ok(e.status>=400&&e.status<500);
  assert.equal((await t.call('admin','conversations/'+c.id+'/status',{status:'open'})).status,409);
  assert.equal(t.sql.prepare("SELECT count(*) n FROM wa_messages WHERE body='teste'").get().n,0);
  // Aparece na lista do Atendimento (encerradas), no topo.
  const l=await t.call('agent','wa/list?numero=atendimento');assert.equal(l.status,200);
  assert.ok(l.data.items.some(x=>x.id===c.id));
 }finally{t.restore();}
});

test('número com o 9 cai na conversa do histórico gravada sem o 9 (e o nome da equipe fica)', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICC1','5534999990001','Voltei a escrever',{senderName:'Outro Nome'}));
  const [m]=msgs(t);assert.equal(m.conversation_id,'h');
  assert.equal(t.sql.prepare("SELECT count(*) n FROM wa_contacts WHERE phone IN ('553499990001','5534999990001')").get().n,1);
  assert.equal(t.sql.prepare("SELECT name FROM wa_contacts WHERE id='ct-h'").get().name,'Cliente do Histórico');
  assert.equal(t.sql.prepare("SELECT status FROM wa_conversations WHERE id='h'").get().status,'resolved');
 }finally{t.restore();}
});

test('resposta dada pelo Digisac/celular entra como enviada e o status só avança', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICD1','5534911112222','*Carla:* Olá! Já verifico.',{fromMe:true,status:'SENT',senderName:'Fonseca e Braga',chatName:'Pessoa Fictícia'}));
  let [m]=msgs(t);assert.equal(m.direction,'out');assert.equal(m.status,'sent');assert.equal(m.author_uid,null);
  assert.equal(t.sql.prepare('SELECT name FROM wa_contacts WHERE phone=?').get('5534911112222').name,'Pessoa Fictícia');
  await t.aviso({type:'MessageStatusCallback',status:'READ',ids:['3EB0FICD1'],phone:'5534911112222',isGroup:false,momment:Date.now()});
  assert.equal(msgs(t)[0].status,'read');
  await t.aviso({type:'MessageStatusCallback',status:'RECEIVED',ids:['3EB0FICD1'],phone:'5534911112222',isGroup:false,momment:Date.now()});
  assert.equal(msgs(t)[0].status,'read');
 }finally{t.restore();}
});

test('aviso repetido não duplica; edição atualiza o texto', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICE1','5534911112222','Primeiro texto'));
  await t.aviso(texto('3EB0FICE1','5534911112222','Primeiro texto'));
  assert.equal(msgs(t).length,1);
  await t.aviso(texto('3EB0FICE1','5534911112222','Texto corrigido',{isEdit:true}));
  assert.equal(msgs(t).length,1);assert.equal(msgs(t)[0].body,'Texto corrigido (editada)');
 }finally{t.restore();}
});

test('grupos, canais, listas de transmissão, status, reações e mensagens ainda não entregues ficam de fora', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICF1','120363000000000000-group','no grupo',{isGroup:true}));
  await t.aviso(texto('3EB0FICF2','5534911112222','canal',{isNewsletter:true}));
  await t.aviso(texto('3EB0FICF3','status@broadcast','status',{broadcast:true}));
  await t.aviso(texto('3EB0FICF4','5534911112222','',{text:undefined,reaction:{value:'❤️',referencedMessage:{messageId:'X'}}}));
  await t.aviso(texto('3EB0FICF5','5534911112222','aguardando',{waitingMessage:true}));
  await t.aviso(texto('3EB0FICF6','81896604192873@lid','só com identificação oculta'));
  assert.equal(msgs(t).length,0);
  assert.equal(t.sql.prepare("SELECT valor FROM wa_zapi_estado WHERE chave='sem_numero'").get().valor,'1');
 }finally{t.restore();}
});

test('celular errado lendo o QR: nada é gravado e o diagnóstico mostra', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICG1','5534911112222','mensagem pessoal',{connectedPhone:'5511900001111'}));
  assert.equal(msgs(t).length,0);
  assert.equal(t.sql.prepare("SELECT valor FROM wa_zapi_estado WHERE chave='numero_errado'").get().valor,'5511900001111');
  // O número esperado sem o 9 também é aceito.
  await t.aviso(texto('3EB0FICG2','5534911112222','ok',{connectedPhone:'553488887777'}));
  assert.equal(msgs(t).length,1);
 }finally{t.restore();}
});

test('número fixo do Atendimento (sem o 9 de celular) é aceito; outro número não', async()=>{
 const t=setup({ZAPI_NUMERO:'553432252737'});
 try{
  await t.aviso(texto('3EB0FIXO01','5534911112222','pelo fixo',{connectedPhone:'553432252737'}));
  await t.aviso(texto('3EB0FIXO02','5534911112222','outro aparelho',{connectedPhone:'5534932252737'}));
  assert.deepEqual(msgs(t).map(m=>m.body),['pelo fixo']);
  assert.equal(t.sql.prepare("SELECT valor FROM wa_zapi_estado WHERE chave='numero_errado'").get().valor,'5534932252737');
 }finally{t.restore();}
});

test('anexos recebidos e enviados pelo Digisac vão para o R2 na hora; a tela não recebe o endereço da Z-API', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICH1','5534911112222','',{text:undefined,document:{documentUrl:'https://arquivos.zapi-ficticia.example/doc.pdf',mimeType:'application/pdf',fileName:'contrato.pdf',caption:'Segue o contrato'}}));
  await t.aviso(texto('3EB0FICH2','5534911112222','',{fromMe:true,text:undefined,audio:{audioUrl:'https://arquivos.zapi-ficticia.example/voz.ogg',mimeType:'audio/ogg; codecs=opus',ptt:true}}));
  const [doc,voz]=msgs(t);
  assert.equal(doc.kind,'document');assert.equal(doc.body,'Segue o contrato');assert.equal(voz.kind,'audio');assert.equal(voz.direction,'out');
  assert.equal(t.state.arquivos.length,2);
  const w=t.sql.prepare('SELECT * FROM wa_media WHERE message_id=?').get(doc.id);
  assert.equal(w.filename,'contrato.pdf');assert.equal(w.mime,'application/pdf');assert.equal(w.origin,'zapi');
  assert.equal(t.sql.prepare('SELECT mime FROM wa_media WHERE message_id=?').get(voz.id).mime,'audio/ogg');
  const v=await t.call('agent','conversations/'+doc.conversation_id);assert.equal(v.status,200);
  const vm=v.data.messages.find(x=>x.id===doc.id);assert.equal(vm.media_id,'zapi');assert.equal(vm.media_stored,1);
  assert.ok(!JSON.stringify(v.data).includes('zapi-ficticia'));
  const url='https://worker.example/api/conversations/'+doc.conversation_id+'/anexo/'+doc.id;
  const f=await worker.fetch(new Request(url,{headers:{Origin:t.env.PORTAL_ORIGIN,Authorization:'Bearer '+t.jwt('agent')}}),t.env);
  assert.equal(f.status,200);assert.equal(await f.text(),'%PDF-ficticio');
  const sem=await worker.fetch(new Request(url,{headers:{Origin:t.env.PORTAL_ORIGIN}}),t.env);
  assert.ok(sem.status===401||sem.status===403);// sem login não baixa
  assert.equal(t.state.arquivos.length,2);// servido do R2, sem voltar à Z-API
 }finally{t.restore();}
});

test('backup do celular depois da Z-API: a mensagem que já veio pela Z-API não duplica; a do celular que vier antes é ignorada pela Z-API', async()=>{
 const t=setup();
 try{
  await t.aviso(texto('3EB0FICK9','5534999990001','Chegou pela Z-API'));
  const phone='553499990001',at=Date.now();
  const chats=[{phone,name:'Cliente do Histórico',messages:[
   {id:histId(phone,'3EB0FICK9','atendimento'),k:'3EB0FICK9',d:'in',t:at,kind:'text',body:'Chegou pela Z-API'},
   {id:histId(phone,'3EB0FICK10','atendimento'),k:'3EB0FICK10',d:'out',t:at-1000,kind:'text',body:'Respondida pelo celular antes da conexão'}]}];
  const r=await importLote(t.db,t.env,{uid:'admin'},chats,'atendimento');
  assert.equal(r.novas,1);
  assert.equal(t.sql.prepare("SELECT count(*) n FROM wa_messages WHERE conversation_id='h' AND body='Chegou pela Z-API'").get().n,1);
  // E o inverso: a Z-API manda (atrasada) uma que já veio pelo backup.
  await t.aviso(texto('3EB0FICK10','5534999990001','Respondida pelo celular antes da conexão',{fromMe:true}));
  assert.equal(t.sql.prepare("SELECT count(*) n FROM wa_messages WHERE conversation_id='h' AND body='Respondida pelo celular antes da conexão'").get().n,1);
 }finally{t.restore();}
});

test('conexão e desconexão ficam anotadas; diagnóstico só para a administração e sem token na resposta', async()=>{
 const t=setup();
 try{
  await t.aviso({type:'ConnectedCallback',connected:true,phone:'5534988887777',momment:Date.now()});
  await t.aviso({type:'DisconnectedCallback',disconnected:true,error:'Device has been disconnected',momment:Math.floor(Date.now()/1000)});
  await t.aviso(texto('3EB0FICL1','5534911112222','oi'));
  assert.equal((await t.call('agent','zapi-check')).status,403);
  const d=await t.call('admin','zapi-check');assert.equal(d.status,200);
  assert.equal(d.data.ligada,true);assert.equal(d.data.zapi.conectado,true);assert.equal(d.data.mensagens.recebidas,1);
  assert.equal(d.data.estado.conexao.valor,'desconectado');assert.equal(d.data.estado.desconexao.valor,'Device has been disconnected');
  assert.deepEqual(t.state.status,[CLIENT]);
  const s=JSON.stringify(d.data);assert.ok(!s.includes(TOKEN)&&!s.includes(CLIENT)&&!s.includes(INST));
 }finally{t.restore();}
});

test('leitura dos tipos: localização, contato, imagem sem endereço válido e momento em segundos', ()=>{
 const base={type:'ReceivedCallback',messageId:'3EB0FICM1',phone:'5534911112222',fromMe:false};
 assert.match(lerZapi({...base,location:{latitude:-18.9,longitude:-48.2,address:'Uberlândia'}}).body,/Uberlândia · https:\/\/www\.google\.com\/maps\?q=-18\.9,-48\.2/);
 assert.equal(lerZapi({...base,contact:{displayName:'Fulano',phones:['5534900001111']}}).body,'Fulano · 5534900001111');
 const img=lerZapi({...base,image:{imageUrl:'http://inseguro.example/x.jpg',caption:'foto'}});assert.equal(img.kind,'image');assert.equal(img.media,null);
 const s=lerZapi({...base,text:{message:'x'},momment:1700000000});assert.equal(s.at,1700000000000);
 assert.equal(lerZapi({...base,messageId:'../../x',text:{message:'x'}}),null);
});
