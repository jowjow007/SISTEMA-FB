const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
export function tokens(text){
  return [...new Set(String(text).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[])].filter(t=>!['para','como','com','por','que','uma','dos','das','sobre','isso','essa','este','qual','mais'].includes(t)).slice(0,32);
}
export function rankKnowledge(query,rows){
  const words=tokens(query);
  return rows.map(r=>{const set=new Set(tokens(r.text));return {...r,score:words.filter(w=>set.has(w)).length};}).filter(r=>r.score>0).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,5);
}
export async function retrieve(db,clientId,query){
  // Filter in SQL before text enters model context. Unknown clients see only institutional knowledge.
  const rows=(await stmt(db,`SELECT id,text,source_ref FROM wa_knowledge WHERE state='validated' AND
   ((scope='institutional' AND client_id IS NULL) OR (scope='client' AND client_id=?))
   ORDER BY id LIMIT 500`,clientId||null).all()).results;
  return rankKnowledge(query,rows);
}
export function aiEnabled(env,c){
  return env.STAGE==='homologacao'&&env.AI_DRAFT_ENABLED==='true'&&
  !!env.META_PHONE_NUMBER_ID&&c.phone_number_id===env.META_PHONE_NUMBER_ID&&
  (env.TEST_RECIPIENTS||'').split(',').map(x=>x.trim()).includes(c.phone);
}
// Local-only preparation: do not transmit legal conversations or knowledge to any model/provider.
export async function generateDraft(db,env,c){
  if(!aiEnabled(env,c))return {error:'Rascunho local desativado ou contato fora da lista de teste',status:403};
  const inboundCount=(await stmt(db,"SELECT count(*) AS n FROM wa_messages WHERE conversation_id=? AND direction='in'",c.id).first()).n;
  const latest=await stmt(db,"SELECT id,body FROM wa_messages WHERE conversation_id=? AND direction='in' ORDER BY created_at DESC,id DESC LIMIT 1",c.id).first();
  if(!latest)return {error:'Nenhuma mensagem recebida',status:409};
  const refs=await retrieve(db,c.client_id,latest.body);
  return {body:'Olá! Recebemos sua mensagem. Nossa equipe vai conferir as informações e encaminhar ao profissional responsável. Retornaremos assim que possível.',contextId:latest.id,inboundCount,sourceIds:refs.map(r=>r.id)};
}
