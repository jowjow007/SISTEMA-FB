import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import worker,{persistInbound} from '../../workers/whatsapp/worker.js';
import {allowedTest,recordStatus,sendApproved} from '../../workers/whatsapp/send.js';
import {retrieve,generateDraft,aiEnabled} from '../../workers/whatsapp/knowledge.js';
const phone='5500000000001', number='123456', uid='agent', rev='reviewer';
const env={STAGE:'homologacao',META_SEND_ENABLED:'true',META_API_VERSION:'v25.0',META_PHONE_NUMBER_ID:number,META_ACCESS_TOKEN:'fake',TEST_RECIPIENTS:phone,AI_DRAFT_ENABLED:'true'};
function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0001.sql','0002_homologacao.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+f,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){const r=sql.prepare(q).run(...args);return {meta:{changes:Number(r.changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const now=Date.now();sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('contact',phone,'Fictício','client-a');
 sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,assigned_uid,last_inbound,updated_at) VALUES (?,?,?,?,?,?)").run('conv','contact',number,uid,now,now);
 sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES ('in1','conv','wamid.fixture','in','text','Quero documentos da assembleia',?)").run(now);
 sql.prepare("INSERT INTO wa_suggestions(id,conversation_id,body,state,created_by,approved_by,context_id,created_at) VALUES ('s1','conv','Resposta fictícia','approved',?,?, 'in1',?)").run(uid,rev,now);
 const c={...sql.prepare('SELECT c.*,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON c.contact_id=ct.id').get()};
 return {db,sql,c,u:{uid,role:'agent'}};
}
test('Envio desativado por padrão e limitado ao ambiente, ID e destinatário',()=>{
 const {c}=fixture();assert.equal(allowedTest(env,c),true);
 for(const change of [{META_SEND_ENABLED:'false'},{STAGE:'production'},{TEST_RECIPIENTS:''},{META_PHONE_NUMBER_ID:'999'},{META_ACCESS_TOKEN:''}])assert.equal(allowedTest({...env,...change},c),false);
});
test('Envio aprovado é reservado uma única vez e reconcilia webhook precoce',async()=>{
 const {db,sql,c,u}=fixture();let calls=0;
 const fetcher=async(url,options)=>{calls++;assert.equal(JSON.parse(options.body).to,phone);await recordStatus(db,{id:'wamid.fake',status:'failed',timestamp:String(Date.now()/1000),errors:[{code:130497}]});return Response.json({messages:[{id:'wamid.fake'}]});};
 const r=await sendApproved(db,env,u,c,'s1',fetcher);assert.equal(r.ok,true);assert.equal(sql.prepare("SELECT status,error_code FROM wa_messages WHERE id='approved-s1'").get().error_code,130497);
 assert.equal(sql.prepare("SELECT status FROM wa_messages WHERE id='approved-s1'").get().status,'failed');
 assert.equal((await sendApproved(db,env,u,c,'s1',fetcher)).status,409);assert.equal(calls,1);
 await recordStatus(db,{id:'wamid.fake',status:'sent',timestamp:'1900000000'});assert.equal(sql.prepare("SELECT status FROM wa_delivery_status").get().status,'failed');
});
test('Falha de rede não dispara novo envio; rejeição Meta preserva código',async()=>{
 const a=fixture();let calls=0;const f=async()=>{calls++;throw Error('timeout');};
 assert.equal((await sendApproved(a.db,env,a.u,a.c,'s1',f)).state,'uncertain');
 await sendApproved(a.db,env,a.u,a.c,'s1',f);assert.equal(calls,1);
 const b=fixture();const r=await sendApproved(b.db,env,b.u,b.c,'s1',async()=>Response.json({error:{code:130497}},{status:400}));
 assert.equal(r.code,130497);assert.equal(b.sql.prepare("SELECT error_code FROM wa_messages WHERE id='approved-s1'").get().error_code,130497);
});
test('Bloqueia aprovação própria, envio fora da janela, contato e responsável incorretos',async()=>{
 const a=fixture();const f=async()=>{throw Error('não deveria chamar');};
 assert.equal((await sendApproved(a.db,env,{uid:'other',role:'agent'},a.c,'s1',f)).status,403);
 assert.equal((await sendApproved(a.db,env,a.u,{...a.c,last_inbound:0},'s1',f)).status,409);
 a.sql.prepare("UPDATE wa_suggestions SET approved_by=created_by WHERE id='s1'").run();
 assert.equal((await sendApproved(a.db,env,a.u,a.c,'s1',f)).status,409);
});
test('Nova entrada torna aprovação antiga obsoleta inclusive se o timestamp for anterior',async()=>{
 const a=fixture();await persistInbound(a.db,{id:'late',phone,name:'Fictício',kind:'text',body:'Nova',mediaId:null,at:1},number);
 assert.equal(a.sql.prepare("SELECT state FROM wa_suggestions").get().state,'stale');
 assert.equal((await sendApproved(a.db,env,a.u,a.c,'s1',()=>{throw Error('não');})).status,409);
});
test('RAG filtra cliente e estado antes da geração, nunca envia para Meta',async()=>{
 const a=fixture();const add=a.sql.prepare('INSERT INTO wa_knowledge VALUES (?,?,?,?,?,?)');
 add.run('a','client-a','client','documentos assembleia','ref-a','validated');
 add.run('b','client-b','client','documentos assembleia SEGREDO','ref-b','validated');
 add.run('c','client-a','client','documentos assembleia pendente','ref-c','pending');
 add.run('i',null,'institutional','documentos gerais','ref-i','validated');
 assert.deepEqual((await retrieve(a.db,null,'documentos')).map(r=>r.id),['i']);
 assert.deepEqual((await retrieve(a.db,'client-a','documentos assembleia')).map(r=>r.id),['a','i']);
 assert.equal(aiEnabled({...env,AI_DRAFT_ENABLED:'false'},a.c),false);
 const r=await generateDraft(a.db,env,a.c);
 assert.ok(r.body.includes('Recebemos sua mensagem'));assert.ok(!r.body.includes('SEGREDO'));assert.deepEqual(r.sourceIds,['a','i']);assert.equal(r.inboundCount,1);
});
test('Webhook rejeita assinatura falsa, filtra contatos e processa fila somente do número de teste',async()=>{
 const a=fixture(),events=[],e={...env,DB:a.db,META_APP_SECRET:'test-secret',META_VERIFY_TOKEN:'verify',INBOUND_QUEUE:{send:x=>events.push(x)}};
 const payload={object:'whatsapp_business_account',entry:[{id:'fake',changes:[{field:'messages',value:{metadata:{phone_number_id:number},contacts:[],messages:[{id:'new',from:phone,type:'text',text:{body:'teste'},timestamp:String(Math.floor(Date.now()/1000))},{id:'other',from:'5500000000002',type:'text',text:{body:'NAO ARMAZENAR'}}]}}]}]};
 const raw=JSON.stringify(payload),signature='sha256='+createHmac('sha256','test-secret').update(raw).digest('hex');
 const req=s=>new Request('https://example.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':s}});
 assert.equal((await worker.fetch(req('bad'),e)).status,403);
 assert.equal((await worker.fetch(req(signature),e)).status,200);assert.equal(events.length,1);
 assert.ok(!a.sql.prepare('SELECT payload FROM wa_events').get().payload.includes('NAO ARMAZENAR'));
 let ack=false;await worker.queue({messages:[{body:events[0],ack(){ack=true},retry(){throw Error('retry');}}]},e);assert.equal(ack,true);
 assert.equal(a.sql.prepare("SELECT count(*) AS n FROM wa_messages WHERE provider_id='new'").get().n,1);
});

test('Webhook minimiza campos, tolera formatos inválidos e revalida lista na fila',async()=>{
 const a=fixture(),events=[],e={...env,DB:a.db,META_APP_SECRET:'test-secret',INBOUND_QUEUE:{send:x=>events.push(x)}};
 const payload={object:'whatsapp_business_account',entry:[null,{changes:[null,{field:'messages',value:{metadata:{phone_number_id:number,display_phone_number:'PRIVATE'},contacts:[null,{wa_id:phone,profile:{name:'Fictício',private:'PRIVATE'}}],messages:[null,{id:'media',from:phone,type:'document',timestamp:'1900000000',document:{id:'media-ref',caption:'Fictício',filename:'PRIVATE',sha256:'PRIVATE'},context:{from:'PRIVATE'}},{id:'location',from:phone,type:'location',location:{latitude:123,longitude:456,name:'PRIVATE'}}],statuses:[null,{id:'status1',recipient_id:phone,status:'failed',timestamp:'1900000000',errors:[{code:141006,title:'PRIVATE'}]}]}}]}]};
 const raw=JSON.stringify(payload),signature='sha256='+createHmac('sha256','test-secret').update(raw).digest('hex');
 const req=()=>new Request('https://example.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':signature}});
 assert.equal((await worker.fetch(req(),e)).status,200);
 const stored=a.sql.prepare('SELECT payload FROM wa_events').get().payload;
 assert.ok(!stored.includes('PRIVATE'));assert.ok(!stored.includes('latitude'));assert.ok(stored.includes('media-ref'));
 let ack=0;await worker.queue({messages:[{body:events[0],ack(){ack++;},retry(){throw Error('retry');}}]},{...e,TEST_RECIPIENTS:'5500000000002'});
 assert.equal(ack,1);
 assert.equal(a.sql.prepare("SELECT count(*) n FROM wa_messages WHERE provider_id IN ('media','location')").get().n,0);
 assert.equal(a.sql.prepare("SELECT count(*) n FROM wa_delivery_status").get().n,0);
});

test('Repetição de ID de mensagem não cria contato, não reabre e não invalida aprovação',async()=>{
 const a=fixture(),m={id:'wamid.fixture',phone:'5500000000002',name:'Fictício',kind:'text',body:'Duplicada',mediaId:null,at:Date.now()};
 a.sql.prepare("UPDATE wa_conversations SET status='resolved'").run();
 await persistInbound(a.db,m,number);
 await persistInbound(a.db,{...m,phone},number);
 assert.equal(a.sql.prepare('SELECT count(*) n FROM wa_contacts').get().n,1);
 assert.equal(a.sql.prepare('SELECT count(*) n FROM wa_conversations').get().n,1);
 assert.equal(a.sql.prepare("SELECT status FROM wa_conversations").get().status,'resolved');
 assert.equal(a.sql.prepare("SELECT state FROM wa_suggestions").get().state,'approved');
});

test('Fila repete falha de armazenamento sem duplicar mensagem e confirma somente após persistência',async()=>{
 const a=fixture(),events=[],e={...env,DB:a.db,META_APP_SECRET:'test-secret',INBOUND_QUEUE:{send:x=>events.push(x)}};
 const payload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:number},messages:[{id:'retry-event',from:phone,type:'text',text:{body:'Fictício'}}]}}]}]};
 const raw=JSON.stringify(payload),signature='sha256='+createHmac('sha256','test-secret').update(raw).digest('hex');
 assert.equal((await worker.fetch(new Request('https://example.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':signature}}),e)).status,200);
 let ack=0,retry=0;const message={body:events[0],ack(){ack++;},retry(){retry++;}};
 await worker.queue({messages:[message]},{...e,DB:{...a.db,batch(){throw Error('simulated storage outage');}}});
 assert.equal(retry,1);assert.equal(ack,0);assert.equal(a.sql.prepare('SELECT processed_at FROM wa_events').get().processed_at,null);
 await worker.queue({messages:[message]},e);await worker.queue({messages:[message]},e);
 assert.equal(ack,2);assert.equal(a.sql.prepare("SELECT count(*) n FROM wa_messages WHERE provider_id='retry-event'").get().n,1);
});

test('Envio aprovado em conversa finalizada não chama provedor',async()=>{
 const a=fixture();let calls=0;const sender=async()=>{calls++;throw Error('not allowed');};
 a.sql.prepare("UPDATE wa_conversations SET status='resolved'").run();
 assert.equal((await sendApproved(a.db,env,a.u,{...a.c,status:'resolved'},'s1',sender)).status,409);
 assert.equal((await sendApproved(a.db,env,a.u,a.c,'s1',sender)).status,409);
 assert.equal(calls,0);
});

test('Não envia resposta quando a última entrada não tem identificador Meta',async()=>{
 const a=fixture();a.sql.prepare("UPDATE wa_messages SET provider_id='synthetic-fixture' WHERE id='in1'").run();
 const res=await sendApproved(a.db,env,a.u,a.c,'s1',()=>{throw Error('envio proibido');});
 assert.equal(res.status,409);assert.match(res.error,/Recebimento real/);assert.equal(a.sql.prepare('SELECT count(*) n FROM wa_outbox').get().n,0);
});
