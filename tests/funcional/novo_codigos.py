# -*- coding: utf-8 -*-
"""Códigos de acesso (teste, /novo/tools/codigos) — só dados fictícios.

Sozinha:       python funcional/novo_codigos.py
Com o portal:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_codigos.py portal"
Fotos em FOTOS=<pasta> (opcional).
"""
import functools, http.server, importlib.util, os, sys, threading
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__)); RAIZ = os.path.dirname(os.path.dirname(T))
FOTOS = os.environ.get('FOTOS', '')
R = []
def caso(nome, ok, det=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ('' if ok else ' — ' + str(det)[:300])); sys.stdout.flush()
def foto(pg, nome):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'))

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def pagina():
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{srv.server_port}/novo/tools/codigos/index.html'
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}, permissions=['clipboard-read', 'clipboard-write'])
        ctx.add_init_script("if (!localStorage.getItem('fb-portal-theme')) localStorage.setItem('fb-portal-theme', 'light')")
        pg = ctx.new_page(); erros = []; pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.clock.install(); pg.goto(url); pg.wait_for_timeout(300)
        fora = []; pg.on('request', lambda r: fora.append(r.url) if '127.0.0.1' not in r.url else None)

        # valores oficiais da RFC 6238 (apêndice B, SHA-1; os 6 últimos dígitos)
        v = pg.evaluate("Promise.all([59,1111111109,1111111111,1234567890,2000000000,20000000000].map(t => __codigosTeste._totp(new TextEncoder().encode('12345678901234567890'), Math.floor(t/30))))")
        caso('cálculo igual ao da norma do Google Authenticator', v == ['287082', '081804', '050471', '005924', '279037', '353130'], v)

        caso('começa trancado', pg.is_visible('#tranca') and not pg.is_visible('#aberto')); foto(pg, '1-senha')
        pg.fill('#senha', 'errada'); pg.click('#f-senha button'); caso('senha errada não libera', 'incorreta' in pg.inner_text('#senha-erro') and not pg.is_visible('#aberto'))
        def liberar(): pg.fill('#senha', '1234'); pg.click('#f-senha button')
        liberar(); caso('senha libera; admin vê todos, escondidos', pg.locator('.card').count() == 5 and pg.locator('.cod.oculto').count() == 5)
        c = pg.locator('.card').first
        c.locator('.btn').click(); pg.wait_for_timeout(300); cod = c.locator('.cod').inner_text().replace(' ', '')
        caso('ver código mostra 6 dígitos só naquele cartão', cod.isdigit() and len(cod) == 6 and pg.locator('.cod.oculto').count() == 4, cod)
        c.locator('.btn').click(); pg.wait_for_timeout(200)
        caso('copiar', pg.evaluate('navigator.clipboard.readText()') == cod and 'Copiado' in c.locator('.nota').inner_text()); foto(pg, '2-codigos')
        pg.clock.run_for(31000); pg.wait_for_timeout(300); c2 = c.locator('.cod').inner_text().replace(' ', '')
        caso('troca sozinho em 30 s', c2.isdigit() and c2 != cod, c2)
        pg.clock.run_for(31000); pg.wait_for_timeout(200); caso('some depois de 1 minuto', pg.locator('.cod.oculto').count() == 5)
        pg.click('#aba-registro'); caso('registro tem 1 linha (a troca não repete)', pg.locator('#t-registro tbody tr').count() == 1); foto(pg, '3-registro')
        caso('registro não guarda o código', cod not in pg.inner_text('#t-registro').replace(' ', ''))

        pg.click('#aba-acesso'); foto(pg, '4-acesso'); pg.locator('#t-acesso input[data-s=s4][data-p=ana]').check()
        pg.click('#aba-codigos'); pg.click('#novo'); pg.fill('#n-nome', '<b>Novo</b>'); pg.fill('#n-tit', 'Fulano'); pg.click('#f-novo .primary')
        caso('adicionar sistema (texto não vira HTML)', pg.locator('.card').count() == 6 and pg.locator('.card h2 b').count() == 0)
        pg.fill('#busca', 'eproc'); caso('busca', pg.locator('.card').count() == 1)

        pg.select_option('#quem', 'ana'); caso('cada pessoa confirma a própria senha', pg.is_visible('#tranca'))
        liberar(); caso('membro vê só o liberado (com o recém-marcado) e sem as abas do admin', pg.locator('.card').count() == 4 and not pg.is_visible('#abas') and not pg.is_visible('#novo'), pg.locator('.card').count())
        n = pg.evaluate("__codigosTeste.codigo('ana','s5',true).then(() => 'abriu', e => e.message)"); caso('membro não pega código não liberado', 'não tem acesso' in n, n)
        n = pg.evaluate("(() => { try { __codigosTeste.registro('ana'); return 'abriu' } catch (e) { return e.message } })()"); caso('membro não lê o registro', 'administrador' in n, n)
        pg.select_option('#quem', 'carla'); liberar(); caso('sem liberação: aviso', 'Nenhum código liberado' in pg.inner_text('#grade'))
        pg.select_option('#quem', 'cli'); caso('cliente bloqueado', pg.is_visible('#bloqueado') and not pg.is_visible('#app')); foto(pg, '5-cliente')
        pg.select_option('#quem', 'adm'); pg.clock.fast_forward(4 * 3600 * 1000 + 1000); pg.wait_for_timeout(200)
        caso('tranca sozinho depois de 4 horas', pg.is_visible('#tranca'))
        liberar(); pg.click('#trancar'); caso('bloquear agora', pg.is_visible('#tranca'))

        pg.set_viewport_size({'width': 390, 'height': 800}); liberar(); pg.locator('.card .btn').first.click(); pg.wait_for_timeout(300)
        caso('celular sem rolagem lateral', pg.evaluate('document.documentElement.scrollWidth <= innerWidth')); foto(pg, '6-celular')
        pg.evaluate("document.documentElement.removeAttribute('data-theme')"); pg.set_viewport_size({'width': 1280, 'height': 800}); pg.wait_for_timeout(300); foto(pg, '7-escuro')
        caso('sem erros e sem pedidos para fora', not erros and not fora, [erros, fora]); b.close()

def portal():
    def mod(n):
        s = importlib.util.spec_from_file_location(n, os.path.join(T, n + '.py')); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
    V = mod('novo_v420'); F = V.F
    F.subir_site()
    with sync_playwright() as p:
        U = V.NF.preparar()
        F.gravar('tabs/codigos-teste', {'label': 'Códigos de acesso', 'url': 'tools/codigos/index.html', 'order': 99})
        d = F.ler('users/' + U['admin']); d['tabs'] = (d.get('tabs') or []) + ['codigos-teste']; F.gravar('users/' + U['admin'], d)
        b = p.chromium.launch(args=F.ARGS_NAVEGADOR); pg = V.abrir_novo(F.novo_contexto(b), 'admin@exemplo.test')
        V.abrir_pasta(pg, 'codigos'); fr = V.quadro(pg, 'codigos'); caso('abre dentro do portal novo', fr is not None)
        if fr:
            fr.fill('#senha', '1234'); fr.click('#f-senha button'); fr.locator('.card .btn').first.click(); pg.wait_for_timeout(600)
            caso('código aparece dentro do portal', fr.locator('.cod:not(.oculto)').count() == 1); foto(pg, '8-portal')
        b.close()

(portal if 'portal' in sys.argv else pagina)()
print(f'{sum(R)}/{len(R)}'); sys.exit(0 if all(R) else 1)
