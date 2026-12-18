// Cadastros: pessoas jurídicas, contas, pessoas, categorias, centros, projetos, formas, tags,
// regras de classificação e patrimônio.

import * as db from '../lib/db.js';
import { esc, norm, fmtDoc, maskDoc, onlyDigits } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum } from '../lib/money.js';
import { today, fmtDate, nowISO, isValidISO } from '../lib/dates.js';
import { toast, toastErr, modal, confirmDialog, field, options, moneyInput, bindMoney, readMoney, DataTable, statusBadge, emptyState, notice, infoTip, combobox } from '../lib/ui.js';
import { can } from '../domain/auth.js';
import * as L from '../domain/ledger.js';
import { GRUPOS, criarEmpresa, catByCodigo } from '../domain/seed.js';
import { PAPEIS, TIPOS_CONTA, salvarPessoa, salvarConta, salvarCategoria, categoriaEmUso, salvarSimples } from '../domain/cadastros.js';
import { CAMPOS, OPERADORES, TRATAR, salvarRegra, descreverRegra, aplicarRegras } from '../domain/regras.js';
import { valorGerencialBem } from '../domain/reports.js';
import { app, pageHead, money, contasOptions, categoriasOptions, categoriasGrouped, centrosOptions, pessoasItems, nomePessoa, nomeConta, nomeCentro, exportBar, bindExport, tipoContaLabel } from './common.js';

// ======================= PESSOAS JURÍDICAS =======================
export async function empresas(ctx) {
  const lista = db.all('empresas');
  ctx.el.innerHTML = `${pageHead('Pessoas jurídicas', 'Cada pessoa jurídica tem cadastros, contas e lançamentos próprios, com separação rigorosa. A visão consolidada só é exibida a usuários autorizados.', can('empresa.gerenciar') ? `<button class="btn primary" data-a="nova">${icon('plus', 16)} Nova pessoa jurídica</button>` : '')}
    <div class="card"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, onRowClick: (e) => can('empresa.gerenciar') && formEmpresa(e),
    columns: [{ key: 'nome', label: 'Razão social', render: e => `${esc(e.nome)}${e.demo ? ' <span class="badge warn plain">demonstração</span>' : ''}${e.id === db.getContext().empresaId ? ' <span class="badge brand plain">em uso</span>' : ''}` }, { key: 'cnpj', label: 'CNPJ', render: e => esc(fmtDoc(e.cnpj)) }, { key: 'contas', label: 'Contas', num: true, render: e => db.all('contas', { todasEmpresas: true }).filter(c => c.empresaId === e.id).length }, { key: 'ativa', label: 'Situação', render: e => statusBadge(e.ativa !== false ? 'ativo' : 'encerrado', e.ativa !== false ? 'Ativa' : 'Inativa') }],
  });
  t.setRows(lista);
  ctx.el.querySelector('[data-a="nova"]')?.addEventListener('click', () => formEmpresa({}));
}
function formEmpresa(e) {
  modal({
    title: e.id ? 'Pessoa jurídica' : 'Nova pessoa jurídica', size: 'sm',
    body: `<div class="form-grid">${field('Razão social', `<input class="input" id="e-n" value="${esc(e.nome || '')}">`, { req: true })}${field('Nome fantasia', `<input class="input" id="e-f" value="${esc(e.nomeFantasia || '')}">`)}${field('CNPJ', `<input class="input" id="e-c" value="${esc(fmtDoc(e.cnpj || ''))}">`)}${e.id ? `<div class="field"><label class="switch"><input type="checkbox" id="e-a" ${e.ativa !== false ? 'checked' : ''}> Ativa</label></div>` : `<div class="field">${notice('info', 'Serão criados automaticamente o plano de categorias, centros, formas de pagamento, uma conta Asaas e o caixa físico — sem valores.')}</div>`}</div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const nome = b.querySelector('#e-n').value.trim();
      if (!nome) { toast('Informe a razão social.', 'warn'); return false; }
      if (e.id) await db.put('empresas', { ...e, nome, nomeFantasia: b.querySelector('#e-f').value.trim(), cnpj: onlyDigits(b.querySelector('#e-c').value), ativa: b.querySelector('#e-a').checked }, { perm: 'empresa.gerenciar', acao: 'Edição de pessoa jurídica' });
      else await criarEmpresa({ nome, cnpj: onlyDigits(b.querySelector('#e-c').value), nomeFantasia: b.querySelector('#e-f').value.trim() }, { perm: 'empresa.gerenciar' });
      toast('Pessoa jurídica salva. Use o seletor no topo para alternar.', 'ok');
    } }],
  });
}

// ======================= CONTAS =======================
export async function contas(ctx) {
  if (!can('saldos.ver')) throw new db.PermissionError('Sem acesso.');
  const lista = db.all('contas');
  const hoje = today();
  ctx.el.innerHTML = `${pageHead('Contas bancárias e financeiras', 'Contas correntes, de pagamento, Asaas, caixa, investimentos, transitórias, de terceiros e cartões. O saldo inicial é a base de todos os saldos calculados.', `${exportBar()}${can('conta.editar') ? `<button class="btn primary" data-a="nova">${icon('plus', 16)} Nova conta</button>` : ''}`)}
    <div class="card"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'nome', onRowClick: (c) => can('conta.editar') ? formConta(c) : (location.hash = `#/extrato?conta=${c.id}`),
    columns: [
      { key: 'nome', label: 'Conta', render: c => `<div style="display:flex;gap:10px;align-items:center"><span class="acc-ico" style="background:${esc(c.cor || '#681D32')}">${esc(c.nome.slice(0, 2).toUpperCase())}</span><div><div style="font-weight:560">${esc(c.nome)}</div><div class="small muted">${esc(c.instituicao || '')}${c.agencia ? ` · ag. ${esc(c.agencia)}` : ''}${c.numero ? ` · cc ${esc(c.numero)}` : ''}</div></div></div>` },
      { key: 'tipo', label: 'Tipo', render: c => esc(tipoContaLabel(c.tipo)) },
      { key: 'saldoInicial', label: 'Saldo inicial', num: true, render: c => `${fmt(c.saldoInicial)}<div class="small muted">${fmtDate(c.dataSaldoInicial)}</div>` },
      { key: 'atual', label: 'Saldo confirmado hoje', num: true, render: c => money(L.saldoConta(c.id, hoje)), sort: c => L.saldoConta(c.id, hoje) },
      { key: 'noTotal', label: 'Compõe o total', render: c => c.noTotal !== false && c.tipo !== 'cartao' ? statusBadge('ativo', 'Sim') : '<span class="subtle">Não</span>' },
      { key: 'ativa', label: 'Situação', render: c => statusBadge(c.ativa !== false ? 'ativo' : 'encerrado', c.ativa !== false ? 'Ativa' : 'Inativa') },
    ],
    empty: emptyState({ ico: 'bank', title: 'Nenhuma conta cadastrada' }),
  });
  t.setRows(lista);
  ctx.el.querySelector('[data-a="nova"]')?.addEventListener('click', () => formConta({}));
  bindExport(ctx.el, () => ({ titulo: 'Contas', cols: [{ label: 'Conta', value: c => c.nome }, { label: 'Tipo', value: c => tipoContaLabel(c.tipo) }, { label: 'Instituição', value: c => c.instituicao }, { label: 'Saldo inicial', type: 'money', value: c => c.saldoInicial }, { label: 'Data do saldo inicial', type: 'date', value: c => c.dataSaldoInicial }, { label: 'Saldo hoje', type: 'money', value: c => L.saldoConta(c.id, hoje) }], rows: lista }));
}
export function formConta(c) {
  const novo = !c.id;
  modal({
    title: novo ? 'Nova conta financeira' : 'Conta financeira', size: 'lg',
    body: `<div class="form-grid">
      ${field('Nome da conta', `<input class="input" id="c-n" value="${esc(c.nome || '')}" placeholder="Ex.: Banco Inter — conta corrente">`, { req: true, cls: 'c6' })}
      ${field('Tipo', `<select class="select" id="c-t">${options(Object.entries(TIPOS_CONTA).map(([k, v]) => ({ value: k, label: v })), c.tipo || 'corrente')}</select>`, { req: true, cls: 'c3' })}
      ${field('Cor', `<input type="color" class="input" id="c-cor" value="${esc(c.cor || '#681D32')}" style="padding:2px;height:36px">`, { cls: 'c3' })}
      ${field('Instituição', `<input class="input" id="c-i" value="${esc(c.instituicao || '')}">`, { cls: 'c6' })}
      ${field('Código do banco', `<input class="input" id="c-b" value="${esc(c.banco || '')}" placeholder="ex.: 077">`, { cls: 'c2' })}
      ${field('Agência', `<input class="input" id="c-ag" value="${esc(c.agencia || '')}">`, { cls: 'c2' })}
      ${field('Número', `<input class="input" id="c-nu" value="${esc(c.numero || '')}">`, { cls: 'c2' })}
      ${field('Saldo inicial', moneyInput('c-si', c.saldoInicial ?? 0), { req: true, cls: 'c4', hint: 'Saldo no início do dia indicado ao lado.' })}
      ${field('Data do saldo inicial', `<input type="date" class="input" id="c-ds" value="${c.dataSaldoInicial || today()}">`, { req: true, cls: 'c4' })}
      <div class="field c4"><label class="switch" style="margin-top:26px"><input type="checkbox" id="c-tot" ${c.noTotal !== false ? 'checked' : ''}> Compõe o saldo disponível</label></div>
      <div class="field" id="w-cartao"></div>
      ${!novo ? `<div class="field"><label class="switch"><input type="checkbox" id="c-a" ${c.ativa !== false ? 'checked' : ''}> Conta ativa</label></div>` : ''}
      ${c.ofxAcctId ? `<div class="field small muted">Vinculada ao OFX: banco ${esc(c.ofxBankId || '')}, conta ${esc(c.ofxAcctId)}.</div>` : ''}
      ${!novo ? `<div class="field">${notice('warn', 'Alterar o saldo inicial ou sua data muda todos os saldos calculados. Exige perfil de sócio e justificativa, registrada na auditoria.')}</div>` : ''}
    </div>`,
    onMount: (api) => {
      bindMoney(api.body);
      const w = () => {
        const tipo = api.body.querySelector('#c-t').value;
        api.body.querySelector('#w-cartao').innerHTML = tipo === 'cartao' ? `<div class="form-grid">${field('Limite', moneyInput('c-lim', c.limite ?? null), { cls: 'c3' })}${field('Dia de fechamento', `<input type="number" class="input" id="c-df" min="1" max="31" value="${c.diaFechamento || 25}">`, { cls: 'c3' })}${field('Dia de vencimento', `<input type="number" class="input" id="c-dv" min="1" max="31" value="${c.diaVencimento || 5}">`, { cls: 'c3' })}${field('Pago pela conta', `<select class="select" id="c-cp">${contasOptions(c.contaPagamentoId || '', { empty: '—', tipos: ['corrente', 'pagamento', 'asaas'] })}</select>`, { cls: 'c3' })}</div>` : tipo === 'terceiros' ? notice('info', 'Conta de valores de terceiros (ex.: levantamentos judiciais de clientes): não compõe o saldo disponível do escritório.') : tipo === 'transitoria' ? notice('info', 'Conta transitória: use para valores em trânsito durante a conciliação (ex.: lotes).') : '';
        bindMoney(api.body.querySelector('#w-cartao'));
        if (tipo === 'cartao' || tipo === 'terceiros') api.body.querySelector('#c-tot').checked = false;
      };
      api.body.querySelector('#c-t').onchange = w; w();
    },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar conta', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const d = {
        ...c, nome: b.querySelector('#c-n').value, tipo: b.querySelector('#c-t').value, cor: b.querySelector('#c-cor').value, instituicao: b.querySelector('#c-i').value.trim(),
        banco: b.querySelector('#c-b').value.trim(), agencia: b.querySelector('#c-ag').value.trim(), numero: b.querySelector('#c-nu').value.trim(),
        saldoInicial: readMoney(b.querySelector('#c-si')) || 0, dataSaldoInicial: b.querySelector('#c-ds').value, noTotal: b.querySelector('#c-tot').checked,
        ativa: b.querySelector('#c-a') ? b.querySelector('#c-a').checked : true,
        limite: readMoney(b.querySelector('#c-lim')) || null, diaFechamento: +(b.querySelector('#c-df')?.value || 0) || null, diaVencimento: +(b.querySelector('#c-dv')?.value || 0) || null, contaPagamentoId: b.querySelector('#c-cp')?.value || null,
      };
      if (!novo && (d.saldoInicial !== c.saldoInicial || d.dataSaldoInicial !== c.dataSaldoInicial)) {
        const r = await confirmDialog({ title: 'Alterar saldo inicial', message: `De ${fmt(c.saldoInicial)} em ${fmtDate(c.dataSaldoInicial)} para ${fmt(d.saldoInicial)} em ${fmtDate(d.dataSaldoInicial)}.`, justificativa: true, confirmLabel: 'Confirmar alteração' });
        if (!r.ok) return false;
        d.justificativa = r.justificativa;
      }
      await salvarConta(d);
      toast('Conta salva.', 'ok');
    } }],
  });
}

// ======================= PESSOAS =======================
export async function pessoas(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const papel = ctx.params.papel || 'todos';
  const titulos = { todos: 'Contatos', cliente: 'Clientes', fornecedor: 'Fornecedores', colaborador: 'Colaboradores', advogado: 'Advogados', parceiro: 'Parceiros' };
  const lista = db.all('pessoas').filter(p => papel === 'todos' || (p.papeis || []).includes(papel));
  ctx.el.innerHTML = `${pageHead(`Cadastro de ${titulos[papel].toLowerCase()}`, 'Uma mesma pessoa pode ter vários papéis (ex.: advogado e parceiro). Documentos são exibidos de forma mascarada nas listas (LGPD).', `${exportBar()}${can('cadastro.editar') ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo cadastro</button>` : ''}`)}
    <div class="filters"><input class="input search" id="fq" placeholder="Nome, CPF/CNPJ, e-mail…"></div><div class="card"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'nome', onRowClick: (p) => papel === 'cliente' || (papel === 'todos' && (p.papeis || []).includes('cliente')) ? (location.hash = `#/clientes?id=${p.id}`) : can('cadastro.editar') && editarPessoa(p),
    columns: [{ key: 'nome', label: 'Nome', render: p => `${esc(p.nome)}${p.sistema ? ' <span class="badge plain">sistema</span>' : ''}` }, { key: 'documento', label: 'CPF/CNPJ', render: p => esc(maskDoc(p.documento)) }, { key: 'papeis', label: 'Papéis', render: p => (p.papeis || []).map(x => `<span class="tag">${esc(PAPEIS[x] || x)}</span>`).join('') }, { key: 'email', label: 'Contato', render: p => esc([p.email, p.telefone].filter(Boolean).join(' · ')) }, { key: 'origem', label: 'Origem', render: p => esc(p.origem || 'manual') }],
    empty: emptyState({ ico: 'users', title: `Nenhum cadastro de ${titulos[papel].toLowerCase()}` }),
  });
  const filtrar = (q = '') => { const n = norm(q); const r = n ? lista.filter(p => norm(`${p.nome} ${p.documento} ${p.email}`).includes(n)) : lista; t.setRows(r); ctx.rows = r; };
  ctx.el.querySelector('#fq').oninput = (e) => filtrar(e.target.value);
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => editarPessoa(null, papel === 'todos' ? 'cliente' : papel));
  bindExport(ctx.el, () => ({ titulo: titulos[papel], cols: [{ label: 'Nome', value: p => p.nome }, { label: 'CPF/CNPJ', value: p => fmtDoc(p.documento) }, { label: 'E-mail', value: p => p.email }, { label: 'Telefone', value: p => p.telefone }, { label: 'Papéis', value: p => (p.papeis || []).join(', ') }], rows: ctx.rows || [] }));
  filtrar();
}
export function editarPessoa(p, papelPadrao = 'cliente') {
  if (!can('cadastro.editar')) { toast('Sem permissão.', 'err'); return; }
  const v = p || { papeis: [papelPadrao] };
  modal({
    title: p ? 'Editar cadastro' : 'Novo cadastro', size: 'lg',
    body: `<div class="form-grid">
      ${field('Nome ou razão social', `<input class="input" id="p-n" value="${esc(v.nome || '')}">`, { req: true, cls: 'c8' })}
      ${field('CPF ou CNPJ', `<input class="input" id="p-d" value="${esc(fmtDoc(v.documento || ''))}">`, { cls: 'c4' })}
      <div class="field"><label>Papéis</label><div class="row">${Object.entries(PAPEIS).map(([k, l]) => `<label class="switch"><input type="checkbox" data-papel="${k}" ${(v.papeis || []).includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
      ${field('E-mail', `<input class="input" id="p-e" value="${esc(v.email || '')}">`, { cls: 'c6' })}
      ${field('Telefone', `<input class="input" id="p-t" value="${esc(v.telefone || '')}">`, { cls: 'c6' })}
      ${field('Código interno', `<input class="input" id="p-c" value="${esc(v.codigo || '')}">`, { cls: 'c3' })}
      ${field('Tipo de cliente', `<input class="input" id="p-tc" value="${esc(v.tipoCliente || '')}" list="tipos-cli" placeholder="Condomínio, Empresa…"><datalist id="tipos-cli"><option>Condomínio</option><option>Empresa</option><option>Pessoa física</option><option>Associação</option><option>Poder público</option></datalist>`, { cls: 'c3' })}
      ${field('Área de atuação', `<input class="input" id="p-ar" value="${esc(v.area || '')}">`, { cls: 'c3' })}
      ${field('Responsável', `<input class="input" id="p-r" value="${esc(v.responsavel || '')}">`, { cls: 'c3' })}
      ${field('Centro de resultado', `<select class="select" id="p-cen">${centrosOptions(v.centroId)}</select>`, { cls: 'c4' })}
      ${field('Categoria padrão', `<select class="select" id="p-cat">${categoriasGrouped(v.categoriaPadraoId || '', { empty: 'Nenhuma' })}</select>`, { cls: 'c4', hint: 'Sugerida em novos lançamentos e importações.' })}
      ${field('Situação', `<select class="select" id="p-s">${options([{ value: 'ativo', label: 'Ativo' }, { value: 'inativo', label: 'Inativo' }], v.situacao || 'ativo')}</select>`, { cls: 'c4' })}
      ${field('Outros nomes (apelidos usados nos extratos)', `<input class="input" id="p-ap" value="${esc((v.apelidos || []).join('; '))}" placeholder="separe por ponto e vírgula">`, { hint: 'Ajuda a identificar a pessoa em históricos de extrato e planilhas.' })}
      ${field('Observações', `<textarea class="input" id="p-o" rows="2">${esc(v.obs || '')}</textarea>`)}
    </div>`,
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const papeis = [...b.querySelectorAll('[data-papel]:checked')].map(x => x.dataset.papel);
      if (!papeis.length) { toast('Marque ao menos um papel.', 'warn'); return false; }
      await salvarPessoa({ ...v, nome: b.querySelector('#p-n').value, documento: b.querySelector('#p-d').value, papeis, email: b.querySelector('#p-e').value.trim(), telefone: b.querySelector('#p-t').value.trim(), codigo: b.querySelector('#p-c').value.trim(), tipoCliente: b.querySelector('#p-tc').value.trim(), area: b.querySelector('#p-ar').value.trim(), responsavel: b.querySelector('#p-r').value.trim(), centroId: b.querySelector('#p-cen').value || null, categoriaPadraoId: b.querySelector('#p-cat').value || null, situacao: b.querySelector('#p-s').value, apelidos: b.querySelector('#p-ap').value.split(';').map(x => x.trim()).filter(Boolean), obs: b.querySelector('#p-o').value });
      toast('Cadastro salvo.', 'ok');
    } }],
  });
}

// ======================= CATEGORIAS =======================
export async function categorias(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const tipo = ctx.params.tipo || 'receita';
  const lista = L.categoriasParaSelecao(tipo);
  const todas = db.all('categorias').filter(c => c.tipo === tipo);
  const inativas = todas.filter(c => c.ativa === false);
  ctx.el.innerHTML = `${pageHead('Plano de categorias', `Categorias e subcategorias ilimitadas. A <b>natureza gerencial</b> define onde o valor aparece no DRE e no DFC e se entra no resultado. ${infoTip('Retiradas de sócios, investimentos, compra de imobilizado, reembolsos, transferências e valores de terceiros não devem ser tratados como despesas operacionais. A natureza é configurável e deve ser validada pelo responsável financeiro.')}`, can('categoria.editar') ? `<button class="btn primary" data-a="nova">${icon('plus', 16)} Nova categoria</button>` : '')}
    <div class="tabs"><button class="${tipo === 'receita' ? 'on' : ''}" data-t="receita">Receitas</button><button class="${tipo === 'despesa' ? 'on' : ''}" data-t="despesa">Despesas</button></div>
    <div class="card"><div class="table-wrap"><table class="t compact"><thead><tr><th>Categoria</th><th>Natureza gerencial</th><th>No resultado?</th><th class="num">Uso</th><th></th></tr></thead><tbody>
      ${lista.map(c => { const cat = db.get('categorias', c.id); const g = GRUPOS[cat.grupo]; const uso = db.all('titulos').filter(t => t.rateio.some(r => r.categoriaId === c.id)).length; return `<tr><td style="padding-left:${12 + c.depth * 22}px">${c.depth ? '<span class="subtle">› </span>' : ''}<b style="font-weight:${c.depth ? 450 : 650}">${esc(c.nome)}</b>${cat.sistema && cat.codigo ? ` <span class="subtle small">${esc(cat.codigo)}</span>` : ''}</td><td>${esc(g?.label || '—')}</td><td>${g?.resultado ? statusBadge('ativo', 'Sim') : '<span class="badge warn">Fora do resultado</span>'}</td><td class="num">${uso || ''}</td><td class="actions">${can('categoria.editar') ? `<button class="btn sm ghost" data-sub="${c.id}" title="Nova subcategoria">${icon('plus', 14)}</button><button class="btn sm ghost" data-ed="${c.id}" title="Editar">${icon('edit', 14)}</button>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div></div>
    ${inativas.length ? `<p class="small muted" style="margin-top:10px">Inativas: ${inativas.map(c => `<button class="linklike" data-ed="${c.id}">${esc(c.nome)}</button>`).join(', ')}</p>` : ''}`;
  ctx.el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { location.hash = `#/cad-categorias?tipo=${b.dataset.t}`; });
  ctx.el.querySelector('[data-a="nova"]')?.addEventListener('click', () => formCategoria({ tipo }));
  ctx.el.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { const pai = db.get('categorias', b.dataset.sub); formCategoria({ tipo, paiId: pai.id, grupo: pai.grupo }); });
  ctx.el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => formCategoria(db.get('categorias', b.dataset.ed)));
}
function formCategoria(c) {
  const grupos = Object.entries(GRUPOS).filter(([, g]) => g.tipo === c.tipo || g.tipo === 'ambos');
  const emUso = c.id ? categoriaEmUso(c.id) : false;
  modal({
    title: c.id ? 'Editar categoria' : 'Nova categoria', size: '',
    body: `<div class="form-grid">
      ${field('Nome', `<input class="input" id="k-n" value="${esc(c.nome || '')}">`, { req: true, cls: 'c8' })}
      ${field('Tipo', `<input class="input" value="${c.tipo === 'receita' ? 'Receita' : 'Despesa'}" disabled>`, { cls: 'c4' })}
      ${field('Categoria-pai', `<select class="select" id="k-p">${options(L.categoriasParaSelecao(c.tipo).filter(x => x.id !== c.id).map(x => ({ value: x.id, label: x.label })), c.paiId || '', { empty: 'Nenhuma (categoria principal)' })}</select>`, { cls: 'c6' })}
      ${field('Natureza gerencial', `<select class="select" id="k-g">${options(grupos.map(([k, g]) => ({ value: k, label: `${g.label}${g.resultado ? '' : ' — fora do resultado'}` })), c.grupo || (c.tipo === 'receita' ? 'receita_operacional' : 'despesa_operacional'))}</select>`, { req: true, cls: 'c6', hint: 'Define a linha do DRE/DFC.' })}
      ${c.id ? `<div class="field"><label class="switch"><input type="checkbox" id="k-a" ${c.ativa !== false ? 'checked' : ''}> Ativa (categorias inativas não aparecem para novos lançamentos)</label></div>` : ''}
      ${c.id && emUso ? `<div class="field">${notice('warn', 'Categoria em uso: alterar a natureza muda a classificação gerencial (DRE/DFC) de todos os lançamentos já feitos nela. A alteração fica registrada na auditoria.')}</div>` : ''}
    </div>`,
    footer: [
      { label: 'Cancelar', cls: 'ghost' },
      ...(c.id && !emUso ? [{ label: 'Excluir', cls: 'danger', onClick: async () => { const r = await confirmDialog({ title: 'Excluir categoria', message: 'Excluir definitivamente esta categoria (sem uso)?', danger: true, confirmLabel: 'Excluir' }); if (!r.ok) return false; await db.del('categorias', c.id, { perm: 'categoria.editar', acao: 'Exclusão de categoria' }); toast('Categoria excluída.', 'ok'); } }] : []),
      { label: 'Salvar', cls: 'primary', onClick: async (api) => { const b = api.body; await salvarCategoria({ ...c, nome: b.querySelector('#k-n').value, paiId: b.querySelector('#k-p').value || null, grupo: b.querySelector('#k-g').value, ativa: b.querySelector('#k-a') ? b.querySelector('#k-a').checked : true }); toast('Categoria salva.', 'ok'); } },
    ],
  });
}

// ======================= CADASTROS SIMPLES =======================
const SIMPLES = {
  centros: { titulo: 'Centros de custo e de resultado', desc: 'Centros de resultado (áreas que geram receita, ex.: Condominial, Trabalhista) e de custo (estrutura).', perm: 'cadastro.editar' },
  projetos: { titulo: 'Projetos e processos', desc: 'Processos judiciais, administrativos ou projetos, para apurar receitas e custos por trabalho.', perm: 'cadastro.editar' },
  formas: { titulo: 'Formas de pagamento', desc: 'Pix, boleto, cartão, transferência, dinheiro…', perm: 'cadastro.editar' },
  tags: { titulo: 'Tags', desc: 'Marcadores livres para agrupar lançamentos.', perm: 'cadastro.editar' },
};
export async function simples(ctx) {
  const store = ctx.params.store;
  const S = SIMPLES[store];
  const lista = db.all(store);
  ctx.el.innerHTML = `${pageHead(S.titulo, S.desc, can(S.perm) ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo</button>` : '')}<div class="card"><div id="tb"></div></div>`;
  const cols = [{ key: 'nome', label: 'Nome' }];
  if (store === 'centros') cols.push({ key: 'tipo', label: 'Tipo', render: x => x.tipo === 'custo' ? 'Centro de custo' : x.tipo === 'resultado' ? 'Centro de resultado' : 'Ambos' });
  if (store === 'projetos') cols.push({ key: 'processo', label: 'Nº do processo' }, { key: 'cliente', label: 'Cliente', render: x => esc(nomePessoa(x.clienteId)) });
  cols.push({ key: 'ativo', label: 'Situação', render: x => statusBadge(x.ativo !== false ? 'ativo' : 'encerrado', x.ativo !== false ? 'Ativo' : 'Inativo') });
  const t = new DataTable(ctx.el.querySelector('#tb'), { pageSize: 50, sortKey: 'nome', columns: cols, onRowClick: (x) => can(S.perm) && formSimples(store, x), empty: emptyState({ title: 'Nenhum registro' }) });
  t.setRows(lista);
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => formSimples(store, {}));
}
function formSimples(store, x) {
  modal({
    title: x.id ? 'Editar' : 'Novo', size: 'sm',
    body: `<div class="form-grid">${field('Nome', `<input class="input" id="s-n" value="${esc(x.nome || '')}">`, { req: true })}
      ${store === 'centros' ? field('Tipo', `<select class="select" id="s-t">${options([{ value: 'resultado', label: 'Centro de resultado' }, { value: 'custo', label: 'Centro de custo' }, { value: 'ambos', label: 'Ambos' }], x.tipo || 'resultado')}</select>`) : ''}
      ${store === 'projetos' ? `${field('Nº do processo / referência', `<input class="input" id="s-p" value="${esc(x.processo || '')}">`)}<div class="field"><label>Cliente</label><div id="s-c"></div></div>` : ''}
      ${store === 'tags' ? field('Cor', `<input type="color" class="input" id="s-cor" value="${esc(x.cor || '#681D32')}" style="height:36px;padding:2px">`) : ''}
      <div class="field"><label class="switch"><input type="checkbox" id="s-a" ${x.ativo !== false ? 'checked' : ''}> Ativo</label></div></div>`,
    onMount: (api) => { if (store === 'projetos') api.cli = combobox(api.body.querySelector('#s-c'), { items: () => pessoasItems('cliente'), value: x.clienteId || '' }); },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const d = { ...x, nome: b.querySelector('#s-n').value, ativo: b.querySelector('#s-a').checked };
      if (store === 'centros') d.tipo = b.querySelector('#s-t').value;
      if (store === 'projetos') { d.processo = b.querySelector('#s-p').value.trim(); d.clienteId = api.cli?.value || null; }
      if (store === 'tags') d.cor = b.querySelector('#s-cor').value;
      await salvarSimples(store, d);
      toast('Salvo.', 'ok');
    } }],
  });
}

// ======================= REGRAS DE CLASSIFICAÇÃO =======================
export async function regras(ctx) {
  const lista = db.all('regras').sort((a, b) => (a.prioridade ?? 100) - (b.prioridade ?? 100));
  const pend = db.all('extrato').filter(l => l.status === 'pendente');
  ctx.el.innerHTML = `${pageHead('Regras de classificação', 'Regras sugerem categoria, cliente, transferência ou descarte para linhas importadas. São avaliadas por prioridade (menor número primeiro) e nunca gravam sem sua confirmação na importação.', can('regra.editar') ? `<button class="btn primary" data-a="nova">${icon('plus', 16)} Nova regra</button>` : '')}
    ${pend.length ? notice('info', `${pend.length} movimentação(ões) pendente(s) no extrato. Ao editar uma regra, veja quantas ela alcançaria.`) : ''}
    <div class="card" style="margin-top:12px"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'prioridade', onRowClick: (r) => can('regra.editar') && formRegra(r),
    columns: [{ key: 'prioridade', label: 'Prior.', num: true }, { key: 'nome', label: 'Regra', render: r => { const d = descreverRegra(r); return `<div class="desc-cell" style="max-width:520px"><div class="d1">${esc(r.nome)}${r.sistema ? ' <span class="badge plain">padrão</span>' : ''}</div><div class="d2">Se ${esc(d.conds)} → ${esc(d.acao)}</div></div>`; } }, { key: 'usos', label: 'Usos', num: true }, { key: 'alcance', label: 'Alcança hoje', num: true, render: r => pend.filter(l => aplicarRegras({ descricao: l.descricao, valor: l.valor, tipoOriginal: l.tipoOriginal, contaId: l.contaId, fonte: l.fonte }, [r])).length || '' }, { key: 'ativa', label: 'Situação', render: r => statusBadge(r.ativa !== false ? 'ativo' : 'encerrado', r.ativa !== false ? 'Ativa' : 'Inativa') }],
    empty: emptyState({ ico: 'filter', title: 'Nenhuma regra' }),
  });
  t.setRows(lista);
  ctx.el.querySelector('[data-a="nova"]')?.addEventListener('click', () => formRegra({ condicoes: [{ campo: 'descricao', op: 'contem', valor: '' }], acao: { tratarComo: 'despesa' }, prioridade: 50 }));
}
export function formRegra(r) {
  let conds = (r.condicoes || []).map(c => ({ ...c }));
  const m = modal({
    title: r.id ? 'Editar regra' : 'Nova regra', size: 'lg',
    body: `<div class="form-grid">
      ${field('Nome', `<input class="input" id="g-n" value="${esc(r.nome || '')}">`, { req: true, cls: 'c8' })}
      ${field('Prioridade', `<input type="number" class="input" id="g-p" value="${r.prioridade ?? 50}">`, { cls: 'c4' })}
      <div class="field"><label>Condições (todas devem ser atendidas)</label><div id="g-c"></div><button type="button" class="btn sm" id="g-add" style="margin-top:6px">${icon('plus', 14)} Condição</button></div>
      ${field('Tratar como', `<select class="select" id="g-t">${options(Object.entries(TRATAR).map(([k, v]) => ({ value: k, label: v })), r.acao?.tratarComo || 'despesa')}</select>`, { cls: 'c4' })}
      <div class="field c8" id="g-alvo"></div>
      <div class="field"><label class="switch"><input type="checkbox" id="g-a" ${r.ativa !== false ? 'checked' : ''}> Ativa</label></div>
      <div class="field" id="g-teste"></div>
    </div>`,
    footer: [
      { label: 'Cancelar', cls: 'ghost' },
      ...(r.id ? [{ label: 'Excluir', cls: 'danger', onClick: async () => { const x = await confirmDialog({ title: 'Excluir regra', message: 'Excluir esta regra?', danger: true, confirmLabel: 'Excluir' }); if (!x.ok) return false; await db.del('regras', r.id, { perm: 'regra.editar', acao: 'Exclusão de regra de classificação' }); toast('Regra excluída.', 'ok'); } }] : []),
      { label: 'Salvar regra', cls: 'primary', onClick: async (api) => { await salvarRegra(montar(api.body)); toast('Regra salva.', 'ok'); } },
    ],
  });
  const b = m.body;
  const montar = (bd) => ({ ...r, nome: bd.querySelector('#g-n').value, prioridade: +bd.querySelector('#g-p').value, ativa: bd.querySelector('#g-a').checked, condicoes: conds.filter(c => c.campo), acao: { tratarComo: bd.querySelector('#g-t').value, categoriaId: bd.querySelector('#g-cat')?.value || null, centroId: bd.querySelector('#g-cen')?.value || null, pessoaId: bd.querySelector('#g-pes')?.dataset.value || null, contaDestinoId: bd.querySelector('#g-dest')?.value || null } });
  const rc = () => {
    b.querySelector('#g-c').innerHTML = conds.map((c, i) => `<div class="rateio-row" style="grid-template-columns:1fr 1fr 1.4fr 34px"><select class="select" data-c="${i}" data-k="campo">${options(Object.entries(CAMPOS).map(([k, v]) => ({ value: k, label: v })), c.campo)}</select><select class="select" data-c="${i}" data-k="op">${options(Object.entries(OPERADORES).filter(([k]) => c.campo === 'valor' ? ['igual', 'maior', 'menor'].includes(k) : c.campo === 'sinal' || c.campo === 'pessoa' || c.campo === 'conta' ? k === 'igual' : !['maior', 'menor'].includes(k)).map(([k, v]) => ({ value: k, label: v })), c.op)}</select>${c.campo === 'sinal' ? `<select class="select" data-c="${i}" data-k="valor">${options([{ value: 'entrada', label: 'Entrada' }, { value: 'saida', label: 'Saída' }], c.valor)}</select>` : c.campo === 'conta' ? `<select class="select" data-c="${i}" data-k="valor">${contasOptions(c.valor, { empty: 'Conta…' })}</select>` : c.campo === 'pessoa' ? `<select class="select" data-c="${i}" data-k="valor">${options(pessoasItems().map(p => ({ value: p.id, label: p.label })), c.valor, { empty: 'Pessoa…' })}</select>` : `<input class="input" data-c="${i}" data-k="valor" value="${esc(c.valor ?? '')}">`}<button type="button" class="btn icon ghost" data-del="${i}">${icon('trash', 15)}</button></div>`).join('');
    b.querySelectorAll('[data-c]').forEach(el => el.addEventListener('change', () => { const c = conds[+el.dataset.c]; c[el.dataset.k] = el.value; if (el.dataset.k === 'campo') { c.op = c.campo === 'valor' || c.campo === 'sinal' || c.campo === 'pessoa' || c.campo === 'conta' ? 'igual' : 'contem'; c.valor = ''; rc(); } teste(); }));
    b.querySelectorAll('[data-c][data-k="valor"]').forEach(el => el.addEventListener('input', () => { conds[+el.dataset.c].valor = el.value; teste(); }));
    b.querySelectorAll('[data-del]').forEach(x => x.onclick = () => { conds.splice(+x.dataset.del, 1); rc(); teste(); });
  };
  const alvo = () => {
    const t = b.querySelector('#g-t').value;
    const w = b.querySelector('#g-alvo');
    w.innerHTML = t === 'transferencia' ? `<label>Conta da outra ponta</label><select class="select" id="g-dest">${contasOptions(r.acao?.contaDestinoId || '', { empty: 'Selecione…' })}</select>`
      : t === 'ignorar' ? '<p class="small muted" style="margin-top:26px">As linhas serão marcadas como ignoradas (justificadas pela regra).</p>'
      : `<div class="form-grid"><div class="field c6"><label>Categoria</label><select class="select" id="g-cat">${categoriasOptions(t === 'receita' ? 'receita' : 'despesa', r.acao?.categoriaId || '', { empty: 'Selecione…' })}</select></div><div class="field c3"><label>Centro</label><select class="select" id="g-cen">${centrosOptions(r.acao?.centroId)}</select></div><div class="field c3"><label>Pessoa</label><div id="g-pes"></div></div></div>`;
    const ph = b.querySelector('#g-pes');
    if (ph) combobox(ph, { items: () => pessoasItems(), value: r.acao?.pessoaId || '' });
  };
  const teste = () => {
    const pend = db.all('extrato').filter(l => l.status === 'pendente');
    const tmp = { ...montar(b), id: '__teste', ativa: true };
    const hits = pend.filter(l => aplicarRegras({ descricao: l.descricao, valor: l.valor, tipoOriginal: l.tipoOriginal, contaId: l.contaId, fonte: l.fonte }, [tmp]));
    b.querySelector('#g-teste').innerHTML = pend.length ? `<div class="notice ${hits.length ? 'ok' : 'info'}">${icon('filter', 16)}<div>Alcança <b>${hits.length}</b> de ${pend.length} linha(s) pendente(s).${hits.length ? ` Ex.: ${hits.slice(0, 3).map(h => `“${esc(h.descricao.slice(0, 50))}”`).join(', ')}` : ''}</div></div>` : '';
  };
  b.querySelector('#g-add').onclick = () => { conds.push({ campo: 'descricao', op: 'contem', valor: '' }); rc(); };
  b.querySelector('#g-t').onchange = () => { alvo(); teste(); };
  rc(); alvo(); teste();
}

// ======================= PATRIMÔNIO =======================
export async function patrimonio(ctx) {
  if (!can('lancamento.ver')) throw new db.PermissionError('Sem acesso.');
  const lista = db.all('patrimonio');
  const hoje = today();
  ctx.el.innerHTML = `${pageHead('Patrimônio', 'Controle financeiro dos bens. A aquisição é registrada como imobilizado (fora das despesas operacionais do DRE). Integração futura com o módulo de patrimônio do Portal FB (inclusive QR Code).', `${exportBar()}${can('patrimonio.editar') ? `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo bem</button>` : ''}`)}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">Bens ativos</div><div class="v">${lista.filter(p => p.situacao !== 'baixado').length}</div></div><div class="sm"><div class="l">Valor de aquisição</div><div class="v">${fmt(sum(lista.filter(p => p.situacao !== 'baixado').map(p => p.valorAquisicao || 0)))}</div></div><div class="sm info"><div class="l">Valor gerencial atual</div><div class="v">${fmt(sum(lista.filter(p => p.situacao !== 'baixado').map(p => valorGerencialBem(p, hoje))))}</div></div></div>
    <div class="card"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'descricao', onRowClick: (p) => can('patrimonio.editar') && formBem(p),
    columns: [{ key: 'identificador', label: 'Patrimônio' }, { key: 'descricao', label: 'Descrição', render: p => `<div class="desc-cell"><div class="d1">${esc(p.descricao)}</div><div class="d2">${esc(p.responsavel || '')}${p.centroId ? ' · ' + esc(nomeCentro(p.centroId)) : ''}</div></div>` }, { key: 'dataAquisicao', label: 'Aquisição', render: p => fmtDate(p.dataAquisicao) }, { key: 'valorAquisicao', label: 'Valor de aquisição', num: true, render: p => fmt(p.valorAquisicao) }, { key: 'vg', label: 'Valor gerencial', num: true, render: p => fmt(valorGerencialBem(p, hoje)), sort: p => valorGerencialBem(p, hoje) }, { key: 'estado', label: 'Estado' }, { key: 'situacao', label: 'Situação', render: p => statusBadge(p.situacao === 'baixado' ? 'encerrado' : 'ativo', p.situacao || 'em uso') }],
    empty: emptyState({ ico: 'box', title: 'Nenhum bem cadastrado' }),
  });
  t.setRows(lista);
  ctx.el.querySelector('[data-a="novo"]')?.addEventListener('click', () => formBem({}));
  bindExport(ctx.el, () => ({ titulo: 'Patrimônio', cols: [{ label: 'Patrimônio', value: p => p.identificador }, { label: 'Descrição', value: p => p.descricao }, { label: 'Aquisição', type: 'date', value: p => p.dataAquisicao }, { label: 'Valor de aquisição', type: 'money', value: p => p.valorAquisicao }, { label: 'Valor gerencial', type: 'money', value: p => valorGerencialBem(p, hoje) }, { label: 'Vida útil (meses)', value: p => p.vidaUtilMeses }, { label: 'Estado', value: p => p.estado }, { label: 'Situação', value: p => p.situacao }], rows: lista }));
}
function formBem(p) {
  const novo = !p.id;
  modal({
    title: novo ? 'Novo bem' : 'Bem patrimonial', size: 'lg',
    body: `<div class="form-grid">
      ${field('Descrição', `<input class="input" id="b-d" value="${esc(p.descricao || '')}" placeholder="Ex.: Notebook Dell 14&quot;">`, { req: true, cls: 'c8' })}
      ${field('Identificador patrimonial', `<input class="input" id="b-i" value="${esc(p.identificador || '')}" placeholder="PAT-0001">`, { cls: 'c4' })}
      ${field('Data de aquisição', `<input type="date" class="input" id="b-da" value="${p.dataAquisicao || today()}">`, { req: true, cls: 'c4' })}
      ${field('Valor de aquisição', moneyInput('b-v', p.valorAquisicao ?? null), { req: true, cls: 'c4' })}
      ${field('Documento (NF)', `<input class="input" id="b-doc" value="${esc(p.documento || '')}">`, { cls: 'c4' })}
      ${field('Vida útil (meses)', `<input type="number" class="input" id="b-vu" value="${p.vidaUtilMeses || ''}" placeholder="ex.: 36">`, { cls: 'c3', hint: 'Para depreciação linear gerencial' })}
      ${field('Valor residual', moneyInput('b-vr', p.valorResidual ?? null), { cls: 'c3' })}
      ${field('Centro', `<select class="select" id="b-c">${centrosOptions(p.centroId)}</select>`, { cls: 'c3' })}
      ${field('Responsável', `<input class="input" id="b-r" value="${esc(p.responsavel || '')}">`, { cls: 'c3' })}
      ${field('Estado', `<select class="select" id="b-e">${options(['novo', 'bom', 'regular', 'ruim'].map(x => ({ value: x, label: x })), p.estado || 'novo')}</select>`, { cls: 'c4' })}
      ${field('Situação', `<select class="select" id="b-s">${options(['em uso', 'em estoque', 'em manutenção', 'baixado'].map(x => ({ value: x, label: x })), p.situacao || 'em uso')}</select>`, { cls: 'c4' })}
      ${novo && can('lancamento.criar') ? `<div class="field c4"><label class="switch" style="margin-top:26px"><input type="checkbox" id="b-lanc"> Registrar a compra (imobilizado)</label></div><div class="field c6 hidden" id="w-bl"><label>Paga pela conta</label><select class="select" id="b-conta">${contasOptions('', { empty: 'Selecione…' })}</select></div>` : ''}
    </div>`,
    onMount: (api) => { bindMoney(api.body); const cb = api.body.querySelector('#b-lanc'); if (cb) cb.onchange = () => api.body.querySelector('#w-bl').classList.toggle('hidden', !cb.checked); },
    footer: [{ label: 'Cancelar', cls: 'ghost' }, { label: 'Salvar', cls: 'primary', onClick: async (api) => {
      const b = api.body;
      const d = { ...p, descricao: b.querySelector('#b-d').value.trim(), identificador: b.querySelector('#b-i').value.trim(), dataAquisicao: b.querySelector('#b-da').value, valorAquisicao: readMoney(b.querySelector('#b-v')), documento: b.querySelector('#b-doc').value.trim(), vidaUtilMeses: +b.querySelector('#b-vu').value || null, valorResidual: readMoney(b.querySelector('#b-vr')) || 0, centroId: b.querySelector('#b-c').value || null, responsavel: b.querySelector('#b-r').value.trim(), estado: b.querySelector('#b-e').value, situacao: b.querySelector('#b-s').value };
      if (!d.descricao || !isValidISO(d.dataAquisicao) || !(d.valorAquisicao > 0)) { toast('Preencha descrição, data e valor.', 'warn'); return false; }
      const salvo = await salvarSimples('patrimonio', { ...d, nome: d.descricao }, 'patrimonio.editar');
      if (b.querySelector('#b-lanc')?.checked) {
        const conta = b.querySelector('#b-conta').value;
        if (!conta) { toast('Bem salvo. Escolha a conta para registrar a compra.', 'warn'); return false; }
        const cat = catByCodigo('desp.equipamentos.imob');
        const t = await L.salvarTitulo({ natureza: 'pagar', subtipo: 'patrimonial', descricao: `Aquisição de bem — ${d.descricao}`, valor: d.valorAquisicao, vencimento: d.dataAquisicao, categoriaId: cat?.id, centroId: d.centroId, documento: d.documento, contaPrevistaId: conta, baixa: { data: d.dataAquisicao, contaId: conta } });
        await db.put('patrimonio', { ...salvo, tituloId: t.id }, { perm: 'patrimonio.editar', acao: 'Vínculo do bem ao lançamento de aquisição' });
      }
      toast('Bem salvo.', 'ok');
    } }],
  });
}
export { nowISO, nomeConta };
