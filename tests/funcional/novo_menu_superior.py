# -*- coding: utf-8 -*-
"""Menu superior do /novo/ (31/12/2026): toda aba com sub-abas mostra TODAS elas à frente do título. Dados fictícios (emulador)."""
import faulthandler, importlib.util, json, os, sys
if os.environ.get('ONDE'): faulthandler.dump_traceback_later(int(os.environ['ONDE']), repeat=True)   # mostra onde o teste está parado
T = os.path.dirname(os.path.abspath(__file__))
def carregar(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = carregar('func', 'funcional.py'); NF = carregar('nf', 'novo_fotos.py')
from playwright.sync_api import sync_playwright
FOTOS = os.environ.get('FOTOS', ''); SO = [x for x in os.environ.get('SO', '').split(',') if x]
LER = """()=>{const v=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const t=s=>[...document.querySelectorAll(s)].filter(v).map(b=>(b.textContent||b.getAttribute('aria-label')||'').trim()+(b.classList.contains('active')?'*':''));
 return {tit:(document.getElementById('gl-cab-tit')||{}).textContent,l1:t('#gl-cab-ext [role=tab]'),l2:t('#gl-cab-ext2 [role=tab]')}}"""
DENTRO = """()=>{const v=e=>{if(!e.getClientRects().length)return false;for(let n=e;n&&n.nodeType===1;n=n.parentElement){if(n.classList.contains('gl-na-casca'))return false}return getComputedStyle(e).visibility!=='hidden'};
 const r=[];document.querySelectorAll('nav,[role=tablist],[class*=tab],[class*=subnav],[class*=segmented],[class*=abas]').forEach(c=>{const b=[...c.children].filter(x=>(x.tagName==='BUTTON'||x.tagName==='A'||/tab/.test(x.className))&&v(x));if(b.length>=2)r.push((c.id||c.className)+': '+b.map(x=>x.textContent.trim().slice(0,26)).join(' | '))});return [...new Set(r)].slice(0,6)}"""
def abrir_portal(p):
    U = NF.preparar()
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
    ctx.add_init_script("try{localStorage.setItem('fb-portal-theme','light')}catch(e){}")
    pg = F.entrar(ctx, 'admin@exemplo.test'); pronto = "document.getElementById('app-screen').style.display === 'flex'"
    F.esperar(pg, pronto, 30000); pg.set_viewport_size({'width': 1536, 'height': 864})
    pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, pronto, 30000); pg.wait_for_timeout(3000)
    for f in (lambda: F.dar_ciencia(pg), lambda: F.fechar_lembrete_diretoria(pg, 3000)):
        try: f()
        except Exception: pass
    return U, b, ctx, pg
def foto(pg, n):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
def quadro(pg, pasta):
    for f in pg.frames:
        if '/tools/%s/' % pasta in f.url: return f
def auditar(pg):
    itens = pg.evaluate("[...document.querySelectorAll('#vg-menu .tab-btn:not(.vg-oculto):not(.vg-fav-item)')].map((b,i)=>{b.dataset.aud=i;const id=b.dataset.vgTab||b.dataset.tabId;const t=window.__fbPortal.abas().find(x=>x.id===id);return {i,rot:b.textContent.trim().slice(0,34),url:t?t.url:id,d:b.dataset.vgDest||''}})")
    ant = ''
    for x in itens:
        pasta = x['url'].split('tools/')[-1].split('/')[0]
        if SO and pasta not in SO: continue
        if pasta != ant:
            pg.goto('about:blank'); pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.querySelectorAll('#vg-menu .tab-btn').length > 5", 30000); pg.wait_for_timeout(1500); ant = pasta
            pg.evaluate("[...document.querySelectorAll('#vg-menu .tab-btn:not(.vg-oculto):not(.vg-fav-item)')].forEach((b,i)=>{b.dataset.aud=i})")
        pg.evaluate("i=>{const b=document.querySelector('[data-aud=\"'+i+'\"]');if(b)b.click()}", x['i']); pg.wait_for_timeout(3500)
        r = pg.evaluate(LER); fr = quadro(pg, pasta); dn = []
        try: dn = fr.evaluate(DENTRO) if fr else []
        except Exception as e: dn = [str(e)[:80]]
        print('##', x['rot'], '|', pasta, x['d'], '| titulo:', r['tit'], '\n   topo :', r['l1'], r['l2'] or '', '\n   dentro:', dn, flush=True)
        foto(pg, 'aud_%s_%s' % (pasta, x['d'].replace('.', '-')))
R = []
def caso(n, ok, det=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ('' if ok else ' — ' + str(det)[:500]), flush=True)
def recarregar(pg):
    pg.goto('about:blank'); pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.querySelectorAll('#vg-menu .tab-btn').length > 5", 30000); pg.wait_for_timeout(1200)
    try: F.fechar_lembrete_diretoria(pg, 2500)
    except Exception: pass
def ir(pg, pasta, d=''):
    F.esperar(pg, "!!window.__fbPortal&&document.querySelectorAll('#vg-menu .tab-btn').length>5", 30000)
    pg.evaluate("([f,d])=>{const P=window.__fbPortal,t=P.abas().find(x=>(x.url||'').indexOf('tools/'+f+'/')>=0);P.selectTab(t.id,d?{destino:d}:{})}", [pasta, d])
def ate(pg, cond, ms=20000):
    try: pg.wait_for_function('()=>{const L=(' + LER + ')();return ' + cond + '}', timeout=ms); return True
    except Exception: return False
def clicar(pg, nome, linha=''):
    pg.evaluate("([n,l])=>{const b=[...document.querySelectorAll('#gl-cab-ext'+l+' [role=tab]')].find(x=>x.textContent.trim()===n);b.click()}", [nome, linha])
def lateral(pg, pasta, d=''):   # clica no item da lateral, como a pessoa faz (espera a ferramenta liberar o item)
    if d: js = "[...document.querySelectorAll('#vg-menu .vg-promo[data-vg-pasta=\"%s\"][data-vg-dest=\"%s\"]')].find(b=>b.style.display!=='none')" % (pasta, d)
    else: js = "(()=>{const t=window.__fbPortal.abas().find(x=>(x.url||'').indexOf('tools/%s/')>=0);return document.querySelector('#vg-menu .tab-btn[data-tab-id=\"'+t.id+'\"]:not(.vg-oculto)')})()" % pasta
    F.esperar(pg, '!!' + js, 60000); pg.evaluate('()=>{const b=' + js + ';b.click()}')
def limpo(l): return [x.rstrip('*') for x in l]
def testar(pg):
    # FBJUR
    ir(pg, 'agenda-teste'); ok = ate(pg, "L.l1.includes('Tarefas*')"); r = pg.evaluate(LER)
    caso('FBJUR abre nas Tarefas, com o título F&B-Jur', ok and r['tit'] == 'F&B-Jur' and 'Agenda' not in limpo(r['l1']), r); foto(pg, '1_fbjur')
    clicar(pg, 'Publicações'); ok = ate(pg, "L.l1.includes('Publicações*')"); r = pg.evaluate(LER)
    caso('FBJUR em Publicações mantém o título', ok and r['tit'] == 'F&B-Jur', r)
    ir(pg, 'chat'); pg.wait_for_timeout(1500); ir(pg, 'agenda-teste')
    caso('voltar ao FBJUR abre de novo nas Tarefas', ate(pg, "L.l1.includes('Tarefas*')"), pg.evaluate(LER))
    pg.evaluate("()=>document.querySelector('#vg-menu .vg-promo[data-vg-pasta=\"agenda-teste\"][data-vg-dest=\"processos\"]').click()")
    caso('item próprio da lateral (Todos os processos) continua indo para o lugar dele', ate(pg, "L.l1.includes('Processos e casos*')"), pg.evaluate(LER))
    # Condomínios: só o que está no grupo da lateral (Relatórios mora em outro lugar)
    recarregar(pg); lateral(pg, 'condominios', 'consultar'); SEC = ['Condomínios', 'Notificações', 'Sessões', 'Procedimentos']
    ok = ate(pg, "L.l1.length===4&&L.l1[0].endsWith('*')&&L.l2.length===0"); r = pg.evaluate(LER)
    caso('Condomínios mostra as páginas do grupo no topo, sem linha de baixo (a calculadora foi para Calculadoras)', ok and limpo(r['l1']) == SEC, r); foto(pg, '2_condominios')
    TIT = {'Condomínios': 'Condomínios Atendidos', 'Sessões': 'Sessões de Julgamento', 'Procedimentos': 'Procedimentos do Setor'}
    for nome, l2 in (('Notificações', 4), ('Sessões', -1), ('Procedimentos', 6), ('Condomínios', 0)):
        clicar(pg, nome); ok = ate(pg, "L.l1.length===4&&L.tit===%r&&L.l1.includes(%r)&&(%d<0||L.l2.length===%d)" % (TIT.get(nome, nome), nome + '*', l2, l2)); r = pg.evaluate(LER)
        caso('Condomínios › ' + nome, ok, r); foto(pg, '2_cond_' + nome[:6])
    clicar(pg, 'Notificações'); ate(pg, "L.l2.length===4"); clicar(pg, 'Notificações prontas', '2')
    caso('aba da linha de baixo abre (Notificações prontas)', ate(pg, "L.l2.includes('Notificações prontas*')"), pg.evaluate(LER))
    lateral(pg, 'condominios', 'relatorios'); ok = ate(pg, "L.tit==='Relatórios Condominiais'&&!L.l1.length&&!L.l2.length"); caso('Relatórios Condominiais sem o menu de Condomínios', ok, pg.evaluate(LER)); foto(pg, '2_rel_condominiais')
    # Relatórios da agenda: só o relatório; pela barra do FBJUR, a barra continua
    lateral(pg, 'agenda-teste', 'relatorios'); ok = ate(pg, "L.tit==='Relatórios da agenda'&&!L.l1.length"); pg.wait_for_timeout(1500); r = pg.evaluate(LER)
    caso('Relatórios da agenda sem o menu do FBJUR', ok and not r['l1'], r); foto(pg, '3_rel_agenda')
    lateral(pg, 'agenda-teste', 'publicacoes'); ok = ate(pg, "L.l1.includes('Publicações*')&&L.tit==='F&B-Jur'"); clicar(pg, 'Relatórios')
    caso('dentro do FBJUR, a aba Relatórios mantém o menu', ok and ate(pg, "L.l1.includes('Relatórios*')&&L.l1.length===5&&L.tit==='F&B-Jur'"), pg.evaluate(LER))
    lateral(pg, 'agenda-teste', 'relatorios'); caso('de volta pela lateral: só o relatório', ate(pg, "L.tit==='Relatórios da agenda'&&!L.l1.length"), pg.evaluate(LER))
    # Escritório: cada área mostra só as suas páginas
    recarregar(pg)
    for f, d, l1, l2 in (('gestao', 'compras', ['Compras*', 'Patrimônio'], 2), ('gestao', 'colaboradores', ['Equipe e Organograma', 'Colaboradores*', 'Rescisões', 'Aniversariantes'], 0), ('gestao', 'rescisao', ['Equipe e Organograma', 'Colaboradores', 'Rescisões*', 'Aniversariantes'], 0), ('gestao', 'senhas', ['Senhas diversas*', 'Senhas restritas'], 0), ('monitor-pcs', '', [], 0)):
        ate(pg, "!!document.querySelector('#vg-menu .vg-promo[data-vg-pasta=gestao]')"); lateral(pg, f, d)
        caso('Escritório › %s %s' % (f, d), ate(pg, "JSON.stringify(L.l1)===%r&&L.l2.length===%d" % (json.dumps(l1, ensure_ascii=False, separators=(',', ':')), l2)), pg.evaluate(LER)); foto(pg, '3_esc_' + (d or f))
def testar2(pg):
    # Treinamentos, Sistemas, Documentos, Financeiro, Academia
    recarregar(pg); lateral(pg, 'redacao'); ok = ate(pg, "L.l1.length===2&&L.l1[0].endsWith('*')"); r = pg.evaluate(LER); foto(pg, '4_pecas')
    clicar(pg, limpo(r['l1'])[1]); caso('Peças e petições: as duas páginas no topo e as abas do Formatador embaixo', ok and ate(pg, "L.l1.length===2&&L.l1[1].endsWith('*')&&L.l2.length>=4"), pg.evaluate(LER)); foto(pg, '4_pecas2')
    clicar(pg, 'Formatar parecer', '2'); caso('aba do Formatador troca pela linha de baixo', ate(pg, "L.l2.includes('Formatar parecer*')"), pg.evaluate(LER))
    lateral(pg, 'treinamentos'); ok = ate(pg, "L.l1.length>=4&&L.l2.length===4"); clicar(pg, 'Vídeos', '2'); caso('Treinamentos: páginas de Aprender em cima e as 4 abas embaixo', ok and ate(pg, "L.l2.includes('Vídeos*')"), pg.evaluate(LER)); foto(pg, '4_trein')
    recarregar(pg); lateral(pg, 'documentos'); ok = ate(pg, "L.l1.length>=7&&!L.l1.some(x=>/Cobran/.test(x))"); clicar(pg, 'Recibo'); caso('Documentos: só os modelos (Cobranças mora no Financeiro)', ok and ate(pg, "L.l1.includes('Recibo*')"), pg.evaluate(LER)); foto(pg, '5_docs')
    recarregar(pg); lateral(pg, 'sistemas'); ok = ate(pg, "L.l1.includes('Sistemas*')&&L.l2.length===9"); clicar(pg, 'Contatos Úteis', '2'); caso('Sistemas: páginas de Aprender em cima e as 9 dele embaixo', ok and ate(pg, "L.l2.includes('Contatos Úteis*')"), pg.evaluate(LER)); foto(pg, '6_sistemas')
def testar3(pg):
    # o emulador aceita 6 ligações por endereço e o portal ocupa todas com as ferramentas já abertas: fecha as outras antes
    FIN = "[...document.querySelectorAll('iframe')].find(f=>f.src.includes('tools/financeiro/')).contentWindow"
    dentro = lambda js: "(()=>{try{const w=" + FIN + ",d=w.document;return " + js + "}catch(e){return null}})()"
    recarregar(pg); print('   recarregou', flush=True); pg.wait_for_timeout(1500)
    pg.evaluate("()=>{document.querySelectorAll('iframe').forEach(f=>f.remove());return firebase.firestore().disableNetwork()}")   # o menu já está montado
    lateral(pg, 'financeiro'); print('   abriu', flush=True)
    F.esperar(pg, dentro("!!d.querySelector('#empresa,#ptabs button')"), 25000)
    print('   quadro:', pg.evaluate(dentro("d.body.textContent.slice(0,160)")), flush=True)
    pg.evaluate(dentro("d.getElementById('empresa')&&(d.getElementById('empresa').value='Empresa Fictícia',d.getElementById('f').requestSubmit(),1)"))
    ok = ate(pg, "L.l1.length===4&&L.l1[0].endsWith('*')&&L.l2.length>=3", 25000); r = pg.evaluate(LER); foto(pg, '8_financeiro'); caso('Financeiro (de verdade): páginas do grupo em cima e as áreas dele embaixo', ok, r)
    if ok:
        print('   áreas:', r['l2']); clicar(pg, limpo(r['l2'])[1], '2'); caso('Financeiro troca de área', ate(pg, "L.l2[1].endsWith('*')"), pg.evaluate(LER))
        caso('as telas da área continuam na página do Financeiro', pg.evaluate(dentro("(()=>{const n=d.getElementById('pchips');return !!n&&!n.classList.contains('gl-na-casca')&&n.getClientRects().length>0&&n.children.length>0})()"))); foto(pg, '8_financeiro2')
        lateral(pg, 'documentos', 'cobrancas'); caso('Relatório de Cobranças: menu do Financeiro, sem os modelos de documento', ate(pg, "L.tit==='Relatório de Cobranças'&&L.l1.length===4&&L.l1[1].endsWith('*')&&!L.l2.length"), pg.evaluate(LER)); foto(pg, '8_cobrancas')
def testar4(pg):
    # organização salva antes da página Rescisões existir: entra logo depois de Colaboradores, onde quer que ele esteja; apagada, não volta
    item = lambda d: {'f': 'gestao', 'd': d, 'rot': d.title()}
    base = {'versao': 3, 'fixos': 2, 'menu': [{'id': 'g1', 'rot': 'Casa', 'itens': [{'f': 'chat'}, {'area': 'gente', 'rot': 'Gente', 'ic': 'users', 'itens': [item('colaboradores'), item('compras')]}]}]}
    VER = "()=>[...document.querySelectorAll('#vg-menu .vg-promo[data-vg-pasta=gestao]')].filter(b=>b.style.display!=='none').map(b=>b.dataset.vgDest)"
    for nome, cfg, esp in (('organização antiga ganha Rescisões depois de Colaboradores', base, ['colaboradores', 'rescisao', 'compras']),
                           ('Rescisões apagada pelo administrador não volta', dict(base, inativos=[item('rescisao')]), ['colaboradores', 'compras'])):
        F.gravar('configPortal/menuNovo', cfg); recarregar(pg); pg.wait_for_timeout(2500); recarregar(pg)
        F.esperar(pg, "JSON.stringify((" + VER + ")())===" + json.dumps(json.dumps(esp, separators=(',', ':'))), 40000)
        r = pg.evaluate(VER); caso(nome, r == esp, r); foto(pg, '10_' + str(len(esp)))
def celular(pg):
    pg.set_viewport_size({'width': 390, 'height': 844}); recarregar(pg); ir(pg, 'condominios', 'notificacao')
    ok = ate(pg, "document.getElementById('mfb-t').textContent === 'Notificações' && [...document.querySelectorAll('#content iframe')].some(f => f.contentDocument && f.contentDocument.querySelectorAll('#mfb-pil button').length >= 3)"); foto(pg, '9_celular'); sobra = pg.evaluate("document.documentElement.scrollWidth-innerWidth")
    caso('celular: seções em pílulas e sem rolagem para o lado', ok and sobra <= 0, [sobra, pg.evaluate(LER)])
if __name__ == '__main__':
    site = F.subir_site()
    with sync_playwright() as p:
        U, b, ctx, pg = abrir_portal(p)
        adm = pg.evaluate("firebase.auth().currentUser.uid"); F.gravar('users/' + adm, dict(F.ler('users/' + adm) or {}, acesso='ativo')); F.gravar('financeiroAcesso/' + adm, {'nome': 'Admin Fictício', 'email': 'admin@exemplo.test', 'perfil': 'socio', 'ativo': True, 'empresas': ['*']})
        erros = []; pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
        if os.environ.get('AUDITAR'): auditar(pg)
        else:
            if os.environ.get('PARTE', '1') == '1': testar(pg)
            if os.environ.get('PARTE', '2') == '2': testar2(pg); celular(pg)
            if os.environ.get('PARTE', '3') == '3': pg.set_viewport_size({'width': 1536, 'height': 864}); testar3(pg)
            if os.environ.get('PARTE', '4') == '4': testar4(pg)
            caso('sem erro de script', not erros, erros[:3]); print('%d/%d' % (sum(R), len(R)))
        b.close()
