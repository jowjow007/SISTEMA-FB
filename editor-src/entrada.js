// Núcleo do editor de petições (aba "Petições", tools/redacao). Gera tools/redacao/vendor/editor.js:
//   cd editor-src && npm.cmd install && node construir.mjs
// Tudo o que a página usa fica em window.FBEditor.
import { Editor, Extension, Node, Mark, mergeAttributes, generateHTML } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import * as Y from 'yjs';
import { Awareness, encodeAwarenessUpdate, applyAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import { yDocToProsemirrorJSON } from 'y-prosemirror';

// ---------- formatos do escritório ----------
// Cada parágrafo tem um "estilo"; a numeração (1., 2.; a), b); I –, II –) é feita pelo CSS da página, nunca é texto.
export const ESTILOS = ['corpo', 'semnum', 'citacao', 'alinea', 'ender', 'centro', 'direita', 'esquerda'];
const EstiloParagrafo = Extension.create({
  name: 'estiloParagrafo',
  addGlobalAttributes() {
    return [{
      types: ['paragraph'],
      attributes: {
        estilo: {
          default: 'corpo',
          keepOnSplit: true,
          parseHTML: function (el) { const e = el.getAttribute('data-estilo'); return ESTILOS.indexOf(e) >= 0 ? e : 'corpo'; },
          renderHTML: function (a) { return { 'data-estilo': a.estilo || 'corpo' }; }
        }
      }
    }];
  },
  addCommands() {
    return {
      setEstilo: function (estilo) {
        return function (p) { return p.commands.setNode('paragraph', { estilo: estilo }); };
      }
    };
  },
  addKeyboardShortcuts() {
    // Enter num parágrafo vazio de pedido/citação volta ao parágrafo numerado (como sair de uma lista)
    return {
      Enter: function (p) {
        const s = p.editor.state.selection, n = s.$from.parent;
        if (s.empty && n.type.name === 'paragraph' && n.content.size === 0 && (n.attrs.estilo === 'alinea' || n.attrs.estilo === 'citacao')) {
          return p.editor.commands.setNode('paragraph', { estilo: 'corpo' });
        }
        return false;
      }
    };
  }
});

const QuebraPagina = Node.create({
  name: 'quebraPagina',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      reiniciar: {
        default: false,
        parseHTML: function (el) { return el.getAttribute('data-reiniciar') === 'true'; },
        renderHTML: function (a) { return { 'data-reiniciar': a.reiniciar ? 'true' : 'false' }; }
      }
    };
  },
  parseHTML() { return [{ tag: 'div[data-quebra]' }]; },
  renderHTML(p) { return ['div', mergeAttributes(p.HTMLAttributes, { 'data-quebra': '', class: 'quebra', contenteditable: 'false' })]; },
  addCommands() {
    return {
      inserirQuebra: function (reiniciar) {
        return function (p) { return p.commands.insertContent([{ type: 'quebraPagina', attrs: { reiniciar: !!reiniciar } }, { type: 'paragraph' }]); };
      }
    };
  }
});

const Comentario = Mark.create({
  name: 'comentario',
  inclusive: false,
  excludes: '',
  addAttributes() {
    return { id: { default: null, parseHTML: function (el) { return el.getAttribute('data-comentario'); }, renderHTML: function (a) { return { 'data-comentario': a.id }; } } };
  },
  parseHTML() { return [{ tag: 'span[data-comentario]' }]; },
  renderHTML(p) { return ['span', mergeAttributes(p.HTMLAttributes, { class: 'coment' }), 0]; }
});

// ---------- sincronização pelo Firestore ----------
// peticoes/{id}/mudancas/{auto}  {u: bytes (atualização Yjs), por, em}
// peticoes/{id}/estado/{n}       {b: bytes, ver, n, total, por, em}   foto do documento inteiro (compactação)
// peticoes/{id}/presenca/{clientID} {a: bytes (awareness), por, em}  cursores e nomes
const ORIGEM = 'firestore';
const MAX_PEDACO = 900000;
function blob(firebase, u8) { return firebase.firestore.Blob.fromUint8Array(u8); }
function bytes(b) { return b && b.toUint8Array ? b.toUint8Array() : new Uint8Array(0); }

export class ProvedorFirestore {
  constructor(opts) {
    // opts: { firebase, ref (DocumentReference da petição), ydoc, uid, aoErro(msg), aoMudarEstado(texto) }
    this.f = opts.firebase; this.ref = opts.ref; this.doc = opts.ydoc; this.uid = opts.uid;
    this.aoErro = opts.aoErro || function () {}; this.aoMudarEstado = opts.aoMudarEstado || function () {};
    this.awareness = new Awareness(this.doc);
    this.fila = []; this.timer = null; this.vistos = new Set(); this.pendentes = 0;
    this.compactarEm = Date.now() + 60000 + Math.random() * 60000;
    this.sincronizado = false; this.parado = false; this.cancelar = [];
    this._aoAtualizar = this._aoAtualizar.bind(this);
    this._aoPresenca = this._aoPresenca.bind(this);
    this.doc.on('update', this._aoAtualizar);
    this.awareness.on('update', this._aoPresenca);
  }
  async iniciar() {
    // 1) ouve as mudanças ANTES de ler a foto: uma compactação no meio do caminho nunca perde nada
    const self = this;
    let primeira = true;
    await new Promise(function (ok, falhou) {
      self.cancelar.push(self.ref.collection('mudancas').onSnapshot(function (s) {
        s.docChanges().forEach(function (c) {
          if (c.type !== 'added' || self.vistos.has(c.doc.id)) return;
          self.vistos.add(c.doc.id);
          const d = c.doc.data();
          if (d.por === self.uid && c.doc.metadata.hasPendingWrites) return;   // a minha, acabou de sair daqui
          try { Y.applyUpdate(self.doc, bytes(d.u), ORIGEM); } catch (e) { self.aoErro('Uma alteração não pôde ser aplicada: ' + e.message); }
        });
        self.aoMudarEstado(s.metadata.hasPendingWrites ? 'salvando' : 'salvo');
        if (primeira) { primeira = false; ok(); }
      }, function (e) { if (primeira) { primeira = false; falhou(e); } else self.aoErro('A conexão com o servidor caiu: ' + e.message); }));
    });
    // 2) a foto mais recente (completa)
    const est = await this.ref.collection('estado').get();
    const porVer = {};
    est.docs.forEach(function (d) { const x = d.data(); (porVer[x.ver] = porVer[x.ver] || []).push(x); });
    const vers = Object.keys(porVer).map(Number).sort(function (a, b) { return b - a; });
    for (let i = 0; i < vers.length; i++) {
      const partes = porVer[vers[i]];
      if (partes.length !== partes[0].total) continue;
      partes.sort(function (a, b) { return a.n - b.n; });
      const tudo = new Uint8Array(partes.reduce(function (s, p) { return s + bytes(p.b).length; }, 0));
      let pos = 0; partes.forEach(function (p) { const b = bytes(p.b); tudo.set(b, pos); pos += b.length; });
      try { Y.applyUpdate(this.doc, tudo, ORIGEM); break; } catch (e) { this.aoErro('A cópia salva está danificada; usando a anterior.'); }
    }
    // 3) cursores dos outros
    this.cancelar.push(this.ref.collection('presenca').onSnapshot(function (s) {
      s.docChanges().forEach(function (c) {
        const id = Number(c.doc.id);
        if (id === self.doc.clientID) return;
        if (c.type === 'removed') { removeAwarenessStates(self.awareness, [id], ORIGEM); return; }
        try { applyAwarenessUpdate(self.awareness, bytes(c.doc.data().a), ORIGEM); } catch (e) {}
      });
    }, function () {}));
    this.sincronizado = true;
    this.vigia = setInterval(function () { self._talvezCompactar(); }, 30000);
  }
  _aoAtualizar(update, origem) {
    if (origem === ORIGEM || this.parado) return;
    this.fila.push(update);
    this.aoMudarEstado('salvando');
    if (!this.timer) { const self = this; this.timer = setTimeout(function () { self.enviar(); }, 350); }
  }
  enviar() {
    clearTimeout(this.timer); this.timer = null;
    if (!this.fila.length) return Promise.resolve();
    const u = this.fila.length === 1 ? this.fila[0] : Y.mergeUpdates(this.fila);
    this.fila = [];
    const self = this;
    const grava = function (pedaco) {
      self.pendentes++;
      return self.ref.collection('mudancas').add({ u: blob(self.f, pedaco), por: self.uid, em: self.f.firestore.FieldValue.serverTimestamp() })
        .then(function (r) { self.vistos.add(r.id); })
        .catch(function (e) { self.aoErro('Não consegui salvar a última alteração: ' + e.message); })
        .finally(function () { self.pendentes--; });
    };
    if (u.length > MAX_PEDACO) self.aoErro('Esta alteração é grande demais para salvar (imagem muito pesada?). Desfaça e use uma imagem menor.');
    return grava(u);
  }
  _aoPresenca(ch, origem) {
    if (origem === ORIGEM || this.parado) return;
    const mudou = ch.added.concat(ch.updated, ch.removed);
    if (mudou.indexOf(this.doc.clientID) < 0) return;
    const agora = Date.now(), self = this;
    if (this._presT) return;
    const espera = Math.max(0, 600 - (agora - (this._presUlt || 0)));
    this._presT = setTimeout(function () {
      self._presT = null; self._presUlt = Date.now();
      if (self.parado) return;
      const a = encodeAwarenessUpdate(self.awareness, [self.doc.clientID]);
      self.ref.collection('presenca').doc(String(self.doc.clientID)).set({ a: blob(self.f, a), por: self.uid, em: self.f.firestore.FieldValue.serverTimestamp() }).catch(function () {});
    }, espera);
  }
  async _talvezCompactar(forcar) {
    if (this.parado || !this.sincronizado) return;
    if (!forcar && (Date.now() < this.compactarEm || this.vistos.size < 150)) return;
    this.compactarEm = Date.now() + 5 * 60000 + Math.random() * 60000;
    await this.enviar();
    const incluidas = Array.from(this.vistos);
    const tudo = Y.encodeStateAsUpdate(this.doc), ver = Date.now();
    const total = Math.max(1, Math.ceil(tudo.length / MAX_PEDACO));
    const lote = this.f.firestore().batch();
    for (let n = 0; n < total; n++) {
      lote.set(this.ref.collection('estado').doc(ver + '-' + n), { b: blob(this.f, tudo.slice(n * MAX_PEDACO, (n + 1) * MAX_PEDACO)), ver: ver, n: n, total: total, por: this.uid, em: this.f.firestore.FieldValue.serverTimestamp() });
    }
    try { await lote.commit(); } catch (e) { return; }
    // só depois da foto gravada: apaga as mudanças que ela já contém e as fotos antigas
    const antigas = await this.ref.collection('estado').get();
    const apagar = antigas.docs.filter(function (d) { return d.data().ver < ver; }).map(function (d) { return d.ref; })
      .concat(incluidas.map((id) => this.ref.collection('mudancas').doc(id)));
    for (let i = 0; i < apagar.length; i += 400) {
      const b = this.f.firestore().batch();
      apagar.slice(i, i + 400).forEach(function (r) { b.delete(r); });
      try { await b.commit(); } catch (e) { return; }
    }
    incluidas.forEach((id) => this.vistos.delete(id));
  }
  async parar() {
    this.parado = true;
    this.cancelar.forEach(function (f) { try { f(); } catch (e) {} });
    clearInterval(this.vigia);
    this.parado = false; await this.enviar(); this.parado = true;
    try { await this.ref.collection('presenca').doc(String(this.doc.clientID)).delete(); } catch (e) {}
    this.awareness.destroy();
    this.doc.off('update', this._aoAtualizar);
  }
}

// ---------- versões ----------
export function fotoDoDoc(ydoc) { return Y.encodeStateAsUpdate(ydoc); }
export function jsonDaFoto(u8) {
  const d = new Y.Doc(); Y.applyUpdate(d, u8);
  return yDocToProsemirrorJSON(d, 'default');
}

function extensoesBase() {
  return [
    StarterKit.configure({ history: false, heading: { levels: [1, 2, 3] }, horizontalRule: false, codeBlock: false, code: false, blockquote: false }),
    EstiloParagrafo, QuebraPagina, Comentario, Underline,
    TextAlign.configure({ types: ['heading', 'paragraph'], alignments: ['left', 'center', 'right', 'justify'] }),
    Table.configure({ resizable: false }), TableRow, TableHeader, TableCell,
    Image.configure({ inline: false, allowBase64: true })
  ];
}
export function htmlDaFoto(u8) { return generateHTML(jsonDaFoto(u8), extensoesBase()); }
export function htmlDoJson(json) { return generateHTML(json, extensoesBase()); }

export function criarEditor(opts) {
  // opts: { elemento, ydoc, provedor, usuario: {name, color}, editavel, editorProps }
  return new Editor({
    element: opts.elemento,
    editable: opts.editavel !== false,
    extensions: extensoesBase().concat([
      Placeholder.configure({ placeholder: 'Comece a escrever a petição…' }),
      Collaboration.configure({ document: opts.ydoc, field: 'default' }),
      CollaborationCursor.configure({ provider: opts.provedor, user: opts.usuario })
    ]),
    editorProps: opts.editorProps || {}
  });
}

if (typeof window !== 'undefined') {
  window.FBEditor = { criarEditor, ProvedorFirestore, fotoDoDoc, jsonDaFoto, htmlDaFoto, htmlDoJson, ESTILOS, Y };
}
