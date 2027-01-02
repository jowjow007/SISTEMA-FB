# -*- coding: utf-8 -*-
"""v477: Trazer do Drive "tudo de uma vez": cliente + pastas sem cliente, 2ª pasta (nomes longos), recomeçar sozinho, continuar
depois de fechar a aba e a aba "Outras pastas" em Arquivos. Worker simulado; dados FICTÍCIOS.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_trazer_tudo.py" """
import io, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m, x=''):
    print(('  OK   ' if c else '  FALHA ') + m + ('' if c else ' ' + str(x)), flush=True)
    if not c: falhas.append(m)
DOCS = f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents'
def todos():
    r = requests.get(DOCS + '/arquivos?pageSize=300', headers={'Authorization': 'Bearer owner'}).json().get('documents', [])
    return [{k: list(v.values())[0] for k, v in d['fields'].items()} for d in r]
def doc(c): return requests.get(f'{DOCS}/{c}', headers={'Authorization': 'Bearer owner'}).json().get('fields', {})
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {}
for k, role in (('chefe', 'admin'), ('ana', 'membro')):
    U[k] = F.criar_conta(k + '@exemplo.test')
    F.gravar('users/' + U[k], {'email': k + '@exemplo.test', 'displayName': k, 'role': role, 'tabs': ['arquivos'], 'acesso': 'ativo', 'pixChave': 'x'})
F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
F.gravar('arquivosIndice/clientes', {'c': {'outro': [7, 70]}})
def a(c, **k): return dict({'c': c, 't': 4, 'm': 1700000000, 'cat': 'outros'}, **k)
base = {'google': [], 'grandes': [], 'lixo': 0}
PL = {'versao': 1, 'gerado': '2027-01-02T10:00:00', 'raiz': '01. TESTE', 'raiz2': 'LONGOS', 'pastas': [
    dict(base, pasta='MARIA', astrea={'codigo': '', 'nome': 'Maria Fictícia da Silva', 'doc': ''}, arquivos=[a('1. X/MARIA/PROVAS/a.pdf', o='MARIA/PROVAS/a.pdf'), a('P0/curto.pdf', o='MARIA/PROVAS/nome muito comprido.pdf', z=1)]),
    dict(base, pasta='MKT', astrea={'nome': ''}, virt={'id': 'esc_aaaa1111', 'nome': 'MARKETING', 'grupo': 'escritorio'}, google=['g'], arquivos=[a('1. X/MKT/ARTES/b.png', o='MKT/ARTES/b.png'), a('1. X/MKT/c.png', o='MKT/c.png')]),
    dict(base, pasta='ANTIGO', astrea={'nome': ''}, virt={'id': 'esc_bbbb2222', 'nome': 'JOÃO ANTIGO', 'grupo': 'antigo'}, arquivos=[a('1. X/ANTIGO/d.pdf', o='ANTIGO/d.pdf'), a('1. X/ANTIGO/falha.pdf', o='ANTIGO/falha.pdf')])]}
F.subir_site()
PASTAS_JS = """async () => { const r = await navigator.storage.getDirectory();
  const por = async (raiz, cam) => { const ps = cam.split('/'), nm = ps.pop(); let d = await r.getDirectoryHandle(raiz, {create:true}); for (const p of ps) d = await d.getDirectoryHandle(p, {create:true});
    const w = await (await d.getFileHandle(nm, {create:true})).createWritable(); await w.write('abcd'); await w.close(); };
  for (const c of ['MARIA/PROVAS/a.pdf','MKT/ARTES/b.png','MKT/c.png','ANTIGO/d.pdf','ANTIGO/falha.pdf']) await por('01. TESTE', '1. X/' + c);
  await por('LONGOS', 'P0/curto.pdf'); }"""
INI = "window.__esperaVolta = 1500; window.showDirectoryPicker = async o => (await navigator.storage.getDirectory()).getDirectoryHandle(o.id === 'drive-fb2' ? 'LONGOS' : '01. TESTE');"
modo = {'falha': 1, 'caiu': False}; enviados = []
def worker(route):
    q = route.request; cab = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
    if q.method == 'OPTIONS': return route.fulfill(status=204, headers=cab)
    if '/enviar' in q.url:
        if 'falha.pdf' in q.url and modo['falha'] > 0:
            modo['falha'] -= 1; return route.fulfill(status=400, headers=cab, body='{"error":"Nome inválido (teste)"}')
        enviados.append(q.url); return route.fulfill(status=200, headers=cab, body='{"tamanho":4}')
    route.fulfill(status=200, headers=cab, body='{"ok":true}')
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    ctx = F.novo_contexto(b); F.entrar(ctx, 'chefe@exemplo.test').close(); ctx.add_init_script(INI); ctx.route('https://portal-fb-arquivos.jowjow07.workers.dev/**', worker)
    def abrir():
        g = ctx.new_page(); g.on('pageerror', lambda e: erros.append(str(e))); g.on('dialog', F.aceitar); g.goto(F.BASE + '/novo/tools/arquivos/migrar.html')
        ok(F.esperar(g, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'a página abre'); return g
    pg = abrir(); pg.evaluate(PASTAS_JS)
    pg.set_input_files('#i-plano', {'name': 'p.json', 'mimeType': 'application/json', 'buffer': json.dumps(PL).encode()})
    ok(F.esperar(pg, "document.getElementById('d-plano').innerText.includes('6 arquivo(s)')", 10000), 'plano com cliente e pastas sem cliente', pg.inner_text('#d-plano'))
    pg.click('#b-pasta'); pg.wait_for_timeout(300); ok(pg.is_disabled('#b-ir'), 'só começa depois de escolher também a pasta dos nomes longos')
    pg.click('#b-pasta2'); ok(F.esperar(pg, "!document.getElementById('b-ir').disabled", 5000), 'com as duas pastas pode começar')
    pg.click('#b-ir')
    ok(F.esperar(pg, "document.getElementById('log').innerText.includes('Recomeçou sozinho')", 30000), 'o arquivo com erro faz recomeçar sozinho', pg.inner_text('#log'))
    ok(F.esperar(pg, "/Terminou: 1 enviados, 5 já estavam, 0 com erro/.test(document.getElementById('avisos').innerText)", 30000), 'na volta só manda o que faltou', pg.inner_text('#avisos'))
    T = {x['nome']: x for x in todos()}
    ok(len(T) == 6 and len(enviados) == 6, '6 fichas e 6 envios, sem repetir', (sorted(T), len(enviados)))
    ok(T.get('nome muito comprido.pdf', {}).get('clienteId') == 'c1' and T['b.png']['clienteId'] == 'esc_aaaa1111' and T['b.png']['clienteNome'] == 'MARKETING' and T['b.png']['obs'].startswith('Do Drive: MKT/ARTES/b.png'), 'nome original, cliente certo e caminho do Drive', T.get('b.png'))
    c = doc('arquivosIndice/clientes')['c']['mapValue']['fields']; n = {k: v['arrayValue']['values'][0].get('integerValue') for k, v in c.items()}
    ok(n == {'outro': '7', 'c1': '2', 'esc_aaaa1111': '2', 'esc_bbbb2222': '2'}, 'contagem por pasta, sem apagar a dos outros', n)
    pg.screenshot(path=os.path.join(os.environ.get('FOTOS', '.'), 'tudo-mig.png'), full_page=True); pg.close()
    g = abrir(); g.wait_for_timeout(800); ok(not g.is_visible('#retomar'), 'terminou tudo: não oferece continuar'); g.close()
    # fecha a aba no meio (pausado) e continua
    PL['pastas'][2]['arquivos'].append(a('1. X/ANTIGO/novo.pdf', o='ANTIGO/novo.pdf')); modo['falha'] = 0
    g = abrir(); g.set_input_files('#i-plano', {'name': 'p.json', 'mimeType': 'application/json', 'buffer': json.dumps(PL).encode()}); F.esperar(g, "document.getElementById('d-plano').innerText.includes('7 arquivo(s)')", 9000)
    g.click('#b-pasta'); g.click('#b-pasta2'); F.esperar(g, "!document.getElementById('b-ir').disabled", 5000)
    g.click('#b-ir'); ok(F.esperar(g, "document.getElementById('avisos').innerText.includes('1 com erro')", 60000), 'arquivo que não existe no Drive vira erro', g.inner_text('#log'))
    g.click('#b-pausar'); ok('Não vou recomeçar sozinho' in g.inner_text('#log'), 'Pausar cancela o recomeço'); g.close()
    g = abrir(); ok(F.esperar(g, "getComputedStyle(document.getElementById('retomar')).display !== 'none'", 8000), 'aba reaberta oferece continuar')
    g.evaluate("""async () => { let d = await (await navigator.storage.getDirectory()).getDirectoryHandle('01. TESTE'); for (const x of ['1. X','ANTIGO']) d = await d.getDirectoryHandle(x);
      const w = await (await d.getFileHandle('novo.pdf', {create:true})).createWritable(); await w.write('abcd'); await w.close(); }""")
    g.click('#b-retomar'); ok(F.esperar(g, "/Terminou: 1 enviados, 6 já estavam, 0 com erro/.test(document.getElementById('avisos').innerText)", 30000), 'continua sem escolher nada de novo', g.inner_text('#avisos') + g.inner_text('#d-retomar')); g.close()
    # membro vê a aba "Outras pastas"
    cm = F.novo_contexto(b); F.entrar(cm, 'ana@exemplo.test').close(); cm.route('https://portal-fb-arquivos.jowjow07.workers.dev/**', worker)
    m = cm.new_page(); m.on('pageerror', lambda e: erros.append(str(e))); m.goto(F.BASE + '/novo/tools/arquivos/index.html')
    ok(F.esperar(m, "document.getElementById('lista-cli').innerText.includes('Maria')", 20000) and 'MARKETING' not in m.inner_text('#lista-cli'), 'Todos mostra só clientes')
    m.click('#aba-pastas'); t = m.inner_text('#lista-cli'); ok('ESCRITÓRIO' in t and 'MARKETING' in t and 'JOÃO ANTIGO' in t and 'Maria' not in t and '3 arquivos' in t, 'Outras pastas separadas em grupos, com contagem', t)
    m.click('[data-c=esc_aaaa1111]'); ok(F.esperar(m, "document.getElementById('principal').innerText.includes('ARTES')", 10000) and 'c.png' in m.inner_text('#principal'), 'abre a pasta com as subpastas do Drive', m.inner_text('#principal'))
    m.screenshot(path=os.path.join(os.environ.get('FOTOS', '.'), 'tudo-arq.png'))
    m.click('[data-aba=todos]'); m.fill('#filtro-cli', 'market'); ok('MARKETING' in m.inner_text('#lista-cli'), 'digitar o nome acha a pasta também em Todos')
    ok(not erros, 'sem erros de script', erros[:3]); b.close()
print('Resultado:', 'FALHOU' if falhas else 'tudo certo'); sys.exit(1 if falhas else 0)
