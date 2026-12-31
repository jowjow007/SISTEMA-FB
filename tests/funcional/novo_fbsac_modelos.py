# -*- coding: utf-8 -*-
"""Versão nova: FB SAC com os dois números ligados e modelo aprovado fora das 24 h (31/12/2026). Emulador, dados fictícios.

FBSAC_SERVIDOR = server_numeros.mjs.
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
            P.abrir_pasta(pa, 'fb-sac', 4000); fs = P.quadro(pa, 'fb-sac')
            F.esperar(fs, "!document.getElementById('app').hidden && !!document.querySelector('.cartao')", 25000)
            meta = lambda: __import__('json').loads(urllib.request.urlopen('http://127.0.0.1:8782/__meta').read())
            abre = lambda nome: (fs.evaluate("n => [...document.querySelectorAll('.cartao')].find(c => c.textContent.includes(n)).click()", nome), pa.wait_for_timeout(1500))
            fs.evaluate("document.querySelector('#numeroSac [data-num=atendimento]').click()"); F.esperar(fs, "document.querySelectorAll('.cartao').length === 2", 8000)
            caso('Atendimento ligado: a fila abre com as conversas dele', fs.evaluate("[...document.querySelectorAll('.cartao-nome')].map(x => x.textContent.split(' ')[0]).join()") == 'Marta,Otávio' and fs.evaluate("document.getElementById('numeroFora').hidden"))
            abre('Marta'); caso('dentro das 24 h: escreve normalmente, sem botão de modelo', fs.evaluate("document.getElementById('sendHint').hidden && !document.getElementById('resolver').hidden && !document.getElementById('puxar').hidden"))
            fs.fill('#body', 'Resposta pelo Atendimento (teste)'); fs.evaluate("document.getElementById('sendNow').click()"); ok = F.esperar(pa, "true", 10); pa.wait_for_timeout(2500)
            m = meta()[-1:]; caso('a resposta sai pelo número do Atendimento', m and m[0]['de'] == '222222' and 'Resposta pelo Atendimento' in m[0]['text']['body'], m)
            abre('Otávio'); caso('fora das 24 h: caixa travada, com o botão de modelo', fs.evaluate("!document.getElementById('sendHint').hidden && !document.getElementById('sendHintModelo').hidden && document.getElementById('sendNow').disabled"), fs.evaluate("document.getElementById('sendHintText').textContent"))
            foto(pa, 'm1-aviso'); fs.evaluate("document.getElementById('sendHintModelo').click()"); F.esperar(fs, "!document.getElementById('moCorpo').hidden", 8000)
            q = fs.evaluate("[document.getElementById('moPara').textContent, document.querySelectorAll('#moLista option').length, document.getElementById('moEnviar').disabled]"); caso('janela: diz para quem e por qual número', 'Otávio' in q[0] and 'Atendimento' in q[0] and q[1] == 2, q)
            fs.evaluate("(() => { const s = document.getElementById('moLista'); s.selectedIndex = [...s.options].findIndex(o => /retorno/i.test(o.text)); s.dispatchEvent(new Event('change')); })()")
            q = fs.evaluate("[[...document.querySelectorAll('#moCampos input')].map(i => i.value), document.getElementById('moEnviar').disabled]"); caso('nome já preenchido; não envia com campo vazio', q == [['Otávio', ''], True], q); foto(pa, 'm2-janela-claro')
            fs.evaluate("(() => { const i = document.querySelectorAll('#moCampos input')[1]; i.value = 'seu contrato'; i.dispatchEvent(new Event('input')); })()")
            q = fs.evaluate("document.getElementById('moPrevia').textContent"); caso('prévia mostra o texto pronto', q == 'Olá, Otávio! Aqui é do escritório Fonseca Braga. Podemos falar sobre seu contrato?', q)
            pa.click('#rt-tema'); pa.wait_for_timeout(700); foto(pa, 'm3-janela-escuro'); n = len(meta())
            fs.evaluate("(() => { const b = document.getElementById('moEnviar'); b.click(); b.click(); })()"); pa.wait_for_timeout(2500); m = meta()
            caso('clique duplo envia um só, pelo Atendimento', len(m) == n + 1 and m[-1]['de'] == '222222' and m[-1]['type'] == 'template' and [x['text'] for x in m[-1]['template']['components'][0]['parameters']] == ['Otávio', 'seu contrato'], m[n:])
            caso('aparece na conversa e a janela fecha', fs.evaluate("!document.getElementById('modeloDlg').open && document.getElementById('mensagens').textContent.includes('Podemos falar sobre seu contrato?')"))
            fs.evaluate("document.getElementById('novoContato').click()"); pa.wait_for_timeout(300); q = fs.evaluate("[document.getElementById('ncNumeroCaixa').hidden, document.getElementById('ncNumero').value]"); caso('novo contato: escolhe o número, já no que está aberto', q == [False, 'atendimento'], q); foto(pa, 'm4-novo')
            fs.fill('#ncNome', 'Contato Novo (fictício)'); fs.fill('#ncFone', '34999990000'); fs.evaluate("document.getElementById('ncSalvar').click()"); pa.wait_for_timeout(2500)
            q = fs.evaluate("[document.getElementById('convNome').textContent, document.getElementById('sendHintModelo').hidden, document.querySelector('#numeroSac .ativo').dataset.num]"); caso('contato novo abre no Atendimento, com o botão de modelo', q == ['Contato Novo (fictício)', False, 'atendimento'], q)
            pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(900); fs.evaluate("document.getElementById('sendHintModelo').click()"); pa.wait_for_timeout(1500); q = fs.evaluate("(() => { const r = document.getElementById('modeloDlg').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()"); caso('celular: a janela cabe na tela', q); foto(pa, 'm5-celular')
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
