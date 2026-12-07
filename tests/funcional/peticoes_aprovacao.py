# -*- coding: utf-8 -*-
"""Petições — fase 2: modo sugestão (como no Google Docs) e aprovação, no emulador. Pessoas e textos fictícios.

Cobre: enviar para aprovação (escolher qualquer pessoa da equipe; quem não tem a aba é recusado), aviso no sino do portal
e abrir a petição por ele, quem aprova entra já "Sugerindo", substituir/apagar/inserir viram sugestões com o nome de quem
sugeriu (e aparecem na hora para quem escreveu), desfazer, devolver para ajustes (com motivo), aceitar/rejeitar uma a uma,
reenviar, aprovar com sugestões pendentes ("aceitar todas e aprovar"), texto travado depois de aprovado (tela e regras),
reabrir, cancelar envio, regras (só quem aprova decide; transições inválidas), histórico.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/peticoes_aprovacao.py"
"""
import base64, io, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []
FOTOS = os.environ.get('FOTOS')
URL = F.BASE + '/tools/redacao/index.html'
PM = '#conteudo .ProseMirror'


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def id_token(email):
    r = requests.post(f'{F.AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
                      json={'email': email, 'password': F.SENHA, 'returnSecureToken': True})
    r.raise_for_status()
    return r.json()['idToken']


def abrir_aba(ctx, email):
    pg = F.entrar(ctx, email); pg.close()
    pg = ctx.new_page(); pg.on('dialog', F.aceitar)
    pg.goto(URL)
    F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
    return pg


def toast(pg, trecho, ms=8000):
    return F.esperar(pg, "[...document.querySelectorAll('.toast')].some(function(t){ return t.textContent.indexOf(%r) >= 0; })" % trecho, ms)


def texto(pg):
    return pg.evaluate(f"""(function(){{ const e = document.querySelector('{PM}'); if (!e) return '';
        const c = e.cloneNode(true); c.querySelectorAll('.collaboration-cursor__caret').forEach(function(x){{ x.remove(); }});
        return Array.from(c.children).map(function(x){{ return x.textContent; }}).join(' | '); }})()""")


def marcas(pg, cls):
    return pg.evaluate(f"Array.from(document.querySelectorAll('{PM} .{cls}')).map(function(e){{ return e.textContent; }}).join('|')")


def selecionar(pg, trecho):
    """seleciona a 1ª ocorrência do trecho no documento (pelo próprio editor)"""
    return pg.evaluate("""(t) => { const ed = window.__redacao.atual().ed; let a = -1;
        ed.state.doc.descendants(function(n, pos){ if (a >= 0 || !n.isText) return; const i = n.text.indexOf(t); if (i >= 0) a = pos + i; });
        if (a < 0) return false; ed.chain().focus().setTextSelection({ from: a, to: a + t.length }).run(); return true; }""", trecho)


def cursor_depois(pg, trecho):
    return pg.evaluate("""(t) => { const ed = window.__redacao.atual().ed; let a = -1;
        ed.state.doc.descendants(function(n, pos){ if (a >= 0 || !n.isText) return; const i = n.text.indexOf(t); if (i >= 0) a = pos + i + t.length; });
        if (a < 0) return false; ed.chain().focus().setTextSelection(a).run(); return true; }""", trecho)


def pet(id_):
    return F.ler(f'peticoes/{id_}') or {}


def avisos(para):
    return [d for _, d in F.listar('petAvisos') if d.get('para') == para]


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana', 'beto', 'caio')}
    pessoas = {'chefe': ('Chefe Fictício', 'admin', []), 'ana': ('Ana Fictícia', 'membro', ['redacao']),
               'beto': ('Beto Fictício', 'membro', ['redacao']), 'caio': ('Caio Fictício', 'membro', ['chat'])}
    for k, (nome, role, tabs) in pessoas.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': tabs, 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
        F.gravar(f'organograma/{U[k]}', {'displayName': nome, 'email': f'{k}@exemplo.test', 'deptoAtual': '', 'dataIngresso': ''})
    import re as _re
    for _cid in _re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
        for k in U: F.gravar(f'comunicadosCiencia/{_cid}_{U[k]}', {'uid': U[k], 'comunicadoId': _cid})
    F.gravar('tabs/redacao', {'label': 'Petições', 'url': 'tools/redacao/index.html', 'order': 57})
    F.gravar('tabs/chat', {'label': 'Chat', 'url': 'tools/chat/', 'order': 1})
    F.gravar('agTeste_clientes/astc_111', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    tok = {k: id_token(f'{k}@exemplo.test') for k in ('ana', 'beto')}

    srv = F.subir_site()
    try:
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ca = F.novo_contexto(b); pa = abrir_aba(ca, 'ana@exemplo.test')
            print('\n[Ana escreve e envia]')
            pa.click('#b-nova'); pa.fill('#n-tit', 'Contestação — teste de aprovação'); pa.click('#n-ok')
            F.esperar(pa, f"document.querySelector('{PM}') !== null && window.__redacao.atual() && window.__redacao.atual().ed", 20000)
            pid = [i for i, d in F.listar('peticoes')][0]
            pa.click(PM)
            pa.keyboard.type('O réu deve pagar a dívida.')
            pa.keyboard.press('Enter')
            pa.keyboard.type('Requer a procedência.')
            ok(F.esperar(pa, "document.querySelector('#st-atual') && document.querySelector('#st-atual').textContent === 'Rascunho'"), 'situação: Rascunho')
            ok(pa.inner_text('#b-modo').strip().endswith('Editando'), 'quem escreve começa em "Editando"')
            pa.wait_for_timeout(800)
            pa.click('[data-fluxo="enviar"]')
            F.esperar(pa, "document.querySelectorAll('#ap-lista input').length > 0", 10000)
            nomes = pa.evaluate("[...document.querySelectorAll('#ap-lista label')].map(function(l){ return l.textContent.trim(); }).join(',')")
            ok(nomes == 'Beto Fictício,Caio Fictício,Chefe Fictício', 'lista de aprovadores = equipe do organograma, sem a própria pessoa', nomes)
            pa.fill('#ap-busca', 'cai')
            ok(pa.evaluate("document.querySelectorAll('#ap-lista input').length") == 1, 'busca filtra pelo nome')
            pa.check('#ap-lista input'); pa.click('#ap-ok')
            ok(toast(pa, 'sem permissão'), 'quem não tem a aba Petições não pode ser aprovador')
            ok(pet(pid).get('status') in (None, 'rascunho'), 'continua rascunho')
            pa.fill('#ap-busca', '')
            pa.check('#ap-lista input[value="%s"]' % U['beto'])
            pa.fill('#ap-msg', 'Prazo amanhã, olhar os pedidos')
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'ap-1-enviar.png'))
            pa.click('#ap-ok')
            ok(F.ate(lambda: pet(pid).get('status') == 'revisao'), 'enviada: Em aprovação', pet(pid).get('status'))
            d = pet(pid)
            ok(d.get('aprovadorUid') == U['beto'] and d.get('aprovadorNome') == 'Beto Fictício' and d.get('enviadoPor') == U['ana'] and d.get('mensagem') == 'Prazo amanhã, olhar os pedidos',
               'aprovador, quem enviou e mensagem gravados', d)
            ok(F.ate(lambda: len(avisos(U['beto'])) == 1) and avisos(U['beto'])[0].get('tipo') == 'revisao', 'aviso para o Beto', avisos(U['beto']))
            ok(F.esperar(pa, "document.querySelector('#st-atual').textContent.indexOf('Beto') > 0") and 'Prazo amanhã' in pa.inner_text('#faixa'), 'faixa mostra para quem foi e a mensagem')
            ok(pa.query_selector('[data-fluxo="cancelar"]') is not None and pa.query_selector('[data-fluxo="aprovar"]') is None, 'quem enviou pode cancelar, não aprovar')

            print('\n[regras]')
            r = requests.patch(f'{F.DOCS}/peticoes/{pid}?updateMask.fieldPaths=status&updateMask.fieldPaths=decididoPor&updateMask.fieldPaths=decididoEm',
                               headers={'Authorization': 'Bearer ' + tok['ana']},
                               json={'fields': {'status': {'stringValue': 'aprovada'}, 'decididoPor': {'stringValue': U['ana']}, 'decididoEm': {'timestampValue': '2026-12-06T12:00:00Z'}}})
            ok(r.status_code == 403, 'quem enviou não aprova a própria petição', r.status_code)
            r = requests.patch(f'{F.DOCS}/peticoes/{pid}?updateMask.fieldPaths=aprovadorUid', headers={'Authorization': 'Bearer ' + tok['ana']},
                               json={'fields': {'aprovadorUid': {'stringValue': U['ana']}}})
            ok(r.status_code == 403, 'não troca o aprovador sem reenviar', r.status_code)

            print('\n[Beto: sino do portal e sugestões]')
            cb = F.novo_contexto(b)
            portal = F.entrar(cb, 'beto@exemplo.test')
            F.esperar(portal, "document.getElementById('app-screen').style.display === 'flex'", 25000); portal.wait_for_timeout(2500); F.dar_ciencia(portal); portal.wait_for_timeout(800)
            ok(F.esperar(portal, "document.getElementById('mencoes-qtd') && document.getElementById('mencoes-qtd').textContent === '1'", 20000), 'sino do Beto mostra 1 aviso',
               portal.evaluate("(document.getElementById('mencoes-qtd')||{}).textContent"))
            portal.click('#mencoes-btn')
            ok(F.esperar(portal, "document.querySelector('[data-pet]') !== null", 8000) and 'enviou uma petição para você aprovar' in portal.inner_text('#mencoes-dropdown'), 'aviso diz o que é')
            if FOTOS: portal.screenshot(path=os.path.join(FOTOS, 'ap-2-sino.png'))
            portal.click('[data-pet]')
            fr = None
            for _ in range(80):
                fr = next((f for f in portal.frames if '/tools/redacao/' in f.url), None)
                if fr:
                    try:
                        if fr.evaluate("!!(window.__redacao && window.__redacao.atual() && window.__redacao.atual().ed)"): break
                    except Exception: pass
                portal.wait_for_timeout(250)
            ok(fr is not None and 'réu deve pagar' in fr.evaluate(f"(document.querySelector('{PM}')||{{}}).textContent || ''"), 'tocar no aviso abre a petição na aba Petições')
            ok(F.ate(lambda: avisos(U['beto'])[0].get('lida') is True), 'aviso marcado como lido')
            portal.close()

            pb = cb.new_page(); pb.on('dialog', F.aceitar); pb.goto(URL)
            F.esperar(pb, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            ok(F.esperar(pb, "document.getElementById('op-aprovar').textContent.indexOf('(1)') > 0"), 'filtro "Aguardando minha aprovação (1)"')
            pb.select_option('#filtro', 'aprovar')
            ok(F.esperar(pb, "document.querySelectorAll('.pet').length === 1 && document.querySelector('.pet .st.revisao') !== null"), 'lista mostra a petição com a situação')
            pb.click('.pet')
            ok(F.esperar(pb, f"document.querySelector('{PM}') && document.querySelector('{PM}').textContent.indexOf('réu') >= 0", 20000), 'Beto abre a petição')
            ok(F.esperar(pb, "document.getElementById('b-modo').textContent.indexOf('Sugerindo') >= 0"), 'quem aprova entra já em "Sugerindo"')
            ok(pb.query_selector('[data-fluxo="aprovar"]') is not None and pb.query_selector('[data-fluxo="devolver"]') is not None, 'Beto vê Aprovar e Devolver')
            # substituir
            selecionar(pb, 'pagar'); pb.keyboard.type('indenizar')
            ok(F.esperar(pb, f"document.querySelector('{PM} .sug-del') && document.querySelector('{PM} .sug-ins')"), 'substituir vira exclusão + inserção')
            ok(marcas(pb, 'sug-del') == 'pagar' and marcas(pb, 'sug-ins') == 'indenizar', 'riscado "pagar", sublinhado "indenizar"', (marcas(pb, 'sug-del'), marcas(pb, 'sug-ins')))
            ok('indenizar' in texto(pb) and 'pagar' in texto(pb), 'nada saiu do texto')
            # apagar com Backspace
            cursor_depois(pb, 'O réu'); [pb.keyboard.press('Backspace') for _ in range(3)]
            pb.keyboard.type('autor')
            ok(F.esperar(pb, f"[...document.querySelectorAll('{PM} .sug-del')].map(function(e){{ return e.textContent; }}).join('|').indexOf('réu') >= 0"), 'Backspace risca em vez de apagar', marcas(pb, 'sug-del'))
            ok('autor' in marcas(pb, 'sug-ins') and pb.evaluate(f"document.querySelector('{PM}').textContent.indexOf('O autorréu') >= 0 || document.querySelector('{PM}').textContent.indexOf('O réuautor') >= 0"),
               'o que digita depois entra ao lado do riscado', texto(pb))
            # inserir no fim + desfazer
            pb.click(PM); pb.keyboard.press('Control+End'); pb.keyboard.type(' Com juros.')
            pb.wait_for_timeout(900)   # o desfazer junta o que foi digitado em menos de 0,5 s
            pb.keyboard.type('X')
            pb.keyboard.press('Control+z')
            pb.wait_for_timeout(400)
            ok('X' not in marcas(pb, 'sug-ins') and 'Com juros.' in marcas(pb, 'sug-ins'), 'desfazer tira a última sugestão', marcas(pb, 'sug-ins'))
            # o Beto apaga o que ele mesmo sugeriu: sai de verdade
            cursor_depois(pb, 'Com juros.'); pb.keyboard.press('Backspace')
            ok(F.esperar(pb, f"document.querySelector('{PM}').textContent.indexOf('Com juros.') < 0 && document.querySelector('{PM}').textContent.indexOf('Com juros') >= 0"), 'apagar a própria sugestão apaga de verdade')
            pb.keyboard.type('.')
            pb.click('[data-aba="sugs"]')
            n = pb.evaluate("document.querySelectorAll('#lista-sugs .sug').length")
            ok(n == 3, '3 cartões de sugestão (substituição, troca réu/autor, inserção no fim)', pb.inner_text('#lista-sugs'))
            cards = pb.inner_text('#lista-sugs')
            ok('Beto Fictício' in cards and 'Substituiu' in cards and 'Inseriu' in cards, 'cartões com nome e tipo', cards)
            ok(pb.inner_text('#cont-sugs').strip() == '3', 'contador na aba Sugestões')
            if FOTOS: pb.screenshot(path=os.path.join(FOTOS, 'ap-3-sugerindo.png'))
            # a Ana vê ao vivo
            ok(F.esperar(pa, f"document.querySelectorAll('{PM} .sug-ins').length >= 2", 15000) and 'indenizar' in marcas(pa, 'sug-ins'), 'Ana vê as sugestões na hora')
            ok(pa.evaluate(f"document.querySelector('{PM} .sug-ins').getAttribute('data-nome')") == 'Beto Fictício', 'com o nome de quem sugeriu')

            print('\n[devolver para ajustes]')
            pb.click('[data-fluxo="devolver"]')
            F.esperar(pb, "document.getElementById('dv-ok') !== null", 5000)
            pb.click('#dv-ok')
            ok(toast(pb, 'Escreva o que precisa ajustar'), 'devolver exige o motivo')
            pb.fill('#dv-obs', 'Trocar o pedido e conferir a parte')
            pb.click('#dv-ok')
            ok(F.ate(lambda: pet(pid).get('status') == 'ajustes'), 'situação: Ajustes pedidos')
            ok(F.ate(lambda: any(a.get('tipo') == 'ajustes' for a in avisos(U['ana']))), 'aviso para a Ana')
            ok(F.esperar(pa, "document.getElementById('faixa').textContent.indexOf('Trocar o pedido') >= 0"), 'Ana vê o motivo na faixa')

            print('\n[Ana aceita/rejeita e reenvia]')
            pa.click('[data-aba="sugs"]')
            F.esperar(pa, "document.querySelectorAll('#lista-sugs .sug').length === 3", 10000)
            # rejeita a troca réu → autor; aceita a substituição pagar → indenizar
            id_reu = pa.evaluate("[...document.querySelectorAll('#lista-sugs .sug')].find(function(c){ return c.textContent.indexOf('réu') >= 0; }).dataset.sug")
            pa.click(f'#lista-sugs [data-rejeitar="{id_reu}"]')
            id_pag = pa.evaluate("[...document.querySelectorAll('#lista-sugs .sug')].find(function(c){ return c.textContent.indexOf('pagar') >= 0; }).dataset.sug")
            pa.click(f'#lista-sugs [data-aceitar="{id_pag}"]')
            ok(F.esperar(pa, "document.querySelectorAll('#lista-sugs .sug').length === 1"), 'sobra 1 sugestão')
            t = texto(pa)
            ok('O réu deve indenizar a dívida.' in t and 'autor' not in t and 'pagar' not in t, 'texto certo depois de aceitar/rejeitar', t)
            ok(F.esperar(pb, f"document.querySelector('{PM}').textContent.indexOf('O réu deve indenizar a dívida.') >= 0", 15000), 'Beto vê o resultado')
            pa.click('[data-fluxo="enviar"]')
            F.esperar(pa, "document.querySelectorAll('#ap-lista input').length > 0", 10000)
            ok(pa.is_checked('#ap-lista input[value="%s"]' % U['beto']), 'reenviar já sugere o mesmo aprovador')
            pa.click('#ap-ok')
            ok(F.ate(lambda: pet(pid).get('status') == 'revisao'), 'reenviada')

            print('\n[aprovar]')
            F.esperar(pb, "document.querySelector('[data-fluxo=\"aprovar\"]') !== null", 10000)
            pb.click('[data-fluxo="aprovar"]')
            F.esperar(pb, "document.getElementById('dc-ok') !== null", 5000)
            ok('1</b> sugestão' in pb.inner_html('.jan') and 'Aceitar todas e aprovar' in pb.inner_text('#dc-ok'), 'avisa a sugestão pendente')
            pb.fill('#dc-obs', 'Pode protocolar')
            pb.click('#dc-ok')
            ok(F.ate(lambda: pet(pid).get('status') == 'aprovada'), 'situação: Aprovada')
            d = pet(pid)
            ok(d.get('decididoPor') == U['beto'] and d.get('decisaoObs') == 'Pode protocolar', 'quem aprovou e a observação gravados')
            ok(F.esperar(pa, f"document.querySelector('{PM}').textContent.indexOf('Com juros.') >= 0 && !document.querySelector('{PM} .sug-ins')", 15000), 'sugestão pendente aceita no texto aprovado', texto(pa))
            ok(F.esperar(pa, f"document.querySelector('{PM}').getAttribute('contenteditable') === 'false'", 10000), 'texto travado para a Ana')
            ok(pb.evaluate(f"document.querySelector('{PM}').getAttribute('contenteditable')") == 'false' and pb.is_disabled('#b-modo'), 'e para o Beto (ferramentas desligadas)')
            ok(F.ate(lambda: any(a.get('tipo') == 'aprovada' for a in avisos(U['ana']))), 'aviso de aprovada para a Ana')
            ok('Aprovada por' in pa.inner_text('#faixa'), 'faixa: aprovada por quem')
            if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'ap-4-aprovada.png'))
            r = requests.post(f'{F.DOCS}/peticoes/{pid}/mudancas', headers={'Authorization': 'Bearer ' + tok['ana']},
                              json={'fields': {'u': {'bytesValue': base64.b64encode(b'x').decode()}, 'por': {'stringValue': U['ana']}, 'em': {'timestampValue': '2026-12-06T12:00:00Z'}}})
            ok(r.status_code == 403, 'regras: nenhuma mudança no texto depois de aprovado', r.status_code)
            pa.click('[data-aba="vers"]')
            ok(F.esperar(pa, "document.getElementById('historico').textContent.indexOf('aprovou') >= 0", 10000)
               and 'devolveu para ajustes' in pa.inner_text('#historico') and 'enviou para aprovação de' in pa.inner_text('#historico'), 'histórico da aprovação', pa.inner_text('#historico'))

            print('\n[reabrir e cancelar]')
            pa.click('[data-fluxo="reabrir"]')
            ok(F.ate(lambda: pet(pid).get('status') == 'rascunho'), 'reaberta: volta a rascunho')
            ok(F.esperar(pa, f"document.querySelector('{PM}').getAttribute('contenteditable') === 'true'", 10000), 'texto editável de novo')
            ok(F.ate(lambda: any(a.get('tipo') == 'reaberta' for a in avisos(U['beto']))), 'aviso para quem tinha aprovado')
            pa.click('[data-fluxo="enviar"]'); F.esperar(pa, "document.querySelectorAll('#ap-lista input').length > 0", 10000)
            pa.click('#ap-ok'); F.ate(lambda: pet(pid).get('status') == 'revisao')
            F.esperar(pa, "document.querySelector('[data-fluxo=\"cancelar\"]') !== null", 10000)
            pa.click('[data-fluxo="cancelar"]')
            ok(F.ate(lambda: pet(pid).get('status') == 'rascunho'), 'cancelar envio volta a rascunho')
            ok(F.ate(lambda: any(a.get('tipo') == 'cancelada' for a in avisos(U['beto']))), 'aviso de cancelado para o aprovador')
            r = requests.patch(f'{F.DOCS}/peticoes/{pid}?updateMask.fieldPaths=status', headers={'Authorization': 'Bearer ' + tok['beto']},
                               json={'fields': {'status': {'stringValue': 'aprovada'}}})
            ok(r.status_code == 403, 'regras: rascunho não pula direto para aprovada', r.status_code)
            b.close()
    finally:
        srv.shutdown()

    erros = [c for c in F.console if '| ERRO |' in c]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
