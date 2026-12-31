// Os dois números do escritório na API oficial (31/12/2026).
// Financeiro: META_PHONE_NUMBER_ID, e as conversas dele guardam esse ID.
// Atendimento: META_ATENDIMENTO_PHONE_ID (vazio enquanto não for registrado na Meta). As conversas dele continuam com a
// identificação 'atendimento', a mesma do histórico importado do celular: ao ligar, a mensagem nova cai na conversa antiga
// da pessoa e nada precisa ser convertido no banco. O ID da Meta só é usado para falar com a Meta.
export const ATENDIMENTO='atendimento';
const valido=v=>/^\d{5,20}$/.test(v||'');
export const atendimentoId=env=>valido(env.META_ATENDIMENTO_PHONE_ID)&&env.META_ATENDIMENTO_PHONE_ID!==env.META_PHONE_NUMBER_ID?env.META_ATENDIMENTO_PHONE_ID:'';
// ID da Meta por onde sai a mensagem desta conversa ('' = conversa que não sai pela Meta).
export function metaIdDe(env,numero){
 if(numero===ATENDIMENTO)return atendimentoId(env);
 return /^\d+$/.test(env.META_PHONE_NUMBER_ID||'')&&numero===env.META_PHONE_NUMBER_ID?env.META_PHONE_NUMBER_ID:'';
}
// Números que recebem: [ID da Meta, identificação guardada na conversa].
export const numerosMeta=env=>[[env.META_PHONE_NUMBER_ID,env.META_PHONE_NUMBER_ID],...(atendimentoId(env)?[[atendimentoId(env),ATENDIMENTO]]:[])];
