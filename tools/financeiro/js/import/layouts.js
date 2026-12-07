// Reconhecimento de layouts pelo CONTEÚDO (cabeçalhos), mapeamento de colunas e normalização.
// Campos ausentes ficam vazios — nada é inventado. Colunas não reconhecidas exigem mapeamento manual.

import { norm, onlyDigits, sha256 } from '../lib/util.js';
import { toCents, detectDecimalSeparator } from '../lib/money.js';
import { parseDate } from '../lib/dates.js';

const F = (label, tipo, sinonimos, extra = {}) => ({ label, tipo, sinonimos: sinonimos.map(norm), ...extra });

export const LAYOUTS = {
  asaas_cobrancas: {
    label: 'Relatório de cobranças (Asaas)',
    desc: 'Cobranças emitidas, recebidas, pendentes ou vencidas.',
    assinatura: ['situacao', 'vencimento', 'numeroFatura', 'formaPagamento', 'valorLiquido', 'tipoCobranca'],
    obrigatorios: ['asaasId', 'valor', 'vencimento', 'situacao'],
    campos: {
      asaasId: F('ID da cobrança', 'id', ['Identificador', 'ID', 'Id da cobrança', 'ID da cobrança', 'Código da cobrança', 'Cobrança']),
      idExterno: F('Identificador externo', 'text', ['Identificador externo', 'Referência externa', 'Referencia externa', 'External reference']),
      numeroFatura: F('Número da fatura', 'id', ['Número da fatura', 'Numero da fatura', 'Nº da fatura', 'Fatura', 'Nº fatura']),
      clienteNome: F('Nome do cliente', 'text', ['Nome', 'Cliente', 'Nome do cliente', 'Razão social', 'Pagador', 'Sacado']),
      documento: F('CPF ou CNPJ', 'doc', ['CPF ou CNPJ', 'CPF/CNPJ', 'CPF', 'CNPJ', 'Documento', 'CPF CNPJ']),
      email: F('E-mail', 'text', ['Email', 'E-mail']),
      descricao: F('Descrição', 'text', ['Descrição', 'Descricao', 'Histórico']),
      valor: F('Valor nominal', 'money', ['Valor', 'Valor nominal', 'Valor da cobrança', 'Valor cobrado']),
      valorOriginal: F('Valor original', 'money', ['Valor original']),
      valorLiquido: F('Valor líquido', 'money', ['Valor Líquido', 'Valor liquido', 'Valor líquido recebido']),
      valorRecebido: F('Valor recebido', 'money', ['Valor recebido', 'Valor pago']),
      taxa: F('Taxa', 'money', ['Taxa', 'Tarifa', 'Taxa Asaas']),
      formaPagamento: F('Forma de pagamento', 'text', ['Forma de pagamento', 'Tipo de pagamento', 'Meio de pagamento']),
      tipoCobranca: F('Tipo de cobrança', 'text', ['Tipo de cobrança', 'Tipo de cobranca']),
      situacao: F('Situação', 'text', ['Situação', 'Situacao', 'Status']),
      vencimento: F('Vencimento', 'date', ['Vencimento', 'Data de vencimento', 'Data vencimento']),
      vencimentoOriginal: F('Vencimento original', 'date', ['Vencimento original']),
      dataPagamento: F('Data de pagamento', 'date', ['Data de Pagamento', 'Data do pagamento', 'Pago em', 'Data pagamento']),
      dataConfirmacao: F('Data de confirmação', 'date', ['Data de confirmação', 'Data de confirmacao']),
      dataCredito: F('Data de crédito', 'date', ['Data de crédito', 'Data de credito', 'Data do crédito']),
      dataCreditoEstimada: F('Data estimada de crédito', 'date', ['Data estimada de crédito', 'Data estimada de credito', 'Previsão de crédito']),
      dataCriacao: F('Data de criação', 'date', ['Data de criação', 'Data de criacao', 'Criado em', 'Data de emissão']),
      parcela: F('Número da parcela', 'text', ['Parcela', 'Número da parcela', 'Nº da parcela', 'Nº parcela']),
      parcelamentoId: F('ID do parcelamento', 'id', ['Identificador do parcelamento', 'ID do parcelamento', 'Parcelamento']),
      numeroBoleto: F('Nosso número / boleto', 'text', ['Número do Boleto', 'Nosso número', 'Nosso numero']),
      grupos: F('Grupos', 'text', ['Grupos', 'Grupo']),
      usuario: F('Usuário Asaas', 'text', ['Usuário', 'Usuario']),
    },
  },
  asaas_extrato: {
    label: 'Extrato da conta Asaas',
    desc: 'Movimentações financeiras da conta: cobranças recebidas, tarifas, Pix e transferências.',
    assinatura: ['tipoTransacao', 'transacaoId', 'tipoLancamento', 'faturaCobranca', 'saldo'],
    obrigatorios: ['data', 'valor', 'descricao'],
    campos: {
      data: F('Data', 'date', ['Data', 'Data da transação', 'Data de lançamento']),
      transacaoId: F('ID da transação', 'id', ['Transação', 'Transacao', 'ID da transação', 'Identificador da transação']),
      tipoTransacao: F('Tipo de transação', 'text', ['Tipo de transação', 'Tipo de transacao', 'Tipo']),
      estornada: F('Transação estornada', 'text', ['Transação estornada', 'Transacao estornada', 'Estornada']),
      descricao: F('Descrição', 'text', ['Descrição', 'Descricao', 'Histórico']),
      valor: F('Valor', 'money', ['Valor']),
      saldo: F('Saldo', 'money', ['Saldo']),
      faturaParcelamento: F('Fatura do parcelamento', 'id', ['Fatura do parcelamento']),
      faturaCobranca: F('Fatura da cobrança', 'id', ['Fatura da cobrança', 'Fatura da cobranca', 'Cobrança', 'ID da cobrança']),
      notaFiscal: F('Nota fiscal', 'text', ['Nota fiscal']),
      wallet: F('Wallet', 'text', ['Wallet']),
      tipoLancamento: F('Crédito/Débito', 'text', ['Tipo do lançamento', 'Tipo do lancamento', 'Crédito/Débito', 'D/C']),
    },
  },
  asaas_clientes: {
    label: 'Cadastro de clientes (Asaas)',
    desc: 'Exportação de clientes/pagadores.',
    assinatura: ['documento', 'email', 'celular', 'cidade', 'endereco'],
    obrigatorios: ['nome'],
    proibidos: ['valor', 'vencimento'],
    campos: {
      asaasCustomerId: F('ID do cliente', 'id', ['Identificador', 'ID', 'ID do cliente']),
      nome: F('Nome', 'text', ['Nome', 'Razão social', 'Cliente']),
      documento: F('CPF ou CNPJ', 'doc', ['CPF ou CNPJ', 'CPF/CNPJ', 'CPF', 'CNPJ']),
      email: F('E-mail', 'text', ['Email', 'E-mail']),
      celular: F('Celular', 'text', ['Celular', 'Telefone celular']),
      fone: F('Telefone', 'text', ['Fone', 'Telefone']),
      cidade: F('Cidade', 'text', ['Cidade', 'Município']),
      endereco: F('Endereço', 'text', ['Endereço', 'Endereco', 'Logradouro']),
      idExterno: F('Identificador externo', 'text', ['Identificador externo', 'Referência externa']),
      grupos: F('Grupos', 'text', ['Grupos']),
      // campos usados apenas para descartar este layout
      valor: F('Valor', 'money', ['Valor']), vencimento: F('Vencimento', 'date', ['Vencimento']),
    },
  },
  meudinheiro: {
    label: 'Exportação do Meu Dinheiro (migração do histórico)',
    desc: 'Todos os lançamentos exportados do Meu Dinheiro: contas, categorias, contatos, centros, projetos, pendências.',
    assinatura: ['status', 'dataPrevista', 'dataEfetiva', 'valorPrevisto', 'valorEfetivo', 'contaTransferencia', 'idUnico', 'repeticao', 'dataCompetencia', 'metaEconomia'],
    obrigatorios: ['tipo', 'dataPrevista', 'valorPrevisto', 'conta'],
    campos: {
      tipo: F('Tipo (Receita/Despesa/Transferência)', 'text', ['Tipo']),
      status: F('Status', 'text', ['Status', 'Situação']),
      dataPrevista: F('Data prevista', 'date', ['Data prevista']),
      dataEfetiva: F('Data efetiva', 'date', ['Data efetiva']),
      vencFatura: F('Vencimento da fatura do cartão', 'date', ['Venc. Fatura', 'Vencimento da fatura']),
      valorPrevisto: F('Valor previsto', 'money', ['Valor previsto']),
      valorEfetivo: F('Valor efetivo', 'money', ['Valor efetivo']),
      descricao: F('Descrição', 'text', ['Descrição', 'Descricao']),
      categoria: F('Categoria', 'text', ['Categoria']),
      subcategoria: F('Subcategoria', 'text', ['Subcategoria']),
      conta: F('Conta', 'text', ['Conta']),
      contaTransferencia: F('Conta transferência', 'text', ['Conta transferência', 'Conta transferencia']),
      centro: F('Centro', 'text', ['Centro']),
      contato: F('Contato', 'text', ['Contato']),
      documento: F('CPF/CNPJ', 'doc', ['CPF/CNPJ']),
      razaoSocial: F('Razão social', 'text', ['Razão social', 'Razao social']),
      forma: F('Forma de pagamento', 'text', ['Forma']),
      projeto: F('Projeto', 'text', ['Projeto']),
      numeroDocumento: F('Nº do documento', 'text', ['N. Documento', 'Nº Documento', 'Número do documento']),
      observacoes: F('Observações', 'text', ['Observações', 'Observacoes']),
      dataCompetencia: F('Data de competência', 'date', ['Data competência', 'Data de competência']),
      idUnico: F('ID único', 'id', ['ID Único', 'ID Unico']),
      tags: F('Tags', 'text', ['Tags']),
      cartao: F('Cartão', 'text', ['Cartão', 'Cartao']),
      repeticao: F('Repetição', 'text', ['Repetição', 'Repeticao']),
      metaEconomia: F('Meta de economia', 'text', ['Meta de Economia']),
      dataCriacao: F('Data de criação', 'date', ['Data de criação', 'Data de criacao']),
    },
  },
  extrato_bancario: {
    label: 'Extrato bancário (planilha)',
    desc: 'Extrato de banco ou conta de pagamento em CSV/XLSX.',
    assinatura: ['historico', 'saldo', 'credito', 'debito', 'documentoBanco'],
    obrigatorios: ['data', 'descricao'],
    campos: {
      data: F('Data', 'date', ['Data', 'Data lançamento', 'Data do lançamento', 'Data de lançamento', 'Data movimento', 'Dt. lançamento', 'Data da transação', 'Dia']),
      descricao: F('Histórico / descrição', 'text', ['Histórico', 'Historico', 'Descrição', 'Descricao', 'Lançamento', 'Detalhes', 'Memo', 'Identificação']),
      historico: F('Histórico complementar', 'text', ['Histórico complementar', 'Complemento']),
      documentoBanco: F('Documento', 'text', ['Documento', 'Nº documento', 'Doc', 'Número do documento']),
      valor: F('Valor (com sinal)', 'money', ['Valor', 'Valor (R$)', 'Montante', 'Valor R$']),
      credito: F('Crédito (entradas)', 'money', ['Crédito', 'Credito', 'Entradas', 'Valor crédito', 'Créditos']),
      debito: F('Débito (saídas)', 'money', ['Débito', 'Debito', 'Saídas', 'Valor débito', 'Débitos']),
      dc: F('Indicador D/C', 'text', ['D/C', 'Tipo', 'Natureza', 'C/D']),
      saldo: F('Saldo', 'money', ['Saldo', 'Saldo (R$)', 'Saldo do dia']),
      idExterno: F('Identificador', 'id', ['ID', 'Identificador', 'FITID', 'Código da transação']),
    },
  },
};

function headerMatch(cell, campo) {
  const h = norm(cell);
  if (!h) return 0;
  if (campo.sinonimos.includes(h)) return 3;
  if (campo.sinonimos.some(s => s.length > 4 && (h.startsWith(s) || h === s.replace(/ /g, '')))) return 1;
  return 0;
}

/** Mapeia cabeçalhos para campos: cada coluna recebe no máximo um campo (melhor correspondência). */
export function autoMapear(headers, tipo) {
  const L = LAYOUTS[tipo];
  const map = {};
  const usados = new Set();
  const cands = [];
  for (const [key, campo] of Object.entries(L.campos)) {
    headers.forEach((h, ci) => { const s = headerMatch(h, campo); if (s) cands.push({ key, ci, s }); });
  }
  cands.sort((a, b) => b.s - a.s);
  for (const c of cands) {
    if (map[c.key] !== undefined || usados.has(c.ci)) continue;
    map[c.key] = c.ci; usados.add(c.ci);
  }
  return map;
}

/** Procura a linha de cabeçalho e o layout mais provável. */
export function detectar(rows) {
  let melhor = { tipo: null, linha: 0, score: 0, mapa: {} };
  const lim = Math.min(rows.length, 40);
  for (let li = 0; li < lim; li++) {
    const headers = rows[li].map(c => (typeof c === 'string' ? c : ''));
    if (headers.filter(Boolean).length < 2) continue;
    for (const [tipo, L] of Object.entries(LAYOUTS)) {
      const mapa = autoMapear(headers, tipo);
      const keys = Object.keys(mapa);
      if (L.proibidos && L.proibidos.some(k => keys.includes(k))) continue;
      let score = keys.length + L.assinatura.filter(k => keys.includes(k)).length * 3;
      const faltam = L.obrigatorios.filter(k => !keys.includes(k));
      if (tipo === 'extrato_bancario' && !keys.includes('valor') && !(keys.includes('credito') || keys.includes('debito'))) faltam.push('valor');
      score -= faltam.length * 4;
      if (score > melhor.score) melhor = { tipo, linha: li, score, mapa, faltam };
    }
  }
  if (!melhor.tipo) return null;
  const L = LAYOUTS[melhor.tipo];
  const max = Object.keys(L.campos).length + L.assinatura.length * 3;
  melhor.confianca = Math.max(0, Math.min(100, Math.round((melhor.score / Math.max(8, Math.min(max, 30))) * 100)));
  melhor.headers = rows[melhor.linha].map(c => String(c ?? ''));
  return melhor;
}
export function assinaturaCabecalho(headers) { return sha256(headers.map(norm).join('|')).slice(0, 16); }

// ---------- Normalização ----------
function texto(v) { return v === null || v === undefined ? '' : (typeof v === 'number' ? (Number.isInteger(v) ? String(v) : String(v)) : String(v).trim()); }
function idTexto(v) {
  if (v === null || v === undefined || v === '') return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v));
  const s = String(v).trim();
  if (/^\d+(\.\d+)?E\+?\d+$/i.test(s)) return String(Math.round(Number(s)));
  return s.replace(/\.0+$/, '');
}

/**
 * Converte as linhas de dados em registros normalizados.
 * @returns {{registros:Array, decimal:string|null}}
 */
export function normalizar(rows, linhaCabecalho, tipo, mapa) {
  const L = LAYOUTS[tipo];
  const dados = rows.slice(linhaCabecalho + 1);
  const decimais = {};
  for (const [key, ci] of Object.entries(mapa)) {
    if (L.campos[key]?.tipo === 'money') decimais[key] = detectDecimalSeparator(dados.map(r => r[ci]));
  }
  const registros = [];
  dados.forEach((r, i) => {
    if (!r || !r.some(c => c !== '' && c !== null && c !== undefined)) return;
    const rec = { _linha: linhaCabecalho + i + 2, _erros: [], _avisos: [], _raw: {} };
    for (const [key, ci] of Object.entries(mapa)) {
      const campo = L.campos[key];
      const v = r[ci];
      rec._raw[key] = v;
      if (campo.tipo === 'money') {
        if (v === '' || v === null || v === undefined) rec[key] = null;
        else { const c = toCents(v, { decimal: decimais[key] || undefined }); rec[key] = c; if (c === null) rec._erros.push(`${campo.label}: valor inválido “${v}”`); }
      } else if (campo.tipo === 'date') {
        if (v === '' || v === null || v === undefined) rec[key] = null;
        else { const d = parseDate(v); rec[key] = d; if (!d) rec._erros.push(`${campo.label}: data inválida “${v}”`); }
      } else if (campo.tipo === 'id') rec[key] = idTexto(v);
      else if (campo.tipo === 'doc') rec[key] = onlyDigits(v);
      else rec[key] = texto(v);
    }
    // Linhas de saldo (ex.: "Saldo Inicial" / "Saldo Final" do extrato Asaas) — registradas à parte.
    if (tipo === 'asaas_extrato' || tipo === 'extrato_bancario') {
      const linhaTxt = norm(r.map(texto).join(' '));
      if (!rec.data && /saldo (inicial|anterior|final|atual)/.test(linhaTxt)) {
        rec._saldoLinha = /inicial|anterior/.test(linhaTxt) ? 'inicial' : 'final';
        const saldoCol = mapa.saldo;
        rec._saldoValor = saldoCol !== undefined ? toCents(r[saldoCol], { decimal: decimais.saldo || undefined }) : null;
      }
    }
    for (const k of L.obrigatorios) {
      if (rec._saldoLinha) break;
      if (rec[k] === null || rec[k] === undefined || rec[k] === '') rec._erros.push(`Campo obrigatório ausente: ${L.campos[k].label}`);
    }
    registros.push(rec);
  });
  return { registros, decimais };
}

/** Campos derivados dos extratos bancários: valor com sinal a partir de crédito/débito ou D/C. */
export function valorBancario(rec) {
  if (rec.valor !== null && rec.valor !== undefined) {
    let v = rec.valor;
    const dc = norm(rec.dc || '');
    if (dc && v > 0 && (dc === 'd' || dc.startsWith('deb') || dc === 'saida')) v = -v;
    return v;
  }
  const c = rec.credito || 0, d = rec.debito || 0;
  if (!c && !d) return null;
  return Math.abs(c) - Math.abs(d);
}

/** Situações do Asaas → efeito no sistema. */
export function classificarSituacaoAsaas(s) {
  const n = norm(s);
  if (!n) return 'desconhecida';
  if (n.includes('dinheiro')) return 'recebida_dinheiro';
  if (n.includes('estorn') || n.includes('reembols') || n.includes('devolvid') || n.includes('chargeback')) return 'estornada';
  if (n.includes('confirmad')) return 'confirmada';
  if (n.includes('recebid') || n === 'pago' || n === 'paga' || n.includes('liquidad')) return 'recebida';
  if (n.includes('cancel') || n.includes('removid') || n.includes('excluid')) return 'cancelada';
  if (n.includes('vencid') || n.includes('atras')) return 'vencida';
  if (n.includes('aguard') || n.includes('pendente') || n.includes('em aberto') || n.includes('a vencer')) return 'aberta';
  if (n.includes('analise') || n.includes('processamento')) return 'aberta';
  return 'desconhecida';
}

/** Extrai o número da fatura/cobrança citado em descrições do Asaas ("fatura nr. 900000123", "cobrança 900000123"). */
export function faturaNaDescricao(desc) {
  const m = String(desc || '').match(/(?:fatura|cobran[cç]a)\s*(?:nr\.?|n[ºo°]\.?)?\s*(\d{6,})/i);
  return m ? m[1] : '';
}
/** Nome do pagador citado no histórico do Asaas, após o número da fatura. */
export function nomeNaDescricao(desc) {
  const m = String(desc || '').match(/(?:fatura|cobran[cç]a)\s*(?:nr\.?)?\s*\d{6,}\s*(?:-\s*)?(.+?)(?:\.\s*Nota fiscal.*)?$/i);
  return m ? m[1].trim() : '';
}
