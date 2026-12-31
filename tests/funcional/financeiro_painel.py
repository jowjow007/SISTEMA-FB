# -*- coding: utf-8 -*-
"""Financeiro › Painel no padrão do Rito (31/12/2026), na versão nova (/novo/tools/financeiro). Emulador, pessoas e valores fictícios
(base de demonstração do próprio Financeiro).

Cobre: abre direto no Painel; as 10 áreas de antes continuam (11 com o Painel); indicadores iguais aos cálculos do Financeiro;
gráfico por mês; rankings; lista com filtros, busca, páginas, Receber/Pagar, detalhes e cliente; botões de período ligados ao
período do topo; menu Novo; Contratos e recebimentos; Despesas; Visão geral antiga intacta; tema claro, escuro e celular.

Portas próprias: Firestore 8181, Auth 9191, site 8792.
Uso (de dentro de tests/):
  firebase --config <fb-financeiro.json> emulators:exec --only auth,firestore --project demo-portal-func "python funcional/financeiro_painel.py"
  (FOTOS=<pasta> guarda as fotos das telas)
"""
import io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import financeiro as FIN  # noqa  (mesmas portas e o mesmo servidor do teste do Financeiro)
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

URL = F.BASE + '/novo/tools/financeiro/index.html'
FOTOS = os.environ.get('FOTOS', '')
falhas = []
erros_js = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:1500] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def foto(pg, nome, inteira=True):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True)
        pg.screenshot(path=os.path.join(FOTOS, nome + '.png'), full_page=inteira)


def ev(pg, js):
    return pg.evaluate("""async (js) => { const db = await import('/novo/tools/financeiro/js/lib/db.js');
        const f = new Function('db', 'return (async () => {' + js + '})()'); return f(db); }""", js)


def pronto(pg, ms=25000):
    return F.esperar(pg, "!!document.querySelector('.rf #rf-lista') && !document.querySelector('#view .skeleton')", ms)


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    uid = F.criar_conta(FIN.DONO_EMAIL)
    F.gravar(f'users/{uid}', {'email': FIN.DONO_EMAIL, 'displayName': 'Dono Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{uid}', {'displayName': 'Dono Fictício'})
    srv = FIN.subir()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            c = F.novo_contexto(b)
            pg = F.entrar(c, FIN.DONO_EMAIL); pg.close()
            pg = c.new_page(); pg.on('dialog', F.aceitar); pg.on('pageerror', lambda e: erros_js.append(str(e)[:300]))
            pg.set_viewport_size({'width': 1440, 'height': 1000})
            pg.add_init_script("try { localStorage.setItem('ffb-theme', 'light'); } catch (e) {}")
            pg.goto(URL)

            print('\n[primeiro acesso e abertura]')
            ok(F.esperar(pg, "document.getElementById('app').innerText.includes('Primeiro acesso ao Financeiro')", 30000), 'primeiro acesso', pg.inner_text('#app')[:300])
            pg.click('#f button')
            ok(pronto(pg), 'abre direto no Painel', pg.evaluate('location.hash') + ' | ' + pg.inner_text('#app')[:300])
            abas = pg.evaluate("Array.from(document.querySelectorAll('#ptabs button')).map(b => b.innerText.trim())")
            ok(len(abas) == 11 and abas[0] == 'Painel' and abas[1:4] == ['Visão geral', 'Gestão do negócio', 'Movimentações e caixa'], 'Painel primeiro e as 10 áreas de antes', abas)
            chips = pg.evaluate("Array.from(document.querySelectorAll('#pchips a')).map(a => a.innerText.trim())")
            ok(chips == ['Financeiro', 'Contratos e recebimentos', 'Despesas'], 'telas do Painel', chips)
            ok(pg.evaluate("getComputedStyle(document.querySelector('.ptop .top-title')).display === 'none' && !!document.querySelector('#m-lbl')"), 'título do topo some no Painel; período, busca e usuário continuam')
            ok('Nada aqui' in pg.inner_text('.rf-pasta'), 'sem dados: lista vazia com orientação')

            print('\n[base de demonstração (fictícia)]')
            demo = ev(pg, """const { gerarDemo } = await import('/novo/tools/financeiro/js/domain/demo.js'); const e = await gerarDemo(); return e.id;""")
            ok(bool(demo), 'base de demonstração criada')
            pg.reload(); pronto(pg)
            F.esperar(pg, "!!document.getElementById('emp-sel')", 15000)
            pg.select_option('#emp-sel', demo)
            ok(F.esperar(pg, "document.querySelectorAll('.rf-tabela tbody tr').length > 0", 20000), 'lista preenchida com a demonstração', pg.inner_text('#view')[:400])

            print('\n[período: os botões do Painel mexem no período de todo o Financeiro]')
            pg.click('.rf-segmento [data-p="ult3m"]'); pronto(pg); pg.wait_for_timeout(300)
            per = ev(pg, "const { app } = await import('/novo/tools/financeiro/js/views/common.js'); return app.periodo;")
            ok(per.get('preset') == 'ult3m' and pg.evaluate("document.querySelector('.rf-segmento [data-ativo=\"true\"]').innerText") == '3 meses', '3 meses ativo', per)
            ok(pg.inner_text('#m-lbl').count('/') == 4 and pg.inner_text('.rf-topo-lado') == pg.inner_text('#m-lbl').replace(' a ', ' a '), 'mesmo intervalo no topo e no Painel', [pg.inner_text('#m-lbl'), pg.inner_text('.rf-topo-lado')])

            print('\n[indicadores = cálculos do Financeiro]')
            esperado = ev(pg, """const R = await import('/novo/tools/financeiro/js/domain/reports.js'); const M = await import('/novo/tools/financeiro/js/lib/money.js');
                const { app } = await import('/novo/tools/financeiro/js/views/common.js'); const k = R.kpis({ inicio: app.periodo.inicio, fim: app.periodo.fim });
                const c = (v) => Math.abs(v) >= 100000 ? M.fmtCompact(v) : M.fmt(v);
                const rec = R.totalAberto('receber', { ate: app.periodo.fim }), pag = R.totalAberto('pagar', { ate: app.periodo.fim });
                return { receitas: c(k.receitas.valor), despesas: c(k.despesas.valor), aReceber: c(rec.total), vencido: c(rec.vencido), aPagar: c(pag.total), qRec: rec.qtd, qPag: pag.qtd };""")
            vals = pg.evaluate("Array.from(document.querySelectorAll('.rf-kpi')).map(k => [k.querySelector('.rf-kpi-cab').innerText.trim(), k.querySelector('.rf-kpi-valor').innerText.trim(), k.querySelector('.rf-kpi-nota').innerText.trim()])")
            ok([v[0] for v in vals] == ['Recebido no período', 'A receber', 'Em atraso', 'A pagar'], 'quatro indicadores', vals)
            ok(vals[0][1] == esperado['receitas'] and esperado['despesas'] in vals[0][2], 'recebido e despesas do período batem', [vals[0], esperado])
            ok(vals[1][1] == esperado['aReceber'] and str(esperado['qRec']) in vals[1][2], 'a receber bate', [vals[1], esperado])
            ok(vals[2][1] == esperado['vencido'], 'em atraso bate', [vals[2], esperado])
            ok(vals[3][1] == esperado['aPagar'] and str(esperado['qPag']) in vals[3][2], 'a pagar bate', [vals[3], esperado])
            ok(pg.evaluate("document.querySelector('.rf-kpi').classList.contains('rf-kpi-escuro')"), 'primeiro cartão escuro (vinho)')
            cols = pg.evaluate("Array.from(document.querySelectorAll('.rf-grafico-col')).map(c => [c.querySelector('.rf-grafico-rotulo').innerText, c.dataset.atual])")
            ok(len(cols) == 3 and cols[-1][1] == 'true', 'gráfico com os 3 meses e o mês atual em destaque', cols)
            cards = pg.evaluate("Array.from(document.querySelectorAll('.rf-cartao .rf-cab-titulo')).map(h => h.innerText)")
            ok(cards == ['Entradas e saídas por mês', 'Recebido por cliente', 'A receber por cliente', 'Despesas por categoria', 'Receitas por centro'], 'cartões', cards)
            ok(pg.evaluate("Array.from(document.querySelectorAll('.rf-rank')).every(r => r.children.length >= 1 && r.children.length <= 6)"), 'rankings com até 6 linhas')
            ok(pg.evaluate("document.querySelectorAll('.rf-cartao')[1].querySelector('.rf-cartao-valor').innerText") == esperado['receitas'], 'recebido por cliente soma o mesmo que o indicador')

            print('\n[lista]')
            fil = pg.evaluate("Array.from(document.querySelectorAll('.rf-chip')).map(c => [c.dataset.f, Number(c.querySelector('span').innerText)])")
            n = dict(fil)
            ok([f for f, _ in fil] == ['tudo', 'pendente', 'receber', 'recebido', 'pagar', 'pago', 'transferencia'], 'filtros', fil)
            ok(n['tudo'] == n['receber'] + n['recebido'] + n['pagar'] + n['pago'] + n['transferencia'] and n['recebido'] > 0 and n['pago'] > 0, 'Tudo soma os tipos', n)
            ok(n['receber'] == esperado['qRec'] and n['pagar'] == esperado['qPag'], 'em aberto na lista = indicadores', [n, esperado])
            datas = pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela tbody tr td:first-child')).map(td => td.innerText.split('/').reverse().join(''))")
            ok(datas == sorted(datas, reverse=True), 'mais recentes primeiro')
            ok(pg.evaluate("document.querySelectorAll('.rf-tabela tbody tr').length") == min(20, n['tudo']), '20 por página')
            if n['tudo'] > 20:
                pg.click('.rf-pag[data-pg="2"]')
                ok(pg.inner_text('.rf-paginacao').startswith('21–'), 'segunda página', pg.inner_text('.rf-paginacao'))
                pg.select_option('#rf-pp', '50')
                ok(pg.inner_text('.rf-paginacao').startswith('1–'), '50 por página volta ao começo', pg.inner_text('.rf-paginacao'))
            pg.click('.rf-chip[data-f="recebido"]')
            ok(pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela tbody .rf-pilula')).every(p => p.innerText === 'Recebido')") and pg.evaluate("Array.from(document.querySelectorAll('.rf-num span')).every(s => s.innerText.startsWith('+ '))"), 'Recebido: só recebimentos, com +')
            pg.click('.rf-chip[data-f="pago"]')
            ok(pg.evaluate("Array.from(document.querySelectorAll('.rf-num span')).every(s => s.innerText.startsWith('− '))"), 'Pago: com −')
            pg.click('.rf-kpi[data-filtro="pendente"]'); pg.wait_for_timeout(300)
            ok(pg.evaluate("document.querySelector('.rf-chip[data-ativo=\"true\"]').dataset.f") == 'pendente' and pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela tbody .rf-pilula')).every(p => ['Atrasado', 'A aprovar'].includes(p.innerText))"), 'cartão Em atraso abre Pendentes')
            pg.click('.rf-chip[data-f="tudo"]')
            alvo = pg.evaluate("document.querySelector('.rf-tabela tbody tr td:nth-child(2) b').innerText")
            pg.fill('#rf-q', alvo[:14]); pg.wait_for_timeout(450)
            ok(pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela tbody tr')).every(tr => tr.innerText.toLowerCase().includes(arguments[0]))".replace('arguments[0]', repr(alvo[:14].lower()))) and pg.is_visible('#rf-q-x'), 'busca filtra', alvo)
            pg.click('#rf-q-x'); pg.wait_for_timeout(300)
            ok(pg.input_value('#rf-q') == '' and pg.evaluate("document.querySelectorAll('.rf-tabela tbody tr').length") > 1, 'limpar busca')

            print('\n[ações da lista]')
            pg.click('.rf-chip[data-f="receber"]')
            pg.click('.rf-tabela [data-baixa]')
            ok(F.esperar(pg, "!!document.querySelector('.modal') && /recebimento/i.test(document.querySelector('.modal').innerText)", 8000), 'Receber abre o registro do recebimento', pg.inner_text('#modal-root')[:300])
            pg.click('.modal [data-close]'); pg.wait_for_timeout(400)
            pg.click('.rf-tabela [data-det]')
            ok(F.esperar(pg, "!!document.querySelector('.drawer')", 8000), 'olho abre os detalhes')
            pg.click('.drawer .modal-head button'); pg.wait_for_timeout(400)
            ok(not pg.query_selector('.drawer'), 'detalhes fecham')
            pg.click('.rf-chip[data-f="pagar"]')
            ok(pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela [data-baixa]')).every(b => b.innerText.trim() === 'Pagar')"), 'contas a pagar com botão Pagar')
            href = pg.evaluate("document.querySelector('.rf-chip[data-f=\"receber\"]').click(), document.querySelector('a.rf-pessoa').getAttribute('href')")
            ok(href.startswith('#/clientes?id='), 'cliente leva à ficha do cliente', href)

            print('\n[menu Novo]')
            pg.click('#rf-novo')
            itens = pg.evaluate("Array.from(document.querySelectorAll('#rf-menu [data-novo] b')).map(b => b.innerText)")
            ok(itens == ['Recebimento', 'Contrato de honorários', 'Despesa', 'Transferência'], 'opções do Novo', itens)
            foto(pg, 'painel-novo-menu', False)
            pg.keyboard.press('Escape')
            ok(pg.evaluate("document.getElementById('rf-menu').hidden"), 'Esc fecha o menu')
            pg.click('#rf-novo'); pg.click('#rf-menu [data-novo="despesa"]')
            ok(F.esperar(pg, "!!document.querySelector('.modal') && document.querySelector('.modal').innerText.includes('Novo lançamento')", 8000), 'Despesa abre o formulário de lançamento')
            pg.click('.modal [data-close]'); pg.wait_for_timeout(400)

            print('\n[fotos do Painel]')
            pg.click('.rf-segmento [data-p="mes"]'); pronto(pg); pg.wait_for_timeout(300)
            ok(pg.inner_text('.rf-kpi .rf-kpi-cab') == 'Recebido no mês', 'Este mês: "Recebido no mês"')
            pg.click('.rf-segmento [data-p="ult3m"]'); pronto(pg); pg.wait_for_timeout(500)
            foto(pg, 'painel-claro')
            pg.evaluate("localStorage.setItem('ffb-theme', 'dark'); window.__aplicarTema()"); pg.wait_for_timeout(500)
            foto(pg, 'painel-escuro')

            print('\n[Contratos e recebimentos / Despesas]')
            pg.click('#pchips a[href="#/painel-contratos"]')
            F.esperar(pg, "location.hash === '#/painel-contratos' && document.querySelector('.rf-titulo')?.innerText === 'Contratos e recebimentos'", 15000); pronto(pg)
            ok(pg.inner_text('.rf-titulo') == 'Contratos e recebimentos' and not pg.query_selector('.rf-kpi') and not pg.query_selector('.rf-chip'), 'Contratos e recebimentos: sem indicadores e sem filtros')
            ok(pg.evaluate("Array.from(document.querySelectorAll('.rf-cartao .rf-cab-titulo')).map(h => h.innerText)") == ['A receber por cliente', 'Recebido por cliente'], 'dois rankings')
            tipos = pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela tbody small')).map(s => s.innerText.split(' · ')[0])")
            ok(set(tipos) <= {'Conta a receber', 'Recebimento'} and tipos, 'só contas a receber e recebimentos', set(tipos))
            foto(pg, 'contratos-escuro')
            pg.click('#pchips a[href="#/painel-despesas"]')
            F.esperar(pg, "location.hash === '#/painel-despesas' && document.querySelector('.rf-titulo')?.innerText === 'Despesas'", 15000); pronto(pg)
            tipos = pg.evaluate("Array.from(document.querySelectorAll('.rf-tabela tbody small')).map(s => s.innerText.split(' · ')[0])")
            ok(pg.inner_text('.rf-titulo') == 'Despesas' and set(tipos) <= {'Conta a pagar', 'Pagamento'} and tipos, 'Despesas: só contas a pagar e pagamentos', set(tipos))
            ok(pg.evaluate("document.querySelector('.rf-tabela thead th:nth-child(3)').innerText") == 'Fornecedor', 'coluna Fornecedor')
            pg.evaluate("localStorage.setItem('ffb-theme', 'light'); window.__aplicarTema()"); pg.wait_for_timeout(300)
            foto(pg, 'despesas-claro')

            print('\n[o que já existia continua]')
            pg.click('#ptabs button[data-g="Visão geral"]')
            ok(F.esperar(pg, "location.hash === '#/dashboard' && !!document.querySelector('#dash-cols .widget')", 20000), 'Visão geral antiga abre igual', pg.inner_text('#view')[:200])
            ok(pg.evaluate("getComputedStyle(document.querySelector('.ptop .top-title')).display !== 'none' && document.getElementById('ptitle').innerText === 'Visão geral'"), 'fora do Painel o título do topo volta')
            ok(pg.evaluate("!!document.querySelector('#fab')"), 'botão + da Visão geral continua')
            for rota, texto in (('a-receber', 'Contas a receber'), ('dre', 'DRE'), ('inadimplencia', 'Cobranças e inadimplência'), ('cad-categorias', 'Categorias'), ('backup', 'Backup e exportação')):
                pg.goto(URL + '#/' + rota)
                ok(F.esperar(pg, f"document.getElementById('ptitle') && document.getElementById('ptitle').innerText === {texto!r} && !document.querySelector('#view .skeleton')", 20000), f'{texto} abre', pg.inner_text('#view')[:200])
            pg.goto(URL + '#/'); ok(pronto(pg), 'endereço sem tela abre o Painel')

            print('\n[celular]')
            pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(500)
            larg = pg.evaluate("[document.documentElement.scrollWidth, window.innerWidth]")
            ok(larg[0] <= larg[1] + 1, 'sem rolagem para o lado no celular', larg)
            foto(pg, 'painel-celular')

            ok(not erros_js, 'sem erros de script', erros_js)
            b.close()
    finally:
        srv.shutdown()
    print('\nRESULTADO:', 'TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): ' + '; '.join(falhas))
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
