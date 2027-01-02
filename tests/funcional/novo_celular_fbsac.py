# -*- coding: utf-8 -*-
"""App no celular: FB SAC com conversas (servidor local de teste), 390 px, claro e escuro. Precisa de FBSAC_SERVIDOR e FBSAC_RAIZ."""
import importlib.util, os, subprocess, sys, urllib.request
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location('topo', os.path.join(T, 'novo_fbsac_topo.py')); P = importlib.util.module_from_spec(sp); sp.loader.exec_module(P)
F, NF, caso, foto = P.F, P.NF, P.caso, P.foto
def main():
    temas = (os.environ.get('TEMA') or 'light,dark').split(',')
    site = F.subir_site(); srv = subprocess.Popen(['node', P.SAC_SRV, P.SAC_RAIZ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8'); print(srv.stdout.readline().strip())
    try:
        with sync_playwright() as p:
            NF.preparar(); b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b); tok = urllib.request.urlopen('http://127.0.0.1:8782/__token?uid=admin').read().decode()
            def sac(route):
                r = route.request
                if r.method == 'OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type,x-anexo', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE'})
                h = dict(r.headers); h['authorization'] = 'Bearer ' + tok; h['origin'] = 'http://127.0.0.1:8781'
                x = route.fetch(url=r.url.replace(P.SAC_API, 'http://127.0.0.1:8782'), headers=h); hh = dict(x.headers); hh['access-control-allow-origin'] = F.BASE; route.fulfill(response=x, headers=hh)
            ctx.route(P.SAC_API + '/**', sac); pa = P.abrir_novo(ctx, 'admin@exemplo.test')
            for tema in temas:
                pa.set_viewport_size({'width': 1440, 'height': 900}); pa.wait_for_timeout(500)
                if (pa.evaluate("document.documentElement.getAttribute('data-theme')") or 'dark') != tema: pa.click('#rt-tema')
                pa.set_viewport_size({'width': 390, 'height': 844}); P.abrir_pasta(pa, 'fb-sac', 2500); fs = P.quadro(pa, 'fb-sac')
                F.esperar(fs, "!document.getElementById('app').hidden && !!document.querySelector('.cartao')", 20000); pa.wait_for_timeout(900)
                if fs.query_selector('.inbox.com-conversa .voltar'): fs.evaluate("document.getElementById('voltarLista').click()"); pa.wait_for_timeout(400)
                caso('lista sem rolagem lateral (%s)' % tema, fs.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")); foto(pa, 'sac-lista-' + tema)
                fs.evaluate("[...document.querySelectorAll('.cartao')].find(c => c.textContent.includes('Patrícia Gomes')).click()"); fs.wait_for_function("document.querySelectorAll('.msg').length > 0"); pa.wait_for_timeout(700)
                fs.evaluate("document.getElementById('body').scrollIntoView({block:'end'})"); pa.wait_for_timeout(300); foto(pa, 'sac-conversa-' + tema)
                caso('caixa de resposta alcançável (%s)' % tema, fs.evaluate("(() => { const r = document.getElementById('body').getBoundingClientRect(); return r.width > 120 && r.bottom <= innerHeight })()"))
                caso('botão Enviar na tela e acima da barra (%s)' % tema, fs.evaluate("(() => { const r = document.getElementById('sendNow').getBoundingClientRect(); return r.width >= 36 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight })()"), fs.evaluate("JSON.stringify(document.getElementById('sendNow').getBoundingClientRect())"))
            b.close()
    finally: srv.terminate(); site.shutdown()
    bons = sum(1 for r in P.R if r[1]); print('RESULTADO: %d de %d' % (bons, len(P.R))); sys.exit(0 if bons == len(P.R) else 1)
if __name__ == '__main__': main()
