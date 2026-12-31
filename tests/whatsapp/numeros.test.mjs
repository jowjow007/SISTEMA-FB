import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {modeloSimples,campos} from '../../workers/whatsapp/modelos.js';
import {createHmac} from 'node:crypto';

// Dados 100% fictícios. Nenhuma chamada externa além das simuladas abaixo.
let keySeq=0;
function setup(extraEnv={}){
 const kid='numeros-fixture-'+(++keySeq),number=extraEnv.META_PHONE_NUMBER_ID||'test-number';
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
 const oldFetch=globalThis.fetch;const state={unexpected:0,meta:[],urls:[]};
 globalThis.fetch=async(url,options)=>{
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(String(url).startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:names[uid]},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  if(String(url).includes('/message_templates?'))return Response.json({data:MODELOS});
  if(String(url).startsWith('https://graph.facebook.com/')&&options?.body)state.urls.push(String(url));
  if(String(url).startsWith('https://graph.facebook.com/')){state.meta.push(JSON.parse(options.body));return Response.json({messages:[{id:'wamid.out'+state.meta.length}]});}
  state.unexpected++;throw Error('External call forbidden');
 };
 const call=async(uid,path,body)=>{const res=await worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:res.status,data:await res.json()};};
 const expect=async(uid,path,body,status=200)=>{const r=await call(uid,path,body);assert.equal(r.status,status,path+' '+JSON.stringify(r.data));return r.data;};
 return {sql,db,env,expect,state,restore(){globalThis.fetch=oldFetch;sql.close();}};
}

const MODELOS=[
 {name:'retorno_atendimento',status:'APPROVED',category:'UTILITY',language:'pt_BR',components:[{type:'BODY',text:'Olá, {{1}}! Aqui é do escritório. Podemos falar sobre {{2}}?'},{type:'FOOTER',text:'Fonseca Braga'}]},
 {name:'nomeado',status:'APPROVED',category:'UTILITY',language:'pt_BR',components:[{type:'HEADER',format:'TEXT',text:'Aviso'},{type:'BODY',text:'Prezado(a) {{nome}}, seu documento está pronto.'}]},
 {name:'pendente',status:'PENDING',category:'UTILITY',language:'pt_BR',components:[{type:'BODY',text:'x'}]},
 {name:'com_foto',status:'APPROVED',category:'MARKETING',language:'pt_BR',components:[{type:'HEADER',format:'IMAGE'},{type:'BODY',text:'x'}]},
 {name:'codigo',status:'APPROVED',category:'AUTHENTICATION',language:'pt_BR',components:[{type:'BODY',text:'{{1}}'}]}
];
const LIGADO={META_PHONE_NUMBER_ID:'11111111111',META_ATENDIMENTO_PHONE_ID:'22222222222',META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'falso',META_API_VERSION:'v27.0',OPEN_INBOX:'true',META_APP_SECRET:'segredo-ficticio'};
async function chega(t,numero,de,id,texto){
 const fila=[];t.env.INBOUND_QUEUE={send:async body=>{fila.push(body);}};
 const raw=JSON.stringify({object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:numero},contacts:[{wa_id:de,profile:{name:'Pessoa Fictícia'}}],messages:[{id,from:de,type:'text',timestamp:String(Math.floor(Date.now()/1000)),text:{body:texto}}]}}]}]});
 const r=await worker.fetch(new Request('https://worker.example/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':'sha256='+createHmac('sha256','segredo-ficticio').update(raw).digest('hex')}}),t.env);
 for(const body of fila)await worker.queue({messages:[{body,ack(){},retry(){throw Error('fila falhou');}}]},t.env);
 return r.text();
}
const historico=t=>{ // conversa antiga do celular, já importada
 t.sql.prepare("INSERT INTO wa_contacts VALUES ('ct-h','5500000000009','Cliente Antigo (fictício)',NULL)").run();
 t.sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,status,updated_at) VALUES ('h','ct-h','atendimento','resolved',?)").run(Date.now()-9e9);
 t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at,status) VALUES ('hist-at-1','h','hist.at.1','in','text','Mensagem antiga',?,'historico')").run(Date.now()-9e9);
};

test('Atendimento ligado: a mensagem nova cai na conversa do histórico e a resposta sai pelo número do Atendimento',async()=>{
 const t=setup(LIGADO);
 try{
  await t.expect('admin','me');historico(t);
  assert.equal(await chega(t,'22222222222','5500000000009','wamid.n1','Bom dia'),'OK');
  const l=(await t.expect('admin','wa/list?numero=atendimento')).items;assert.equal(l.length,1);assert.equal(l[0].id,'h');assert.equal(l[0].status,'open');assert.equal(l[0].last_body,'Bom dia');
  assert.equal((await t.expect('admin','wa/list?numero=financeiro')).items.some(x=>x.id==='h'),false);
  const m=(await t.expect('admin','wa/meta')).numbers.find(n=>n.id==='atendimento');assert.equal(m.connected,true);assert.equal(m.sending,true);
  assert.equal((await t.expect('admin','wa/pendentes')).semResposta.atendimento,1);assert.ok((await t.expect('admin','wa/esperando')).items.some(x=>x.id==='h'));
  await t.expect('admin','conversations/h/messages',{body:'Resposta fictícia',requestId:'pedido-00000001'});
  assert.match(t.state.urls.at(-1),/\/22222222222\/messages$/);assert.equal(t.state.meta.at(-1).to,'5500000000009');
  // e o Financeiro continua saindo pelo dele
  await t.expect('admin','conversations/a/messages',{body:'Do financeiro',requestId:'pedido-00000002'});assert.match(t.state.urls.at(-1),/\/11111111111\/messages$/);
  // número de fora continua ignorado
  assert.equal(await chega(t,'33333333333','5500000000009','wamid.n2','Outro número'),'Ignored');assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});
test('A mesma pessoa nos dois números tem duas conversas separadas',async()=>{
 const t=setup(LIGADO);
 try{
  await t.expect('admin','me');
  await chega(t,'11111111111','5500000000077','wamid.f','No financeiro');await chega(t,'22222222222','5500000000077','wamid.g','No atendimento');
  const f=(await t.expect('admin','wa/list?numero=financeiro')).items.filter(x=>x.last_body==='No financeiro'),a=(await t.expect('admin','wa/list?numero=atendimento')).items;
  assert.equal(f.length,1);assert.deepEqual(a.map(x=>x.last_body),['No atendimento']);
  const c=await t.expect('admin','wa/contato',{name:'Contato Novo',phone:'34999998888',numero:'atendimento'});
  assert.equal(t.sql.prepare('SELECT phone_number_id n FROM wa_conversations WHERE id=?').get(c.conversationId).n,'atendimento');
 }finally{t.restore();}
});
test('Atendimento desligado: segue só o histórico, sem receber nem enviar',async()=>{
 for(const valor of ['','abc','11111111111']){
  const t=setup({...LIGADO,META_ATENDIMENTO_PHONE_ID:valor});
  try{
   await t.expect('admin','me');historico(t);
   assert.equal(await chega(t,'22222222222','5500000000009','wamid.n1','Bom dia'),'Ignored');
   assert.equal((await t.expect('admin','wa/meta')).numbers.find(n=>n.id==='atendimento').connected,false);
   await t.expect('admin','conversations/h/status',{status:'open'},409);await t.expect('admin','conversations/h/messages',{body:'x',requestId:'pedido-00000003'},403);
   await t.expect('admin','wa/contato',{name:'Contato Novo',phone:'34999998888',numero:'atendimento'},503);assert.equal(t.state.meta.length,0);
  }finally{t.restore();}
 }
});
test('Modelos: só os aprovados e simples aparecem; campos reconhecidos',async()=>{
 assert.deepEqual(campos('{{1}} e {{ 2 }} e {{1}}'),['1','2']);assert.equal(modeloSimples(null),null);assert.equal(modeloSimples({...MODELOS[0],name:'../x'}),null);
 const t=setup(LIGADO);
 try{const r=await t.expect('agent','wa/modelos');assert.deepEqual(r.items.map(x=>x.nome),['nomeado','retorno_atendimento']);assert.deepEqual(r.items[1].campos,['1','2']);}finally{t.restore();}
 const d=setup({...LIGADO,META_SEND_ENABLED:'false'});try{await d.expect('admin','wa/modelos',undefined,503);}finally{d.restore();}
});
test('Modelo: sai fora das 24 h, uma vez só, com os campos preenchidos; o texto comum continua travado',async()=>{
 const t=setup(LIGADO);
 try{
  await t.expect('admin','me');t.sql.prepare("UPDATE wa_conversations SET last_inbound=? WHERE id='a'").run(Date.now()-3*864e5);
  const d=await t.expect('admin','conversations/a');assert.equal(d.reply.canReply,false);assert.equal(d.reply.modelo,true);
  await t.expect('admin','conversations/a/messages',{body:'texto comum',requestId:'pedido-00000004'},409);assert.equal(t.state.meta.length,0);
  const b={nome:'retorno_atendimento',idioma:'pt_BR',valores:{1:'Ana\n Teste',2:'seu  contrato'},requestId:'pedido-00000005'};
  await t.expect('admin','conversations/a/modelo',{...b,valores:{1:'Ana'}},400);
  await t.expect('admin','conversations/a/modelo',b);
  assert.deepEqual(t.state.meta.at(-1),{messaging_product:'whatsapp',recipient_type:'individual',to:'5500000000001',type:'template',template:{name:'retorno_atendimento',language:{code:'pt_BR'},components:[{type:'body',parameters:[{type:'text',text:'Ana Teste'},{type:'text',text:'seu contrato'}]}]}});
  assert.equal(t.sql.prepare("SELECT body FROM wa_messages WHERE id='out-pedido-00000005'").get().body,'Olá, Ana Teste! Aqui é do escritório. Podemos falar sobre seu contrato?\n_Fonseca Braga_');
  await t.expect('admin','conversations/a/modelo',b,409);assert.equal(t.state.meta.length,1);
  await t.expect('admin','conversations/a/modelo',{nome:'nomeado',idioma:'pt_BR',valores:{nome:'Ana'},requestId:'pedido-00000006'});assert.deepEqual(t.state.meta.at(-1).template.components[0].parameters,[{type:'text',parameter_name:'nome',text:'Ana'}]);
  await t.expect('admin','conversations/a/modelo',{nome:'pendente',idioma:'pt_BR',requestId:'pedido-00000007'},409);
 }finally{t.restore();}
});
test('Modelo: contato novo, sem mensagem dele; quem não vê a conversa não envia; dono e conversa encerrada respeitados',async()=>{
 const t=setup(LIGADO);
 try{
  for(const u of ['admin','agent','other'])await t.expect(u,'me');
  const c=(await t.expect('agent','wa/contato',{name:'Contato Novo',phone:'34999997777'})).conversationId;
  assert.equal((await t.expect('agent','conversations/'+c)).reply.modelo,true);
  const b=n=>({nome:'nomeado',idioma:'pt_BR',valores:{nome:'Ana'},requestId:'pedido-1000000'+n});
  await t.expect('agent','conversations/'+c+'/modelo',b(1));assert.equal(t.sql.prepare('SELECT assigned_uid u FROM wa_conversations WHERE id=?').get(c).u,'agent');
  await t.expect('other','conversations/'+c+'/modelo',b(2),403);await t.expect('other','conversations/a/modelo',b(3),404);
  await t.expect('agent','conversations/'+c+'/status',{status:'resolved'});await t.expect('agent','conversations/'+c+'/modelo',b(4),409);assert.equal(t.state.meta.length,1);
 }finally{t.restore();}
});
