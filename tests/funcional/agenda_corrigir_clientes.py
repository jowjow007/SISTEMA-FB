# -*- coding: utf-8 -*-
"""Agenda (/novo/) > Processos > Corrigir clientes (31/12/2026, v456): lista conferida, previa, trava de arquivos, gravar e desfazer. Dados FICTICIOS.
"""
import io, os, sys, re, json
os.environ['IFRAME_OK'] = '/tools/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x', 'versaoNova': True})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
for c in re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
    for k in U: F.gravar(f'comunicadosCiencia/{c}_{U[k]}', {'uid': U[k], 'comunicadoId': c})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})

def cli(i, nome): F.gravar(f'agTeste_clientes/{i}', {'nome': nome, 'seq': int(i[1:]), 'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'})
def cas(i, seq, clientes): F.gravar(f'agTeste_casos/{i}', {'tipo': 'processo', 'seq': seq, 'titulo': f'Processo {i} fictício', 'clientes': clientes, 'contraria': 'Réu Fictício', 'numero': '', 'area': 'Cível', 'fase': '',
    'responsavel': U['ana'], 'status': 'ativo', 'valor': '77', 'obs': 'guardar', 'etiquetas': [], 'criadoEm': '2026-01-03T10:00:00Z'})
cli('c1', 'Autora Fictícia'); cli('c2', 'Réu Fictício'); cli('c3', 'Mercado Fictício')
cas('k1', 1, ['c1', 'c2']); cas('k2', 2, ['c2']); cas('k3', 3, ['c1', 'c3']); cas('k4', 4, ['c1']); cas('k5', 5, ['c1', 'c2']); cas('k6', 6, ['c1']); cas('k7', 7, ['c2']); cas('k8', 8, ['c1', 'c2'])
F.gravar('arquivos/x1', {'chave': 'c/c2/k5/geral/a.pdf', 'nome': 'a.pdf', 'tamanho': 1, 'tipo': 'application/pdf', 'clienteId': 'c2', 'clienteNome': 'Réu Fictício', 'casoId': 'k5', 'excluido': False})
LISTA = '\ufeff' + '\r\n'.join(['Código;Id interno;Título;Clientes antes;Tirar;Incluir', 'Prc-1;k1;"A ""x""; B";c1 | c2;c2;c3', 'Prc-2;k2;t;c2;c2;c1', 'Prc-3;k3;t;c1 | c2;c2;', 'Prc-4;k4;t;c1 | c2;c2;',
    'Prc-5;k5;t;c1 | c2;c2;', 'Prc-6;k6;t;c1;;c99', 'Prc-7;k7;t;c2;c2;', 'Prc-9;k9;t;c1;c1;c2', 'Prc-8;k8;t;c1 | c2;c2;'])
F.subir_site()
C = lambda i: F.ler(f'agTeste_casos/{i}')
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    def abre(quem):
        ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{quem}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        t = ctx.new_page(); t.on('dialog', F.aceitar); t.on('pageerror', lambda e: erros.append(str(e)))
        t.goto(F.BASE + '/novo/tools/agenda-teste/index.html')
        F.esperar(t, "window.__agenda && __agenda.D().casos.length === 8 && __agenda.D().clientes.length === 3", 20000); t.wait_for_timeout(800)
        t.click('#subnav [data-sub="processos"]'); F.esperar(t, "!!document.querySelector('#k-novo')", 10000); return ctx, t
    ctx, t = abre('ana'); ok(t.query_selector('#k-fix') is None, 'membro não vê o botão'); ctx.close()
    ctx, t = abre('chefe'); antes = {i: C(i) for i in ('k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8')}
    t.click('#k-fix')
    def poe(txt): t.set_input_files('#cp-arq', {'name': 'l.csv', 'mimeType': 'text/csv', 'buffer': txt.encode('utf-8')})
    poe('Nome;Valor\r\na;b'); ok(F.esperar(t, "document.querySelector('#cp-st').innerText.includes('não é a lista')", 8000), 'arquivo errado é recusado')
    poe(LISTA); ok(F.esperar(t, "document.querySelector('#cp-st').innerText.includes('Confira antes')", 15000), 'prévia aparece')
    s = t.inner_text('#cp-st'); r = t.inner_text('#cp-res'); print(s)
    ok('mudar: 3' in s and 'certos: 1' in s and 'como estão: 5' in s, 'contagem da prévia')
    for m in ('mudaram depois', 'não encontrado', 'não tem cadastro', 'nenhum cliente', 'arquivos deste processo'): ok(m in r, 'motivo: ' + m)
    ok('Sai: Réu Fictício' in r and 'Entra: Mercado Fictício' in r, 'mostra quem sai e quem entra')
    ok({i: C(i) for i in antes} == antes, 'a prévia não grava nada')
    t.uncheck('[data-cp="k8"]'); ok(t.inner_text('#cp-ok') == 'Corrigir 2 processos', 'desmarcar tira da correção')
    t.screenshot(path=os.path.join(os.environ.get('FOTOS', '.'), 'corrigir_clientes.png'))
    t.click('#cp-ok'); ok(F.esperar(t, "document.querySelector('#cp-st').innerText.includes('Pronto')", 15000), 'grava')
    ok(C('k1')['clientes'] == ['c1', 'c3'] and C('k2')['clientes'] == ['c1'], 'clientes certos')
    ok(all({k: v for k, v in C(i).items() if k not in ('clientes', 'clientesFix')} == {k: v for k, v in antes[i].items() if k != 'clientes'} for i in ('k1', 'k2')), 'nada mais mudou no processo')
    ok(all(C(i) == antes[i] for i in ('k3', 'k4', 'k5', 'k6', 'k7', 'k8')) and len(F.listar('agTeste_clientes')) == 3, 'os outros e os cadastros intactos')
    poe(LISTA); F.esperar(t, "document.querySelector('#cp-st').innerText.includes('certos: 3')", 15000); ok('mudar: 1' in t.inner_text('#cp-st'), 'mesma lista de novo: só o que faltou')
    F.gravar('agTeste_casos/k2', dict(C('k2'), clientes=['c1', 'c3'])); F.esperar(t, "__agenda.D().casos.find(k => k.id === 'k2').clientes.length === 2", 10000)
    t.click('#cp-desf'); ok(F.esperar(t, "document.querySelector('#cp-st').innerText.includes('Desfeito')", 15000), 'desfaz')
    ok(C('k1') == antes['k1'], 'volta exatamente como estava'); ok(C('k2')['clientes'] == ['c1', 'c3'], 'o que foi mexido à mão depois fica')
    ctx.close(); b.close()
ok(not erros, 'sem erros de script ' + str(erros[:3]))
print('\nResultado: %d falha(s)' % len(falhas))
sys.exit(1 if falhas else 0)
