# -*- coding: utf-8 -*-
"""Versão nova: a seta que recolhe a barra lateral (29/12/2026) — emulador, conta fictícia.

O efeito geral de pressionar botão zerava o transform e a seta descia meia altura no meio do clique, que se perdia.
Aqui o mouse aperta e solta em vários pontos da seta (e a estrela de favorito também não pode pular).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_alca.py"
"""
import importlib.util, os, re, sys
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
R = []
def caso(nome, ok, det=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:300]) if det and not ok else '')); sys.stdout.flush()
CX = "(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })"
CURTA = "document.getElementById('tabstrip').classList.contains('collapsed')"

site = F.subir_site()
with sync_playwright() as p:
    NF.preparar()
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
    ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())   # nada sai para os Workers de produção
    pg = F.entrar(ctx, 'admin@exemplo.test')
    F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
    pg.set_viewport_size({'width': 1440, 'height': 900}); pg.goto(F.BASE + '/novo/index.html')
    F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('.rt-alca')", 30000); pg.wait_for_timeout(2500)
    try: F.fechar_lembrete_diretoria(pg, 2500)
    except Exception: pass
    if pg.evaluate(CURTA): pg.locator('.rt-alca').click(); pg.wait_for_timeout(500)
    for nome, fx, fy in (('meio', .5, .5), ('alto', .5, .08), ('baixo', .5, .92), ('esquerda', .1, .5), ('direita', .9, .5), ('logo acima', .5, -.2), ('logo abaixo', .5, 1.2)):
        x, y, w, h = pg.evaluate(CX + "('.rt-alca')"); antes = pg.evaluate(CURTA)
        px, py = x + w * fx, y + h * fy
        pg.mouse.move(px, py); pg.wait_for_timeout(200); y1 = pg.evaluate(CX + "('.rt-alca')")
        pg.mouse.down(); pg.wait_for_timeout(250); y2 = pg.evaluate(CX + "('.rt-alca')")
        pg.mouse.up(); pg.wait_for_timeout(600)
        meio = lambda c: c[1] + c[3] / 2
        caso('apertar no ponto "%s": a seta não sai do lugar' % nome, abs(meio(y1) - meio(y2)) < 1.5, (y1, y2))
        caso('soltar no ponto "%s": a barra %s' % (nome, 'abre' if antes else 'recolhe'), pg.evaluate(CURTA) != antes)
    b.close()
site.shutdown()
print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
