// Regras do link pessoal de assinatura (v360): quem já saiu do Portal assina o distrato por link + CPF.
// Só emulador, dados fictícios. FIRESTORE_EMULATOR_HOST=127.0.0.1:8280 node assinatura-link.test.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const fbCompat = require('firebase/compat/app');
const FS = (fbCompat.default || fbCompat).firestore;
const TS = () => FS.FieldValue.serverTimestamp();

const [HOST, PORTA] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8280').split(':');
const LINK = 'L'.repeat(8) + 'abcdefghijklmnopqrstuvwx'; // 32
const LINK2 = 'M'.repeat(8) + 'abcdefghijklmnopqrstuvwx';
const CPF = '98765432100';
const hash = (id, cpf) => crypto.createHash('sha256').update(id + ':' + cpf).digest('hex');
const res = [];
async function caso(nome, fn) { try { await fn(); res.push(['ok', nome]); } catch (e) { res.push(['FALHOU', nome + ' — ' + String(e && e.message || e).split('\n')[0]]); } }

(async () => {
  const env = await initializeTestEnvironment({ projectId: 'demo-link-assinatura',
    firestore: { host: HOST, port: Number(PORTA), rules: fs.readFileSync(path.resolve(__dirname, '..', '..', 'firestore.rules'), 'utf8') } });
  const futuro = FS.Timestamp.fromMillis(Date.now() + 86400000), passado = FS.Timestamp.fromMillis(Date.now() - 60000);
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await d.doc('users/u-admin').set({ email: 'admin@exemplo.test', role: 'admin', tabs: [], acesso: 'ativo' });
    await d.doc('users/u-membro').set({ email: 'm@exemplo.test', role: 'membro', tabs: ['x'], acesso: 'ativo' });
    await d.doc('contratosAssociacao/c1').set({ status: 'aguardando_associado', assinaturaFora: true, associadoUid: 'u-saiu', textoFinal: 't' });
    await d.doc('contratosAssociacao/c2').set({ status: 'aguardando_associado', associadoUid: 'u-ativo', textoFinal: 't' });
    await d.doc('assinaturaLink/' + LINK2).set({ contratoId: 'c1', status: 'pendente', cpfHash: hash(LINK2, CPF), expiraEm: passado });
  });
  const anon = env.unauthenticatedContext().firestore();
  const admin = env.authenticatedContext('u-admin', { email: 'admin@exemplo.test' }).firestore();
  const membro = env.authenticatedContext('u-membro', { email: 'm@exemplo.test' }).firestore();
  const novo = (cid) => ({ contratoId: cid, status: 'pendente', cpfHash: hash(LINK, CPF), expiraEm: futuro, criadoEm: TS(), criadoPorUid: 'u-admin', nome: 'Fulano', doc: { textoFinal: 't' } });
  const assinatura = (cpf, extra) => Object.assign({ status: 'assinado', assinadoEm: TS(),
    assinatura: { linkId: LINK, cpf: cpf, assinaturaPng: 'data:image/png;base64,AAA', assinadoEm: TS(), assinadoEmISO: 'x', registroAssinatura: { ip: '1.2.3.4' }, metodo: 'link' } }, extra || {});

  await caso('membro não cria link', () => assertFails(membro.doc('assinaturaLink/' + LINK).set(novo('c1'))));
  await caso('admin não cria link para termo de quem ainda tem acesso', () => assertFails(admin.doc('assinaturaLink/' + LINK).set(novo('c2'))));
  await caso('admin não cria link com id curto', () => assertFails(admin.doc('assinaturaLink/curto').set(novo('c1'))));
  await caso('admin cria link do termo de desligado', () => assertSucceeds(admin.doc('assinaturaLink/' + LINK).set(novo('c1'))));
  await caso('sem login: abre o link (get)', () => assertSucceeds(anon.doc('assinaturaLink/' + LINK).get()));
  await caso('sem login: não lista os links', () => assertFails(anon.collection('assinaturaLink').get()));
  await caso('membro não lista os links', () => assertFails(membro.collection('assinaturaLink').get()));
  await caso('sem login: CPF errado não assina', () => assertFails(anon.doc('assinaturaLink/' + LINK).update(assinatura('11122233344'))));
  await caso('sem login: não muda o contrato do link', () => assertFails(anon.doc('assinaturaLink/' + LINK).update(Object.assign(assinatura(CPF), { contratoId: 'c2' }))));
  await caso('sem login: link vencido não assina', () => assertFails(anon.doc('assinaturaLink/' + LINK2).update(Object.assign(assinatura(CPF), { assinatura: Object.assign(assinatura(CPF).assinatura, { linkId: LINK2 }) }))));
  await caso('sem login: CPF certo assina', () => assertSucceeds(anon.doc('assinaturaLink/' + LINK).update(assinatura(CPF))));
  await caso('sem login: não assina de novo', () => assertFails(anon.doc('assinaturaLink/' + LINK).update(assinatura(CPF))));
  const L = (await admin.doc('assinaturaLink/' + LINK).get()).data();
  await caso('admin não copia assinatura diferente da do link', () => assertFails(admin.doc('contratosAssociacao/c1').update({ status: 'assinado',
    associado: Object.assign({}, L.assinatura, { assinaturaPng: 'outra' }), assinadoEm: L.assinadoEm, assinadoEmISO: 'x' })));
  await caso('admin não copia para outro termo', () => assertFails(admin.doc('contratosAssociacao/c2').update({ status: 'assinado',
    associado: L.assinatura, assinadoEm: L.assinadoEm, assinadoEmISO: 'x' })));
  await caso('membro não copia', () => assertFails(membro.doc('contratosAssociacao/c1').update({ status: 'assinado', associado: L.assinatura, assinadoEm: L.assinadoEm, assinadoEmISO: 'x' })));
  await caso('admin copia a assinatura do link para o termo', () => assertSucceeds(admin.doc('contratosAssociacao/c1').update({ status: 'assinado',
    associado: L.assinatura, assinadoEm: L.assinadoEm, assinadoEmISO: L.assinatura.assinadoEmISO })));
  await caso('admin apaga o link', () => assertSucceeds(admin.doc('assinaturaLink/' + LINK).delete()));
  await caso('sem login: não apaga link', () => assertFails(anon.doc('assinaturaLink/' + LINK2).delete()));
  await env.cleanup();
  res.forEach(r => console.log((r[0] === 'ok' ? '  OK   ' : '  FALHOU ') + r[1]));
  const f = res.filter(r => r[0] !== 'ok').length;
  console.log(f ? 'RESULTADO: ' + f + ' FALHA(S)' : 'RESULTADO: TUDO OK (' + res.length + ')');
  process.exit(f ? 1 : 0);
})();
