# -*- coding: utf-8 -*-
"""Financeiro dentro do Portal (tools/financeiro), no emulador. Pessoas, clientes e valores fictícios.

Cobre: quem entra (dono sempre; liberados por perfil; equipe sem liberação e cliente ficam de fora), primeiro acesso
(começar do zero), sub-abas no topo, busca de cobranças pela ponte do Asaas (simulada) passando pela conferência da
importação (mais de 300 gravações, divididas em transações), sem duplicar ao buscar de novo, tempo real entre duas
pessoas, gestor grava, auditor só lê (o servidor recusa), cadeia da auditoria íntegra com duas pessoas gravando,
anexo em partes, liberação de acesso pela tela do dono, backup → apagar → restaurar.

Portas próprias (para não esbarrar em outro teste rodando): Firestore 8181, Auth 9191, site 8792.
Uso (de dentro de tests/):
  firebase --config <fb-financeiro.json> emulators:exec --only auth,firestore --project demo-portal-func "python funcional/financeiro.py"
"""
import io, json, os, socketserver, sys, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

F.FS = 'http://127.0.0.1:8181'
F.AUTH = 'http://127.0.0.1:9191'
F.BASE = 'http://127.0.0.1:8792'
F.DOCS = f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents'

falhas = []
URL = F.BASE + '/tools/financeiro/index.html'
WORKER = 'https://portal-fb-asaas.jowjow07.workers.dev'
DONO_EMAIL = 'jonathan@fonsecaebraga.com.br'


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:2600] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


class Site(F.Site):
    def do_GET(self):
        if self.path.split('?')[0] == '/__emuladores.js':
            js = io.open(os.path.join(F.AQUI, 'emuladores.js'), encoding='utf-8').read()
            js = js.replace('127.0.0.1:9099', '127.0.0.1:9191').replace("useEmulator('127.0.0.1', 8080)", "useEmulator('127.0.0.1', 8181)")
            return self._enviar(js.encode('utf-8'), 'application/javascript')
        return super().do_GET()


def subir():
    socketserver.ThreadingTCPServer.allow_reuse_address = True
    srv = socketserver.ThreadingTCPServer(('127.0.0.1', 8792), Site)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# ---------- ponte do Asaas simulada ----------
def cobrancas_ficticias(n):
    linhas = []
    for i in range(n):
        dia = 1 + i % 27
        pago = i % 3 != 0
        linhas.append({
            'Identificador': str(800000000 + i), 'Identificador externo': '', 'Nome': f'Cliente Fictício {i % 40:02d}',
            'CPF ou CNPJ': '', 'Descrição': f'Honorários fictícios {i}', 'Valor': 100 + i, 'Valor original': None,
            'Valor Líquido': (100 + i - 1.99) if pago else None, 'Forma de pagamento': 'Pix' if i % 2 else 'Boleto Bancário',
            'Tipo de cobrança': 'Avulsa', 'Situação': 'Recebida' if pago else 'Aguardando pagamento',
            'Vencimento': f'{dia:02d}/11/2026', 'Vencimento original': f'{dia:02d}/11/2026',
            'Data de Pagamento': f'{dia:02d}/11/2026' if pago else '', 'Data de confirmação': f'{dia:02d}/11/2026' if pago else '',
            'Data de crédito': f'{dia:02d}/11/2026' if pago else '', 'Data estimada de crédito': '', 'Data de criação': '01/10/2026',
            'Número da fatura': str(800000000 + i), 'Número da parcela': '', 'Identificador do parcelamento': '', 'Número do Boleto': ''})
    return linhas


pedidos_worker = []


def ligar_worker(ctx, linhas):
    def tratar(route, req):
        pedidos_worker.append((req.url, req.headers.get('authorization', '')[:12]))
        cab = {'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json'}
        if '/financeiro/status' in req.url:
            return route.fulfill(status=200, headers=cab, body=json.dumps({'ambiente': 'teste', 'saldo': 10}))
        if '/financeiro/cobrancas' in req.url:
            return route.fulfill(status=200, headers=cab, body=json.dumps({'ambiente': 'teste', 'inicio': '2026-11-01', 'fim': '2026-11-30', 'linhas': linhas, 'clientes': 40, 'truncado': False}))
        return route.fulfill(status=404, headers=cab, body='{}')
    ctx.route(WORKER + '/**', tratar)


def abrir(ctx, email):
    pg = F.entrar(ctx, email); pg.close()
    pg = ctx.new_page(); pg.on('dialog', F.aceitar)
    pg.goto(URL)
    return pg


def ev(pg, js):
    """Roda código no contexto da página com os módulos do próprio Financeiro (mesma instância do app)."""
    return pg.evaluate("""async (js) => { const db = await import('/tools/financeiro/js/lib/db.js');
        const f = new Function('db', 'return (async () => {' + js + '})()'); return f(db); }""", js)


def texto(pg):
    return pg.inner_text('#app')


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    pessoas = {'dono': (DONO_EMAIL, 'Dono Fictício', 'admin', []), 'ana': ('ana@exemplo.test', 'Ana Fictícia', 'membro', ['agenda']),
               'beto': ('beto@exemplo.test', 'Beto Fictício', 'membro', ['agenda']), 'caio': ('caio@exemplo.test', 'Caio Fictício', 'membro', ['agenda']),
               'cli': ('cli@exemplo.test', 'Cliente Fictício', 'cliente', ['condominio'])}
    U = {}
    for k, (email, nome, role, tabs) in pessoas.items():
        U[k] = F.criar_conta(email)
        F.gravar(f'users/{U[k]}', {'email': email, 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar(f'financeiroAcesso/{U["beto"]}', {'nome': 'Beto Fictício', 'email': 'beto@exemplo.test', 'perfil': 'auditor', 'ativo': True, 'empresas': ['*']})

    srv = subir()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)

            print('\n[quem entra]')
            for k, esperado in (('caio', 'ainda não foi liberado'), ('cli', 'só para a equipe')):
                c = F.novo_contexto(b); pg = abrir(c, pessoas[k][0])
                ok(F.esperar(pg, f"document.getElementById('app').innerText.includes('{esperado}')", 25000), f'{k} não entra no Financeiro', texto(pg)[:200])
                c.close()

            print('\n[primeiro acesso do dono]')
            cd = F.novo_contexto(b); ligar_worker(cd, cobrancas_ficticias(620))
            pd = abrir(cd, DONO_EMAIL)
            ok(F.esperar(pd, "document.getElementById('app').innerText.includes('Primeiro acesso ao Financeiro')", 30000), 'dono vê o primeiro acesso', texto(pd)[:300])
            pd.click('#f button')
            ok(F.esperar(pd, "!!document.getElementById('ptabs') && document.querySelectorAll('#ptabs button').length === 10", 30000), 'abriu com as 10 abas no topo', texto(pd)[:300])
            ok(pd.evaluate("!document.querySelector('.sidebar')"), 'sem menu lateral')
            abas = pd.evaluate("Array.from(document.querySelectorAll('#ptabs button')).map(b => b.innerText.trim())")
            ok(abas[:3] == ['Visão geral', 'Gestão do negócio', 'Movimentações e caixa'], 'ordem das abas', abas)
            pd.click('#ptabs button[data-g="Movimentações e caixa"]')
            ok(F.esperar(pd, "location.hash === '#/lancamentos' && document.querySelector('#pchips a.active').innerText === 'Lançamentos'", 15000), 'aba leva à primeira sub-aba', pd.evaluate('location.hash'))
            pd.click('#pchips a[href="#/a-receber"]')
            ok(F.esperar(pd, "document.getElementById('ptitle').innerText === 'Contas a receber'", 15000), 'sub-aba abre a tela')
            pd.click('#ptabs button[data-g="Visão geral"]'); pd.wait_for_timeout(500)
            pd.click('#ptabs button[data-g="Movimentações e caixa"]')
            ok(F.esperar(pd, "location.hash === '#/a-receber'", 10000), 'voltar à aba lembra a última sub-aba', pd.evaluate('location.hash'))
            ok(ev(pd, "return db.nomeBackend()") == 'portal', 'dados no banco do Portal (não no navegador)')

            print('\n[liberar a Ana como gestora, pela tela do dono]')
            pd.goto(URL + '#/usuarios')
            ok(F.esperar(pd, f"!!document.querySelector('select[data-uid=\"{U['ana']}\"]')", 25000), 'dono vê a equipe', texto(pd)[:300])
            ok(pd.evaluate(f"!document.querySelector('select[data-uid=\"{U['cli']}\"]')"), 'cliente do portal não aparece na lista')
            ok(pd.evaluate(f"document.querySelector('select[data-uid=\"{U['beto']}\"]').value") == 'auditor', 'liberação existente aparece')
            pd.select_option(f'select[data-uid="{U["ana"]}"]', 'gestor')
            F.esperar(pd, "document.getElementById('toast-root').innerText.includes('Gestor financeiro')", 15000)
            ok(F.ate(lambda: (F.ler(f'financeiroAcesso/{U["ana"]}') or {}).get('perfil') == 'gestor', 15), 'liberação gravada', F.listar('financeiroAcesso'))

            ca = F.novo_contexto(b); pa = abrir(ca, 'ana@exemplo.test')
            ok(F.esperar(pa, "!!document.getElementById('ptabs')", 30000), 'Ana (gestora) entra', texto(pa)[:300])
            ok(pa.evaluate("!document.getElementById('u-acessos')"), 'Ana não gerencia acessos')

            print('\n[Asaas: buscar cobranças e importar, com conferência]')
            r = ev(pd, """const { salvarConta } = await import('/tools/financeiro/js/domain/cadastros.js');
                const c = db.all('contas').find(x => x.tipo === 'asaas');
                await salvarConta({ ...c, dataSaldoInicial: '2026-10-01', saldoInicial: 0, justificativa: 'teste' }); return c.id;""")
            ok(bool(r), 'saldo inicial da conta Asaas antes do período')
            pd.goto(URL + '#/importar-asaas')
            ok(F.esperar(pd, "!!document.getElementById('api-buscar')", 20000), 'botão Buscar direto do Asaas', texto(pd)[:300])
            ok(F.esperar(pd, "document.getElementById('api-amb').innerText.includes('TESTE')", 10000), 'mostra o ambiente da chave')
            pd.fill('#api-ini', '2026-11-01'); pd.fill('#api-fim', '2026-11-30')
            pd.click('#api-buscar')
            ok(F.esperar(pd, "document.body.innerText.includes('Relatório de cobranças (Asaas)')", 30000), 'reconhecido como planilha de cobranças', texto(pd)[:400])
            for _ in range(12):
                if pd.evaluate("document.body.innerText.includes('Importação concluída')"): break
                F.esperar(pd, "!!document.querySelector('[data-nav=\"next\"]:not([disabled])') || document.body.innerText.includes('Importação concluída')", 120000)
                if pd.evaluate("document.body.innerText.includes('Importação concluída')"): break
                pd.evaluate("(() => { const c = document.getElementById('catp'); if (c && !c.value && c.options.length > 1) { c.selectedIndex = 1; c.dispatchEvent(new Event('change')); } })()")
                try: pd.click('[data-nav="next"]', timeout=20000)
                except Exception as e:
                    pd.screenshot(path=os.path.join(os.environ.get('SAIDA_TESTE', F.AQUI), 'fin-assistente.png'), full_page=True)
                    print('    tela:', texto(pd)[-1500:].replace(chr(10), ' | '))
                    raise
                pd.wait_for_timeout(400)
            ok(F.esperar(pd, "document.body.innerText.includes('Importação concluída')", 180000), 'importação concluída', pd.inner_text('#view')[:2500].replace(chr(10), ' | ')); pd.screenshot(path=os.path.join(os.environ.get('SAIDA_TESTE', F.AQUI), 'fin-fim.png'), full_page=True)
            n_tit = ev(pd, "return db.count('titulos')")
            ok(n_tit >= 620, '620 cobranças viraram contas a receber', n_tit)
            ok(any('/financeiro/cobrancas?inicio=2026-11-01&fim=2026-11-30' in u for u, _ in pedidos_worker), 'pediu o período certo à ponte')
            ok(all(a.startswith('Bearer ') for _, a in pedidos_worker), 'manda o login do Portal para a ponte')
            docs = F.listar('financeiro')
            ok(len(docs) >= 3 and len(docs) < 60, 'gravado em pacotes por mês (poucos documentos)', len(docs))

            print('\n[tempo real entre duas pessoas]')
            ok(F.esperar(pa, f"(async () => (await import('/tools/financeiro/js/lib/db.js')).count('titulos') === {n_tit})()", 30000), 'Ana vê as cobranças sem recarregar', ev(pa, "return db.count('titulos')"))

            print('\n[buscar de novo não duplica]')
            pd.goto(URL + '#/importar-asaas'); pd.reload()
            F.esperar(pd, "!!document.getElementById('api-buscar')", 20000)
            pd.fill('#api-ini', '2026-11-01'); pd.fill('#api-fim', '2026-11-30')
            pd.click('#api-buscar')
            F.esperar(pd, "document.body.innerText.includes('Relatório de cobranças (Asaas)')", 30000)
            for _ in range(10):
                F.esperar(pd, "!!document.querySelector('[data-nav=\"next\"]') && !document.querySelector('.skeleton')", 120000)
                if pd.evaluate("document.body.innerText.includes('Confirmar e gravar')"): break
                if not pd.evaluate("!!document.querySelector('[data-nav=\"next\"]:not([disabled])')"): break
                pd.evaluate("(() => { const c = document.getElementById('catp'); if (c && !c.value && c.options.length > 1) { c.selectedIndex = 1; c.dispatchEvent(new Event('change')); } })()")
                pd.click('[data-nav="next"]'); pd.wait_for_timeout(400)
            nada = pd.evaluate("!document.querySelector('[data-nav=\"next\"]:not([disabled])') || !document.body.innerText.includes('Confirmar e gravar')")
            ok(nada, 'segunda busca: nada a gravar', texto(pd)[-300:])
            ok(ev(pd, "return db.count('titulos')") == n_tit, 'nenhuma conta a receber a mais')

            print('\n[gravações e o servidor]')
            r = ev(pa, """const { salvarPessoa } = await import('/tools/financeiro/js/domain/cadastros.js');
                const p = await salvarPessoa({ nome: 'Fornecedor Fictício', papeis: ['fornecedor'] }); return p && p.id;""")
            ok(bool(r), 'gestora grava um cadastro', r)
            ok(F.esperar(pd, f"(async () => !!(await import('/tools/financeiro/js/lib/db.js')).get('pessoas', '{r}'))()", 20000), 'dono recebe o cadastro da gestora')
            cb = F.novo_contexto(b); pb = abrir(cb, 'beto@exemplo.test')
            ok(F.esperar(pb, "!!document.getElementById('ptabs')", 30000), 'Beto (auditor) entra e lê', texto(pb)[:200])
            ok(ev(pb, "return db.count('titulos')") == n_tit, 'auditor vê os mesmos dados')
            erro = ev(pb, """try { await db.commit([{ type: 'put', store: 'tags', value: { id: 'tag-x', nome: 'x', empresaId: db.getContext().empresaId } }], {}); return 'gravou'; }
                catch (e) { return String(e.code || e.message); }""")
            ok('permission' in erro.lower(), 'servidor recusa gravação do auditor (mesmo burlando a tela)', erro)
            anexo = ev(pa, """const bytes = new Uint8Array(2100000); for (let i = 0; i < bytes.length; i++) bytes[i] = i % 251;
                const t = db.all('titulos')[0];
                await db.commit([{ type: 'put', store: 'anexos', value: { id: 'anx-teste', empresaId: t.empresaId, entidade: 'titulos', entidadeId: t.id, nome: 'comprovante.bin', tipo: 'application/octet-stream', tamanho: bytes.length, blob: new Blob([bytes]), criadoEm: new Date().toISOString(), usuarioNome: 'Ana' } }], { acao: 'Anexo' });
                return t.id;""")
            volta = ev(pd, f"""const a = await db.lazyGet('anexos', 'anx-teste'); const u = new Uint8Array(await a.blob.arrayBuffer());
                const lista = await db.lazyByIndex('anexos', 'entidadeId', '{anexo}');
                return [u.length, u[2099999], lista.length];""")
            ok(volta == [2100000, 2099999 % 251, 1], 'anexo de 2 MB em partes volta inteiro para outra pessoa', volta)
            v = ev(pd, "return await db.auditVerify()")
            ok(v.get('ok') and v.get('total', 0) > 600, 'cadeia da auditoria íntegra com duas pessoas gravando', v)

            print('\n[backup, apagar e restaurar (dono)]')
            antes = ev(pd, "return { t: db.count('titulos'), m: db.count('movimentos'), p: db.count('pessoas') }")
            bk = ev(pd, "const d = await db.exportAll({ incluirArquivos: true }); window.__bk = d; return d.stores.anexos.length;")
            ok(bk == 1, 'backup inclui o anexo', bk)
            ev(pd, "await db.wipeAll(); return 1;")
            ok(F.ate(lambda: len(F.listar('financeiro')) == 0 and len(F.listar('financeiroAuditoria')) == 0, 20), 'apagou tudo no servidor')
            ev(pd, "await db.importAll(window.__bk); return 1;")
            depois = ev(pd, "return { t: db.count('titulos'), m: db.count('movimentos'), p: db.count('pessoas') }")
            ok(antes == depois, 'restaurou as mesmas quantidades', [antes, depois])
            pd.reload()
            ok(F.esperar(pd, "!!document.getElementById('ptabs')", 30000), 'reabre depois de restaurar')
            depois2 = ev(pd, "return { t: db.count('titulos'), m: db.count('movimentos'), p: db.count('pessoas') }")
            ok(antes == depois2, 'dados restaurados persistem no servidor', depois2)
            v = ev(pd, "return await db.auditVerify()")
            ok(v.get('ok'), 'auditoria restaurada íntegra', v)
            ok(F.esperar(pa, f"(async () => (await import('/tools/financeiro/js/lib/db.js')).count('titulos') === {antes['t']})()", 30000), 'Ana acompanha a restauração')

            print('\n[tirar o acesso]')
            pd.goto(URL + '#/usuarios'); pd.reload()
            F.esperar(pd, f"!!document.querySelector('select[data-uid=\"{U['beto']}\"]')", 25000)
            pd.select_option(f'select[data-uid="{U["beto"]}"]', '')
            ok(F.esperar(pd, "document.getElementById('toast-root').innerText.includes('sem acesso ao Financeiro')", 15000), 'tela confirma a remoção', pd.inner_text('#toast-root')[:200])
            ok(F.ate(lambda: F.ler(f'financeiroAcesso/{U["beto"]}') is None, 15), 'liberação removida', F.listar('financeiroAcesso'))
            pb.reload()
            ok(F.esperar(pb, "document.getElementById('app').innerText.includes('ainda não foi liberado')", 25000), 'Beto não entra mais', texto(pb)[:200])

            erros = [x for x in F.console if '| ERRO |' in x]
            ok(not erros, 'sem erros de script', erros[:3])
            prod = [u for u in F.pedidos_producao if not u.startswith(WORKER)]
            ok(not prod, 'nada foi para produção (a ponte do Asaas é simulada no navegador)', prod[:3])
            b.close()
    finally:
        srv.shutdown()
    print(f"\nFinanceiro: {'tudo certo' if not falhas else str(len(falhas)) + ' falha(s): ' + '; '.join(falhas)}")
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
