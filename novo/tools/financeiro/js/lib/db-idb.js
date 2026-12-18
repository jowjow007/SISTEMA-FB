// Armazenamento local (IndexedDB) — usado pelos testes automatizados e pela versão de teste fora do Portal.
// O Portal usa db-firestore.js, com a mesma interface (ver db.js).

const DB_NAME = 'financeiro-fb';
const DB_VERSION = 1;

function reqP(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }

export function criarBackendIndexedDB({ stores, lazy }) {
  let idb = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const name of Object.keys(stores)) {
          if (!db.objectStoreNames.contains(name)) {
            const os = db.createObjectStore(name, { keyPath: 'id' });
            if (stores[name].emp) os.createIndex('empresaId', 'empresaId');
          }
        }
        for (const [name, def] of Object.entries(lazy)) {
          if (!db.objectStoreNames.contains(name)) {
            const os = db.createObjectStore(name, { keyPath: 'id' });
            for (const [iname, path] of def.indexes) os.createIndex(iname, path);
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('O banco de dados está aberto em outra aba com versão antiga. Feche as outras abas do Financeiro FB.'));
    });
  }

  return {
    nome: 'local',
    async carregar() {
      if (!('indexedDB' in window)) throw new Error('Este navegador não oferece armazenamento local (IndexedDB).');
      idb = await openDB();
      idb.onversionchange = () => { idb.close(); location.reload(); };
      const names = Object.keys(stores);
      const tx = idb.transaction(names, 'readonly');
      const out = {};
      await Promise.all(names.map(async (n) => { out[n] = await reqP(tx.objectStore(n).getAll()); }));
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* opcional */ }
      return out;
    },
    /**
     * prepared: [{op, id, old}] — old vem do cache (no IndexedDB o cache é a fonte da verdade).
     * montar(head, oldDe) devolve { head, entries } com a trilha de auditoria.
     */
    async gravar(prepared, montar, { headAtual }) {
      const { head, entries } = montar(headAtual, (p) => p.old);
      const storeNames = new Set(prepared.map(p => p.op.store));
      if (entries.length) { storeNames.add('auditoria'); storeNames.add('config'); }
      const tx = idb.transaction([...storeNames], 'readwrite');
      const done = new Promise((res, rej) => {
        tx.oncomplete = res;
        tx.onerror = () => rej(tx.error);
        tx.onabort = () => rej(tx.error || new Error('Transação abortada'));
      });
      try {
        for (const { op, id } of prepared) {
          const os = tx.objectStore(op.store);
          if (op.type === 'put') os.put(op.value); else os.delete(id);
        }
        if (entries.length) {
          const as = tx.objectStore('auditoria');
          for (const e of entries) as.put(e);
          tx.objectStore('config').put({ id: 'audit-head', valor: head });
        }
      } catch (e) { try { tx.abort(); } catch (_) { /* já abortada */ } throw e; }
      await done;
      return { head, entries };
    },
    async lazyGet(store, id) { return reqP(idb.transaction([store], 'readonly').objectStore(store).get(id)); },
    async lazyByIndex(store, index, value) { return reqP(idb.transaction([store], 'readonly').objectStore(store).index(index).getAll(value)); },
    async auditList({ limite, filtro }) {
      const os = idb.transaction(['auditoria'], 'readonly').objectStore('auditoria');
      const out = [];
      return new Promise((res, rej) => {
        const cur = os.openCursor(null, 'prev');
        cur.onsuccess = () => {
          const c = cur.result;
          if (!c || out.length >= limite) return res(out);
          if (!filtro || filtro(c.value)) out.push(c.value);
          c.continue();
        };
        cur.onerror = () => rej(cur.error);
      });
    },
    async auditTodos() { return reqP(idb.transaction(['auditoria'], 'readonly').objectStore('auditoria').getAll()); },
    async exportar(names) {
      const tx = idb.transaction(names, 'readonly');
      const out = {};
      for (const n of names) out[n] = await reqP(tx.objectStore(n).getAll());
      return out;
    },
    async substituirTudo(porStore) {
      const names = Object.keys(porStore);
      const tx = idb.transaction(names, 'readwrite');
      const done = new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
      for (const n of names) {
        const os = tx.objectStore(n);
        os.clear();
        for (const r of porStore[n]) os.put(r);
      }
      await done;
    },
    async apagarTudo(names) {
      const tx = idb.transaction(names, 'readwrite');
      const done = new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      for (const n of names) tx.objectStore(n).clear();
      await done;
    },
  };
}
