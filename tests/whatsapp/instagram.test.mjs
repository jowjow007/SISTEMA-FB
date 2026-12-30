import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac,generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';

// Direct do Instagram (29/12/2026). Contas, chaves e mensagens fictícias; nenhuma chamada de verdade à Meta.
let keySeq=0;const CONTA='17000000000000001',PESSOA='900000000000001';
function setup(extra={}){
 const kid='ig-fixture-'+(++keySeq),sql=new DatabaseSync(':memory:');
 for(const f of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+f,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...a){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...a).changes)}};},first(){return sql.prepare(q).get(...a)||null;},all(){return {results:sql.prepare(q).all(...a)};}};}}},async batch(l){sql.exec('BEGIN');try{const r=l.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role] of [['admin','admin'],['agent','agent'],['outro','agent']])sql.prepare('INSERT INTO wa_access VALUES (?,?,1)').run(uid,role);
 const project='fb-synthetic-test',origin='https://portal-test.example',fila=[],st={posts:[],perfil:0,resposta:()=>Response.json({recipient_id:PESSOA,message_id:'mid.saida'+st.posts.length})};
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,META_APP_SECRET:'segredo-ficticio',META_VERIFY_TOKEN:'verificacao-whatsapp',INSTAGRAM_VERIFY_TOKEN:'verificacao-instagram',META_PHONE_NUMBER_ID:'123456',META_API_VERSION:'v27.0',META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'x',OPEN_INBOX:'true',AI_DRAFT_ENABLED:'false',
  INSTAGRAM_ACCOUNT_ID:CONTA,INSTAGRAM_ACCESS_TOKEN:'chave-ficticia-instagram',INBOUND_QUEUE:{async send(b){fila.push(b);}},...extra};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048}),enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=uid=>{const n=Math.floor(Date.now()/1000),d=enc({alg:'RS256',kid})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600});return d+'.'+sign('RSA-SHA256',Buffer.from(d),privateKey).toString('base64url');};
 const old=globalThis.fetch;
 globalThis.fetch=async(url,op={})=>{url=String(url);
  if(url.endsWith('/securetoken@system.gserviceaccount.com'))return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(url.startsWith('https://firestore.googleapis.com/')){const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:'Ana Teste'},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});}
  if(url===`https://graph.facebook.com/v27.0/${PESSOA}?fields=name,username`){st.perfil++;assert.equal(op.headers.Authorization,'Bearer chave-ficticia-instagram');return st.semPerfil?new Response('{}',{status:400}):Response.json({name:'Maria Fictícia',username:'maria.ficticia'});}
  if(url===`https://graph.facebook.com/v27.0/${CONTA}?fields=username`)return st.recusa?Response.json({error:{code:190}},{status:400}):Response.json({id:CONTA,username:'escritorio.ficticio'});
  if(url===`https://graph.facebook.com/v27.0/${CONTA}/subscribed_apps`)return st.recusa?Response.json({error:{code:190}},{status:400}):Response.json({data:[{subscribed_fields:['messages']}]});
  if(url===`https://graph.facebook.com/v27.0/${CONTA}/conversations?platform=instagram&fields=id,updated_time&limit=5`)return st.recusa?Response.json({error:{code:10,error_subcode:2534,message:'Sem acesso à conta '+PESSOA}},{status:400}):Response.json({data:st.conversas||[]});
  if(url===`https://graph.facebook.com/v27.0/${CONTA}/messages`){st.posts.push({auth:op.headers.Authorization,body:JSON.parse(op.body)});return st.resposta();}
  throw Error('Chamada externa proibida: '+url);};
 const hook=async(payload,assinado=true)=>{const raw=JSON.stringify(payload),r=await worker.fetch(new Request('https://w.example/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':'sha256='+createHmac('sha256',assinado?'segredo-ficticio':'errado').update(raw).digest('hex')}}),env);
  for(const b of fila.splice(0))await worker.queue({messages:[{body:b,ack(){},retry(){throw Error('falhou na fila');}}]},env);return {status:r.status,texto:await r.text()};};
 const api=async(uid,path,body,status=200)=>{const r=await worker.fetch(new Request('https://w.example/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)}),env),d=await r.json();assert.equal(r.status,status,path+' '+JSON.stringify(d));return d;};
 const msgs=()=>sql.prepare('SELECT * FROM wa_messages ORDER BY created_at,id').all();
 return {sql,env,st,hook,api,msgs,fim(){globalThis.fetch=old;sql.close();}};
}
const item=(mid,message={},x={})=>({sender:{id:PESSOA},recipient:{id:CONTA},timestamp:Date.now()-1000,message:{mid,...message},...x});
const aviso=(...itens)=>({object:'instagram',entry:[{id:CONTA,time:Date.now(),messaging:itens}]});
const conv=t=>t.sql.prepare("SELECT * FROM wa_conversations WHERE phone_number_id='instagram'").get();

test('Instagram: a Meta confirma o endereço com qualquer uma das duas senhas de verificação',async()=>{
 const t=setup();try{
  const v=async(k,env=t.env)=>(await worker.fetch(new Request('https://w.example/webhook/meta?hub.mode=subscribe&hub.challenge=77'+(k===null?'':'&hub.verify_token='+k)),env)).status;
  assert.equal(await v('verificacao-instagram'),200);assert.equal(await v('verificacao-whatsapp'),200);assert.equal(await v('errada'),403);
  assert.equal(await v(null,{...t.env,INSTAGRAM_VERIFY_TOKEN:undefined}),403);assert.equal(await v('',{...t.env,INSTAGRAM_VERIFY_TOKEN:''}),403);
 }finally{t.fim();}
});
test('Instagram: Direct entra uma vez só, com nome, nos dois formatos de aviso',async()=>{
 const t=setup();try{
  assert.equal((await t.hook(aviso(item('m1',{text:'Olá'})),false)).status,403);assert.equal(t.msgs().length,0);
  const a=aviso(item('m1',{text:'Olá'}));assert.equal((await t.hook(a)).status,200);await t.hook(a);await t.hook({...a,x:1});
  await t.hook({object:'instagram',entry:[{id:CONTA,changes:[{field:'messages',value:item('m2',{text:'Outro formato'})}]}]});
  assert.deepEqual(t.msgs().map(m=>m.body),['Olá','Outro formato']);assert.equal(t.st.perfil,1);
  const ct=t.sql.prepare('SELECT * FROM wa_contacts').all();assert.equal(ct.length,1);assert.equal(ct[0].name,'Maria Fictícia (@maria.ficticia)');assert.equal(ct[0].phone,'ig:'+PESSOA);
  const d=await t.api('agent','conversations/'+conv(t).id);assert.equal(d.conversation.instagram,true);assert.equal(d.conversation.phone,'Instagram');assert.equal(d.reply.canReply,true);
 }finally{t.fim();}
});
test('Instagram: ignora outra conta, eco do escritório e aviso sem mensagem; desligado não guarda nada',async()=>{
 const t=setup();try{
  await t.hook({object:'instagram',entry:[{id:'17999999999999999',messaging:[item('x1',{text:'a'})]}]});
  await t.hook(aviso(item('x2',{text:'b',is_echo:true}),{sender:{id:PESSOA},recipient:{id:CONTA},read:{mid:'z'}},item('x3',{text:'c'},{recipient:{id:'5555555'}}),item('x4',{text:'d'},{sender:{id:CONTA}}),null));
  assert.equal(t.msgs().length,0);assert.equal(t.sql.prepare('SELECT count(*) AS n FROM wa_events').get().n,0);
 }finally{t.fim();}
 const o=setup({INSTAGRAM_ACCOUNT_ID:''});try{await o.hook(aviso(item('m1',{text:'Olá'})));assert.equal(o.msgs().length,0);}finally{o.fim();}
});
test('Instagram: anexo vira aviso, sem guardar o link; sem perfil usa nome provisório; apagada some',async()=>{
 const t=setup();try{
  t.st.semPerfil=true;
  await t.hook(aviso(item('m1',{text:'Veja',attachments:[{type:'image',payload:{url:'https://cdn.example/segredo'}}],reply_to:{story:{id:'1',url:'https://cdn.example/s'}}})));
  assert.equal(t.msgs()[0].body,'[Resposta a um story]\nVeja\n[Enviou uma foto pelo Instagram. Veja no aplicativo.]');
  assert.ok(!t.sql.prepare('SELECT payload FROM wa_events').get().payload.includes('cdn.example'));assert.equal(t.sql.prepare('SELECT name FROM wa_contacts').get().name,'Instagram 0001');
  await t.hook(aviso(item('m1',{is_deleted:true})));assert.equal(t.msgs().length,1);assert.equal(t.msgs()[0].body,'[Mensagem apagada pela pessoa no Instagram]');
 }finally{t.fim();}
});
test('Instagram: a equipe responde uma vez, sem asteriscos, e não duplica',async()=>{
 const t=setup();try{
  await t.hook(aviso(item('m1',{text:'Olá'})));const id=conv(t).id;
  const b={body:'Bom dia!',requestId:'pedido-0001'},r=await t.api('agent',`conversations/${id}/messages`,b);assert.equal(r.state,'instagram');
  await t.api('agent',`conversations/${id}/messages`,b,409);assert.equal(t.st.posts.length,1);
  assert.equal(t.st.posts[0].auth,'Bearer chave-ficticia-instagram');assert.deepEqual(t.st.posts[0].body.recipient,{id:PESSOA});assert.match(t.st.posts[0].body.message.text,/Bom dia!$/);assert.ok(!t.st.posts[0].body.message.text.includes('*'));
  const m=t.msgs().find(x=>x.direction==='out');assert.equal(m.status,'sent');assert.equal(conv(t).assigned_uid,'agent');
  await t.api('outro',`conversations/${id}/messages`,{body:'x',requestId:'pedido-0002'},403);assert.equal(t.st.posts.length,1);
  await t.api('agent',`conversations/${id}/messages`,{body:'ç'.repeat(501),requestId:'pedido-0003'},400);assert.equal(t.st.posts.length,1);
 }finally{t.fim();}
});
test('Instagram: recusa e falta de resposta da Meta aparecem com o motivo',async()=>{
 const t=setup();try{
  await t.hook(aviso(item('m1',{text:'Olá'})));const id=conv(t).id;
  t.st.resposta=()=>Response.json({error:{code:10}},{status:400});let r=await t.api('agent',`conversations/${id}/messages`,{body:'a',requestId:'pedido-0001'},422);assert.match(r.error,/liberação da Meta/);
  t.st.resposta=()=>{throw Error('caiu');};r=await t.api('agent',`conversations/${id}/messages`,{body:'b',requestId:'pedido-0002'},503);assert.match(r.error,/incerto/);
  assert.deepEqual(t.msgs().filter(m=>m.direction==='out').map(m=>m.status).sort(),['failed','uncertain']);
 }finally{t.fim();}
});
test('Instagram: depois de 24 h ou sem chave não envia, e explica',async()=>{
 const t=setup();try{
  await t.hook(aviso(item('m1',{text:'Olá'})));const id=conv(t).id;t.sql.prepare('UPDATE wa_conversations SET last_inbound=?').run(Date.now()-25*3600000);
  assert.match((await t.api('agent','conversations/'+id)).reply.reason,/24 h/);assert.match((await t.api('agent',`conversations/${id}/messages`,{body:'a',requestId:'pedido-0001'},409)).error,/24 h/);assert.equal(t.st.posts.length,0);
 }finally{t.fim();}
 const s=setup({INSTAGRAM_ACCESS_TOKEN:undefined});try{await s.hook(aviso(item('m1',{text:'Olá'})));assert.equal(s.msgs().length,1);assert.match((await s.api('agent','conversations/'+conv(s).id)).reply.reason,/ainda não está ligado/);}finally{s.fim();}
});
test('Instagram: o diagnóstico conta cada aviso pelo que aconteceu, sem guardar nada da pessoa',async()=>{
 const t=setup();try{
  let d=await t.api('admin','ig-check');const visto=()=>d.avisos.find(a=>/^Conversas que a Meta mostra/.test(a.tipo)),recebidos=()=>d.avisos.filter(a=>a!==visto());assert.deepEqual(recebidos(),[]);assert.equal(visto().total,0);assert.match(visto().formato,/nenhuma conversa/);
  t.st.conversas=[{id:'conversa-secreta',updated_time:'2026-12-29T20:00:00+0000'},{id:'c2',updated_time:'2026-12-29T21:00:00+0000'}];assert.equal(d.conta,'confirmada');assert.equal(d.assinatura,'confirmada');assert.equal(d.mensagens,0);
  await t.hook(aviso(item('m1',{text:'segredo da pessoa'})));await t.hook(aviso(item('m2',{text:'outro'})));
  await t.hook(aviso(item('m3',{text:'x'})),false);await t.hook(aviso(item('m3',{text:'x'})),false);
  await t.hook({object:'instagram',entry:[{id:'17999999999999999',messaging:[item('x1',{text:'a'})]}]});
  await t.hook(aviso(item('x2',{text:'b',is_echo:true})));await t.hook(aviso({sender:{id:PESSOA},recipient:{id:CONTA},read:{mid:'z'}}));
  await t.hook(aviso(item('x3',{text:'c'},{recipient:{id:'5555555'}})));await t.hook({object:'page',entry:[]});
  d=await t.api('admin','ig-check');assert.deepEqual(Object.fromEntries(recebidos().map(a=>[a.tipo,a.total])),{aceito:2,assinatura_invalida:1,outra_conta:1,eco:1,sem_mensagem:1,formato_diferente:1});
  assert.equal(visto().total,2);assert.equal(visto().ultimo,Date.parse('2026-12-29T21:00:00Z'));
  assert.equal(d.mensagens,2);assert.match(d.avisos.find(a=>a.tipo==='aceito').formato,/messaging > sender,recipient,timestamp,message > mid,text/);
  const s=JSON.stringify(d);for(const x of ['segredo','Maria','conversa-secreta',PESSOA,'chave-ficticia'])assert.ok(!s.includes(x));
  await t.api('agent','ig-check',undefined,403);
  t.st.recusa=true;d=await t.api('admin','ig-check');assert.equal(d.conta,'recusada');assert.equal(d.codigo,190);assert.equal(d.assinatura,'sem_consulta');assert.equal(visto().total,0);assert.match(visto().formato,/código 10\/2534: Sem acesso à conta #$/);
 }finally{t.fim();}
});
