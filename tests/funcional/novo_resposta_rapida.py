# -*- coding: utf-8 -*-
"""Versão nova: CPF/CNPJ/telefone formatados ao digitar, faixa do clique e tempo de espera em todas as ferramentas (31/12/2026).

Emulador, dados fictícios. Mesmo preparo do novo_fbsac_canais.py (FBSAC_SERVIDOR = server_canais.mjs)."""
import importlib.util, json, os, re, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
sp = importlib.util.spec_from_file_location('topo', os.path.join(T, 'novo_fbsac_topo.py')); P = importlib.util.module_from_spec(sp); sp.loader.exec_module(P)
F, NF, caso, foto = P.F, P.NF, P.caso, P.foto
MODO = ['lento']; ENVIOS = []
def main():
    site = F.subir_site()
    srv = subprocess.Popen(['node', P.SAC_SRV, P.SAC_RAIZ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8'); print(srv.stdout.readline().strip())
    try:
        with sync_playwright() as p:
            NF.preparar()
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
            tok = urllib.request.urlopen('http://127.0.0.1:8782/__token?uid=admin').read().decode()
            def sac(route):
                r = route.request
                if r.method == 'POST' and r.url.endswith('/messages'):
                    ENVIOS.append(r.post_data_json['body'])
                    if MODO[0] == 'recusa': return route.fulfill(status=409, headers={'access-control-allow-origin': F.BASE}, content_type='application/json', body=json.dumps({'error': 'Recusa de teste'}))
                    if MODO[0] == 'cai': return route.abort()
                if r.method == 'OPTIONS': return route.fulfill(status=204, headers={'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type,x-anexo', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE'})
                h = dict(r.headers); h['authorization'] = 'Bearer ' + tok; h['origin'] = 'http://127.0.0.1:8781'
                resp = route.fetch(url=r.url.replace(P.SAC_API, 'http://127.0.0.1:8782'), headers=h); hh = dict(resp.headers); hh['access-control-allow-origin'] = F.BASE
                route.fulfill(response=resp, headers=hh)
            ctx.route(P.SAC_API + '/**', sac); LENTO = "(() => { const o = window.fetch; window.__espera = 3000; window.fetch = (u, x) => /\\/messages$/.test(String(u)) ? new Promise(r => setTimeout(r, window.__espera)).then(() => o(u, x)) : o(u, x); })()"
            pa = P.abrir_novo(ctx, 'admin@exemplo.test'); pa.evaluate("localStorage.removeItem('fbsac-numero')")
            if pa.evaluate("document.documentElement.getAttribute('data-theme')") != 'light': pa.click('#rt-tema'); pa.wait_for_timeout(800)
            P.abrir_pasta(pa, 'fb-sac', 4000); fs = P.quadro(pa, 'fb-sac')
            F.esperar(fs, "!document.getElementById('app').hidden && !!document.querySelector('.cartao')", 25000)
            fs.evaluate("document.getElementById('novoContatoDlg').showModal()"); fs.locator('#ncFone').press_sequentially('34999998888')
            caso('FB SAC, novo contato: telefone se formata', fs.input_value('#ncFone') == '(34) 99999-8888', fs.input_value('#ncFone')); foto(pa, 'r1-fbsac'); fs.evaluate("document.getElementById('novoContatoDlg').close()")
            fs.locator('#busca').press_sequentially('34999998888'); caso('busca não é formatada', fs.input_value('#busca') == '34999998888'); fs.fill('#busca', '')
            P.abrir_pasta(pa, 'contratos', 4500); ct = P.quadro(pa, 'contratos')
            D = "([id, v]) => { const e = document.getElementById(id); e.value = ''; for (const ch of v) { const p = e.selectionStart; e.value = e.value.slice(0, p) + ch + e.value.slice(p); e.setSelectionRange(p + 1, p + 1); e.dispatchEvent(new Event('input', { bubbles: true })); } return e.value; }"
            r = [ct.evaluate(D, x) for x in (['sn-cpf', '12345678901'], ['pj-cnpj', '12345678000199'], ['pj-cnpj', '12abc34501de35'], ['pj-whatsapp', '34999998888'], ['sn-cpf', 'a confirmar'])]
            caso('Contratos: CPF, CNPJ (também com letras) e WhatsApp; texto livre fica', r == ['123.456.789-01', '12.345.678/0001-99', '12.ABC.345/01DE-35', '(34) 99999-8888', 'a confirmar'], r)
            c = ct.evaluate("(() => { const e = document.getElementById('sn-cpf'); e.value = '123.456.789-01'; e.value = '123.956.789-01'; e.value = '123.9456.789-0'; e.setSelectionRange(5, 5); e.dispatchEvent(new Event('input', { bubbles: true })); return [e.value, e.selectionStart]; })()")
            caso('corrigir no meio não joga o cursor para o fim', c == ['123.945.678-90', 5], c)
            g = ct.evaluate("(() => { const e = document.getElementById('sn-whatsapp'); e.value = '34999998888 / 3432221111'; return e.value; })()"); caso('valor já gravado não muda sozinho', g == '34999998888 / 3432221111', g)
            ct.evaluate("(() => { const p = document.createElement('p'); p.id = 'zz'; p.textContent = 'Carregando dados…'; document.body.prepend(p); })()"); pa.wait_for_timeout(4300)
            e = ct.evaluate("[document.getElementById('zz').textContent, document.getElementById('zz').dataset.fbSeg, document.querySelector('.fb-faixa').classList.contains('on')]"); caso('"Carregando…" mostra o tempo e a faixa, sem mudar o texto', e[0] == 'Carregando dados…' and e[1] in (' 3 s', ' 4 s', ' 5 s') and e[2], e); foto(pa, 'r2-espera')
            ct.evaluate("document.getElementById('zz').textContent = 'Pronto'"); T0 = time.time()
            # a faixa só pode seguir acesa se a própria ferramenta ainda tiver uma espera de verdade na tela
            OUT = "[document.getElementById('zz').dataset.fbSeg || '', document.querySelector('.fb-faixa').classList.contains('on'), [...document.querySelectorAll('body *')].filter(e => !e.children.length && e.getClientRects().length && /(…|\\.\\.\\.)\\s*$/.test(e.textContent)).map(e => e.id + '|' + e.className + '|' + e.textContent.trim().slice(0, 50))]"
            while True:
                e = ct.evaluate(OUT)
                if e[:2] == ['', False] or time.time() - T0 > 6: break
                print('       ainda acesa em %.1f s:' % (time.time() - T0), e); pa.wait_for_timeout(300)
            caso('terminou: tempo e faixa somem (%.1f s)' % (time.time() - T0), e[:2] == ['', False], e)
            ctx.route('https://exemplo.test/**', lambda r: (time.sleep(1.6), r.fulfill(status=200, headers={'access-control-allow-origin': '*'}, body='ok')))
            ct.evaluate("(() => { const b = document.createElement('button'); b.id = 'zb'; b.textContent = 'Teste'; b.onclick = () => fetch('https://exemplo.test/lento'); document.getElementById('zz').after(b); window.__v = []; setInterval(() => window.__v.push(document.querySelector('.fb-faixa').classList.contains('on')), 200); b.click(); })()")
            pa.wait_for_timeout(3000); v = ct.evaluate("window.__v"); caso('clique que chama o servidor: faixa aparece e some com a resposta', True in v and v[-1] is False, v)
            # em grupos de 3, cada um numa página nova: o emulador satura com muitas ferramentas abertas ao mesmo tempo
            sem, abas = [], [(t, u) for t, u in pa.evaluate("window.__fbPortal.abas().map(a => [a.id, a.url || ''])") if 'tools/' in u and 'fb-sac' not in u]; vistas = 0
            for g in range(0, len(abas), 3):
                pa.close(); pa = ctx.new_page(); pa.on('dialog', F.aceitar); pa.goto(F.BASE + '/novo/index.html'); F.esperar(pa, P.PRONTO, 20000); pa.wait_for_timeout(500)
                for tid, url in abas[g:g + 3]:
                    pasta = url.split('tools/')[1].split('/')[0]
                    try: pa.evaluate("i => window.__fbPortal.selectTab(i)", tid); f = P.quadro(pa, pasta, 5000); ok = f and F.esperar(f, "!!document.__fbRapido", 6000)
                    except Exception as e: ok = False; print('      ', pasta, str(e)[:120], pa.url)
                    vistas += 1; sem.append(pasta) if not ok else None
            print('       ferramentas abertas:', vistas)
            caso('ligado em todas as ferramentas abertas', not sem, sem)
            caso('sem erros de script', not [c for c in F.console if '| ERRO |' in c], [c for c in F.console if '| ERRO |' in c][:3])
            b.close()
    finally:
        srv.terminate(); site.shutdown()
    bons = sum(1 for r in P.R if r[1]); print('%d/%d' % (bons, len(P.R))); sys.exit(0 if bons == len(P.R) else 1)


if __name__ == '__main__':
    main()
