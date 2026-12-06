# -*- coding: utf-8 -*-
"""Arquivos dos clientes (tools/arquivos + Worker portal-fb-arquivos) no emulador, com o R2 simulado pelo wrangler dev.
Pessoas, clientes, processos e arquivos fictícios. Nada sai para produção (o navegador bloqueia os domínios reais).

Cobre: envio pela tela (pequenos e um de 100 MB em partes), ficha no Firestore, abrir (link assinado, inline/anexo,
Range), link adulterado/expirado, mover, lixeira (membro) e restaurar/apagar de vez (admin), quem não tem a aba,
conta de cliente, regras do Firestore (ficha em nome de outro, restaurar sem ser admin), chave inválida, sobrescrever,
Recentes, celular sem rolagem lateral.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/arquivos.py"
"""
import hashlib, io, os, shutil, subprocess, sys, tempfile, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

WORKER = 'http://127.0.0.1:8787'
TESTES = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FOTOS = os.environ.get('FOTOS')
falhas = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


# ---------------------------------------------------------------- site: a aba aponta para o Worker local
_get_original = F.Site.do_GET


def do_GET(self):
    caminho = urllib.parse.urlparse(self.path).path
    if caminho in ('/tools/arquivos/index.html', '/tools/arquivos/'):
        html = io.open(os.path.join(F.RAIZ, 'tools', 'arquivos', 'index.html'), encoding='utf-8').read()
        html = html.replace("'https://portal-fb-arquivos.jowjow07.workers.dev'", "'" + WORKER + "'")
        html = F.SDK_RE.sub(r'\1<script src="/__emuladores.js"></script>', html, count=1)
        return self._enviar(html.encode('utf-8'), 'text/html; charset=utf-8')
    return _get_original(self)


F.Site.do_GET = do_GET


# ---------------------------------------------------------------- Worker local (R2 simulado)
def subir_worker(pasta_estado):
    cmd = ['npx.cmd' if os.name == 'nt' else 'npx', 'wrangler', 'dev', '--config', 'worker-arquivos/wrangler.toml', '--port', '8787',
           '--local', '--persist-to', pasta_estado, '--log-level', 'warn']
    log = open(os.path.join(pasta_estado, 'wrangler.log'), 'w')
    proc = subprocess.Popen(cmd, cwd=TESTES, stdout=log, stderr=subprocess.STDOUT)
    if not F.ate(lambda: requests.get(WORKER + '/saude', timeout=2).json().get('ok'), 90):
        raise SystemExit('Worker local não subiu; veja ' + log.name)
    return proc


def parar(proc):
    if os.name == 'nt':
        subprocess.run(['taskkill', '/T', '/F', '/PID', str(proc.pid)], capture_output=True)
    else:
        proc.kill()


def id_token(email):
    r = requests.post(f'{F.AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
                      json={'email': email, 'password': F.SENHA, 'returnSecureToken': True})
    r.raise_for_status()
    return r.json()['idToken']


def w(metodo, caminho, tok=None, **kw):
    h = kw.pop('headers', {})
    h.setdefault('Origin', F.BASE)
    if tok: h['Authorization'] = 'Bearer ' + tok
    return requests.request(metodo, WORKER + caminho, headers=h, timeout=120, **kw)


def fichas():
    return F.listar('arquivos')


def main():
    estado = tempfile.mkdtemp(prefix='r2-teste-')
    arquivos_tmp = tempfile.mkdtemp(prefix='arq-teste-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())

    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto', 'cliente')}
    pessoas = {'chefe': ('Chefe Fictício', 'admin', ['arquivos']), 'ana': ('Ana Fictícia', 'membro', ['arquivos', 'chat']),
               'beto': ('Beto Fictício', 'membro', ['chat']), 'cliente': ('Síndica Exemplo', 'cliente', ['condominios'])}
    for k, (nome, role, tabs) in pessoas.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('tabs/chat', {'label': 'Chat', 'url': 'tools/chat/', 'order': 1})
    F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_clientes/c2', {'nome': 'Empresa Exemplo Ltda', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Ação de cobrança',
                                  'contraria': 'Banco Fictício', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k2', {'tipo': 'caso', 'seq': 6, 'titulo': 'Notificação extrajudicial', 'clientes': ['c1']})

    # arquivos de teste
    pdf = os.path.join(arquivos_tmp, 'Procuração assinada.pdf'); open(pdf, 'wb').write(F.PDF_FALSO)
    jpg = os.path.join(arquivos_tmp, 'print conversa.jpg'); open(jpg, 'wb').write(F.JPG_FALSO)
    html_arq = os.path.join(arquivos_tmp, 'pagina.html'); open(html_arq, 'w').write('<script>alert(1)</script>')
    grande = os.path.join(arquivos_tmp, 'video audiencia.mp4')
    with open(grande, 'wb') as g:
        bloco = os.urandom(1024 * 1024)
        for i in range(100): g.write(bloco[:-4] + i.to_bytes(4, 'big'))
    sha_grande = hashlib.sha256(open(grande, 'rb').read()).hexdigest()

    srv = F.subir_site()
    proc = subir_worker(estado)
    try:
        tok_ana, tok_chefe, tok_beto, tok_cli = (id_token(f'{k}@exemplo.test') for k in ('ana', 'chefe', 'beto', 'cliente'))
        print('\n[Worker direto]')
        r = w('POST', '/link', tok_beto, json={'k': 'c/c1/geral/outros/20261206-100000-abcdef-x.pdf'})
        ok(r.status_code == 403, 'membro sem a aba é barrado no Worker', r.text)
        r = w('POST', '/link', tok_cli, json={'k': 'c/c1/geral/outros/20261206-100000-abcdef-x.pdf'})
        ok(r.status_code == 403, 'conta de cliente é barrada no Worker', r.text)
        r = w('POST', '/link', None, json={'k': 'c/c1/geral/outros/20261206-100000-abcdef-x.pdf'})
        ok(r.status_code == 401, 'sem login é barrado', r.text)
        r = w('POST', '/link', 'abc.def.ghi', json={'k': 'c/c1/geral/outros/20261206-100000-abcdef-x.pdf'})
        ok(r.status_code == 401, 'token inválido é barrado', r.text)
        r = w('POST', '/enviar?k=' + urllib.parse.quote('c/c1/../../x'), tok_ana, data=b'abc')
        ok(r.status_code == 400, 'chave com ../ é recusada', r.text)
        r = w('POST', '/link', tok_ana, json={'k': 'c/c1/geral/outros/20261206-100000-abcdef-nada.pdf'}, headers={'Origin': 'https://site-estranho.example'})
        ok(r.status_code == 403, 'outra origem é recusada', r.text)

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'ana@exemplo.test').close()
            pg = ctx.new_page(); pg.on('dialog', F.aceitar)
            pg.goto(F.BASE + '/tools/arquivos/index.html')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'Ana (membro com a aba) entra na aba', pg.inner_text('#gate'))
            ok(not pg.inner_text('#aviso-arm').strip(), 'armazenamento local responde (sem aviso de configuração)', pg.inner_text('#aviso-arm'))
            pg.fill('#busca-cli', 'mar')
            ok(F.esperar(pg, "document.querySelector('[data-c=\"c1\"]') !== null", 15000), 'busca encontra a cliente')
            pg.click('[data-c="c1"]')
            ok(F.esperar(pg, "document.querySelectorAll('[data-p]').length === 4"), 'pastas: Todos, Geral e os 2 casos da cliente',
               pg.evaluate("[...document.querySelectorAll('[data-p]')].map(x=>x.textContent).join(' | ')"))
            chips = pg.evaluate("[...document.querySelectorAll('[data-p]')].map(x=>x.textContent).join(' | ')")
            ok('Prc-5' in chips and '5001234-56.2026.8.13.0702' in chips and 'Cas-6' in chips, 'casos com código e número CNJ', chips)

            # envio: 3 arquivos no processo (provas), com observação
            pg.click('[data-p="k1"]')
            pg.click('#b-enviar')
            pg.wait_for_selector('#e-caso')
            ok(pg.input_value('#e-caso') == 'k1' and pg.input_value('#e-cat') == 'provas', 'janela já vem no caso aberto, categoria Provas')
            pg.fill('#e-obs', 'Enviados pela cliente no WhatsApp em 05/12')
            pg.set_input_files('#e-arq', [pdf, jpg, grande])
            ok(pg.evaluate("document.querySelectorAll('#e-fila .f').length") == 3, '3 arquivos na fila')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-1-enviar.png'))
            t0 = time.time()
            pg.click('#e-ok')
            ok(F.ate(lambda: len(fichas()) == 3, 240), '3 fichas gravadas no Firestore', len(fichas()))
            print('     (envio levou %.1f s)' % (time.time() - t0))
            fs = {d['nome']: (i, d) for i, d in fichas()}
            d_pdf = fs.get('Procuração assinada.pdf', (None, {}))[1]
            ok(d_pdf.get('clienteId') == 'c1' and d_pdf.get('casoId') == 'k1' and d_pdf.get('categoria') == 'provas'
               and d_pdf.get('enviadoPor') == U['ana'] and d_pdf.get('enviadoPorNome') == 'Ana Fictícia'
               and d_pdf.get('obs', '').startswith('Enviados') and d_pdf.get('tamanho') == len(F.PDF_FALSO)
               and d_pdf.get('chave', '').startswith('c/c1/k1/provas/'), 'ficha do PDF completa', d_pdf)
            d_g = fs.get('video audiencia.mp4', (None, {}))[1]
            ok(d_g.get('tamanho') == 100 * 1024 * 1024, 'arquivo de 100 MB (em partes) com o tamanho certo', d_g.get('tamanho'))

            # conteúdo no R2 confere
            r = w('POST', '/link', tok_ana, json={'k': d_pdf['chave']}).json()
            c = requests.get(r['url'])
            ok(c.content == F.PDF_FALSO and c.headers.get('Content-Type') == 'application/pdf' and c.headers.get('Content-Disposition', '').startswith('inline'),
               'PDF guardado igual e abre na tela (inline)', c.headers)
            ok("filename*=UTF-8''Procura%C3%A7%C3%A3o%20assinada.pdf" in c.headers.get('Content-Disposition', ''), 'nome com acento no download', c.headers.get('Content-Disposition'))
            r = w('POST', '/link', tok_ana, json={'k': d_g['chave']}).json()
            c = requests.get(r['url'])
            ok(hashlib.sha256(c.content).hexdigest() == sha_grande, 'arquivo de 100 MB juntado sem erro (SHA-256 igual)')
            c = requests.get(r['url'], headers={'Range': 'bytes=0-9'})
            ok(c.status_code == 206 and len(c.content) == 10 and c.headers.get('Content-Range') == 'bytes 0-9/104857600', 'pedaço do vídeo (Range) para tocar na tela', (c.status_code, c.headers.get('Content-Range')))
            adulterado = r['url'][:-3] + ('aaa' if not r['url'].endswith('aaa') else 'bbb')
            ok(requests.get(adulterado).status_code == 403, 'link adulterado é recusado')
            outro = r['url'].replace('&d=0', '&d=1')
            ok(requests.get(outro).status_code == 403, 'trocar "abrir" por "baixar" invalida a assinatura')
            vencido = r['url'].replace('e=' + str(r['expira']), 'e=' + str(int(time.time()) - 5))
            ok(requests.get(vencido).status_code in (403, 410), 'link com prazo trocado/vencido não abre')
            r = w('POST', '/enviar?k=' + urllib.parse.quote(d_pdf['chave']), tok_ana, data=b'%PDF outro', headers={'Content-Type': 'application/pdf'})
            ok(r.status_code == 409, 'não sobrescreve arquivo existente', r.text)

            # tela: lista e abrir
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 3", 15000), 'os 3 arquivos aparecem na pasta do processo')
            txt = pg.inner_text('#principal')
            ok('PROVAS E DOCUMENTOS DO CASO (3)' in txt.upper() and 'Ana Fictícia' in txt and 'WhatsApp' in txt, 'agrupado por categoria, com quem enviou e observação')
            pg.click('.arq:has-text("Procuração assinada.pdf") [data-acao="abrir"]')
            ok(F.esperar(pg, "document.querySelector('.visor iframe') && document.querySelector('.visor iframe').src.indexOf('/f?k=') > 0", 10000), 'PDF abre no visor do portal')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-2-visor.png'))
            pg.keyboard.press('Escape')
            pg.click('.arq:has-text("video audiencia.mp4") [data-acao="abrir"]')
            ok(F.esperar(pg, "document.querySelector('.visor video') !== null", 10000), 'vídeo abre no visor')
            pg.keyboard.press('Escape')

            # HTML nunca abre na tela
            pg.click('[data-p="geral"]'); pg.click('#b-enviar'); pg.wait_for_selector('#e-caso')
            ok(pg.input_value('#e-caso') == '' and pg.input_value('#e-cat') == 'pessoais', 'em "Geral" a janela vem sem caso, categoria Documentos pessoais')
            pg.set_input_files('#e-arq', [html_arq]); pg.click('#e-ok')
            ok(F.ate(lambda: len(fichas()) == 4, 30), 'arquivo HTML enviado')
            d_html = [d for _, d in fichas() if d['nome'] == 'pagina.html'][0]
            r = w('POST', '/link', tok_ana, json={'k': d_html['chave']}).json()
            c = requests.get(r['url'])
            ok(c.headers.get('Content-Type') == 'application/octet-stream' and c.headers.get('Content-Disposition', '').startswith('attachment')
               and c.headers.get('X-Content-Type-Options') == 'nosniff', 'HTML vai como anexo (não roda no navegador)', c.headers)
            ok(d_html.get('casoId') == '' and d_html['chave'].startswith('c/c1/geral/pessoais/'), 'sem caso fica em c1/geral')

            # mover / editar
            pg.wait_for_timeout(800)
            pg.click('[data-p="todos"]')
            pg.click('.arq:has-text("print conversa.jpg") [data-acao="editar"]')
            pg.select_option('#m-caso', 'k2'); pg.select_option('#m-cat', 'decisoes'); pg.click('#m-ok')
            ok(F.ate(lambda: [d for _, d in fichas() if d['nome'] == 'print conversa.jpg'][0].get('casoId') == 'k2'), 'mover para outro caso/categoria grava na ficha')
            d_jpg = [d for _, d in fichas() if d['nome'] == 'print conversa.jpg'][0]
            ok(d_jpg.get('categoria') == 'decisoes' and 'Cas-6' in d_jpg.get('casoTitulo', '') and d_jpg.get('alteradoPor') == U['ana'], 'categoria, título do caso e quem alterou', d_jpg)

            # lixeira pelo membro
            pg.click('.arq:has-text("pagina.html") [data-acao="lixeira"]')
            ok(F.ate(lambda: [d for _, d in fichas() if d['nome'] == 'pagina.html'][0].get('excluido') is True), 'membro manda para a lixeira')
            ok(F.esperar(pg, "!document.querySelector('#principal').innerText.includes('pagina.html')", 8000), 'arquivo some da pasta do cliente')
            ok(pg.evaluate("document.querySelector('[data-v=\"lixeira\"]') === null"), 'membro não vê a Lixeira')
            id_html = [i for i, d in fichas() if d['nome'] == 'pagina.html'][0]
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).update({excluido:false, excluidoPor:null}).then(()=>'gravou', e=>e.code)""", id_html)
            ok(res == 'permission-denied', 'membro não consegue restaurar pela regra', res)
            res = pg.evaluate("""(u) => firebase.firestore().collection('arquivos').add({chave:'c/c1/geral/outros/x', nome:'x', tamanho:1, clienteId:'c1', enviadoPor:u,
                enviadoEm: firebase.firestore.FieldValue.serverTimestamp(), excluido:false}).then(()=>'gravou', e=>e.code)""", U['chefe'])
            ok(res == 'permission-denied', 'ficha em nome de outra pessoa é recusada', res)
            res = pg.evaluate("""(u) => firebase.firestore().collection('arquivos').add({chave:'c/c2/geral/outros/x', nome:'x', tamanho:1, clienteId:'c1', enviadoPor:u,
                enviadoEm: firebase.firestore.FieldValue.serverTimestamp(), excluido:false}).then(()=>'gravou', e=>e.code)""", U['ana'])
            ok(res == 'permission-denied', 'ficha com chave de outro cliente é recusada', res)
            id_pdf = [i for i, d in fichas() if d['nome'] == 'Procuração assinada.pdf'][0]
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).update({chave:'c/c2/geral/outros/y'}).then(()=>'gravou', e=>e.code)""", id_pdf)
            ok(res == 'permission-denied', 'não dá para trocar a chave de uma ficha', res)
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).delete().then(()=>'apagou', e=>e.code)""", id_pdf)
            ok(res == 'permission-denied', 'membro não apaga ficha', res)
            r = w('POST', '/apagar', tok_ana, json={'k': d_pdf['chave']})
            ok(r.status_code == 403, 'membro não apaga do armazenamento', r.text)

            # Recentes
            pg.click('[data-v="recentes"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 3", 10000), 'Recentes mostra os 3 arquivos (sem o da lixeira)')
            ok('Maria Fictícia da Silva' in pg.inner_text('#principal'), 'Recentes mostra de qual cliente é')

            # celular
            pg.set_viewport_size({'width': 390, 'height': 800})
            pg.click('[data-c="c1"]') if pg.query_selector('[data-c="c1"]') else (pg.fill('#busca-cli', 'maria'), pg.click('[data-c="c1"]'))
            pg.wait_for_timeout(800)
            ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'celular: sem rolagem lateral', pg.evaluate("document.documentElement.scrollWidth"))
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-3-celular.png'), full_page=True)
            pg.close()

            # Beto (sem a aba)
            cb = F.novo_contexto(b); F.entrar(cb, 'beto@exemplo.test').close()
            pb = cb.new_page(); pb.goto(F.BASE + '/tools/arquivos/index.html')
            ok(F.esperar(pb, "document.getElementById('gate').innerText.includes('não está liberada')", 15000), 'Beto (sem a aba) não entra', pb.inner_text('#gate'))
            res = pb.evaluate("firebase.firestore().collection('arquivos').get().then(s=>'leu '+s.size, e=>e.code)")
            ok(res == 'permission-denied', 'Beto não lê as fichas', res)
            res = pb.evaluate("firebase.firestore().collection('agTeste_casos').get().then(s=>'leu', e=>e.code)")
            ok(res == 'leu', '(controle) Beto lê os processos, como já é hoje', res)
            cb.close()

            # admin: lixeira, restaurar, apagar de vez
            ca = F.novo_contexto(b); F.entrar(ca, 'chefe@exemplo.test').close()
            pa = ca.new_page(); pa.on('dialog', F.aceitar)
            pa.goto(F.BASE + '/tools/arquivos/index.html')
            ok(F.esperar(pa, "document.querySelector('[data-v=\"lixeira\"]') !== null", 15000), 'admin vê a Lixeira')
            ok(F.esperar(pa, "getComputedStyle(document.getElementById('b-aba')).display !== 'none'", 10000), 'admin vê "Registrar aba no menu" (aba ainda não registrada)')
            pa.click('#b-aba')
            ok(F.ate(lambda: (F.ler('tabs/arquivos') or {}).get('url') == 'tools/arquivos/index.html'), 'registrar aba grava tabs/arquivos')
            pa.click('[data-v="lixeira"]')
            ok(F.esperar(pa, "document.querySelectorAll('.arq').length === 1", 10000), 'lixeira mostra o arquivo excluído')
            ok('Ana Fictícia' in pa.inner_text('#principal'), 'lixeira mostra quem excluiu')
            pa.click('.arq [data-acao="restaurar"]')
            ok(F.ate(lambda: [d for _, d in fichas() if d['nome'] == 'pagina.html'][0].get('excluido') is False), 'admin restaura')
            # manda de novo e apaga de vez
            F.gravar(f'arquivos/{id_html}', dict([(k, v) for k, v in F.ler(f'arquivos/{id_html}').items() if k not in ('enviadoEm', 'excluidoEm')], excluido=True))
            ok(F.esperar(pa, "document.querySelectorAll('.arq').length === 1", 10000), 'volta para a lixeira')
            pa.click('.arq [data-acao="apagar"]')
            ok(F.ate(lambda: F.ler(f'arquivos/{id_html}') is None), 'apagar de vez remove a ficha')
            r = w('POST', '/link', tok_chefe, json={'k': d_html['chave']})
            ok(r.status_code == 404, 'e o arquivo sai do armazenamento', r.text)
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'arq-4-lixeira.png'))
            ca.close()
            b.close()
    finally:
        parar(proc)
        srv.shutdown()
        shutil.rmtree(arquivos_tmp, ignore_errors=True)
        shutil.rmtree(estado, ignore_errors=True)

    erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and 'arquivos' in c)]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
