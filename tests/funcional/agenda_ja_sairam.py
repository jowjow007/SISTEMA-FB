# -*- coding: utf-8 -*-
"""Agenda › Importar do Astrea › Pessoas que já saíram (21/12/2026): leva para Desligados quem não tem usuário. Dados FICTÍCIOS; portal e /novo/.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_ja_sairam.py"
"""
import io, os, sys, csv, zipfile, tempfile
os.environ['IFRAME_OK'] = '/tools/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests, re, time  # noqa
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
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
for c in re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
    for k in U: F.gravar(f'comunicadosCiencia/{c}_{U[k]}', {'uid': U[k], 'comunicadoId': c})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': [{'id': 'e1', 'nome': 'Azul Fictícia', 'cor': '#1a2a9c'}, {'id': 'e2', 'nome': 'Verde Fictícia', 'cor': '#2e7d32'}]})

def at(i, resp, **k):
    d = {'tipo': 'tarefa', 'titulo': 'Tarefa %d' % i, 'data': time.strftime('%Y-%m-%d'), 'hora': '', 'prioridade': 'Baixa', 'descricao': '', 'concluida': False, 'concluidaEm': None, 'coluna': 'A Fazer', 'casoId': '', 'responsavel': resp, 'etiquetas': [],
         'checklist': [], 'comentarios': [], 'historico': [], 'paiId': None, 'pubId': None, 'criadoEm': '2026-11-01', 'criadoPor': U['chefe'], 'astrea': True}
    d.update(k); F.gravar(f'agTeste_atividades/t{i}', d)
def preparar():
    F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': []})
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents/colaboradoresDesligados')
    F.gravar('colaboradoresDesligados/uidbeto', {'displayName': 'Beto Exemplo Silva', 'dataSaida': '2026-12-01', 'tipoColaborador': 'associado'})
    at(1, 'ex:CARLA MODELO'); at(2, 'ex:Carla Modelo', concluida=True, concluidaEm='2026-01-10T12:00:00Z', data='2026-01-10', coluna='Concluído')
    at(3, 'ex:Beto Exemplo'); at(4, 'uidbeto'); at(5, 'ex:Ana F.'); at(6, U['ana'])
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    for base in os.environ.get('AGENDA', 'tools,novo/tools').split(','):
        print('==', base, flush=True); preparar()
        def abrir(quem, pag='agenda-teste/index.html'):
            ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{quem}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
            a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(F.BASE + '/' + base + '/' + pag); a.wait_for_timeout(1500); pg.close(); return a
        a = abrir('chefe'); F.esperar(a, "document.querySelector('#pag h1')", 20000)
        a.click('#t-importar'); a.click('#im-sai'); F.esperar(a, "document.querySelector('[data-ps]')", 10000)
        L = {x['t']: x['v'] for x in a.evaluate("[...document.querySelectorAll('#ps-res .item')].map(function(i){return {t:i.innerText.split(' atividades')[0].replace(/\\s+/g,' '), v:i.querySelector('select').value}})")}
        print('  ', L, flush=True)
        ok(L.get('Carla Modelo 2') == '__novo', 'mesmo nome escrito de dois jeitos vira uma pessoa, sugerida para Desligados')
        ok(L.get('Beto Exemplo 1') == 'uidbeto' and L.get('Beto Exemplo Silva 1') == 'uidbeto', 'quem já está em Desligados é reconhecido')
        ok(L.get('Ana F. 1') == '' and 'Ana Fictícia, que está no portal' in a.inner_text('#ps-res'), 'nome parecido com alguém da equipe: não mexe e avisa')
        a.click('#ps-ok'); F.esperar(a, "document.getElementById('ps-st').textContent.indexOf('Pronto') >= 0", 10000); a.click('#ps-c')
        D = dict(F.listar('colaboradoresDesligados')); n = [k for k in D if k.startswith('astrea_')]
        ok(len(D) == 2 and len(n) == 1 and D[n[0]]['displayName'] == 'Carla Modelo' and D[n[0]]['ultimaAtividade'] == '2026-01-10' and D[n[0]]['removidoDaLista'] and D['uidbeto']['dataSaida'] == '2026-12-01', 'Desligados: Carla nova (fora dos pagamentos), Beto intacto')
        a.wait_for_timeout(500)
        # a versão nova é só do admin (membro volta para o portal atual)
        m = abrir('ana') if base == 'tools' else None
        if m: F.esperar(m, "document.querySelector('#pag h1')", 20000)
        for t, q in ((a, 'admin'), (m, 'membro')):
            if not t: continue
            t.click('#f-resp'); t.wait_for_timeout(200); ok(not t.evaluate("[...document.querySelectorAll('[data-pessoa]')].some(x => x.getAttribute('data-pessoa') === 'uidbeto')"), q + ': em "a concluir" quem já saiu não aparece'); t.click('#pp-c')
            t.click('#f-status'); t.click('.menu input[value="todas"]'); t.click('#st-ok'); t.wait_for_timeout(500)
            t.click('#f-resp'); t.wait_for_timeout(200); x = t.inner_text('.pp')
            ok(x.upper().count('BETO EXEMPLO SILVA') == 1 and x.count('Carla Modelo') == 1 and 'SAÍRAM' in x.upper(), q + ': filtro mostra "Já saíram", cada pessoa uma vez')
            t.click('#pp-so-eu'); t.evaluate("document.querySelectorAll('[data-pessoa]').forEach(function(c){c.checked = c.getAttribute('data-pessoa') === 'uidbeto'})"); t.click('#pp-ok'); t.wait_for_timeout(400)
            y = ','.join('t%s' % n for n in sorted(set(re.findall(r'(?i)Tarefa (\d)', t.inner_text('#pag')))))
            if y != 't3,t4': print('   TELA:', t.inner_text('body')[:900].replace('\n', ' | '), flush=True)
            ok(y == 't3,t4', q + ': filtro junta o nome do Astrea e a conta excluída (' + y + ')')
        if m: ok(not m.is_visible('#t-importar'), 'membro não vê o botão')
        c = abrir('chefe', 'contratos/associacao.html'); F.esperar(c, "document.getElementById('desl-lista').innerText.indexOf('Carla') >= 0", 10000); x = c.inner_text('#desl-lista')
        ok('Saiu antes do Portal' in x and '10/01/2026' in x and 'Sem distrato' in x, 'Contratos › Desligados mostra a Carla sem distrato pendente')
        a.click('#t-equipe'); a.wait_for_timeout(500); a.click('#eq-ok'); a.wait_for_timeout(900)
        ok(len(dict(F.listar('agTeste_config'))['geral'].get('desligados') or []) == 2, 'salvar a Equipe não apaga a lista')
        for t in (a, m, c):
            if t: t.context.close()
    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3])); b.close()
print('RESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
