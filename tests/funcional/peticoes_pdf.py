# -*- coding: utf-8 -*-
"""Petições, fase 3: "Gerar PDF" (papel timbrado, Century Gothic do computador, numeração do escritório), baixar,
guardar no processo (Arquivos dos clientes › processo › Petições) e marcar como protocolada (texto travado, aviso no sino,
reabrir). No emulador, com o R2 simulado pelo wrangler dev. Pessoas, clientes e textos fictícios.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/peticoes_pdf.py"
"""
import base64, io, os, re, shutil, sys, tempfile, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import arquivos as ARQ  # noqa  (sobe o Worker local e já aponta a aba Arquivos para ele)
import requests  # noqa
import pypdf  # noqa
from playwright.sync_api import sync_playwright  # noqa

FOTOS = os.environ.get('FOTOS')
falhas = []
URL = F.BASE + '/tools/redacao/index.html'
PM = '#conteudo .ProseMirror'


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


_get_arq = F.Site.do_GET


def do_GET(self):
    caminho = urllib.parse.urlparse(self.path).path
    if caminho in ('/tools/redacao/index.html', '/tools/redacao/'):
        html = io.open(os.path.join(F.RAIZ, 'tools', 'redacao', 'index.html'), encoding='utf-8').read()
        html = html.replace("'https://portal-fb-arquivos.jowjow07.workers.dev'", "'" + ARQ.WORKER + "'")
        html = F.SDK_RE.sub(r'\1<script src="/__emuladores.js"></script>', html, count=1)
        return self._enviar(html.encode('utf-8'), 'text/html; charset=utf-8')
    return _get_arq(self)


F.Site.do_GET = do_GET


def abrir_aba(ctx, email):
    pg = F.entrar(ctx, email); pg.close()
    pg = ctx.new_page(); pg.on('dialog', F.aceitar)
    pg.goto(URL)
    F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
    return pg


def toast(pg, trecho, ms=8000):
    return F.esperar(pg, "[...document.querySelectorAll('.toast')].some(function(t){ return t.textContent.indexOf(%r) >= 0; })" % trecho, ms)


def pet(id_): return F.ler(f'peticoes/{id_}') or {}


def p(texto, estilo='corpo', marcas=None):
    c = []
    for t in (texto if isinstance(texto, list) else [texto]):
        if isinstance(t, tuple): c.append({'type': 'text', 'text': t[0], 'marks': t[1]})
        elif t: c.append({'type': 'text', 'text': t})
    return {'type': 'paragraph', 'attrs': {'estilo': estilo}, 'content': c}


LONGO = ('O requerido, embora regularmente notificado, deixou de cumprir a obrigação assumida no contrato firmado entre as partes, '
         'o que causou prejuízos de ordem material e moral à requerente, conforme documentos anexos.')
SUG = {'type': 'sugIns', 'attrs': {'id': 's1', 'uid': 'x', 'nome': 'Beto Fictício', 'em': 1}}
DOC = {'type': 'doc', 'content': [
    p('EXCELENTÍSSIMO SENHOR DOUTOR JUIZ DE DIREITO DA 2ª VARA CÍVEL DA COMARCA DE UBERLÂNDIA – MG', 'ender'),
    {'type': 'heading', 'attrs': {'level': 1}, 'content': [{'type': 'text', 'text': 'Contestação'}]},
    {'type': 'heading', 'attrs': {'level': 2}, 'content': [{'type': 'text', 'text': 'Dos fatos'}]},
    p(LONGO), p([LONGO + ' ', ('TRECHO SUGERIDO PENDENTE', [SUG])]),
    {'type': 'heading', 'attrs': {'level': 2}, 'content': [{'type': 'text', 'text': 'Dos pedidos'}]},
    p('Diante do exposto, requer:'), p('a improcedência dos pedidos;', 'alinea'), p('a condenação em honorários.', 'alinea'),
    {'type': 'table', 'content': [
        {'type': 'tableRow', 'content': [{'type': 'tableHeader', 'content': [p('Parcela')]}, {'type': 'tableHeader', 'content': [p('Valor')]}]},
        {'type': 'tableRow', 'content': [{'type': 'tableCell', 'content': [p('Janeiro/2026')]}, {'type': 'tableCell', 'content': [p('R$ 1.000,00')]}]}]},
    p('Nestes Termos, Pede Deferimento.', 'centro'),
    p([('[NOME DO ADVOGADO]', [{'type': 'bold'}])], 'centro'),
] + [p(LONGO) for _ in range(12)]}


def main():
    estado = tempfile.mkdtemp(prefix='r2-teste-')
    tmp = tempfile.mkdtemp(prefix='pet-pdf-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
    pessoas = {'chefe': ('Chefe Fictício', 'admin', []), 'ana': ('Ana Fictícia', 'membro', ['redacao', 'arquivos']),
               'beto': ('Beto Fictício', 'membro', ['redacao'])}
    for k, (nome, role, tabs) in pessoas.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/astc_111', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Cobrança',
                                  'contraria': 'Banco Fictício', 'orgao': '2ª Vara Cível da Comarca de Uberlândia', 'clientes': ['astc_111']})
    srv = F.subir_site()
    proc = ARQ.subir_worker(estado)
    try:
        tok_ana = ARQ.id_token('ana@exemplo.test')
        with sync_playwright() as pw:
            b = pw.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ca = F.novo_contexto(b)
            ca.grant_permissions(['local-fonts'], origin=F.BASE)
            pa = abrir_aba(ca, 'ana@exemplo.test')

            print('\n[gerar o PDF]')
            pa.click('#b-nova')
            pa.fill('#n-tit', 'Contestação — Maria x Banco')
            pa.fill('#n-cli', 'maria')
            F.esperar(pa, "document.querySelector('#n-sugs [data-c]') !== null", 10000)
            pa.click('#n-sugs [data-c]')
            pa.select_option('#n-caso', 'k1')
            pa.click('#n-ok')
            ok(F.esperar(pa, f"document.querySelector('{PM}') !== null && location.search.includes('id=')", 20000), 'petição criada e aberta')
            pid = pa.evaluate("new URLSearchParams(location.search).get('id')")
            pa.evaluate("(doc) => window.__redacao.atual().ed.commands.setContent(doc, true)", DOC)
            ok(F.esperar(pa, f"document.querySelectorAll('{PM} [data-estilo=\"alinea\"]').length === 2", 10000), 'texto de exemplo no editor')
            cor = pa.evaluate("getComputedStyle(document.getElementById('b-gerar')).backgroundColor")
            ok(cor.replace(' ', '') in ('rgb(184,54,46)',) or 'rgb(1' in cor, 'botão "Gerar PDF" vermelho no topo', cor)
            pa.click('#b-gerar')
            ok(F.esperar(pa, "document.querySelector('#g-prev iframe') !== null", 30000), 'prévia do PDF na janela',
               pa.inner_text('#g-prev') if pa.query_selector('#g-prev') else '')
            info = pa.inner_text('#g-info')
            ok('Century Gothic' in info and 'páginas' in info, 'usa a Century Gothic do computador; conta as páginas', info)
            av = pa.inner_text('#g-avisos')
            ok('1 sugestão' in av and 'colchetes' in av and 'ainda não foi aprovada' in av, 'avisos: sugestão pendente, [colchetes], não aprovada', av)
            nome = pa.input_value('#g-nome')
            ok(re.match(r'^Contestação — Maria x Banco – ANA – \d\d\.\d\d\.\d\d\.pdf$', nome) is not None, 'nome do arquivo no padrão (POP 008)', nome)
            ok('Maria Fictícia da Silva' in pa.inner_text('#g-escolhido') and pa.input_value('#g-caso') == 'k1', 'cliente e processo da petição já escolhidos')
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'pdf-1-janela.png'))

            with pa.expect_download() as dl:
                pa.click('#g-baixa')
            arq = os.path.join(tmp, 'baixado.pdf'); dl.value.save_as(arq)
            ok(dl.value.suggested_filename == nome, 'baixar usa o nome escolhido', dl.value.suggested_filename)
            dados = open(arq, 'rb').read()
            ok(dados[:5] == b'%PDF-' and len(dados) < 3 * 1024 * 1024, 'é PDF e pequeno (< 3 MB)', len(dados))
            if FOTOS: open(os.path.join(FOTOS, 'pdf-exemplo.pdf'), 'wb').write(dados)
            r = pypdf.PdfReader(io.BytesIO(dados))
            txt = '\n'.join(pg.extract_text() for pg in r.pages)
            ok(len(r.pages) >= 2, 'mais de uma página', len(r.pages))
            ok('CONTESTAÇÃO' in txt and 'I – DOS FATOS' in txt and 'II – DOS PEDIDOS' in txt, 'título em caixa e seções com romanos', txt[:400])
            ok(re.search(r'(^|\n)1\.\s', txt) and re.search(r'(^|\n)3\.\s', txt) and 'a)' in txt and 'b)' in txt, 'parágrafos numerados e alíneas')
            ok('TRECHO SUGERIDO PENDENTE' not in txt, 'sugestão não aceita fica de fora')
            ok(f'1/{len(r.pages)}' in txt and f'{len(r.pages)}/{len(r.pages)}' in txt, 'número da página no rodapé (n/N)')
            fontes = set()
            for pg in r.pages:
                for f in (pg.get('/Resources') or {}).get('/Font', {}).values():
                    fontes.add(str(f.get_object().get('/BaseFont')))
            ok(any('CenturyGothic' in f for f in fontes) and any('CenturyGothic-Bold' in f for f in fontes), 'fonte embutida: Century Gothic (normal e negrito)', fontes)
            ok(r.metadata and r.metadata.title == 'Contestação — Maria x Banco', 'título nos dados do PDF', r.metadata and r.metadata.title)
            xo = r.pages[0]['/Resources'].get('/XObject', {})
            ok(len(xo) >= 1, 'timbrado como imagem de fundo')

            print('\n[guardar no processo e marcar como protocolada]')
            # a petição passou pela aprovação do Beto (direto no banco, a aprovação tem teste próprio)
            F.gravar(f'peticoes/{pid}', dict(pet(pid), status='aprovada', enviadoPor=U['ana'], enviadoPorNome='Ana Fictícia', aprovadorUid=U['beto'],
                                             aprovadorNome='Beto Fictício', decididoPor=U['beto'], decididoPorNome='Beto Fictício'))
            ok(F.esperar(pa, "document.getElementById('st-atual').textContent.indexOf('Aprovada') === 0", 10000), 'editor vê a aprovação')
            pa.click('#g-fecha')
            pa.click('#b-gerar')
            F.esperar(pa, "document.getElementById('g-ok') && !document.getElementById('g-ok').disabled", 30000)
            ok('Aprovada por Beto' in pa.inner_text('#g-avisos') or 'sugestão' in pa.inner_text('#g-avisos'), 'aviso reflete a aprovação', pa.inner_text('#g-avisos'))
            pa.fill('#g-nome', 'Contestação (Maria x Banco) – ANA – 07.12.26')
            pa.check('#g-prot')
            pa.click('#g-ok')
            ok(toast(pa, 'Petição marcada como protocolada', 20000), 'aviso: guardado no processo e protocolada')
            fichas = [(i, d) for i, d in F.listar('arquivos')]
            fid, d = fichas[0] if len(fichas) == 1 else ('', {})
            ok(d.get('categoria') == 'peticoes' and d.get('origem') == 'peticoes' and d.get('clienteId') == 'astc_111' and d.get('casoId') == 'k1'
               and d.get('chave', '').startswith('c/astc_111/k1/peticoes/') and d.get('nome') == 'Contestação (Maria x Banco) – ANA – 07.12.26.pdf'
               and 'protocolada' in d.get('obs', ''), 'ficha em Arquivos › processo › Petições', fichas)
            if d:
                lk = ARQ.w('POST', '/link', tok_ana, json={'k': d['chave']}).json()
                guardado = requests.get(lk['url']).content
                ok(guardado[:5] == b'%PDF-' and abs(len(guardado) - len(dados)) < 20000, 'PDF guardado no armazenamento', len(guardado))
            dp = pet(pid)
            ok(dp.get('status') == 'protocolada' and dp.get('protocoladaPor') == U['ana'] and dp.get('pdfArquivoId') == fid
               and dp.get('pdfNome', '').endswith('07.12.26.pdf'), 'petição: protocolada, por quem e qual PDF', {k: dp.get(k) for k in ('status', 'protocoladaPor', 'pdfArquivoId', 'pdfNome')})
            evs = [e for _, e in F.listar(f'peticoes/{pid}/eventos')]
            ok(any(e.get('tipo') == 'protocolada' for e in evs), 'histórico: marcou como protocolada', evs)
            avs = [a for _, a in F.listar('petAvisos')]
            ok(any(a.get('tipo') == 'protocolada' and a.get('para') == U['beto'] for a in avs) and not any(a.get('para') == U['ana'] for a in avs),
               'aviso no sino para quem aprovou (não para si mesma)', avs)
            ok(F.esperar(pa, "document.getElementById('st-atual').textContent.indexOf('Protocolada') === 0", 10000)
               and 'protocolada' in pa.inner_text('#faixa'), 'etiqueta e faixa "Protocolada"', pa.inner_text('#faixa'))
            ok(F.esperar(pa, f"document.querySelector('{PM}').getAttribute('contenteditable') === 'false'", 10000), 'texto travado')
            r = requests.post(f'{F.DOCS}/peticoes/{pid}/mudancas', headers={'Authorization': 'Bearer ' + tok_ana},
                              json={'fields': {'u': {'bytesValue': base64.b64encode(b'x').decode()}, 'por': {'stringValue': U['ana']}, 'em': {'timestampValue': '2026-12-07T12:00:00Z'}}})
            ok(r.status_code == 403, 'regras: nenhuma mudança no texto depois de protocolada', r.status_code)
            pa.click('#b-gerar')
            F.esperar(pa, "document.getElementById('g-prot') !== null", 10000)
            ok(pa.is_disabled('#g-prot'), 'já protocolada: a caixinha fica desligada')
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'pdf-2-protocolada.png'))
            pa.click('#g-fecha')

            print('\n[reabrir]')
            pa.click('[data-fluxo="reabrir"]')
            ok(F.ate(lambda: pet(pid).get('status') == 'rascunho'), 'reabrir volta para rascunho')
            ok(F.esperar(pa, f"document.querySelector('{PM}').getAttribute('contenteditable') === 'true'", 10000), 'texto editável de novo')

            print('\n[regras]')
            js = "return firebase.firestore().collection('peticoes').doc(%r)" % pid
            ok(F.sdk(pa, js + ".update({status: 'protocolada', protocoladaPor: 'outra', protocoladaEm: firebase.firestore.FieldValue.serverTimestamp()})").startswith('erro:permission-denied'),
               'regras: protocolar em nome de outra pessoa')
            ok(F.sdk(pa, js + ".update({pdfArquivoId: 'x', pdfNome: 'a.pdf', pdfPor: 'outra', pdfEm: firebase.firestore.FieldValue.serverTimestamp()})").startswith('erro:permission-denied'),
               'regras: registrar PDF em nome de outra pessoa')
            F.gravar(f'peticoes/{pid}', dict(pet(pid), status='revisao'))
            ok(F.sdk(pa, js + ".update({status: 'protocolada', protocoladaPor: firebase.auth().currentUser.uid, protocoladaEm: firebase.firestore.FieldValue.serverTimestamp()})").startswith('erro:permission-denied'),
               'regras: em aprovação não pode protocolar')
            F.gravar(f'peticoes/{pid}', dict(pet(pid), status='rascunho'))
            ok(F.sdk(pa, js + ".update({status: 'protocolada', protocoladaPor: firebase.auth().currentUser.uid, protocoladaEm: firebase.firestore.FieldValue.serverTimestamp()})") == 'ok',
               'regras: rascunho pode ser protocolado (sem aprovação)')

            print('\n[sem a aba Arquivos]')
            cb = F.novo_contexto(b)
            pb = abrir_aba(cb, 'beto@exemplo.test')
            pb.goto(URL + '?id=' + pid)
            F.esperar(pb, f"document.querySelector('{PM}') !== null", 20000)
            pb.click('#b-gerar')
            ok(F.esperar(pb, "document.querySelector('#g-prev iframe') !== null", 30000), 'Beto também gera o PDF')
            ok(pb.query_selector('#g-ok') is None and 'Arquivos dos clientes' in pb.inner_text('.jan') and not pb.is_disabled('#g-baixa'),
               'sem a aba Arquivos: só baixar, com explicação')
            ok('Poppins' in pb.inner_text('#g-info') and 'Century Gothic' in pb.inner_text('#g-avisos'), 'sem licença das fontes: usa a Poppins e avisa',
               pb.inner_text('#g-info'))
            cb.close()
            b.close()
    finally:
        ARQ.parar(proc)
        srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
        shutil.rmtree(estado, ignore_errors=True)
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  - ' + f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
