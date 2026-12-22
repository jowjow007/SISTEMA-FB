# -*- coding: utf-8 -*-
"""Condomínios › Convenção, Regimento, Atas e Editais (v408). Atas de eleição e editais de convocação vão para a NUVEM de
arquivos (Worker portal-fb-arquivos, R2 simulado pelo wrangler dev), na pasta do cliente da Agenda que é o condomínio
(ATAS DE ELEIÇÃO/ e EDITAIS DE CONVOCAÇÃO/), com ficha em "arquivos". Convenção e regimento continuam no Storage.
Dados FICTÍCIOS; portal e /novo/.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/condo_atas_editais.py"
"""
import io, os, sys, json, tempfile, subprocess, urllib.parse
os.environ['IFRAME_OK'] = '/tools/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
PORTA = os.environ.get('ARQ_PORTA', '8787'); WORKER = 'http://127.0.0.1:' + PORTA
TESTES = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
# as páginas de Condomínios apontam para o Worker local
_get = F.Site.do_GET
def do_GET(self):
    cam = urllib.parse.urlparse(self.path).path
    if cam in ('/tools/condominios/index.html', '/novo/tools/condominios/index.html'):
        html = io.open(os.path.join(F.RAIZ, cam.lstrip('/')), encoding='utf-8').read()
        assert "'https://portal-fb-arquivos.jowjow07.workers.dev'" in html
        html = html.replace("'https://portal-fb-arquivos.jowjow07.workers.dev'", "'" + WORKER + "'")
        html = F.SDK_RE.sub(r'\1<script src="/__emuladores.js"></script>', html, count=1)
        return self._enviar(html.encode('utf-8'), 'text/html; charset=utf-8')
    return _get(self)
F.Site.do_GET = do_GET
def subir_worker(pasta):
    cmd = ['npx.cmd' if os.name == 'nt' else 'npx', 'wrangler', 'dev', '--config', 'worker-arquivos/wrangler.toml', '--port', PORTA,
           '--local', '--persist-to', pasta, '--log-level', 'warn', '--var', 'FIRESTORE_EMULADOR:' + F.FS]
    proc = subprocess.Popen(cmd, cwd=TESTES, stdout=open(os.path.join(pasta, 'wrangler.log'), 'w'), stderr=subprocess.STDOUT)
    if not F.ate(lambda: requests.get(WORKER + '/saude', timeout=2).json().get('ok'), 90): raise SystemExit('Worker local não subiu')
    return proc

requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
F.regras_storage(io.open(os.path.join(F.RAIZ, 'storage.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
def semear():
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    for k, role in (('chefe', 'admin'), ('ana', 'membro')):
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': k.title() + ' Fictício', 'role': role, 'tabs': ['condominios'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': k.title() + ' Fictício'})
    F.gravar('tabs/condominios', {'label': 'Condomínios', 'url': 'tools/condominios/index.html', 'order': 5})
    REL = {'Residencial Beta': [{'periodo': 'Ago/2026', 'titulo': 'Antigo', 'desc': 'curto', 'pdf': 'p1'}, {'periodo': 'Dez/2026', 'titulo': 'Relatório de serviços advocatícios', 'desc': 'Gerado pelo portal: dezembro. ' + 'texto longo ' * 40, 'pdf': 'p2', 'html': True, 'auto': True, 'de': '2026-12-01', 'ate': '2026-12-21'}, {'periodo': 'Out/2026', 'titulo': 'Outubro', 'desc': '', 'pdf': 'p3'}],
           'Condomínio Alfa Verde': [{'periodo': 'Nov/2026', 'titulo': 'Novembro', 'desc': 'x', 'pdf': 'p4'}]}
    F.gravar('dadosPrivados/condominios', {'json': json.dumps({'condominios': [{'nome': 'Residencial Beta'}, {'nome': 'Condomínio Alfa Verde'}], 'relatorios': REL}, ensure_ascii=False)})
    F.gravar('condoUnidades/condominio-alfa-verde', {'condominio': 'Condomínio Alfa Verde', 'ficha': {'cnpj': '11.111.111/0001-11'}})
    for i, (nome, doc) in enumerate([('Cond. Verde Alfa Fictício', '11.111.111/0001-11'), ('Residencial Beta', ''), ('Residencial Beta Sul', ''), ('Beta Construtora', ''), ('Fulano de Tal', '')], 1):
        F.gravar(f'agTeste_clientes/c{i}', {'nome': nome, 'cpfCnpj': doc})
    F.gravar('arquivos/velha', {'chave': 'c/c1/geral/outros/20240401-000000-aaaaaa-x.pdf', 'nome': 'Ata 2024-04-01.pdf', 'tamanho': 10, 'tipo': 'application/pdf', 'clienteId': 'c1',
                                'clienteNome': 'x', 'casoId': '', 'casoTitulo': '', 'pasta': 'Atas de eleição', 'categoria': 'outros', 'obs': '', 'excluido': False, 'origem': 'drive'})
    F.gravar('arquivos/outra', {'chave': 'c/c1/geral/outros/y.pdf', 'nome': 'Contrato 2025-01-01.pdf', 'tamanho': 10, 'tipo': 'application/pdf', 'clienteId': 'c1',
                                'clienteNome': 'x', 'casoId': '', 'casoTitulo': '', 'pasta': 'CONTRATOS', 'categoria': 'outros', 'obs': '', 'excluido': False, 'origem': 'drive'})
D = tempfile.mkdtemp(); est = tempfile.mkdtemp(prefix='r2-teste-')
def arq(n, extra=b''):
    p = os.path.join(D, n); open(p, 'wb').write(F.PDF_FALSO + extra); return p
F.subir_site(); wk = subir_worker(est)
try:
  with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    for base in ('tools', 'novo/tools'):
        print('==', base, flush=True); semear()
        def abrir(q):
            ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{q}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
            a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(f'{F.BASE}/{base}/condominios/index.html'); pg.close()
            F.esperar(a, "dadosCondoStatus === 'ok' && !!currentProfile", 20000); a.evaluate("go('condominios')"); return ctx, a
        ctx, a = abrir('chefe')
        a.click('[data-docs-enviar]')
        a.set_input_files('#e-arqs', [arq('Alfa Verde - Ata de eleição 17.03.2026.pdf'), arq('Alfa Verde - Edital de convocação 2026-05-12.pdf', b'1'),
                                      arq('Alfa Verde - Edital de convocação 18.11.2026.pdf', b'2'), arq('Beta - Convenção.pdf'), arq('Beta - ata de eleicao.pdf', b'3')])
        F.esperar(a, "!/carregando/.test(document.getElementById('e-tab').innerText)", 10000)
        lin = "[...document.querySelectorAll('#e-tab tr')].slice(1).map(t=>[t.querySelector('[data-k=cond]').value,t.querySelector('[data-k=tipo]').value,t.querySelector('[data-k=data]').value,(t.querySelector('[data-k=cli]')||{value:'-'}).value])"
        tab = a.evaluate(lin); print('   ', tab)
        ok(tab == [['Condomínio Alfa Verde', 'atas', '2026-03-17', 'c1'], ['Condomínio Alfa Verde', 'editais', '2026-05-12', 'c1'], ['Condomínio Alfa Verde', 'editais', '2026-11-18', 'c1'],
                   ['Residencial Beta', 'convencao', '', '-'], ['Residencial Beta', 'atas', '', '']],
           'reconhece condomínio, tipo e data pelo nome; cliente da nuvem pelo CNPJ da ficha (Alfa); Beta ambíguo fica para escolher')
        ok('Enviar 4' in a.inner_text('#e-ok'), 'sem cliente escolhido, a ata do Beta não entra no envio')
        opts = a.evaluate("[...document.querySelectorAll('#e-tab tr')[5].querySelector('[data-k=cli]').options].map(o=>o.value)")
        ok(set(opts) == {'', 'c2', 'c3', 'c4'}, 'oferece só os clientes com nome parecido ' + str(opts))
        a.locator('#e-tab [data-k=cli]').nth(3).select_option('c2')
        a.locator('#e-tab [data-k=data]').nth(4).fill('2025-04-01'); a.locator('#e-tab [data-k=data]').nth(4).dispatch_event('change')
        a.click('#e-ok'); F.esperar(a, "/Pronto:/.test(document.getElementById('e-st').textContent)", 60000)
        ok('5 enviado' in a.inner_text('#e-st'), '5 enviados: ' + a.inner_text('#e-st'))
        fx = {k: v for k, v in F.listar('arquivos') if k not in ('velha', 'outra')}
        ok(len(fx) == 4 and sorted((v['clienteId'], v['pasta']) for v in fx.values()) == [('c1', 'ATAS DE ELEIÇÃO'), ('c1', 'EDITAIS DE CONVOCAÇÃO'), ('c1', 'EDITAIS DE CONVOCAÇÃO'), ('c2', 'ATAS DE ELEIÇÃO')],
           'fichas na aba Arquivos: pasta ATAS DE ELEIÇÃO / EDITAIS DE CONVOCAÇÃO do cliente certo')
        ok(all(v['chave'].startswith('c/' + v['clienteId'] + '/geral/outros/') and v['enviadoPor'] == U['chefe'] for v in fx.values()) and any(v['nome'] == 'Ata de eleição 17.03.2026 - Condomínio Alfa Verde.pdf' for v in fx.values()), 'chave na nuvem e nome com a data')
        ok(dict(F.listar('condoUnidades'))['residencial-beta'].get('clienteArquivos') == 'c2', 'cliente escolhido para o Beta fica guardado')
        ok('condominiosDocs/residencial-beta/convencao.pdf' in F.objetos_storage('condominiosDocs/') and not [o for o in F.objetos_storage('condominiosDocs/') if 'ata' in o], 'convenção continua no Storage; atas não vão para lá')
        a.click('[data-e-fechar]')
        a.evaluate("state.condoIdx=CONDOMINIOS.findIndex(c=>c.nome==='Condomínio Alfa Verde'); state.condoSubtab='regimento'; render()"); F.esperar(a, "!document.querySelector('.doc-cond.carregando')", 15000)
        t = a.inner_text('main')
        ok('17/03/2026' in t and '01/04/2024' in t and t.index('17/03/2026') < t.index('01/04/2024') and t.index('18/11/2026') < t.index('12/05/2026') and 'Contrato' not in t, 'lista atas e editais da nuvem (inclui a que já estava lá), mais recente primeiro; outras pastas não')
        ok('c1' in a.get_attribute('.docs-grupo a', 'href'), 'link "abrir na nuvem" para a pasta do cliente')
        a.click('[data-doc-ver="condominio-alfa-verde|editais|0"]'); F.esperar(a, "(document.querySelector('.doc-viewer iframe')||{src:''}).src.indexOf('/f?')>0", 10000)
        src = a.get_attribute('.doc-viewer iframe', 'src'); ok('18/11/2026' in a.inner_text('.doc-viewer-top') and requests.get(src.split('#')[0], headers={'Origin': F.BASE}).content == F.PDF_FALSO + b'2', 'Ver abre o edital certo, vindo da nuvem')
        a.click('[data-v-fechar]')
        with a.expect_download() as dl: a.click('[data-doc-baixar="condominio-alfa-verde|atas|0"]')
        ok(open(dl.value.path(), 'rb').read() == F.PDF_FALSO, 'Baixar entrega a ata da nuvem (' + dl.value.suggested_filename + ')')
        a.click('[data-doc-excluir="condominio-alfa-verde|editais|1"]'); F.esperar(a, "!/12\\/05\\/2026/.test(document.querySelector('main').innerText)", 15000)
        ok(any(v['excluido'] for k, v in F.listar('arquivos') if 'Edital de convocação 12.05.2026' in v['nome']), 'excluir manda para a lixeira da aba Arquivos')
        a.evaluate("state.condoIdx=CONDOMINIOS.findIndex(c=>c.nome==='Residencial Beta'); render()"); F.esperar(a, "!document.querySelector('.doc-cond.carregando')", 15000); t = a.inner_text('main')
        ok('01/04/2025' in t and 'Nenhum enviado' in t and 'c2' in a.get_attribute('.docs-grupo a', 'href'), 'Beta: ata no cliente escolhido; editais vazios')
        a.set_viewport_size({'width': 390, 'height': 800}); a.wait_for_timeout(200)
        ok(a.evaluate("document.documentElement.scrollWidth<=innerWidth"), 'celular sem rolagem lateral'); a.screenshot(path=os.path.join(D, base.replace('/', '-') + '-cel.png'), full_page=True)
        a.evaluate("go('relatorios-condominiais')"); a.wait_for_timeout(300)
        fx = a.evaluate("[...document.querySelectorAll('.rel-faixa')].map(f=>[f.querySelector('h2').innerText,[...f.querySelectorAll('.rel-card .badge')].map(x=>x.innerText),[...new Set([...f.querySelectorAll('.rel-card')].map(c=>Math.round(c.getBoundingClientRect().height)))].length])")
        print('   ', fx)
        ok(len(fx) == 2 and 'Alfa Verde' in fx[0][0] and 'Beta' in fx[1][0] and [x.lower() for x in fx[1][1]] == ['dez/2026', 'out/2026', 'ago/2026'],
           'Relatórios Condominiais: condomínios em ordem alfabética, mais recente primeiro')
        a.screenshot(path=os.path.join(D, base.replace('/', '-') + '-relatorios-cel.png'), full_page=True)
        a.set_viewport_size({'width': 1200, 'height': 800}); a.wait_for_timeout(300)
        alt = a.evaluate("[...document.querySelectorAll('.rel-faixa')[1].querySelectorAll('.rel-card')].map(c=>[Math.round(c.getBoundingClientRect().top),Math.round(c.getBoundingClientRect().height),Math.round(c.querySelector('.rel-botoes').getBoundingClientRect().bottom)])")
        ok(len(alt) == 3 and len({x[0] for x in alt}) == 1 and len({x[1] for x in alt}) == 1 and len({x[2] for x in alt}) == 1, 'no computador os 3 cartões do Beta ficam lado a lado, mesma altura, botões alinhados ' + str(alt))
        a.screenshot(path=os.path.join(D, base.replace('/', '-') + '-relatorios-pc.png'), full_page=True); ctx.close()
        if base == 'tools':
            ctx, m = abrir('ana'); m.evaluate("state.condoIdx=CONDOMINIOS.findIndex(c=>c.nome==='Condomínio Alfa Verde'); state.condoSubtab='regimento'; render()"); F.esperar(m, "!document.querySelector('.doc-cond.carregando')", 15000)
            ok('aba Arquivos' in m.inner_text('main') and m.locator('[data-doc-excluir],[data-docs-enviar]').count() == 0, 'sem a aba Arquivos: avisa, sem enviar nem excluir')
            ctx.close()
    ok(not erros, 'sem erros de script ' + str(erros[:3])); b.close()
finally:
    subprocess.run(['taskkill', '/T', '/F', '/PID', str(wk.pid)], capture_output=True)
print('FOTOS', D); print('FALHAS', falhas) if falhas else print('TUDO OK'); sys.exit(bool(falhas))
