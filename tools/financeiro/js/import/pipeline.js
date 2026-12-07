// Pipeline de importação (Asaas e bancos) — idempotente, auditável e reversível.
//
// Chaves de idempotência:
//  - cobrança Asaas ............ asaasId (Identificador)
//  - recebimento de cobrança ... movimento.refExterna = 'asaas:cob:<fatura>'
//  - tarifa da cobrança ........ movimento.refExterna = 'asaas:tarifa:<fatura>'
//  - linha do extrato Asaas .... extrato.chave = 'asaas-tx:<id da transação>' (XLSX e OFX usam o mesmo id)
//  - linha OFX bancária ........ 'ofx:<conta>:<FITID>'
//  - linha CSV sem id .......... 'h:<conta>:<hash(data|valor|histórico|documento)>:<ocorrência>'
// O mesmo recebimento presente na planilha de cobranças e no extrato gera UM único movimento,
// em qualquer ordem de importação: quem chega depois apenas concilia.
// Depois de uma migração do Meu Dinheiro, o que é anterior à data coberta por ela é ignorado nas
// importações do Asaas e dos bancos (já veio do Meu Dinheiro) — ver inicioImportacoes().

import * as db from '../lib/db.js';
import { uid, norm, sha256, sha256Buffer, groupBy, tokens, jaccard, sameJSON } from '../lib/util.js';
import { nowISO, today, diffDays, addDays } from '../lib/dates.js';
import { sum, fmt } from '../lib/money.js';
import { normalizar, valorBancario, classificarSituacaoAsaas, faturaNaDescricao, nomeNaDescricao, LAYOUTS } from './layouts.js';
import { idx, infoTitulo, novoTitulo, novaBaixa, opsTransferencia, ratearParcial } from '../domain/ledger.js';
import { matchPessoa, novaPessoa, contratosAtivosDoCliente, opsFornecedorAsaas, nomeChave } from '../domain/cadastros.js';
import { aplicarRegras } from '../domain/regras.js';
import { catByCodigo } from '../domain/seed.js';
import { pontuar, opsConciliar } from '../recon/engine.js';
import { analisarMeuDinheiro, opsMeuDinheiro, cobreAte } from './meudinheiro.js';

const { ValidationError } = db;
const tick = () => new Promise(r => setTimeout(r, 0));

/**
 * Data a partir da qual as importações do Asaas e dos bancos são consideradas: o dia seguinte ao
 * período coberto pela última migração do Meu Dinheiro (o que vem antes já está registrado).
 * @returns {{data:string, importacao:object}|null}
 */
export function inicioImportacoes() {
  const imp = db.all('importacoes').filter(i => i.tipo === 'meudinheiro' && i.status !== 'desfeita' && i.mdCobreAte).sort((a, b) => a.mdCobreAte.localeCompare(b.mdCobreAte)).pop();
  return imp ? { data: addDays(imp.mdCobreAte, 1), importacao: imp } : null;
}
/** Início efetivo da sessão: o escolhido na importação ou, sem escolha, o da migração do Meu Dinheiro. */
function inicioDaSessao(s) {
  if (s.opcoes.inicio === undefined) s.opcoes.inicio = inicioImportacoes()?.data || null;
  return s.opcoes.inicio;
}
const br = (d) => d.split('-').reverse().join('/');

// ---------- Utilidades ----------
function formaPorNome(nome) {
  const n = norm(nome);
  if (!n) return null;
  const formas = db.all('formas');
  const alvo = n.includes('pix') ? 'pix' : n.includes('boleto') ? 'boleto' : n.includes('credito') ? 'cartao de credito' : n.includes('debito') ? 'cartao de debito' : n.includes('dinheiro') ? 'dinheiro' : n.includes('transfer') || n.includes('ted') ? 'transferencia' : n;
  return formas.find(f => norm(f.nome).includes(alvo))?.id || null;
}
function categoriaReceita({ regra, contrato, pessoa, tipoCobranca, padraoId }) {
  if (regra?.acao?.categoriaId && regra.acao.tratarComo !== 'despesa') return { id: regra.acao.categoriaId, conf: 'alta', origem: `Regra “${regra.regra?.nome || regra.nome}”` };
  if (contrato?.categoriaId) return { id: contrato.categoriaId, conf: 'alta', origem: 'Categoria do contrato' };
  if (contrato?.tipo === 'assessoria_mensal') { const c = catByCodigo('rec.assessoria'); if (c) return { id: c.id, conf: 'alta', origem: 'Contrato de assessoria mensal' }; }
  if (contrato?.tipo === 'exito') { const c = catByCodigo('rec.exito'); if (c) return { id: c.id, conf: 'alta', origem: 'Contrato de êxito' }; }
  if (pessoa?.categoriaPadraoId) return { id: pessoa.categoriaPadraoId, conf: 'alta', origem: 'Categoria padrão do cliente' };
  if (/recorrente/.test(norm(tipoCobranca))) { const c = catByCodigo('rec.assessoria'); if (c) return { id: c.id, conf: 'media', origem: 'Cobrança recorrente (sugestão)' }; }
  if (padraoId) return { id: padraoId, conf: 'media', origem: 'Categoria padrão escolhida na importação' };
  const c = catByCodigo('rec.aclassificar');
  return { id: c?.id, conf: 'revisar', origem: 'Sem regra — a classificar' };
}
function contratoDe(pessoa, valor) {
  if (!pessoa || pessoa._nova) return null;
  const ativos = contratosAtivosDoCliente(pessoa.id);
  if (ativos.length === 1) return ativos[0];
  if (ativos.length > 1) return ativos.find(c => c.valorMensal === valor) || null;
  return null;
}

// ---------- Sessão ----------
/** Prepara uma sessão de importação a partir do arquivo lido. */
export async function iniciarSessao(file, buf, leitura) {
  const hash = await sha256Buffer(buf);
  const anterior = db.all('importacoes').filter(i => i.arquivoHash === hash && i.status !== 'desfeita');
  return { id: uid('imp'), arquivo: { nome: file.name, tamanho: file.size, tipo: file.type, hash }, buf, leitura, anterior, criadoEm: nowISO() };
}

// ---------- Análise ----------
/**
 * Analisa os registros e monta o plano. Nada é gravado.
 * @param {object} s sessão: { tipo, registros|ofx, contaId, opcoes }
 */
export async function analisar(s, onProgress = () => {}) {
  s.opcoes = s.opcoes || {};
  if (s.tipo === 'asaas_cobrancas') return analisarCobrancas(s, onProgress);
  if (s.tipo === 'asaas_clientes') return analisarClientes(s);
  if (s.tipo === 'meudinheiro') { await analisarMeuDinheiro(s, onProgress); return resumir(s); }
  return analisarExtrato(s, onProgress);
}

// ===== Clientes =====
function analisarClientes(s) {
  const pessoas = db.all('pessoas');
  const vistos = new Set();
  for (const r of s.registros) {
    if (r._erros.length) { r._acao = 'erro'; continue; }
    const k = r.documento || nomeChave(r.nome);
    if (vistos.has(k)) { r._acao = 'ignorar'; r._motivo = 'Duplicado no próprio arquivo'; continue; }
    vistos.add(k);
    const m = matchPessoa({ documento: r.documento, nome: r.nome }, pessoas);
    if (m.pessoa && m.confianca === 'alta') {
      const p = m.pessoa;
      const novos = {};
      if (!p.email && r.email) novos.email = r.email;
      if (!p.telefone && (r.celular || r.fone)) novos.telefone = r.celular || r.fone;
      if (!p.documento && r.documento) novos.documento = r.documento;
      if (!p.asaasCustomerId && r.asaasCustomerId) novos.asaasCustomerId = r.asaasCustomerId;
      r._plano = { pessoaId: p.id, atualizar: novos };
      r._acao = Object.keys(novos).length ? 'atualizar' : 'ignorar';
      r._motivo = Object.keys(novos).length ? `Completa: ${Object.keys(novos).join(', ')}` : 'Cliente já cadastrado';
    } else if (m.pessoa) {
      r._plano = { sugestaoId: m.pessoa.id }; r._acao = 'revisar'; r._motivo = `${m.motivo}: “${m.pessoa.nome}”. Confirme se é a mesma pessoa.`;
    } else { r._plano = { nova: true }; r._acao = 'criar'; r._motivo = 'Novo cliente'; }
    r._aceito = r._acao !== 'revisar';
  }
  return resumir(s);
}

// ===== Cobranças =====
async function analisarCobrancas(s, onProgress) {
  const contaId = s.contaId;
  if (!contaId) throw new ValidationError('Selecione a conta Asaas que recebe estas cobranças.');
  const cobs = new Map(db.all('cobrancas').map(c => [c.asaasId, c]));
  const titPorExt = new Map(db.all('titulos').filter(t => t.idExterno).map(t => [t.idExterno, t]));
  const movPorRef = new Map(db.all('movimentos').filter(m => m.refExterna).map(m => [m.refExterna, m]));
  const pessoas = db.all('pessoas');
  const novas = new Map();
  const vistos = new Set();
  // Lançamentos manuais ou migrados do Meu Dinheiro ainda sem cobrança vinculada.
  const titulosAbertos = db.all('titulos').filter(t => t.natureza === 'receber' && (!t.idExterno || t.idExterno.startsWith('md:')) && !t.cobrancaId && t.status !== 'cancelado');
  const inicio = inicioDaSessao(s);
  let n = 0;
  for (const r of s.registros) {
    if (++n % 400 === 0) { onProgress(n / s.registros.length); await tick(); }
    if (r._erros.length) { r._acao = 'erro'; r._motivo = r._erros.join('; '); continue; }
    const key = r.asaasId || r.numeroFatura;
    if (vistos.has(key)) { r._acao = 'ignorar'; r._motivo = 'Duplicado no próprio arquivo'; continue; }
    vistos.add(key);
    const fatura = r.numeroFatura || r.asaasId;
    const efeito = classificarSituacaoAsaas(r.situacao);
    const valorTitulo = r.valorOriginal || r.valor;
    const cobEx = cobs.get(key);
    const avisos = [];
    // Antes do início das importações: recebida, cancelada ou estornada já está no Meu Dinheiro.
    let anteriorAberta = false;
    if (inicio && !cobEx) {
      const recebida = ['recebida', 'confirmada', 'recebida_dinheiro'].includes(efeito);
      const dataRef = recebida ? (r.dataCredito || r.dataPagamento || r.dataConfirmacao || r.dataCreditoEstimada || r.vencimento) : r.vencimento;
      if (dataRef && dataRef < inicio) {
        if (recebida || efeito === 'cancelada' || efeito === 'estornada') {
          r._acao = 'ignorar'; r._motivo = `${recebida ? `Recebida em ${br(dataRef)}` : `Vencimento em ${br(dataRef)}`}, antes do início das importações (${br(inicio)}): já registrada no Meu Dinheiro`; r._anterior = true;
          r._data = r.vencimento; r._valor = valorTitulo; r._descricao = r.clienteNome;
          continue;
        }
        anteriorAberta = true;
      }
    }
    // Pessoa
    let pessoa = null, pConf = null, pMotivo = '';
    if (cobEx?.pessoaId && db.get('pessoas', cobEx.pessoaId)) { pessoa = db.get('pessoas', cobEx.pessoaId); pConf = 'alta'; pMotivo = 'Vínculo de importação anterior'; }
    else {
      const m = matchPessoa({ documento: r.documento, nome: r.clienteNome }, pessoas);
      if (m.pessoa) { pessoa = m.pessoa; pConf = m.confianca; pMotivo = m.motivo; }
      else if (r.clienteNome) {
        const k = r.documento || nomeChave(r.clienteNome);
        if (!novas.has(k)) novas.set(k, { ...novaPessoa({ nome: r.clienteNome, documento: r.documento && [11, 14].includes(r.documento.length) ? r.documento : '', email: r.email || '', papeis: ['cliente'], origem: 'asaas' }), _nova: true });
        pessoa = novas.get(k); pConf = 'nova'; pMotivo = 'Cliente novo (será cadastrado)';
      }
    }
    // Contrato e classificação
    const contrato = cobEx?.contratoId ? db.get('contratos', cobEx.contratoId) : contratoDe(pessoa, valorTitulo);
    const regra = aplicarRegras({ descricao: `${r.descricao} ${r.clienteNome}`, valor: valorTitulo, tipoOriginal: r.tipoCobranca, documento: r.documento, pessoaId: pessoa && !pessoa._nova ? pessoa.id : null, contaId, fonte: 'asaas' });
    const cat = categoriaReceita({ regra, contrato, pessoa, tipoCobranca: r.tipoCobranca, padraoId: s.opcoes.categoriaPadraoId });
    const centroId = regra?.acao?.centroId || contrato?.centroId || (pessoa && !pessoa._nova ? pessoa.centroId : null) || null;
    // Título interno
    let titulo = cobEx?.tituloId ? db.get('titulos', cobEx.tituloId) : titPorExt.get(`asaas:${fatura}`) || null;
    let tAcao = titulo ? 'existente' : 'criar';
    if (!titulo && pessoa && !pessoa._nova) {
      const cands = titulosAbertos.filter(t => t.pessoaId === pessoa.id && t.valor === valorTitulo && Math.abs(diffDays(t.vencimento, r.vencimento)) <= 5);
      if (cands.length === 1) { titulo = cands[0]; tAcao = 'vincular'; }
      else if (cands.length > 1) avisos.push('Há mais de um lançamento em aberto deste cliente com o mesmo valor; será criado um novo.');
    }
    // Pagamento
    const pago = ['recebida', 'confirmada', 'recebida_dinheiro'].includes(efeito);
    const dataPg = efeito === 'confirmada' ? (r.dataCredito || r.dataCreditoEstimada || r.dataConfirmacao || r.dataPagamento) : (r.dataCredito || r.dataPagamento || r.dataConfirmacao);
    const valorPago = r.valorRecebido || r.valor;
    const refCob = `asaas:cob:${fatura}`;
    const movEx = movPorRef.get(refCob) || null;
    let pAcao = 'nenhum';
    const contaPg = efeito === 'recebida_dinheiro' ? (s.opcoes.contaDinheiroId || null) : contaId;
    if (pago) {
      if (movEx && !movEx.estornadoPorId) pAcao = 'existente';
      else if (!dataPg) { pAcao = 'sem_data'; avisos.push('Cobrança recebida sem data de pagamento/crédito no arquivo.'); }
      else if (!contaPg) { pAcao = 'sem_conta'; avisos.push('Recebida em dinheiro: escolha a conta de destino nas opções.'); }
      else pAcao = 'criar';
      if (efeito === 'confirmada') avisos.push('Pagamento confirmado — aguardando crédito na conta.');
      if (efeito === 'recebida_dinheiro') avisos.push('Recebida fora do Asaas (em dinheiro).');
    }
    if (efeito === 'estornada' && movEx && !movEx.estornadoPorId) pAcao = 'estornar';
    // Tarifa = valor pago − valor líquido (somente dentro do Asaas)
    let tarifa = 0, tfAcao = 'nenhuma';
    if (pago && efeito !== 'recebida_dinheiro') {
      tarifa = r.taxa ? Math.abs(r.taxa) : (r.valorLiquido !== null && r.valorLiquido !== undefined ? valorPago - r.valorLiquido : 0);
      if (tarifa < 0) { avisos.push(`Valor líquido maior que o valor pago (${fmt(-tarifa)}). Verifique.`); tarifa = 0; }
      if (tarifa > 0) tfAcao = movPorRef.get(`asaas:tarifa:${fatura}`) ? 'existente' : 'criar';
    }
    // Situação da cobrança no cadastro
    const snap = { situacao: r.situacao, valor: r.valor, vencimento: r.vencimento, dataPagamento: r.dataPagamento, dataCredito: r.dataCredito, valorLiquido: r.valorLiquido };
    const cAcao = !cobEx ? 'criar' : sameJSON(snap, cobEx.snap) ? 'manter' : 'atualizar';
    // Alterações no título já vinculado
    let tUpd = null;
    if (titulo && tAcao === 'existente') {
      const info = infoTitulo(titulo);
      if (efeito === 'cancelada' && titulo.status !== 'cancelado' && info.pago === 0) tUpd = { status: 'cancelado', motivoCancelamento: 'Cobrança cancelada no Asaas' };
      else if (efeito === 'estornada' && titulo.status !== 'cancelado') tUpd = { status: 'cancelado', motivoCancelamento: 'Cobrança estornada no Asaas' };
      else if (info.pago === 0 && titulo.status !== 'cancelado' && (titulo.vencimento !== r.vencimento || titulo.valor !== valorTitulo)) tUpd = { vencimento: r.vencimento, valor: valorTitulo };
    }
    // Ação resumida
    let acao;
    if (tAcao === 'criar') acao = 'criar';
    else if (tAcao === 'vincular' || (tAcao === 'existente' && cAcao === 'criar')) acao = 'vincular';
    else if (pAcao === 'criar' || pAcao === 'estornar' || tfAcao === 'criar' || tUpd || cAcao === 'atualizar') acao = 'atualizar';
    else acao = 'ignorar';
    let revisar = false;
    const motivosRev = [];
    if (pConf === 'media') { revisar = true; motivosRev.push(`Cliente: ${pMotivo} → “${pessoa.nome}”`); }
    if (anteriorAberta && tAcao === 'criar') { revisar = true; motivosRev.push(`Em aberto desde ${br(r.vencimento)}, antes do início das importações (${br(inicio)}), e não encontrada entre os lançamentos já registrados: confirme se deve ser lançada`); }
    if (cat.conf === 'revisar' && tAcao === 'criar') { revisar = true; motivosRev.push('Sem categoria (ficará “a classificar”)'); }
    if (pAcao === 'sem_data' || pAcao === 'sem_conta') { revisar = true; }
    if (efeito === 'desconhecida') { revisar = true; motivosRev.push(`Situação não reconhecida: “${r.situacao}”`); }
    r._plano = { key, fatura, efeito, valorTitulo, valorPago, pessoa, pConf, pMotivo, contratoId: contrato?.id || null, categoriaId: cat.id, catConf: cat.conf, catOrigem: cat.origem, centroId, titulo, tAcao, tUpd, pAcao, dataPg, contaPg, movEx, tarifa, tfAcao, cAcao, cobEx, snap };
    r._acao = revisar && acao !== 'ignorar' ? 'revisar' : acao;
    r._acaoBase = acao;
    r._motivo = [...motivosRev, ...avisos].join(' · ') || descreverAcaoCobranca(r._plano);
    r._aceito = r._acao !== 'revisar';
    r._data = r.vencimento;
    r._valor = valorTitulo;
    r._descricao = r.clienteNome;
  }
  return resumir(s);
}
function descreverAcaoCobranca(p) {
  const partes = [];
  if (p.tAcao === 'criar') partes.push('Cria conta a receber');
  if (p.tAcao === 'vincular') partes.push('Vincula a lançamento existente');
  if (p.tUpd) partes.push(p.tUpd.status === 'cancelado' ? 'Cancela o lançamento' : 'Atualiza vencimento/valor');
  if (p.pAcao === 'criar') partes.push(`registra recebimento em ${p.dataPg?.split('-').reverse().join('/')}`);
  if (p.pAcao === 'existente') partes.push('recebimento já registrado');
  if (p.pAcao === 'estornar') partes.push('estorna o recebimento');
  if (p.tfAcao === 'criar') partes.push(`tarifa ${fmt(p.tarifa)}`);
  if (!partes.length) return 'Já importada, sem alterações';
  return partes.join(', ');
}

// ===== Extratos (Asaas XLSX/OFX e bancos) =====
function linhasPadronizadas(s) {
  const out = [];
  if (s.ofx) {
    for (const l of s.ofx.linhas) {
      const erros = [];
      if (!l.data) erros.push('Data inválida');
      if (l.valor === null || l.valor === undefined) erros.push('Valor inválido');
      const desc = l.memo || l.nome || '';
      out.push({ _linha: l._linha, _erros: erros, data: l.data, valor: l.valor, descricao: desc, tipoOriginal: l.tipoOFX, idExterno: l.fitid, refCobranca: s.ofx.asaas ? (l.checknum || faturaNaDescricao(desc)) : '', documentoBanco: l.checknum || l.refnum || '', saldoInformado: null, _raw: l });
    }
    return out;
  }
  for (const r of s.todosRegistros) {
    if (r._saldoLinha) continue;
    if (s.tipo === 'asaas_extrato') {
      out.push({ _linha: r._linha, _erros: r._erros, data: r.data, valor: r.valor, descricao: r.descricao, tipoOriginal: r.tipoTransacao, idExterno: r.transacaoId, refCobranca: r.faturaCobranca || r.faturaParcelamento || faturaNaDescricao(r.descricao), saldoInformado: r.saldo ?? null, estornada: norm(r.estornada) === 'sim', notaFiscal: r.notaFiscal, _raw: r._raw });
    } else {
      const v = valorBancario(r);
      const erros = [...r._erros];
      if (v === null) erros.push('Valor ausente');
      const desc = [r.descricao, r.historico].filter(Boolean).join(' — ');
      out.push({ _linha: r._linha, _erros: erros, data: r.data, valor: v, descricao: desc, tipoOriginal: r.dc || '', idExterno: r.idExterno || '', refCobranca: '', documentoBanco: r.documentoBanco || '', saldoInformado: r.saldo ?? null, _raw: r._raw });
    }
  }
  return out;
}
function chaveLinha(s, l, ocorrencias) {
  const asaas = s.tipo === 'asaas_extrato' || s.ofx?.asaas;
  if (asaas && l.idExterno) return `asaas-tx:${l.idExterno}`;
  if (s.ofx && l.idExterno) return `ofx:${s.contaId}:${l.idExterno}`;
  if (l.idExterno) return `id:${s.contaId}:${l.idExterno}`;
  const base = `${l.data}|${l.valor}|${norm(l.descricao)}|${l.documentoBanco || ''}`;
  const n = (ocorrencias.get(base) || 0) + 1;
  ocorrencias.set(base, n);
  return `h:${s.contaId}:${sha256(base).slice(0, 24)}:${n}`;
}

async function analisarExtrato(s, onProgress) {
  const contaId = s.contaId;
  if (!contaId) throw new ValidationError('Selecione a conta financeira a que este extrato pertence.');
  const conta = db.get('contas', contaId);
  const asaas = s.tipo === 'asaas_extrato' || !!s.ofx?.asaas;
  if (!s.ofx && !s.todosRegistros) s.todosRegistros = s.registros;
  const linhas = linhasPadronizadas(s);
  s.registros = linhas;
  const existentes = new Set(db.all('extrato').filter(l => l.contaId === contaId || (asaas && l.chave?.startsWith('asaas-tx:'))).map(l => l.chave));
  const movPorRef = new Map(db.all('movimentos').filter(m => m.refExterna).map(m => [m.refExterna, m]));
  const cobPorFatura = new Map(db.all('cobrancas').map(c => [c.fatura, c]));
  const titPorExt = new Map(db.all('titulos').filter(t => t.idExterno).map(t => [t.idExterno, t]));
  const movsConta = (idx.movsPorConta().get(contaId) || []).filter(m => !m.conciliacaoId && !m.estornadoPorId && m.tipo !== 'estorno');
  const usadosMov = new Set();
  const outrasLinhas = db.all('extrato').filter(l => l.contaId !== contaId && l.status === 'pendente' && db.get('contas', l.contaId)?.empresaId === conta.empresaId);
  const usadasOutras = new Set();
  const abertos = db.all('titulos').filter(t => t.status !== 'cancelado').map(t => ({ t, i: infoTitulo(t) })).filter(x => x.i.aberto && x.i.saldo > 0 && x.t.status !== 'aguardando_aprovacao');
  const usadosTit = new Set();
  const pessoas = db.all('pessoas');
  const novas = new Map();
  const vistos = new Set();
  const ocorrencias = new Map();
  const inicio = inicioDaSessao(s);
  let n = 0;
  for (const l of linhas) {
    if (++n % 400 === 0) { onProgress(n / linhas.length); await tick(); }
    l._data = l.data; l._valor = l.valor; l._descricao = l.descricao;
    if (l._erros.length) { l._acao = 'erro'; l._motivo = l._erros.join('; '); continue; }
    if (l.valor === 0) { l._acao = 'ignorar'; l._motivo = 'Valor zero'; continue; }
    if (inicio && l.data < inicio) { l._acao = 'ignorar'; l._motivo = `Anterior ao início das importações (${br(inicio)}): já registrada no Meu Dinheiro`; l._anterior = true; continue; }
    l.chave = chaveLinha(s, l, ocorrencias);
    if (vistos.has(l.chave)) { l._acao = 'ignorar'; l._motivo = 'Linha duplicada no próprio arquivo'; continue; }
    vistos.add(l.chave);
    if (existentes.has(l.chave)) { l._acao = 'ignorar'; l._motivo = 'Já importada anteriormente'; l._jaImportada = true; continue; }
    const t = norm(`${l.tipoOriginal} ${l.descricao}`);
    const ref = l.refCobranca;
    let p = null;
    // 1) Recebimento de cobrança Asaas
    if (asaas && l.valor > 0 && ref && /cobranca recebida|credit/.test(t) && !/estorno/.test(t)) {
      const refKey = `asaas:cob:${ref}`;
      l.refKey = refKey;
      const mov = movPorRef.get(refKey);
      if (mov && !mov.conciliacaoId && mov.contaId === contaId && !usadosMov.has(mov.id)) {
        usadosMov.add(mov.id);
        p = { acao: 'conciliar', movId: mov.id, conf: mov.valor === l.valor ? 'alta' : 'media', motivo: mov.valor === l.valor ? 'Recebimento já registrado (mesma fatura)' : `Mesma fatura, mas valor diferente: interno ${fmt(mov.valor)}` };
      } else if (mov) {
        p = { acao: 'pendente', conf: 'media', motivo: 'Recebimento desta fatura já registrado em outra conta ou já conciliado — revise.' };
      } else {
        const cob = cobPorFatura.get(ref);
        const tit = (cob?.tituloId && db.get('titulos', cob.tituloId)) || titPorExt.get(`asaas:${ref}`);
        if (tit && infoTitulo(tit).saldo > 0) {
          p = { acao: 'baixar', tituloId: tit.id, refKey, conf: 'alta', motivo: `Recebimento da cobrança ${ref} (${db.get('pessoas', tit.pessoaId)?.nome || ''})` };
        } else {
          const nome = nomeNaDescricao(l.descricao);
          const m = nome ? matchPessoa({ nome }, pessoas) : { pessoa: null };
          let pessoa = m.pessoa, pConf = m.confianca;
          if (!pessoa && nome) { const k = nomeChave(nome); if (!novas.has(k)) novas.set(k, { ...novaPessoa({ nome, papeis: ['cliente'], origem: 'asaas' }), _nova: true }); pessoa = novas.get(k); pConf = 'nova'; }
          const contrato = contratoDe(pessoa, l.valor);
          const regra = aplicarRegras({ descricao: l.descricao, valor: l.valor, tipoOriginal: l.tipoOriginal, pessoaId: pessoa && !pessoa._nova ? pessoa.id : null, contaId, fonte: 'asaas' });
          const cat = categoriaReceita({ regra, contrato, pessoa, tipoCobranca: '', padraoId: s.opcoes.categoriaPadraoId });
          p = { acao: 'criar_receita', refKey, pessoa, contratoId: contrato?.id || null, categoriaId: cat.id, centroId: contrato?.centroId || null, conf: pConf === 'media' || cat.conf === 'revisar' ? 'media' : 'alta', motivo: `Recebimento sem cobrança importada — ${cat.origem}${pConf === 'media' ? ` · cliente sugerido: ${pessoa.nome} (${m.motivo})` : ''}`, idExternoTitulo: `asaas:${ref}` };
        }
      }
    }
    // 2) Tarifa vinculada a cobrança (boleto/Pix/cartão)
    if (!p && asaas && l.valor < 0 && ref && /taxa (de boleto|do pix|do cartao|de cartao|boleto)/.test(t) && !/mensageria|notificacao|nota fiscal/.test(t)) {
      const refKey = `asaas:tarifa:${ref}`;
      l.refKey = refKey;
      const mov = movPorRef.get(refKey);
      if (mov && !mov.conciliacaoId && mov.contaId === contaId && !usadosMov.has(mov.id)) { usadosMov.add(mov.id); p = { acao: 'conciliar', movId: mov.id, conf: mov.valor === l.valor ? 'alta' : 'media', motivo: 'Tarifa já registrada pela planilha de cobranças' }; }
    }
    // 3) Regras de classificação
    if (!p) {
      const regra = aplicarRegras({ descricao: l.descricao, valor: l.valor, tipoOriginal: l.tipoOriginal, contaId, fonte: asaas ? 'asaas' : 'banco' });
      if (asaas && !l.refKey) l.refKey = l.idExterno ? `asaas-tx:${l.idExterno}` : null;
      // 3a) movimento interno já existente com a mesma referência
      if (l.refKey && movPorRef.get(l.refKey) && !movPorRef.get(l.refKey).conciliacaoId) {
        const mov = movPorRef.get(l.refKey); usadosMov.add(mov.id);
        p = { acao: 'conciliar', movId: mov.id, conf: 'alta', motivo: 'Mesmo identificador de transação' };
      } else if (regra) {
        const a = regra.acao;
        if (a.tratarComo === 'ignorar') p = { acao: 'ignorar_regra', conf: 'alta', motivo: `Regra “${regra.regra.nome}”: ignorar` };
        else if (a.tratarComo === 'transferencia') {
          const leg = movsConta.find(m => !usadosMov.has(m.id) && m.tipo === 'transferencia' && m.valor === l.valor && Math.abs(diffDays(m.data, l.data)) <= 3);
          if (leg) { usadosMov.add(leg.id); p = { acao: 'conciliar', movId: leg.id, conf: 'alta', motivo: 'Transferência já registrada' }; }
          else {
            const outra = outrasLinhas.find(o => !usadasOutras.has(o.id) && o.contaId === a.contaDestinoId && o.valor === -l.valor && Math.abs(diffDays(o.data, l.data)) <= 3);
            if (outra) usadasOutras.add(outra.id);
            p = { acao: 'transferencia', contaContraId: a.contaDestinoId, outraLinhaId: outra?.id || null, conf: 'alta', motivo: `Regra “${regra.regra.nome}”: transferência ${l.valor < 0 ? 'para' : 'de'} ${db.get('contas', a.contaDestinoId)?.nome || '?'}${outra ? ' (outra ponta já no extrato)' : ''}` };
          }
        } else {
          const nat = a.tratarComo === 'receita' || (!a.tratarComo && l.valor > 0) ? 'receita' : 'despesa';
          const sinalOk = (nat === 'receita' && l.valor > 0) || (nat === 'despesa' && l.valor < 0);
          if (sinalOk) {
            let pessoa = a.pessoaId ? db.get('pessoas', a.pessoaId) : null;
            if (!pessoa && asaas && nat === 'despesa') pessoa = { _asaas: true };
            p = { acao: nat === 'receita' ? 'criar_receita' : 'criar_despesa', pessoa, categoriaId: a.categoriaId, centroId: a.centroId || null, contratoId: a.contratoId || null, conf: 'alta', motivo: `Regra “${regra.regra.nome}”`, regraId: regra.regra.id };
          }
        }
      }
    }
    // 4) Correspondência com movimentos internos existentes (conciliação preliminar)
    if (!p) {
      const cands = movsConta.filter(m => !usadosMov.has(m.id)).map(m => ({ m, s: pontuar(l, m) })).filter(x => x.s && x.s.score >= 60).sort((a, b) => b.s.score - a.s.score);
      if (cands.length) {
        const best = cands[0];
        const ambigua = cands.length > 1 && cands[1].s.score >= best.s.score - 5;
        usadosMov.add(best.m.id);
        p = { acao: 'conciliar', movId: best.m.id, conf: best.s.score >= 90 && !ambigua ? 'alta' : 'media', motivo: `Corresponde a “${best.m.descricao}” (${best.s.score}%)${ambigua ? ' — há outro candidato parecido' : ''}` };
      }
    }
    // 5) Títulos em aberto com o mesmo valor (baixa sugerida)
    if (!p) {
      const nat = l.valor > 0 ? 'receber' : 'pagar';
      const cands = abertos.filter(x => !usadosTit.has(x.t.id) && x.t.natureza === nat && x.i.saldo === Math.abs(l.valor) && Math.abs(diffDays(x.t.vencimento, l.data)) <= 20);
      if (cands.length) {
        const sc = cands.map(x => ({ x, sim: jaccard(tokens(l.descricao), tokens(`${x.t.descricao} ${db.get('pessoas', x.t.pessoaId)?.nome || ''}`)) })).sort((a, b) => b.sim - a.sim || Math.abs(diffDays(a.x.t.vencimento, l.data)) - Math.abs(diffDays(b.x.t.vencimento, l.data)));
        const best = sc[0].x;
        usadosTit.add(best.t.id);
        p = { acao: 'baixar', tituloId: best.t.id, conf: cands.length === 1 && sc[0].sim >= 0.3 ? 'alta' : 'media', motivo: `Quita “${best.t.descricao}” (venc. ${best.t.vencimento.split('-').reverse().join('/')})${cands.length > 1 ? ` — ${cands.length} candidatos` : ''}` };
      }
    }
    // 6) Transferência entre contas próprias (outra ponta já importada)
    if (!p) {
      const outra = outrasLinhas.find(o => !usadasOutras.has(o.id) && o.valor === -l.valor && Math.abs(diffDays(o.data, l.data)) <= 3);
      if (outra) { usadasOutras.add(outra.id); p = { acao: 'transferencia', contaContraId: outra.contaId, outraLinhaId: outra.id, conf: 'media', motivo: `Transferência identificada com ${db.get('contas', outra.contaId)?.nome} (${outra.descricao})` }; }
    }
    // 7) Tarifas/débitos do Asaas sem regra: despesa a classificar para revisão
    if (!p) p = { acao: 'pendente', conf: 'baixa', motivo: 'Sem correspondência — ficará em “Movimentações não conciliadas” para classificação.' };
    l._plano = p;
    l._acao = p.acao === 'pendente' ? 'pendente' : p.acao === 'ignorar_regra' ? 'ignorar' : p.conf === 'alta' ? (p.acao === 'conciliar' ? 'vincular' : p.acao === 'baixar' ? 'vincular' : 'criar') : 'revisar';
    l._acaoBase = p.acao === 'conciliar' || p.acao === 'baixar' ? 'vincular' : (p.acao === 'pendente' ? 'pendente' : 'criar');
    l._motivo = p.motivo;
    l._aceito = p.conf === 'alta';
  }
  // Saldos informados
  const sal = { inicial: null, final: null, dataInicial: null, dataFinal: null };
  if (s.ofx) {
    sal.final = s.ofx.saldoFinal; sal.dataFinal = s.ofx.saldoData || s.ofx.dtEnd;
    const validas = linhas.filter(l => !l._erros.length);
    if (sal.final !== null) { sal.inicial = sal.final - sum(validas.map(l => l.valor)); sal.dataInicial = s.ofx.dtStart || validas.map(l => l.data).sort()[0]; }
  } else {
    const ini = s.todosRegistros?.find(r => r._saldoLinha === 'inicial'), fim = s.todosRegistros?.find(r => r._saldoLinha === 'final');
    const datas = linhas.filter(l => l.data).map(l => l.data).sort();
    if (ini) { sal.inicial = ini._saldoValor; sal.dataInicial = s.periodoInicio || datas[0]; }
    if (fim) { sal.final = fim._saldoValor; sal.dataFinal = s.periodoFim || datas[datas.length - 1]; }
    if (!fim) {
      const comSaldo = linhas.filter(l => l.saldoInformado !== null && l.saldoInformado !== undefined && !l._erros.length);
      if (comSaldo.length) {
        const ult = comSaldo[comSaldo.length - 1];
        sal.final = ult.saldoInformado; sal.dataFinal = ult.data;
        if (!ini) { const pri = comSaldo[0]; sal.inicial = pri.saldoInformado - pri.valor; sal.dataInicial = pri.data; }
      }
    }
  }
  // Saldo de abertura no início das importações (o que vem antes ficou de fora).
  if (inicio && linhas.some(l => l._anterior)) {
    if (sal.final !== null && sal.dataFinal && sal.dataFinal >= inicio) {
      sal.inicial = sal.final - sum(linhas.filter(l => !l._erros.length && !l._anterior && l.valor).map(l => l.valor));
      sal.dataInicial = inicio;
    } else { sal.inicial = null; sal.dataInicial = null; }
  }
  s.saldos = sal;
  return resumir(s);
}

function resumir(s) {
  const regs = s.registros;
  const c = (f) => regs.filter(f).length;
  const datas = regs.map(r => r._data).filter(Boolean).sort();
  const valores = regs.filter(r => r._acao !== 'erro' && r._valor !== null && r._valor !== undefined);
  s.resumo = {
    total: regs.length,
    validos: c(r => r._acao !== 'erro'),
    erros: c(r => r._acao === 'erro'),
    criar: c(r => r._acao === 'criar'),
    atualizar: c(r => r._acao === 'atualizar'),
    vincular: c(r => r._acao === 'vincular'),
    ignorar: c(r => r._acao === 'ignorar'),
    revisar: c(r => r._acao === 'revisar'),
    pendente: c(r => r._acao === 'pendente'),
    jaImportados: c(r => r._jaImportada || (r._plano && r._plano.cAcao === 'manter' && r._acao === 'ignorar')),
    anteriores: c(r => r._anterior),
    duplicadosArquivo: c(r => /duplicad/i.test(r._motivo || '') && r._acao === 'ignorar'),
    incompletos: c(r => r._acao === 'erro'),
    suspeitos: c(r => r._acao === 'revisar'),
    valorTotal: sum(valores.map(r => r._valor)),
    entradas: sum(valores.filter(r => r._valor > 0).map(r => r._valor)),
    saidas: sum(valores.filter(r => r._valor < 0).map(r => r._valor)),
    dataInicial: datas[0] || null, dataFinal: datas[datas.length - 1] || null,
  };
  return s.resumo;
}

// ---------- Confirmação (gravação) ----------
/**
 * Grava o plano numa única transação. Registra o histórico para permitir desfazer.
 */
export async function confirmar(s) {
  const u = db.getContext().user;
  const empresaId = db.getContext().empresaId;
  const impId = s.id;
  const ops = [];
  const criados = {};
  const marcaCriado = (store, id) => { (criados[store] = criados[store] || []).push(id); };
  const alterados = [];
  const indiceOps = new Map(); // `${store}:${id}` → operação (evita busca linear em importações grandes)
  const put = (store, value) => {
    const k = `${store}:${value.id}`;
    const ja = indiceOps.get(k);
    if (ja) { ja.value = value; return; }
    const ant = db.get(store, value.id);
    if (ant) alterados.push({ store, id: value.id, antes: ant }); else marcaCriado(store, value.id);
    const op = { type: 'put', store, value };
    ops.push(op);
    indiceOps.set(k, op);
  };
  const atual = (store, id) => { const o = indiceOps.get(`${store}:${id}`); return o ? o.value : db.get(store, id); };
  const cache = {};
  const pessoasCriadas = new Map();
  const garantirPessoa = (p) => {
    if (!p) return null;
    if (p._asaas) { const r = opsFornecedorAsaas(cache); for (const o of r.ops) put(o.store, o.value); return r.pessoa.id; }
    if (!p._nova) return p.id;
    if (pessoasCriadas.has(p.id)) return p.id;
    const { _nova, ...limpa } = p;
    put('pessoas', { ...limpa, empresaId, importacaoId: impId });
    pessoasCriadas.set(p.id, true);
    return p.id;
  };
  const comuns = { origem: s.tipo === 'meudinheiro' ? 'meudinheiro' : s.tipo.startsWith('asaas') || s.ofx?.asaas ? 'asaas' : 'importacao', importacaoId: impId };
  let usosRegras = {};

  if (s.tipo === 'meudinheiro') {
    opsMeuDinheiro(s, { put, atual, empresaId, impId, u });
  } else if (s.tipo === 'asaas_clientes') {
    for (const r of s.registros) {
      if (!r._aceito || !['criar', 'atualizar'].includes(r._acao)) continue;
      if (r._acao === 'criar') put('pessoas', { ...novaPessoa({ nome: r.nome, documento: [11, 14].includes((r.documento || '').length) ? r.documento : '', email: r.email, telefone: r.celular || r.fone, asaasCustomerId: r.asaasCustomerId, papeis: ['cliente'], origem: 'asaas' }), importacaoId: impId });
      else put('pessoas', { ...db.get('pessoas', r._plano.pessoaId), ...r._plano.atualizar, atualizadoEm: nowISO() });
    }
  } else if (s.tipo === 'asaas_cobrancas') {
    for (const r of s.registros) {
      const p = r._plano;
      if (!p || !r._aceito || r._acao === 'erro') continue;
      if (r._acao === 'ignorar' && p.cAcao === 'manter') continue;
      const pessoaId = garantirPessoa(p.pessoa);
      // Cobrança (fonte A)
      const cobId = p.cobEx?.id || uid('cob');
      // Título
      let titulo = p.titulo ? atual('titulos', p.titulo.id) : null;
      if (!titulo && p.tAcao === 'criar') {
        const descr = `${r.clienteNome || 'Cliente'} — cobrança Asaas ${p.fatura}${r.parcela ? ` (parcela ${r.parcela})` : ''}`;
        titulo = novoTitulo({
          natureza: 'receber', descricao: descr, valor: p.valorTitulo, vencimento: r.vencimento, competencia: r.vencimento, emissao: r.dataCriacao,
          pessoaId, categoriaId: p.categoriaId, centroId: p.centroId, contratoId: p.contratoId, idExterno: `asaas:${p.fatura}`, cobrancaId: cobId,
          contaPrevistaId: s.contaId, formaId: formaPorNome(r.formaPagamento), obs: r.descricao || '', ...comuns,
          status: p.efeito === 'cancelada' ? 'cancelado' : 'pendente',
        });
        if (titulo.status === 'aguardando_aprovacao') titulo.status = 'pendente';
        put('titulos', titulo);
      } else if (titulo && (p.tAcao === 'vincular' || !titulo.cobrancaId)) {
        titulo = { ...titulo, idExterno: titulo.idExterno || `asaas:${p.fatura}`, cobrancaId: cobId, atualizadoEm: nowISO() };
        put('titulos', titulo);
      }
      if (titulo && p.tUpd) {
        const novo = { ...titulo, ...p.tUpd, atualizadoEm: nowISO() };
        if (p.tUpd.valor && p.tUpd.valor !== titulo.valor) novo.rateio = ratearParcial(titulo.rateio, p.tUpd.valor);
        titulo = novo;
        put('titulos', titulo);
      }
      // Recebimento: valor pago acima do saldo = juros/multa; abaixo (cobrança quitada no Asaas) = desconto.
      if (titulo && p.pAcao === 'criar' && titulo.status !== 'cancelado') {
        const novoNoLote = !db.get('titulos', titulo.id);
        const saldoAtual = novoNoLote ? titulo.valor : infoTitulo(titulo).saldo;
        if (saldoAtual > 0) {
          const acres = Math.max(0, p.valorPago - saldoAtual);
          const principal = p.valorPago - acres;
          const desconto = p.efeito !== 'confirmada' ? Math.max(0, saldoAtual - principal) : 0;
          const mov = novaBaixa(titulo, { data: p.dataPg, contaId: p.contaPg, valorPago: p.valorPago, juros: acres, desconto, refExterna: `asaas:cob:${p.fatura}`, formaId: formaPorNome(r.formaPagamento), ...comuns, saldoAtual });
          if (p.efeito === 'confirmada') mov.aguardandoCredito = true;
          put('movimentos', mov);
        }
      }
      if (p.pAcao === 'estornar' && p.movEx) {
        const o = p.movEx;
        const rev = { ...o, id: uid('mov'), tipo: 'estorno', data: r.dataPagamento && r.dataPagamento > o.data ? r.dataPagamento : (today() > o.data ? today() : o.data), valor: -o.valor, principal: -(o.principal || 0), acrescimo: -(o.acrescimo || 0), desconto: -(o.desconto || 0), estornoDeId: o.id, conciliacaoId: null, refExterna: `asaas:estorno:${p.fatura}`, justificativa: 'Cobrança estornada no Asaas', descricao: `Estorno: ${o.descricao}`, ...comuns, criadoEm: nowISO() };
        put('movimentos', rev);
        put('movimentos', { ...atual('movimentos', o.id), estornadoPorId: rev.id });
      }
      // Tarifa da cobrança
      if (p.tfAcao === 'criar' && p.tarifa > 0 && p.dataPg) {
        const asaasId = garantirPessoa({ _asaas: true });
        const cat = catByCodigo('desp.tarifas.boleto');
        const tt = novoTitulo({ natureza: 'pagar', descricao: `Tarifa Asaas — cobrança ${p.fatura} (${r.clienteNome || ''})`, valor: p.tarifa, vencimento: p.dataPg, competencia: p.dataPg, pessoaId: asaasId, categoriaId: cat?.id, centroId: p.centroId, contaPrevistaId: s.contaId, idExterno: `asaas:tarifa:${p.fatura}`, ...comuns, status: 'pendente' });
        tt.status = 'pendente';
        put('titulos', tt);
        put('movimentos', novaBaixa(tt, { data: p.dataPg, contaId: s.contaId, valorPago: p.tarifa, refExterna: `asaas:tarifa:${p.fatura}`, ...comuns, saldoAtual: p.tarifa }));
      }
      // Registro da cobrança
      const cobRec = {
        id: cobId, empresaId, asaasId: p.key, fatura: p.fatura, idExterno: r.idExterno || '', clienteNome: r.clienteNome, documento: r.documento || '', pessoaId,
        descricao: r.descricao, valor: r.valor, valorOriginal: r.valorOriginal, valorLiquido: r.valorLiquido, formaPagamento: r.formaPagamento, tipoCobranca: r.tipoCobranca,
        situacao: r.situacao, efeito: p.efeito, vencimento: r.vencimento, vencimentoOriginal: r.vencimentoOriginal, dataPagamento: r.dataPagamento, dataConfirmacao: r.dataConfirmacao,
        dataCredito: r.dataCredito, dataCreditoEstimada: r.dataCreditoEstimada, dataCriacao: r.dataCriacao, parcela: r.parcela, parcelamentoId: r.parcelamentoId, numeroBoleto: r.numeroBoleto,
        tituloId: titulo?.id || null, contratoId: p.contratoId, contaId: s.contaId, snap: p.snap, importacaoId: impId,
        historico: [...(p.cobEx?.historico || []), { em: nowISO(), situacao: r.situacao, importacaoId: impId }].slice(-30),
        criadoEm: p.cobEx?.criadoEm || nowISO(), atualizadoEm: nowISO(),
      };
      put('cobrancas', cobRec);
    }
  } else {
    // Extratos
    const conta = db.get('contas', s.contaId);
    for (const l of s.registros) {
      if (l._acao === 'erro' || (l._acao === 'ignorar' && l._plano?.acao !== 'ignorar_regra') || !l.chave) continue;
      const p = l._plano;
      const linha = {
        id: uid('ext'), empresaId: conta.empresaId, contaId: s.contaId, chave: l.chave, data: l.data, valor: l.valor, descricao: l.descricao,
        tipoOriginal: l.tipoOriginal || '', idExterno: l.idExterno || '', refCobranca: l.refCobranca || '', refKey: l.refKey || null,
        documentoBanco: l.documentoBanco || '', saldoInformado: l.saldoInformado ?? null, estornada: !!l.estornada, ordem: l._linha,
        fonte: s.tipo === 'asaas_extrato' || s.ofx?.asaas ? 'asaas' : 'banco', importacaoId: impId,
        status: p.acao === 'ignorar_regra' && l._aceito ? 'ignorado' : 'pendente', conciliacaoId: null, criadoEm: nowISO(),
      };
      put('extrato', linha);
      if (!l._aceito || !p || p.acao === 'pendente' || p.acao === 'ignorar_regra') continue;
      if (p.regraId) usosRegras[p.regraId] = (usosRegras[p.regraId] || 0) + 1;
      const concOps = (movs, linhasExtra = []) => {
        const { ops: co } = opsConciliar({ linhas: [atual('extrato', linha.id), ...linhasExtra], movs, score: p.conf === 'alta' ? 100 : 80, auto: true, origem: 'importacao', importacaoId: impId });
        for (const o of co) {
          if (o.store === 'extrato' && o.value.id === linha.id) { put('extrato', o.value); continue; }
          put(o.store, o.value);
        }
      };
      if (p.acao === 'conciliar') {
        const mov = atual('movimentos', p.movId);
        if (mov && mov.valor === l.valor) concOps([mov]);
        else if (mov) { put('extrato', { ...atual('extrato', linha.id), sugestaoMovId: mov.id }); }
      } else if (p.acao === 'baixar') {
        const t = atual('titulos', p.tituloId);
        const i = infoTitulo(t);
        const valorPago = Math.abs(l.valor);
        const juros = Math.max(0, valorPago - i.saldo);
        const mov = novaBaixa(t, { data: l.data, contaId: s.contaId, valorPago, juros, refExterna: p.refKey || l.refKey || null, idExterno: l.idExterno || null, ...comuns, saldoAtual: i.saldo });
        put('movimentos', mov);
        concOps([mov]);
      } else if (p.acao === 'criar_receita' || p.acao === 'criar_despesa') {
        const nat = p.acao === 'criar_receita' ? 'receber' : 'pagar';
        const pessoaId = garantirPessoa(p.pessoa);
        const cat = p.categoriaId || catByCodigo(nat === 'receber' ? 'rec.aclassificar' : 'desp.aclassificar')?.id;
        const t = novoTitulo({ natureza: nat, descricao: l.descricao || (nat === 'receber' ? 'Recebimento' : 'Pagamento'), valor: Math.abs(l.valor), vencimento: l.data, competencia: l.data, pessoaId, categoriaId: cat, centroId: p.centroId, contratoId: p.contratoId, contaPrevistaId: s.contaId, idExterno: p.idExternoTitulo || (l.refKey && !l.refKey.startsWith('asaas:cob:') ? l.refKey : null), ...comuns, status: 'pendente' });
        t.status = 'pendente';
        put('titulos', t);
        const mov = novaBaixa(t, { data: l.data, contaId: s.contaId, valorPago: Math.abs(l.valor), refExterna: l.refKey || null, idExterno: l.idExterno || null, ...comuns, saldoAtual: t.valor });
        put('movimentos', mov);
        concOps([mov]);
      } else if (p.acao === 'transferencia') {
        const saida = l.valor < 0;
        const outra = p.outraLinhaId ? atual('extrato', p.outraLinhaId) : null;
        const tr = opsTransferencia({ origemId: saida ? s.contaId : p.contaContraId, destinoId: saida ? p.contaContraId : s.contaId, valor: Math.abs(l.valor), data: l.data, descricao: l.descricao, refExterna: l.refKey || null, ...comuns });
        for (const o of tr.ops) put(o.store, o.value);
        const legAqui = tr.ops.find(o => o.value.contaId === s.contaId).value;
        concOps([legAqui]);
        if (outra && outra.status === 'pendente') {
          const legLa = tr.ops.find(o => o.value.contaId === p.contaContraId).value;
          const { ops: co2 } = opsConciliar({ linhas: [outra], movs: [atual('movimentos', legLa.id)], score: 90, auto: true, origem: 'importacao', importacaoId: impId });
          for (const o of co2) put(o.store, o.value);
        }
      }
    }
  }
  // Contadores de uso das regras
  for (const [rid, nUsos] of Object.entries(usosRegras)) { const rg = db.get('regras', rid); if (rg) put('regras', { ...rg, usos: (rg.usos || 0) + nUsos, ultimoUso: nowISO() }); }
  // Registro da importação + arquivo original
  const arqId = uid('arq');
  const hashes = {};
  for (const o of ops) if (o.type === 'put') hashes[`${o.store}:${o.value.id}`] = sha256(JSON.stringify(o.value)).slice(0, 16); // 64 bits bastam para notar alteração
  const resumo = { ...s.resumo };
  const imp = {
    id: impId, empresaId, tipo: s.tipo, tipoLabel: LAYOUTS[s.tipo]?.label || (s.ofx ? (s.ofx.asaas ? 'Extrato Asaas (OFX)' : 'Extrato bancário (OFX)') : s.tipo),
    arquivoNome: s.arquivo.nome, arquivoTamanho: s.arquivo.tamanho, arquivoHash: s.arquivo.hash, arquivoId: arqId,
    contaId: s.contaId || null, usuarioId: u?.id, usuarioNome: u?.nome, criadoEm: nowISO(), status: 'concluida', resumo,
    contagem: Object.fromEntries(Object.entries(criados).map(([k, v]) => [k, v.length])), alteradosQtd: alterados.length,
    criados, alterados, hashes, mapeamento: s.mapa || null, linhaCabecalho: s.linhaCabecalho ?? null,
    mdCobreAte: s.tipo === 'meudinheiro' ? cobreAte(s) : undefined, inicioConsiderado: s.tipo !== 'meudinheiro' ? (s.opcoes?.inicio || null) : undefined,
    saldoFinalInformado: s.saldos?.final ?? null, saldoFinalData: s.saldos?.dataFinal || null, saldoInicialInformado: s.saldos?.inicial ?? null, saldoInicialData: s.saldos?.dataInicial || null,
    ocorrencias: s.registros.filter(r => ['erro', 'revisar', 'pendente'].includes(r._acao) || (r._acao !== 'ignorar' && !r._aceito)).map(r => ({ linha: r._linha, acao: r._acao, aceito: !!r._aceito, motivo: r._motivo, descricao: r._descricao, valor: r._valor, data: r._data })).slice(0, 5000),
  };
  ops.push({ type: 'put', store: 'importacoes', value: imp });
  ops.push({ type: 'put', store: 'arquivos', value: { id: arqId, empresaId, importacaoId: impId, nome: s.arquivo.nome, tamanho: s.arquivo.tamanho, hash: s.arquivo.hash, blob: new Blob([s.buf], { type: s.arquivo.tipo || 'application/octet-stream' }), criadoEm: nowISO() } });
  await db.commit(ops, { perm: 'importacao.executar', acao: `Importação: ${imp.tipoLabel} — ${s.arquivo.nome}`, origem: `importacao:${impId}`, ignorarPeriodo: false });
  return imp;
}

// ---------- Desfazer ----------
/** Verifica se a importação ainda pode ser desfeita com segurança. */
export function podeDesfazer(impId) {
  const imp = db.get('importacoes', impId);
  if (!imp) return { ok: false, motivo: 'Importação não encontrada.' };
  if (imp.status === 'desfeita') return { ok: false, motivo: 'Importação já desfeita.' };
  const problemas = [];
  for (const [chave, h] of Object.entries(imp.hashes || {})) {
    const [store, ...rest] = chave.split(':');
    const id = rest.join(':');
    if (store === 'importacoes' || store === 'arquivos' || store === 'regras') continue;
    const atual = db.get(store, id);
    if (!atual) { problemas.push(`${store}: registro removido após a importação`); continue; }
    if (sha256(JSON.stringify(atual)).slice(0, h.length) !== h) problemas.push(`${store}: “${atual.descricao || atual.nome || id}” foi alterado depois da importação`);
    if (problemas.length > 8) break;
  }
  const criadosIds = new Set(Object.values(imp.criados || {}).flat());
  const refsExternas = db.all('movimentos').filter(m => !criadosIds.has(m.id) && (criadosIds.has(m.tituloId) || criadosIds.has(m.estornoDeId)));
  if (refsExternas.length) problemas.push(`${refsExternas.length} movimento(s) posteriores dependem de lançamentos desta importação`);
  const concExt = db.all('conciliacoes').filter(c => !criadosIds.has(c.id) && (c.movimentoIds.some(id => criadosIds.has(id)) || c.extratoIds.some(id => criadosIds.has(id))));
  if (concExt.length) problemas.push(`${concExt.length} conciliação(ões) posteriores usam registros desta importação`);
  const rep = db.all('repasses').filter(r => criadosIds.has(r.movimentoId));
  if (rep.length) problemas.push(`${rep.length} repasse(s) calculados sobre recebimentos desta importação`);
  const fechados = db.all('fechamentos').filter(f => f.status === 'fechado');
  if (fechados.length && imp.resumo?.dataInicial) {
    const f = fechados.find(f => f.mes >= imp.resumo.dataInicial.slice(0, 7) && f.mes <= (imp.resumo.dataFinal || '9999').slice(0, 7));
    if (f) problemas.push(`O período ${f.mes.split('-').reverse().join('/')} já foi fechado`);
  }
  return problemas.length ? { ok: false, motivo: problemas.join('; ') } : { ok: true };
}
export async function desfazer(impId, justificativa) {
  const v = podeDesfazer(impId);
  if (!v.ok) throw new ValidationError(`Não é possível desfazer: ${v.motivo}.`);
  const imp = db.get('importacoes', impId);
  const ops = [];
  const ordem = ['conciliacoes', 'movimentos', 'titulos', 'cobrancas', 'extrato', 'pessoas', 'contas', 'categorias', 'centros', 'formas', 'projetos', 'tags'];
  for (const store of ordem) for (const id of (imp.criados?.[store] || [])) if (db.get(store, id)) ops.push({ type: 'del', store, id });
  for (const a of imp.alterados || []) if (a.store !== 'regras') ops.push({ type: 'put', store: a.store, value: a.antes });
  ops.push({ type: 'put', store: 'importacoes', value: { ...imp, status: 'desfeita', desfeitaEm: nowISO(), desfeitaPor: db.getContext().user?.nome, justificativaDesfazer: justificativa } });
  await db.commit(ops, { perm: 'importacao.desfazer', acao: `Importação desfeita: ${imp.arquivoNome}`, justificativa });
}

/** Arquivo CSV de ocorrências (linhas com erro, revisão ou pendência). */
export function ocorrenciasCSV(imp) {
  const linhas = [['Linha', 'Ação', 'Aceita', 'Data', 'Descrição', 'Valor', 'Motivo']];
  for (const o of imp.ocorrencias || []) linhas.push([o.linha, o.acao, o.aceito ? 'sim' : 'não', o.data ? o.data.split('-').reverse().join('/') : '', o.descricao || '', o.valor !== null && o.valor !== undefined ? (o.valor / 100).toFixed(2).replace('.', ',') : '', o.motivo || '']);
  return '﻿' + linhas.map(r => r.map(c => { let x = String(c ?? ''); if (/^[=+\-@]/.test(x) && !/^-?\d/.test(x)) x = "'" + x; return /[;"\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x; }).join(';')).join('\r\n');
}

export { normalizar };

/** Período informado em linhas acima do cabeçalho (ex.: "Período a partir de 01/01/2025 até 31/12/2025"). */
export function periodoDoCabecalho(rows, linhaCab) {
  for (let i = 0; i < linhaCab; i++) {
    const t = (rows[i] || []).map(c => String(c ?? '')).join(' ');
    const m = t.match(/(\d{2}\/\d{2}\/\d{4}).*?(\d{2}\/\d{2}\/\d{4})/);
    if (m) return { inicio: m[1].split('/').reverse().join('-'), fim: m[2].split('/').reverse().join('-') };
  }
  return null;
}
