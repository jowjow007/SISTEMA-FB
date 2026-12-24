# -*- coding: utf-8 -*-
"""Agenda › Publicações › Conferir com o Astrea (21/12/2026), dados FICTÍCIOS; portal e /novo/.
Uso: como os outros testes de funcional/ (firebase emulators:exec).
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


N = ['5000001%s2026813070%d' % ('00', k) for k in range(1, 8)]; N = [(n + '0' * 20)[:20] for n in N]
T = {k: ' '.join('termo%d' % (k * 1000 + q) for q in range(30)) + ' sob as penas da lei aplicavel, intimem-se as partes e publique-se este ato ficticio de exemplo.' for k in range(1, 9)}
def pub(i, n, t, **k): F.gravar(f'agTeste_publicacoes/{i}', dict({'fonte': 'DJEN', 'disponibilizacao': '2026-12-10', 'numero': n, 'texto': t, 'status': 'nova', 'tribunal': 'TJMG', 'orgao': 'Vara Fictícia', 'tipoAto': 'Intimação', 'partes': [], 'obs': '', 'tratadaPor': None, 'tratadaEm': None, 'atividadeId': None}, **k))
def ast(i, n, t, st, **k): F.gravar(f'agTeste_pubAstrea/{i}', dict({'numero': n, 'data': '2026-12-10', 'lancamento': '2026-12-10', 'status': st, 'quem': '', 'quando': '', 'quemFonte': '', 'nota': ''}, **k)); F.gravar(f'agTeste_pubTexto/{i}', {'texto': t})
def preparar():
    F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': []})
    pub('djen1', N[0], T[1]); ast('p1', N[0], 'CABECALHO ' + T[1], 'tratada', quem=U['ana'], quando='2026-12-11T10:00', quemFonte='registro')
    pub('djen2', N[1], T[2]); ast('p2', N[1], T[2], 'recebida')
    pub('djen3', N[2], T[3]); ast('p3', N[2], T[3], 'rejeitada')
    pub('djen4', N[3], T[4]); pub('djen4b', N[3], T[8]); ast('p4', N[3], T[4], 'tratada')
    pub('djen5', N[4], T[5]); ast('p5', N[4], T[5], 'tratada', data='2026-12-01')
    pub('djen6', N[5], T[6]); pub('astp6', N[5], T[6], fonte='Astrea'); ast('p6', N[5], T[6], 'recebida')
    pub('djen7', N[6], T[7]); ast('p7', N[6], T[7], 'tratada'); ast('p7b', N[6], T[7], 'recebida')
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    for base in ('tools', 'novo/tools'):
        print('==', base, flush=True); preparar()
        ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(F.BASE + '/' + base + '/agenda-teste/index.html'); F.esperar(a, "document.querySelector('#pag h1')", 20000); a.wait_for_timeout(1000); pg.close()
        a.click('#subnav button[data-sub="publicacoes"]'); a.click('#pb-conf'); F.esperar(a, "document.querySelector('[data-cp]')", 10000)
        t = a.inner_text('#cp-st'); print('  ', t, flush=True)
        ok(a.evaluate("document.getElementById('cp-bar').style.width") == '100%' and a.inner_text('#cp-pct').startswith('100%') and a.inner_text('#cp-etapa').startswith('Pronto'), 'barra chega a 100% e diz Pronto')
        ok('Das 9 não tratadas: 4 já foram tratadas' in t and '1 repetidas' in t and '3 também estão pendentes' in t and '1 não foram encontradas' in t, 'resumo certo')
        ok(a.evaluate("document.querySelectorAll('[data-cp]:checked').length") == 4 and a.inner_text('#cp-res').count('texto diferente') == 1, 'a de texto diferente vem desmarcada, com aviso')
        # gravação mais lenta de propósito, para ver a barra trabalhando
        a.evaluate("(function(){ var W = firebase.firestore.WriteBatch.prototype; window.__commit = W.commit; W.commit = function(){ var b = this; return new Promise(function(r){ setTimeout(r, 700); }).then(function(){ return window.__commit.call(b); }); }; })()")
        a.click('#cp-ok'); a.wait_for_timeout(250)
        ok(a.inner_text('#cp-etapa').startswith('Gravando') and a.evaluate("document.querySelector('.ck').disabled") and a.is_disabled('#cp-ok'), 'marcar: barra mostra Gravando e trava a lista: ' + a.inner_text('#cp-etapa'))
        F.esperar(a, "!document.getElementById('cp-ok')", 10000)
        ok('4 publicações marcadas' in a.inner_text('body'), 'avisa quantas foram marcadas')
        a.evaluate("(function(){ firebase.firestore.WriteBatch.prototype.commit = window.__commit; })()")
        a.wait_for_timeout(300); X = dict(F.listar('agTeste_publicacoes')); s = {k: v['status'] for k, v in X.items()}
        ok(s == {'djen1': 'tratada', 'djen2': 'nova', 'djen3': 'descartada', 'djen4': 'tratada', 'djen4b': 'nova', 'djen5': 'nova', 'djen6': 'nova', 'astp6': 'descartada', 'djen7': 'nova'}, 'marca só o certo: ' + str(s))
        ok(X['djen1']['tratadaPor'] == U['ana'] and X['djen1']['tratadaEm'].startswith('2026-12-11') and X['djen1']['tratamentos'][0]['marcadaPor'] == U['chefe'], 'guarda quem tratou no Astrea e quem marcou aqui')
        # internet travada: antes ficava "Comparando..." para sempre; agora avisa e para
        a.evaluate("(function(){ window.CP_LIMITE = 800; var Q = firebase.firestore.Query.prototype; window.__get = Q.get; Q.get = function(){ return new Promise(function(){}); }; })()")
        a.click('#subnav button[data-sub="publicacoes"]'); a.click('#pb-conf'); a.wait_for_timeout(300)
        ok(a.inner_text('#cp-etapa').startswith('Etapa 1 de 3'), 'mostra a etapa enquanto trabalha: ' + a.inner_text('#cp-etapa'))
        F.esperar(a, "/Parou/.test(document.getElementById('cp-etapa').textContent)", 10000)
        ok('demorou demais' in a.inner_text('#cp-st') and 'Conferir com o Astrea' in a.inner_text('#cp-st'), 'travou: avisa e diz o que fazer')
        a.click('#cp-c'); a.evaluate("(function(){ firebase.firestore.Query.prototype.get = window.__get; })()")
        # erro ao gravar: antes dizia "marcadas" mesmo assim; agora lista as que falharam e elas continuam não tratadas
        a.evaluate("(function(){ window.CP_LIMITE = 0; var W = firebase.firestore.WriteBatch.prototype; window.__commit = W.commit; W.commit = function(){ var e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; return Promise.reject(e); }; })()")
        preparar(); a.wait_for_timeout(1500)
        a.click('#subnav button[data-sub="publicacoes"]'); a.click('#pb-conf'); F.esperar(a, "document.querySelector('[data-cp]')", 10000)
        a.click('#cp-ok'); F.esperar(a, "/não foram gravadas/.test(document.getElementById('cp-st').textContent)", 10000)
        t = a.inner_text('#cp-st'); print('  ', t.replace(chr(10), ' | '), flush=True)
        ok('4 não foram gravadas' in t and 'sem permissão' in t and 'com erro' in a.inner_text('#cp-etapa'), 'erro ao gravar: mostra quais e por quê')
        s = {k: v['status'] for k, v in F.listar('agTeste_publicacoes')}
        ok(set(s.values()) == {'nova'}, 'nada foi gravado como tratada: ' + str(s))
        a.evaluate("(function(){ firebase.firestore.WriteBatch.prototype.commit = window.__commit; })()"); a.click('#cp-c'); a.wait_for_timeout(1200)
        ok(a.evaluate("document.querySelectorAll('.fundo-modal').length") == 0 and {k: v['status'] for k, v in F.listar('agTeste_publicacoes')} == s, 'depois de fechar, a tela não grava nada escondido')
        ctx.close()
    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3])); b.close()
print('RESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
