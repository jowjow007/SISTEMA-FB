# -*- coding: utf-8 -*-
"""Petições: tipos de documento (modelos do Formatador), botão vermelho "Subir PDF" para o processo e miniaturas na aba
Arquivos dos clientes. No emulador, com o R2 simulado pelo wrangler dev. Pessoas, clientes e documentos fictícios.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/peticoes_modelos.py"
"""
import io, os, shutil, sys, tempfile, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import arquivos as ARQ  # noqa  (sobe o Worker local e já aponta a aba Arquivos para ele)
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

FOTOS = os.environ.get('FOTOS')
falhas = []
URL = F.BASE + '/tools/redacao/index.html'
PM = '#conteudo .ProseMirror'


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


# a aba Petições também aponta para o Worker local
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


def pdf_real(pad=0):
    """PDF de verdade, 1 página A4 com um retângulo vermelho em cima; pad = bytes aleatórios no meio (para ficar grande)."""
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << >> >>']
    cont = b'1 0 0 rg 40 560 515 240 re f 0 0 1 rg 40 80 200 200 re f'
    objs.append(b'<< /Length %d >>\nstream\n' % len(cont) + cont + b'\nendstream')
    if pad:
        dados = os.urandom(pad)
        objs.append(b'<< /Length %d >>\nstream\n' % len(dados) + dados + b'\nendstream')
    out, offs = b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', []
    for i, o in enumerate(objs, 1):
        offs.append(len(out)); out += b'%d 0 obj\n' % i + o + b'\nendobj\n'
    x = len(out)
    out += b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1) + b''.join(b'%010d 00000 n \n' % o for o in offs)
    out += b'trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, x)
    return out


def png_verde(w, h):
    import struct, zlib
    def bloco(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    linhas = b''.join(bytes([0]) + bytes([0x20, 0xa0, 0x40]) * w for _ in range(h))
    return bytes([0x89]) + b'PNG' + bytes([13, 10, 26, 10]) + bloco(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + bloco(b'IDAT', zlib.compress(linhas)) + bloco(b'IEND', b'')


def abrir_aba(ctx, email, url=URL):
    pg = F.entrar(ctx, email); pg.close()
    pg = ctx.new_page(); pg.on('dialog', F.aceitar)
    pg.goto(url)
    return pg


def estilos(pg):
    return pg.evaluate(f"""Array.from(document.querySelectorAll('{PM} > *')).map(function(e){{
        return [e.tagName.toLowerCase() + (e.dataset.estilo ? ':' + e.dataset.estilo : ''), e.textContent]; }})""")


def toast(pg, trecho, ms=8000):
    return F.esperar(pg, "[...document.querySelectorAll('.toast')].some(function(t){ return t.textContent.indexOf(%r) >= 0; })" % trecho, ms)


def peticoes():
    return {d.get('titulo'): (i, d) for i, d in F.listar('peticoes')}


def main():
    estado = tempfile.mkdtemp(prefix='r2-teste-')
    tmp = tempfile.mkdtemp(prefix='pet-teste-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
    pessoas = {'chefe': ('Chefe Fictício', 'admin', []), 'ana': ('Ana Fictícia', 'membro', ['redacao', 'arquivos']),
               'beto': ('Beto Fictício', 'membro', ['redacao'])}
    for k, (nome, role, tabs) in pessoas.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('assinantes/a1', {'nome': 'Ana Fictícia', 'oab': '123456', 'uf': 'MG', 'ordem': 1})
    F.gravar('assinantes/a2', {'nome': 'Outro Advogado Fictício', 'oab': '999999', 'uf': 'MG', 'ordem': 2})
    F.gravar('agTeste_clientes/astc_111', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Cobrança',
                                  'contraria': 'Banco Fictício', 'orgao': '2ª Vara Cível da Comarca de Uberlândia', 'clientes': ['astc_111']})

    pdf_peq = os.path.join(tmp, 'Contestação assinada.pdf'); open(pdf_peq, 'wb').write(pdf_real())
    txt = os.path.join(tmp, 'nao-e-pdf.pdf'); open(txt, 'wb').write(b'isto nao e um pdf')
    grande = pdf_real(14 * 1024 * 1024)

    srv = F.subir_site()
    proc = ARQ.subir_worker(estado)
    try:
        tok_ana = ARQ.id_token('ana@exemplo.test')
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            pg = abrir_aba(ctx, 'ana@exemplo.test')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'Ana abre Petições', pg.inner_text('#gate'))

            print('\n[nova petição já com o tipo]')
            pg.click('#b-nova')
            pg.fill('#n-tit', 'Contestação — Maria x Banco')
            pg.select_option('#n-tipo', 'peticao')
            ok(F.esperar(pg, "document.querySelectorAll('#m-assins input').length === 2", 10000), 'lista de quem assina (assinantes do Formatador)')
            ok(pg.evaluate("[...document.querySelectorAll('#m-assins input')].map(function(c){ return c.checked; }).join()") == 'true,false',
               'quem está usando já vem marcado')
            pg.fill('#n-cli', 'maria')
            F.esperar(pg, "document.querySelector('#n-sugs [data-c]') !== null", 10000)
            pg.click('#n-sugs [data-c]')
            pg.select_option('#n-caso', 'k1')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'mod-1-nova.png'))
            pg.click('#n-ok')
            ok(F.esperar(pg, f"document.querySelectorAll('{PM} h1').length === 1", 20000), 'abre com a estrutura de petição')
            es = estilos(pg); txt_doc = ' | '.join(t for _, t in es)
            ok(es[0][0] == 'p:ender' and '2ª Vara Cível da Comarca de Uberlândia'.upper() in es[0][1].upper(), 'endereçamento com a vara do processo', es[:1])
            ok(es[1] == ['p:esquerda', 'Autos nº. 5001234-56.2026.8.13.0702.'], 'nº dos autos sem recuo', es[1:2])
            ok(es[2][0] == 'p:semnum' and es[2][1].startswith('MARIA FICTÍCIA DA SILVA'), 'qualificação começa pelo cliente', es[2:3])
            ok(['h1', 'Contestação'.upper()] in [[t, x.upper()] for t, x in es], 'título da peça em caixa (do título da petição)', es[3:4])
            ok('em face de BANCO FICTÍCIO' in txt_doc, 'parte contrária depois do título')
            ok(len([1 for t, _ in es if t == 'h2']) == 3 and len([1 for t, _ in es if t == 'p:alinea']) == 2, 'seções (fatos, direito, pedidos) e pedidos a), b)')
            ok('Nestes Termos,Pede Deferimento.' in txt_doc.replace('\n', ''), 'fecho do Formatador')
            ok('ANA FICTÍCIAOAB/MG nº 123456' in txt_doc and 'OUTRO ADVOGADO' not in txt_doc, 'assinatura com nome e OAB de quem foi marcado', txt_doc[-200:])
            ok(pg.input_value('#modelo') == 'peticao', 'seletor de tipo mostra Petição')
            ok(F.ate(lambda: peticoes().get('Contestação — Maria x Banco', (0, {}))[1].get('modelo') == 'peticao'), 'tipo gravado na petição')
            id1 = peticoes()['Contestação — Maria x Banco'][0]
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'mod-2-peticao.png'), full_page=True)
            pg.wait_for_timeout(2500)
            pg.reload()
            ok(F.esperar(pg, f"document.querySelectorAll('{PM} h2').length === 3", 20000), 'ao recarregar a estrutura não se repete',
               pg.evaluate(f"document.querySelectorAll('{PM} h2').length"))

            print('\n[trocar o tipo no topo do editor]')
            pg.click('#b-voltar')
            F.esperar(pg, "getComputedStyle(document.getElementById('v-lista')).display !== 'none'", 10000)
            ok(F.esperar(pg, "[...document.querySelectorAll('.pet .tipo')].some(function(t){ return t.textContent === 'Petição'; })", 10000), 'lista mostra o tipo')
            pg.click('#b-nova')
            pg.fill('#n-tit', 'Notificação ao Banco')
            pg.click('#n-ok')
            ok(F.esperar(pg, "window.__redacao && document.querySelector('#conteudo .ProseMirror') && __redacao.A && __redacao.A.ed && __redacao.A.ed.isEmpty === true", 20000)
               or F.esperar(pg, f"document.querySelector('{PM}') && document.querySelector('{PM}').textContent === ''", 20000), 'texto livre abre em branco')
            ok(pg.input_value('#modelo') == 'livre', 'tipo: texto livre')
            pg.select_option('#modelo', 'notificacao')
            ok(F.esperar(pg, "document.getElementById('m-ok') !== null", 10000), 'pergunta quem assina antes de pôr o modelo')
            ok(pg.query_selector('#m-so') is None, 'página vazia: sem a opção "só marcar o tipo"')
            pg.click('#m-ok')
            ok(F.esperar(pg, f"document.querySelector('{PM} table') !== null", 10000), 'modelo de notificação entra')
            es = estilos(pg); txt_doc = ' | '.join(t for _, t in es)
            ok(es[0][0] == 'p:esquerda' and 'À/AO' in es[0][1], 'destinatário em cima, sem recuo', es[:1])
            ok(['h1', 'NOTIFICAÇÃO AO BANCO'] in [[t, x.upper()] for t, x in es], 'título da notificação em caixa', [e for e in es if e[0] == 'h1'])
            ok('ASSUNTO:' in txt_doc and 'NOTIFICANTE:' in txt_doc and 'NOTIFICADO:' in txt_doc and 'vem NOTIFICAR' in txt_doc, 'rótulos e abertura da notificação')
            ok('Procurador(a) do(a) Notificante' in txt_doc and 'PROTOCOLO DE RECEBIMENTO' in txt_doc and 'Anexos:' in txt_doc, 'assinatura com função, anexos e protocolo de recebimento')
            ok(F.ate(lambda: peticoes().get('Notificação ao Banco', (0, {}))[1].get('modelo') == 'notificacao'), 'tipo Notificação gravado')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'mod-3-notificacao.png'), full_page=True)
            antes = pg.evaluate(f"document.querySelector('{PM}').textContent")
            pg.select_option('#modelo', 'parecer')
            ok(F.esperar(pg, "document.getElementById('m-so') !== null", 10000), 'com texto: oferece "só marcar o tipo"')
            pg.click('#m-so')
            pg.wait_for_timeout(800)
            ok(pg.evaluate(f"document.querySelector('{PM}').textContent") == antes, '"só marcar o tipo" não mexe no texto')
            ok(F.ate(lambda: peticoes()['Notificação ao Banco'][1].get('modelo') == 'parecer'), 'tipo Parecer gravado')
            pg.select_option('#modelo', 'termo')
            F.esperar(pg, "document.getElementById('m-cancela') !== null", 10000)
            pg.click('#m-cancela')
            ok(pg.input_value('#modelo') == 'parecer', 'cancelar volta o seletor ao tipo anterior')
            pg.select_option('#modelo', 'parecer')
            ok(pg.query_selector('#m-ok') is None, 'escolher o mesmo tipo não abre nada')
            pg.select_option('#modelo', 'termo')
            F.esperar(pg, "document.getElementById('m-ok') !== null", 10000)
            pg.click('#m-ok')
            ok(F.esperar(pg, f"document.querySelector('{PM}').textContent.indexOf('CLÁUSULA PRIMEIRA') >= 0", 10000), 'termo entra no começo')
            es = estilos(pg)
            ok(es[0][0] == 'h1' and 'PROTOCOLO DE RECEBIMENTO' in ' '.join(t for _, t in es), 'texto anterior continua embaixo', es[:2])

            print('\n[regras do tipo]')
            def patch(id_, valor):
                return requests.patch(f'{F.DOCS}/peticoes/{id_}?updateMask.fieldPaths=modelo', headers={'Authorization': 'Bearer ' + tok_ana},
                                      json={'fields': {'modelo': {'stringValue': valor}}}).status_code
            ok(patch(id1, 'qualquer') == 403, 'tipo fora da lista é recusado')
            ok(patch(id1, 'peticao') == 200, 'tipo da lista é aceito')

            print('\n[Subir PDF (botão vermelho)]')
            pg.click('#b-voltar')
            F.esperar(pg, "getComputedStyle(document.getElementById('v-lista')).display !== 'none'", 10000)
            cor = pg.evaluate("getComputedStyle(document.getElementById('b-pdf-lista')).backgroundColor")
            ok(cor.startswith('rgb(1') and ',' in cor and int(cor[4:].split(',')[0]) > 150 and int(cor.split(',')[1]) < 90, 'botão "Subir PDF" é vermelho', cor)
            pg.click('#b-pdf-lista')
            F.esperar(pg, "document.getElementById('p-ok') !== null", 10000)
            pg.set_input_files('#p-arq', pdf_peq)
            pg.click('#p-ok')
            ok(toast(pg, 'Escolha o cliente'), 'sem cliente: pede o cliente')
            pg.click('#p-cancela')
            pg.click('.pet:has-text("Contestação")')
            ok(F.esperar(pg, f"document.querySelectorAll('{PM} h1').length === 1", 20000), 'abre a petição de novo')
            pg.click('#b-pdf')
            F.esperar(pg, "document.getElementById('p-ok') !== null", 10000)
            ok('Maria Fictícia da Silva' in pg.inner_text('#p-escolhido') and pg.input_value('#p-caso') == 'k1', 'já vem com o cliente e o processo da petição')
            pg.set_input_files('#p-arq', txt)
            pg.click('#p-ok')
            ok(toast(pg, 'não é um PDF'), 'arquivo que não é PDF é recusado')
            pg.set_input_files('#p-arq', pdf_peq)
            pg.fill('#p-obs', 'protocolada hoje')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'mod-4-pdf.png'))
            pg.click('#p-ok')
            ok(toast(pg, 'PDF guardado', 30000), 'avisa que guardou no processo')
            fichas = [d for _, d in F.listar('arquivos')]
            d = fichas[0] if len(fichas) == 1 else {}
            ok(d.get('categoria') == 'peticoes' and d.get('origem') == 'peticoes' and d.get('clienteId') == 'astc_111' and d.get('casoId') == 'k1'
               and d.get('chave', '').startswith('c/astc_111/k1/peticoes/') and d.get('nome') == 'Contestação assinada.pdf'
               and 'protocolada hoje' in d.get('obs', '') and 'Contestação — Maria x Banco' in d.get('obs', '') and d.get('tipo') == 'application/pdf',
               'ficha em Arquivos › processo › Petições', fichas)
            if d:
                r = ARQ.w('POST', '/link', tok_ana, json={'k': d['chave']}).json()
                ok(requests.get(r['url']).content == open(pdf_peq, 'rb').read(), 'PDF guardado igual no armazenamento')

            cb = F.novo_contexto(b)
            pb = abrir_aba(cb, 'beto@exemplo.test')
            F.esperar(pb, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            pb.click('#b-pdf-lista')
            ok(toast(pb, 'Arquivos dos clientes') and pb.query_selector('#p-ok') is None, 'sem a aba Arquivos: explica e não abre a janela')
            cb.close()

            print('\n[miniaturas na aba Arquivos]')
            sufx = os.urandom(3).hex()
            k_g = 'c/astc_111/k1/peticoes/20261206-120000-' + sufx + '-Inicial digitalizada.pdf'
            r = ARQ.w('POST', '/enviar?k=' + urllib.parse.quote(k_g), tok_ana, data=grande, headers={'Content-Type': 'application/pdf'})
            ok(r.status_code == 200, 'PDF grande (14 MB) no armazenamento', r.text)
            k_i = 'c/astc_111/geral/provas/20261206-120000-' + sufx + '-foto.png'
            png = png_verde(60, 40)
            ARQ.w('POST', '/enviar?k=' + urllib.parse.quote(k_i), tok_ana, data=png, headers={'Content-Type': 'image/png'})
            base = {'clienteId': 'astc_111', 'clienteNome': 'Maria Fictícia da Silva', 'obs': '', 'enviadoPor': U['ana'], 'enviadoPorNome': 'Ana Fictícia',
                    'enviadoEm': {'__ts__': '2026-12-06T12:00:00Z'}, 'excluido': False, 'origem': 'portal'}
            F.gravar('arquivos/g1', dict(base, chave=k_g, nome='Inicial digitalizada.pdf', tamanho=len(grande), tipo='application/pdf', casoId='k1', casoTitulo='', categoria='peticoes'))
            F.gravar('arquivos/i1', dict(base, chave=k_i, nome='foto.png', tamanho=len(png), tipo='image/png', casoId='', casoTitulo='', categoria='provas'))
            F.gravar('arquivos/z1', dict(base, chave='c/astc_111/geral/outros/20261206-120000-mnopqr-planilha.xlsx', nome='planilha.xlsx', tamanho=10,
                                         tipo='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', casoId='', casoTitulo='', categoria='outros'))
            baixado = {'g': 0, 'links': 0}
            def resp(rq):
                if '/f?k=' in rq.url and urllib.parse.quote(k_g, safe='') in rq.url:
                    try: baixado['g'] += int(rq.headers.get('content-length') or 0)
                    except Exception: pass
                if rq.url.endswith('/link'): baixado['links'] += 1
            pa = ctx.new_page(); pa.on('dialog', F.aceitar)
            pa.on('response', resp)
            pa.goto(F.BASE + '/tools/arquivos/index.html')
            F.esperar(pa, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            pa.fill('#busca-cli', 'mar')
            F.esperar(pa, "document.querySelector('[data-c=\"astc_111\"]') !== null", 15000)
            pa.click('[data-c="astc_111"]')
            ok(F.esperar(pa, "document.querySelectorAll('.arq').length === 4", 15000), 'os 4 arquivos aparecem')
            ok(F.esperar(pa, "document.querySelectorAll('.ico.mini').length === 3", 60000), 'prévia no quadradinho: 2 PDFs e a imagem',
               pa.evaluate("[...document.querySelectorAll('.ico')].map(function(i){ return i.className; }).join(' | ')"))
            ok(pa.evaluate("[...document.querySelectorAll('.ico')].filter(function(i){ return i.textContent === 'XLS'; })[0].className.indexOf('mini') < 0"), 'planilha continua com o rótulo XLS')
            vermelho = pa.evaluate("""(function(){ const ic = [...document.querySelectorAll('.arq')].find(function(a){ return a.textContent.indexOf('Contestação assinada') >= 0; }).querySelector('.ico');
                const u = ic.style.backgroundImage.slice(5, -2); return new Promise(function(ok){ const im = new Image(); im.onload = function(){
                const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
                const d = x.getImageData(Math.round(im.width / 2), Math.round(im.height * 0.25), 1, 1).data; ok([im.width, d[0], d[1], d[2]]); }; im.src = u; }); })()""")
            ok(vermelho[0] == 200 and vermelho[1] > 200 and vermelho[2] < 60 and vermelho[3] < 60, 'a prévia é a 1ª página de verdade (retângulo vermelho)', vermelho)
            ok(0 < baixado['g'] < 3 * 1024 * 1024, 'PDF de 14 MB: só os pedaços da 1ª página foram baixados', baixado['g'])
            ok(pa.evaluate("[...document.querySelectorAll('.ico.mini')].every(function(i){ return i.dataset.t && getComputedStyle(i, '::after').content.indexOf(i.dataset.t) >= 0; })"),
               'selo do tipo (PDF/IMG) no canto da prévia')
            if FOTOS:
                pa.hover('.arq:has-text("Inicial digitalizada") .ico')
                pa.wait_for_timeout(300)
                pa.screenshot(path=os.path.join(FOTOS, 'mod-5-miniaturas.png'))
            pa.click('.arq:has-text("Contestação assinada") .ico')
            ok(F.esperar(pa, "document.querySelector('.visor iframe') !== null", 10000), 'tocar na prévia abre o arquivo')
            pa.keyboard.press('Escape')
            baixado['links'] = 0
            pa.reload()
            F.esperar(pa, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            pa.fill('#busca-cli', 'mar')
            F.esperar(pa, "document.querySelector('[data-c=\"astc_111\"]') !== null", 15000)
            pa.click('[data-c="astc_111"]')
            ok(F.esperar(pa, "document.querySelectorAll('.ico.mini').length === 3", 15000), 'depois de recarregar as prévias voltam')
            ok(baixado['links'] == 0, 'vêm guardadas no navegador (nenhum link novo pedido)', baixado['links'])
            b.close()
    finally:
        ARQ.parar(proc)
        srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True)
        shutil.rmtree(estado, ignore_errors=True)

    erros = [c for c in F.console if '| ERRO |' in c]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
