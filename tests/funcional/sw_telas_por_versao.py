# -*- coding: utf-8 -*-
"""Service worker (v468): telas abertas com _pv=<versão do portal> saem da cópia guardada; versão nova vem da rede na primeira abertura. Sem conta nem dados."""
import os, sys, time, threading
sys.argv = sys.argv[:1]; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sw_arquivos_com_versao.py'), encoding='utf-8').read().rsplit('\nmain()', 1)[0]
exec(compile(src.replace('8797', '8798'), 'base', 'exec'))
def main():
    srv = S(('127.0.0.1', PORTA), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
    U = 'http://127.0.0.1:%d' % PORTA; T = '/novo/tools/sugestoes/index.html'; CFG = '/novo/firebase-config.js'
    cfg = b''; marca = lambda m: b'<!doctype html><html><head><script>window.__marca="' + m + b'"</script><script src="../../firebase-config.js"></script></head><body>tela</body></html>'   # página mínima: só interessa de onde ela veio
    with sync_playwright() as p:
        b = p.chromium.launch(); c = b.new_context(); pg = c.new_page(); pg.goto(U + '/novo/index.html', wait_until='load'); pg.wait_for_timeout(5000)   # a página recarrega sozinha quando o service worker assume
        def abrir(q):
            x = c.new_page(); t = time.time(); x.goto(U + T + q, wait_until='domcontentloaded'); d = time.time() - t; x.wait_for_timeout(900); v = x.evaluate("[window.__marca || '', window.__cfg || '']"); x.close(); return d, v
        troca[T] = marca(b'A'); troca[CFG] = b"window.__cfg='A';\n" + cfg
        d1, v1 = abrir('?_v=x&_pv=900'); d2, v2 = abrir('?_v=y&_pv=900'); caso('segunda abertura sai da cópia guardada', v1 == v2 == ['A', 'A'] and d2 < d1 - .25, (round(d1, 2), round(d2, 2)))
        troca[T] = marca(b'B'); troca[CFG] = b"window.__cfg='B';\n" + cfg
        caso('versão nova do portal: página e scripts novos já na primeira abertura', abrir('?_pv=901')[1] == ['B', 'B'])
        troca[T] = marca(b'C'); a1, a2 = abrir('?_pv=901')[1][0], abrir('?_pv=901')[1][0]; caso('arquivo mudado na mesma versão entra na abertura seguinte', (a1, a2) == ('B', 'C'), (a1, a2))
        ks = pg.evaluate("caches.open('portal-fb-telas-v1').then(c => c.keys()).then(k => k.map(r => r.url.split('_pv=')[1]))"); caso('cópias da versão anterior são apagadas', ks and set(ks) == {'901'}, ks)
        caso('sem _pv continua vindo sempre da rede', abrir('')[1][0] == 'C')
        pg.evaluate("u => navigator.serviceWorker.controller.postMessage({tipo: 'preparar-telas', urls: u})", [U + '/novo/tools/%s/index.html?_pv=901' % t for t in ('fb-sac', 'matriz-demandas')] + ['https://exemplo.test/x?_pv=901']); pg.wait_for_timeout(6000)
        ks = pg.evaluate("caches.open('portal-fb-telas-v1').then(c => c.keys()).then(k => k.map(r => new URL(r.url).pathname))"); caso('guarda as telas pedidas com os scripts delas', all('/novo/tools/' + x in ks for x in ('fb-sac/index.html', 'fb-sac/homologacao.js', 'matriz-demandas/index.html')) and not any('exemplo' in k for k in ks), ks)
        fora[0] = True; c.set_offline(True); v = abrir('?_pv=901')[1][0]; caso('sem internet abre a cópia', v == 'C', v)
        b.close()
    print('%d falha(s)' % len(falhas)); sys.exit(1 if falhas else 0)
main()
