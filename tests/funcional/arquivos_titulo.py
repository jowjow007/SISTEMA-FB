# -*- coding: utf-8 -*-
"""Arquivos dentro do portal: um título só, busca e Links públicos na altura dele. Dados fictícios. FOTOS=pasta"""
import os, importlib.util
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('nf', os.path.join(AQUI, 'novo_fotos.py')); N = importlib.util.module_from_spec(spec); spec.loader.exec_module(N); F = N.F
S = os.environ.get('FOTOS') or os.path.join(AQUI, 'fotos-novo-visual'); os.makedirs(S, exist_ok=True)
falhas = []
def ok(n, c, d=''):
    print(('  ok   ' if c else '  FALHOU ') + n + ('' if c else ' ' + str(d)[:400]), flush=True)
    if not c: falhas.append(n)
def main():
    F.subir_site(); erros = []
    with sync_playwright() as p:
        U = N.preparar(); u = F.ler('users/' + U['admin']); tabs = u.get('tabs') or []
        if 'arquivos' not in tabs: F.gravar('users/' + U['admin'], dict(u, tabs=tabs + ['arquivos']))
        if not F.ler('tabs/arquivos'): F.gravar('tabs/arquivos', {'label': 'Arquivos', 'url': 'tools/arquivos/', 'order': 3})
        for i in range(1, 4): F.gravar(f'agTeste_clientes/c{i}', {'nome': ['', 'Maria Fictícia da Silva', 'Marina Exemplo', 'Empresa Exemplo Ltda'][i], 'seq': 10 + i})
        F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Ação de cobrança', 'contraria': 'Banco Fictício', 'clientes': ['c1']})
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
        pg = F.entrar(ctx, 'admin@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
        pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.evaluate("localStorage.setItem('fb-portal-theme','light')"); pg.set_viewport_size({'width': 1600, 'height': 860})
        pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2500)
        for f in (lambda: F.dar_ciencia(pg), lambda: F.fechar_lembrete_diretoria(pg, 3000)):
            try: f()
            except Exception: pass
        limpar = lambda: pg.evaluate("document.querySelectorAll('.modal-backdrop.show').forEach(x=>x.classList.remove('show'));const c=document.getElementById('cel-backdrop');if(c)c.remove()")
        limpar()
        pg.evaluate("window.__fbPortal.selectTab('arquivos')")
        campo = '#gl-cab-ext .gl-ext-busca input'; 
        try: pg.wait_for_selector(campo, timeout=20000)
        except Exception:
            pg.screenshot(path=os.path.join(S, 'erro.png')); print([(f.url, f.evaluate("[document.getElementById('app')&&document.getElementById('app').style.display,(document.getElementById('gate')||{}).textContent]")) for f in pg.frames if 'arquivos' in f.url], erros, F.console[-8:], flush=True); os._exit(1)
        pg.wait_for_timeout(3000)
        q = next(f for f in pg.frames if '/tools/arquivos/' in f.url)
        q.wait_for_function("document.querySelectorAll('#lista-cli button').length >= 3", timeout=20000)
        foto = lambda n: pg.screenshot(path=os.path.join(S, n + '.png'))
        meio = lambda s: pg.evaluate("s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.top+r.height/2,r.left,r.right]}", s)
        aberta = lambda: q.evaluate("document.getElementById('sugest').classList.contains('aberta')")
        ok('abre nas pastas dos clientes, sem os recentes', q.locator('#principal .pasta[data-cli]').count() == 3 and 'Pastas' in q.inner_text('.lado .item.ativo') and q.locator('#principal .arq').count() == 0, q.inner_text('#principal')); foto('pastas')
        q.fill('#filtro-cli', 'marina'); ok('o filtro da esquerda vale para as pastas', q.locator('#principal .pasta[data-cli]').count() == 1); q.fill('#filtro-cli', '')
        q.click('.lado [data-v=recentes]'); pg.wait_for_timeout(900); ok('Recentes a um clique', 'Os últimos arquivos enviados' in q.inner_text('#principal') and 'Recentes' in q.inner_text('.lado .item.ativo')); foto('recentes')
        q.click('.lado [data-v=pastas]'); q.click('#principal .pasta[data-cli=c2]'); pg.wait_for_timeout(700); ok('clicar na pasta abre o cliente', 'Marina Exemplo' in q.inner_text('#principal .caminho')); q.click('#principal .caminho [data-v=pastas]'); ok('e o caminho volta às pastas', q.locator('#principal .pasta[data-cli]').count() == 3)
        ok('título de baixo saiu', q.evaluate("getComputedStyle(document.querySelector('.topo')).visibility") == 'hidden' and q.evaluate("document.querySelector('.corpo').getBoundingClientRect().top") < 12, q.evaluate("document.querySelector('.corpo').getBoundingClientRect().top"))
        t, bu, l = meio('#gl-cab-tit'), meio('#gl-cab-ext .gl-ext-busca'), meio('#gl-cab-ext [data-a]')
        ok('busca e Links públicos na altura do título', abs(t[0] - bu[0]) < 6 and abs(t[0] - l[0]) < 6, (t, bu, l)); foto('claro')
        filtro = lambda: q.evaluate("(()=>{const c=document.querySelector('.abas-cli'),r=c.getBoundingClientRect(),b=[...c.children].filter(x=>x.offsetParent).map(x=>{const k=x.getBoundingClientRect();return [k.height,k.left>=r.left-1&&k.right<=r.right+1,x.scrollWidth<=x.clientWidth+1]});return [r.height,b]})()")
        v = filtro(); ok('filtro numa linha só, sem cortar', v[0] < 48 and all(x[0] < 40 and x[1] and x[2] for x in v[1]), v)
        for k in ('cond', 'outros', 'todos'):
            q.click(f'.abas-cli [data-aba="{k}"]'); ok('filtro ' + k + ' aceso', q.locator('.abas-cli .ativo').get_attribute('data-aba') == k)
        pg.fill(campo, 'mari'); pg.wait_for_timeout(300); ok('sugestões abrem', aberta() and q.locator('#sugest [data-i]').count() >= 2, q.inner_html('#sugest'))
        r = q.evaluate("(()=>{const r=document.getElementById('sugest').getBoundingClientRect();return [r.left,r.width]})()"); f = pg.evaluate("(()=>{const r=[...document.querySelectorAll('#content iframe')].find(f=>f.classList.contains('active')).getBoundingClientRect();return r.left})()")
        ok('alinhadas ao campo', abs(r[0] + f - bu[1]) < 3 and abs(r[1] - (bu[2] - bu[1])) < 3, (r, f, bu)); foto('sugestoes')
        pg.press(campo, 'ArrowDown'); ok('seta anda na lista', q.evaluate("[...document.querySelectorAll('#sugest [data-i]')].findIndex(b=>b.classList.contains('foco'))") == 1)
        pg.press(campo, 'Escape'); ok('Esc fecha', not aberta())
        pg.fill(campo, '5001234'); pg.wait_for_timeout(200); pg.press(campo, 'Enter'); pg.wait_for_timeout(600)
        ok('Enter abre o processo e limpa a busca', 'Maria Fictícia' in q.inner_text('#principal') and pg.input_value(campo) == '' and not aberta(), q.inner_text('#principal')[:200])
        pg.fill(campo, 'empresa'); pg.wait_for_timeout(200); q.click('#sugest [data-i="0"]'); pg.wait_for_timeout(800)
        ok('clique na sugestão abre o cliente e limpa a busca', 'Empresa Exemplo' in q.inner_text('#principal') and pg.input_value(campo) == '', pg.input_value(campo))
        pg.fill(campo, 'maria'); pg.wait_for_timeout(200); pg.evaluate("document.activeElement.blur()"); pg.wait_for_timeout(400); ok('sair do campo fecha', not aberta()); pg.fill(campo, '')
        pg.click('#gl-cab-ext [data-a]'); pg.wait_for_timeout(700); ok('Links públicos abre a janela', q.locator('.janela h2', has_text='Links públicos').count() == 1); foto('links')
        q.evaluate("document.querySelectorAll('.janela').forEach(j=>(j.closest('.fundo,.veu,.modal')||j.parentElement).remove())")
        pg.evaluate("document.documentElement.setAttribute('data-theme','dark')"); pg.click('#rt-tema'); pg.wait_for_timeout(900); foto('escuro')
        for w in (1280, 1000, 390):
            pg.set_viewport_size({'width': w, 'height': 860}); pg.wait_for_timeout(900); limpar(); foto(str(w))
            if w < 861:   # celular: título no topo do app, busca da própria página e Links públicos nos três pontinhos
                nome = pg.evaluate("document.getElementById('mfb-t').textContent"); pg.evaluate("document.getElementById('mfb-voltar').click()"); pg.wait_for_timeout(900)
                ok(f'{w}px: título, voltar, busca e pílulas do celular', nome == 'Empresa Exemplo Ltda' and pg.evaluate("document.getElementById('mfb-t').textContent") == 'Arquivos' and q.evaluate("document.getElementById('busca-geral').getBoundingClientRect().width > 150 && document.querySelectorAll('#mfb-pil button').length > 2"), nome); continue
            v = filtro(); ok(f'{w}px: filtro numa linha', v[0] < 60 and all(x[1] and x[2] for x in v[1]), v)
            t, bu, l = (meio(s) for s in ('#gl-cab-tit', '#gl-cab-ext .gl-ext-busca', '#gl-cab-ext [data-a]'))
            ok(f'{w}px: cabe na tela' + ('' if w < 861 else ' e na mesma altura'), l[2] <= w and bu[2] <= w and (w < 861 or (abs(t[0] - bu[0]) < 6 and abs(t[0] - l[0]) < 6 and bu[2] < l[1])), (t, bu, l))
        pa = ctx.new_page(); pa.goto(F.BASE + '/novo/tools/arquivos/index.html'); pa.wait_for_selector('#busca-geral', state='visible', timeout=20000)
        ok('fora do portal a busca própria continua', pa.is_visible('.topo h1') and pa.is_visible('#b-links')); b.close()
    ok('sem erro de script', not erros, erros[:5]); print('TUDO CERTO' if not falhas else 'FALHAS: ' + ', '.join(falhas), flush=True); os._exit(1 if falhas else 0)
main()
