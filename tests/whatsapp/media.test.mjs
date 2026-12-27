import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {sendMedia} from '../../workers/whatsapp/send.js';
import {storeInbound,serveMedia} from '../../workers/whatsapp/media.js';
const phone='5500000000001',number='123456';
function fixture(){
 const sql=new DatabaseSync(':memory:');
 for(const f of ['0001.sql','0002_homologacao.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+f,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...a){return {run(){const r=sql.prepare(q).run(...a);return {meta:{changes:Number(r.changes)}};},first(){return sql.prepare(q).get(...a)||null;},all(){return {results:sql.prepare(q).all(...a)};}};}}},async batch(s){sql.exec('BEGIN');try{const r=s.map(x=>x.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const now=Date.now();sql.prepare('INSERT INTO wa_contacts VALUES (?,?,?,?)').run('ct',phone,'Fictício',null);
 sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,assigned_uid,last_inbound,updated_at) VALUES ('conv','ct',?,?,?,?)").run(number,'agent',now,now);
 sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at) VALUES ('in1','conv','wamid.in1','in','text','Olá',?)").run(now);
 const store=new Map(),queue=[];
 const MEDIA={async put(k,v,o){const buf=v instanceof ArrayBuffer?v:await new Response(v).arrayBuffer();store.set(k,{buf,type:o?.httpMetadata?.contentType});},async get(k){const x=store.get(k);return x?{body:new Uint8Array(x.buf),size:x.buf.byteLength}:null;}};
 const env={DB:db,STAGE:'homologacao',OPEN_INBOX:'true',META_SEND_ENABLED:'true',META_API_VERSION:'v27.0',META_PHONE_NUMBER_ID:number,META_ACCESS_TOKEN:'fake',TEST_RECIPIENTS:'',MEDIA,INBOUND_QUEUE:{send:x=>queue.push(x)}};
 const c=sql.prepare('SELECT c.*,ct.phone,ct.client_id FROM wa_conversations c JOIN wa_contacts ct ON ct.id=c.contact_id').get();
 return {sql,db,env,store,queue,c:{...c},u:{uid:'agent',role:'agent'}};
}
const pdf=new TextEncoder().encode('%PDF-1.4 ficticio').buffer;
test('Envio de documento: guarda cópia no R2, sobe para a Meta e manda com nome e legenda assinada',async()=>{
 const a=fixture(),calls=[];
 const fetcher=async(url,o)=>{calls.push(url);if(url.endsWith('/media')){assert.ok(o.body instanceof FormData);assert.equal(o.body.get('messaging_product'),'whatsapp');assert.equal(o.body.get('file').name,'contrato.pdf');return Response.json({id:'mid-1'});}
  const p=JSON.parse(o.body);assert.equal(p.type,'document');assert.deepEqual(p.document,{id:'mid-1',caption:'*Davi:*\nSegue o contrato',filename:'contrato.pdf'});assert.equal(p.to,phone);return Response.json({messages:[{id:'wamid.out1'}]});};
 const r=await sendMedia(a.db,a.env,a.u,a.c,{requestId:'req-doc-0001',mime:'application/pdf',name:'contrato.pdf',caption:'Segue o contrato',prefix:'*Davi:*\n',bytes:pdf},fetcher);
 assert.equal(r.ok,true);assert.equal(calls.length,2);
 assert.ok(a.store.has('out/conv/out-req-doc-0001'));
 const row=a.sql.prepare("SELECT kind,body,status,provider_id FROM wa_messages WHERE id='out-req-doc-0001'").get();
 assert.equal(row.kind,'document');assert.equal(row.provider_id,'wamid.out1');assert.equal(row.status,'accepted');
 assert.equal(a.sql.prepare("SELECT filename FROM wa_media WHERE message_id='out-req-doc-0001'").get().filename,'contrato.pdf');
});
test('Voz: OGG vai como mensagem de voz, sem legenda; tipo não aceito, vazio ou grande demais não chamam a Meta',async()=>{
 const a=fixture();let sent=null;
 const fetcher=async(url,o)=>{if(url.endsWith('/media'))return Response.json({id:'mid-v'});sent=JSON.parse(o.body);return Response.json({messages:[{id:'wamid.v'}]});};
 const r=await sendMedia(a.db,a.env,a.u,a.c,{requestId:'req-voz-0001',mime:'audio/ogg',voice:true,caption:'ignorada',prefix:'*Davi:*\n',bytes:new Uint8Array([79,103,103,83]).buffer},fetcher);
 assert.equal(r.ok,true);assert.deepEqual(sent.audio,{id:'mid-v',voice:true});
 const never=async()=>{throw Error('não chamar');};
 assert.equal((await sendMedia(a.db,a.env,a.u,a.c,{requestId:'req-x-00001',mime:'application/zip',bytes:pdf},never)).status,415);
 assert.equal((await sendMedia(a.db,a.env,a.u,a.c,{requestId:'req-x-00002',mime:'image/png',bytes:new ArrayBuffer(0)},never)).status,400);
 assert.equal((await sendMedia(a.db,a.env,a.u,a.c,{requestId:'req-x-00003',mime:'image/png',bytes:new ArrayBuffer(5*1048576+1)},never)).status,413);
 assert.equal((await sendMedia(a.db,{...a.env,MEDIA:undefined},a.u,a.c,{requestId:'req-x-00004',mime:'image/png',bytes:pdf},never)).status,503);
 // Fora da janela de 24 h também não sai nada.
 assert.equal((await sendMedia(a.db,a.env,a.u,{...a.c,last_inbound:Date.now()-25*3600e3},{requestId:'req-x-00005',mime:'application/pdf',bytes:pdf},never)).status,409);
});
test('Falha ao subir para a Meta fica como não entregue (nada chegou ao cliente), com a cópia guardada',async()=>{
 const a=fixture();
 const r=await sendMedia(a.db,a.env,a.u,a.c,{requestId:'req-fal-0001',mime:'application/pdf',name:'a.pdf',bytes:pdf},async()=>Response.json({error:{code:131053}},{status:400}));
 assert.equal(r.state,'failed');assert.equal(r.code,131053);
 assert.equal(a.sql.prepare("SELECT status FROM wa_messages WHERE id='out-req-fal-0001'").get().status,'failed');
 assert.ok(a.store.has('out/conv/out-req-fal-0001'));
});
test('Recebido: webhook com documento grava, pede download na fila, guarda no R2 com o nome e entrega só pela conversa',async()=>{
 const a=fixture(),events=[],e={...a.env,META_APP_SECRET:'s',INBOUND_QUEUE:{send:x=>events.push(x)}};
 const payload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:number},contacts:[{wa_id:phone,profile:{name:'Fictício'}}],messages:[{id:'wamid.doc',from:phone,type:'document',timestamp:String(Math.floor(Date.now()/1000)),document:{id:'meta-media-9',filename:'boleto.pdf',mime_type:'application/pdf'}}]}}]}]};
 const raw=JSON.stringify(payload),sig='sha256='+createHmac('sha256','s').update(raw).digest('hex');
 assert.equal((await worker.fetch(new Request('https://x.test/webhook/meta',{method:'POST',body:raw,headers:{'X-Hub-Signature-256':sig}}),e)).status,200);
 const ack=[];await worker.queue({messages:[{body:events[0],ack(){ack.push(1);},retry(){throw Error('retry');}}]},e);
 assert.equal(events.length,2);const job=events[1];assert.ok(job.media);
 const msgId=a.sql.prepare("SELECT id FROM wa_messages WHERE provider_id='wamid.doc'").get().id;assert.equal(job.media,msgId);
 const fetcher=async(url,o)=>{assert.equal(o.headers.Authorization,'Bearer fake');
  if(url.startsWith('https://graph.facebook.com/v27.0/meta-media-9'))return Response.json({url:'https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=9',mime_type:'application/pdf',sha256:'abc',file_size:17});
  if(url.startsWith('https://lookaside.fbsbx.com/'))return new Response(pdf,{headers:{'Content-Type':'application/pdf'}});
  throw Error('host inesperado '+url);};
 assert.equal(await storeInbound(e,msgId,fetcher),'stored');
 assert.equal(await storeInbound(e,msgId,async()=>{throw Error('não baixar de novo');}),'stored');
 const w=a.sql.prepare('SELECT filename,mime,size FROM wa_media WHERE message_id=?').get(msgId);
 assert.deepEqual({...w},{filename:'boleto.pdf',mime:'application/pdf',size:17});
 const res=await serveMedia(e,{id:'conv'},msgId,'https://portal.test');
 assert.equal(res.status,200);assert.equal(res.headers.get('Content-Type'),'application/pdf');assert.equal(res.headers.get('X-Content-Type-Options'),'nosniff');
 assert.equal((await res.arrayBuffer()).byteLength,17);
 assert.equal((await serveMedia(e,{id:'outra'},msgId,'https://portal.test')).status,404,'outra conversa não acessa o arquivo');
});
test('Download recusa endereço fora da Meta e registra a tentativa sem quebrar a fila de mensagens',async()=>{
 const a=fixture();
 a.sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,media_id,created_at) VALUES ('img','conv','wamid.img','in','image','',?,?)").run('meta-media-1',Date.now());
 const fetcher=async url=>url.startsWith('https://graph.facebook.com/')?Response.json({url:'https://evil.example/x',mime_type:'image/jpeg'}):assert.fail('não pode baixar de fora');
 await assert.rejects(storeInbound(a.env,'img',fetcher));
 assert.equal(a.sql.prepare("SELECT attempts,last_error FROM wa_media_pending WHERE message_id='img'").get().last_error,'bad_host');
 // Tipo perigoso nunca volta como página: vai como download.
 a.sql.prepare("INSERT INTO wa_media VALUES ('img','in/conv/img','text/html',5,'x.html',null,'whatsapp',1)").run();a.store.set('in/conv/img',{buf:new ArrayBuffer(5)});
 const r=await serveMedia(a.env,{id:'conv'},'img','https://portal.test');
 assert.equal(r.headers.get('Content-Type'),'application/octet-stream');assert.match(r.headers.get('Content-Disposition'),/^attachment/);
});
