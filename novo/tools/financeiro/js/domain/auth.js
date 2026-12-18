// Usuários, perfis e permissões.
// Versão de teste: autenticação local (senha com PBKDF2-SHA256, 210.000 iterações) e sessão com
// expiração por inatividade. As permissões são verificadas na camada de dados (db.commit) e não
// apenas na interface. Na integração com o Portal FB, a autenticação passa a ser o Firebase Auth
// do Portal e a autorização é reforçada no backend (regras do banco) — ver docs/INTEGRACAO-PORTAL.md.

import * as db from '../lib/db.js';
import { uid, norm } from '../lib/util.js';
import { nowISO } from '../lib/dates.js';

export const PERFIS = {
  socio: { label: 'Sócio administrador', desc: 'Acesso completo: indicadores, relatórios, configurações, usuários e auditoria.' },
  gestor: { label: 'Gestor financeiro', desc: 'Lançamentos, importações, conciliações, relatórios e rotinas financeiras.' },
  administrativo: { label: 'Administrativo', desc: 'Cadastros, lançamentos e operações do dia a dia, sem relatórios gerenciais.' },
  advogado: { label: 'Advogado ou associado', desc: 'Somente seus próprios repasses e honorários vinculados.' },
  contabilidade: { label: 'Contabilidade externa', desc: 'Leitura de lançamentos, relatórios e documentos; exportação.' },
  auditor: { label: 'Auditor / consulta', desc: 'Leitura ampla, incluindo trilha de auditoria. Sem alterações.' },
};

const P = {
  'dashboard.ver': ['socio', 'gestor', 'administrativo', 'contabilidade', 'auditor'],
  'saldos.ver': ['socio', 'gestor', 'administrativo', 'contabilidade', 'auditor'],
  'lancamento.ver': ['socio', 'gestor', 'administrativo', 'contabilidade', 'auditor'],
  'lancamento.criar': ['socio', 'gestor', 'administrativo'],
  'lancamento.editar': ['socio', 'gestor', 'administrativo'],
  'lancamento.excluir': ['socio', 'gestor'],
  'lancamento.baixar': ['socio', 'gestor', 'administrativo'],
  'lancamento.estornar': ['socio', 'gestor'],
  'lancamento.aprovar': ['socio', 'gestor'],
  'importacao.executar': ['socio', 'gestor'],
  'importacao.desfazer': ['socio', 'gestor'],
  'conciliacao.executar': ['socio', 'gestor'],
  'relatorio.gerencial': ['socio', 'gestor', 'contabilidade', 'auditor'],
  'relatorio.operacional': ['socio', 'gestor', 'administrativo', 'contabilidade', 'auditor'],
  'cadastro.editar': ['socio', 'gestor', 'administrativo'],
  'categoria.editar': ['socio', 'gestor'],
  'conta.editar': ['socio', 'gestor'],
  'conta.saldoInicial': ['socio'],
  'contrato.editar': ['socio', 'gestor', 'administrativo'],
  'meta.editar': ['socio', 'gestor'],
  'regra.editar': ['socio', 'gestor'],
  'repasse.ver': ['socio', 'gestor', 'contabilidade', 'auditor'],
  'repasse.proprio': ['advogado', 'socio', 'gestor'],
  'repasse.gerir': ['socio', 'gestor'],
  'usuario.gerenciar': ['socio'],
  'config.editar': ['socio'],
  'empresa.gerenciar': ['socio'],
  'auditoria.ver': ['socio', 'auditor'],
  'fechamento.fechar': ['socio', 'gestor'],
  'fechamento.reabrir': ['socio'],
  'exportar': ['socio', 'gestor', 'contabilidade', 'auditor'],
  'documento.ver': ['socio', 'gestor', 'administrativo', 'contabilidade', 'auditor'],
  'documento.anexar': ['socio', 'gestor', 'administrativo'],
  'backup.executar': ['socio'],
  'consolidado.ver': ['socio', 'auditor'],
  'patrimonio.editar': ['socio', 'gestor', 'administrativo'],
};
export const PERMISSOES = P;

let sessao = null; // { user, desde, ultimoUso }
let timer = null;
const SESSION_KEY = 'ffb-sessao';

export function usuarioAtual() { return sessao?.user || null; }
export function can(perm) {
  const u = usuarioAtual();
  if (!u || !u.ativo) return false;
  const list = Array.isArray(perm) ? perm : [perm];
  return list.some(p => {
    if (u.permissoesExtras?.includes(p)) return true;
    if (u.permissoesNegadas?.includes(p)) return false;
    return (P[p] || []).includes(u.perfil);
  });
}
/** Empresas que o usuário pode acessar. */
export function empresasDoUsuario() {
  const u = usuarioAtual();
  const todas = db.all('empresas').filter(e => e.ativa !== false);
  if (!u) return [];
  if (!u.empresas || u.empresas.includes('*')) return todas;
  return todas.filter(e => u.empresas.includes(e.id));
}

// ---------- Senhas ----------
const ITER = 210000;
function b64(buf) { return btoa(String.fromCharCode(...new Uint8Array(buf))); }
function unb64(s) { return Uint8Array.from(atob(s), c => c.charCodeAt(0)); }
export async function hashSenha(senha, saltB64 = null) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, key, 256);
  return { hash: b64(bits), salt: b64(salt), iter: ITER };
}
function senhaForte(s) {
  if (!s || s.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (!/[A-Za-z]/.test(s) || !/\d/.test(s)) return 'Use letras e números na senha.';
  return null;
}

export async function criarUsuario({ nome, email, senha, perfil, empresas = ['*'], pessoaId = null }, { primeiro = false } = {}) {
  email = norm(email);
  if (!nome || !email) throw new db.ValidationError('Informe nome e e-mail.');
  if (!PERFIS[perfil]) throw new db.ValidationError('Perfil inválido.');
  const fraca = senhaForte(senha);
  if (fraca) throw new db.ValidationError(fraca);
  if (db.all('usuarios').some(u => u.email === email)) throw new db.ValidationError('Já existe um usuário com este e-mail.');
  const h = await hashSenha(senha);
  const u = { id: uid('usr'), nome: nome.trim(), email, perfil, empresas, pessoaId, ativo: true, senha: h, criadoEm: nowISO(), tentativas: 0, bloqueadoAte: null };
  await db.commit([{ type: 'put', store: 'usuarios', value: u }], primeiro ? { acao: 'Criação do primeiro usuário (sócio administrador)' } : { perm: 'usuario.gerenciar', acao: 'Criação de usuário' });
  return u;
}

export async function alterarSenha(userId, nova, { atual = null } = {}) {
  const u = db.get('usuarios', userId);
  if (!u) throw new Error('Usuário não encontrado.');
  const self = usuarioAtual()?.id === userId;
  if (self && atual !== null) {
    const h = await hashSenha(atual, u.senha.salt);
    if (h.hash !== u.senha.hash) throw new db.ValidationError('Senha atual incorreta.');
  } else if (!can('usuario.gerenciar')) throw new db.PermissionError('Sem permissão para alterar senhas de outros usuários.');
  const fraca = senhaForte(nova);
  if (fraca) throw new db.ValidationError(fraca);
  const senha = await hashSenha(nova);
  await db.commit([{ type: 'put', store: 'usuarios', value: { ...u, senha, tentativas: 0, bloqueadoAte: null } }], { acao: 'Alteração de senha' });
}

export async function login(email, senha) {
  email = norm(email);
  const u = db.all('usuarios').find(x => x.email === email);
  const falha = new db.ValidationError('E-mail ou senha incorretos.');
  if (!u) { await new Promise(r => setTimeout(r, 400)); throw falha; }
  if (!u.ativo) throw new db.ValidationError('Usuário desativado. Procure um sócio administrador.');
  if (u.bloqueadoAte && u.bloqueadoAte > nowISO()) throw new db.ValidationError('Muitas tentativas incorretas. Aguarde alguns minutos e tente novamente.');
  const h = await hashSenha(senha, u.senha.salt);
  if (h.hash !== u.senha.hash) {
    const tentativas = (u.tentativas || 0) + 1;
    const bloqueadoAte = tentativas >= 5 ? new Date(Date.now() + 5 * 60000).toISOString() : null;
    await db.commit([{ type: 'put', store: 'usuarios', value: { ...u, tentativas: bloqueadoAte ? 0 : tentativas, bloqueadoAte } }], { acao: 'Tentativa de acesso com senha incorreta', semAuditoria: false });
    throw falha;
  }
  const atualizado = { ...u, tentativas: 0, bloqueadoAte: null, ultimoAcesso: nowISO() };
  await db.commit([{ type: 'put', store: 'usuarios', value: atualizado }], { acao: 'Acesso ao sistema', semAuditoria: true });
  iniciarSessao(atualizado);
  return atualizado;
}

function iniciarSessao(u) {
  sessao = { user: u, desde: Date.now(), ultimoUso: Date.now() };
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: u.id, t: Date.now() })); } catch (e) { /* opcional */ }
  db.setContext({ user: u });
  db.setGuard(can);
  vigiarInatividade();
}
/** Restaura sessão da mesma aba (sessionStorage), respeitando o tempo de inatividade. */
export function restaurarSessao() {
  try {
    const s = JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
    if (!s) return null;
    const minutos = db.getConfig('geral', {}).sessaoMinutos || 30;
    if (Date.now() - s.t > minutos * 60000) { sessionStorage.removeItem(SESSION_KEY); return null; }
    const u = db.get('usuarios', s.id);
    if (!u || !u.ativo) return null;
    iniciarSessao(u);
    return u;
  } catch (e) { return null; }
}
export function logout(motivo) {
  sessao = null;
  try { sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* opcional */ }
  db.setContext({ user: null });
  if (timer) clearInterval(timer);
  if (motivo) try { sessionStorage.setItem('ffb-logout-motivo', motivo); } catch (e) { /* opcional */ }
  location.hash = '#/';
  location.reload();
}
function vigiarInatividade() {
  const marcar = () => {
    if (!sessao) return;
    sessao.ultimoUso = Date.now();
    try { sessionStorage.setItem(SESSION_KEY, JSON.stringify({ id: sessao.user.id, t: Date.now() })); } catch (e) { /* opcional */ }
  };
  ['pointerdown', 'keydown'].forEach(ev => window.addEventListener(ev, marcar, { passive: true }));
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    if (!sessao) return;
    const minutos = db.getConfig('geral', {}).sessaoMinutos || 30;
    if (Date.now() - sessao.ultimoUso > minutos * 60000) logout('Sessão encerrada por inatividade.');
  }, 30000);
}
/** Atualiza o usuário em sessão após edição do próprio cadastro. */
export function recarregarUsuario() {
  if (!sessao || sessao.user.portal) return;
  const u = db.get('usuarios', sessao.user.id);
  if (u) { sessao.user = u; db.setContext({ user: u }); }
}

// ---------- Portal FB (login único) ----------
/**
 * Sessão a partir do login do Portal: a identidade e o perfil já foram conferidos pelo Portal e as regras do
 * Firestore conferem de novo a cada leitura e gravação. Sem senha local e sem expiração própria (vale a do Portal).
 */
export function entrarPortal({ uid: id, nome, email, perfil, empresas = ['*'] }) {
  const u = { id, nome: nome || email, email, perfil, empresas, ativo: true, portal: true, ultimoAcesso: nowISO() };
  sessao = { user: u, desde: Date.now(), ultimoUso: Date.now() };
  db.setContext({ user: u });
  db.setGuard(can);
  return u;
}
export function modoPortal() { return !!sessao?.user?.portal; }