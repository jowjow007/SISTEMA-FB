import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';

// Chamado desde o início, PDF, apagar/corrigir/encaminhar e foto do contato (28/12/2026). Dados 100% fictícios.
let keySeq=0;
function setup(extraEnv={}){
 const kid='acoes-fixture-'+(++keySeq),number=extraEnv.META_PHONE_NUMBER_ID||'test-number';
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role] of [['admin','admin'],['sup','supervisor'],['agent','agent'],['other','agent']])sql.prepare('INSERT INTO wa_access VALUES (?,?,1)').run(uid,role);
 for(const [uid,client] of [['agent','a'],['sup','a'],['other','b']])sql.prepare('INSERT INTO wa_client_access VALUES (?,?)').run(uid,client);
 const now=Date.now();
 for(const [id,phone,client] of [['a','5500000000001','a'],['b','5500000000002','b']]){
  sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct-'+id,phone,'Contato Fictício '+id.toUpperCase(),client);
  sql.prepare('INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) VALUES (?,?,?,?,?)').run(id,'ct-'+id,number,now,now);
  sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES (?,?,?,'in','text','Mensagem fictícia',?)").run('m-'+id,id,'wamid.'+id,now-1000);
 }
 const project='fb-synthetic-test',origin='https://portal-test.example';
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,META_SEND_ENABLED:'false',AI_DRAFT_ENABLED:'false',META_PHONE_NUMBER_ID:number,TEST_RECIPIENTS:'5500000000001',...extraEnv};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=uid=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const names={admin:'Dra. Ana Teste',sup:'Bruno Teste',agent:'Carla Teste',other:'Davi Teste'};
 const oldFetch=globalThis.fetch;const state={unexpected:0,meta:[]};
 globalThis.fetch=async(url,options)=>{
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(String(url).startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:names[uid]},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  if(String(url).startsWith('https://graph.facebook.com/')){state.meta.push(JSON.parse(options.body));return Response.json({messages:[{id:'wamid.out'+state.meta.length}]});}
  state.unexpected++;throw Error('External call forbidden');
 };
 const call=async(uid,path,body)=>{const res=await worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:res.status,data:await res.json()};};
 const expect=async(uid,path,body,status=200)=>{const r=await call(uid,path,body);assert.equal(r.status,status,path+' '+JSON.stringify(r.data));return r.data;};
 return {sql,db,env,expect,state,restore(){globalThis.fetch=oldFetch;sql.close();}};
}

const LIGADO={META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'falso',META_API_VERSION:'v25.0',META_PHONE_NUMBER_ID:'123456',TEST_RECIPIENTS:'5500000000001,5500000000002'};
const hoje=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10).replace(/-/g,'');

test('Chamado: nasce com a conversa, continua o mesmo até Encerrar e o próximo contato abre outro',async()=>{
 const t=setup();
 try{
  await t.expect('agent','me');await t.expect('agent','wa/list');
  const n=(await t.expect('agent','conversations/a')).chamado;
  assert.match(n.numero,new RegExp('^'+hoje()+'\\d{4}$'));assert.equal(n.aberto,true);
  await t.expect('agent','conversations/a/assign',{});await t.expect('agent','wa/list');
  assert.deepEqual((await t.expect('agent','conversations/a')).chamado,n,'o número não muda com a conversa andando');
  const fim=await t.expect('agent','conversations/a/status',{status:'resolved'});
  assert.equal(fim.protocolo,n.numero,'encerra com o mesmo número');
  assert.deepEqual((await t.expect('agent','conversations/a')).chamado,{numero:n.numero,aberto:false});
  await t.expect('agent','conversations/a/status',{status:'open'});
  const n2=(await t.expect('agent','conversations/a')).chamado;assert.equal(n2.aberto,true);assert.notEqual(n2.numero,n.numero);
  // chamado inteiro (PDF): só quem vê a conversa; o encerrado não mistura com o novo
  t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,created_at,author_uid,status) VALUES ('nova','a','in','text','Mensagem do segundo chamado',?,NULL,'received')").run(Date.now()+5);
  await new Promise(r=>setTimeout(r,20));
  const c1=await t.expect('agent','atendimentos/chamado?numero='+n.numero),c2=await t.expect('agent','atendimentos/chamado?numero='+n2.numero);
  assert.deepEqual(c1.mensagens.map(m=>m.texto),['Mensagem fictícia']);assert.equal(c1.situacao,'encerrado');
  assert.deepEqual(c2.mensagens.map(m=>m.texto),['Mensagem do segundo chamado']);assert.equal(c2.situacao,'atendimento');
  await t.expect('other','atendimentos/chamado?numero='+n.numero,undefined,404);
  await t.expect('agent','atendimentos/chamado?numero=1',undefined,404);
  assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

test('Apagar: some da tela da equipe (com quem apagou), nada vai à Meta e dá para desfazer',async()=>{
 const t=setup(LIGADO);
 try{
  for(const uid of ['admin','agent','other'])await t.expect(uid,'me');
  await t.expect('agent','conversations/a/messages',{body:'Texto errado',requestId:'pedido-0001'});
  assert.equal(t.state.meta.length,1);
  await t.expect('agent','conversations/a/mensagem/out-pedido-0001/apagar',{});
  const d=await t.expect('agent','conversations/a'),m=d.messages.find(x=>x.id==='out-pedido-0001');
  assert.equal(m.body,'');assert.equal(m.hidden.by,'agent');assert.ok(!JSON.stringify(d.messages).includes('Texto errado'));
  assert.equal((await t.expect('agent','wa/list')).items.find(c=>c.id==='a').last_body,'Mensagem apagada');
  assert.equal((await t.expect('agent','wa/list?q=Texto%20errado')).items.length,0,'a busca não acha o texto apagado');
  assert.equal(t.sql.prepare("SELECT body FROM wa_messages WHERE id='out-pedido-0001'").get().body.includes('Texto errado'),true,'o registro continua guardado');
  await t.expect('agent','conversations/a/mensagem/out-pedido-0001/desfazer',{});
  assert.ok((await t.expect('agent','conversations/a')).messages.some(x=>x.body.includes('Texto errado')));
  await t.expect('other','conversations/a/mensagem/m-a/apagar',{},404);
  await t.expect('other','conversations/b/mensagem/m-a/apagar',{},404);
  await t.expect('other','conversations/b/mensagem/m-b/apagar',{},403);
  assert.equal(t.state.meta.length,1);assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

test('Corrigir: vai como resposta à mensagem original; só texto da equipe que chegou',async()=>{
 const t=setup(LIGADO);
 try{
  for(const uid of ['admin','agent'])await t.expect(uid,'me');
  await t.expect('agent','conversations/a/messages',{body:'Audiência às 14h',requestId:'pedido-0001'});
  const r=await t.expect('agent','conversations/a/messages',{body:'Audiência às 15h',requestId:'pedido-0002',corrige:'out-pedido-0001'});
  assert.deepEqual(t.state.meta[1].context,{message_id:'wamid.out1'});assert.equal(t.state.meta[1].text.body,'*Carla:*\nCorreção: Audiência às 15h');
  assert.equal((await t.expect('agent','conversations/a')).messages.find(x=>x.id===r.messageId).corrects,'out-pedido-0001');
  await t.expect('agent','conversations/a/messages',{body:'x',requestId:'pedido-0003',corrige:'m-a'},409);
  await t.expect('agent','conversations/a/messages',{body:'x',requestId:'pedido-0004',corrige:'nao-existe'},404);
  assert.equal(t.state.meta.length,2);assert.equal(t.state.meta[0].context,undefined);
 }finally{t.restore();}
});

test('Encaminhar: texto vai sem a assinatura antiga; respeita acesso, janela de 24 h e conversa encerrada',async()=>{
 const t=setup(LIGADO);
 try{
  for(const uid of ['admin','agent','other'])await t.expect(uid,'me');
  await t.expect('agent','conversations/a/messages',{body:'Segue o endereço',requestId:'pedido-0001'});
  const r=await t.expect('admin','conversations/a/mensagem/out-pedido-0001/encaminhar',{para:'b',requestId:'pedido-0002'});
  assert.equal(t.state.meta[1].to,'5500000000002');assert.equal(t.state.meta[1].text.body,'*Ana:*\nSegue o endereço');
  assert.equal((await t.expect('admin','conversations/b')).messages.find(x=>x.id===r.messageId).forwarded,true);
  await t.expect('agent','conversations/a/mensagem/m-a/encaminhar',{para:'b',requestId:'pedido-0003'},404);
  await t.expect('admin','conversations/a/mensagem/m-a/encaminhar',{para:'a',requestId:'pedido-0004'},400);
  t.sql.prepare("UPDATE wa_conversations SET last_inbound=? WHERE id='b'").run(Date.now()-25*3600000);
  await t.expect('admin','conversations/a/mensagem/m-a/encaminhar',{para:'b',requestId:'pedido-0005'},409);
  t.sql.prepare("UPDATE wa_conversations SET last_inbound=?,status='resolved' WHERE id='b'").run(Date.now());
  await t.expect('admin','conversations/a/mensagem/m-a/encaminhar',{para:'b',requestId:'pedido-0006'},409);
  assert.equal(t.state.meta.length,2);assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

test('Foto do contato: colocada pela equipe, só JPEG pequeno e só para quem vê a conversa',async()=>{
 const t=setup();
 try{
  await t.expect('agent','me');const foto='data:image/jpeg;base64,/9j/'+'A'.repeat(400);
  await t.expect('agent','conversations/a/foto',{foto});
  const c=(await t.expect('agent','wa/list')).items.find(x=>x.id==='a');assert.ok(c.foto>0);
  assert.equal((await t.expect('agent','conversations/a/foto')).data,foto);
  await t.expect('other','conversations/a/foto',undefined,404);await t.expect('other','conversations/a/foto',{foto},404);
  for(const ruim of ['data:image/svg+xml;base64,AAAA','https://exemplo.test/x.jpg','data:image/jpeg;base64,/9j/<x>',5])await t.expect('agent','conversations/a/foto',{foto:ruim},400);
  await t.expect('agent','conversations/a/foto',{foto:null});await t.expect('agent','conversations/a/foto',undefined,404);
 }finally{t.restore();}
});
