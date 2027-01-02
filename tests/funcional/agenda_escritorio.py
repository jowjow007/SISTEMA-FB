# -*- coding: utf-8 -*-
"""Agenda: agenda do escritório no Google sempre ligada (v476). Dados FICTÍCIOS; o Worker é simulado aqui.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_escritorio.py" """
import datetime, io, json, os, sys, tempfile
os.environ['IFRAME_OK'] = '/novo/tools/agenda/'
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
    F.gravar(f'perfis/{U[k]}', {'displayName': nome})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': []})
hoje = datetime.date.today().isoformat()
def at(i, tit, resp):
    F.gravar('agTeste_atividades/' + i, {'tipo': 'audiencia', 'titulo': tit, 'data': hoje, 'hora': '10:00', 'horaFim': '11:00', 'descricao': '', 'modalidade': 'presencial', 'local': 'Fórum Fictício', 'concluida': False, 'casoId': '', 'responsavel': U[resp], 'criadoPor': U['chefe'], 'participantes': [], 'historico': [], 'google': {'id': 'g_' + i, 'dono': U['chefe'], 'cal': 'escritorio'}})
at('a_dela', 'Audiência da Ana', 'ana'); at('a_outra', 'Audiência do Chefe', 'chefe')
def ev(i, tit, h, fb=None):
    e = {'id': i, 'iCalUID': i, 'summary': tit, 'start': {'dateTime': f'{hoje}T{h}:00:00-03:00'}, 'end': {'dateTime': f'{hoje}T{h}:30:00-03:00'}}
    if fb: e['extendedProperties'] = {'private': {'fbId': fb}}
    return e
EV = {e['id']: e for e in (ev('ger', 'Reunião geral fictícia', '09'), ev('g_a_dela', 'Audiência: Audiência da Ana', '10', 'a_dela'), ev('g_a_outra', 'Audiência: Audiência do Chefe', '10', 'a_outra'))}
modo = {'v': 'falta'}; pedidos = []; google = []
def worker(admin):
    def h(route):
        r = route.request; cab = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization'}
        if r.method == 'OPTIONS': route.fulfill(status=204, headers=cab); return
        c = json.loads(r.post_data); pedidos.append(c); s, j = 200, {'ok': True}
        if modo['v'] == 'caiu': s, j = 502, {'error': 'fora do ar'}
        elif modo['v'] == 'falta': j = dict({'ligada': False}, **({'admin': True, 'motivo': 'nao-compartilhada', 'robo': 'robo@ficticio.test'} if admin else {}))
        elif c['acao'] == 'listar': j = {'ligada': True, 'nome': 'AGENDA FICTÍCIA', 'agenda': 'x@group.calendar.google.com', 'escreve': True, 'exclui': admin, 'itens': list(EV.values())}
        elif c['acao'] == 'criar': j = {'id': 'novo1'}; EV['novo1'] = dict(c['evento'], id='novo1', extendedProperties={'private': {'fbId': c['evento']['fbId']}})
        elif c['acao'] == 'alterar': j = {'id': c['id']}
        elif c['acao'] == 'excluir': EV.pop(c['id'], None)
        route.fulfill(status=s, headers=cab, content_type='application/json', body=json.dumps(j))
    return h
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    def pessoa(k):
        ctx = F.novo_contexto(b); ctx.route('https://portal-fb-push.jowjow07.workers.dev/agenda', worker(k == 'chefe'))
        ctx.route('https://accounts.google.com/**', lambda r: (google.append(r.request.url), r.abort()))
        pg = F.entrar(ctx, k + '@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        a = ctx.new_page(); a.on('dialog', lambda d: d.accept()); a.on('pageerror', lambda e: erros.append(str(e))); abrir(a); pg.close(); return a
    def abrir(a): a.goto(F.BASE + '/novo/tools/agenda/index.html'); F.esperar(a, "document.querySelector('#grade .chip')", 20000); a.wait_for_timeout(1200)
    tela = lambda a: a.inner_text('#grade')
    bot = lambda a: a.inner_text('#b-google-t')
    n = pessoa('ana'); c = pessoa('chefe')
    ok(bot(n) == 'Conectar Google Agenda', 'antes de ligar: equipe vê a tela de sempre')
    c.click('#b-google'); m = c.inner_text('#m-google'); ok('Falta compartilhar' in m and 'Copiar o e-mail do robô' in m, 'administrador vê o que falta')
    c.screenshot(path=FT + '/of-falta.png')
    modo['v'] = 'on'; c.click('[data-gm=conferir]'); c.wait_for_timeout(1200); ok(bot(c) == 'Agenda do escritório ligada', '"Conferir de novo" liga na hora')
    abrir(n); ok(bot(n) == 'Agenda do escritório ligada' and 'Reunião geral fictícia' in tela(n), 'equipe entra e a agenda já está lá')
    t = tela(n); ok(t.count('Audiência da Ana') == 1, 'item do portal que também está no Google aparece uma vez só'); ok(t.count('Audiência do Chefe') == 1, 'audiência de outra pessoa aparece pela agenda do escritório')
    n.screenshot(path=FT + '/of-ligada.png')
    modo['v'] = 'caiu'; n.evaluate('ofListar()'); n.wait_for_timeout(700); ok('Reunião geral fictícia' in tela(n), 'serviço fora do ar: o que estava na tela fica'); modo['v'] = 'on'
    n.evaluate("abrirDetalhe('g:escritorio:ger')"); n.wait_for_timeout(400); ok(n.locator('#painel [data-acao=excluir]').count() == 0, 'equipe não exclui evento feito no Google'); n.keyboard.press('Escape')
    n.click('#b-google'); ok('sempre ligada' in n.inner_text('#m-google') and 'Conectar também' in n.inner_text('#m-google') and 'Desconectar' not in n.inner_text('#m-google'), 'menu: escritório sempre ligada, a minha é opcional'); n.screenshot(path=FT + '/of-menu.png')
    n.click('[data-gcal=escritorio]'); n.wait_for_timeout(500); ok('Reunião geral fictícia' not in tela(n), 'dá para esconder'); n.click('[data-gcal=escritorio]'); n.wait_for_timeout(500); ok('Reunião geral fictícia' in tela(n), 'e mostrar de novo'); n.keyboard.press('Escape')
    # criar
    n.evaluate("abrirForm('reuniao')"); n.wait_for_timeout(300); ok(n.input_value('#f-gcal') == '', 'reunião nova não manda nada ao Google sem escolher')
    n.fill('#f-tit', 'Reunião nova fictícia'); n.select_option('#f-gcal', 'escritorio'); n.select_option('#f-gera', 'meet'); n.wait_for_timeout(200)
    ok('Jitsi' in n.inner_text('#f-of-dica') and n.input_value('#f-gcal') == 'escritorio', 'avisa que esta agenda não cria Google Meet'); n.screenshot(path=FT + '/of-form.png')
    n.click('[data-f=salvar]'); n.wait_for_timeout(2000)
    X = dict(F.listar('agTeste_atividades'))
    novo = [v for v in X.values() if v.get('titulo') == 'Reunião nova fictícia']
    ok(len(novo) == 1 and novo[0]['google']['cal'] == 'escritorio' and novo[0]['google']['id'] == 'novo1' and 'meet.jit.si' in novo[0]['link'], 'salva no portal e na agenda do escritório')
    ok('Ana Fictícia' in [q for q in pedidos if q['acao'] == 'criar'][0]['evento']['description'], 'o evento diz quem é o responsável')
    # alterar: a dona do item é o chefe no Google, mas a responsável pode
    n.evaluate("abrirForm('audiencia', achar('a_dela'))"); n.wait_for_timeout(300); ok(n.input_value('#f-gcal') == 'escritorio', 'edição já vem com a agenda certa')
    n.fill('#f-tit', 'Audiência mudada'); n.click('[data-f=salvar]'); n.wait_for_timeout(1800)
    q = [x for x in pedidos if x['acao'] == 'alterar']; ok(len(q) == 1 and q[0]['id'] == 'g_a_dela' and 'mudada' in q[0]['evento']['summary'], 'alteração vai para o mesmo evento')
    n.evaluate("abrirForm('audiencia', achar('a_dela'))"); n.wait_for_timeout(300); n.select_option('#f-gcal', ''); n.click('[data-f=salvar]'); n.wait_for_timeout(1800)
    ok([x['id'] for x in pedidos if x['acao'] == 'excluir'] == ['g_a_dela'] and 'Audiência mudada' in tela(n), '"Não enviar": sai do Google e fica no portal')
    c.click('#b-google') if c.locator('#m-google.on').count() else None
    abrir(c); c.evaluate("abrirDetalhe('g:escritorio:ger')"); c.wait_for_timeout(400); c.click('#painel [data-acao=excluir]'); c.wait_for_timeout(900); ok('ger' not in EV and 'Reunião geral fictícia' not in tela(c), 'administrador exclui evento do Google')
    c.set_viewport_size({'width': 390, 'height': 800}); c.wait_for_timeout(400); c.screenshot(path=FT + '/of-celular.png')
    ok(not google, 'em nenhum momento o Google pediu para entrar'); ok(not erros, 'sem erro de script: ' + '; '.join(erros)[:300])
print('TUDO CERTO' if not falhas else str(len(falhas)) + ' FALHA(S): ' + '; '.join(falhas)); sys.stdout.flush(); os._exit(1 if falhas else 0)
