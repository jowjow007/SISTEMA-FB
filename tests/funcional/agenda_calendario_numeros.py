# -*- coding: utf-8 -*-
"""Agenda em calendário: número das atividades (Prz-, Tar-, Aud-, Com-), v475. Dados FICTÍCIOS, regras reais.
Uso (de dentro de tests/): AGENDA=novo/tools firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_calendario_numeros.py" """
import io, os, re, sys, tempfile
AG = os.environ.get('AGENDA', 'novo/tools') + '/agenda/'
os.environ['IFRAME_OK'] = '/tools/agenda/'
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
at('p1', 'prazo', 'Prazo um', '2026-01-01T10:00:00Z', seq=2); at('t1', 'tarefa', 'Tarefa dois', '2026-01-02T10:00:00Z', paiId='p1', seq=3); at('velha', 'tarefa', 'Tarefa antiga', '2025-01-01T10:00:00Z', data='2025-02-01', seq=1, concluida=True, concluidaEm='2025-02-01T10:00:00Z')
at('aud', 'audiencia', 'Audiência três', '2026-01-03T10:00:00Z', seq=4, responsavel=U['ana']); at('dup', 'tarefa', 'Cópia', '2026-01-02T10:00:00Z', duplicadaDe='t1', concluida=True, concluidaEm='2025-02-01T10:00:00Z')
at('sem', 'tarefa', 'Sem número', '2026-01-04T10:00:00Z')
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
    ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
    a = ctx.new_page(); a.set_default_timeout(8000); a.set_viewport_size({'width': 1366, 'height': 850}); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(F.BASE + '/' + AG + 'index.html')
    F.esperar(a, "document.querySelectorAll('#ag-lista .ag').length >= 3", 20000); pg.close()
    x = a.inner_text('#ag-lista'); ok('Prz-2' in x and 'Tar-3' in x and 'Aud-4' not in x, 'a lista do dia mostra o número (e só a agenda de quem olha)')
    ok(a.evaluate("document.querySelectorAll('#ag-lista [data-id=sem] .cod').length") == 0, 'sem número: nada aparece no lugar'); a.screenshot(path=FT + '/cal-1.png')
    a.click('#v-sem'); a.wait_for_timeout(500); ok('Tar-3' in a.inner_text('#c-corpo'), 'a semana mostra o número'); a.screenshot(path=FT + '/cal-2.png'); a.click('#v-mes')
    def buscar(q):
        a.fill('#q', q); a.wait_for_timeout(1500); return a.evaluate("[...document.querySelectorAll('#ag-lista .ag')].map(x => x.getAttribute('data-id'))")
    ok(buscar('Tar-3') == ['t1'], 'busca Tar-3'); ok(buscar('tar 1') == ['velha'], 'acha a antiga, de outro ano e concluída'); ok('2025' in a.inner_text('#ag-lista .ag .h'), 'mostra o ano dela'); a.screenshot(path=FT + '/cal-3.png')
    a.click('#ag-lista .ag'); a.wait_for_timeout(500); ok('Tar-1' in a.inner_text('#painel .p-cab') and 'Caso Fictício' in a.inner_text('#painel'), 'abre, com o número no alto e o processo'); a.screenshot(path=FT + '/cal-4.png')
    a.click('#painel [data-acao=concluir]'); a.wait_for_timeout(900); ok(ler()['velha']['concluida'] is False and ler()['velha'].get('seq') == 1 and 'Concluir' in a.inner_text('#painel .p-pe'), 'reabrir funciona, a tela acompanha e o número fica'); a.click('#painel [data-acao=fechar]')
    ok(buscar('Aud-4') == ['aud'], 'acha a de outra pessoa pelo número'); ok(buscar('4') and 'aud' in buscar('4'), 'só o número também acha'); ok(buscar('tar-9999') == [] and 'Nenhuma atividade' in a.inner_text('#ag-sub'), 'número que não existe: avisa')
    ok(buscar('Prazo um') == ['p1'], 'busca por título continua'); buscar('')
    def criar(tipo, tit, **k):
        a.click('#b-criar'); a.click('#m-criar [data-k="%s"]' % tipo); a.fill('#f-tit', tit)
        for s, v in k.items(): a.fill('#' + s.replace('_', '-'), v)
        a.click('#painel [data-f=salvar]'); a.wait_for_timeout(2500)
    criar('tarefa', 'Antes do contador'); v = [x for x in ler().values() if x['titulo'] == 'Antes do contador']
    ok(len(v) == 1 and not v[0].get('seq'), 'antes de o administrador numerar: cria normalmente, sem número'); a.click('#painel [data-acao=fechar]')
    F.gravar('agTeste_contadores/atv', {'n': 4})
    criar('tarefa', 'Nova tarefa'); v = [x for x in ler().values() if x['titulo'] == 'Nova tarefa']
    ok(len(v) == 1 and v[0].get('seq') == 5, 'tarefa criada aqui recebe o próximo número'); ok('Tar-5' in a.inner_text('#painel .p-cab'), 'e ele aparece sozinho na tela')
    a.click('#painel [data-acao=editar]'); a.fill('#f-tit', 'Nova tarefa mudada'); a.click('#painel [data-f=salvar]'); a.wait_for_timeout(1800); v = [x for x in ler().values() if x['titulo'] == 'Nova tarefa mudada']
    ok(len(v) == 1 and v[0].get('seq') == 5, 'editar não muda o número'); a.click('#painel [data-acao=fechar]')
    criar('reuniao', 'Novo compromisso fictício', f_ini='10:00', f_fim='11:00', f_link='https://exemplo.test/sala'); v = [x for x in ler().values() if x['titulo'] == 'Novo compromisso fictício']; ok(len(v) == 1 and v[0].get('seq') == 6, 'reunião também'); a.click('#painel [data-acao=fechar]')
    a.set_viewport_size({'width': 390, 'height': 844}); a.wait_for_timeout(600); ok(a.evaluate('document.documentElement.scrollWidth <= innerWidth'), 'no celular, sem rolagem para o lado'); a.screenshot(path=FT + '/cal-5.png', full_page=True)
    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3])); b.close()
print('\nRESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
