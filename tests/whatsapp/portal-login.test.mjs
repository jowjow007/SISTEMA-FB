// Aba "FB SAC" do portal (27/12/2026): o login do portal entra pela tela do portal, com acesso decidido pela aba.
// Tudo fictício: projetos, contas, abas e chaves gerados no teste; nenhuma chamada externa.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import worker from '../../workers/whatsapp/worker.js';

const TEST_PROJECT='fb-synthetic-test',TEST_ORIGIN='https://sac-test.example';
const PORTAL_PROJECT='portal-synthetic',PORTAL_ORIGIN='https://portal-test.example';

test('Login do portal: aba liberada, papel acompanha o portal, cada login só na sua tela',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0001.sql','0002_homologacao.sql','0003_ai_lab.sql'])sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/'+file,import.meta.url),'utf8'));
 const db={prepare(q){return {bind(...args){return {run(){return {meta:{changes:Number(sql.prepare(q).run(...args).changes)}};},first(){return sql.prepare(q).get(...args)||null;},all(){return {results:sql.prepare(q).all(...args)};}};}}},async batch(stmts){sql.exec('BEGIN');try{const r=stmts.map(s=>s.run());sql.exec('COMMIT');return r;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 // Conta do projeto de teste continua entrando só com a linha gravada à mão.
 sql.prepare('INSERT INTO wa_access VALUES (?,?,?)').run('teste-agente','agent',1);
 // Conta do portal desligada à mão no FB SAC: continua barrada mesmo com a aba.
 sql.prepare('INSERT INTO wa_access VALUES (?,?,?)').run('p-desligada','agent',0);
 const env={DB:db,STAGE:'homologacao',PORTAL_ORIGIN:TEST_ORIGIN,FIREBASE_PROJECT_ID:TEST_PROJECT,PORTAL_APP_ORIGIN:PORTAL_ORIGIN,PORTAL_FIREBASE_PROJECT_ID:PORTAL_PROJECT,META_SEND_ENABLED:'false',AI_DRAFT_ENABLED:'false',META_PHONE_NUMBER_ID:'test-number'};
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const enc=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const jwt=(uid,project,changes={})=>{const n=Math.floor(Date.now()/1000),data=enc({alg:'RS256',kid:'fixture'})+'.'+enc({sub:uid,aud:project,iss:'https://securetoken.google.com/'+project,iat:n,exp:n+600,...changes});return data+'.'+sign('RSA-SHA256',Buffer.from(data),privateKey).toString('base64url');};
 const TAB_ID='fb-sac-mjx01';
 // Cadastros fictícios do portal: papel, acesso e abas (o id da aba do FB SAC é gerado pela Administração).
 const portalUsers={
  'p-admin':{role:'admin',acesso:'ativo',tabs:[],nome:'Admin Fictício'},
  'p-membro':{role:'membro',acesso:'ativo',tabs:['agenda-teste',TAB_ID],nome:'Membro Fictício'},
  'p-gestor':{role:'gestor',acesso:'ativo',tabs:[TAB_ID],nome:'Gestor Fictício'},
  'p-sem-aba':{role:'membro',acesso:'ativo',tabs:['agenda-teste','chat-123']},
  'p-pendente':{role:'membro',acesso:'pendente',tabs:[TAB_ID]},
  'p-bloqueado':{role:'membro',acesso:'bloqueado',tabs:[TAB_ID]},
  'p-cliente':{role:'cliente',acesso:'ativo',tabs:[TAB_ID]},
  'p-desligada':{role:'membro',acesso:'ativo',tabs:[TAB_ID]},
  'p-promovido':{role:'membro',acesso:'ativo',tabs:[TAB_ID]}
 };
 const testUsers={'teste-agente':{role:'membro',acesso:'ativo',tabs:['fb-whatsapp']}};
 const field=v=>Array.isArray(v)?{arrayValue:{values:v.map(x=>({stringValue:x}))}}:{stringValue:v};
 const doc=u=>({fields:Object.fromEntries(Object.entries(u).map(([k,v])=>[k,field(v)]))});
 const tabsCatalog=[['agenda-teste','tools/agenda-teste/index.html'],['chat-123','tools/chat/index.html'],[TAB_ID,'tools/fb-sac/index.html'],['falsa','tools/fb-sac-velho/index.html']];
 const calls=[];let tabsFail=true;
 const oldFetch=globalThis.fetch;
 globalThis.fetch=async(url,opt)=>{
  url=String(url);
  if(url==='https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'fixture'}]});
  calls.push(url);
  const auth=opt?.headers?.Authorization||'';
  const sub=JSON.parse(Buffer.from(auth.split('.')[1]||'e30','base64url').toString()).sub;
  for(const [project,users] of [[PORTAL_PROJECT,portalUsers],[TEST_PROJECT,testUsers]]){
   const base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/';
   if(url.startsWith(base+'users/')){
    const uid=decodeURIComponent(url.slice((base+'users/').length));
    // A pessoa só lê o próprio cadastro (como nas regras do portal).
    if(uid!==sub)return new Response('{}',{status:403});
    return users[uid]?Response.json(doc(users[uid])):new Response('{}',{status:404});
   }
   if(project===PORTAL_PROJECT&&url===base+'tabs?pageSize=300'){
    if(tabsFail)return new Response('{}',{status:503});
    return Response.json({documents:tabsCatalog.map(([id,u])=>({name:'projects/'+project+'/databases/(default)/documents/tabs/'+id,fields:{url:{stringValue:u},label:{stringValue:'Aba'}}}))});
   }
  }
  throw Error('Chamada externa bloqueada no teste: '+url);
 };
 const me=async(uid,project,origin,changes)=>{const r=await worker.fetch(new Request('https://worker.example/api/me',{headers:{Origin:origin,Authorization:'Bearer '+jwt(uid,project,changes)}}),env);return {status:r.status,data:await r.json()};};
 const row=uid=>sql.prepare('SELECT role,active FROM wa_access WHERE uid=?').get(uid)||null;
 try{
  // Catálogo de abas fora do ar: membro não entra (falha fechada) e nada é gravado.
  assert.equal((await me('p-membro',PORTAL_PROJECT,PORTAL_ORIGIN)).status,403);
  assert.equal(row('p-membro'),null);
  tabsFail=false;
  // Admin do portal entra sem precisar da aba e vira admin do FB SAC.
  let r=await me('p-admin',PORTAL_PROJECT,PORTAL_ORIGIN);
  assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.role,'admin');assert.equal(r.data.name,'Admin Fictício');
  assert.deepEqual({...row('p-admin')},{role:'admin',active:1});
  // Membro com a aba do FB SAC entra como atendente; gestor como gestão.
  r=await me('p-membro',PORTAL_PROJECT,PORTAL_ORIGIN);assert.equal(r.status,200);assert.equal(r.data.role,'agent');
  assert.deepEqual({...row('p-membro')},{role:'agent',active:1});
  r=await me('p-gestor',PORTAL_PROJECT,PORTAL_ORIGIN);assert.equal(r.status,200);assert.equal(r.data.role,'supervisor');
  // Sem a aba, pendente, bloqueado ou conta de cliente: não entra e não ganha linha.
  for(const uid of ['p-sem-aba','p-pendente','p-bloqueado','p-cliente','p-inexistente']){
   assert.equal((await me(uid,PORTAL_PROJECT,PORTAL_ORIGIN)).status,403,uid);assert.equal(row(uid),null,uid);
  }
  // Desligada à mão no FB SAC continua barrada e não é religada.
  assert.equal((await me('p-desligada',PORTAL_PROJECT,PORTAL_ORIGIN)).status,403);
  assert.deepEqual({...row('p-desligada')},{role:'agent',active:0});
  // Papel acompanha o portal: membro promovido a gestor passa a supervisor; tirar a aba corta na hora.
  assert.equal((await me('p-promovido',PORTAL_PROJECT,PORTAL_ORIGIN)).data.role,'agent');
  portalUsers['p-promovido'].role='gestor';
  assert.equal((await me('p-promovido',PORTAL_PROJECT,PORTAL_ORIGIN)).data.role,'supervisor');
  assert.equal(row('p-promovido').role,'supervisor');
  portalUsers['p-promovido'].tabs=['agenda-teste'];
  assert.equal((await me('p-promovido',PORTAL_PROJECT,PORTAL_ORIGIN)).status,403);
  // Admin que deixa de ser admin no portal deixa de ser admin no FB SAC.
  portalUsers['p-admin']={role:'membro',acesso:'ativo',tabs:[TAB_ID]};
  r=await me('p-admin',PORTAL_PROJECT,PORTAL_ORIGIN);assert.equal(r.data.role,'agent');assert.equal(row('p-admin').role,'agent');
  // Cada login só vale na sua tela: portal pela tela de teste e teste pela tela do portal são recusados.
  assert.equal((await me('p-membro',PORTAL_PROJECT,TEST_ORIGIN)).status,403);
  assert.equal((await me('teste-agente',TEST_PROJECT,PORTAL_ORIGIN)).status,403);
  assert.equal((await me('teste-agente',TEST_PROJECT,TEST_ORIGIN)).status,200);
  // Projeto desconhecido, emissor trocado ou token vencido: recusados.
  assert.equal((await me('p-membro','outro-projeto',PORTAL_ORIGIN)).status,403);
  assert.equal((await me('p-membro',PORTAL_PROJECT,PORTAL_ORIGIN,{iss:'https://securetoken.google.com/'+TEST_PROJECT})).status,403);
  assert.equal((await me('p-membro',PORTAL_PROJECT,PORTAL_ORIGIN,{exp:1})).status,403);
  // Origem estranha nem chega ao login.
  assert.equal((await me('p-membro',PORTAL_PROJECT,'https://estranho.example')).status,403);
  // O Worker só leu o próprio cadastro de cada pessoa e o catálogo de abas; o catálogo fica guardado por 1 min.
  const lidos=calls.filter(u=>u.includes('/projects/'+PORTAL_PROJECT+'/'));
  assert.ok(lidos.every(u=>/\/documents\/users\/p-[a-z-]+$/.test(u)||u.endsWith('/documents/tabs?pageSize=300')),lidos.join('\n'));
  assert.equal(lidos.filter(u=>u.endsWith('/tabs?pageSize=300')).length,2);
  // Sem o projeto do portal configurado, o login do portal não entra (o de teste continua).
  const envSem={...env,PORTAL_FIREBASE_PROJECT_ID:undefined,PORTAL_APP_ORIGIN:undefined};
  const r2=await worker.fetch(new Request('https://worker.example/api/me',{headers:{Origin:PORTAL_ORIGIN,Authorization:'Bearer '+jwt('p-gestor',PORTAL_PROJECT)}}),envSem);
  assert.equal(r2.status,403);
  const r3=await worker.fetch(new Request('https://worker.example/api/me',{headers:{Origin:TEST_ORIGIN,Authorization:'Bearer '+jwt('teste-agente',TEST_PROJECT)}}),envSem);
  assert.equal(r3.status,200);
  // A equipe do FB SAC passa a listar quem entrou pelo portal (para responsável e transferências).
  const team=sql.prepare('SELECT uid FROM wa_access WHERE active=1 ORDER BY uid').all().map(x=>x.uid);
  assert.deepEqual(team,['p-admin','p-gestor','p-membro','p-promovido','teste-agente']);
 }finally{globalThis.fetch=oldFetch;}
});
