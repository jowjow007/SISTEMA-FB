import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {readMeta,sanitizedMeta,validSignature,withinWindow,textPayload} from '../../workers/whatsapp/meta.js';
import {persistInbound} from '../../workers/whatsapp/worker.js';
import {initialState,inbound,makeDraft,approve,sendDraft,take} from '../../tools/whatsapp/model.js';
const sample={entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'test'},contacts:[{wa_id:'5500000000000',profile:{name:'Fictício'}}],messages:[{from:'5500000000000',id:'wamid.test',type:'text',text:{body:'Olá'},timestamp:'1700000000'},{from:'5500000000000',id:'wamid.media',type:'document',document:{id:'media1',caption:'Arquivo'}}]}}]}]};
test('Meta: valida assinatura sobre bytes exatos e rejeita assinatura ausente',async()=>{const raw=new TextEncoder().encode(JSON.stringify(sample)),secret='dummy-only';const sig='sha256='+createHmac('sha256',secret).update(raw).digest('hex');assert.equal(await validSignature(secret,raw,sig),true);assert.equal(await validSignature(secret,raw,'sha256='+'a'.repeat(64)),false);assert.equal(await validSignature('',raw,sig),false);});
test('Meta: filtra número e preserva ID de mídia',()=>{assert.equal(readMeta(sample,'other').length,0);const m=readMeta(sample,'test');assert.equal(m.length,2);assert.equal(m[1].mediaId,'media1');assert.equal(m[0].body,'Olá');});
test('Meta: janela e payload',()=>{assert.equal(withinWindow(100,101),true);assert.equal(withinWindow(100,86400100),false);assert.throws(()=>textPayload('123','x'));assert.equal(textPayload('5500000000000','Oi').type,'text');});
test('D1 schema e SQL de entrada: idempotência, histórico e anexos',async()=>{const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../../workers/whatsapp/migrations/0001.sql',import.meta.url),'utf8'));const db={prepare(query){return {bind(...args){return {run(){return sql.prepare(query).run(...args);}};}}},async batch(stmts){sql.exec('BEGIN');try{for(const st of stmts)st.run();sql.exec('COMMIT');}catch(e){sql.exec('ROLLBACK');throw e;}}};const [m,media]=readMeta(sample,'test');await persistInbound(db,m,'test');await persistInbound(db,m,'test');await persistInbound(db,media,'test');assert.equal(sql.prepare('SELECT count(*) AS n FROM wa_messages').get().n,2);assert.equal(sql.prepare('SELECT count(*) AS n FROM wa_conversations').get().n,1);assert.equal(sql.prepare("SELECT media_id FROM wa_messages WHERE provider_id='wamid.media'").get().media_id,'media1');});
test('Simulador: revisão independente e invalidação após nova mensagem',()=>{const c=initialState().conversations[0];take(c,'agent');assert.equal(c.paused,true);makeDraft(c,'agent');assert.equal(approve(c,'agent'),false);assert.equal(sendDraft(c),false);inbound(c,'nova mensagem');assert.equal(approve(c,'reviewer'),false);makeDraft(c,'agent');assert.equal(approve(c,'reviewer'),true);assert.equal(sendDraft(c),true);assert.equal(c.messages.at(-1).direction,'out');});

import {triagePreview} from '../../workers/whatsapp/sac.js';
test('Triagem local sinaliza prioridade sem aconselhamento ou envio',()=>{assert.equal(triagePreview('Audiência urgente').priority,'urgente');assert.equal(triagePreview('Reunião de condomínio').department,'condominial');assert.equal(triagePreview('Contrato de empresa').department,'empresarial');assert.equal(triagePreview('Olá').department,'recepcao');assert.equal(triagePreview('Urgente').sending,false);});

import {intakeScenario} from '../../workers/whatsapp/operations.js';
test('Assistente usa somente cenários fixos, faz encaminhamento e não envia',()=>{for(const id of ['novo','urgente','existente','cobranca']){const s=intakeScenario(id);assert.equal(s.sending,false);assert.equal(s.mode,'synthetic');assert.ok(s.turns.length>=3);}assert.equal(intakeScenario('__proto__'),null);assert.equal(intakeScenario('real'),null);assert.equal(intakeScenario('urgente').priority,'urgente');});
test('Mensagem que a Meta não entrega guarda só o tipo informado, sem outro conteúdo',()=>{
 const p=u=>({entry:[{changes:[{field:'messages',value:{metadata:{phone_number_id:'1'},messages:[{id:'wamid.u',from:'5500000000001',timestamp:'1',type:'unsupported',unsupported:u,errors:[{code:131051}]}]}}]}]});
 const ler=u=>readMeta(sanitizedMeta(p(u),'1',null),'1')[0];
 assert.equal(ler({type:'video_note'}).kind,'unsupported');assert.equal(ler({type:'video_note'}).body,'Tipo informado pelo WhatsApp: video_note');
 assert.equal(ler(undefined).body,'');assert.equal(ler({type:'<b>x</b>'}).body,'');
});
