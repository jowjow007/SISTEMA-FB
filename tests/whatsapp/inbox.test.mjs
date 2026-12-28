import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {sendDirect} from '../../workers/whatsapp/send.js';
import {firstName} from '../../workers/whatsapp/inbox.js';

// Dados 100% fictícios. Nenhuma chamada externa além das simuladas abaixo.
let keySeq=0;
function setup(extraEnv={}){
 const kid='inbox-fixture-'+(++keySeq),number=extraEnv.META_PHONE_NUMBER_ID||'test-number';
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

test('Assinatura: primeiro nome sem Dr./Dra. e sem marcações',()=>{
 assert.equal(firstName('Dra. Ana Teste'),'Ana');assert.equal(firstName('dr Bruno'),'Bruno');assert.equal(firstName('*Carla*_x'),'Carlax');assert.equal(firstName(''),'Equipe');
});

test('Equipe, setores com cor, lista com não lidas e "Sua vez"; cliente restrito continua restrito',async()=>{
 const t=setup();
 try{
  for(const uid of ['admin','sup','agent','other'])await t.expect(uid,'me');
  const meta=await t.expect('agent','wa/meta');
  assert.equal(meta.me.name,'Carla Teste');assert.equal(meta.me.manager,false);assert.equal(meta.sign,true);assert.equal(meta.simulator,false);
  assert.ok(meta.departments.every(d=>/^#[0-9a-f]{6}$/.test(d.color)));
  assert.deepEqual(meta.team.map(x=>x.name),['Bruno Teste','Carla Teste','Davi Teste','Dra. Ana Teste']);
  // Conversas ligadas a cliente: só quem tem acesso ao cliente.
  assert.deepEqual((await t.expect('agent','wa/list')).items.map(x=>x.id),['a']);
  assert.deepEqual((await t.expect('other','wa/list')).items.map(x=>x.id),['b']);
  assert.equal((await t.expect('admin','wa/list')).items.length,2);
  const row=(await t.expect('agent','wa/list')).items[0];
  assert.equal(row.unread,1);assert.equal(row.last_dir,'in');assert.equal(row.last_body,'Mensagem fictícia');assert.equal(row.assigned_uid,null);
  await t.expect('agent','conversations/a');
  assert.equal((await t.expect('agent','wa/list')).items[0].unread,0,'abrir a conversa marca como lida');
  assert.equal((await t.expect('sup','wa/list')).items[0].unread,1,'leitura é por pessoa');
  assert.equal((await t.expect('agent','wa/list?q=fict%C3%ADcia')).items.length,1);
  assert.equal((await t.expect('agent','wa/list?q=nada-disso')).items.length,0);
  // Novo setor: só administração; cor da paleta; nome repetido recusado.
  await t.expect('sup','wa/sectors',{name:'Previdenciário',color:'#2f8a62'},403);
  assert.equal((await t.expect('admin','wa/sectors',{name:'Previdenciário',color:'#2f8a62'})).id,'previdenciario');
  await t.expect('admin','wa/sectors',{name:'previdenciário'},409);
  await t.expect('admin','wa/sectors',{name:'<b>'},400);
  assert.equal((await t.expect('agent','wa/meta')).departments.find(d=>d.id==='previdenciario').color,'#2f8a62');
  // Setor pelo cabeçalho: muda só o setor e deixa nota.
  await t.expect('agent','conversations/a/sector',{department:'previdenciario'});
  await t.expect('agent','conversations/a/sector',{department:'inexistente'},400);
  const c=(await t.expect('agent','conversations/a'));
  assert.equal(c.conversation.department_id,'previdenciario');assert.equal(c.conversation.assigned_uid,null);
  assert.ok(c.notes.some(n=>n.body==='Carla Teste mudou o setor para Previdenciário.'));
  assert.equal(c.people.agent,'Carla Teste');
  await t.expect('other','conversations/a/sector',{department:'recepcao'},404);
 }finally{t.restore();}
 assert.equal(t.state.unexpected,0);
});

test('Puxar, soltar e passar a conversa: notas automáticas e só a gestão passa para outra pessoa',async()=>{
 const t=setup();
 try{
  for(const uid of ['admin','sup','agent','other'])await t.expect(uid,'me');
  await t.expect('agent','conversations/a/assign',{});
  await t.expect('sup','conversations/a/assign',{});
  await t.expect('agent','conversations/a/handover',{uid:'agent'},403);
  await t.expect('sup','conversations/a/handover',{uid:'other'},403);
  await t.expect('sup','conversations/a/handover',{uid:'nobody'},400);
  await t.expect('sup','conversations/a/handover',{uid:'agent'});
  await t.expect('agent','conversations/a/release',{});
  const notes=(await t.expect('admin','conversations/a')).notes.map(n=>n.body).reverse();
  assert.deepEqual(notes,['Carla Teste puxou a conversa.','Bruno Teste puxou a conversa (estava com Carla Teste).','Bruno Teste passou a conversa para Carla Teste.','Carla Teste soltou a conversa.']);
  // Resolver funciona sem responsável (como no Rito); reabrir também.
  await t.expect('agent','conversations/a/status',{status:'resolved'});
  const after=await t.expect('agent','conversations/a');
  assert.equal(after.conversation.status,'resolved');assert.equal(after.reply.canReply,false);assert.match(after.reply.reason,/Reabra/);
  await t.expect('agent','conversations/a/status',{status:'open'});
  // Com outra pessoa: o motivo diz com quem está.
  await t.expect('sup','conversations/a/assign',{});
  const blocked=await t.expect('agent','conversations/a');
  assert.equal(blocked.reply.pull,true);assert.match(blocked.reply.reason,/Está com Bruno Teste/);
 }finally{t.restore();}
});

test('Envio direto: assinatura "*Nome:*" e quem responde a conversa sem dono vira o dono',async()=>{
 const t=setup({META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fake',META_API_VERSION:'v25.0',META_PHONE_NUMBER_ID:'123456'});
 try{
  for(const uid of ['admin','sup','agent'])await t.expect(uid,'me');
  const before=await t.expect('agent','conversations/a');
  assert.equal(before.reply.canReply,true,JSON.stringify(before.reply));
  await t.expect('agent','conversations/a/messages',{body:'Olá, tudo certo.',requestId:'req-sign-0001'});
  assert.equal(t.state.meta.at(-1).text.body,'*Carla:*\nOlá, tudo certo.');
  const now=await t.expect('sup','conversations/a');
  assert.equal(now.conversation.assigned_uid,'agent');assert.equal(now.conversation.assigned_name,'Carla Teste');
  // Outra pessoa não responde sem puxar (gestão pode puxar; admin responde).
  await t.expect('sup','conversations/a/messages',{body:'Oi',requestId:'req-sign-0002'},403);
  // Tirar o nome: só a administração; depois disso a mensagem sai sem assinatura.
  await t.expect('agent','wa/settings',{sign:false},403);
  await t.expect('admin','wa/settings',{sign:'no'},400);
  await t.expect('admin','wa/settings',{sign:false});
  assert.equal((await t.expect('agent','wa/meta')).sign,false);
  await t.expect('agent','conversations/a/messages',{body:'Sem assinatura.',requestId:'req-sign-0003'});
  assert.equal(t.state.meta.at(-1).text.body,'Sem assinatura.');
  assert.equal(t.sql.prepare("SELECT body FROM wa_messages WHERE id='out-req-sign-0001'").get().body,'*Carla:*\nOlá, tudo certo.');
  assert.equal(t.sql.prepare("SELECT count(*) n FROM wa_audit WHERE action='assign_on_reply'").get().n,1);
 }finally{t.restore();}
 assert.equal(t.state.unexpected,0);
});

test('Corrida: a conversa sem dono que outra pessoa acabou de pegar não é respondida',async()=>{
 const t=setup({META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fake',META_API_VERSION:'v25.0',META_PHONE_NUMBER_ID:'123456'});
 try{
  const c=t.sql.prepare('SELECT c.*,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON c.contact_id=ct.id WHERE c.id=?').get('a');
  t.sql.prepare("UPDATE wa_conversations SET assigned_uid='sup' WHERE id='a'").run();
  const r=await sendDirect(t.db,t.env,{uid:'agent',role:'agent'},{...c},{body:'Oi',requestId:'req-race-0001'},async()=>{throw Error('não deveria chamar');});
  assert.equal(r.status,403);assert.equal(t.sql.prepare('SELECT count(*) n FROM wa_outbox').get().n,0);
 }finally{t.restore();}
});

test('Respostas rápidas: do escritório (gestão) e pessoais, atalho único, variáveis no cliente',async()=>{
 const t=setup();
 try{
  const list=await t.expect('agent','wa/quick');
  assert.deepEqual(list.items.filter(x=>x.office).map(x=>x.shortcut).sort(),['advogado','docs','recebi','reuniao']);
  assert.equal(list.canManageOffice,false);
  await t.expect('agent','wa/quick',{title:'Escritório',body:'x',office:true},403);
  const mine=await t.expect('agent','wa/quick',{title:'Minha saudação',body:'Oi, {nome}!',shortcut:'/Oi',category:'Pessoal'});
  await t.expect('agent','wa/quick',{title:'Outra',body:'x',shortcut:'oi'},409);
  await t.expect('agent','wa/quick',{title:'Errada',body:'x',shortcut:'com espaço'},400);
  assert.equal((await t.expect('agent','wa/quick')).items.find(x=>x.id===mine.id).shortcut,'oi');
  assert.ok(!(await t.expect('sup','wa/quick')).items.some(x=>x.id===mine.id),'pessoal só aparece para quem criou');
  await t.expect('sup','wa/quick',{action:'delete',id:mine.id},404);
  await t.expect('agent','wa/quick',{action:'use',id:mine.id});
  assert.equal((await t.expect('agent','wa/quick')).items.find(x=>x.id===mine.id).uses,1);
  await t.expect('agent','wa/quick',{action:'delete',id:'padrao-docs'},403);
  await t.expect('sup','wa/quick',{action:'update',id:'padrao-docs',title:'Pedir documentos',body:'Texto novo',shortcut:'docs',category:'Documentos'});
  assert.equal((await t.expect('agent','wa/quick')).items.find(x=>x.id==='padrao-docs').body,'Texto novo');
  await t.expect('agent','wa/quick',{action:'update',id:mine.id,title:'Minha saudação',body:'Olá',shortcut:'docs'});
  await t.expect('agent','wa/quick',{action:'delete',id:mine.id});
 }finally{t.restore();}
});

test('Testar atendimento: só administração, conversa marcada como simulada e resposta nunca vai à Meta',async()=>{
 const t=setup({META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fake',META_API_VERSION:'v25.0',META_PHONE_NUMBER_ID:'123456'});
 try{
  await t.expect('admin','me');
  await t.expect('agent','wa/simulate',{name:'Cliente Teste',phone:'34999990000',body:'Oi'},403);
  await t.expect('admin','wa/simulate',{name:'Cliente Teste',phone:'12',body:'Oi'},400);
  await t.expect('admin','wa/simulate',{name:'Cliente Teste',phone:'34999990000',body:''},400);
  const {conversationId}=await t.expect('admin','wa/simulate',{name:'Cliente Teste',phone:'(34) 99999-0000',body:'Quero falar com a equipe'});
  assert.equal((await t.expect('admin','wa/meta')).simulator,true);
  const row=(await t.expect('admin','wa/list')).items.find(x=>x.id===conversationId);
  assert.equal(row.simulated,true);assert.equal(row.phone,'34999990000');assert.equal(row.unread,1);
  assert.ok(!(await t.expect('agent','wa/list')).items.some(x=>x.id===conversationId),'equipe não vê o teste da administração');
  const thread=await t.expect('admin','conversations/'+conversationId);
  assert.equal(thread.reply.canReply,true);assert.equal(thread.reply.simulated,true);
  await t.expect('admin','conversations/'+conversationId+'/messages',{body:'Resposta de teste',requestId:'req-sim-00001'});
  await t.expect('admin','conversations/'+conversationId+'/messages',{body:'Resposta de teste',requestId:'req-sim-00001'},409);
  const out=t.sql.prepare("SELECT body,status FROM wa_messages WHERE id='out-req-sim-00001'").get();
  assert.equal(out.status,'simulated');assert.equal(out.body,'*Ana:*\nResposta de teste');
  assert.equal(t.state.meta.length,0,'nada sai para a Meta');assert.equal(t.sql.prepare('SELECT count(*) n FROM wa_outbox').get().n,0);
  // O simulador não pode ser usado para chegar a um contato real.
  t.env.STAGE='production';
  await t.expect('admin','conversations/'+conversationId+'/messages',{body:'x',requestId:'req-sim-00002'},403);
 }finally{t.restore();}
 assert.equal(t.state.unexpected,0);
});

test('Nome próprio na tela substitui o nome do cadastro',async()=>{
 const t=setup();
 try{
  await t.expect('agent','me');
  await t.expect('agent','wa/me',{name:'Carla *'},400);
  await t.expect('agent','wa/me',{name:'Carlinha'});
  await t.expect('agent','me');
  assert.equal((await t.expect('agent','wa/meta')).me.name,'Carlinha');
 }finally{t.restore();}
});

test('Fila para a equipe toda: contato sem cliente aparece para todos e qualquer um puxa; cliente restrito e teste da administração não',async()=>{
 const t=setup();
 try{
  const now=Date.now();
  t.sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct-q','5500000000009','Contato Fictício Novo',null);
  t.sql.prepare('INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) VALUES (?,?,?,?,?)').run('q','ct-q','test-number',now,now);
  t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES ('m-q','q','wamid.q','in','text','Olá, primeira mensagem fictícia',?)").run(now);
  for(const uid of ['admin','sup','agent','other'])await t.expect(uid,'me');
  assert.deepEqual((await t.expect('agent','wa/list')).items.map(x=>x.id).sort(),['a','q']);
  assert.deepEqual((await t.expect('other','wa/list')).items.map(x=>x.id).sort(),['b','q']);
  await t.expect('other','conversations/a',undefined,404);
  // A Carla pega da fila; o Davi vê que está com ela e pode puxar (fica nota).
  await t.expect('agent','conversations/q/assign',{});
  const row=(await t.expect('other','wa/list')).items.find(x=>x.id==='q');
  assert.equal(row.assigned_uid,'agent');assert.equal(row.assigned_name,'Carla Teste');
  const seen=await t.expect('other','conversations/q');
  assert.equal(seen.reply.canReply,false);assert.equal(seen.reply.pull,true);
  await t.expect('other','conversations/q/assign',{});
  assert.ok((await t.expect('agent','conversations/q')).notes.some(n=>/Davi Teste puxou a conversa \(estava com Carla Teste\)/.test(n.body)));
  // Ligar a conversa a um cliente volta a restringir.
  t.sql.prepare("UPDATE wa_contacts SET client_id='b' WHERE id='ct-q'").run();
  await t.expect('agent','conversations/q',undefined,404);
  assert.deepEqual((await t.expect('agent','wa/list')).items.map(x=>x.id),['a']);
  assert.equal((await t.expect('agent','sac/overview')).totals.reduce((n,x)=>n+x.n,0),1);
 }finally{t.restore();}
});

test('Novo contato pelo "+": cadastra, abre a conversa vazia, não duplica e junta com o número do WhatsApp sem o 9',async()=>{
 const num='100000000000001',t=setup({META_PHONE_NUMBER_ID:num});
 try{
  for(const uid of ['admin','sup','agent','other'])await t.expect(uid,'me');
  await t.expect('agent','wa/contato',{name:'',phone:'34 99999-0001'},400);
  await t.expect('agent','wa/contato',{name:'Contato *Fictício*',phone:'34 99999-0001'},400);
  await t.expect('agent','wa/contato',{name:'Contato Fictício C',phone:'12345'},400);
  await t.expect('agent','wa/contato',{name:'Contato Fictício C',phone:'00 99999-0001'},400);
  const r=await t.expect('agent','wa/contato',{name:'Contato Fictício C',phone:'(34) 99999-0001'});
  assert.equal(r.existing,false);
  const row=t.sql.prepare('SELECT ct.phone,ct.name,c.phone_number_id,c.last_inbound,c.status FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=?').get(r.conversationId);
  assert.equal(row.phone,'5534999990001');assert.equal(row.name,'Contato Fictício C');assert.equal(row.phone_number_id,num);assert.equal(row.last_inbound,null);assert.equal(row.status,'open');
  assert.ok(t.sql.prepare("SELECT 1 FROM wa_audit WHERE action='contact_create'").get());
  // sem cliente: aparece para a equipe toda; responder espera o contato escrever
  assert.ok((await t.expect('other','wa/list')).items.some(x=>x.id===r.conversationId));
  assert.equal((await t.expect('agent','conversations/'+r.conversationId)).reply.canReply,false);
  // de novo, com ou sem o 9: abre a mesma conversa e não troca o nome
  const again=await t.expect('sup','wa/contato',{name:'Outro Nome',phone:'5534 9999-0001'});
  assert.equal(again.conversationId,r.conversationId);assert.equal(again.existing,true);
  assert.equal(t.sql.prepare('SELECT count(*) AS n FROM wa_contacts').get().n,3);
  assert.equal(t.sql.prepare("SELECT name FROM wa_contacts WHERE phone='5534999990001'").get().name,'Contato Fictício C');
  // contato ligado a cliente que a pessoa não acessa: não abre
  t.sql.prepare("UPDATE wa_contacts SET client_id='b' WHERE phone='5534999990001'").run();
  await t.expect('agent','wa/contato',{name:'Contato Fictício C',phone:'34 99999-0001'},409);
  t.sql.prepare("UPDATE wa_contacts SET client_id=NULL WHERE phone='5534999990001'").run();
  // o WhatsApp manda o número sem o 9: a mensagem cai na conversa cadastrada, com o nome dado pela equipe
  const {persistInbound}=await import('../../workers/whatsapp/worker.js');
  await persistInbound(t.env.DB,{id:'wamid.c1',phone:'553499990001',name:'Perfil do WhatsApp',kind:'text',body:'Olá, mensagem fictícia',mediaId:null,at:Date.now()},num);
  const after=t.sql.prepare("SELECT c.id,ct.name FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE ct.phone='553499990001'").get();
  assert.equal(after.id,r.conversationId);assert.equal(after.name,'Contato Fictício C');
  assert.equal(t.sql.prepare('SELECT count(*) AS n FROM wa_conversations').get().n,3);
  // contato que já conversou não muda de número por causa do 9
  await persistInbound(t.env.DB,{id:'wamid.c2',phone:'5534999990001',name:'Perfil do WhatsApp',kind:'text',body:'Outra fictícia',mediaId:null,at:Date.now()},num);
  assert.equal(t.sql.prepare("SELECT count(*) AS n FROM wa_contacts WHERE phone IN ('553499990001','5534999990001')").get().n,2);
 }finally{t.restore();}
 const t2=setup({META_PHONE_NUMBER_ID:''});
 try{await t2.expect('agent','me');await t2.expect('agent','wa/contato',{name:'Contato Fictício D',phone:'34 99999-0002'},503);}finally{t2.restore();}
});
