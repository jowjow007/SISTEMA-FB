// Ligação com o Portal FB: login único (Firebase Auth do Portal), quem pode entrar e o armazenamento no
// Firestore do Portal. As regras do Firestore conferem tudo de novo no servidor (financeiroAcesso).

import * as db from './lib/db.js';
import { criarBackendFirestore } from './lib/db-firestore.js';

/** O dono do escritório: sempre sócio administrador do Financeiro (o mesmo e-mail travado nas regras). */
export const EMAIL_DONO = 'jonathan@fonsecaebraga.com.br';
export const PERFIS_PORTAL = ['socio', 'gestor', 'administrativo', 'contabilidade', 'auditor'];

let fb = null;

export class SemAcesso extends Error { constructor(msg, motivo) { super(msg); this.name = 'SemAcesso'; this.motivo = motivo; } }

function esperarLogin(auth) {
  return new Promise((resolve) => {
    const parar = auth.onAuthStateChanged((u) => { parar(); resolve(u); });
  });
}

/**
 * Confere o login do Portal e o acesso ao Financeiro e liga o armazenamento no Firestore.
 * @returns {Promise<{uid:string, nome:string, email:string, perfil:string, empresas:string[], dono:boolean}>}
 */
export async function conectar() {
  const firebase = window.firebase;
  if (!firebase || typeof window.firebaseConfig === 'undefined' && typeof firebaseConfig === 'undefined') {
    throw new SemAcesso('Não foi possível carregar o login do Portal. Verifique a internet e recarregue a página.', 'sdk');
  }
  // eslint-disable-next-line no-undef
  const cfg = window.firebaseConfig || firebaseConfig;
  if (!firebase.apps.length) firebase.initializeApp(cfg);
  const auth = firebase.auth();
  const fs = firebase.firestore();
  const u = await esperarLogin(auth);
  if (!u) throw new SemAcesso('Entre no Portal para abrir o Financeiro.', 'login');

  let cad = null;
  try { const d = await fs.collection('users').doc(u.uid).get(); cad = d.exists ? d.data() : null; } catch (e) { cad = null; }
  if (!cad || cad.acesso !== 'ativo' || !['admin', 'gestor', 'membro'].includes(cad.role)) {
    throw new SemAcesso('O Financeiro é só para a equipe do escritório com acesso ativo.', 'equipe');
  }
  const email = String(u.email || '').toLowerCase();
  const dono = email === EMAIL_DONO;
  let perfil = dono ? 'socio' : null, empresas = ['*'];
  if (!dono) {
    let ac = null;
    try { const d = await fs.collection('financeiroAcesso').doc(u.uid).get(); ac = d.exists ? d.data() : null; } catch (e) { ac = null; }
    if (!ac || ac.ativo !== true || !PERFIS_PORTAL.includes(ac.perfil)) {
      throw new SemAcesso('Seu acesso ao Financeiro ainda não foi liberado. Peça ao Dr. Jonathan.', 'liberacao');
    }
    perfil = ac.perfil;
    if (Array.isArray(ac.empresas) && ac.empresas.length) empresas = ac.empresas;
  }
  db.usarBackend(criarBackendFirestore({ firebase, fs, uid: u.uid }));
  fb = { firebase, fs, auth, user: u };
  return { uid: u.uid, nome: cad.displayName || u.displayName || email, email, perfil, empresas, dono };
}

export function firebaseDoPortal() { return fb; }

// ---------- Acessos ao Financeiro (só o dono) ----------
export async function listarAcessos() {
  const s = await fb.fs.collection('financeiroAcesso').get();
  return s.docs.map(d => ({ uid: d.id, ...d.data() }));
}
export async function listarEquipe() {
  const s = await fb.fs.collection('users').get();
  return s.docs.map(d => ({ uid: d.id, ...d.data() }))
    .filter(x => x.acesso === 'ativo' && ['admin', 'gestor', 'membro'].includes(x.role))
    .map(x => ({ uid: x.uid, nome: x.displayName || x.email || x.uid, email: String(x.email || '').toLowerCase() }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
export async function salvarAcesso(uid, { nome, email, perfil, ativo }) {
  if (!PERFIS_PORTAL.includes(perfil)) throw new db.ValidationError('Perfil inválido.');
  await fb.fs.collection('financeiroAcesso').doc(uid).set({
    nome: String(nome || ''), email: String(email || ''), perfil, ativo: !!ativo, empresas: ['*'],
    atualizadoEm: fb.firebase.firestore.FieldValue.serverTimestamp(), atualizadoPor: fb.user.uid,
  });
}
export async function removerAcesso(uid) { await fb.fs.collection('financeiroAcesso').doc(uid).delete(); }

// ---------- Asaas (Worker portal-fb-asaas) ----------
export const ASAAS_WORKER_URL = 'https://portal-fb-asaas.jowjow07.workers.dev';
export async function chamarAsaas(caminho) {
  const tok = await fb.user.getIdToken();
  let r;
  try { r = await fetch(ASAAS_WORKER_URL + caminho, { headers: { Authorization: 'Bearer ' + tok } }); }
  catch (e) { throw new Error('Não foi possível falar com a ponte do Asaas (Worker portal-fb-asaas).'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || ('Erro ' + r.status + ' na ponte do Asaas.'));
  return d;
}
