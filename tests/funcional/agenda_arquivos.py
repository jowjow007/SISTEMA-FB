# -*- coding: utf-8 -*-
"""v379: botão "Arquivos" na Agenda (ficha do processo e do cliente) abre a pasta na aba Arquivos dos clientes,
só para quem tem essa aba. Pessoas e dados fictícios, regras reais.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/agenda_arquivos.py"
"""
import io, os, sys
os.environ['IFRAME_OK'] = '/tools/agenda-teste/,/tools/arquivos/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + ('' if c or not det else '  [' + str(det)[:300] + ']'), flush=True)
    if not c: falhas.append(m)

requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
dados = {'chefe': ('Chefe Fictício', 'admin', ['agenda-teste', 'arquivos']), 'ana': ('Ana Fictícia', 'membro', ['agenda-teste', 'arquivos']),
         'beto': ('Beto Fictício', 'membro', ['agenda-teste'])}
for k, (nome, role, tabs) in dados.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar(f'organograma/{U[k]}', {'nome': nome})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('tabs/arquivos', {'label': 'Arquivos dos clientes', 'url': 'tools/arquivos/index.html', 'order': 58})
F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12, 'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'})
F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'titulo': 'Ação de cobrança', 'clientes': ['c1'], 'contraria': 'Banco Fictício', 'numero': '50012345620268130702',
    'tribunal': 'TJMG', 'orgao': '1ª Vara Fictícia', 'area': 'Cível', 'fase': 'Inicial', 'responsavel': U['ana'], 'status': 'ativo', 'valor': '', 'obs': '', 'etiquetas': [],
    'criadoEm': '2026-01-03T10:00:00Z'})
F.gravar('arquivos/x1', {'chave': 'c/c1/k1/peticoes/20261201-100000-abcdef-inicial.pdf', 'nome': 'inicial.pdf', 'tamanho': 10, 'tipo': 'application/pdf', 'clienteId': 'c1',
    'clienteNome': 'Maria Fictícia da Silva', 'casoId': 'k1', 'casoTitulo': 'Prc-5', 'categoria': 'peticoes', 'obs': '', 'enviadoPor': U['ana'], 'enviadoPorNome': 'Ana Fictícia',
    'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'}, 'excluido': False, 'origem': 'portal', 'pasta': ''})
F.subir_site()
URL_AG = F.BASE + '/tools/agenda-teste/index.html'

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    erros = []

    def agenda(quem):
        ctx = F.novo_contexto(b)
        pg = F.entrar(ctx, f'{quem}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        t = ctx.new_page(); t.on('dialog', F.aceitar); t.on('pageerror', lambda e: erros.append(quem + ': ' + str(e)))
        t.goto(URL_AG); F.esperar(t, "document.querySelector('#pag h1')", 20000)
        F.esperar(t, "window.__agenda && (__agenda.D().casos || []).some(k => k.id === 'k1') && (__agenda.D().clientes || []).some(c => c.id === 'c1')", 20000); t.wait_for_timeout(800)
        return ctx, pg, t

    print('\n[Ana: membro com a aba Arquivos]')
    ctx, pg, t = agenda('ana')
    t.evaluate("__agenda.abrirCaso('k1')")
    ok(F.esperar(t, "!!document.querySelector('#fundo-caso #k-arq')", 10000), 'ficha do processo mostra o botão Arquivos')
    with ctx.expect_page() as nova:
        t.click('#k-arq')
    a = nova.value; a.on('pageerror', lambda e: erros.append('arquivos: ' + str(e)))
    ok('cli=c1' in a.url and 'caso=k1' in a.url, 'fora do portal: abre a aba Arquivos com o cliente e o processo', a.url)
    ok(F.esperar(a, "document.querySelector('.ficha-proc') && document.querySelector('.ficha-proc').innerText.includes('Banco Fictício') && document.querySelectorAll('.arq').length === 1", 25000),
       'Arquivos abre direto dentro do processo (ficha + arquivo)', a.inner_text('body')[:300] if a else '')
    a.close()
    t.evaluate("__agenda.abrirCaso('k1', 'dados')"); t.click('#fundo-caso [data-cli="c1"]')
    ok(F.esperar(t, "!!document.querySelector('#cl-arq')", 10000), 'ficha do cliente também mostra o botão Arquivos')
    # dentro do portal: a Agenda pede ao portal, que troca para a aba Arquivos e abre o processo
    pg.evaluate("window.postMessage({fbAbrirArquivos: {cli: 'c1', caso: 'k1'}}, location.origin)")
    ok(F.esperar(pg, "(function(){ const f = [...document.querySelectorAll('iframe')].find(x => (x.getAttribute('src') || '').includes('tools/arquivos')); if (!f || !f.offsetParent) return false;"
                     " try { const d = f.contentDocument; return !!d.querySelector('.ficha-proc') && d.querySelector('.ficha-proc').innerText.includes('Banco Fictício'); } catch (e) { return false; } })()", 30000),
       'no portal: troca para a aba Arquivos já dentro do processo')
    ctx.close()

    print('\n[v395: planilha dos clientes na tela Clientes]')
    ctx, pg, t = agenda('ana')
    t.click('#subnav [data-sub="clientes"]'); F.esperar(t, "!!document.querySelector('#c-novo')", 10000)
    ok(t.query_selector('#c-csv') is None, 'membro não vê o botão de baixar a planilha')
    ctx.close()
    ctx, pg, t = agenda('chefe')
    t.click('#subnav [data-sub="clientes"]')
    ok(F.esperar(t, "(function(){ const b = document.querySelector('#c-csv'), n = document.querySelector('#c-novo'); return !!b && !!n && b.nextElementSibling === n; })()", 10000),
       'admin vê o botão de baixar ao lado do + vermelho')
    with t.expect_download() as dl:
        t.click('#c-csv')
    caminho = dl.value.path(); txt = open(caminho, encoding='utf-8-sig', newline='').read()
    linhas = txt.split('\r\n'); cab = linhas[0].split(';')
    ok(dl.value.suggested_filename.startswith('clientes-conferencia-') and cab[:3] == ['Código', 'Nome', 'Perfil'] and 'Processos ativos' in cab, 'planilha com cabeçalho certo', cab)
    lm = [l for l in linhas if 'Maria Fictícia da Silva' in l]
    ok(len(lm) == 1 and lm[0].startswith('Cli-12;') and lm[0].split(';')[cab.index('Processos')] == '1' and lm[0].split(';')[cab.index('Id interno')] == 'c1', 'linha do cliente com código, processos e id', lm)
    ctx.close()

    print('\n[v454: planilha dos processos na tela Processos do /novo/]')
    F.gravar('agTeste_clientes/c2', {'nome': 'Banco Fictício; "Filial"', 'seq': 13, 'tipo': 'PJ', 'perfil': 'contato', 'astreaId': '6259000000000001', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'})
    F.gravar('agTeste_casos/k2', {'tipo': 'caso', 'seq': 6, 'titulo': 'Caso arquivado', 'clientes': ['c1', 'c2', 'sumiu'], 'contraria': '', 'numero': '', 'area': 'Cível', 'responsavel': U['ana'],
        'status': 'arquivado', 'valor': '', 'obs': '', 'etiquetas': [], 'astreaId': '6259000000000009', 'criadoEm': '2026-01-04T10:00:00Z'})
    F.gravar(f"users/{U['ana']}", dict(F.ler(f"users/{U['ana']}"), versaoNova=True))   # versão nova liberada para ela
    for quem in ('ana', 'chefe'):
        ctx, pg, t = agenda(quem)
        t.goto(F.BASE + '/novo/tools/agenda-teste/index.html')
        F.esperar(t, "window.__agenda && (__agenda.D().casos || []).some(k => k.id === 'k2') && (__agenda.D().clientes || []).some(c => c.id === 'c2')", 20000); t.wait_for_timeout(800)
        t.click('#subnav [data-sub="processos"]'); F.esperar(t, "!!document.querySelector('#k-novo')", 10000)
        if quem == 'ana':
            ok(t.query_selector('#k-csv') is None, 'membro não vê o botão'); ctx.close(); continue
        with t.expect_download() as dl:
            t.click('#k-csv')
        import csv as _csv
        L = list(_csv.reader(open(dl.value.path(), encoding='utf-8-sig', newline=''), delimiter=';')); c = L[0]
        ok(dl.value.suggested_filename.startswith('processos-conferencia-') and len(L) == 3 and all(len(l) == len(c) for l in L), 'baixa todos, inclusive o arquivado', L)
        l1, l2 = dict(zip(c, L[1])), dict(zip(c, L[2]))
        ok(l1['Código'] == 'Prc-5' and l1['Número'] == '5001234-56.2026.8.13.0702' and l1['Clientes'] == 'Maria Fictícia da Silva' and l1['Parte contrária'] == 'Banco Fictício' and l1['Id interno'] == 'k1', 'linha do processo certa', l1)
        ok(l2['Clientes'] == 'Maria Fictícia da Silva | Banco Fictício; "Filial" | ?' and l2['Astrea dos clientes'] == '- | 6259000000000001 | ?' and l2['Ids dos clientes'] == 'c1 | c2 | sumiu' and l2['Código no Astrea'] == '6259000000000009', 'todos os clientes do caso, com os códigos', l2)
        ctx.close()

    print('\n[Beto: membro sem a aba Arquivos]')
    ctx, pg, t = agenda('beto')
    t.evaluate("__agenda.abrirCaso('k1')")
    F.esperar(t, "!!document.querySelector('#fundo-caso')", 10000)
    ok(t.query_selector('#k-arq') is None, 'ficha do processo sem o botão Arquivos')
    t.evaluate("__agenda.abrirCaso('k1', 'dados')"); t.click('#fundo-caso [data-cli="c1"]'); t.wait_for_timeout(500)
    ok(t.query_selector('#cl-arq') is None, 'ficha do cliente sem o botão Arquivos')
    msgs = []
    pg.on('dialog', lambda d: msgs.append(d.message))   # F.entrar já aceita o aviso
    pg.evaluate("window.postMessage({fbAbrirArquivos: {cli: 'c1', caso: 'k1'}}, location.origin)")
    pg.wait_for_timeout(1500)
    ok(any('não tem acesso' in m for m in msgs), 'pedido forçado ao portal é recusado com aviso', msgs)
    a = ctx.new_page(); a.goto(F.BASE + '/tools/arquivos/index.html?cli=c1&caso=k1')
    ok(F.esperar(a, "document.getElementById('gate').innerText.includes('não está liberada')", 20000), 'endereço direto da aba Arquivos continua barrado', a.inner_text('#gate'))
    ctx.close()
    b.close()

ok(not erros, 'sem erros de script', erros[:4])
# a aba Arquivos chama o Worker real (saúde/links); o navegador de teste aborta esses pedidos e aqui não há Worker local
outros = [u for u in F.pedidos_producao if not u.startswith('https://portal-fb-arquivos.jowjow07.workers.dev/')]
ok(not outros, 'nenhum pedido a outros servidores de produção', outros[:5])
print('\nResultado: %d falha(s)' % len(falhas))
for f in falhas: print('  -', f)
sys.exit(1 if falhas else 0)
