# -*- coding: utf-8 -*-
"""Aba "Petições" (tools/redacao): editor com várias pessoas ao mesmo tempo, no emulador. Pessoas, clientes e textos fictícios.

Cobre: acesso (só quem tem a aba; cliente nunca), criar petição ligada a cliente/processo, duas pessoas editando ao mesmo tempo
(texto converge, cursor e nome da outra pessoa), recarregar mantém o texto, estilos do escritório, colar do chat de IA (Markdown)
e do Word com números à mão, "Ajustar ao padrão", imagem colada, quebra de página que reinicia a numeração, comentários
(responder, resolver), versões (guardar, ver, restaurar), compactação das mudanças sem perder nada, lixeira.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/redacao.py"
"""
import base64, io, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []
FOTOS = os.environ.get('FOTOS')


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def id_token(email):
    r = requests.post(f'{F.AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
                      json={'email': email, 'password': F.SENHA, 'returnSecureToken': True})
    r.raise_for_status()
    return r.json()['idToken']


URL = F.BASE + '/tools/redacao/index.html'
PM = '#conteudo .ProseMirror'


def abrir_aba(ctx, email):
    pg = F.entrar(ctx, email); pg.close()
    pg = ctx.new_page(); pg.on('dialog', F.aceitar)
    pg.goto(URL)
    return pg


def texto(pg):
    # texto do documento sem os rótulos de cursor das outras pessoas (e sem o maiúsculo do CSS)
    return pg.evaluate(f"""(function(){{ const e = document.querySelector('{PM}'); if (!e) return '';
        const c = e.cloneNode(true); c.querySelectorAll('.collaboration-cursor__caret').forEach(function(x){{ x.remove(); }});
        return Array.from(c.children).map(function(x){{ return x.textContent; }}).join(' | '); }})()""")


def estilos(pg):
    return pg.evaluate(f"""Array.from(document.querySelectorAll('{PM} > *')).map(function(e){{
        return [e.tagName.toLowerCase() + (e.dataset.estilo ? ':' + e.dataset.estilo : '') + (e.dataset.reiniciar ? ':' + e.dataset.reiniciar : ''), e.textContent]; }})""")


def colar(pg, dados, tipo='text/plain'):
    pg.evaluate("""([d, t]) => { const dt = new DataTransfer(); dt.setData(t, d);
        document.querySelector('#conteudo .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }""", [dados, tipo])


def colar_imagem(pg, b64png):
    pg.evaluate("""(b) => { const bin = atob(b), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const dt = new DataTransfer(); dt.items.add(new File([u], 'print.png', { type: 'image/png' }));
        document.querySelector('#conteudo .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }""", b64png)


def no_fim(pg):
    pg.click(PM); pg.keyboard.press('Control+End')


def estilo(pg, v):
    pg.select_option('#estilo', v)


PNG = base64.b64encode(bytes.fromhex('89504e470d0a1a0a0000000d4948445200000002000000020802000000fdd49a730000001649444154789c63f8cfc0f01f0418c0c0c0f01f0003f90bf5e1d3b2fb0000000049454e44ae426082')).decode()


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto', 'cli')}
    pessoas = {'chefe': ('Chefe Fictício', 'admin', []), 'ana': ('Ana Fictícia', 'membro', ['redacao']),
               'beto': ('Beto Fictício', 'membro', ['arquivos']), 'cli': ('Cliente Fictício', 'cliente', ['redacao'])}
    for k, (nome, role, tabs) in pessoas.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/astc_111', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': '50012345620268130702', 'titulo': 'Cobrança', 'contraria': 'Banco Fictício', 'clientes': ['astc_111']})

    print('\n[regras]')
    for k, espera in (('cli', 403), ('beto', 403), ('ana', 200)):
        r = requests.post(f'{F.DOCS}:runQuery', headers={'Authorization': 'Bearer ' + id_token(f'{k}@exemplo.test')},
                          json={'structuredQuery': {'from': [{'collectionId': 'peticoes'}]}})
        ok(r.status_code == espera, f'{k} lista petições: {espera}', r.status_code)
    r = requests.post(f'{F.DOCS}/peticoes', headers={'Authorization': 'Bearer ' + id_token('ana@exemplo.test')},
                      json={'fields': {'titulo': {'stringValue': 'x'}, 'criadoPor': {'stringValue': U['chefe']}, 'excluido': {'booleanValue': False}}})
    ok(r.status_code == 403, 'não cria petição em nome de outra pessoa', r.status_code)

    srv = F.subir_site()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            print('\n[acesso]')
            for k, msg in (('beto', 'não está liberada'), ('cli', 'não está liberada')):
                c = F.novo_contexto(b); pg = abrir_aba(c, f'{k}@exemplo.test')
                ok(F.esperar(pg, f"document.getElementById('gate').innerText.includes('{msg}')", 20000), f'{k} não usa a aba', pg.inner_text('#gate'))
                c.close()

            print('\n[criar e editar]')
            cc = F.novo_contexto(b); pg = abrir_aba(cc, 'chefe@exemplo.test')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'admin abre a aba', pg.inner_text('#gate'))
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('b-aba')).display !== 'none'", 10000), 'admin vê "Registrar aba no menu"')
            pg.click('#b-nova')
            pg.fill('#n-tit', 'Contestação — Maria x Banco')
            pg.fill('#n-cli', 'maria')
            F.esperar(pg, "document.querySelector('#n-sugs [data-c]') !== null", 10000)
            pg.click('#n-sugs [data-c]')
            pg.select_option('#n-caso', 'k1')
            pg.click('#n-ok')
            ok(F.esperar(pg, "document.querySelector('#conteudo .ProseMirror') !== null && location.search.includes('id=')", 20000), 'criou e abriu o editor (com ?id= no endereço)')
            pid = pg.evaluate("new URLSearchParams(location.search).get('id')")
            onde = pg.inner_text('#onde')
            ok('Maria Fictícia da Silva' in onde and 'Prc-5' in onde, 'petição ligada ao cliente e ao processo', onde)

            # texto com os estilos do escritório
            pg.click(PM)
            estilo(pg, 'p:ender'); pg.keyboard.type('Excelentíssimo Senhor Juiz de Direito da 1ª Vara Cível')
            pg.keyboard.press('Enter'); estilo(pg, 'h:1'); pg.keyboard.type('Contestação')
            pg.keyboard.press('Enter'); estilo(pg, 'h:2'); pg.keyboard.type('Dos fatos')
            pg.keyboard.press('Enter'); estilo(pg, 'p:corpo'); pg.keyboard.type('A autora alega fatos que não ocorreram.')
            pg.keyboard.press('Enter'); pg.keyboard.type('O contrato foi cumprido integralmente.')
            pg.keyboard.press('Enter'); estilo(pg, 'h:2'); pg.keyboard.type('Dos pedidos')
            pg.keyboard.press('Enter'); estilo(pg, 'p:alinea'); pg.keyboard.type('a improcedência dos pedidos;')
            pg.keyboard.press('Enter'); pg.keyboard.type('a condenação em honorários.')
            pg.keyboard.press('Enter'); pg.keyboard.press('Enter')   # Enter em pedido vazio volta ao parágrafo numerado
            pg.keyboard.type('Último parágrafo.')
            e = estilos(pg)
            tipos = [x[0] for x in e]
            ok(tipos[:9] == ['p:ender', 'h1', 'h2', 'p:corpo', 'p:corpo', 'h2', 'p:alinea', 'p:alinea', 'p:corpo'], 'estilos: endereçamento, título, seções, numerados, pedidos; Enter no pedido vazio volta ao numerado', tipos)
            ok(F.esperar(pg, "document.getElementById('salvo').textContent === 'Tudo salvo'", 15000), 'mostra "Tudo salvo"', pg.inner_text('#salvo'))
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'red-1-editor.png'), full_page=True)

            print('\n[duas pessoas ao mesmo tempo]')
            ca = F.novo_contexto(b); pa = abrir_aba(ca, 'ana@exemplo.test')
            F.esperar(pa, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            ok(F.esperar(pa, "document.querySelector('.pet') !== null", 15000), 'Ana vê a petição na lista')
            pa.click('.pet')
            ok(F.esperar(pa, "(document.querySelector('#conteudo .ProseMirror') || {}).innerText && document.querySelector('#conteudo .ProseMirror').innerText.includes('Último parágrafo')", 20000),
               'Ana abre e vê o texto do Chefe', texto(pa)[:200])
            pa.click(PM); pa.keyboard.press('Control+End'); pa.keyboard.press('Enter'); pa.keyboard.type('Texto escrito pela Ana.')
            pg.click(PM); pg.keyboard.press('Control+Home'); pg.keyboard.press('End'); pg.keyboard.type(' de Uberlândia')
            ok(F.esperar(pg, "document.querySelector('#conteudo .ProseMirror').innerText.includes('Texto escrito pela Ana.')", 15000), 'Chefe vê o que a Ana escreve')
            ok(F.esperar(pa, "document.querySelector('#conteudo .ProseMirror').textContent.includes(' de Uberlândia')", 15000), 'Ana vê o que o Chefe escreve')
            pa.wait_for_timeout(1500)
            ok(texto(pg) == texto(pa), 'o texto fica igual nas duas telas', (texto(pg)[-120:], texto(pa)[-120:]))
            ok(F.esperar(pg, "Array.from(document.querySelectorAll('.pessoa')).some(function(e){ return e.title.includes('Ana Fictícia'); })", 15000), 'Chefe vê que a Ana está editando')
            ok(F.esperar(pg, "Array.from(document.querySelectorAll('.collaboration-cursor__label')).some(function(e){ return e.textContent === 'Ana Fictícia'; })", 15000),
               'cursor da Ana aparece com o nome dela na tela do Chefe')
            if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'red-2-juntos.png'), full_page=False)

            print('\n[colar e ajustar ao padrão]')
            no_fim(pg); pg.keyboard.press('Enter')
            colar(pg, '## DOS DANOS MORAIS\n1. O **dano** não foi comprovado.\n2. Não há nexo causal.\na) o afastamento do dano;\nNestes Termos,\nPede deferimento.')
            pg.wait_for_timeout(600)
            e = estilos(pg)[-7:]
            ok([x[0] for x in e[-6:]] == ['h2', 'p:corpo', 'p:corpo', 'p:alinea', 'p:centro', 'p:centro'],
               'colar do chat de IA: título, numerados sem o "1." escrito, pedido e fecho', e)
            ok(any(x[1] == 'O dano não foi comprovado.' for x in e) and pg.evaluate(f"!!document.querySelector('{PM} strong')"), 'número escrito à mão sai e o negrito fica', e)
            no_fim(pg); pg.keyboard.press('Enter')
            colar(pg, '<p>3. Parágrafo vindo do Word.</p><p>b) pedido do Word;</p><p>III – DA PROVA</p>', 'text/html')
            pg.wait_for_timeout(600)
            e2 = [x for x in estilos(pg) if x[1] in ('Parágrafo vindo do Word.', 'pedido do Word;', 'DA PROVA')]
            ok([x[0] for x in e2] == ['p:corpo', 'p:alinea', 'h2'], 'colar do Word: número, alínea e seção romana viram o padrão', estilos(pg)[-4:])
            ok(F.esperar(pa, "document.querySelector('#conteudo .ProseMirror').innerText.includes('Parágrafo vindo do Word.')", 15000), 'o colado aparece para a Ana')

            print('\n[imagem e quebra de página]')
            no_fim(pg); pg.keyboard.press('Enter'); colar_imagem(pg, PNG)
            ok(F.esperar(pa, "document.querySelector('#conteudo .ProseMirror img[src^=\"data:image\"]') !== null", 15000), 'imagem colada aparece nas duas telas')
            no_fim(pg); pg.click('[data-c="quebra-reinicia"]'); pg.keyboard.type('Razões do recurso.')
            ok(F.esperar(pa, "document.querySelector('#conteudo .quebra[data-reiniciar=\"true\"]') !== null", 15000), 'quebra de página com numeração recomeçando')

            print('\n[comentários]')
            pg.click(PM); pg.keyboard.press('Control+Home'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown'); pg.keyboard.press('ArrowDown')
            pg.keyboard.press('Home'); pg.keyboard.press('Shift+End')
            pg.click('[data-c="comentar"]')
            F.esperar(pg, "document.getElementById('c-txt') !== null", 5000)
            pg.fill('#c-txt', 'Confirmar a data do contrato.')
            pg.click('#c-ok')
            ok(F.esperar(pa, "Array.from(document.querySelectorAll('#lista-coms .com')).some(function(e){ return e.innerText.includes('Confirmar a data'); })", 15000), 'Ana vê o comentário')
            ok(F.esperar(pa, "document.querySelector('#conteudo .coment') !== null", 15000), 'trecho comentado marcado na tela da Ana')
            pa.fill('#lista-coms textarea', 'Confirmado: 10/03.')
            pa.click('#lista-coms [data-responder]')
            ok(F.esperar(pg, "document.getElementById('lista-coms').innerText.includes('Confirmado: 10/03.')", 15000), 'resposta da Ana aparece para o Chefe')
            pg.click('#lista-coms [data-resolver]')
            ok(F.esperar(pa, "document.querySelector('#conteudo .coment') === null && !document.getElementById('lista-coms').innerText.includes('Confirmar a data')", 15000),
               'resolver tira a marca e esconde o comentário nas duas telas')

            print('\n[versões]')
            antes = texto(pg)
            pg.click('[data-c="versao"]'); pg.fill('#v-nome', 'Antes da revisão'); pg.click('#v-ok')
            ok(F.esperar(pg, "document.getElementById('lista-vers').innerText.includes('Antes da revisão')", 15000), 'versão com nome guardada')
            no_fim(pg); pg.keyboard.press('Enter'); pg.keyboard.type('Trecho que vai ser desfeito pela versão.')
            F.esperar(pa, "document.querySelector('#conteudo .ProseMirror').innerText.includes('Trecho que vai ser desfeito')", 15000)
            pg.click('#lista-vers [data-ver]')
            ok(F.esperar(pg, "document.querySelector('.prev') && document.querySelector('.prev').innerText.includes('Texto escrito pela Ana.')", 10000), '"Ver" mostra a versão')
            pg.click('#pv-rest')
            ok(F.esperar(pa, "!document.querySelector('#conteudo .ProseMirror').innerText.includes('Trecho que vai ser desfeito')", 15000), 'restaurar volta o texto também na tela da Ana')
            pg.wait_for_timeout(1200)
            ok(texto(pg) == antes, 'texto restaurado igual ao da versão', (texto(pg)[-150:], antes[-150:]))
            ok(F.esperar(pg, "document.getElementById('lista-vers').innerText.includes('Antes de restaurar')", 15000), 'o texto de antes de restaurar fica guardado como versão')

            print('\n[recarregar e compactar]')
            pg.wait_for_timeout(1500)
            n_antes = len(F.listar(f'peticoes/{pid}/mudancas'))
            pg.evaluate("window.__redacao.atual().prov._talvezCompactar(true)")
            ok(F.ate(lambda: len(F.listar(f'peticoes/{pid}/mudancas')) < n_antes and len(F.listar(f'peticoes/{pid}/estado')) >= 1, 20),
               'compactação: mudanças viram uma foto', (n_antes, len(F.listar(f'peticoes/{pid}/mudancas'))))
            pa.click(PM); pa.keyboard.press('Control+End'); pa.keyboard.press('Enter'); pa.keyboard.type('Depois da compactação.')
            ok(F.esperar(pg, "document.querySelector('#conteudo .ProseMirror').innerText.includes('Depois da compactação.')", 15000), 'continua sincronizando depois de compactar')
            pa.wait_for_timeout(1500)
            final = texto(pa)
            pg.reload()
            ok(F.esperar(pg, "document.querySelector('#conteudo .ProseMirror') && document.querySelector('#conteudo .ProseMirror').innerText.includes('Depois da compactação.')", 20000),
               'recarregar a página traz o texto inteiro')
            pg.wait_for_timeout(800)
            ok(texto(pg) == final, 'nada se perdeu ao recarregar', (texto(pg)[-100:], final[-100:]))
            c3 = F.novo_contexto(b); p3 = abrir_aba(c3, 'chefe@exemplo.test')
            p3.goto(URL + '?id=' + pid)
            ok(F.esperar(p3, "document.querySelector('#conteudo .ProseMirror') && document.querySelector('#conteudo .ProseMirror').innerText.includes('Depois da compactação.')", 20000) and texto(p3) == final,
               'abrir de outro computador depois da compactação traz tudo')
            c3.close()

            print('\n[lixeira]')
            pa.click('#b-voltar')
            F.esperar(pa, "document.querySelector('.pet [data-lix]') !== null", 10000)
            pa.click('.pet [data-lix]')
            ok(F.esperar(pg, "document.getElementById('salvo') && document.getElementById('v-lista').style.display === ''", 15000), 'quem está com ela aberta volta para a lista quando vai para a lixeira')
            ok(F.esperar(pa, "document.getElementById('lista').innerText.includes('Nenhuma') || !document.getElementById('lista').innerText.includes('Contestação')", 10000), 'some da lista')
            pg.select_option('#filtro', 'lixeira')
            F.esperar(pg, "document.querySelector('[data-rest]') !== null", 10000)
            pg.click('[data-rest]')
            ok(F.esperar(pa, "document.getElementById('lista').innerText.includes('Contestação')", 15000), 'admin restaura da lixeira')
            ca.close(); cc.close(); b.close()
    finally:
        srv.shutdown()

    erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and 'redacao' in c)]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  - ' + f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
