# -*- coding: utf-8 -*-
"""v410: (1) Agenda › ficha do processo › aba "Tribunal (CNJ)" com os andamentos do DataJud (Worker simulado) e
(2) Assistente IA com sigilo antes da IA (dados pessoais viram marcadores antes de sair do navegador).
Pessoas, processo e respostas FICTÍCIOS; regras reais. Portal e /novo/.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/datajud_sigilo.py"
"""
import io, os, sys, json
os.environ['IFRAME_OK'] = '/tools/agenda-teste/,/tools/assistente-ia/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + ('' if c or not det else '  [' + str(det)[:400] + ']'), flush=True)
    if not c: falhas.append(m)

requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste', 'assistente-ia'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('tabs/assistente-ia', {'label': 'Assistente IA', 'url': 'tools/assistente-ia/index.html', 'order': 58})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': []})
F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 1, 'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'})
CNJ = '00012340320268130702'   # número fictício com dígito verificador válido
base_caso = {'tipo': 'processo', 'titulo': 'Execução fictícia', 'clientes': ['c1'], 'contraria': 'Condomínio Fictício', 'tribunal': 'TJMG', 'orgao': '1ª Vara Fictícia',
             'area': 'Cível', 'fase': 'Execução / cumprimento', 'responsavel': U['ana'], 'status': 'ativo', 'valor': '', 'obs': '', 'etiquetas': [], 'criadoEm': '2026-01-03T10:00:00Z'}
F.gravar('agTeste_casos/k1', dict(base_caso, seq=1, numero=CNJ))
F.gravar('agTeste_casos/k2', dict(base_caso, seq=2, tipo='caso', numero='', titulo='Consulta fictícia'))
F.gravar('agTeste_casos/k3', dict(base_caso, seq=3, numero=CNJ[:-1] + '9', titulo='Número com erro'))
F.subir_site()

DJ_URL = 'https://portal-fb-datajud.jowjow07.workers.dev'
MOVS = [{'data': '2026-12-20T15:00:00.000Z', 'nome': 'Conclusão', 'compl': 'para despacho', 'orgao': '1ª Vara Fictícia', 'grau': '1º grau'},
        {'data': '2026-11-10T12:00:00.000Z', 'nome': 'Juntada de Petição', 'compl': '', 'orgao': '1ª Vara Fictícia', 'grau': '1º grau'},
        {'data': '2026-06-29T00:00:00.000Z', 'nome': 'Distribuição', 'compl': 'sorteio', 'orgao': '1ª Vara Fictícia', 'grau': '1º grau'}]
estado = {'pedidos': [], 'movs': MOVS[1:], 'modo': 'ok'}

def tratar_dj(route, req):
    cab = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Content-Type': 'application/json'}
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers=cab, body='')
    corpo = json.loads(req.post_data or '{}'); estado['pedidos'].append({'corpo': corpo, 'auth': req.headers.get('authorization', '')})
    if corpo.get('numero') != CNJ:
        return route.fulfill(status=400, headers=cab, body=json.dumps({'error': 'O dígito verificador do número não confere. Confira se o número está certo no cadastro do processo.'}))
    if estado['modo'] == 'vazio':
        return route.fulfill(status=200, headers=cab, body=json.dumps({'encontrado': False, 'tribunal': 'TJMG'}))
    return route.fulfill(status=200, headers=cab, body=json.dumps({'encontrado': True, 'tribunal': 'TJMG', 'classe': 'Execução de Título Extrajudicial', 'grau': '1º grau',
        'orgao': '1ª Vara Fictícia', 'graus': [{'grau': '1º grau', 'orgao': '1ª Vara Fictícia'}], 'assuntos': ['Despesas Condominiais'], 'ajuizamento': '2026-06-29', 'sigilo': 0,
        'atualizadoEm': '2026-12-21T10:00:00.000Z', 'consultadoEm': '2026-12-23T20:00:00.000Z', 'doCache': not corpo.get('novo'), 'movimentos': estado['movs']}))

gem = {'corpos': []}
def tratar_gem(route, req):
    cab = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Content-Type': 'application/json'}
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers=cab, body='')
    gem['corpos'].append(req.post_data or '')
    # a "IA" responde repetindo os marcadores que recebeu (com e sem colchete, como às vezes acontece)
    return route.fulfill(status=200, headers=cab, body=json.dumps({'candidates': [{'content': {'parts': [{'text': 'Anotei: CPF [CPF_1], e-mail EMAIL_1 e telefone [TELEFONE_1]. Processo 1033027-40.2026.8.13.0702.'}]}}]}))

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    erros = []

    def abrir(quem, caminho):
        ctx = F.novo_contexto(b)
        ctx.route(DJ_URL + '/**', tratar_dj)
        ctx.route(F.BASE + '/__worker**', tratar_gem)
        ctx.route('https://portal-fb-gemini.jowjow07.workers.dev/**', tratar_gem)
        pg = F.entrar(ctx, f'{quem}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        # o service worker do portal atende antes do route do teste: tirar
        pg.evaluate("navigator.serviceWorker ? navigator.serviceWorker.getRegistrations().then(rs => Promise.all(rs.map(r => r.unregister()))) : null"); pg.wait_for_timeout(300)
        t = ctx.new_page(); t.on('dialog', F.aceitar); t.on('pageerror', lambda e: erros.append(caminho + ': ' + str(e)))
        t.goto(F.BASE + '/' + caminho); return ctx, t

    for base in ('tools', 'novo/tools'):
        quem = 'ana' if base == 'tools' else 'chefe'   # a versão nova é só do admin
        print('\n==', base, '(' + quem + ')', flush=True)
        estado.update(pedidos=[], movs=MOVS[1:], modo='ok')
        ctx, t = abrir(quem, base + '/agenda-teste/index.html')
        F.esperar(t, "document.querySelector('#pag h1')", 20000)
        F.esperar(t, "window.__agenda && (__agenda.D().casos || []).length === 3", 20000); t.wait_for_timeout(600)
        t.evaluate("localStorage.removeItem('fbAgDjVisto:k1')")

        t.evaluate("__agenda.abrirCaso('k2')"); F.esperar(t, "!!document.querySelector('#fundo-caso')", 8000)
        ok(not t.query_selector('#fundo-caso [data-ab="cnj"]'), 'caso sem número não mostra a aba Tribunal (CNJ)')
        t.evaluate("__agenda.abrirCaso('k1')"); F.esperar(t, "!!document.querySelector('#fundo-caso [data-ab=\"cnj\"]')", 8000)
        ok(bool(t.query_selector('#fundo-caso [data-ab="cnj"]')), 'processo com número CNJ mostra a aba Tribunal (CNJ)')
        t.click('#fundo-caso [data-ab="cnj"]')
        ok(F.esperar(t, "document.querySelector('#fundo-caso .aba').innerText.includes('Juntada de Petição')", 15000), 'aba lista os andamentos vindos do CNJ', t.inner_text('#fundo-caso .aba')[:300] if t.query_selector('#fundo-caso .aba') else '')
        x = t.inner_text('#fundo-caso .aba')
        ok('Execução de Título Extrajudicial' in x and '1ª Vara Fictícia' in x and 'Despesas Condominiais' in x and 'Ajuizado em 29/06/2026' in x, 'cabeçalho com classe, órgão, assunto e ajuizamento')
        ok(t.evaluate("document.querySelectorAll('#fundo-caso .aba .pill.nova').length") == 0, 'primeira vez que abre: nada marcado como NOVO')
        ok('cópia de até 3 h' in x and 'DataJud' in x, 'mostra a fonte e que veio da cópia guardada')
        ok(x.find('Juntada de Petição') < x.find('Distribuição'), 'do mais novo para o mais antigo')
        ok(len(estado['pedidos']) == 1 and estado['pedidos'][0]['corpo'] == {'numero': CNJ, 'novo': False} and estado['pedidos'][0]['auth'].startswith('Bearer '),
           'Worker recebe só o número, com o login do portal', estado['pedidos'])
        # chega um andamento novo no CNJ: "Consultar de novo" marca NOVO
        estado['movs'] = MOVS
        t.click('#k-cnj-novo')
        ok(F.esperar(t, "document.querySelector('#fundo-caso .aba').innerText.includes('Conclusão')", 15000), '"Consultar de novo" traz o andamento que chegou')
        x = t.inner_text('#fundo-caso .aba')
        ok('1 NOVO' in x.upper() and estado['pedidos'][-1]['corpo'].get('novo') is True and 'cópia de até 3 h' not in x, 'o andamento novo vem marcado e a consulta pulou a cópia guardada')
        ok('1 novo' in t.inner_text('#fundo-caso [data-ab="cnj"]'), 'aba mostra "1 novo" no título')
        # reabrir a ficha: já visto, nada novo
        t.evaluate("document.querySelector('#fundo-caso').remove()")
        t.evaluate("(function(){ var k='k1'; })()")
        n0 = len(estado['pedidos'])
        t.reload(); F.esperar(t, "window.__agenda && (__agenda.D().casos || []).length === 3", 20000); t.wait_for_timeout(500)
        t.evaluate("__agenda.abrirCaso('k1', 'cnj')")
        ok(F.esperar(t, "document.querySelector('#fundo-caso .aba') && document.querySelector('#fundo-caso .aba').innerText.includes('Conclusão')", 15000) and t.evaluate("document.querySelectorAll('#fundo-caso .aba .pill.nova').length") == 0,
           'depois de visto, o andamento deixa de ser NOVO (guardado só neste navegador)')
        # número errado e processo não encontrado
        t.evaluate("__agenda.abrirCaso('k3', 'cnj')")
        ok(F.esperar(t, "document.querySelector('#fundo-caso .aba').innerText.includes('dígito verificador')", 15000), 'número com erro: mensagem clara')
        estado['modo'] = 'vazio'; t.reload(); F.esperar(t, "window.__agenda && (__agenda.D().casos || []).length === 3", 20000); t.wait_for_timeout(500)
        t.evaluate("__agenda.abrirCaso('k1', 'cnj')")
        ok(F.esperar(t, "document.querySelector('#fundo-caso .aba').innerText.includes('não encontrou este número')", 15000), 'processo fora do DataJud: explica os motivos possíveis')
        ok(not any(F.ler('agTeste_casos/k1').get(c) for c in ('movimentos', 'datajud')), 'nada do CNJ é gravado no Firestore')
        ctx.close()

        # ---------- Assistente IA com sigilo ----------
        gem['corpos'] = []
        ctx, a = abrir(quem, base + '/assistente-ia/index.html')
        F.esperar(a, "!!document.getElementById('composer-input')", 20000); a.wait_for_timeout(1500)
        ok('escondidos antes de ir para a IA' in a.inner_text('body'), 'tela avisa que os dados pessoais são escondidos')
        ok(a.evaluate("!!(window.SIGILO && SIGILO.ativo)"), 'sigilo.js carregado')
        a.fill('#composer-input', 'Cliente CPF 529.982.247-25, e-mail maria.ficticia@exemplo.test, tel. (34) 99876-5432, processo 1033027-40.2026.8.13.0702, R$ 1.500,00.')
        a.click('#btn-enviar'); a.wait_for_timeout(2500)
        if base == 'tools':
            ok(len(gem['corpos']) == 1, 'um pedido ao Worker do Gemini', len(gem['corpos']))
            c = gem['corpos'][0] if gem['corpos'] else ''
            ok('529.982.247-25' not in c and 'maria.ficticia' not in c and '99876-5432' not in c, 'CPF, e-mail e telefone NÃO saem do navegador', c[:300])
            ok('[CPF_1]' in c and '[EMAIL_1]' in c and '[TELEFONE_1]' in c and 'marcadores' in c, 'vão os marcadores e a instrução para a IA mantê-los')
            ok('1033027-40.2026.8.13.0702' in c and '1.500,00' in c, 'número do processo e valor continuam indo')
            r = a.inner_text('#msg-list') if a.query_selector('#msg-list') else a.inner_text('body')
            ok('529.982.247-25' in r and 'maria.ficticia@exemplo.test' in r and '(34) 99876-5432' in r and '[CPF_1]' not in r, 'na resposta os dados voltam no lugar (também sem colchete)', r[-300:])
            # segunda pergunta: o histórico inteiro vai de novo, mascarado
            a.fill('#composer-input', 'E o prazo?'); a.click('#btn-enviar'); a.wait_for_timeout(2000)
            c2 = gem['corpos'][-1] if len(gem['corpos']) == 2 else ''
            ok(c2 and '529.982.247-25' not in c2 and 'maria.ficticia' not in c2, 'na conversa seguinte o histórico continua mascarado')
        else:
            # /novo/: fora do endereço oficial o Assistente não chama o Worker; o sigilo roda antes dessa trava
            ok(not gem['corpos'] and 'cópia de revisão' in a.inner_text('body'), '/novo/: sigilo passa e a trava de endereço responde como antes')
        ctx.close()
    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3]))
    b.close()
print('RESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
