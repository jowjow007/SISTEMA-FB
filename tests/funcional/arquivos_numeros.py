# -*- coding: utf-8 -*-
"""v388: Organizar > 6. Ligar arquivos aos processos pelo número do processo no texto.
Worker local (wrangler dev) com R2 e D1 simulados; pessoas, clientes, processos e textos fictícios.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_numeros.py"
"""
import io, os, shutil, sys, tempfile, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import arquivos as A   # noqa
from playwright.sync_api import sync_playwright  # noqa
import requests  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)

NA = '50012345620268130702'   # k1 (Maria) e k4 (Empresa: mesmo nº cadastrado nos dois clientes)
NB = '50099887720258130702'   # k2 (Maria)
NC = '10000011120248130702'   # k3 (Empresa)


def main():
    estado = tempfile.mkdtemp(prefix='r2-num-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
    for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['arquivos'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_clientes/c2', {'nome': 'Empresa Exemplo Ltda', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': NA, 'titulo': 'Ação de cobrança', 'contraria': 'Banco Fictício', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k2', {'tipo': 'processo', 'seq': 6, 'numero': NB, 'titulo': 'Embargos', 'contraria': 'Construtora Fictícia', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k3', {'tipo': 'processo', 'seq': 7, 'numero': NC, 'titulo': 'Despejo', 'contraria': 'Inquilino Fictício', 'clientes': ['c2']})
    F.gravar('agTeste_casos/k4', {'tipo': 'processo', 'seq': 8, 'numero': NA, 'titulo': 'Assistência', 'contraria': 'Banco Fictício', 'clientes': ['c2']})

    srv = F.subir_site()
    proc = A.subir_worker(estado)
    try:
        tok = {k: A.id_token(f'{k}@exemplo.test') for k in ('chefe', 'ana')}

        def arq(i, cli, texto, pasta=None, caso='', drive=False, nome=None):
            k = 'c/%s/%s/outros/20261201-1000%02d-abcde%d-%s' % (cli, caso or 'geral', i, i % 10, 'doc%d.pdf' % i)
            nome = nome or 'doc%d.pdf' % i
            rr = A.w('POST', '/enviar?k=' + urllib.parse.quote(k), tok['chefe'], data=b'%PDF-1.4 ficticio ' + str(i).encode(), headers={'Content-Type': 'application/pdf'}); assert rr.ok, rr.text
            d = {'chave': k, 'nome': nome, 'tamanho': 20, 'tipo': 'application/pdf', 'clienteId': cli, 'clienteNome': 'x', 'casoId': caso, 'casoTitulo': '',
                 'categoria': 'outros', 'obs': ('Do Drive: CLIENTE/%s/%s' % (pasta, nome)) if drive else '', 'enviadoPor': U['chefe'], 'enviadoPorNome': 'Chefe Fictício',
                 'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'}, 'excluido': False, 'origem': 'drive' if drive else 'portal'}
            if not drive: d['pasta'] = pasta or ''
            F.gravar('arquivos/f%d' % i, d)
            rr = A.w('POST', '/textos/gravar', tok['chefe'], json={'id': 'f%d' % i, 'k': k, 'nome': nome, 'texto': texto}); assert rr.ok, rr.text

        arq(1, 'c1', 'Intimacao nos autos n. 5001234-56.2026.8.13.0702 para manifestacao.', 'DOCUMENTOS', drive=True)
        arq(2, 'c1', 'Processo 50012345620268130702 escrito sem pontos.', 'DOCUMENTOS')
        arq(3, 'c1', 'Cita 5001234-56.2026.8.13.0702 e tambem 5009988-77.2025.8.13.0702 no mesmo texto.', '')
        arq(4, 'c1', 'Ja ligado a outro processo, mas cita 5001234-56.2026.8.13.0702.', '', caso='k2')
        arq(5, 'c2', 'Arquivo da Empresa citando processo da Maria 5009988-77.2025.8.13.0702.', 'Diversos')
        arq(6, 'c2', 'Peticao da Empresa no 5001234-56.2026.8.13.0702 como assistente.', 'Petições')
        arq(7, 'c1', 'Numero quase igual 5001234-56.2026.8.13.0703 nao deve ligar.', 'DOCUMENTOS')
        arq(8, 'c1', 'Texto sem numero de processo nenhum.', 'DOCUMENTOS')
        # v389: citam dois processos, mas dá para decidir
        arq(9, 'c1', 'Embargos 5009988-77.2025.8.13.0702 pag 1. Ref. ao principal 5001234-56.2026.8.13.0702. Pag 2 5009988-77.2025.8.13.0702 pag 3 5009988-77.2025.8.13.0702 pag 4 50099887720258130702', 'Decisões')
        arq(10, 'c1', 'Cita 5001234-56.2026.8.13.0702 e 5009988-77.2025.8.13.0702 uma vez cada.', 'Diversos', nome='5009988-77.2025.8.13.0702 - decisao.pdf')

        print('\n[Worker]')
        r = A.w('POST', '/textos/numeros', tok['ana'], json={'numeros': [NA]})
        ok(r.status_code == 403, 'membro não usa a procura por número (só o administrador)', r.text)
        r = A.w('POST', '/textos/numeros', tok['chefe'], json={'numeros': [NA, NB, NC, '123']})
        it = {x['n']: sorted(x['ids']) for x in r.json().get('itens', [])}
        ok(set(it.get(NA) or []) == {'f1', 'f2', 'f3', 'f4', 'f6', 'f9', 'f10'}, 'acha o nº com e sem pontuação (e não o quase igual)', it)
        ok(set(it.get(NB) or []) == {'f3', 'f5', 'f9', 'f10'} and it.get(NC) == [] and '123' not in it, 'outros números; número incompleto é ignorado', it)
        r = A.w('POST', '/textos/contar', tok['chefe'], json={'itens': [{'id': 'f9', 'numeros': [NA, NB]}]})
        ok(r.ok and r.json()['contagens'].get('f9') == {NA: 1, NB: 4}, 'conta as vezes de cada nº no texto (com e sem pontos)', r.text)
        ok(A.w('POST', '/textos/contar', tok['ana'], json={'itens': []}).status_code == 403, 'contagem só para o administrador')

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            print('\n[Admin: Organizar > 6]')
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'chefe@exemplo.test').close()
            po = ctx.new_page(); po.on('dialog', F.aceitar); po.set_viewport_size({'width': 1366, 'height': 900})
            po.goto(F.BASE + '/novo/tools/arquivos/organizar.html')
            F.esperar(po, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000)
            po.click('#b-ler')
            ok(F.esperar(po, "document.getElementById('passo6').style.display === ''", 20000), 'aparece o passo 6 depois de ler')
            po.click('#b-num')
            ok(F.esperar(po, "document.getElementById('log-num').innerText.includes('Pronto')", 30000), 'procura e termina', po.inner_text('#log-num'))
            lg = po.inner_text('#log-num')
            ok('3 arquivos citam um processo' in lg and ', 2 tiveram o processo escolhido' in lg and ' e 1 ficaram para você escolher' in lg, 'conta: 3 com um processo, 2 decididos, 1 para escolher', lg)
            ok('1 já estão em outro processo' in lg and '1 citam só processos de outro cliente' in lg, 'não mexe no já ligado nem cruza clientes', lg)
            linhas = po.evaluate("[...document.querySelectorAll('#num-linhas tr')].map(t => [t.innerText.replace(/\\s+/g,' '), t.querySelector('.m').checked, t.querySelector('.c').value])")
            ok(len(linhas) == 5, '5 linhas', linhas)
            ok(any('Decisões' in l[0] and l[1] and l[2] == 'k2' and 'provável' in l[0] and '4 vezes' in l[0] for l in linhas), 'o nº mais citado no texto decide (Embargos, 4 vezes contra 1)', linhas)
            ok(any('Diversos' in l[0] and 'Maria' in l[0] and l[1] and l[2] == 'k2' and 'nome do arquivo' in l[0] for l in linhas), 'o nº no nome do arquivo decide', linhas)
            ok(any('DOCUMENTOS' in l[0] and l[1] and l[2] == 'k1' and ' 2 ' in l[0] for l in linhas), 'Maria/DOCUMENTOS → Prc-5, 2 arquivos, marcada', linhas)
            ok(any('Empresa' in l[0] and l[1] and l[2] == 'k4' for l in linhas), 'na Empresa o mesmo nº vai para o cadastro da Empresa (Prc-8)', linhas)
            ok(any('escolha' in l[0] and not l[1] and l[2] == '' for l in linhas), 'citando dois processos: desmarcada, para escolher', linhas)
            if A.FOTOS: po.screenshot(path=os.path.join(A.FOTOS, 'arq-9-numeros.png'), full_page=True)
            # escolhe o segundo processo na linha com dois
            i = [n for n, l in enumerate(linhas) if 'escolha' in l[0]][0]
            po.select_option('#num-linhas tr:nth-child(%d) .c' % (i + 1), 'k2')
            ok(po.is_checked('#num-linhas tr:nth-child(%d) .m' % (i + 1)), 'escolher o processo marca a linha')
            po.click('#b-num-aplicar')
            ok(F.esperar(po, "document.getElementById('log-num').innerText.includes('6 arquivos ligados')", 20000), 'liga os 6', po.inner_text('#log-num'))
            f = {i: F.ler('arquivos/f%d' % i) for i in range(1, 9)}
            ok(f[1].get('casoId') == 'k1' and f[1].get('pasta') == 'DOCUMENTOS' and f[2].get('casoId') == 'k1', 'f1/f2 no processo, mantendo a pasta', [f[1], f[2]])
            ok(f[3].get('casoId') == 'k2' and f[6].get('casoId') == 'k4' and 'Prc-8' in f[6].get('casoTitulo', ''), 'f3 no escolhido, f6 no da Empresa', [f[3].get('casoId'), f[6].get('casoTitulo')])
            ok(F.ler('arquivos/f9').get('casoId') == 'k2' and F.ler('arquivos/f10').get('casoId') == 'k2', 'f9 e f10 no processo decidido')
            ok(f[4].get('casoId') == 'k2' and not f[5].get('casoId') and not f[7].get('casoId') and not f[8].get('casoId'), 'os outros não mudam')
            ok(F.esperar(po, "document.querySelectorAll('#num-linhas tr').length === 0", 5000), 'linhas aplicadas saem da lista')

            pa = ctx.new_page(); pa.set_viewport_size({'width': 1366, 'height': 900})
            pa.goto(F.BASE + '/novo/tools/arquivos/index.html?cli=c1')
            ok(F.esperar(pa, "[...document.querySelectorAll('.pasta.processo')].some(b => b.innerText.includes('2 arquivos'))", 20000), 'na aba Arquivos o processo da Maria aparece com os arquivos', pa.inner_text('#principal')[:400] if pa.query_selector('#principal') else '')
            pa.close()

            print('\n[Desfazer]')
            po.click('#b-desfazer')
            def volta():
                for _ in range(25):
                    a1, a3 = F.ler('arquivos/f1'), F.ler('arquivos/f3')
                    if not a1.get('casoId') and 'pasta' not in a1 and a3.get('casoId') == '': return True
                    po.wait_for_timeout(1000)   # F.ate dorme sem atender a página
                return False
            ok(volta(),
               'desfazer volta tudo (inclusive tira o campo pasta que não existia)', F.ler('arquivos/f1'))
            ok(F.ler('arquivos/f2').get('pasta') == 'DOCUMENTOS' and F.ler('arquivos/f4').get('casoId') == 'k2', 'e não mexe no resto')
            ctx.close(); b.close()
    finally:
        A.parar(proc)
        srv.shutdown()
        shutil.rmtree(estado, ignore_errors=True)

    erros = [c for c in F.console if '| ERRO |' in c]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
