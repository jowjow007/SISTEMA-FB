# -*- coding: utf-8 -*-
"""Versão nova: Administração › Site do escritório (29/12/2026). Emulador com as regras de verdade e conteúdo fictício.
Abre também uma cópia em memória do site animado (SITE_FB=<pasta do site>) e confere que as mudanças chegam nele.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_site_escritorio.py"
"""
import base64, importlib.util, io, mimetypes, os, re, sys, urllib.parse
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = mod('func', 'funcional.py'); NF = mod('nf', 'novo_fotos.py')
FOTOS = os.environ.get('FOTOS', ''); SITE = os.environ.get('SITE_FB', ''); R = []
def caso(n, ok, d=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ((' — ' + str(d)[:700]) if d and not ok else '')); sys.stdout.flush()
def foto(pg, n):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
PRONTO = "document.getElementById('app-screen').style.display === 'flex'"
def secao(pg):
    pg.add_style_tag(content='#ca-bd{display:none!important}')
    pg.evaluate("window.__fbPortal.selectTab('__admin__')"); pg.wait_for_timeout(1500)
    x = pg.locator('#gl-cab-ext [role=tab], .rt-config-barra button').filter(has_text='Site do escrit')
    try: x.locator('visible=true').first.click(timeout=5000)
    except Exception: foto(pg, 'site-erro'); print('barra:', x.count(), pg.evaluate("[...document.querySelectorAll('.rt-config-barra')].map(e => [e.className, e.children.length, JSON.stringify(e.getBoundingClientRect())])")); raise
    pg.wait_for_selector('[data-foto="fachada"]')
def salvar(pg, espera):
    pg.locator('.rdr >> text="Salvar textos"').click(); F.esperar(pg, "document.querySelector('.site-pe .rdr-msg').textContent.startsWith(%r)" % espera, 8000)
def abrir_site(b, erros, fora=False):
    """cópia do site com a chamada que ele vai ter: carrega o conteúdo antes de as animações começarem"""
    ctx = b.new_context(viewport={'width': 1366, 'height': 800}); s = ctx.new_page(); s.on('pageerror', lambda e: erros.append(str(e)[:200]))
    def serve(r):
        c = urllib.parse.unquote(urllib.parse.urlparse(r.request.url).path).lstrip('/')
        if c == 'site-campos.js': return r.fulfill(path=os.path.join(F.RAIZ, 'novo', 'assets', c), content_type='text/javascript')
        p = os.path.join(SITE, *c.split('/'))
        if not os.path.isfile(p): return r.fulfill(status=404, body='')
        if c == 'teste-animado.html':
            h = io.open(p, encoding='utf-8').read(); assert h.count('<script>\n(() => {') == 1
            h = h.replace('<script>\n(() => {', '<script src="site-campos.js"></script>\n<script>\n(async () => {\nwindow.__padrao = FBSite.CAMPOS.map(c => { const e = document.querySelector(c.sel); if (!e) return [c.k, null]; const L = [...e.querySelectorAll(c.item || "x")].map(i => i.textContent).join("\\n"); return [c.k, c.tipo === "l" ? L : c.tipo === "n" ? e.dataset.n : c.tipo === "url" ? e.getAttribute("href") : (c.tipo === "tel" || c.tipo === "mail") ? e.querySelector("a").textContent : c.k === "topo_titulo" ? e.innerHTML.replace(/<\\/?em>/g, "*") : e.textContent.trim(), c.padrao]; });\nwindow.__fotos = FBSite.FOTOS.map(f => [f.k, document.querySelectorAll(f.sel).length]);\nwindow.__leu = await FBSite.carregar();')
            return r.fulfill(status=200, content_type='text/html; charset=utf-8', body=h)
        r.fulfill(path=p, content_type=mimetypes.guess_type(p)[0] or 'application/octet-stream')
    def banco(r):   # endereço de verdade do Firestore, respondido pelo emulador e sem login, como um visitante
        if fora: return r.abort()
        x = F.requests.get(F.DOCS + '/siteConteudo/' + r.request.url.split('/siteConteudo/')[1]); r.fulfill(status=x.status_code, content_type='application/json', headers={'access-control-allow-origin': '*'}, body=x.text)
    ctx.route('https://firestore.googleapis.com/v1/projects/sistema-fb-4cce5/databases/(default)/documents/siteConteudo/**', banco)
    ctx.route('http://site.teste/**', serve); ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
    s.goto('http://site.teste/teste-animado.html'); F.esperar(s, "!document.body.classList.contains('loading')", 20000); return ctx, s
def main():
    site = F.subir_site(); erros = []; es = []
    try:
        with sync_playwright() as p:
            NF.preparar(); F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort()); ctx.route(re.compile(r'.*/novo/tools/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            pg = F.entrar(ctx, 'admin@exemplo.test'); pg.set_viewport_size({'width': 1440, 'height': 1000}); F.esperar(pg, PRONTO, 30000)
            pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, PRONTO + " && !!document.querySelector('#vg-menu .vg-cat')", 30000); pg.set_default_timeout(8000); pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
            try: F.fechar_lembrete_diretoria(pg, 5000)
            except Exception: pass
            v = pg.evaluate("(() => { const f = k => FBSite.CAMPOS.find(c => c.k === k), a = (k, v) => FBSite.arrumar(f(k), v); return [a('fone1','3432252737'), a('fone2','+55 (34) 99999-0000'), a('fone1','123'), a('email','a@b'), a('email','a@b.com'), a('mapa','javascript:alert(1)'), a('mapa','http://x.com'), a('num3_v','7.500'), a('num3_v','mil'), a('topo_itens',' a \\n\\n b ')]; })()")
            caso('campos: telefone, e-mail, link, número e lista', v == ['(34) 3225-2737', '(34) 99999-0000', None, None, 'a@b.com', None, None, '7500', None, 'a\nb'], v)
            caso('nomes de campo sem repetição', pg.evaluate("new Set(FBSite.CAMPOS.map(c => c.k)).size === FBSite.CAMPOS.length"))
            secao(pg); foto(pg, 'site-1-fechado')
            if SITE:
                c0, s = abrir_site(b, es); d = [x for x in s.evaluate("window.__padrao") if x[1] is None or x[1] != x[2]]
                caso('os textos originais do formulário são os do site', not d, d); caso('cada foto da lista existe uma vez no site', all(n == 1 for _, n in s.evaluate("window.__fotos")), s.evaluate("window.__fotos"))
                caso('sem nada salvo, o site abre com o original', s.evaluate("window.__leu") is False and s.evaluate("FBSite.chat") is True and 'transformar' in s.inner_text('h1')); c0.close()
            pg.locator('.site-g > summary').first.click(); pg.locator('.site-g > summary', has_text='Contatos').click()
            pg.fill('#site-fone1', '99'); pg.locator('.rdr >> text="Salvar textos"').click()
            caso('telefone errado: avisa e não grava', 'Telefone fixo' in pg.inner_text('.site-pe .rdr-msg') and F.ler('siteConteudo/atual') is None)
            for k, t in {'fone1': '34 3000 0000', 'email': 'ficticio@exemplo.com', 'topo_titulo': 'Título de *teste* <b>x</b>', 'topo_itens': 'Um\nDois', 'topo_linha': 'Linha nova'}.items(): pg.fill('#site-' + k, t)
            pg.locator('.site-g > summary', has_text='Números').click(); pg.fill('#site-num1_v', '21'); salvar(pg, 'Salvo'); g = F.ler('siteConteudo/atual')
            caso('grava só o que mudou, já arrumado', g['textos'] == {'fone1': '(34) 3000-0000', 'email': 'ficticio@exemplo.com', 'topo_titulo': 'Título de *teste* bx/b', 'topo_itens': 'Um\nDois', 'topo_linha': 'Linha nova', 'num1_v': '21'}, g)
            caso('documento público não diz quem alterou', set(g) == {'textos', 'atualizadoEm'}, g); foto(pg, 'site-2-aberto')
            png = pg.evaluate("(() => { const c = document.createElement('canvas'); c.width = 3000; c.height = 1500; const x = c.getContext('2d'); for (let i = 0; i < 400; i++) { x.fillStyle = `hsl(${i * 7},70%,50%)`; x.fillRect((i % 20) * 150, Math.floor(i / 20) * 75, 150, 75); } return c.toDataURL('image/png').split(',')[1]; })()")
            pg.set_input_files('[data-foto="fachada"] input', {'name': 'f.png', 'mimeType': 'image/png', 'buffer': base64.b64decode(png)}); F.esperar(pg, "document.querySelector('[data-foto=fachada] .rdr-msg').textContent === 'Foto trocada.'", 15000)
            w = pg.evaluate("(async () => { const i = document.querySelector('[data-foto=fachada] img'); await i.decode(); return [i.naturalWidth, i.naturalHeight]; })()"); g = F.ler('siteConteudo/atual')
            caso('foto reduzida para 1400 e textos mantidos', w == [1400, 700] and g['fotos'].get('fachada') and len(g['textos']) == 6, (w, g))
            pg.set_input_files('[data-foto="post1"] input', {'name': 'f.png', 'mimeType': 'image/png', 'buffer': b'nao e foto'}); F.esperar(pg, "document.querySelector('[data-foto=post1] .rdr-msg').textContent.includes('Não consegui')", 8000)
            caso('arquivo que não é foto: avisa e não grava', F.ler('siteConteudo/foto-post1') is None)
            pg.locator('[data-foto="fachada"]').scroll_into_view_if_needed(); pg.wait_for_timeout(300); foto(pg, 'site-3-fotos')
            pg.uncheck('[data-site="chat"]'); F.esperar(pg, "document.querySelectorAll('.rdr > section')[1].innerText.includes('Salvo.')", 8000); g = F.ler('siteConteudo/atual')
            caso('desligar o chat grava e mantém o resto', g['chat'] is False and len(g['textos']) == 6 and 'fachada' in g['fotos'], g)
            if SITE:
                c1, s = abrir_site(b, es); t = s.evaluate("({h1: document.querySelector('h1').textContent.replace(/\\s+/g,' '), em: document.querySelector('h1 em').textContent, tag: !!document.querySelector('h1 b'), it: [...document.querySelectorAll('.hero .tags span')].map(e => e.textContent), linha: document.querySelector('.hero__eyebrow').textContent, bola: !!document.querySelector('.hero__eyebrow i'), n: document.querySelector('.nums [data-n]').dataset.n, tel: [...document.querySelectorAll('a[href=\"tel:+553430000000\"]')].length, velho: document.querySelectorAll('a[href=\"tel:+553432252737\"]').length, cel: document.querySelectorAll('a[href=\"tel:+5534996472737\"]').length, copia: document.querySelector('.end [data-copy]').dataset.copy, mail: document.querySelectorAll('a[href=\"mailto:ficticio@exemplo.com\"]').length, chat: getComputedStyle(document.getElementById('chat')).display})")
                caso('o site mostra os textos novos, sem interpretar HTML', t['h1'] == 'Título de teste bx/b' and t['em'] == 'teste' and not t['tag'] and t['it'] == ['Um', 'Dois'] and t['linha'] == 'Linha nova' and t['bola'] and t['n'] == '21', t)
                caso('contatos trocados em todos os botões', t['tel'] == 2 and t['velho'] == 0 and t['cel'] == 1 and t['copia'] == '(34) 3000-0000' and t['mail'] == 2, t); caso('chat desligado some do site e avisa o script', t['chat'] == 'none' and s.evaluate('FBSite.chat') is False, t)
                caso('foto nova aparece no site', F.esperar(s, "(i => i.src.startsWith('data:image/') && i.naturalWidth === 1400)(document.querySelector('.fac__img img'))", 8000)); s.wait_for_timeout(1500); foto(s, 'site-4-no-site'); c1.close()
                c3, s = abrir_site(b, es, True); caso('banco fora do ar: o site abre com o original', 'transformar' in s.inner_text('h1') and s.evaluate("getComputedStyle(document.getElementById('chat')).display") != 'none'); c3.close()
                caso('site sem erros de script', not es, es[:4])
            pg.reload(); F.esperar(pg, PRONTO + " && !!document.querySelector('#vg-menu .vg-cat')", 30000); secao(pg)
            caso('ao reabrir, está tudo lá', pg.input_value('#site-fone1') == '(34) 3000-0000' and not pg.is_checked('[data-site="chat"]') and '1 alterado' in pg.locator('.site-g > summary', has_text='Números').inner_text() and pg.locator('[data-foto="fachada"] img').count() == 1)
            pg.locator('.site-g > summary').first.click(); pg.locator('[aria-label="Voltar ao original: Título"]').first.click(); pg.fill('#site-topo_linha', ''); salvar(pg, 'Salvo'); g = F.ler('siteConteudo/atual')
            caso('voltar ao original e campo em branco tiram a mudança', 'topo_titulo' not in g['textos'] and 'topo_linha' not in g['textos'] and len(g['textos']) == 4 and 'fachada' in g['fotos'], g)
            pg.locator('[data-foto="fachada"] >> text="Voltar à original"').click(); F.esperar(pg, "document.querySelector('[data-foto=fachada] .rdr-msg').textContent.includes('original')", 8000)
            caso('voltar à foto original apaga a enviada', F.ler('siteConteudo/foto-fachada') is None and 'fachada' not in F.ler('siteConteudo/atual').get('fotos', {}))
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')"); pg.wait_for_timeout(400); foto(pg, 'site-5-claro'); pg.set_viewport_size({'width': 900, 'height': 800}); pg.reload(); F.esperar(pg, PRONTO, 30000); pg.wait_for_timeout(1500); secao(pg); pg.wait_for_timeout(500)
            caso('em janela estreita não passa da largura', pg.evaluate("(() => { const r = document.querySelector('.rdr'); return r.scrollWidth <= r.clientWidth + 1; })()")); foto(pg, 'site-6-estreito'); pg.locator('.site-g > summary').last.scroll_into_view_if_needed(); pg.locator('.site-g > summary').last.click(); pg.wait_for_timeout(300); foto(pg, 'site-7-contatos-estreito'); ctx.close()
            c2 = F.novo_contexto(b); q = F.entrar(c2, 'membro@exemplo.test'); F.esperar(q, PRONTO, 30000)
            r = q.evaluate("(async () => { const c = firebase.firestore().collection('siteConteudo'), k = e => e.code; return [await c.doc('atual').set({chat: true}, {merge: true}).then(() => 'gravou', k), await c.get().then(() => 'listou', k), await c.doc('atual').get().then(() => 'leu', k)]; })()")
            caso('quem não é administrador só lê', r == ['permission-denied', 'permission-denied', 'leu'], r); c2.close(); caso('portal sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
main()
