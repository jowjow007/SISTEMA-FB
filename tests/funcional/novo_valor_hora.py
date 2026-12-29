# -*- coding: utf-8 -*-
"""Versão nova: Administração › Cobrança e valor-hora (29/12/2026). Emulador com as regras de verdade, contas e valores fictícios.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_valor_hora.py"
"""
import importlib.util, io, os, re, sys
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = mod('func', 'funcional.py'); NF = mod('nf', 'novo_fotos.py')
FOTOS = os.environ.get('FOTOS', ''); R = []
def caso(n, ok, d=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ((' — ' + str(d)[:500]) if d and not ok else '')); sys.stdout.flush()
def foto(pg, n):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
PRONTO = "document.getElementById('app-screen').style.display === 'flex'"
SEC = '.rdr section:nth-child(%d)'
def abrir(ctx):
    pg = F.entrar(ctx, 'admin@exemplo.test'); pg.set_viewport_size({'width': 1440, 'height': 1000}); F.esperar(pg, PRONTO, 30000)
    pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, PRONTO + " && !!document.querySelector('#vg-menu .vg-cat')", 30000); pg.set_default_timeout(8000)
    try: F.fechar_lembrete_diretoria(pg, 5000)
    except Exception: pass
    return pg
def secao(pg):
    pg.add_style_tag(content='#ca-bd{display:none!important}')   # lembrete do portal, fora deste teste
    pg.evaluate("window.__fbPortal.selectTab('__admin__')"); pg.wait_for_timeout(1500)
    pg.locator('#gl-cab-ext [role=tab], .rt-config-barra button').filter(has_text='valor-hora').locator('visible=true').first.click(); pg.wait_for_selector('[data-vh="passo"]')
def main():
    site = F.subir_site(); erros = []
    try:
        with sync_playwright() as p:
            U = NF.preparar(); F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
            uid = {k: v for k, v in (U[0] if isinstance(U, tuple) else U).items()}
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort()); ctx.route(re.compile(r'.*/novo/tools/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            pg = abrir(ctx); pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
            v = pg.evaluate("['450','450,5','1.234,56','R$ 1.234','450.50','','abc','1,2,3','-5','999999999'].map(FBValorHora.centavos)")
            caso('leitura do valor digitado', v == [45000, 45050, 123456, 123400, 45050, 0, None, None, None, None], v)
            v = pg.evaluate("[[190,1,0],[190,6,0],[192,6,0],[1,15,0],[5,6,30],[61,60,0],[0,15,30],[10,1,0]].map(x => FBValorHora.cobrar(x[0], 40000, {passo: x[1], minimo: x[2]})).map(x => [x.minutos, x.total])")
            caso('conta: arredonda para cima, mínimo e centavos', v == [[190, 126667], [192, 128000], [192, 128000], [15, 10000], [30, 20000], [120, 80000], [0, 0], [10, 6667]], v)
            secao(pg); t = pg.inner_text(SEC % 1)
            caso('lista a equipe, sem a conta de cliente', 'Membro Fictício' in t and 'Colega Fictício' in t and 'Síndico' not in t, t)
            caso('sem valores: a conta pede para preencher', 'Preencha o valor' in pg.inner_text(SEC % 3))
            m = '[data-vh="%s"]' % uid['membro']; pg.fill(m, 'abc'); pg.locator(SEC % 1 + ' >> text="Salvar"').click()
            caso('valor inválido: avisa quem e não grava', 'Membro Fictício' in pg.inner_text(SEC % 1 + ' .rdr-msg') and F.ler('valorHora/tabela') is None)
            pg.fill(m, '400'); pg.fill('[data-vh="%s"]' % uid['colega'], '1.250,50'); pg.locator(SEC % 1 + ' >> text="Salvar"').click()
            F.esperar(pg, "document.querySelector('.rdr section .rdr-msg').textContent === 'Salvo.'", 8000); g = F.ler('valorHora/tabela')
            caso('grava em centavos, só quem tem valor', {k: x['valor'] for k, x in g['pessoas'].items()} == {uid['membro']: 40000, uid['colega']: 125050}, g)
            pg.select_option('[data-vh="passo"]', '6'); pg.fill('#vh-min', '30'); pg.locator(SEC % 2 + ' >> text="Salvar"').click(); F.esperar(pg, "document.querySelectorAll('.rdr section')[1].innerText.includes('Salvo.')", 8000)
            g = F.ler('valorHora/tabela'); caso('grava o arredondamento e mantém os valores', g['passo'] == 6 and g['minimo'] == 30 and len(g['pessoas']) == 2, g)
            pg.select_option('[data-vh="quem"]', uid['membro']); pg.fill('#vh-h', '3'); pg.fill('#vh-m', '10'); t = pg.inner_text(SEC % 3)
            caso('3h10 a R$ 400 dá 3h12 e R$ 1.280,00', 'R$ 1.280,00' in t and '3h12 cobrados (trabalhados: 3h10)' in t, t)
            w = pg.evaluate("[...document.querySelectorAll('.vh-sel')].map(e => Math.round(e.getBoundingClientRect().width))"); caso('caixas de escolha largas o bastante para ler', min(w) >= 200, w)
            pg.locator('.vh-det').scroll_into_view_if_needed(); pg.wait_for_timeout(300); foto(pg, 'vh-1-escuro'); pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')"); pg.wait_for_timeout(400); foto(pg, 'vh-2-claro')
            F.apagar('users/' + uid['colega']); pg.reload(); F.esperar(pg, PRONTO + " && !!document.querySelector('#vg-menu .vg-cat')", 30000); secao(pg); t = pg.inner_text(SEC % 1)
            caso('ao reabrir, os valores estão lá; quem saiu fica marcado', pg.input_value(m) == '400,00' and 'não está mais no portal' in t and pg.input_value('#vh-min') == '30', t)
            LER = "firebase.firestore().collection('valorHora').doc('tabela').get().then(() => 'leu', e => e.code)"; GR = "firebase.firestore().collection('valorHora').doc('tabela').set({passo: 1}).then(() => 'gravou', e => e.code)"
            caso('administrador lê', pg.evaluate(LER) == 'leu'); ctx.close()
            for quem in ('membro', 'cliente'):
                c2 = F.novo_contexto(b); q = F.entrar(c2, quem + '@exemplo.test'); F.esperar(q, PRONTO, 30000); r = [q.evaluate(LER), q.evaluate(GR)]
                caso(quem + ' não lê nem grava', r == ['permission-denied'] * 2, r); c2.close()
            caso('sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
main()
