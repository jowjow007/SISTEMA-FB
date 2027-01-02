# -*- coding: utf-8 -*-
"""
App no celular (/novo/, 02/01/2027): Início com a Órbita, barra de baixo, menu, Criar, avisos, relevo nas ferramentas e
computador sem mudança. Dados fictícios no emulador.
Uso (de dentro de tests/): FS_PORTA=8091 AUTH_PORTA=9091 SITE_PORTA=8766 <firebase> --config firebase-outra-porta.json
  emulators:exec --only auth,firestore,storage --project demo-portal-func "py -3 funcional/novo_celular.py"
FOTOS=pasta (opcional); PARTES=inicio,ferramentas,computador
"""
import datetime, importlib.util, os, re, sys
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('nf', os.path.join(AQUI, 'novo_fotos.py')); NF = importlib.util.module_from_spec(spec); spec.loader.exec_module(NF); F = NF.F
FOTOS = os.environ.get('FOTOS') or ''; PARTES = (os.environ.get('PARTES') or 'inicio,ferramentas,computador').split(',')
if FOTOS: os.makedirs(FOTOS, exist_ok=True)
ok = [0, 0]


def t(nome, cond, det=''):
    ok[0 if cond else 1] += 1; print(('OK   ' if cond else 'FALHA ') + nome + ('' if cond else '  >> ' + str(det)[:300]), flush=True)


def foto(pg, nome):
    if FOTOS: pg.screenshot(path=os.path.join(FOTOS, nome + '.png'))


def dados(U):
    for f in ('codigos',):
        if os.path.isfile(os.path.join(F.RAIZ, 'novo', 'tools', f, 'index.html')):
            F.gravar('tabs/x-' + f, {'label': {'agenda': 'Agenda', 'codigos': 'Códigos de acesso'}[f], 'url': f'tools/{f}/index.html', 'order': 60})
    for k in ('admin', 'membro'):
        d = F.ler('users/' + U[k]); d['tabs'] = list(dict.fromkeys(d['tabs'] + ['x-codigos'])); F.gravar('users/' + U[k], d)
    h = datetime.date.today(); br = lambda n: (h + datetime.timedelta(days=n)).strftime('%d/%m/%Y'); iso = h.isoformat()
    L = []
    def reg(tit, dias, etq, resp='Membro Fictício', hora=''): L.append({'Tipo': 'Prazo', 'Título': tit, 'Responsáveis': resp, 'Data': br(dias), 'Hora': hora, 'Etiquetas': etq})
    reg('Protocolar contestação fictícia com um título bem comprido para testar', 0, 'PRAZO FATAL', hora='23:59'); reg('Recurso fictício vencido', -3, 'PRAZO FATAL'); reg('Réplica fictícia', 5, 'PRAZO FATAL, CÍVEL')
    reg('Fatal de daqui a vinte dias', 20, 'PRAZO FATAL'); reg('Fatal de outra pessoa', 1, 'PRAZO FATAL', 'Colega Fictício')
    reg('Interno 1', 1, 'PRAZO INTERNO'); reg('Interno 2', 2, 'PRAZO INTERNO'); reg('Reunião com a síndica fictícia', 1, '', hora='09:30')
    F.gravar('astreaDiario/' + iso, {'data': iso, 'total': len(L), 'colunas': ['Tipo', 'Título', 'Responsáveis', 'Data', 'Hora', 'Etiquetas'], 'registros': L})
    for i, (n, tx) in enumerate((('Colega Fictício', 'Pode revisar a minuta fictícia?'), ('Grupo fictício', 'A ata chegou'))):
        F.gravar(f'conversas/celConv{i}', {'participantes': [U['admin'], U['colega']], 'criadoPor': U['colega'], 'tipo': 'direta' if not i else 'grupo', 'nomeGrupo': n, 'ultimaMensagemPreview': tx, 'ultimaMensagemAutor': U['colega'], 'naoLidoPor': {U['admin']: 2 - i},
            'atualizadoEm': {'__ts__': iso + 'T09:00:00Z'}, 'ultimaMensagemEm': {'__ts__': iso + 'T09:00:00Z'}})
        for j in range(3): F.gravar(f'conversas/celConv{i}/mensagens/m{j}', {'autorUid': U['colega'] if j % 2 == 0 else U['admin'], 'tipo': 'texto', 'texto': f'Mensagem fictícia número {j + 1}', 'criadoEm': {'__ts__': iso + 'T09:0%d:00Z' % j}})
    for i, c in enumerate((True, True, False)):
        F.gravar(f'agTeste_atividades/cel{i}', {'id': f'cel{i}', 'tipo': 'tarefa', 'titulo': f'Atividade fictícia {i}', 'data': iso, 'hora': '', 'casoId': '', 'descricao': '', 'etiquetas': [], 'concluida': c, 'concluidaEm': iso if c else None,
            'coluna': 'A Fazer', 'prioridade': 'Baixa', 'paiId': None, 'checklist': [], 'comentarios': [], 'historico': [], 'responsavel': U['membro'], 'criadoPor': U['membro'], 'criadoEm': iso})
    for i in range(3): F.gravar(f'emailsConferencia/e{i}', {'status': 'pendente', 'assunto': f'Assunto fictício {i}', 'deNome': 'Cliente', 'responsavelEmail': 'membro@exemplo.test', 'recebidoEm': {'__ts__': iso + 'T08:00:00Z'}})


SEM_LADO = "(() => { const d = document.documentElement; return d.scrollWidth <= d.clientWidth + 1 || d.scrollWidth + '>' + d.clientWidth })()"


LARGURA = int(os.environ.get('LARGURA', '390'))


def abrir(b, email, tema, cel=True):
    ctx = b.new_context(viewport={'width': LARGURA, 'height': 844} if cel else {'width': 1440, 'height': 900}, is_mobile=cel, has_touch=cel, device_scale_factor=1)
    ctx.add_init_script("try{localStorage.setItem('fb-portal-theme', %r)}catch(e){}" % tema)
    pg = ctx.new_page(); erros = []; pg.on('dialog', F.aceitar); pg.on('pageerror', lambda e: 'eval at predicate' in str(getattr(e, 'stack', '')) or erros.append(str(e)[:200] + ' @ ' + str(getattr(e, 'stack', ''))[:400]))
    pg.goto(F.BASE + '/novo/index.html')
    F.esperar(pg, "getComputedStyle(document.getElementById('login-screen')).display !== 'none'", 20000); pg.wait_for_timeout(1200)
    if cel and email.startswith('membro'):
        t('login com a logo prateada (%s)' % tema, pg.evaluate("/logo-dark/.test(document.querySelector('#login-screen .brand-logo').src)")); foto(pg, 'login-' + tema)
    pg.fill('#login-email', email); pg.fill('#login-password', F.SENHA); pg.click('#login-submit')
    t('%s entrou (%s)' % (email.split('@')[0], tema), F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000))
    pg.wait_for_timeout(3500)
    for f in (F.dar_ciencia, lambda p: F.fechar_lembrete_diretoria(p, 1500)):
        try: f(pg)
        except Exception: pass
    return ctx, pg, erros


def inicio(b):
    for tema in ('light', 'dark'):
        ctx, pg, erros = abrir(b, 'membro@exemplo.test', tema)
        F.esperar(pg, "document.querySelector('.mfb-m strong') && /de/.test(document.querySelector('.mfb-m strong').textContent)", 12000); pg.wait_for_timeout(600)
        foto(pg, 'inicio-' + tema)
        t('Órbita: 3 fatais meus (7 dias + vencido)', pg.evaluate("document.querySelector('.mfb-orb').innerText.replace(/\\s+/g,' ').trim()") == 'Faltam 3 prazos fatais', pg.evaluate("document.querySelector('.mfb-orb') && document.querySelector('.mfb-orb').innerText"))
        t('uma bolinha por prazo', pg.evaluate("document.querySelectorAll('.mfb-orb .bola').length") == 3)
        x = pg.evaluate("document.querySelector('.mfb-ini').innerText.replace(/\\s+/g,' ')")
        t('2 de 3 feitas hoje', '2 de 3 feitas hoje' in x, x); t('2 prazos internos', re.search(r'2 Prazos internos', x), x); t('3 e-mails sem resposta', re.search(r'E-mails sem resposta 3 Responder', x), x)
        t('faixa e triângulos do Astrea', 'Até terminar a migração' in x and pg.evaluate("document.querySelectorAll('.mfb-tri').length") >= 5); t('Authenticator', 'Authenticator' in x)
        t('sem rolagem lateral no Início', pg.evaluate(SEM_LADO) is True, pg.evaluate(SEM_LADO))
        t('nenhum botão menor que 40 px', pg.evaluate("[...document.querySelectorAll('.mfb-ini button,#mfb-nav button,#mfb-topo button')].filter(b=>b.offsetParent!==null||b.getClientRects().length).every(b=>b.getBoundingClientRect().height>=40)"))
        t('ícones todos existem', pg.evaluate("[...document.querySelectorAll('.mfb-ini [data-icone],#mfb-nav [data-icone],#mfb-topo [data-icone]')].filter(s=>!FB_ICONES[s.dataset.icone]).map(s=>s.dataset.icone)") == [])
        pg.evaluate("document.getElementById('mobile-home').scrollTop=9999"); pg.wait_for_timeout(300); foto(pg, 'inicio-fim-' + tema)
        t('fim do Início não fica atrás da barra', pg.evaluate("document.querySelector('.mfb-ini').lastElementChild.getBoundingClientRect().bottom <= document.getElementById('mfb-nav').getBoundingClientRect().top + 1"))
        pg.tap('#mfb-b-novo'); pg.wait_for_timeout(450); foto(pg, 'criar-' + tema)
        t('Criar abre com itens e sobe de baixo', pg.evaluate("(() => { const m = document.getElementById('pt-menu-novo'), r = m.getBoundingClientRect(); return m.classList.contains('on') && m.querySelectorAll('button').length >= 4 && Math.abs(r.bottom - innerHeight) < 2 && r.width === innerWidth })()"))
        pg.touchscreen.tap(195, 40); pg.wait_for_timeout(300); t('tocar fora fecha o Criar', pg.evaluate("!document.getElementById('pt-menu-novo').classList.contains('on')"))
        pg.tap('#mfb-sino'); pg.wait_for_timeout(450); foto(pg, 'avisos-' + tema); t('Avisos abre', pg.evaluate("document.querySelectorAll('#mfb-avisos.on button').length") >= 1)
        pg.touchscreen.tap(195, 40); pg.wait_for_timeout(300); t('tocar fora fecha os Avisos', pg.evaluate("!document.getElementById('mfb-avisos').classList.contains('on')"))
        pg.tap('#mfb-b-menu'); pg.wait_for_timeout(450); foto(pg, 'menu-' + tema)
        t('Menu em tela cheia, sem rolagem lateral', pg.evaluate("(() => { const r = document.getElementById('tabstrip').getBoundingClientRect(); return r.left === 0 && r.top === 0 && r.width === innerWidth })()") and pg.evaluate(SEM_LADO) is True)
        t('Menu marcado na barra', pg.evaluate("document.getElementById('mfb-b-menu').classList.contains('on')"))
        pg.evaluate("document.querySelector('#mobile-mais .mm-tit').click(); document.getElementById('tabstrip').scrollTop = 99999"); pg.wait_for_timeout(300); foto(pg, 'menu-fim-' + tema)
        t('Atualizar o portal no menu', 'Atualizar o portal' in pg.inner_text('#mobile-mais'))
        pg.tap('#mfb-b-menu'); pg.wait_for_timeout(300); t('Menu de novo fecha', pg.evaluate("!document.getElementById('tabstrip').classList.contains('mobile-open')"))
        pg.evaluate("document.getElementById('mobile-home').scrollTop=0"); pg.tap('.mfb-m.p'); pg.wait_for_timeout(1500); t('Authenticator abre os Códigos', 'odigo' in pg.evaluate("location.hash").lower() or 'códigos' in pg.inner_text('#mfb-t').lower(), pg.evaluate("location.hash"))
        pg.tap('#mfb-voltar'); pg.wait_for_timeout(300); t('seta volta ao Início', pg.evaluate("document.getElementById('mobile-home').classList.contains('active') && document.getElementById('mfb-b-inicio').classList.contains('on')"))
        pg.tap('.mfb-dia header button'); pg.wait_for_timeout(2500); foto(pg, 'agenda-' + tema)
        t('Ver agenda abre o calendário, com a barra livre', pg.evaluate("(() => { const a = document.getElementById('pt-agenda'), f = a && a.querySelector('iframe'); return !!f && a.classList.contains('on') && document.getElementById('mfb-t').textContent === 'Agenda' && f.contentDocument.documentElement.classList.contains('fb-cel') && f.getBoundingClientRect().bottom <= document.getElementById('mfb-nav').getBoundingClientRect().top + 1 })()"))
        pg.tap('#mfb-b-inicio'); pg.wait_for_timeout(400); t('Início fecha a agenda', pg.evaluate("!document.getElementById('pt-agenda').classList.contains('on') && document.getElementById('mfb-t').textContent === 'Portal F&B'"))
        t('sem erro de script (%s)' % tema, not erros, erros); ctx.close()
    ctx, pg, erros = abrir(b, 'cliente@exemplo.test', 'light'); foto(pg, 'cliente-light')
    t('cliente: sem Chat, Criar nem Anotações', pg.evaluate("['chat','notas','novo'].every(k => document.getElementById('mfb-b-' + k).style.display === 'none')")); t('cliente: sem painel da equipe', not pg.query_selector('.mfb-ini'))
    t('cliente: sem erro', not erros, erros); ctx.close()


def ferramentas(b):
    for tema in (os.environ.get('TEMA') or 'light,dark').split(','):
        ctx, pg, erros = abrir(b, 'admin@exemplo.test', tema)
        ids = pg.evaluate("__fbPortal.abas().filter(a => __fbPortal.permitida(a.id)).map(a => [a.id, __fbMenuCfg.pasta(a.url)])"); pg_slug = {i: pg.evaluate('i => __fbPortal.slug(i)', i) for i, _ in ids}
        so = [x for x in (os.environ.get('SO') or '').split(',') if x]
        k, n = [int(x) for x in (os.environ.get('FATIA') or '0/1').split('/')]; ids = [x for x in ids if (not so or x[1] in so) and x[1] != 'cobrancas'][k::n]   # cobrancas: só existe dentro de Documentos; a aba solta volta ao Início também no computador
        for tid, pasta in ids:
            # cada ferramenta numa página nova: o servidor de teste trava com muitas abertas juntas
            pg.goto('about:blank'); pg.goto(F.BASE + '/novo/index.html#' + pg_slug.get(tid, '')); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && window.__fbPortal && __fbPortal.abas().length", 15000)
            pg.evaluate("id => __fbPortal.selectTab(id)", tid)
            if not pg.query_selector("#content iframe.active"): t("%s (%s) abriu" % (pasta, tema), False, pg.evaluate("location.hash + String(__fbPortal.ativa())")); continue
            F.esperar(pg, "(() => { const f = document.querySelector('#content iframe.active'); return f && f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.getElementById('fb-mfb-css') })()", 12000); pg.wait_for_timeout(1900)
            if not pg.evaluate("!!(document.querySelector('#content iframe.active') || {}).contentDocument"): t('%s (%s) continua aberta' % (pasta, tema), False, pg.evaluate("location.href + ' | ativa ' + String(window.__fbPortal && __fbPortal.ativa()) + ' | ' + document.getElementById('app-screen').style.display")); foto(pg, 'caiu-' + pasta); continue
            r = pg.evaluate("""(() => { const f = document.querySelector('#content iframe.active'), d = f && f.contentDocument, n = document.getElementById('mfb-nav').getBoundingClientRect(), q = f.getBoundingClientRect(), e = d.documentElement;
              return { vestida: e.classList.contains('fb-cel') && !!d.getElementById('fb-mfb-css'), lado: Math.max(e.scrollWidth, d.body ? d.body.scrollWidth : 0) - e.clientWidth, barra: !n.height || q.bottom <= n.top + 1, alto: q.height } })()""")
            t('%s (%s): relevo, sem rolagem lateral, fora da barra' % (pasta, tema), r['vestida'] and r['lado'] <= 1 and r['barra'] and r['alto'] > 480, r); foto(pg, 'f-%s-%s' % (pasta, tema))
        pg.evaluate("__fbPortal.selectTab('__admin__')"); pg.wait_for_timeout(1200); foto(pg, 'f-administracao-' + tema)
        if 'chat' in [x[1] for x in ids]:
            pg.goto('about:blank'); pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && window.__fbPortal && __fbPortal.abas().length", 15000); pg.wait_for_timeout(1500)
            pg.tap('#mfb-b-chat'); F.esperar(pg, "(() => { const f = document.querySelector('#content iframe.active'); return f && f.contentDocument && f.contentDocument.querySelector('.conv-item') })()", 15000); foto(pg, 'chat-lista-' + tema)
            if not pg.evaluate("!!document.querySelector('#content iframe.active').contentDocument.querySelector('.conv-item')"): t('Chat mostra as conversas', False, [erros, pg.evaluate("document.querySelector('#content iframe.active').contentDocument.body.innerText.slice(0,300)")]); ctx.close(); continue
            t('número de não lidas na barra', pg.inner_text('#mfb-n-chat') == '3', pg.inner_text('#mfb-n-chat'))
            pg.evaluate("document.querySelector('#content iframe.active').contentDocument.querySelector('.conv-item').click()"); pg.wait_for_timeout(1500); foto(pg, 'chat-conversa-' + tema)
            t('campo de escrever visível na conversa em tela cheia', pg.evaluate("(() => { const f = document.querySelector('#content iframe.active'), c = [...f.contentDocument.querySelectorAll('textarea')].find(x => x.offsetParent); return !!c && f.getBoundingClientRect().top + c.getBoundingClientRect().bottom <= innerHeight + 1 && getComputedStyle(document.getElementById('mfb-nav')).display === 'none' })()"))
            alt = pg.viewport_size['height']; pg.set_viewport_size({'width': LARGURA, 'height': 480}); pg.wait_for_timeout(400); t('com o teclado aberto o campo continua à vista', pg.evaluate("(() => { const f = document.querySelector('#content iframe.active'), c = [...f.contentDocument.querySelectorAll('textarea')].find(x => x.offsetParent); return !!c && f.getBoundingClientRect().top + c.getBoundingClientRect().bottom <= innerHeight + 1 })()")); foto(pg, 'chat-teclado-' + tema)
            pg.set_viewport_size({'width': LARGURA, 'height': alt}); pg.wait_for_timeout(400); pg.tap('#mfb-voltar'); pg.wait_for_timeout(700); t('voltar à lista devolve a barra', pg.evaluate("getComputedStyle(document.getElementById('mfb-nav')).display") == 'flex')
        t('sem erro na casca (%s)' % tema, not erros, erros); ctx.close()


def computador(b):
    ctx, pg, erros = abrir(b, 'membro@exemplo.test', 'light', False); pg.wait_for_timeout(1500); foto(pg, 'pc-inicio')
    t('computador: sem o app do celular', pg.evaluate("!document.documentElement.classList.contains('fb-cel') && ['mfb-nav','mfb-topo','mfb-menu-cab','mfb-veu','mfb-avisos'].every(i => getComputedStyle(document.getElementById(i)).display === 'none') && !document.querySelector('.mfb-ini') && !!document.querySelector('.pt-kpis')"))
    t('computador: cor do relevo (v470)', pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--gl-solid').trim()") in ('#e7e5e9',), pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--gl-solid')"))
    pg.evaluate("__fbPortal.selectTab('chat')"); pg.wait_for_timeout(2500)
    t('computador: ferramenta sem o relevo', pg.evaluate("(() => { const d = document.querySelector('#content iframe.active').contentDocument; return !d.documentElement.classList.contains('fb-cel') && !d.getElementById('fb-mfb-css') })()"))
    pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(700)
    t('estreitar a janela liga', pg.evaluate("document.documentElement.classList.contains('fb-cel') && !!document.querySelector('.mfb-ini')")); pg.set_viewport_size({'width': 1440, 'height': 900}); pg.wait_for_timeout(700)
    t('alargar desliga', pg.evaluate("!document.documentElement.classList.contains('fb-cel') && !document.querySelector('.mfb-ini') && !document.querySelector('#content iframe.active').contentDocument.documentElement.classList.contains('fb-cel')"))
    t('computador: sem erro', not erros, erros); ctx.close()


if __name__ == '__main__':
    # JUNTOS="nome:PARTES:FATIA:TEMA;..." roda as partes ao mesmo tempo (um site por parte), com os dados gravados uma vez só
    if os.environ.get('JUNTOS'):
        import subprocess
        U = NF.preparar(); dados(U); ps = []
        for i, x in enumerate(os.environ['JUNTOS'].split(';')):
            pa, fa, te = x.split(':'); ps.append(subprocess.Popen([sys.executable, os.path.abspath(__file__)], env=dict(os.environ, JUNTOS='', SEM_DADOS='1', PARTES=pa, FATIA=fa or '0/1', TEMA=te or 'light', SITE_PORTA=str(int(os.environ.get("SITE_PORTA", "8766")) + i))))
        sys.exit(max(p.wait() for p in ps))
    F.subir_site()
    if not os.environ.get('SEM_DADOS'): U = NF.preparar(); dados(U)
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
        for nome in PARTES: {'inicio': inicio, 'ferramentas': ferramentas, 'computador': computador}[nome](b)
        b.close()
    print('\nRESULTADO: %d ok, %d falha(s)' % tuple(ok), flush=True); sys.exit(1 if ok[1] else 0)
