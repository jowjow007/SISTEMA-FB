// Central de Importações (Asaas e extratos bancários), extratos importados, cobranças Asaas,
// histórico de importações e configuração de integrações.

import * as db from '../lib/db.js';
import { esc, fmtBytes, readFileAsArrayBuffer, download, uid, norm } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum } from '../lib/money.js';
import { today, fmtDate, fmtDateTime, nowISO, periodLabel, addDays } from '../lib/dates.js';
import { toast, toastErr, modal, confirmDialog, field, options, DataTable, statusBadge, emptyState, notice, dependencyNotice, progressBar, combobox, infoTip } from '../lib/ui.js';
import { can, modoPortal } from '../domain/auth.js';
import { chamarAsaas } from '../portal.js';
import * as L from '../domain/ledger.js';
import { lerArquivo, LIMITE_BYTES } from '../import/parsers.js';
import { LAYOUTS, detectar, autoMapear, normalizar, assinaturaCabecalho } from '../import/layouts.js';
import * as P from '../import/pipeline.js';
import { salvarRegra } from '../domain/regras.js';
import { salvarConta } from '../domain/cadastros.js';
import { catByCodigo, GRUPOS } from '../domain/seed.js';
import { previaSaldos, cobreAte } from '../import/meudinheiro.js';
import { app, pageHead, money, contasOptions, categoriasOptions, nomeConta, nomePessoa, pessoasItems, exportBar, bindExport, categoriasGrouped } from './common.js';

const ETAPAS = ['Arquivo', 'Identificação', 'Mapeamento', 'Pré-visualização', 'Cadastros', 'Duplicidades', 'Classificação', 'Conciliação', 'Confirmação', 'Resultado'];
const ACAO_LABEL = { criar: 'Criar', atualizar: 'Atualizar', vincular: 'Vincular', ignorar: 'Ignorar', revisar: 'Revisar', erro: 'Erro', pendente: 'Pendente' };
const ACAO_BADGE = { criar: 'pos', atualizar: 'info', vincular: 'brand', ignorar: '', revisar: 'warn', erro: 'neg', pendente: 'warn' };

// ======================= CENTRAL =======================
export async function central(ctx) {
  if (!can('importacao.executar')) throw new db.PermissionError('Somente sócios e gestores financeiros podem importar arquivos.');
  ctx.keepOnChange = true;
  const fonte = ctx.params.fonte || '';
  const st = { etapa: 0, s: null, fila: [] };
  const titulo = fonte === 'asaas' ? 'Central de Importações — Asaas' : fonte === 'banco' ? 'Importar extratos bancários' : fonte === 'meudinheiro' ? 'Migração do Meu Dinheiro' : 'Central de importações';
  const render = () => {
    ctx.el.innerHTML = `${pageHead(titulo, fonte === 'meudinheiro' ? 'No Meu Dinheiro: Relatórios › Lançamentos › Exportar (CSV) com todo o período. Todas as colunas são aproveitadas; nada é gravado antes da sua confirmação, e reimportar não duplica.' : 'Importação rápida e conferida: nada é gravado antes da sua confirmação, e reimportar o mesmo arquivo não duplica lançamentos.', `<a class="btn" href="#/historico-importacoes">${icon('history', 16)} Histórico</a><a class="btn" href="#/regras">${icon('filter', 16)} Regras</a>`)}
      <div class="steps" aria-label="Etapas">${ETAPAS.map((e, i) => `<div class="step ${i < st.etapa ? 'done' : i === st.etapa ? 'on' : ''}"><span>${i + 1}. ${e}</span><div class="bar"></div></div>`).join('')}</div>
      <div id="etapa"></div>`;
    const el = ctx.el.querySelector('#etapa');
    try { ETAPA_RENDER[st.etapa](el, st, render, fonte); } catch (e) { console.error(e); el.innerHTML = `<div class="state-err">${esc(e.message)}</div>`; }
  };
  render();
}

function navBtns(st, render, { proximo = 'Continuar', podeAvancar = true, extra = '', onNext = null, voltar = true } = {}) {
  const div = document.createElement('div');
  div.className = 'row';
  div.style.marginTop = '16px';
  div.innerHTML = `${voltar && st.etapa > 0 ? `<button class="btn ghost" data-nav="prev">${icon('chevL', 15)} Voltar</button>` : ''}<button class="btn ghost" data-nav="cancel">Cancelar importação</button><span class="spacer"></span>${extra}${proximo ? `<button class="btn primary" data-nav="next" ${podeAvancar ? '' : 'disabled'}>${esc(proximo)} ${icon('chevR', 15)}</button>` : ''}`;
  div.querySelector('[data-nav="prev"]')?.addEventListener('click', () => { st.etapa--; if (st.etapa === 2 && st.s?.ofx) st.etapa = 1; render(); });
  div.querySelector('[data-nav="cancel"]').onclick = () => { st.etapa = 0; st.s = null; render(); };
  div.querySelector('[data-nav="next"]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { if (onNext) { const r = await onNext(); if (r === false) { b.disabled = false; return; } } st.etapa++; render(); }
    catch (err) { toastErr(err); b.disabled = false; }
  });
  return div;
}

// ---------- Cobranças vindas da API do Asaas (Worker portal-fb-asaas) ----------
const COLUNAS_API = ['Identificador', 'Identificador externo', 'Nome', 'CPF ou CNPJ', 'Descrição', 'Valor', 'Valor original', 'Valor Líquido', 'Forma de pagamento', 'Tipo de cobrança', 'Situação', 'Vencimento', 'Vencimento original', 'Data de Pagamento', 'Data de confirmação', 'Data de crédito', 'Data estimada de crédito', 'Data de criação', 'Número da fatura', 'Número da parcela', 'Identificador do parcelamento', 'Número do Boleto'];
function celulaCSV(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? v.toFixed(2).replace('.', ',') : '';
  let t = String(v).replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@]/.test(t)) t = "'" + t;                     // nunca vira fórmula se alguém abrir no Excel
  return '"' + t.replace(/"/g, '""') + '"';
}
/** Monta o mesmo arquivo que a planilha "Cobranças › Exportar" do Asaas (CSV ;), guardado com a importação. */
export function arquivoDasCobrancas(d) {
  const linhas = [COLUNAS_API.map(celulaCSV).join(';'), ...d.linhas.map(r => COLUNAS_API.map(c => celulaCSV(r[c])).join(';'))];
  const nome = `asaas-api-cobrancas_${d.inicio}_a_${d.fim}${d.ambiente === 'teste' ? '_TESTE' : ''}.csv`;
  return new File(['﻿' + linhas.join('\r\n')], nome, { type: 'text/csv' });
}

const ETAPA_RENDER = [
  // 1 — Arquivo
  (el, st, render, fonte) => {
    const comApi = modoPortal() && fonte !== 'banco' && fonte !== 'meudinheiro';
    const iniApi = P.inicioImportacoes()?.data;
    const hoje = today();
    const padraoIni = iniApi && iniApi > addDays(hoje, -365) ? iniApi : hoje.slice(0, 8) + '01';
    el.innerHTML = `${comApi ? `<div class="card" style="margin-bottom:14px"><div class="card-head"><h3>${icon('plug', 17)} Buscar direto do Asaas</h3><span class="small muted" id="api-amb"></span></div><div class="card-body">
        <p class="small muted" style="margin-top:0">Traz as cobranças com vencimento <b>ou</b> pagamento no período (qualquer situação), no mesmo formato da planilha <b>Cobranças › Exportar</b>. Depois segue a mesma conferência: nada é gravado antes da sua confirmação e o que já existe não é duplicado. O extrato da conta continua pelo arquivo (abaixo).</p>
        <div class="row" style="flex-wrap:wrap;gap:10px;align-items:flex-end">
          ${field('De', `<input type="date" class="input" id="api-ini" value="${padraoIni}">`, { cls: '' })}
          ${field('Até', `<input type="date" class="input" id="api-fim" value="${hoje}">`, { cls: '' })}
          <button class="btn primary" id="api-buscar" style="margin-bottom:2px">${icon('download', 16)} Buscar cobranças</button>
        </div>
        <div id="api-msg" class="small" style="margin-top:8px"></div>
      </div></div>` : ''}
      <div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-body" style="padding-top:16px">
        <label class="dropzone" id="dz" tabindex="0">${icon('upload', 34)}<h4>Arraste o arquivo aqui ou clique para selecionar</h4><p class="muted small">XLSX, XLS, CSV ou OFX · até ${fmtBytes(LIMITE_BYTES)}</p><input type="file" id="fi" accept=".xlsx,.xls,.csv,.txt,.ofx,.qfx" hidden></label>
        <div id="lendo" class="hidden" style="margin-top:12px"><div class="progress"><span style="width:60%"></span></div><p class="small muted">Lendo arquivo…</p></div>
      </div></div>
      <div class="card"><div class="card-head"><h3>O que pode ser importado</h3></div><div class="card-body">
        <ul class="list">
          <li>${icon('receipt', 18)}<div class="grow"><div class="t1">Relatório de cobranças do Asaas</div><div class="t2">Recebidas, pendentes, vencidas. Cria contas a receber, registra recebimentos e tarifas.</div></div></li>
          <li>${icon('bank', 18)}<div class="grow"><div class="t1">Extrato da conta Asaas (XLSX ou OFX)</div><div class="t2">Cobranças recebidas, tarifas, Pix e transferências — confere com as cobranças.</div></div></li>
          <li>${icon('users', 18)}<div class="grow"><div class="t1">Cadastro de clientes do Asaas</div><div class="t2">Cria ou completa cadastros (CPF/CNPJ, e-mail, telefone).</div></div></li>
          <li>${icon('database', 18)}<div class="grow"><div class="t1">Exportação do Meu Dinheiro (CSV)</div><div class="t2">Migração do histórico completo: contas, categorias, contatos, centros, projetos, lançamentos pagos e pendentes.</div></div></li>
          <li>${icon('wallet', 18)}<div class="grow"><div class="t1">Extratos bancários (OFX, CSV, XLSX)</div><div class="t2">Qualquer banco ou conta de pagamento; perfis de leitura reutilizáveis.</div></div></li>
        </ul>
        <div class="notice info" style="margin-top:10px">${icon('shield', 18)}<div>O arquivo é lido somente neste navegador, nunca é executado (fórmulas e macros são ignoradas) e fica guardado para auditoria junto da importação.</div></div>
        <div class="small muted" style="margin-top:10px">No Asaas: <b>Cobranças › Exportar</b> (planilha) e <b>Extrato › Exportar</b> (XLSX ou OFX).</div>
      </div></div></div>`;
    const dz = el.querySelector('#dz'), fi = el.querySelector('#fi');
    const processar = async (file) => {
      el.querySelector('#lendo').classList.remove('hidden');
      try {
        const buf = await readFileAsArrayBuffer(file);
        const leitura = await lerArquivo(file, buf);
        const s = await P.iniciarSessao(file, buf, leitura);
        s.fonte = fonte;
        if (leitura.formato === 'ofx') {
          s.ofx = leitura.ofx;
          s.tipo = leitura.ofx.asaas ? 'asaas_extrato' : 'extrato_bancario';
          s.deteccao = { tipo: s.tipo, confianca: 100 };
        } else {
          s.abaIdx = 0;
          prepararAba(s);
        }
        st.s = s; st.etapa = 1; render();
      } catch (e) { toastErr(e); el.querySelector('#lendo').classList.add('hidden'); }
    };
    fi.onchange = () => fi.files[0] && processar(fi.files[0]);
    if (comApi) {
      chamarAsaas('/financeiro/status').then(d => {
        const a = el.querySelector('#api-amb');
        if (a) a.textContent = d.ambiente === 'teste' ? 'Ambiente de TESTE (sandbox)' : 'Conta real (produção)';
      }).catch(() => {});
      el.querySelector('#api-buscar').onclick = async (e) => {
        const b = e.currentTarget, msg = el.querySelector('#api-msg');
        const ini = el.querySelector('#api-ini').value, fim = el.querySelector('#api-fim').value;
        if (!ini || !fim || fim < ini) { toast('Escolha um período válido.', 'warn'); return; }
        b.disabled = true; msg.className = 'small muted'; msg.textContent = 'Buscando no Asaas… (pode levar alguns segundos)';
        try {
          const d = await chamarAsaas(`/financeiro/cobrancas?inicio=${encodeURIComponent(ini)}&fim=${encodeURIComponent(fim)}`);
          if (!d.linhas?.length) { msg.textContent = 'Nenhuma cobrança com vencimento ou pagamento nesse período.'; b.disabled = false; return; }
          if (d.truncado) toast('O período tem cobranças demais para uma busca só; parte ficou de fora. Busque períodos menores.', 'warn', 8000);
          const file = arquivoDasCobrancas(d);
          msg.textContent = `${d.linhas.length} cobranças encontradas${d.ambiente === 'teste' ? ' (ambiente de teste)' : ''}. Abrindo a conferência…`;
          await processar(file);
        } catch (err) { msg.className = 'small neg'; msg.textContent = err.message || String(err); b.disabled = false; }
      };
    }
    dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') fi.click(); });
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('over'); }));
    dz.addEventListener('drop', (e) => { const f = e.dataTransfer.files[0]; if (f) processar(f); });
  },

  // 2 — Identificação automática
  (el, st, render) => {
    const s = st.s;
    const contaPadrao = escolherContaPadrao(s);
    if (!s.contaId) s.contaId = contaPadrao;
    s.opcoes = s.opcoes || {};
    if (!s.opcoes.contaDinheiroId) s.opcoes.contaDinheiroId = db.all('contas').find(c => c.tipo === 'caixa')?.id || '';
    const iniMD = P.inicioImportacoes();
    if (s.opcoes.inicio === undefined) s.opcoes.inicio = iniMD?.data || null;
    const det = s.deteccao;
    const tipos = Object.entries(LAYOUTS).map(([k, v]) => ({ value: k, label: v.label }));
    el.innerHTML = `<div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Arquivo</h3></div><div class="card-body"><dl class="dl">
        <dt>Nome</dt><dd>${esc(s.arquivo.nome)}</dd><dt>Tamanho</dt><dd>${fmtBytes(s.arquivo.tamanho)}</dd>
        <dt>Formato</dt><dd>${s.ofx ? 'OFX' : esc((s.leitura.formato || '').toUpperCase())}${s.leitura.codificacao ? ` · codificação ${esc(s.leitura.codificacao)}` : ''}${s.leitura.delimitador ? ` · separador “${s.leitura.delimitador === '\t' ? 'tab' : esc(s.leitura.delimitador)}”` : ''}</dd>
        ${s.ofx ? `<dt>Instituição</dt><dd>${esc(s.ofx.org || '—')} (${esc(s.ofx.bankId || '')})</dd><dt>Conta no arquivo</dt><dd>${esc(s.ofx.acctId || '—')}</dd><dt>Período</dt><dd>${fmtDate(s.ofx.dtStart)} a ${fmtDate(s.ofx.dtEnd)}</dd>` : ''}
        ${!s.ofx && s.leitura.abas.length > 1 ? `<dt>Aba</dt><dd><select class="select" id="aba">${options(s.leitura.abas.map((a, i) => ({ value: i, label: `${a.nome} (${a.rows.length} linhas)` })), s.abaIdx)}</select></dd>` : ''}
        <dt>Impressão digital</dt><dd><code class="small">${esc(s.arquivo.hash.slice(0, 16))}…</code></dd>
      </dl>
      ${s.anterior.length ? notice('warn', `Este mesmo arquivo já foi importado em ${s.anterior.map(i => fmtDateTime(i.criadoEm)).join(', ')}. Pode continuar: registros já existentes serão reconhecidos e <b>não serão duplicados</b>.`) : ''}
      ${s.leitura.aviso ? notice('info', esc(s.leitura.aviso)) : ''}
      </div></div>
      <div class="card"><div class="card-head"><h3>Identificação</h3></div><div class="card-body">
        ${det ? `<div class="notice ${det.confianca >= 70 ? 'ok' : 'warn'}" style="margin-bottom:12px">${icon(det.confianca >= 70 ? 'checkCircle' : 'alert', 18)}<div>Identificado como <b>${esc(LAYOUTS[det.tipo]?.label || det.tipo)}</b> — confiança ${det.confianca}%${!s.ofx ? `, cabeçalho na linha ${det.linha + 1}` : ''}.</div></div>` : notice('warn', 'Não foi possível identificar o tipo automaticamente. Escolha abaixo e faça o mapeamento das colunas.')}
        <div class="form-grid">
          ${!s.ofx ? field('Tipo de arquivo', `<select class="select" id="tipo">${options(tipos, s.tipo, { empty: 'Selecione…' })}</select>`, { req: true }) : ''}
          ${s.tipo === 'meudinheiro' ? `${s.avisoExportacao ? `<div class="field">${notice('warn', '<b>O arquivo termina com uma mensagem de erro do Meu Dinheiro</b> (“Erro inesperado”). A exportação pode ter sido interrompida antes do fim. Antes de migrar de vez, confira no Meu Dinheiro se o total de lançamentos bate com o desta importação — ou exporte por períodos menores.')}</div>` : ''}
            ${field('Importar somente lançamentos até', `<input type="date" class="input" id="md-corte" value="${s.md?.corte || ''}">`, { cls: 'c6', hint: 'Em branco = tudo (recomendado). Depois da migração, as importações do Asaas e dos bancos passam a considerar só o que vier depois desta data — ou, em branco, da data da exportação.' })}
            <div class="field c6"><label class="switch" style="margin-top:26px"><input type="checkbox" id="md-pend" ${s.md?.pendentes !== false ? 'checked' : ''}> Importar lançamentos pendentes (em aberto)</label></div>` : ''}
          ${!['asaas_clientes', 'meudinheiro'].includes(s.tipo) ? field(s.tipo === 'asaas_cobrancas' ? 'Conta Asaas que recebe as cobranças' : 'Conta financeira deste extrato', `<select class="select" id="conta">${contasOptions(s.contaId, { empty: 'Selecione…' })}</select>`, { req: true, hint: s.ofx?.acctId ? 'A conta escolhida será lembrada para os próximos arquivos desta conta.' : '' }) : ''}
          ${s.tipo && !['asaas_clientes', 'meudinheiro'].includes(s.tipo) ? field('Considerar somente a partir de', `<input type="date" class="input" id="ini" value="${s.opcoes.inicio || ''}">`, { cls: 'c6', hint: iniMD ? `O que vier antes já está registrado pela migração do Meu Dinheiro (exportação de ${fmtDate(iniMD.importacao.mdCobreAte)}) e será ignorado. Em branco = tudo.` : 'Em branco = tudo. Use para não repetir um período já lançado por outra fonte.' }) : ''}
          ${s.tipo === 'asaas_cobrancas' ? field('Recebimentos “em dinheiro” vão para', `<select class="select" id="din">${contasOptions(s.opcoes.contaDinheiroId, { empty: 'Não importar recebimentos em dinheiro' })}</select>`, { hint: 'Cobranças marcadas como recebidas fora do Asaas.' }) : ''}
          ${s.tipo === 'asaas_cobrancas' || s.tipo === 'asaas_extrato' ? field('Categoria padrão para recebimentos sem regra', `<select class="select" id="catp">${categoriasOptions('receita', s.opcoes.categoriaPadraoId || '', { empty: 'Nenhuma — deixar “a classificar”' })}</select>`, { hint: 'Regras e contratos têm prioridade sobre este padrão.' }) : ''}
          ${!s.ofx ? field('Linha do cabeçalho', `<input type="number" class="input" id="lin" min="1" value="${(s.linhaCabecalho ?? 0) + 1}">`, { cls: 'c6' }) : ''}
        </div>
      </div></div></div>`;
    el.querySelector('#aba')?.addEventListener('change', (e) => { s.abaIdx = +e.target.value; prepararAba(s); render(); });
    el.querySelector('#tipo')?.addEventListener('change', (e) => { s.tipo = e.target.value; s.mapa = s.tipo ? autoMapear(s.headers, s.tipo) : {}; s.contaId = escolherContaPadrao(s); render(); });
    el.querySelector('#lin')?.addEventListener('change', (e) => { s.linhaCabecalho = Math.max(0, (+e.target.value || 1) - 1); s.headers = s.leitura.abas[s.abaIdx].rows[s.linhaCabecalho].map(c => String(c ?? '')); s.mapa = s.tipo ? autoMapear(s.headers, s.tipo) : {}; render(); });
    el.querySelector('#conta')?.addEventListener('change', (e) => { s.contaId = e.target.value; });
    el.querySelector('#din')?.addEventListener('change', (e) => { s.opcoes.contaDinheiroId = e.target.value; });
    el.querySelector('#catp')?.addEventListener('change', (e) => { s.opcoes.categoriaPadraoId = e.target.value || null; });
    el.querySelector('#ini')?.addEventListener('change', (e) => { s.opcoes.inicio = e.target.value || null; });
    el.querySelector('#md-corte')?.addEventListener('change', (e) => { s.mdOpcoes = { ...(s.mdOpcoes || {}), corte: e.target.value || null }; if (s.md) s.md.corte = e.target.value || null; });
    el.querySelector('#md-pend')?.addEventListener('change', (e) => { s.mdOpcoes = { ...(s.mdOpcoes || {}), pendentes: e.target.checked }; if (s.md) s.md.pendentes = e.target.checked; });
    el.appendChild(navBtns(st, render, {
      onNext: async () => {
        if (!s.tipo) { toast('Escolha o tipo de arquivo.', 'warn'); return false; }
        if (!['asaas_clientes', 'meudinheiro'].includes(s.tipo) && !s.contaId) { toast('Selecione a conta financeira.', 'warn'); return false; }
        if (s.ofx) { // OFX não precisa de mapeamento: pula para a análise
          if (s.ofx.acctId) await lembrarContaOFX(s);
          await rodarAnalise(s);
          st.etapa = 3; render(); return false;
        }
      },
    }));
  },

  // 3 — Leitura e mapeamento
  (el, st, render) => {
    const s = st.s;
    const L0 = LAYOUTS[s.tipo];
    const dados = s.leitura.abas[s.abaIdx].rows.slice(s.linhaCabecalho + 1, s.linhaCabecalho + 4);
    const headerOpts = [{ value: '', label: '— não presente no arquivo —' }, ...s.headers.map((h, i) => ({ value: i, label: `${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}: ${h || '(sem título)'}` }))];
    const naoMapeadas = s.headers.map((h, i) => ({ h, i })).filter(x => x.h && !Object.values(s.mapa).includes(x.i));
    el.innerHTML = `<div class="card"><div class="card-head"><h3>Mapeamento de colunas — ${esc(L0.label)}</h3><div class="tools"><span class="small muted">${Object.keys(s.mapa).length} de ${Object.keys(L0.campos).length} campos reconhecidos</span></div></div>
      <div class="card-body">${notice('info', 'Confira cada campo. Campos ausentes ficam em branco — o sistema nunca inventa dados. Campos obrigatórios precisam estar mapeados.')}
      <div class="table-wrap" style="margin-top:12px"><table class="t compact"><thead><tr><th>Campo do sistema</th><th>Coluna do arquivo</th><th>Exemplos lidos</th></tr></thead><tbody>
      ${Object.entries(L0.campos).filter(([k]) => !(L0.proibidos || []).includes(k)).map(([k, c]) => `<tr><td><b>${esc(c.label)}</b>${L0.obrigatorios.includes(k) ? ' <span class="req" style="color:var(--neg)">*</span>' : ''}</td><td><select class="select" data-campo="${k}" style="min-width:220px">${options(headerOpts, s.mapa[k] ?? '')}</select></td><td class="small muted ellipsis" style="max-width:320px" data-ex="${k}"></td></tr>`).join('')}
      </tbody></table></div>
      ${naoMapeadas.length ? `<p class="small muted" style="margin-top:10px">Colunas do arquivo não utilizadas: ${naoMapeadas.map(x => `<span class="tag">${esc(x.h)}</span>`).join(' ')}</p>` : ''}
      <label class="switch" style="margin-top:10px"><input type="checkbox" id="salvar-perfil" checked> Lembrar este mapeamento para arquivos com o mesmo cabeçalho</label>
      </div></div>`;
    const ex = (k) => { const ci = s.mapa[k]; const t = el.querySelector(`[data-ex="${k}"]`); if (t) t.textContent = ci === undefined || ci === '' ? '' : dados.map(r => r[ci]).filter(v => v !== '' && v !== undefined).slice(0, 3).join(' · '); };
    Object.keys(L0.campos).forEach(ex);
    el.querySelectorAll('[data-campo]').forEach(sel => sel.onchange = () => { const k = sel.dataset.campo; if (sel.value === '') delete s.mapa[k]; else s.mapa[k] = +sel.value; ex(k); });
    el.appendChild(navBtns(st, render, {
      proximo: 'Ler e analisar',
      onNext: async () => {
        const faltam = L0.obrigatorios.filter(k => s.mapa[k] === undefined);
        if (s.tipo === 'extrato_bancario' && s.mapa.valor === undefined && s.mapa.credito === undefined && s.mapa.debito === undefined) faltam.push('valor');
        if (faltam.length) { toast(`Mapeie os campos obrigatórios: ${faltam.map(k => L0.campos[k]?.label || k).join(', ')}.`, 'warn'); return false; }
        if (el.querySelector('#salvar-perfil').checked) await salvarPerfil(s);
        await rodarAnalise(s);
      },
    }));
  },

  // 4 — Pré-visualização
  (el, st, render) => {
    const s = st.s, r = s.resumo;
    el.innerHTML = `<div class="stat-mini" style="margin-bottom:14px">
      <div class="sm"><div class="l">Registros identificados</div><div class="v">${r.total}</div></div>
      <div class="sm"><div class="l">Valor total</div><div class="v">${fmt(r.valorTotal)}</div></div>
      <div class="sm pos"><div class="l">Válidos</div><div class="v">${r.validos}</div></div>
      <div class="sm neg"><div class="l">Incompletos/erros</div><div class="v">${r.incompletos}</div></div>
      <div class="sm warn"><div class="l">Suspeitos (revisar)</div><div class="v">${r.suspeitos}</div></div>
      <div class="sm info"><div class="l">Já importados / duplicados</div><div class="v">${r.jaImportados + r.duplicadosArquivo}</div></div>
      <div class="sm"><div class="l">Período</div><div class="v" style="font-size:14px">${r.dataInicial ? `${fmtDate(r.dataInicial)} a ${fmtDate(r.dataFinal)}` : '—'}</div></div>
    </div>
    ${s.tipo === 'meudinheiro' ? avisosMD(s) : ''}
    ${r.anteriores ? notice('info', `${r.anteriores} registro(s) anteriores a ${fmtDate(s.opcoes.inicio)} serão ignorados: esse período já está registrado pela migração do Meu Dinheiro. Para trazê-los mesmo assim, volte à etapa 2 e apague a data de início.`) : ''}
    ${s.saldos && (s.saldos.inicial !== null || s.saldos.final !== null) ? notice('info', `Saldos informados no arquivo: ${s.saldos.inicial !== null ? `inicial ${fmt(s.saldos.inicial)} (${fmtDate(s.saldos.dataInicial)})` : ''}${s.saldos.final !== null ? ` · final ${fmt(s.saldos.final)} (${fmtDate(s.saldos.dataFinal)})` : ''}. Serão usados para conferir o saldo calculado.`) : ''}
    <div class="card" style="margin-top:14px"><div class="card-head"><h3>Registros lidos</h3><div class="tools"><select class="select" id="flt" style="width:auto">${options([{ value: '', label: 'Todos' }, { value: 'erro', label: 'Somente com erro' }, { value: 'revisar', label: 'Somente para revisar' }], '')}</select></div></div><div id="tb"></div></div>`;
    const tbl = tabelaRegistros(el.querySelector('#tb'), s, { mostrarMotivo: true });
    el.querySelector('#flt').onchange = (e) => tbl.setRows(s.registros.filter(x => !e.target.value || x._acao === e.target.value));
    el.appendChild(navBtns(st, render, { podeAvancar: r.validos > 0 }));
  },

  // 5 — Correspondência com cadastros
  (el, st, render) => {
    const s = st.s;
    if (s.tipo === 'meudinheiro') return etapaMapeamentoMD(el, st, render);
    const grupos = new Map();
    for (const r of s.registros) {
      const p = r._plano?.pessoa;
      if (!p) continue;
      const nomeArq = r.clienteNome || r.nome || r._descricao || p.nome;
      const k = (r.documento || '') + '|' + norm(nomeArq);
      const g = grupos.get(k) || { nomeArq, documento: r.documento, pessoa: p, conf: r._plano.pConf || (p._nova ? 'nova' : 'alta'), motivo: r._plano.pMotivo || '', regs: [] };
      g.regs.push(r);
      grupos.set(k, g);
    }
    const lista = [...grupos.values()].sort((a, b) => ({ media: 0, nova: 1, alta: 2 }[a.conf] ?? 3) - ({ media: 0, nova: 1, alta: 2 }[b.conf] ?? 3));
    el.innerHTML = lista.length ? `<div class="card"><div class="card-head"><h3>Clientes e favorecidos encontrados</h3><div class="tools small muted">${lista.filter(g => g.conf === 'alta').length} confirmados · ${lista.filter(g => g.conf === 'media').length} a confirmar · ${lista.filter(g => g.conf === 'nova').length} novos</div></div><div class="card-body flush"><div class="table-wrap"><table class="t compact"><thead><tr><th>No arquivo</th><th>Correspondência</th><th>Confiança</th><th>Registros</th></tr></thead><tbody>
      ${lista.map((g, i) => `<tr><td><b class="nm"></b>${g.documento ? `<div class="small muted">${esc(g.documento)}</div>` : ''}</td><td><div data-g="${i}" style="min-width:240px"></div><div class="small muted">${esc(g.motivo)}</div></td><td>${g.conf === 'alta' ? statusBadge('conciliado', 'Alta') : g.conf === 'media' ? statusBadge('pendente', 'Confirmar') : statusBadge('info', 'Novo cadastro')}</td><td class="num">${g.regs.length}</td></tr>`).join('')}
      </tbody></table></div></div></div>` : notice('info', 'Este arquivo não traz clientes ou favorecidos identificáveis.');
    el.querySelectorAll('.nm').forEach((n, i) => { n.textContent = lista[i].nomeArq; });
    el.querySelectorAll('[data-g]').forEach(host => {
      const g = lista[+host.dataset.g];
      const novoId = g.pessoa._nova ? g.pessoa.id : null;
      combobox(host, {
        items: () => [...(novoId ? [{ id: novoId, label: `➕ Cadastrar novo: ${g.pessoa.nome}` }] : [{ id: '__novo', label: `➕ Cadastrar novo: ${g.nomeArq}` }]), ...pessoasItems()],
        value: g.pessoa.id, allowClear: false,
        onChange: (id) => {
          let p;
          if (id === novoId) p = g.pessoa;
          else if (id === '__novo') p = { ...(g.pessoa._nova ? g.pessoa : { id: uid('pes'), empresaId: db.getContext().empresaId, nome: g.nomeArq, documento: g.documento || '', papeis: ['cliente'], situacao: 'ativo', origem: 'importacao', criadoEm: nowISO() }), _nova: true };
          else p = db.get('pessoas', id);
          for (const r of g.regs) { r._plano.pessoa = p; r._plano.pConf = 'alta'; if (r._acao === 'revisar' && !/categoria|classificar|Situação/i.test(r._motivo || '')) { r._acao = r._acaoBase; } r._aceito = r._acao !== 'revisar' && r._acao !== 'erro'; }
          g.conf = 'alta';
        },
      });
    });
    el.appendChild(navBtns(st, render, { extra: lista.some(g => g.conf === 'media') ? `<span class="small muted">${lista.filter(g => g.conf === 'media').length} correspondência(s) dependem de confirmação — ao continuar, elas ficam marcadas para revisão.</span>` : '' }));
  },

  // 6 — Duplicidades
  (el, st, render) => {
    const s = st.s;
    const ja = s.registros.filter(r => r._jaImportada || (r._plano?.cAcao === 'manter' && r._acao === 'ignorar'));
    const dupArq = s.registros.filter(r => /duplicad/i.test(r._motivo || '') && r._acao === 'ignorar');
    const atual = s.registros.filter(r => r._acao === 'atualizar');
    const vinc = s.registros.filter(r => r._acao === 'vincular');
    el.innerHTML = `<div class="stat-mini" style="margin-bottom:14px">
      <div class="sm info"><div class="l">Já importados (serão ignorados)</div><div class="v">${ja.length}</div></div>
      <div class="sm"><div class="l">Repetidos no próprio arquivo</div><div class="v">${dupArq.length}</div></div>
      <div class="sm info"><div class="l">Existentes com alteração (atualizar)</div><div class="v">${atual.length}</div></div>
      <div class="sm"><div class="l">Vinculados a registros existentes</div><div class="v">${vinc.length}</div></div></div>
      ${notice('ok', 'Identificadores verificados: ID da cobrança, ID da transação Asaas (o mesmo no XLSX e no OFX), FITID do OFX e, sem ID, a combinação data + valor + histórico + ocorrência. O mesmo recebimento na planilha de cobranças e no extrato é registrado uma única vez.')}
      <div class="card" style="margin-top:14px"><div class="card-head"><h3>Itens reconhecidos como existentes ou repetidos</h3></div><div id="tb"></div></div>`;
    tabelaRegistros(el.querySelector('#tb'), s, { rows: [...ja, ...dupArq, ...atual, ...vinc], mostrarMotivo: true });
    el.appendChild(navBtns(st, render));
  },

  // 7 — Classificação
  (el, st, render) => {
    const s = st.s;
    const extrato = !['asaas_cobrancas', 'asaas_clientes'].includes(s.tipo);
    const alvo = s.registros.filter(r => r._plano && (extrato ? !['erro', 'ignorar'].includes(r._acao) || r._plano.acao === 'ignorar_regra' : ['criar', 'revisar'].includes(r._acao) && r._plano.tAcao === 'criar'));
    const precisa = (r) => r._acao === 'revisar' || r._acao === 'pendente' || r._plano?.catConf === 'revisar';
    alvo.sort((a, b) => precisa(b) - precisa(a));
    const nRev = alvo.filter(precisa).length;
    let soRevisar = nRev > 0;
    if (s.tipo === 'asaas_clientes' || s.tipo === 'meudinheiro' || !alvo.length) { el.innerHTML = notice('info', s.tipo === 'asaas_clientes' ? 'Cadastros de clientes não exigem classificação financeira.' : s.tipo === 'meudinheiro' ? 'A classificação vem do mapeamento de categorias feito na etapa 5 (Cadastros): cada categoria do Meu Dinheiro foi associada a uma categoria do Financeiro FB, com sua natureza gerencial. Volte à etapa 5 para alterar.' : 'Nenhum lançamento novo a classificar neste arquivo.'); el.appendChild(navBtns(st, render)); return; }
    el.innerHTML = `${notice('info', extrato ? 'Escolha o que fazer com cada movimentação. Sugestões vêm das regras, dos contratos e de lançamentos já existentes. Use “Criar regra” para automatizar as próximas importações.' : 'Confira a categoria sugerida para cada nova conta a receber. Sugestões vêm das regras, dos contratos de assessoria e do tipo de cobrança.')}
      <div class="row" style="margin:12px 0"><label class="switch small"><input type="checkbox" id="so-rev" ${soRevisar ? 'checked' : ''} ${nRev ? '' : 'disabled'}> Somente os que precisam de revisão (${nRev})</label><span class="spacer"></span><span class="small muted">Aplicar aos selecionados:</span><select class="select" id="bulk-cat" style="width:auto;max-width:320px">${categoriasGrouped('', { empty: 'Categoria…' })}</select><button class="btn sm" id="bulk-apl">Aplicar</button></div>
      <div class="card"><div id="tb"></div></div>`;
    const tbl = new DataTable(el.querySelector('#tb'), {
      selectable: true, pageSize: 50, idKey: '_linha', compact: true, sortKey: null,
      columns: [
        { key: '_data', label: 'Data', render: r => fmtDate(r._data), nosort: true },
        { key: '_descricao', label: 'Descrição', nosort: true, render: r => `<div class="desc-cell"><div class="d1">${esc(r._descricao || '')}</div><div class="d2">${esc(r._plano.catOrigem || r._motivo || '')}</div></div>` },
        { key: '_valor', label: 'Valor', num: true, nosort: true, render: r => money(r._valor) },
        { key: 'acao', label: extrato ? 'Ação' : 'Categoria', nosort: true, render: r => extrato ? acaoExtratoHTML(r, s) : `<select class="select" data-cat="${r._linha}" style="min-width:220px">${categoriasOptions('receita', r._plano.categoriaId)}</select>` },
        { key: 'regra', label: '', nosort: true, render: r => can('regra.editar') ? `<button class="btn sm ghost" data-regra="${r._linha}" title="Criar regra a partir desta linha">${icon('filter', 14)} Criar regra</button>` : '' },
      ],
    });
    tbl.setRows(soRevisar ? alvo.filter(precisa) : alvo);
    el.querySelector('#so-rev').onchange = (e) => { soRevisar = e.target.checked; tbl.setRows(soRevisar ? alvo.filter(precisa) : alvo); };
    const host = el.querySelector('#tb');
    host.addEventListener('change', (e) => {
      const t = e.target;
      const r = alvo.find(x => String(x._linha) === (t.dataset.cat || t.dataset.acao || t.dataset.catx || t.dataset.dest));
      if (!r) return;
      if (t.dataset.cat) { r._plano.categoriaId = t.value; r._plano.catConf = 'alta'; if (r._acao === 'revisar' && r._plano.pConf !== 'media') { r._acao = r._acaoBase; r._aceito = true; } }
      if (t.dataset.acao) { aplicarAcaoExtrato(r, t.value, s); tbl.render(); }
      if (t.dataset.catx) { r._plano.categoriaId = t.value; r._plano.conf = 'alta'; r._aceito = true; r._acao = 'criar'; }
      if (t.dataset.dest) { r._plano.contaContraId = t.value; r._plano.conf = 'alta'; r._aceito = true; r._acao = 'criar'; }
    });
    host.addEventListener('click', (e) => {
      const b = e.target.closest('[data-regra]');
      if (!b) return;
      const r = alvo.find(x => String(x._linha) === b.dataset.regra);
      novaRegraDaLinha(r, s, () => { toast('Regra criada. Ela será aplicada nas próximas importações (e você pode reanalisar este arquivo voltando uma etapa).', 'ok', 6000); });
    });
    el.querySelector('#bulk-apl').onclick = () => {
      const cat = el.querySelector('#bulk-cat').value;
      if (!cat) return;
      const c = db.get('categorias', cat);
      let n = 0;
      for (const id of tbl.selected) {
        const r = alvo.find(x => String(x._linha) === String(id));
        if (!r) continue;
        if (extrato) { if ((c.tipo === 'receita') !== (r._valor > 0)) continue; aplicarAcaoExtrato(r, r._valor > 0 ? 'criar_receita' : 'criar_despesa', s); r._plano.categoriaId = cat; r._plano.conf = 'alta'; r._aceito = true; r._acao = 'criar'; }
        else { if (c.tipo !== 'receita') continue; r._plano.categoriaId = cat; r._plano.catConf = 'alta'; if (r._acao === 'revisar' && r._plano.pConf !== 'media') { r._acao = r._acaoBase; r._aceito = true; } }
        n++;
      }
      tbl.render();
      toast(`Categoria aplicada a ${n} registro(s).`, 'ok');
    };
    el.appendChild(navBtns(st, render));
  },

  // 8 — Conciliação preliminar
  (el, st, render) => {
    const s = st.s;
    if (s.tipo === 'meudinheiro') {
      el.innerHTML = notice('info', 'Não há extrato bancário neste arquivo para conciliar. Lançamentos confirmados no Meu Dinheiro entram como pagos/recebidos na data efetiva, pelo valor efetivo (a diferença para o previsto vira desconto ou juros); os marcados como “Conciliado” no Meu Dinheiro ficam sinalizados como conciliados na origem. A conciliação com os extratos passa a ser feita aqui, nas próximas importações.');
      el.appendChild(navBtns(st, render));
      return;
    }
    const comAcao = s.registros.filter(r => r._plano && !['erro'].includes(r._acao) && !(r._acao === 'ignorar' && (r._jaImportada || r._plano?.cAcao === 'manter' || /duplicad/i.test(r._motivo || ''))));
    el.innerHTML = `${notice('info', 'Marque o que deve ser gravado. Correspondências inequívocas vêm marcadas; as duvidosas exigem sua confirmação. Itens desmarcados não são gravados (no caso de extratos, a linha fica em “Movimentações não conciliadas”).')}
      <div class="row" style="margin:12px 0"><button class="btn sm" id="m-todos">Marcar todos</button><button class="btn sm" id="m-alta">Somente alta confiança</button><button class="btn sm ghost" id="m-nenhum">Desmarcar todos</button><span class="spacer"></span><span id="cnt" class="small muted"></span></div>
      <div class="card"><div id="tb"></div></div>`;
    const tbl = new DataTable(el.querySelector('#tb'), {
      pageSize: 50, idKey: '_linha', compact: true, sortKey: null,
      columns: [
        { key: 'ok', label: 'Gravar', nosort: true, render: r => `<input type="checkbox" class="check" data-ok="${r._linha}" ${r._aceito ? 'checked' : ''} ${r._acao === 'erro' ? 'disabled' : ''}>` },
        { key: '_acao', label: 'Ação', nosort: true, render: r => `<span class="badge ${ACAO_BADGE[r._acao] || ''}">${esc(ACAO_LABEL[r._acao] || r._acao)}</span>` },
        { key: '_data', label: 'Data', nosort: true, render: r => fmtDate(r._data) },
        { key: '_descricao', label: 'Descrição', nosort: true, render: r => `<div class="desc-cell"><div class="d1">${esc(r._descricao || '')}</div><div class="d2">${esc(r._motivo || '')}</div></div>` },
        { key: '_valor', label: 'Valor', num: true, nosort: true, render: r => money(r._valor) },
      ],
    });
    tbl.setRows(comAcao);
    const cnt = () => { el.querySelector('#cnt').textContent = `${comAcao.filter(r => r._aceito).length} de ${comAcao.length} marcados`; };
    el.querySelector('#tb').addEventListener('change', (e) => { const id = e.target.dataset.ok; if (!id) return; const r = comAcao.find(x => String(x._linha) === id); r._aceito = e.target.checked; cnt(); });
    el.querySelector('#m-todos').onclick = () => { comAcao.forEach(r => { if (r._acao !== 'erro') r._aceito = true; }); tbl.render(); cnt(); };
    el.querySelector('#m-alta').onclick = () => { comAcao.forEach(r => { r._aceito = r._acao !== 'revisar' && r._acao !== 'erro' && (r._plano?.conf ? r._plano.conf === 'alta' : true); }); tbl.render(); cnt(); };
    el.querySelector('#m-nenhum').onclick = () => { comAcao.forEach(r => { r._aceito = false; }); tbl.render(); cnt(); };
    cnt();
    el.appendChild(navBtns(st, render));
  },

  // 9 — Confirmação
  (el, st, render) => {
    const s = st.s;
    const regs = s.registros;
    const c = (f) => regs.filter(f).length;
    const extrato = !['asaas_cobrancas', 'asaas_clientes'].includes(s.tipo);
    const ef = (r) => r._acao === 'revisar' ? (r._acaoBase || 'criar') : r._acao; // ação efetiva dos itens revisados e aceitos
    const criar = c(r => r._aceito && ef(r) === 'criar');
    const atualizar = c(r => r._aceito && ef(r) === 'atualizar');
    const vincular = c(r => r._aceito && ef(r) === 'vincular');
    const aClassificar = c(r => r._aceito && r._acao === 'revisar');
    const contaSel = s.contaId ? db.get('contas', s.contaId) : null;
    const anteriores = s.tipo === 'asaas_cobrancas' && contaSel ? regs.filter(r => r._aceito && r._plano?.pAcao === 'criar' && r._plano.dataPg && r._plano.dataPg < contaSel.dataSaldoInicial).length : 0;
    const ignorar = c(r => r._acao === 'ignorar' && !(r._plano?.acao === 'ignorar_regra' && r._aceito));
    const revisar = c(r => !r._aceito && !['ignorar', 'erro'].includes(r._acao)) + c(r => r._acao === 'pendente');
    const erros = c(r => r._acao === 'erro');
    const conta = s.contaId ? db.get('contas', s.contaId) : null;
    const semMovs = conta && !(L.idx.movsPorConta().get(conta.id) || []).length;
    // Só oferece redefinir o saldo inicial quando isso não descarta histórico anterior já registrado na conta.
    const podeSaldo = extrato && conta && s.saldos?.inicial !== null && s.saldos?.inicial !== undefined && can('conta.saldoInicial') && (semMovs || conta.dataSaldoInicial > s.saldos.dataInicial);
    const sugerirSaldo = podeSaldo;
    const nadaNovo = criar + atualizar + vincular === 0 && !regs.some(r => r.chave && !['erro', 'ignorar'].includes(r._acao)) && !c(r => r._plano?.acao === 'ignorar_regra' && r._aceito);
    el.innerHTML = `<div class="grid g2" style="align-items:start"><div class="card"><div class="card-head"><h3>Resumo do que será gravado</h3></div><div class="card-body">
      <div class="stat-mini">
        <div class="sm pos"><div class="l">Serão criados</div><div class="v">${criar}</div></div>
        <div class="sm info"><div class="l">Serão atualizados</div><div class="v">${atualizar}</div></div>
        <div class="sm"><div class="l">Serão vinculados/conciliados</div><div class="v">${vincular}</div></div>
        <div class="sm"><div class="l">Serão ignorados</div><div class="v">${ignorar}</div></div>
        <div class="sm warn"><div class="l">${extrato ? 'Ficam pendentes para revisão' : 'Precisam de revisão (não gravados)'}</div><div class="v">${revisar}</div></div>
        <div class="sm neg"><div class="l">Com erro (não gravados)</div><div class="v">${erros}</div></div>
      </div>
      ${nadaNovo ? `<div style="margin-top:12px">${notice('ok', 'Nada novo para gravar: todos os registros deste arquivo já estão no sistema. Use “Cancelar importação” para sair.')}</div>` : ''}
      ${aClassificar ? `<div style="margin-top:12px">${notice('warn', `${aClassificar} item(ns) revisado(s) e aceito(s) entram na categoria indicada (ou em “a classificar”, que aparece no fechamento do mês).`)}</div>` : ''}
      ${anteriores ? `<div style="margin-top:12px">${notice('warn', `${anteriores} recebimento(s) têm data anterior ao saldo inicial da conta (${fmtDate(contaSel.dataSaldoInicial)}) e não alterarão o saldo. Importe o extrato da conta Asaas para definir o saldo inicial no início do período, ou ajuste-o em Cadastros › Contas.`)}</div>` : ''}
      <p class="small muted" style="margin-top:12px">Tudo será gravado numa única operação (tudo ou nada), com registro na auditoria e possibilidade de desfazer enquanto os lançamentos não forem usados em operações posteriores.</p>
      </div></div>
      <div class="card"><div class="card-head"><h3>Conta e saldos</h3></div><div class="card-body">
        ${s.tipo === 'meudinheiro' ? saldosMD(s) : ''}${conta ? `<dl class="dl"><dt>Conta</dt><dd>${esc(conta.nome)}</dd><dt>Saldo inicial cadastrado</dt><dd>${fmt(conta.saldoInicial)} em ${fmtDate(conta.dataSaldoInicial)}</dd>${s.saldos?.inicial !== null && s.saldos?.inicial !== undefined ? `<dt>Saldo inicial no arquivo</dt><dd>${fmt(s.saldos.inicial)} em ${fmtDate(s.saldos.dataInicial)}</dd>` : ''}${s.saldos?.final !== null && s.saldos?.final !== undefined ? `<dt>Saldo final no arquivo</dt><dd>${fmt(s.saldos.final)} em ${fmtDate(s.saldos.dataFinal)}</dd>` : ''}</dl>
        ${podeSaldo ? `<label class="switch" style="margin-top:12px"><input type="checkbox" id="usar-saldo" ${sugerirSaldo ? 'checked' : ''}> Definir o saldo inicial da conta como ${fmt(s.saldos.inicial)} em ${fmtDate(s.saldos.dataInicial)} (informado pelo extrato)</label><div class="hint small muted">Recomendado na primeira importação de uma conta. A alteração fica registrada na auditoria.</div>` : ''}` : (s.tipo === 'meudinheiro' ? '' : '<p class="muted">Importação de cadastros (sem conta financeira).</p>')}
      </div></div></div>`;
    el.appendChild(navBtns(st, render, {
      proximo: 'Confirmar e gravar',
      podeAvancar: criar + atualizar + vincular > 0 || (extrato && regs.some(r => r.chave && r._acao !== 'erro' && r._acao !== 'ignorar')) || c(r => r._plano?.acao === 'ignorar_regra') > 0,
      onNext: async () => {
        // Gravação grande vai em partes: se uma falhar, parte já entrou. Confirmar o mesmo plano de novo
        // duplicaria os lançamentos; é preciso analisar o arquivo de novo (o que já entrou é reconhecido).
        if (s._gravacaoInterrompida) throw new db.ValidationError('A gravação desta importação foi interrompida. Clique em “Cancelar importação” e envie o arquivo de novo: a nova análise reconhece o que já foi gravado e grava só o restante.');
        progressBar(30);
        try {
          if (el.querySelector('#usar-saldo')?.checked) await salvarConta({ ...conta, saldoInicial: s.saldos.inicial, dataSaldoInicial: s.saldos.dataInicial, justificativa: `Saldo inicial informado no arquivo ${s.arquivo.nome}` });
          progressBar(60);
          try { st.resultado = await P.confirmar(s); }
          catch (e) { if (!(e instanceof db.PermissionError) && !(e instanceof db.PeriodoFechadoError)) s._gravacaoInterrompida = true; throw e; }
          progressBar(100);
        } finally { setTimeout(() => progressBar(null), 400); }
      },
    }));
  },

  // 10 — Resultado
  (el, st, render) => {
    const imp = st.resultado;
    const cnt = imp.contagem || {};
    const conta = imp.contaId ? db.get('contas', imp.contaId) : null;
    let saldoInfo = '';
    if (conta && imp.saldoFinalInformado !== null && imp.saldoFinalInformado !== undefined) {
      const calc = L.saldoConta(conta.id, imp.saldoFinalData);
      const dif = imp.saldoFinalInformado - calc;
      saldoInfo = dif === 0 ? notice('ok', `Saldo conferido: o saldo calculado em ${fmtDate(imp.saldoFinalData)} (${fmt(calc)}) é igual ao informado pelo extrato.`) : notice('warn', `Diferença de saldo: extrato ${fmt(imp.saldoFinalInformado)} × sistema ${fmt(calc)} em ${fmtDate(imp.saldoFinalData)} (diferença ${fmt(dif)}). Resolva as movimentações pendentes na conciliação — nunca ajuste sem identificar a causa.`);
    }
    el.innerHTML = `<div class="card"><div class="card-body" style="padding-top:18px">
      <div class="row"><span style="color:var(--pos)">${icon('checkCircle', 30)}</span><div><h3>Importação concluída</h3><div class="muted small">${esc(imp.arquivoNome)} · ${fmtDateTime(imp.criadoEm)} · por ${esc(imp.usuarioNome || '')}</div></div></div>
      <div class="stat-mini" style="margin-top:14px">
        ${cnt.titulos ? `<div class="sm pos"><div class="l">Lançamentos criados</div><div class="v">${cnt.titulos}</div></div>` : ''}
        ${cnt.movimentos ? `<div class="sm pos"><div class="l">Pagamentos/recebimentos</div><div class="v">${cnt.movimentos}</div></div>` : ''}
        ${cnt.cobrancas ? `<div class="sm info"><div class="l">Cobranças registradas</div><div class="v">${cnt.cobrancas}</div></div>` : ''}
        ${cnt.extrato ? `<div class="sm info"><div class="l">Linhas de extrato</div><div class="v">${cnt.extrato}</div></div>` : ''}
        ${cnt.conciliacoes ? `<div class="sm"><div class="l">Conciliações</div><div class="v">${cnt.conciliacoes}</div></div>` : ''}
        ${cnt.pessoas ? `<div class="sm"><div class="l">Novos cadastros</div><div class="v">${cnt.pessoas}</div></div>` : ''}
        <div class="sm"><div class="l">Registros atualizados</div><div class="v">${imp.alteradosQtd}</div></div>
        <div class="sm warn"><div class="l">Ocorrências</div><div class="v">${(imp.ocorrencias || []).length}</div></div>
      </div>
      <div style="margin-top:14px">${saldoInfo}</div>
      <div class="row" style="margin-top:16px">
        ${(imp.ocorrencias || []).length ? `<button class="btn" id="oc">${icon('download', 16)} Baixar arquivo de ocorrências</button>` : ''}
        ${imp.contaId ? `<a class="btn" href="#/conciliacao?conta=${imp.contaId}">${icon('link', 16)} Ir para a conciliação</a>` : ''}
        <a class="btn" href="#/lancamentos">${icon('list', 16)} Ver lançamentos</a>
        <span class="spacer"></span>
        <button class="btn primary" id="outra">${icon('upload', 16)} Importar outro arquivo</button>
      </div></div></div>`;
    el.querySelector('#oc')?.addEventListener('click', () => download(`ocorrencias-${imp.arquivoNome}.csv`, P.ocorrenciasCSV(imp), 'text/csv;charset=utf-8'));
    el.querySelector('#outra').onclick = () => { st.etapa = 0; st.s = null; st.resultado = null; render(); };
  },
];

// ---------- Auxiliares do assistente ----------
function prepararAba(s) {
  const rows = s.leitura.abas[s.abaIdx].rows;
  const perfil = encontrarPerfil(rows);
  const det = detectar(rows);
  s.deteccao = det;
  if (perfil) {
    s.tipo = perfil.tipo; s.linhaCabecalho = perfil.linhaCabecalho; s.mapa = { ...perfil.mapeamento }; s.contaId = perfil.contaId || null;
    s.deteccao = { tipo: perfil.tipo, confianca: 100, linha: perfil.linhaCabecalho, perfil: perfil.nome };
  } else if (det) { s.tipo = det.tipo; s.linhaCabecalho = det.linha; s.mapa = det.mapa; }
  else { s.tipo = ''; s.linhaCabecalho = 0; s.mapa = {}; }
  s.headers = (rows[s.linhaCabecalho] || []).map(c => String(c ?? ''));
  s.avisoExportacao = rows.slice(-5).some(row => row.some(c => /erro inesperado|"?error"?\s*:/i.test(String(c))));
  const per = P.periodoDoCabecalho(rows, s.linhaCabecalho);
  if (per) { s.periodoInicio = per.inicio; s.periodoFim = per.fim; }
}
function encontrarPerfil(rows) {
  const perfis = db.all('perfisImportacao');
  for (let li = 0; li < Math.min(rows.length, 40); li++) {
    const sig = assinaturaCabecalho((rows[li] || []).map(c => String(c ?? '')));
    const p = perfis.find(x => x.assinatura === sig);
    if (p) return { ...p, linhaCabecalho: li };
  }
  return null;
}
async function salvarPerfil(s) {
  const sig = assinaturaCabecalho(s.headers);
  const ex = db.all('perfisImportacao').find(p => p.assinatura === sig);
  await db.put('perfisImportacao', { id: ex?.id || uid('pfi'), empresaId: db.getContext().empresaId, assinatura: sig, tipo: s.tipo, mapeamento: s.mapa, contaId: s.tipo === 'asaas_clientes' ? null : s.contaId, nome: `${LAYOUTS[s.tipo].label} — ${s.arquivo.nome}`, cabecalho: s.headers, atualizadoEm: nowISO() }, { perm: 'importacao.executar', acao: 'Perfil de importação salvo' });
}
function escolherContaPadrao(s) {
  const contas = db.all('contas').filter(c => c.ativa !== false);
  if (s.ofx?.acctId) { const c = contas.find(c => c.ofxAcctId === s.ofx.acctId && (!s.ofx.bankId || !c.ofxBankId || c.ofxBankId === s.ofx.bankId)); if (c) return c.id; }
  if (s.tipo === 'asaas_cobrancas' || s.tipo === 'asaas_extrato' || s.ofx?.asaas) return contas.find(c => c.tipo === 'asaas')?.id || '';
  if (s.contaId) return s.contaId;
  return '';
}
async function lembrarContaOFX(s) {
  const c = db.get('contas', s.contaId);
  if (c && c.ofxAcctId !== s.ofx.acctId && can('conta.editar')) await db.put('contas', { ...c, ofxAcctId: s.ofx.acctId, ofxBankId: s.ofx.bankId }, { perm: 'conta.editar', acao: 'Vínculo da conta ao identificador OFX' });
}
async function rodarAnalise(s) {
  progressBar(10);
  try {
    if (!s.ofx) {
      const rows = s.leitura.abas[s.abaIdx].rows;
      const { registros } = normalizar(rows, s.linhaCabecalho, s.tipo, s.mapa);
      s.registros = registros;
      s.todosRegistros = registros;
    }
    await P.analisar(s, (p) => progressBar(10 + p * 85));
  } finally { progressBar(null); }
}
function tabelaRegistros(host, s, { rows = null, mostrarMotivo = false } = {}) {
  const tbl = new DataTable(host, {
    pageSize: 50, idKey: '_linha', compact: true, sortKey: null,
    rowClass: r => r._acao === 'erro' ? 'overdue' : r._acao === 'revisar' ? 'due-soon' : '',
    columns: [
      { key: '_linha', label: 'Linha', render: r => `<span class="muted">${r._linha}</span>`, nosort: true },
      { key: '_acao', label: 'Ação', nosort: true, render: r => `<span class="badge ${ACAO_BADGE[r._acao] || ''}">${esc(ACAO_LABEL[r._acao] || r._acao || '')}</span>` },
      { key: '_data', label: s.tipo === 'asaas_cobrancas' ? 'Vencimento' : 'Data', nosort: true, render: r => fmtDate(r._data) },
      { key: '_descricao', label: 'Descrição / cliente', nosort: true, render: r => `<div class="desc-cell"><div class="d1">${esc(r._descricao || r.descricao || '')}</div>${s.tipo === 'asaas_cobrancas' ? `<div class="d2">${esc(r.situacao || '')} · ${esc(r.formaPagamento || '')}</div>` : r.tipoOriginal ? `<div class="d2">${esc(r.tipoOriginal)}</div>` : ''}</div>` },
      { key: '_valor', label: 'Valor', num: true, nosort: true, render: r => r._valor === null || r._valor === undefined ? '' : money(r._valor) },
      ...(mostrarMotivo ? [{ key: '_motivo', label: 'Observação', nosort: true, render: r => `<span class="small">${esc(r._motivo || '')}</span>` }] : []),
    ],
  });
  tbl.setRows(rows || s.registros);
  return tbl;
}
function acaoExtratoHTML(r, s) {
  const p = r._plano;
  const opts = [];
  if (p.movId) opts.push({ value: 'conciliar', label: 'Conciliar com lançamento existente' });
  if (p.tituloId) opts.push({ value: 'baixar', label: 'Baixar conta em aberto sugerida' });
  opts.push({ value: r._valor > 0 ? 'criar_receita' : 'criar_despesa', label: r._valor > 0 ? 'Criar receita' : 'Criar despesa' });
  opts.push({ value: 'transferencia', label: 'Transferência entre contas' });
  opts.push({ value: 'pendente', label: 'Deixar pendente' });
  opts.push({ value: 'ignorar_regra', label: 'Ignorar (não lançar)' });
  let extra = '';
  if (p.acao === 'criar_receita' || p.acao === 'criar_despesa') extra = `<select class="select" data-catx="${r._linha}" style="margin-top:4px">${categoriasOptions(r._valor > 0 ? 'receita' : 'despesa', p.categoriaId || '', { empty: 'Categoria…' })}</select>`;
  if (p.acao === 'transferencia') extra = `<select class="select" data-dest="${r._linha}" style="margin-top:4px">${contasOptions(p.contaContraId || '', { empty: r._valor < 0 ? 'Conta de destino…' : 'Conta de origem…' })}</select>`;
  return `<select class="select" data-acao="${r._linha}" style="min-width:220px">${options(opts, p.acao)}</select>${extra}`;
}
function aplicarAcaoExtrato(r, acao, s) {
  const p = r._plano;
  p.acao = acao;
  if (acao === 'pendente') { r._acao = 'pendente'; r._aceito = false; return; }
  if (acao === 'ignorar_regra') { r._acao = 'ignorar'; r._aceito = true; p.conf = 'alta'; return; }
  if (acao === 'conciliar' || acao === 'baixar') { r._acao = 'vincular'; r._aceito = true; p.conf = 'alta'; return; }
  if (acao === 'criar_despesa' && !p.categoriaId) { const c = catByCodigo('desp.aclassificar'); p.categoriaId = c?.id; }
  if (acao === 'criar_receita' && !p.categoriaId) { const c = catByCodigo('rec.aclassificar'); p.categoriaId = c?.id; }
  if (acao === 'criar_despesa' && s.ofx?.asaas && !p.pessoa) p.pessoa = { _asaas: true };
  r._acao = acao === 'transferencia' && !p.contaContraId ? 'revisar' : 'criar';
  r._aceito = r._acao !== 'revisar';
}
function novaRegraDaLinha(r, s, onDone) {
  const desc = (r._descricao || '').replace(/\s+-\s+fatura nr\.?\s*\d+.*/i, '').replace(/\d{2,}/g, '').trim().slice(0, 60);
  const extrato = !['asaas_cobrancas'].includes(s.tipo);
  modal({
    title: 'Nova regra de classificação', size: '',
    body: `<div class="form-grid">
      ${field('Nome da regra', `<input class="input" id="rg-n" value="${esc(desc)}">`, { req: true })}
      ${field('Quando a descrição contiver', `<input class="input" id="rg-c" value="${esc(desc)}">`, { req: true, cls: 'c8', hint: 'Use um trecho estável (sem datas ou números de fatura).' })}
      ${field('Direção', `<select class="select" id="rg-s">${options([{ value: 'entrada', label: 'Entradas' }, { value: 'saida', label: 'Saídas' }, { value: '', label: 'Ambas' }], r._valor > 0 ? 'entrada' : 'saida')}</select>`, { cls: 'c4' })}
      ${field('Tratar como', `<select class="select" id="rg-t">${options([{ value: r._valor > 0 ? 'receita' : 'despesa', label: r._valor > 0 ? 'Receita' : 'Despesa' }, ...(extrato ? [{ value: 'transferencia', label: 'Transferência entre contas' }, { value: 'ignorar', label: 'Ignorar' }] : [])], '')}</select>`, { cls: 'c4' })}
      <div class="field c8" id="rg-alvo"></div>
      ${field('Prioridade', '<input type="number" class="input" id="rg-p" value="20">', { cls: 'c4', hint: 'Menor número = avaliada primeiro' })}
    </div>`,
    onMount: (api) => {
      const b = api.body;
      const alvo = () => {
        const t = b.querySelector('#rg-t').value;
        b.querySelector('#rg-alvo').innerHTML = t === 'transferencia' ? `<label>Conta de ${r._valor < 0 ? 'destino' : 'origem'}</label><select class="select" id="rg-d">${contasOptions('', { empty: 'Selecione…' })}</select>` : t === 'ignorar' ? '' : `<label>Categoria</label><select class="select" id="rg-cat">${categoriasOptions(t === 'receita' ? 'receita' : 'despesa', r._plano?.categoriaId || '', { empty: 'Selecione…' })}</select>`;
      };
      b.querySelector('#rg-t').onchange = alvo; alvo();
    },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Criar regra', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const condicoes = [{ campo: 'descricao', op: 'contem', valor: b.querySelector('#rg-c').value.trim() }];
      if (b.querySelector('#rg-s').value) condicoes.push({ campo: 'sinal', op: 'igual', valor: b.querySelector('#rg-s').value });
      const t = b.querySelector('#rg-t').value;
      await salvarRegra({ nome: b.querySelector('#rg-n').value, condicoes, prioridade: +b.querySelector('#rg-p').value || 20, acao: { tratarComo: t, categoriaId: b.querySelector('#rg-cat')?.value || null, contaDestinoId: b.querySelector('#rg-d')?.value || null } });
      if (onDone) onDone();
    } }],
  });
}

// ======================= MIGRAÇÃO DO MEU DINHEIRO =======================
function avisosMD(s) {
  const md = s.md || {};
  const regs = s.registros.filter(r => r._acao === 'criar');
  const pend = regs.filter(r => r._plano?.pendente);
  const temTransf = regs.some(r => r._plano?.tipo === 'transferencia');
  const nContas = Object.keys(md.contas || {}).length;
  return [
    s.mdAvisoErro ? notice('warn', '<b>Exportação possivelmente incompleta:</b> o arquivo termina com uma mensagem de erro do Meu Dinheiro (“Erro inesperado”), que foi descartada. Confira no Meu Dinheiro se a quantidade de lançamentos bate com a desta importação.') : '',
    md.sobreposicao ? notice('err', `<b>Atenção — risco de contar duas vezes:</b> já existem ${md.sobreposicao.qtd} lançamento(s) vindos de importações do Asaas/bancos a partir de ${fmtDate(md.sobreposicao.desde)}, dentro do período deste arquivo. Use a data de corte (etapa 2) para trazer do Meu Dinheiro só o que vem antes disso.`) : '',
    nContas > 1 && !temTransf ? notice('warn', `<b>O Meu Dinheiro não registrou transferências entre as ${nContas} contas.</b> Os saldos por conta vão reproduzir os do Meu Dinheiro, mas podem não refletir a realidade (ex.: valores que saíram do Asaas para o banco). Receitas e despesas não são afetadas.`) : '',
    pend.length ? notice('info', `${pend.length} lançamento(s) pendente(s) no Meu Dinheiro (${fmt(sum(pend.map(r => r._plano.previsto)))}) entram como contas a pagar/receber em aberto${pend.some(r => r.dataPrevista < today()) ? ' — muitos já vencidos; revise-os depois em Contas a receber' : ''}.`) : '',
    cobreAte(s) ? notice('info', `Depois desta migração, as importações do Asaas e dos bancos vão considerar só o que for a partir de <b>${fmtDate(addDays(cobreAte(s), 1))}</b> — o período anterior fica com os dados do Meu Dinheiro, sem contar duas vezes. Cobranças do Asaas pagas depois dessa data dão baixa nas pendências migradas, quando forem do mesmo cliente e valor.`) : '',
  ].join('');
}
function saldosMD(s) {
  const linhas = previaSaldos(s);
  return `<table class="t compact" style="margin-bottom:10px"><thead><tr><th>Conta no Meu Dinheiro</th><th>Destino</th><th class="num">Saldo resultante</th></tr></thead><tbody>${linhas.map(x => `<tr><td>${esc(x.nome)}</td><td>${x.destino === '__nova' ? `nova: ${esc(s.md.contas[x.nome].nome)}` : esc(nomeConta(x.destino))}</td><td class="num">${money(x.saldoMovimentado)}</td></tr>`).join('')}</tbody></table>
    <p class="small muted">Saldo resultante = soma dos lançamentos confirmados desta importação em cada conta. As contas novas ficam <b>fora do saldo disponível</b>: sem as transferências entre contas, esses saldos não são reais. Receitas, despesas e relatórios não são afetados.</p>`;
}
function etapaMapeamentoMD(el, st, render) {
  const s = st.s, md = s.md;
  const contas = Object.entries(md.contas);
  const cats = Object.entries(md.categorias).sort((a, b) => a[1].tipo.localeCompare(b[1].tipo) || b[1].qtd - a[1].qtd);
  const centros = Object.entries(md.centros);
  const contatos = Object.entries(md.contatos);
  const semelhantes = contatos.filter(([, c]) => c.sugestaoId);
  const formas = Object.entries(md.formas), projetos = Object.entries(md.projetos);
  const optsCat = (tipo) => [{ value: '__nova', label: '➕ Criar categoria com o mesmo nome' }, ...L.categoriasParaSelecao(tipo).map(c => ({ value: c.id, label: c.label }))];
  const optsGrupo = (tipo) => Object.entries(GRUPOS).filter(([, g]) => g.tipo === tipo || g.tipo === 'ambos').map(([k, g]) => ({ value: k, label: g.label + (g.resultado ? '' : ' (fora do resultado)') }));
  el.innerHTML = `${notice('info', 'Confira como os cadastros do Meu Dinheiro serão trazidos. As sugestões já vêm preenchidas; altere o que for preciso. As naturezas definem a posição no DRE — por exemplo, retiradas de sócios, alvarás repassados a clientes e compras de equipamentos ficam <b>fora</b> do resultado operacional.')}
    <div class="card" style="margin-top:14px"><div class="card-head"><h3>Contas (${contas.length})</h3></div><div class="card-body flush"><div class="table-wrap"><table class="t compact"><thead><tr><th>No Meu Dinheiro</th><th class="num">Lançamentos</th><th>Destino no Financeiro FB</th><th>Nome / tipo da nova conta</th></tr></thead><tbody>
      ${contas.map(([nome, m]) => `<tr><td><b>${esc(nome)}</b>${m.tarifasAsaas > 50 ? `<div class="small muted">${m.tarifasAsaas} tarifas do Asaas — parece ter sido usada como conta Asaas</div>` : ''}</td><td class="num">${m.qtd}</td><td><select class="select" data-conta="${esc(nome)}">${options([{ value: '__nova', label: '➕ Criar nova conta' }, ...db.all('contas').map(c => ({ value: c.id, label: c.nome }))], m.destino)}</select></td><td>${m.destino === '__nova' ? `<div class="row" style="flex-wrap:nowrap"><input class="input" data-contanome="${esc(nome)}" value="${esc(m.nome)}"><select class="select" data-contatipo="${esc(nome)}" style="width:auto">${options([{ value: 'corrente', label: 'Corrente' }, { value: 'pagamento', label: 'Pagamento' }, { value: 'asaas', label: 'Asaas' }, { value: 'caixa', label: 'Caixa' }, { value: 'investimento', label: 'Investimento' }], m.tipo)}</select></div>` : '<span class="small muted">lançamentos irão para a conta existente</span>'}</td></tr>`).join('')}
    </tbody></table></div><p class="small muted" style="padding:8px 16px">Recomendado manter contas novas para o histórico: assim ele não se mistura com os saldos das contas que você vai conciliar com os extratos.</p></div></div>
    <div class="card" style="margin-top:16px"><div class="card-head"><h3>Categorias (${cats.length})</h3></div><div class="card-body flush"><div class="table-wrap"><table class="t compact"><thead><tr><th>Tipo</th><th>No Meu Dinheiro</th><th class="num">Lanç.</th><th class="num">Total</th><th>Categoria no Financeiro FB</th><th>Natureza (nova)</th></tr></thead><tbody>
      ${cats.map(([k, m]) => `<tr><td>${m.tipo === 'receita' ? '<span class="badge pos plain">Receita</span>' : '<span class="badge neg plain">Despesa</span>'}</td><td><b>${esc(m.categoria || '(sem categoria)')}</b>${m.subcategoria ? ` › ${esc(m.subcategoria)}` : ''}${m.atencao ? `<div class="small" style="color:var(--warn-text);max-width:380px">${icon('alert', 12)} ${esc(m.atencao)}</div>` : ''}</td><td class="num">${m.qtd}</td><td class="num">${fmt(m.total)}</td><td><select class="select" data-cat="${esc(k)}" style="min-width:240px">${options(optsCat(m.tipo), m.destino)}</select></td><td>${m.destino === '__nova' ? `<select class="select" data-grupo="${esc(k)}" style="min-width:200px">${options(optsGrupo(m.tipo), m.grupo)}</select>` : `<span class="small muted">${esc(GRUPOS[L.grupoDe(m.destino)]?.label || '')}</span>`}</td></tr>`).join('')}
    </tbody></table></div></div></div>
    <div class="grid g2" style="margin-top:16px;align-items:start">
      <div class="card"><div class="card-head"><h3>Coluna “Centro” (${centros.length} valores)</h3></div><div class="card-body">
        <div class="field"><select class="select" id="md-centro-modo">${options([{ value: 'centro', label: 'Criar como centros de custo/resultado' }, { value: 'profissional', label: 'Vincular como profissional responsável' }, { value: 'ignorar', label: 'Não importar esta coluna' }], md.centroModo)}</select><div class="hint">No seu arquivo o “Centro” traz nomes de pessoas (responsáveis) e de áreas.</div></div>
        <div style="margin-top:8px">${centros.map(([nome, m]) => `<span class="tag">${esc(nome)} (${m.qtd})</span>`).join(' ')}</div></div></div>
      <div class="card"><div class="card-head"><h3>Contatos (${contatos.length})</h3></div><div class="card-body">
        <dl class="dl"><dt>Já cadastrados</dt><dd>${contatos.filter(([, c]) => c.destino !== '__nova').length} (CPF/CNPJ ou nome idêntico)</dd><dt>Novos cadastros</dt><dd>${contatos.filter(([, c]) => c.destino === '__nova').length} — clientes (receitas) e fornecedores (despesas), com CPF/CNPJ e razão social</dd><dt>Nome parecido</dt><dd>${semelhantes.length}</dd></dl>
        ${semelhantes.length ? `<table class="t compact" style="margin-top:8px"><tbody>${semelhantes.map(([k, c]) => `<tr><td>${esc(c.nome)}<div class="small muted">${esc(c.motivo)}: ${esc(nomePessoa(c.sugestaoId))}</div></td><td><select class="select" data-contato="${esc(k)}">${options([{ value: '__nova', label: 'Criar novo cadastro' }, { value: c.sugestaoId, label: `Usar ${nomePessoa(c.sugestaoId)}` }], c.destino)}</select></td></tr>`).join('')}</tbody></table>` : ''}
      </div></div>
      <div class="card"><div class="card-head"><h3>Formas de pagamento</h3></div><div class="card-body flush"><table class="t compact"><tbody>${formas.map(([nome, m]) => `<tr><td>${esc(nome)}</td><td><select class="select" data-forma="${esc(nome)}">${options([{ value: '__nova', label: '➕ Criar com o mesmo nome' }, ...db.all('formas').map(f => ({ value: f.id, label: f.nome }))], m.destino)}</select></td></tr>`).join('')}</tbody></table></div></div>
      <div class="card"><div class="card-head"><h3>Projetos e tags</h3></div><div class="card-body"><p class="small">${projetos.length ? `Projetos: ${projetos.map(([n, m]) => `<span class="tag">${esc(n)}${m.destino === '__novo' ? ' (novo)' : ''}</span>`).join(' ')}` : 'Nenhum projeto.'}</p><p class="small muted">Tags, nº do documento, observações, competência, repetição (único/parcelado/fixo) e data de criação original também são preservados em cada lançamento.</p></div></div>
    </div>`;
  const on = (sel, fn) => el.querySelectorAll(sel).forEach(x => x.addEventListener('change', () => fn(x)));
  on('[data-conta]', x => { md.contas[x.dataset.conta].destino = x.value; render(); });
  on('[data-contanome]', x => { md.contas[x.dataset.contanome].nome = x.value.trim() || x.dataset.contanome; });
  on('[data-contatipo]', x => { md.contas[x.dataset.contatipo].tipo = x.value; });
  on('[data-cat]', x => { md.categorias[x.dataset.cat].destino = x.value; render(); });
  on('[data-grupo]', x => { md.categorias[x.dataset.grupo].grupo = x.value; });
  on('#md-centro-modo', x => { md.centroModo = x.value; });
  on('[data-contato]', x => { md.contatos[x.dataset.contato].destino = x.value; });
  on('[data-forma]', x => { md.formas[x.dataset.forma].destino = x.value; });
  el.appendChild(navBtns(st, render, { onNext: async () => { await rodarAnaliseSemNormalizar(s); } }));
}
async function rodarAnaliseSemNormalizar(s) {
  progressBar(20);
  try { await P.analisar(s, (p) => progressBar(20 + p * 75)); } finally { progressBar(null); }
}

// ======================= EXTRATOS IMPORTADOS / NÃO CONCILIADOS =======================
export async function extratoImportado(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const p = ctx.params;
  const f = { conta: p.conta || (p.fonte === 'asaas' ? db.all('contas').find(c => c.tipo === 'asaas')?.id || '' : ''), status: p.status || '', q: '', todoPeriodo: p.status === 'pendente' };
  const titulo = p.status === 'pendente' ? 'Movimentações não conciliadas' : p.fonte === 'asaas' ? 'Extrato Asaas' : 'Extratos importados';
  ctx.el.innerHTML = `${pageHead(titulo, p.status === 'pendente' ? 'Linhas de extrato ainda sem lançamento correspondente. Resolva criando o lançamento, conciliando, marcando como transferência ou justificando.' : 'Linhas importadas dos extratos (fonte externa), com a situação de conciliação de cada uma.', `${exportBar()}<a class="btn" href="#/importar-${p.fonte === 'asaas' ? 'asaas' : 'extratos'}">${icon('upload', 16)} Importar</a><a class="btn primary" href="#/conciliacao${f.conta ? `?conta=${f.conta}` : ''}">${icon('link', 16)} Conciliação</a>`)}
    <div class="filters"><input class="input search" id="fq" placeholder="Buscar histórico…"><select class="select" id="fc">${contasOptions(f.conta, { empty: 'Todas as contas', incluirInativas: true })}</select><select class="select" id="fs">${options([{ value: '', label: 'Todas as situações' }, { value: 'pendente', label: 'Pendentes' }, { value: 'conciliado', label: 'Conciliadas' }, { value: 'ignorado', label: 'Ignoradas' }], f.status)}</select><label class="switch small"><input type="checkbox" id="fp" ${f.todoPeriodo ? 'checked' : ''}> Todo o histórico</label></div>
    <div class="stat-mini" id="tot" style="margin-bottom:14px"></div>
    <div class="card"><div id="bulk"></div><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    selectable: can('conciliacao.executar'), pageSize: 50, sortKey: 'data', sortDir: -1, compact: true,
    onRowClick: async (l) => { const { resolverLinha } = await import('./conciliacao.js'); resolverLinha(l); },
    columns: [
      { key: 'data', label: 'Data', render: l => fmtDate(l.data) },
      { key: 'descricao', label: 'Histórico', render: l => `<div class="desc-cell"><div class="d1">${esc(l.descricao)}</div><div class="d2">${esc(nomeConta(l.contaId))}${l.tipoOriginal ? ' · ' + esc(l.tipoOriginal) : ''}${l.refCobranca ? ` · fatura ${esc(l.refCobranca)}` : ''}</div></div>` },
      { key: 'valor', label: 'Valor', num: true, render: l => money(l.valor) },
      { key: 'saldoInformado', label: 'Saldo informado', num: true, render: l => l.saldoInformado === null || l.saldoInformado === undefined ? '' : `<span class="num muted">${fmt(l.saldoInformado)}</span>` },
      { key: 'status', label: 'Situação', render: l => statusBadge(l.status === 'pendente' ? 'nao_conciliado' : l.status) },
    ],
    empty: emptyState({ ico: 'checkCircle', title: p.status === 'pendente' ? 'Nenhuma movimentação pendente' : 'Nenhuma linha de extrato', text: p.status === 'pendente' ? 'Tudo conciliado ou justificado.' : 'Importe um extrato do Asaas ou do banco.' }),
  });
  const filtrar = () => {
    const { inicio, fim } = app.periodo;
    let rows = db.all('extrato').filter(l => (!f.conta || l.contaId === f.conta) && (!f.status || l.status === f.status) && (f.todoPeriodo || (l.data >= inicio && l.data <= fim)) && (p.fonte !== 'asaas' || l.fonte === 'asaas'));
    if (f.q) { const n = norm(f.q); rows = rows.filter(l => norm(l.descricao).includes(n)); }
    tbl.setRows(rows);
    ctx.el.querySelector('#tot').innerHTML = `<div class="sm"><div class="l">Linhas</div><div class="v">${rows.length}</div></div><div class="sm pos"><div class="l">Créditos</div><div class="v">${fmt(sum(rows.filter(l => l.valor > 0).map(l => l.valor)))}</div></div><div class="sm neg"><div class="l">Débitos</div><div class="v">${fmt(sum(rows.filter(l => l.valor < 0).map(l => l.valor)))}</div></div><div class="sm warn"><div class="l">Pendentes</div><div class="v">${rows.filter(l => l.status === 'pendente').length}</div></div>`;
    ctx.rows = rows;
  };
  tbl.onSelect = (sel) => {
    const b = ctx.el.querySelector('#bulk');
    if (!sel.size) { b.innerHTML = ''; return; }
    b.innerHTML = `<div class="row" style="padding:10px 14px;border-bottom:1px solid var(--border);background:var(--brand-soft)"><b>${sel.size} selecionada(s)</b><span class="spacer"></span><button class="btn sm" data-b="criar">${icon('plus', 14)} Criar lançamentos</button><button class="btn sm" data-b="ignorar">${icon('eyeOff', 14)} Ignorar com justificativa</button><button class="btn sm" data-b="reativar">Reativar</button></div>`;
    b.querySelector('[data-b="ignorar"]').onclick = async () => { const r = await confirmDialog({ title: 'Ignorar linhas', message: `${sel.size} linha(s) serão marcadas como ignoradas (contam como justificadas na conciliação).`, justificativa: true, confirmLabel: 'Ignorar' }); if (r.ok) { const { ignorarLinhas } = await import('../recon/engine.js'); await ignorarLinhas([...sel], r.justificativa); tbl.selected.clear(); toast('Linhas ignoradas.', 'ok'); } };
    b.querySelector('[data-b="reativar"]').onclick = async () => { const { reativarLinhas } = await import('../recon/engine.js'); await reativarLinhas([...sel]); tbl.selected.clear(); toast('Linhas reativadas.', 'ok'); };
    b.querySelector('[data-b="criar"]').onclick = async () => { const { criarEmLote } = await import('./conciliacao.js'); criarEmLote([...sel].map(id => db.get('extrato', id)).filter(l => l && l.status === 'pendente'), () => tbl.selected.clear()); };
  };
  ctx.el.querySelector('#fq').addEventListener('input', () => { f.q = ctx.el.querySelector('#fq').value; filtrar(); });
  ctx.el.querySelector('#fc').onchange = (e) => { f.conta = e.target.value; filtrar(); };
  ctx.el.querySelector('#fs').onchange = (e) => { f.status = e.target.value; filtrar(); };
  ctx.el.querySelector('#fp').onchange = (e) => { f.todoPeriodo = e.target.checked; filtrar(); };
  bindExport(ctx.el, () => ({ titulo, cols: [{ label: 'Data', type: 'date', value: l => l.data }, { label: 'Conta', value: l => nomeConta(l.contaId) }, { label: 'Histórico', value: l => l.descricao }, { label: 'Tipo', value: l => l.tipoOriginal }, { label: 'Valor', type: 'money', value: l => l.valor }, { label: 'Saldo informado', type: 'money', value: l => l.saldoInformado }, { label: 'Situação', value: l => l.status }, { label: 'Identificador', value: l => l.idExterno }], rows: ctx.rows || [] }));
  filtrar();
}

// ======================= COBRANÇAS ASAAS =======================
export async function cobrancas(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const f = { q: '', efeito: ctx.params.efeito || '' };
  const EF = { recebida: 'Recebida', confirmada: 'Confirmada (aguardando crédito)', recebida_dinheiro: 'Recebida em dinheiro', aberta: 'Aguardando pagamento', vencida: 'Vencida', estornada: 'Estornada', cancelada: 'Cancelada', desconhecida: 'Outra' };
  ctx.el.innerHTML = `${pageHead('Cobranças Asaas', 'Espelho das cobranças importadas do Asaas (fonte A), com o vínculo ao lançamento interno. A atualização é feita reimportando a planilha de cobranças.', `${exportBar()}<a class="btn primary" href="#/importar-asaas">${icon('upload', 16)} Importar cobranças</a>`)}
    <div class="filters"><input class="input search" id="fq" placeholder="Cliente, fatura, descrição…"><select class="select" id="fe">${options([{ value: '', label: 'Todas as situações' }, ...Object.entries(EF).map(([k, v]) => ({ value: k, label: v }))], f.efeito)}</select></div>
    <div class="stat-mini" id="tot" style="margin-bottom:14px"></div><div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'vencimento', sortDir: -1, compact: true,
    onRowClick: async (c) => { if (c.tituloId) { const { abrirDetalhe } = await import('./lancamentos.js'); abrirDetalhe(c.tituloId); } },
    columns: [
      { key: 'fatura', label: 'Fatura', render: c => `<code>${esc(c.fatura)}</code>` },
      { key: 'clienteNome', label: 'Cliente', render: c => `<div class="desc-cell"><div class="d1">${esc(c.clienteNome)}</div><div class="d2">${esc(c.tipoCobranca || '')} · ${esc(c.formaPagamento || '')}</div></div>` },
      { key: 'vencimento', label: 'Vencimento', render: c => fmtDate(c.vencimento) },
      { key: 'dataPagamento', label: 'Pagamento', render: c => fmtDate(c.dataPagamento || c.dataCredito) },
      { key: 'valor', label: 'Valor', num: true, render: c => `<span class="num">${fmt(c.valor)}</span>` },
      { key: 'valorLiquido', label: 'Líquido', num: true, render: c => c.valorLiquido === null || c.valorLiquido === undefined ? '' : `<span class="num muted">${fmt(c.valorLiquido)}</span>` },
      { key: 'situacao', label: 'Situação', render: c => statusBadge(c.efeito === 'recebida' || c.efeito === 'recebida_dinheiro' ? 'recebido' : c.efeito === 'confirmada' ? 'aguardando_credito' : c.efeito === 'vencida' ? 'vencido' : c.efeito === 'cancelada' ? 'cancelado' : c.efeito === 'estornada' ? 'estornado' : 'pendente', c.situacao) },
      { key: 'conc', label: 'Conciliação', nosort: true, render: c => { const m = db.all('movimentos').find(x => x.refExterna === `asaas:cob:${c.fatura}`); return !m ? '' : m.conciliacaoId ? statusBadge('conciliado') : statusBadge('nao_conciliado'); } },
    ],
    empty: emptyState({ ico: 'receipt', title: 'Nenhuma cobrança importada', action: '<a class="btn primary" href="#/importar-asaas">Importar do Asaas</a>' }),
  });
  const filtrar = () => {
    let rows = db.all('cobrancas').filter(c => !f.efeito || c.efeito === f.efeito);
    if (f.q) { const n = norm(f.q); rows = rows.filter(c => norm(`${c.clienteNome} ${c.fatura} ${c.descricao}`).includes(n)); }
    tbl.setRows(rows);
    ctx.rows = rows;
    ctx.el.querySelector('#tot').innerHTML = `<div class="sm"><div class="l">Cobranças</div><div class="v">${rows.length}</div></div><div class="sm pos"><div class="l">Recebidas</div><div class="v">${fmt(sum(rows.filter(c => ['recebida', 'recebida_dinheiro', 'confirmada'].includes(c.efeito)).map(c => c.valor)))}</div></div><div class="sm warn"><div class="l">Em aberto</div><div class="v">${fmt(sum(rows.filter(c => c.efeito === 'aberta').map(c => c.valor)))}</div></div><div class="sm neg"><div class="l">Vencidas</div><div class="v">${fmt(sum(rows.filter(c => c.efeito === 'vencida').map(c => c.valor)))}</div></div><div class="sm"><div class="l">Tarifas (valor − líquido)</div><div class="v">${fmt(sum(rows.filter(c => c.valorLiquido !== null && c.valorLiquido !== undefined && c.efeito !== 'recebida_dinheiro').map(c => c.valor - c.valorLiquido)))}</div></div>`;
  };
  ctx.el.querySelector('#fq').addEventListener('input', (e) => { f.q = e.target.value; filtrar(); });
  ctx.el.querySelector('#fe').onchange = (e) => { f.efeito = e.target.value; filtrar(); };
  bindExport(ctx.el, () => ({ titulo: 'Cobranças Asaas', cols: [{ label: 'Fatura', value: c => c.fatura }, { label: 'Cliente', value: c => c.clienteNome }, { label: 'CPF/CNPJ', value: c => c.documento }, { label: 'Vencimento', type: 'date', value: c => c.vencimento }, { label: 'Pagamento', type: 'date', value: c => c.dataPagamento }, { label: 'Crédito', type: 'date', value: c => c.dataCredito }, { label: 'Valor', type: 'money', value: c => c.valor }, { label: 'Líquido', type: 'money', value: c => c.valorLiquido }, { label: 'Situação', value: c => c.situacao }, { label: 'Forma', value: c => c.formaPagamento }], rows: ctx.rows || [] }));
  filtrar();
}

// ======================= HISTÓRICO =======================
export async function historico(ctx) {
  if (!can('importacao.executar') && !can('auditoria.ver')) throw new db.PermissionError('Sem acesso ao histórico de importações.');
  const rows = db.all('importacoes').sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  ctx.el.innerHTML = `${pageHead('Histórico de importações', 'Cada importação guarda o arquivo original, o responsável, o resumo e o que foi criado/alterado — e pode ser desfeita enquanto seus registros não forem usados em operações posteriores.', `<a class="btn primary" href="#/importacoes">${icon('upload', 16)} Nova importação</a>`)}<div class="card"><div id="tb"></div></div>`;
  const tbl = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'criadoEm', sortDir: -1,
    columns: [
      { key: 'criadoEm', label: 'Data', render: i => fmtDateTime(i.criadoEm) },
      { key: 'arquivoNome', label: 'Arquivo', render: i => `<div class="desc-cell"><div class="d1">${esc(i.arquivoNome)}</div><div class="d2">${esc(i.tipoLabel)} · ${fmtBytes(i.arquivoTamanho || 0)}${i.contaId ? ' · ' + esc(nomeConta(i.contaId)) : ''}</div></div>` },
      { key: 'usuarioNome', label: 'Responsável' },
      { key: 'resumo', label: 'Resultado', nosort: true, render: i => `<span class="small">${Object.entries(i.contagem || {}).filter(([k]) => !['importacoes', 'arquivos', 'regras'].includes(k)).map(([k, v]) => `${v} ${k}`).join(' · ') || '—'}${i.alteradosQtd ? ` · ${i.alteradosQtd} atualizados` : ''}</span>` },
      { key: 'status', label: 'Situação', render: i => statusBadge(i.status) },
      { key: 'acoes', label: '', nosort: true, cls: 'actions', render: i => `<button class="btn sm ghost" data-arq="${i.id}" title="Baixar arquivo original">${icon('download', 14)}</button>${(i.ocorrencias || []).length ? `<button class="btn sm ghost" data-oc="${i.id}" title="Ocorrências">${icon('alert', 14)}</button>` : ''}${i.status !== 'desfeita' && can('importacao.desfazer') ? `<button class="btn sm" data-undo="${i.id}">${icon('undo', 14)} Desfazer</button>` : ''}` },
    ],
    empty: emptyState({ ico: 'history', title: 'Nenhuma importação realizada' }),
  });
  tbl.setRows(rows);
  ctx.el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    try {
      if (b.dataset.arq) { const imp = db.get('importacoes', b.dataset.arq); const a = await db.lazyGet('arquivos', imp.arquivoId); if (!a) return toast('Arquivo original não encontrado.', 'warn'); download(a.nome, a.blob); }
      if (b.dataset.oc) { const imp = db.get('importacoes', b.dataset.oc); download(`ocorrencias-${imp.arquivoNome}.csv`, P.ocorrenciasCSV(imp), 'text/csv;charset=utf-8'); }
      if (b.dataset.undo) {
        const v = P.podeDesfazer(b.dataset.undo);
        if (!v.ok) { modal({ title: 'Não é possível desfazer', size: 'sm', body: `<p>${esc(v.motivo)}.</p><p class="small muted">Para corrigir, estorne ou edite os lançamentos individualmente — a auditoria registra cada alteração.</p>`, footer: [{ label: 'Entendi', cls: 'primary' }] }); return; }
        const r = await confirmDialog({ title: 'Desfazer importação', message: 'Todos os registros criados por esta importação serão removidos e os alterados voltarão ao estado anterior. A operação fica registrada na auditoria.', danger: true, confirmLabel: 'Desfazer importação', justificativa: true });
        if (r.ok) { await P.desfazer(b.dataset.undo, r.justificativa); toast('Importação desfeita.', 'ok'); }
      }
    } catch (err) { toastErr(err); }
  });
}

// ======================= INTEGRAÇÕES =======================
export async function integracoes(ctx) {
  const cfg = db.getConfig('integracoes', {});
  const iniMD = P.inicioImportacoes();
  ctx.el.innerHTML = `${pageHead('Configuração de integrações', 'Integrações automáticas são opcionais: o sistema funciona integralmente com a importação de arquivos, mesmo com APIs indisponíveis.')}
    ${iniMD ? `<div style="margin-bottom:16px">${notice('info', `<b>Início das importações do Asaas e dos bancos: ${fmtDate(iniMD.data)}.</b> Até ${fmtDate(iniMD.importacao.mdCobreAte)} os dados vêm da migração do Meu Dinheiro (${esc(iniMD.importacao.arquivoNome)}); registros anteriores nos arquivos do Asaas e dos bancos são ignorados. A data pode ser alterada em cada importação (etapa 2) e avança sozinha quando uma exportação mais nova do Meu Dinheiro for migrada.`)}</div>` : ''}
    <div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>API oficial do Asaas</h3>${statusBadge(cfg.asaasAtivo ? 'ativo' : 'pendente', cfg.asaasAtivo ? 'Configurada' : 'Não configurada')}</div><div class="card-body">
        ${dependencyNotice('Depende de backend seguro e credencial autorizada', 'A chave da API do Asaas <b>não pode</b> ficar no navegador (daria acesso à conta a qualquer pessoa com acesso ao código). A integração exige um serviço de backend (ex.: Firebase Cloud Functions no plano Blaze, ou servidor Node.js) que guarde a chave como segredo, receba os webhooks e grave os eventos no banco. Testar primeiro no <b>Sandbox</b> oficial (sandbox.asaas.com).')}
        <h4 style="margin:14px 0 6px">Arquitetura preparada</h4>
        <ul class="small" style="padding-left:18px;margin:0">
          <li>Mesmo pipeline e chaves de idempotência da importação por arquivo (ID da cobrança, ID da transação) — API e planilhas nunca duplicam entre si.</li>
          <li>Consultas: <code>GET /v3/payments</code>, <code>/v3/customers</code>, <code>/v3/financialTransactions</code> (extrato), <code>/v3/transfers</code>, com paginação e sincronização incremental por data.</li>
          <li>Webhooks: eventos <code>PAYMENT_RECEIVED</code>, <code>PAYMENT_CONFIRMED</code>, <code>PAYMENT_OVERDUE</code>, <code>PAYMENT_REFUNDED</code>, <code>PAYMENT_DELETED</code>, <code>TRANSFER_*</code> — validados pelo token de autenticação do webhook, gravados numa fila com id do evento (idempotência), tentativas com espera exponencial e registro de falhas.</li>
          <li>Recuperação: reprocessamento manual da fila e conferência periódica contra o extrato.</li>
        </ul>
        <div class="form-grid" style="margin-top:14px">
          ${field('Ambiente', `<select class="select" id="amb" ${can('config.editar') ? '' : 'disabled'}>${options([{ value: 'sandbox', label: 'Sandbox (testes)' }, { value: 'producao', label: 'Produção' }], cfg.asaasAmbiente || 'sandbox')}</select>`, { cls: 'c6' })}
          ${field('Endereço do backend (quando existir)', `<input class="input" id="be" value="${esc(cfg.backendUrl || '')}" placeholder="https://…" ${can('config.editar') ? '' : 'disabled'}>`, { cls: 'c6', hint: 'Nenhuma chave é digitada aqui.' })}
        </div>
        ${can('config.editar') ? `<div class="row" style="margin-top:10px"><button class="btn" id="salvar-int">Salvar preferências</button></div>` : ''}
      </div></div>
      <div class="stack">
        <div class="card"><div class="card-head"><h3>Portal FB (autenticação integrada)</h3>${statusBadge('pendente', 'Planejada')}</div><div class="card-body small">${dependencyNotice('Depende da etapa de integração com o Portal', 'Recomendado: manter o Financeiro FB como aplicação própria com login único do Portal (Firebase Auth), dados financeiros isolados e regras de acesso no backend. Ver docs/INTEGRACAO-PORTAL.md.')}</div></div>
        <div class="card"><div class="card-head"><h3>E-mail e mensagens</h3>${statusBadge('pendente', 'Não configurado')}</div><div class="card-body small">${dependencyNotice('Depende de autorização e provedor de envio', 'Resumos diários/semanais para os sócios e alertas de vencimento podem ser enviados por e-mail após configurar um provedor (ex.: SMTP corporativo) e autorizar expressamente quais dados podem sair do sistema. Hoje os alertas ficam apenas dentro do sistema.')}</div></div>
        <div class="card"><div class="card-head"><h3>Astrea e outros sistemas</h3>${statusBadge('pendente', 'Futuro')}</div><div class="card-body small">${dependencyNotice('Depende de viabilidade técnica e autorização', 'Vincular processos/projetos do Astrea aos lançamentos (campo “Projeto/processo”) quando houver exportação ou API disponível.')}</div></div>
      </div>
    </div>`;
  ctx.el.querySelector('#salvar-int')?.addEventListener('click', async () => {
    await db.commit([{ type: 'put', store: 'config', value: { id: 'integracoes', valor: { ...cfg, asaasAmbiente: ctx.el.querySelector('#amb').value, backendUrl: ctx.el.querySelector('#be').value.trim() } } }], { perm: 'config.editar', acao: 'Alteração de preferências de integração' });
    toast('Preferências salvas.', 'ok');
  });
}
export { infoTip, periodLabel, today, L };
