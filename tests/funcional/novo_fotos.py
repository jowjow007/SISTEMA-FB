# -*- coding: utf-8 -*-
"""
Fotos da versão nova (/novo/) com dados fictícios no emulador, para comparar o visual (menu, topo, telas).
Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/novo_fotos.py"
Variáveis: SAIDA=pasta das fotos (padrão funcional/fotos-novo-visual), TEMA=escuro|claro
"""
import base64, importlib.util, os, sys, time
from playwright.sync_api import sync_playwright

AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(AQUI, 'funcional.py'))
F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
SAIDA = os.environ.get('SAIDA') or os.path.join(AQUI, 'fotos-novo-visual')
os.makedirs(SAIDA, exist_ok=True)


def foto_svg(cor, letra):
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="{cor}"/><circle cx="48" cy="38" r="18" fill="#fff" opacity=".85"/><rect x="18" y="62" width="60" height="40" rx="20" fill="#fff" opacity=".85"/><text x="8" y="20" font-size="14" fill="#fff">{letra}</text></svg>'
    return 'data:image/svg+xml;base64,' + base64.b64encode(svg.encode()).decode()


def preparar():
    U, _ = F.semear()
    ja = [d.get('url', '') or '' for _, d in F.listar('tabs')]
    ids = []
    for i, t in enumerate(sorted(x for x in os.listdir(os.path.join(F.RAIZ, 'novo', 'tools')) if x not in ['agenda', 'codigos'])):
        url = f'tools/{t}/index.html'
        if not os.path.isfile(os.path.join(F.RAIZ, 'novo', url)) or any(url in x for x in ja): continue
        F.gravar(f'tabs/{t}', {'label': t.replace('-', ' ').title(), 'url': url, 'order': 20 + i}); ids.append(t)
    for k in ('admin', 'membro'):
        d = F.ler('users/' + U[k]); d['acesso'] = 'ativo'; d['pixChave'] = 'x'
        d['tabs'] = list(dict.fromkeys((d.get('tabs') or []) + ids)); F.gravar('users/' + U[k], d)
    cores = {'admin': '#7a2b33', 'membro': '#2f5d8a', 'colega': '#3c7a4f', 'vetudo': '#8a6a2f'}
    agora = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    for k, c in cores.items():
        p = F.ler('perfis/' + U[k]) or {}
        p.update({'displayName': k.title() + ' Fictício', 'email': f'{k}@exemplo.test', 'photoBase64': foto_svg(c, k[0].upper())})
        F.gravar('perfis/' + U[k], p)
        F.gravar('presenca/' + U[k], {'estado': 'ausente' if k == 'vetudo' else 'on', 'em': {'__ts__': agora}})
    return U


def main():
    site = F.subir_site()
    with sync_playwright() as p:
        U = preparar()
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
        ctx = F.novo_contexto(b)
        ctx.add_init_script("try{localStorage.setItem('fb-portal-theme', %r)}catch(e){}" % ('light' if os.environ.get('TEMA', 'claro') == 'claro' else 'dark'))
        pg = F.entrar(ctx, 'admin@exemplo.test')
        F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
        pg.set_viewport_size({'width': 1440, 'height': 900})
        pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
        pg.wait_for_timeout(3000)
        try: F.dar_ciencia(pg)
        except Exception: pass
        try: F.fechar_lembrete_diretoria(pg, 3000)
        except Exception: pass
        pg.wait_for_timeout(1500)
        pg.screenshot(path=os.path.join(SAIDA, '01-inicio.png'))
        for nome, alvo in [('02-agenda', 'agenda-teste'), ('03-gestao', 'gestao'), ('04-documentos', 'documentos')]:
            try:
                pg.evaluate("f => { const P = window.__fbPortal; const t = P.abas().find(x => (x.url||'').indexOf('tools/'+f+'/') >= 0); if (t) P.selectTab(t.id); }", alvo)
                pg.wait_for_timeout(3500); pg.screenshot(path=os.path.join(SAIDA, nome + '.png'))
            except Exception as e: print('falhou', nome, e)
        extra = os.environ.get('EXTRA')
        if extra:
            exec(open(extra, encoding='utf-8').read(), {'pg': pg, 'SAIDA': SAIDA, 'os': os, 'F': F})
        b.close()
    site.shutdown()
    print('fotos em', SAIDA)


if __name__ == '__main__':
    main()
