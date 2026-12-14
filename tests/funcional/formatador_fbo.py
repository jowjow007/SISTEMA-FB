# -*- coding: utf-8 -*-
"""Formatador › timbrado Fonseca e Braga × Fonseca, Braga e Oliveira (14/12/2026), no emulador com dados FICTÍCIOS:
escolha do timbrado, prévia FBO (fundo, logo, advogados, rodapé), paginação, PDF, .docx do Google Docs com o modelo FBO,
volta ao FB e rascunho guardando o timbrado.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/formatador_fbo.py"
"""
import io, os, sys, json, base64, zipfile
os.environ['IFRAME_OK'] = '/tools/peticoes/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
FOTOS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fotos-formatador'); os.makedirs(FOTOS, exist_ok=True)

requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
uid = F.criar_conta('chefe@exemplo.test')
F.gravar(f'users/{uid}', {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': ['peticoes'], 'acesso': 'ativo', 'pixChave': 'x', 'oab': '000.001'})
F.gravar(f'perfis/{uid}', {'displayName': 'Chefe Fictício'}); F.gravar(f'organograma/{uid}', {'nome': 'Chefe Fictício'})
import re as _re
for _cid in _re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
    F.gravar(f'comunicadosCiencia/{_cid}_{uid}', {'uid': uid, 'comunicadoId': _cid})
F.gravar('tabs/peticoes', {'label': 'Formatador', 'url': 'tools/peticoes/index.html', 'order': 10})
TEXTO = """À EXCELENTÍSSIMA SENHORA ÁRBITRA ÚNICA DA CÂMARA FICTÍCIA DE ARBITRAGEM

Procedimento Arbitral nº 00/2026

MANIFESTAÇÃO – JUNTADA DE DOCUMENTOS

**ASSOCIAÇÃO EXEMPLO**, já devidamente qualificada nos autos, por seus procuradores infra-assinados, vem, respeitosamente, à presença de Vossa Excelência, manifestar-se nos seguintes termos:

1. Em cumprimento à determinação da ordem processual, a Requerida apresenta os documentos fictícios de teste.

2. A nota técnica contempla a identificação e a origem dos documentos utilizados.

3. O estudo **“Exemplo – 2024”** foi divulgado.

4. Diante do exposto, requer o recebimento e a juntada dos documentos.

Nestes termos,
Pede deferimento.

De Uberlândia/MG para São Paulo/SP, 14 de dezembro de 2026.

FULANO DE TESTE
OAB/MG nº 000.001
"""
F.subir_site()
URL = F.BASE + '/tools/peticoes/index.html'
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    erros = []
    ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
    t = ctx.new_page(); t.on('dialog', F.aceitar); t.on('pageerror', lambda e: erros.append(str(e)))
    t.goto(URL); t.wait_for_selector('#import-txt', timeout=20000); pg.close(); t.wait_for_timeout(1500)
    ok(t.is_checked('input[name="pet-timbrado"][value="fb"]') and not t.is_visible('#timbrado-hint'), 'começa no timbrado Fonseca e Braga')
    t.fill('#import-txt', TEXTO); t.click('#btn-importar'); t.wait_for_timeout(1500)
    n_fb = t.locator('.doc-page').count()
    ok(n_fb >= 1 and t.locator('.doc-page img.doc-bg[src*="timbrado-bg.png"]').count() == n_fb and t.locator('.doc-page.fbo').count() == 0, 'prévia FB: timbrado da casa (%d pág.)' % n_fb)
    t.check('input[name="pet-timbrado"][value="fbo"]'); t.wait_for_timeout(900)
    n = t.locator('.doc-page').count()
    ok(t.is_visible('#timbrado-hint'), 'FBO: aviso sobre os assinantes aparece')
    ok(t.locator('.doc-page.fbo').count() == n and t.locator('.doc-page.fbo img.doc-bg[src*="timbre-fbo/fundo.jpg"]').count() == n
       and t.locator('.doc-header-fbo img[src*="logo-light.png"]').count() == n and t.locator('.doc-advs-fbo').count() == n, 'prévia FBO: fundo, logo e advogados em todas as páginas')
    rod = t.locator('.doc-footer-fbo').first.inner_text()
    ok('3225-2737' in rod and 'Salgado Filho, 426' in rod, 'rodapé FBO com telefone e endereço')
    txt = t.locator('#doc-pages').inner_text()
    ok('ASSOCIAÇÃO EXEMPLO' in txt and 'pede deferimento' in txt.lower(), 'texto da petição na prévia FBO')
    ok('**' not in txt and t.locator('.dc-qualificacao strong', has_text='ASSOCIAÇÃO EXEMPLO').count() == 1, 'nome da parte entre ** vira negrito, sem asteriscos')
    ok(t.locator('#doc-pages strong', has_text='Exemplo – 2024').count() >= 1, 'negrito ** dentro do tópico')
    ok(t.input_value('#local') == 'De Uberlândia/MG para São Paulo/SP' and 'De Uberlândia/MG para São Paulo/SP, 14 de dezembro de 2026' in txt, 'local "De X/UF para Y/UF" reconhecido inteiro')
    # imagens carregaram (nada quebrado)
    quebradas = t.evaluate("() => Array.from(document.querySelectorAll('.doc-page img')).filter(i => !i.complete || !i.naturalWidth).map(i => i.src)")
    ok(not quebradas, 'imagens do timbrado FBO carregam: ' + str(quebradas[:3]))
    # o texto não invade o cabeçalho nem o rodapé
    caixas = t.evaluate("""() => { const p = document.querySelector('.doc-page.fbo'), r = p.getBoundingClientRect();
      const c = p.querySelector('.doc-content').getBoundingClientRect(), h = p.querySelector('.doc-header-fbo img').getBoundingClientRect(), f = p.querySelector('.doc-footer-fbo').getBoundingClientRect();
      return {topo: c.top - h.bottom, pe: f.top - c.bottom}; }""")
    ok(caixas['topo'] >= 0 and caixas['pe'] >= 0, 'área do texto entre o cabeçalho e o rodapé: ' + json.dumps(caixas))
    t.screenshot(path=os.path.join(FOTOS, 'formatador-fbo.png'), full_page=True)
    # PDF (impressão)
    t.emulate_media(media='print'); pdf = t.pdf(format='A4', print_background=True, margin={'top': '0', 'bottom': '0', 'left': '0', 'right': '0'}); t.emulate_media(media='screen')
    io.open(os.path.join(FOTOS, 'formatador-fbo.pdf'), 'wb').write(pdf)
    ok(pdf.count(b'/Type /Page') - pdf.count(b'/Type /Pages') == n or len(pdf) > 20000, 'PDF gerado (%d bytes)' % len(pdf))
    # .docx do Google Docs: modelo FBO
    d64 = t.evaluate("async () => { const b = await gerarDocx(coletar()); const a = new Uint8Array(await b.arrayBuffer()); let s=''; for (let i=0;i<a.length;i+=8192) s += String.fromCharCode.apply(null, a.subarray(i,i+8192)); return btoa(s); }")
    z = zipfile.ZipFile(io.BytesIO(base64.b64decode(d64)))
    fbo_img = zipfile.ZipFile(os.path.join(F.RAIZ, 'assets', 'modelo-timbrado-fbo.docx')).read('word/media/image2.jpg')
    ok(z.read('word/media/image2.jpg') == fbo_img and 'cx="5400000"' in z.read('word/header2.xml').decode('utf-8'), 'Google Docs (FBO): cabeçalho com o logo e os advogados do FBO')
    ok('ASSOCIAÇÃO EXEMPLO' in z.read('word/document.xml').decode('utf-8'), 'Google Docs (FBO): texto da petição no documento')
    ok(t.evaluate("() => coletar().timbrado") == 'fbo', 'rascunho guarda o timbrado escolhido')
    # volta ao FB
    t.check('input[name="pet-timbrado"][value="fb"]'); t.wait_for_timeout(800)
    ok(t.locator('.doc-page.fbo').count() == 0 and t.locator('.doc-page img.doc-bg[src*="timbrado-bg.png"]').count() == t.locator('.doc-page').count(), 'volta ao Fonseca e Braga')
    d64 = t.evaluate("async () => { const b = await gerarDocx(coletar()); const a = new Uint8Array(await b.arrayBuffer()); let s=''; for (let i=0;i<a.length;i+=8192) s += String.fromCharCode.apply(null, a.subarray(i,i+8192)); return btoa(s); }")
    z = zipfile.ZipFile(io.BytesIO(base64.b64decode(d64)))
    ok(z.read('word/media/image2.jpg') != fbo_img and 'cx="2651760"' in z.read('word/header2.xml').decode('utf-8'), 'Google Docs (FB): continua com o cabeçalho da casa')
    # abrir um rascunho FBO restaura a escolha
    t.evaluate("() => aplicarOpcoes(Object.assign(coletar(), {timbrado:'fbo'}))"); t.wait_for_timeout(300)
    ok(t.is_checked('input[name="pet-timbrado"][value="fbo"]'), 'rascunho FBO reabre no FBO')
    ok(not erros, 'sem erros de script: ' + '; '.join(erros[:3]))
    b.close()
print('\nRESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas))
sys.exit(1 if falhas else 0)
