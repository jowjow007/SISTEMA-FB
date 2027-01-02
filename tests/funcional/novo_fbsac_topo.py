# -*- coding: utf-8 -*-
"""Versão nova: topo do FB SAC no cabeçalho do portal (28/12/2026) — teste no emulador com contas e dados fictícios.

Confere: o topo da página sobe para o cabeçalho (a caixa de conversas começa logo abaixo do título e vai até o pé da tela);
na pílula só o ☰, Respostas rápidas, Histórico e Agora; o ☰ abre embaixo dele o mesmo menu da página (WhatsApp, Painel
gerencial, Laboratório de IA, nome nas mensagens, Atualizar, Abrir em outra guia), com setas, Esc e clique fora; Financeiro |
Atendimento (vermelho | verde) e o + redondo vermelho colados na margem direita; "Conectado · API oficial da Meta" pequeno
embaixo do título; o + cadastra um contato fictício e abre a conversa; tema claro e escuro; outra ferramenta volta ao normal.
Precisa do servidor local do FB SAC: FBSAC_SERVIDOR=caminho do server6.mjs e FBSAC_RAIZ=pasta do FB SAC. Fotos em FOTOS=<pasta>.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_fbsac_topo.py"
"""
import importlib.util, os, re, sys, time, subprocess, urllib.request
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')
SAC_SRV, SAC_RAIZ = os.environ.get('FBSAC_SERVIDOR', ''), os.environ.get('FBSAC_RAIZ', '')
SAC_API = 'https://portal-fb-whatsapp-dev.jowjow07.workers.dev'

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:400]) if det and not ok else ''))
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

RGB = "(e => getComputedStyle(e).color.match(/[\\d.]+/g).slice(0, 3).map(Number))"
CAB = """(() => { const q = s => document.querySelector(s), r = e => e.getBoundingClientRect();
  const pil = q('#gl-cab .gl-ext-pilula:not(.gl-ext-num)'), num = q('#gl-cab .gl-ext-num'), mais = q('#gl-cab .gl-ext-mais'), sub = q('#gl-cab-sub'), h1 = q('#gl-cab-tit');
  const f = window.__fbPortal.quadroSeExistir(window.__fbPortal.ativa()), rf = f.getBoundingClientRect();
  const tabs = pil ? Array.from(pil.querySelectorAll('[role=tab]')) : [];
  const meio = x => (x.top + x.bottom) / 2;
  return { nomes: tabs.map(b => b.textContent.trim() || ('[' + b.getAttribute('aria-label') + ']')), ativo: (tabs.find(b => b.classList.contains('active')) || {}).textContent,
    menu: (mb => mb ? [mb.getAttribute('aria-haspopup'), mb.getAttribute('aria-expanded'), !!mb.querySelector('svg')] : null)(tabs.find(t => t.hasAttribute('data-menu'))),
    num: num ? Array.from(num.querySelectorAll('[role=tab]')).map(b => b.querySelector('span').textContent.trim() + (b.classList.contains('active') ? '*' : '')) : null,
    sub: sub ? [sub.textContent, sub.dataset.st, parseFloat(getComputedStyle(sub).fontSize), Math.round(r(sub).top - r(h1).bottom), Math.round(r(sub).left - r(h1).left)] : null,
    linha: !!(pil && num && mais) && [pil, num, mais].every(x => Math.abs(meio(r(x)) - meio(r(h1))) < 8),
    direita: mais ? Math.round(rf.right - r(mais).right) : null, colado: num && mais ? Math.round(r(mais).left - r(num).right) : null,
    redondo: mais ? [Math.round(r(mais).width), Math.round(r(mais).height), getComputedStyle(mais).backgroundColor, getComputedStyle(mais).borderTopLeftRadius, getComputedStyle(mais).backgroundImage] : null }; })()"""

def main():
    if not (SAC_SRV and SAC_RAIZ):
        print('precisa de FBSAC_SERVIDOR e FBSAC_RAIZ (servidor local de teste do FB SAC)'); sys.exit(2)
    site = F.subir_site()
    srv = subprocess.Popen(['node', SAC_SRV, SAC_RAIZ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')
    print('servidor local do FB SAC:', srv.stdout.readline().strip())
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            # as outras ferramentas ficam em branco (o servidor de teste satura com várias abertas)
            ctx.route(re.compile(r'.*/novo/tools/(chat|condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!doctype html><title>vazio</title>'))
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
            pa.evaluate("localStorage.removeItem('fbsac-numero')")
            # tema claro para começar
            if pa.evaluate("document.documentElement.getAttribute('data-theme')") != 'light':
                pa.click('#rt-tema'); pa.wait_for_timeout(800)

            # ---------- 1. cabeçalho
            abrir_pasta(pa, 'fb-sac', 5000)
            fs = quadro(pa, 'fb-sac')
            F.esperar(fs, "!document.getElementById('app').hidden && !!document.querySelector('.cartao')", 25000)
            F.esperar(pa, "!!document.querySelector('#gl-cab .gl-ext-mais') && !!document.getElementById('gl-cab-sub')", 10000); pa.wait_for_timeout(900)
            c = pa.evaluate(CAB)
            caso('pílula: Respostas rápidas, Histórico, Agora e o ☰ por último (nada aceso com a caixa de conversas)', c['nomes'] == ['Respostas rápidas', 'Histórico', 'Agora', '[Mais opções]'] and not c['ativo'], c)
            caso('☰ só com o ícone e anunciado como menu', c['menu'] == ['menu', 'false', True], c['menu'])
            caso('"Conectado · API oficial da Meta" pequeno, logo embaixo do título', c['sub'] and c['sub'][0] == 'Conectado · API oficial da Meta' and c['sub'][1] == 'ok' and c['sub'][2] <= 11.5 and 0 <= c['sub'][3] <= 10 and abs(c['sub'][4]) <= 2, c['sub'])
            caso('Financeiro | Atendimento e o + na mesma linha do título', c['linha'] and c['num'] == ['Financeiro*', 'Atendimento', 'Site/Instagram'], c)
            caso('Financeiro | Atendimento e o + colados na margem direita', c['direita'] is not None and abs(c['direita']) <= 2 and 0 < c['colado'] <= 14, c)
            caso('+ redondo e vermelho', c['redondo'] and c['redondo'][0] == c['redondo'][1] and (c['redondo'][2] == 'rgb(217, 45, 58)' or 'gradient' in c['redondo'][4]), c['redondo'])
            cor = pa.evaluate(RGB + "(document.querySelector('#gl-cab .gl-ext-num [role=tab].active'))")
            caso('Financeiro aceso em vermelho', cor[0] > cor[1] + 80, cor)
            dentro = fs.evaluate("""(() => { const t = document.querySelector('.topo'), s = document.getElementById('inbox').getBoundingClientRect(), i = s;
              return { escondido: t.classList.contains('gl-na-casca') && t.getBoundingClientRect().height <= 1, topo: Math.round(s.top), pe: Math.round(innerHeight - i.bottom), alt: Math.round(i.height), vh: innerHeight }; })()""")
            caso('dentro: topo e linha de setores fora; conversas começam no alto e vão até o pé', dentro['escondido'] and dentro['topo'] <= 18 and dentro['pe'] <= 24 and dentro['alt'] >= dentro['vh'] - 40 and not fs.evaluate("!!document.getElementById('setores')"), dentro)
            foto(pa, 'sac-01-claro')
            foto(pa, 'sac-01b-cabecalho', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 200})

            # ---------- 1b. 02/01/2027: à frente do título também nas telas menores (o relevo fazia descer sempre)
            for larg in (1920, 1536, 1366, 1280):
                pa.set_viewport_size({'width': larg, 'height': 860}); pa.wait_for_timeout(900)
                w = pa.evaluate("""(() => { const cb = document.getElementById('gl-cab'), h = document.getElementById('gl-cab-tit').getBoundingClientRect(), x = [...document.querySelectorAll('#gl-cab-ext [role=tab], #gl-cab-ext .gl-ext-mais')].map(e => e.getBoundingClientRect()).filter(r => r.width);
                  const m = (h.top + h.bottom) / 2; return { desceu: cb.classList.contains('gl-abas-linha'), fora: x.filter(r => Math.abs((r.top + r.bottom) / 2 - m) > 8).length, n: x.length, sobra: Math.round(innerWidth - Math.max(...x.map(r => r.right))), depois: Math.min(...x.map(r => r.left)) > h.right, alt: Math.round(cb.getBoundingClientRect().height) }; })()""")
                caso('tela de %d: menus à frente do título, numa linha só, sem sair da tela' % larg, not w['desceu'] and not w['fora'] and w['depois'] and w['sobra'] >= 0, w)
                foto(pa, 'sac-linha-%d' % larg, clip={'x': 0, 'y': 0, 'width': larg, 'height': 260})
            pa.set_viewport_size({'width': 1440, 'height': 900}); pa.wait_for_timeout(700)

            # ---------- 2. Financeiro | Atendimento pelo cabeçalho
            pa.evaluate("document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"1\"]').click()")
            F.esperar(pa, "(document.querySelector('#gl-cab .gl-ext-num [role=tab].active > span') || {}).textContent === 'Atendimento'", 6000); pa.wait_for_timeout(700)
            cor2 = pa.evaluate(RGB + "(document.querySelector('#gl-cab .gl-ext-num [role=tab].active'))")
            st = pa.evaluate("(() => { const p = document.querySelector('#gl-cab .gl-ext-num'), pol = p.querySelector('.gl-pil-pol').getBoundingClientRect(), a = p.querySelector('[role=tab].active').getBoundingClientRect(); return { sobre: Math.abs(pol.left - a.left) < 4, cor: p.dataset.cor, sub: document.getElementById('gl-cab-sub').textContent }; })()")
            caso('Atendimento aceso em verde, fundo desliza, embaixo do título "ainda no Digisac"', cor2[1] > cor2[0] + 40 and st == {'sobre': True, 'cor': 'verde', 'sub': 'Atendimento · ainda no Digisac'} and fs.evaluate("!document.getElementById('numeroFora').hidden"), [cor2, st])
            foto(pa, 'sac-02-atendimento', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 200})
            pa.evaluate("document.querySelector('#gl-cab .gl-ext-num [role=tab][data-n=\"0\"]').click()")
            F.esperar(pa, "(document.querySelector('#gl-cab .gl-ext-num [role=tab].active > span') || {}).textContent === 'Financeiro'", 6000); pa.wait_for_timeout(500)
            caso('volta ao Financeiro: a caixa de conversas aparece', fs.evaluate("!document.getElementById('inbox').hidden"))

            # ---------- 3. menu ☰
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(450)
            m = pa.evaluate("""(() => { const m = document.getElementById('gl-menu-ext'), r = m.getBoundingClientRect(), b = document.querySelector('#gl-cab [data-menu]').getBoundingClientRect();
              return { aberto: !m.hidden && m.classList.contains('aberto'), exp: document.querySelector('#gl-cab [data-menu]').getAttribute('aria-expanded'), abaixo: r.top >= b.bottom && r.top - b.bottom <= 12 && Math.abs(r.left - b.left) <= 10,
                itens: Array.from(m.querySelectorAll('[data-mi]')).map(x => x.querySelector('.gl-menu-rot').textContent.trim()), icones: Array.from(m.querySelectorAll('[data-mi]')).every(x => !!x.querySelector('svg')), seps: m.querySelectorAll('.gl-menu-sep').length,
                foco: ((document.activeElement.querySelector && document.activeElement.querySelector('.gl-menu-rot')) || {}).textContent, grupo: Array.from(m.querySelectorAll('.gl-menu-grupo')).map(x => x.textContent),
                todos: (() => { const t = m.querySelector('[data-mi]'); return [t.getAttribute('role'), t.getAttribute('aria-checked'), getComputedStyle(t.querySelector('.gl-menu-marca')).visibility, (t.querySelector('.gl-menu-qtd') || {}).textContent]; })(),
                pontos: Array.from(m.querySelectorAll('.gl-menu-ponto')).map(x => getComputedStyle(x).backgroundColor), fim: r.bottom <= innerHeight }; })()""")
            caso('☰ abre o menu embaixo dele (aria-expanded)', m['aberto'] and m['exp'] == 'true' and m['abaixo'], m)
            caso('menu: setores no alto (título, Todos marcado com a quantidade, bolinha da cor de cada um)', m['grupo'] == ['Setores'] and m['todos'][:3] == ['menuitemradio', 'true', 'visible'] and (m['todos'][3] or '').isdigit() and len(m['pontos']) == 5 and len(set(m['pontos'][1:])) == 4 and m['fim'], m)
            caso('menu: setores, Novo setor; WhatsApp, Painel, Laboratório; Números, Testar atendimento, Avisos; nome, Atualizar, outra guia (sem "Sair")',
                 [x for x in m['itens'] if x != 'Avisos aos clientes'] == ['Todos os setores', 'Condominial', 'Contencioso', 'Empresarial', 'Recepção', 'Novo setor', 'WhatsApp (conversas)', 'Painel gerencial', 'Laboratório de IA', 'Números (2)', 'Testar atendimento', 'Mudar meu nome nas mensagens', 'Atualizar', 'Abrir sozinho em outra guia']
                 and 'Operações' not in m['itens'] and m['icones'] and m['seps'] == 3 and m['foco'] == 'Todos os setores', m)
            foto(pa, 'sac-03-menu', clip={'x': 0, 'y': 0, 'width': 1000, 'height': 520})
            pa.keyboard.press('ArrowDown'); f1 = pa.evaluate("document.activeElement.querySelector('.gl-menu-rot').textContent.trim()"); pa.keyboard.press('End'); f2 = pa.evaluate("document.activeElement.querySelector('.gl-menu-rot').textContent.trim()")
            pa.keyboard.press('Escape'); pa.wait_for_timeout(350)
            caso('menu: setas andam; Esc fecha e devolve o foco ao ☰', f1 == 'Condominial' and f2 == 'Abrir sozinho em outra guia' and pa.evaluate("document.getElementById('gl-menu-ext').hidden && document.activeElement.hasAttribute('data-menu') && document.activeElement.getAttribute('aria-expanded') === 'false'"), [f1, f2])
            # setor escolhido pelo menu do portal filtra a lista da página e aparece marcado
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(350)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-menu-ext [data-mi]')).find(x => x.querySelector('.gl-menu-rot').textContent === 'Condominial').click()")
            ok = F.esperar(fs, "!document.getElementById('setorAtivo').hidden", 6000); pa.wait_for_timeout(400)
            st = fs.evaluate("({ chip: document.getElementById('setorAtivo').textContent, setores: Array.from(document.querySelectorAll('.cartao .selo.setor')).map(x => x.textContent) })")
            caso('menu → Condominial: a lista mostra só esse setor e o chip "Setor: Condominial"', ok and st['chip'] == 'Setor: Condominial' and st['setores'] and all(x == 'Condominial' for x in st['setores']) and pa.evaluate("document.getElementById('gl-menu-ext').hidden"), st)
            foto(pa, 'sac-03b-filtrando')
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(350)
            mk = pa.evaluate("Array.from(document.querySelectorAll('#gl-menu-ext [aria-checked=true] .gl-menu-rot')).map(x => x.textContent).concat(Array.from(document.querySelectorAll('#gl-menu-ext [data-mi] .gl-menu-rot')).map(x => x.textContent).filter(x => x.startsWith('Editar')))")
            caso('menu: Condominial marcado e "Editar o setor Condominial" (admin)', mk == ['Condominial', 'Editar o setor Condominial'], mk)
            pa.keyboard.press('Escape'); pa.wait_for_timeout(300)
            fs.click('#setorAtivo'); pa.wait_for_timeout(500)
            caso('chip da página volta para todos os setores', fs.evaluate("document.getElementById('setorAtivo').hidden"))
            for rot, dlg in (('Números (2)', 'numeros'), ('Testar atendimento', 'simulador')):
                pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(350)
                pa.evaluate("r => Array.from(document.querySelectorAll('#gl-menu-ext [data-mi]')).find(x => x.querySelector('.gl-menu-rot').textContent === r).click()", rot)
                caso('menu → ' + rot + ' abre a janela na página', F.esperar(fs, "document.getElementById('" + dlg + "').open", 6000))
                fs.evaluate("document.getElementById('" + dlg + "').close()"); pa.wait_for_timeout(300)
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(350); pa.mouse.click(1300, 700); pa.wait_for_timeout(400)
            caso('menu: clique dentro da página fecha', pa.evaluate("document.getElementById('gl-menu-ext').hidden"))
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(350)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-menu-ext [data-mi]')).find(x => x.textContent.trim() === 'Painel gerencial').click()")
            ok = F.esperar(fs, "document.getElementById('sacReport').open", 8000); pa.wait_for_timeout(900)
            pm = pa.evaluate("(() => { const p = document.querySelector('#gl-cab .gl-ext-pilula:not(.gl-ext-num)'), a = p.querySelector('[role=tab].active'), pol = p.querySelector('.gl-pil-pol').getBoundingClientRect(); return { ativo: a && a.hasAttribute('data-menu'), sobre: !!a && Math.abs(pol.left - a.getBoundingClientRect().left) < 4, menu: document.getElementById('gl-menu-ext').hidden }; })()")
            caso('menu → Painel gerencial abre a janela; o ☰ fica aceso', ok and pm == {'ativo': True, 'sobre': True, 'menu': True}, pm)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula [role=tab]')).find(b => b.textContent.trim() === 'Histórico').click()")
            ok = F.esperar(fs, "document.getElementById('histAt').open && !document.getElementById('sacReport').open", 8000); pa.wait_for_timeout(800)
            caso('Histórico na pílula: fecha o Painel e fica aceso', ok and pa.evaluate("(document.querySelector('#gl-cab .gl-ext-pilula [role=tab].active') || {}).textContent === 'Histórico'"))
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(350)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-menu-ext [data-mi]')).find(x => x.textContent.trim() === 'WhatsApp (conversas)').click()")
            ok = F.esperar(fs, "!document.querySelector('dialog[open]')", 8000); pa.wait_for_timeout(700)
            caso('menu → WhatsApp (conversas) fecha a janela; nada aceso', ok and pa.evaluate("!document.querySelector('#gl-cab .gl-ext-pilula:not(.gl-ext-num) [role=tab].active')"))

            # ---------- 4. + novo contato (fictício)
            pa.click('#gl-cab .gl-ext-mais'); ok = F.esperar(fs, "document.getElementById('novoContatoDlg').open", 6000)
            caso('+ abre "Novo contato" na página', ok)
            fs.fill('#ncNome', 'Contato Fictício Portal'); fs.fill('#ncFone', '(34) 97777-0002'); fs.click('#ncSalvar')
            ok = F.esperar(fs, "(document.getElementById('statusText').textContent || '').includes('Contato adicionado') && !document.getElementById('conv').hidden", 10000); pa.wait_for_timeout(600)
            caso('+ salva e abre a conversa do contato', ok and fs.evaluate("document.getElementById('conv').innerText.includes('Contato Fictício Portal') && !document.getElementById('novoContatoDlg').open"))
            foto(pa, 'sac-04-contato-novo')

            # ---------- 5. tema escuro
            pa.click('#rt-tema'); pa.wait_for_timeout(1000)
            esc = pa.evaluate("(() => ({ tema: document.documentElement.getAttribute('data-theme'), fin: " + RGB + "(document.querySelector('#gl-cab .gl-ext-num [role=tab].active')), sub: " + RGB + "(document.getElementById('gl-cab-sub')) }))()")
            caso('escuro: Financeiro vermelho claro e "Conectado" verde claro (legíveis)', esc['tema'] != 'light' and esc['fin'][0] > 200 and esc['fin'][0] > esc['fin'][1] + 60 and esc['sub'][1] > 180, esc)
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(400)
            fm = pa.evaluate("getComputedStyle(document.getElementById('gl-menu-ext')).backgroundColor")
            mc = pa.evaluate(RGB + "(document.querySelector('#gl-menu-ext [aria-checked=true] .gl-menu-marca'))")
            caso('escuro: menu escuro e o ✓ legível', fm in ('rgb(29, 29, 33)', 'rgb(33, 34, 39)') and mc[0] > 200, [fm, mc])
            foto(pa, 'sac-05-escuro-menu')
            pa.keyboard.press('Escape'); pa.wait_for_timeout(300)
            foto(pa, 'sac-06-escuro')
            pa.click('#rt-tema'); pa.wait_for_timeout(800)

            # ---------- 6. outra ferramenta: nada do FB SAC no cabeçalho
            pa.click('#gl-cab [data-menu]'); pa.wait_for_timeout(300)
            abrir_pasta(pa, 'calculadoras', 1500)
            out = pa.evaluate("({ sub: !!document.getElementById('gl-cab-sub'), dir: !!document.querySelector('#gl-cab .gl-ext-dir'), menu: !document.getElementById('gl-menu-ext').classList.contains('aberto'), largo: document.getElementById('content').classList.contains('gl-largo') })")
            caso('outra ferramenta: sem a linha de conexão, sem os botões da direita e o menu fechado', out == {'sub': False, 'dir': False, 'menu': True, 'largo': False}, out)
            abrir_pasta(pa, 'fb-sac', 2500)
            caso('volta ao FB SAC: tudo de novo no cabeçalho', F.esperar(pa, "!!document.getElementById('gl-cab-sub') && !!document.querySelector('#gl-cab .gl-ext-mais')", 8000))

            # o celular tem tela própria desde a v469: novo_celular_fbsac.py

            erros = [x for x in F.console if '| ERRO |' in x and 'client is offline' not in x]
            caso('sem erros de script', not erros, erros[:5])
            fora = [u for u in F.pedidos_producao if not u.endswith('/turn') and not u.startswith(SAC_API + '/')]
            caso('nenhum pedido à produção (o FB SAC é respondido pelo servidor de teste)', not fora, fora[:5])
            b.close()
    finally:
        srv.terminate()
        try: site.shutdown()
        except Exception: pass
    ok = sum(1 for _, o, _ in R if o)
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

if __name__ == '__main__':
    main()
