# -*- coding: utf-8 -*-
"""Versão nova: resposta do FB SAC aparece na hora, com o servidor lento (31/12/2026) — emulador, dados fictícios.

O envio é atrasado em 3 s de propósito. Mesmo preparo do novo_fbsac_canais.py (FBSAC_SERVIDOR = server_canais.mjs)."""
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
            ctx.route(re.compile(r'.*/novo/tools/(chat|condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!doctype html><title>vazio</title>'))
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
            F.esperar(fs, "!document.getElementById('app').hidden && !!document.querySelector('.cartao')", 25000); fs.evaluate(LENTO)
            TEM = "t => { const m = Array.from(document.querySelectorAll('.msg.saida')).filter(e => e.textContent.includes(t)); return m.length ? [m.length, m[m.length - 1].querySelector('.bolha-pe').textContent] : null; }"
            abrir = lambda nome: fs.evaluate("n => Array.from(document.querySelectorAll('.cartao')).find(c => c.textContent.includes(n)).click()", nome)
            def enviar(t):
                fs.fill('#body', t); i = time.time(); fs.press('#body', 'Enter'); fs.wait_for_function(TEM, arg=t, timeout=5000); return time.time() - i
            abrir('Patrícia Gomes'); fs.wait_for_function("document.querySelectorAll('.msg').length > 0"); pa.wait_for_timeout(800)
            d1 = enviar('Primeira resposta de teste'); cx = fs.input_value('#body'); d2 = enviar('Segunda resposta de teste')
            caso('servidor levando 3 s: a mensagem aparece em menos de 0,4 s e a caixa limpa', d1 < .4 and d2 < .4 and cx == '', [d1, d2, cx])
            print('      apareceu em %.2f s e %.2f s' % (d1, d2)); e = fs.evaluate(TEM, 'Primeira resposta de teste'); caso('enquanto sai, mostra "Enviando…"', 'Enviando' in e[1], e); foto(pa, 'e1-enviando')
            abrir('Fernando Costa'); pa.wait_for_timeout(700); caso('dá para abrir outra conversa enquanto envia, sem a mensagem ir junto', fs.evaluate(TEM, 'Primeira resposta de teste') is None and 'Fernando' in fs.inner_text('#convNome'))
            t = time.time(); abrir('Patrícia Gomes'); n = fs.evaluate("document.querySelectorAll('.msg').length"); caso('voltar a uma conversa já aberta: aparece na hora, com o que está saindo', n > 0 and fs.evaluate(TEM, 'Segunda resposta de teste') is not None, n)
            F.esperar(pa, "true"); pa.wait_for_timeout(9000)
            r = [fs.evaluate(TEM, x) for x in ('Primeira resposta de teste', 'Segunda resposta de teste')]
            caso('as duas chegaram ao servidor na ordem, uma vez cada, e a tela não repete', ENVIOS == ['Primeira resposta de teste', 'Segunda resposta de teste'] and all(x and x[0] == 1 and 'Enviando' not in x[1] for x in r), [ENVIOS, r]); foto(pa, 'e2-enviadas')
            fs.evaluate("window.__espera = 600"); MODO[0] = 'recusa'; enviar('Texto recusado de teste'); pa.wait_for_timeout(2500)
            caso('servidor recusou: o texto volta para a caixa, com o motivo', fs.input_value('#body') == 'Texto recusado de teste' and fs.evaluate(TEM, 'Texto recusado de teste') is None and 'Recusa de teste' in fs.inner_text('#statusText'))
            enviar('Texto recusado de teste'); fs.fill('#body', 'Outro rascunho'); pa.wait_for_timeout(2500)
            x = fs.evaluate(TEM, 'Texto recusado de teste'); caso('já havia outro rascunho: ele fica, e a recusada aparece como "Não enviada"', fs.input_value('#body') == 'Outro rascunho' and x and 'Não enviada' in x[1], x); foto(pa, 'e3-recusada')
            fs.fill('#body', ''); fs.click('text=Voltar o texto para a caixa'); caso('botão devolve o texto para a caixa', fs.input_value('#body') == 'Texto recusado de teste' and fs.evaluate(TEM, 'Texto recusado de teste') is None)
            MODO[0] = 'cai'; fs.fill('#body', ''); n = len(ENVIOS); enviar('Internet caiu no teste'); pa.wait_for_timeout(8000)
            x = fs.evaluate(TEM, 'Internet caiu no teste'); caso('internet caiu: avisa que é incerta e não reenvia sozinho', x and 'incerta' in x[1] and len(ENVIOS) == n + 1, [x, len(ENVIOS) - n])
            MODO[0] = 'lento'; fs.click('#modoNota'); fs.fill('#body', 'Nota de teste'); fs.press('#body', 'Enter'); pa.wait_for_timeout(2500); caso('nota interna continua salvando', 'Nota de teste' in fs.inner_text('#mensagens') and fs.input_value('#body') == '')
            caso('sem erros de script', not [c for c in F.console if '| ERRO |' in c], [c for c in F.console if '| ERRO |' in c][:3])
            b.close()
    finally:
        srv.terminate(); site.shutdown()
    bons = sum(1 for r in P.R if r[1]); print('%d/%d' % (bons, len(P.R))); sys.exit(0 if bons == len(P.R) else 1)


if __name__ == '__main__':
    main()
