// D1 de mentira sobre o SQLite do Node + tokens assinados por uma chave de teste. Nada sai para a internet.
import { DatabaseSync } from 'node:sqlite';
export function d1() {
  const db = new DatabaseSync(':memory:');
  const prep = sql => { let a = []; const o = { bind: (...x) => (a = x, o), all: async () => ({ results: db.prepare(sql).all(...a).map(r => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...a); return r ? { ...r } : null; }, run: async () => { db.prepare(sql).run(...a); return {}; } }; return o; };
  return { cru: db, prepare: prep, batch: async l => { db.exec('BEGIN'); try { for (const x of l) await x.run(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } } };
}
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
export const jwk = Object.assign(await crypto.subtle.exportKey('jwk', kp.publicKey), { kid: 'k1' });
const b = x => Buffer.from(x).toString('base64url');
export async function assinar(payload) {
  const t = b(JSON.stringify({ alg: 'RS256', kid: 'k1' })) + '.' + b(JSON.stringify(payload));
  return t + '.' + b(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(t)));
}
