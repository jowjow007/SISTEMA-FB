// Alertas, fechamento mensal, repasses profissionais e metas/orçamento.

import * as db from '../lib/db.js';
import { uid, sumBy } from '../lib/util.js';
import { sum, pct, applyPct, fmt, fmtPct } from '../lib/money.js';
import { today, nowISO, ym, ymAdd, ymStart, ymEnd, addDays, diffDays, ymLabel, fmtDate } from '../lib/dates.js';
import { infoTitulo, novoTitulo, novaBaixa, idx, nomeCategoria } from './ledger.js';
import { catByCodigo } from './seed.js';
import * as R from './reports.js';
import { divergencias, confrontoSaldo } from '../recon/engine.js';

const { ValidationError } = db;
const cfg = () => db.getConfig('geral', {});

// =================== METAS E ORÇAMENTO ===================
export const PERIODOS_META = { mensal: 'Mensal', trimestral: 'Trimestral', anual: 'Anual' };
/** Meta aplicável a um mês (mensal direta; trimestral/anual proporcional ao mês). */
export function metaDoMes(tipo, mes, { categoriaId = null, centroId = null } = {}) {
  const metas = db.all('metas').filter(m => m.tipo === tipo && (m.categoriaId || null) === categoriaId && (m.centroId || null) === centroId);
  const y = mes.slice(0, 4), q = Math.floor((+mes.slice(5, 7) - 1) / 3) + 1;
  const mensal = metas.find(m => m.periodo === 'mensal' && m.referencia === mes);
  if (mensal) return mensal.valor;
  const tri = metas.find(m => m.periodo === 'trimestral' && m.referencia === `${y}-T${q}`);
  if (tri) return Math.round(tri.valor / 3);
  const ano = metas.find(m => m.periodo === 'anual' && m.referencia === y);
  if (ano) return Math.round(ano.valor / 12);
  const padrao = metas.find(m => m.periodo === 'mensal' && m.referencia === '*');
  return padrao ? padrao.valor : null;
}
export async function salvarMeta(d) {
  if (!['receita', 'despesa'].includes(d.tipo)) throw new ValidationError('Tipo de meta inválido.');
  if (!PERIODOS_META[d.periodo]) throw new ValidationError('Período inválido.');
  if (!d.referencia) throw new ValidationError('Informe a referência (mês, trimestre ou ano).');
  if (!(d.valor > 0)) throw new ValidationError('Informe o valor da meta.');
  const dup = db.all('metas').find(m => m.id !== d.id && m.tipo === d.tipo && m.periodo === d.periodo && m.referencia === d.referencia && (m.categoriaId || null) === (d.categoriaId || null) && (m.centroId || null) === (d.centroId || null));
  const v = { id: dup?.id || d.id || uid('met'), empresaId: db.getContext().empresaId, tipo: d.tipo, periodo: d.periodo, referencia: d.referencia, categoriaId: d.categoriaId || null, centroId: d.centroId || null, tipoContrato: d.tipoContrato || null, valor: d.valor, obs: d.obs || '', atualizadoEm: nowISO() };
  await db.put('metas', v, { perm: 'meta.editar', acao: dup ? 'Atualização de meta' : 'Cadastro de meta' });
  return v;
}
/** Orçamento x realizado por categoria-raiz de despesa no mês. */
export function orcamentoMes(mes) {
  const real = R.porCategoria(R.entradas({ inicio: ymStart(mes), fim: ymEnd(mes) }), { tipo: 'despesa', raiz: true, apenasResultado: false });
  const roots = db.all('categorias').filter(c => c.tipo === 'despesa' && !c.paiId && c.ativa !== false);
  return roots.map(c => {
    const meta = metaDoMes('despesa', mes, { categoriaId: c.id });
    const realizado = real.get(c.id) || 0;
    return { categoriaId: c.id, nome: c.nome, meta, realizado, pct: meta ? pct(realizado, meta) : null };
  }).filter(x => x.meta || x.realizado);
}

// =================== ALERTAS ===================
export function alertas({ hoje = today() } = {}) {
  const out = [];
  const c = cfg();
  const dias = c.alertaVencimentoDias ?? 5;
  const lim = addDays(hoje, dias);
  const add = (a) => out.push(a);
  const pag = R.abertos({ natureza: 'pagar', hoje });
  const venc = pag.filter(x => x.i.vencido);
  if (venc.length) add({ id: 'pagar_vencidas', gravidade: 'crit', icone: 'alert', titulo: `${venc.length} conta(s) a pagar vencida(s)`, detalhe: `Total de ${fmt(sum(venc.map(x => x.i.saldo)))}`, rota: '#/a-pagar?situacao=vencido' });
  const prox = pag.filter(x => !x.i.vencido && x.t.vencimento <= lim);
  if (prox.length) add({ id: 'pagar_proximas', gravidade: 'warn', icone: 'clock', titulo: `${prox.length} conta(s) a pagar vencem em até ${dias} dias`, detalhe: `Total de ${fmt(sum(prox.map(x => x.i.saldo)))}`, rota: '#/a-pagar?situacao=aberto' });
  const rec = R.abertos({ natureza: 'receber', hoje }).filter(x => x.i.vencido);
  if (rec.length) add({ id: 'receber_vencidas', gravidade: 'warn', icone: 'income', titulo: `${rec.length} recebimento(s) esperado(s) não recebido(s)`, detalhe: `Total vencido de ${fmt(sum(rec.map(x => x.i.saldo)))}`, rota: '#/inadimplencia' });
  const ag = R.aging({ hoje });
  if (ag.percentual !== null && ag.percentual > (c.inadimplenciaLimitePct ?? 10)) add({ id: 'inad_limite', gravidade: 'warn', icone: 'trendDown', titulo: `Inadimplência em ${fmtPct(ag.percentual)}`, detalhe: `Acima do limite configurado de ${fmtPct(c.inadimplenciaLimitePct ?? 10, 0)}`, rota: '#/inadimplencia' });
  const naoConc = db.all('movimentos').filter(m => m.refExterna?.startsWith('asaas:cob:') && !m.conciliacaoId && !m.estornadoPorId && diffDays(hoje, m.data) > 5);
  if (naoConc.length) add({ id: 'asaas_nao_conc', gravidade: 'info', icone: 'link', titulo: `${naoConc.length} recebimento(s) do Asaas sem conciliação com o extrato`, detalhe: 'Importe o extrato da conta Asaas para confirmar os créditos.', rota: '#/conciliacao' });
  const pendExt = db.all('extrato').filter(l => l.status === 'pendente');
  if (pendExt.length) add({ id: 'extrato_pendente', gravidade: 'warn', icone: 'inbox', titulo: `${pendExt.length} movimentação(ões) de extrato não conciliada(s)`, detalhe: `Valor absoluto: ${fmt(sum(pendExt.map(l => Math.abs(l.valor))))}`, rota: '#/nao-conciliadas' });
  for (const conta of db.all('contas').filter(x => x.ativa !== false)) {
    const s = confrontoSaldo(conta.id);
    if (s && s.diferenca !== 0) add({ id: `saldo_div_${conta.id}`, gravidade: 'crit', icone: 'scale', titulo: `Divergência de saldo em ${conta.nome}`, detalhe: `Extrato ${fmt(s.valor)} × sistema ${fmt(s.calculado)} em ${fmtDate(s.data)}`, rota: `#/conciliacao?conta=${conta.id}` });
  }
  const mes = ym(hoje);
  for (const o of orcamentoMes(mes)) {
    if (!o.meta) continue;
    const p = pct(o.realizado, o.meta);
    if (p >= 100) add({ id: `orc_${o.categoriaId}`, gravidade: 'crit', icone: 'target', titulo: `Orçamento estourado: ${o.nome}`, detalhe: `${fmt(o.realizado)} de ${fmt(o.meta)} (${fmtPct(p)})`, rota: '#/orcamento' });
    else if (p >= (c.orcamentoAlertaPct ?? 80)) add({ id: `orc_${o.categoriaId}`, gravidade: 'warn', icone: 'target', titulo: `Despesa perto do limite: ${o.nome}`, detalhe: `${fmt(o.realizado)} de ${fmt(o.meta)} (${fmtPct(p)})`, rota: '#/orcamento' });
  }
  const metaRec = metaDoMes('receita', mes);
  if (metaRec) {
    const real = R.totais(R.entradas({ inicio: ymStart(mes), fim: ymEnd(mes) })).receitasResultado;
    const decorrido = (+hoje.slice(8, 10)) / (+ymEnd(mes).slice(8, 10));
    if (decorrido > 0.5 && real < metaRec * decorrido * 0.8) add({ id: 'meta_receita', gravidade: 'warn', icone: 'target', titulo: 'Receita abaixo do ritmo da meta', detalhe: `${fmt(real)} de ${fmt(metaRec)} com ${Math.round(decorrido * 100)}% do mês decorrido`, rota: '#/metas-receita' });
  }
  const proj = R.projecao({ dias: 30, hoje });
  if (proj.cenarios.esperado < 0) add({ id: 'proj_negativa', gravidade: 'crit', icone: 'trendDown', titulo: 'Saldo projetado negativo em 30 dias', detalhe: `Cenário esperado: ${fmt(proj.cenarios.esperado)}`, rota: '#/projecoes' });
  // Redução significativa de receita: último mês fechado vs média dos 3 anteriores
  const s = R.serieMensal([ymAdd(mes, -4), ymAdd(mes, -3), ymAdd(mes, -2), ymAdd(mes, -1)]);
  const media3 = (s[0].receitas + s[1].receitas + s[2].receitas) / 3;
  if (media3 > 0 && s[3].receitas < media3 * 0.8) add({ id: 'queda_receita', gravidade: 'warn', icone: 'trendDown', titulo: `Receita de ${ymLabel(ymAdd(mes, -1))} caiu ${fmtPct(pct(media3 - s[3].receitas, media3))}`, detalhe: `${fmt(s[3].receitas)} contra média de ${fmt(Math.round(media3))} nos 3 meses anteriores`, rota: '#/comparacao' });
  // Crescimento atípico de gastos por categoria
  const comp = R.comparativoCategorias({ inicio: ymStart(ymAdd(mes, -1)), fim: ymEnd(ymAdd(mes, -1)) }, { inicio: ymStart(ymAdd(mes, -4)), fim: ymEnd(ymAdd(mes, -2)) }, { tipo: 'despesa' });
  for (const x of comp) {
    const mediaAnt = x.anterior / 3;
    if (mediaAnt > 0 && x.atual > mediaAnt * 1.5 && x.atual - mediaAnt > 50000) add({ id: `gasto_atipico_${x.id}`, gravidade: 'warn', icone: 'trendUp', titulo: `Gasto atípico: ${nomeCategoria(x.id, false)}`, detalhe: `${fmt(x.atual)} em ${ymLabel(ymAdd(mes, -1))} contra média de ${fmt(Math.round(mediaAnt))}`, rota: '#/comparacao' });
  }
  for (const ct of db.all('contratos').filter(k => k.situacao === 'ativo' && k.proximoReajuste)) {
    const d = diffDays(ct.proximoReajuste, hoje);
    if (d >= 0 && d <= 30) add({ id: `reajuste_${ct.id}`, gravidade: 'info', icone: 'percent', titulo: `Reajuste contratual em ${d} dia(s)`, detalhe: `${db.get('pessoas', ct.clienteId)?.nome || ''} — ${fmtDate(ct.proximoReajuste)}`, rota: '#/contratos' });
  }
  const mesAnt = ymAdd(mes, -1);
  const f = db.get('fechamentos', `${db.getContext().empresaId}:${mesAnt}`);
  if ((!f || f.status !== 'fechado') && +hoje.slice(8, 10) >= 10 && db.all('movimentos').some(m => ym(m.data) === mesAnt)) add({ id: `fech_${mesAnt}`, gravidade: 'warn', icone: 'lock', titulo: `Fechamento de ${ymLabel(mesAnt)} pendente`, detalhe: 'Revise as pendências e encerre o período.', rota: '#/fechamento' });
  const aprov = db.all('aprovacoes').filter(a => a.status === 'pendente');
  if (aprov.length) add({ id: 'aprovacoes', gravidade: 'info', icone: 'shield', titulo: `${aprov.length} aprovação(ões) pendente(s)`, detalhe: `Total de ${fmt(sum(aprov.map(a => a.valor || 0)))}`, rota: '#/aprovacoes' });
  const imps = db.all('importacoes').filter(i => i.status === 'concluida' && diffDays(hoje, i.criadoEm.slice(0, 10)) <= 3);
  for (const i of imps) {
    const prob = (i.ocorrencias || []).filter(o => o.acao === 'erro').length;
    add({ id: `imp_${i.id}`, gravidade: prob ? 'warn' : 'info', icone: 'upload', titulo: prob ? `Importação com ${prob} erro(s): ${i.arquivoNome}` : `Importação concluída: ${i.arquivoNome}`, detalhe: `${i.tipoLabel} — ${fmtDate(i.criadoEm.slice(0, 10))}`, rota: '#/historico-importacoes' });
  }
  const dispensados = new Set(db.getConfig(`alertas-dispensados:${db.getContext().user?.id}`, []));
  const ordem = { crit: 0, warn: 1, info: 2 };
  return out.filter(a => !dispensados.has(a.id)).sort((a, b) => ordem[a.gravidade] - ordem[b.gravidade]);
}
export async function dispensarAlerta(id) {
  const k = `alertas-dispensados:${db.getContext().user?.id}`;
  const atual = db.getConfig(k, []);
  await db.setConfig(k, [...new Set([...atual, id])].slice(-300));
}

// =================== FECHAMENTO MENSAL ===================
export function checklistFechamento(mes) {
  const ini = ymStart(mes), fim = ymEnd(mes);
  const itens = [];
  const add = (k, label, status, detalhe, rota) => itens.push({ k, label, status, detalhe, rota });
  const contas = db.all('contas').filter(c => c.ativa !== false && !['caixa', 'cartao'].includes(c.tipo));
  const semExtrato = contas.filter(c => {
    const linhas = db.all('extrato').filter(l => l.contaId === c.id);
    if (!linhas.length) return true;
    return !linhas.some(l => l.data >= addDays(fim, -6) && l.data <= addDays(fim, 6)) && !db.all('importacoes').some(i => i.contaId === c.id && i.status !== 'desfeita' && i.resumo?.dataFinal >= fim);
  });
  add('importacoes', 'Importações do período', semExtrato.length ? 'warn' : 'ok', semExtrato.length ? `Sem extrato até o fim do mês: ${semExtrato.map(c => c.nome).join(', ')}` : 'Extratos de todas as contas cobrem o mês.', '#/importacoes');
  const pend = db.all('extrato').filter(l => l.status === 'pendente' && l.data >= ini && l.data <= fim);
  add('conciliacao', 'Pendências de conciliação', pend.length ? 'fail' : 'ok', pend.length ? `${pend.length} linha(s) de extrato pendente(s) (${fmt(sum(pend.map(l => Math.abs(l.valor))))})` : 'Todas as linhas do mês estão conciliadas ou justificadas.', '#/nao-conciliadas');
  const divs = contas.map(c => ({ c, s: confrontoSaldo(c.id) })).filter(x => x.s && x.s.diferenca !== 0 && x.s.data >= ini && x.s.data <= addDays(fim, 31));
  add('saldos', 'Divergências de saldo', divs.length ? 'fail' : 'ok', divs.length ? divs.map(x => `${x.c.nome}: diferença ${fmt(x.s.diferenca)}`).join('; ') : 'Saldos calculados conferem com os extratos importados.', '#/conciliacao');
  const recA = catByCodigo('rec.aclassificar')?.id, despA = catByCodigo('desp.aclassificar')?.id;
  const naoClassR = db.all('titulos').filter(t => t.status !== 'cancelado' && t.competencia >= ini && t.competencia <= fim && t.rateio.some(r => r.categoriaId === recA));
  const naoClassD = db.all('titulos').filter(t => t.status !== 'cancelado' && t.competencia >= ini && t.competencia <= fim && t.rateio.some(r => r.categoriaId === despA));
  add('receitas_nc', 'Receitas não classificadas', naoClassR.length ? 'fail' : 'ok', naoClassR.length ? `${naoClassR.length} lançamento(s) em “Receitas a classificar”` : 'Nenhuma.', `#/lancamentos?categoria=${recA}`);
  add('despesas_nc', 'Despesas não classificadas', naoClassD.length ? 'fail' : 'ok', naoClassD.length ? `${naoClassD.length} lançamento(s) em “Despesas a classificar”` : 'Nenhuma.', `#/lancamentos?categoria=${despA}`);
  const incompletos = db.all('titulos').filter(t => t.status !== 'cancelado' && t.competencia >= ini && t.competencia <= fim && (!t.pessoaId || (t.natureza === 'receber' && !t.centroId)));
  add('incompletos', 'Lançamentos sem informações obrigatórias', incompletos.length ? 'warn' : 'ok', incompletos.length ? `${incompletos.length} sem cliente/fornecedor ou sem centro de resultado (receitas)` : 'Todos completos.', '#/lancamentos?incompletos=1');
  const vencidas = db.all('titulos').filter(t => t.vencimento >= ini && t.vencimento <= fim && infoTitulo(t).vencido);
  add('vencidas', 'Contas vencidas do mês', vencidas.length ? 'warn' : 'ok', vencidas.length ? `${vencidas.length} em aberto: ${fmt(sum(vencidas.map(t => infoTitulo(t).saldo)))}` : 'Nenhuma.', '#/lancamentos?situacao=vencido');
  const transfNI = pend.filter(l => /pix|ted|doc|transf/i.test(l.descricao));
  add('transferencias', 'Transferências não identificadas', transfNI.length ? 'warn' : 'ok', transfNI.length ? `${transfNI.length} movimentação(ões) com aparência de transferência sem identificação` : 'Nenhuma.', '#/nao-conciliadas');
  const rep = db.all('repasses').filter(r => r.status === 'calculado' && r.data >= ini && r.data <= fim);
  add('repasses', 'Repasses pendentes de aprovação', rep.length ? 'warn' : 'ok', rep.length ? `${rep.length} repasse(s) calculado(s): ${fmt(sum(rep.map(r => r.valor)))}` : 'Nenhum.', '#/repasses');
  const limiteDoc = cfg().exigirComprovanteAcima || 100000;
  const semDoc = db.all('titulos').filter(t => t.natureza === 'pagar' && t.valor >= limiteDoc && t.competencia >= ini && t.competencia <= fim && t.status !== 'cancelado' && !(t.anexosQtd > 0) && t.origem === 'manual');
  add('documentos', `Comprovantes de despesas acima de ${fmt(limiteDoc)}`, semDoc.length ? 'warn' : 'ok', semDoc.length ? `${semDoc.length} despesa(s) manuais sem comprovante anexado` : 'Comprovantes presentes.', '#/lancamentos?semanexo=1');
  return itens;
}
export function idFechamento(mes) { return `${db.getContext().empresaId}:${mes}`; }
export async function fecharMes(mes, obs = '') {
  const itens = checklistFechamento(mes);
  const k = R.kpis({ inicio: ymStart(mes), fim: ymEnd(mes) });
  const ant = db.get('fechamentos', idFechamento(mes));
  const v = { id: idFechamento(mes), empresaId: db.getContext().empresaId, mes, status: 'fechado', fechadoPor: db.getContext().user?.nome, fechadoEm: nowISO(), obs, checklist: itens.map(i => ({ k: i.k, status: i.status, detalhe: i.detalhe })), resumo: { receitas: k.receitas.valor, despesas: k.despesas.valor, resultado: k.resultado.valor, saldo: k.saldo.valor }, historico: [...(ant?.historico || []), { acao: 'fechamento', por: db.getContext().user?.nome, em: nowISO(), obs }] };
  await db.put('fechamentos', v, { perm: 'fechamento.fechar', acao: `Fechamento do período ${ymLabel(mes)}`, justificativa: obs || null });
}
export async function reabrirMes(mes, justificativa) {
  if (!justificativa || justificativa.length < 10) throw new ValidationError('A reabertura exige justificativa detalhada.');
  const ant = db.get('fechamentos', idFechamento(mes));
  if (!ant || ant.status !== 'fechado') throw new ValidationError('O período não está fechado.');
  await db.put('fechamentos', { ...ant, status: 'aberto', reabertoPor: db.getContext().user?.nome, reabertoEm: nowISO(), historico: [...(ant.historico || []), { acao: 'reabertura', por: db.getContext().user?.nome, em: nowISO(), justificativa }] }, { perm: 'fechamento.reabrir', acao: `Reabertura do período ${ymLabel(mes)}`, justificativa });
}

// =================== REPASSES ===================
export const TIPOS_REPASSE = {
  percentual_recebido: 'Percentual sobre a receita recebida',
  percentual_liquido: 'Percentual sobre a base líquida (recebido − tarifas − deduções)',
  fixo_por_recebimento: 'Valor fixo por recebimento',
  mensal_fixo: 'Remuneração mensal fixa',
};
export const ESCOPOS_REPASSE = { contrato: 'Contrato', cliente: 'Cliente', categoria: 'Categoria de receita', projeto: 'Projeto / processo', todos: 'Todas as receitas' };
export async function salvarRegraRepasse(d) {
  if (!d.profissionalId) throw new ValidationError('Selecione o profissional.');
  if (!TIPOS_REPASSE[d.tipo]) throw new ValidationError('Tipo de regra inválido.');
  if (!ESCOPOS_REPASSE[d.escopo]) throw new ValidationError('Escopo inválido.');
  if (d.escopo !== 'todos' && !d.escopoId) throw new ValidationError('Selecione o item do escopo.');
  if (d.tipo.startsWith('percentual') && !(d.percentual > 0 && d.percentual <= 100)) throw new ValidationError('Percentual deve estar entre 0 e 100.');
  if (!d.tipo.startsWith('percentual') && !(d.valorFixo > 0)) throw new ValidationError('Informe o valor fixo.');
  const v = { id: d.id || uid('rrp'), empresaId: db.getContext().empresaId, profissionalId: d.profissionalId, escopo: d.escopo, escopoId: d.escopoId || null, tipo: d.tipo, percentual: d.percentual || 0, valorFixo: d.valorFixo || 0, deducaoPercentual: d.deducaoPercentual || 0, inicio: d.inicio || '2000-01-01', fim: d.fim || null, ativa: d.ativa !== false, obs: d.obs || '', atualizadoEm: nowISO() };
  await db.put('regrasRepasse', v, { perm: 'repasse.gerir', acao: d.id ? 'Edição de regra de repasse' : 'Cadastro de regra de repasse' });
  return v;
}
function regraAplica(r, e) {
  if (r.escopo === 'todos') return true;
  if (r.escopo === 'contrato') return e.contratoId === r.escopoId;
  if (r.escopo === 'cliente') return e.pessoaId === r.escopoId;
  if (r.escopo === 'categoria') return e.categoriaId === r.escopoId || e.raizId === r.escopoId;
  if (r.escopo === 'projeto') return e.projetoId === r.escopoId;
  return false;
}
/**
 * Apura repasses do período (idempotente): id determinístico por recebimento e regra.
 * Recebimentos estornados cancelam repasses ainda não pagos e geram compensação se já pagos.
 */
export async function apurarRepasses({ inicio, fim }) {
  const regras = db.all('regrasRepasse').filter(r => r.ativa !== false);
  if (!regras.length) throw new ValidationError('Cadastre ao menos uma regra de repasse.');
  const ops = [];
  const existentes = new Map(db.all('repasses').map(r => [r.id, r]));
  const ent = R.entradasCaixa({ inicio, fim }).filter(e => e.tipo === 'receita' && !e.acrescimo && e.grupo === 'receita_operacional');
  const porMov = new Map();
  for (const e of ent) { const cur = porMov.get(e.movId) || { ...e, valor: 0 }; cur.valor += e.valor; porMov.set(e.movId, cur); }
  const movs = idx.movsPorTitulo();
  for (const e of porMov.values()) {
    const mov = db.get('movimentos', e.movId);
    if (!mov || mov.tipo === 'estorno') continue;
    for (const r of regras) {
      if (r.tipo === 'mensal_fixo') continue;
      if (e.data < r.inicio || (r.fim && e.data > r.fim)) continue;
      if (!regraAplica(r, e)) continue;
      const id = `${e.movId}:${r.id}`;
      const ex = existentes.get(id);
      if (mov.estornadoPorId) {
        if (ex && ex.status !== 'pago' && ex.status !== 'cancelado') ops.push({ type: 'put', store: 'repasses', value: { ...ex, status: 'cancelado', motivo: 'Recebimento estornado' } });
        else if (ex && ex.status === 'pago' && !existentes.get(`${id}:comp`)) ops.push({ type: 'put', store: 'repasses', value: { ...ex, id: `${id}:comp`, valor: -ex.valor, status: 'calculado', compensacaoDe: id, motivo: 'Compensação: recebimento estornado após o pagamento do repasse', criadoEm: nowISO() } });
        continue;
      }
      if (ex) continue;
      let base = e.valor;
      if (r.tipo === 'percentual_liquido') {
        const t = mov.tituloId ? db.get('titulos', mov.tituloId) : null;
        const fatura = t?.idExterno?.startsWith('asaas:') ? t.idExterno.slice(6) : null;
        const tarifa = fatura ? sum(db.all('movimentos').filter(m => m.refExterna === `asaas:tarifa:${fatura}`).map(m => -m.valor)) : 0;
        base = Math.max(0, base - tarifa - applyPct(base, r.deducaoPercentual || 0));
      }
      const valor = r.tipo === 'fixo_por_recebimento' ? r.valorFixo : applyPct(base, r.percentual);
      if (valor <= 0) continue;
      ops.push({ type: 'put', store: 'repasses', value: { id, empresaId: db.getContext().empresaId, regraId: r.id, profissionalId: r.profissionalId, movimentoId: e.movId, tituloId: mov.tituloId, clienteId: e.pessoaId, contratoId: e.contratoId, data: e.data, base, percentual: r.percentual, valor, status: 'calculado', descricao: `${TIPOS_REPASSE[r.tipo]} — ${db.get('pessoas', e.pessoaId)?.nome || 'cliente'}`, criadoEm: nowISO() } });
    }
  }
  // Remunerações mensais fixas
  for (const r of regras.filter(r => r.tipo === 'mensal_fixo')) {
    let m = ym(inicio);
    while (m <= ym(fim)) {
      const id = `${r.id}:${m}`;
      if (!existentes.has(id) && ymEnd(m) >= r.inicio && (!r.fim || ymStart(m) <= r.fim)) ops.push({ type: 'put', store: 'repasses', value: { id, empresaId: db.getContext().empresaId, regraId: r.id, profissionalId: r.profissionalId, data: ymEnd(m), base: null, valor: r.valorFixo, status: 'calculado', descricao: `Remuneração mensal fixa — ${ymLabel(m)}`, criadoEm: nowISO() } });
      m = ymAdd(m, 1);
    }
  }
  void movs;
  if (ops.length) await db.commit(ops, { perm: 'repasse.gerir', acao: `Apuração de repasses (${ops.length})` });
  return ops.length;
}
export async function aprovarRepasses(ids) {
  const ops = ids.map(id => db.get('repasses', id)).filter(r => r && r.status === 'calculado').map(r => ({ type: 'put', store: 'repasses', value: { ...r, status: 'aprovado', aprovadoPor: db.getContext().user?.nome, aprovadoEm: nowISO() } }));
  if (!ops.length) throw new ValidationError('Nenhum repasse calculado entre os selecionados.');
  await db.commit(ops, { perm: 'repasse.gerir', acao: `Aprovação de repasses (${ops.length})` });
}
/** Gera conta a pagar (e baixa, se informada a data) para os repasses aprovados de um profissional. */
export async function pagarRepasses(ids, { contaId, data, pagarAgora = true }) {
  const reps = ids.map(id => db.get('repasses', id)).filter(r => r && r.status === 'aprovado');
  if (!reps.length) throw new ValidationError('Selecione repasses aprovados.');
  const porProf = new Map();
  for (const r of reps) { const a = porProf.get(r.profissionalId) || []; a.push(r); porProf.set(r.profissionalId, a); }
  const ops = [];
  const cat = catByCodigo('desp.repasses');
  for (const [pid, lista] of porProf) {
    const total = sum(lista.map(r => r.valor));
    if (total <= 0) continue;
    const t = novoTitulo({ natureza: 'pagar', descricao: `Repasse profissional — ${db.get('pessoas', pid)?.nome || ''} (${lista.length} item(ns))`, valor: total, vencimento: data, competencia: data, pessoaId: pid, categoriaId: cat?.id, contaPrevistaId: contaId, origem: 'repasse' });
    t.status = 'pendente';
    ops.push({ type: 'put', store: 'titulos', value: t });
    if (pagarAgora) ops.push({ type: 'put', store: 'movimentos', value: novaBaixa(t, { data, contaId, valorPago: total, saldoAtual: total, origem: 'repasse' }) });
    for (const r of lista) ops.push({ type: 'put', store: 'repasses', value: { ...r, status: pagarAgora ? 'pago' : 'aprovado', tituloPagamentoId: t.id, pagoEm: pagarAgora ? data : null } });
  }
  await db.commit(ops, { perm: 'repasse.gerir', acao: 'Pagamento de repasses' });
}
export { sumBy, divergencias };
