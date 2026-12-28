# -*- coding: utf-8 -*-
"""Versão nova: pedidos de 27/12/2026 (v420) — teste no emulador com contas e dados fictícios.

Confere: Todas as páginas dentro de Escritório › Aprender (padrão e organização antiga), Início/Todas as páginas entrando em área
no organizador, Apagar aba (sem outro lugar vai para Abas inativas, no fim; com outro lugar só sai daquele lugar), Reativar,
Salvar no portal e a aba inativa invisível para todos (menu, celular, busca, Todas as páginas, favoritos), Administração com as
seções numa pílula compacta à frente do título (como a chave de tema), e o FB SAC com bordas mais abertas e o botão
Cobrança | Atendimento (opcional: FBSAC_SERVIDOR=caminho do servidor local de teste e FBSAC_RAIZ=pasta do FB SAC).
Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_v420.py"
"""
import importlib.util, os, re, sys, time, subprocess, urllib.request, urllib.parse
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')
SAC_SRV, SAC_RAIZ = os.environ.get('FBSAC_SERVIDOR', ''), os.environ.get('FBSAC_RAIZ', '')
SAC_API = 'https://portal-fb-whatsapp-dev.jowjow07.workers.dev'

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:300]) if det and not ok else ''))
    sys.stdout.flush()

def foto(pg, nome, **k):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'), **k)

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"
def abrir_novo(ctx, email):
    pg = F.entrar(ctx, email)
    F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, PRONTO, 30000); pg.wait_for_timeout(2500)
    try: F.fechar_lembrete_diretoria(pg, 2500)
    except Exception: pass
    return pg

def abrir_pasta(pg, pasta, espera=3500):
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

def organizador(pa):
    pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1200)
    F.esperar(pa, "!!document.getElementById('rt-adm-org-bt')", 10000)
    pa.evaluate("document.getElementById('rt-adm-org-bt').click()")
    F.esperar(pa, "!!document.querySelector('#rt-adm-org iframe.rt-org-quadro')", 8000)
    for _ in range(60):
        fr = next((f for f in pa.frames if 'organizar-menu.html' in f.url), None)
        if fr and fr.evaluate("!!window.__organizar"): return fr
        pa.wait_for_timeout(300)
    return None

V = "const v = e => !!e && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0;"
# onde está o "Todas as páginas" na lateral
ONDE_PAGINAS = "(() => { const p = document.querySelector('#vg-menu .vg-fixo-proxy[data-vg-fixo=\"paginas\"]'); const a = p && p.closest('.rt-area'); return { area: a ? a.dataset.area : '', grupo: p ? (p.closest('.vg-cat') || {dataset: {}}).dataset.cat || '' : '', fim: !!document.querySelector('#vg-menu > .vg-fim-bloco') }; })()"
# acha um item do estado do organizador (inclusive dentro de áreas e na lista de inativas)
EST = "const E = window.__organizar.estado(); const acha = (pred) => { for (const g of E.especiais.concat(E.grupos)) for (const x of g.itens) { if (pred(x, g)) return [x, g]; if (x.tipo === 'area') for (const y of x.itens) if (pred(y, g)) return [y, x]; } for (const x of (E.inativos || [])) if (pred(x)) return [x, 'inativas']; return [null, null]; };"
def est(fr, js):
    return fr.evaluate("(() => { " + EST + " " + js + " })()")

def main():
    site = F.subir_site()
    srv = None
    if SAC_SRV and SAC_RAIZ:
        srv = subprocess.Popen(['node', SAC_SRV, SAC_RAIZ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')
        print('servidor local do FB SAC:', srv.stdout.readline().strip())
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            # favoritos fictícios do membro: Treinamentos (vai ficar inativa) e Chat
            pf = F.ler('perfis/' + U['membro']) or {}; pf['navFavoritos'] = ['treinamentos', 'chat']; F.gravar('perfis/' + U['membro'], pf)
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'.*/novo/tools/(condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            if srv:
                tok = urllib.request.urlopen('http://127.0.0.1:8782/__token?uid=admin').read().decode()
                def sac(route):
                    r = route.request
                    if r.method == 'OPTIONS':
                        return route.fulfill(status=204, headers={'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type,x-anexo', 'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE'})
                    h = dict(r.headers); h['authorization'] = 'Bearer ' + tok; h['origin'] = 'http://127.0.0.1:8781'
                    resp = route.fetch(url=r.url.replace(SAC_API, 'http://127.0.0.1:8782'), headers=h)
                    hh = dict(resp.headers); hh['access-control-allow-origin'] = F.BASE
                    route.fulfill(response=resp, headers=hh)
                ctx.route(SAC_API + '/**', sac)
            pa = abrir_novo(ctx, 'admin@exemplo.test')

            # ---------- 1. Todas as páginas dentro de Aprender
            o = pa.evaluate(ONDE_PAGINAS)
            caso('padrão: Todas as páginas dentro de Escritório › Aprender (não mais no fim do menu)', o == {'area': 'aprender', 'grupo': 'escritorio', 'fim': False}, o)
            # v424: o nome da área abre a página; a setinha é que mostra as páginas embaixo
            pa.evaluate("document.querySelector('#vg-menu .rt-area[data-area=\"aprender\"] > .rt-area-seta').click()"); pa.wait_for_timeout(700)
            sub = pa.evaluate("(() => { " + V + " const ar = document.querySelector('#vg-menu .rt-area[data-area=\"aprender\"]'); const px = ar.querySelector('.vg-fixo-proxy');"
                              " const its = Array.from(ar.querySelectorAll('.rt-subs > *')).filter(v); return { vis: v(px), ultimo: its[its.length - 1] === (px && (px.closest('.vg-linha') || px)), nomes: its.map(e => e.innerText.trim()) }; })()")
            caso('Aprender aberto: Todas as páginas visível como último item do submenu', sub['vis'] and sub['ultimo'] and 'Todas as páginas' in sub['nomes'][-1], sub)
            foto(pa, 'v420-01-aprender')
            pa.evaluate("document.querySelector('#vg-menu .rt-area[data-area=\"aprender\"] .vg-fixo-proxy').click()"); pa.wait_for_timeout(900)
            caso('Todas as páginas abre o mapa de dentro de Aprender', pa.evaluate("(() => { " + V + " return v(document.getElementById('pt-mapa')); })()"))
            pa.evaluate("(document.getElementById('pt-mapa-fechar') || {click(){}}).click()"); pa.wait_for_timeout(500)
            # organização antiga (sem fixos: 2) com Todas as páginas no fim do último grupo vai para Aprender; nova fica onde foi posta
            mig = pa.evaluate("""() => { const c = JSON.parse(JSON.stringify(window.__fbMenuCfg.config()));
              const tira = l => l.forEach(x => { if (x.itens) { const i = x.itens.findIndex(y => y.fixo === 'paginas'); if (i >= 0) x.itens.splice(i, 1); tira(x.itens); } });
              tira(c.menu); c.menu[c.menu.length - 1].itens.push({ fixo: 'paginas' });
              const onde = cf => { for (const g of cf.menu) for (const x of g.itens) { if (x.fixo === 'paginas') return 'grupo:' + g.id; if (x.area) for (const y of x.itens) if (y.fixo === 'paginas') return 'area:' + x.area; } return ''; };
              const velho = Object.assign({}, c); delete velho.fixos; const novo = Object.assign({}, c, { fixos: 2 });
              return [onde(window.__fbMenuCfg.limpar(velho)), onde(window.__fbMenuCfg.limpar(novo)), c.menu[c.menu.length - 1].id]; }""")
            caso('organização salva antes (Todas as páginas no fim) passa para Aprender; a nova fica onde foi posta', mig[0] == 'area:aprender' and mig[1] == 'grupo:' + mig[2], mig)

            # ---------- 2. organizador: fixos entram em área; Apagar; Abas inativas; Reativar
            fr = organizador(pa)
            caso('organizador abriu', fr is not None)
            apr = est(fr, "const [f, ar] = acha(x => x.tipo === 'fixo' && x.fixo === 'paginas'); return ar && ar.tipo === 'area' ? ar.rot : '';")
            caso('organizador: Todas as páginas aparece dentro de Aprender', apr == 'Aprender', apr)
            r = est(fr, "const [f] = acha(x => x.tipo === 'fixo' && x.fixo === 'inicio'); let ar = null; for (const g of E.grupos) for (const x of g.itens) if (x.tipo === 'area' && !ar) ar = x; return [window.__organizar.mover(f.id, 'a:' + ar.id, 0), ar.rot];")
            dentro = est(fr, "const [f, ar] = acha(x => x.tipo === 'fixo' && x.fixo === 'inicio'); return ar && ar.tipo === 'area' ? ar.rot : '';")
            caso('Início também entra numa área (submenu)', r[0] is True and dentro == r[1], [r, dentro])
            fr.click('#bt-desfazer'); fr.wait_for_timeout(300)
            caso('desfazer devolve o Início ao lugar', est(fr, "const [f, g] = acha(x => x.tipo === 'fixo' && x.fixo === 'inicio'); return g && g.tipo !== 'area' && g.itens[0] === f;"))
            nb = fr.evaluate("Array.from(document.querySelectorAll('.card[data-tipo=\"aba\"]:not(.inativa)')).filter(c => !c.classList.contains('rec')).length")
            na = fr.evaluate("document.querySelectorAll('.card[data-tipo=\"aba\"] [data-acao=\"apagar\"]').length")
            caso('cada aba tem o botão Apagar', nb > 10 and na >= nb - 1, [nb, na])
            caso('Abas inativas no fim da tela (vazia por enquanto)', fr.evaluate("(() => { const b = document.querySelector('.bloco-inat'); const bs = Array.from(document.querySelectorAll('.bloco')); return !!b && bs[bs.length - 1] === b && !b.querySelector('.card'); })()"))
            # Apagar Treinamentos (só está em Aprender): pede confirmação e vai para Abas inativas
            tid = est(fr, "const [x] = acha(y => y.f === 'treinamentos'); return x.id;")
            fr.evaluate("(id) => document.querySelector('.card[data-id=\"' + id + '\"] [data-acao=\"apagar\"]').click()", tid); fr.wait_for_timeout(300)
            dlg = fr.evaluate("(() => { const v = document.querySelector('.veu'); return v ? v.innerText : ''; })()")
            caso('Apagar pede confirmação e explica que vai para Abas inativas', 'Abas inativas' in dlg and 'Apagar' in dlg, dlg[:200])
            fr.click('.veu [data-n]'); fr.wait_for_timeout(200)
            caso('Cancelar não apaga', est(fr, "const [x, g] = acha(y => y.f === 'treinamentos'); return g !== 'inativas';"))
            fr.evaluate("(id) => document.querySelector('.card[data-id=\"' + id + '\"] [data-acao=\"apagar\"]').click()", tid); fr.wait_for_timeout(300)
            fr.click('.veu [data-s]'); fr.wait_for_timeout(500)
            ina = fr.evaluate("Array.from(document.querySelectorAll('.bloco-inat .card.inativa .nome')).map(n => n.childNodes[0].textContent.trim())")
            caso('Treinamentos foi para Abas inativas (no fim), com Reativar', ina == [est(fr, "const [x] = acha(y => y.f === 'treinamentos'); return x.rot;")] and fr.evaluate("!!document.querySelector('.bloco-inat .card.inativa [data-acao=\"reativar\"]')"), ina)
            caso('a conta das abas continua completa (a inativa continua no sistema)', fr.evaluate("document.getElementById('conferencia').textContent").startswith('✓'), fr.evaluate("document.getElementById('conferencia').textContent"))
            foto(pa, 'v420-02-inativas')
            # Notícias também vai para inativas e depois volta com Reativar (para o mesmo lugar)
            lug = est(fr, "const [x, ar] = acha(y => y.f === 'noticias'); return [x.id, ar.rot, ar.itens.indexOf(x)];")
            caso('Apagar pela função também manda para inativas', fr.evaluate("(id) => window.__organizar.apagar(id)", lug[0]) is not False and est(fr, "const [x, g] = acha(y => y.f === 'noticias'); return g === 'inativas';"))
            fr.evaluate("(id) => document.querySelector('.bloco-inat .card[data-id=\"' + id + '\"] [data-acao=\"reativar\"]').click()", lug[0]); fr.wait_for_timeout(400)
            volta = est(fr, "const [x, ar] = acha(y => y.f === 'noticias'); return [ar && ar.rot, ar && ar.itens ? ar.itens.indexOf(x) : -1];")
            caso('Reativar devolve Notícias para o mesmo lugar (Aprender)', volta == [lug[1], lug[2]], [volta, lug])
            # atalho repetido: uma cópia do Chat no topo; apagar a cópia não manda o Chat para inativas
            dup = fr.evaluate("""(() => { const E = window.__organizar.estado(); const top = E.especiais[0];
              let orig = null; for (const g of E.grupos) for (const x of g.itens) { if (x.f === 'chat') orig = x; }
              if (!orig) return null; const copia = Object.assign({}, orig, { id: 'dup-teste' }); top.itens.push(copia); return copia.id; })()""")
            r = fr.evaluate("(id) => window.__organizar.apagar(id)", dup) if dup else False
            sobra = est(fr, "const [x, g] = acha(y => y.id === 'dup-teste'); const [c, gc] = acha(y => y.f === 'chat'); return [!!x, gc !== 'inativas' && !!c, (E.inativos || []).some(y => y.f === 'chat')];")
            caso('apagar um atalho cuja aba está em outro lugar só tira o atalho (não vai para inativas)', dup and sobra == [False, True, False], [dup, r, sobra])
            caso('Administração e áreas não têm Apagar', fr.evaluate("!document.querySelector('.card.area [data-acao=\"apagar\"]') && !Array.from(document.querySelectorAll('.card [data-acao=\"apagar\"]')).some(b => /Administra/.test(b.closest('.card').textContent))"))
            # ---------- 3. Salvar no portal
            fr.click('#bt-concluir'); fr.wait_for_timeout(300)
            txt = fr.evaluate("(document.querySelector('.veu .resumo') || {}).innerText || ''")
            caso('janela de salvar diz o que foi para Abas inativas', 'inativas' in txt.lower(), txt[:300])
            fr.click('.veu [data-s]')
            t0 = time.time(); F.esperar(fr, "!document.querySelector('.veu')", 90000)
            print('  (gravação confirmada em %.1f s)' % (time.time() - t0))
            doc = F.ler('configPortal/menuNovo') or {}
            caso('gravado: inativos = Treinamentos; fixos: 2', doc.get('inativos') == [{'f': 'treinamentos'}] and doc.get('fixos') == 2, {k: doc.get(k) for k in ('inativos', 'fixos')})
            F.esperar(pa, "window.__fbMenuCfg.inativa('treinamentos')", 10000)
            ok_menu = pa.evaluate("(() => { " + V + " const b = Array.from(document.querySelectorAll('#vg-menu .tab-btn')).filter(x => (window.__fbPortal.abas().find(a => a.id === x.dataset.tabId || a.id === x.dataset.id) || {}).url === 'tools/treinamentos/index.html' || /Treinamentos/.test(x.textContent));"
                                  " return { n: b.length, vis: b.filter(v).length, cls: b.every(x => x.classList.contains('vg-inativa') || x.classList.contains('vg-promo')) }; })()")
            caso('admin: Treinamentos some do menu (continua no portal, escondida)', ok_menu['vis'] == 0, ok_menu)
            o = pa.evaluate(ONDE_PAGINAS)
            caso('Todas as páginas continua em Aprender depois de salvar', o['area'] == 'aprender', o)
            ent = pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').includes('tools/treinamentos/')); return !!t; })()")
            caso('a aba continua no sistema (registrada, só invisível)', ent)
            # (sem service worker neste navegador: com ele, a rota abaixo não vê os arquivos servidos do cache)
            b2 = b.new_context(accept_downloads=True, viewport={'width': 1280, 'height': 900}, service_workers='block')
            for ev, fn in (('request', lambda req: F.pedidos_producao.append(req.url[:120]) if any((urllib.parse.urlparse(req.url).hostname or '').endswith(x) for x in F.PRODUCAO) and (urllib.parse.urlparse(req.url).hostname or '') != 'fonts.googleapis.com' else None),):
                b2.on(ev, fn)
            b2.on('page', lambda pg: pg.on('pageerror', lambda e: F.console.append('membro | ERRO | ' + str(e)[:220])))
            # o /novo/ ainda manda quem não é admin para o portal atual (a troca para todos é em 28/12/2026); só neste navegador de
            # teste o membro fictício fica no /novo/, para conferir o menu de quem não é administrador
            def sem_trava(route):
                resp = route.fetch(); corpo = resp.text()
                assert "perfil.role !== 'admin'" in corpo
                route.fulfill(response=resp, body=corpo.replace("perfil.role !== 'admin') { location.replace('/')", "false) { location.replace('/')"))
            b2.route(re.compile(r'.*/novo/assets/layout-visao-geral\.js.*'), sem_trava)
            def sem_trava_ds(route):   # a mesma trava dentro das ferramentas
                resp = route.fetch(); corpo = resp.text()
                assert "d.data().role !== 'admin') sair();" in corpo
                route.fulfill(response=resp, body=corpo.replace("d.data().role !== 'admin') sair();", "false) sair();"))
            b2.route(re.compile(r'.*/novo/assets/ds-teste\.js.*'), sem_trava_ds)
            b2.route(re.compile(r'.*/novo/tools/(condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            pm = abrir_novo(b2, 'membro@exemplo.test')
            F.esperar(pm, "window.__fbMenuCfg.inativa('treinamentos')", 15000); pm.wait_for_timeout(1500)
            m = pm.evaluate("(() => { " + V + " const vis = Array.from(document.querySelectorAll('#vg-menu .tab-btn, #vg-menu .vg-promo')).filter(v).map(b => b.innerText.trim());"
                            " const favs = Array.from(document.querySelectorAll('#vg-favs .vg-favs-lista > *')).filter(v).map(b => b.innerText.trim());"
                            " return { menu: vis.some(t => /Treinamentos/i.test(t)), noticias: vis.length > 0, favs: favs }; })()")
            caso('membro: Treinamentos não aparece no menu', not m['menu'], m)
            caso('membro: favorito de aba inativa some (o Chat continua)', not any('Treinamentos' in x for x in m['favs']) and any('Chat' in x for x in m['favs']), m['favs'])
            pm.fill('#global-search', 'treinamentos'); pm.wait_for_timeout(700)
            bus = pm.evaluate("(() => { " + V + " return Array.from(document.querySelectorAll('#vg-menu .tab-btn, #vg-achados *')).filter(v).map(e => e.innerText.trim()).filter(t => /Treinamentos/i.test(t)); })()")
            caso('membro: a busca não acha a aba inativa', not bus, bus)
            pm.fill('#global-search', ''); pm.wait_for_timeout(400)
            pm.evaluate("(() => { const x = document.querySelector('.vg-fixo-proxy[data-vg-fixo=\"paginas\"]') || document.getElementById('pt-nav-mapa'); if (x) x.click(); else if (window.__ptMapa) window.__ptMapa.abrir(); })()"); pm.wait_for_timeout(900)
            mapa = pm.evaluate("(document.getElementById('pt-mapa-c') || {}).innerText || ''")
            caso('membro: Todas as páginas não lista a aba inativa', len(mapa) > 50 and 'Treinamentos' not in mapa, mapa[:120])
            pm.evaluate("(document.getElementById('pt-mapa-fechar') || {click(){}}).click()"); pm.wait_for_timeout(300)
            pm.set_viewport_size({'width': 390, 'height': 844}); pm.wait_for_timeout(700)
            pm.evaluate("document.getElementById('mbn-menu').click()"); pm.wait_for_timeout(800)
            cel = pm.evaluate("(() => { " + V + " return Array.from(document.querySelectorAll('.tab-btn, .vg-promo')).filter(v).map(b => b.innerText.trim()).filter(t => /Treinamentos/i.test(t)); })()")
            ncel = pm.evaluate("(() => { " + V + " return Array.from(document.querySelectorAll('.tab-btn, .vg-promo')).filter(v).length; })()")
            caso('celular: Treinamentos não aparece no menu (as outras abas sim)', not cel and ncel > 5, [cel, ncel])
            foto(pm, 'v420-03-celular')
            b2.close()

            # ---------- 4. Administração: seções numa pílula compacta à frente do título
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1000)
            F.esperar(pa, "!!document.querySelector('#gl-cab .gl-ext-pilula.gl-pil-compacta')", 8000)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula button[role=tab]')).find(b => /^Usu/.test(b.title)).click()"); pa.wait_for_timeout(900)
            pil = pa.evaluate("""(() => { const p = document.querySelector('#gl-cab .gl-ext-pilula.gl-pil-compacta'); if (!p) return null; const bs = Array.from(p.querySelectorAll('button[role=tab]'));
              const at = bs.find(b => b.getAttribute('aria-selected') === 'true'); const w = b => Math.round(b.querySelector('span').getBoundingClientRect().width);
              const pol = p.querySelector('.gl-pil-pol').getBoundingClientRect(), ra = at && at.getBoundingClientRect();
              const orig = Array.from(document.querySelectorAll('#admin-view .admin-subtabs > button')).filter(b => getComputedStyle(b).display !== 'none' || true);
              return { n: bs.length, ativo: at ? at.title : '', larguraAtivo: at ? w(at) : 0, outrosSemNome: bs.filter(b => b !== at).every(b => w(b) <= 1), titulos: bs.every(b => !!b.title && !!b.getAttribute('aria-label')),
                seps: p.querySelectorAll('.gl-pil-sep').length, polSobre: !!ra && Math.abs(pol.left - ra.left) < 6 && Math.abs(pol.width - ra.width) < 6,
                barra: (() => { const x = document.querySelector('#admin-view .rt-config-barra'), r = x.getBoundingClientRect(); return getComputedStyle(x).visibility === 'hidden' && getComputedStyle(x).position === 'absolute' && r.width <= 1 && r.height <= 1 ? 'escondida' : 'visivel:' + Math.round(r.width) + 'x' + Math.round(r.height); })(), larg: Math.round(p.getBoundingClientRect().width) }; })()""")
            caso('Administração: pílula compacta no título (só ícones; a seção aberta mostra o nome)', bool(pil) and pil['n'] >= 10 and pil['larguraAtivo'] > 20 and pil['outrosSemNome'] and pil['titulos'], pil)
            caso('Administração: separadores entre os blocos e polegar na seção aberta', bool(pil) and pil['seps'] >= 2 and pil['polSobre'], pil)
            caso('Administração: a barra antiga de botões some (fica só a pílula)', bool(pil) and pil['barra'] == 'escondida' and pil['ativo'].startswith('Usu'), pil)
            lt = pa.evaluate("""(() => { const t = document.getElementById('gl-cab-tit'), e = document.querySelector('#gl-cab .gl-cab-ext'); if (!t || !e) return null;
              const a = t.getBoundingClientRect(), b = e.getBoundingClientRect(); return { dy: Math.round(Math.abs((b.top + b.height / 2) - (a.top + a.height / 2))), depois: Math.round(b.left - a.right), cabe: b.right <= window.innerWidth }; })()""")
            caso('Administração: pílula à frente do título, na mesma linha, sem passar da tela', bool(lt) and lt['dy'] <= 14 and lt['depois'] >= 0 and lt['cabe'], lt)
            foto(pa, 'v420-04-admin', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 220})
            pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula button[role=tab]')).find(b => /^Abas$/.test(b.title)).click()"); pa.wait_for_timeout(900)
            tro = pa.evaluate("""(() => { const p = document.querySelector('#gl-cab .gl-ext-pilula'); const at = p && p.querySelector('button[aria-selected=true]');
              const pol = p.querySelector('.gl-pil-pol').getBoundingClientRect(), ra = at.getBoundingClientRect();
              return { ativo: at.title, abas: getComputedStyle(document.getElementById('admin-sub-abas')).display !== 'none', usu: getComputedStyle(document.getElementById('admin-sub-usuarios')).display !== 'none', polSobre: Math.abs(pol.left - ra.left) < 6 }; })()""")
            caso('Administração: tocar em Abas na pílula abre a seção Abas e o polegar vai junto', tro == {'ativo': 'Abas', 'abas': True, 'usu': False, 'polSobre': True}, tro)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula button[role=tab]')).find(b => /Organizar menu/.test(b.title)).click()"); pa.wait_for_timeout(900)
            caso('Administração: Organizar menu pela pílula abre o organizador', pa.evaluate("(() => { const f = document.querySelector('#rt-adm-org iframe'); return !!f && f.getBoundingClientRect().height > 400; })()"))
            # tema escuro
            pa.evaluate("document.documentElement.classList.add('dark'); document.body.classList.add('dark'); (window.__glTema && window.__glTema('escuro'))"); pa.wait_for_timeout(500)
            foto(pa, 'v420-05-admin-escuro', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 220})
            pa.evaluate("document.documentElement.classList.remove('dark'); document.body.classList.remove('dark'); (window.__glTema && window.__glTema('claro'))"); pa.wait_for_timeout(300)

            # ---------- 5. FB SAC: bordas mais abertas e Cobrança | Atendimento (opcional)
            if srv:
                abrir_pasta(pa, 'fb-sac', 5000)
                fs = quadro(pa, 'fb-sac')
                F.esperar(fs, "!document.getElementById('app').hidden", 25000); pa.wait_for_timeout(800)
                bd = pa.evaluate("""(() => { const c = document.getElementById('content'), f = window.__fbPortal.quadroSeExistir(window.__fbPortal.ativa()); const rc = c.getBoundingClientRect(), rf = f.getBoundingClientRect();
                  return { largo: c.classList.contains('gl-largo'), esq: Math.round(rf.left - rc.left), dir: Math.round(rc.right - rf.right) }; })()""")
                caso('FB SAC: painel mais largo, a borda a 12 px do menu lateral (antes 32)', bd['largo'] and bd['esq'] == 12 and bd['dir'] == 12, bd)
                pl = fs.evaluate("(() => { const p = getComputedStyle(document.querySelector('.palco')), c = getComputedStyle(document.querySelector('.casca')); return { fundo: p.backgroundImage + '|' + p.backgroundColor, borda: p.borderTopWidth, pad: c.paddingLeft }; })()")
                caso('FB SAC: sem a moldura cinza de dentro e com menos margem', pl['borda'] == '0px' and 'gradient' not in pl['fundo'] and int(float(pl['pad'][:-2])) <= 10, pl)
                foto(pa, 'v420-06-fbsac')
                n = fs.evaluate("(() => { const n = document.getElementById('numeroSac'); return n ? Array.from(n.querySelectorAll('button')).map(b => b.textContent.trim() + (b.classList.contains('ativo') ? '*' : '')) : null; })()")
                # 28/12/2026: Cobrança passou a se chamar Financeiro
                caso('FB SAC: botão Financeiro | Atendimento (Financeiro aceso)', n == ['Financeiro*', 'Atendimento'], n)
                # 28/12/2026: no portal o Financeiro | Atendimento fica no cabeçalho (o topo da página fica escondido)
                pa.evaluate("document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"1\"]').click()"); fs.wait_for_timeout(900)
                at = fs.evaluate("({ fora: !document.getElementById('numeroFora').hidden, inbox: !document.getElementById('inbox').hidden, con: document.getElementById('conexao').textContent })")
                caso('FB SAC: Atendimento mostra "ainda não ligado" no lugar da caixa', at == {'fora': True, 'inbox': False, 'con': 'Atendimento · ainda no Digisac'}, at)
                foto(pa, 'v420-07-fbsac-atendimento')
                fs.click('#voltarCobranca'); fs.wait_for_timeout(400)
                caso('FB SAC: volta para Cobrança', fs.evaluate("!document.getElementById('inbox').hidden && document.querySelector('#numeroSac button.ativo').dataset.num === 'cobranca'"))
                fs.evaluate("localStorage.removeItem('fbsac-numero')")
                abrir_pasta(pa, 'calculadoras', 1500)
                caso('outra ferramenta volta à margem normal', not pa.evaluate("document.getElementById('content').classList.contains('gl-largo')"))

            erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and ('layout-menu' in c or 'organizar' in c or 'rito' in c or 'ponte' in c or 'proto' in c or 'TypeError' in c or 'ReferenceError' in c))]
            caso('sem erros de script', not erros, erros[:6])
            locais = (SAC_API + '/',)
            caso('nenhum pedido à produção (fora o /turn do Chat e os endereços respondidos pelo teste)', not [u for u in F.pedidos_producao if not u.endswith('/turn') and not u.startswith(locais)], F.pedidos_producao[:5])
            b.close()
    finally:
        if srv: srv.terminate()
    site.shutdown()
    ok = sum(1 for r in R if r[1])
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

if __name__ == '__main__':
    main()
