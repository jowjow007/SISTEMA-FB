import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';

test('Fluxo autenticado de homologação: escopo, atribuição, envio direto sem revisão, transferência e bloqueio de envio',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role,active] of [['admin','admin',1],['agent','agent',1],['review','reviewer',1],['other','agent',1],['inactive','agent',0],['wrongadmin','admin',1]])sql.prepare('INSERT INTO wa_access VALUES (?,?,?)').run(uid,role,active);
 for(const [uid,client] of [['agent','a'],['review','a'],['other','b']])sql.prepare('INSERT INTO wa_client_access VALUES (?,?)').run(uid,client);
 const now=Date.now();
 for(const [id,phone,client] of [['a','5500000000001','a'],['b','5500000000002','b'],['unknown','5500000000003',null]]){
  sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct-'+id,phone,'Fictício '+id,client);
  sql.prepare('INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) VALUES (?,?,?,?,?)').run(id,'ct-'+id,'test-number',now,now);
  sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,created_at) VALUES (?,?,'in','text','Mensagem fictícia',?)").run('m-'+id,id,now);
 }
 const project='fb-synthetic-test',origin='https://portal-test.example';
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,META_SEND_ENABLED:'false',AI_DRAFT_ENABLED:'false',META_PHONE_NUMBER_ID:'test-number',TEST_RECIPIENTS:'5500000000001'};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=(uid,changes={})=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid:'fixture'})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600,...changes});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const oldFetch=globalThis.fetch;let unexpected=0;
 globalThis.fetch=async url=>{
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'fixture'}]});
  if(url.startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  unexpected++;throw Error('External call forbidden');
 };
 const call=async(uid,path,body,opts={})=>{const res=await worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:opts.origin??origin,Authorization:'Bearer '+(opts.token??jwt(uid)),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),env);return {status:res.status,data:await res.json()};};
 const expect=async(uid,path,body,status=200)=>{const r=await call(uid,path,body);assert.equal(r.status,status,JSON.stringify(r.data));return r.data;};
 try{
  assert.equal((await call('agent','me',undefined,{origin:'https://wrong.example'})).status,403);
  assert.equal((await call('agent','me',undefined,{token:jwt('agent',{exp:1})})).status,403);
  assert.equal((await call('agent','me',undefined,{token:jwt('agent',{iat:'100'})})).status,403);
  assert.equal((await call('agent','me',undefined,{token:jwt('agent',{sub:123})})).status,403);
  await expect('inactive','me',undefined,403);await expect('wrongadmin','me',undefined,403);
  // Fila para a equipe toda (modelo do Rito): conversa sem cliente aparece para todos;
  // conversa ligada a cliente continua só para quem tem acesso a ele.
  assert.deepEqual((await expect('agent','inbox')).items.map(c=>c.id).sort(),['a','unknown']);
  assert.deepEqual((await expect('other','inbox')).items.map(c=>c.id).sort(),['b','unknown']);
  assert.equal((await expect('admin','inbox')).items.length,3);
  await expect('other','conversations/a',undefined,404);
  await expect('other','conversations/a/notes',{body:'Fictício'},404);
  await expect('other','conversations/unknown');
  await expect('agent','conversations/nao-existe/assign',{},404);
  await expect('agent','conversations/a/messages',{body:'Fictício',requestId:'req-00000001'},403);
  for(const old of ['draft','approve','reject'])await expect('agent','conversations/a/'+old,{body:'Fictício',id:'x'},404);
  await expect('agent','conversations/a/assign',{});
  await expect('agent','conversations/a/assign',{},409);
  // Modelo do Rito: quem vê a conversa pode puxá-la de um colega; fica uma nota automática.
  await expect('review','conversations/a/assign',{});
  await expect('agent','conversations/a/transfer',{department:'condominial'},403);
  await expect('agent','conversations/a/assign',{});
  await expect('agent','conversations/a/notes',{body:'Nota fictícia'});
  const thread=await expect('agent','conversations/a');
  assert.equal(thread.canSend,false);assert.equal(thread.canGenerate,false);assert.equal(thread.notes.length,4);
  assert.equal(thread.reply.canReply,false);
  assert.ok(thread.notes.some(n=>/puxou a conversa \(estava com /.test(n.body)));
  assert.equal(thread.suggestions.length,0);
  // Envio direto continua barrado pelo modo de teste (META_SEND_ENABLED=false), para atendente e admin.
  await expect('agent','conversations/a/messages',{body:'Resposta fictícia',requestId:'req-00000002'},403);
  await expect('admin','conversations/a/messages',{body:'Outra resposta fictícia',requestId:'req-00000003'},403);
  await expect('agent','conversations/a/transfer',{department:'invalido'},400);
  await expect('agent','conversations/a/transfer',{department:'condominial'});
  const transferred=(await expect('review','conversations/a')).conversation;
  assert.equal(transferred.assigned_uid,null);assert.equal(transferred.department_id,'condominial');assert.equal(transferred.status,'waiting');
  await expect('other','conversations/a/assign',{},404);
  await expect('agent','conversations/a/assign',{});
  assert.equal((await expect('agent','conversations/a')).conversation.status,'open');
  await expect('agent','conversations/a/status',{status:'resolved'});
  assert.equal((await expect('agent','conversations/a')).conversation.status,'resolved');
  assert.notEqual((await call('agent','conversations/a/messages',{body:'Não permitido',requestId:'req-00000004'})).status,200);
  // Extended SAC: scoped indicators, search, tags, case profile, quick replies,
  // and triage preview. No external service or user-supplied real data.
  assert.equal((await expect('agent','sac/overview')).totals.reduce((n,x)=>n+x.n,0),2);
  assert.equal((await expect('admin','sac/overview')).totals.reduce((n,x)=>n+x.n,0),3);
  await expect('other','sac/conversations/a',undefined,404);
  await expect('other','sac/conversations/a/tag',{label:'Teste',remove:false},404);
  await expect('agent','sac/quick',{title:'Resposta teste',body:'Fictício'},403);
  const quick=await expect('admin','sac/quick',{title:'Resposta teste',body:'Fictício'});
  assert.ok((await expect('agent','sac/catalog')).quick.some(x=>x.id===quick.id));
  await expect('admin','sac/quick',{action:'delete',id:quick.id});
  assert.ok(!(await expect('agent','sac/catalog')).quick.some(x=>x.id===quick.id));
  await expect('agent','sac/conversations/a/profile',{priority:'urgente',summary:'Ficha fictícia',follow_up:'2026-12-30'});
  await expect('agent','sac/conversations/a/tag',{label:'Fictício',remove:false});
  await expect('agent','sac/conversations/a/tag',{label:'<script>',remove:false},400);
  const profile=await expect('agent','sac/conversations/a');
  assert.equal(profile.profile.priority,'urgente');assert.deepEqual(profile.tags,['Fictício']);
  assert.ok(profile.activity.some(x=>x.action==='profile'));
  assert.equal((await expect('agent','sac/search?q=Mensagem&tag=Fict%C3%ADcio')).items.length,1);
  assert.equal((await expect('other','sac/search?q=Mensagem&tag=Fict%C3%ADcio')).items.length,0);
  const preview=await expect('agent','sac/conversations/a/triage',{});
  assert.equal(preview.sending,false);assert.equal(preview.mode,'preview');
  await expect('agent','sac/conversations/a/tag',{label:'Fictício',remove:true});
  assert.equal((await expect('agent','sac/search?tag=Fict%C3%ADcio')).items.length,0);
  // Operations center: synthetic-only workflows and separate review.
  const op=await expect('admin','ops/catalog');
  assert.equal(op.integrations.sending,false);
  assert.equal(op.channels.length,1);
  const simulation=await expect('agent','ops/assistant',{scenario:'urgente'});
  assert.equal(simulation.mode,'synthetic');assert.equal(simulation.sending,false);assert.equal(simulation.priority,'urgente');
  await expect('agent','ops/assistant',{scenario:'urgente',message:'not allowed'},400);
  await expect('agent','ops/campaigns',undefined,403);
  await expect('agent','ops/templates',{title:'Fictício',body:'Fictício'},403);
  const template=await expect('admin','ops/templates',{title:'Modelo fictício',body:'Olá, contato fictício.'});
  assert.ok((await expect('review','ops/templates')).items.some(x=>x.id===template.id));
  await expect('admin','ops/campaigns',{title:'Fictício',body:'Fictício',segment:'real'},400);
  await expect('admin','ops/campaigns',{title:'Fictício',body:'Fictício',segment:'demo_empresa',recipients:['55123456789']},400);
  const campaign=await expect('admin','ops/campaigns',{title:'Campanha fictícia',body:'Mensagem fictícia',segment:'demo_empresa'});
  const previewCampaign=await expect('review','ops/campaigns/'+campaign.id+'/preview',{});
  assert.equal(previewCampaign.rows.length,3);assert.equal(previewCampaign.sending,false);
  assert.ok(previewCampaign.rows.every(x=>x.label.startsWith('DEMO-')));
  await expect('admin','ops/campaigns/'+campaign.id+'/review',{state:'approved'},409);
  await expect('review','ops/campaigns/'+campaign.id+'/review',{state:'approved'});
  assert.equal((await expect('admin','ops/campaigns')).items[0].state,'approved');
  await expect('review','ops/campaigns/'+campaign.id+'/review',{state:'rejected'},409);
  await expect('admin','ops/channels',{name:'551234567890',department:'recepcao'},400);
  await expect('admin','ops/channels',{name:'Canal fictício',department:'empresarial',phone:'5500000000000'},400);
  const channel=await expect('admin','ops/channels',{name:'Canal fictício',department:'empresarial'});
  assert.equal(channel.configured,false);
  assert.equal((await expect('agent','ops/catalog')).channels.length,2);
  sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,media_id,created_at) VALUES ('media-a','a','in','document','Documento fictício','fake-ref',?)").run(now);
  await expect('other','ops/conversations/a/media',undefined,404);
  await expect('agent','ops/conversations/a/media',{id:'m-a',state:'reference_reviewed'},404);
  const mdata=await expect('agent','ops/conversations/a/media');
  assert.equal(mdata.items.length,1);assert.equal(mdata.downloadEnabled,false);
  assert.equal(mdata.items[0].media_id,undefined);
  await expect('agent','ops/conversations/a/media',{id:'media-a',state:'reference_reviewed'});
  assert.equal((await expect('agent','ops/conversations/a/media')).items[0].state,'reference_reviewed');
  assert.equal(sql.prepare('SELECT count(*) n FROM wa_outbox').get().n,0);
  await expect('agent','meta-check',undefined,403);
  assert.equal((await expect('admin','meta-check')).configured,false);
  await expect('agent','google/config',undefined,403);
  assert.deepEqual(await expect('admin','google/config'),{clientId:'',folderId:null,calendarId:null});
  await expect('admin','google/config',{clientId:'1234-abc.apps.googleusercontent.com'});
  await expect('admin','google/config',{clientId:'1234-def.apps.googleusercontent.com'},409);
  await expect('admin','google/config',{token:'not-allowed'},400);
  await expect('admin','google/config',{calendarId:'primary'},400);
  await expect('admin','google/config',{folderId:'test-folder-12345'});
  await expect('admin','google/config',{folderId:'other-folder-12345'},409);
  await expect('admin','google/config',{calendarId:'test@group.calendar.google.com'});
  assert.equal((await expect('admin','google/config')).folderId,'test-folder-12345');
  await expect('agent','conversations/a/status',{status:'open'});
  await expect('agent','conversations/a/notes',{body:'Após reabertura'});
  sql.prepare("UPDATE wa_access SET active=0 WHERE uid='agent'").run();
  await expect('agent','inbox',undefined,403);
  await expect('agent','conversations/a',undefined,403);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM wa_messages WHERE direction='out'").get().n,0);
  assert.equal(unexpected,0);
 }finally{globalThis.fetch=oldFetch;sql.close();}
});
