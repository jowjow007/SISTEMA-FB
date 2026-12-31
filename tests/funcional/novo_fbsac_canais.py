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
def tom(c):
    r, g, b = c
    return 'verde' if g > r and g > b else 'azul' if b > g > r else 'rosa' if r > b > g else str(c)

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
            caso('Financeiro: só WhatsApp, fundo verde', fs.evaluate("Array.from(document.querySelectorAll('.cartao')).every(c => c.dataset.canal === 'whats')") and tom(fs.evaluate(FUNDO, '.cartao')) == 'verde', fs.evaluate(FUNDO, '.cartao'))
            fs.click('.cartao'); pa.wait_for_timeout(1200)
            caso('WhatsApp aberto: conversa e topo do contato em verde', tom(fs.evaluate(FUNDO, '.mensagens')) == 'verde' and tom(fs.evaluate(FUNDO, '.conv-topo')) == 'verde', fs.evaluate(FUNDO, '.mensagens')); foto(pa, 'c1-whats-claro')
            pa.evaluate("document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"2\"]').click()")
            F.esperar(fs, "!!document.querySelector('.cartao[data-canal=site]') && !!document.querySelector('.cartao[data-canal=instagram]')", 8000); pa.wait_for_timeout(900)
            caso('Site/Instagram: só conversas dos dois canais', fs.evaluate("Array.from(document.querySelectorAll('.cartao')).map(c => c.dataset.canal).sort().join()") == 'instagram,site,site' and pa.evaluate("document.getElementById('gl-cab-sub').textContent") == 'Chat do site e Instagram')
            for tema in ('claro', 'escuro'):
                if tema == 'escuro': pa.click('#rt-tema'); pa.wait_for_timeout(1200)
                for canal, cor in (('site', 'azul'), ('instagram', 'rosa')):
                    fs.click('.cartao[data-canal=%s]' % canal); pa.wait_for_timeout(1000)
                    f = [fs.evaluate(FUNDO, x) for x in ('.cartao[data-canal=%s]' % canal, '.mensagens', '.conv-topo')]
                    caso('%s: %s com contato, conversa e topo em %s' % (tema, canal, cor), all(tom(x) == cor for x in f), f)
                    foto(pa, 'c2-%s-%s' % (canal, tema))
                    fs.evaluate("document.querySelector('.conv-contato').click()"); pa.wait_for_timeout(600)
                    caso('%s: %s, ficha do contato em %s' % (tema, canal, cor), fs.evaluate("!document.getElementById('gaveta').hidden") and tom(fs.evaluate(FUNDO, '.gaveta')) == cor, fs.evaluate(FUNDO, '.gaveta'))
                    if canal == 'site': foto(pa, 'c3-ficha-' + tema)
                    fs.click('#fecharGaveta'); pa.wait_for_timeout(300)
            pa.click('#rt-tema'); pa.wait_for_timeout(900)
            caso('abrir sem responder não tira do número', pa.evaluate(NUM)['Site/Instagram'] == '2', pa.evaluate(NUM))
            fs.evaluate("Array.from(document.querySelectorAll('.cartao')).find(c => c.textContent.includes('João do Site')).click()"); pa.wait_for_timeout(1000)
            fs.fill('#body', 'Bom dia! Resposta de teste.'); fs.evaluate("document.querySelector('.btn-enviar').click()")
            ok = F.esperar(pa, "(document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"2\"] .gl-num-qtd') || {}).textContent === '1'", 12000)
            caso('respondeu: o botão cai para 1', ok, [pa.evaluate(NUM), fs.evaluate("document.getElementById('statusText').textContent")])
            caso('respondeu: o menu de cima também cai', F.esperar(pa, "(document.querySelector('#topbar .vg-topo-qtd') || { dataset: {} }).dataset.n === '%d'" % (total - 1), 8000), pa.evaluate(TOPO))
            pa.reload(); F.esperar(pa, P.PRONTO, 30000); pa.wait_for_timeout(2500); F.fechar_lembrete_diretoria(pa, 4000); P.abrir_pasta(pa, 'fb-sac', 4000); fs = P.quadro(pa, 'fb-sac'); F.esperar(fs, "!!document.querySelector('.cartao')", 20000)
            caso('ao voltar, continua em Site/Instagram', fs.evaluate("document.querySelector('.cartao').dataset.canal !== 'whats'"))
            for larg in (1366, 1280, 1100):
                pa.set_viewport_size({'width': larg, 'height': 768}); pa.wait_for_timeout(1000)
                q = pa.evaluate("(() => { const r = s => { const e = document.querySelector(s); return e && e.getBoundingClientRect(); }, a = r('#gl-cab .gl-ext-pilula:not(.gl-ext-num)'), n = r('#gl-cab .gl-ext-num'), m = r('#gl-cab .gl-ext-mais'), t = r('#gl-cab-tit'); const cruza = (x, y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1; return { cruza: cruza(a, n) || cruza(n, m) || cruza(t, a), dentro: m.right <= innerWidth && n.left >= 0 }; })()")
                foto(pa, 'c5-%d' % larg); caso('tela de %d: nada encavalado no cabeçalho' % larg, q == {'cruza': False, 'dentro': True}, q)
            pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(1500)
            F.fechar_lembrete_diretoria(pa, 3000)
            cel = pa.evaluate("({ larg: Array.from(document.querySelectorAll('#gl-cab .gl-ext-num [role=tab], #gl-cab .gl-ext-mais')).map(x => Math.round(x.getBoundingClientRect().right)), lado: document.documentElement.scrollWidth <= innerWidth + 1, dentro: Array.from(document.querySelectorAll('#gl-cab .gl-ext-num [role=tab], #gl-cab .gl-ext-mais')).map(x => x.getBoundingClientRect()).every(r => r.left >= 0 && r.right <= innerWidth + 1) })")
            foto(pa, 'c4-celular'); caso('celular: os três botões e o + cabem na tela', cel['lado'] and cel['dentro'], cel)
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
