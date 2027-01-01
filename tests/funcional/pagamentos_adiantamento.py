# -*- coding: utf-8 -*-
"""Gestão › Pagamentos — adiantamentos (v367), no emulador. Pessoas e valores fictícios.

Cobre: lançar adiantamento (padrão: mês da tela); ele sai do "A pagar" do mês escolhido e aparece no cartão e no quadro laranja
do topo; parcelado em 3 vezes (um por mês, centavos na última); marcar pago grava o adiantamento no pagamento e o marca
"descontado" (some do quadro); não deixa lançar num mês já pago; desfazer o pagamento devolve o adiantamento para "a descontar";
adiantamento maior que o mês: paga R$ 0 e a diferença vira adiantamento do mês seguinte (desfazer apaga a diferença);
mudar o mês pelo quadro; excluir; membro comum não lê.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/pagamentos_adiantamento.py"
  PORTAS_TESTE=9399,8380 (com um firebase.json nessas portas): emuladores próprios
"""
import io, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

if os.environ.get('PORTAS_TESTE'):
    _pa, _pf = os.environ['PORTAS_TESTE'].split(',')
    F.AUTH = 'http://127.0.0.1:' + _pa; F.FS = 'http://127.0.0.1:' + _pf
    F.DOCS = f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents'
    _env = (io.open(os.path.join(F.AQUI, 'emuladores.js'), encoding='utf-8').read()
            .replace("'http://127.0.0.1:9099'", "'http://127.0.0.1:" + _pa + "'").replace("'127.0.0.1', 8080", "'127.0.0.1', " + _pf)).encode('utf-8')
    _get = F.Site.do_GET
    def _do_get(self):
        if self.path.split('?')[0] == '/__emuladores.js': return self._enviar(_env, 'application/javascript')
        return _get(self)
    F.Site.do_GET = _do_get

falhas = []
FOTOS = os.environ.get('FOTOS')
erros_js = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def txt(pg, sel):
    return pg.inner_text(sel).replace(' ', ' ').replace('\n', ' ')


def linha(pg, nome):
    return pg.evaluate("(n) => { const c = [...document.querySelectorAll('.pg-card')].find(x => x.textContent.indexOf(n) >= 0); return c ? c.innerText.replace(/\\u00a0/g, ' ').replace(/\\n/g, ' ') : ''; }", nome)


_fs_py = F.fs_py
def _fs_py2(v):
    return float(v['doubleValue']) if 'doubleValue' in v else _fs_py(v)
F.fs_py = _fs_py2   # o auxiliar comum não lê números com centavos


def adiantamentos():
    return [dict(d, _id=i) for i, d in F.listar('pagamentosColaboradores') if d.get('tipo') == 'adiantamento']


def esperar_doc(caminho, cond=lambda d: d is not None, n=20):
    d = None
    for _ in range(n):
        d = F.ler(caminho)
        if cond(d): return d
        time.sleep(0.5)
    return d


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo',
                                      'pixChave': 'x', 'tipoColaborador': 'clt'})
    F.gravar(f"users/{U['ana']}", {'email': 'ana@exemplo.test', 'displayName': 'Ana Fictícia', 'role': 'membro', 'tabs': ['gestao-mt9hdjwf'], 'acesso': 'ativo',
                                   'pixChave': 'x', 'tipoColaborador': 'associado', 'remuneracao': 'R$ 2.000,00', 'dataIngresso': '2026-01-05'})
    F.gravar(f"users/{U['beto']}", {'email': 'beto@exemplo.test', 'displayName': 'Beto Fictício', 'role': 'membro', 'tabs': [], 'acesso': 'ativo',
                                    'pixChave': 'y', 'tipoColaborador': 'estagiario', 'custos': {'remuneracao': 1200}, 'dataIngresso': '2026-02-01'})
    for k in U:
        F.gravar(f'perfis/{U[k]}', {'displayName': k})

    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1360, 'height': 950})
        F.entrar(ctx, 'chefe@exemplo.test').close()
        pg = ctx.new_page(); pg.on('dialog', F.aceitar); pg.on('pageerror', lambda e: erros_js.append(str(e)))
        pg.goto(F.BASE + '/' + os.environ.get('GESTAO_URL', 'tools/gestao/index.html'))
        pg.wait_for_selector('[data-goto="colaboradores"]', state='visible', timeout=20000)
        pg.click('[data-goto="colaboradores"]')
        pg.wait_for_selector('[data-abre="pagamentos"]', timeout=20000); pg.click('[data-abre="pagamentos"]')
        pg.wait_for_selector('#pg-mes', timeout=15000)
        pg.fill('#pg-mes', '2026-11'); pg.dispatch_event('#pg-mes', 'change')
        F.esperar(pg, "document.querySelectorAll('.pg-card').length >= 2", 15000)
        la = linha(pg, 'Ana Fictícia')
        ok('R$ 2.000,00' in la and '+ adiantamento' in la, 'cartão da Ana: R$ 2.000,00 e link "+ adiantamento"', la)
        ok(txt(pg, '#pg-adi-quadro').strip() == '', 'sem adiantamento: quadro do topo vazio')

        # ---- 1) adiantamento simples, mês padrão = mês da tela
        pg.locator('.pg-card', has_text='Ana Fictícia').locator('[data-adiant-novo]').click()
        pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150)
        ok(pg.input_value('#pgd-mes') == '2026-11', 'mês do desconto vem preenchido com o mês da tela (2026-11)', pg.input_value('#pgd-mes'))
        pg.click('#pgd-salvar')
        ok(pg.is_visible('#pgd-err') and 'valor' in txt(pg, '#pgd-err'), 'sem valor não salva')
        pg.fill('#pgd-valor', '500,00'); pg.fill('#pgd-data', '2026-11-14'); pg.fill('#pgd-obs', 'Matrícula da faculdade')
        pg.click('#pgd-salvar'); pg.wait_for_selector('#pgd-backdrop', state='hidden')
        ads = adiantamentos()
        a1 = ads[0] if ads else {}
        ok(len(ads) == 1 and a1.get('valor') == 500 and a1.get('mesDesconto') == '2026-11' and a1.get('status') == 'aberto' and a1.get('uid') == U['ana']
           and a1.get('dataAdiantamento') == '2026-11-14' and 'mes' not in a1, 'adiantamento gravado (R$ 500, desconta em nov., aberto, sem campo "mes")', ads)
        F.esperar(pg, "document.body.innerText.indexOf('R$ 1.500,00') >= 0", 8000)
        la = linha(pg, 'Ana Fictícia')
        ok('R$ 1.500,00' in la and 'mês R$ 2.000,00 − adiantamento R$ 500,00' in la and 'Adiantado R$ 500,00 em 14/11/2026' in la,
           'cartão: a pagar R$ 1.500,00, conta explicada e pílula do adiantamento', la)
        q = txt(pg, '#pg-adi-quadro')
        ok('adiantamentos a descontar (1)' in q.lower() and 'Ana Fictícia' in q and 'novembro/2026' in q and 'Matrícula' in q, 'quadro do topo lembra o adiantamento', q)
        ok('R$ 500,00 já adiantado' in txt(pg, '#pg-stats') and 'R$ 2.700,00' in txt(pg, '#pg-stats'), 'total do mês líquido (1.500 + 1.200) e "já adiantado"', txt(pg, '#pg-stats'))

        # ---- 2) parcelado: 900 em 3x a partir de dezembro
        pg.locator('.pg-card', has_text='Beto Fictício').locator('[data-adiant-novo]').click()
        pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150)
        pg.fill('#pgd-valor', '1000'); pg.fill('#pgd-mes', '2026-12'); pg.fill('#pgd-vezes', '3'); pg.dispatch_event('#pgd-vezes', 'input')
        par = txt(pg, '#pgd-parcelas')
        ok('R$ 333,33 em dezembro/2026' in par and 'R$ 333,34 em fevereiro/2027' in par, 'prévia das parcelas (centavos na última)', par)
        pg.click('#pgd-salvar'); pg.wait_for_selector('#pgd-backdrop', state='hidden')
        F.esperar(pg, "document.body.innerText.toLowerCase().indexOf('adiantamentos a descontar (4)') >= 0", 8000)
        pb = sorted([a for a in adiantamentos() if a['uid'] == U['beto']], key=lambda a: a['mesDesconto'])
        ok([a['mesDesconto'] for a in pb] == ['2026-12', '2027-01', '2027-02'] and [a['valor'] for a in pb] == [333.33, 333.33, 333.34]
           and [a['parcela'] for a in pb] == ['1/3', '2/3', '3/3'] and len({a['grupo'] for a in pb}) == 1, '3 parcelas gravadas, uma por mês', pb)
        lb = linha(pg, 'Beto Fictício')
        ok('R$ 1.200,00' in lb and 'adiantamento' not in lb.replace('+ adiantamento', ''), 'em novembro o Beto não tem desconto (parcelas começam em dezembro)', lb)

        # ---- 3) marcar pago com adiantamento
        pg.locator('.pg-card', has_text='Ana Fictícia').locator('[data-pagar]').click()
        pago = esperar_doc(f"pagamentosColaboradores/2026-11_{U['ana']}") or {}
        ok(pago.get('valor') == 1500 and pago.get('valorMes') == 2000 and len(pago.get('adiantamentos', [])) == 1 and pago['adiantamentos'][0]['valor'] == 500,
           'pago grava R$ 1.500, o valor do mês e o adiantamento descontado', pago)
        a1 = esperar_doc('pagamentosColaboradores/' + pago['adiantamentos'][0]['id'], lambda d: d and d.get('status') == 'descontado') or {}
        ok(a1.get('status') == 'descontado' and a1.get('descontadoNoMes') == '2026-11', 'adiantamento vira "descontado" em nov.', a1)
        F.esperar(pg, "document.body.innerText.toLowerCase().indexOf('adiantamentos a descontar (3)') >= 0", 8000)
        la = linha(pg, 'Ana Fictícia')
        ok('Pago em' in la and 'R$ 1.500,00' in la and 'descontado' in la and '− adiantamento R$ 500,00' in la, 'cartão pago mostra o adiantamento descontado', la)
        ok('Ana Fictícia' not in txt(pg, '#pg-adi-quadro'), 'descontado some do quadro do topo')

        # ---- 4) não deixa lançar em mês já pago
        pg.evaluate("() => document.querySelector('.pg-card .pg-adi.feito').click()")
        pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150)
        ok(not pg.is_visible('#pgd-salvar') and pg.locator('#pgd-valor').is_disabled() and 'Já descontado' in txt(pg, '#pgd-info'), 'descontado abre só para consulta')
        pg.click('#pgd-cancelar')
        # pelo SDK abre o modal de novo para a Ana com mês 2026-11 (o cartão pago não tem o link)
        pg.evaluate("() => { const b = document.createElement('button'); b.dataset.adiantNovo = '" + U['ana'] + "'; b.id = 'tmp-novo'; document.body.appendChild(b); }")
        pg.click('#tmp-novo'); pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150)
        ok(pg.input_value('#pgd-mes') == '2026-12', 'mês já pago: o padrão passa a ser o mês seguinte', pg.input_value('#pgd-mes'))
        pg.fill('#pgd-valor', '100'); pg.fill('#pgd-mes', '2026-11'); pg.click('#pgd-salvar')
        F.esperar(pg, "getComputedStyle(document.getElementById('pgd-err')).display !== 'none'", 8000)
        ok('já foi marcado como pago' in txt(pg, '#pgd-err') and len(adiantamentos()) == 4, 'mês já pago: recusa e não grava', txt(pg, '#pgd-err'))
        pg.click('#pgd-cancelar')

        # ---- 5) desfazer devolve o adiantamento
        pg.locator('.pg-card', has_text='Ana Fictícia').locator('[data-desfazer]').click()
        F.esperar(pg, "document.body.innerText.toLowerCase().indexOf('adiantamentos a descontar (4)') >= 0", 8000)
        for _ in range(40):   # a tela muda antes de a gravação chegar ao banco
            if F.ler(f"pagamentosColaboradores/2026-11_{U['ana']}") is None: break
            pg.wait_for_timeout(200)
        a1 = F.ler('pagamentosColaboradores/' + pago['adiantamentos'][0]['id']) or {}
        ok(F.ler(f"pagamentosColaboradores/2026-11_{U['ana']}") is None and a1.get('status') == 'aberto' and 'descontadoNoMes' not in a1,
           'desfazer: pagamento apagado e adiantamento volta a "aberto"', a1)
        F.esperar(pg, "[...document.querySelectorAll('.pg-card')].some(c => c.textContent.indexOf('Ana') >= 0 && c.querySelector('.pg-pagar'))", 8000)
        ok('R$ 1.500,00' in linha(pg, 'Ana Fictícia'), 'cartão volta a R$ 1.500,00 a pagar')

        # ---- 6) adiantamento maior que o mês: diferença vai para dezembro
        pg.locator('.pg-card', has_text='Ana Fictícia').locator('[data-adiant-novo]').click(); pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150)
        pg.fill('#pgd-valor', '2.000,00'); pg.click('#pgd-salvar'); pg.wait_for_selector('#pgd-backdrop', state='hidden')
        F.esperar(pg, "document.body.innerText.indexOf('− adiantamento R$ 2.500,00') >= 0", 8000)
        la = linha(pg, 'Ana Fictícia')
        ok('500,00' in la.split('A pagar')[0] or '-R$ 500,00' in la or 'R$ -500,00' in la, 'cartão mostra o negativo antes de pagar', la)
        pg.locator('.pg-card', has_text='Ana Fictícia').locator('[data-pagar]').click()
        pago = esperar_doc(f"pagamentosColaboradores/2026-11_{U['ana']}") or {}
        sb = pago.get('saldoAdiantamento') or {}
        ok(pago.get('valor') == 0 and len(pago.get('adiantamentos', [])) == 2 and sb.get('valor') == 500, 'pago fica R$ 0 e guarda a diferença de R$ 500', pago)
        nd = F.ler('pagamentosColaboradores/' + sb.get('id', 'x')) or {}
        ok(nd.get('mesDesconto') == '2026-12' and nd.get('valor') == 500 and nd.get('status') == 'aberto' and 'Diferença' in nd.get('obs', ''),
           'diferença virou adiantamento de dezembro', nd)
        pg.locator('.pg-card', has_text='Ana Fictícia').locator('[data-desfazer]').click()
        F.esperar(pg, "[...document.querySelectorAll('.pg-card')].some(c => c.textContent.indexOf('Ana') >= 0 && c.querySelector('.pg-pagar'))", 8000)
        time.sleep(1)
        ok(F.ler('pagamentosColaboradores/' + sb.get('id', 'x')) is None, 'desfazer apaga a diferença lançada em dezembro')

        # ---- 7) mudar o mês pelo quadro e excluir
        a2 = [a for a in adiantamentos() if a['uid'] == U['ana'] and a['valor'] == 2000][0]
        pg.click(f"#pg-adi-quadro [data-adiant='{a2['_id']}']")
        pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150)
        ok(not pg.is_visible('#pgd-vezes-box') and pg.is_visible('#pgd-excluir'), 'editar: sem "quantas vezes", com Excluir')
        pg.fill('#pgd-mes', '2027-01'); pg.click('#pgd-salvar'); pg.wait_for_selector('#pgd-backdrop', state='hidden')
        F.esperar(pg, "document.body.innerText.indexOf('janeiro/2027') >= 0", 8000)
        mudado = [a for a in adiantamentos() if a['uid'] == U['ana'] and a['valor'] == 2000]
        ok(len(mudado) == 1 and mudado[0]['mesDesconto'] == '2027-01', 'mudar o mês grava (sem duplicar)', mudado)
        ok('R$ 1.500,00' in linha(pg, 'Ana Fictícia'), 'novembro volta a descontar só os R$ 500')
        pg.evaluate("() => [...document.querySelectorAll('#pg-adi-quadro .pg-adi-linha')].find(l => l.textContent.indexOf('janeiro/2027') >= 0 && l.textContent.indexOf('Ana') >= 0).querySelector('[data-adiant]').click()")
        pg.wait_for_selector('#pgd-backdrop.show'); pg.wait_for_timeout(150); pg.click('#pgd-excluir'); pg.wait_for_selector('#pgd-backdrop', state='hidden')
        time.sleep(1)
        ok(not [a for a in adiantamentos() if a['uid'] == U['ana'] and a['valor'] == 2000], 'excluir apaga o adiantamento')
        # ver o mês pelo quadro
        pg.evaluate("() => document.querySelector('#pg-adi-quadro [data-ver-mes=\"2026-12\"]').click()")
        F.esperar(pg, "document.getElementById('pg-mes').value === '2026-12'", 5000)
        F.esperar(pg, "document.body.innerText.indexOf('R$ 866,67') >= 0", 8000)
        ok('R$ 866,67' in linha(pg, 'Beto Fictício') and 'parcela 1/3' in linha(pg, 'Beto Fictício'), '"ver o mês" leva a dezembro: Beto 1.200 − 333,33 = R$ 866,67', linha(pg, 'Beto Fictício'))
        if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'pagamentos-adiantamento.png'), full_page=True)

        # ---- membro não lê
        ctx2 = b.new_context()
        pm = F.entrar(ctx2, 'ana@exemplo.test')
        r = pm.evaluate(f"""async () => {{ try {{ await firebase.firestore().collection('pagamentosColaboradores').where('tipo', '==', 'adiantamento').get(); return 'ok'; }} catch (e) {{ return 'erro:' + e.code; }} }}""")
        ok(r.startswith('erro:permission-denied'), 'membro comum não lê os adiantamentos', r)
        b.close()

    print('\nErros de script:', erros_js or 'nenhum')
    print('RESULTADO:', 'TUDO OK' if not falhas and not erros_js else f'{len(falhas)} falha(s)')
    sys.exit(1 if falhas or erros_js else 0)


if __name__ == '__main__':
    main()
