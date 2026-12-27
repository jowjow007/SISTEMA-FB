import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import worker,{persistInbound} from '../../workers/whatsapp/worker.js';
import {allowedTest,recordStatus,sendDirect} from '../../workers/whatsapp/send.js';
import {retrieve,generateDraft,aiEnabled} from '../../workers/whatsapp/knowledge.js';
const phone='5500000000001', number='123456', uid='agent', rev='reviewer';
const msg=(requestId='req-00000001',body='Resposta fictícia')=>({body,requestId});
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
test('Envio direto (sem aprovação) é reservado uma única vez por pedido e reconcilia webhook precoce',async()=>{
 const {db,sql,c,u}=fixture();let calls=0;
 const fetcher=async(url,options)=>{calls++;const sent=JSON.parse(options.body);assert.equal(sent.to,phone);assert.equal(sent.text.body,'Resposta fictícia');await recordStatus(db,{id:'wamid.fake',status:'failed',timestamp:String(Date.now()/1000),errors:[{code:130497}]});return Response.json({messages:[{id:'wamid.fake'}]});};
 const r=await sendDirect(db,env,u,c,msg(),fetcher);assert.equal(r.ok,true);assert.equal(sql.prepare("SELECT status,error_code FROM wa_messages WHERE id='out-req-00000001'").get().error_code,130497);
 assert.equal(sql.prepare("SELECT status FROM wa_messages WHERE id='out-req-00000001'").get().status,'failed');
 assert.equal(sql.prepare("SELECT author_uid FROM wa_messages WHERE id='out-req-00000001'").get().author_uid,uid);
 assert.equal((await sendDirect(db,env,u,c,msg(),fetcher)).status,409);assert.equal(calls,1);
 await recordStatus(db,{id:'wamid.fake',status:'sent',timestamp:'1900000000'});assert.equal(sql.prepare("SELECT status FROM wa_delivery_status").get().status,'failed');
 assert.equal(sql.prepare("SELECT count(*) n FROM wa_suggestions WHERE state='approved'").get().n,1,'envio não depende nem altera sugestões');
});
test('Atendente responsável envia direto, sem segunda pessoa; admin envia sem assumir',async()=>{
 const a=fixture();a.sql.prepare('DELETE FROM wa_suggestions').run();let calls=0;const ok=async()=>{calls++;return Response.json({messages:[{id:'wamid.ok'+calls}]});};
 assert.equal((await sendDirect(a.db,env,a.u,a.c,msg('req-agent-001'),ok)).ok,true);
 assert.equal((await sendDirect(a.db,env,{uid:'boss',role:'admin'},a.c,msg('req-admin-001','Outra resposta'),ok)).ok,true);
 assert.equal(calls,2);assert.equal(a.sql.prepare("SELECT count(*) n FROM wa_outbox WHERE state='sent'").get().n,2);
});
test('Falha de rede não dispara novo envio; rejeição Meta preserva código',async()=>{
 const a=fixture();let calls=0;const f=async()=>{calls++;throw Error('timeout');};
 assert.equal((await sendDirect(a.db,env,a.u,a.c,msg(),f)).state,'uncertain');
 await sendDirect(a.db,env,a.u,a.c,msg(),f);assert.equal(calls,1);
 const b=fixture();const r=await sendDirect(b.db,env,b.u,b.c,msg(),async()=>Response.json({error:{code:130497}},{status:400}));
 assert.equal(r.code,130497);assert.equal(b.sql.prepare("SELECT error_code FROM wa_messages WHERE id='out-req-00000001'").get().error_code,130497);
});
test('Bloqueia texto vazio ou longo, pedido sem identificador, fora da janela e responsável incorreto',async()=>{
 const a=fixture();const f=async()=>{throw Error('não deveria chamar');};
 assert.equal((await sendDirect(a.db,env,{uid:'other',role:'agent'},a.c,msg(),f)).status,403);
 assert.equal((await sendDirect(a.db,env,a.u,{...a.c,last_inbound:0},msg(),f)).status,409);
 assert.equal((await sendDirect(a.db,env,a.u,a.c,msg('req-00000001','   '),f)).status,400);
 assert.equal((await sendDirect(a.db,env,a.u,a.c,msg('req-00000001','x'.repeat(4097)),f)).status,400);
 assert.equal((await sendDirect(a.db,env,a.u,a.c,{body:'Fictício'},f)).status,400);
 assert.equal((await sendDirect(a.db,env,a.u,a.c,msg('bad id!'),f)).status,400);
 for(const change of [{META_SEND_ENABLED:'false'},{TEST_RECIPIENTS:'5500000000009'}])assert.equal((await sendDirect(a.db,{...env,...change},a.u,a.c,msg(),f)).status,403);
 assert.equal(a.sql.prepare('SELECT count(*) n FROM wa_outbox').get().n,0);
});
test('Nova entrada marca sugestão antiga como obsoleta',async()=>{
 const a=fixture();await persistInbound(a.db,{id:'late',phone,name:'Fictício',kind:'text',body:'Nova',mediaId:null,at:1},number);
 assert.equal(a.sql.prepare("SELECT state FROM wa_suggestions").get().state,'stale');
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
 const payload={object:'whatsapp_business_account',entry:[null,{changes:[null,{field:'messages',value:{metadata:{phone_number_id:number,display_phone_number:'PRIVATE'},contacts:[null,{wa_id:phone,profile:{name:'Fictício',private:'PRIVATE'}}],messages:[null,{id:'media',from:phone,type:'document',timestamp:'1900000000',document:{id:'media-ref',caption:'Fictício',filename:'contrato.pdf',sha256:'PRIVATE'},context:{from:'PRIVATE'}},{id:'location',from:phone,type:'location',location:{latitude:123,longitude:456,name:'PRIVATE'}}],statuses:[null,{id:'status1',recipient_id:phone,status:'failed',timestamp:'1900000000',errors:[{code:141006,title:'PRIVATE'}]}]}}]}]};
 const raw=JSON.stringify(payload),signature='sha256='+createHmac('sha256','test-secret').update(raw).digest('hex');
 const req=()=>new Request('https://example.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':signature}});
 assert.equal((await worker.fetch(req(),e)).status,200);
 const stored=a.sql.prepare('SELECT payload FROM wa_events').get().payload;
 assert.ok(!stored.includes('PRIVATE'));assert.ok(!stored.includes('latitude'));assert.ok(stored.includes('media-ref'));assert.ok(stored.includes('contrato.pdf'),'nome do documento fica (é preciso para baixar)');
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

test('Envio em conversa finalizada não chama provedor',async()=>{
 const a=fixture();let calls=0;const sender=async()=>{calls++;throw Error('not allowed');};
 a.sql.prepare("UPDATE wa_conversations SET status='resolved'").run();
 assert.equal((await sendDirect(a.db,env,a.u,{...a.c,status:'resolved'},msg(),sender)).status,409);
 assert.equal((await sendDirect(a.db,env,a.u,a.c,msg('req-00000002'),sender)).status,409);
 assert.equal(calls,0);
});

test('Não envia resposta quando a última entrada não tem identificador Meta',async()=>{
 const a=fixture();a.sql.prepare("UPDATE wa_messages SET provider_id='synthetic-fixture' WHERE id='in1'").run();
 const res=await sendDirect(a.db,env,a.u,a.c,msg(),()=>{throw Error('envio proibido');});
 assert.equal(res.status,409);assert.match(res.error,/ainda não escreveu pelo WhatsApp/);assert.equal(a.sql.prepare('SELECT count(*) n FROM wa_outbox').get().n,0);
});

test('Atendimento aberto: recebe e responde qualquer número válido, só no número configurado e em homologação',async()=>{
 const a=fixture(),events=[],open={...env,OPEN_INBOX:'true',TEST_RECIPIENTS:''},e={...open,DB:a.db,META_APP_SECRET:'test-secret',INBOUND_QUEUE:{send:x=>events.push(x)}};
 const ts=String(Math.floor(Date.now()/1000));
 const payload={object:'whatsapp_business_account',entry:[{changes:[
  {field:'messages',value:{metadata:{phone_number_id:number},contacts:[{wa_id:'5500000000003',profile:{name:'Desconhecido'}}],messages:[{id:'wamid.novo',from:'5500000000003',type:'text',text:{body:'Olá, financeiro'},timestamp:ts},{id:'wamid.ruim',from:'abc',type:'text',text:{body:'NUMERO INVALIDO'},timestamp:ts}],statuses:[{id:'wamid.out',recipient_id:'5500000000003',status:'delivered',timestamp:ts}]}},
  {field:'messages',value:{metadata:{phone_number_id:'999'},messages:[{id:'wamid.outro',from:'5500000000004',type:'text',text:{body:'OUTRO NUMERO'},timestamp:ts}]}}]}]};
 const raw=JSON.stringify(payload),signature='sha256='+createHmac('sha256','test-secret').update(raw).digest('hex');
 assert.equal((await worker.fetch(new Request('https://example.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':signature}}),e)).status,200);
 const stored=a.sql.prepare('SELECT payload FROM wa_events').get().payload;
 assert.ok(!stored.includes('NUMERO INVALIDO'));assert.ok(!stored.includes('OUTRO NUMERO'));assert.ok(stored.includes('wamid.out'));
 let ack=0;await worker.queue({messages:[{body:events[0],ack(){ack++;},retry(){throw Error('retry');}}]},e);assert.equal(ack,1);
 const c=a.sql.prepare("SELECT c.*,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE ct.phone='5500000000003'").get();
 assert.equal(a.sql.prepare("SELECT body FROM wa_messages WHERE provider_id='wamid.novo'").get().body,'Olá, financeiro');
 assert.equal(c.client_id,null);
 assert.equal(allowedTest(open,c),true);
 for(const change of [{OPEN_INBOX:'false'},{STAGE:'production'},{META_PHONE_NUMBER_ID:'999'},{META_SEND_ENABLED:'false'}])assert.equal(allowedTest({...open,...change},c),false);
 assert.equal(allowedTest(open,{...c,phone:'sim:34999990000'}),false);
 // Resposta da equipe: janela de 24 h aberta pela mensagem real do contato.
 let sent=null;const r=await sendDirect(a.db,open,{uid:'davi',role:'agent'},{...c},msg('req-open-0001','Bom dia!'),async(url,o)=>{sent=JSON.parse(o.body);return Response.json({messages:[{id:'wamid.resp'}]});});
 assert.equal(r.ok,true);assert.equal(sent.to,'5500000000003');
 // Fora da janela de 24 h, nada vai para a Meta.
 a.sql.prepare("UPDATE wa_conversations SET last_inbound=? WHERE id=?").run(Date.now()-25*3600*1000,c.id);
 const old=a.sql.prepare('SELECT c.*,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id WHERE c.id=?').get(c.id);
 assert.equal((await sendDirect(a.db,open,{uid:'davi',role:'agent'},old,msg('req-open-0002','Oi'),async()=>{throw Error('não chamar');})).status,409);
 // Sem OPEN_INBOX, o mesmo evento seria ignorado (lista de teste vazia).
 const closed={...e,OPEN_INBOX:'false'};
 assert.equal(await (await worker.fetch(new Request('https://example.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':signature}}),closed)).text(),'Ignored');
});
