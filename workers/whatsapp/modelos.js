// Modelos de mensagem aprovados pela Meta (31/12/2026): único jeito de escrever para quem não falou nas últimas 24 h.
// Os textos são criados e aprovados no Gerenciador do WhatsApp; aqui só se lista os aprovados, preenche os campos e envia.
// Sai sempre por clique de uma pessoa, uma conversa por vez (sem campanha nem envio em massa). A Meta cobra por envio.
import {WABA_ID} from './meta-check.js';
import {sendTemplate} from './send.js';
const response=(value,status=200)=>({status,value}), error=(message,status=400)=>response({error:message},status);
const CAMPO=/\{\{\s*([A-Za-z0-9_]{1,40})\s*\}\}/g;
export const campos=t=>[...new Set([...String(t||'').matchAll(CAMPO)].map(m=>m[1]))];
export const preencher=(t,v)=>String(t).replace(CAMPO,(_,k)=>v[k]??'');
// Só modelos simples: texto no corpo, com ou sem título, rodapé e botões fixos. Os outros a tela não saberia preencher.
export function modeloSimples(t){
 if(t?.status!=='APPROVED'||!['UTILITY','MARKETING'].includes(t.category)||!/^[a-z0-9_]{1,512}$/.test(t.name||'')||!/^[A-Za-z]{2,3}(_[A-Za-z]{2,4})?$/.test(t.language||''))return null;
 const comps=Array.isArray(t.components)?t.components:[],um=k=>comps.find(c=>c?.type===k),corpo=um('BODY')?.text,titulo=um('HEADER'),rodape=um('FOOTER')?.text||'',botoes=um('BUTTONS')?.buttons||[];
 if(typeof corpo!=='string'||!corpo.trim()||comps.some(c=>!['BODY','HEADER','FOOTER','BUTTONS'].includes(c?.type)))return null;
 if(titulo&&(titulo.format!=='TEXT'||campos(titulo.text).length))return null;
 if(botoes.some(b=>!['QUICK_REPLY','URL','PHONE_NUMBER'].includes(b?.type)||campos(b.url).length))return null;
 return {nome:t.name,idioma:t.language,categoria:t.category,titulo:titulo?.text||'',corpo,rodape,campos:campos(corpo)};
}
let guardado=null;
export async function listarModelos(env,fetcher=fetch,novo=false){
 if(!novo&&guardado&&guardado.token===env.META_ACCESS_TOKEN&&Date.now()-guardado.em<120000)return guardado.itens;
 const v=/^v\d+\.\d+$/.test(env.META_API_VERSION||'')?env.META_API_VERSION:'v27.0';
 const r=await fetcher('https://graph.facebook.com/'+v+'/'+WABA_ID+'/message_templates?fields=name,status,category,language,components&limit=200',{headers:{Authorization:'Bearer '+env.META_ACCESS_TOKEN},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok)throw Error('modelos_'+r.status);
 const itens=((await r.json()).data||[]).map(modeloSimples).filter(Boolean).sort((a,b)=>a.nome.localeCompare(b.nome));
 guardado={token:env.META_ACCESS_TOKEN,em:Date.now(),itens};return itens;
}
export async function modelosApi(env,fetcher=fetch){
 if(env.STAGE!=='homologacao'||env.META_SEND_ENABLED!=='true'||!env.META_ACCESS_TOKEN)return error('O envio pelo WhatsApp ainda não está ligado.',503);
 try{return response({items:await listarModelos(env,fetcher,true)});}catch{return error('A Meta não respondeu a lista de modelos. Tente de novo em instantes.',502);}
}
export async function enviarModelo(db,env,u,c,b,fetcher=fetch){
 let itens;try{itens=await listarModelos(env,fetcher);}catch{return {error:'A Meta não respondeu a lista de modelos. Tente de novo em instantes.',status:502};}
 const m=itens.find(x=>x.nome===b?.nome&&x.idioma===b?.idioma);if(!m)return {error:'Esse modelo não está mais aprovado. Atualize a lista.',status:409};
 const v={};
 for(const k of m.campos){
  // regra da Meta: o valor não pode ter quebra de linha, tabulação nem mais de 4 espaços seguidos
  const x=typeof b.valores?.[k]==='string'?b.valores[k].replace(/\s+/g,' ').trim():'';
  if(!x||x.length>300)return {error:'Preencha todos os campos do modelo (até 300 letras cada).',status:400};
  v[k]=x;
 }
 const texto=[m.titulo?'*'+m.titulo+'*':'',preencher(m.corpo,v),m.rodape?'_'+m.rodape+'_':''].filter(Boolean).join('\n');
 if(texto.length>4096)return {error:'A mensagem ficou longa demais.',status:400};
 const numerado=m.campos.every(k=>/^\d+$/.test(k)),ordem=numerado?[...m.campos].sort((a,z)=>a-z):m.campos;
 const template={name:m.nome,language:{code:m.idioma},...(ordem.length?{components:[{type:'body',parameters:ordem.map(k=>({type:'text',...(numerado?{}:{parameter_name:k}),text:v[k]}))}]}:{})};
 return sendTemplate(db,env,u,c,{requestId:b.requestId,texto,template},fetcher);
}
