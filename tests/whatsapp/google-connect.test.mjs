import test from 'node:test';
import assert from 'node:assert/strict';
import {createGoogleConnection,SCOPES,MARKER,FOLDER_NAME,CALENDAR_NAME} from '../../tools/whatsapp/google-connect.js';
const folder='folder-123456789',agenda='test@group.calendar.google.com';
const f={id:folder,name:FOLDER_NAME,mimeType:'application/vnd.google-apps.folder',appProperties:{fbSac:MARKER}},c={id:agenda,summary:CALENDAR_NAME,description:MARKER};
test('Google: scopes estreitos, pasta e agenda marcadas, sem dados reais',async()=>{
 const calls=[];
 const conn=createGoogleConnection('fixture',async(url,opts)=>{
  calls.push({url,opts});assert.equal(opts.headers.Authorization,'Bearer fixture');assert.equal(opts.redirect,'error');assert.ok(url.startsWith('https://www.googleapis.com/'));assert.ok(!url.includes('fixture'));
  if(url.includes('/upload/')){assert.match(opts.body,/Nenhum dado de cliente/);return Response.json({id:'file'});}
  if(url.includes('/events?')){if(opts.method==='POST'){const b=JSON.parse(opts.body);assert.equal(b.attendees,undefined);assert.match(url,/sendUpdates=none/);assert.equal(b.extendedProperties.private.fbSac,MARKER);assert.equal(Date.parse(b.end.dateTime)-Date.parse(b.start.dateTime),1800000);return Response.json({id:'event'});} assert.ok(url.includes('privateExtendedProperty'));return Response.json({items:[]});}
  if(url.includes('/calendars'))return Response.json(c);
  if(opts.method==='POST')return Response.json(f);
  if(url.includes('/files?')){assert.ok(new URL(url).searchParams.get('q').includes(MARKER));return Response.json({files:[]});}
  return Response.json(f);
 });
 assert.deepEqual(SCOPES,['https://www.googleapis.com/auth/drive.file','https://www.googleapis.com/auth/calendar.app.created']);
 assert.equal(await conn.createFolder(),folder);assert.equal(await conn.createCalendar(),agenda);
 await conn.listFiles(folder);await conn.createTestFile(folder);await conn.listEvents(agenda);await conn.createTestEvent(agenda,new Date(Date.now()+86400000).toISOString().slice(0,16));
 const total=calls.length;await assert.rejects(conn.listEvents('primary'));await assert.rejects(conn.listFiles('https://example.com'));assert.equal(calls.length,total);
});
test('Google: recurso não marcado bloqueia leitura e escrita',async()=>{
 let calls=0;const conn=createGoogleConnection('fixture',async()=>{calls++;return Response.json({id:folder,name:'Clientes',mimeType:'application/vnd.google-apps.folder'});});
 await assert.rejects(conn.createTestFile(folder),/não pertence/);await assert.rejects(conn.listFiles(folder),/não pertence/);await assert.rejects(conn.listEvents(agenda),/não pertence/);assert.equal(calls,3);
});
