// Administração: usuários, aprovações, documentos, auditoria, fechamento, configurações,
// backup e Assistente Financeiro FB.

import * as db from '../lib/db.js';
import { esc, norm, download, fmtBytes, readFileAsArrayBuffer } from '../lib/util.js';
import { icon } from '../lib/icons.js';
import { fmt, sum, fmtPct, pct, toCents } from '../lib/money.js';
import { today, fmtDate, fmtDateTime, ym, ymLabel, ymStart, ymEnd, ymAdd, monthsBetween, nowISO, periodLabel, presetPeriod, monthName } from '../lib/dates.js';
import { toast, toastErr, modal, confirmDialog, field, options, DataTable, statusBadge, emptyState, notice, dependencyNotice, moneyInput, bindMoney, readMoney, infoTip } from '../lib/ui.js';
import { can, usuarioAtual, PERFIS, PERMISSOES, criarUsuario, alterarSenha, recarregarUsuario, modoPortal } from '../domain/auth.js';
import * as portal from '../portal.js';
import * as L from '../domain/ledger.js';
import * as R from '../domain/reports.js';
import { GRUPOS, CONFIG_PADRAO } from '../domain/seed.js';
import { checklistFechamento, fecharMes, reabrirMes, idFechamento } from '../domain/gestao.js';
import { existeDemo, gerarDemo, excluirDemo } from '../domain/demo.js';
import { exportXLSX } from '../lib/export.js';
import { app, pageHead, money, exportBar, bindExport, nomePessoa, profissionaisOptions } from './common.js';
import { verAnexo } from './lancamentos.js';

// ======================= USUÁRIOS =======================
const souDono = () => modoPortal() && String(usuarioAtual()?.email || '').toLowerCase() === portal.EMAIL_DONO;

/** No Portal: quem pode abrir o Financeiro e com qual perfil (financeiroAcesso/{uid}; só o dono altera). */
async function acessosPortal(ctx) {
  if (!souDono()) throw new db.PermissionError('Somente o Dr. Jonathan libera o acesso ao Financeiro.');
  const perms = Object.keys(PERMISSOES);
  ctx.el.innerHTML = `${pageHead('Quem pode abrir o Financeiro', 'O login é o do Portal. Aqui você escolhe quais pessoas da equipe abrem o Financeiro e com qual perfil. O servidor confere de novo a cada leitura e gravação.')}
    <div class="card"><div class="card-body" id="ac-corpo"><div class="skeleton" style="height:120px"></div></div></div>
    <h3 style="margin:22px 0 10px">O que cada perfil pode fazer</h3>
    <div class="card"><div class="table-wrap"><table class="t compact"><thead><tr><th>Permissão</th>${portal.PERFIS_PORTAL.map(p => `<th style="text-align:center">${esc(PERFIS[p].label)}</th>`).join('')}</tr></thead><tbody>${perms.map(k => `<tr><td><code class="small">${esc(k)}</code></td>${portal.PERFIS_PORTAL.map(p => `<td style="text-align:center">${PERMISSOES[k].includes(p) ? `<span class="pos">${icon('check', 14)}</span>` : '<span class="subtle">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  const corpo = ctx.el.querySelector('#ac-corpo');
  let equipe, acessos;
  try { [equipe, acessos] = await Promise.all([portal.listarEquipe(), portal.listarAcessos()]); }
  catch (e) { corpo.innerHTML = `<p class="neg">Não foi possível ler a equipe: ${esc(e.message || e)}</p>`; return; }
  const porUid = new Map(acessos.map(a => [a.uid, a]));
  const perfilOpts = (sel) => `<option value="">Sem acesso</option>` + portal.PERFIS_PORTAL.map(p => `<option value="${p}" ${p === sel ? 'selected' : ''}>${esc(PERFIS[p].label)}</option>`).join('');
  corpo.innerHTML = `<div class="table-wrap"><table class="t"><thead><tr><th>Pessoa</th><th style="width:280px">Perfil no Financeiro</th></tr></thead><tbody>
    ${equipe.map(p => {
      const dono = p.email === portal.EMAIL_DONO;
      const a = porUid.get(p.uid);
      const atual = dono ? 'socio' : (a && a.ativo ? a.perfil : '');
      return `<tr><td>${esc(p.nome)}${dono ? ' <span class="badge brand plain">dono</span>' : ''}<div class="small muted">${esc(p.email)}</div></td>
        <td>${dono ? esc(PERFIS.socio.label) + ' <span class="small muted">(sempre)</span>' : `<select class="select" data-uid="${esc(p.uid)}">${perfilOpts(atual)}</select>`}</td></tr>`;
    }).join('')}</tbody></table></div>
    <p class="small muted" style="margin-top:10px">Ao trocar o perfil, a mudança é gravada na hora. A pessoa vê a diferença ao recarregar o Financeiro.</p>`;
  corpo.querySelectorAll('select[data-uid]').forEach(sel => sel.onchange = async () => {
    const p = equipe.find(x => x.uid === sel.dataset.uid);
    sel.disabled = true;
    try {
      if (!sel.value) { await portal.removerAcesso(p.uid); toast(`${p.nome}: sem acesso ao Financeiro.`, 'ok'); }
      else { await portal.salvarAcesso(p.uid, { nome: p.nome, email: p.email, perfil: sel.value, ativo: true }); toast(`${p.nome}: ${PERFIS[sel.value].label}.`, 'ok'); }
    } catch (e) { toastErr(e); }
    finally { sel.disabled = false; }
  });
}

export async function usuarios(ctx) {
  if (modoPortal()) return acessosPortal(ctx);
  if (!can('usuario.gerenciar')) throw new db.PermissionError('Somente sócios administradores gerenciam usuários.');
  const lista = db.all('usuarios');
  const perms = Object.keys(PERMISSOES);
  ctx.el.innerHTML = `${pageHead('Usuários e permissões', 'Autenticação individual. As permissões são verificadas na camada de dados a cada gravação — ocultar botões é só conveniência.', `<button class="btn primary" data-a="novo">${icon('plus', 16)} Novo usuário</button>`)}
    ${notice('dep', '<b>Versão de teste:</b> usuários e senhas ficam neste navegador (senha com hash PBKDF2-SHA256, bloqueio após 5 tentativas, sessão expira por inatividade). Na integração com o Portal FB, o login passa a ser o do Portal (Firebase Auth, com MFA para perfis privilegiados) e as permissões são reforçadas pelas regras do banco no servidor.')}
    <div class="card" style="margin-top:12px"><div id="tb"></div></div>
    <h3 style="margin:22px 0 10px">Matriz de permissões por perfil</h3>
    <div class="card"><div class="table-wrap"><table class="t compact"><thead><tr><th>Permissão</th>${Object.values(PERFIS).map(p => `<th style="text-align:center">${esc(p.label)}</th>`).join('')}</tr></thead><tbody>${perms.map(k => `<tr><td><code class="small">${esc(k)}</code></td>${Object.keys(PERFIS).map(p => `<td style="text-align:center">${PERMISSOES[k].includes(p) ? `<span class="pos">${icon('check', 14)}</span>` : '<span class="subtle">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), {
    pageSize: 50, sortKey: 'nome', onRowClick: (u) => formUsuario(u),
    columns: [{ key: 'nome', label: 'Nome', render: u => `${esc(u.nome)}${u.id === usuarioAtual().id ? ' <span class="badge brand plain">você</span>' : ''}<div class="small muted">${esc(u.email)}</div>` }, { key: 'perfil', label: 'Perfil', render: u => esc(PERFIS[u.perfil]?.label || u.perfil) }, { key: 'empresas', label: 'Pessoas jurídicas', render: u => !u.empresas || u.empresas.includes('*') ? 'Todas' : esc(u.empresas.map(id => db.get('empresas', id)?.nome || '?').join(', ')) }, { key: 'ultimoAcesso', label: 'Último acesso', render: u => fmtDateTime(u.ultimoAcesso) }, { key: 'ativo', label: 'Situação', render: u => statusBadge(u.ativo ? 'ativo' : 'encerrado', u.ativo ? 'Ativo' : 'Desativado') }],
  });
  t.setRows(lista);
  ctx.el.querySelector('[data-a="novo"]').onclick = () => formUsuario(null);
}
function formUsuario(u) {
  const novo = !u;
  const emps = db.all('empresas');
  modal({
    title: novo ? 'Novo usuário' : u.nome, size: 'lg',
    body: `<div class="form-grid">
      ${field('Nome', `<input class="input" id="u-n" value="${esc(u?.nome || '')}" ${novo ? '' : ''}>`, { req: true, cls: 'c6' })}
      ${field('E-mail', `<input class="input" id="u-e" type="email" value="${esc(u?.email || '')}" ${novo ? '' : 'disabled'}>`, { req: true, cls: 'c6' })}
      ${field('Perfil', `<select class="select" id="u-p">${options(Object.entries(PERFIS).map(([k, v]) => ({ value: k, label: v.label })), u?.perfil || 'administrativo')}</select>`, { req: true, cls: 'c6' })}
      <div class="field c6"><div class="hint" id="u-pd" style="margin-top:24px"></div></div>
      <div class="field"><label>Pessoas jurídicas</label><div class="row"><label class="switch"><input type="checkbox" id="u-all" ${!u || !u.empresas || u.empresas.includes('*') ? 'checked' : ''}> Todas</label>${emps.map(e => `<label class="switch"><input type="checkbox" data-emp="${e.id}" ${u?.empresas?.includes(e.id) ? 'checked' : ''}> ${esc(e.nome)}</label>`).join('')}</div></div>
      ${field('Vínculo com profissional (para “Meus repasses”)', `<select class="select" id="u-pes">${profissionaisOptions(u?.pessoaId || '', { empty: 'Nenhum' })}</select>`, { cls: 'c6' })}
      ${novo ? field('Senha inicial', '<input class="input" id="u-s" type="password" autocomplete="new-password">', { req: true, cls: 'c6', hint: 'Mínimo de 8 caracteres, com letras e números. Oriente o usuário a trocá-la no primeiro acesso.' }) : `<div class="field c6"><label class="switch" style="margin-top:26px"><input type="checkbox" id="u-a" ${u.ativo ? 'checked' : ''} ${u.id === usuarioAtual().id ? 'disabled' : ''}> Ativo</label></div>`}
    </div>`,
    onMount: (api) => { const d = () => { api.body.querySelector('#u-pd').textContent = PERFIS[api.body.querySelector('#u-p').value].desc; }; api.body.querySelector('#u-p').onchange = d; d(); },
    footer: [
      { label: 'Cancelar', cls: 'ghost' },
      ...(novo ? [] : [{ label: 'Redefinir senha', onClick: async (api) => { const nova = prompt('Nova senha (mín. 8 caracteres, letras e números):'); if (!nova) return false; await alterarSenha(u.id, nova); toast('Senha redefinida.', 'ok'); return false; } }]),
      { label: 'Salvar', cls: 'primary', onClick: async (api) => {
        const b = api.body;
        const empresas = b.querySelector('#u-all').checked ? ['*'] : [...b.querySelectorAll('[data-emp]:checked')].map(x => x.dataset.emp);
        if (!empresas.length) { toast('Selecione ao menos uma pessoa jurídica.', 'warn'); return false; }
        if (novo) await criarUsuario({ nome: b.querySelector('#u-n').value, email: b.querySelector('#u-e').value, senha: b.querySelector('#u-s').value, perfil: b.querySelector('#u-p').value, empresas, pessoaId: b.querySelector('#u-pes').value || null });
        else {
          const perfil = b.querySelector('#u-p').value;
          if (u.id === usuarioAtual().id && perfil !== 'socio') { toast('Você não pode remover o próprio perfil de sócio administrador.', 'warn'); return false; }
          await db.put('usuarios', { ...u, nome: b.querySelector('#u-n').value.trim(), perfil, empresas, pessoaId: b.querySelector('#u-pes').value || null, ativo: b.querySelector('#u-a').disabled ? true : b.querySelector('#u-a').checked }, { perm: 'usuario.gerenciar', acao: 'Alteração de usuário/permissões' });
          recarregarUsuario();
        }
        toast('Usuário salvo.', 'ok');
      } },
    ],
  });
}

// ======================= APROVAÇÕES =======================
export async function aprovacoes(ctx) {
  if (!can('lancamento.aprovar') && !can('auditoria.ver')) throw new db.PermissionError('Sem acesso às aprovações.');
  const cfg = db.getConfig('geral', {});
  const lista = db.all('aprovacoes').sort((a, b) => b.solicitadoEm.localeCompare(a.solicitadoEm));
  const pend = lista.filter(a => a.status === 'pendente');
  ctx.el.innerHTML = `${pageHead('Aprovações', 'Despesas acima do limite configurado aguardam aprovação antes de poderem ser pagas.', can('config.editar') ? `<a class="btn" href="#/configuracoes">${icon('settings', 16)} Regras de aprovação</a>` : '')}
    ${cfg.aprovacoesAtivas ? notice('info', `Regra ativa: despesas a partir de <b>${fmt(cfg.limiteAprovacaoDespesa)}</b> lançadas por quem não aprova exigem aprovação${cfg.aprovacaoDupla ? ' de outra pessoa (dupla verificação)' : ''}. Alterações de saldo inicial, estornos, reaberturas de período e exclusões exigem perfil e justificativa específicos.`) : notice('warn', 'A exigência de aprovação de despesas está desativada (Configurações).')}
    <h3 style="margin:16px 0 8px">Pendentes (${pend.length})</h3>
    <div class="card">${pend.length ? pend.map(a => `<div class="alert-item warn" style="padding:12px 16px"><span class="a-ico">${icon('shield', 16)}</span><div style="flex:1"><div style="font-weight:650">${esc(a.descricao)}</div><div class="small muted">${fmt(a.valor)} · solicitado por ${esc(a.solicitadoPorNome || '')} em ${fmtDateTime(a.solicitadoEm)} · ${a.entidadeIds.length} lançamento(s)</div></div>${can('lancamento.aprovar') ? `<button class="btn sm" data-ver="${a.entidadeIds[0]}">Ver</button><button class="btn sm danger" data-rej="${a.id}">Rejeitar</button><button class="btn sm success" data-apr="${a.id}">Aprovar</button>` : ''}</div>`).join('') : '<p class="muted" style="padding:16px">Nenhuma aprovação pendente.</p>'}</div>
    <h3 style="margin:22px 0 8px">Histórico</h3><div class="card"><div id="tb"></div></div>`;
  const t = new DataTable(ctx.el.querySelector('#tb'), { pageSize: 25, sortKey: 'solicitadoEm', sortDir: -1, columns: [{ key: 'solicitadoEm', label: 'Solicitado', render: a => fmtDateTime(a.solicitadoEm) }, { key: 'descricao', label: 'Descrição' }, { key: 'valor', label: 'Valor', num: true, render: a => fmt(a.valor) }, { key: 'status', label: 'Decisão', render: a => statusBadge(a.status) }, { key: 'decididoPorNome', label: 'Por', render: a => esc(a.decididoPorNome || '') }, { key: 'motivo', label: 'Motivo' }], empty: emptyState({ title: 'Sem histórico' }) });
  t.setRows(lista.filter(a => a.status !== 'pendente'));
  ctx.el.querySelectorAll('[data-apr]').forEach(b => b.onclick = async () => { try { await L.decidirAprovacao(b.dataset.apr, true); toast('Aprovado.', 'ok'); } catch (e) { toastErr(e); } });
  ctx.el.querySelectorAll('[data-rej]').forEach(b => b.onclick = async () => { const r = await confirmDialog({ title: 'Rejeitar', message: 'O lançamento ficará como rejeitado.', justificativa: true, danger: true, confirmLabel: 'Rejeitar' }); if (r.ok) { try { await L.decidirAprovacao(b.dataset.rej, false, r.justificativa); toast('Rejeitado.', 'ok'); } catch (e) { toastErr(e); } } });
  ctx.el.querySelectorAll('[data-ver]').forEach(b => b.onclick = async () => { const { abrirDetalhe } = await import('./lancamentos.js'); abrirDetalhe(b.dataset.ver); });
}

// ======================= DOCUMENTOS =======================
export async function documentos(ctx) {
  if (!can('documento.ver')) throw new db.PermissionError('Sem acesso a documentos.');
  const lista = (await db.lazyByIndex('anexos', 'empresaId', db.getContext().empresaId)).sort((a, b) => b.criadoEm.localeCompare(a.criadoEm));
  const imps = db.all('importacoes');
  ctx.el.innerHTML = `${pageHead('Documentos', 'Comprovantes, notas, contratos e boletos anexados aos lançamentos, e os arquivos originais das importações. Armazenados localmente, sem links públicos.')}
    <div class="filters"><input class="input search" id="fq" placeholder="Nome do arquivo ou lançamento…"></div>
    <div class="tabs"><button class="on" data-t="anx">Anexos (${lista.length})</button><button data-t="imp">Arquivos de importação (${imps.length})</button></div>
    <div class="card"><div id="tb"></div></div>`;
  const host = ctx.el.querySelector('#tb');
  let aba = 'anx', q = '';
  const desc = (a) => { const e = db.get(a.entidade, a.entidadeId); return e?.descricao || e?.nome || ''; };
  const render = () => {
    if (aba === 'anx') {
      const rows = lista.filter(a => !q || norm(`${a.nome} ${desc(a)}`).includes(norm(q)));
      const t = new DataTable(host, { pageSize: 50, sortKey: 'criadoEm', sortDir: -1, onRowClick: (a) => verAnexo(a), columns: [{ key: 'nome', label: 'Arquivo', render: a => `<div class="desc-cell"><div class="d1">${esc(a.nome)}</div><div class="d2">${esc(desc(a))}</div></div>` }, { key: 'tamanho', label: 'Tamanho', num: true, render: a => fmtBytes(a.tamanho) }, { key: 'usuarioNome', label: 'Enviado por' }, { key: 'criadoEm', label: 'Data', render: a => fmtDateTime(a.criadoEm) }, { key: 'acao', label: '', nosort: true, cls: 'actions', render: a => `<button class="btn sm ghost" data-ent="${a.entidadeId}" title="Abrir lançamento">${icon('link', 14)}</button>` }], empty: emptyState({ ico: 'clip', title: 'Nenhum documento anexado', text: 'Anexe comprovantes no detalhe de cada lançamento.' }) });
      t.setRows(rows);
      host.querySelectorAll('[data-ent]').forEach(b => b.onclick = async (e) => { e.stopPropagation(); const { abrirDetalhe } = await import('./lancamentos.js'); abrirDetalhe(b.dataset.ent); });
    } else {
      const rows = imps.filter(i => !q || norm(i.arquivoNome).includes(norm(q)));
      const t = new DataTable(host, { pageSize: 50, sortKey: 'criadoEm', sortDir: -1, onRowClick: async (i) => { const a = await db.lazyGet('arquivos', i.arquivoId); if (a) download(a.nome, a.blob); }, columns: [{ key: 'arquivoNome', label: 'Arquivo', render: i => `<div class="desc-cell"><div class="d1">${esc(i.arquivoNome)}</div><div class="d2">${esc(i.tipoLabel)} · hash ${esc((i.arquivoHash || '').slice(0, 12))}…</div></div>` }, { key: 'arquivoTamanho', label: 'Tamanho', num: true, render: i => fmtBytes(i.arquivoTamanho || 0) }, { key: 'usuarioNome', label: 'Importado por' }, { key: 'criadoEm', label: 'Data', render: i => fmtDateTime(i.criadoEm) }, { key: 'status', label: 'Situação', render: i => statusBadge(i.status) }], empty: emptyState({ title: 'Nenhuma importação' }) });
      t.setRows(rows);
    }
  };
  ctx.el.querySelector('#fq').oninput = (e) => { q = e.target.value; render(); };
  ctx.el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { aba = b.dataset.t; ctx.el.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); render(); });
  render();
}

// ======================= AUDITORIA =======================
export async function auditoria(ctx) {
  if (!can('auditoria.ver')) throw new db.PermissionError('Somente sócios e auditores acessam a auditoria.');
  const f = { q: '', ent: '', acao: '', user: '' };
  const { inicio, fim } = app.periodo;
  ctx.el.innerHTML = `${pageHead('Auditoria', 'Trilha de auditoria imutável: cada alteração guarda usuário, data/hora, registro, valores antes e depois, origem e justificativa — encadeada por hash SHA-256 (qualquer alteração silenciosa quebra a cadeia).', `${exportBar()}<button class="btn" data-a="verificar">${icon('shield', 16)} Verificar integridade</button>`)}
    <div id="verif"></div>
    <div class="filters"><input class="input search" id="fq" placeholder="Descrição, justificativa, id…"><select class="select" id="fe">${options([{ value: '', label: 'Todas as entidades' }, ...['titulos', 'movimentos', 'contas', 'categorias', 'pessoas', 'contratos', 'extrato', 'cobrancas', 'conciliacoes', 'importacoes', 'fechamentos', 'usuarios', 'regras', 'metas', 'repasses', 'aprovacoes', 'empresas'].map(x => ({ value: x, label: x }))], '')}</select><select class="select" id="fa">${options([{ value: '', label: 'Todas as ações' }, { value: 'criar', label: 'Criação' }, { value: 'alterar', label: 'Alteração' }, { value: 'excluir', label: 'Exclusão' }], '')}</select><select class="select" id="fu">${options([{ value: '', label: 'Todos os usuários' }, ...db.all('usuarios').map(u => ({ value: u.id, label: u.nome }))], '')}</select><span class="small muted">${esc(periodLabel(inicio, fim))}</span></div>
    <div class="card"><div id="tb"></div></div>`;
  let eventos = await db.auditList({ limite: 50000, filtro: e => e.ts.slice(0, 10) >= inicio && e.ts.slice(0, 10) <= fim });
  const t = new DataTable(ctx.el.querySelector('#tb'), { pageSize: 50, sortKey: 'seq', sortDir: -1, compact: true, onRowClick: (e) => detalheAuditoria(e),
    columns: [{ key: 'seq', label: '#', num: true }, { key: 'ts', label: 'Data/hora', render: e => fmtDateTime(e.ts) }, { key: 'usuarioNome', label: 'Usuário' }, { key: 'acao', label: 'Ação', render: e => statusBadge(e.acao === 'excluir' ? 'estornado' : e.acao === 'criar' ? 'ativo' : 'aberto', e.acao) }, { key: 'entidade', label: 'Entidade' }, { key: 'descricao', label: 'Operação', render: e => `${esc(e.descricao || '')}${e.justificativa ? `<div class="small muted">“${esc(e.justificativa)}”</div>` : ''}` }, { key: 'origem', label: 'Origem', render: e => esc((e.origem || '').split(':')[0]) }],
    empty: emptyState({ ico: 'shield', title: 'Nenhum evento no período' }) });
  const filtrar = () => {
    const n = norm(f.q);
    const rows = eventos.filter(e => (!f.ent || e.entidade === f.ent) && (!f.acao || e.acao === f.acao) && (!f.user || e.usuarioId === f.user) && (!n || norm(`${e.descricao} ${e.justificativa} ${e.entidadeId} ${e.usuarioNome}`).includes(n)));
    t.setRows(rows); ctx.rows = rows;
  };
  ctx.el.querySelector('#fq').oninput = (e) => { f.q = e.target.value; filtrar(); };
  ctx.el.querySelector('#fe').onchange = (e) => { f.ent = e.target.value; filtrar(); };
  ctx.el.querySelector('#fa').onchange = (e) => { f.acao = e.target.value; filtrar(); };
  ctx.el.querySelector('#fu').onchange = (e) => { f.user = e.target.value; filtrar(); };
  ctx.el.querySelector('[data-a="verificar"]').onclick = async () => {
    const r = await db.auditVerify();
    ctx.el.querySelector('#verif').innerHTML = r.ok ? notice('ok', `Cadeia íntegra: ${r.total.toLocaleString('pt-BR')} registros verificados, sem quebras.`) : notice('err', `Cadeia QUEBRADA em ${esc(String(r.quebraEm))}${r.motivo ? ` — ${esc(r.motivo)}` : ''}. Indica alteração ou remoção fora do sistema. Preserve um backup e investigue.`);
  };
  bindExport(ctx.el, () => ({ titulo: 'Trilha de auditoria', cols: [{ label: 'Seq.', value: e => e.seq }, { label: 'Data/hora', value: e => fmtDateTime(e.ts) }, { label: 'Usuário', value: e => e.usuarioNome }, { label: 'Ação', value: e => e.acao }, { label: 'Entidade', value: e => e.entidade }, { label: 'Registro', value: e => e.entidadeId }, { label: 'Operação', value: e => e.descricao }, { label: 'Justificativa', value: e => e.justificativa }, { label: 'Origem', value: e => e.origem }, { label: 'Hash', value: e => e.hash }], rows: ctx.rows || [] }));
  filtrar();
}
function detalheAuditoria(e) {
  const chaves = [...new Set([...Object.keys(e.antes || {}), ...Object.keys(e.depois || {})])].filter(k => JSON.stringify(e.antes?.[k]) !== JSON.stringify(e.depois?.[k]));
  const v = (x) => x === undefined ? '' : esc(typeof x === 'object' ? JSON.stringify(x) : String(x)).slice(0, 400);
  modal({ title: `Evento #${e.seq}`, size: 'lg', footer: false, body: `<dl class="dl"><dt>Data/hora</dt><dd>${fmtDateTime(e.ts)}</dd><dt>Usuário</dt><dd>${esc(e.usuarioNome)}</dd><dt>Ação</dt><dd>${esc(e.acao)} · ${esc(e.entidade)} · <code>${esc(e.entidadeId)}</code></dd><dt>Operação</dt><dd>${esc(e.descricao || '')}</dd><dt>Origem</dt><dd>${esc(e.origem || '')}</dd>${e.justificativa ? `<dt>Justificativa</dt><dd>${esc(e.justificativa)}</dd>` : ''}<dt>Hash</dt><dd><code class="small">${esc(e.hash)}</code></dd><dt>Hash anterior</dt><dd><code class="small">${esc(e.prevHash)}</code></dd></dl>
    <h4 style="margin:14px 0 6px">Campos alterados</h4>${chaves.length ? `<div class="table-wrap"><table class="t compact"><thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead><tbody>${chaves.map(k => `<tr><td><code>${esc(k)}</code></td><td class="small">${v(e.antes?.[k])}</td><td class="small">${v(e.depois?.[k])}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">Sem diferenças de campos (criação/exclusão).</p>'}` });
}

// ======================= FECHAMENTO MENSAL =======================
export async function fechamento(ctx) {
  if (!can('fechamento.fechar') && !can('auditoria.ver')) throw new db.PermissionError('Sem acesso ao fechamento.');
  const mes = ctx.params.mes || ym(app.periodo.inicio);
  const itens = checklistFechamento(mes);
  const f = db.get('fechamentos', idFechamento(mes));
  const fechado = f?.status === 'fechado';
  const falhas = itens.filter(i => i.status === 'fail').length, avisos = itens.filter(i => i.status === 'warn').length;
  const k = R.kpis({ inicio: ymStart(mes), fim: ymEnd(mes) });
  const historico = db.all('fechamentos').sort((a, b) => b.mes.localeCompare(a.mes));
  ctx.el.innerHTML = `${pageHead(`Fechamento mensal — ${ymLabel(mes)}`, 'Procedimento guiado: confira as pendências, gere o resumo e encerre o período. Períodos fechados ficam protegidos contra alterações; correções exigem reabertura justificada.', `<a class="btn" href="#/fechamento?mes=${ymAdd(mes, -1)}">${icon('chevL', 15)} ${ymLabel(ymAdd(mes, -1), true)}</a><a class="btn" href="#/fechamento?mes=${ymAdd(mes, 1)}">${ymLabel(ymAdd(mes, 1), true)} ${icon('chevR', 15)}</a>`)}
    <div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Verificações</h3><div class="tools">${fechado ? statusBadge('fechado', 'Período fechado') : falhas ? statusBadge('vencido', `${falhas} pendência(s)`) : avisos ? statusBadge('pendente', `${avisos} aviso(s)`) : statusBadge('conciliado', 'Pronto para fechar')}</div></div><div class="card-body">
        ${itens.map((i, n) => `<div class="alert-item ${i.status === 'ok' ? 'info' : i.status === 'warn' ? 'warn' : 'crit'}"><span class="a-ico">${icon(i.status === 'ok' ? 'check' : 'alert', 15)}</span><div style="flex:1"><div style="font-weight:600">${n + 1}. ${esc(i.label)}</div><div class="small muted">${esc(i.detalhe)}</div></div>${i.status !== 'ok' && i.rota ? `<a class="btn sm" href="${esc(i.rota)}">Resolver</a>` : ''}</div>`).join('')}
      </div></div>
      <div class="stack">
        <div class="card"><div class="card-head"><h3>Resumo do período</h3></div><div class="card-body"><dl class="dl"><dt>Receitas</dt><dd class="pos">${fmt(k.receitas.valor)}</dd><dt>Despesas</dt><dd class="neg">${fmt(k.despesas.valor)}</dd><dt>Resultado</dt><dd><b>${fmt(k.resultado.valor)}</b></dd><dt>Saldo disponível no fim</dt><dd>${fmt(k.saldo.valor)}</dd><dt>A receber em aberto</dt><dd>${fmt(k.aReceber.valor)}</dd><dt>A pagar em aberto</dt><dd>${fmt(k.aPagar.valor)}</dd></dl>
          ${fechado ? `<div class="notice ok" style="margin-top:12px">${icon('lock', 16)}<div>Fechado por ${esc(f.fechadoPor)} em ${fmtDateTime(f.fechadoEm)}.${f.obs ? `<br>“${esc(f.obs)}”` : ''}</div></div>` : ''}
          <div class="row" style="margin-top:14px">${!fechado && can('fechamento.fechar') ? `<button class="btn primary" data-a="fechar">${icon('lock', 16)} Encerrar ${ymLabel(mes, true)}</button>` : ''}${fechado && can('fechamento.reabrir') ? `<button class="btn" data-a="reabrir">${icon('unlock', 16)} Reabrir período</button>` : ''}<a class="btn ghost" href="#/dre">${icon('chart', 16)} DRE do mês</a></div>
        </div></div>
        <div class="card"><div class="card-head"><h3>Histórico de fechamentos</h3></div><div class="card-body">${historico.length ? historico.map(h => `<div class="alert-item info"><span class="a-ico">${icon(h.status === 'fechado' ? 'lock' : 'unlock', 14)}</span><div style="flex:1"><a href="#/fechamento?mes=${h.mes}"><b>${ymLabel(h.mes)}</b></a> — ${statusBadge(h.status)}<div class="small muted">${(h.historico || []).slice(-3).map(x => `${x.acao} por ${esc(x.por)} em ${fmtDateTime(x.em)}${x.justificativa ? ` (“${esc(x.justificativa)}”)` : ''}`).join(' · ')}</div></div></div>`).join('') : '<p class="small muted">Nenhum período fechado ainda.</p>'}</div></div>
      </div>
    </div>`;
  ctx.el.querySelector('[data-a="fechar"]')?.addEventListener('click', async () => {
    const r = await confirmDialog({ title: `Encerrar ${ymLabel(mes)}`, message: falhas ? `<p class="neg"><b>Há ${falhas} verificação(ões) com pendência.</b> Fechar assim mesmo exige justificativa.</p>` : 'Após o fechamento, lançamentos, movimentos e conciliações do mês ficam protegidos.', justificativa: falhas > 0, confirmLabel: 'Encerrar período' });
    if (!r.ok) return;
    try { await fecharMes(mes, r.justificativa || ''); toast('Período fechado.', 'ok'); } catch (e) { toastErr(e); }
  });
  ctx.el.querySelector('[data-a="reabrir"]')?.addEventListener('click', async () => {
    const r = await confirmDialog({ title: `Reabrir ${ymLabel(mes)}`, message: 'Descreva a correção necessária. A reabertura fica registrada na auditoria e no histórico do período.', justificativa: true, danger: true, confirmLabel: 'Reabrir' });
    if (!r.ok) return;
    try { await reabrirMes(mes, r.justificativa); toast('Período reaberto.', 'ok'); } catch (e) { toastErr(e); }
  });
}

// ======================= CONFIGURAÇÕES =======================
export async function configuracoes(ctx) {
  const c = { ...CONFIG_PADRAO, ...db.getConfig('geral', {}) };
  const ed = can('config.editar');
  const dis = ed ? '' : 'disabled';
  ctx.el.innerHTML = `${pageHead('Configurações', 'Políticas gerenciais e operacionais do Financeiro FB. Alterações ficam registradas.')}
    <div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Política gerencial</h3></div><div class="card-body"><div class="form-grid">
        ${field('Regime padrão dos relatórios', `<select class="select" id="k-regime" ${dis}>${options([{ value: 'caixa', label: 'Caixa (data do pagamento)' }, { value: 'competencia', label: 'Competência (data de competência)' }], c.regime)}</select>`, { cls: 'c6' })}
        ${field('Rateio de custos indiretos', `<select class="select" id="k-rat" ${dis}>${options([{ value: 'receita', label: 'Proporcional à receita' }, { value: 'igual', label: 'Igual entre todos' }, { value: 'nenhum', label: 'Não ratear' }], c.criterioRateioIndireto)}</select>`, { cls: 'c6' })}
        ${field('Gerar recorrências até (meses à frente)', `<input type="number" class="input" id="k-hor" min="1" max="24" value="${c.horizonteRecorrenciaMeses || 6}" ${dis}>`, { cls: 'c6' })}
        ${field('Exigir comprovante para despesas acima de', moneyInput('k-comp', c.exigirComprovanteAcima ?? 100000, dis), { cls: 'c6', hint: 'Usado no checklist de fechamento.' })}
      </div></div></div>
      <div class="card"><div class="card-head"><h3>Conciliação</h3></div><div class="card-body"><div class="form-grid">
        <div class="field"><label class="switch"><input type="checkbox" id="k-auto" ${c.autoConciliar ? 'checked' : ''} ${dis}> Permitir conciliação automática de correspondências inequívocas</label><div class="hint">Mesmo habilitada, só concilia identificador idêntico ou pontuação ≥ 95% sem concorrentes e sem divergência. Casos ambíguos sempre exigem revisão.</div></div>
        ${field('Tolerância de datas (dias)', `<input type="number" class="input" id="k-tol" min="0" max="15" value="${c.toleranciaDias}" ${dis}>`, { cls: 'c6' })}
      </div></div></div>
      <div class="card"><div class="card-head"><h3>Aprovações</h3></div><div class="card-body"><div class="form-grid">
        <div class="field"><label class="switch"><input type="checkbox" id="k-apr" ${c.aprovacoesAtivas ? 'checked' : ''} ${dis}> Exigir aprovação de despesas acima do limite</label></div>
        ${field('Limite para aprovação', moneyInput('k-lim', c.limiteAprovacaoDespesa, dis), { cls: 'c6' })}
        <div class="field c6"><label class="switch" style="margin-top:26px"><input type="checkbox" id="k-dupla" ${c.aprovacaoDupla ? 'checked' : ''} ${dis}> Dupla verificação (aprovador ≠ solicitante)</label></div>
      </div></div></div>
      <div class="card"><div class="card-head"><h3>Alertas e sessão</h3></div><div class="card-body"><div class="form-grid">
        ${field('Avisar vencimentos com antecedência de (dias)', `<input type="number" class="input" id="k-venc" value="${c.alertaVencimentoDias}" ${dis}>`, { cls: 'c6' })}
        ${field('Alerta de orçamento ao atingir (%)', `<input type="number" class="input" id="k-orc" value="${c.orcamentoAlertaPct}" ${dis}>`, { cls: 'c6' })}
        ${field('Limite de inadimplência (%)', `<input type="number" class="input" id="k-inad" value="${c.inadimplenciaLimitePct}" ${dis}>`, { cls: 'c6' })}
        ${field('Encerrar sessão após inatividade (min)', `<input type="number" class="input" id="k-ses" min="5" max="240" value="${c.sessaoMinutos}" ${dis}>`, { cls: 'c6' })}
      </div></div></div>
    </div>
    ${ed ? `<div class="row" style="margin-top:16px"><button class="btn primary" data-a="salvar">${icon('check', 16)} Salvar configurações</button></div>` : notice('info', 'Somente sócios administradores alteram configurações.')}
    <h3 style="margin:26px 0 10px">Base de demonstração</h3>
    <div class="card"><div class="card-body" style="padding-top:14px">${existeDemo() ? `<p>A base <b>DEMONSTRAÇÃO — dados fictícios</b> está criada como uma pessoa jurídica separada (selecione-a no topo). Ela nunca se mistura com os dados reais.</p>${can('empresa.gerenciar') ? `<button class="btn danger" data-a="del-demo">${icon('trash', 16)} Excluir base de demonstração</button>` : ''}` : `<p>Para conhecer as telas antes de importar os dados reais, gere uma pessoa jurídica de demonstração com 8 meses de lançamentos <b>fictícios</b> (clientes, contratos, despesas, cartão, transferências e um extrato para conciliar).</p>${can('empresa.gerenciar') ? `<button class="btn" data-a="demo">${icon('sparkles', 16)} Gerar base de demonstração</button>` : ''}`}</div></div>`;
  bindMoney(ctx.el);
  ctx.el.querySelector('[data-a="salvar"]')?.addEventListener('click', async () => {
    const v = (id) => ctx.el.querySelector(id);
    const novo = { ...c, regime: v('#k-regime').value, criterioRateioIndireto: v('#k-rat').value, horizonteRecorrenciaMeses: +v('#k-hor').value || 6, exigirComprovanteAcima: readMoney(v('#k-comp')) || 0, autoConciliar: v('#k-auto').checked, toleranciaDias: +v('#k-tol').value || 0, aprovacoesAtivas: v('#k-apr').checked, limiteAprovacaoDespesa: readMoney(v('#k-lim')) || 0, aprovacaoDupla: v('#k-dupla').checked, alertaVencimentoDias: +v('#k-venc').value || 5, orcamentoAlertaPct: +v('#k-orc').value || 80, inadimplenciaLimitePct: +v('#k-inad').value || 10, sessaoMinutos: Math.max(5, +v('#k-ses').value || 30) };
    try {
      await db.commit([{ type: 'put', store: 'config', value: { id: 'geral', valor: novo } }], { perm: 'config.editar', acao: 'Alteração de configurações' });
      toast('Configurações salvas.', 'ok');
    } catch (e) { toastErr(e); }
  });
  ctx.el.querySelector('[data-a="demo"]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try { const emp = await gerarDemo(); toast('Base de demonstração criada. Selecione-a no topo da tela.', 'ok', 7000); db.setContext({ empresaId: emp.id, empresasPermitidas: [...new Set([...(db.getContext().empresasPermitidas || []), emp.id])] }); location.hash = '#/dashboard'; location.reload(); }
    catch (err) { toastErr(err); e.target.disabled = false; }
  });
  ctx.el.querySelector('[data-a="del-demo"]')?.addEventListener('click', async () => {
    const r = await confirmDialog({ title: 'Excluir base de demonstração', message: 'Remove somente a pessoa jurídica de demonstração e seus dados fictícios.', danger: true, confirmLabel: 'Excluir' });
    if (!r.ok) return;
    try { const demoId = db.all('empresas').find(x => x.demo)?.id; await excluirDemo(); if (db.getContext().empresaId === demoId) { db.setContext({ empresaId: db.all('empresas')[0]?.id }); } toast('Base de demonstração excluída.', 'ok'); location.reload(); } catch (e) { toastErr(e); }
  });
}

// ======================= BACKUP =======================
export async function backup(ctx) {
  if (!can('backup.executar') && !can('exportar')) throw new db.PermissionError('Sem acesso.');
  const ultimo = db.getConfig('ultimo-backup');
  const noPortal = modoPortal();
  const podeSubstituir = can('backup.executar') && (!noPortal || souDono());
  let topo;
  if (noPortal) {
    topo = `${pageHead('Backup e exportação', 'Os dados ficam no banco do Portal (São Paulo), com cópia automática diária e semanal. O arquivo daqui é uma cópia a mais para guardar com você — contém dados financeiros e de clientes (sigilo profissional e LGPD).')}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm pos"><div class="l">Onde ficam os dados</div><div class="v" style="font-size:14px">Banco do Portal, área travada</div></div><div class="sm ${ultimo ? '' : 'warn'}"><div class="l">Último arquivo baixado</div><div class="v" style="font-size:14px">${ultimo ? fmtDateTime(ultimo) : 'nunca'}</div></div></div>`;
  } else {
    let uso = '';
    try { const e = await navigator.storage.estimate(); uso = `${fmtBytes(e.usage || 0)} usados de ${fmtBytes(e.quota || 0)} disponíveis neste navegador`; } catch (e) { /* opcional */ }
    let persist = null;
    try { persist = await navigator.storage.persisted(); } catch (e) { /* opcional */ }
    topo = `${pageHead('Backup e exportação', 'Na versão de teste os dados ficam somente neste navegador. Faça backups regulares e guarde-os em local seguro (os arquivos contêm dados financeiros e de clientes — sigilo profissional e LGPD).')}
    <div class="stat-mini" style="margin-bottom:14px"><div class="sm"><div class="l">Armazenamento</div><div class="v" style="font-size:13px">${esc(uso || 'indisponível')}</div></div><div class="sm ${persist ? 'pos' : 'warn'}"><div class="l">Armazenamento persistente</div><div class="v" style="font-size:14px">${persist ? 'Concedido' : 'Não concedido (o navegador pode limpar em falta de espaço)'}</div></div><div class="sm ${ultimo ? '' : 'warn'}"><div class="l">Último backup</div><div class="v" style="font-size:14px">${ultimo ? fmtDateTime(ultimo) : 'nunca'}</div></div></div>`;
  }
  const onde = noPortal ? 'do Financeiro' : 'deste navegador';
  ctx.el.innerHTML = `${topo}
    <div class="grid g2" style="align-items:start">
      <div class="card"><div class="card-head"><h3>Backup completo</h3></div><div class="card-body"><p class="small">Arquivo JSON com todos os cadastros, lançamentos, extratos, conciliações, configurações, trilha de auditoria e anexos.</p><label class="switch small"><input type="checkbox" id="bk-arq"> Incluir arquivos originais das importações (maior)</label><div class="row" style="margin-top:12px">${can('backup.executar') ? `<button class="btn primary" data-a="bk">${icon('download', 16)} Baixar backup</button>` : ''}</div></div></div>
      <div class="card"><div class="card-head"><h3>Restaurar backup</h3></div><div class="card-body"><p class="small"><b class="neg">Substitui todos os dados ${onde}</b> pelo conteúdo do arquivo.${noPortal ? ' Vale para todas as pessoas que usam o Financeiro.' : ' Use para migrar de computador.'}</p>${podeSubstituir ? `<input type="file" id="rs-f" accept=".json" class="input">` : `<p class="small muted">Somente o Dr. Jonathan.</p>`}</div></div>
      <div class="card"><div class="card-head"><h3>Exportar para Excel</h3></div><div class="card-body"><p class="small">Planilha com lançamentos, movimentos, contas, cadastros e categorias da pessoa jurídica atual (para a contabilidade ou análise externa).</p>${can('exportar') ? `<button class="btn" data-a="xlsx">${icon('download', 16)} Exportar planilha</button>` : ''}</div></div>
      <div class="card"><div class="card-head"><h3>Apagar todos os dados</h3></div><div class="card-body"><p class="small">Remove definitivamente tudo ${onde}${noPortal ? ' para todas as pessoas' : ' (útil ao encerrar o teste)'}. Faça um backup antes.</p>${podeSubstituir ? `<button class="btn danger" data-a="wipe">${icon('trash', 16)} Apagar todos os dados</button>` : `<p class="small muted">Somente o Dr. Jonathan.</p>`}</div></div>
    </div>
    ${noPortal ? '' : dependencyNotice('Backups automáticos e restauração no servidor', 'Dependem da etapa de integração (banco no servidor com backup diário, retenção e procedimento de restauração testado). Ver docs/ARQUITETURA.md.')}`;
  ctx.el.querySelector('[data-a="bk"]')?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const data = await db.exportAll({ incluirArquivos: ctx.el.querySelector('#bk-arq').checked });
      download(`financeiro-fb-backup-${today()}.json`, JSON.stringify(data), 'application/json');
      await db.setConfig('ultimo-backup', nowISO());
      toast('Backup gerado.', 'ok');
    } catch (err) { toastErr(err); } finally { e.target.disabled = false; }
  });
  ctx.el.querySelector('#rs-f')?.addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = await confirmDialog({ title: 'Restaurar backup', message: `Substituir TODOS os dados ${onde} pelo backup “${esc(f.name)}”? Esta ação não pode ser desfeita.`, danger: true, confirmLabel: 'Restaurar' });
    if (!r.ok) { e.target.value = ''; return; }
    try {
      const data = JSON.parse(new TextDecoder().decode(await readFileAsArrayBuffer(f)));
      // Arquivo sem usuários (ex.: migração preparada): mantém os acessos deste navegador.
      if (data?.stores && !data.stores.usuarios?.length) data.stores.usuarios = db.all('usuarios');
      await db.importAll(data);
      toast(noPortal ? 'Backup restaurado.' : 'Backup restaurado. Entre novamente.', 'ok'); setTimeout(() => { sessionStorage.clear(); location.hash = '#/'; location.reload(); }, 1200);
    }
    catch (err) { toastErr(err); }
  });
  ctx.el.querySelector('[data-a="xlsx"]')?.addEventListener('click', async () => {
    try {
      const rows = L.linhasLancamentos();
      await exportXLSX(`financeiro-fb-${today()}`, [
        { name: 'Lançamentos', cols: [{ label: 'Tipo', value: r => r.kind }, { label: 'Vencimento', type: 'date', value: r => r.vencimento }, { label: 'Pagamento', type: 'date', value: r => r.pagamento }, { label: 'Competência', type: 'date', value: r => r.competencia }, { label: 'Descrição', value: r => r.descricao }, { label: 'Pessoa', value: r => r.pessoa }, { label: 'Categoria', value: r => r.categoria }, { label: 'Conta', value: r => r.conta }, { label: 'Valor', type: 'money', value: r => r.valor }, { label: 'Em aberto', type: 'money', value: r => r.saldo }, { label: 'Situação', value: r => r.status }, { label: 'Origem', value: r => r.origem }], rows },
        { name: 'Movimentos', cols: [{ label: 'Data', type: 'date', value: m => m.data }, { label: 'Conta', value: m => db.get('contas', m.contaId)?.nome }, { label: 'Tipo', value: m => m.tipo }, { label: 'Descrição', value: m => m.descricao }, { label: 'Valor', type: 'money', value: m => m.valor }, { label: 'Conciliado', value: m => m.conciliacaoId ? 'sim' : 'não' }, { label: 'Ref. externa', value: m => m.refExterna }], rows: db.all('movimentos') },
        { name: 'Categorias', cols: [{ label: 'Categoria', value: c => L.nomeCategoria(c.id) }, { label: 'Tipo', value: c => c.tipo }, { label: 'Natureza', value: c => GRUPOS[c.grupo]?.label }, { label: 'No resultado', value: c => GRUPOS[c.grupo]?.resultado ? 'sim' : 'não' }], rows: db.all('categorias') },
        { name: 'Pessoas', cols: [{ label: 'Nome', value: p => p.nome }, { label: 'Documento', value: p => p.documento }, { label: 'Papéis', value: p => (p.papeis || []).join(', ') }, { label: 'E-mail', value: p => p.email }], rows: db.all('pessoas') },
      ]);
    } catch (e) { toastErr(e); }
  });
  ctx.el.querySelector('[data-a="wipe"]')?.addEventListener('click', async () => {
    const r = await confirmDialog({ title: 'Apagar todos os dados', message: `Digite o motivo para confirmar. Todos os dados ${onde} serão apagados definitivamente.`, danger: true, justificativa: true, confirmLabel: 'Apagar tudo' });
    if (!r.ok) return;
    await db.wipeAll();
    sessionStorage.clear();
    location.hash = '#/';
    location.reload();
  });
}

// ======================= ASSISTENTE FINANCEIRO FB =======================
const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function periodoDaPergunta(q) {
  const hoje = today();
  const y = +hoje.slice(0, 4);
  let m = q.match(/ultimos?\s+(\d{1,2})\s+mes/);
  if (m) { const n = +m[1]; return { inicio: ymStart(ymAdd(ym(hoje), -(n - 1))), fim: ymEnd(ym(hoje)), label: `últimos ${n} meses`, meses: n }; }
  if (/mes passado|mes anterior|ultimo mes/.test(q)) { const p = ymAdd(ym(hoje), -1); return { inicio: ymStart(p), fim: ymEnd(p), label: ymLabel(p) }; }
  if (/este mes|neste mes|mes atual|no mes/.test(q)) return { ...presetPeriod('mes'), label: ymLabel(ym(hoje)) };
  if (/trimestre/.test(q)) return { ...presetPeriod('trimestre') };
  if (/semestre/.test(q)) return { ...presetPeriod('semestre') };
  if (/este ano|neste ano|no ano|ano atual/.test(q)) return { ...presetPeriod('ano') };
  for (let i = 0; i < 12; i++) {
    if (q.includes(MESES[i])) {
      const ano = (q.match(/20\d\d/) || [])[0];
      let yy = ano ? +ano : y;
      if (!ano && i + 1 > +hoje.slice(5, 7)) yy = y - 1;
      const mm = `${yy}-${String(i + 1).padStart(2, '0')}`;
      return { inicio: ymStart(mm), fim: ymEnd(mm), label: ymLabel(mm) };
    }
  }
  return { inicio: app.periodo.inicio, fim: app.periodo.fim, label: periodLabel(app.periodo.inicio, app.periodo.fim) + ' (período do topo)' };
}
function categoriasCitadas(q, tipo) {
  const cats = db.all('categorias').filter(c => !tipo || c.tipo === tipo);
  const hits = cats.filter(c => norm(c.nome).split(/\s+/).filter(w => w.length > 4).some(w => q.includes(w.slice(0, Math.max(5, w.length - 2)))));
  return hits.filter(c => !c.paiId || !hits.some(h => h.id === c.paiId));
}
export function responder(pergunta) {
  const q = norm(pergunta);
  const per = periodoDaPergunta(q);
  const out = (titulo, linhas, origem, extra = '') => ({ titulo, linhas, origem, periodo: per.label, extra });
  if (!q) return null;
  if (/pessoal|folha|salari|remunera/.test(q)) {
    const d = R.dre({ inicio: per.inicio, fim: per.fim });
    const l = d.linhas.find(x => x.k === 'pessoal');
    return out('Custo de pessoal e remunerações', [['Total', fmt(-l.valor)], ...l.itens.map(i => [i.nome, fmt(i.valor)])], 'DRE gerencial, linha “Pessoal e remunerações” (natureza gerencial das categorias), regime configurado.');
  }
  if (/assessoria/.test(q) && /receb|fatur|receita|quanto/.test(q)) {
    const cat = db.all('categorias').find(c => c.codigo === 'rec.assessoria');
    const v = sum(R.entradas({ inicio: per.inicio, fim: per.fim }).filter(e => e.tipo === 'receita' && e.raizId === cat?.id).map(e => e.valor));
    const m = R.mrr(ym(per.fim));
    return out('Receita de assessorias', [['Recebido no período', fmt(v)], [`Recorrente contratada em ${ymLabel(m.mes, true)}`, fmt(m.contratada)], ['Contratos vigentes', String(m.ativos)]], 'Soma das receitas na categoria “Assessoria jurídica mensal” e subcategorias; receita recorrente = mensalidades dos contratos vigentes.');
  }
  if (/contrato/.test(q) && /atras|inadimpl|vencid|atrasad/.test(q)) {
    const a = R.aging();
    const porContrato = new Map();
    for (const f of a.faixas.slice(1)) for (const x of f.itens) if (x.t.contratoId) { const c = porContrato.get(x.t.contratoId) || { total: 0, qtd: 0, dias: 0 }; c.total += x.i.saldo; c.qtd++; c.dias = Math.max(c.dias, x.dias); porContrato.set(x.t.contratoId, c); }
    const linhas = [...porContrato.entries()].sort((a, b) => b[1].total - a[1].total).map(([id, c]) => { const ct = db.get('contratos', id); return [`${nomePessoa(ct?.clienteId)} — ${ct?.descricao || ''}`, `${fmt(c.total)} (${c.qtd} parcela(s), até ${c.dias} dias)`]; });
    return out('Contratos com pagamentos atrasados', linhas.length ? linhas : [['Nenhum contrato com atraso', '—']], 'Contas a receber vinculadas a contratos, vencidas e em aberto hoje.');
  }
  if (/inadimpl|vencid|atras/.test(q)) {
    const a = R.aging();
    return out('Inadimplência', [['Vencido em aberto', fmt(a.totalVencido)], ['Total a receber', fmt(a.totalAberto)], ['Índice', fmtPct(a.percentual)], ['Clientes com atraso', String(a.clientesInadimplentes)], ...a.faixas.slice(1).map(f => [f.label, fmt(f.total)])], 'Envelhecimento das contas a receber em aberto na data de hoje.');
  }
  if (/cresc|aument|variac|subiu|subir/.test(q)) {
    const cats = categoriasCitadas(q, 'despesa');
    const meses = R.ultimosMeses(7, today());
    const a = { inicio: ymStart(meses[3]), fim: ymEnd(meses[5]) }, b = { inicio: ymStart(meses[0]), fim: ymEnd(meses[2]) };
    const comp = R.comparativoCategorias(a, b, { tipo: /receit/.test(q) ? 'receita' : 'despesa' });
    const linhas = (cats.length ? comp.filter(x => cats.some(c => c.id === x.id)) : comp.slice(0, 6)).map(x => [L.nomeCategoria(x.id, false), `${fmt(x.anterior)} → ${fmt(x.atual)} (${x.pct === null ? 'novo' : fmtPct(x.pct)})`]);
    per.label = `${ymLabel(meses[3], true)}–${ymLabel(meses[5], true)} vs ${ymLabel(meses[0], true)}–${ymLabel(meses[2], true)}`;
    return out(cats.length ? `Variação: ${cats.map(c => c.nome).join(', ')}` : 'Maiores variações por categoria', linhas.length ? linhas : [['Sem dados', '—']], 'Comparação dos 3 últimos meses fechados com os 3 anteriores, por categoria principal.');
  }
  if (/resultado|lucro|sobra/.test(q)) {
    const n = per.meses || Math.max(1, monthsBetween(ym(per.inicio), ym(per.fim)).length);
    const meses = monthsBetween(ym(per.inicio), ym(per.fim)).slice(-Math.max(n, 1));
    const s = R.serieMensal(meses);
    return out('Resultado financeiro', [...s.map(x => [ymLabel(x.mes), `${fmt(x.resultado)} (receitas ${fmt(x.receitas)} − despesas ${fmt(x.despesas)})`]), ['Total', fmt(sum(s.map(x => x.resultado)))]], 'Receitas − despesas que entram no resultado (DRE gerencial), regime configurado.');
  }
  if (/saldo|caixa|disponivel/.test(q)) {
    const contas = L.contasNoTotal();
    return out('Saldo disponível', [...contas.map(c => [c.nome, fmt(L.saldoConta(c.id, today()))]), ['Total', fmt(sum(contas.map(c => L.saldoConta(c.id, today()))))]], 'Saldo confirmado hoje: saldo inicial + movimentos efetivos, nas contas que compõem o total.');
  }
  if (/maior|principa|top/.test(q) && /cliente/.test(q)) {
    const m = R.porDimensao(R.entradas({ inicio: per.inicio, fim: per.fim }), 'pessoaId', { tipo: 'receita' });
    const linhas = [...m.entries()].filter(([k]) => k !== '__sem').sort((a, b) => b[1].receitas - a[1].receitas).slice(0, 8).map(([k, v]) => [nomePessoa(k), fmt(v.receitas)]);
    return out('Maiores clientes por receita', linhas.length ? linhas : [['Sem receitas no período', '—']], 'Receitas que entram no resultado, agrupadas por cliente.');
  }
  if (/despes|gast|custo/.test(q)) {
    const cats = categoriasCitadas(q, 'despesa');
    const ent = R.entradas({ inicio: per.inicio, fim: per.fim }).filter(e => e.tipo === 'despesa');
    if (cats.length) return out(`Despesas: ${cats.map(c => c.nome).join(', ')}`, cats.map(c => [c.nome, fmt(sum(ent.filter(e => e.raizId === c.id || e.categoriaId === c.id).map(e => e.valor)))]), 'Soma das despesas nas categorias citadas (e subcategorias).');
    const t = R.totais(ent);
    return out('Despesas', [['Despesas que entram no resultado', fmt(t.despesasResultado)], ['Saídas fora do resultado (retiradas, imobilizado…)', fmt(t.foraResultadoSaidas)]], 'Lançamentos de despesa no período, separados pela natureza gerencial.');
  }
  if (/receit|fatur|recebe|honorar/.test(q)) {
    const cats = categoriasCitadas(q, 'receita');
    const ent = R.entradas({ inicio: per.inicio, fim: per.fim }).filter(e => e.tipo === 'receita');
    if (cats.length) return out(`Receitas: ${cats.map(c => c.nome).join(', ')}`, cats.map(c => [c.nome, fmt(sum(ent.filter(e => e.raizId === c.id || e.categoriaId === c.id).map(e => e.valor)))]), 'Soma das receitas nas categorias citadas (e subcategorias).');
    const t = R.totais(ent);
    const porRaiz = R.porCategoria(ent, { tipo: 'receita', raiz: true });
    return out('Receitas', [['Receitas que entram no resultado', fmt(t.receitasResultado)], ...[...porRaiz.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [L.nomeCategoria(k, false), fmt(v)])], 'Receitas do período por categoria principal (regime configurado).');
  }
  return { titulo: 'Não entendi a pergunta', linhas: [], origem: '', periodo: '', extra: 'Tente: “Qual foi o custo total de pessoal em setembro?”, “Quanto recebemos de assessorias neste trimestre?”, “Quais contratos tiveram pagamentos atrasados?”, “Quanto as despesas de tecnologia cresceram?”, “Qual foi o resultado financeiro nos últimos seis meses?” (use números: 6 meses).' };
}
export async function assistente(ctx) {
  if (!can('relatorio.gerencial')) throw new db.PermissionError('O assistente usa dados gerenciais e é restrito a sócios, gestão, contabilidade e auditoria.');
  const exemplos = ['Qual foi o custo total de pessoal em setembro?', 'Quanto recebemos de assessorias neste trimestre?', 'Quais contratos tiveram pagamentos atrasados?', 'Quanto as despesas de tecnologia cresceram?', 'Qual foi o resultado financeiro nos últimos 6 meses?', 'Qual o saldo disponível?', 'Quais os maiores clientes este ano?'];
  ctx.el.innerHTML = `${pageHead('Assistente Financeiro FB', 'Perguntas em linguagem natural respondidas com os dados autorizados do sistema, sempre mostrando período, critério e origem do cálculo. O assistente não altera dados.')}
    ${dependencyNotice('Interpretação local (sem IA externa nesta versão)', 'As respostas são calculadas no próprio navegador, sem enviar dados a terceiros. A integração opcional com IA generativa (ex.: Claude) para perguntas abertas, resumos e explicações depende de backend próprio, contrato de tratamento de dados e autorização dos sócios — e mesmo assim a IA só consultaria os números calculados pelo sistema, sem poder criar registros ou alterar saldos.')}
    <div class="card" style="margin-top:14px"><div class="card-body" style="padding-top:16px"><form id="f" class="input-group"><input class="input" id="q" placeholder="Pergunte sobre receitas, despesas, saldo, inadimplência, contratos…" autocomplete="off"><button class="btn primary">${icon('sparkles', 16)} Perguntar</button></form>
      <div class="row" style="margin-top:10px">${exemplos.map(e => `<button class="btn sm ghost" data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div></div></div>
    <div id="resp" class="stack" style="margin-top:16px"></div>`;
  const resp = ctx.el.querySelector('#resp');
  const perguntar = (txt) => {
    const r = responder(txt);
    if (!r) return;
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `<div class="card-head"><div><div class="small muted">Pergunta</div><h3 class="pq"></h3></div></div><div class="card-body"><h4 style="margin-bottom:8px">${esc(r.titulo)}</h4>${r.linhas.length ? `<table class="t compact"><tbody>${r.linhas.map(l => `<tr><td>${esc(l[0])}</td><td class="num"><b>${esc(l[1])}</b></td></tr>`).join('')}</tbody></table>` : ''}${r.extra ? `<p class="small muted" style="margin-top:8px">${esc(r.extra)}</p>` : ''}${r.periodo ? `<div class="small muted" style="margin-top:10px"><b>Período:</b> ${esc(r.periodo)} · <b>Pessoa jurídica:</b> ${esc(db.get('empresas', db.getContext().empresaId)?.nome || '')} · <b>Origem do cálculo:</b> ${esc(r.origem)}</div>` : ''}</div>`;
    card.querySelector('.pq').textContent = txt;
    resp.prepend(card);
  };
  ctx.el.querySelector('#f').onsubmit = (e) => { e.preventDefault(); const q = ctx.el.querySelector('#q').value.trim(); if (q) perguntar(q); ctx.el.querySelector('#q').value = ''; };
  ctx.el.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => perguntar(b.dataset.ex));
}
export { monthName, toCents, pct, infoTip, exportBar, bindExport, money };
