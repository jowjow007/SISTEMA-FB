# -*- coding: utf-8 -*-
"""Administração › Organizar menu (versão nova, 24/12/2026) — teste no emulador com contas e dados fictícios.

Confere: menu padrão (grupos de uma aba só sem título repetido; a engrenagem não repete Tema e Perfil, que já estão no topo),
organizador dentro da Administração, regras de movimento (27/12/2026: botões do topo mudam de ordem dentro da sua parte e alguns
vão para a engrenagem; itens da engrenagem sobem para o topo; Administração não vai para topo/engrenagem), "+ Pôr uma aba aqui",
setas de ordem, Salvar no portal (lateral, topo e engrenagem mudam na hora, na ordem salva, sem recarregar), persistência ao recarregar, outra pessoa recebe a organização nova filtrada pelas próprias permissões,
só o admin grava configPortal/menuNovo (regra já existente), limpeza de dados estranhos (sem HTML injetado), prévia da tela.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_organizar_menu.py"
"""
import importlib.util, io, os, sys, json, time
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:300]) if det and not ok else ''))
    sys.stdout.flush()

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"
def abrir_novo(ctx, email):
    pg = F.entrar(ctx, email)
    F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
    pg.set_viewport_size({'width': 1440, 'height': 900})
    pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, PRONTO, 30000); pg.wait_for_timeout(2500)
    try: F.fechar_lembrete_diretoria(pg, 2500)
    except Exception: pass
    return pg

GRUPOS_JS = """() => Array.from(document.querySelectorAll('#vg-menu .vg-cat')).map(c => ({ id: c.dataset.cat, vis: getComputedStyle(c).display !== 'none',
  rot: (c.querySelector(':scope > .rt-grupo-rot') || {}).textContent || '', rotVis: !!c.querySelector(':scope > .rt-grupo-rot') && getComputedStyle(c.querySelector(':scope > .rt-grupo-rot')).display !== 'none',
  solo: c.classList.contains('vg-cat-solo'), itens: Array.from(c.querySelectorAll('.tab-btn')).filter(b => b.offsetParent !== null).map(b => (b.querySelector(':scope > span') || b).textContent.trim()) }))"""

def main():
    regras = io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read()
    site = F.subir_site()
    with sync_playwright() as p:
        U = NF.preparar()
        F.regras_firestore(regras)
        F.regras_storage('rules_version = "2"; service firebase.storage { match /b/{bucket}/o { match /{a=**} { allow read, write: if request.auth != null; } } }')
        # colega fictícia com acesso parcial (4 abas)
        por_url = {(d.get('url') or ''): i for i, d in F.listar('tabs')}
        def id_de(pasta): return next((i for u, i in por_url.items() if ('tools/' + pasta + '/') in u), None)
        parcial = [x for x in (id_de('chat'), id_de('calculadoras'), id_de('arquivos'), id_de('validacoes')) if x]
        d = F.ler('users/' + U['colega']); d.update({'acesso': 'ativo', 'tabs': parcial}); F.gravar('users/' + U['colega'], d)
        caso('colega fictícia com 4 abas', len(parcial) == 4, parcial)

        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
        ctx = F.novo_contexto(b)
        pa = abrir_novo(ctx, 'admin@exemplo.test')

        # ---------- 1. menu padrão
        g = pa.evaluate(GRUPOS_JS)
        ids = [x['id'] for x in g]
        caso('padrão: 10 grupos na ordem aprovada', ids == ['atendimento', 'juridico', 'condominios', 'financeiro', 'escritorio', 'chat', 'minhas-anotacoes', 'administracao-do-portal', 'arquivos', 'relatorios'], ids)
        solos = {x['id']: x for x in g if x['id'] in ('chat', 'minhas-anotacoes', 'administracao-do-portal', 'arquivos')}
        caso('padrão: Chat, Minhas Anotações, Administração e Arquivos sem título repetido', all(x['solo'] and not x['rotVis'] for x in solos.values()), solos)
        caso('padrão: rótulo acima do Início = Atendimento', pa.evaluate("(document.querySelector('#tabstrip .rt-rot-inicio') || {}).textContent") == 'Atendimento')
        jur = next(x for x in g if x['id'] == 'juridico')
        caso('padrão: Jurídico começa por Tarefas', jur['itens'][:1] == ['Tarefas'], jur['itens'])
        eng0 = pa.evaluate("Array.from(document.querySelectorAll('#user-menu-dropdown > button')).map(b => b.textContent.trim())")
        caso('padrão: engrenagem sem Tema e sem Perfil (já estão no topo), Sair no fim', len(eng0) >= 3 and not any('Tema' in x or x == 'Perfil' for x in eng0) and eng0[-1] == 'Sair', eng0)
        # 27/12/2026 (v420): Todas as páginas fica dentro de Escritório › Aprender ("é uma espécie de aprendizado")
        fim0 = pa.evaluate("""(() => { const v = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0; const ts = document.getElementById('tabstrip');
          const px = Array.from(document.querySelectorAll('.vg-fixo-proxy')); const ar = px[0] && px[0].closest('.rt-area');
          return { home: v(ts.querySelector('.vg-home')), mapa: v(document.getElementById('pt-nav-mapa')), proxies: px.map(p => p.dataset.vgFixo),
            area: ar ? ar.dataset.area : '', grupo: ar ? ar.closest('.vg-cat').dataset.cat : '', areaVis: v(ar), semFim: !document.querySelector('#vg-menu > .vg-fim-bloco'), semInicio: ts.classList.contains('vg-sem-inicio') }; })()""")
        caso('padrão: Início no alto; Todas as páginas dentro de Escritório › Aprender', fim0 == {'home': True, 'mapa': False, 'proxies': ['paginas'], 'area': 'aprender', 'grupo': 'escritorio', 'areaVis': True, 'semFim': True, 'semInicio': False}, fim0)
        F.esperar(pa, "!!document.querySelector('#topbar .vg-topo-atalho:not([hidden])')", 40000)
        caso('padrão: o único atalho do topo é Senhas, ao lado de Sistemas liberados (01/01/2027)', pa.evaluate("Array.from(document.querySelectorAll('#topbar .vg-topo-atalho')).map(b => b.dataset.vgChave).join()") == 'f:gestao|senhas' and pa.evaluate("window.__fbMenuCfg.config().topoDir.slice(0, 2).map(x => x.botao || x.d).join()") == 'sistemas,senhas')

        # ---------- 2. organizador na Administração
        pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1200)
        caso('Administração tem a seção Organizar menu', F.esperar(pa, "!!document.getElementById('rt-adm-org-bt')", 10000))
        pa.evaluate("document.getElementById('rt-adm-org-bt').click()")   # (no cabeçalho, a seção aparece como aba espelhada)
        F.esperar(pa, "!!document.querySelector('#rt-adm-org iframe.rt-org-quadro')", 8000)
        fr = None
        for _ in range(60):
            fr = next((f for f in pa.frames if 'organizar-menu.html' in f.url), None)
            if fr and fr.evaluate("!!window.__organizar"): break
            pa.wait_for_timeout(300)
        caso('organizador abriu dentro da Administração', fr is not None and fr.evaluate("!!window.__organizar"))
        alt = pa.evaluate("(() => { const f = document.querySelector('#rt-adm-org iframe'); const r = f.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(f).visibility]; })()")
        caso('quadro do organizador visível e alto', alt[0] > 900 and alt[1] >= 560 and alt[2] == 'visible', alt)
        caso('Usuários e Abas escondidos enquanto organiza', pa.evaluate("['admin-sub-usuarios','admin-sub-abas'].every(id => getComputedStyle(document.getElementById(id)).display === 'none')"))
        chip = fr.evaluate("document.getElementById('conferencia').textContent")
        caso('organizador conta todas as abas', chip.startswith('✓'), chip)
        caso('organizador: meta diz que está no padrão', 'padrão' in fr.evaluate("document.getElementById('meta-salvo').textContent"))
        fx = fr.evaluate("""() => Array.from(document.querySelectorAll('.lanes > .lane')).map(l => Array.from(l.querySelectorAll('.card[data-tipo="fixo"] .nome')).map(n => n.childNodes[0].textContent))""")
        apr = fr.evaluate("""() => { const c = Array.from(document.querySelectorAll('.card[data-tipo="fixo"]')).find(x => x.querySelector('.nome').childNodes[0].textContent === 'Todas as páginas');
          const sub = c && c.closest('.subs'); const ar = sub && document.querySelector('.card[data-id="' + sub.dataset.lista.slice(2) + '"]');
          return ar ? ar.querySelector('.nome').childNodes[0].textContent.trim() : ''; }""")
        caso('organizador: Início no alto do 1º grupo e Todas as páginas dentro de Aprender', fx[:1] == [['Início']] and sum(len(x) for x in fx) == 2 and apr == 'Aprender', [fx, apr])
        prim = fr.evaluate("""() => { const ls = document.querySelectorAll('.lanes > .lane'); const c = ls[0].querySelector('.filhos > .linha .card'); return c ? c.dataset.tipo : ''; }""")
        qt = fr.evaluate("""() => { const c = Array.from(document.querySelectorAll('.card[data-tipo="area"]')).find(x => x.querySelector('.nome').childNodes[0].textContent.trim() === 'Aprender');
          const sub = document.querySelector('.subs[data-lista="a:' + c.dataset.id + '"]'); return [+c.querySelector('.qt').textContent, sub.querySelectorAll('.card[data-tipo="aba"]').length]; }""")
        caso('os dois se arrastam como as abas (e não entram na conta das abas, nem na da área)', prim == 'fixo' and qt[0] == qt[1] and fr.evaluate("Array.from(document.querySelectorAll('.card[data-tipo=fixo]')).every(c => c.draggable)"), [prim, qt])

        # ---------- 3. regras de movimento
        E = lambda js: fr.evaluate("(() => { const E = window.__organizar.estado(); const acha = (pred) => { for (const g of E.especiais.concat(E.grupos)) for (const x of g.itens) { if (pred(x, g)) return [x, g]; if (x.tipo === 'area') for (const y of x.itens) if (pred(y, g)) return [y, g]; } return [null, null]; }; " + js + " })()")
        caso('organizador: topo em duas partes e engrenagem', fr.evaluate("window.__organizar.estado().especiais.map(g => g.chave).join(',')") == '__topo__,__topodir__,__engrenagem__')
        r = E("const [b] = acha(x => x.rec === 'comunicados'), top = E.especiais[0]; return window.__organizar.mover(b.id, 'g:' + top.id, 0);")
        caso('ícone da direita não vai para o lado esquerdo do topo', r is False)
        r = E("const [b] = acha(x => x.rec === 'busca'), eng = E.especiais[2]; return window.__organizar.mover(b.id, 'g:' + eng.id, 0);")
        caso('Busca não vai para a engrenagem', r is False)
        r = E("const [b] = acha(x => x.rec === 'sair'), top = E.especiais[1]; return window.__organizar.mover(b.id, 'g:' + top.id, 0);")
        caso('Sair não sai da engrenagem', r is False)
        r = E("const [b] = acha(x => x.rec === 'engrenagem'), eng = E.especiais[2]; return window.__organizar.mover(b.id, 'g:' + eng.id, 0);")
        caso('botão da engrenagem fica no topo', r is False)
        cards = fr.evaluate("Array.from(document.querySelectorAll('.lane.esp .card')).filter(c => c.getAttribute('draggable') !== 'true').length")
        caso('nenhum cartão do topo travado', cards == 0, cards)
        gem = fr.evaluate("Array.from(document.querySelectorAll('.lane.esp .card.gemeo .nome')).map(n => n.textContent)")
        caso('organizador avisa que Tema e Perfil não aparecem na engrenagem', len(gem) == 2 and all('não aparece' in x for x in gem), gem)
        r = E("const [b] = acha(x => x.rec === 'logomarcas'), g = E.grupos[0]; return window.__organizar.mover(b.id, 'g:' + g.id, 0);")
        caso('botão da engrenagem não vai para o menu lateral', r is False)
        r = E("const [a] = acha(x => x.admin), top = E.especiais[0]; return window.__organizar.mover(a.id, 'g:' + top.id, null);")
        caso('Administração não vai para o topo', r is False)
        r = E("const [f] = acha(x => x.tipo === 'fixo' && x.fixo === 'inicio'), top = E.especiais[0]; return window.__organizar.mover(f.id, 'g:' + top.id, 0);")
        caso('Início não vai para o topo', r is False)
        r = E("const [f] = acha(x => x.tipo === 'fixo' && x.fixo === 'inicio'), eng = E.especiais[2]; return window.__organizar.mover(f.id, 'g:' + eng.id, 0);")
        caso('Início não vai para a engrenagem', r is False)
        caso('nada mudou ainda (Salvar sem pendência)', fr.evaluate("!window.__organizar.mudou()"))

        # ---------- 4. mudanças: Arquivos para dentro de Jurídico (1º), Calculadoras e Financeiro viram atalho no topo,
        #             Logomarcas sobe na engrenagem, tira Comunicados do topo, renomeia o 1º grupo e o botão Agenda
        E("const [a] = acha((x, g) => x.f === 'arquivos'), jur = E.grupos.find(g => g.chave === 'juridico'); return window.__organizar.mover(a.id, 'g:' + jur.id, 0);")
        # Calculadoras pelo botão "+ Pôr uma aba aqui" do topo (lado esquerdo), como a pessoa faz
        fr.evaluate("document.querySelector('.lane.esp[data-grupo=\"' + window.__organizar.estado().especiais[0].id + '\"] [data-acao=\"por-aba\"]').click()")
        fr.wait_for_timeout(300)
        caso('"+ Pôr uma aba aqui" abre a lista com busca', fr.evaluate("!!document.querySelector('#pop .pop-busca') && document.querySelectorAll('#pop [data-pegar]').length > 20"))
        fr.fill('#pop .pop-busca', 'calcul'); fr.wait_for_timeout(200)
        vis_pop = fr.evaluate("Array.from(document.querySelectorAll('#pop [data-pegar]')).filter(b => !b.hidden).map(b => b.dataset.rot)")
        caso('busca da lista filtra as abas', vis_pop == ['Calculadoras'], vis_pop)
        fr.evaluate("Array.from(document.querySelectorAll('#pop [data-pegar]')).find(b => !b.hidden).click()"); fr.wait_for_timeout(300)
        caso('Calculadoras entrou no topo', fr.evaluate("window.__organizar.estado().especiais[0].itens.some(x => x.f === 'calculadoras')"))
        E("const [c] = acha(x => x.f === 'financeiro' && !x.d), top = E.especiais[0]; return window.__organizar.mover(c.id, 'g:' + top.id, null);")
        # setas: Calculadoras sobe 3 vezes (fica antes da Busca); Financeiro fica depois da Agenda
        for _ in range(3):
            fr.evaluate("(() => { const c = window.__organizar.estado().especiais[0].itens.find(x => x.f === 'calculadoras'); document.querySelector('[data-acao=\"subir\"][data-alvo=\"' + c.id + '\"]').click(); })()")
            fr.wait_for_timeout(150)
        ordem_esq = fr.evaluate("window.__organizar.estado().especiais[0].itens.map(x => x.rec || x.f)")
        caso('setas mudam a ordem do topo', ordem_esq == ['tema', 'calculadoras', 'busca', 'assistente', 'agenda', 'financeiro'], ordem_esq)
        E("const [l] = acha(x => x.rec === 'logomarcas'), eng = E.especiais[2]; return window.__organizar.mover(l.id, 'g:' + eng.id, 0);")
        # Comunicados (ícone do topo) vai para a engrenagem pelo botão Mover; "Baixar o sistema" (engrenagem) sobe para o topo
        fr.evaluate("(() => { const b = window.__organizar.estado().especiais[1].itens.find(x => x.rec === 'comunicados'); document.querySelector('[data-acao=\"mover\"][data-alvo=\"' + b.id + '\"]').click(); })()")
        fr.wait_for_timeout(250)
        ops = fr.evaluate("Array.from(document.querySelectorAll('#pop [data-dest]')).map(b => b.dataset.nome)")
        caso('Mover de Comunicados oferece só a engrenagem', ops == ['Engrenagem'], ops)
        fr.evaluate("document.querySelector('#pop [data-dest]').click()"); fr.wait_for_timeout(250)
        eng_ord = fr.evaluate("window.__organizar.estado().especiais[2].itens.map(x => x.rec || x.f)")
        caso('Comunicados entrou na engrenagem antes de Sair', eng_ord[-2:] == ['comunicados', 'sair'], eng_ord)
        E("const [b] = acha(x => x.rec === 'baixar-sistema'), dir = E.especiais[1]; return window.__organizar.mover(b.id, 'g:' + dir.id, null);")
        # Menções sobe uma posição (antes de Sistemas); tira o globo (Dados do escritório)
        fr.evaluate("(() => { const b = window.__organizar.estado().especiais[1].itens.find(x => x.rec === 'mencoes'); document.querySelector('[data-acao=\"subir\"][data-alvo=\"' + b.id + '\"]').click(); })()")
        fr.wait_for_timeout(150)
        fr.evaluate("(() => { const b = window.__organizar.estado().especiais[1].itens.find(x => x.rec === 'globo'); document.querySelector('[data-acao=\"tirar\"][data-alvo=\"' + b.id + '\"]').click(); })()")
        fr.wait_for_timeout(300)
        ordem_dir = fr.evaluate("window.__organizar.estado().especiais[1].itens.map(x => x.rec || x.f)")
        caso('ícones da direita na ordem nova', ordem_dir == ['sistemas', 'mencoes', 'gestao', 'engrenagem', 'perfil-foto', 'baixar-sistema'], ordem_dir)
        caso('Dados do escritório foi para "Tirados do portal"', fr.evaluate("window.__organizar.estado().removidos.some(x => x.rec === 'globo')"))
        # Início vai para o fim de Jurídico pelo botão Mover (só aparecem os grupos do menu lateral)
        fr.evaluate("(() => { const f = window.__organizar.estado().grupos[0].itens.find(x => x.tipo === 'fixo' && x.fixo === 'inicio'); document.querySelector('[data-acao=\"mover\"][data-alvo=\"' + f.id + '\"]').click(); })()")
        fr.wait_for_timeout(250)
        dests = fr.evaluate("Array.from(document.querySelectorAll('#pop [data-dest]')).map(b => b.dataset.dest)")
        esp_ids = fr.evaluate("window.__organizar.estado().especiais.map(g => 'g:' + g.id)")
        caso('Mover do Início oferece os grupos e as áreas do menu lateral (nunca o topo nem a engrenagem; v420)', sum(d.startswith('g:') for d in dests) >= 5 and any(d.startswith('a:') for d in dests)
             and all((d.startswith('g:') or d.startswith('a:')) and d not in esp_ids for d in dests), dests)
        fr.evaluate("(() => { const jur = window.__organizar.estado().grupos.find(g => g.chave === 'juridico'); document.querySelector('#pop [data-dest=\"g:' + jur.id + '\"]').click(); })()")
        fr.wait_for_timeout(250)
        caso('Início foi para o fim de Jurídico', fr.evaluate("(() => { const jur = window.__organizar.estado().grupos.find(g => g.chave === 'juridico'); const u = jur.itens[jur.itens.length - 1]; return u.tipo === 'fixo' && u.fixo === 'inicio'; })()"))
        # renomear: dois cliques no nome do 1º grupo e no botão Agenda (como a pessoa faz)
        def renomear(pred_js, novo):
            idn = fr.evaluate("(() => { const E = window.__organizar.estado(); " + pred_js + " })()")
            fr.dblclick('[data-ren="' + idn + '"]'); fr.wait_for_timeout(200)
            fr.fill('input.renomear', novo); fr.press('input.renomear', 'Enter'); fr.wait_for_timeout(300)
        renomear("return E.grupos[0].id;", 'Atendimento ao cliente')
        renomear("return E.especiais[0].itens.find(x => x.rec === 'agenda').id;", 'Calendário')
        res = fr.evaluate("window.__organizar.resumo()")
        caso('resumo conta as mudanças de ordem do topo', res.get('movidas', 0) >= 6, res)
        caso('organizador marca que há mudanças', fr.evaluate("window.__organizar.mudou()") and fr.evaluate("document.getElementById('bt-concluir').classList.contains('pendente')"))
        caso('menu do portal ainda não mudou antes de salvar', pa.evaluate("document.querySelector('#vg-menu .vg-cat-primeira > .rt-grupo-rot').textContent") == 'Atendimento')

        # ---------- 5. Salvar no portal
        fr.click('#bt-concluir'); fr.wait_for_timeout(300)
        caso('janela de salvar mostra o resumo', fr.evaluate("!!document.querySelector('.veu .resumo') && document.querySelector('.veu h3').textContent.includes('Salvar')"))
        fr.click('.veu [data-s]')
        # no emulador (HTTP/1.1) o Chrome abre só 6 conexões por servidor e as ferramentas abertas ocupam todas: a gravação
        # espera na fila até uma escuta liberar a conexão (em produção, HTTP/2, não há esse limite). O menu já muda na hora.
        t0 = time.time(); F.esperar(fr, "!document.querySelector('.veu')", 90000)
        erro_modal = fr.evaluate("(() => { const v = document.querySelector('.veu'); return v ? (v.querySelector('.erro-salvar') || {}).textContent || 'janela ainda aberta' : ''; })()")
        caso('janela de salvar fechou sem erro', not erro_modal, '%s (%.0f s)' % (erro_modal, time.time() - t0))
        print('  (gravação confirmada em %.1f s)' % (time.time() - t0))
        salvo = F.esperar(pa, "(document.querySelector('#tabstrip .rt-rot-inicio') || {}).textContent === 'Atendimento ao cliente'", 10000)
        caso('salvou e o rótulo do 1º grupo mudou na hora', salvo)
        doc = F.ler('configPortal/menuNovo') or {}
        caso('gravado em configPortal/menuNovo com autor', doc.get('versao') == 3 and isinstance(doc.get('topoDir'), list) and (doc.get('por') or {}).get('nome') and isinstance(doc.get('menu'), list), {k: doc.get(k) for k in ('versao', 'por')})
        g = pa.evaluate(GRUPOS_JS)
        jur = next((x for x in g if x['id'] == 'juridico'), {})
        caso('Arquivos agora é o 1º item de Jurídico', (jur.get('itens') or [''])[0] == 'Arquivos', jur.get('itens'))
        caso('grupo Arquivos (vazio) não aparece na lateral', not any(x['id'] == 'arquivos' and x['vis'] for x in g), [(x['id'], x['vis']) for x in g])
        caso('Calculadoras saiu da lateral', not any('Calculadoras' in x['itens'] for x in g))
        top = pa.evaluate("Array.from(document.querySelectorAll('#topbar > .vg-topo-atalho')).filter(b => !b.hidden).map(b => b.textContent.trim())")
        caso('topo ganhou os atalhos Calculadoras e Financeiro', top == ['Calculadoras', 'Financeiro'], top)
        X = """(() => { const x = el => { const r = el && el.getBoundingClientRect(); return r && r.width ? Math.round(r.left) : null; };
          const at = t => Array.from(document.querySelectorAll('#topbar .vg-topo-atalho')).find(b => b.textContent.trim() === t || b.title === t);
          return { calc: x(at('Calculadoras')), busca: x(document.querySelector('#topbar > .search-box')), assist: x(document.getElementById('gl-assist-btn')),
            agenda: x(document.getElementById('pt-agenda-btn')), fin: x(at('Financeiro')), men: x(document.getElementById('mencoes-btn')), sis: x(document.getElementById('sistemas-status-btn')),
            eng: x(document.getElementById('user-menu-btn')), perfil: x(document.getElementById('gl-topo-perfil')), baixar: x(at('Baixar o sistema do escritório')) }; })()"""
        pos = pa.evaluate(X)
        ok_esq = None not in (pos['calc'], pos['busca'], pos['agenda'], pos['fin']) and pos['calc'] < pos['busca'] < pos['agenda'] < pos['fin'] and pos['assist'] is None   # v469: o Assistente saiu do topo
        caso('topo na tela segue a ordem salva (Calculadoras antes da Busca, Financeiro depois da Agenda)', ok_esq, pos)
        ok_dir = None not in (pos['men'], pos['sis'], pos['eng'], pos['perfil'], pos['baixar']) and pos['fin'] < pos['sis'] < pos['men'] < pos['eng'] < pos['perfil'] < pos['baixar']
        caso('ícones da direita na ordem salva (Sistemas, Menções, engrenagem, perfil, Baixar)', ok_dir, pos)
        caso('Comunicados escondido no topo (foi para a engrenagem)', pa.evaluate("getComputedStyle(document.getElementById('comunicados-btn')).display === 'none'"))
        caso('Dados do escritório escondido no topo', pa.evaluate("getComputedStyle(document.querySelector('#user-menu-wrap > .company-badge-wrap')).display === 'none'"))
        fx_tela = pa.evaluate("""(() => { const v = e => !!e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
          const px = document.querySelector('#vg-menu .vg-cat[data-cat="juridico"] .vg-fixo-proxy[data-vg-fixo="inicio"]');
          const itens = Array.from(document.querySelectorAll('#vg-menu .vg-cat[data-cat="juridico"] .vg-grupo-itens > *')).filter(v);
          return { home: v(document.querySelector('#tabstrip .vg-home')), mapa: v(document.getElementById('pt-nav-mapa')), proxy: v(px), ultimo: !!px && itens[itens.length - 1] === px.closest('.vg-linha'), qtos: document.querySelectorAll('.vg-fixo-proxy').length }; })()""")
        caso('lateral: Início sai do alto e fica no fim de Jurídico; Todas as páginas continua em Aprender', fx_tela == {'home': False, 'mapa': False, 'proxy': True, 'ultimo': True, 'qtos': 2}, fx_tela)
        pa.evaluate("window.__fbPortal.selectTab(window.__fbPortal.abas().find(a => (a.url || '').includes('tools/chat/')).id)"); pa.wait_for_timeout(800)
        pa.evaluate("document.querySelector('.vg-fixo-proxy[data-vg-fixo=\"inicio\"]').click()"); pa.wait_for_timeout(1200)
        est_ini = pa.evaluate("(() => { const h = document.querySelector('#tabstrip .vg-home'), p = document.querySelector('.vg-fixo-proxy[data-vg-fixo=\"inicio\"]'); const outro = document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"] .tab-btn'); return { fora: h.classList.contains('fora'), fundo: getComputedStyle(p).boxShadow, fundoOriginal: getComputedStyle(h).boxShadow, fundoInativo: outro ? getComputedStyle(outro).boxShadow : '', ativa: window.__fbPortal.ativa() }; })()")
        caso('Início no lugar novo abre a tela inicial e fica marcado como o original', not est_ini['fora'] and est_ini['ativa'] == '__home__' and est_ini['fundo'] == est_ini['fundoOriginal'] and est_ini['fundo'] != est_ini['fundoInativo'], est_ini)
        caso('botão Agenda renomeado para Calendário', pa.evaluate("document.querySelector('#pt-agenda-btn > span:last-of-type').textContent") == 'Calendário')
        pa.click('#user-menu-btn'); pa.wait_for_timeout(300)
        eng = pa.evaluate("Array.from(document.querySelectorAll('#user-menu-dropdown > button')).map(b => b.textContent.trim())")
        eng_vis = pa.evaluate("Array.from(document.querySelectorAll('#user-menu-dropdown > button')).filter(b => !b.hidden && getComputedStyle(b).display !== 'none').map(b => b.textContent.trim())")
        caso('engrenagem: Logomarcas primeiro, Comunicados antes de Sair, sem Baixar o sistema', eng_vis[:1] == ['Logomarcas e papéis de parede'] and eng_vis[-2:] == ['Comunicados', 'Sair']
             and not any(x.startswith('Baixar o sistema') for x in eng_vis), eng_vis)
        pa.evaluate("Array.from(document.querySelectorAll('#user-menu-dropdown > button')).find(b => b.textContent.trim() === 'Comunicados').click()")
        caso('Comunicados pela engrenagem abre a janela de comunicados', F.esperar(pa, "(() => { const b = document.getElementById('com-backdrop'); return !!b && b.classList.contains('show') && getComputedStyle(b).display !== 'none'; })()", 5000))
        caso('engrenagem fechou ao abrir Comunicados', pa.evaluate("!document.getElementById('user-menu-dropdown').classList.contains('open')"))
        pa.keyboard.press('Escape'); pa.wait_for_timeout(300)
        pa.evaluate("(() => { const b = document.getElementById('com-backdrop'); if (b && b.classList.contains('show') && b.dataset.fechavel === '1') b.click(); })()")
        pa.wait_for_timeout(300)
        pa.evaluate("Array.from(document.querySelectorAll('#user-menu-wrap .vg-topo-atalho')).find(b => b.title.startsWith('Baixar o sistema')).click()")
        caso('Baixar o sistema (ícone no topo) abre a janela do instalador', F.esperar(pa, "!!document.getElementById('instalador-fb-bd')", 5000))
        pa.evaluate("(() => { const b = document.getElementById('instalador-fb-bd'); if (b) b.remove(); })()")
        pa.keyboard.press('Escape'); pa.evaluate("window.__fbPortal.fecharEngrenagem && window.__fbPortal.fecharEngrenagem()"); pa.wait_for_timeout(200)
        caso('nenhuma prévia aberta por engano', not pa.evaluate("!!document.getElementById('vg-previa')"))
        # atalho abre a ferramenta
        pa.evaluate("document.querySelector('#topbar > .vg-topo-atalho').click()"); pa.wait_for_timeout(1500)
        aberta = pa.evaluate("(() => { const id = window.__fbPortal.ativa(); const t = window.__fbPortal.abas().find(a => a.id === id); return t ? t.url : id; })()")
        caso('atalho do topo abre Calculadoras', 'tools/calculadoras/' in (aberta or ''), aberta)
        caso('organizador volta sem pendência depois de salvar', fr.evaluate("!window.__organizar.mudou()"))
        # celular: não há atalhos no topo nem engrenagem, então a aba continua no menu
        pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(800)
        cel = pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').includes('tools/calculadoras/')); const b = t && document.querySelector('#vg-menu .tab-btn[data-tab-id=\"' + t.id + '\"]'); return b ? getComputedStyle(b).display + '|' + getComputedStyle(b.closest('.vg-linha') || b).display : 'sem botão'; })()")
        caso('celular: Calculadoras (atalho do topo) continua no menu', 'none' not in cel and cel != 'sem botão', cel)
        caso('celular: sem atalhos no topo e sem ordem aplicada', pa.evaluate("!Array.from(document.querySelectorAll('#topbar .vg-topo-atalho')).some(b => b.offsetParent !== null) && !document.querySelector('#topbar [data-vg-ord]')"))
        caso('celular: Início no lugar novo também no menu do celular', pa.evaluate("(() => { const p = document.querySelector('.vg-fixo-proxy[data-vg-fixo=\"inicio\"]'); return !!p && getComputedStyle(p).display !== 'none' && getComputedStyle(document.querySelector('#tabstrip .vg-home')).display === 'none'; })()"))
        caso('celular: sino com comunicados e avisos no topo (v469: o megafone foi para dentro dele)', pa.evaluate("getComputedStyle(document.getElementById('mencoes-btn')).display !== 'none'"))
        pa.set_viewport_size({'width': 1440, 'height': 900}); pa.wait_for_timeout(800)
        caso('computador: Calculadoras volta a ficar só no topo', pa.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').includes('tools/calculadoras/')); const b = document.querySelector('#vg-menu .tab-btn[data-tab-id=\"' + t.id + '\"]'); return getComputedStyle(b.closest('.vg-linha') || b).display === 'none'; })()"))

        # ---------- 6. prévia: clicar num cartão abre a ferramenta de verdade; destino interno abre a seção
        pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(800)
        idv = fr.evaluate("(() => { const E = window.__organizar.estado(); for (const g of E.grupos) for (const x of g.itens) { if (x.f === 'validacoes') return x.id; if (x.tipo === 'area') for (const y of x.itens) if (y.f === 'validacoes') return y.id; } })()")
        fr.click('.card[data-id="' + idv + '"] .nome')
        caso('prévia abre a tela de Validações', F.esperar(pa, "!!document.querySelector('#vg-previa iframe') && document.querySelector('#vg-previa iframe').src.includes('tools/validacoes/')", 6000))
        pa.keyboard.press('ArrowRight'); pa.wait_for_timeout(500)
        caso('seta passa para o próximo item', pa.evaluate("!!document.querySelector('#vg-previa') && !document.querySelector('#vg-previa iframe[src*=\"tools/validacoes/\"]')"))
        pa.keyboard.press('Escape'); pa.wait_for_timeout(300)
        caso('Esc fecha a prévia', not pa.evaluate("!!document.getElementById('vg-previa')"))
        idn = fr.evaluate("(() => { const E = window.__organizar.estado(); for (const g of E.grupos) for (const x of g.itens) if (x.f === 'condominios' && x.d === 'notificacao') return x.id; })()")
        fr.click('.card[data-id="' + idn + '"] .nome')
        F.esperar(pa, "!!document.querySelector('#vg-previa iframe')", 6000)
        abriu = F.esperar(pa, "(() => { try { const w = document.querySelector('#vg-previa iframe').contentWindow; return !!w.fbNav && w.fbNav.atual() === 'notificacao'; } catch (e) { return false; } })()", 25000)
        caso('prévia de item interno abre a seção certa (Notificações)', abriu)
        pa.evaluate("document.querySelector('#vg-previa [data-fechar]').click()"); pa.wait_for_timeout(200)

        # ---------- 7. recarregar: continua igual
        pa.reload(); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2500)
        try: F.fechar_lembrete_diretoria(pa, 2500)
        except Exception: pass
        g = pa.evaluate(GRUPOS_JS)
        caso('depois de recarregar: Arquivos continua em Jurídico', (next((x for x in g if x['id'] == 'juridico'), {}).get('itens') or [''])[0] == 'Arquivos')
        caso('depois de recarregar: Início continua em Jurídico', pa.evaluate("!!document.querySelector('#vg-menu .vg-cat[data-cat=\"juridico\"] .vg-fixo-proxy[data-vg-fixo=\"inicio\"]')"))
        caso('depois de recarregar: Comunicados continua fora', pa.evaluate("getComputedStyle(document.getElementById('comunicados-btn')).display === 'none'"))

        # ---------- 8. outra pessoa (acesso parcial) recebe a organização nova, só com o que tem liberado
        # hoje /novo/ ainda é só do administrador: aqui a trava é desligada só neste teste (simula a troca para todos)
        import re as _re
        def sem_trava(route):
            r = route.fetch(); corpo = r.text()
            corpo = corpo.replace("if (/\\/novo\\//.test(location.pathname) && perfil.versaoNova !== true && perfil.role !== 'admin') { location.replace('/'); return; }", "", 1)
            corpo = corpo.replace("if (/\\/novo\\//.test(location.pathname)) {", "if (false) {", 1)
            route.fulfill(response=r, body=corpo)
        ctx2 = b.new_context(viewport={'width': 1440, 'height': 900}, service_workers='block')
        ctx2.on('page', lambda pg: pg.on('pageerror', lambda e: F.console.append('colega | ERRO | ' + str(e)[:220])))
        ctx2.route(_re.compile(r'.*/assets/(ds-teste|layout-visao-geral)\.js.*'), sem_trava)
        pc = abrir_novo(ctx2, 'colega@exemplo.test')
        caso('colega: abriu a versão nova (trava desligada só no teste)', '/novo/' in pc.url, pc.url)
        g2 = pc.evaluate(GRUPOS_JS)
        vis = [i for x in g2 if x['vis'] for i in x['itens']]
        caso('colega: vê só as abas liberadas (Chat, Arquivos, Validações)', sorted(vis) == sorted(['Chat', 'Arquivos', 'Validações Processuais']), vis)
        top2 = pc.evaluate("Array.from(document.querySelectorAll('#topbar > .vg-topo-atalho')).filter(b => !b.hidden).map(b => b.textContent.trim())")
        caso('colega: no topo só o atalho que ela tem (Calculadoras, sem Financeiro)', top2 == ['Calculadoras'], top2)
        caso('colega: Comunicados também fora do topo', pc.evaluate("!document.getElementById('comunicados-btn') || getComputedStyle(document.getElementById('comunicados-btn')).display === 'none'"))
        w = F.sdk(pc, "await firebase.firestore().collection('configPortal').doc('menuNovo').set({ versao: 2, menu: [] });")
        caso('colega não consegue gravar a organização (regra)', w.startswith('erro:') and 'permission' in w, w)
        # mudança ao vivo chega sem recarregar
        F.sdk(pa, "await window.__fbMenuCfg.salvar(Object.assign(window.__fbMenuCfg.config(), { menu: window.__fbMenuCfg.config().menu.map((g, i) => i === 1 ? Object.assign(g, { rot: 'Jurídico F&B' }) : g) }));")
        caso('colega recebe a mudança ao vivo (sem recarregar)', F.esperar(pc, "Array.from(document.querySelectorAll('#vg-menu .vg-cat .rt-grupo-rot')).some(e => e.textContent === 'Jurídico F&B')", 10000))

        # ---------- 9. limpeza de dados estranhos e texto nunca vira HTML
        lim = pa.evaluate("""() => window.__fbMenuCfg.limpar({ menu: [{ id: 'x', rot: 'Grupo', itens: [{ f: '../segredo' }, { f: 'chat', d: 'a b' }, { f: 'chat', rot: 'Conversa' }, { f: 'chat' },
          { area: 'z', ic: '"><svg onload=1>', rot: 'Área', itens: [{ f: 'calculadoras' }] }, { admin: true }, { admin: true }] }],
          topo: [{ botao: 'sair' }, { botao: 'nao-existe' }, { f: 'pop' }], engrenagem: [], tirados: [{ botao: 'sair' }, { botao: 'busca' }] })""")
        it = [x for x in lim['menu'][0]['itens'] if 'fixo' not in x]
        caso('limpeza: sem lugar dito, Início no alto do 1º grupo e Todas as páginas no fim do último', lim['menu'][0]['itens'][0] == {'fixo': 'inicio'} and lim['menu'][-1]['itens'][-1] == {'fixo': 'paginas'}, lim['menu'][0]['itens'])
        limf = pa.evaluate("""() => window.__fbMenuCfg.limpar({ versao: 3, menu: [{ id: 'a', rot: 'A', itens: [{ f: 'chat' }, { fixo: 'paginas' }, { fixo: 'inicio' }, { fixo: 'inicio' }, { fixo: 'xyz' },
          { area: 'z', rot: 'Z', itens: [{ fixo: 'inicio' }, { f: 'pop' }] }] }], topo: [{ fixo: 'inicio' }], topoDir: [], engrenagem: [], tirados: [] })""")
        tip = [x.get('fixo') or x.get('f') or ('area' if x.get('area') else '?') for x in limf['menu'][0]['itens']]
        caso('limpeza: Início/Todas as páginas uma vez só, direto no grupo, nunca no topo', tip == ['chat', 'paginas', 'inicio', 'area'] and limf['menu'][0]['itens'][3]['itens'] == [{'f': 'pop'}] and not any('fixo' in x for x in limf['topo']), limf)
        caso('limpeza: tira pasta inválida, destino inválido e aba repetida', [x.get('f') for x in it if 'f' in x] == ['chat'] and it[0].get('rot') == 'Conversa', it)
        caso('limpeza: ícone inválido vira pasta; Administração só uma vez', any(x.get('ic') == 'folder' for x in it) and sum(1 for x in it if x.get('admin')) == 1)
        caso('limpeza: Sair não vai para o topo nem sai do portal; botões faltando voltam ao lugar',
             not any(x.get('botao') == 'sair' for x in lim['topo']) and any(x.get('botao') == 'sair' for x in lim['engrenagem'])
             and lim['tirados'] == [{'botao': 'busca'}] and any(x.get('f') == 'pop' for x in lim['topo']), lim)
        lim3 = pa.evaluate("""() => window.__fbMenuCfg.limpar({ versao: 3, menu: [{ id: 'x', rot: 'G', itens: [{ f: 'chat' }] }],
          topo: [{ botao: 'comunicados' }, { botao: 'agenda' }, { f: 'pop' }], topoDir: [{ botao: 'logomarcas' }, { botao: 'sistemas' }],
          engrenagem: [{ botao: 'busca' }, { botao: 'assistente' }], tirados: [{ botao: 'engrenagem' }, { botao: 'online' }] })""")
        k = lambda l: [x.get('botao') or x.get('f') for x in l]
        caso('limpeza v3: cada botão só onde funciona; botões faltando voltam para a sua parte',
             k(lim3['topo']) == ['tema', 'busca', 'agenda', 'pop'] and k(lim3['topoDir'])[:2] == ['logomarcas', 'sistemas'] and 'comunicados' in k(lim3['topoDir'])
             and 'engrenagem' in k(lim3['topoDir']) and k(lim3['engrenagem'])[:1] == ['assistente'] and lim3['tirados'] == [], lim3)
        lim2 = pa.evaluate("""() => window.__fbMenuCfg.limpar({ versao: 2, menu: [{ id: 'x', rot: 'G', itens: [{ f: 'chat' }] }],
          topo: [{ botao: 'agenda', rot: 'Calendário' }, { botao: 'busca' }, { f: 'pop' }, { botao: 'online' }], engrenagem: [{ botao: 'sair' }], tirados: [{ botao: 'comunicados' }] })""")
        caso('organização salva antes (v2): topo na ordem da tela, aba logo depois da Agenda, nomes mantidos',
             k(lim2['topo']) == ['tema', 'busca', 'assistente', 'agenda', 'pop'] and lim2['topo'][3].get('rot') == 'Calendário'
             and 'comunicados' not in k(lim2['topoDir']) and lim2['tirados'] == [{'botao': 'comunicados'}], lim2)
        F.sdk(pa, """const c = window.__fbMenuCfg.config(); c.menu[0].rot = '<img src=x onerror="window.__xss=1">'; await window.__fbMenuCfg.salvar(c);""")
        pa.wait_for_timeout(1200)
        caso('nome com HTML aparece como texto, sem executar', pa.evaluate("window.__xss === undefined && !document.querySelector('#tabstrip img[src=\"x\"]') && (document.querySelector('#tabstrip .rt-rot-inicio') || {}).textContent.startsWith('<img')"))

        # ---------- 10. erros de script
        erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and ('layout-menu' in c or 'organizar' in c or 'rito' in c or 'TypeError' in c or 'ReferenceError' in c))]
        caso('sem erros de script', not erros, erros[:6])
        # /turn: o Chat pede as credenciais de ligação ao Worker (comportamento já existente; o teste bloqueia o endereço)
        # v424: o numerozinho do FB SAC pergunta /api/wa/pendentes (bloqueado no teste pelo mapa de endereços, como o /turn)
        caso('nenhum pedido à produção (fora o /turn do Chat e o número do FB SAC, já existentes e bloqueados)', not [u for u in F.pedidos_producao if not u.endswith('/turn') and not u.endswith(('/api/wa/pendentes', '/api/wa/esperando'))], F.pedidos_producao[:5])
        b.close()
    site.shutdown()
    ok = sum(1 for r in R if r[1])
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

if __name__ == '__main__':
    main()
