// Armazenamento no Firestore do Portal FB (mesma interface de db-idb.js).
//
// Organização (coleções, todas protegidas pelas regras do Portal — só quem tem acesso ao Financeiro):
//  - financeiro/{store}__{AAAA-MM}   um "pacote" por store e mês (pela data do registro) ou {store}__geral;
//                                    campo z = JSON compactado (gzip) com os registros do pacote.
//                                    Abrir o Financeiro lê só os pacotes (centenas de documentos, não dezenas
//                                    de milhares), e uma gravação reescreve apenas os pacotes que mudam.
//  - financeiroAuditoria/{a0000000001}  trilha de auditoria em lotes: um documento por gravação com os eventos
//                                    dela compactados (campo z); seq = primeiro evento, ultimo = último. Só criação.
//  - financeiroArquivos/{store}__{id}   anexos e arquivos de importação; o conteúdo fica em /partes/{n}.
//
// Cada gravação é uma transação: lê os pacotes envolvidos e o cabeçalho da auditoria NO SERVIDOR, monta a
// auditoria a partir do que está lá e grava tudo junto. Duas pessoas gravando ao mesmo tempo: o Firestore
// repete a transação de uma delas com os dados novos — nada é perdido e a cadeia de hashes continua íntegra.
// Gravações muito grandes (importações com milhares de linhas) são divididas em transações sucessivas, por
// quantidade e por tamanho (as regras do Firestore avaliam cada documento gravado; poucos documentos por
// transação e no máximo ~3,5 MB por vez mantêm a avaliação dentro dos limites do servidor).

import { ValidationError } from './db.js';

const COL = 'financeiro';
const AUD = 'financeiroAuditoria';
const ARQ = 'financeiroArquivos';
const LIMITE_PACOTE = 950 * 1024;      // documento do Firestore: até 1 MiB
const PARTE = 900 * 1024;              // pedaço dos arquivos (bytes)
const OPS_POR_TRANSACAO = 300;
const PACOTES_POR_TRANSACAO = 12;
const BYTES_POR_TRANSACAO = 3.5 * 1024 * 1024;
const LOTE_AUDITORIA = 700 * 1024;   // eventos compactados por documento de auditoria
const PACOTE_CONFIG = 'config__geral';
const LAZY_ARQUIVOS = new Set(['anexos', 'arquivos']);

// Data que decide o mês do pacote de cada store (os demais ficam em {store}__geral).
const DATA_DE = {
  titulos: r => r.vencimento || r.competencia,
  movimentos: r => r.data,
  extrato: r => r.data,
  conciliacoes: r => r.data,
  cobrancas: r => r.vencimento || r.dataCriacao || r.criadoEm,
  repasses: r => r.competencia || r.data,
  aprovacoes: r => r.solicitadoEm,
};
// Stores que nunca vão ao servidor (o acesso é o do Portal; senhas locais não existem aqui).
const NAO_GRAVAR = new Set(['usuarios']);

export function pacoteDe(store, rec) {
  // cada importação no seu próprio documento: o registro guarda a lista do que ela criou (para desfazer)
  // e duas migrações grandes no mesmo mês não cabem num pacote só
  if (store === 'importacoes' && rec?.id) return `${store}__${String(rec.id).replace(/[^\w-]/g, '_')}`;
  const f = DATA_DE[store];
  const d = f ? f(rec || {}) : null;
  const m = typeof d === 'string' && /^\d{4}-\d{2}/.test(d) ? d.slice(0, 7) : 'geral';
  return `${store}__${m}`;
}

async function compactar(texto) {
  const s = new Blob([texto]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function descompactar(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(s).text();
}
class GrandeDemais extends Error {}

/** Agrupa os eventos de auditoria em documentos compactados (normalmente um só por gravação). */
async function lotesAuditoria(entries) {
  const lotes = [];
  let atual = [];
  const fechar = async () => {
    if (!atual.length) return;
    const z = await compactar(JSON.stringify(atual));
    if (z.length > LOTE_AUDITORIA && atual.length > 1) {
      const meio = Math.ceil(atual.length / 2), a = atual.slice(0, meio), b = atual.slice(meio);
      atual = a; await fechar(); atual = b; await fechar(); return;
    }
    lotes.push({ entries: atual, z });
    atual = [];
  };
  for (const e of entries) { atual.push(e); if (atual.length >= 2000) await fechar(); }
  await fechar();
  return lotes;
}
function docLote(Bytes, { entries, z }, uid, em) {
  const ents = [...new Set(entries.map(e => String(e.entidadeId || '')).filter(Boolean))].slice(0, 2000);
  return { seq: entries[0].seq, ultimo: entries[entries.length - 1].seq, n: entries.length, ts: entries[0].ts || '', entidades: ents, usuarioId: entries[0].usuarioId || null, z: Bytes.fromUint8Array(z), por: uid, em };
}
const idLote = (seq) => 'a' + String(seq).padStart(10, '0');
const aleatorio = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

/**
 * @param {{firebase:any, fs:any, uid:string}} opcoes  firebase = namespace compat; fs = firebase.firestore()
 */
export function criarBackendFirestore({ firebase, fs, uid }) {
  const col = fs.collection(COL);
  const aud = fs.collection(AUD);
  const arq = fs.collection(ARQ);
  const Bytes = firebase.firestore.Blob;
  const agora = () => firebase.firestore.FieldValue.serverTimestamp();

  const conteudo = new Map();    // pacote -> Map(id -> registro)
  const onde = new Map();        // `${store}\u0001${id}` -> pacote
  const minhasGravacoes = new Set();
  let aoMudar = () => {};
  let cancelar = null;
  const chave = (store, id) => store + '\u0001' + id;

  async function lerPacote(dados) {
    if (!dados || !dados.z) return [];
    const bytes = dados.z.toUint8Array ? dados.z.toUint8Array() : dados.z;
    return JSON.parse(await descompactar(bytes));
  }
  async function lerLote(d) {
    const m = d.data();
    if (m.z) return JSON.parse(await descompactar(m.z.toUint8Array ? m.z.toUint8Array() : m.z));
    return m.j ? [JSON.parse(m.j)] : [];
  }
  async function montarDoc(store, pacote, mapa, w) {
    const registros = [...mapa.values()];
    const z = await compactar(JSON.stringify(registros));
    if (z.length > LIMITE_PACOTE) {
      throw new ValidationError(`O pacote ${pacote} passou do limite do banco (${Math.round(z.length / 1024)} KB compactados). Avise o administrador do Portal.`);
    }
    return { store, chave: pacote.slice(store.length + 2), z: Bytes.fromUint8Array(z), n: registros.length, w, por: uid, em: agora() };
  }
  function registrarPacote(pacote, store, registros) {
    const antes = conteudo.get(pacote);
    if (antes) for (const id of antes.keys()) if (onde.get(chave(store, id)) === pacote) onde.delete(chave(store, id));
    const m = new Map(registros.map(r => [r.id, r]));
    if (m.size) conteudo.set(pacote, m); else conteudo.delete(pacote);
    for (const id of m.keys()) onde.set(chave(store, id), pacote);
    return { antes: antes || new Map(), depois: m };
  }

  // ---------- Carga inicial e tempo real ----------
  function carregar({ aoMudar: cb }) {
    aoMudar = cb || aoMudar;
    return new Promise((resolve, reject) => {
      let primeira = true;
      let filaSnap = Promise.resolve();
      // os retratos são processados um de cada vez, na ordem em que chegam
      cancelar = col.onSnapshot((snap) => { filaSnap = filaSnap.then(() => processar(snap)); }, (err) => { if (primeira) reject(err); else console.error('Financeiro: conexão em tempo real', err); });
      async function processar(snap) {
        try {
          if (primeira) {
            const porStore = {};
            await Promise.all(snap.docs.map(async (d) => {
              const dados = d.data();
              const regs = await lerPacote(dados);
              registrarPacote(d.id, dados.store, regs);
              (porStore[dados.store] = porStore[dados.store] || []).push(...regs);
            }));
            primeira = false;
            resolve(porStore);
            return;
          }
          const upserts = {}, removidos = {};
          for (const ch of snap.docChanges()) {
            const dados = ch.doc.data();
            const store = dados.store;
            if (ch.type !== 'removed' && dados.w && minhasGravacoes.has(dados.w)) {
              registrarPacote(ch.doc.id, store, await lerPacote(dados));   // gravação desta própria tela
              continue;
            }
            const regs = ch.type === 'removed' ? [] : await lerPacote(dados);
            const { antes, depois } = registrarPacote(ch.doc.id, store, regs);
            for (const [id, r] of depois) {
              const a = antes.get(id);
              if (!a || JSON.stringify(a) !== JSON.stringify(r)) (upserts[store] = upserts[store] || new Map()).set(id, r);
            }
            for (const id of antes.keys()) if (!depois.has(id)) (removidos[store] = removidos[store] || new Set()).add(id);
          }
          const mudancas = [];
          for (const store of new Set([...Object.keys(upserts), ...Object.keys(removidos)])) {
            const up = upserts[store] || new Map();
            // registro que só mudou de mês (de pacote) não foi removido
            const rem = [...(removidos[store] || [])].filter(id => !up.has(id) && !onde.has(chave(store, id)));
            if (up.size || rem.length) mudancas.push({ store, upserts: [...up.values()], removidos: rem });
          }
          if (mudancas.length) aoMudar(mudancas);
        } catch (e) {
          if (primeira) reject(e); else console.error('Financeiro: atualização em tempo real', e);
        }
      }
    });
  }

  // ---------- Arquivos (anexos e originais das importações) ----------
  async function enviarPartes(store, rec) {
    const bytes = new Uint8Array(await rec.blob.arrayBuffer());
    const n = Math.max(1, Math.ceil(bytes.length / PARTE));
    const base = arq.doc(`${store}__${rec.id}`).collection('partes');
    for (let i = 0; i < n; i += 8) {
      const lote = fs.batch();
      for (let k = i; k < Math.min(n, i + 8); k++) lote.set(base.doc(String(k).padStart(4, '0')), { d: Bytes.fromUint8Array(bytes.subarray(k * PARTE, (k + 1) * PARTE)) });
      await lote.commit();
    }
    return n;
  }
  function metaArquivo(store, rec, partes) {
    const { blob, ...resto } = rec;
    return { store, id: rec.id, partes, mime: blob?.type || resto.tipo || '', importacaoId: rec.importacaoId || null, entidadeId: rec.entidadeId || null, empresaId: rec.empresaId || null, j: JSON.stringify(resto), por: uid, em: agora() };
  }
  async function apagarPartes(store, id) {
    const s = await arq.doc(`${store}__${id}`).collection('partes').get();
    for (let i = 0; i < s.docs.length; i += 400) {
      const lote = fs.batch();
      s.docs.slice(i, i + 400).forEach(d => lote.delete(d.ref));
      await lote.commit();
    }
  }
  async function lerArquivo(doc, comConteudo) {
    if (!doc.exists) return null;
    const m = doc.data();
    const rec = JSON.parse(m.j);
    if (!comConteudo) return { ...rec, blob: null };
    const s = await doc.ref.collection('partes').orderBy(firebase.firestore.FieldPath.documentId()).get();
    const partes = s.docs.map(d => d.data().d.toUint8Array());
    return { ...rec, blob: new Blob(partes, { type: m.mime || rec.tipo || 'application/octet-stream' }) };
  }

  // ---------- Gravação ----------
  function dividir(prepared) {
    if (prepared.length <= OPS_POR_TRANSACAO) return [prepared];
    const grupos = new Map();
    for (const p of prepared) {
      const g = LAZY_ARQUIVOS.has(p.op.store) ? 'arq:' + p.id : (p.op.type === 'put' ? pacoteDe(p.op.store, p.op.value) : (onde.get(chave(p.op.store, p.id)) || pacoteDe(p.op.store, p.old)));
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(p);
    }
    const partes = [];
    let atual = [], pacotes = 0;
    for (const lista of grupos.values()) {
      for (let i = 0; i < lista.length; i += OPS_POR_TRANSACAO) {
        const fatia = lista.slice(i, i + OPS_POR_TRANSACAO);
        if (atual.length && (atual.length + fatia.length > OPS_POR_TRANSACAO || pacotes + 1 > PACOTES_POR_TRANSACAO)) { partes.push(atual); atual = []; pacotes = 0; }
        atual.push(...fatia); pacotes++;
      }
    }
    if (atual.length) partes.push(atual);
    return partes;
  }

  async function gravarParte(parte, montar, meta) {
    // conteúdo dos arquivos vai antes; o registro (que aponta para ele) vai na transação
    const partesArq = new Map();
    for (const p of parte) if (LAZY_ARQUIVOS.has(p.op.store) && p.op.type === 'put' && p.op.value.blob) partesArq.set(p.id, await enviarPartes(p.op.store, p.op.value));
    const w = aleatorio();
    minhasGravacoes.add(w);
    const regulares = parte.filter(p => !LAZY_ARQUIVOS.has(p.op.store) && !NAO_GRAVAR.has(p.op.store));
    const ler = new Set();
    for (const p of regulares) {
      const atual = onde.get(chave(p.op.store, p.id));
      if (atual) ler.add(atual);
      if (p.old) ler.add(pacoteDe(p.op.store, p.old));
      if (p.op.type === 'put') ler.add(pacoteDe(p.op.store, p.op.value));
    }
    if (!meta.semAuditoria) ler.add(PACOTE_CONFIG);
    const pacotes = [...ler];
    let resultado = null;
    await fs.runTransaction(async (tx) => {
      const snaps = await Promise.all(pacotes.map(b => tx.get(col.doc(b))));
      const mapas = {};
      for (let i = 0; i < pacotes.length; i++) {
        const regs = snaps[i].exists ? await lerPacote(snaps[i].data()) : [];
        mapas[pacotes[i]] = new Map(regs.map(r => [r.id, r]));
      }
      const cfg = mapas[PACOTE_CONFIG];
      const headAtual = cfg?.get('audit-head')?.valor || null;
      const oldDe = (p) => {
        if (LAZY_ARQUIVOS.has(p.op.store) || NAO_GRAVAR.has(p.op.store)) return p.old;
        for (const b of pacotes) if (b.startsWith(p.op.store + '__') && mapas[b].has(p.id)) return mapas[b].get(p.id);
        return null;
      };
      const { head, entries } = montar(headAtual, oldDe, parte);
      const tocados = new Set();
      for (const p of regulares) {
        for (const b of pacotes) if (b.startsWith(p.op.store + '__') && mapas[b].delete(p.id)) tocados.add(b);
        if (p.op.type === 'put') {
          const b = pacoteDe(p.op.store, p.op.value);
          mapas[b].set(p.id, p.op.value);
          tocados.add(b);
        }
      }
      if (entries.length) { cfg.set('audit-head', { id: 'audit-head', valor: head }); tocados.add(PACOTE_CONFIG); }
      const escritas = [];
      let bytes = 0;
      for (const b of tocados) {
        const store = b.slice(0, b.lastIndexOf('__'));
        if (mapas[b].size) { const doc = await montarDoc(store, b, mapas[b], w); bytes += doc.z.toUint8Array().length; escritas.push(() => tx.set(col.doc(b), doc)); }
        else escritas.push(() => tx.delete(col.doc(b)));
      }
      for (const l of await lotesAuditoria(entries)) {
        bytes += l.z.length;
        const doc = docLote(Bytes, l, uid, agora());
        escritas.push(() => tx.set(aud.doc(idLote(l.entries[0].seq)), doc));
      }
      if (bytes > BYTES_POR_TRANSACAO && parte.length > 1) throw new GrandeDemais();
      escritas.forEach(f => f());
      for (const p of parte) {
        if (!LAZY_ARQUIVOS.has(p.op.store)) continue;
        const ref = arq.doc(`${p.op.store}__${p.id}`);
        if (p.op.type === 'put') tx.set(ref, metaArquivo(p.op.store, p.op.value, partesArq.get(p.id) || 0));
        else tx.delete(ref);
      }
      resultado = { head, entries, mapas, tocados };
    });
    for (const b of resultado.tocados) {
      const store = b.slice(0, b.lastIndexOf('__'));
      registrarPacote(b, store, [...resultado.mapas[b].values()]);
    }
    for (const p of parte) if (LAZY_ARQUIVOS.has(p.op.store) && p.op.type === 'del') apagarPartes(p.op.store, p.id).catch(() => {});
    setTimeout(() => minhasGravacoes.delete(w), 120000);
    return resultado;
  }

  return {
    nome: 'portal',
    carregar,
    parar() { if (cancelar) cancelar(); },
    async gravar(prepared, montar, { meta }) {
      const partes = dividir(prepared);
      let head = null;
      const entries = [];
      const fila = [...partes];
      while (fila.length) {
        const parte = fila.shift();
        let r;
        try { r = await gravarParte(parte, montar, meta); }
        catch (e) {
          if (!(e instanceof GrandeDemais)) throw e;
          const meio = Math.ceil(parte.length / 2);   // grande demais para uma vez: em duas metades
          fila.unshift(parte.slice(0, meio), parte.slice(meio));
          continue;
        }
        head = r.head;
        entries.push(...r.entries);
      }
      return { head, entries };
    },
    async lazyGet(store, id) {
      if (store === 'auditoria') {
        const seq = parseInt(String(id).slice(1), 10);
        const s = await aud.where('seq', '<=', seq).orderBy('seq', 'desc').limit(1).get();
        if (!s.docs.length) return null;
        return (await lerLote(s.docs[0])).find(e => e.id === id) || null;
      }
      return lerArquivo(await arq.doc(`${store}__${id}`).get(), true);
    },
    async lazyByIndex(store, index, value) {
      if (store === 'auditoria') {
        if (index !== 'entidadeId') throw new Error('Consulta de auditoria não suportada: ' + index);
        const s = await aud.where('entidades', 'array-contains', String(value)).get();
        const out = [];
        for (const d of s.docs) out.push(...(await lerLote(d)).filter(e => e.entidadeId === value));
        return out.sort((a, b) => a.seq - b.seq);
      }
      const s = await arq.where('store', '==', store).where(index, '==', value).get();
      return Promise.all(s.docs.map(d => lerArquivo(d, false)));
    },
    async auditList({ limite, filtro }) {
      const out = [];
      let ultimo = null;
      for (let pagina = 0; pagina < 400 && out.length < limite; pagina++) {
        let q = aud.orderBy('seq', 'desc').limit(100);
        if (ultimo) q = q.startAfter(ultimo);
        const s = await q.get();
        if (!s.docs.length) break;
        for (const d of s.docs) {
          const lote = (await lerLote(d)).sort((a, b) => b.seq - a.seq);
          for (const e of lote) { if (!filtro || filtro(e)) out.push(e); if (out.length >= limite) break; }
          if (out.length >= limite) break;
        }
        ultimo = s.docs[s.docs.length - 1];
        if (s.docs.length < 100) break;
      }
      return out;
    },
    async auditTodos() {
      const out = [];
      let ultimo = null;
      for (;;) {
        let q = aud.orderBy('seq').limit(300);
        if (ultimo) q = q.startAfter(ultimo);
        const s = await q.get();
        for (const d of s.docs) out.push(...(await lerLote(d)));
        if (s.docs.length < 300) break;
        ultimo = s.docs[s.docs.length - 1];
      }
      return out;
    },
    async exportar(names) {
      const out = {};
      for (const n of names) {
        if (n === 'auditoria') out[n] = await this.auditTodos();
        else if (LAZY_ARQUIVOS.has(n)) {
          const s = await arq.where('store', '==', n).get();
          out[n] = await Promise.all(s.docs.map(d => lerArquivo(d, true)));
        } else {
          out[n] = [];
          for (const [b, m] of conteudo) if (b.startsWith(n + '__')) out[n].push(...m.values());
        }
      }
      return out;
    },
    async apagarTudo() {
      for (const c of [col, aud]) {
        for (;;) {
          const s = await c.limit(400).get();
          if (!s.docs.length) break;
          const lote = fs.batch();
          s.docs.forEach(d => lote.delete(d.ref));
          await lote.commit();
        }
      }
      for (;;) {
        const s = await arq.limit(100).get();
        if (!s.docs.length) break;
        for (const d of s.docs) { const m = d.data(); await apagarPartes(m.store, m.id); }
        const lote = fs.batch();
        s.docs.forEach(d => lote.delete(d.ref));
        await lote.commit();
      }
      conteudo.clear();
      onde.clear();
    },
    /** Restaura um backup: apaga tudo e grava os pacotes, a auditoria e os arquivos, em lotes. */
    async substituirTudo(porStore, { onProgress } = {}) {
      await this.apagarTudo();
      const w = aleatorio();
      minhasGravacoes.add(w);
      const pacotes = new Map();
      for (const [store, regs] of Object.entries(porStore)) {
        if (store === 'auditoria' || LAZY_ARQUIVOS.has(store) || NAO_GRAVAR.has(store)) continue;
        for (const r of regs) {
          const b = pacoteDe(store, r);
          if (!pacotes.has(b)) pacotes.set(b, { store, mapa: new Map() });
          pacotes.get(b).mapa.set(r.id, r);
        }
      }
      const auditoria = porStore.auditoria || [];
      const arquivos = [...LAZY_ARQUIVOS].flatMap(s => (porStore[s] || []).map(r => ({ store: s, r })));
      const total = pacotes.size + auditoria.length + arquivos.length;
      let feito = 0;
      const avisar = () => { try { onProgress && onProgress(feito, total); } catch (e) { /* tela */ } };
      let lote = fs.batch(), nLote = 0, bytesLote = 0;
      const fechar = async () => { if (nLote) { await lote.commit(); lote = fs.batch(); nLote = 0; bytesLote = 0; avisar(); } };
      for (const [b, { store, mapa }] of pacotes) {
        const doc = await montarDoc(store, b, mapa, w);
        const tam = doc.z.toUint8Array().length;
        if (nLote && (bytesLote + tam > BYTES_POR_TRANSACAO || nLote >= 50)) await fechar();
        lote.set(col.doc(b), doc); nLote++; bytesLote += tam; feito++;
        registrarPacote(b, store, [...mapa.values()]);
      }
      await fechar();
      const ordenada = [...auditoria].sort((a, b) => a.seq - b.seq);
      for (let i = 0; i < ordenada.length; i += 500) {
        for (const l of await lotesAuditoria(ordenada.slice(i, i + 500))) {
          if (nLote && (bytesLote + l.z.length > BYTES_POR_TRANSACAO || nLote >= 50)) await fechar();
          lote.set(aud.doc(idLote(l.entries[0].seq)), docLote(Bytes, l, uid, agora()));
          nLote++; bytesLote += l.z.length;
        }
        feito += Math.min(500, ordenada.length - i);
      }
      await fechar();
      for (const { store, r } of arquivos) {
        const partes = r.blob ? await enviarPartes(store, r) : 0;
        await arq.doc(`${store}__${r.id}`).set(metaArquivo(store, r, partes));
        feito++; avisar();
      }
      setTimeout(() => minhasGravacoes.delete(w), 120000);
    },
  };
}
