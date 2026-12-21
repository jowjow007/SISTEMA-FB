# -*- coding: utf-8 -*-
"""v400: Organizar > 7. Ligar ao processo o que ficou solto nas pastas (pela pasta e pela parte contrária no texto).
Worker local (wrangler dev) com R2 e D1 simulados; pessoas, clientes, processos e textos fictícios.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_soltos.py"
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


def main():
    estado = tempfile.mkdtemp(prefix='r2-sol-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
    for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['arquivos'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_clientes/c2', {'nome': 'Empresa Exemplo Ltda', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'titulo': 'Rescisão de contrato', 'contraria': 'Construtora Fictícia Alfa Ltda', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k2', {'tipo': 'processo', 'seq': 6, 'titulo': 'Revisional', 'contraria': 'Banco Fictício S/A', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k3', {'tipo': 'processo', 'seq': 7, 'titulo': 'IPTU', 'contraria': 'Município de Uberlândia', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k4', {'tipo': 'processo', 'seq': 8, 'titulo': 'Cobrança', 'contraria': 'Construtora Fictícia Alfa', 'clientes': ['c2']})

    srv = F.subir_site()
    proc = A.subir_worker(estado)
    try:
        tok = {k: A.id_token(f'{k}@exemplo.test') for k in ('chefe', 'ana')}

        def arq(i, cli, texto, pasta='', caso=''):
            k = 'c/%s/%s/outros/20261201-1000%02d-abcde%d-%s' % (cli, caso or 'geral', i, i % 10, 'doc%d.pdf' % i)
            rr = A.w('POST', '/enviar?k=' + urllib.parse.quote(k), tok['chefe'], data=b'%PDF-1.4 ficticio ' + str(i).encode(), headers={'Content-Type': 'application/pdf'}); assert rr.ok, rr.text
            F.gravar('arquivos/f%d' % i, {'chave': k, 'nome': 'doc%d.pdf' % i, 'tamanho': 20, 'tipo': 'application/pdf', 'clienteId': cli, 'clienteNome': 'x', 'casoId': caso, 'casoTitulo': '',
                     'categoria': 'outros', 'obs': '', 'enviadoPor': U['chefe'], 'enviadoPorNome': 'Chefe Fictício', 'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'},
                     'excluido': False, 'origem': 'portal', 'pasta': pasta})
            if texto is not None:
                rr = A.w('POST', '/textos/gravar', tok['chefe'], json={'id': 'f%d' % i, 'k': k, 'nome': 'doc%d.pdf' % i, 'texto': texto}); assert rr.ok, rr.text

        arq(1, 'c1', 'Peticao inicial.', 'Ação Alfa', caso='k1')
        arq(2, 'c1', 'Contestacao.', 'Ação Alfa', caso='k1')
        arq(3, 'c1', None, 'Ação Alfa')                                                       # sem texto: só a pasta (forte)
        arq(4, 'c1', 'Foto do imovel.', 'Ação Alfa/Fotos')                                     # subpasta: pasta de cima (forte)
        arq(5, 'c1', 'RG da cliente.', 'Documentos')                                          # pasta genérica (conferir)
        arq(6, 'c1', 'Procuracao.', 'Documentos', caso='k1')
        arq(7, 'c1', 'Contrato com a CONSTRUTORA FICTICIA ALFA LTDA assinado.', '')           # texto cita a parte (forte)
        arq(8, 'c1', 'Extrato do Banco Ficticio S.A. do mes.', '')                            # banco: conferir
        arq(9, 'c1', 'Residente no municipio de Uberlandia.', '')                             # órgão público: não usa
        arq(10, 'c1', 'Boleto do Banco Ficticio.', 'Ação Alfa')                               # pasta k1 x texto k2: discordam
        arq(11, 'c1', 'Construtora Ficticia Alfa e Banco Ficticio no mesmo texto.', '')       # cita os dois: de fora
        arq(12, 'c2', 'Notificacao a Construtora Ficticia Alfa.', '')                         # outro cliente: vai para o processo dele

        print('\n[Worker]')
        r = A.w('POST', '/textos/termos', tok['ana'], json={'itens': [{'k': 'x', 'frase': 'construtora ficticia alfa', 'clis': ['c1']}]})
        ok(r.status_code == 403, 'membro não usa a procura por frase (só o administrador)', r.text)
        r = A.w('POST', '/textos/termos', tok['chefe'], json={'itens': [{'k': 'a', 'frase': 'Construtora Fictícia Alfa', 'clis': ['c1']}, {'k': 'b', 'frase': 'construtora ficticia alfa', 'clis': ['c2']},
                                                                    {'k': 'c', 'frase': 'abc', 'clis': ['c1']}, {'k': 'd', 'frase': 'banco ficticio', 'clis': ['../x']}]})
        it = {x['k']: sorted(x['ids']) for x in r.json().get('itens', [])}
        ok(it.get('a') == ['f11', 'f7'] and it.get('b') == ['f12'], 'acha a frase sem acento e só nos arquivos do cliente pedido', it)
        ok(it.get('c') == [] and it.get('d') == [], 'frase curta demais ou cliente inválido: nada', it)

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            print('\n[Admin: Organizar > 7]')
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'chefe@exemplo.test').close()
            po = ctx.new_page(); po.on('dialog', F.aceitar); po.set_viewport_size({'width': 1366, 'height': 900})
            po.goto(F.BASE + '/tools/arquivos/organizar.html')
            F.esperar(po, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000)
            po.click('#b-ler')
            ok(F.esperar(po, "document.getElementById('passo7').style.display === ''", 20000), 'aparece o passo 7 depois de ler')
            po.click('#b-sol')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('Pronto')", 30000), 'procura e termina', po.inner_text('#log-sol'))
            lg = po.inner_text('#log-sol')
            ok('4 têm sinal forte' in lg and '2 têm um sinal só para conferir' in lg and '1 têm sinais que discordam' in lg and '1 citam partes contrárias de vários' in lg, 'conta: 4 fortes, 2 para conferir, 1 discorda, 1 cita vários', lg)
            linhas = po.evaluate("[...document.querySelectorAll('#sol-linhas tr')].map(t => [t.innerText.replace(/\\s+/g,' '), t.querySelector('.m').checked, t.querySelector('.c').value])")
            ok(any('Ação Alfa' in l[0] and 'Fotos' not in l[0] and 'forte' in l[0] and l[1] and l[2] == 'k1' and '2 arquivo(s)' in l[0] for l in linhas), 'mesma pasta com 2 no processo: forte, marcada', linhas)
            ok(any('Ação Alfa/Fotos' in l[0] and l[1] and l[2] == 'k1' and 'a pasta "Ação Alfa"' in l[0] for l in linhas), 'subpasta usa a pasta de cima', linhas)
            ok(any('Documentos' in l[0] and not l[1] and l[2] == 'k1' and 'genérica' in l[0] for l in linhas), 'pasta genérica: para conferir', linhas)
            ok(any('direto no cliente' in l[0] and 'Maria' in l[0] and l[1] and l[2] == 'k1' and 'CONSTRUTORA' in l[0].upper() for l in linhas), 'texto cita a parte contrária: forte', linhas)
            ok(any('Banco' in l[0] and 'extrato' in l[0] and not l[1] and l[2] == 'k2' for l in linhas), 'parte contrária banco: para conferir', linhas)
            ok(any('escolha' in l[0] and not l[1] and l[2] == '' for l in linhas), 'pasta e texto discordam: para escolher', linhas)
            ok(any('Empresa' in l[0] and l[1] and l[2] == 'k4' for l in linhas), 'na Empresa vai para o processo da Empresa', linhas)
            ok(not any('doc9.pdf' in l[0] for l in linhas), 'Município (órgão público) não é usado como sinal', linhas)
            if A.FOTOS: po.screenshot(path=os.path.join(A.FOTOS, 'arq-10-soltos.png'), full_page=True)
            po.select_option('#f-sol-tipo', 'escolha')
            ok(po.evaluate("document.querySelectorAll('#sol-linhas tr').length") == 1, 'filtro "Sinais que discordam"')
            po.select_option('#f-sol-tipo', '')
            po.click('#b-sol-aplicar')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('4 arquivos ligados')", 20000), 'liga os 4 marcados', po.inner_text('#log-sol'))
            f = {i: F.ler('arquivos/f%d' % i) for i in range(1, 13)}
            ok(f[3].get('casoId') == 'k1' and f[3].get('pasta') == 'Ação Alfa' and f[4].get('casoId') == 'k1' and f[4].get('pasta') == 'Ação Alfa/Fotos', 'f3/f4 no processo, mantendo a pasta', [f[3], f[4]])
            ok(f[7].get('casoId') == 'k1' and f[12].get('casoId') == 'k4' and 'Prc-8' in f[12].get('casoTitulo', ''), 'f7 no processo da Maria, f12 no da Empresa')
            ok(all(not f[i].get('casoId') for i in (5, 8, 9, 10, 11)), 'os desmarcados e os sem sinal não mudam')

            print('\n[Desfazer]')
            po.click('#b-desfazer')
            def volta():
                for _ in range(25):
                    if all(F.ler('arquivos/f%d' % i).get('casoId') == '' for i in (3, 4, 7, 12)): return True
                    po.wait_for_timeout(1000)
                return False
            ok(volta(), 'desfazer volta os 4 para fora do processo')
            ok(F.ler('arquivos/f1').get('casoId') == 'k1', 'e não mexe no que já estava no processo')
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
