# -*- coding: utf-8 -*-
"""v380: busca "dentro dos arquivos" (texto dos PDFs no D1 do Worker) e arquivos repetidos (Organizar).
Worker local (wrangler dev) com R2 e D1 simulados; pessoas, clientes e PDFs fictícios.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_texto.py"
"""
import io, os, shutil, sys, tempfile, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import arquivos as A   # noqa  (reaproveita o Worker local e o site apontando para ele)
from playwright.sync_api import sync_playwright  # noqa
import requests  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def pdf_com_texto(linhas):
    """PDF mínimo de verdade (Helvetica), com uma linha de texto por item."""
    corpo = 'BT /F1 14 Tf 72 720 Td 18 TL ' + ' '.join('(%s) Tj T*' % l.replace('(', '').replace(')', '') for l in linhas) + ' ET'
    objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>',
            '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
            '<</Length %d>>\nstream\n%s\nendstream' % (len(corpo), corpo), '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
    out = b'%PDF-1.4\n'; pos = []
    for i, o in enumerate(objs):
        pos.append(len(out)); out += ('%d 0 obj\n%s\nendobj\n' % (i + 1, o)).encode('latin-1')
    x = len(out)
    out += ('xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1)).encode() + b''.join(('%010d 00000 n \n' % p).encode() for p in pos)
    out += ('trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF\n' % (len(objs) + 1, x)).encode()
    return out


def main():
    estado = tempfile.mkdtemp(prefix='r2-texto-')
    tmp = tempfile.mkdtemp(prefix='arq-texto-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
    for k, (nome, role, tabs) in {'chefe': ('Chefe Fictício', 'admin', ['arquivos']), 'ana': ('Ana Fictícia', 'membro', ['arquivos']),
                                  'beto': ('Beto Fictício', 'membro', ['chat'])}.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_clientes/c2', {'nome': 'Empresa Exemplo Ltda', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Ação de cobrança', 'contraria': 'Banco Fictício', 'clientes': ['c1']})

    contrato = os.path.join(tmp, 'contrato.pdf'); open(contrato, 'wb').write(pdf_com_texto(['Contrato de locacao do imovel ficticio', 'Clausula de reajuste anual']))
    laudo = os.path.join(tmp, 'laudo.txt'); open(laudo, 'w', encoding='utf-8').write('Laudo pericial ficticio sobre infiltracao no apartamento.')

    srv = F.subir_site()
    proc = A.subir_worker(estado)
    try:
        tok = {k: A.id_token(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto')}
        print('\n[Worker]')
        ok(A.w('GET', '/saude').json().get('textos') is True, '/saude mostra a busca no texto ligada')
        r = A.w('POST', '/textos/buscar', tok['beto'], json={'q': 'contrato'})
        ok(r.status_code == 403, 'quem não tem a aba não busca no texto', r.text)
        r = A.w('POST', '/admin/objetos', tok['ana'], json={})
        ok(r.status_code == 403, 'membro não lista o armazenamento (repetidos é só do admin)', r.text)
        r = A.w('POST', '/textos/gravar', tok['ana'], json={'id': 'zz', 'k': 'c/c1/geral/outros/20261201-100000-abcdef-nao-existe.pdf', 'texto': 'x'})
        ok(r.status_code == 404, 'não guarda texto de arquivo que não existe', r.text)

        # arquivos guardados antes (sem texto lido) + três cópias iguais (2 da Maria, 1 da Empresa)
        def subir(i, cli, caso, cat, nome, dados, tipo, quando):
            k = 'c/%s/%s/%s/20261201-1000%02d-abcde%d-%s' % (cli, caso or 'geral', cat, i, i % 10, nome)
            rr = A.w('POST', '/enviar?k=' + urllib.parse.quote(k), tok['chefe'], data=dados, headers={'Content-Type': tipo}); assert rr.ok, rr.text
            F.gravar('arquivos/' + 'v%d' % i, {'chave': k, 'nome': nome, 'tamanho': len(dados), 'tipo': tipo, 'clienteId': cli, 'clienteNome': 'x', 'casoId': caso, 'casoTitulo': '',
                     'categoria': cat, 'obs': '', 'enviadoPor': U['chefe'], 'enviadoPorNome': 'Chefe Fictício', 'enviadoEm': {'__ts__': '2026-12-0%dT13:00:00Z' % quando},
                     'excluido': False, 'origem': 'drive', 'pasta': ''})
            return k
        antigo = pdf_com_texto(['Sentenca de procedencia do pedido de usucapiao'])
        k_ant = subir(1, 'c2', '', 'decisoes', 'sentenca.pdf', antigo, 'application/pdf', 1)
        dup = pdf_com_texto(['Procuracao ad judicia ficticia'])
        subir(2, 'c1', 'k1', 'representacao', 'procuracao.pdf', dup, 'application/pdf', 2)
        subir(3, 'c1', '', 'representacao', 'procuracao (1).pdf', dup, 'application/pdf', 3)
        subir(4, 'c2', '', 'representacao', 'procuracao copia.pdf', dup, 'application/pdf', 4)
        subir(5, 'c2', '', 'outros', 'danificado.pdf', b'%PDF-1.4 ' + b'lixo sem estrutura ' * 40, 'application/pdf', 5)

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            print('\n[Ana envia e busca]')
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'ana@exemplo.test').close()
            pg = ctx.new_page(); pg.on('dialog', F.aceitar); pg.set_viewport_size({'width': 1366, 'height': 900})
            pg.goto(F.BASE + '/novo/tools/arquivos/index.html?cli=c1&caso=k1')
            ok(F.esperar(pg, "document.querySelector('.ficha-proc') !== null", 20000), 'abre direto no processo')
            pg.click('#b-novo'); pg.click('.menu-ctx button:has-text("Enviar arquivos")'); pg.wait_for_selector('#e-arq', state='attached')
            pg.set_input_files('#e-arq', [contrato, laudo]); pg.click('#e-ok')
            achou = lambda q, t='ana', cli='': [x['id'] for x in (A.w('POST', '/textos/buscar', tok[t], json={'q': q, 'cli': cli}).json().get('itens') or [])]
            def esperar_com(pagina, cond, seg):
                # espera deixando o Playwright atender a página (F.ate dorme sem atender e o envio fica parado)
                for _ in range(seg):
                    try:
                        if cond(): return True
                    except Exception: pass
                    pagina.wait_for_timeout(1000)
                return False
            ok(esperar_com(pg, lambda: len(achou('locação')) == 1 and len(achou('pericial')) == 1, 180), 'ao enviar, o texto do PDF e do .txt é guardado sozinho (busca sem acento acha "locacao")')
            ok(len(achou('reaj')) == 1, 'última palavra pela metade também acha ("reaj" → reajuste)')
            ok(len(achou('locação', cli='c2')) == 0, 'filtro por cliente')
            pg.wait_for_timeout(800)
            pg.fill('#f-busca', 'imovel ficticio')
            ok(F.esperar(pg, "document.querySelectorAll('#res-conteudo .res-txt').length === 1 && document.querySelector('#res-conteudo mark') !== null", 15000),
               'busca dentro do cliente mostra "Dentro dos arquivos" com o trecho destacado', pg.inner_text('#principal')[-400:])
            pg.click('#res-conteudo .res-txt')
            ok(F.esperar(pg, "document.getElementById('painel').classList.contains('aberto') && document.querySelector('#painel .tit b').innerText.includes('contrato')"), 'clicar no resultado abre no painel')
            pg.keyboard.press('Escape')
            pg.fill('#f-busca', '')
            pg.fill('#busca-geral', 'pericial')
            ok(F.esperar(pg, "document.querySelector('#sugest .conteudo') !== null", 8000), 'busca do topo oferece "Procurar dentro dos arquivos"', pg.inner_text('#sugest'))
            pg.dispatch_event('#sugest .conteudo', 'mousedown')
            ok(F.esperar(pg, "document.querySelectorAll('.res-txt').length === 1 && document.querySelector('.res-txt').innerText.includes('Maria Fictícia')", 15000),
               'resultado de todos os clientes, com o cliente e o trecho', pg.inner_text('#principal')[:400])
            if A.FOTOS: pg.screenshot(path=os.path.join(A.FOTOS, 'arq-7-conteudo.png'))
            ctx.close()

            print('\n[Admin: ler os PDFs antigos e repetidos]')
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'chefe@exemplo.test').close()
            po = ctx.new_page(); po.on('dialog', F.aceitar); po.set_viewport_size({'width': 1366, 'height': 900})
            po.goto(F.BASE + '/novo/tools/arquivos/organizar.html')
            F.esperar(po, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000)
            po.click('#b-ler')
            ok(F.esperar(po, "document.getElementById('tx-resumo').innerText.includes('faltam')", 20000), 'mostra quantos PDFs faltam ler', po.inner_text('#tx-resumo'))
            ok('5' in po.inner_text('#tx-resumo').split('faltam')[0].split('·')[-1], 'faltam os 5 antigos (os 2 enviados pela tela já foram)', po.inner_text('#tx-resumo'))
            ctx.set_offline(True)
            po.click('#b-tx')
            ok(F.esperar(po, "document.getElementById('log-tx').innerText.includes('esperando a internet')", 20000), 'sem internet: avisa e espera', po.inner_text('#log-tx'))
            po.wait_for_timeout(3000)
            ctx.set_offline(False)
            ok(F.esperar(po, "document.getElementById('log-tx').innerText.includes('Pronto')", 90000), 'internet volta: continua e lê os PDFs antigos', po.inner_text('#log-tx'))
            ok('4 lidos' in po.inner_text('#log-tx') and '0 com erro' in po.inner_text('#log-tx'), 'nenhum ficou perdido por causa da queda', po.inner_text('#log-tx'))
            ok('1 que não abrem' in po.inner_text('#log-tx'), 'PDF danificado conta como "não abre" (não como erro) e não volta para a fila', po.inner_text('#log-tx'))
            ok(len(achou('usucapiao')) == 1, 'PDF antigo agora aparece na busca')
            ok(F.esperar(po, "document.getElementById('b-tx').disabled", 10000), 'sem mais nada para ler')
            po.click('#b-dup')
            ok(F.esperar(po, "document.querySelectorAll('.grupo').length === 1", 20000), 'acha 1 grupo de repetidos', po.inner_text('#log-dup'))
            marc = po.evaluate("[...document.querySelectorAll('.grupo input')].map(c => [c.closest('label').innerText.replace(/\\s+/g,' '), c.checked, c.disabled])")
            ok(len(marc) == 3 and marc[0][2] and 'FICA' in marc[0][0] and 'Prc-5' in marc[0][0], 'fica o que está dentro do processo', marc)
            ok(any('(1)' in m[0] and m[1] for m in marc) and any('copia' in m[0] and not m[1] for m in marc), 'cópia do mesmo cliente marcada; a de outro cliente não', marc)
            if A.FOTOS: po.screenshot(path=os.path.join(A.FOTOS, 'arq-8-repetidos.png'), full_page=True)
            po.click('#b-dup-lixo')
            ok(F.ate(lambda: F.ler('arquivos/v3').get('excluido') is True, 20), 'a cópia marcada vai para a lixeira')
            ok(F.ler('arquivos/v2').get('excluido') is False and F.ler('arquivos/v4').get('excluido') is False, 'as outras ficam')
            ok(F.esperar(po, "document.getElementById('log-dup').innerText.includes('Pronto: 1')", 10000), 'aviso de pronto', po.inner_text('#log-dup'))
            ctx.close()
            b.close()

        r = A.w('POST', '/textos/gravar', tok['chefe'], json={'id': 'v1', 'k': k_ant, 'nome': 'sentenca.pdf', 'texto': 'Texto relido com embargos de terceiro'})
        ok(r.ok and len(achou('usucapiao')) == 0 and len(achou('embargos')) == 1, 'reler o mesmo arquivo troca o texto antigo (sem duplicar)', r.text)
        r = A.w('POST', '/textos/gravar', tok['chefe'], json={'id': 'v1', 'k': k_ant, 'nome': 'sentenca.pdf', 'texto': 'Terceira leitura com agravo'})
        ok(r.ok and len(achou('embargos')) == 0 and len(achou('agravo')) == 1, 'e de novo (apaga pelo número interno guardado)', r.text)
        r = A.w('POST', '/apagar', tok['chefe'], json={'k': k_ant})
        ok(r.ok and len(achou('agravo')) == 0, 'apagar de vez tira o texto da busca', r.text)
    finally:
        A.parar(proc)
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
