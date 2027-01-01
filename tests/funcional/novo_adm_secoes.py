# -*- coding: utf-8 -*-
"""Versão nova: seções da Administração que são outras ferramentas (28/12/2026) — teste no emulador com contas e dados fictícios.

Senhas, Segurança, Computadores, Intimações, Assinaturas e Integrações abertas pela pílula da Administração continuam "dentro"
da Administração: título Administração, a pílula no mesmo lugar com a seção acesa (dá para ir de uma a outra sem voltar),
os botões da própria seção numa linha embaixo, Administração acesa na lateral, sem estrela de favorito. Tocar em Usuários volta
à página da Administração; tocar num item da lateral sai da Administração. Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_adm_secoes.py"
"""
import importlib.util, os, re, sys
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

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"
# como está o cabeçalho e a lateral agora
CAB = """(() => {
  const v = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
  const P = window.__fbPortal, ativa = P.ativa(), t = P.abas().find(a => a.id === ativa);
  const pil = Array.from(document.querySelectorAll('#gl-cab-ext [role=tab]'));
  const at = pil.find(b => b.classList.contains('active')), pol = document.querySelector('#gl-cab-ext .gl-pil-pol');
  const e2 = document.getElementById('gl-cab-ext2'), tit = document.getElementById('gl-cab-tit');
  const adm = document.querySelector('#tabstrip .tab-btn[data-tab-id="__admin__"]');
  const outros = Array.from(document.querySelectorAll('#tabstrip .tab-btn.active')).filter(b => b !== adm && v(b));
  const est = document.getElementById('vg-fav-btn');
  return {
    tit: tit.textContent, cam: document.getElementById('gl-cab-cam').textContent,
    pasta: ativa === '__admin__' ? '__admin__' : (t ? ((/tools\\/([^/]+)\\//.exec(t.url || '') || [])[1] || '') : ''),
    pil: pil.map(b => b.title), ativo: at ? at.title : '', nomeAtivo: at ? at.innerText.trim() : '',
    polSobre: !!(at && pol && Math.abs(pol.getBoundingClientRect().left - at.getBoundingClientRect().left) < 6 && Math.abs(pol.getBoundingClientRect().top - at.getBoundingClientRect().top) < 4 && getComputedStyle(pol).opacity !== '0'),
    pilTopo: pil.length ? Math.round(pil[0].getBoundingClientRect().top) : -1, titTopo: Math.round(tit.getBoundingClientRect().top), titBase: Math.round(tit.getBoundingClientRect().bottom),
    e2: e2 && v(e2) ? e2.innerText.replace(/\\s+/g, ' ').trim() : '', e2Topo: e2 && v(e2) ? Math.round(e2.getBoundingClientRect().top) : -1,
    admLateral: !!adm && adm.classList.contains('active'), outros: outros.map(b => b.innerText.trim()),
    estrela: !!est && v(est), cabVis: v(document.getElementById('gl-cab')), telaCheia: document.getElementById('content').classList.contains('gl-tela-cheia'),
    hash: location.hash };
})()"""

def pilula(pg, nome, espera=2800):
    pg.click('#gl-cab-ext [role=tab][title="%s"]' % nome); pg.wait_for_timeout(espera)
    return pg.evaluate(CAB)

def main():
    site = F.subir_site()
    erros = []
    try:
        with sync_playwright() as p:
            NF.preparar()
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())   # nada sai para os Workers de produção
            # páginas de fora embutidas (ex.: Sistemas abre o Astrea num quadro) não são carregadas no teste
            def so_local(r):
                if r.request.resource_type == 'document': return r.abort()
                return r.continue_()
            ctx.route(re.compile(r'^https?://(?!127\.0\.0\.1|localhost)[^/]+/.*'), so_local)
            pa = F.entrar(ctx, 'admin@exemplo.test')
            F.esperar(pa, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pa.set_viewport_size({'width': 1440, 'height': 900})
            pa.on('pageerror', lambda e: erros.append(str(e)))
            pa.goto(F.BASE + '/novo/index.html'); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2500)
            try: F.fechar_lembrete_diretoria(pa, 2500)
            except Exception: pass
            # o portal se recarrega sozinho quando o service worker assume a página: espera isso passar (31/12/2026)
            navs = []; pa.on('framenavigated', lambda q: navs.append(q.url) if q == pa.main_frame else None)
            F.esperar(pa, '!!(navigator.serviceWorker && navigator.serviceWorker.controller)', 15000); pa.wait_for_timeout(2500)
            F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2000); print('recarregou antes de começar:', len(navs)); navs.clear()
            # a Gestão confirma as senhas liberadas quando carrega (como no uso normal)
            pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/gestao/') >= 0); window.__fbPortal.selectTab(t.id); })()")
            GESTAO_OK = "(() => { const P = window.__fbPortal, t = P.abas().find(a => (a.url || '').indexOf('tools/gestao/') >= 0), f = t && P.quadroSeExistir(t.id); try { return !!(f && f.contentWindow.fbNav && f.contentWindow.fbNav.disponivel('senhas') === true); } catch (e) { return false; } })()"
            # o emulador aceita 6 ligações por endereço; com muitas ferramentas abertas a leitura da Gestão fica na fila: libera e tenta de novo
            for _t in range(4):
                if F.esperar(pa, GESTAO_OK, 15000): break
                print('Gestão na fila; quadros abertos:', pa.evaluate("(() => { const P = window.__fbPortal, t = P.abas().find(a => (a.url || '').indexOf('tools/gestao/') >= 0), g = P.quadroSeExistir(t.id), o = [...document.querySelectorAll('iframe')].filter(f => f !== g && f.contentWindow && f.contentWindow.firebase); o.forEach(f => { try { f.contentWindow.firebase.firestore().terminate(); } catch (e) {} }); return o.map(f => (/tools.([^/]+)/.exec(f.src) || [])[1]); })()"))
            try: F.esperar(pa, GESTAO_OK, 5000)
            except Exception: print('aviso: a Gestão não confirmou as senhas a tempo')
            pa.wait_for_timeout(1500)

            # ---------- 1. página da Administração
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1500)
            c = pa.evaluate(CAB)
            # Senhas (Gestão) só aparece depois que a Gestão confirma as senhas liberadas (no emulador ela demora a carregar)
            try: F.esperar(pa, "!!document.querySelector('#gl-cab-ext [role=tab][title=\"Senhas\"]')", 40000)
            except Exception: pass
            secoes = ['Senhas', 'Segurança', 'Computadores']
            try: F.esperar(pa, "(() => { const t = Array.from(document.querySelectorAll('#gl-cab-ext [role=tab]')).map(b => b.title); return %s.every(s => t.includes(s)); })()" % repr(secoes).replace("'", '"'), 20000)
            except Exception: pass
            print('recarregou durante a espera:', len(navs))
            c = pa.evaluate(CAB)
            caso('Administração: a pílula tem as seções que levam a outra ferramenta', all(s in c['pil'] for s in secoes), c['pil'])
            caso('v430: Intimações, ZapSign, Integrações e sistemas e WhatsApp saíram da Administração', not any(x in c['pil'] for x in ['Intimações (DJEN)', 'Assinaturas (ZapSign)', 'Integrações e sistemas', 'WhatsApp']) and 'Cobrança e valor-hora' in c['pil'], c['pil'])
            caso('v430: as ferramentas continuam no portal (Agenda, ZapSign e Sistemas)', pa.evaluate("['agenda-teste','zapsign-teste','sistemas'].every(f => window.__fbPortal.abas().some(a => (a.url || '').indexOf('tools/' + f + '/') >= 0))"))
            seps = pa.evaluate("Array.from(document.querySelectorAll('#gl-cab-ext .gl-pil-sep')).map(s => { const r = s.getBoundingClientRect(), cs = getComputedStyle(s); return [Math.round(r.width), cs.backgroundColor]; })")
            caso('Administração: os traços entre os blocos da pílula são traços finos (1 px, visíveis), não vãos largos', len(seps) >= 2 and all(w <= 2 and 'rgba(0, 0, 0, 0)' not in bg for w, bg in seps[:-1]), seps)
            for larg in (1280, 1440, 1920):
                pa.set_viewport_size({'width': larg, 'height': 900}); pa.wait_for_timeout(700)
                n = pa.evaluate("""(() => { const f = document.querySelector('#gl-cab-ext .gl-pil-larga'), r = f.getBoundingClientRect(), t = Array.from(f.querySelectorAll('[role=tab]')).map(b => { const q = b.getBoundingClientRect(), s = b.querySelector('span'); return { nome: s.textContent, ok: s.getBoundingClientRect().width > 20 && s.scrollWidth <= s.clientWidth + 1 || getComputedStyle(s).display === 'inline', ic: !!b.querySelector('svg'), topo: Math.round(q.top), dentro: q.right <= r.right + 1 && q.right <= innerWidth }; }); return { t, linhas: new Set(t.map(x => x.topo)).size, rola: document.documentElement.scrollWidth > innerWidth }; })()""")
                caso('v433: ícone e nome em todas as seções, sem cortar nem rolar para o lado (%d px)' % larg, all(x['ok'] and x['ic'] and x['dentro'] for x in n['t']) and not n['rola'] and n['linhas'] <= 2, n)
                foto(pa, 'adm-00-larga-%d' % larg)
            pa.set_viewport_size({'width': 1440, 'height': 900}); pa.wait_for_timeout(700); c = pa.evaluate(CAB)
            topo_pil = c['pilTopo']
            foto(pa, 'adm-00-administracao', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 260})

            # ---------- 2. cada seção abre e a pílula continua
            esperado = {'Senhas': 'gestao', 'Segurança': 'admin-seguranca', 'Computadores': 'monitor-pcs'}
            for i, s in enumerate(secoes):
                c = pilula(pa, s)
                ok = (c['pasta'] == esperado[s] and c['tit'] == 'Administração' and s in c['cam'] and c['ativo'] == s and c['nomeAtivo'] == s
                      and all(x in c['pil'] for x in secoes) and 'Usuários' in c['pil'])
                caso('%s: abre a ferramenta e a pílula da Administração continua à frente do título, com a seção acesa' % s, ok, c)
                caso('%s: a pílula fica no mesmo lugar da página da Administração e o polegar vai para a seção' % s, abs(c['pilTopo'] - topo_pil) <= 3 and c['polSobre'], c)
                caso('%s: Administração acesa na lateral (e só ela), sem estrela de favorito' % s, c['admLateral'] and not c['outros'] and not c['estrela'], c)
                if s == 'Senhas':
                    caso('Senhas: a área Configurações da lateral não abre sozinha (Administração é que fica acesa)', not pa.evaluate("(() => { const a = document.querySelector('#vg-menu .rt-area[data-area=\"config\"]'); return !!a && a.classList.contains('aberta'); })()"), '')
                    caso('Senhas: os botões da própria seção (Senhas diversas / restritas) na linha embaixo do título', 'Senhas diversas' in c['e2'] and c['e2Topo'] > c['titBase'], c)
                foto(pa, 'adm-%02d-%s' % (i + 1, esperado[s]), clip={'x': 0, 'y': 0, 'width': 1440, 'height': 420})

            # ---------- 3. voltar para uma seção da própria página da Administração
            c = pilula(pa, 'Usuários', 1500)
            usu = pa.evaluate("getComputedStyle(document.getElementById('admin-sub-usuarios')).display !== 'none'")
            caso('Usuários na pílula volta à página da Administração, na seção Usuários', c['pasta'] == '__admin__' and c['ativo'] == 'Usuários' and usu and not c['e2'], c)
            c = pilula(pa, 'Segurança')
            c2 = pilula(pa, 'Organizar menu', 1800)
            org = pa.evaluate("(() => { const f = document.querySelector('#rt-adm-org iframe'); return !!f && f.getBoundingClientRect().height > 300; })()")
            caso('Organizar menu na pílula (estando em Segurança) abre o organizador na Administração', c2['pasta'] == '__admin__' and c2['ativo'] == 'Organizar menu' and org, c2)

            # ---------- 4. teclado: setas andam pelas seções também fora da página da Administração
            c = pilula(pa, 'Segurança')
            pa.focus('#gl-cab-ext [role=tab].active'); pa.keyboard.press('ArrowRight'); pa.wait_for_timeout(2800)
            c = pa.evaluate(CAB)
            caso('teclado: seta para a direita em Segurança vai para a seção seguinte, com a pílula', c['ativo'] == 'Computadores' and c['pasta'] == 'monitor-pcs' and c['tit'] == 'Administração', c)

            # ---------- 5. sair da Administração pela lateral
            c = pilula(pa, 'Segurança')
            chat = pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/chat/') >= 0); const b = t && Array.from(document.querySelectorAll('#tabstrip .tab-btn[data-tab-id=\"' + t.id + '\"]')).find(x => x.getClientRects().length); if (!b) return false; b.setAttribute('data-teste-chat', '1'); return true; })()")
            pa.click('[data-teste-chat="1"]'); pa.wait_for_timeout(2500)
            c = pa.evaluate(CAB)
            caso('tocar num item da lateral (Chat) sai da Administração: título do Chat, sem a pílula, Administração apagada', chat and c['pasta'] == 'chat' and c['tit'] != 'Administração' and 'Usuários' not in c['pil'] and not c['admLateral'], c)
            pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/admin-seguranca/') >= 0); window.__fbPortal.selectTab(t.id); })()"); pa.wait_for_timeout(2000)
            c = pa.evaluate(CAB)
            caso('Segurança aberta de outro jeito (busca, link) depois disso: página normal, fora da Administração', c['pasta'] == 'admin-seguranca' and c['tit'] != 'Administração' and 'Usuários' not in c['pil'] and not c['admLateral'], c)
            # Sistemas aberto fora da Administração continua em tela cheia, como antes
            pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/sistemas/') >= 0); window.__fbPortal.selectTab(t.id); })()"); pa.wait_for_timeout(2000)
            c = pa.evaluate(CAB)
            caso('Sistemas aberto fora da Administração mostra as 9 sub-abas na 2ª linha, com as páginas de Aprender na 1ª (01/01/2027)', not c['telaCheia'] and c['cabVis'] and len(c['pil']) == 6 and c['nomeAtivo'] == 'Sistemas' and all(x in c['e2'] for x in ('ASTREA', 'E-mail', 'Digisac', 'ZapSign', 'Agenda', 'BRCondos', 'AlmahCondo', 'Tribunais', 'Contatos Úteis')), c)

            # ---------- 6. tema claro
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1200)
            pa.evaluate("(() => { if (document.documentElement.getAttribute('data-theme') !== 'light') window.__fbTrocarTema(); })()"); pa.wait_for_timeout(800)
            c = pilula(pa, 'Computadores')
            caso('tema claro: Computadores pela Administração com a pílula acesa', c['ativo'] == 'Computadores' and c['tit'] == 'Administração', c)
            foto(pa, 'adm-07-assinaturas-claro', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 420})

            caso('sem erros de script na página', not erros, erros[:5])
            b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    ok = sum(1 for r in R if r[1])
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

main()
