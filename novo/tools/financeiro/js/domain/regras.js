// Regras de classificação automática. Uma regra apenas SUGERE; o usuário confirma antes de gravar.

import * as db from '../lib/db.js';
import { norm, onlyDigits, uid } from '../lib/util.js';
import { nowISO } from '../lib/dates.js';

export const CAMPOS = {
  descricao: 'Descrição / histórico',
  tipoOriginal: 'Tipo da transação (arquivo)',
  documento: 'CPF/CNPJ',
  pessoa: 'Cliente ou fornecedor',
  valor: 'Valor (R$)',
  sinal: 'Direção (entrada/saída)',
  conta: 'Conta financeira',
  fonte: 'Origem do dado',
};
export const OPERADORES = {
  contem: 'contém', nao_contem: 'não contém', igual: 'é igual a', comeca: 'começa com', termina: 'termina com',
  maior: 'maior que', menor: 'menor que',
};
export const TRATAR = { receita: 'Receita', despesa: 'Despesa', transferencia: 'Transferência entre contas', ignorar: 'Ignorar (não lançar)' };

function avalia(cond, e) {
  const op = cond.op;
  let alvo;
  switch (cond.campo) {
    case 'descricao': alvo = norm(e.descricao); break;
    case 'tipoOriginal': alvo = norm(e.tipoOriginal); break;
    case 'documento': alvo = onlyDigits(e.documento); break;
    case 'pessoa': return op === 'igual' ? e.pessoaId === cond.valor : op === 'nao_contem' ? e.pessoaId !== cond.valor : e.pessoaId === cond.valor;
    case 'conta': return op === 'igual' ? e.contaId === cond.valor : e.contaId !== cond.valor;
    case 'fonte': alvo = norm(e.fonte); break;
    case 'sinal': return (cond.valor === 'entrada' && e.valor > 0) || (cond.valor === 'saida' && e.valor < 0);
    case 'valor': {
      const v = Math.abs(e.valor || 0), ref = Math.round(Number(String(cond.valor).replace(/\./g, '').replace(',', '.')) * 100);
      if (op === 'maior') return v > ref;
      if (op === 'menor') return v < ref;
      return v === ref;
    }
    default: return false;
  }
  const val = cond.campo === 'documento' ? onlyDigits(cond.valor) : norm(cond.valor);
  if (!val) return false;
  switch (op) {
    case 'contem': return alvo.includes(val);
    case 'nao_contem': return !alvo.includes(val);
    case 'igual': return alvo === val;
    case 'comeca': return alvo.startsWith(val);
    case 'termina': return alvo.endsWith(val);
    default: return false;
  }
}

/**
 * Aplica as regras ativas (por prioridade) a uma entrada.
 * @param {{descricao,valor,tipoOriginal?,documento?,pessoaId?,contaId?,fonte?}} e
 */
export function aplicarRegras(e, regras = null) {
  const lista = (regras || db.all('regras')).filter(r => r.ativa !== false).sort((a, b) => (a.prioridade ?? 100) - (b.prioridade ?? 100));
  for (const r of lista) {
    if (!r.condicoes?.length) continue;
    if (r.condicoes.every(c => avalia(c, e))) {
      // A categoria precisa ser compatível com a direção do valor.
      const cat = r.acao?.categoriaId ? db.get('categorias', r.acao.categoriaId) : null;
      if (cat && r.acao.tratarComo !== 'transferencia') {
        if (e.valor > 0 && cat.tipo === 'despesa' && r.acao.tratarComo !== 'despesa') continue;
        if (e.valor < 0 && cat.tipo === 'receita' && r.acao.tratarComo !== 'receita') continue;
      }
      return { regra: r, acao: r.acao };
    }
  }
  return null;
}

export function descreverRegra(r) {
  const conds = (r.condicoes || []).map(c => {
    let v = c.valor;
    if (c.campo === 'pessoa') v = db.get('pessoas', c.valor)?.nome || '?';
    if (c.campo === 'conta') v = db.get('contas', c.valor)?.nome || '?';
    return `${CAMPOS[c.campo] || c.campo} ${OPERADORES[c.op] || c.op} “${v}”`;
  }).join(' e ');
  const a = r.acao || {};
  let acao = TRATAR[a.tratarComo] || '';
  if (a.categoriaId) acao += ` · ${db.get('categorias', a.categoriaId)?.nome || '?'}`;
  if (a.contaDestinoId) acao += ` · destino ${db.get('contas', a.contaDestinoId)?.nome || '?'}`;
  if (a.pessoaId) acao += ` · ${db.get('pessoas', a.pessoaId)?.nome || '?'}`;
  return { conds, acao };
}

export async function salvarRegra(r) {
  if (!r.nome?.trim()) throw new db.ValidationError('Dê um nome à regra.');
  if (!r.condicoes?.length) throw new db.ValidationError('Inclua ao menos uma condição.');
  for (const c of r.condicoes) if (c.campo !== 'sinal' && c.campo !== 'pessoa' && c.campo !== 'conta' && !String(c.valor ?? '').trim()) throw new db.ValidationError('Preencha o valor de todas as condições.');
  if (!r.acao?.tratarComo) throw new db.ValidationError('Escolha o que fazer com as movimentações encontradas.');
  if ((r.acao.tratarComo === 'receita' || r.acao.tratarComo === 'despesa') && !r.acao.categoriaId) throw new db.ValidationError('Escolha a categoria.');
  if (r.acao.tratarComo === 'transferencia' && !r.acao.contaDestinoId) throw new db.ValidationError('Escolha a conta de destino/origem da transferência.');
  const v = { id: r.id || uid('rg'), empresaId: r.empresaId || db.getContext().empresaId, nome: r.nome.trim(), condicoes: r.condicoes, acao: r.acao, prioridade: Number(r.prioridade) || 100, ativa: r.ativa !== false, usos: r.usos || 0, criadoEm: r.criadoEm || nowISO(), atualizadoEm: nowISO() };
  await db.put('regras', v, { perm: 'regra.editar', acao: r.id ? 'Edição de regra de classificação' : 'Criação de regra de classificação' });
  return v;
}
