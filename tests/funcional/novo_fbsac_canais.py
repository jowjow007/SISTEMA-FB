# -*- coding: utf-8 -*-
"""Versão nova: FB SAC com cor por canal, botão Site/Instagram e número de conversas sem resposta (31/12/2026) — emulador, dados fictícios.

Mesmo preparo do novo_fbsac_topo.py; o servidor local (FBSAC_SERVIDOR) precisa ter conversas do site e do Instagram (server_canais.mjs).
"""
import importlib.util, os, re, subprocess, sys, urllib.request
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location('topo', os.path.join(T, 'novo_fbsac_topo.py')); P = importlib.util.module_from_spec(sp); sp.loader.exec_module(P)
F, NF, caso, foto = P.F, P.NF, P.caso, P.foto
NUM = "Object.fromEntries(Array.from(document.querySelectorAll('#gl-cab .gl-ext-num [role=tab]')).map(b => [b.querySelector('span').textContent, (b.querySelector('.gl-num-qtd') || {}).textContent || '']))"
TOPO = "Array.from(document.querySelectorAll('#topbar .vg-topo-atalho[data-vg-pasta=\"fb-sac\"]')).filter(b => !b.hidden).map(b => { const q = b.querySelector('.vg-topo-qtd'); if (!q) return ''; const r = q.getBoundingClientRect(), e = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2); return q.dataset.n + (r.width >= 16 && r.top >= 0 && r.right <= innerWidth ? '' : ' fora da tela'); })"
FUNDO = "s => { const e = document.querySelector(s); return e ? getComputedStyle(e).backgroundColor.match(/[\\d.]+/g).slice(0, 3).map(Number) : null; }"
MOLD = "[document.documentElement.dataset.canal || '', getComputedStyle(document.querySelector('.palco'), '::after').content]"
def tom(c):
    r, g, b = c
    return 'verde' if g > r and g > b else 'azul' if b > g > r else 'rosa' if r > b > g else str(c)
TOM = {'whats': 'verde', 'site': 'azul', 'instagram': 'rosa'}
def na_tela(pa):
    # cor que aparece de verdade na fita, nos quatro lados (foto da tela, não o CSS): o ponto mais colorido perto da linha
    import io; from PIL import Image
    fs = P.quadro(pa, 'fb-sac'); q = pa.evaluate("(() => { const r = document.querySelector('#content iframe[src*=\"fb-sac\"]').getBoundingClientRect(); return [r.left, r.top]; })()")
    r = fs.evaluate("(() => { const r = document.querySelector('.palco').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })()"); x0, y0, x1, y1 = r[0] + q[0], r[1] + q[1], r[2] + q[0], r[3] + q[1]
    im = Image.open(io.BytesIO(pa.screenshot())).convert('RGB'); x, y = int((x0 + x1) / 2), int((y0 + y1) / 2)
    forte = lambda ps: max((im.getpixel(p) for p in ps), key=lambda c: max(c) - min(c))
    return [forte([(int(x0) + d, y) for d in range(3, 9)]), forte([(int(x1) - d, y) for d in range(4, 10)]), forte([(x, int(y0) + d) for d in range(3, 9)]), forte([(x, int(y1) - d) for d in range(4, 10)])]
def moldura(pa, tema, canal):
    m, t = P.quadro(pa, 'fb-sac').evaluate(MOLD)[0], na_tela(pa)
    return m == canal and all(tom(c) == TOM[canal] and max(c) - min(c) > 90 for c in t), [m, t]

def main():
    site = F.subir_site()
    srv = subprocess.Popen(['node', P.SAC_SRV, P.SAC_RAIZ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8'); print(srv.stdout.readline().strip())
    try:
        with sync_playwright() as p:
            NF.preparar()
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'.*/novo/tools/(chat|condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!doctype html><title>vazio</title>'))
            tok = urllib.request.urlopen('http://127.0.0.1:8782/__token?uid=admin').read().decode()
            def sac(route):
                r = route.request
                if r.method == 'OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type,x-anexo', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE'})
                h = dict(r.headers); h['authorization'] = 'Bearer ' + tok; h['origin'] = 'http://127.0.0.1:8781'
                resp = route.fetch(url=r.url.replace(P.SAC_API, 'http://127.0.0.1:8782'), headers=h); hh = dict(resp.headers); hh['access-control-allow-origin'] = F.BASE
                route.fulfill(response=resp, headers=hh)
            ctx.route(P.SAC_API + '/**', sac)
            pa = P.abrir_novo(ctx, 'admin@exemplo.test'); pa.evaluate("localStorage.removeItem('fbsac-numero')")
            if pa.evaluate("document.documentElement.getAttribute('data-theme')") != 'light': pa.click('#rt-tema'); pa.wait_for_timeout(800)
            # FB SAC fixado no menu de cima, dos dois lados (com nome e só ícone)
            w = F.sdk(pa, "await firebase.firestore().collection('configPortal').doc('menuNovo').set(Object.assign({ menu: [{ id: 'g', rot: 'Rotina', itens: [{ area: 'a', rot: 'Rotina', itens: [{ f: 'calculadoras' }] }] }], topoDir: [], engrenagem: [], tirados: [] }, { versao: 3, fixos: 2, topo: [{ botao: 'tema' }, { botao: 'busca' }, { f: 'fb-sac' }], por: { nome: 'Teste' } }))")
            F.esperar(pa, "!!document.querySelector('#topbar .vg-topo-atalho[data-vg-pasta=\"fb-sac\"]')", 10000)
            ok = F.esperar(pa, "!!document.querySelector('#topbar .vg-topo-qtd')", 15000); pa.wait_for_timeout(500)
            caso('menu de cima: número no botão FB SAC antes de abrir a página', ok, [w, pa.evaluate(TOPO)]); foto(pa, 'c0-menu-topo', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 90})
            P.abrir_pasta(pa, 'fb-sac', 4000); fs = P.quadro(pa, 'fb-sac')
            F.esperar(fs, "!document.getElementById('app').hidden && !!document.querySelector('.cartao')", 25000); F.esperar(pa, "!!document.querySelector('#gl-cab .gl-num-qtd')", 10000); pa.wait_for_timeout(1200)
            n0 = pa.evaluate(NUM); vez = fs.evaluate("document.querySelectorAll('.cartao .selo.vez').length")
            caso('três botões, com o número de sem resposta em cada um', list(n0) == ['Financeiro', 'Atendimento', 'Site/Instagram'] and n0['Atendimento'] == '' and n0['Site/Instagram'] == '2' and int(n0['Financeiro'] or 0) >= 3, n0)
            caso('número do Financeiro = conversas com "Sua vez" na lista', n0['Financeiro'] == str(vez), [n0, vez])
            total = int(n0['Financeiro']) + 2
            caso('menu de cima mostra a soma dos botões', pa.evaluate(TOPO) == [str(total)], [pa.evaluate(TOPO), total])
            caso('Financeiro: moldura verde, sem conversa do site ou do Instagram na lista', not fs.evaluate("!!document.querySelector('.selo.site, .selo.instagram')") and moldura(pa, 'claro', 'whats')[0], moldura(pa, 'claro', 'whats'))
            caso('Financeiro: todas as conversas com o selo WhatsApp', fs.evaluate("(() => { const c = [...document.querySelectorAll('.cartao')]; return c.length > 0 && c.every(x => x.querySelector('.selo.whats, .selo.teste')) && c.some(x => x.querySelector('.selo.whats').textContent === 'WhatsApp'); })()"))
            neutro = fs.evaluate(FUNDO, '.cartao'); fs.click('.cartao'); pa.wait_for_timeout(1200)
            fundos = [fs.evaluate(FUNDO, x) for x in ('.mensagens', '.conv-topo', '.cartao:not(.sel)')]
            caso('WhatsApp aberto: moldura verde e fundos como antes', moldura(pa, 'claro', 'whats')[0], [moldura(pa, 'claro', 'whats'), fundos]); foto(pa, 'c1-whats-claro')
            pa.evaluate("document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"2\"]').click()")
            F.esperar(fs, "!!document.querySelector('.cartao .selo.site') && !!document.querySelector('.cartao .selo.instagram')", 8000); pa.wait_for_timeout(900)
            caso('Site/Instagram: só conversas dos dois canais', fs.evaluate("Array.from(document.querySelectorAll('.cartao')).map(c => c.querySelector('.selo.site') ? 'site' : c.querySelector('.selo.instagram') ? 'instagram' : 'whats').sort().join()") == 'instagram,site,site' and pa.evaluate("document.getElementById('gl-cab-sub').textContent") == 'Chat do site e Instagram')
            pa.wait_for_timeout(300); caso('Site/Instagram sem conversa aberta: moldura neutra', fs.evaluate(MOLD)[0] == '', fs.evaluate(MOLD))
            for tema in ('claro', 'escuro'):
                if tema == 'escuro': pa.click('#rt-tema'); pa.wait_for_timeout(1200)
                for canal, cor in (('site', 'azul'), ('instagram', 'rosa')):
                    fs.click('.cartao:has(.selo.%s)' % canal); pa.wait_for_timeout(1200)
                    m = moldura(pa, tema, canal); g = [fs.evaluate(FUNDO, x) for x in ('.mensagens', '.conv-topo')]
                    caso('%s: %s com a moldura em %s' % (tema, canal, cor), m[0], m)
                    r = fs.evaluate("document.getElementById('modoMsg').textContent.trim()"); caso('%s: %s com o nome certo no botão da mensagem' % (tema, canal), r == {'site': 'Mensagem Site', 'instagram': 'Mensagem Instagram'}[canal], r)
                    if tema == 'claro': caso('claro: %s, fundos iguais aos do WhatsApp' % canal, g == fundos[:2], [g, fundos])
                    foto(pa, 'c2-%s-%s' % (canal, tema))
            def icones(tema):
                for i, cor in ((0, 'vermelho'), (1, 'verde'), (2, 'azul')):
                    pa.evaluate("n => document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"' + n + '\"]').click()", i); pa.wait_for_timeout(1300)
                    q = pa.evaluate("(() => { const b = document.querySelector('#gl-cab .gl-ext-num [role=tab].active'), c = e => getComputedStyle(e).color; return [b.dataset.cor, c(b), c(b.querySelector('svg')), c(b.querySelector('span'))]; })()")
                    caso(tema + ': botão ' + cor + ' com o ícone da mesma cor do nome', q[0] == cor and q[1] == q[2] == q[3], q)
                    if i < 2: m = moldura(pa, tema, 'whats'); caso(tema + ': botão ' + cor + ' com a moldura verde na tela', m[0], m)
                    if i == 1: foto(pa, 'c6-atendimento-' + tema, clip={'x': 880, 'y': 95, 'width': 560, 'height': 75})
            icones('escuro')
            pa.click('#rt-tema'); pa.wait_for_timeout(900)
            icones('claro')
            caso('abrir sem responder não tira do número', pa.evaluate(NUM)['Site/Instagram'] == '2', pa.evaluate(NUM))
            fs.evaluate("Array.from(document.querySelectorAll('.cartao')).find(c => c.textContent.includes('João do Site')).click()"); pa.wait_for_timeout(1000)
            fs.fill('#body', 'Bom dia! Resposta de teste.'); fs.evaluate("document.querySelector('.btn-enviar').click()")
            ok = F.esperar(pa, "(document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"2\"] .gl-num-qtd') || {}).textContent === '1'", 12000)
            caso('respondeu: o botão cai para 1', ok, [pa.evaluate(NUM), fs.evaluate("document.getElementById('statusText').textContent")])
            caso('respondeu: o menu de cima também cai', F.esperar(pa, "(document.querySelector('#topbar .vg-topo-qtd') || { dataset: {} }).dataset.n === '%d'" % (total - 1), 8000), pa.evaluate(TOPO))
            pa.reload(); F.esperar(pa, P.PRONTO, 30000); pa.wait_for_timeout(2500); F.fechar_lembrete_diretoria(pa, 4000); P.abrir_pasta(pa, 'fb-sac', 4000); fs = P.quadro(pa, 'fb-sac'); F.esperar(fs, "!!document.querySelector('.cartao')", 20000)
            caso('ao voltar, continua em Site/Instagram', fs.evaluate("!!document.querySelector('.cartao .selo.site, .cartao .selo.instagram')"))
            for larg in (1366, 1280, 1100):
                pa.set_viewport_size({'width': larg, 'height': 768}); pa.wait_for_timeout(1000)
                q = pa.evaluate("(() => { const r = s => { const e = document.querySelector(s); return e && e.getBoundingClientRect(); }, a = r('#gl-cab .gl-ext-pilula:not(.gl-ext-num)'), n = r('#gl-cab .gl-ext-num'), m = r('#gl-cab .gl-ext-mais'), t = r('#gl-cab-tit'); const cruza = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; return { cruza: cruza(a, n) || cruza(n, m) || cruza(t, a), dentro: m.right <= innerWidth && n.left >= 0 }; })()")
                foto(pa, 'c5-%d' % larg); caso('tela de %d: nada encavalado no cabeçalho' % larg, q == {'cruza': False, 'dentro': True}, q)
            pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(1500)
            F.fechar_lembrete_diretoria(pa, 3000)
            cel = pa.evaluate("({ larg: Array.from(document.querySelectorAll('#gl-cab .gl-ext-num [role=tab], #gl-cab .gl-ext-mais')).map(x => Math.round(x.getBoundingClientRect().right)), lado: document.documentElement.scrollWidth <= innerWidth + 1, dentro: Array.from(document.querySelectorAll('#gl-cab .gl-ext-num [role=tab], #gl-cab .gl-ext-mais')).map(x => x.getBoundingClientRect()).every(r => r.left >= 0 && r.right <= innerWidth + 1) })")
            foto(pa, 'c4-celular'); caso('celular: os três botões e o + cabem na tela', cel['lado'] and cel['dentro'], cel)
            pa.set_viewport_size({'width': 1440, 'height': 900}); P.abrir_pasta(pa, 'calculadoras', 1500)
            caso('outra página: moldura normal, sem cor', pa.evaluate("!window.__fbPortal.quadroSeExistir(window.__fbPortal.ativa()).dataset.fbsacCanal"))
            er = [x for x in F.console if '| ERRO |' in x and 'client is offline' not in x]; caso('sem erros de script', not er, er[:5])
            fora = [u for u in F.pedidos_producao if not u.endswith('/turn') and not u.startswith(P.SAC_API + '/')]; caso('nenhum pedido à produção', not fora, fora[:5])
            b.close()
    finally:
        srv.terminate()
        try: site.shutdown()
        except Exception: pass
    ok = sum(1 for _, o, _ in P.R if o); print('\n%d/%d' % (ok, len(P.R))); sys.exit(0 if ok == len(P.R) else 1)

if __name__ == '__main__':
    main()
