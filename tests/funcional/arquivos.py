# -*- coding: utf-8 -*-
"""Arquivos dos clientes (tools/arquivos + Worker portal-fb-arquivos) no emulador, com o R2 simulado pelo wrangler dev.
Pessoas, clientes, processos e arquivos fictícios. Nada sai para produção (o navegador bloqueia os domínios reais).

Cobre: envio pela tela (pequenos e um de 100 MB em partes), ficha no Firestore, abrir (link assinado, inline/anexo,
Range), link adulterado/expirado, mover, lixeira (membro) e restaurar/apagar de vez (admin), quem não tem a aba,
conta de cliente, regras do Firestore (ficha em nome de outro, restaurar sem ser admin), chave inválida, sobrescrever,
Recentes, celular sem rolagem lateral.
v370: tela em cartões (pastas do Drive pela observação, caminho clicável, menu do botão direito, arrastar arquivo e pasta,
Nova pasta, busca do topo por cliente/nº do processo, lateral com contagem) e a página Organizar arquivos (admin).

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/arquivos.py"
"""
import hashlib, io, os, shutil, subprocess, sys, tempfile, time, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

PORTA = os.environ.get('ARQ_PORTA', '8787')
WORKER = 'http://127.0.0.1:' + PORTA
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
    novo = caminho.startswith('/novo/')
    if caminho[5 if novo else 0:] in ('/tools/arquivos/index.html', '/tools/arquivos/', '/tools/arquivos/organizar.html'):
        html = io.open(os.path.join(F.RAIZ, *(['novo'] if novo else []), 'tools', 'arquivos', 'organizar.html' if caminho.endswith('organizar.html') else 'index.html'), encoding='utf-8').read()
        html = html.replace("'https://portal-fb-arquivos.jowjow07.workers.dev'", "'" + WORKER + "'")
        html = F.SDK_RE.sub(r'\1<script src="/__emuladores.js"></script>', html, count=1)
        return self._enviar(html.encode('utf-8'), 'text/html; charset=utf-8')
    return _get_original(self)


F.Site.do_GET = do_GET


# ---------------------------------------------------------------- Worker local (R2 simulado)
def subir_worker(pasta_estado):
    cmd = ['npx.cmd' if os.name == 'nt' else 'npx', 'wrangler', 'dev', '--config', 'worker-arquivos/wrangler.toml', '--port', PORTA,
           '--local', '--persist-to', pasta_estado, '--log-level', 'warn', '--var', 'FIRESTORE_EMULADOR:' + F.FS]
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

        # fichas trazidas do Drive (pasta só na observação, como a migração gravou)
        drive = [('d1', 'PROCESSO 5001234-56.2026.8.13.0702/DECISOES', 'sentenca.txt', 'decisoes'),
                 ('d2', 'PROVAS/WHATSAPP', 'conversa.txt', 'provas'),
                 ('d3', '', 'rg.txt', 'pessoais'),
                 ('d4', 'MARIA X BANCO FICTICIO', 'contrato.txt', 'outros')]
        for n, (i, pasta, nome, cat) in enumerate(drive):
            k = 'c/c1/geral/%s/20261201-10000%d-abcde%d-%s' % (cat, n, n, nome)
            r = w('POST', '/enviar?k=' + urllib.parse.quote(k), tok_ana, data=b'texto ficticio', headers={'Content-Type': 'text/plain'})
            assert r.ok, r.text
            F.gravar('arquivos/' + i, {'chave': k, 'nome': nome, 'tamanho': 14, 'tipo': 'text/plain', 'clienteId': 'c1', 'clienteNome': 'Maria Fictícia da Silva',
                                       'casoId': '', 'casoTitulo': '', 'categoria': cat, 'obs': 'Do Drive: MARIA FICTICIA/' + (pasta + '/' if pasta else '') + nome + ' · alterado em 01/12/2026',
                                       'enviadoPor': U['chefe'], 'enviadoPorNome': 'Chefe Fictício', 'enviadoEm': {'__ts__': '2026-12-01T13:0%d:00Z' % n},
                                       'excluido': False, 'origem': 'drive'})

        def menu(pg, alvo, texto):
            pg.click(alvo, button='right')
            pg.click('.menu-ctx button:has-text("%s")' % texto)

        def por_nome(nome):
            return [(i, d) for i, d in fichas() if d['nome'] == nome][0]

        def textos(pg, sel):
            return pg.evaluate("(s) => [...document.querySelectorAll(s)].map(x => x.innerText.replace(/\\s+/g, ' ')).join(' | ')", sel)

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'ana@exemplo.test').close()
            pg = ctx.new_page(); pg.on('dialog', F.aceitar)
            pg.set_viewport_size({'width': 1366, 'height': 900})
            pg.goto(F.BASE + '/novo/tools/arquivos/index.html')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'flex'", 20000), 'Ana (membro com a aba) entra na aba', pg.inner_text('#gate'))

            # busca do topo: cliente e nº do processo
            pg.fill('#busca-geral', '5001234')
            ok(F.esperar(pg, "document.querySelector('#sugest.aberta') && document.querySelector('#sugest').innerText.includes('Prc-5')", 15000),
               'busca do topo acha o processo pelo número', pg.inner_text('#sugest'))
            pg.fill('#busca-geral', 'fict mar')
            ok(F.esperar(pg, "document.querySelector('#sugest').innerText.includes('Maria Fictícia da Silva')", 5000), 'busca do topo acha a cliente por partes do nome')
            pg.keyboard.press('Enter')
            ok(F.esperar(pg, "document.querySelector('.caminho').innerText.includes('Maria Fictícia da Silva')", 8000), 'Enter abre a cliente')
            ok(F.esperar(pg, "document.querySelector('.lista-cli .cli.ativo') && document.querySelector('.lista-cli .cli.ativo').dataset.c === 'c1'"), 'cliente fica marcada na lateral')
            pg.fill('#filtro-cli', 'empresa')
            ok(F.esperar(pg, "document.querySelector('[data-c=\"c2\"]') && !document.querySelector('.lista-cli [data-c=\"c1\"]')"), 'filtro da lateral')
            pg.fill('#filtro-cli', '')

            # raiz da cliente: pastas do Drive (montadas da observação), arquivo solto e os processos
            ok(F.esperar(pg, "document.querySelectorAll('.grade-pastas .pasta:not([data-processo])').length === 3", 15000),
               'pastas do Drive aparecem como pastas', textos(pg, '.pasta'))
            ok(pg.evaluate("[...document.querySelectorAll('.arq')].map(x=>x.innerText).join() .includes('rg.txt')") and pg.evaluate("document.querySelectorAll('.arq').length") == 1,
               'arquivo que estava solto no Drive fica na raiz', textos(pg, '.arq'))
            ok(pg.query_selector('.pasta[data-processo]') is None and pg.query_selector('#b-todos-proc') is not None, 'processos sem arquivo ficam escondidos (botão para mostrar)')
            pg.click('#b-todos-proc')
            ok(F.esperar(pg, "document.querySelectorAll('.pasta[data-processo]').length === 2"), 'mostra os 2 processos da cliente')
            procs = textos(pg, '.pasta[data-processo]')
            ok('Prc-5' in procs and '5001234-56.2026.8.13.0702' in procs and 'Cas-6' in procs, 'processos com código e número CNJ', procs)
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-0-raiz.png'))

            # pasta dentro de pasta + caminho
            pg.click('.pasta[data-pasta="PROVAS"]')
            ok(F.esperar(pg, "document.querySelector('.pasta[data-pasta=\"PROVAS/WHATSAPP\"]') !== null"), 'subpasta do Drive')
            pg.click('.pasta[data-pasta="PROVAS/WHATSAPP"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 1 && document.querySelector('.caminho').innerText.includes('WHATSAPP')"), 'entra na subpasta; caminho completo em cima',
               pg.inner_text('.caminho'))
            # arrastar o arquivo até "PROVAS" no caminho
            pg.drag_and_drop('.arq:has-text("conversa.txt")', '.caminho button[data-ir-pasta="PROVAS"]')
            ok(F.ate(lambda: por_nome('conversa.txt')[1].get('pasta') == 'PROVAS'), 'arrastar até um ponto do caminho move o arquivo', por_nome('conversa.txt')[1])

            # envio: 3 arquivos no processo, pelo botão Novo
            pg.click('.caminho button[data-ir-caso=""][data-ir-pasta=""]')
            pg.click('.pasta[data-caso="k1"][data-processo]')
            ok(F.esperar(pg, "document.querySelector('.caminho').innerText.includes('Prc-5')"), 'entra no processo')
            pg.click('#b-novo'); pg.click('.menu-ctx button:has-text("Enviar arquivos")')
            pg.wait_for_selector('#e-obs')
            ok('Prc-5' in pg.inner_text('.destino'), 'janela de envio já mostra o destino (processo aberto)', pg.inner_text('.destino'))
            pg.fill('#e-obs', 'Enviados pela cliente no WhatsApp em 05/12')
            pg.set_input_files('#e-arq', [pdf, jpg, grande])
            ok(pg.evaluate("document.querySelectorAll('#e-fila .f').length") == 3, '3 arquivos na fila')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-1-enviar.png'))
            t0 = time.time()
            pg.click('#e-ok')
            ok(F.ate(lambda: len(fichas()) == 7, 240), '3 fichas gravadas no Firestore', len(fichas()))
            print('     (envio levou %.1f s)' % (time.time() - t0))
            fs = {d['nome']: (i, d) for i, d in fichas()}
            d_pdf = fs.get('Procuração assinada.pdf', (None, {}))[1]
            ok(d_pdf.get('clienteId') == 'c1' and d_pdf.get('casoId') == 'k1' and d_pdf.get('categoria') == 'representacao' and d_pdf.get('pasta') == ''
               and d_pdf.get('enviadoPor') == U['ana'] and d_pdf.get('enviadoPorNome') == 'Ana Fictícia'
               and d_pdf.get('obs', '').startswith('Enviados') and d_pdf.get('tamanho') == len(F.PDF_FALSO)
               and d_pdf.get('chave', '').startswith('c/c1/k1/representacao/'), 'ficha do PDF completa (tipo pelo nome: procuração)', d_pdf)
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

            # tela: cartões e abrir com um clique
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 3", 15000), 'os 3 arquivos aparecem no processo')
            pg.click('.arq:has-text("Procuração assinada.pdf")')
            ok(F.esperar(pg, "document.querySelector('#painel iframe') && document.querySelector('#painel iframe').src.indexOf('/f?k=') > 0", 10000), 'clique no cartão abre o PDF no visor')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-2-visor.png'))
            # v376: painel ao lado, setas, ficha do processo, filtros
            ok(F.esperar(pg, "document.getElementById('painel').classList.contains('aberto') && document.querySelector('#painel .pos').innerText === '2 de 3'"), 'abre no painel ao lado, com a posição na lista', pg.inner_text('#painel'))
            ok(pg.evaluate("document.querySelector('.arq.aberto') && document.querySelector('.arq.aberto').innerText.includes('Procuração')"), 'o cartão aberto fica destacado')
            pg.keyboard.press('ArrowRight')
            ok(F.esperar(pg, "document.querySelector('#painel .tit b').innerText.includes('video audiencia') && document.querySelector('#painel video') !== null"), 'seta → passa para o próximo (vídeo)', pg.inner_text('#painel .tit'))
            pg.click('#painel [data-p="ant"]'); pg.click('#painel [data-p="ant"]')
            ok(F.esperar(pg, "document.querySelector('#painel .tit b').innerText.includes('print conversa') && document.querySelector('#painel img') !== null && document.querySelector('#painel [data-p=ant]').disabled"), 'botão ‹ volta até o primeiro (imagem)')
            pg.click('#painel [data-p="cheio"]')
            ok(F.esperar(pg, "document.getElementById('painel').classList.contains('cheio')"), 'tela cheia')
            pg.keyboard.press('Escape')
            ok(F.esperar(pg, "!document.getElementById('painel').classList.contains('cheio') && document.getElementById('painel').classList.contains('aberto')"), 'Esc sai da tela cheia')
            pg.keyboard.press('Escape')
            ok(F.esperar(pg, "!document.getElementById('painel').classList.contains('aberto')"), 'Esc fecha o painel')
            ficha = pg.inner_text('.ficha-proc')
            ok('Banco Fictício' in ficha and '5001234-56.2026.8.13.0702' in ficha and 'Prc-5' in ficha, 'ficha do processo no topo (Prc, parte contrária, nº)', ficha)
            ok(pg.evaluate("document.querySelectorAll('.ultimos [data-abrir]').length") == 3, 'últimos arquivos do processo')
            pg.click('.filtros [data-tipo="pdf"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 1 && document.querySelector('.arq').innerText.includes('Procuração')"), 'filtro PDF mostra só o PDF')
            pg.click('.filtros [data-tipo="todos"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 3"), 'Todos volta a mostrar os 3')
            pg.select_option('#f-ordem', 'tamanho')
            ok(F.esperar(pg, "document.querySelector('.arq .rod b').innerText.includes('video audiencia')"), 'ordem por tamanho: o vídeo de 100 MB primeiro')
            pg.check('#f-ano')
            ok(F.esperar(pg, "document.querySelectorAll('h3.ano').length >= 1 && document.querySelector('h3.ano').innerText.includes(String(new Date().getFullYear()))"), 'separar por ano', textos(pg, 'h3.ano'))
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-2b-filtros.png'))
            pg.uncheck('#f-ano'); pg.select_option('#f-ordem', 'nome')
            menu(pg, '.arq:has-text("video audiencia.mp4")', 'Abrir')
            ok(F.esperar(pg, "document.querySelector('#painel video') !== null", 10000), 'menu do botão direito › Abrir (vídeo)')
            pg.keyboard.press('Escape')
            pg.click('.modo [data-modo="lista"]')
            ok(F.esperar(pg, "document.querySelector('.lista-arqs') && document.querySelector('.lista-arqs').innerText.includes('Ana Fictícia')"), 'modo lista mostra quem enviou')
            pg.click('.modo [data-modo="grade"]')

            # nova pasta na raiz e envio para ela (HTML nunca abre na tela)
            pg.click('.caminho button[data-ir-caso=""][data-ir-pasta=""]')
            pg.click('#b-novo'); pg.click('.menu-ctx button:has-text("Nova pasta")')
            pg.fill('#np-nome', 'Documentos novos'); pg.click('#np-ok')
            ok(F.esperar(pg, "document.querySelector('.caminho').innerText.includes('Documentos novos')"), 'nova pasta criada e aberta')
            pg.click('#b-novo'); pg.click('.menu-ctx button:has-text("Enviar arquivos")'); pg.wait_for_selector('#e-arq', state='attached')
            pg.set_input_files('#e-arq', [html_arq]); pg.click('#e-ok')
            ok(F.ate(lambda: len(fichas()) == 8, 30), 'arquivo HTML enviado')
            i_html, d_html = por_nome('pagina.html')
            id_html = i_html
            ok(d_html.get('casoId') == '' and d_html.get('pasta') == 'Documentos novos' and d_html['chave'].startswith('c/c1/geral/outros/'), 'vai para a pasta nova, sem processo', d_html)
            r = w('POST', '/link', tok_ana, json={'k': d_html['chave']}).json()
            c = requests.get(r['url'])
            ok(c.headers.get('Content-Type') == 'application/octet-stream' and c.headers.get('Content-Disposition', '').startswith('attachment')
               and c.headers.get('X-Content-Type-Options') == 'nosniff', 'HTML vai como anexo (não roda no navegador)', c.headers)

            # arrastar uma PASTA inteira para dentro de um processo (Cas-6)
            pg.click('.caminho button[data-ir-caso=""][data-ir-pasta=""]')
            ok(F.esperar(pg, "document.querySelector('.pasta[data-pasta=\"PROVAS\"]') !== null && document.querySelectorAll('.pasta[data-processo]').length === 2"), 'de volta na raiz')
            pg.drag_and_drop('.pasta[data-pasta="PROVAS"]', '.pasta[data-caso="k2"][data-processo]')
            ok(F.ate(lambda: por_nome('conversa.txt')[1].get('casoId') == 'k2' and por_nome('conversa.txt')[1].get('pasta') == 'PROVAS'),
               'arrastar a pasta para o processo leva os arquivos dela', por_nome('conversa.txt')[1])
            ok('Cas-6' in por_nome('conversa.txt')[1].get('casoTitulo', '') and por_nome('conversa.txt')[1].get('alteradoPor') == U['ana'], 'título do caso e quem alterou')

            # Mover para… pelo menu (processo + subpasta digitada)
            pg.click('.pasta[data-caso="k1"][data-processo]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 3"), 'no processo')
            menu(pg, '.arq:has-text("print conversa.jpg")', 'Mover para')
            pg.wait_for_selector('#mv-caso')
            ok(pg.query_selector('#mv-cli') is None, 'membro não vê a troca de cliente')
            pg.select_option('#mv-caso', 'k2'); pg.fill('#mv-pasta', 'PROVAS/Prints'); pg.click('#mv-ok')
            ok(F.ate(lambda: por_nome('print conversa.jpg')[1].get('casoId') == 'k2' and por_nome('print conversa.jpg')[1].get('pasta') == 'PROVAS/Prints'),
               'Mover para… grava processo e pasta', por_nome('print conversa.jpg')[1])

            # busca dentro da cliente
            pg.fill('#f-busca', 'convers')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 2"), 'busca na cliente acha em todas as pastas', textos(pg, '.arq'))
            pg.fill('#f-busca', '')

            # lixeira pelo membro
            pg.click('.caminho button[data-ir-caso=""][data-ir-pasta=""]')
            pg.click('.pasta[data-pasta="Documentos novos"]')
            menu(pg, '.arq:has-text("pagina.html")', 'Excluir')
            ok(F.ate(lambda: por_nome('pagina.html')[1].get('excluido') is True), 'membro manda para a lixeira')
            ok(F.esperar(pg, "!document.querySelector('#principal').innerText.includes('pagina.html')", 8000), 'arquivo some da pasta')
            ok(pg.evaluate("getComputedStyle(document.getElementById('item-lixeira')).display === 'none'"), 'membro não vê a Lixeira')
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).update({excluido:false, excluidoPor:null}).then(()=>'gravou', e=>e.code)""", id_html)
            ok(res == 'permission-denied', 'membro não consegue restaurar pela regra', res)
            res = pg.evaluate("""(u) => firebase.firestore().collection('arquivos').add({chave:'c/c1/geral/outros/x', nome:'x', tamanho:1, clienteId:'c1', enviadoPor:u,
                enviadoEm: firebase.firestore.FieldValue.serverTimestamp(), excluido:false}).then(()=>'gravou', e=>e.code)""", U['chefe'])
            ok(res == 'permission-denied', 'ficha em nome de outra pessoa é recusada', res)
            res = pg.evaluate("""(u) => firebase.firestore().collection('arquivos').add({chave:'c/c2/geral/outros/x', nome:'x', tamanho:1, clienteId:'c1', enviadoPor:u,
                enviadoEm: firebase.firestore.FieldValue.serverTimestamp(), excluido:false}).then(()=>'gravou', e=>e.code)""", U['ana'])
            ok(res == 'permission-denied', 'ficha com chave de outro cliente é recusada', res)
            id_pdf = fs['Procuração assinada.pdf'][0]
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).update({chave:'c/c2/geral/outros/y'}).then(()=>'gravou', e=>e.code)""", id_pdf)
            ok(res == 'permission-denied', 'não dá para trocar a chave de uma ficha', res)
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).update({pasta:'x'.repeat(500)}).then(()=>'gravou', e=>e.code)""", id_pdf)
            ok(res == 'permission-denied', 'pasta com nome gigante é recusada', res)
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).update({pasta:'Provas/Novas'}).then(()=>'gravou', e=>e.code)""", id_pdf)
            ok(res == 'gravou', '(controle) membro muda a pasta', res)
            res = pg.evaluate("""() => firebase.firestore().collection('arquivosIndice').doc('clientes').set({c:{}}).then(()=>'gravou', e=>e.code)""")
            ok(res == 'permission-denied', 'membro não grava a contagem por cliente', res)
            res = pg.evaluate("""(id) => firebase.firestore().collection('arquivos').doc(id).delete().then(()=>'apagou', e=>e.code)""", id_pdf)
            ok(res == 'permission-denied', 'membro não apaga ficha', res)
            r = w('POST', '/apagar', tok_ana, json={'k': d_pdf['chave']})
            ok(r.status_code == 403, 'membro não apaga do armazenamento', r.text)

            # Recentes
            pg.click('.lado .item[data-v="recentes"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 7", 10000), 'Recentes mostra os 7 arquivos (sem o da lixeira)', pg.evaluate("document.querySelectorAll('.arq').length"))
            ok('Maria Fictícia da Silva' in pg.inner_text('#principal'), 'Recentes mostra de qual cliente é')
            menu(pg, '.arq:has-text("sentenca.txt")', 'Ir para a pasta')
            ok(F.esperar(pg, "document.querySelector('.caminho').innerText.includes('DECISOES')"), '"Ir para a pasta" abre a pasta do arquivo', pg.inner_text('.caminho'))

            # celular
            pg.set_viewport_size({'width': 390, 'height': 800})
            pg.wait_for_timeout(800)
            ok(pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'celular: sem rolagem lateral', pg.evaluate("document.documentElement.scrollWidth"))
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'arq-3-celular.png'), full_page=True)
            pg.close()

            # Beto (sem a aba)
            cb = F.novo_contexto(b); F.entrar(cb, 'beto@exemplo.test').close()
            pb = cb.new_page(); pb.goto(F.BASE + '/novo/tools/arquivos/index.html')
            ok(F.esperar(pb, "document.getElementById('gate').innerText.includes('não está liberada')", 15000), 'Beto (sem a aba) não entra', pb.inner_text('#gate'))
            res = pb.evaluate("firebase.firestore().collection('arquivos').get().then(s=>'leu '+s.size, e=>e.code)")
            ok(res == 'permission-denied', 'Beto não lê as fichas', res)
            res = pb.evaluate("firebase.firestore().collection('arquivosIndice').doc('clientes').get().then(s=>'leu', e=>e.code)")
            ok(res == 'permission-denied', 'Beto não lê a contagem por cliente', res)
            cb.close()

            # admin: lixeira, restaurar, apagar de vez
            ca = F.novo_contexto(b); F.entrar(ca, 'chefe@exemplo.test').close()
            pa = ca.new_page(); pa.on('dialog', F.aceitar)
            pa.set_viewport_size({'width': 1366, 'height': 900})
            pa.goto(F.BASE + '/novo/tools/arquivos/index.html')
            ok(F.esperar(pa, "getComputedStyle(document.getElementById('item-lixeira')).display !== 'none'", 15000), 'admin vê a Lixeira')
            ok(F.esperar(pa, "getComputedStyle(document.getElementById('b-aba')).display !== 'none'", 10000), 'admin vê "Registrar aba no menu" (aba ainda não registrada)')
            pa.click('#b-aba')
            ok(F.ate(lambda: (F.ler('tabs/arquivos') or {}).get('url') == 'tools/arquivos/index.html'), 'registrar aba grava tabs/arquivos')
            pa.click('.lado .item[data-v="lixeira"]')
            ok(F.esperar(pa, "document.querySelectorAll('.lixo').length === 1", 10000), 'lixeira mostra o arquivo excluído')
            ok('Ana Fictícia' in pa.inner_text('#principal') and 'Documentos novos' in pa.inner_text('#principal'), 'lixeira mostra quem excluiu e de que pasta')
            pa.click('.lixo [data-acao="restaurar"]')
            ok(F.ate(lambda: por_nome('pagina.html')[1].get('excluido') is False), 'admin restaura')
            F.gravar(f'arquivos/{id_html}', dict([(k, v) for k, v in F.ler(f'arquivos/{id_html}').items() if k not in ('enviadoEm', 'excluidoEm', 'alteradoEm')], excluido=True))
            ok(F.esperar(pa, "document.querySelectorAll('.lixo').length === 1", 10000), 'volta para a lixeira')
            pa.click('.lixo [data-acao="apagar"]')
            ok(F.ate(lambda: F.ler(f'arquivos/{id_html}') is None), 'apagar de vez remove a ficha')
            r = w('POST', '/link', tok_chefe, json={'k': d_html['chave']})
            ok(r.status_code == 404, 'e o arquivo sai do armazenamento', r.text)
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'arq-4-lixeira.png'))

            # admin: Organizar arquivos (ligar pastas do Drive aos processos, separar soltos, contagem)
            po = ca.new_page(); po.on('dialog', F.aceitar)
            po.goto(F.BASE + '/novo/tools/arquivos/organizar.html')
            ok(F.esperar(po, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000), 'admin abre Organizar arquivos', po.inner_text('#gate'))
            po.click('#b-ler')
            ok(F.esperar(po, "getComputedStyle(document.getElementById('passo2')).display !== 'none'", 20000), 'lê as fichas', po.inner_text('#resumo'))
            linhas = po.evaluate("[...document.querySelectorAll('#tabela tr')].map(t => [t.children[2].innerText, t.querySelector('.c').value, t.querySelector('.m').checked, t.children[5].innerText])")
            ok(len(linhas) == 2 and all(l[1] == 'k1' and l[2] for l in linhas)
               and any('PROCESSO 5001234' in l[0] and 'forte' in l[3] for l in linhas) and any('BANCO' in l[0] and 'média' in l[3] for l in linhas),
               'sugere as 2 pastas do Drive para o Prc-5 (nº do processo = forte; partes = média), já marcadas', linhas)
            if FOTOS: po.screenshot(path=os.path.join(FOTOS, 'arq-5-organizar.png'), full_page=True)
            po.click('#b-aplicar')
            ok(F.esperar(po, "document.getElementById('log').innerText.includes('Contagem por cliente atualizada')", 30000), 'aplica e grava a contagem', po.inner_text('#log'))
            d1, d3, d4 = F.ler('arquivos/d1'), F.ler('arquivos/d3'), F.ler('arquivos/d4')
            ok(d1.get('casoId') == 'k1' and d1.get('pasta') == 'DECISOES' and 'Prc-5' in d1.get('casoTitulo', ''), 'pasta do Drive com o nº vira o processo (subpasta preservada)', d1)
            ok(d4.get('casoId') == 'k1' and d4.get('pasta') == '', 'pasta "MARIA X BANCO" vira o processo', d4)
            ok(d3.get('casoId') == '' and d3.get('pasta') == 'Documentos pessoais', 'solto na raiz vai para a pasta do tipo', d3)
            ok(F.ler(f'arquivos/{id_pdf}').get('pasta') == 'Provas/Novas', 'arquivos enviados pela tela não mudam')
            idx = (F.ler('arquivosIndice/clientes') or {}).get('c', {})
            ok(idx.get('c1', [0])[0] == 7, 'contagem: 7 arquivos da Maria', idx)
            # v375: Desfazer devolve cada ficha ao que era, sem desfazer o que alguém mexeu depois
            ok(F.esperar(po, "!document.getElementById('b-desfazer').disabled && document.getElementById('desf-txt').innerText.includes('fichas')", 10000),
               'aparece o Desfazer com a última aplicação', po.inner_text('#cart-desfazer'))
            F.gravar('arquivos/d4', dict([(k, v) for k, v in F.ler('arquivos/d4').items() if k not in ('enviadoEm', 'alteradoEm')], pasta='MEXIDA A MAO'))
            po.reload()
            ok(F.esperar(po, "!document.getElementById('b-desfazer').disabled", 15000), 'Desfazer continua disponível depois de recarregar a página')
            po.click('#b-desfazer')
            ok(F.esperar(po, "document.getElementById('log-desf').innerText.includes('Desfeito')", 40000), 'desfaz', po.inner_text('#log-desf'))
            d1, d3, d4 = F.ler('arquivos/d1'), F.ler('arquivos/d3'), F.ler('arquivos/d4')
            ok(not d1.get('casoId') and 'pasta' not in d1 and not d1.get('casoTitulo'), 'ficha volta a ficar fora do processo e sem pasta gravada (como antes)', d1)
            ok('pasta' not in d3, 'solto volta para a raiz', d3)
            ok(d4.get('pasta') == 'MEXIDA A MAO' and d4.get('casoId') == 'k1', 'o que foi mexido depois fica como está', d4)
            ok('1 mexidas depois' in po.inner_text('#log-desf'), 'avisa quantas ficaram por terem sido mexidas', po.inner_text('#log-desf'))
            ok(F.esperar(po, "document.getElementById('b-desfazer').disabled", 10000), 'sem mais nada para desfazer')
            po.close()
            pa.reload()
            ok(F.esperar(pa, "document.querySelector('.lista-cli [data-c=\"c1\"]') && document.querySelector('.lista-cli [data-c=\"c1\"]').innerText.includes('7 arquivos')", 15000),
               'lateral mostra quantos arquivos cada cliente tem', pa.inner_text('#lista-cli'))
            ok(pa.query_selector('.lista-cli [data-c="c2"]') is None, 'lateral mostra só quem tem arquivos (o resto pelo filtro)')
            pa.click('.lista-cli [data-c="c1"]')
            ok(F.esperar(pa, "document.querySelector('.pasta[data-pasta=\"PROCESSO 5001234-56.2026.8.13.0702\"]') !== null && document.querySelector('.pasta[data-pasta=\"Documentos pessoais\"]') === null"),
               'depois de desfazer: a pasta do Drive volta para o cliente e a pasta por tipo some', textos(pa, '.pasta'))
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'arq-6-organizado.png'))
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
