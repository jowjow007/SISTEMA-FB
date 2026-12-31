# -*- coding: utf-8 -*-
"""Versão nova: pedidos de 27/12/2026 (v424) — teste no emulador com contas e dados fictícios.

Confere: ícones próprios na lateral (nenhuma página com o ícone de pasta), nome da área abre a página sem abrir o submenu e só a
setinha mostra as páginas (com transição), cartão de vidro dos Favoritos com o título em cinza e o "+" (buscar, adicionar, Esc),
numerozinho e brilho no Chat, Minhas Anotações, Validações e FB SAC (o do FB SAC vem do servidor do atendimento, aqui simulado),
Contratos › Contrato de associação sem perder o submenu do alto, estrelas da chave de tema piscando mesmo com "reduzir
movimento" ligado no Windows, menu do perfil abrindo com animação, recorte da foto (arrastar, tocar para centralizar, setas,
aproximar, Usar e Cancelar) em Minha conta e em Perfil, Matriz de Demandas legível no escuro, FB SAC acompanhando o tema do portal
e o celular sem rolagem lateral. Nada sai para a internet: o servidor do FB SAC é respondido pelo próprio teste.
Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_v424.py"
"""
import importlib.util, json, os, re, sys, tempfile, time
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')
SAC_API = 'https://portal-fb-whatsapp-dev.jowjow07.workers.dev'

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:300]) if det and not ok else ''))
    sys.stdout.flush()

def foto(pg, nome, **k):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'), **k)

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"
V = "const v = e => !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0;"

def abrir_pasta(pg, pasta, espera=3000):
    i = pg.evaluate("(p) => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/' + p + '/') >= 0); if (!t) return null; window.__fbPortal.selectTab(t.id); return t.id; }", pasta)
    pg.wait_for_timeout(espera)
    return i

def quadro(pg, pasta, ms=20000):
    fim = time.time() + ms / 1000
    while time.time() < fim:
        fr = next((f for f in pg.frames if ('/tools/' + pasta + '/') in f.url), None)
        if fr: return fr
        pg.wait_for_timeout(250)
    return None

PILULA = "() => Array.from(document.querySelectorAll('#gl-cab-ext .gl-ext-abas [role=tab]')).map(b => (b.getAttribute('aria-label') || b.innerText || '').trim())"
def pilula(pg, s=15):
    fim = time.time() + s; ult = None
    while time.time() < fim:
        l = pg.evaluate(PILULA)
        if len(l) >= 2 and l == ult: return l
        ult = l; pg.wait_for_timeout(500)
    return pg.evaluate(PILULA)

def imagem_teste():
    """PNG fictício 480x300 com um quadrado vermelho fora do centro (para ver o recorte mudar)."""
    import struct, zlib
    w, h = 480, 300
    linhas = []
    for y in range(h):
        px = bytearray()
        for x in range(w):
            if 330 <= x <= 430 and 40 <= y <= 140: px += b'\xd9\x2d\x3a'
            else: px += bytes(((x * 255) // w, (y * 255) // h, 160))
        linhas.append(b'\x00' + bytes(px))
    bruto = zlib.compress(b''.join(linhas), 9)
    pedaco = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n' + pedaco(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + pedaco(b'IDAT', bruto) + pedaco(b'IEND', b'')
    cam = os.path.join(tempfile.gettempdir(), 'foto-ficticia-v424.png')
    open(cam, 'wb').write(png)
    return cam

def testar_recorte(alvo, entrada, previa, nome, img):
    """alvo = página ou quadro onde o recorte abre; entrada = seletor do campo de arquivo; previa = seletor da prévia."""
    alvo.set_input_files(entrada, img)
    ok = False
    for _ in range(40):
        if alvo.evaluate("!!document.querySelector('.rf-veu.aberto') && typeof window.__fbRecorteEstado === 'function'"): ok = True; break
        alvo.wait_for_timeout(150)
    caso(nome + ': escolher a foto abre o quadro de recorte (quadriculado, escurecido fora)', ok and alvo.evaluate(
        "(() => { const q = document.querySelector('.rf-quadro'); const s = getComputedStyle(q); return !!q && s.boxShadow !== 'none' && !!document.querySelector('.rf-grade, .rf-quadro'); })()"))
    if not ok: return
    alvo.wait_for_timeout(350)
    e0 = alvo.evaluate("window.__fbRecorteEstado()")
    r = alvo.evaluate("(() => { const b = document.querySelector('.rf-palco').getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; })()")
    cx, cy = r[0] + r[2] / 2, r[1] + r[3] / 2
    m = alvo.page if hasattr(alvo, 'page') else alvo
    off = alvo.evaluate("(() => { let x = 0, y = 0, w = window; while (w.frameElement) { const b = w.frameElement.getBoundingClientRect(); x += b.left; y += b.top; w = w.parent; } return [x, y]; })()")
    gx, gy = cx + off[0], cy + off[1]
    # arrastar
    m.mouse.move(gx, gy); m.mouse.down(); m.mouse.move(gx + 40, gy + 10, steps=6); m.mouse.move(gx + 70, gy + 20, steps=6); m.mouse.up(); alvo.wait_for_timeout(250)
    e1 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': arrastar move a foto dentro do quadro', abs(e1['cx'] - e0['cx']) > 5 or abs(e1['cy'] - e0['cy']) > 5, [e0, e1])
    # aproximar (para poder centralizar em qualquer ponto)
    alvo.evaluate("document.querySelector('.rf-zoom button[data-z=\"1\"]').click()"); alvo.wait_for_timeout(450)
    e2 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': botão + aproxima', e2['s'] > e1['s'] * 1.1, [e1['s'], e2['s']])
    alvo.evaluate("document.querySelector('.rf-zoom button[data-z=\"-1\"]').click()"); alvo.wait_for_timeout(450)
    e3 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': botão − afasta (sem passar do mínimo)', e3['s'] < e2['s'] and e3['s'] >= e3['sMin'] - 1e-6, [e2['s'], e3['s'], e3['sMin']])
    alvo.evaluate("(() => { const f = document.querySelector('.rf-zoom input[type=range]'); f.value = 70; f.dispatchEvent(new Event('input', { bubbles: true })); })()"); alvo.wait_for_timeout(200)
    e4 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': barra de zoom aproxima', e4['s'] > e3['sMin'] * 2, e4)
    # tocar num ponto centraliza
    m.mouse.click(gx - r[2] * 0.25, gy - r[3] * 0.2); alvo.wait_for_timeout(500)
    e5 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': tocar num ponto traz esse ponto para o centro', abs(e5['cx'] - e4['cx']) > 3 or abs(e5['cy'] - e4['cy']) > 3, [e4, e5])
    # setas
    alvo.evaluate("document.querySelector('.rf-setas button[data-m=\"1,0\"]').click()"); alvo.wait_for_timeout(400)
    e6 = alvo.evaluate("window.__fbRecorteEstado()")
    alvo.evaluate("document.querySelector('.rf-setas button[data-m=\"0,1\"]').click()"); alvo.wait_for_timeout(400)
    e7 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': setas ▶ e ▼ movem para o lado certo', e6['cx'] != e5['cx'] and e7['cy'] != e6['cy'], [e5, e6, e7])
    foto(m, 'v424-recorte-' + re.sub(r'\W+', '-', nome.lower()))
    alvo.evaluate("document.querySelector('.rf-setas button[data-m=\"c\"]').click()"); alvo.wait_for_timeout(450)
    e8 = alvo.evaluate("window.__fbRecorteEstado()")
    caso(nome + ': ● volta ao centro e ao tamanho inicial', abs(e8['cx'] - e8['W'] / 2) < 1 and abs(e8['cy'] - e8['H'] / 2) < 1 and abs(e8['s'] - e8['sMin']) < 1e-6, e8)
    # Usar
    antes = alvo.evaluate("getComputedStyle(document.querySelector('%s')).backgroundImage" % previa)
    alvo.evaluate("document.querySelector('.rf-usar').click()"); alvo.wait_for_timeout(500)
    depois = alvo.evaluate("getComputedStyle(document.querySelector('%s')).backgroundImage" % previa)
    caso(nome + ': Usar esta foto fecha e põe a foto recortada na prévia', not alvo.evaluate("!!document.querySelector('.rf-veu')") and 'data:image/jpeg' in depois and depois != antes, depois[:60])
    # Cancelar e Esc não mudam a foto
    alvo.set_input_files(entrada, img); alvo.wait_for_timeout(700)
    alvo.evaluate("document.querySelector('.rf-cancelar').click()"); alvo.wait_for_timeout(450)
    alvo.set_input_files(entrada, img); alvo.wait_for_timeout(700)
    m.keyboard.press('Escape'); alvo.wait_for_timeout(450)
    fim = alvo.evaluate("getComputedStyle(document.querySelector('%s')).backgroundImage" % previa)
    caso(nome + ': Cancelar e Esc fecham sem trocar a foto', not alvo.evaluate("!!document.querySelector('.rf-veu')") and fim == depois and alvo.evaluate("document.querySelector('%s').value === ''" % entrada))

def main():
    site = F.subir_site()
    img = imagem_teste()
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            # dados fictícios do que está "parado": 3 não lidas no chat, 2 validações, 1 tarefa recebida
            d = F.ler('users/' + U['admin']); d['tabs'] = list(dict.fromkeys((d.get('tabs') or []) + ['validacoes-processuais'])); F.gravar('users/' + U['admin'], d)
            ts = {'__ts__': '2026-12-27T12:00:00Z'}
            F.gravar('conversas/cv-v424', {'participantes': [U['admin'], U['membro']], 'tipo': 'individual', 'criadoPor': U['membro'], 'criadoEm': ts,
                                           'ultimaMensagemEm': ts, 'ultimaMensagemPreview': 'mensagem fictícia', 'ultimaMensagemAutor': U['membro'], 'naoLidoPor': {U['admin']: 3, U['membro']: 0}})
            for i in (1, 2):
                F.gravar(f'validacoes/val-v424-{i}', {'proximaAcaoUid': U['admin'], 'titulo': f'Validação fictícia {i}', 'status': 'pendente', 'criadoEm': ts})
            F.gravar('tarefasEnviadas/t-v424', {'destinatarioUid': U['admin'], 'remetenteUid': U['membro'], 'status': 'pendente', 'titulo': 'Tarefa fictícia', 'criadoEm': ts})
            pf = F.ler('perfis/' + U['admin']) or {}; pf['navFavoritos'] = ['chat']; F.gravar('perfis/' + U['admin'], pf)

            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.add_init_script("try{ if(!sessionStorage.getItem('v424-tema')){ sessionStorage.setItem('v424-tema','1'); localStorage.setItem('fb-portal-theme','dark'); } }catch(e){}")
            ctx.route(re.compile(r'.*/novo/tools/(condominios|gestao|agenda-teste|documentos|cobrancas)/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            pedidos_sac = []
            def sac(route):
                r = route.request; pedidos_sac.append(r.url.replace(SAC_API, ''))
                cors = {'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type,x-anexo', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE'}
                if r.method == 'OPTIONS': return route.fulfill(status=204, headers=cors)
                if r.url.startswith(SAC_API + '/api/wa/pendentes'):
                    return route.fulfill(status=200, content_type='application/json', headers=cors, body=json.dumps({'conversas': 4, 'mensagens': 6}))
                route.fulfill(status=401, content_type='application/json', headers=cors, body='{"error":"teste"}')
            ctx.route(SAC_API + '/**', sac)

            pa = F.entrar(ctx, 'admin@exemplo.test')
            F.esperar(pa, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pa.set_viewport_size({'width': 1440, 'height': 900})
            pa.emulate_media(reduced_motion='reduce')   # como no PC com o Otimizador (animações do Windows desligadas)
            pa.on('pageerror', lambda e: print('ERRO DE SCRIPT:', e.message, '|', (e.stack or '').replace('\n', ' ')[:400]))
            pa.goto(F.BASE + '/novo/index.html'); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2500)
            try: F.dar_ciencia(pa)
            except Exception: pass
            try: F.fechar_lembrete_diretoria(pa, 2500)
            except Exception: pass
            # aviso da tarefa fictícia recebida: "Ver depois"
            for _ in range(20):
                if pa.evaluate("(() => { const b = document.getElementById('ta-backdrop'); if (b && b.classList.contains('show')) { document.getElementById('ta-depois').click(); return true; } return false; })()"): break
                pa.wait_for_timeout(250)
            pa.wait_for_timeout(800)
            caso('portal no tema escuro e "reduzir movimento" ligado (como no PC do escritório)', pa.evaluate("document.documentElement.getAttribute('data-theme') !== 'light' && matchMedia('(prefers-reduced-motion: reduce)').matches"))

            # ---------- 1. ícones
            ic = pa.evaluate("""(() => { const nomes = s => Array.from(document.querySelectorAll(s)).map(x => x.getAttribute('data-icone'));
              const pastas = Array.from(document.querySelectorAll('#vg-menu .tab-btn, #vg-menu .rt-area-cab')).filter(b => { const s = b.querySelector(':scope > svg.gl-ic'); return s && s.getAttribute('data-icone') === 'folder'; }).map(b => b.innerText.trim());
              const semIcone = Array.from(document.querySelectorAll('#vg-menu .vg-cat .tab-btn')).filter(b => !b.querySelector(':scope > svg.gl-ic')).map(b => b.innerText.trim());
              return { pastas, semIcone, total: document.querySelectorAll('#vg-menu .vg-cat .tab-btn').length, areas: nomes('#vg-menu .rt-area-cab > svg.gl-ic') }; })()""")
            caso('lateral: nenhuma página nem área com o ícone genérico de pasta', not ic['pastas'] and ic['total'] > 10, ic)
            caso('lateral: toda página tem ícone', not ic['semIcone'], ic['semIcone'])

            # ---------- 2. área: nome abre a página; só a setinha abre o submenu
            ar = pa.evaluate("""(() => { const l = Array.from(document.querySelectorAll('#vg-menu .rt-area')).filter(a => a.querySelectorAll('.rt-subs .tab-btn').length >= 2 && getComputedStyle(a).display !== 'none' && !a.querySelector('.rt-subs .tab-btn.active'));
              return l.length ? l[0].dataset.area : ''; })()""")
            caso('há área com submenu para testar', bool(ar), ar)
            if ar:
                A = "document.querySelector('#vg-menu .rt-area[data-area=\"%s\"]')" % ar
                pa.evaluate(A + ".querySelector(':scope > .rt-area-cab').click()"); pa.wait_for_timeout(1500)
                s1 = pa.evaluate("(() => { const a = %s; return { aberta: a.classList.contains('aberta'), ativa: !!a.querySelector('.rt-subs .tab-btn.active'), seta: a.querySelector('.rt-area-seta').getAttribute('aria-expanded') }; })()" % A)
                caso('tocar no nome da área abre a página dela sem abrir as páginas embaixo', s1 == {'aberta': False, 'ativa': True, 'seta': 'false'}, s1)
                pa.evaluate(A + ".querySelector(':scope > .rt-area-seta').click()"); pa.wait_for_timeout(60)
                s2 = pa.evaluate("(() => { const a = %s, g = a.querySelector('.rt-subs-g'); return { aberta: a.classList.contains('aberta'), seta: a.querySelector('.rt-area-seta').getAttribute('aria-expanded'), anim: g.getAnimations().length, rotulo: a.querySelector('.rt-area-seta').getAttribute('aria-label') }; })()" % A)
                caso('setinha abre as páginas da área (com transição, mesmo com reduzir movimento)', s2['aberta'] and s2['seta'] == 'true' and s2['anim'] > 0 and s2['rotulo'].startswith('Esconder'), s2)
                pa.wait_for_timeout(600)
                caso('páginas da área visíveis depois de abrir', pa.evaluate("(() => { " + V + " return Array.from(%s.querySelectorAll('.rt-subs .tab-btn')).filter(v).length >= 2 && %s.querySelector('.rt-subs-g').getBoundingClientRect().height > 40; })()" % (A, A)))
                foto(pa, 'v424-01-area-aberta')
                pa.evaluate(A + ".querySelector(':scope > .rt-area-seta').click()"); pa.wait_for_timeout(600)
                caso('setinha de novo esconde as páginas', pa.evaluate("(() => { const a = %s; return !a.classList.contains('aberta') && a.querySelector('.rt-subs-g').getBoundingClientRect().height < 2; })()" % A))
            # grupo inteiro recolhe com animação de altura
            g = pa.evaluate("(() => { const t = Array.from(document.querySelectorAll('#tabstrip .rt-grupo-tog')).find(b => getComputedStyle(b).display !== 'none'); if (!t) return null; t.click(); const c = document.querySelector('#vg-menu .vg-cat[data-cat=\"' + t.dataset.cat + '\"] > .vg-grupo-itens'); return { cat: t.dataset.cat, anim: c ? c.getAnimations().length : -1 }; })()")
            caso('recolher um grupo do menu anima a altura', g and g['anim'] > 0, g)
            if g:
                pa.wait_for_timeout(500); pa.evaluate("document.querySelector('#tabstrip .rt-grupo-tog[data-cat=\"%s\"]').click()" % g['cat']); pa.wait_for_timeout(600)

            # ---------- 3. favoritos: cartão de vidro, título cinza, "+"
            fv = pa.evaluate("""(() => { const cab = document.querySelector('#vg-favs .vg-favs-tog span:not(.vg-favs-est)'), l = document.querySelector('#vg-favs .vg-favs-lista'), s = getComputedStyle(l), sc = getComputedStyle(cab);
              const sep = document.querySelector('#tabstrip .rt-grupo-rot span'); const ss = sep ? getComputedStyle(sep) : null;
              return { titulo: cab.textContent, cor: sc.color, corSep: ss ? ss.color : '', raio: parseFloat(s.borderTopLeftRadius), vidro: (s.backdropFilter || s.webkitBackdropFilter || '').indexOf('blur') >= 0, borda: s.borderTopStyle,
                       estrela: getComputedStyle(document.querySelector('#vg-favs .vg-favs-est')).display, mais: !!document.getElementById('vg-favs-mais'), itens: l.querySelectorAll('.vg-fav-item').length }; })()""")
            caso('Favoritos: cartão de vidro com cantos arredondados', fv['raio'] >= 12 and fv['vidro'] and fv['borda'] != 'none', fv)
            caso('Favoritos: título "Favoritos" em cinza como os separadores do menu', fv['titulo'] == 'Favoritos' and fv['cor'] == fv['corSep'] and fv['estrela'] == 'none', fv)
            caso('Favoritos: botão + no título e o favorito já salvo dentro do cartão', fv['mais'] and fv['itens'] == 1, fv)
            pa.click('#vg-favs-mais'); pa.wait_for_timeout(450)
            ad = pa.evaluate("""(() => { const b = document.getElementById('vg-favs-add'); if (!b) return null; const ops = Array.from(b.querySelectorAll('.vg-add-op b')).map(x => x.textContent);
              return { aberto: b.classList.contains('aberto'), foco: document.activeElement === b.querySelector('input'), ops, temChat: ops.some(o => /chat/i.test(o)), anim: getComputedStyle(b).transitionDuration }; })()""")
            caso('+ abre a lista de páginas para adicionar (sem as que já são favoritas), com a busca em foco', ad and ad['aberto'] and ad['foco'] and len(ad['ops']) > 3 and not ad['temChat'], ad)
            foto(pa, 'v424-02-favoritos-mais')
            pa.keyboard.type('anota'); pa.wait_for_timeout(300)
            bus = pa.evaluate("Array.from(document.querySelectorAll('#vg-favs-add .vg-add-op b')).map(x => x.textContent)")
            caso('busca do + filtra pelo nome', len(bus) >= 1 and all(re.search('anota', x, re.I) for x in bus), bus)
            pa.evaluate("document.querySelector('#vg-favs-add .vg-add-op').click()"); pa.wait_for_timeout(1200)
            fv2 = pa.evaluate("Array.from(document.querySelectorAll('#vg-favs .vg-fav-item')).map(x => x.innerText.trim())")
            gr = (F.ler('perfis/' + U['admin']) or {}).get('navFavoritos')
            caso('tocar na página adiciona aos favoritos (e grava no perfil)', len(fv2) == 2 and any(re.search('anota', x, re.I) for x in fv2) and gr and len(gr) == 2, [fv2, gr])
            pa.keyboard.press('Escape'); pa.wait_for_timeout(350)
            caso('Esc fecha a lista do +', not pa.evaluate("!!document.getElementById('vg-favs-add')") and pa.evaluate("document.getElementById('vg-favs-mais').getAttribute('aria-expanded')") == 'false')
            pa.click('#vg-favs-mais'); pa.wait_for_timeout(350); pa.evaluate("document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }))"); pa.wait_for_timeout(350)
            caso('clicar fora (na casca) fecha a lista do +', not pa.evaluate("!!document.getElementById('vg-favs-add')"))
            pa.click('#vg-favs-mais'); pa.wait_for_timeout(350); pa.mouse.click(900, 500); pa.wait_for_timeout(350)
            caso('clicar dentro da ferramenta aberta também fecha a lista do +', not pa.evaluate("!!document.getElementById('vg-favs-add')"))

            # ---------- 4. numerozinhos e brilho
            pa.evaluate("window.__fbFbsacPendentes && window.__fbFbsacPendentes()"); pa.wait_for_timeout(2500)
            QTD = """(() => { const r = {}; document.querySelectorAll('#vg-menu .vg-cat .tab-btn').forEach(b => { const q = b.querySelector(':scope > .vg-qtd'); if (!q) return;
              const sp = b.querySelector(':scope > span:not([class])'); const nm = (sp ? sp.textContent : b.innerText).trim();
              r[nm] = { n: q.classList.contains('on') ? q.firstChild.textContent : '', visivel: getComputedStyle(q).display !== 'none', brilho: sp ? getComputedStyle(sp).animationName : '', parado: b.classList.contains('fb-parado') }; }); return r; })()"""
            q = pa.evaluate(QTD)
            acha = lambda rx: next((v for k, v in q.items() if re.search(rx, k, re.I)), None)
            ch, an, va, sa = acha('chat'), acha('anota'), acha('valida'), acha('fb.?sac')
            caso('Chat: numerozinho 3 (não lidas) e o brilho passando pelo nome', ch and ch['n'] == '3' and ch['visivel'] and ch['brilho'] == 'ltBrilho', ch)
            caso('Minhas Anotações: numerozinho 1 (tarefa recebida) e brilho', an and an['n'] == '1' and an['brilho'] == 'ltBrilho', an)
            caso('Validações: numerozinho 2 e brilho', va and va['n'] == '2' and va['brilho'] == 'ltBrilho', va)
            caso('FB SAC: numerozinho 4 (vem do servidor do atendimento) e brilho', sa and sa['n'] == '4' and sa['brilho'] == 'ltBrilho', [sa, pedidos_sac[:3]])
            sob = pa.evaluate("""(() => { const r = []; document.querySelectorAll('#vg-menu .vg-linha').forEach(l => { const q = l.querySelector('.vg-qtd.on'), e = l.querySelector(':scope > .vg-aba-est'); if (!q || !e) return;
              const a = q.getBoundingClientRect(), b = e.getBoundingClientRect(); if (a.right > b.left + 1 && a.left < b.right - 1) r.push(l.innerText.trim()); }); return r; })()""")
            caso('número e estrelinha de favorito não se sobrepõem', not sob, sob)
            outras = [k for k, v in q.items() if not re.search('chat|anota|valida|fb.?sac', k, re.I)]
            caso('só essas quatro abas ganham número', not outras, outras)
            caso('pedido do número ao FB SAC só lê (/api/wa/pendentes)', pedidos_sac and all(x.startswith(('/api/wa/pendentes', '/api/wa/esperando')) for x in pedidos_sac), pedidos_sac)
            foto(pa, 'v424-03-numeros', clip={'x': 0, 'y': 0, 'width': 300, 'height': 900})
            F.gravar('conversas/cv-v424', dict(F.ler('conversas/cv-v424'), naoLidoPor={U['admin']: 0, U['membro']: 0})); pa.wait_for_timeout(1500)
            ch2 = pa.evaluate(QTD); ch2 = next((v for k, v in ch2.items() if re.search('chat', k, re.I)), None)
            caso('lido no chat: número e brilho somem', ch2 and ch2['n'] == '' and not ch2['visivel'] and not ch2['parado'], ch2)
            pa.evaluate("document.getElementById('tabstrip').classList.add('collapsed')"); pa.wait_for_timeout(400)
            caso('menu recolhido: número no canto do ícone', pa.evaluate("(() => { const q = Array.from(document.querySelectorAll('#vg-menu .vg-qtd.on'))[0]; return !!q && getComputedStyle(q).position === 'absolute' && getComputedStyle(q).display !== 'none'; })()"))
            pa.evaluate("document.getElementById('tabstrip').classList.remove('collapsed')"); pa.wait_for_timeout(400)

            # ---------- 5. Contratos › Contrato de associação: submenu do alto não some
            abrir_pasta(pa, 'contratos', 2500)
            l0 = pilula(pa)
            caso('Contratos: submenu no alto', len(l0) >= 2, l0)
            assoc = next((x for x in l0 if re.search('associa', x, re.I)), None)
            caso('Contratos: tem "Contrato de associação" no submenu', bool(assoc), l0)
            if assoc:
                pa.evaluate("(r) => Array.from(document.querySelectorAll('#gl-cab-ext .gl-ext-abas [role=tab]')).find(b => ((b.getAttribute('aria-label') || b.innerText || '').trim()) === r).click()", assoc); pa.wait_for_timeout(1800)
                l1 = pa.evaluate(PILULA)
                caso('Contrato de associação aberto: submenu continua no alto com o caminho de volta', len(l1) >= 2 and l0[0] in l1 and assoc in l1, l1)
                foto(pa, 'v424-04-contrato-associacao')
                pa.evaluate("(r) => Array.from(document.querySelectorAll('#gl-cab-ext .gl-ext-abas [role=tab]')).find(b => ((b.getAttribute('aria-label') || b.innerText || '').trim()) === r).click()", l0[0]); pa.wait_for_timeout(1800)
                fr = quadro(pa, 'contratos', 5000)
                volta = fr and fr.evaluate("(() => { const m = document.querySelector('body > main'); return !!m && getComputedStyle(m).display !== 'none'; })()")
                caso('voltar pelo submenu do alto reabre a tela de contratos', volta and len(pa.evaluate(PILULA)) >= 2, pa.evaluate(PILULA))

            # ---------- 6. estrelas do tema e menu do perfil (com reduzir movimento)
            est = pa.evaluate("""(() => { const t = document.getElementById('rt-tema'); if (!t) return null; const e = Array.from(t.querySelectorAll('.tema-estrela')).map(s => { const c = getComputedStyle(s); return [c.animationName, c.animationPlayState, c.opacity]; });
              return { escuro: t.getAttribute('data-escuro'), est: e }; })()""")
            caso('chave de tema no escuro: estrelas piscando (animação temaEstrelaPisca rodando)', est and est['escuro'] == 'true' and len(est['est']) >= 3 and all(x[0] == 'temaEstrelaPisca' and x[1] == 'running' for x in est['est']), est)
            pa.wait_for_timeout(700)
            est2 = pa.evaluate("Array.from(document.querySelectorAll('#rt-tema .tema-estrela')).map(s => getComputedStyle(s).opacity)")
            caso('estrelas mudam de brilho com o tempo', est and est2 != [x[2] for x in est['est']], [est and [x[2] for x in est['est']], est2])
            pa.click('#user-menu-btn'); pa.wait_for_timeout(60)
            mn = pa.evaluate("(() => { const d = document.getElementById('user-menu-dropdown'); return d ? { aberto: d.classList.contains('open'), anim: getComputedStyle(d).animationName } : null; })()")
            caso('menu do perfil abre com animação (cresce do botão)', mn and mn['aberto'] and mn['anim'] == 'ltMenuAbre', mn)
            pa.keyboard.press('Escape'); pa.mouse.click(900, 600); pa.wait_for_timeout(300)

            # ---------- 7. recorte da foto: Minha conta (portal) e Perfil (ferramenta)
            pa.evaluate("window.__fbPortal.selectTab(window.__fbPortal.abas()[0].id)"); pa.wait_for_timeout(800)
            testar_recorte(pa, '#dados-foto-input', '#dados-foto-preview', 'Minha conta', img)
            if abrir_pasta(pa, 'perfil', 2500):
                fr = quadro(pa, 'perfil')
                if fr:
                    try: fr.wait_for_selector('#photo-input', state='attached', timeout=15000)
                    except Exception: pass
                    testar_recorte(fr, '#photo-input', '#photo-preview', 'Perfil', img)
                else: caso('Perfil abre', False)

            # ---------- 8. Matriz de Demandas legível no escuro
            if abrir_pasta(pa, 'matriz-demandas', 3500):
                fr = quadro(pa, 'matriz-demandas')
                k = fr and fr.evaluate("""(() => { const lum = c => { const m = c.match(/[\\d.]+/g).map(Number); const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); };
                  const ks = []; document.querySelectorAll('.person-avatar, .mk-tab.mk-active, .mk-chip-on, .mk-btn, .flow-num, .btn.primary').forEach(e => { const s = getComputedStyle(e); if (!e.getClientRects().length) return; const a = lum(s.color), b = lum(s.backgroundColor); ks.push(+((Math.max(a, b) + .05) / (Math.min(a, b) + .05)).toFixed(2)); });
                  return { n: ks.length, min: ks.length ? Math.min(...ks) : 99 }; })()""")
                caso('Matriz de Demandas no escuro: avatares, chips e botões com letra legível (contraste ≥ 3)', k and (k['n'] == 0 or k['min'] >= 3), k)

            # ---------- 9. FB SAC acompanha o tema do portal
            if abrir_pasta(pa, 'fb-sac', 3000):
                fr = quadro(pa, 'fb-sac')
                t1 = fr and fr.evaluate("document.documentElement.getAttribute('data-tema')")
                caso('FB SAC dentro do portal escuro: tela escura', t1 == 'escuro', t1)
                pa.click('#rt-tema'); pa.wait_for_timeout(900)
                t2 = fr and fr.evaluate("document.documentElement.getAttribute('data-tema')")
                caso('trocar para o claro no portal: FB SAC fica claro na hora', pa.evaluate("document.documentElement.getAttribute('data-theme')") == 'light' and t2 is None, t2)
                pa.click('#rt-tema'); pa.wait_for_timeout(900)
                caso('voltar ao escuro: FB SAC escuro de novo', fr.evaluate("document.documentElement.getAttribute('data-tema')") == 'escuro')

            # ---------- 10. claro: favoritos e números legíveis; celular
            pa.click('#rt-tema'); pa.wait_for_timeout(900)
            abrir_pasta(pa, 'chat', 1500)
            foto(pa, 'v424-05-claro')
            cl = pa.evaluate("(() => { const l = getComputedStyle(document.querySelector('#vg-favs .vg-favs-lista')); return { fundo: l.backgroundColor, raio: l.borderTopLeftRadius, tema: document.documentElement.getAttribute('data-theme') }; })()")
            caso('tema claro: cartão dos favoritos continua de vidro arredondado', cl['tema'] == 'light' and float(cl['raio'].replace('px', '')) >= 12, cl)
            pa.click('#rt-tema'); pa.wait_for_timeout(600)
            pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(1500)
            lado = pa.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")
            caso('celular: sem rolagem lateral', lado, pa.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
            foto(pa, 'v424-06-celular')
            pa.set_viewport_size({'width': 1440, 'height': 900}); pa.wait_for_timeout(800)

            # "client is offline": saturação do servidor de teste com várias ferramentas abertas (já aparecia antes desta versão)
            erros = [c for c in F.console if '| ERRO |' in c and 'client is offline' not in c]
            caso('sem erros de script', not erros, erros[:5])
            fora = [u for u in F.pedidos_producao if not u.endswith('/turn') and not u.startswith(SAC_API + '/')]
            caso('nenhum pedido à produção (fora o /turn do Chat e o FB SAC respondido pelo teste)', not fora, fora[:5])
            b.close()
    finally:
        try: site.terminate()
        except Exception: pass
    ok = sum(1 for _, o, _ in R if o)
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

if __name__ == '__main__':
    main()
