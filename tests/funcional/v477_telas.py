# -*- coding: utf-8 -*-
"""v477: Petições com os botões na linha do título; calculadora de condomínio na aba Calculadoras; ícone de Contratos. Dados fictícios. FOTOS=pasta"""
import io, os, json, importlib.util
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('rl', os.path.join(AQUI, 'relevo.py')); R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R); F, N, S, ok = R.F, R.N, R.S, R.ok
def main():
    F.subir_site(); erros = []
    with sync_playwright() as p:
        U = N.preparar(); F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
        F.gravar('dadosPrivados/condominios', {'json': json.dumps({'condominios': [{'nome': 'Condomínio Fictício Azul'}, {'nome': 'Condomínio Fictício Beta'}], 'relatorios': {}, 'procedimentos': {}})})
        F.gravar('condoUnidades/condominio-ficticio-azul', {'unidades': 40})
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'admin@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.evaluate("localStorage.setItem('fb-portal-theme','light')"); pg.set_viewport_size({'width': 1366, 'height': 820}); pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2000)
        for f in (lambda: F.dar_ciencia(pg), lambda: F.fechar_lembrete_diretoria(pg, 2000)):
            try: f()
            except Exception: pass
        pg.evaluate("document.querySelectorAll('.modal-backdrop.show').forEach(x=>x.classList.remove('show'));const c=document.getElementById('cel-backdrop');if(c)c.remove()")
        ids = pg.evaluate("window.__fbPortal.abas().map(a=>[a.id,a.url||'',a.label||''])"); aba = lambda t: next((i for i, u, l in ids if '/' + t + '/' in u), None)
        def abrir(t, espera):
            pg.evaluate("(i)=>window.__fbPortal.selectTab(i)", aba(t)); pg.wait_for_function("([i,s])=>{const f=window.__fbPortal.quadro(i);return f&&f.contentDocument&&f.contentDocument.querySelector(s)}", arg=[aba(t), espera], timeout=25000); pg.wait_for_timeout(1500)
            return pg.evaluate_handle("(i)=>window.__fbPortal.quadro(i)", aba(t)).as_element().content_frame()
        foto = lambda n: pg.screenshot(path=os.path.join(S, n + '.png'))
        ok('ícone de Contratos', pg.evaluate("window.__fbGlass.icone('contratos','Contratos e Propostas')==='handshake'&&!!window.FB_ICONES.handshake"))
        Q = abrir('redacao', '#b-nova'); foto('peticoes')
        v = pg.evaluate("""()=>{const t=document.getElementById('gl-cab-tit').getBoundingClientRect(),b=[...document.querySelectorAll('#gl-cab-ext2 .gl-ext-acoes button')].map(x=>({t:x.textContent.trim(),c:x.className,y:x.getBoundingClientRect()}));return {h:t.top+t.height/2,b:b.map(x=>[x.t,x.c,x.y.top+x.y.height/2,x.y.left>t.right])}}""")
        ok('Petições: Subir PDF e Nova petição vermelhos à frente do título', [x[0] for x in v['b']] == ['Subir PDF', 'Importar do Google Docs', '+ Nova petição'] and all(abs(x[2] - v['h']) < 8 and x[3] for x in v['b']) and all('gl-primario' in v['b'][i][1] for i in (0, 2)), v)
        ok('Petições: sem o segundo título', Q.evaluate("getComputedStyle(document.querySelector('#v-lista > header')).visibility") == 'hidden')
        pg.click('#gl-cab-ext2 button:has-text("Nova petição")'); pg.wait_for_timeout(600); ok('o botão de cima abre a janela da nova petição', Q.locator('#n-ok').is_visible()); Q.click('#n-cancela')
        Q.evaluate("document.getElementById('v-lista').style.display='none'"); pg.wait_for_timeout(700); ok('no editor os botões da lista somem de cima', pg.locator('#gl-cab-ext2 .gl-ext-acoes button').count() == 0); Q.evaluate("document.getElementById('v-lista').style.display=''")
        pg.set_viewport_size({'width': 390, 'height': 800}); pg.wait_for_timeout(900); foto('peticoes-celular'); pg.set_viewport_size({'width': 1366, 'height': 820}); pg.wait_for_timeout(500)
        Q = abrir('calculadoras', '[data-painel="panel-cond"]'); pg.click('#gl-cab [role=tab]:has-text("Condomínio")'); Q.wait_for_selector('#calc-condominio option:nth-child(3)', state='attached', timeout=10000)
        Q.select_option('#calc-condominio', 'Condomínio Fictício Azul'); Q.click('#calc-add-item'); Q.fill('[data-item-desc]', 'Pintura'); Q.fill('[data-item-valor]', '10.000,00'); pg.wait_for_timeout(200)
        ok('pauta: 10.000 em 40 unidades = 250 por unidade', Q.inner_text('#calc-total-unidade') == 'R$ 250,00', Q.inner_text('#calc-total-unidade')); pg.wait_for_timeout(400); foto('calc-assembleia')
        Q.select_option('#calc-condominio', 'Condomínio Fictício Beta'); Q.fill('#calc-unidades-manual', '100'); ok('sem cadastro, unidades à mão', Q.inner_text('#calc-total-unidade') == 'R$ 100,00', Q.inner_text('#calc-total-unidade'))
        Q.click('[data-calctab="datas"]'); Q.fill('#calc-dias-qtd', '30'); Q.click('#calc-dias-calcular'); import datetime; d = (datetime.date.today() + datetime.timedelta(30)).strftime('%d/%m/%Y')
        ok('datas: 30 dias à frente', d in Q.inner_text('#cond-corpo'), Q.inner_text('#cond-corpo')); foto('calc-datas')
        pg.reload(); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2500)   # começa de novo: o servidor de teste atende poucas ferramentas ao mesmo tempo
        Q = abrir('condominios', '#main'); pg.evaluate("(i)=>{const w=__fbPortal.quadro(i).contentWindow;w.fbNav&&w.fbNav.abrir('consultar')}", aba('condominios')); pg.wait_for_timeout(1500); foto('condominios')
        ok('Condomínios: lista no ar e sem Calculadoras', 'Fictício Azul' in Q.inner_text('#main') and 'Calculadora' not in Q.inner_text('body') and pg.locator('#gl-cab [role=tab]:has-text("Calculadora")').count() == 0)
        b.close()
    ok('sem erro de script', not erros, erros[:5]); print('TUDO CERTO' if not R.falhas else 'FALHAS: ' + ', '.join(R.falhas), flush=True); os._exit(1 if R.falhas else 0)
if __name__ == '__main__': main()
