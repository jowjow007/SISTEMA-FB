// Número de Atendimento pela Z-API (31/12/2026), primeira fase: ESPELHO, só recebimento.
//
// A Z-API conecta o número por QR code, como um aparelho a mais (o Digisac continua ligado e a equipe segue respondendo
// por lá). Cada mensagem que chega ou sai do número, inclusive a respondida pelo Digisac ou pelo celular ("notificar as
// enviadas por mim"), vem para cá e entra na conversa do Atendimento, a mesma do histórico importado do celular.
// Nesta fase nada sai pelo FB SAC: a conversa fica como estava (encerrada), não abre fila, não conta como "sem resposta"
// e a assistente virtual não entra. A equipe só consulta.
//
// Segurança:
//  - a Z-API não assina os avisos: o endereço leva um segredo derivado do token da instância (HMAC) e o corpo precisa
//    trazer o ID da instância certo;
//  - ZAPI_NUMERO (não é segredo) trava o número esperado: se outro celular ler o QR, nada é gravado;
//  - grupos, canais, listas de transmissão e status ficam de fora;
//  - anexos: a Z-API guarda só 30 dias, então o arquivo vai para o R2 do FB SAC logo na chegada (fila com novas tentativas).
// Campos lidos com base no adaptador de Z-API do Rito (MIT; ver NOTICE.md) e na documentação da Z-API.
import {ATENDIMENTO} from './numeros.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), uuid=()=>crypto.randomUUID(), now=()=>Date.now();
export const ZAPI_URL='https://api.z-api.io';
export const zapiLigada=env=>/^[A-Za-z0-9]{10,64}$/.test(env.ZAPI_INSTANCE_ID||'')&&/^[A-Za-z0-9]{10,128}$/.test(env.ZAPI_TOKEN||'');
const MB=1048576;
// Celular do Brasil com e sem o 9 da frente (cópia da regra de inbox.js, sem importar a caixa inteira).
function phoneAlt(p){
 let m=/^55(\d\d)9([6-9]\d{7})$/.exec(p||'');if(m)return '55'+m[1]+m[2];
 m=/^55(\d\d)([6-9]\d{7})$/.exec(p||'');if(m)return '55'+m[1]+'9'+m[2];
 return null;
}

// Segredo do endereço do aviso: o mesmo cálculo é feito pela implantação (deploy_homologacao.py) ao cadastrar o
// endereço na Z-API. Trocar o token da instância troca o endereço; a próxima implantação recadastra.
export async function segredoZapi(env){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.ZAPI_TOKEN),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('fbsac-zapi-webhook')));
 return Array.from(sig,x=>x.toString(16).padStart(2,'0')).join('').slice(0,48);
}
function igual(a,b){
 if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;
 let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;
}

let pronto;
export async function ensureZapi(db){
 if(pronto===db)return;
 await stmt(db,'CREATE TABLE IF NOT EXISTS wa_zapi_estado (chave TEXT PRIMARY KEY, valor TEXT, em INTEGER NOT NULL)').run();
 pronto=db;
}
async function anota(db,chave,valor){
 await ensureZapi(db);
 await stmt(db,'INSERT INTO wa_zapi_estado VALUES (?,?,?) ON CONFLICT(chave) DO UPDATE SET valor=excluded.valor,em=excluded.em',chave,String(valor??'').slice(0,300),now()).run();
}
async function conta(db,chave){
 await ensureZapi(db);
 await stmt(db,"INSERT INTO wa_zapi_estado VALUES (?,'1',?) ON CONFLICT(chave) DO UPDATE SET valor=CAST(CAST(valor AS INTEGER)+1 AS TEXT),em=excluded.em",chave,now()).run();
}

const digitos=v=>String(v??'').replace(/\D/g,'');
const telefone=v=>{const s=String(v??'');if(/@(lid|g\.us|newsletter|broadcast)/i.test(s))return null;const d=digitos(s.split('@')[0]);return /^\d{10,15}$/.test(d)?d:null;};
const corta=(v,n)=>typeof v==='string'?v.slice(0,n):'';
const quando=v=>{const n=Number(v);if(!Number.isFinite(n)||n<=0)return now();return Math.min(n<1e12?n*1000:n,now());};
const https=v=>{try{const u=new URL(String(v||''));return u.protocol==='https:'&&!/^[\d.]+$|^\[/.test(u.hostname)?u.href:null;}catch{return null;}};
// Mesmo número com e sem o 9 do celular.
const mesmoNumero=(a,b)=>!!a&&!!b&&(a===b||phoneAlt(a)===b);

// Uma mensagem do aviso "Ao receber" (ReceivedCallback) no formato do FB SAC; null = fica de fora.
export function lerZapi(ev){
 if(!ev||typeof ev!=='object'||ev.type!=='ReceivedCallback')return null;
 if(ev.isGroup||ev.isNewsletter||ev.broadcast||ev.waitingMessage||ev.notification||ev.reaction)return null;
 const id=typeof ev.messageId==='string'&&/^[\w.:=+-]{4,128}$/.test(ev.messageId)?ev.messageId:null;
 const phone=telefone(ev.phone);
 if(!id||!phone)return null;
 const fromMe=ev.fromMe===true;
 let kind='unknown',body='',media=null;
 if(ev.text&&typeof ev.text.message==='string'){kind='text';body=ev.text.message;}
 else if(ev.image){kind='image';body=corta(ev.image.caption,4096);media={url:https(ev.image.imageUrl),mime:ev.image.mimeType};}
 else if(ev.audio){kind='audio';media={url:https(ev.audio.audioUrl),mime:ev.audio.mimeType};}
 else if(ev.video){kind='video';body=corta(ev.video.caption,4096);media={url:https(ev.video.videoUrl),mime:ev.video.mimeType};}
 else if(ev.document){kind='document';body=corta(ev.document.caption,4096);media={url:https(ev.document.documentUrl),mime:ev.document.mimeType,filename:corta(ev.document.fileName||ev.document.title,200)};}
 else if(ev.sticker){kind='sticker';media={url:https(ev.sticker.stickerUrl),mime:ev.sticker.mimeType};}
 else if(ev.location){const l=ev.location,lat=Number(l.latitude),lon=Number(l.longitude);kind='location';
  body=[corta(l.address,500),Number.isFinite(lat)&&Number.isFinite(lon)?'https://www.google.com/maps?q='+lat+','+lon:''].filter(Boolean).join(' · ');}
 else if(ev.contact){kind='contacts';body=[corta(ev.contact.displayName,200),...(Array.isArray(ev.contact.phones)?ev.contact.phones.slice(0,5).map(digitos):[])].filter(Boolean).join(' · ');}
 else if(ev.buttonsResponseMessage||ev.listResponseMessage){kind='button';body=corta(ev.buttonsResponseMessage?.message||ev.listResponseMessage?.title||ev.listResponseMessage?.message,4096);}
 else body='Tipo de mensagem que o sistema ainda não mostra. Veja no celular do Atendimento.';
 if(media&&!media.url)media=null;
 const nome=corta(fromMe?ev.chatName:(ev.senderName||ev.chatName),200).replace(/[<>\p{Cc}]/gu,'').trim();
 return {id,phone,fromMe,kind,body:String(body||'').slice(0,16000),media:media&&{url:media.url,mime:corta(media.mime,100),filename:media.filename||null},
  name:nome||null,at:quando(ev.momment),edit:ev.isEdit===true,conectado:telefone(ev.connectedPhone)};
}
const STATUS={SENT:'sent',RECEIVED:'delivered',READ:'read',PLAYED:'read'};
const ORDEM={pending:0,accepted:1,sent:2,delivered:3,read:4};

// Aviso que chega da Z-API: confere o segredo e a instância, grava o essencial e manda para a fila (a mesma do Meta).
export async function zapiWebhook(req,env,segredo,storeEvent){
 if(req.method!=='POST')return new Response('Method',{status:405});
 if(env.STAGE!=='homologacao'||!zapiLigada(env))return new Response('Not configured',{status:503});
 if(!igual(segredo,await segredoZapi(env)))return new Response('Forbidden',{status:403});
 if(Number(req.headers.get('Content-Length'))>1024*1024)return new Response('Too large',{status:413});
 const raw=await req.arrayBuffer();if(raw.byteLength>1024*1024)return new Response('Too large',{status:413});
 let ev;try{ev=JSON.parse(new TextDecoder().decode(raw));}catch{return new Response('Bad request',{status:400});}
 if(!ev||typeof ev!=='object'||ev.instanceId!==env.ZAPI_INSTANCE_ID)return new Response('Forbidden',{status:403});
 const db=env.DB;await ensureZapi(db);
 if(ev.type==='ConnectedCallback'){await anota(db,'conexao','conectado');await anota(db,'numero_conectado',telefone(ev.phone)||'');return new Response('OK');}
 if(ev.type==='DisconnectedCallback'){await anota(db,'conexao','desconectado');await anota(db,'desconexao',corta(ev.error,200));return new Response('OK');}
 if(ev.type==='MessageStatusCallback'){
  const ids=(Array.isArray(ev.ids)?ev.ids:[]).filter(x=>typeof x==='string'&&/^[\w.:=+-]{4,128}$/.test(x)).slice(0,50);
  const st=STATUS[ev.status];if(!ids.length||!st||ev.isGroup)return new Response('Ignored');
  return storeEvent(env,raw,{object:'zapi',status:{ids,status:st}});
 }
 const m=lerZapi(ev);
 if(!m){if(ev.type==='ReceivedCallback'&&!ev.isGroup&&!ev.broadcast&&!ev.isNewsletter&&!telefone(ev.phone))await conta(db,'sem_numero');return new Response('Ignored');}
 // Celular errado lendo o QR: não grava nada (só anota para o diagnóstico).
 const esperado=digitos(env.ZAPI_NUMERO);
 if(esperado&&m.conectado&&!mesmoNumero(m.conectado,esperado)){await anota(db,'numero_errado',m.conectado);return new Response('Ignored');}
 await anota(db,'ultimo_aviso',new Date().toISOString());
 return storeEvent(env,raw,{object:'zapi',message:m});
}

// Contato do Atendimento: o número pode vir com ou sem o 9; usa o cadastro que já tem conversa no Atendimento
// (a do histórico importado), senão o que existir, senão o número como veio.
async function numeroDoContato(db,phone){
 const alt=phoneAlt(phone);
 const r=await stmt(db,`SELECT ct.phone FROM wa_contacts ct LEFT JOIN wa_conversations c ON c.contact_id=ct.id AND c.phone_number_id=?
  WHERE ct.phone IN (?,?) ORDER BY (c.id IS NOT NULL) DESC,(ct.phone=?) DESC LIMIT 1`,ATENDIMENTO,phone,alt||phone,phone).first();
 return r?.phone||phone;
}
// Grava uma mensagem do espelho. Devolve o id da mensagem gravada com anexo (para a fila baixar), ou null.
export async function persistZapi(db,m){
 const phone=await numeroDoContato(db,m.phone),alt=phoneAlt(phone);
 const provider='zapi.'+m.id;
 // Já veio pelo backup do celular (mesmo código de mensagem) ou já foi gravada: só a edição atualiza o texto.
 const ja=await stmt(db,'SELECT id FROM wa_messages WHERE provider_id IN (?,?,?)',provider,'hist.at.'+phone+'.'+m.id,'hist.at.'+(alt||phone)+'.'+m.id).first();
 if(ja){
  if(m.edit&&m.kind==='text'&&m.body)await stmt(db,"UPDATE wa_messages SET body=? WHERE provider_id=? AND kind='text'",(m.body+' (editada)').slice(0,16000),provider).run();
  return null;
 }
 if(m.edit)return null;
 const id=uuid(),cid=uuid(),vid=uuid();
 await db.batch([
  stmt(db,'INSERT INTO wa_contacts(id,phone,name) VALUES (?,?,?) ON CONFLICT(phone) DO NOTHING',cid,phone,m.name||phone),
  // Espelho: conversa nova nasce encerrada e a existente fica como está; só sobe na lista.
  stmt(db,`INSERT INTO wa_conversations(id,contact_id,phone_number_id,status,ai_paused,last_inbound,updated_at)
   SELECT ?,id,?,'resolved',1,?,? FROM wa_contacts WHERE phone=?
   ON CONFLICT(contact_id,phone_number_id) DO UPDATE SET updated_at=max(updated_at,excluded.updated_at),
   last_inbound=CASE WHEN excluded.last_inbound IS NULL THEN last_inbound ELSE max(coalesce(last_inbound,0),excluded.last_inbound) END`,
   vid,ATENDIMENTO,m.fromMe?null:m.at,m.at,phone),
  stmt(db,`INSERT INTO wa_messages(id,conversation_id,provider_id,direction,kind,body,media_id,created_at,status)
   SELECT ?,c.id,?,?,?,?,?,?,? FROM wa_conversations c JOIN wa_contacts t ON c.contact_id=t.id WHERE t.phone=? AND c.phone_number_id=?
   ON CONFLICT(provider_id) DO NOTHING`,
   id,provider,m.fromMe?'out':'in',m.kind,m.body,m.media?'zapi:'+(String(m.media.mime||'').split(';')[0].trim().toLowerCase().replace(/[^\w.+\/-]/g,'')||'-')+' '+m.media.url:null,m.at,m.fromMe?'sent':'received',phone,ATENDIMENTO)
 ]);
 const gravada=await stmt(db,'SELECT id FROM wa_messages WHERE provider_id=?',provider).first();
 if(gravada&&m.media){
  await stmt(db,'CREATE TABLE IF NOT EXISTS wa_media_pending (message_id TEXT PRIMARY KEY, filename TEXT, attempts INTEGER NOT NULL DEFAULT 0, last_at INTEGER, last_error TEXT)').run();
  await stmt(db,'INSERT INTO wa_media_pending(message_id,filename) VALUES (?,?) ON CONFLICT(message_id) DO NOTHING',gravada.id,m.media.filename).run();
  return gravada.id;
 }
 return null;
}
// Status de entrega das mensagens que saíram do número (Digisac/celular): só avança (enviada → entregue → lida).
export async function statusZapi(db,s){
 for(const id of s.ids){
  const r=await stmt(db,"SELECT status FROM wa_messages WHERE provider_id=? AND direction='out'",'zapi.'+id).first();
  if(r&&(ORDEM[s.status]??-1)>(ORDEM[r.status]??-1))await stmt(db,"UPDATE wa_messages SET status=? WHERE provider_id=? AND direction='out'",s.status,'zapi.'+id).run();
 }
}
// Chamado pela fila: grava e pede o download dos anexos.
export async function processZapi(env,stored){
 if(stored.status)return statusZapi(env.DB,stored.status);
 if(!stored.message)return;
 const mid=await persistZapi(env.DB,stored.message);
 if(mid&&env.INBOUND_QUEUE)await env.INBOUND_QUEUE.send({media:mid});
}

// Baixa um anexo do espelho (endereço da Z-API, válido por 30 dias) e guarda no R2. Chamado por storeInbound.
export async function arquivoZapi(url,fetcher=fetch){
 const href=https(url);if(!href)throw Object.assign(new Error('bad_url'),{code:'bad_url'});
 const r=await fetcher(href,{redirect:'follow',signal:AbortSignal.timeout(90000),headers:{'User-Agent':'FB-SAC/1.0'}});
 if(!r.ok)throw Object.assign(new Error('zapi_file_'+r.status),{code:'zapi_file_'+r.status});
 if(Number(r.headers.get('Content-Length'))>100*MB)throw Object.assign(new Error('too_large'),{code:'too_large'});
 return r;
}

// Diagnóstico (administração): situação na Z-API e o que chegou. Nunca devolve token nem conteúdo de mensagem.
export async function zapiCheck(env,fetcher=fetch){
 const db=env.DB;await ensureZapi(db);
 const estado=Object.fromEntries((await stmt(db,'SELECT chave,valor,em FROM wa_zapi_estado').all()).results.map(r=>[r.chave,{valor:r.valor,em:r.em}]));
 const n=await stmt(db,`SELECT count(*) AS total,coalesce(sum(direction='in'),0) AS recebidas,coalesce(sum(direction='out'),0) AS enviadas,max(created_at) AS ultima
  FROM wa_messages WHERE provider_id LIKE 'zapi.%'`).first();
 let zapi=null;
 if(zapiLigada(env)){
  try{
   const r=await fetcher(ZAPI_URL+'/instances/'+encodeURIComponent(env.ZAPI_INSTANCE_ID)+'/token/'+encodeURIComponent(env.ZAPI_TOKEN)+'/status',
    {headers:env.ZAPI_CLIENT_TOKEN?{'Client-Token':env.ZAPI_CLIENT_TOKEN}:{},redirect:'error',signal:AbortSignal.timeout(15000)});
   const d=await r.json().catch(()=>({}));
   zapi={http:r.status,conectado:d.connected===true,celularOnline:d.smartphoneConnected===true,detalhe:corta(d.error,120)};
  }catch{zapi={erro:'Z-API não respondeu'};}
 }
 return {ligada:zapiLigada(env),modo:'espelho (só recebimento)',numeroEsperado:digitos(env.ZAPI_NUMERO)||null,zapi,estado,
  mensagens:{total:Number(n?.total||0),recebidas:Number(n?.recebidas||0),enviadas:Number(n?.enviadas||0),ultima:n?.ultima||null}};
}
