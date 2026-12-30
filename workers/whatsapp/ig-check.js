// Diagnóstico do Direct (29/12/2026): guarda só quantos avisos a Meta mandou, quando e o que o servidor fez com eles.
// Nunca guarda texto, nome, @ nem o número da pessoa. "formato" são só os nomes dos campos do aviso.
import {INSTAGRAM,igReceives,igSends} from './instagram.js';
const stmt=(db,q,...a)=>db.prepare(q).bind(...a), arr=v=>Array.isArray(v)?v:[];
const CRIAR='CREATE TABLE IF NOT EXISTS wa_ig_avisos (tipo TEXT PRIMARY KEY, total INTEGER NOT NULL, ultimo INTEGER NOT NULL, formato TEXT NOT NULL)';
const campos=o=>o&&typeof o==='object'&&!Array.isArray(o)?Object.keys(o).filter(k=>/^[a-z_]{1,40}$/.test(k)).slice(0,12).join(','):'';
export function classifica(payload,account,aceitas){
 const e=arr(payload?.entry),x=arr(e[0]?.messaging)[0]||arr(e[0]?.changes)[0]?.value,campo=arr(e[0]?.changes)[0]?.field;
 const formato=[campos(e[0]),/^[a-z_]{1,40}$/.test(campo||'')?'campo '+campo:'',campos(x),campos(x?.message)].filter(Boolean).join(' > ').slice(0,300);
 const daConta=e.some(i=>String(i?.id??'')===String(account)),itens=e.flatMap(i=>[...arr(i?.messaging),...arr(i?.changes).map(c=>c?.value)]);
 const tipo=aceitas?'aceito':!daConta?'outra_conta':itens.some(i=>i?.message?.is_echo)?'eco':itens.some(i=>i?.message)?'formato_diferente':'sem_mensagem';
 return {tipo,formato};
}
// Um registro que falha nunca atrapalha a mensagem. Aviso sem assinatura válida pode vir de qualquer um: no máximo 1 gravação a cada 30 s.
export async function anotaAviso(env,tipo,formato='',intervalo=0){
 try{
  const t=Date.now();await stmt(env.DB,CRIAR).run();
  await stmt(env.DB,'INSERT INTO wa_ig_avisos VALUES (?,1,?,?) ON CONFLICT(tipo) DO UPDATE SET total=total+1,ultimo=excluded.ultimo,formato=excluded.formato WHERE wa_ig_avisos.ultimo<=?',tipo,t,formato,t-intervalo).run();
 }catch{/* só diagnóstico */}
}
export async function igCheck(env,fetcher=fetch){
 const r={recebe:igReceives(env),chave:igSends(env),conta:'nao_consultada',codigo:null,assinatura:'nao_consultada',mensagens:0,avisos:[]};
 await stmt(env.DB,CRIAR).run();
 r.avisos=(await stmt(env.DB,'SELECT tipo,total,ultimo,formato FROM wa_ig_avisos ORDER BY ultimo DESC').all()).results;
 r.mensagens=(await stmt(env.DB,"SELECT count(*) AS n FROM wa_messages m JOIN wa_conversations c ON c.id=m.conversation_id WHERE c.phone_number_id=? AND m.direction='in'",INSTAGRAM).first())?.n||0;
 if(!r.chave)return r;
 const get=async path=>{const x=await fetcher('https://graph.facebook.com/'+env.META_API_VERSION+'/'+env.INSTAGRAM_ACCOUNT_ID+path,{headers:{Authorization:'Bearer '+env.INSTAGRAM_ACCESS_TOKEN},signal:AbortSignal.timeout(10000),redirect:'error'}),d=await x.json();return {ok:x.ok,d};};
 try{const {ok,d}=await get('?fields=username');r.conta=ok&&d.id===String(env.INSTAGRAM_ACCOUNT_ID)?'confirmada':ok?'outra':'recusada';if(!ok&&Number.isInteger(d.error?.code))r.codigo=d.error.code;}catch{r.conta='sem_resposta';}
 // A Meta não documenta esta consulta para o "login unificado": recusa aqui não quer dizer que a ligação está errada.
 try{const {ok,d}=await get('/subscribed_apps');r.assinatura=!ok?'sem_consulta':arr(d.data).some(a=>arr(a?.subscribed_fields).includes('messages'))?'confirmada':arr(d.data).length?'sem_messages':'nenhuma';}catch{r.assinatura='sem_resposta';}
 // O aplicativo enxerga as conversas do Direct? Só quantidade e data: sem texto, nome nem perfil. A tela mostra como mais uma linha da lista.
 const conversas=(total,ultimo,formato)=>r.avisos.push({tipo:'Conversas que a Meta mostra ao aplicativo',total,ultimo,formato});
 try{
  const {ok,d}=await get('/conversations?platform=instagram&fields=id,updated_time&limit=5'),lista=arr(d.data),datas=lista.map(c=>Date.parse(c?.updated_time)).filter(Number.isFinite);
  if(ok)conversas(lista.length,datas.length?Math.max(...datas):Date.now(),lista.length?'as mais recentes, no máximo 5':'consulta aceita, nenhuma conversa');
  else conversas(0,Date.now(),'recusada pela Meta, código '+(Number(d.error?.code)||'?')+'/'+(Number(d.error?.error_subcode)||0)+': '+String(d.error?.message||'').replace(/\d{5,}/g,'#').slice(0,160));
 }catch{conversas(0,Date.now(),'a Meta não respondeu');}
 return r;
}
