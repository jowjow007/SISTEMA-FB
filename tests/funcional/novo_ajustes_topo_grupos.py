# -*- coding: utf-8 -*-
"""Versão nova: ajustes de 27/12/2026 — teste no emulador com contas e dados fictícios.

Confere: quem está online em bolinhas embaixo do nome e da versão (perfil do topo; o lado esquerdo do topo não tem mais os rostos),
grupos do menu recolhíveis (fica guardado; o 1º grupo também recolhe Início; com o menu recolhido continua tudo à vista),
Todas as páginas no fim das opções, botões escondidos das ferramentas só por itens (Condomínios, Gestão, Agenda) sem aparecer no fim,
atalho FB SAC de vidro no topo, Conferência de E-mails com a linha e o degradê na cor da etiqueta, Assinatura digital (ZapSign)
testando a conexão no título, Chat com os botões na linha do título, organizador com o topo em barra (arrastar para os lados).
Opcional (FBSAC_SERVIDOR=caminho do servidor local de teste e FBSAC_RAIZ=pasta do FB SAC): FB SAC com as seções na pílula do título.
Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_ajustes_topo_grupos.py"
"""
import importlib.util, os, re, sys, json, time, datetime, subprocess, urllib.request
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

def descarregar(pg, pasta):
    # libera a ferramenta já conferida (no emulador, HTTP/1.1, o navegador abre só 6 conexões por servidor)
    pg.evaluate("(p) => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/' + p + '/') >= 0); const f = t && window.__fbPortal.quadroSeExistir(t.id); if (f && window.__fbPortal.ativa() !== t.id) f.src = 'about:blank'; }", pasta)

def quadro(pg, pasta, ms=20000):
    fim = time.time() + ms / 1000
    while time.time() < fim:
        fr = next((f for f in pg.frames if ('/tools/' + pasta + '/') in f.url), None)
        if fr: return fr
        pg.wait_for_timeout(250)
    return None

def semear_conferencia():
    agora = datetime.datetime.now(datetime.timezone.utc)
    ts = lambda h: {'__ts__': (agora - datetime.timedelta(hours=h)).strftime('%Y-%m-%dT%H:%M:%SZ')}
    for id_, cx, ass, h in [('m1', 'juridico', 'Intimação fictícia', 80), ('m2', 'condominio', 'Assembleia fictícia', 80), ('m3', 'meu', 'Proposta fictícia', 80), ('m4', 'juridico', 'Pedido fictício', 2)]:
        F.gravar('emailsConferencia/' + id_, {'caixa': cx, 'tambemEm': [], 'assunto': ass, 'deNome': 'Remetente Fictício', 'deEmail': 'r@exemplo.test', 'para': 'x@exemplo.test',
                                             'recebidoEm': ts(h), 'status': 'pendente', 'trecho': 'Texto fictício.'})

LINHA_TITULO = """(() => { const t = document.getElementById('gl-cab-tit'), e = document.querySelector('#gl-cab .gl-cab-ext'), c = document.getElementById('gl-cab');
  if (!t || !e || !c) return null; const a = t.getBoundingClientRect(), b = e.getBoundingClientRect();
  return { junto: c.classList.contains('gl-ext-junto'), linha: c.classList.contains('gl-abas-linha'), dy: Math.round(Math.abs((b.top + b.height / 2) - (a.top + a.height / 2))), depois: Math.round(b.left - a.right), alto: Math.round(b.height) }; })()"""

def main():
    site = F.subir_site()
    srv = None
    if SAC_SRV and SAC_RAIZ:
        srv = subprocess.Popen(['node', SAC_SRV, SAC_RAIZ], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding='utf-8')
        print('servidor local do FB SAC:', srv.stdout.readline().strip())
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            semear_conferencia()
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            # as ferramentas que o menu carrega em segundo plano (para confirmar os itens de Condomínios, Gestão, Agenda e Documentos)
            # ocupariam as 6 conexões do servidor de teste; aqui viram uma página vazia (não fazem parte do que é conferido)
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

            # ---------- 1. topo: nome e versão em cima, bolinhas de quem está online embaixo
            F.esperar(pa, "document.querySelectorAll('#rt-eu-on .rt-bol').length >= 2", 15000)
            eu = pa.evaluate("""(() => { const v = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
              const pf = document.getElementById('gl-topo-perfil'), l1 = pf && pf.querySelector('.rt-eu-l1'), on = document.getElementById('rt-eu-on');
              const nome = pf && pf.querySelector('.rt-eu-l1 .gl-topo-nome'), ver = pf && pf.querySelector('.rt-eu-ver');
              const r1 = l1 && l1.getBoundingClientRect(), r2 = on && on.getBoundingClientRect();
              return { esq: v(document.getElementById('rt-top-esq')), nome: nome ? nome.textContent.trim() : '', ver: ver ? ver.textContent.trim() : '',
                tag: (document.querySelector('#topbar .version-tag') || {}).textContent, tagVis: v(document.querySelector('#topbar .logout-wrap .version-tag')),
                bols: on ? on.querySelectorAll('.rt-bol').length : 0, aus: on ? on.querySelectorAll('.rt-bol.ausente').length : 0, embaixo: !!r1 && !!r2 && r2.top >= r1.bottom - 1,
                titulos: on ? Array.from(on.querySelectorAll('.rt-bol')).every(b => !!b.title) : false, resumo: (document.getElementById('rt-eu-resumo') || {}).textContent || '' }; })()""")
            caso('topo: lado esquerdo sem os rostos de quem está online', not eu['esq'], eu)
            caso('topo: nome e versão na 1ª linha do perfil (versão igual à do portal)', eu['nome'] != '' and eu['ver'] != '' and eu['ver'] in (eu['tag'] or '') and not eu['tagVis'], eu)
            caso('topo: bolinhas de quem está online embaixo do nome (com ausente e nome ao passar o mouse)', eu['bols'] >= 2 and eu['aus'] >= 1 and eu['embaixo'] and eu['titulos'], eu)
            caso('topo: leitor de tela ouve quem está online', 'online' in eu['resumo'].lower() or 'ausente' in eu['resumo'].lower() or len(eu['resumo']) > 3, eu['resumo'])
            pa.evaluate("document.querySelector('#rt-eu-on .rt-bol').click()"); pa.wait_for_timeout(400)
            caso('topo: tocar numa bolinha não abre o perfil', not pa.evaluate("(() => { const m = document.querySelector('.gl-perfil-pop, #gl-perfil-pop, #perfil-modal.show, .perfil-janela'); return !!m && getComputedStyle(m).display !== 'none'; })()"))
            caso('organizador: bolinhas não são mais um botão do topo', pa.evaluate("!window.__fbMenuCfg.botoes().online && !window.__fbMenuCfg.config().topo.some(x => x.botao === 'online')"))
            foto(pa, '01-topo', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 86})

            # ---------- 2. Todas as páginas em Aprender (v420); botões escondidos não aparecem
            fim = pa.evaluate("""(() => { const v = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
              const vis = Array.from(document.querySelectorAll('#vg-menu > *')).filter(v); const u = vis[vis.length - 1];
              const ocultos = Array.from(document.querySelectorAll('#vg-menu .tab-btn.vg-oculto'));
              return { ultimo: u ? u.className + ' | ' + u.innerText.trim() : '', ocultos: ocultos.length, ocultosVis: ocultos.filter(v).map(b => b.innerText.trim()) }; })()""")
            apr = pa.evaluate("(() => { const p = document.querySelector('#vg-menu .vg-fixo-proxy[data-vg-fixo=\"paginas\"]'); const a = p && p.closest('.rt-area'); return a ? a.dataset.area : ''; })()")
            caso('menu: Todas as páginas dentro de Aprender (v420)', apr == 'aprender' and not pa.evaluate("!!document.querySelector('#vg-menu > .vg-fim-bloco')"), [apr, fim['ultimo']])
            caso('menu: Condomínios, Gestão e Agenda (só por itens) não aparecem soltos no fim', fim['ocultos'] >= 2 and not fim['ocultosVis'], fim)

            # ---------- 3. recolher grupo inteiro
            pa.evaluate("document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"] > .rt-grupo-tog').click()"); pa.wait_for_timeout(500)
            rec = pa.evaluate("""(() => { const c = document.querySelector('#vg-menu .vg-cat[data-cat="juridico"]'), t = c.querySelector(':scope > .rt-grupo-tog');
              return { cls: c.classList.contains('vg-recolhido'), itens: getComputedStyle(c.querySelector('.vg-grupo-itens')).display, aria: t.getAttribute('aria-expanded'),
                ls: localStorage.getItem('vg-cat-recolhidos') || '' }; })()""")
            caso('grupo: tocar no nome recolhe o Jurídico inteiro', rec['cls'] and rec['itens'] == 'none' and rec['aria'] == 'false' and 'juridico' in rec['ls'], rec)
            foto(pa, '02-grupo-recolhido', clip={'x': 0, 'y': 0, 'width': 320, 'height': 900})
            pa.reload(); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2000)
            try: F.fechar_lembrete_diretoria(pa, 2000)
            except Exception: pass
            caso('grupo: continua recolhido depois de recarregar', pa.evaluate("(() => { const c = document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"]'); return c.classList.contains('vg-recolhido') && getComputedStyle(c.querySelector('.vg-grupo-itens')).display === 'none'; })()"))
            # abrir uma ferramenta de dentro do grupo recolhido: o nome do grupo fica marcado
            abrir_pasta(pa, 'calculadoras', 1500)
            caso('grupo recolhido com a página aberta dentro fica marcado', pa.evaluate("document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"]').classList.contains('vg-recolhido-ativo')"))
            # menu recolhido (só ícones): tudo à vista, e o nome do grupo não recolhe
            pa.evaluate("document.getElementById('sidebar-toggle').click()"); pa.wait_for_timeout(600)
            col = pa.evaluate("(() => { const ts = document.getElementById('tabstrip'); const c = document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"]'); return { col: ts.classList.contains('collapsed'), itens: getComputedStyle(c.querySelector('.vg-grupo-itens')).display }; })()")
            caso('menu recolhido (ícones): grupo recolhido continua com os ícones à vista', col['col'] and col['itens'] != 'none', col)
            pa.evaluate("document.getElementById('sidebar-toggle').click()"); pa.wait_for_timeout(600)
            pa.evaluate("document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"] > .rt-grupo-tog').click()"); pa.wait_for_timeout(300)
            caso('grupo: tocar de novo mostra as abas', pa.evaluate("(() => { const c = document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"]'); return !c.classList.contains('vg-recolhido') && getComputedStyle(c.querySelector('.vg-grupo-itens')).display !== 'none' && !(localStorage.getItem('vg-cat-recolhidos') || '').includes('juridico'); })()"))
            # 1º grupo: o rótulo de cima também recolhe o Início
            pa.evaluate("document.querySelector('#tabstrip .rt-rot-inicio').click()"); pa.wait_for_timeout(400)
            p1 = pa.evaluate("(() => { const ts = document.getElementById('tabstrip'), g = document.querySelector('#vg-menu .vg-cat-primeira'); return { prim: ts.classList.contains('vg-prim-recolhido'), home: getComputedStyle(ts.querySelector('.vg-home')).display, itens: getComputedStyle(g.querySelector('.vg-grupo-itens')).display, aria: ts.querySelector('.rt-rot-inicio').getAttribute('aria-expanded') }; })()")
            caso('1º grupo: recolhe junto o Início', p1 == {'prim': True, 'home': 'none', 'itens': 'none', 'aria': 'false'}, p1)
            pa.evaluate("document.querySelector('#tabstrip .rt-rot-inicio').click()"); pa.wait_for_timeout(400)
            caso('1º grupo: mostra de novo', pa.evaluate("getComputedStyle(document.querySelector('#tabstrip .vg-home')).display !== 'none' && !document.getElementById('tabstrip').classList.contains('vg-prim-recolhido')"))

            # ---------- 4. atalho FB SAC de vidro no topo
            F.sdk(pa, "const c = window.__fbMenuCfg.config(); c.topo = c.topo.concat([{ f: 'fb-sac' }]); await window.__fbMenuCfg.salvar(c);")
            F.esperar(pa, "!!document.querySelector('#topbar .vg-topo-atalho.vg-topo-vidro')", 20000)
            vid = pa.evaluate("""(() => { const b = document.querySelector('#topbar .vg-topo-atalho.vg-topo-vidro'); if (!b) return null; const s = getComputedStyle(b);
              return { vis: b.offsetParent !== null, filtro: s.backdropFilter || s.webkitBackdropFilter || '', fundo: s.backgroundImage.slice(0, 40), outros: document.querySelectorAll('#topbar .vg-topo-atalho:not(.vg-topo-vidro)').length }; })()""")
            caso('topo: FB SAC com botão de vidro (só ele)', bool(vid) and vid['vis'] and 'blur' in vid['filtro'] and 'gradient' in vid['fundo'], vid)
            foto(pa, '03-topo-fbsac-vidro', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 86})

            # ---------- 5. Conferência de E-mails: linha e degradê na cor da etiqueta
            abrir_pasta(pa, 'conferencia-emails', 2500)
            fc = quadro(pa, 'conferencia-emails')
            ok_c = fc is not None and F.esperar(fc, "document.querySelectorAll('.mail.atrasado').length >= 3", 30000)
            if not ok_c and fc is not None: print('  conferência:', fc.evaluate("document.body.innerText.slice(0, 300)"))
            cores = fc.evaluate("""() => Array.from(document.querySelectorAll('.mail')).map(m => ({ cx: (m.className.match(/cx-(\\w+)/) || [])[1], at: m.classList.contains('atrasado'),
              borda: getComputedStyle(m).borderLeftColor, fundo: getComputedStyle(m).backgroundImage }))""") if ok_c else []
            esp = {'meu': 'rgb(44, 98, 160)', 'condominio': 'rgb(147, 101, 15)', 'juridico': 'rgb(142, 31, 48)'}
            caso('Conferência: linha da esquerda na cor da etiqueta', bool(cores) and all(c['cx'] in esp and c['borda'] == esp[c['cx']] for c in cores), cores[:4])
            atr = [c for c in cores if c['at']]
            caso('Conferência: degradê do atrasado na cor da etiqueta (sem o vermelho de antes)', len(atr) >= 3 and all('gradient' in c['fundo'] for c in atr) and len({c['fundo'] for c in atr}) >= 3, [(c['cx'], c['fundo'][:90]) for c in atr])
            foto(pa, '04-conferencia')
            abrir_pasta(pa, 'calculadoras', 800); descarregar(pa, 'conferencia-emails')

            # ---------- 6. Assinatura digital: teste da conexão no título
            abrir_pasta(pa, 'zapsign-teste', 3000)
            est = F.esperar(pa, "(() => { const e = document.querySelector('#gl-cab .gl-ext-estado'); return !!e && e.dataset.st === 'erro'; })()", 30000)
            if not est:
                fz = quadro(pa, 'zapsign-teste', 2000); print('  zapsign:', fz.evaluate("document.body.innerText.slice(0, 300)") if fz else 'sem quadro')
            st = pa.evaluate("(() => { const e = document.querySelector('#gl-cab .gl-ext-estado'); return e ? [e.dataset.st, e.textContent.trim(), e.title] : null; })()")
            caso('Assinatura: testa sozinha ao abrir e mostra no título (sem conexão no teste)', est and 'Sem conexão' in (st or ['', ''])[1], st)
            caso('Assinatura: botão Testar conexão no título', pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-cab-ext button')).some(b => b.textContent.includes('Testar conexão'))"))
            lt = pa.evaluate(LINHA_TITULO)
            caso('Assinatura: teste e situação à frente do título (mesma linha)', bool(lt) and lt['junto'] and not lt['linha'] and lt['dy'] <= 14 and lt['depois'] >= 0, lt)
            def zap(r):
                h = {'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST'}
                if r.request.method == 'OPTIONS': return r.fulfill(status=204, headers=h)
                r.fulfill(status=200, content_type='application/json', headers=h, body=json.dumps({'dados': {'name': 'Plano fictício', 'status': 'paid', 'period': 'monthly'}}))
            pa.route('https://portal-fb-zapsign.jowjow07.workers.dev/plano', zap)
            pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-cab-ext button')).find(b => b.textContent.includes('Testar conexão')).click()")
            ok_z = F.esperar(pa, "(() => { const e = document.querySelector('#gl-cab .gl-ext-estado'); return !!e && e.dataset.st === 'ok'; })()", 15000)
            st = pa.evaluate("(() => { const e = document.querySelector('#gl-cab .gl-ext-estado'); return e ? [e.dataset.st, e.textContent.trim(), e.title] : null; })()")
            caso('Assinatura: com a ponte respondendo (fictícia), mostra "ZapSign conectado"', ok_z and 'conectado' in st[1] and 'Plano fictício' in st[2], st)
            foto(pa, '05-assinatura', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 260})
            abrir_pasta(pa, 'calculadoras', 800); descarregar(pa, 'zapsign-teste')

            # ---------- 7. Chat: botões na linha do título
            abrir_pasta(pa, 'chat', 3500)
            F.esperar(pa, "!!document.querySelector('#gl-cab .gl-cab-ext [role=tab], #gl-cab .gl-cab-ext button')", 15000)
            lt = pa.evaluate(LINHA_TITULO)
            caso('Chat: abas, busca, nova conversa e etiquetas à frente do título', bool(lt) and lt['junto'] and not lt['linha'] and lt['dy'] <= 14 and lt['depois'] >= 0, lt)
            foto(pa, '06-chat', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 220})
            abrir_pasta(pa, 'calculadoras', 800); descarregar(pa, 'chat')

            # ---------- 8. FB SAC (opcional: servidor local de teste)
            if srv:
                abrir_pasta(pa, 'fb-sac', 5000)
                ok_p = F.esperar(pa, "document.querySelectorAll('#gl-cab .gl-ext-pilula [role=tab], #gl-cab .gl-ext-pilula .gl-ext-link, #gl-cab .gl-ext-pilula button').length >= 3", 25000)
                pil = pa.evaluate("""(() => { const p = document.querySelector('#gl-cab .gl-ext-pilula'); if (!p) return null; const bs = Array.from(p.querySelectorAll('button'));
                  const pol = p.querySelector('.gl-pil-pol'), at = bs.find(b => b.getAttribute('aria-selected') === 'true' || b.classList.contains('on') || b.classList.contains('ativo'));
                  const rp = pol && pol.getBoundingClientRect(), ra = at && at.getBoundingClientRect();
                  return { nomes: bs.map(b => b.textContent.trim()), ativo: at ? at.textContent.trim() : '', polSobre: !!rp && !!ra && Math.abs(rp.left - ra.left) < 6 && Math.abs(rp.width - ra.width) < 6 }; })()""")
                # 28/12/2026: na pílula ficam Respostas rápidas, Histórico, Agora e o ☰ (só ícone, por último); nada aceso com a caixa de conversas
                caso('FB SAC: seções numa pílula no título (Respostas rápidas, Histórico, Agora, ☰)', ok_p and pil and pil['nomes'][:4] == ['Respostas rápidas', 'Histórico', 'Agora', ''] and pil['ativo'] == '', pil)
                lt = pa.evaluate(LINHA_TITULO)
                caso('FB SAC: pílula à frente do título', bool(lt) and lt['junto'] and lt['dy'] <= 14, lt)
                fs = quadro(pa, 'fb-sac')
                caso('FB SAC: sem o menu lateral e com a pílula interna escondida no portal', fs is not None and fs.evaluate("!document.querySelector('.lateral') && document.querySelector('.topo').classList.contains('gl-na-casca') && document.documentElement.classList.contains('em-portal')"))
                foto(pa, '07-fbsac')
                pa.evaluate("document.querySelector('#gl-cab [data-menu]').click()"); pa.wait_for_timeout(400)
                pa.evaluate("Array.from(document.querySelectorAll('#gl-menu-ext [data-mi]')).find(b => b.textContent.trim() === 'Painel gerencial').click()")
                ok_r = F.esperar(fs, "document.getElementById('sacReport').open", 10000)
                pa.wait_for_timeout(900)
                pil2 = pa.evaluate("""(() => { const p = document.querySelector('#gl-cab .gl-ext-pilula'); const bs = Array.from(p.querySelectorAll('button'));
                  const at = bs.find(b => b.getAttribute('aria-selected') === 'true' || b.classList.contains('on') || b.classList.contains('ativo')); const rp = p.querySelector('.gl-pil-pol').getBoundingClientRect(), ra = at.getBoundingClientRect();
                  return { ativo: at.getAttribute('aria-label') || at.textContent.trim(), polSobre: Math.abs(rp.left - ra.left) < 6 }; })()""")
                caso('FB SAC: Painel gerencial (pelo ☰) abre a janela e o polegar vai para o ☰', ok_r and pil2 == {'ativo': 'Mais opções', 'polSobre': True}, pil2)
                foto(pa, '08-fbsac-painel')
                pa.evaluate("Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula button')).find(b => b.textContent.trim() === 'Respostas rápidas').click()")
                ok_q = F.esperar(fs, "document.getElementById('gerenciarRespostas').open && !document.getElementById('sacReport').open", 10000)
                caso('FB SAC: trocar de seção fecha a janela anterior', ok_q)
                pa.evaluate("document.querySelector('#gl-cab [data-menu]').click()"); pa.wait_for_timeout(400)
                pa.evaluate("Array.from(document.querySelectorAll('#gl-menu-ext [data-mi]')).find(b => b.textContent.trim() === 'WhatsApp (conversas)').click()")
                ok_w = F.esperar(fs, "!document.getElementById('gerenciarRespostas').open && !document.querySelector('#navSac > button.ativo')", 10000)
                caso('FB SAC: WhatsApp (pelo ☰) fecha a janela e nada fica aceso', ok_w)
                vinho = fs.evaluate("(() => { const e = document.querySelector('.chip.ativo, .chip.escuro, .btn-escuro'); return e ? getComputedStyle(e).backgroundColor : ''; })()")
                # no tema escuro do portal (v424) o FB SAC usa o vinho claro do tema escuro
                escuro = fs.evaluate("document.documentElement.getAttribute('data-tema') === 'escuro'")
                caso('FB SAC: botões que eram pretos agora em vinho (escuro no claro, claro no escuro)', vinho == ('rgb(200, 48, 60)' if escuro else 'rgb(107, 31, 44)'), [vinho, escuro])

            # ---------- 9. organizador: topo como barra, arrastar para os lados
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1200)
            F.esperar(pa, "!!document.getElementById('rt-adm-org-bt')", 10000)
            pa.evaluate("document.getElementById('rt-adm-org-bt').click()")
            fr = None
            for _ in range(60):
                fr = next((f for f in pa.frames if 'organizar-menu.html' in f.url), None)
                if fr and fr.evaluate("!!window.__organizar"): break
                pa.wait_for_timeout(300)
            fr.evaluate("(() => { const d = document.getElementById('fecha-dica'); if (d) d.click(); })()")
            pa.wait_for_timeout(1500)   # animação de entrada dos grupos
            barra = fr.evaluate("""() => { const b = document.getElementById('barra-topo'); if (!b) return null; const z = Array.from(b.querySelectorAll(':scope > .zona-barra')).map(e => e.getBoundingClientRect());
              const cs = Array.from(b.querySelector('.zona-barra .filhos').querySelectorAll(':scope > .linha')).map(l => l.getBoundingClientRect());
              return { zonas: z.length, lado: z.length === 2 && Math.abs(z[0].top - z[1].top) < 4 && z[1].left > z[0].right, emLinha: cs.length >= 3 && Math.abs(cs[1].top - cs[0].top) < 4 && cs.slice(1).every((r, i) => (Math.abs(r.top - cs[i].top) < 4 && r.left > cs[i].left) || r.top > cs[i].bottom - 2),
                noAlto: b.getBoundingClientRect().top < document.querySelector('.lanes').getBoundingClientRect().top,
                cabe: b.getBoundingClientRect().right <= document.getElementById('palco').getBoundingClientRect().right + 1,
                setas: Array.from(b.querySelectorAll('[data-acao="subir"]')).every(x => x.title.startsWith('Para a esquerda')), eng: !!document.querySelector('.lanes-esp .lane.esp:not(.zona-barra)') }; }""")
            caso('organizador: topo como a barra de cima (esquerda e direita lado a lado, botões em linha)', bool(barra) and barra['zonas'] == 2 and barra['lado'] and barra['emLinha'] and barra['noAlto'] and barra['cabe'] and barra['setas'] and barra['eng'], barra)
            antes = fr.evaluate("window.__organizar.estado().especiais[0].itens.map(x => x.rec || x.f)")
            ids = fr.evaluate("(() => { const it = window.__organizar.estado().especiais[0].itens; return [it[it.length - 1].id, it[0].id]; })()")
            # arrasto pelos eventos da própria página (dragstart → dragover/drop na beirada esquerda do 1º botão): o mesmo código do mouse
            fr.evaluate("""([s, t]) => { const S = document.querySelector('#barra-topo .card[data-id="' + s + '"]'), T = document.querySelector('#barra-topo .card[data-id="' + t + '"]');
              const dt = new DataTransfer(), r = T.getBoundingClientRect(), o = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 3, clientY: r.top + r.height / 2 };
              S.dispatchEvent(new DragEvent('dragstart', o)); T.dispatchEvent(new DragEvent('dragover', o)); T.dispatchEvent(new DragEvent('drop', o)); S.dispatchEvent(new DragEvent('dragend', o)); }""", ids)
            pa.wait_for_timeout(600)
            depois = fr.evaluate("window.__organizar.estado().especiais[0].itens.map(x => x.rec || x.f)")
            caso('organizador: arrastar para a esquerda põe o botão antes (na barra)', depois == [antes[-1]] + antes[:-1], [antes, depois])
            foto(pa, '09-organizador-barra')
            fr.evaluate("(() => { const b = document.getElementById('bt-desfazer'); if (!b.disabled) b.click(); })()"); pa.wait_for_timeout(400)
            caso('organizador: desfazer volta a ordem', fr.evaluate("window.__organizar.estado().especiais[0].itens.map(x => x.rec || x.f)") == antes)

            # ---------- 10. tema escuro e celular
            pa.evaluate("window.__fbPortal.selectTab('__home__')") if pa.evaluate("!!window.__fbPortal.selectTab") else None
            pa.wait_for_timeout(600)
            pa.evaluate("(() => { const s = document.getElementById('rt-tema'); if (s) s.click(); })()"); pa.wait_for_timeout(900)
            escuro = pa.evaluate("document.documentElement.getAttribute('data-theme') || document.body.getAttribute('data-theme') || ''")
            foto(pa, '10-topo-escuro', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 86})
            caso('tema escuro: bolinhas e versão continuam à vista', pa.evaluate("(() => { const on = document.getElementById('rt-eu-on'), v = document.querySelector('#gl-topo-perfil .rt-eu-ver'); return !!on && on.getClientRects().length > 0 && !!v && v.getClientRects().length > 0; })()"), escuro)
            pa.evaluate("(() => { const s = document.getElementById('rt-tema'); if (s) s.click(); })()"); pa.wait_for_timeout(600)
            pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(900)
            print('  celular, topo:', pa.evaluate("""Array.from(document.querySelectorAll('#topbar *')).filter(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.left < 230 && r.right > 160 && r.top < 50 && getComputedStyle(e).visibility !== 'hidden'; }).slice(0, 12).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().left) + 'x' + Math.round(e.getBoundingClientRect().width))"""))
            larg = pa.evaluate("document.documentElement.scrollWidth")
            caso('celular: sem rolagem para o lado', larg <= 392, larg)
            foto(pa, '11-celular')
            pa.set_viewport_size({'width': 1440, 'height': 900}); pa.wait_for_timeout(500)

            erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and ('layout-menu' in c or 'organizar' in c or 'rito' in c or 'ponte' in c or 'TypeError' in c or 'ReferenceError' in c))]
            caso('sem erros de script', not erros, erros[:6])
            # *.workers.dev vai para uma porta fechada neste computador (ARGS_NAVEGADOR); ZapSign e FB SAC foram respondidos pelo próprio teste
            # (dados fictícios). Qualquer outro endereço de produção é falha.
            locais = ('https://portal-fb-zapsign.jowjow07.workers.dev/', SAC_API + '/')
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
