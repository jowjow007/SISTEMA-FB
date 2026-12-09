# -*- coding: utf-8 -*-
"""Gestão › Pagamentos — acerto do desligamento, no emulador. Pessoas e valores fictícios.

Cobre: botão "Lançar acerto do desligamento" só para quem saiu no mês; estagiária com recesso proporcional calculado
(Lei 11.788/2008, art. 13: 2,5 dias por mês, fração de 15 dias ou mais conta como mês, menos o que já tirou) e um desconto;
associado com o valor do distrato lido de Contratos › Associação (e o repasse proporcional tirado quando o distrato diz
que está incluído); total a pagar = proporcional do mês + acerto; marcar pago grava o total e os itens; acerto travado
depois de pago; desfazer libera; membro comum não lê o acerto.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/pagamentos_acerto.py"
"""
import io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

# Atenção: NÃO use PROJ_TESTE num emulador aberto por outra sessão — o Auth em singleProjectMode cria as contas no projeto padrão dele.
# PORTAS_TESTE=9299,8280 (com firebase.acerto.tmp.json): emuladores próprios, sem mexer num emulador já aberto por outra sessão
if os.environ.get('PROJ_TESTE') or os.environ.get('PORTAS_TESTE'):
    F.PROJ = os.environ.get('PROJ_TESTE') or F.PROJ; F.BUCKET = F.PROJ + '.appspot.com'
    _pa, _pf = (os.environ.get('PORTAS_TESTE') or '9099,8080').split(',')
    F.AUTH = 'http://127.0.0.1:' + _pa; F.FS = 'http://127.0.0.1:' + _pf
    F.DOCS = f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents'
    _env = (io.open(os.path.join(F.AQUI, 'emuladores.js'), encoding='utf-8').read().replace('demo-portal-func', F.PROJ)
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


def linha(pg, nome):
    return pg.evaluate("(n) => { const c = [...document.querySelectorAll('.pg-card')].find(x => x.textContent.indexOf(n) >= 0); return c ? c.innerText.replace(/ /g, ' ') : ''; }", nome)


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'est', 'assoc')}
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f"users/{U['ana']}", {'email': 'ana@exemplo.test', 'displayName': 'Ana Fictícia', 'role': 'membro', 'tabs': ['gestao-mt9hdjwf'], 'acesso': 'ativo',
                                   'pixChave': 'x', 'tipoColaborador': 'associado', 'remuneracao': 'R$ 2.000,00', 'dataIngresso': '2026-01-05'})
    for k in ('chefe', 'ana'):
        F.gravar(f'perfis/{U[k]}', {'displayName': k})
    # desligados (como a exclusão pelo portal grava): estagiária e associado que saíram em novembro
    F.gravar(f"colaboradoresDesligados/{U['est']}", {'displayName': 'Estagiária Fictícia', 'email': 'est@exemplo.test', 'tipoColaborador': 'estagiario',
                                                     'custos': {'remuneracao': 1200}, 'remuneracao': '', 'dataIngresso': '2026-03-10', 'dataSaida': '2026-11-20',
                                                     'pixTipo': 'cpf', 'pixChave': '000.000.000-00'})
    F.gravar(f"colaboradoresDesligados/{U['assoc']}", {'displayName': 'Associado Fictício', 'email': 'assoc@exemplo.test', 'tipoColaborador': 'associado',
                                                       'remuneracao': 'R$ 3.000,00', 'dataIngresso': '2026-08-11', 'dataSaida': '2026-11-08', 'pixChave': 'assoc@exemplo.test'})
    F.gravar('contratosAssociacao/dis1', {'tipo': 'termo', 'termoId': 'distrato', 'status': 'assinado', 'associadoUid': U['assoc'], 'criadoEmISO': '2026-11-08T12:00:00Z',
                                          'dados': {'campos': {'VALOR_ACORDO': 1000, 'DATA_PAGAMENTO': '2026-12-15',
                                                               'REPASSE_PROPORCIONAL': 'já está incluído no valor da cláusula 3, nada mais sendo devido a esse título'}}})

    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1360, 'height': 950})
        F.entrar(ctx, 'chefe@exemplo.test').close()
        pg = ctx.new_page(); pg.on('dialog', F.aceitar); pg.on('pageerror', lambda e: erros_js.append(str(e)))
        pg.goto(F.BASE + '/tools/gestao/index.html')
        pg.wait_for_selector('[data-goto="colaboradores"]', state='visible', timeout=20000)
        pg.click('[data-goto="colaboradores"]')
        pg.wait_for_selector('[data-abre="pagamentos"]', timeout=20000); pg.click('[data-abre="pagamentos"]')
        pg.wait_for_selector('#pg-mes', timeout=15000)
        pg.fill('#pg-mes', '2026-11'); pg.dispatch_event('#pg-mes', 'change')
        F.esperar(pg, "document.querySelectorAll('.pg-card').length >= 3", 15000)

        le = linha(pg, 'Estagiária Fictícia'); la = linha(pg, 'Associado Fictício'); lana = linha(pg, 'Ana Fictícia')
        ok('20 de 30 dias' in le and 'R$ 800,00' in le, 'estagiária: proporcional de 20 dias (R$ 800,00)', le)
        ok('Lançar acerto do desligamento' in le and 'Lançar acerto do desligamento' in la, 'quem saiu no mês tem o botão de acerto')
        ok('acerto' not in lana.lower(), 'quem não saiu não tem acerto', lana)

        # ---- estagiária: recesso + desconto
        pg.click(f"button[data-acerto='{U['est']}']"); pg.wait_for_selector('#pga-backdrop.show')
        ok(pg.is_visible('#pga-rec') and not pg.is_visible('#pga-add-distrato'), 'estagiária: bloco do recesso (sem o botão do distrato)')
        pg.fill('#pga-gozados', '5'); pg.click('#pga-add-recesso')
        d0 = pg.input_value('.pga-item [data-f="desc"]'); v0 = pg.input_value('.pga-item [data-f="valor"]')
        ok('8 meses' in d0 and '20 dias' in d0 and '5 já tirados' in d0 and '15 dias' in d0 and v0 == '600,00',
           'recesso: 10/03 a 20/11 = 8 meses (11 dias não contam) = 20 dias − 5 tirados = 15 dias × 1.200/30 = R$ 600,00', d0 + ' | ' + v0)
        pg.fill('#pga-gozados', '0'); pg.click('#pga-add-recesso')
        ok(pg.locator('.pga-item').count() == 1 and pg.input_value('.pga-item [data-f="valor"]') == '800,00', 'recalcular troca o item (não duplica): 20 dias = R$ 800,00')
        pg.fill('#pga-gozados', '5'); pg.click('#pga-add-recesso')
        pg.click('#pga-add-item')
        it = pg.locator('.pga-item').nth(1)
        it.locator('[data-f="desc"]').fill('Desconto: crachá não devolvido')
        it.locator('[data-f="sinal"]').select_option('-')
        it.locator('[data-f="valor"]').fill('50,00')
        ok('R$ 1.350,00' in pg.inner_text('#pga-resumo').replace(' ', ' '), 'resumo: 800 + 600 − 50 = R$ 1.350,00', pg.inner_text('#pga-resumo').replace(' ', ' '))
        pg.click('#pga-add-item'); pg.click('#pga-salvar')
        ok(pg.is_visible('#pga-err') and 'descrição e valor' in pg.inner_text('#pga-err'), 'item vazio não salva')
        pg.locator('.pga-item').nth(2).locator('[data-tirar-item]').click()
        pg.click('#pga-salvar'); pg.wait_for_selector('#pga-backdrop', state='hidden')
        ac = F.ler(f"pagamentosColaboradores/acerto_{U['est']}") or {}
        ok(ac.get('mesAcerto') == '2026-11' and len(ac.get('itens', [])) == 2 and ac['itens'][0]['auto'] == 'recesso' and ac['itens'][1]['valor'] == -50
           and ac.get('recessoGozados') == 5 and 'mes' not in ac, 'acerto gravado (mês da saída, 2 itens, sem contar como pago)', ac)
        F.esperar(pg, "document.body.innerText.indexOf('R$ 1.350,00') >= 0", 8000)
        le = linha(pg, 'Estagiária Fictícia')
        ok('R$ 1.350,00' in le and 'mês R$ 800,00 + acerto R$ 550,00' in le and 'Acerto do desligamento (2 itens)' in le, 'linha mostra o total com o acerto', le)

        # ---- associado: distrato
        pg.click(f"button[data-acerto='{U['assoc']}']"); pg.wait_for_selector('#pga-backdrop.show')
        ok(not pg.is_visible('#pga-rec') and pg.is_visible('#pga-add-distrato'), 'associado: botão do distrato (sem recesso)')
        pg.click('#pga-add-distrato'); F.esperar(pg, "document.querySelectorAll('.pga-item').length === 1 && document.getElementById('pga-inclui').checked", 8000)
        descs = pg.locator('.pga-item [data-f="desc"]').evaluate_all('els => els.map(e => e.value)')
        vals = pg.locator('.pga-item [data-f="valor"]').evaluate_all('els => els.map(e => e.value)')
        ok(any('distrato' in d and '15/12/2026' in d for d in descs) and '1.000,00' in vals, 'valor do distrato (R$ 1.000,00) lido de Contratos › Associação', descs)
        resumo = lambda: pg.inner_text('#pga-resumo').replace('\u00a0', ' ').replace('\n', ' ')
        ok(pg.is_checked('#pga-inclui') and 'já incluído no acerto' in resumo(), 'distrato diz que o repasse está incluído: caixinha "já inclui o proporcional" marcada sozinha', resumo())
        ok('Total a pagar: R$ 1.000,00' in resumo(), 'total do associado: R$ 1.000,00', resumo())
        # caixinha à mão (09/12/2026): desmarcar volta a somar o proporcional; marcar tira de novo
        pg.uncheck('#pga-inclui')
        ok('Total a pagar: R$ 1.800,00' in resumo() and pg.locator('.pga-item').count() == 1, 'desmarcar a caixinha: proporcional volta (R$ 800 + R$ 1.000)', resumo())
        pg.check('#pga-inclui')
        ok('Total a pagar: R$ 1.000,00' in resumo(), 'marcar a caixinha: só o acerto (R$ 1.000,00)', resumo())
        if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'acerto-associado.png'))
        pg.click('#pga-salvar'); pg.wait_for_selector('#pga-backdrop', state='hidden')

        # ---- marcar pago (estagiária)
        F.esperar(pg, "document.querySelectorAll('.pg-card .pg-pagar').length >= 3", 8000)
        pg.locator('.pg-card', has_text='Estagiária Fictícia').locator('[data-pagar]').click()
        pago = None
        for _ in range(20):
            pago = F.ler(f"pagamentosColaboradores/2026-11_{U['est']}")
            if pago: break
            pg.wait_for_timeout(500)
        pago = pago or {}
        ok(pago.get('valor') == 1350 and pago.get('valorMes') == 800 and len(pago.get('acerto', [])) == 2, 'pago grava o total (R$ 1.350), o valor do mês e os itens', pago)
        F.esperar(pg, "document.body.innerText.indexOf('ver acerto') >= 0", 8000)
        le = linha(pg, 'Estagiária Fictícia')
        ok('Pago em' in le and 'R$ 1.350,00' in le and 'ver acerto (2 itens)' in le, 'linha paga com o total e "ver acerto"', le)
        pg.click(f"button[data-acerto='{U['est']}']"); pg.wait_for_selector('#pga-backdrop.show')
        ok(not pg.is_visible('#pga-salvar') and pg.locator('.pga-item [data-f="valor"]').first.is_disabled() and 'Já pago' in pg.inner_text('#pga-info'),
           'depois de pago o acerto fica só para consulta')
        pg.click('#pga-cancelar')
        stats = pg.inner_text('#pg-stats').replace(' ', ' ')
        ok('R$ 1.350,00' in stats, 'já pago soma o total com o acerto', stats)
        if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'pagamentos-acerto.png'), full_page=True)
        pg.locator('.pg-card', has_text='Estagiária Fictícia').locator('[data-desfazer]').click()
        F.esperar(pg, "[...document.querySelectorAll('.pg-card')].some(c => c.textContent.indexOf('Estagiária') >= 0 && c.querySelector('.pg-pagar'))", 8000)
        ok(F.ler(f"pagamentosColaboradores/2026-11_{U['est']}") is None and 'Acerto do desligamento (2 itens)' in linha(pg, 'Estagiária Fictícia'),
           'desfazer volta a permitir editar o acerto')

        # ---- membro não lê
        ctx2 = b.new_context()
        pm = F.entrar(ctx2, 'ana@exemplo.test')
        r = pm.evaluate(f"""async () => {{ try {{ await firebase.firestore().doc('pagamentosColaboradores/acerto_{U['est']}').get(); return 'ok'; }} catch (e) {{ return 'erro:' + e.code; }} }}""")
        ok(r.startswith('erro:permission-denied'), 'membro comum não lê o acerto', r)
        b.close()

    print('\nErros de script:', erros_js or 'nenhum')
    print('RESULTADO:', 'TUDO OK' if not falhas and not erros_js else f'{len(falhas)} falha(s)')
    sys.exit(1 if falhas or erros_js else 0)


if __name__ == '__main__':
    main()
