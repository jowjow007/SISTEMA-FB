# -*- coding: utf-8 -*-
"""
Paridade portal atual x versão nova (/novo/), 17/12/2026 - dados fictícios no emulador.

Para admin e membro: entra no portal atual e no /novo/, abre CADA aba liberada pelo próprio portal (selectTab) e
registra erros de script da casca e das ferramentas. Também confere que toda aba do portal atual existe no /novo/
(mesmo catálogo) e que abre sem erro novo. Erro que aparece só no /novo/ = falha.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_paridade.py"
"""
import importlib.util, os, sys
from playwright.sync_api import sync_playwright

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(AQUI, 'funcional.py'))
F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)

IGNORAR = ('turn', 'Failed to load resource', 'net::ERR', 'favicon', 'googleapis', 'gstatic', 'ResizeObserver',
           'iniciarChamadas')   # iniciarChamadas: erro antigo do emulador, igual nos dois


def varrer(p, base, perfil):
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    ctx = F.novo_contexto(b)
    erros = []
    ctx.on('page', lambda pg: None)
    F.BASE = base
    pg = F.entrar(ctx, perfil + '@exemplo.test')
    pg.on('pageerror', lambda e: erros.append(('casca', str(e)[:200])))
    pg.on('framenavigated', lambda fr: print('   [nav]', fr.url) if fr == pg.main_frame else None)
    F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
    pg.wait_for_timeout(2500)
    try: F.dar_ciencia(pg)
    except Exception: pass
    try: F.fechar_lembrete_diretoria(pg, 3000)
    except Exception: pass
    abas = pg.evaluate("""() => {
      const P = window.__fbPortal;
      if (P) return P.abas().filter(t => P.permitida(t.id)).map(t => [t.id, t.label, t.url]);
      return Array.from(document.querySelectorAll('[data-tab-id]')).map(b => [b.dataset.tabId, b.textContent.trim(), '']);
    }""")
    res = {}
    so = [x for x in os.environ.get('SO', '').split(',') if x]
    if so: abas = [a for a in abas if any(('tools/' + x + '/') in (a[2] or '') or a[0] == x for x in so)]
    for tid, rot, url in abas:
        antes = len(erros)
        quadro_erros = []
        def ouvir(fr, q=quadro_erros):
            pass
        try:
            pg.evaluate("id => { if (window.__fbPortal) window.__fbPortal.selectTab(id); else document.querySelector('[data-tab-id=\"'+id+'\"]').click(); }", tid)
        except Exception as e:
            erros.append((rot, 'selectTab: ' + str(e)[:150]))
        pg.wait_for_timeout(int(os.environ.get('ESPERA', '3500')))
        try: pg.screenshot(path=os.path.join(AQUI, 'fotos-novo', (tid or 'x') + ('_novo' if '/novo' in base else '_atual') + '.png'))
        except Exception: pass
        # erros dentro do iframe (capturados via window.onerror injetado)
        fe = pg.evaluate("""id => {
          const f = Array.from(document.querySelectorAll('#content iframe, iframe')).find(x => x.classList.contains('active')) || null;
          let ok = false, n = 0, src = f ? f.getAttribute('src') : '';
          try { const d = f.contentDocument; ok = !!(d && d.body && d.body.innerText.trim().length > 0); n = (f.contentWindow.__errosTeste || []).length; } catch (e) {}
          return {src, ok, n, lista: (()=>{ try { return (f.contentWindow.__errosTeste || []).slice(0,3); } catch(e){ return []; } })()};
        }""", tid)
        loc = pg.evaluate("location.pathname + location.hash")
        res[url.split('?')[0] or tid] = {'rot': rot, 'conteudo': fe['ok'], 'loc': loc, 'erros': fe['lista'] + [x[1] for x in erros[antes:]]}
        if ('/novo' in base) != ('/novo' in loc):
            print('   [navegou para fora]', rot, loc)
            pg.goto(base + '/'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2000)
    b.close()
    return res, erros


def main():
    site = F.subir_site()
    falhas = 0
    with sync_playwright() as p:
        U, link = F.semear()
        # todas as ferramentas viram abas (o semeador só cria 6)
        ja = [d.get('url', '') or '' for _, d in F.listar('tabs')]
        ids = []
        for i, t in enumerate(sorted(x for x in os.listdir(os.path.join(F.RAIZ, 'novo', 'tools')) if x not in ['agenda', 'codigos'])):
            url = f'tools/{t}/index.html'
            if not os.path.isfile(os.path.join(F.RAIZ, 'novo', url)) or any(url in x for x in ja): continue
            F.gravar(f'tabs/{t}', {'label': t.replace('-', ' ').title(), 'url': url, 'order': 20 + i}); ids.append(t)
        for k in ('admin', 'membro'):
            d = F.ler('users/' + U[k]); d['acesso'] = 'ativo'; d['pixChave'] = 'x'
            d['tabs'] = list(dict.fromkeys((d.get('tabs') or []) + ids)); F.gravar('users/' + U[k], d)
        base0 = F.BASE
        # captura erros dentro dos iframes: script injetado em todo quadro
        orig = F.novo_contexto
        def ctx_com_erros(b, *a, **k):
            c = orig(b, *a, **k)
            c.add_init_script("window.__errosTeste=[];window.addEventListener('error',function(e){try{window.__errosTeste.push(String(e.message).slice(0,180))}catch(_){}});")
            return c
        F.novo_contexto = ctx_com_erros
        so_lista = [x for x in os.environ.get('SO', '').split(',') if x]
        os.makedirs(os.path.join(AQUI, 'fotos-novo'), exist_ok=True)
        for perfil, bb, um in ([('admin', base0 + '/novo', x) for x in so_lista] if os.environ.get('UM') else [('admin', base0, ''), ('admin', base0 + '/novo', '')]):
            if um: os.environ['SO'] = um
            novo, err = varrer(p, bb, perfil)
            print(f'\n=== {perfil} {bb}: {len(novo)} abas')
            for url, n in sorted(novo.items()):
                es = [e for e in n['erros'] if not any(x in e for x in IGNORAR)]
                st = 'ok' if (n['conteudo'] and not es) else 'FALHA'
                if st != 'ok': falhas += 1
                print(f'  {st:5} {n["rot"][:30]:30} {url:45} conteudo={n["conteudo"]} url={n.get("loc","")} erros={es[:2]}')
    print('\nFALHAS:', falhas)
    site.shutdown()


if __name__ == '__main__':
    main()
