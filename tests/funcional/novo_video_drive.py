# -*- coding: utf-8 -*-
"""v444 (30/12/2026): botão "Não abriu? Assistir no Google Drive" nos Treinamentos e nos Comunicados (contas fictícias; o Google é simulado)."""
import importlib.util, os, re, sys
T = os.path.dirname(os.path.abspath(__file__))
def carregar(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = carregar('func', 'funcional.py'); NF = carregar('nf', 'novo_fotos.py')
from playwright.sync_api import sync_playwright
FOTOS = os.environ.get('FOTOS', ''); R = []
CID = '2026-10-29-videos-organizacao-aprovacao'
P1 = 'https://drive.google.com/file/d/12fTsL1PZwQQlIeI3iYW_kp97eEzaRnNL/view'
def caso(n, ok, det=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ('' if ok else ' — ' + str(det)[:400]), flush=True)
def foto(pg, n):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
def main():
    site = F.subir_site(); erros = []
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            for cid in ('2026-10-28-etiquetas-astrea',): F.gravar('comunicadosCiencia/%s_%s' % (cid, U['admin']), {'comunicadoId': cid, 'uid': U['admin'], 'nome': 'admin', 'em': {'__ts__': '2026-10-30T12:00:00Z'}})
            F.apagar('comunicadosCiencia/%s_%s' % (CID, U['admin']))   # o único comunicado sem ciência
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            ctx.route(re.compile(r'https://drive\.google\.com/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<body>drive simulado</body>'))
            pg = F.entrar(ctx, 'admin@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)))
            F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pg.set_viewport_size({'width': 1440, 'height': 900})
            # Treinamentos
            tr = ctx.new_page(); tr.on('pageerror', lambda e: erros.append(str(e))); tr.set_viewport_size({'width': 1440, 'height': 900})
            tr.goto(F.BASE + '/novo/tools/treinamentos/index.html'); tr.wait_for_timeout(800)
            tr.click('[data-goto="videos"]'); tr.wait_for_selector('[data-video-idx="1"]')
            for larg, alt, nome in ((1440, 900, 'computador'), (390, 780, 'celular')):
                tr.set_viewport_size({'width': larg, 'height': alt}); tr.click('[data-video-idx="1"]'); tr.wait_for_timeout(300)
                bx = tr.locator('#video-modal-drive-link').bounding_box()
                caso('Treinamentos (%s): botão aparece inteiro na tela' % nome, bx and bx['x'] >= 0 and bx['x'] + bx['width'] <= larg and bx['y'] + bx['height'] <= alt, bx)
                foto(tr, 'treinamentos-' + nome)
                if larg == 1440:
                    with ctx.expect_page() as np: tr.click('#video-modal-drive-link')
                    np.value.wait_for_load_state(); caso('Treinamentos: abre a parte 1 no Drive, em outra guia', np.value.url == P1, np.value.url); np.value.close()
                tr.click('#video-modal-close')
            tr.click('[data-video-idx="0"]'); tr.wait_for_timeout(200)
            caso('vídeo do próprio portal não mostra o botão', not tr.is_visible('#video-modal-drive')); tr.close()
            # (admin: a versão nova ainda devolve ao portal antigo quem não está liberado)
            # Comunicado obrigatório, ainda sem ciência
            pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2500)
            pg.wait_for_selector('#com-v0 [data-video]', timeout=20000)
            caso('Comunicado: botão só aparece depois de Assistir', pg.locator('.com-video-drive').count() == 0)
            pg.add_style_tag(content='#ca-bd{display:none!important}')   # janela do contrato de associação da conta fictícia, por cima
            pg.click('#com-v0 [data-video]'); pg.wait_for_timeout(500)
            lk = pg.locator('#com-v0 .com-video-drive a'); caso('Comunicado: link da parte 1', lk.get_attribute('href') == P1)
            lk.scroll_into_view_if_needed(); foto(pg, 'comunicado')
            seg = "() => Math.max(0, ...Object.keys(localStorage).filter(k => k.startsWith('fb-com-video-')).map(k => +localStorage[k] || 0))"
            # guia escondida SEM usar o botão: não conta
            esconder = "Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>'hidden'})"
            pg.evaluate(esconder); pg.wait_for_timeout(1200); a = pg.evaluate(seg); pg.wait_for_timeout(2500); c = pg.evaluate(seg)
            caso('guia escondida sem usar o botão: tempo parado, como antes', a == c, [a, c])
            with ctx.expect_page() as np: lk.click()
            pg.wait_for_timeout(3500); d = pg.evaluate(seg)
            caso('aberto pelo botão: tempo conta com a guia escondida', 2 <= d - c <= 5, [c, d])
            caso('ciência ainda travada antes do tempo mínimo', 'Assistido' not in pg.inner_text('#com-vst0'), pg.inner_text('#com-vst0'))
            pg.evaluate("window.__dn = Date.now; Date.now = () => window.__dn.call(Date) + 200000"); pg.wait_for_timeout(1500)
            caso('depois da duração do vídeo: parte 1 assistida', 'Assistido' in pg.inner_text('#com-vst0'), pg.inner_text('#com-vst0'))
            caso('parte 2 continua sem assistir', 'Não assistido' in pg.inner_text('#com-vst1'), pg.inner_text('#com-vst1'))
            pg.click('#com-v1 [data-video]'); pg.wait_for_timeout(1500)
            caso('trocar de vídeo troca o botão e volta a contagem normal', pg.locator('.com-video-drive').count() == 1 and 'Não assistido' in pg.inner_text('#com-vst1'))
            caso('sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
if __name__ == '__main__': main()
