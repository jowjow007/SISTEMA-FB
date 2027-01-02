# -*- coding: utf-8 -*-
"""v477: Petições > Importar do Google Docs / Planilha Google / Word (.docx). Google simulado; dados FICTÍCIOS.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/redacao_importar.py" """
import io, json, os, sys, urllib.parse, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
import docx as D  # noqa
from docx.shared import Cm  # noqa
from docx.oxml.ns import qn  # noqa
from docx.oxml import OxmlElement  # noqa
from PIL import Image  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m, x=''):
    print(('  OK   ' if c else '  FALHA ') + m + ('' if c else ' ' + str(x)[:900]), flush=True)
    if not c: falhas.append(m)
def word():
    d = D.Document(); d.add_heading('Contestação', 1); d.add_heading('I - DOS FATOS', 2)
    def lista(t):
        p = d.add_paragraph(t, style='List Number'); return p
    lista('Primeiro fato.'); lista('Segundo fato.')
    d.add_paragraph('3. Terceiro escrito à mão.'); d.add_paragraph('15. Número fora da ordem.')
    p = d.add_paragraph('Texto com '); p.add_run('negrito').bold = True; p.add_run(' e '); p.add_run('itálico').italic = True; p.add_run(' & <sinais>.')
    c = d.add_paragraph('Citação recuada.'); c.paragraph_format.left_indent = Cm(4)
    d.add_paragraph('a) alínea um;'); d.add_paragraph('b) alínea dois.')
    x = d.add_paragraph('Uberlândia, 2 de janeiro de 2027.'); x.alignment = 1
    t = d.add_table(2, 2); t.cell(0, 0).merge(t.cell(0, 1)).text = 'Junta'; t.cell(1, 0).text = 'A'; t.cell(1, 1).text = 'B'
    b = io.BytesIO(); Image.new('RGB', (60, 40), (200, 30, 30)).save(b, 'PNG'); b.seek(0); d.add_picture(b, width=Cm(2))
    o = io.BytesIO(); d.save(o); return o.getvalue()
def plan(n):
    o = io.BytesIO()
    with zipfile.ZipFile(o, 'w', zipfile.ZIP_DEFLATED) as z:
        for i in range(n):
            z.writestr(f'Aba {i+1}.html', '<html><body><table><thead><tr><th></th><th>A</th><th>B</th></tr></thead><tbody><tr><th>1</th><td>Parcela</td><td>Valor</td></tr><tr><th>2</th><td>%d</td><td>R$ 1.234,56</td></tr><tr><th>3</th><td></td><td></td></tr><tr><th>4</th><td colspan="2">Total &amp; fim</td></tr></tbody></table></body></html>' % (i + 1))
    return o.getvalue()
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
u = F.criar_conta('ana@exemplo.test')
F.gravar('users/' + u, {'email': 'ana@exemplo.test', 'displayName': 'Ana Fictícia', 'role': 'membro', 'tabs': ['redacao'], 'acesso': 'ativo', 'pixChave': 'x'})
F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
F.subir_site()
GIS = "window.__pedidos=0;window.google={accounts:{oauth2:{initTokenClient:function(o){return{requestAccessToken:function(){window.__pedidos++;setTimeout(function(){o.callback({access_token:'tk'+window.__pedidos,expires_in:3600,scope:o.scope})},30)}}}}}};"
ID = {k: k * 30 for k in 'dpqz'}; visto = []; velho = {'n': 1}
GD, GS = 'application/vnd.google-apps.document', 'application/vnd.google-apps.spreadsheet'
META = {ID['d']: ('Contestação Maria', GD), ID['p']: ('Cálculo', GS), ID['q']: ('Parcelas', GS), ID['z']: ('Foto', 'image/png')}
def goo(route):
    q = route.request; cab = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
    if q.method == 'OPTIONS': return route.fulfill(status=204, headers=cab)
    url = urllib.parse.unquote(q.url); visto.append((q.method, url))
    if velho['n']: velho['n'] = 0; return route.fulfill(status=401, headers=cab, body='{}')
    rest = url.split('/drive/v3/files')[1]
    if rest.startswith('?'):
        return route.fulfill(status=200, headers=cab, body=json.dumps({'files': [{'id': i, 'name': n, 'mimeType': m, 'modifiedTime': '2026-12-01T10:00:00Z'} for i, (n, m) in META.items() if m != 'image/png']}))
    i = rest[1:31]
    if i not in META: return route.fulfill(status=404, headers=cab, body='{}')
    if '/export' in rest: return route.fulfill(status=200, headers=cab, body=word() if i == ID['d'] else plan(1 if i == ID['p'] else 2))
    route.fulfill(status=200, headers=cab, body=json.dumps({'id': i, 'name': META[i][0], 'mimeType': META[i][1]}))
H = "document.querySelector('#conteudo .ProseMirror').innerHTML"
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    ctx = F.novo_contexto(b); F.entrar(ctx, 'ana@exemplo.test').close()
    ctx.route('https://accounts.google.com/gsi/client', lambda r: r.fulfill(status=200, content_type='text/javascript', body=GIS)); ctx.route('https://www.googleapis.com/drive/**', goo)
    g = ctx.new_page(); g.on('pageerror', lambda e: erros.append(str(e))); g.on('dialog', F.aceitar); g.goto(F.BASE + '/novo/tools/redacao/index.html')
    ok(F.esperar(g, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'a aba abre')
    g.click('#b-google'); g.fill('#g-q', 'https://docs.google.com/document/d/' + 'x' * 30 + '/edit'); g.click('#g-buscar')
    ok(F.esperar(g, "document.getElementById('g-msg').innerText.includes('não achei esse arquivo')", 9000), 'link sem acesso: aviso claro', g.inner_text('#g-msg')); ok(g.evaluate('window.__pedidos') == 2, 'login do Google vencido é renovado sozinho')
    g.fill('#g-q', 'https://drive.google.com/open?id=' + ID['z']); g.click('#g-buscar'); ok(F.esperar(g, "document.getElementById('g-msg').innerText.includes('não é de um Google Docs')", 9000), 'outro tipo de arquivo é recusado')
    g.fill('#g-q', "contestação d'ávila"); g.click('#g-buscar'); ok(F.esperar(g, "document.querySelectorAll('#g-lista button').length === 3", 9000), 'procura pelo nome'); ok(any("d\\'ávila" in v or "d\\\\'ávila" in v for _, v in visto), 'apóstrofo no nome não quebra a busca')
    g.screenshot(path=os.path.join(os.environ.get('FOTOS', '.'), 'imp-busca.png'))
    g.click('#g-lista button:has-text("Contestação Maria")'); ok(F.esperar(g, "document.getElementById('n-tit') && document.getElementById('n-tit').value === 'Contestação Maria'", 9000), 'abre a nova petição com o nome do arquivo', g.inner_text('body')[-400:])
    g.fill('#n-cli', 'maria'); F.esperar(g, "document.querySelector('#n-sugs [data-c]') !== null", 9000); g.click('#n-sugs [data-c]'); g.click('#n-ok')
    ok(F.esperar(g, "document.querySelector('#conteudo .ProseMirror') && " + H + ".includes('Terceiro')", 20000), 'a petição abre com o texto')
    h = g.evaluate(H); E = g.evaluate("Array.from(document.querySelectorAll('#conteudo .ProseMirror > *')).map(e => [e.tagName, e.getAttribute('data-estilo') || '', e.innerText.trim()])")
    ok(['H1', '', 'CONTESTAÇÃO'] in [[a, '', c.upper()] for a, _, c in E] and any(a == 'H2' and c.upper() == 'DOS FATOS' for a, _, c in E), 'título da peça e seção sem repetir o "I -"', E)
    ok([c for a, e, c in E if e == 'corpo'] == ['Primeiro fato.', 'Segundo fato.', 'Terceiro escrito à mão.'], 'parágrafos numerados, automáticos e à mão', E)
    ok(any(c.startswith('15. Número') and e == 'semnum' for _, e, c in E), 'número fora da sequência fica escrito, não muda', E)
    ok('<strong>negrito</strong>' in h and '<em>itálico</em>' in h and '&amp; &lt;sinais&gt;' in h, 'negrito, itálico e sinais', h[:1500])
    ok([c for _, e, c in E if e == 'alinea'] == ['alínea um;', 'alínea dois.'] and any(e == 'citacao' for _, e, _ in E) and any(e == 'centro' for _, e, _ in E), 'alíneas, citação e fecho centralizado', E)
    ok('colspan="2"' in h and 'data:image/jpeg' in h, 'tabela com célula junta e imagem', h[-900:])
    g.screenshot(path=os.path.join(os.environ.get('FOTOS', '.'), 'imp-pet.png'), full_page=True)
    n = visto[:]; g.click('#conteudo .ProseMirror'); g.keyboard.press('Control+End'); g.click('[data-c=google]'); g.fill('#g-q', 'https://docs.google.com/spreadsheets/d/' + ID['q'] + '/edit#gid=0'); g.keyboard.press('Enter')
    ok(F.esperar(g, "document.querySelectorAll('#g-lista button').length === 2", 9000), 'planilha com 2 abas: pergunta qual'); g.click('#g-lista button >> nth=1')
    ok(F.esperar(g, H + ".includes('1.234,56')", 9000) and 'Terceiro' in g.evaluate(H), 'a tabela entra na petição aberta, sem apagar o texto'); ok(g.evaluate("Array.from(document.querySelectorAll('#conteudo table')).pop().rows.length") == 3, 'linhas vazias ficam de fora')
    g.click('[data-c=google]'); g.set_input_files('#g-arq', {'name': 'Recurso.docx', 'mimeType': 'application/octet-stream', 'buffer': word()}); ok(F.esperar(g, "(" + H + ".match(/Terceiro/g) || []).length === 2", 9000), 'Word do computador, sem passar pelo Google')
    g.click('[data-c=google]'); g.set_input_files('#g-arq', {'name': 'ruim.docx', 'mimeType': 'application/octet-stream', 'buffer': b'nada'}); ok(F.esperar(g, "document.getElementById('g-msg').innerText.includes('Não deu certo')", 9000), 'arquivo estragado: aviso'); g.click('#g-cancela')
    g.wait_for_timeout(2500); ok(all(m == 'GET' for m, _ in visto), 'nada é alterado no Google'); g.reload(); ok(F.esperar(g, "document.querySelector('#conteudo .ProseMirror') && " + H + ".includes('1.234,56')", 20000), 'continua lá depois de recarregar')
    ok(not erros, 'sem erros de script', erros[:3]); b.close()
print('Resultado:', 'FALHOU' if falhas else 'tudo certo'); sys.exit(1 if falhas else 0)
