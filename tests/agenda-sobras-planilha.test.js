// v439: Agenda › Importar do Astrea › Sobras da planilha. Acha a cópia antiga (planilha, sem código do Astrea) e a certa
// (backup, com código). Dados fictícios. Uso: node tests/agenda-sobras-planilha.test.js
const assert = require('assert');
const path = require('path');
const S = require(path.join(__dirname, '..', 'novo', 'tools', 'agenda-teste', 'sobras-planilha.js'));

function norm(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
const IMPORTOU_BKP = '2026-12-03T10:00:00-03:00', IMPORTOU_PLAN = '2026-11-11T09:15:40-03:00';
function at(id, o) { return Object.assign({ id, tipo: 'tarefa', titulo: 'X', data: '2026-11-11', casoId: 'k1', concluida: false, comentarios: [], checklist: [], historico: [], etiquetas: [], astrea: true }, o); }
const L = [];
// processo k1 (o caso real que motivou: prazo com a data mudada no Astrea, tarefas com outra data/pessoa)
L.push(at('ast_p1', { tipo: 'prazo', titulo: 'ACOMPANHAR TRATATIVAS ', data: '2026-11-10', criadoEm: '2026-09-22T15:30:00-03:00' }));
L.push(at('ast_t1', { titulo: 'ACOMPANHAR TRATATIVAS', data: '2026-11-11', criadoEm: '2026-09-22T15:31:00-03:00', paiId: 'ast_p1', paiAstrea: true,
  comentarios: [{ id: 'c_eq1', uid: 'u1', em: '2026-11-12T10:00:00Z', txt: 'feito pela equipe na cópia antiga' }], checklist: [{ t: 'Ligar para o síndico', f: true }] }));
L.push(at('ast_t2', { titulo: 'PARALEGAL', data: '2026-11-11', criadoEm: '2026-10-23T10:11:00-03:00' }));
L.push(at('a_port', { titulo: 'Tarefa criada no portal dentro do prazo antigo', paiId: 'ast_p1', criadoEm: '2026-11-15T08:00:00-03:00', astrea: false }));
L.push(at('astb_P', { tipo: 'prazo', titulo: 'ACOMPANHAR TRATATIVAS', data: '2026-11-16', concluida: true, astreaId: 'P', criadoEm: IMPORTOU_BKP }));
L.push(at('astb_T', { titulo: 'ACOMPANHAR TRATATIVAS', data: '2026-12-09', criadoEm: '2026-09-22T15:31:00-03:00', astreaId: 'T', paiId: 'astb_P',
  comentarios: Array.from({ length: 13 }, (_, i) => ({ id: 'actT_' + i, uid: 'u2', em: '2026-10-0' + (i % 9 + 1) + 'T10:00:00Z', txt: 'comentário ' + i, astrea: true })) }));
L.push(at('ast_t3', { titulo: 'PARALEGAL', data: '2026-11-13', criadoEm: '2026-10-23T10:11:00-03:00', astreaId: 'T2', concluida: true }));
// processo k2: prazo que se repete com o mesmo título (só para conferir) e tarefa sem a hora de criação (data da importação)
L.push(at('ast_p2', { tipo: 'prazo', titulo: 'MANIFESTAÇÃO', data: '2026-10-01', casoId: 'k2', criadoEm: '2026-08-01T09:00:00-03:00' }));
L.push(at('astb_P2', { tipo: 'prazo', titulo: 'Manifestação', data: '2026-10-05', casoId: 'k2', astreaId: 'P2', criadoEm: IMPORTOU_BKP }));
L.push(at('astb_P3', { tipo: 'prazo', titulo: 'MANIFESTACAO', data: '2026-12-05', casoId: 'k2', astreaId: 'P3', criadoEm: IMPORTOU_BKP }));
L.push(at('ast_t4', { titulo: 'Protocolar petição', casoId: 'k2', criadoEm: IMPORTOU_PLAN }));
L.push(at('astb_T4', { titulo: 'Conferir custas', casoId: 'k2', astreaId: 'T4', criadoEm: IMPORTOU_PLAN }));
// processo k3: sobras sem par (não existem mais no Astrea) — aberta, concluída e já cancelada; e uma já juntada antes
L.push(at('ast_s1', { titulo: 'Tarefa apagada no Astrea', casoId: 'k3', criadoEm: '2026-07-01T10:00:00-03:00' }));
L.push(at('ast_s2', { titulo: 'Antiga concluída', casoId: 'k3', concluida: true, criadoEm: '2026-06-01T10:00:00-03:00' }));
L.push(at('ast_s3', { titulo: 'Cancelada no Astrea', casoId: 'k3', concluida: true, cancelada: true, criadoEm: '2026-06-02T10:00:00-03:00' }));
L.push(at('ast_s4', { titulo: 'Já juntada', casoId: 'k3', duplicadaDe: 'astb_P', criadoEm: '2026-06-03T10:00:00-03:00' }));
L.push(at('ast_s5', { titulo: 'Sem processo', casoId: '', criadoEm: '2026-06-04T10:00:00-03:00' }));
// muitas atividades com a hora da importação (o minuto não vale como criação)
for (let i = 0; i < 120; i++) L.push(at('astb_x' + i, { tipo: 'prazo', titulo: 'Outro ' + i, casoId: 'k9', astreaId: 'x' + i, criadoEm: IMPORTOU_BKP }));
for (let i = 0; i < 120; i++) L.push(at('ast_y' + i, { titulo: 'Outra ' + i, casoId: 'k8', astreaId: 'y' + i, criadoEm: IMPORTOU_PLAN }));

const R = S.analisar(L, { norm, caso: (a) => a.casoId || '', cancelada: (a) => !!a.cancelada });
const P = {}; R.pares.forEach((p) => { P[p.l.id] = p; });
const sem = R.semPar.map((a) => a.id).sort();
assert.strictEqual(P.ast_t1 && P.ast_t1.b.id, 'astb_T', 'tarefa: mesma criação no mesmo processo');
assert.ok(P.ast_t1.certo && P.ast_t1.como === 'criação');
assert.strictEqual(P.ast_t2 && P.ast_t2.b.id, 'ast_t3', 'PARALEGAL antiga casa com a cópia que recebeu o código');
assert.strictEqual(P.ast_p1 && P.ast_p1.b.id, 'astb_P', 'prazo com a data mudada: pelas tarefas em comum');
assert.ok(P.ast_p1.certo && P.ast_p1.como === 'tarefas em comum');
assert.strictEqual(P.ast_p2 && P.ast_p2.b.id, 'astb_P2', 'prazo repetido: o de data mais perto');
assert.ok(!P.ast_p2.certo, 'prazo repetido fica para conferir');
assert.ok(!P.ast_t4, 'hora da importação não vale como criação (títulos diferentes)');
assert.deepStrictEqual(sem, ['ast_s1', 'ast_s2', 'ast_s5', 'ast_t4'], 'sem par: aberta, concluída, sem processo e a do minuto da importação (' + sem + ')');
assert.ok(!P.a_port && !P.ast_s3 && !P.ast_s4, 'portal, cancelada e já juntada ficam fora');
assert.strictEqual(R.pares.length, 4);

// juntar e desfazer
const porId = {}; L.forEach((a) => { porId[a.id] = a; });
const pubs = [{ id: 'pub1', atividadeId: 'ast_p1', tratamentos: [{ tipo: 'prazo', atividadeId: 'ast_p1' }] }];
const vaiSair = { ast_p1: 1, ast_t1: 1, ast_t2: 1 };
const ctx = { norm, agora: '2026-12-29T12:00:00Z', eu: 'admin', vaiSair, publicacoes: pubs, atv: (id) => porId[id], filhas: (a) => L.filter((x) => x.paiId === a.id) };
const bT = porId.astb_T, l1 = porId.ast_t1;
const s1 = S.juntar(l1, bT, ctx);
assert.strictEqual(bT.comentarios.length, 14, 'comentário da equipe passou para a certa');
assert.ok(bT.comentarios.some((c) => c.id === 'c_eq1' && c.deCopia === 'ast_t1'));
assert.deepStrictEqual(bT.checklist.map((i) => i.t), ['Ligar para o síndico']);
const s2 = S.juntar(porId.ast_p1, porId.astb_P, ctx);
assert.strictEqual(porId.a_port.paiId, 'astb_P', 'tarefa feita no portal vai para o prazo certo');
assert.strictEqual(porId.ast_t1.paiId, 'ast_p1', 'a tarefa antiga (que também sai) fica onde estava');
assert.strictEqual(pubs[0].atividadeId, 'astb_P'); assert.strictEqual(pubs[0].tratamentos[0].atividadeId, 'astb_P');
// a tela marca a cópia antiga como cancelada; o desfazer volta tudo
Object.assign(l1, { sobra: s1, duplicadaDe: 'astb_T', concluida: true, cancelada: true, coluna: 'Concluído', etiquetas: ['ea1'] });
Object.assign(porId.ast_p1, { sobra: s2, duplicadaDe: 'astb_P', concluida: true, cancelada: true });
assert.ok(!S.ehSobra(l1), 'juntada não aparece de novo');
assert.strictEqual(S.analisar(L, { norm, caso: (a) => a.casoId || '' }).pares.filter((p) => p.l.id === 'ast_t1').length, 0);
S.desfazer(l1, bT, ctx); S.desfazer(porId.ast_p1, porId.astb_P, ctx);
assert.strictEqual(bT.comentarios.length, 13); assert.strictEqual(bT.checklist.length, 0);
assert.ok(!l1.concluida && !l1.cancelada && !l1.duplicadaDe && !l1.sobra && l1.coluna === 'A Fazer' && l1.etiquetas.length === 0);
assert.strictEqual(porId.a_port.paiId, 'ast_p1'); assert.strictEqual(pubs[0].atividadeId, 'ast_p1'); assert.strictEqual(pubs[0].tratamentos[0].atividadeId, 'ast_p1');
assert.ok(S.ehSobra(l1), 'depois de desfazer volta a ser sobra');

// v442: arquivo de conferência — só lê, leva códigos/criação/quem comentou e a análise, nunca o texto dos comentários
porId.astb_T.descricao = 'OBSERVACAO SIGILOSA'; porId.astb_T.checklist = [{ t: 'ITEM SIGILOSO', f: false }];
porId.astb_T.historico = [{ uid: 'u2', em: '2026-12-03T10:00:00Z', txt: 'importou do Astrea ' + 'x'.repeat(300) }];
porId.astb_T.etiquetas = ['ea1'];
const antes = JSON.stringify(L);
const casos = [{ id: 'k1', tipo: 'processo', seq: 7, titulo: 'Fulano x Beltrano', numero: '00000000000000000000', astreaId: 'K1', clientes: ['cli1'], obs: 'OBS DO PROCESSO' }, { id: 'k2', tipo: 'caso', titulo: 'Caso 2' }];
const C = S.conferencia(L, casos, { norm, caso: (a) => a.casoId || '', agora: '2026-12-30T10:00:00Z', lidas: L.length, usuarios: { u1: 'Ana', u2: 'Bia' }, etiquetas: { ea1: 'Duplicada da planilha' } });
assert.strictEqual(JSON.stringify(L), antes, 'não mexe nas atividades');
const txt = JSON.stringify(C);
['feito pela equipe na cópia antiga', 'comentário 0', 'OBSERVACAO SIGILOSA', 'ITEM SIGILOSO', 'OBS DO PROCESSO', 'cli1'].forEach((t) => assert.ok(txt.indexOf(t) < 0, 'não leva: ' + t));
assert.strictEqual(C.formato, 'conferencia-agenda-1');
assert.strictEqual(C.contagem.atividades, L.length); assert.strictEqual(C.contagem.casos, 2);
const cT = C.atividades.find((a) => a.id === 'astb_T');
assert.strictEqual(cT.astreaId, 'T'); assert.strictEqual(cT.criadoEm, '2026-09-22T15:31:00-03:00'); assert.strictEqual(cT.paiId, 'astb_P');
assert.strictEqual(cT.comentarios.length, 13); assert.deepStrictEqual(cT.comentarios[0], { id: 'actT_0', uid: 'u2', em: '2026-10-01T10:00:00Z', astrea: true });
assert.strictEqual(cT.checklist, 1); assert.strictEqual(cT.temObs, true); assert.deepStrictEqual(cT.etiquetas, ['Duplicada da planilha']);
assert.ok(cT.historico[0].txt.length <= 161 && /^importou do Astrea/.test(cT.historico[0].txt), 'histórico curto');
const ct1 = C.atividades.find((a) => a.id === 'ast_t1');
assert.deepStrictEqual(ct1.comentarios, [{ id: 'c_eq1', uid: 'u1', em: '2026-11-12T10:00:00Z' }], 'comentário da equipe: só quem e quando');
assert.ok(!('astreaId' in ct1), 'sem código fica sem o campo');
assert.deepStrictEqual(C.casos[0], { id: 'k1', tipo: 'processo', seq: 7, titulo: 'Fulano x Beltrano', numero: '00000000000000000000', astreaId: 'K1' });
const A2 = S.analisar(L, { norm, caso: (a) => a.casoId || '' });
assert.strictEqual(C.analise.pares.length, A2.pares.length); assert.strictEqual(C.analise.semPar.length, A2.semPar.length);
assert.ok(C.analise.pares.some((p) => p.l === 'ast_t1' && p.b === 'astb_T' && p.como === 'criação' && p.certo === true));
assert.strictEqual(C.contagem.sobras, A2.pares.length + A2.semPar.length);
console.log('agenda-sobras-planilha: TUDO OK');
