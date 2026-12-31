import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';

// Protocolo, Histórico de atendimentos, "Agora" e edição de setores (27/12/2026). Dados 100% fictícios.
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

test('Protocolo ao encerrar, Histórico com filtros, "Agora" por atendente e edição de setor',async()=>{
 const t=setup();
 try{
  for(const uid of ['admin','sup','agent','other'])await t.expect(uid,'me');
  // Carla puxa e responde a conversa A; encerra: ganha protocolo AAAAMMDD0001 e nota automática
  await t.expect('agent','conversations/a/assign',{});
  t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,created_at,author_uid,status) VALUES ('o-a','a','out','text','Resposta fictícia',?, 'agent','sent')").run(Date.now()-500);
  const fim=await t.expect('agent','conversations/a/status',{status:'resolved'});
  const dia=new Date(Date.now()-3*3600000).toISOString().slice(0,10).replace(/-/g,'');
  assert.equal(fim.protocolo,dia+'0001');
  const det=await t.expect('agent','conversations/a');
  assert.ok(det.notes.some(n=>n.body==='Atendimento encerrado · chamado '+dia+'0001'));
  // encerrar de novo (já resolvida) não gera outro protocolo; reabrir e encerrar gera o 0002
  const de2=await t.expect('agent','conversations/a/status',{status:'resolved'});assert.equal(de2.protocolo,undefined);
  await t.expect('agent','conversations/a/status',{status:'open'});
  assert.equal((await t.expect('agent','conversations/a/status',{status:'resolved'})).protocolo,dia+'0002');
  // Histórico: encerrados com atendente, setor, mensagens; abertos (B) só para quem tem acesso ao cliente
  const h=await t.expect('admin','atendimentos?situacao=todos');
  assert.deepEqual(h.items.filter(x=>x.situacao==='encerrado').map(x=>x.protocolo).sort(),[dia+'0001',dia+'0002']);
  const p1=h.items.find(x=>x.protocolo===dia+'0001');
  assert.equal(p1.atendente,'Carla Teste');assert.equal(p1.contato,'Contato Fictício A');assert.equal(p1.recebidas,1);assert.equal(p1.enviadas,1);assert.deepEqual(p1.participantesNomes,['Carla Teste']);
  assert.ok(h.items.some(x=>x.conversa==='b'&&x.situacao==='fila'&&x.protocolo===dia+'0003'));
  assert.deepEqual((await t.expect('other','atendimentos')).items.map(x=>x.conversa),['b'],'escopo: Davi não vê o cliente A');
  // filtros: protocolo, número, contato, atendente, situação, período
  assert.equal((await t.expect('admin','atendimentos?protocolo='+dia+'0002')).items.length,1);
  assert.deepEqual((await t.expect('admin','atendimentos?numero=0002')).items.map(x=>x.conversa),['b']);
  assert.equal((await t.expect('admin','atendimentos?contato=fict%C3%ADcio%20a&situacao=encerrados')).items.length,2);
  assert.equal((await t.expect('admin','atendimentos?atendente=sup&situacao=encerrados')).items.length,0);
  assert.equal((await t.expect('admin','atendimentos?atendente=agent&participacao=qualquer&situacao=encerrados')).items.length,2);
  assert.equal((await t.expect('admin','atendimentos?situacao=abertos')).items.every(x=>/^\d{12}$/.test(x.protocolo)),true);
  assert.deepEqual((await t.expect('admin','atendimentos?protocolo='+dia+'0003')).items.map(x=>x.conversa),['b'],'acha o chamado aberto pelo número');
  assert.equal((await t.expect('admin','atendimentos?de=2000-01-01&ate=2000-01-02')).items.length,0);
  await t.expect('admin','atendimentos?de=xx',undefined,400);
  await t.expect('admin','atendimentos?atendente=%3Cx%3E',undefined,400);
  // Agora: cada pessoa com as conversas abertas no nome dela; fila sem atendente
  await t.expect('agent','conversations/a/status',{status:'open'});
  await t.expect('agent','wa/list');
  const ag=await t.expect('admin','agora');
  assert.deepEqual(ag.pessoas.find(p=>p.uid==='agent').conversas.map(c=>c.id),['a']);
  assert.equal(ag.pessoas.find(p=>p.uid==='agent').online,true);
  assert.deepEqual(ag.fila.map(c=>c.id),['b']);
  assert.deepEqual((await t.expect('other','agora')).fila.map(c=>c.id),['b']);
  assert.equal((await t.expect('other','agora')).pessoas.find(p=>p.uid==='agent').conversas.length,0,'escopo no Agora');
  // setores: editar nome e cor (só administração), sem duplicar nome
  await t.expect('admin','wa/sectors',{name:'Previdenciário Teste',color:'#2f8a62'});
  const dep=(await t.expect('admin','wa/meta')).departments.find(d=>d.name==='Previdenciário Teste');
  await t.expect('admin','wa/sectors',{action:'update',id:dep.id,name:'Previdência',color:'#b8323f'});
  const dep2=(await t.expect('admin','wa/meta')).departments.find(d=>d.id===dep.id);
  assert.equal(dep2.name,'Previdência');assert.equal(dep2.color,'#b8323f');
  await t.expect('agent','wa/sectors',{action:'update',id:dep.id,name:'Outro',color:'#b8323f'},403);
  await t.expect('admin','wa/sectors',{action:'update',id:'nao-existe',name:'X',color:'#b8323f'},404);
  const outro=(await t.expect('admin','wa/meta')).departments.find(d=>d.id!==dep.id);
  await t.expect('admin','wa/sectors',{action:'update',id:dep.id,name:outro.name,color:'#b8323f'},409);
  assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

const lidas=({conversas,mensagens})=>({conversas,mensagens});
test('Contagem para o numerozinho da aba no portal: só o que a pessoa vê, sem marcar leitura',async()=>{
 const t=setup();
 try{
  assert.deepEqual(lidas(await t.expect('admin','wa/pendentes')),{conversas:2,mensagens:2});
  assert.deepEqual(lidas(await t.expect('agent','wa/pendentes')),{conversas:1,mensagens:1});
  assert.deepEqual(lidas(await t.expect('other','wa/pendentes')),{conversas:1,mensagens:1});
  assert.deepEqual(lidas(await t.expect('admin','wa/pendentes')),{conversas:2,mensagens:2},'contar não marca como lido');
  await t.expect('admin','conversations/a');
  assert.deepEqual(lidas(await t.expect('admin','wa/pendentes')),{conversas:1,mensagens:1},'abrir a conversa zera a dela');
  assert.deepEqual(lidas(await t.expect('agent','wa/pendentes')),{conversas:1,mensagens:1},'leitura é de cada pessoa');
  await t.expect('admin','conversations/b/status',{status:'resolved'});
  assert.deepEqual(lidas(await t.expect('admin','wa/pendentes')),{conversas:0,mensagens:0},'encerrada não conta');
  assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});

test('Sem resposta por botão: Financeiro, Atendimento e Site/Instagram, e a lista de cada um',async()=>{
 const t=setup();
 try{
  await t.expect('admin','wa/list');
  const sr=async uid=>(await t.expect(uid,'wa/pendentes')).semResposta,ids=async(uid,n)=>(await t.expect(uid,'wa/list'+(n?'?numero='+n:''))).items.map(c=>c.id).sort();
  assert.deepEqual(await sr('admin'),{total:2,financeiro:2,atendimento:0,canais:0});
  const nova=(id,num,fone,dir='in',status='received')=>{t.sql.prepare('INSERT INTO wa_contacts(id,phone,name) VALUES (?,?,?)').run('ct-'+id,fone,'Fictício '+id);
   t.sql.prepare("INSERT INTO wa_conversations(id,contact_id,phone_number_id,status,last_inbound,updated_at) VALUES (?,?,?,'open',?,?)").run(id,'ct-'+id,num,Date.now(),Date.now());
   t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status) VALUES (?,?,?,'text','oi',?,?)").run('m-'+id,id,dir,Date.now()-5000,status);};
  nova('st','site','site:5534900000001');nova('ig','instagram','ig:1');nova('at','atendimento','5534900000003');nova('hist','atendimento','5534900000004','in','historico');nova('resp','site','site:5534900000005','out','sent');nova('sim','simulador','sim:5534900000006');
  assert.deepEqual(await sr('admin'),{total:5,financeiro:2,atendimento:1,canais:2},'respondida, histórico e simulador não contam');
  await t.expect('admin','conversations/st');
  assert.equal((await sr('admin')).canais,2,'abrir sem responder não tira do número');
  t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status) VALUES ('r1','st','out','text','ok',?,'failed')").run(Date.now());
  assert.equal((await sr('admin')).canais,2,'resposta que não saiu não conta');
  t.sql.prepare("INSERT INTO wa_messages(id,conversation_id,direction,kind,body,created_at,status) VALUES ('r2','st','out','text','ok',?,'sent')").run(Date.now());
  assert.equal((await sr('admin')).canais,1);
  assert.deepEqual(await ids('admin','canais'),['ig','resp','st']);
  assert.deepEqual(await ids('admin','financeiro'),['a','b','sim']);
  assert.deepEqual(await ids('admin'),['a','b','ig','resp','sim','st'],'tela antiga continua com tudo junto');
  assert.deepEqual(await ids('admin','atendimento'),['at','hist']);
  await t.expect('admin','wa/list?numero=xx',undefined,400);
  assert.equal((await sr('agent')).financeiro,1,'cada pessoa só conta o que vê');
  assert.equal(t.state.unexpected,0);
 }finally{t.restore();}
});
