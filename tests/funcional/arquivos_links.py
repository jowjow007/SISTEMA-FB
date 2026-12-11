# -*- coding: utf-8 -*-
"""Arquivos dos clientes v369: links públicos (para o ChatGPT ler sem login), seleção de vários arquivos,
mover em lote (inclusive arrastando para a pasta e, só o admin, para outro cliente) e exclusão em lote.
Emulador + R2 simulado pelo wrangler dev; pessoas, clientes e arquivos fictícios. Nada sai para produção.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_links.py"
"""
import io, os, re, shutil, sys, tempfile, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
import arquivos as A  # noqa  (site apontando para o Worker local, subir/parar o wrangler, id_token, w)

FOTOS = os.environ.get('FOTOS')
falhas = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def ficha(i):
    return F.ler('arquivos/' + i) or {}


DOCX = b'PK\x03\x04' + b'documento ficticio' * 20


def semear(tok):
    """4 arquivos da Maria (c1) + 1 da Empresa (c2): conteúdo no R2 local e ficha no Firestore."""
    arqs = [
        ('a1', 'c1', 'k1', 'provas', 'Contrato de locação.pdf', 'application/pdf', F.PDF_FALSO),
        ('a2', 'c1', 'k1', 'provas', 'print conversa.jpg', 'image/jpeg', F.JPG_FALSO),
        ('a3', 'c1', 'geral', 'pessoais', 'RG e CPF.docx', '', DOCX),          # sem tipo (como veio do Drive)
        ('a4', 'c1', 'geral', 'outros', 'pagina.html', 'text/html', b'<script>alert(1)</script>'),
        ('a5', 'c2', 'geral', 'financeiro', 'Boleto.pdf', 'application/pdf', F.PDF_FALSO),
    ]
    for n, (i, cli, caso, cat, nome, tipo, dados) in enumerate(arqs):
        k = 'c/%s/%s/%s/20261210-10000%d-abcde%d-%s' % (cli, caso, cat, n, n, nome)
        r = A.w('POST', '/enviar?k=' + urllib.parse.quote(k), tok, data=dados,
                headers={'Content-Type': tipo or 'application/octet-stream', 'X-Nome': urllib.parse.quote(nome)})
        assert r.ok, r.text
        F.gravar('arquivos/' + i, {'chave': k, 'nome': nome, 'tamanho': len(dados), 'tipo': tipo, 'clienteId': cli,
                                   'clienteNome': {'c1': 'Maria Fictícia da Silva', 'c2': 'Empresa Exemplo Ltda'}[cli],
                                   'casoId': '' if caso == 'geral' else caso, 'casoTitulo': '', 'categoria': cat, 'obs': '',
                                   'enviadoPor': 'x', 'enviadoPorNome': 'Ana Fictícia', 'enviadoEm': {'__ts__': '2026-12-10T13:0%d:00Z' % n},
                                   'excluido': False, 'origem': 'portal'})
    return {a[0]: 'c/%s/%s/%s/20261210-10000%d-abcde%d-%s' % (a[1], a[2], a[3], n, n, a[4]) for n, a in enumerate(arqs)}


def main():
    estado = tempfile.mkdtemp(prefix='r2-links-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())

    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
    pessoas = {'chefe': ('Chefe Fictício', 'admin', ['arquivos']), 'ana': ('Ana Fictícia', 'membro', ['arquivos']),
               'beto': ('Beto Fictício', 'membro', ['chat'])}
    for k, (nome, role, tabs) in pessoas.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('tabs/arquivos', {'label': 'Arquivos dos clientes', 'url': 'tools/arquivos/index.html', 'order': 58})
    F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_clientes/c2', {'nome': 'Empresa Exemplo Ltda', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Ação de cobrança', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k2', {'tipo': 'caso', 'seq': 6, 'titulo': 'Notificação extrajudicial', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k3', {'tipo': 'caso', 'seq': 7, 'titulo': 'Cobrança da empresa', 'clientes': ['c2']})

    srv = F.subir_site()
    proc = A.subir_worker(estado)
    try:
        tok_ana, tok_chefe, tok_beto = (A.id_token(f'{k}@exemplo.test') for k in ('ana', 'chefe', 'beto'))
        K = semear(tok_ana)

        print('\n[Worker: links públicos direto]')
        item = lambda i, nome, grupo='': {'id': i, 'k': K[i], 'nome': nome, 'tam': 10, 'grupo': grupo}
        r = A.w('POST', '/publico/criar', tok_beto, json={'tipo': 'arquivo', 'itens': [item('a1', 'x.pdf')], 'dias': 7})
        ok(r.status_code == 403, 'membro sem a aba não cria link', r.text)
        r = A.w('POST', '/publico/criar', None, json={'tipo': 'arquivo', 'itens': [item('a1', 'x.pdf')], 'dias': 7})
        ok(r.status_code == 401, 'sem login não cria link', r.text)
        r = A.w('POST', '/publico/criar', tok_ana, json={'tipo': 'arquivo', 'itens': [item('a1', 'x.pdf')], 'dias': 0})
        ok(r.status_code == 403, 'membro não cria link sem prazo (só o admin)', r.text)
        r = A.w('POST', '/publico/criar', tok_ana, json={'tipo': 'arquivo', 'itens': [{'id': 'a1', 'k': 'c/c1/../x', 'nome': 'x'}], 'dias': 7})
        ok(r.status_code == 400, 'link com endereço de arquivo inválido é recusado', r.text)
        r = A.w('POST', '/publico/criar', tok_ana, json={'tipo': 'arquivo', 'itens': [{'id': 'a1', 'k': '_pub/qualquer', 'nome': 'x'}], 'dias': 7})
        ok(r.status_code == 400, 'link não aponta para a pasta interna dos links', r.text)
        r = A.w('POST', '/publico/criar', tok_ana, json={'tipo': 'selecao', 'titulo': 'Teste direto',
                'itens': [item('a1', 'Contrato de locação.pdf', 'Provas'), item('a3', 'RG e CPF.docx', 'Pessoais'), item('a4', 'pagina.html', 'Outros')], 'dias': 1})
        ok(r.ok, 'membro com a aba cria link de 1 dia', r.text)
        L = r.json()
        ok(re.match(r'^[A-Za-z0-9_-]{22}$', L.get('token', '')) and L['url'].endswith('/p/' + L['token']), 'código do link com 22 caracteres aleatórios', L.get('url'))
        ok(abs(L['expira'] - (time.time() + 86400)) < 120, 'validade de 1 dia', L.get('expira'))
        # a página pública, SEM login e de qualquer origem
        c = requests.get(L['url'])
        ok(c.status_code == 200 and 'text/html' in c.headers.get('Content-Type', '') and 'Contrato de locação.pdf' in c.text and 'Teste direto' in c.text,
           'página do link abre sem login e lista os arquivos', (c.status_code, c.text[:200]))
        ok('noindex' in c.headers.get('X-Robots-Tag', '') and "default-src 'none'" in c.headers.get('Content-Security-Policy', ''),
           'página não é indexada por buscadores e não roda script', c.headers)
        t = requests.get(L['url'] + '?formato=texto')
        ok(t.ok and t.headers.get('Content-Type', '').startswith('text/plain') and (L['url'] + '/a1/') in t.text and '## Provas' in t.text,
           'versão em texto com o endereço de cada arquivo (bom para o ChatGPT)', t.text[:300])
        u1 = L['url'] + '/a1/' + urllib.parse.quote('Contrato de locação.pdf')
        c = requests.get(u1, headers={'Origin': 'https://chatgpt.com', 'User-Agent': 'Mozilla/5.0 (compatible; ChatGPT-User/1.0)'})
        ok(c.status_code == 200 and c.content == F.PDF_FALSO and c.headers.get('Content-Type') == 'application/pdf'
           and c.headers.get('Content-Disposition', '').startswith('inline') and 'noindex' in c.headers.get('X-Robots-Tag', ''),
           'PDF abre direto pelo link, vindo de fora (ChatGPT)', c.headers)
        c = requests.get(u1, headers={'Range': 'bytes=0-4'})
        ok(c.status_code == 206 and c.content == F.PDF_FALSO[:5], 'link público aceita pedaço (Range)', c.status_code)
        c = requests.head(u1)
        ok(c.status_code == 200 and not c.content, 'HEAD responde sem corpo', c.status_code)
        c = requests.get(L['url'] + '/a3/qualquer-nome')
        ok(c.ok and c.content == DOCX and 'wordprocessingml' in c.headers.get('Content-Type', '') and c.headers.get('Content-Disposition', '').startswith('attachment'),
           'Word sem tipo gravado sai com o tipo certo (pela extensão), como anexo', c.headers)
        c = requests.get(L['url'] + '/a4/pagina.html')
        ok(c.headers.get('Content-Type') == 'application/octet-stream' and c.headers.get('Content-Disposition', '').startswith('attachment'),
           'HTML pelo link público continua só baixando (não roda)', c.headers)
        ok(requests.get(L['url'] + '/a2/print.jpg').status_code == 404, 'arquivo que não está no link não abre por ele')
        ok(requests.get(L['url'][:-3] + 'zzz').status_code == 404, 'código errado não abre nada')
        ok(requests.get(A.WORKER + '/p/' + '../_pub/' + L['token']).status_code != 200, 'não lê o registro interno do link')
        r = A.w('POST', '/publico/listar', tok_chefe, json={})
        ok(r.ok and any(x['token'] == L['token'] for x in r.json()['links']), 'admin vê o link na lista', r.text[:200])
        r = A.w('POST', '/publico/revogar', tok_beto, json={'token': L['token']})
        ok(r.status_code == 403, 'quem não tem a aba não desliga link', r.text)
        # link do chefe: a Ana não desliga
        r = A.w('POST', '/publico/criar', tok_chefe, json={'tipo': 'arquivo', 'titulo': 'Boleto', 'itens': [item('a5', 'Boleto.pdf')], 'dias': 0})
        ok(r.ok and r.json()['expira'] == 0, 'admin cria link sem prazo', r.text)
        L2 = r.json()
        c = requests.get(L2['url'])
        ok(c.ok and c.content == F.PDF_FALSO, 'link de 1 arquivo: o endereço curto já é o arquivo', c.status_code)
        r = A.w('POST', '/publico/revogar', tok_ana, json={'token': L2['token']})
        ok(r.status_code == 403, 'membro não desliga link criado por outra pessoa', r.text)
        # tirar arquivo de todos os links (foi para a lixeira)
        r = A.w('POST', '/publico/sem', tok_ana, json={'ks': [K['a4']]})
        ok(r.ok and r.json().get('mudou') == 1, 'arquivo excluído sai dos links', r.text)
        ok(requests.get(L['url'] + '/a4/pagina.html').status_code == 404, 'e deixa de abrir pelo link')
        r = A.w('POST', '/publico/revogar', tok_ana, json={'token': L['token']})
        ok(r.ok, 'quem criou desliga o link', r.text)
        ok(requests.get(u1).status_code == 404 and requests.get(L['url']).status_code == 404, 'link desligado para de abrir na hora')
        # link vencido: grava um registro com validade no passado direto no R2 local (pelo próprio Worker não dá)
        r = A.w('POST', '/publico/revogar', tok_chefe, json={'token': L2['token']})
        ok(r.ok, 'admin desliga link de qualquer pessoa', r.text)

        print('\n[Tela]')
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=F.BASE)
            F.entrar(ctx, 'ana@exemplo.test').close()
            pg = ctx.new_page(); pg.on('dialog', F.aceitar)
            pg.goto(F.BASE + '/tools/arquivos/index.html')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'Ana entra na aba', pg.inner_text('#gate'))
            pg.fill('#busca-cli', 'maria'); pg.click('[data-c="c1"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 4", 15000), 'os 4 arquivos da Maria aparecem')
            ok(pg.evaluate("document.querySelectorAll('.arq input.sel').length") == 4, 'cada arquivo tem a caixinha de marcar')

            # link público de UM arquivo
            pg.click('.arq:has-text("Contrato de locação.pdf") [data-acao="link"]')
            pg.wait_for_selector('#lk-dias')
            ok(pg.input_value('#lk-dias') == '7' and pg.evaluate("[...document.querySelectorAll('#lk-dias option')].every(o => o.value !== '0')"),
               'validade padrão 7 dias; membro não tem "sem prazo"')
            ok('sem login' in pg.inner_text('.janela'), 'janela avisa que o link abre sem login')
            pg.click('#lk-ok')
            pg.wait_for_selector('#lp-url')
            url_arq = pg.input_value('#lp-url')
            ok(re.search(r'/p/[A-Za-z0-9_-]{22}/a1/Contrato%20de%20loca%C3%A7%C3%A3o\.pdf$', url_arq), 'link do arquivo termina no nome do arquivo', url_arq)
            ok(requests.get(url_arq).content == F.PDF_FALSO, 'o link copiado abre o PDF sem login')
            pg.click('#lp-gpt')
            txt = pg.evaluate("navigator.clipboard.readText()")
            ok(url_arq in txt and 'Leia' in txt, '"Copiar para o ChatGPT" leva o link pronto', txt[:200])
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'links-1-arquivo.png'))
            pg.click('#lp-fechar')
            ok(F.esperar(pg, "document.querySelector('.arq:has(.tag-link)') && document.querySelector('.arq:has(.tag-link)').innerText.includes('Contrato')", 8000),
               'o arquivo ganha a marca "link público"')
            pg.click('.arq:has-text("Contrato de locação.pdf") [data-acao="link"]')
            ok(F.esperar(pg, "document.querySelector('.janela h2') && document.querySelector('.janela h2').innerText.includes('já tem')", 5000),
               'segundo clique mostra o link que já existe (não duplica)')
            pg.click('#lp-fechar')

            # link público da PASTA do processo (atualiza sozinho)
            pg.click('[data-p="k1"]')
            pg.click('#b-link-pasta'); pg.wait_for_selector('#lk-ok')
            ok('Prc-5' in pg.input_value('#lk-tit') and 'Maria' in pg.input_value('#lk-tit'), 'título sugerido: cliente e processo', pg.input_value('#lk-tit'))
            pg.click('#lk-ok'); pg.wait_for_selector('#lp-url')
            url_pasta = pg.input_value('#lp-url')
            pg.click('#lp-fechar')
            pag = requests.get(url_pasta).text
            ok('Contrato de locação.pdf' in pag and 'print conversa.jpg' in pag and 'RG e CPF' not in pag, 'página da pasta lista só os 2 arquivos do processo')

            # marcar vários e mover em lote para o processo -> o link da pasta acompanha
            pg.click('[data-p="todos"]')
            pg.check('.arq:has-text("RG e CPF.docx") input.sel')
            ok(F.esperar(pg, "document.getElementById('barra-sel') && document.getElementById('barra-sel').innerText.includes('1 arquivo')", 5000), 'barra de marcados aparece')
            pg.click('[data-sel-acao="mover"]'); pg.wait_for_selector('#mv-caso')
            ok(pg.query_selector('#mv-cli') is None, 'membro não vê a troca de cliente')
            pg.select_option('#mv-caso', 'k1'); pg.select_option('#mv-cat', 'provas'); pg.click('#mv-ok')
            ok(F.ate(lambda: ficha('a3').get('casoId') == 'k1' and ficha('a3').get('categoria') == 'provas'), 'mover em lote grava pasta e categoria')
            ok(F.ate(lambda: 'RG e CPF.docx' in requests.get(url_pasta).text, 15), 'link da pasta passa a ter o arquivo que entrou (sozinho)')

            # arrastar para a pasta "Geral" tira do processo (e do link da pasta)
            pg.wait_for_timeout(500)
            pg.drag_and_drop('.arq:has-text("RG e CPF.docx")', '[data-p="geral"]')
            ok(F.ate(lambda: ficha('a3').get('casoId') == ''), 'arrastar o arquivo até a pasta Geral move')
            ok(ficha('a3').get('categoria') == 'provas', 'arrastar mantém a categoria')
            ok(F.ate(lambda: 'RG e CPF.docx' not in requests.get(url_pasta).text, 15), 'e ele sai do link da pasta do processo')

            # marcar todos -> arrastar vários de uma vez para Notificação (k2)
            pg.check('#sel-todos')
            ok(F.esperar(pg, "document.getElementById('barra-sel').innerText.includes('4 arquivo')", 5000), '"marcar todos" marca os 4')
            pg.uncheck('.arq:has-text("pagina.html") input.sel')
            pg.uncheck('.arq:has-text("RG e CPF.docx") input.sel')
            pg.drag_and_drop('.arq:has-text("print conversa.jpg")', '[data-p="k2"]')
            ok(F.ate(lambda: ficha('a1').get('casoId') == 'k2' and ficha('a2').get('casoId') == 'k2'), 'arrastar um marcado leva todos os marcados')
            ok(ficha('a3').get('casoId') == '' and ficha('a4').get('casoId') == '', 'os desmarcados ficam onde estavam')
            ok(F.ate(lambda: 'Contrato de locação.pdf' not in requests.get(url_pasta).text, 15), 'link da pasta do processo esvazia')
            ok(requests.get(url_arq).content == F.PDF_FALSO, 'link do arquivo continua valendo depois de mover')

            # link de vários marcados + exclusão em lote tira dos links
            pg.click('[data-p="todos"]')
            pg.wait_for_timeout(400)
            pg.check('.arq:has-text("pagina.html") input.sel'); pg.check('.arq:has-text("RG e CPF.docx") input.sel')
            pg.click('[data-sel-acao="link"]'); pg.wait_for_selector('#lk-ok'); pg.select_option('#lk-dias', '30'); pg.click('#lk-ok')
            pg.wait_for_selector('#lp-url')
            url_sel = pg.input_value('#lp-url')
            pg.click('#lp-gpt')
            txt = pg.evaluate("navigator.clipboard.readText()")
            ok(txt.count('/p/') >= 3 and '?formato=texto' in txt, 'texto para o ChatGPT traz a lista e o link de cada arquivo', txt[:300])
            pg.click('#lp-fechar')
            pg.check('.arq:has-text("pagina.html") input.sel') if not pg.is_checked('.arq:has-text("pagina.html") input.sel') else None
            pg.uncheck('.arq:has-text("RG e CPF.docx") input.sel')
            pg.click('[data-sel-acao="excluir"]')
            ok(F.ate(lambda: ficha('a4').get('excluido') is True), 'excluir em lote manda para a lixeira')
            ok(F.ate(lambda: 'pagina.html' not in requests.get(url_sel).text, 15), 'arquivo excluído sai do link dos marcados')

            # janela "Links públicos"
            pg.click('#b-links')
            ok(F.esperar(pg, "document.querySelectorAll('#ls-lista .lnk').length === 3", 10000), 'Links públicos lista os 3 links ativos',
               pg.evaluate("document.getElementById('ls-lista') && document.getElementById('ls-lista').innerText"))
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'links-2-lista.png'))
            pg.click('#ls-lista .lnk:has-text("Prc-5") [data-l="desligar"]')
            ok(F.esperar(pg, "document.querySelectorAll('#ls-lista .lnk').length === 2", 8000), 'desligar tira da lista')
            ok(requests.get(url_pasta).status_code == 404, 'e o link da pasta para de abrir')
            pg.click('#ls-fechar')

            # celular sem rolagem lateral com a barra de marcados
            pg.set_viewport_size({'width': 390, 'height': 800})
            pg.check('.arq:has-text("RG e CPF.docx") input.sel')
            pg.wait_for_timeout(300)
            ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'celular: sem rolagem lateral', pg.evaluate("document.documentElement.scrollWidth"))
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'links-3-celular.png'), full_page=True)
            pg.set_viewport_size({'width': 1280, 'height': 900})

            # regra: membro não troca o arquivo de cliente
            res = pg.evaluate("""() => firebase.firestore().collection('arquivos').doc('a3').update({clienteId:'c2', clienteNome:'Empresa Exemplo Ltda'}).then(()=>'gravou', e=>e.code)""")
            ok(res == 'permission-denied', 'membro não troca o arquivo de cliente (regra)', res)
            pg.close(); ctx.close()

            # admin: mover para OUTRO cliente
            ca = F.novo_contexto(b); F.entrar(ca, 'chefe@exemplo.test').close()
            pa = ca.new_page(); pa.on('dialog', F.aceitar)
            pa.goto(F.BASE + '/tools/arquivos/index.html')
            ok(F.esperar(pa, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'admin entra')
            pa.fill('#busca-cli', 'maria'); pa.click('[data-c="c1"]')
            ok(F.esperar(pa, "document.querySelectorAll('.arq').length === 3", 15000), 'Maria com 3 arquivos (1 na lixeira)')
            pa.check('.arq:has-text("RG e CPF.docx") input.sel')
            pa.click('[data-sel-acao="mover"]'); pa.wait_for_selector('#mv-cli-busca')
            pa.fill('#mv-cli-busca', 'empresa')
            ok(pa.input_value('#mv-cli') == 'c2', 'busca de cliente acha a Empresa e já escolhe')
            ok(pa.evaluate("[...document.querySelectorAll('#mv-caso option')].map(o=>o.value).join(',')") == ',k3', 'pastas do cliente de destino (Geral e o caso dele)',
               pa.evaluate("[...document.querySelectorAll('#mv-caso option')].map(o=>o.value).join(',')"))
            pa.select_option('#mv-caso', 'k3'); pa.click('#mv-ok')
            ok(F.ate(lambda: ficha('a3').get('clienteId') == 'c2' and ficha('a3').get('casoId') == 'k3' and ficha('a3').get('clienteNome') == 'Empresa Exemplo Ltda'),
               'admin move o arquivo para outro cliente', ficha('a3'))
            ok(F.esperar(pa, "document.querySelectorAll('.arq').length === 2", 8000), 'sai da lista da Maria')
            lk = A.w('POST', '/link', tok_chefe, json={'k': ficha('a3')['chave']}).json()
            ok(requests.get(lk['url']).content == DOCX, 'o arquivo continua abrindo no cliente novo (mesmo endereço no armazenamento)')
            pa.fill('#busca-cli', 'empresa'); pa.click('[data-c="c2"]')
            ok(F.esperar(pa, "document.querySelectorAll('.arq').length === 2", 10000), 'aparece na Empresa')
            # admin cria link sem prazo
            pa.click('.arq:has-text("Boleto.pdf") [data-acao="link"]'); pa.wait_for_selector('#lk-dias')
            ok(pa.evaluate("[...document.querySelectorAll('#lk-dias option')].some(o => o.value === '0')"), 'admin tem a opção "sem prazo"')
            pa.click('.janela .btn.sec')
            ca.close()
            b.close()
    finally:
        A.parar(proc)
        srv.shutdown()
        shutil.rmtree(estado, ignore_errors=True)

    erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and 'arquivos' in c)]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
