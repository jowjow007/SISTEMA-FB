import test from 'node:test';
import assert from 'node:assert/strict';
import {metaCheck,TEST_META_ID,TEST_APP_ID,TEST_WABA_ID,TEST_BUSINESS_ID} from '../../workers/whatsapp/meta-check.js';
const env={STAGE:'homologacao',META_PHONE_NUMBER_ID:TEST_META_ID,META_API_VERSION:'v27.0',TEST_RECIPIENTS:'5500000000001',META_SEND_ENABLED:'true',META_ACCESS_TOKEN:'fixture',DB:{prepare(q){assert.match(q,/wamid/);return {bind(...args){assert.deepEqual(args,[TEST_META_ID,'5500000000001']);return {first(){return {inbound:1,latest:Date.now()-1000,outbound:1,delivered:1};}};}};}}};
test('Diagnóstico consulta somente os recursos Meta de teste e omite credencial',async()=>{
 const calls=[];
 const result=await metaCheck(env,async(url,o)=>{calls.push(url);assert.equal(o.headers.Authorization,'Bearer fixture');assert.equal(o.redirect,'error');assert.ok(!url.includes('fixture'));return Response.json(url.endsWith('/subscribed_apps')?{data:[{whatsapp_business_api_data:{id:TEST_APP_ID}}]}:{id:TEST_META_ID,health_status:{can_send_message:'AVAILABLE',entities:Object.entries({PHONE_NUMBER:TEST_META_ID,WABA:TEST_WABA_ID,BUSINESS:TEST_BUSINESS_ID,APP:TEST_APP_ID}).map(([entity_type,id])=>({entity_type,id,can_send_message:'AVAILABLE'}))}});});
 assert.equal(result.graph,'available');assert.equal(result.subscription,'confirmed');assert.equal(result.windowOpen,true);assert.equal(result.delivered,1);assert.equal(calls.length,2);assert.ok(!JSON.stringify(result).includes('fixture'));
});
test('Sem credencial ou fora do número autorizado, não consulta Meta',async()=>{
 const forbidden=()=>{throw Error('Não chamar');};
 assert.equal((await metaCheck({...env,META_ACCESS_TOKEN:''},forbidden)).sending,false);
 assert.equal((await metaCheck({...env,META_PHONE_NUMBER_ID:'123'},forbidden)).configured,false);
 const result=await metaCheck(env,async()=>Response.json({error:{}},{status:403}));assert.equal(result.graph,'unavailable');assert.equal(result.subscription,'unavailable');
});
