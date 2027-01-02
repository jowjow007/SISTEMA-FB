# -*- coding: utf-8 -*-
"""v476: Organizar > "Baixar a lista dos arquivos" (todas as fichas, com o caminho de onde vieram no Drive). Dados FICTÍCIOS.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_lista.py" """
import csv, io, os, sys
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
u = F.criar_conta('chefe@exemplo.test')
F.gravar(f'users/{u}', {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': ['arquivos'], 'acesso': 'ativo', 'pixChave': 'x'})
F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'titulo': 'Rescisão', 'contraria': 'Construtora Alfa', 'clientes': ['c1']})
def arq(i, **k):
    F.gravar('arquivos/' + i, dict({'chave': 'c/c1/geral/outros/' + i, 'nome': i + '.pdf', 'tamanho': 20, 'tipo': '', 'clienteId': 'c1', 'clienteNome': 'x', 'casoId': '', 'casoTitulo': '', 'categoria': 'outros', 'obs': '',
        'enviadoPor': u, 'enviadoPorNome': 'Chefe', 'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'}, 'excluido': False, 'origem': 'portal', 'pasta': ''}, **k))
arq('a1', casoId='k1', origem='drive', obs='Do Drive: CLIENTE/Obra; centro/"a1".pdf · alterado em 01/02/2025')
arq('a2', obs='observação particular'); arq('a3', excluido=True); arq('a4', nome='-planilha.xlsx')
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    ctx = F.novo_contexto(b); F.entrar(ctx, 'chefe@exemplo.test').close()
    po = ctx.new_page(); po.on('pageerror', lambda e: erros.append(str(e))); po.goto(F.BASE + '/novo/tools/arquivos/organizar.html')
    ok(F.esperar(po, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000), 'a página abre')
    for vez in ('1ª', '2ª'):
        with po.expect_download(timeout=20000) as dl: po.click('#b-lista')
        L = list(csv.DictReader(io.StringIO(open(dl.value.path(), encoding='utf-8-sig', newline='').read()), delimiter=';')); N = {x['Nome']: x for x in L}
        ok(len(L) == 4 and dl.value.suggested_filename.startswith('arquivos-do-portal-'), vez + ' vez: traz todos, inclusive a lixeira')
    a = N['a1.pdf']; ok(a['Cliente'] == 'Maria Fictícia da Silva' and a['Processo/caso'].startswith('Prc-5') and a['Veio de'] == 'Do Drive: CLIENTE/Obra; centro/"a1".pdf · alterado em 01/02/2025' and a['Tamanho (bytes)'] == '20', 'cliente, processo, tamanho e caminho do Drive certos')
    ok(N['a3.pdf']['Lixeira'] == 'sim' and N['a2.pdf']['Veio de'] == '' and "'-planilha.xlsx" in N, 'marca a lixeira e não leva a observação particular')
    po.screenshot(path=os.path.join(os.environ.get('FOTOS', '.'), 'lista-arq.png')); ok(not erros, 'sem erros de script ' + str(erros[:2])); b.close()
sys.exit(1 if falhas else 0)
