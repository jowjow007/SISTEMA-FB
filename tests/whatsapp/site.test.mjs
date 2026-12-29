import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {LIMITS} from '../../workers/whatsapp/site.js';

// Chat do site (29/12/2026). Dados 100% fictícios; nenhuma chamada à Meta.
let keySeq=0;
const SITE_ORIGIN='http://127.0.0.1:8080';
function setup(){
 const kid='site-fixture-'+(++keySeq),number='test-number';
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role] of [['admin','admin'],['agent','agent']])sql.prepare('INSERT INTO wa_access VALUES (?,?,1)').run(uid,role);
 const project='fb-synthetic-test',origin='https://portal-test.example';
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'token-ficticio',AI_DRAFT_ENABLED:'false',META_PHONE_NUMBER_ID:number,TEST_RECIPIENTS:'',
  SITE_ORIGINS:'https://www.site-ficticio.example,'+SITE_ORIGIN};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=uid=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const names={admin:'Dra. Ana Teste',agent:'Carla Teste'};
 const oldFetch=globalThis.fetch;const state={unexpected:0,meta:0};
 globalThis.fetch=async(url)=>{
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(String(url).startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:names[uid]},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  if(String(url).startsWith('https://graph.facebook.com/')){state.meta++;return Response.json({messages:[{id:'wamid.x'}]});}
  state.unexpected++;throw Error('External call forbidden');
 };
 const team=async(uid,path,body,status=200,extra={})=>{const res=await worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body===undefined?{}:{'Content-Type':'application/json'}),...extra},body:body===undefined?undefined:(body instanceof Uint8Array?body:JSON.stringify(body))}),env);const data=await res.json();assert.equal(res.status,status,path+' '+JSON.stringify(data));return data;};
 const site=async(path,body,{status=200,ip='203.0.113.7',from=SITE_ORIGIN,method='POST'}={})=>{const res=await worker.fetch(new Request('https://worker.example/site/'+path,{method,headers:{Origin:from,'Content-Type':'application/json','CF-Connecting-IP':ip},body:method==='POST'?JSON.stringify(body):undefined}),env);const data=await res.json();assert.equal(res.status,status,path+' '+JSON.stringify(data));return {data,res};};
 return {sql,env,team,site,state,restore(){globalThis.fetch=oldFetch;sql.close();}};
}
const inicio={nome:'Maria Fictícia',whatsapp:'(34) 99999-0000',mensagens:['Condomínio'],consentimento:true,empresa:''};

test('Chat do site: só a origem do site entra, e sem login',async()=>{
 const t=setup();
 try{
  await t.site('iniciar',inicio,{status:403,from:'https://outro.example'});
  const {res}=await t.site('iniciar',null,{method:'OPTIONS'});
  assert.equal(res.headers.get('Access-Control-Allow-Origin'),SITE_ORIGIN);
  // o portal (outra origem) não usa as rotas do site, e o site não usa as rotas do FB SAC
  const r=await worker.fetch(new Request('https://worker.example/api/wa/list',{headers:{Origin:SITE_ORIGIN}}),t.env);
  assert.equal(r.status,403);
 }finally{t.restore();}
});

test('Chat do site: ficha confere nome, WhatsApp, consentimento e o campo escondido',async()=>{
 const t=setup();
 try{
  assert.match((await t.site('iniciar',{...inicio,consentimento:false},{status:400})).data.error,/consentimento/);
  assert.match((await t.site('iniciar',{...inicio,nome:'M'},{status:400})).data.error,/nome/);
  for(const w of ['3499990000x','(34) 1999-0000','999990000','(34) 99999-00001'])assert.match((await t.site('iniciar',{...inicio,whatsapp:w},{status:400})).data.error,/WhatsApp/);
  await t.site('iniciar',{...inicio,empresa:'robo'},{status:400});
  assert.equal(t.sql.prepare('SELECT count(*) AS n FROM wa_contacts').get().n,0);
 }finally{t.restore();}
});

test('Chat do site: conversa entra no FB SAC como canal Site e a equipe responde sem passar pela Meta',async()=>{
 const t=setup();
 try{
  const {data:{token,desde}}=await t.site('iniciar',inicio);
  assert.match(token,/^[A-Za-z0-9_-]{43}$/);assert.ok(desde>0);
  const ct=t.sql.prepare("SELECT * FROM wa_contacts WHERE phone='site:5534999990000'").get();
  assert.equal(ct.name,'Maria Fictícia');
  const c=t.sql.prepare("SELECT * FROM wa_conversations WHERE contact_id=?").get(ct.id);
  assert.equal(c.phone_number_id,'site');assert.equal(c.status,'open');
  assert.equal(t.sql.prepare("SELECT body FROM wa_messages WHERE conversation_id=? AND direction='in'").get(c.id).body,'Condomínio');
  const nota=t.sql.prepare('SELECT * FROM wa_notes WHERE conversation_id=?').get(c.id);
  assert.equal(nota.author_uid,'site');assert.match(nota.body,/chat do site/);assert.match(nota.body,/\(34\) 99999-0000 \(não confirmado\)/);assert.match(nota.body,/consentimento/);
  // o token não fica guardado, só o hash
  assert.equal(t.sql.prepare('SELECT count(*) AS n FROM wa_site_sessions WHERE token_hash=?').get(token).n,0);

  // a equipe toda vê (não é do simulador), com selo de site e número sem o prefixo
  for(const uid of ['admin','agent']){
   const it=(await t.team(uid,'wa/list')).items.find(x=>x.id===c.id);
   assert.ok(it,uid+' vê a conversa');assert.equal(it.site,true);assert.equal(it.simulated,false);assert.equal(it.phone,'5534999990000');
  }
  const d=await t.team('agent','conversations/'+c.id);
  assert.equal(d.conversation.site,true);assert.equal(d.conversation.phone,'5534999990000');
  assert.equal(d.reply.canReply,true);assert.equal(d.reply.site,true);
  assert.equal(d.people.site,'Chat do site');
  // está esperando resposta: aparece no Radar
  assert.ok((await t.team('admin','wa/esperando')).items.some(x=>x.id===c.id));

  const r=await t.team('agent','conversations/'+c.id+'/messages',{body:'Olá, Maria! Como podemos ajudar com o condomínio?',requestId:'req-site-0001'});
  assert.equal(r.state,'site');assert.equal(t.state.meta,0);
  const out=t.sql.prepare("SELECT * FROM wa_messages WHERE id='out-req-site-0001'").get();
  assert.equal(out.status,'site');assert.equal(out.body,'*Carla:*\nOlá, Maria! Como podemos ajudar com o condomínio?');
  assert.equal(t.sql.prepare('SELECT assigned_uid FROM wa_conversations WHERE id=?').get(c.id).assigned_uid,'agent');

  // o visitante recebe a resposta sem a assinatura no texto, com o nome à parte; passa a "Lida"
  const v=(await t.site('mensagens',{token,desde:0})).data;
  assert.deepEqual(v.mensagens.map(m=>[m.de,m.autor,m.texto]),[['voce',null,'Condomínio'],['escritorio','Carla','Olá, Maria! Como podemos ajudar com o condomínio?']]);
  assert.equal(v.encerrada,false);
  assert.equal(t.sql.prepare("SELECT status FROM wa_messages WHERE id='out-req-site-0001'").get().status,'read');
  // nota interna nunca vai para o visitante
  await t.team('agent','conversations/'+c.id+'/notes',{body:'Nota interna fictícia'});
  assert.ok(!(await t.site('mensagens',{token,desde:0})).data.mensagens.some(m=>/Nota interna/.test(m.texto)));

  // mensagem do visitante: entra uma vez só mesmo se o navegador repetir
  await t.site('mensagem',{token,texto:'Quero saber da assessoria.',id:'msg-000001'});
  await t.site('mensagem',{token,texto:'Quero saber da assessoria.',id:'msg-000001'});
  assert.equal(t.sql.prepare("SELECT count(*) AS n FROM wa_messages WHERE conversation_id=? AND body='Quero saber da assessoria.'").get(c.id).n,1);
  assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

test('Chat do site: correção e encaminhamento de texto vão para o balão; anexo é recusado',async()=>{
 const t=setup();
 try{
  await t.site('iniciar',inicio);
  const c=t.sql.prepare("SELECT id FROM wa_conversations WHERE phone_number_id='site'").get();
  await t.team('admin','conversations/'+c.id+'/messages',{body:'Texto com erro',requestId:'req-site-0002'});
  await t.team('admin','conversations/'+c.id+'/messages',{body:'Texto certo',requestId:'req-site-0003',corrige:'out-req-site-0002'});
  assert.equal(t.sql.prepare("SELECT status FROM wa_messages WHERE id='out-req-site-0003'").get().status,'site');
  assert.match(t.sql.prepare("SELECT body FROM wa_messages WHERE id='out-req-site-0003'").get().body,/Correção: Texto certo$/);
  // encaminhar a mensagem do visitante para a própria conversa não vale; de outra conversa para o site, sim
  t.sql.prepare("INSERT INTO wa_contacts VALUES ('ct-x','5500000000009','Outro Contato',NULL)").run();
  t.sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,last_inbound,updated_at) VALUES ('x','ct-x','test-number',?,?)").run(Date.now(),Date.now());
  t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES ('m-x','x','wamid.x1','in','text','Texto para encaminhar',?)").run(Date.now());
  await t.team('admin','conversations/x/mensagem/m-x/encaminhar',{para:c.id,requestId:'req-site-0004'});
  assert.equal(t.sql.prepare("SELECT status FROM wa_messages WHERE id='out-req-site-0004'").get().status,'site');
  assert.equal(t.state.meta,0);
  const res=await t.team('admin','conversations/'+c.id+'/anexo',new Uint8Array([37,80,68,70]),409,{'Content-Type':'application/pdf','X-Anexo':encodeURIComponent(JSON.stringify({requestId:'req-site-0005',name:'a.pdf'}))});
  assert.match(res.error,/só texto/);
 }finally{t.restore();}
});

test('Chat do site: outra pessoa com o mesmo número não lê a conversa anterior; token inválido não entra',async()=>{
 const t=setup();
 try{
  const a=(await t.site('iniciar',inicio)).data.token;
  await t.site('mensagem',{token:a,texto:'Assunto sigiloso fictício',id:'msg-000010'});
  await new Promise(r=>setTimeout(r,5));
  const b=(await t.site('iniciar',{...inicio,nome:'Outra Pessoa',mensagens:[]},{ip:'198.51.100.9'})).data.token;
  const vistas=(await t.site('mensagens',{token:b,desde:0})).data.mensagens;
  assert.ok(!vistas.some(m=>/sigiloso/.test(m.texto)));
  // mesma conversa no FB SAC, com nota dizendo que o contato já existia com outro nome
  assert.equal(t.sql.prepare("SELECT count(*) AS n FROM wa_conversations WHERE phone_number_id='site'").get().n,1);
  assert.ok(t.sql.prepare('SELECT body FROM wa_notes').all().some(n=>/Outra Pessoa \(o contato já existia como Maria Fictícia\)/.test(n.body)));
  await t.site('mensagens',{token:'x'.repeat(43),desde:0},{status:401});
  await t.site('mensagem',{token:'curto',texto:'oi',id:'msg-000011'},{status:401});
 }finally{t.restore();}
});

test('Chat do site: conversa encerrada aparece como encerrada e reabre com nova mensagem',async()=>{
 const t=setup();
 try{
  const token=(await t.site('iniciar',inicio)).data.token;
  const c=t.sql.prepare("SELECT id FROM wa_conversations WHERE phone_number_id='site'").get();
  await t.team('admin','conversations/'+c.id+'/status',{status:'resolved'});
  assert.equal((await t.site('mensagens',{token,desde:0})).data.encerrada,true);
  await t.site('mensagem',{token,texto:'Mais uma dúvida',id:'msg-000020'});
  assert.equal(t.sql.prepare('SELECT status FROM wa_conversations WHERE id=?').get(c.id).status,'open');
  assert.equal((await t.site('mensagens',{token,desde:0})).data.encerrada,false);
 }finally{t.restore();}
});

test('Chat do site: limites contra abuso',async()=>{
 const t=setup();
 try{
  for(let i=0;i<LIMITS.startsPerIpHour;i++)await t.site('iniciar',{...inicio,whatsapp:'3499999000'+i});
  assert.match((await t.site('iniciar',{...inicio,whatsapp:'34999990009'},{status:429})).data.error,/Muitas conversas/);
  const token=(await t.site('iniciar',{...inicio,mensagens:[]},{ip:'192.0.2.50'})).data.token;
  for(let i=0;i<LIMITS.msgsPer10Min;i++)await t.site('mensagem',{token,texto:'Mensagem '+i,id:'msg-limite-'+String(i).padStart(3,'0')},{ip:'192.0.2.50'});
  await t.site('mensagem',{token,texto:'Uma a mais',id:'msg-limite-999'},{status:429,ip:'192.0.2.50'});
  await t.site('mensagem',{token,texto:'x'.repeat(2001),id:'msg-grande-01'},{status:400,ip:'192.0.2.50'});
 }finally{t.restore();}
});
