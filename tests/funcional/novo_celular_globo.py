# -*- coding: utf-8 -*-
"""App no celular: o globo do Menu (Dados do escritório) abre inteiro entre o topo e a barra de baixo, com botão de fechar sempre à vista. SEM_DADOS=1 não grava de novo."""
import os, sys
import novo_celular_telas as N
from playwright.sync_api import sync_playwright
C, F, t = N.C, N.F, N.t
VE = """() => { const v = e => { if (!e) return null; const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2, p = document.elementFromPoint(x, y); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), toca: !!p && (p === e || e.contains(p)) } };
  return { h: innerHeight, caixa: v(document.getElementById('company-modal-box')), fechar: v(document.getElementById('company-modal-close')), x: v(document.getElementById('mfb-dados-x')), nav: v(document.querySelector('#mfb-nav [data-a=inicio]')), navTopo: document.getElementById('mfb-nav').getBoundingClientRect().top } }"""
if not os.environ.get('SEM_DADOS'): N.dados(N.NF.preparar())
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    for tema, w, h in (('light', 390, 844), ('dark', 360, 640)):
        ctx, pg, erros = C.abrir(b, 'admin@exemplo.test', tema); pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(800)
        aberto = lambda: pg.evaluate("document.getElementById('company-modal-backdrop').classList.contains('show')")
        def abre():
            if not pg.evaluate("document.getElementById('tabstrip').classList.contains('mobile-open')"): N.x_menu(pg)
            pg.locator('#company-badge-btn').scroll_into_view_if_needed(); pg.wait_for_timeout(300); pg.click('#company-badge-btn'); pg.wait_for_timeout(700)
        n = '%s %dx%d: ' % (tema, w, h); abre(); N.foto(pg, 'globo-%s' % tema); m = pg.evaluate(VE); print(m, flush=True)
        t(n + 'caixa inteira acima da barra de baixo', m['caixa']['top'] >= 0 and m['caixa']['bottom'] <= m['navTopo'], m)
        t(n + 'X à vista e tocável', bool(m['x'] and m['x']['toca']), m); t(n + 'barra de baixo à vista e tocável', m['nav']['toca'], m)
        pg.click('#mfb-dados-x', timeout=3000); t(n + 'X fecha', not aberto()); abre()
        pg.locator('#company-modal-close').scroll_into_view_if_needed(); N.foto(pg, 'globo-fim-%s' % tema); pg.click('#company-modal-close', timeout=3000); t(n + 'Fechar fecha', not aberto()); abre()
        pg.click('#mfb-nav [data-a=inicio]', timeout=3000); pg.wait_for_timeout(500); t(n + 'barra de baixo fecha e navega', not aberto())
        t(n + 'sem erro de script', not erros, erros); ctx.close()
    ctx, pg, erros = C.abrir(b, 'admin@exemplo.test', 'light'); pg.set_viewport_size({'width': 1280, 'height': 800}); pg.wait_for_timeout(1200)
    pg.evaluate("document.getElementById('company-badge-btn').click()"); pg.wait_for_timeout(500); N.foto(pg, 'globo-pc'); m = pg.evaluate(VE); t('computador: sem o X do celular, Fechar funciona', pg.evaluate("!document.getElementById('mfb-dados-x') || !document.getElementById('mfb-dados-x').offsetHeight") and pg.evaluate("(document.getElementById('company-modal-close').click(), !document.getElementById('company-modal-backdrop').classList.contains('show'))"), m); b.close()
print('RESULTADO: %d ok, %d falha(s)' % tuple(N.ok), flush=True); sys.exit(1 if N.ok[1] else 0)
