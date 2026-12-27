import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';
import {safeReply,usableInfo,CONV_MAX,INFO_MAX,RETRY} from '../../workers/whatsapp/ai-auto.js';
RETRY.waits=[0,0];

// Assistente virtual (fase 2a). Dados 100% fictícios; Gemini e Meta são falsos (nenhuma chamada externa real).
let keySeq=0;
const number='1234567890',TESTE='5534900000001',OUTRO='5534900000002',TERCEIRO='5534900000003';
const GEMINI_BASE='https://generativelanguage.googleapis.com/v1beta/models/';
function setup(extra={}){
 const kid='ia-fixture-'+(++keySeq);
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 for(const [uid,role] of [['admin','admin'],['agent','agent']])sql.prepare('INSERT INTO wa_access VALUES (?,?,1)').run(uid,role);
 const queue=[];
 const project='fb-synthetic-test',origin='https://portal-test.example';
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:origin,FIREBASE_PROJECT_ID:project,OPEN_INBOX:'true',META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fake',META_API_VERSION:'v27.0',
  AI_DRAFT_ENABLED:'false',META_PHONE_NUMBER_ID:number,TEST_RECIPIENTS:TESTE,AI_AUTO_ENABLED:'true',AI_ALLOW_ALL:'false',GEMINI_API_KEY:'chave-falsa',GEMINI_MODEL:'gemini-teste',
  INBOUND_QUEUE:{send:(body,opts)=>{queue.push({body,opts});}},...extra};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=uid=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const oldFetch=globalThis.fetch;
 const st={gemini:[],meta:[],unexpected:0,replies:[],seq:0};
 const reply=(o)=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(o)}]}}]});
 globalThis.fetch=async(url,init={})=>{
  url=String(url);
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid}]});
  if(url.startsWith('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users/')){
   const uid=url.split('/').at(-1);return Response.json({fields:{role:{stringValue:uid==='admin'?'admin':'membro'},acesso:{stringValue:'ativo'},nome:{stringValue:uid==='admin'?'Ana Teste':'Carla Teste'},tabs:{arrayValue:{values:[{stringValue:'fb-whatsapp'}]}}}});
  }
  if(url.startsWith(GEMINI_BASE)&&url.endsWith(':generateContent')){
   st.gemini.push({model:decodeURIComponent(url.slice(GEMINI_BASE.length).split(':')[0]),headers:init.headers,body:JSON.parse(init.body)});
   const next=st.replies.shift()??{resposta:'Olá! Tudo bem? Em que posso ajudar?',setor:'indefinido',resumo:'Primeiro contato.',encaminhar:false,urgente:false};
   return next instanceof Response?next:reply(next);
  }
  if(url==='https://graph.facebook.com/v27.0/'+number+'/messages'){const b=JSON.parse(init.body);st.meta.push(b);return Response.json({messages:[{id:'wamid.out-'+(++st.seq)}]});}
  st.unexpected++;throw Error('External call forbidden: '+url);
 };
 const req=(uid,path,body)=>worker.fetch(new Request('https://worker.example/api/'+path,{method:body===undefined?'GET':'POST',
  headers:{Origin:origin,Authorization:'Bearer '+jwt(uid),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body!==undefined?JSON.stringify(body):undefined}),env);
 const expect=async(uid,path,body,status=200)=>{const res=await req(uid,path,body);const data=await res.json();assert.equal(res.status,status,path+' '+JSON.stringify(data));return data;};
 let ev=0;
 // Mensagem do cliente pelo webhook da Meta (já validado), processada pela fila como na produção.
 const inbound=async(phone,text,name='Fulano Fictício')=>{
  // A Meta manda a hora em segundos; hora futura vira "agora" (ms) no Worker. A espera curta evita empate de horário.
  const t0=Date.now();while(Date.now()<t0+2){}
  const id='wamid.in-'+(++ev),payload={object:'whatsapp_business_account',entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:number},
   contacts:[{wa_id:phone,profile:{name}}],messages:[{id,from:phone,type:'text',text:{body:text},timestamp:String(Math.floor(Date.now()/1000)+3600)}]}}]}]};
  sql.prepare('INSERT INTO wa_events(id,payload,received_at) VALUES (?,?,?)').run('ev'+ev,JSON.stringify(payload),Date.now());
  const before=queue.length;await run({eventId:'ev'+ev});
  const msg=sql.prepare('SELECT id,conversation_id FROM wa_messages WHERE provider_id=?').get(id);
  return {...msg,queued:queue.slice(before)};
 };
 const run=async body=>{let ok=0;await worker.queue({messages:[{body,ack(){ok++;},retry(){throw Error('retry inesperado');}}]},env);assert.equal(ok,1);};
 // Dispara os avisos da fila que pedem a assistente (como se o tempo de espera tivesse passado).
 const fire=async(items)=>{for(const q of items)if(q.body.ai)await run(q.body);};
 const turnOn=(over={})=>expect('admin','wa/ia',{on:true,scope:'teste',delay:60,info:'Atendimento de segunda a sexta, das 8h às 18h.',name:'Clara',...over});
 return {sql,env,queue,st,req,expect,inbound,fire,turnOn,restore(){globalThis.fetch=oldFetch;sql.close();}};
}
const lastMsg=(h,conv)=>h.sql.prepare("SELECT * FROM wa_messages WHERE conversation_id=? AND direction='out' ORDER BY created_at DESC,id DESC LIMIT 1").get(conv);

test('Assistente: desligada por padrão; ligada, responde depois de 1 h só ao número de teste, sem histórico nem notas',async()=>{
 const h=setup();
 try{
  const a=await h.inbound(TESTE,'Oi, mensagem antes de ligar');
  assert.equal(a.queued.length,0,'desligada não agenda nada');
  const cfg=await h.expect('admin','wa/ia');
  assert.equal(cfg.available,true);assert.equal(cfg.on,false);assert.equal(cfg.delay,60);assert.equal(cfg.scope,'teste');assert.equal(cfg.allowAll,false);assert.equal(cfg.testNumbers,1);
  await h.expect('agent','wa/ia',undefined,403);
  await h.expect('agent','wa/ia',{on:true,scope:'teste',delay:60,info:''},403);
  await h.expect('admin','wa/ia',{on:true,scope:'teste',delay:7,info:''},400);
  const on=await h.turnOn({info:'Atendimento de segunda a sexta, das 8h às 18h.\nEstacionamento próprio [CONFIRA]'});assert.equal(on.on,true);
  // Histórico do celular antigo e nota interna nunca vão para o modelo.
  h.sql.prepare("INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,created_at,status) VALUES ('hist-x',?,'hist.x','in','text','SEGREDO DO CELULAR ANTIGO',?,'historico')").run(a.conversation_id,Date.now()-2*86400000);
  h.sql.prepare("INSERT INTO wa_notes VALUES ('n1',?,'admin','NOTA INTERNA SECRETA',?)").run(a.conversation_id,Date.now());
  const b=await h.inbound(TESTE,'Olá, preciso falar sobre um contrato de locação');
  assert.equal(b.queued.length,1);assert.deepEqual(b.queued[0].body,{ai:b.id});assert.equal(b.queued[0].opts.delaySeconds,3600);
  const outro=await h.inbound(OUTRO,'Sou outro cliente fictício');
  assert.equal(outro.queued.length,0,'fora da lista de teste não agenda');
  await h.fire(b.queued);
  assert.equal(h.st.gemini.length,1);
  const g=h.st.gemini[0],input=g.body.contents[0].parts[0].text;
  assert.equal(g.headers['x-goog-api-key'],'chave-falsa');
  const sys=g.body.systemInstruction.parts[0].text;
  assert.ok(sys.startsWith('Você se chama Clara e é atendente'));assert.ok(sys.includes('não minta'));assert.ok(sys.includes('Nunca diga frases como "a equipe vai continuar o atendimento"'));
  assert.ok(input.includes('contrato de locação'));assert.ok(input.includes('segunda a sexta'));assert.ok(input.includes('Fulano'));
  assert.ok(input.includes('recepcao = Recepção'));
  assert.ok(!input.includes('SEGREDO'));assert.ok(!input.includes('NOTA INTERNA'));assert.ok(!input.includes('Estacionamento'),'linha a conferir fica de fora');
  assert.equal(h.st.meta.length,1);assert.equal(h.st.meta[0].to,TESTE);
  assert.equal(h.st.meta[0].text.body,'*Clara:*\nOlá! Tudo bem? Em que posso ajudar?');
  const m=lastMsg(h,b.conversation_id);assert.equal(m.id,'ia-'+b.id);assert.equal(m.author_uid,'ia');assert.equal(m.status,'accepted');
  assert.equal(h.sql.prepare('SELECT state FROM wa_ai_runs WHERE trigger_id=?').get(b.id).state,'sent');
  assert.equal(h.sql.prepare("SELECT count(*) n FROM wa_audit WHERE action='ai_send_sent' AND actor='ia'").get().n,1);
  // A fila pode entregar o mesmo aviso duas vezes: nada se repete.
  await h.fire(b.queued);
  assert.equal(h.st.gemini.length,1);assert.equal(h.st.meta.length,1);
  // A equipe vê o nome "Assistente virtual"; ela não entra na lista da equipe; a conversa continua sem responsável.
  const conv=await h.expect('admin','conversations/'+b.conversation_id);
  assert.equal(conv.people.ia,'Assistente virtual');assert.equal(conv.conversation.assigned_uid,null);
  const meta=await h.expect('admin','wa/meta');assert.ok(!meta.team.some(t=>t.uid==='ia'));
  assert.equal(h.st.unexpected,0);
 }finally{h.restore();}
});

test('Assistente: não entra se a equipe respondeu, pegou a conversa ou se chegou mensagem mais nova',async()=>{
 const h=setup();
 try{
  await h.turnOn({delay:1});
  const a=await h.inbound(TESTE,'Primeira mensagem');assert.equal(a.queued[0].opts.delaySeconds,60);
  await h.expect('admin','conversations/'+a.conversation_id+'/messages',{body:'Oi, aqui é a equipe.',requestId:'req-humano-1'});
  await h.fire(a.queued);
  assert.equal(h.st.gemini.length,0,'equipe respondeu: a IA não é chamada');
  assert.equal(h.st.meta.length,1);
  // Conversa já com alguém: nem agenda.
  const b=await h.inbound(TESTE,'Mais uma pergunta');assert.equal(b.queued.length,0);
  // Outra conversa (lista de teste ampliada): duas mensagens seguidas, só a última recebe resposta.
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO;
  const x=await h.inbound(OUTRO,'Bom dia');const y=await h.inbound(OUTRO,'Queria tirar uma dúvida');
  await h.fire(x.queued);assert.equal(h.st.gemini.length,0);
  await h.fire(y.queued);assert.equal(h.st.gemini.length,1);
  // Terceira conversa: alguém puxou para si antes de o tempo passar.
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO+','+TERCEIRO;
  const z=await h.inbound(TERCEIRO,'Olá');
  await h.expect('agent','conversations/'+z.conversation_id+'/assign',{});
  await h.fire(z.queued);assert.equal(h.st.gemini.length,1);
  assert.equal(h.st.unexpected,0);
 }finally{h.restore();}
});

test('Assistente: segue a conversa em 1 minuto; ao encaminhar, muda o setor, deixa nota e marca urgência',async()=>{
 const h=setup();
 try{
  await h.turnOn();
  const a=await h.inbound(TESTE,'Boa tarde');assert.equal(a.queued[0].opts.delaySeconds,3600);
  await h.fire(a.queued);
  const b=await h.inbound(TESTE,'É sobre uma multa do condomínio, a assembleia é amanhã');
  assert.equal(b.queued[0].opts.delaySeconds,60,'já está na conversa: responde em 1 minuto');
  h.st.replies.push({resposta:'Obrigada! Vou avisar a equipe com prioridade.',setor:'condominial',resumo:'Multa de condomínio; assembleia amanhã.',encaminhar:true,urgente:true});
  await h.fire(b.queued);
  const input=h.st.gemini[1].body.contents[0].parts[0].text;
  assert.ok(input.includes('Você: Olá! Tudo bem? Em que posso ajudar?'),'a resposta anterior entra como "Você", sem a assinatura');
  assert.ok(!input.includes('*Clara:*'));
  const c=h.sql.prepare('SELECT department_id,assigned_uid FROM wa_conversations WHERE id=?').get(a.conversation_id);
  assert.equal(c.department_id,'condominial');assert.equal(c.assigned_uid,null);
  const n=h.sql.prepare("SELECT body FROM wa_notes WHERE conversation_id=? AND author_uid='ia'").get(a.conversation_id);
  assert.ok(n.body.includes('URGENTE'));assert.ok(n.body.includes('Condominial'));assert.ok(n.body.includes('assembleia amanhã'));
  assert.equal(h.sql.prepare('SELECT priority FROM wa_sac_profile WHERE conversation_id=?').get(a.conversation_id).priority,'urgente');
  const c3=await h.inbound(TESTE,'Obrigado');
  assert.equal(c3.queued[0].opts.delaySeconds,3600,'depois de encaminhar, volta a esperar a equipe');
  // Setor inventado pelo modelo é ignorado.
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO;
  const d=await h.inbound(OUTRO,'Olá');h.st.replies.push({resposta:'Certo, vou encaminhar.',setor:'inexistente',resumo:'x',encaminhar:true,urgente:false});
  await h.fire(d.queued);
  assert.equal(h.sql.prepare('SELECT department_id FROM wa_conversations WHERE id=?').get(d.conversation_id).department_id,null);
 }finally{h.restore();}
});

test('Assistente: link ou valor vira recado padrão só na primeira vez; Gemini fora do ar não insiste',async()=>{
 const h=setup();
 try{
  assert.equal(safeReply('Veja https://golpe.example'),null);assert.equal(safeReply('Custa R$ 500,00'),null);assert.equal(safeReply('x'.repeat(1501)),null);
  assert.equal(safeReply('*Assistente virtual:* Olá!'),'Olá!');assert.equal(safeReply('*Clara:* Olá!','','Clara'),'Olá!');assert.equal(safeReply('Clara é meu nome.','','Clara'),'Clara é meu nome.');
  // Site e e-mail do escritório passam se estiverem no texto do escritório; qualquer outro endereço, não.
  const info='Site: fonsecaebraga.com.br\nE-mail: contato@fonsecaebraga.com.br\nPortal: portal.fonsecaebraga.com.br [CONFIRA]\nHorário: [PREENCHA]';
  for(const ok of ['Visite www.fonsecaebraga.com.br','Veja https://fonsecaebraga.com.br/contato','Escreva para contato@fonsecaebraga.com.br','O escritório fica na R. Senador Salgado Filho, 426.'])assert.ok(safeReply(ok,info),ok);
  for(const bad of ['Acesse golpe.com','Veja https://golpe.example/x','Veja http://1.2.3.4/x','Acesse portal.fonsecaebraga.com.br','Veja fonsecaebraga.com.br.golpe.com','Consulte tjmg.jus.br'])assert.equal(safeReply(bad,info),null,bad);
  assert.equal(usableInfo(info),'Site: fonsecaebraga.com.br\nE-mail: contato@fonsecaebraga.com.br');assert.equal(safeReply('Assistente virtual do escritório aqui.'),'Assistente virtual do escritório aqui.');
  await h.turnOn();
  const a=await h.inbound(TESTE,'Quanto custa?');
  h.st.replies.push({resposta:'Os honorários são R$ 500,00. Pague em https://golpe.example',setor:'indefinido',resumo:'',encaminhar:false,urgente:false});
  await h.fire(a.queued);
  assert.equal(h.st.meta.length,1);
  assert.equal(h.st.meta[0].text.body,'*Clara:*\nOlá! Recebi sua mensagem e já vou verificar.');
  assert.equal(h.sql.prepare('SELECT state FROM wa_ai_runs WHERE trigger_id=?').get(a.id).state,'fallback');
  assert.ok(h.sql.prepare("SELECT body FROM wa_notes WHERE author_uid='ia'").get().body.includes('recado padrão'));
  const b=await h.inbound(TESTE,'Alô?');assert.equal(b.queued[0].opts.delaySeconds,60);
  h.st.replies.push(new Response('{}',{status:429}));
  await h.fire(b.queued);
  assert.equal(h.st.meta.length,1,'já falou nesta conversa: não manda outro recado');
  assert.equal(h.sql.prepare('SELECT state FROM wa_ai_runs WHERE trigger_id=?').get(b.id).state,'skipped');
  assert.ok(h.sql.prepare("SELECT body FROM wa_notes WHERE author_uid='ia' ORDER BY created_at DESC,rowid DESC").get().body.includes('limite do Gemini'));
  // Resposta fora do formato JSON também vira recado padrão (primeira vez em outra conversa).
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO;
  const c=await h.inbound(OUTRO,'Oi');
  h.st.replies.push(Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:'isto não é JSON'}]}}]}));
  await h.fire(c.queued);
  assert.equal(h.st.meta.length,2);assert.ok(h.st.meta[1].text.body.includes('Recebi sua mensagem'));
 }finally{h.restore();}
});

test('Assistente: trava para todos os clientes até a conta paga; servidor desligado bloqueia tudo',async()=>{
 const h=setup();
 try{
  const r=await h.expect('admin','wa/ia',{on:true,scope:'todos',delay:60,info:''},409);
  assert.ok(r.error.includes('conta do Gemini ser paga'));
  await h.expect('admin','wa/ia',{on:true,scope:'teste',delay:60,info:'x'.repeat(INFO_MAX+1)},400);
  assert.equal((await h.expect('admin','wa/ia',{on:false,scope:'teste',delay:60,info:'Texto longo do escritório. '.repeat(700)})).info.length>15000,true,'cabe um manual');
  h.env.AI_ALLOW_ALL='true';
  await h.turnOn({scope:'todos'});
  const a=await h.inbound(OUTRO,'Cliente fora da lista de teste');assert.equal(a.queued.length,1);
  h.env.AI_AUTO_ENABLED='false';
  await h.fire(a.queued);assert.equal(h.st.gemini.length,0,'desligada no servidor: a fila não chama a IA');
  const b=await h.inbound(TESTE,'Oi');assert.equal(b.queued.length,0);
  await h.expect('admin','wa/ia',{on:true,scope:'teste',delay:60,info:''},409);
  const cfg=await h.expect('admin','wa/ia');assert.equal(cfg.available,false);
  // Sem chave do Gemini também fica indisponível.
  h.env.AI_AUTO_ENABLED='true';delete h.env.GEMINI_API_KEY;
  assert.equal((await h.expect('admin','wa/ia')).available,false);
 }finally{h.restore();}
});

test('Assistente: no simulador responde dentro do sistema, sem a Meta; limite por conversa',async()=>{
 const h=setup();
 try{
  await h.turnOn({delay:1});
  const s=await h.expect('admin','wa/simulate',{name:'Cliente Teste',phone:'34 99999-0000',body:'Quero marcar uma reunião'});
  assert.equal(s.ia,1);
  const items=h.queue.filter(q=>q.body.ai);assert.equal(items.length,1);
  await h.fire(items);
  assert.equal(h.st.gemini.length,1);assert.equal(h.st.meta.length,0);
  const m=lastMsg(h,s.conversationId);assert.equal(m.status,'simulated');assert.equal(m.author_uid,'ia');
  // Limite por conversa em 24 h.
  for(let i=0;i<CONV_MAX+1;i++){
   h.queue.length=0;
   await h.expect('admin','wa/simulate',{name:'Cliente Teste',phone:'34 99999-0000',body:'Mensagem '+i});
   await h.fire(h.queue.filter(q=>q.body.ai));
  }
  assert.equal(h.sql.prepare("SELECT count(*) n FROM wa_messages WHERE conversation_id=? AND author_uid='ia'").get(s.conversationId).n,CONV_MAX);
  assert.ok(h.sql.prepare("SELECT count(*) n FROM wa_audit WHERE action='ai_auto_conv_cap'").get().n>=1);
  assert.equal(h.st.unexpected,0);
 }finally{h.restore();}
});

test('Assistente: Gemini ocupado (503) tenta de novo e usa o modelo reserva; a nota mostra o motivo do Google',async()=>{
 const h=setup({GEMINI_FALLBACK_MODEL:'gemini-reserva'});
 try{
  await h.turnOn();
  const busy=()=>Response.json({error:{code:503,status:'UNAVAILABLE',message:'The model is overloaded. Please try again later.'}},{status:503});
  // 1) Ocupado duas vezes no principal, reserva responde: vai a resposta da IA (não o recado padrão).
  const a=await h.inbound(TESTE,'Vocês atuam em direito empresarial?');
  h.st.replies.push(busy(),busy(),{resposta:'Sim! Atuamos em direito empresarial. A equipe vai continuar seu atendimento.',setor:'empresarial',resumo:'Pergunta sobre direito empresarial.',encaminhar:false,urgente:false});
  await h.fire(a.queued);
  assert.deepEqual(h.st.gemini.map(g=>g.model),['gemini-teste','gemini-teste','gemini-reserva']);
  assert.equal(h.st.meta.length,1);assert.ok(h.st.meta[0].text.body.includes('Atuamos em direito empresarial'));
  assert.equal(h.sql.prepare('SELECT state FROM wa_ai_runs WHERE trigger_id=?').get(a.id).state,'sent');
  // 2) Tudo ocupado em outra conversa: três chamadas no máximo, recado padrão e nota com a mensagem do Google.
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO;
  const b=await h.inbound(OUTRO,'Oi');
  h.st.replies.push(busy(),busy(),busy());
  await h.fire(b.queued);
  assert.equal(h.st.gemini.length,6);
  assert.ok(h.st.meta[1].text.body.includes('Recebi sua mensagem'));
  const n=h.sql.prepare("SELECT body FROM wa_notes WHERE conversation_id=? AND author_uid='ia'").get(b.conversation_id).body;
  assert.ok(n.includes('503 UNAVAILABLE: The model is overloaded'),n);assert.ok(n.includes('reserva:'),n);
  assert.ok(!n.includes('chave-falsa'));
  // 3) Chave recusada não se repete nem vai para a reserva.
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO+','+TERCEIRO;
  const c=await h.inbound(TERCEIRO,'Olá');
  h.st.replies.push(Response.json({error:{code:403,status:'PERMISSION_DENIED',message:'API key not valid.'}},{status:403}));
  await h.fire(c.queued);
  assert.equal(h.st.gemini.length,7);
  // 4) Limite (429) no principal vai direto para a reserva, sem esperar.
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO+','+TERCEIRO+',5534900000004';
  const d=await h.inbound('5534900000004','Bom dia');
  h.st.replies.push(Response.json({error:{code:429,status:'RESOURCE_EXHAUSTED',message:'Quota exceeded.'}},{status:429}));
  await h.fire(d.queued);
  assert.deepEqual(h.st.gemini.slice(7).map(g=>g.model),['gemini-teste','gemini-reserva']);
  assert.equal(h.st.unexpected,0);
 }finally{h.restore();}
});

test('Assistente: nome da atendente na assinatura; sem nome ou com a assinatura desligada, sai só o texto',async()=>{
 const h=setup();
 try{
  await h.expect('admin','wa/ia',{on:true,scope:'teste',delay:60,info:'',name:'*Clara*'},400);
  await h.expect('admin','wa/ia',{on:true,scope:'teste',delay:60,info:'',name:'x'.repeat(31)},400);
  const cfg=await h.turnOn({name:'  Ana Paula '});assert.equal(cfg.name,'Ana Paula');
  // Salvar sem mandar o nome mantém o que estava.
  assert.equal((await h.expect('admin','wa/ia',{on:true,scope:'teste',delay:60,info:''})).name,'Ana Paula');
  const a=await h.inbound(TESTE,'Oi');await h.fire(a.queued);
  assert.ok(h.st.meta[0].text.body.startsWith('*Ana Paula:*\n'));
  assert.ok(h.st.gemini[0].body.systemInstruction.parts[0].text.startsWith('Você se chama Ana Paula'));
  // Assinatura da equipe desligada: a atendente também sai sem nome.
  await h.expect('admin','wa/settings',{sign:false});
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO;
  const b=await h.inbound(OUTRO,'Olá');await h.fire(b.queued);
  assert.equal(h.st.meta[1].text.body,'Olá! Tudo bem? Em que posso ajudar?');
  // Sem nome: instruções sem nome e mensagem sem assinatura.
  await h.expect('admin','wa/settings',{sign:true});
  await h.turnOn({name:''});
  h.env.TEST_RECIPIENTS=TESTE+','+OUTRO+','+TERCEIRO;
  const c=await h.inbound(TERCEIRO,'Bom dia');await h.fire(c.queued);
  assert.equal(h.st.meta[2].text.body,'Olá! Tudo bem? Em que posso ajudar?');
  assert.ok(h.st.gemini[2].body.systemInstruction.parts[0].text.startsWith('Você é atendente do escritório'));
 }finally{h.restore();}
});
