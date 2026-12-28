# -*- coding: utf-8 -*-
"""Versão nova: Formatador › "Abrir no editor de Petições" (28/12/2026) — teste no emulador com contas e dados FICTÍCIOS e as
regras reais do Firestore.

Confere: o botão aparece ao lado do Google Docs só para quem tem a aba Petições; leva a peça da prévia para o editor (a janela
"Nova petição" abre preenchida: título POP 008, tipo e busca do cliente pelo nome do autor); ao criar, o texto entra com os
estilos do editor (endereçamento, quadro do título, I – / II –, parágrafos 1., 2., alíneas a), b), assinatura) e fica gravado
(reabrir mostra o mesmo texto). Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_formatador_editor.py"
"""
import importlib.util, io, os, re, sys, json
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:400]) if det and not ok else ''))
    sys.stdout.flush()

def foto(pg, nome, **k):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'), **k)

TEXTO = """EXCELENTÍSSIMO SENHOR JUIZ DE DIREITO DA 1ª VARA CÍVEL DA COMARCA DE EXEMPLO/MG

Autos nº 0000000-00.2026.8.13.0000

**EMPRESA EXEMPLO LTDA.**, já qualificada nos autos, por seus procuradores, vem, respeitosamente, à presença de Vossa Excelência, apresentar

CONTESTAÇÃO

em face de FULANO FICTÍCIO, pelos fundamentos a seguir expostos.

I – DOS FATOS

1. O autor alega fatos fictícios, criados só para este teste.

2. A ré nega os fatos narrados na petição inicial.

II – DO DIREITO

3. O dispositivo fictício diz o seguinte:

"Texto de citação fictícia, entre aspas, usado apenas no teste."

4. Assim, o pedido do autor não procede.

III – DOS PEDIDOS

5. Ante o exposto, requer:

a) a improcedência dos pedidos;
b) a produção de todas as provas admitidas;
c) a condenação do autor nas custas e honorários.

Nestes termos,
Pede deferimento.

Uberlândia/MG, 28 de dezembro de 2026.

FULANO DE TESTE
OAB/MG nº 000.001
"""

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"
def abrir_novo(ctx, email):
    pg = F.entrar(ctx, email)
    F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, PRONTO, 30000); pg.wait_for_timeout(2000)
    try: F.fechar_lembrete_diretoria(pg, 2500)
    except Exception: pass
    return pg

def quadro(pg, pasta, ms=25000):
    for _ in range(ms // 250):
        fr = next((f for f in pg.frames if ('/tools/' + pasta + '/') in f.url), None)
        if fr: return fr
        pg.wait_for_timeout(250)
    return None

def abrir_formatador(pg):
    pg.evaluate("window.__fbPortal.selectTab('peticoes')")
    fr = quadro(pg, 'peticoes'); fr.wait_for_selector('#import-txt', timeout=25000); pg.wait_for_timeout(1500)
    return fr

def main():
    site = F.subir_site()
    erros = []
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
            F.gravar('agTeste_clientes/cliExemplo1', {'nome': 'EMPRESA EXEMPLO LTDA.', 'seq': 1})
            # membro fictício: versão nova liberada, mas sem a aba Petições
            m = F.ler('users/' + U['membro']); m['versaoNova'] = True; m['tabs'] = [t for t in (m.get('tabs') or []) if t != 'redacao']; F.gravar('users/' + U['membro'], m)
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            # o servidor de teste (HTTP/1.1) aceita só 6 conexões por endereço; cada ferramenta aberta segura uma com o banco.
            # Estas abrem sozinhas na versão nova e não entram neste fluxo (no ar não existe esse limite).
            ctx.route(re.compile(r'.*/tools/(chat|condominios|documentos|gestao)/index\.html.*'),
                      lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!DOCTYPE html><html><body></body></html>'))
            pa = abrir_novo(ctx, 'admin@exemplo.test')
            pa.on('pageerror', lambda e: erros.append(str(e)))

            # ---------- 1. Formatador: botão ao lado do Google Docs
            fr = abrir_formatador(pa)
            fr.fill('#import-txt', TEXTO); fr.click('#btn-importar'); pa.wait_for_timeout(1800)
            pv = fr.evaluate("""(() => ({ num: document.querySelectorAll('#doc-pages .dc-num').length, sec: document.querySelectorAll('#doc-pages .dc-secao').length,
              itens: document.querySelectorAll('#doc-pages .dc-item:not(.dc-sub)').length, tit: (document.querySelector('#doc-pages .dc-titulo-box') || {}).innerText || '' }))()""")
            caso('Formatador: a prévia montou a peça fictícia (seções, parágrafos numerados, pedidos)', pv['num'] >= 4 and pv['sec'] == 3 and pv['itens'] >= 3 and 'CONTESTA' in pv['tit'], pv)
            vis = fr.evaluate("(() => { const b = document.getElementById('btn-editor'), d = document.getElementById('btn-docs'); return { vis: !b.hidden && b.getClientRects().length > 0, depoisDocs: d.nextElementSibling === b, texto: b.innerText.trim() }; })()")
            caso('Formatador: botão "Abrir no editor de Petições" ao lado do "Criar no Google Docs"', vis['vis'] and vis['depoisDocs'] and 'editor de Petições' in vis['texto'], vis)
            fr.locator('#btn-docs').scroll_into_view_if_needed()
            foto(pa, 'fe-01-formatador-botao')

            # ---------- 2. abre o editor com a janela preenchida
            fr.click('#btn-editor')
            ed = quadro(pa, 'redacao')
            caso('o portal troca para a aba Petições', ed is not None and pa.evaluate("window.__fbPortal.ativa()") == 'redacao')
            try: ed.wait_for_selector('#n-ok', timeout=30000)
            except Exception:
                print('DIAG formatador:', fr.evaluate("document.getElementById('export-status').innerText"), '| ativa:', pa.evaluate("window.__fbPortal.ativa()"))
                print('DIAG editor:', ed.evaluate("({ url: location.href, fn: typeof window.__redacaoImportar, app: (document.getElementById('app') || {}).style ? document.getElementById('app').style.display : '?', jan: document.querySelectorAll('.fundo-jan').length, body: document.body.innerText.slice(0, 300) })"))
                print('DIAG erros:', erros[:5]); print('DIAG quadros:', [f.url.split('/tools/')[-1][:40] for f in pa.frames]); raise
            try: ed.wait_for_selector('#n-sugs [data-c]', timeout=20000)   # a lista de clientes chega depois da janela
            except Exception:
                print('DIAG cliente:', ed.evaluate("({ v: document.getElementById('n-cli').value, sugs: document.getElementById('n-sugs').innerHTML.slice(0, 200), corpo: document.body.innerText.slice(-300) })"))
                print('DIAG quadros:', [f.url.split('/tools/')[-1][:40] for f in pa.frames])
            pa.wait_for_timeout(600)
            jan = ed.evaluate("""(() => ({ h2: document.querySelector('.fundo-jan h2').innerText, tit: document.getElementById('n-tit').value, tipo: document.getElementById('n-tipo').value,
              sugs: Array.from(document.querySelectorAll('#n-sugs [data-c]')).map(d => d.innerText), assins: document.getElementById('n-assins').innerHTML.length }))()""")
            caso('editor: janela "Nova petição vinda do Formatador" com o título no padrão POP 008 e o tipo Petição', 'Formatador' in jan['h2'] and jan['tit'].startswith('(EMPRESA EXEMPLO LTDA.') and 'CONTESTAÇÃO' in jan['tit'] and jan['tipo'] == 'peticao' and jan['assins'] == 0, jan)
            caso('editor: a busca do cliente já vem com o nome do autor (cliente fictício na lista)', 'EMPRESA EXEMPLO LTDA.' in jan['sugs'], jan)
            st = fr.evaluate("document.getElementById('export-status').innerText")
            caso('Formatador avisa que a peça foi para o editor', 'editor de Petições' in st, st)
            foto(pa, 'fe-02-janela')
            # só no servidor de teste: descarrega o Formatador (já entregou a peça) para liberar as conexões dele com o banco
            pa.evaluate("document.querySelectorAll('iframe').forEach(function(f){ if (/\\/tools\\/peticoes\\//.test(f.src)) f.src = 'about:blank'; })")
            pa.wait_for_timeout(800)
            ed.click('#n-sugs [data-c="cliExemplo1"]'); pa.wait_for_timeout(300)
            ed.click('#n-ok')
            try: ed.wait_for_selector('.ProseMirror h1', timeout=30000)
            except Exception:
                print('DIAG criar:', ed.evaluate("({ pm: (document.querySelector('.ProseMirror') || {}).innerHTML ? document.querySelector('.ProseMirror').innerHTML.slice(0, 400) : 'sem editor', jan: document.querySelectorAll('.fundo-jan').length, corpo: document.body.innerText.slice(0, 500), toasts: Array.from(document.querySelectorAll('.toast')).map(t => t.innerText) })"))
                print('DIAG erros:', erros[:5], F.console[-8:] if hasattr(F, 'console') else ''); raise
            pa.wait_for_timeout(2500)

            # ---------- 3. o texto no editor, com os estilos dele
            q = """(() => { const pm = document.querySelector('.ProseMirror'), c = s => pm.querySelectorAll(s).length;
              const esq = Array.from(pm.querySelectorAll('p[data-estilo="esquerda"]')).map(p => p.innerText.trim());
              return { h1: (pm.querySelector('h1') || {}).innerText || '', h2: Array.from(pm.querySelectorAll('h2')).map(h => h.innerText.trim()), corpo: c('p[data-estilo="corpo"]'),
                alinea: c('p[data-estilo="alinea"]'), ender: (pm.querySelector('p[data-estilo="ender"]') || {}).innerText || '', semnum: c('p[data-estilo="semnum"]'),
                numEscrito: esq.filter(t => /^(\\d+\\.|[a-z]\\))\\s/.test(t)).length, texto: pm.innerText,
                antes1: getComputedStyle(pm.querySelector('p[data-estilo="corpo"]'), '::before').content, antesA: getComputedStyle(pm.querySelector('p[data-estilo="alinea"]'), '::before').content,
                antesII: getComputedStyle(pm.querySelector('h2'), '::before').content }; })()"""
            e = ed.evaluate(q)
            caso('editor: endereçamento no estilo de endereçamento e o título da peça no quadro', 'EXCELENT' in e['ender'] and 'CONTESTA' in e['h1'], e)
            caso('editor: seções como títulos I –, II –, III – (numeração do editor, sem o número no texto)', e['h2'] == ['DOS FATOS', 'DO DIREITO', 'DOS PEDIDOS'] and 'upper-roman' in e['antesII'], e)
            caso('editor: parágrafos numerados no estilo do editor (mesma quantidade da prévia, número pelo editor)', e['corpo'] == pv['num'] and 'counter(par)' in e['antes1'], [e['corpo'], pv['num'], e['antes1']])
            caso('editor: pedidos como alíneas a), b), c) do editor', e['alinea'] == pv['itens'] and 'lower-alpha' in e['antesA'], [e['alinea'], pv['itens']])
            caso('editor: nenhum número precisou ir escrito no texto (a numeração bateu com a do Formatador)', e['numEscrito'] == 0, e['numEscrito'])
            caso('editor: citação, fecho, local e assinatura (nome e OAB) entram', 'Texto de citação fictícia' in e['texto'] and 'Nestes Termos' in e['texto'] and 'Pede Deferimento' in e['texto']
                 and 'Uberlândia/MG, 28 de dezembro de 2026' in e['texto'] and 'FULANO DE TESTE' in e['texto'] and 'OAB/MG nº 000.001' in e['texto'], e['texto'][-400:])
            caso('editor: parte em negrito na qualificação', ed.evaluate("!!Array.from(document.querySelectorAll('.ProseMirror p[data-estilo=\"semnum\"] strong')).find(s => /EMPRESA EXEMPLO/.test(s.innerText))"))
            foto(pa, 'fe-03-editor')

            # ---------- 4. gravado: petição criada pelas regras reais e o texto volta ao reabrir
            pa.wait_for_timeout(3000)
            docs = F.listar('peticoes')
            d0 = docs[0][1] if docs else {}
            caso('petição criada (tipo Petição, cliente escolhido, por quem clicou)', len(docs) == 1 and d0.get('modelo') == 'peticao' and d0.get('clienteId') == 'cliExemplo1'
                 and d0.get('criadoPor') == U['admin'] and str(d0.get('titulo', '')).startswith('(EMPRESA EXEMPLO LTDA.'), [len(docs), {k: d0.get(k) for k in ('modelo', 'clienteId', 'titulo', 'status')}])
            pid = docs[0][0] if docs else ''
            ed.evaluate("document.getElementById('b-voltar') ? document.getElementById('b-voltar').click() : history.back()"); pa.wait_for_timeout(1500)
            ed.evaluate("(id) => window.__peticoes.abrir(id)", pid); ed.wait_for_selector('.ProseMirror h2', timeout=30000); pa.wait_for_timeout(2000)
            e2 = ed.evaluate(q)
            caso('reaberta, a petição mostra o mesmo texto (gravado no banco)', e2['h2'] == e['h2'] and e2['corpo'] == e['corpo'] and e2['alinea'] == e['alinea'] and 'FULANO DE TESTE' in e2['texto'], [e2['h2'], e2['corpo'], e2['alinea']])

            # ---------- 5. sem a aba Petições: o botão não aparece
            ctx2 = F.novo_contexto(b)
            ctx2.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            pm_ = abrir_novo(ctx2, 'membro@exemplo.test')
            pm_.on('pageerror', lambda e: erros.append('membro: ' + str(e)))
            fm = abrir_formatador(pm_)
            # (o comunicado de ciência obrigatória dos dados de teste cobre a tela do membro; o clique vai direto no botão)
            fm.fill('#import-txt', TEXTO); fm.evaluate("document.getElementById('btn-importar').click()"); pm_.wait_for_timeout(1500)
            caso('quem não tem a aba Petições não vê o botão (só o Google Docs e o PDF)', fm.evaluate("document.getElementById('btn-editor').hidden && document.getElementById('editor-desc').hidden && !document.getElementById('btn-docs').hidden"))

            caso('sem erros de script', not erros, erros[:5])
            b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    ok = sum(1 for r in R if r[1])
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

main()
