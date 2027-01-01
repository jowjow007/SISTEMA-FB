# -*- coding: utf-8 -*-
"""Service worker (31/12/2026): scripts e estilos com ?v= saem da cópia guardada e são conferidos por trás. Só a tela de login, sem conta nem dados.
Servidor local com 300 ms de espera por arquivo. SW_ANTES=<arquivo> mede também a versão anterior. Rodar: python tests/funcional/sw_arquivos_com_versao.py"""
import http.server, io, os, re, socketserver, sys, threading, time
from playwright.sync_api import sync_playwright
RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); PORTA = 8797
troca, falhas, fora = {}, [], [False]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=RAIZ, **k)
    def log_message(s, *a): pass
    def do_GET(s):
        c = s.path.split('?')[0]
        if c != '/sw.js': time.sleep(.3)
        if fora[0]: s.send_error(503); return
        if c in troca:
            b = troca[c]; s.send_response(200); s.send_header('Content-Type', 'text/html; charset=utf-8' if c.endswith('.html') else 'application/javascript'); s.send_header('Content-Length', str(len(b))); s.end_headers(); s.wfile.write(b); return
        super().do_GET()
def caso(n, ok, d=''):
    print(('OK    ' if ok else 'FALHA ') + n + (' — ' + str(d) if d != '' else '')); falhas.append(n) if not ok else None
class S(socketserver.ThreadingTCPServer): allow_reuse_address = True; daemon_threads = True
def main():
    srv = S(('127.0.0.1', PORTA), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    U = 'http://127.0.0.1:%d' % PORTA; html = io.open(os.path.join(RAIZ, 'novo', 'index.html'), encoding='utf-8').read()
    def abrir(c, ms=1500):
        pg = c.new_page(); t = time.time(); pg.goto(U + '/novo/index.html', wait_until='load'); d = time.time() - t; pg.wait_for_timeout(ms); v = pg.evaluate("window.__marca || ''"); pg.close(); return d, v
    with sync_playwright() as p:
        b = p.chromium.launch(); tempos = {}
        for nome, arq in (('antes', os.environ.get('SW_ANTES')), ('agora', None)):
            if nome == 'antes' and not arq: continue
            troca.clear()
            if arq: troca['/sw.js'] = open(arq, 'rb').read()
            c = b.new_context(); pg = c.new_page(); pg.goto(U + '/index.html', wait_until='load'); pg.evaluate("navigator.serviceWorker.ready.then(() => 1)"); pg.wait_for_timeout(1500); pg.close()
            abrir(c); tempos[nome] = min(abrir(c)[0] for _ in range(3))
            if nome == 'agora':
                alvo = '/novo/assets/rito/rito.js'; orig = open(RAIZ + alvo, 'rb').read(); m = re.search(r'assets/rito/rito\.js\?v=(\d+)', html)
                troca[alvo] = b"window.__marca='nova';\n" + orig; troca['/novo/index.html'] = html.replace(m.group(0), 'assets/rito/rito.js?v=9999').encode()
                caso('versão nova (?v= trocado) entra na primeira abertura', abrir(c)[1] == 'nova')
                troca[alvo] = b"window.__marca='sem-trocar';\n" + orig; a1, a2 = abrir(c)[1], abrir(c)[1]
                caso('arquivo mudado sem trocar o ?v=: entra na abertura seguinte', (a1, a2) == ('nova', 'sem-trocar'), (a1, a2))
                pg = c.new_page(); pg.goto(U + '/novo/index.html'); k = pg.evaluate("caches.keys().then(n => caches.open(n.find(x => x.indexOf('portal-fb-cache-') === 0))).then(c => c.keys()).then(k => k.filter(r => r.url.includes('rito/rito.js')).map(r => r.url.split('?')[1]))"); pg.close()
                caso('guarda só a versão atual de cada arquivo', k == ['v=9999'], k)
            c.close()
        b.close()
    print('tempo até carregar a página com a cópia guardada:', {k: '%.2f s' % v for k, v in tempos.items()})
    if 'antes' in tempos: caso('abre mais rápido que antes', tempos['agora'] < tempos['antes'])
    print('%d falha(s)' % len(falhas)); sys.exit(1 if falhas else 0)
main()
