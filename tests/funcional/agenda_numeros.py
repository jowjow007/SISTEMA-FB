# -*- coding: utf-8 -*-
"""F&B-Jur: número das atividades (Prz-, Tar-, Aud-, Com-), v474. Dados FICTÍCIOS, regras reais.
Uso (de dentro de tests/): AGENDA=novo/tools firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_numeros.py" """
import io, os, re, sys, tempfile
AG = os.environ.get('AGENDA', 'novo/tools') + '/agenda-teste/'
os.environ['IFRAME_OK'] = '/tools/agenda-teste/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
FT = os.environ.get('FOTOS') or tempfile.mkdtemp(); falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': []})
F.gravar('agTeste_casos/caso_x', {'tipo': 'caso', 'seq': 1, 'titulo': 'Caso Fictício', 'clientes': [], 'numero': '', 'status': 'ativo', 'responsavel': U['chefe'], 'etiquetas': [], 'criadoEm': '2026-01-01'})
import datetime
hoje = datetime.date.today().isoformat()
def at(i, tipo, tit, criado, data=hoje, **k):
    F.gravar('agTeste_atividades/' + i, dict({'tipo': tipo, 'titulo': tit, 'data': data, 'hora': '', 'prioridade': 'Baixa', 'descricao': '', 'concluida': False, 'concluidaEm': None, 'coluna': 'A Fazer', 'casoId': 'caso_x', 'responsavel': U['chefe'],
        'etiquetas': [], 'checklist': [], 'comentarios': [], 'historico': [], 'paiId': None, 'pubId': None, 'criadoPor': U['chefe'], 'criadoEm': criado}, **k))
at('p1', 'prazo', 'Prazo um', '2026-01-01T10:00:00Z'); at('t1', 'tarefa', 'Tarefa dois', '2026-01-02T10:00:00Z', paiId='p1'); at('velha', 'tarefa', 'Tarefa antiga', '2025-01-01T10:00:00Z', data='2025-02-01', concluida=True, concluidaEm='2025-02-01T10:00:00Z')
at('aud', 'audiencia', 'Audiência três', '2026-01-03T10:00:00Z'); at('dup', 'tarefa', 'Cópia', '2026-01-02T10:00:00Z', duplicadaDe='t1', concluida=True, concluidaEm='2025-02-01T10:00:00Z')
for i in range(900): at('m%d' % i, 'tarefa', 'Massa %d' % i, '2026-02-01T10:00:%02dZ' % (i % 60), data='2025-03-01', concluida=i > 70, concluidaEm='2025-03-01T10:00:00Z' if i > 70 else None) if i < 450 else None
F.subir_site()
def ler():   # o F.listar traz só a primeira página; aqui são centenas
    r, tk = {}, ''
    while True:
        j = requests.get(f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents/agTeste_atividades', params={'pageSize': 300, 'pageToken': tk}, headers={'Authorization': 'Bearer owner'}).json()
        for d in j.get('documents', []): r[d['name'].split('/')[-1]] = {k: F.fs_py(v) for k, v in d.get('fields', {}).items()}
        tk = j.get('nextPageToken')
        if not tk: return r
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    def pessoa(k):
        ctx = F.novo_contexto(b); pg = F.entrar(ctx, k + '@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(F.BASE + '/' + AG + 'index.html'); F.esperar(a, "document.querySelector('#pag h1') && window.__fbjur.PRONTO", 20000); a.wait_for_timeout(1200); pg.close(); return a
    a = pessoa('chefe')
    X0 = ler(); ok(not any(v.get('seq') for v in X0.values()), 'antes de o administrador numerar, nada recebe número')
    a.evaluate("document.getElementById('t-num-at').click()"); F.esperar(a, "!document.getElementById('na-ok').disabled", 20000)
    ok('454 atividades' in a.inner_text('#na-st'), 'conta todas, sem a cópia antiga: ' + a.inner_text('#na-st')); a.screenshot(path=FT + '/num-1.png')
    a.click('#na-ok'); F.esperar(a, "document.getElementById('na-st').textContent.indexOf('Pronto') >= 0", 30000); a.click('#na-c'); a.wait_for_timeout(900)
    X = ler(); sq = [v['seq'] for v in X.values() if v.get('seq')]
    ok(sorted(sq) == list(range(1, 455)) and not X['dup'].get('seq'), 'números de 1 a 454, sem repetir nem pular')
    ok([X[k]['seq'] for k in ('velha', 'p1', 't1', 'aud')] == [1, 2, 3, 4], 'na ordem de criação')
    ok(all({c: w for c, w in v.items() if c != 'seq'} == X0[k] for k, v in X.items()) and len(X) == len(X0), 'nada mais mudou em nenhuma atividade')
    ok(a.evaluate("document.getElementById('t-num-at').style.display") == 'none', 'o botão some')
    def buscar(q):
        a.keyboard.press('Escape'); a.evaluate("document.querySelectorAll('.menu').forEach(x => x.remove())"); a.click('#f-busca'); a.fill('#m-busca', q); a.wait_for_timeout(1400)
        return a.evaluate("[...document.querySelectorAll('#principal .linha')].map(x => x.getAttribute('data-id'))")
    x = a.inner_text('#principal').lower(); ok('tar-3' in x and 'prz-2' in x, 'a lista mostra os números')
    ok(buscar('Tar-3') == ['t1'], 'busca Tar-3'); ok(buscar('prazo 2') == ['p1'], 'busca "prazo 2"'); a.screenshot(path=FT + '/num-2.png')
    ok(buscar('tar 1') == ['velha'], 'tarefa antiga e concluída aparece pelo número')
    ok('aud' in buscar('4'), 'só o número também acha'); ok(buscar('Audiência três') == ['aud'], 'busca por título continua')
    ok(buscar('Tar-99999') == [], 'número que não existe: nada')
    buscar(''); a.evaluate("__fbjur.abrirDetalhe('t1')"); a.wait_for_timeout(400); ok('Tar-3' in a.inner_text('#fundo-det h2'), 'número no alto da atividade'); a.screenshot(path=FT + '/num-3.png')
    a.evaluate("__fbjur.abrirDetalhe('p1')"); a.wait_for_timeout(400); ok('Tar-3' in a.inner_text('#fundo-det .aba'), 'número na tarefa dentro do prazo')
    a.click('#fundo-det .m-topo [data-kebab]'); a.click('text=Duplicar'); a.wait_for_timeout(2500); X = ler(); c = [v for v in X.values() if '(cópia)' in v['titulo']]
    ok(len(c) == 1 and c[0].get('seq') == 455, 'duplicada recebe número novo: %s' % [v.get('seq') for v in c])
    # duas pessoas criando ao mesmo tempo
    n = pessoa('ana'); JS = """(pre) => { for (let i = 0; i < 6; i++){ const J = window.__fbjur; J.D.atividades.push({id: pre + i, tipo:'tarefa', titulo: pre + i, data:J.HOJE, hora:'', casoId:'caso_x', descricao:'', etiquetas:[], concluida:false, concluidaEm:null, coluna:'A Fazer', prioridade:'Baixa', paiId:null, checklist:[], comentarios:[], historico:[], responsavel:J.EU, criadoPor:J.EU, criadoEm:new Date().toISOString(), pubId:null}); } window.__fbjur.salvar(); }"""
    a.evaluate(JS, 'chefeN'); n.evaluate(JS, 'anaN')
    for _ in range(30):
        a.wait_for_timeout(700); n.wait_for_timeout(100); X = ler(); nv = [v.get('seq') for k, v in X.items() if re.match('chefeN|anaN', k)]
        if all(nv): break
    ok(len(nv) == 12 and all(nv) and sorted(nv) == list(range(456, 468)), 'duas pessoas ao mesmo tempo: 12 números sem repetir %s' % sorted(x or 0 for x in nv))
    n.evaluate("(function(){ const x = __fbjur.achar('atividades', 'anaN0'); x.titulo = 'mudou'; return __fbjur.salvar(); })()"); n.wait_for_timeout(900); y = ler()['anaN0']; ok(y['titulo'] == 'mudou' and y.get('seq') in nv, 'editar depois não perde o número')


    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3])); b.close()
print('\nRESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
