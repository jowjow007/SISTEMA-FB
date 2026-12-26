import test from 'node:test';
import assert from 'node:assert/strict';
import {metaCheck,PHONE_ID,APP_ID,WABA_ID} from '../../workers/whatsapp/meta-check.js';
const BUSINESS='2144156482903223';
const db=expected=>({prepare(q){assert.match(q,/wamid/);return {bind(...args){assert.deepEqual(args,expected);return {first(){return {inbound:1,latest:Date.now()-1000,outbound:1,delivered:1};}};}};}});
const env={STAGE:'homologacao',META_PHONE_NUMBER_ID:PHONE_ID,META_API_VERSION:'v27.0',TEST_RECIPIENTS:'5500000000001',META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fixture',DB:db([PHONE_ID,'5500000000001'])};
const graph=(state={})=>async(url,o)=>{assert.equal(o.headers.Authorization,'Bearer fixture');assert.equal(o.redirect,'error');assert.ok(!url.includes('fixture'));return Response.json(url.endsWith('/subscribed_apps')?{data:[{whatsapp_business_api_data:{id:APP_ID}}]}:{id:PHONE_ID,health_status:{can_send_message:state.PHONE||'AVAILABLE',entities:Object.entries({PHONE_NUMBER:PHONE_ID,WABA:WABA_ID,BUSINESS,APP:APP_ID}).map(([entity_type,id])=>({entity_type,id,can_send_message:state[entity_type]||'AVAILABLE'}))}});};
test('Diagnóstico consulta somente os recursos Meta do número autorizado e omite credencial',async()=>{
 const calls=[];const g=graph();
 const result=await metaCheck(env,async(url,o)=>{calls.push(url);return g(url,o);});
 assert.equal(result.graph,'available');assert.equal(result.subscription,'confirmed');assert.equal(result.windowOpen,true);assert.equal(result.delivered,1);assert.equal(calls.length,2);assert.ok(!JSON.stringify(result).includes('fixture'));
 assert.ok(calls[0].includes(PHONE_ID)&&calls[1].includes(WABA_ID+'/subscribed_apps'));
});
test('Atendimento aberto: conta mensagens de todos os contatos do número; LIMITED ainda envia, BLOCKED não',async()=>{
 const open={...env,OPEN_INBOX:'true',TEST_RECIPIENTS:'',DB:db([PHONE_ID])};
 assert.equal((await metaCheck(open,graph())).configured,true);
 assert.equal((await metaCheck(open,graph({WABA:'LIMITED'}))).graph,'limited');
 assert.equal((await metaCheck(open,graph({BUSINESS:'BLOCKED'}))).graph,'blocked_or_unverified');
 assert.equal((await metaCheck(open,graph({PHONE:'BLOCKED'}))).graph,'blocked_or_unverified');
});
test('Sem credencial ou fora do número autorizado, não consulta Meta',async()=>{
 const forbidden=()=>{throw Error('Não chamar');};
 assert.equal((await metaCheck({...env,META_ACCESS_TOKEN:''},forbidden)).sending,false);
 assert.equal((await metaCheck({...env,META_PHONE_NUMBER_ID:'1462421340295416'},forbidden)).configured,false);
 assert.equal((await metaCheck({...env,TEST_RECIPIENTS:''},forbidden)).configured,false);
 const result=await metaCheck(env,async()=>Response.json({error:{}},{status:403}));assert.equal(result.graph,'unavailable');assert.equal(result.subscription,'unavailable');
});
