# -*- coding: utf-8 -*-
"""Financeiro › Inadimplentes (Asaas), no emulador. Pessoas, clientes e valores fictícios; Asaas simulado no navegador.

Cobre: painel com totais certos, faixas de atraso, maiores devedores, gráficos, cartões por cliente com telefone,
WhatsApp e e-mail, filtros (faixa, gravidade, busca, cliente), aba Cobranças com link da fatura, Atualizar, Worker antigo
(sem a rota nova: cai na rota do admin e avisa), lista vazia, quem vê (dono, gestor) e quem não vê (auditor),
tema claro e escuro (capturas para conferência), sem erros de script e nada para produção.

Portas próprias: Firestore 8181, Auth 9191, site 8792.
Uso (de dentro de tests/):
  firebase --config <fb-financeiro.json> emulators:exec --only auth,firestore --project demo-portal-func "python funcional/inadimplentes_asaas.py"
"""
import datetime, io, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import financeiro as FIN  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

URL = FIN.URL
WORKER = FIN.WORKER
DONO_EMAIL = FIN.DONO_EMAIL
OUT = os.environ.get('CAPTURAS', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tmp'))
falhas = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:1500] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


HOJE = datetime.date.today()


def d(dias):
    return (HOJE - datetime.timedelta(days=dias)).isoformat()


# 8 clientes fictícios; atrasos espalhados pelas faixas.
CLI = [
    ('cus_1', 'Condomínio Fictício Alfa', '11222333000181', 'alfa@exemplo.test', '34999990001'),
    ('cus_2', 'Empresa Fictícia Beta Ltda', '22333444000172', '', '3433330002'),
    ('cus_3', 'Fulano Fictício da Silva', '12345678909', 'fulano@exemplo.test', ''),
    ('cus_4', 'Condomínio Fictício Gama', '33444555000163', '', ''),
    ('cus_5', 'Beltrana Fictícia', '98765432100', 'beltrana@exemplo.test', '34988880005'),
    ('cus_6', 'Comércio Fictício Delta', '44555666000154', '', '34977770006'),
    ('cus_7', 'Associação Fictícia Épsilon', '55666777000145', 'eps@exemplo.test', ''),
    ('cus_8', 'Sicrano Fictício', '11144477735', '', ''),
]
# (cliente, dias de atraso, valor em reais, forma)
COBS = [(0, 5, 1500.0, 'Boleto Bancário'), (0, 40, 1500.0, 'Boleto Bancário'), (0, 75, 1500.0, 'Boleto Bancário'),
        (1, 200, 3200.5, 'Pix'), (1, 400, 3200.5, 'Pix'),
        (2, 12, 450.0, 'Pix'),
        (3, 95, 2800.0, 'Boleto Bancário'), (3, 125, 2800.0, 'Boleto Bancário'), (3, 155, 2800.0, 'Boleto Bancário'), (3, 185, 2800.0, 'Boleto Bancário'),
        (4, 33, 300.0, 'Cartão de Crédito'),
        (5, 61, 990.9, 'Pix'), (5, 91, 990.9, 'Pix'),
        (6, 20, 120.0, 'Boleto Bancário'),
        (7, 500, 7000.0, 'Perguntar ao Cliente')]
TOTAL = round(sum(c[2] for c in COBS), 2)


def vencidas():
    out = []
    for i, (ci, dias, valor, forma) in enumerate(COBS):
        cid, nome, doc, email, tel = CLI[ci]
        out.append({'id': f'pay_{i}', 'clienteId': cid, 'nome': nome, 'doc': doc, 'email': email, 'telefone': tel,
                    'vencimento': d(dias), 'vencimentoAtual': d(dias), 'valor': valor, 'fatura': str(700000 + i), 'forma': forma,
                    'tipoCobranca': 'Avulsa', 'parcela': '', 'descricao': f'Honorários fictícios {i}', 'criadaEm': d(dias + 10),
                    'link': f'https://www.asaas.com/i/ficticio{i}'})
    return out


pedidos = []


def ligar(ctx, modo='novo'):
    def tratar(route, req):
        pedidos.append(req.url)
        cab = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
        u = req.url
        if '/financeiro/status' in u:
            return route.fulfill(status=200, headers=cab, body=json.dumps({'ambiente': 'producao', 'saldo': 10}))
        if '/financeiro/inadimplentes' in u:
            if modo == 'antigo':
                return route.fulfill(status=404, headers=cab, body=json.dumps({'error': 'Rota não encontrada.'}))
            lista = [] if modo == 'vazio' else vencidas()
            return route.fulfill(status=200, headers=cab, body=json.dumps({'ambiente': 'producao', 'geradoEm': datetime.datetime.utcnow().isoformat() + 'Z', 'vencidas': lista, 'clientes': len(CLI), 'truncado': False}))
        if u.rstrip('/').endswith('/cobrancas'):
            cobs = [{'id': v['id'], 'clienteId': v['clienteId'], 'nome': v['nome'], 'doc': v['doc'], 'vencimento': v['vencimento'], 'vencimentoAtual': v['vencimento'],
                     'valor': v['valor'], 'situacao': 'Vencida', 'situacaoCodigo': 'OVERDUE', 'identificador': v['fatura'], 'tipo': v['forma'], 'descricao': v['descricao'], 'link': v['link']} for v in vencidas()]
            cobs.append({'id': 'pay_av', 'clienteId': 'cus_9', 'nome': 'A Vencer Fictício', 'doc': '', 'vencimento': (HOJE + datetime.timedelta(days=5)).isoformat(), 'valor': 999, 'situacao': 'Aguardando pagamento', 'situacaoCodigo': 'PENDING', 'identificador': '1', 'tipo': 'Pix', 'descricao': '', 'link': ''})
            return route.fulfill(status=200, headers=cab, body=json.dumps({'ambiente': 'producao', 'geradoEm': datetime.datetime.utcnow().isoformat() + 'Z', 'cobrancas': cobs, 'clientes': 9, 'truncado': False}))
        return route.fulfill(status=404, headers=cab, body=json.dumps({'error': 'Rota não encontrada.'}))
    ctx.route(WORKER + '/**', tratar)


def brl(v):
    s = f'{v:,.2f}'.replace(',', 'X').replace('.', ',').replace('X', '.')
    return 'R$\xa0' + s


def painel(pg, rota='#/inadimplentes-asaas'):
    pg.goto(URL + rota)
    return F.esperar(pg, "!!document.querySelector('.inad-tiles') || !!document.querySelector('.inad-zero') || /Não foi possível|só para sócios/.test(document.getElementById('app').innerText)", 30000)


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    pessoas = {'dono': (DONO_EMAIL, 'Dono Fictício', 'admin'), 'ana': ('ana@exemplo.test', 'Ana Fictícia', 'membro'), 'beto': ('beto@exemplo.test', 'Beto Fictício', 'membro')}
    U = {}
    for k, (email, nome, role) in pessoas.items():
        U[k] = F.criar_conta(email)
        F.gravar(f'users/{U[k]}', {'email': email, 'displayName': nome, 'role': role, 'tabs': ['agenda'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar(f'financeiroAcesso/{U["ana"]}', {'nome': 'Ana Fictícia', 'email': 'ana@exemplo.test', 'perfil': 'gestor', 'ativo': True, 'empresas': ['*']})
    F.gravar(f'financeiroAcesso/{U["beto"]}', {'nome': 'Beto Fictício', 'email': 'beto@exemplo.test', 'perfil': 'auditor', 'ativo': True, 'empresas': ['*']})
    os.makedirs(OUT, exist_ok=True)

    srv = FIN.subir()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)

            print('\n[dono abre o painel]')
            cd = F.novo_contexto(b); ligar(cd)
            pd = FIN.abrir(cd, DONO_EMAIL)
            F.esperar(pd, "document.getElementById('app').innerText.includes('Primeiro acesso ao Financeiro')", 30000)
            pd.click('#f button')
            F.esperar(pd, "!!document.getElementById('ptabs')", 30000)
            pd.click('#ptabs button[data-g="Inadimplência"]')
            ok(F.esperar(pd, "!!document.querySelector('#pchips a[href=\"#/inadimplentes-asaas\"]')", 15000), 'aba "Inadimplência" no menu de cima',
               pd.evaluate("Array.from(document.querySelectorAll('#pchips a')).map(a => a.innerText)"))
            pd.click('#pchips a[href="#/inadimplentes-asaas"]')
            ok(F.esperar(pd, "!!document.querySelector('.inad-tiles')", 30000), 'painel abriu', FIN.texto(pd)[:400])
            t = pd.inner_text('.inad-tiles')
            ok(brl(TOTAL) in t, f'total vencido {brl(TOTAL)}', t)
            ok('15 cobranças em atraso' in t, '15 cobranças', t)
            ok('\n8\n' in t or t.count('8') >= 1 and 'Clientes inadimplentes' in t, '8 clientes', t)
            ok('4 críticos' in t, '4 críticos (mais de 90 dias): Beta, Gama, Delta, Sicrano', t)
            ok('maior atraso: 500 dias' in t, 'maior atraso 500 dias', t)
            ok(pd.evaluate("document.querySelectorAll('.inad-tile .it-ico svg').length") == 4, '4 cartões com ícone')
            fx = pd.evaluate("Array.from(document.querySelectorAll('.al-row')).map(r => r.innerText.replace(/\\s+/g, ' '))")
            ok(len(fx) == 6, '6 faixas de atraso', fx)
            ok('3 cobranças' in fx[0] and '3 clientes' in fx[0], 'até 30 dias: 3 cobranças de 3 clientes (Alfa, Fulano, Épsilon)', fx[0])
            ok('2 cobranças' in fx[5] and brl(3200.5 + 7000).replace('\xa0', ' ') in fx[5], 'mais de 1 ano: Beta + Sicrano', fx[5])
            ok(pd.evaluate("document.querySelectorAll('.aging-bar span').length") == 6, 'barra de faixas com 6 partes')
            rk = pd.evaluate("Array.from(document.querySelectorAll('.rk')).map(r => r.innerText.replace(/\\s+/g, ' '))")
            ok(len(rk) == 8 and 'Gama' in rk[0] and brl(11200).replace('\xa0', ' ') in rk[0], 'ranking: Gama em 1º com R$ 11.200,00', rk[:2])
            ok('Crítico' in rk[0], 'gravidade com rótulo no ranking', rk[0])
            ok(pd.evaluate("!!document.querySelector('#g-mes svg path.mark')"), 'gráfico por mês desenhado')
            ok(pd.evaluate("document.querySelectorAll('#g-forma .legend .li').length") == 4, 'rosca com 4 formas de pagamento',
               pd.inner_text('#g-forma')[:300])

            print('\n[cartões por cliente]')
            ok(pd.evaluate("document.querySelectorAll('.inad-cards .ic').length") == 8, '8 cartões')
            c1 = pd.evaluate("""(() => { const c = Array.from(document.querySelectorAll('.ic')).find(x => x.innerText.includes('Alfa'));
                return { t: c.innerText, wa: c.querySelector('a[href^="https://wa.me/"]')?.getAttribute('href'), mail: c.querySelector('a[href^="mailto:"]')?.getAttribute('href'),
                         tel: c.querySelector('a[href^="tel:"]')?.getAttribute('href'), cls: c.className }; })()""")
            ok(c1['wa'] == 'https://wa.me/5534999990001', 'WhatsApp com 55 + DDD', c1)
            ok(c1['mail'] == 'mailto:alfa@exemplo.test' and c1['tel'] == 'tel:+5534999990001', 'e-mail e telefone', c1)
            ok('11.222.333/0001-81' in c1['t'] and '(34) 99999-0001' in c1['t'], 'CNPJ e telefone formatados', c1['t'])
            ok('aten' in c1['cls'] and 'Atenção' in c1['t'], 'Alfa (75 dias) = Atenção', c1)
            sem = pd.evaluate("(() => { const c = Array.from(document.querySelectorAll('.ic')).find(x => x.innerText.includes('Sicrano')); return c.querySelectorAll('a').length; })()")
            ok(sem == 0, 'cliente sem contato não mostra botões de contato', sem)
            ordem = pd.evaluate("Array.from(document.querySelectorAll('.ic .ic-nome')).map(x => x.innerText)")
            ok(ordem[0] == 'Condomínio Fictício Gama', 'cartões do maior para o menor', ordem)
            gr = pd.evaluate("Array.from(document.querySelectorAll('.grav-resumo .gr')).map(g => g.innerText.replace(/\\s+/g, ' '))")
            ok(len(gr) == 3 and '4 clientes' in gr[0] and '2 clientes' in gr[1] and '2 clientes' in gr[2], 'resumo por gravidade: 4 críticos, 2 atenção, 2 recentes', gr)
            pd.evaluate("document.documentElement.setAttribute('data-theme', 'light')"); pd.wait_for_timeout(400)
            pd.screenshot(path=os.path.join(OUT, 'inad-claro.png'), full_page=True)

            print('\n[filtros]')
            pd.click('.al-row[data-faixa="fmais"]')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 2", 8000), 'faixa "mais de 1 ano" deixa 2 clientes', pd.evaluate("document.querySelectorAll('.ic').length"))
            ok('Mais de 1 ano' in pd.inner_text('#inad-filtro-ativo'), 'filtro ativo aparece')
            pd.click('[data-act="limpar"]')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 8", 8000), 'Limpar volta aos 8')
            pd.click('.seg [data-grav="crit"]')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 4", 8000), 'Crítico: 4 clientes')
            pd.click('.gr[data-grav="rec"]')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 2", 8000), 'Recente: 2 clientes (Fulano 12 d, Épsilon 20 d)')
            pd.click('.seg [data-grav=""]')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 8 && !document.querySelector('.gr.on')", 8000), 'Todos desmarca o resumo')
            pd.fill('#iq', '12345678909')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 1 && document.querySelector('.ic-nome').innerText.includes('Fulano')", 8000), 'busca por CPF')
            pd.fill('#iq', '')
            pd.click('.rk[data-cli="cus_4"]')
            ok(F.esperar(pd, "document.querySelectorAll('#tb tbody tr').length === 4", 8000), 'clicar no ranking abre as 4 cobranças da Gama', FIN.texto(pd)[-400:])
            links = pd.evaluate("Array.from(document.querySelectorAll('#tb a[href^=\"https://www.asaas.com/\"]')).length")
            ok(links == 4, 'link da fatura em cada cobrança', links)
            pd.click('[data-act="limpar"]')
            ok(F.esperar(pd, "document.querySelectorAll('#tb tbody tr').length === 15", 8000), 'aba Cobranças: as 15')
            pd.click('[data-aba="cli"]')
            ok(F.esperar(pd, "document.querySelectorAll('.inad-cards .ic').length === 8", 8000), 'volta aos cartões')

            print('\n[atualizar e exportar]')
            n0 = len([u for u in pedidos if '/financeiro/inadimplentes' in u])
            pd.click('[data-act="atualizar"]')
            ok(F.esperar(pd, "document.getElementById('toast-root').innerText.includes('Atualizado')", 15000), 'Atualizar busca de novo')
            ok(len([u for u in pedidos if '/financeiro/inadimplentes' in u]) == n0 + 1, 'um pedido a mais ao Worker')
            with pd.expect_download(timeout=15000) as dl:
                pd.click('[data-act="exp-csv"]')
            csv = open(dl.value.path(), encoding='utf-8-sig').read()
            ok(csv.count('\n') >= 15 and 'Fictício' in csv and 'Dias de atraso' in csv, 'CSV exportado com as cobranças', csv[:300])

            print('\n[tema escuro]')
            pd.evaluate("document.documentElement.setAttribute('data-theme', 'dark'); document.body.classList.add('dark')")
            pd.wait_for_timeout(400)
            pd.screenshot(path=os.path.join(OUT, 'inad-escuro.png'), full_page=True)
            pd.set_viewport_size({'width': 390, 'height': 900}); pd.wait_for_timeout(500)
            larg = pd.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
            ok(larg, 'celular: sem rolagem lateral', pd.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
            pd.screenshot(path=os.path.join(OUT, 'inad-celular.png'), full_page=True)
            cd.close()

            print('\n[Worker antigo: cai na rota do admin e avisa]')
            c2 = F.novo_contexto(b); ligar(c2, 'antigo')
            p2 = FIN.abrir(c2, DONO_EMAIL); F.esperar(p2, "!!document.getElementById('ptabs')", 30000)
            ok(painel(p2), 'painel abriu', FIN.texto(p2)[:300])
            ok('cole o Worker novo' in FIN.texto(p2), 'aviso para colar o Worker novo', FIN.texto(p2)[:400])
            ok(brl(TOTAL) in p2.inner_text('.inad-tiles'), 'só as vencidas (a cobrança a vencer ficou de fora)', p2.inner_text('.inad-tiles'))
            ok(p2.evaluate("document.querySelectorAll('.ic a[href^=\"https://wa.me\"]').length") == 0, 'sem contatos nesse modo')
            c2.close()

            print('\n[nenhum inadimplente]')
            c3 = F.novo_contexto(b); ligar(c3, 'vazio')
            p3 = FIN.abrir(c3, DONO_EMAIL); F.esperar(p3, "!!document.getElementById('ptabs')", 30000)
            ok(painel(p3) and 'Nenhum inadimplente no Asaas' in FIN.texto(p3), 'mensagem de tudo em dia', FIN.texto(p3)[:300])
            c3.close()

            print('\n[quem vê]')
            ca = F.novo_contexto(b); ligar(ca)
            pa = FIN.abrir(ca, 'ana@exemplo.test'); F.esperar(pa, "!!document.getElementById('ptabs')", 30000)
            ok(painel(pa) and brl(TOTAL) in pa.inner_text('.inad-tiles'), 'Ana (gestora) vê o painel', FIN.texto(pa)[:300])
            ca.close()
            cb = F.novo_contexto(b); ligar(cb)
            n0 = len(pedidos)
            pb = FIN.abrir(cb, 'beto@exemplo.test'); F.esperar(pb, "!!document.getElementById('ptabs')", 30000)
            ok(painel(pb) and 'só para sócios e gestores' in FIN.texto(pb), 'Beto (auditor) não vê', FIN.texto(pb)[:300])
            ok(not [u for u in pedidos[n0:] if '/inadimplentes' in u or '/cobrancas' in u], 'auditor não chega a chamar o Worker')
            vis = pb.evaluate("Array.from(document.querySelectorAll('#pchips a')).some(a => a.getAttribute('href') === '#/inadimplentes-asaas')")
            print('   (sub-aba visível para o auditor: ' + str(vis) + ')')
            cb.close()

            erros = [x for x in F.console if '| ERRO |' in x]
            ok(not erros, 'sem erros de script', erros[:3])
            prod = [u for u in F.pedidos_producao if not u.startswith(WORKER)]
            ok(not prod, 'nada foi para produção (Asaas simulado no navegador)', prod[:3])
            b.close()
    finally:
        srv.shutdown()
    print(f"\nInadimplentes: {'tudo certo' if not falhas else str(len(falhas)) + ' falha(s): ' + '; '.join(falhas)}")
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
