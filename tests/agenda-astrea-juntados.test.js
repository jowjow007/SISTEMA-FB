// v391: a importação do backup do Astrea reconhece cadastros juntados (Arquivos › Juntar repetidos) pelo id antigo
// e não cria de novo o cliente/processo que foi juntado. Dados fictícios. Uso: node tests/agenda-astrea-juntados.test.js
const assert = require('assert');
const path = require('path');
const AB = require(path.join(__dirname, '..', 'tools', 'agenda-teste', 'astrea-backup.js'));

function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
function soDig(s) { return String(s || '').replace(/\D/g, ''); }
function hashAst(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h.toString(36); }
const ctx = (existente) => ({ norm, soDig, hashAst, tribunalCnj: () => 'TJMG', agora: '2026-12-20T10:00:00Z', pubAstreaIds: {},
  existente: Object.assign({ casos: [], clientes: [], atividades: [], publicacoes: [] }, existente) });

const NUM = '50012345620268130702';
const T = {
  Contatos: [{ 'Código': '7770001', 'Nome': 'Maria Nome Antigo Diferente', 'Classificação': 'Cliente', 'Tipo do contato': 'Física', 'CPF': '' }],
  Processos: [{ 'Código': '9000001', 'Número do processo': '', 'Titulo': 'Titulo antigo do caso juntado', 'Clientes': '7770001', 'Status': 'Ativo' }],
};

// sem a junção: cria cliente e caso novos
let P = AB.preparar(T, ctx({ clientes: [{ id: 'c1', nome: 'Maria Ficticia da Silva' }], casos: [{ id: 'k1', titulo: 'Outro', numero: NUM, clientes: ['c1'] }] }));
assert.strictEqual(P.clientes.length, 1, 'sem a junção o contato seria novo');
assert.strictEqual(P.casos.length, 1, 'sem a junção o caso seria novo');

// com a junção: o id antigo está em idsAntigos do que ficou
const idCasoAntigo = 'astk_' + hashAst('t:' + norm('Titulo antigo do caso juntado'));
P = AB.preparar(T, ctx({
  clientes: [{ id: 'c1', nome: 'Maria Ficticia da Silva', idsAntigos: ['astc_7770001'] }],
  casos: [{ id: 'k1', titulo: 'Outro', numero: NUM, clientes: ['c1'], idsAntigos: [idCasoAntigo] }],
}));
assert.strictEqual(P.clientes.length, 0, 'contato juntado não é criado de novo');
assert.strictEqual(P.casos.length, 0, 'caso juntado não é criado de novo');
assert.ok(P.clientesEnriq.every((m) => m.id === 'c1'), 'dados novos vão para o cadastro que ficou');
console.log('OK  importação do Astrea reconhece cadastros juntados (4 verificações)');
