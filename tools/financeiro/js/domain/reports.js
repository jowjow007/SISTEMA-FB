// Relatórios e indicadores. Todos os números são derivados dos registros gravados —
// nenhum valor é estimado sem que a premissa esteja explícita na tela.
//
// Convenção de contribuição (regime de caixa), por linha de rateio de um movimento:
//   categoria de RECEITA: +valor se entrada, −valor se saída (estorno de recebimento reduz receita)
//   categoria de DESPESA: +valor se saída, −valor se entrada (estorno de pagamento reduz despesa)
// Transferências e ajustes de saldo não têm categoria e nunca entram em receitas/despesas.

import * as db from '../lib/db.js';
import { allocate, sum, pct } from '../lib/money.js';
import { today, ym, ymAdd, ymStart, ymEnd, monthsBetween, addDays, diffDays, daysBetween, previousPeriod } from '../lib/dates.js';
import { idx, infoTitulo, saldoConta, contasNoTotal, categoriaRaiz } from './ledger.js';
import { GRUPOS } from './seed.js';
import { vigenteNoMes } from './cadastros.js';

// ---------- Iteradores ----------
function passaFiltro(e, f) {
  if (!f) return true;
  if (f.contaIds?.length && !f.contaIds.includes(e.contaId)) return false;
  if (f.categoriaId && e.categoriaId !== f.categoriaId && e.raizId !== f.categoriaId) return false;
  if (f.centroId && e.centroId !== f.centroId) return false;
  if (f.pessoaId && e.pessoaId !== f.pessoaId) return false;
  if (f.contratoId && e.contratoId !== f.contratoId) return false;
  if (f.projetoId && e.projetoId !== f.projetoId) return false;
  if (f.profissionalId && e.profissionalId !== f.profissionalId) return false;
  if (f.origem && e.origem !== f.origem) return false;
  return true;
}
/** Lançamentos gerenciais pelo regime de CAIXA (data efetiva do movimento). */
export function entradasCaixa({ inicio, fim, filtros = null } = {}) {
  const cats = idx.categorias(), tits = idx.titulos();
  const out = [];
  for (const m of db.all('movimentos')) {
    if ((inicio && m.data < inicio) || (fim && m.data > fim)) continue;
    if (!m.rateio || !m.rateio.length) continue;
    const t = m.tituloId ? tits.get(m.tituloId) : null;
    const d = Math.sign(m.valor);
    for (const r of m.rateio) {
      const c = cats.get(r.categoriaId);
      if (!c) continue;
      const valor = c.tipo === 'receita' ? d * r.valor : -d * r.valor;
      const e = {
        data: m.data, contaId: m.contaId, categoriaId: c.id, raizId: categoriaRaiz(c.id)?.id, grupo: c.grupo, tipo: c.tipo, valor,
        centroId: r.centroId || t?.centroId || null, projetoId: r.projetoId || t?.projetoId || null,
        pessoaId: m.pessoaId || t?.pessoaId || null, contratoId: t?.contratoId || null, profissionalId: t?.profissionalId || null,
        movId: m.id, tituloId: m.tituloId, origem: m.origem, acrescimo: !!r.acrescimo,
      };
      if (passaFiltro(e, filtros)) out.push(e);
    }
  }
  return out;
}
/** Lançamentos gerenciais pelo regime de COMPETÊNCIA (data de competência do título, líquido de descontos). */
export function entradasCompetencia({ inicio, fim, filtros = null } = {}) {
  const cats = idx.categorias();
  const out = [];
  for (const t of db.all('titulos')) {
    if (['cancelado', 'rascunho', 'rejeitado', 'aguardando_aprovacao'].includes(t.status)) continue;
    if ((inicio && t.competencia < inicio) || (fim && t.competencia > fim)) continue;
    const i = infoTitulo(t);
    const liquido = t.valor - i.descontos;
    if (liquido <= 0) continue;
    const partes = allocate(liquido, t.rateio.map(r => r.valor));
    t.rateio.forEach((r, k) => {
      const c = cats.get(r.categoriaId);
      if (!c) return;
      const e = { data: t.competencia, contaId: t.contaPrevistaId, categoriaId: c.id, raizId: categoriaRaiz(c.id)?.id, grupo: c.grupo, tipo: c.tipo, valor: partes[k], centroId: r.centroId || t.centroId, projetoId: r.projetoId || t.projetoId, pessoaId: t.pessoaId, contratoId: t.contratoId, profissionalId: t.profissionalId, tituloId: t.id, origem: t.origem };
      if (passaFiltro(e, filtros)) out.push(e);
    });
  }
  // Juros e multas são reconhecidos quando recebidos/pagos.
  for (const e of entradasCaixa({ inicio, fim, filtros })) if (e.acrescimo) out.push(e);
  return out;
}
export function entradas({ inicio, fim, regime = null, filtros = null }) {
  const r = regime || db.getConfig('geral', {}).regime || 'caixa';
  return r === 'competencia' ? entradasCompetencia({ inicio, fim, filtros }) : entradasCaixa({ inicio, fim, filtros });
}

// ---------- Totais ----------
export function totais(list) {
  const t = { receitas: 0, despesas: 0, receitasResultado: 0, despesasResultado: 0, foraResultadoEntradas: 0, foraResultadoSaidas: 0, porGrupo: {} };
  for (const e of list) {
    const g = GRUPOS[e.grupo];
    t.porGrupo[e.grupo] = (t.porGrupo[e.grupo] || 0) + (e.tipo === 'receita' ? e.valor : -e.valor);
    if (e.tipo === 'receita') { t.receitas += e.valor; if (g?.resultado) t.receitasResultado += e.valor; else t.foraResultadoEntradas += e.valor; }
    else { t.despesas += e.valor; if (g?.resultado) t.despesasResultado += e.valor; else t.foraResultadoSaidas += e.valor; }
  }
  t.resultado = t.receitasResultado - t.despesasResultado;
  return t;
}
export function porCategoria(list, { tipo, raiz = false, apenasResultado = true } = {}) {
  const m = new Map();
  for (const e of list) {
    if (tipo && e.tipo !== tipo) continue;
    if (apenasResultado && !GRUPOS[e.grupo]?.resultado) continue;
    const k = raiz ? e.raizId : e.categoriaId;
    m.set(k, (m.get(k) || 0) + e.valor);
  }
  return m;
}
export function porDimensao(list, chave, { tipo = null, apenasResultado = true } = {}) {
  const m = new Map();
  for (const e of list) {
    if (tipo && e.tipo !== tipo) continue;
    if (apenasResultado && !GRUPOS[e.grupo]?.resultado) continue;
    const k = typeof chave === 'function' ? chave(e) : (e[chave] || '__sem');
    const cur = m.get(k) || { receitas: 0, despesas: 0 };
    if (e.tipo === 'receita') cur.receitas += e.valor; else cur.despesas += e.valor;
    m.set(k, cur);
  }
  for (const v of m.values()) v.resultado = v.receitas - v.despesas;
  return m;
}

// ---------- Títulos em aberto ----------
export function abertos({ natureza, ate = null, hoje = today() } = {}) {
  const out = [];
  for (const t of db.all('titulos')) {
    if (natureza && t.natureza !== natureza) continue;
    const i = infoTitulo(t, hoje);
    if (!i.aberto || i.saldo <= 0) continue;
    if (ate && t.vencimento > ate) continue;
    out.push({ t, i });
  }
  return out;
}
export function totalAberto(natureza, { ate = null, hoje = today() } = {}) {
  const a = abertos({ natureza, ate, hoje });
  return { total: sum(a.map(x => x.i.saldo)), vencido: sum(a.filter(x => x.i.vencido).map(x => x.i.saldo)), qtd: a.length, qtdVencidos: a.filter(x => x.i.vencido).length };
}

/** Envelhecimento (aging) das contas a receber — faixas exigidas no painel de inadimplência. */
export const FAIXAS = [
  { k: 'a_vencer', label: 'A vencer', min: -Infinity, max: 0 },
  { k: 'v1_7', label: 'Vencido 1 a 7 dias', min: 1, max: 7 },
  { k: 'v8_15', label: 'Vencido 8 a 15 dias', min: 8, max: 15 },
  { k: 'v16_30', label: 'Vencido 16 a 30 dias', min: 16, max: 30 },
  { k: 'v31_60', label: 'Vencido 31 a 60 dias', min: 31, max: 60 },
  { k: 'v60', label: 'Vencido há mais de 60 dias', min: 61, max: Infinity },
];
export function aging({ hoje = today(), filtros = null } = {}) {
  const faixas = FAIXAS.map(f => ({ ...f, total: 0, qtd: 0, clientes: new Set(), itens: [] }));
  for (const { t, i } of abertos({ natureza: 'receber', hoje })) {
    if (filtros?.pessoaId && t.pessoaId !== filtros.pessoaId) continue;
    if (filtros?.contratoId && t.contratoId !== filtros.contratoId) continue;
    const dias = diffDays(hoje, t.vencimento);
    const f = faixas.find(x => dias >= x.min && dias <= x.max) || faixas[0];
    f.total += i.saldo; f.qtd++; if (t.pessoaId) f.clientes.add(t.pessoaId); f.itens.push({ t, i, dias });
  }
  const vencidas = faixas.slice(1);
  const totalVencido = sum(vencidas.map(f => f.total));
  const totalAbertoV = sum(faixas.map(f => f.total));
  const clientesInad = new Set(vencidas.flatMap(f => [...f.clientes]));
  return { faixas, totalVencido, totalAberto: totalAbertoV, clientesInadimplentes: clientesInad.size, percentual: pct(totalVencido, totalAbertoV) };
}
/** Índice de inadimplência histórico de um mês: vencido em aberto hoje / faturado (vencimento no mês). */
export function inadimplenciaMes(mes, hoje = today()) {
  let venc = 0, total = 0;
  for (const t of db.all('titulos')) {
    if (t.natureza !== 'receber' || ['cancelado', 'rascunho', 'rejeitado'].includes(t.status)) continue;
    if (ym(t.vencimento) !== mes) continue;
    const i = infoTitulo(t, hoje);
    total += t.valor;
    if (i.vencido) venc += i.saldo;
  }
  return { vencido: venc, faturado: total, percentual: pct(venc, total) };
}

// ---------- Séries ----------
export function serieMensal(meses, { regime = null, filtros = null } = {}) {
  const ini = ymStart(meses[0]), fim = ymEnd(meses[meses.length - 1]);
  const list = entradas({ inicio: ini, fim, regime, filtros });
  const map = new Map(meses.map(m => [m, { receitas: 0, despesas: 0 }]));
  for (const e of list) {
    if (!GRUPOS[e.grupo]?.resultado) continue;
    const k = ym(e.data);
    const cur = map.get(k);
    if (!cur) continue;
    if (e.tipo === 'receita') cur.receitas += e.valor; else cur.despesas += e.valor;
  }
  return meses.map(m => ({ mes: m, ...map.get(m), resultado: map.get(m).receitas - map.get(m).despesas }));
}
export function ultimosMeses(n, ref = today()) { const cur = ym(ref); return monthsBetween(ymAdd(cur, -(n - 1)), cur); }

/** Saldo consolidado ao fim de cada mês (contas no total). */
export function serieSaldo(meses, contas = null) {
  const ids = (contas || contasNoTotal()).map(c => c.id);
  const hoje = today();
  return meses.map(m => { const d = ymEnd(m) < hoje ? ymEnd(m) : hoje; return sum(ids.map(id => saldoConta(id, d))); });
}

// ---------- KPIs do painel ----------
export function kpis({ inicio, fim, regime = null, contaIds = null, hoje = today() }) {
  const atual = totais(entradas({ inicio, fim, regime }));
  const pp = previousPeriod(inicio, fim);
  const ant = totais(entradas({ inicio: pp.inicio, fim: pp.fim, regime }));
  const contas = contaIds ? db.all('contas').filter(c => contaIds.includes(c.id)) : contasNoTotal();
  const refSaldo = fim < hoje ? fim : hoje;
  const saldo = sum(contas.map(c => saldoConta(c.id, refSaldo)));
  const saldoAnt = sum(contas.map(c => saldoConta(c.id, pp.fim < hoje ? pp.fim : hoje)));
  const rec = totalAberto('receber', { hoje }), pag = totalAberto('pagar', { hoje });
  const recMes = totalAberto('receber', { ate: fim, hoje }), pagMes = totalAberto('pagar', { ate: fim, hoje });
  return {
    receitas: { valor: atual.receitasResultado, anterior: ant.receitasResultado },
    despesas: { valor: atual.despesasResultado, anterior: ant.despesasResultado },
    resultado: { valor: atual.resultado, anterior: ant.resultado },
    saldo: { valor: saldo, anterior: saldoAnt },
    aReceber: { valor: rec.total, vencido: rec.vencido, ateFim: recMes.total, qtd: rec.qtd },
    aPagar: { valor: pag.total, vencido: pag.vencido, ateFim: pagMes.total, qtd: pag.qtd },
    foraResultado: { entradas: atual.foraResultadoEntradas, saidas: atual.foraResultadoSaidas },
    periodoAnterior: pp,
  };
}

// ---------- DRE gerencial ----------
export function dre({ inicio, fim, regime = null, filtros = null }) {
  const list = entradas({ inicio, fim, regime, filtros });
  const cats = idx.categorias();
  const porGrupoCat = {};
  for (const e of list) {
    const g = e.grupo || 'sem_grupo';
    porGrupoCat[g] = porGrupoCat[g] || new Map();
    const root = categoriaRaiz(e.categoriaId);
    const key = root?.id || e.categoriaId;
    const cur = porGrupoCat[g].get(key) || { total: 0, filhos: new Map() };
    const v = e.tipo === 'receita' ? e.valor : e.valor; // valores positivos por natureza
    cur.total += v;
    if (root && root.id !== e.categoriaId) cur.filhos.set(e.categoriaId, (cur.filhos.get(e.categoriaId) || 0) + v);
    porGrupoCat[g].set(key, cur);
  }
  const g = (k) => sum([...(porGrupoCat[k]?.values() || [])].map(x => x.total));
  const linhasGrupo = (k) => [...(porGrupoCat[k]?.entries() || [])].sort((a, b) => b[1].total - a[1].total).map(([id, v]) => ({ id, nome: cats.get(id)?.nome || 'Sem categoria', valor: v.total, filhos: [...v.filhos.entries()].sort((a, b) => b[1] - a[1]).map(([cid, val]) => ({ id: cid, nome: cats.get(cid)?.nome || '?', valor: val })) }));
  const receitaBruta = g('receita_operacional');
  const deducoes = g('deducao');
  const receitaLiquida = receitaBruta - deducoes;
  const custos = g('custo_direto');
  const margem = receitaLiquida - custos;
  const pessoal = g('pessoal');
  const operacionais = g('despesa_operacional');
  const resultadoOperacional = margem - pessoal - operacionais;
  const recFin = g('receita_financeira'), despFin = g('despesa_financeira');
  const resultadoLiquido = resultadoOperacional + recFin - despFin;
  const fora = ['reembolso', 'terceiros', 'imobilizado', 'investimento', 'retirada', 'aporte', 'emprestimo'].map(k => {
    const ent = list.filter(e => e.grupo === k && e.tipo === 'receita').reduce((a, e) => a + e.valor, 0);
    const sai = list.filter(e => e.grupo === k && e.tipo === 'despesa').reduce((a, e) => a + e.valor, 0);
    return { grupo: k, label: GRUPOS[k].label, entradas: ent, saidas: sai };
  }).filter(x => x.entradas || x.saidas);
  return {
    linhas: [
      { k: 'receita_bruta', label: '(+) Receita bruta operacional', valor: receitaBruta, itens: linhasGrupo('receita_operacional'), nivel: 0 },
      { k: 'deducoes', label: '(−) Deduções e tributos sobre a receita', valor: -deducoes, itens: linhasGrupo('deducao'), nivel: 0 },
      { k: 'receita_liquida', label: '(=) Receita líquida', valor: receitaLiquida, total: true },
      { k: 'custos', label: '(−) Custos diretos (repasses e custas)', valor: -custos, itens: linhasGrupo('custo_direto'), nivel: 0 },
      { k: 'margem', label: '(=) Margem de contribuição', valor: margem, total: true, pct: pct(margem, receitaLiquida) },
      { k: 'pessoal', label: '(−) Pessoal e remunerações', valor: -pessoal, itens: linhasGrupo('pessoal'), nivel: 0 },
      { k: 'operacionais', label: '(−) Despesas operacionais e administrativas', valor: -operacionais, itens: linhasGrupo('despesa_operacional'), nivel: 0 },
      { k: 'resultado_operacional', label: '(=) Resultado operacional', valor: resultadoOperacional, total: true, pct: pct(resultadoOperacional, receitaLiquida) },
      { k: 'rec_fin', label: '(+) Receitas financeiras', valor: recFin, itens: linhasGrupo('receita_financeira'), nivel: 0 },
      { k: 'desp_fin', label: '(−) Despesas financeiras e tarifas', valor: -despFin, itens: linhasGrupo('despesa_financeira'), nivel: 0 },
      { k: 'resultado_liquido', label: '(=) Resultado líquido gerencial', valor: resultadoLiquido, total: true, grand: true, pct: pct(resultadoLiquido, receitaLiquida) },
    ],
    receitaBruta, receitaLiquida, resultadoOperacional, resultadoLiquido, fora,
  };
}

// ---------- DFC gerencial (método direto) ----------
export function dfc({ inicio, fim }) {
  const contas = contasNoTotal();
  const ids = new Set(contas.map(c => c.id));
  const list = entradasCaixa({ inicio, fim }).filter(e => ids.has(e.contaId));
  const atividades = { operacional: { entradas: 0, saidas: 0, itens: new Map() }, investimento: { entradas: 0, saidas: 0, itens: new Map() }, financiamento: { entradas: 0, saidas: 0, itens: new Map() } };
  for (const e of list) {
    const a = atividades[GRUPOS[e.grupo]?.dfc || 'operacional'];
    const fluxo = e.tipo === 'receita' ? e.valor : -e.valor;
    if (fluxo >= 0) a.entradas += fluxo; else a.saidas += -fluxo;
    const k = GRUPOS[e.grupo]?.label || e.grupo;
    a.itens.set(k, (a.itens.get(k) || 0) + fluxo);
  }
  let ajustes = 0, transfExternas = 0;
  for (const m of db.all('movimentos')) {
    if (!ids.has(m.contaId) || m.data < inicio || m.data > fim) continue;
    if (m.tipo === 'ajuste' || (m.tipo === 'estorno' && !m.rateio?.length && !m.transferenciaId)) ajustes += m.valor;
    if ((m.tipo === 'transferencia' || (m.tipo === 'estorno' && m.transferenciaId)) && !ids.has(m.contraContaId)) transfExternas += m.valor;
  }
  const saldoInicial = sum(contas.map(c => saldoConta(c.id, addDays(inicio, -1))));
  const saldoFinal = sum(contas.map(c => saldoConta(c.id, fim)));
  const variacao = Object.values(atividades).reduce((a, x) => a + x.entradas - x.saidas, 0) + ajustes + transfExternas;
  return { atividades, ajustes, transfExternas, saldoInicial, saldoFinal, variacao, diferenca: saldoFinal - saldoInicial - variacao };
}

// ---------- Balanço patrimonial gerencial ----------
export function balanco(data = today()) {
  const contas = db.all('contas').filter(c => c.ativa !== false);
  const disp = contas.filter(c => !['cartao', 'terceiros', 'investimento'].includes(c.tipo)).map(c => ({ nome: c.nome, valor: saldoConta(c.id, data) }));
  const inv = contas.filter(c => c.tipo === 'investimento').map(c => ({ nome: c.nome, valor: saldoConta(c.id, data) }));
  const terceiros = contas.filter(c => c.tipo === 'terceiros').map(c => ({ nome: c.nome, valor: saldoConta(c.id, data) }));
  const cartoes = contas.filter(c => c.tipo === 'cartao').map(c => ({ nome: c.nome, valor: -saldoConta(c.id, data) }));
  const receber = abertos({ natureza: 'receber', hoje: data });
  const pagar = abertos({ natureza: 'pagar', hoje: data });
  const imob = db.all('patrimonio').filter(p => p.situacao !== 'baixado').map(p => ({ nome: p.descricao, valor: valorGerencialBem(p, data) }));
  const repasses = db.all('repasses').filter(r => ['calculado', 'aprovado'].includes(r.status));
  const ativo = {
    disponibilidades: sum(disp.map(x => x.valor)), investimentos: sum(inv.map(x => x.valor)),
    receber: sum(receber.map(x => x.i.saldo)), receberVencido: sum(receber.filter(x => x.i.vencido).map(x => x.i.saldo)),
    imobilizado: sum(imob.map(x => x.valor)), terceiros: sum(terceiros.map(x => x.valor)),
  };
  const passivo = { pagar: sum(pagar.map(x => x.i.saldo)), cartoes: sum(cartoes.map(x => x.valor)), repasses: sum(repasses.map(r => r.valor)), terceiros: ativo.terceiros };
  const totalAtivo = ativo.disponibilidades + ativo.investimentos + ativo.receber + ativo.imobilizado + ativo.terceiros;
  const totalPassivo = passivo.pagar + passivo.cartoes + passivo.repasses + passivo.terceiros;
  return { data, ativo, passivo, totalAtivo, totalPassivo, patrimonioLiquido: totalAtivo - totalPassivo, detalhes: { disp, inv, terceiros, cartoes, imob } };
}
export function valorGerencialBem(p, data = today()) {
  if (!p.vidaUtilMeses || !p.dataAquisicao) return p.valorGerencial ?? p.valorAquisicao ?? 0;
  const meses = Math.max(0, Math.floor(diffDays(data, p.dataAquisicao) / 30.4375));
  const residual = p.valorResidual || 0;
  const depreciavel = (p.valorAquisicao || 0) - residual;
  return Math.max(residual, (p.valorAquisicao || 0) - Math.round(depreciavel * Math.min(1, meses / p.vidaUtilMeses)));
}

// ---------- Fluxo de caixa diário (realizado + previsto) ----------
export function fluxoDiario({ inicio, fim, contaIds = null, hoje = today() }) {
  const contas = contaIds ? db.all('contas').filter(c => contaIds.includes(c.id)) : contasNoTotal();
  const ids = new Set(contas.map(c => c.id));
  const dias = daysBetween(inicio, fim);
  const ent = new Map(), sai = new Map(), entP = new Map(), saiP = new Map();
  for (const m of db.all('movimentos')) {
    if (!ids.has(m.contaId) || m.data < inicio || m.data > fim) continue;
    if ((m.tipo === 'transferencia' || m.transferenciaId) && ids.has(m.contraContaId)) continue; // transferência interna entre contas do total
    if (m.valor > 0) ent.set(m.data, (ent.get(m.data) || 0) + m.valor); else sai.set(m.data, (sai.get(m.data) || 0) - m.valor);
  }
  for (const { t, i } of [...abertos({ natureza: 'receber', hoje }), ...abertos({ natureza: 'pagar', hoje })]) {
    if (t.contaPrevistaId && !ids.has(t.contaPrevistaId)) continue;
    if (t.status === 'aguardando_aprovacao') continue;
    const d = t.vencimento < hoje ? hoje : t.vencimento; // vencidos em aberto entram como previstos para hoje
    if (d < inicio || d > fim) continue;
    if (t.natureza === 'receber') entP.set(d, (entP.get(d) || 0) + i.saldo); else saiP.set(d, (saiP.get(d) || 0) + i.saldo);
  }
  let saldo = sum(contas.map(c => saldoConta(c.id, addDays(inicio, -1))));
  return dias.map(d => {
    const e = ent.get(d) || 0, s = sai.get(d) || 0, ep = d >= hoje ? (entP.get(d) || 0) : 0, sp = d >= hoje ? (saiP.get(d) || 0) : 0;
    saldo += e - s + ep - sp;
    return { data: d, entradas: e, saidas: s, entradasPrevistas: ep, saidasPrevistas: sp, saldo, realizado: d <= hoje };
  });
}

// ---------- Receita recorrente (assessorias) ----------
export function mrr(mes = ym(today())) {
  const contratos = db.all('contratos').filter(c => c.tipo === 'assessoria_mensal');
  const vigentes = contratos.filter(c => vigenteNoMes(c, mes));
  const contratada = sum(vigentes.map(c => c.valorMensal));
  const ids = new Set(contratos.map(c => c.id));
  const recebida = sum(entradasCaixa({ inicio: ymStart(mes), fim: ymEnd(mes) }).filter(e => e.tipo === 'receita' && (ids.has(e.contratoId) || e.raizId === idCatAssessoria())).map(e => e.valor));
  const novos = contratos.filter(c => c.inicio.slice(0, 7) === mes).length;
  const cancelados = contratos.filter(c => (c.fim && c.fim.slice(0, 7) === mes) || (c.encerradoEm && c.encerradoEm.slice(0, 7) === mes)).length;
  return { mes, contratada, recebida, ativos: vigentes.length, novos, cancelados, ticketMedio: vigentes.length ? Math.round(contratada / vigentes.length) : null };
}
function idCatAssessoria() { return db.all('categorias').find(c => c.codigo === 'rec.assessoria')?.id || null; }

// ---------- Projeções ----------
/**
 * Projeção de caixa por cenário. Premissas (exibidas na tela):
 *  - conservador: recebe apenas o que vence no prazo, aplicando a inadimplência média dos últimos 6 meses
 *    e desconsiderando títulos já vencidos; despesas 100%.
 *  - esperado: recebe a vencer com a inadimplência média e 50% dos vencidos até 60 dias; despesas 100%.
 *  - otimista: recebe 100% do a vencer e dos vencidos até 60 dias; despesas 100%.
 *  - contratos de assessoria sem título gerado no mês entram como receita prevista (sem duplicar títulos existentes).
 */
export function projecao({ dias = 90, hoje = today(), contaIds = null }) {
  const fim = addDays(hoje, dias);
  const contas = contaIds ? db.all('contas').filter(c => contaIds.includes(c.id)) : contasNoTotal();
  const saldoHoje = sum(contas.map(c => saldoConta(c.id, hoje)));
  const hist = ultimosMeses(7, hoje).slice(0, 6).map(m => inadimplenciaMes(m, hoje)).filter(x => x.faturado > 0);
  const taxaInad = hist.length ? sum(hist.map(x => x.vencido)) / sum(hist.map(x => x.faturado)) : 0;
  let receberPrazo = 0, receberVencido60 = 0, pagar = 0;
  for (const { t, i } of abertos({ hoje })) {
    if (t.status === 'aguardando_aprovacao') continue;
    if (t.natureza === 'pagar') { if (t.vencimento <= fim) pagar += i.saldo; continue; }
    if (t.vencimento >= hoje && t.vencimento <= fim) receberPrazo += i.saldo;
    else if (t.vencimento < hoje && diffDays(hoje, t.vencimento) <= 60) receberVencido60 += i.saldo;
  }
  // contratos de assessoria sem título no mês
  let contratosPrevistos = 0;
  const meses = monthsBetween(ym(hoje), ym(fim));
  const titulosPorContratoMes = new Set(db.all('titulos').filter(t => t.contratoId).map(t => `${t.contratoId}|${ym(t.vencimento)}`));
  const pessoasMes = new Set(db.all('titulos').filter(t => t.natureza === 'receber').map(t => `${t.pessoaId}|${ym(t.vencimento)}`));
  for (const c of db.all('contratos').filter(c => c.tipo === 'assessoria_mensal' && c.situacao === 'ativo')) {
    for (const m of meses) {
      if (!vigenteNoMes(c, m)) continue;
      const dia = String(Math.min(c.diaVencimento || 10, 28)).padStart(2, '0');
      const venc = `${m}-${dia}`;
      if (venc < hoje || venc > fim) continue;
      if (titulosPorContratoMes.has(`${c.id}|${m}`) || pessoasMes.has(`${c.clienteId}|${m}`)) continue;
      contratosPrevistos += c.valorMensal;
    }
  }
  const cen = (fPrazo, fVenc) => saldoHoje + Math.round((receberPrazo + contratosPrevistos) * fPrazo) + Math.round(receberVencido60 * fVenc) - pagar;
  return {
    hoje, fim, dias, saldoHoje, receberPrazo, receberVencido60, contratosPrevistos, pagar, taxaInadimplencia: taxaInad,
    cenarios: {
      conservador: cen(1 - taxaInad, 0),
      esperado: cen(1 - taxaInad, 0.5),
      otimista: cen(1, 1),
    },
  };
}

// ---------- Indicadores ----------
/**
 * Indicadores com fórmula documentada. `valor` é null quando não há denominador ou dado suficiente.
 */
export function indicadores({ inicio, fim, regime = null, hoje = today() }) {
  const list = entradas({ inicio, fim, regime });
  const t = totais(list);
  const d = dre({ inicio, fim, regime });
  const pp = previousPeriod(inicio, fim);
  const tAnt = totais(entradas({ inicio: pp.inicio, fim: pp.fim, regime }));
  const anoAnt = { inicio: `${+inicio.slice(0, 4) - 1}${inicio.slice(4)}`, fim: `${+fim.slice(0, 4) - 1}${fim.slice(4)}` };
  const tAno = totais(entradas({ inicio: anoAnt.inicio, fim: anoAnt.fim, regime }));
  const contas = contasNoTotal();
  const saldo = sum(contas.map(c => saldoConta(c.id, fim < hoje ? fim : hoje)));
  const proj30 = projecao({ dias: 30, hoje }).cenarios.esperado;
  const rec = totalAberto('receber', { hoje }), pag = totalAberto('pagar', { hoje });
  const ag = aging({ hoje });
  const porCli = porDimensao(list.filter(e => e.tipo === 'receita'), 'pessoaId', { tipo: 'receita' });
  const clientesComReceita = [...porCli.entries()].filter(([k, v]) => k !== '__sem' && v.receitas > 0);
  const top = clientesComReceita.sort((a, b) => b[1].receitas - a[1].receitas);
  const recOp = d.receitaBruta;
  const top1 = top[0]?.[1].receitas || 0;
  const top5 = sum(top.slice(0, 5).map(x => x[1].receitas));
  const m = mrr(ym(fim));
  const catsRoot = (cod) => db.all('categorias').find(c => c.codigo === cod)?.id;
  const sumRaiz = (cod, tipo) => sum(list.filter(e => e.tipo === tipo && e.raizId === catsRoot(cod)).map(e => e.valor));
  const recAssessoria = sumRaiz('rec.assessoria', 'receita');
  const recExito = sumRaiz('rec.exito', 'receita');
  const recAvulsos = sumRaiz('rec.judiciais', 'receita') + sumRaiz('rec.extrajudiciais', 'receita');
  const pessoal = d.linhas.find(l => l.k === 'pessoal').valor * -1;
  const tecnologia = sumRaiz('desp.tecnologia', 'despesa') + sumRaiz('desp.sistemas', 'despesa');
  const repasses = sumRaiz('desp.repasses', 'despesa');
  // Prazo médio de recebimento: média (data do recebimento − emissão/competência) ponderada por valor, títulos quitados no período.
  let pmrNum = 0, pmrDen = 0;
  for (const tt of db.all('titulos').filter(x => x.natureza === 'receber')) {
    const i = infoTitulo(tt, hoje);
    if (i.status !== 'quitado' && i.status !== 'conciliado') continue;
    if (!i.ultimoPagamento || i.ultimoPagamento < inicio || i.ultimoPagamento > fim) continue;
    const base = tt.emissao || tt.competencia;
    pmrNum += Math.max(0, diffDays(i.ultimoPagamento, base)) * tt.valor; pmrDen += tt.valor;
  }
  const meses = Math.max(1, monthsBetween(ym(inicio), ym(fim)).length);
  const custoFixoMensal = (pessoal + (d.linhas.find(l => l.k === 'operacionais').valor * -1)) / meses;
  const margemContribPct = d.receitaLiquida ? (d.linhas.find(l => l.k === 'margem').valor / d.receitaLiquida) : null;
  const linhasConc = db.all('extrato').filter(l => l.data >= inicio && l.data <= fim);
  const op = dfc({ inicio, fim }).atividades.operacional;
  const fco = op.entradas - op.saidas;
  const I = (grupo, nome, valor, formato, formula, extra = {}) => ({ grupo, nome, valor, formato, formula, ...extra });
  return [
    I('Financeiros', 'Receita bruta', recOp, 'money', 'Soma das receitas de natureza “receita operacional” no período.'),
    I('Financeiros', 'Receita líquida', d.receitaLiquida, 'money', 'Receita bruta − deduções e tributos sobre a receita.'),
    I('Financeiros', 'Resultado operacional', d.resultadoOperacional, 'money', 'Receita líquida − custos diretos − pessoal − despesas operacionais.'),
    I('Financeiros', 'Margem operacional', pct(d.resultadoOperacional, d.receitaLiquida), 'pct', 'Resultado operacional ÷ receita líquida × 100.'),
    I('Financeiros', 'Margem líquida', pct(d.resultadoLiquido, d.receitaLiquida), 'pct', 'Resultado líquido gerencial ÷ receita líquida × 100.'),
    I('Financeiros', 'Fluxo de caixa operacional', fco, 'money', 'Entradas − saídas das atividades operacionais (DFC, método direto), sem transferências internas.'),
    I('Financeiros', 'Saldo disponível', saldo, 'money', 'Soma dos saldos confirmados das contas marcadas para compor o total.'),
    I('Financeiros', 'Saldo projetado (30 dias, cenário esperado)', proj30, 'money', 'Saldo atual + recebimentos previstos (com inadimplência média) − pagamentos previstos em 30 dias.'),
    I('Financeiros', 'Capital de giro gerencial', saldo + rec.total - pag.total, 'money', 'Disponível + contas a receber em aberto − contas a pagar em aberto.'),
    I('Financeiros', 'Ponto de equilíbrio mensal', margemContribPct && margemContribPct > 0 ? Math.round(custoFixoMensal / margemContribPct) : null, 'money', 'Custos fixos mensais (pessoal + operacionais) ÷ margem de contribuição percentual.'),
    I('Financeiros', 'Índice de inadimplência', ag.percentual, 'pct', 'Valor vencido em aberto ÷ total a receber em aberto × 100.'),
    I('Financeiros', 'Índice de conciliação', linhasConc.length ? pct(linhasConc.filter(l => l.status !== 'pendente').length, linhasConc.length) : null, 'pct', 'Linhas de extrato conciliadas ou justificadas ÷ linhas importadas no período × 100.'),
    I('Financeiros', 'Despesas sobre faturamento', pct(t.despesasResultado, t.receitasResultado), 'pct', 'Despesas que entram no resultado ÷ receitas que entram no resultado × 100.'),
    I('Financeiros', 'Crescimento sobre o período anterior', pct(t.receitasResultado - tAnt.receitasResultado, tAnt.receitasResultado), 'pct', 'Variação das receitas em relação ao período imediatamente anterior de mesmo tamanho.'),
    I('Financeiros', 'Crescimento sobre o mesmo período do ano anterior', pct(t.receitasResultado - tAno.receitasResultado, tAno.receitasResultado), 'pct', 'Variação das receitas em relação ao mesmo intervalo do ano anterior.'),
    I('Escritório', 'Receita recorrente mensal contratada', m.contratada, 'money', 'Soma do valor mensal dos contratos de assessoria vigentes no último mês do período.'),
    I('Escritório', 'Receita de assessorias recebida', recAssessoria, 'money', 'Receitas na categoria “Assessoria jurídica mensal” e subcategorias no período.'),
    I('Escritório', 'Ticket médio por contrato de assessoria', m.ticketMedio, 'money', 'Receita recorrente contratada ÷ número de contratos vigentes.'),
    I('Escritório', 'Receita média por cliente', clientesComReceita.length ? Math.round(t.receitasResultado / clientesComReceita.length) : null, 'money', 'Receitas do período ÷ número de clientes com receita no período.'),
    I('Escritório', 'Honorários avulsos (judiciais e extrajudiciais)', recAvulsos, 'money', 'Receitas nas categorias de honorários judiciais e extrajudiciais avulsos.'),
    I('Escritório', 'Honorários de êxito recebidos', recExito, 'money', 'Receitas recebidas na categoria “Honorários de êxito”. Expectativas não são incluídas.'),
    I('Escritório', 'Repasses sobre receita', pct(repasses, recOp), 'pct', 'Despesas com repasses e parcerias ÷ receita bruta × 100.'),
    I('Escritório', 'Peso da folha e remunerações', pct(pessoal, recOp), 'pct', 'Pessoal e remunerações ÷ receita bruta × 100.'),
    I('Escritório', 'Despesas tecnológicas', tecnologia, 'money', 'Tecnologia e software + sistemas jurídicos.'),
    I('Eficiência', 'Prazo médio de recebimento', pmrDen ? Math.round(pmrNum / pmrDen) : null, 'dias', 'Média, ponderada pelo valor, de dias entre emissão/competência e recebimento dos títulos quitados no período.'),
    I('Eficiência', 'Valores vencidos a receber', rec.vencido, 'money', 'Saldo em aberto de contas a receber com vencimento anterior a hoje.'),
    I('Eficiência', 'Obrigações futuras', pag.total - pag.vencido, 'money', 'Contas a pagar em aberto ainda não vencidas.'),
    I('Eficiência', 'Percentual de receitas recorrentes', pct(recAssessoria, recOp), 'pct', 'Receita de assessorias ÷ receita bruta × 100.'),
    I('Eficiência', 'Dependência do maior cliente', pct(top1, t.receitasResultado), 'pct', 'Receita do maior cliente ÷ receitas do período × 100.'),
    I('Eficiência', 'Concentração nos 5 maiores clientes', pct(top5, t.receitasResultado), 'pct', 'Receita dos 5 maiores clientes ÷ receitas do período × 100.'),
    I('Eficiência', 'Tendência de despesas (vs. período anterior)', pct(t.despesasResultado - tAnt.despesasResultado, tAnt.despesasResultado), 'pct', 'Variação das despesas em relação ao período anterior de mesmo tamanho.'),
  ];
}

/** Comparação de categorias entre dois períodos (para alertas de crescimento atípico). */
export function comparativoCategorias(a, b, { tipo = 'despesa', regime = null } = {}) {
  const ca = porCategoria(entradas({ ...a, regime }), { tipo, raiz: true });
  const cb = porCategoria(entradas({ ...b, regime }), { tipo, raiz: true });
  const ids = new Set([...ca.keys(), ...cb.keys()]);
  return [...ids].map(id => ({ id, atual: ca.get(id) || 0, anterior: cb.get(id) || 0, variacao: (ca.get(id) || 0) - (cb.get(id) || 0), pct: pct((ca.get(id) || 0) - (cb.get(id) || 0), cb.get(id) || 0) }))
    .sort((x, y) => Math.abs(y.variacao) - Math.abs(x.variacao));
}
