# -*- coding: utf-8 -*-
"""Menu superior do /novo/ (31/12/2026): toda aba com sub-abas mostra TODAS elas à frente do título. Dados fictícios (emulador)."""
import importlib.util, json, os, sys
T = os.path.dirname(os.path.abspath(__file__))
def carregar(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = carregar('func', 'funcional.py'); NF = carregar('nf', 'novo_fotos.py')
from playwright.sync_api import sync_playwright
FOTOS = os.environ.get('FOTOS', ''); SO = [x for x in os.environ.get('SO', '').split(',') if x]
LER = """()=>{const v=e=>!!e&&e.getClientRects().length>0&&getComputedStyle(e).visibility!=='hidden';
 const t=s=>[...document.querySelectorAll(s)].filter(v).map(b=>(b.innerText||b.getAttribute('aria-label')||'').trim()+(b.classList.contains('active')?'*':''));
 return {tit:(document.getElementById('gl-cab-tit')||{}).textContent,l1:t('#gl-cab-ext [role=tab]'),l2:t('#gl-cab-ext2 [role=tab]')}}"""
DENTRO = """()=>{const v=e=>{if(!e.getClientRects().length)return false;for(let n=e;n&&n.nodeType===1;n=n.parentElement){if(n.classList.contains('gl-na-casca'))return false}return getComputedStyle(e).visibility!=='hidden'};
 const r=[];document.querySelectorAll('nav,[role=tablist],[class*=tab],[class*=subnav],[class*=segmented],[class*=abas]').forEach(c=>{const b=[...c.children].filter(x=>(x.tagName==='BUTTON'||x.tagName==='A'||/tab/.test(x.className))&&v(x));if(b.length>=2)r.push((c.id||c.className)+': '+b.map(x=>x.innerText.trim().slice(0,26)).join(' | '))});return [...new Set(r)].slice(0,6)}"""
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
    pg.evaluate("([n,l])=>{const b=[...document.querySelectorAll('#gl-cab-ext'+l+' [role=tab]')].find(x=>x.innerText.trim()===n);b.click()}", [nome, linha])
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
    # Condomínios
    recarregar(pg); ir(pg, 'condominios', 'consultar'); SEC = ['Condomínios', 'Notificações', 'Relatórios', 'Sessões', 'Procedimentos']
    ok = ate(pg, "L.l1.length===5&&L.l1[0].endsWith('*')&&L.l2.length>=2"); r = pg.evaluate(LER)
    caso('Condomínios mostra as 5 seções no topo e as abas da seção embaixo', ok and limpo(r['l1']) == SEC, r); foto(pg, '2_condominios')
    TIT = {'Condomínios': 'Condomínios Atendidos', 'Relatórios': 'Relatórios Condominiais', 'Sessões': 'Sessões de Julgamento', 'Procedimentos': 'Procedimentos do Setor'}
    for nome, l2 in (('Notificações', 4), ('Relatórios', 0), ('Sessões', -1), ('Procedimentos', 6), ('Notificações', 4), ('Condomínios', 2)):
        clicar(pg, nome); ok = ate(pg, "L.l1.length===5&&L.l1.includes(%r)&&(%d<0||L.l2.length===%d)" % (nome + '*', l2, l2)); r = pg.evaluate(LER)
        caso('Condomínios › ' + nome, ok and r['tit'] == TIT.get(nome, nome), r); foto(pg, '2_cond_' + nome[:6])
    clicar(pg, 'Notificações'); ate(pg, "L.l2.length===4"); clicar(pg, 'Notificações prontas', '2')
    caso('aba da linha de baixo abre (Notificações prontas)', ate(pg, "L.l2.includes('Notificações prontas*')"), pg.evaluate(LER))
    # Gestão
    recarregar(pg); ir(pg, 'gestao', 'compras'); ok = ate(pg, "L.l1.length>=4&&L.l1.includes('Compras*')&&L.l2.length===2"); r = pg.evaluate(LER); foto(pg, '3_gestao')
    caso('Gestão mostra todos os módulos', ok and limpo(r['l1']) == ['Colaboradores', 'Holerites', 'Compras', 'Patrimônio', 'Senhas'], r)
    for nome, l2 in (('Patrimônio', 0), ('Senhas', 2), ('Colaboradores', 0), ('Holerites', 0), ('Compras', 2)):
        clicar(pg, nome); ok = ate(pg, "L.l1.includes(%r)&&L.l2.length===%d" % (nome + '*', l2)); r = pg.evaluate(LER); caso('Gestão › ' + nome, ok and r['tit'] == nome, r); foto(pg, '3_gestao_' + nome[:5])
def testar2(pg):
    # Treinamentos, Sistemas, Documentos, Financeiro, Academia
    recarregar(pg); ir(pg, 'treinamentos'); ok = ate(pg, "L.l1.length===4"); r = pg.evaluate(LER); caso('Treinamentos já mostra as 4 na tela de cartões', ok, r); foto(pg, '4_trein')
    clicar(pg, 'Vídeos'); ok = ate(pg, "L.l1.includes('Vídeos*')"); clicar(pg, 'Documentos'); caso('Treinamentos troca de aba pelo topo', ok and ate(pg, "L.l1.includes('Documentos*')"), pg.evaluate(LER)); foto(pg, '4_trein2')
    recarregar(pg); ir(pg, 'documentos'); ok = ate(pg, "L.l1.length>=8"); clicar(pg, 'Relatório de Cobranças'); ok2 = ate(pg, "L.l1.includes('Relatório de Cobranças*')&&L.l1.length>=8"); foto(pg, '5_docs')
    clicar(pg, 'Recibo'); caso('Documentos vai e volta do Relatório de Cobranças', ok and ok2 and ate(pg, "L.l1.includes('Recibo*')"), pg.evaluate(LER))
    recarregar(pg); ir(pg, 'sistemas'); ok = ate(pg, "L.l1.length===9"); clicar(pg, 'Contatos Úteis'); caso('Sistemas com as 9 no topo', ok and ate(pg, "L.l1.includes('Contatos Úteis*')"), pg.evaluate(LER)); foto(pg, '6_sistemas')
    recarregar(pg); ir(pg, 'academia-teste'); pg.wait_for_timeout(3000); fr = quadro(pg, 'academia-teste')
    fr.evaluate("()=>{const c=[...document.querySelectorAll('button,[data-uid],[data-id],.card')].find(x=>x.getClientRects().length&&/Administrador/i.test(x.innerText));if(c)c.click()}")
    caso('Academia com as seções no topo', ate(pg, "L.l1.length>=8", 8000), pg.evaluate(LER)); foto(pg, '7_academia')
    # o Financeiro não abre com a conta de teste: a barra dele (mesmas marcas de js/main.js) é posta na página só para conferir o topo
    recarregar(pg); ir(pg, 'financeiro'); pg.wait_for_timeout(5000)
    quadro(pg, 'financeiro').evaluate("""()=>{const n=document.createElement('div');n.innerHTML='<nav class="ptabs" id="ptabs">'+['Visão geral','Gestão do negócio','Movimentações e caixa'].map((x,i)=>'<button type="button" class="'+(i?'':'active')+'"><span>'+x+'</span></button>').join('')+'</nav><nav class="pchips" id="pchips"><a href="#/a" class="active">Um</a><a href="#/b">Dois</a></nav>';document.body.prepend(n);
      n.querySelectorAll('button').forEach(b=>b.onclick=()=>{n.querySelectorAll('button').forEach(x=>x.className=x===b?'active':'')})}""")
    ok = ate(pg, "L.l1.length===3&&L.l2.length===2", 25000); r = pg.evaluate(LER); foto(pg, '8_financeiro'); caso('Financeiro: áreas no topo', ok, r)
    if ok and len(r['l1']) > 2:
        clicar(pg, limpo(r['l1'])[2]); caso('Financeiro troca de área', ate(pg, "L.l1[2].endsWith('*')"), pg.evaluate(LER)); foto(pg, '8_financeiro2')
def celular(pg):
    pg.set_viewport_size({'width': 390, 'height': 844}); recarregar(pg); ir(pg, 'condominios', 'notificacao')
    ok = ate(pg, "L.l1.length===5&&L.l2.length===4"); foto(pg, '9_celular'); sobra = pg.evaluate("document.documentElement.scrollWidth-innerWidth")
    caso('celular: barras completas e sem rolagem para o lado', ok and sobra <= 0, [sobra, pg.evaluate(LER)])
if __name__ == '__main__':
    site = F.subir_site()
    with sync_playwright() as p:
        U, b, ctx, pg = abrir_portal(p)
        erros = []; pg.on('pageerror', lambda e: erros.append(str(e)[:200]))
        if os.environ.get('AUDITAR'): auditar(pg)
        else:
            if os.environ.get('PARTE', '1') == '1': testar(pg)
            if os.environ.get('PARTE', '2') == '2': testar2(pg); celular(pg)
            caso('sem erro de script', not erros, erros[:3]); print('%d/%d' % (sum(R), len(R)))
        b.close()
