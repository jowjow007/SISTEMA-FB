# -*- coding: utf-8 -*-
"""App Windows (v464): F&B-Jur sem cache local, limpeza unica do cache antigo sem perder gravacao pendente, faixa de espera parada. Dados FICTICIOS."""
import io, os, sys, re
os.environ['IFRAME_OK'] = '/tools/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F, requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = F.criar_conta('chefe@exemplo.test')
F.gravar(f'users/{U}', {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': ['agenda-teste', 'chat'], 'acesso': 'ativo', 'pixChave': 'x'})
F.gravar(f'perfis/{U}', {'displayName': 'Chefe Fictício'}); F.gravar(f'organograma/{U}', {'nome': 'Chefe Fictício'})
for c in re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'novo', 'comunicados.js'), encoding='utf-8').read()): F.gravar(f'comunicadosCiencia/{c}_{U}', {'uid': U, 'comunicadoId': c})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57}); F.gravar('tabs/chat', {'label': 'Chat', 'url': 'tools/chat/index.html', 'order': 2})
F.gravar('agTeste_clientes/c1', {'nome': 'Autora Fictícia', 'seq': 1, 'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'})
F.subir_site(); K = 'fb-offline-limpo-464'
PRONTA = "document.getElementById('app-screen') && document.getElementById('app-screen').style.display === 'flex' && window.firebase && firebase.auth().currentUser"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []; novo = b.new_context
    b.new_context = lambda **k: novo(**dict(k, user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140 Safari/537.36 PortalFBApp/464'))
    ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)))
    F.esperar(pg, PRONTA, 25000); pg.wait_for_timeout(4000); idas = []; pg.on('load', lambda _: idas.append(1))
    ok(pg.evaluate(f"localStorage.getItem('{K}')") == '1', 'computador novo: já nasce sem nada para limpar')
    ok(pg.evaluate("window.__portalOffline") is True, 'as outras telas continuam com o modo sem internet')
    print('   quadros com o mesmo cache:', [f.url.split('/tools/')[-1][:30] for f in pg.frames if '/tools/' in f.url], flush=True)
    pg.evaluate("document.querySelectorAll('iframe').forEach(f => f.remove())"); pg.wait_for_timeout(6000)   # só a janela principal: ninguém mais envia por ela
    # cache de versão antiga + gravação feita sem internet, ainda só neste computador
    pg.evaluate(f"async () => {{ localStorage.removeItem('{K}'); sessionStorage.removeItem('fb-offline-tentou'); await firebase.firestore().disableNetwork(); firebase.firestore().collection('perfis').doc('{U}').set({{displayName:'Gravado sem internet'}}, {{merge:true}}); await new Promise(r => setTimeout(r, 1500)); }}")
    ok(F.ler(f'perfis/{U}')['displayName'] == 'Chefe Fictício', '(a gravação ainda não chegou ao servidor)')
    idas.clear(); pg.reload(); ok(F.esperar(pg, f"localStorage.getItem('{K}') === '1' && {PRONTA}", 30000), 'limpa e reabre sozinho, sem pedir login')
    pg.wait_for_timeout(6000); ok(F.ler(f'perfis/{U}')['displayName'] == 'Gravado sem internet', 'a gravação pendente chegou ao servidor antes da limpeza')
    ok(len(idas) == 2, 'recarrega uma única vez (%d)' % len(idas))
    idas.clear(); pg.reload(); F.esperar(pg, PRONTA, 25000); pg.wait_for_timeout(5000); ok(len(idas) == 1, 'nas próximas vezes abre direto')
    # servidor sem resposta: não apaga nada
    pg.evaluate(f"() => {{ localStorage.removeItem('{K}'); sessionStorage.removeItem('fb-offline-tentou'); }}")
    pg.add_init_script("Object.defineProperty(window, '__x', {value: setInterval(() => { try { firebase.firestore.Firestore.prototype.waitForPendingWrites = () => new Promise(() => {}); } catch (e) {} }, 1)})")
    idas.clear(); pg.reload(); F.esperar(pg, PRONTA, 25000); pg.wait_for_timeout(9000)
    ok(len(idas) == 1 and pg.evaluate(f"localStorage.getItem('{K}')") is None, 'sem confirmação do servidor: não limpa nem recarrega')
    ok(pg.evaluate("firebase.firestore().collection('perfis').get({source:'cache'}).then(s => s.size)") >= 1, 'e os dados guardados continuam lá')
    pg.evaluate("[...document.querySelectorAll('#tabstrip-list .tab-btn')].find(x => x.dataset.vgTab === 'agenda-teste').click()")
    ok(any(pg.wait_for_timeout(500) is None and 'tools/agenda-teste/' in f.url and F.esperar(f, "window.__agenda && __agenda.D().clientes.length === 1", 15000) for _ in range(6) for f in pg.frames), 'F&B-Jur abre com os dados')
    q = next(f for f in pg.frames if 'tools/agenda-teste/' in f.url); ok(q.evaluate("window.__portalOffline === undefined && window.__portalApp === true"), 'F&B-Jur não usa o cache do computador')
    nome = "document.getAnimations().filter(a => a.animationName === 'fbFaixa').length"
    ok(pg.evaluate(nome) == 0 and q.evaluate(nome) == 0, 'faixa de espera parada quando não há espera')
    pg.evaluate("document.querySelector('.fb-faixa').classList.add('on')"); ok(pg.evaluate(nome) == 1, 'faixa anda quando há espera')
    g = "document.querySelector('#globe-lines path').getAttribute('d')"; a1 = pg.evaluate(g); pg.wait_for_timeout(400); ok(a1 == pg.evaluate(g), 'globo fora da tela não gasta desenho')
    pg.evaluate("(() => { const v = document.querySelector('#globe-lines').closest('svg'); v.style.cssText = 'position:fixed;left:0;top:0;width:44px;height:44px;display:block;'; document.body.appendChild(v); })()"); pg.wait_for_timeout(2500); a1 = pg.evaluate(g); pg.wait_for_timeout(400); ok(a1 != pg.evaluate(g), 'na tela, o globo gira')
    b.close()
erros = [e for e in erros if 'already been terminated' not in e]   # chamadas no instante entre fechar o banco e recarregar
ok(not erros, 'sem erros de script ' + str(erros[:3])); print('\nResultado: %d falha(s)' % len(falhas)); sys.exit(1 if falhas else 0)
