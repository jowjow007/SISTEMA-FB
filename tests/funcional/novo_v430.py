# -*- coding: utf-8 -*-
"""Versão nova, v430 (28/12/2026): ajustar o corte da foto já salva (Meu Perfil e Dados cadastrais) e bolinhas maiores no topo.

Emulador, contas e dados fictícios. Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_v430.py"
"""
import importlib.util, os, re, sys, base64
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = mod('func', 'funcional.py'); NF = mod('nf', 'novo_fotos.py')
FOTOS = os.environ.get('FOTOS', ''); R = []
def caso(n, ok, d=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ((' — ' + str(d)[:400]) if d and not ok else '')); sys.stdout.flush()
def foto(pg, n, **k):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'), **k)
IMG = "(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#2a6'; x.fillRect(0, 0, 600, 400); x.fillStyle = '#d22'; x.fillRect(0, 0, 200, 400); return c.toDataURL('image/png'); })()"
COR = "(sel) => new Promise(ok => { const u = document.querySelector(sel).style.backgroundImage.slice(5, -2), i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); ok([i.width, ...x.getImageData(90, 110, 1, 1).data.slice(0, 3)]); }; i.src = u; })"
def main():
    site = F.subir_site()
    try:
        with sync_playwright() as p:
            NF.preparar(); b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b); erros = []
            ctx.route(re.compile(r'.*/novo/tools/(chat|condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            pg = F.entrar(ctx, 'admin@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pg.on('pageerror', lambda e: erros.append(str(e)[:200])); pg.set_viewport_size({'width': 1440, 'height': 900})
            pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')", 30000); pg.wait_for_timeout(2000)
            try: F.fechar_lembrete_diretoria(pg, 2000)
            except Exception: pass
            # bolinhas (três pessoas fictícias na faixa de quem está online)
            pg.evaluate("document.getElementById('online-strip').innerHTML = '<span class=\"online-face\" title=\"Ana\">A</span><span class=\"online-face ausente\" title=\"Beto\">B</span><span class=\"online-face mais\" title=\"outros\">+4</span>'")
            try: F.esperar(pg, "document.querySelectorAll('#rt-eu-on .rt-bol').length >= 2", 5000)
            except Exception: pass
            d = pg.evaluate("(() => { const t = document.getElementById('topbar').getBoundingClientRect(); return [...document.querySelectorAll('#rt-eu-on .rt-bol')].map(e => { const r = e.getBoundingClientRect(); return [r.width, r.height, r.top >= t.top && r.bottom <= t.bottom]; }); })()")
            caso('bolinhas de online e ausente com 18 px e dentro do topo', len(d) >= 2 and all(x[1] == 18 and x[2] for x in d), d); foto(pg, 'v430-bolinhas', clip={'x': 900, 'y': 0, 'width': 540, 'height': 90})
            img = base64.b64decode(pg.evaluate(IMG).split(',')[1]); arq = {'name': 'foto-ficticia.png', 'mimeType': 'image/png', 'buffer': img}
            # Meu Perfil
            pf = ctx.new_page(); pf.on('pageerror', lambda e: erros.append(str(e)[:200])); pf.goto(F.BASE + '/novo/tools/perfil/index.html')
            F.esperar(pf, "getComputedStyle(document.getElementById('app')).display !== 'none' && !document.getElementById('foto-corte').hidden", 25000)
            caso('Meu Perfil: foto antiga já mostra "Ajustar corte da foto atual"', True)
            pf.click('#foto-corte'); pf.wait_for_selector('.rf-veu.aberto'); e0 = pf.evaluate('window.__fbRecorteEstado()'); pf.fill('.rf-zoom input', '0'); pf.wait_for_timeout(200); e1 = pf.evaluate('window.__fbRecorteEstado()')
            caso('foto já salva: abre sem escolher arquivo e dá para afastar além do corte antigo', e0['W'] > 0 and e1['s'] < e0['s'] * .7, [e0, e1]); foto(pf, 'v430-afastar'); pf.click('.rf-cancelar'); pf.wait_for_timeout(300)
            pf.set_input_files('#photo-input', arq); pf.wait_for_selector('.rf-veu.aberto'); pf.wait_for_timeout(300); pf.click('.rf-usar'); pf.wait_for_timeout(500)
            c0 = pf.evaluate(COR, '#photo-preview')
            pf.click('#foto-corte'); pf.wait_for_selector('.rf-veu.aberto'); pf.wait_for_timeout(300); e = pf.evaluate('window.__fbRecorteEstado()')
            for _ in range(8): pf.click('.rf-setas [data-m="-1,0"]')
            pf.wait_for_timeout(400); pf.click('.rf-usar'); pf.wait_for_timeout(500); c1 = pf.evaluate(COR, '#photo-preview')
            caso('mudar o corte usa a foto inteira (480 x 320), não só o pedaço', e['W'] == 480 and e['H'] == 320, e)
            caso('o corte mudou (verde virou vermelho no canto) e continua em 220 px', c0[2] > c0[1] and c1[1] > c1[2] and c1[0] == 220, [c0, c1]); foto(pf, 'v430-perfil')
            uid = pf.evaluate("firebase.auth().currentUser.uid")
            r = pf.evaluate("""async uid => { const f = window.FBRecorteFoto, u = document.getElementById('photo-preview').style.backgroundImage.slice(5, -2);
              await firebase.firestore().collection('perfis').doc(uid).set({ photoBase64: u, fotoInteira: 'data:image/jpeg;base64,AAAA', fotoInteiraDe: f.marca(u) }, { merge: true });
              const p = (await firebase.firestore().collection('perfis').doc(uid).get()).data(); return [!!f.inteiraDe(p), f.inteiraDe(Object.assign({}, p, { photoBase64: u + 'x' })) === null]; }""", uid)
            caso('grava com as regras atuais; se outra tela trocar a foto, a "inteira" antiga é ignorada', r == [True, True], r)
            # Dados cadastrais
            pg.evaluate("uid => window.__editUserDados(uid)", uid); F.esperar(pg, "document.getElementById('edit-dados-backdrop').classList.contains('show') && !document.getElementById('dados-foto-corte').hidden", 15000)
            pg.set_input_files('#dados-foto-input', arq); pg.wait_for_selector('.rf-veu.aberto'); pg.wait_for_timeout(300); pg.click('.rf-usar'); pg.wait_for_timeout(400); c3 = pg.evaluate(COR, '#dados-foto-preview')
            pg.click('#dados-foto-corte'); pg.wait_for_selector('.rf-veu.aberto'); pg.wait_for_timeout(300)
            for _ in range(8): pg.click('.rf-setas [data-m="-1,0"]')
            pg.wait_for_timeout(400); pg.click('.rf-usar'); pg.wait_for_timeout(500); c2 = pg.evaluate(COR, '#dados-foto-preview'); caso('Dados cadastrais: mesmo ajuste', c3[2] > c3[1] and c2[1] > c2[2], [c3, c2])
            pg.click('#edit-dados-salvar'); pg.wait_for_timeout(2500)
            s = pf.evaluate("async uid => { const p = (await firebase.firestore().collection('perfis').doc(uid).get({ source: 'server' })).data(); return [p.photoBase64.length, (window.FBRecorteFoto.inteiraDe(p) || '').length]; }", uid)
            caso('Dados cadastrais: salva a foto e a inteira (menos de 60 KB)', s[0] > 500 and 500 < s[1] < 60000, s)
            caso('sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
main()
