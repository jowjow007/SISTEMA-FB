# -*- coding: utf-8 -*-
"""Troca de 01/01/2027: a versão antiga sai do ar e o endereço de sempre abre a nova para todos, com as mesmas abas. Emulador, dados fictícios.
Com ANTIGA=<pasta com a versão antiga (git archive)>, abre as duas com o mesmo cadastro e compara abas e sub-abas de cada tipo de usuário."""
import importlib.util, io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F
import requests
from playwright.sync_api import sync_playwright
falhas = []
FOTOS, ANTIGA = os.environ.get('FOTOS'), os.environ.get('ANTIGA')
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:600] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)
GEST, NUM, CONTR, REM = 'gestao-mt9hdjwf', 'numeros-do-escritorio-mscj8kts', 'contratos-msmo451y', 'remuneracao-variavel-mvrhiayb'
S = lambda *a: [{'id': x, 'label': x.title()} for x in a]
ABAS = {'chat': ('Chat', 'chat', None), GEST: ('Gestão', 'gestao', S('compras', 'colaboradores', 'patrimonio', 'senhas')), NUM: ('Números', 'numeros-escritorio', S('geral', 'clientes', 'juizo', 'efetividade')),
        'condominios': ('Condomínios', 'condominios', S('condominios', 'comece', 'pops', 'notificacoes', 'gerar-notificacao', 'fluxos', 'relatorios-condominiais', 'sessoes-julgamento')), CONTR: ('Contratos', 'contratos', None), REM: ('Remuneração variável', 'remuneracao', None),
        'agenda-teste': ('FBJUR', 'agenda-teste', None), 'conferencia-emails': ('Conferência', 'conferencia-emails', None), 'validacoes': ('Validações', 'validacoes', None), 'redacao': ('Petições', 'redacao', None),
        'arquivos': ('Arquivos', 'arquivos', None), 'fb-sac': ('FB SAC', 'fb-sac', None), 'financeiro': ('Financeiro', 'financeiro', None), 'codigos': ('Códigos', 'codigos', None), 'treinamentos': ('Treinamentos', 'treinamentos', None)}
PESSOAS = {
    'admin': dict(role='admin', tabs=list(ABAS)),
    'advogada': dict(role='membro', tabs=['chat', 'condominios', 'agenda-teste', 'conferencia-emails', 'treinamentos', NUM], subtabs={NUM: ['geral', 'clientes']}),
    'estagiario': dict(role='membro', tabs=['chat', 'treinamentos']),
    'secretaria': dict(role='membro', tabs=['chat', GEST, 'condominios'], subtabs={GEST: ['compras', 'colaboradores'], 'condominios': ['condominios', 'gerar-notificacao']}),
    'padrao': dict(role='membro', tabs=[GEST, NUM, 'condominios', 'redacao', 'validacoes']),
    'gestor': dict(role='gestor', tabs=['chat', CONTR, REM, 'arquivos', 'fb-sac']),
    'sem': dict(role='membro', tabs=[]),
    'cliente': dict(role='cliente', tabs=['condominios'], subtabs={'condominios': ['sessoes']}),
    'sindico': dict(role='sindico', tabs=['condominios'], subtabs={'condominios': ['sessoes']}),
    'conselheiro': dict(role='conselheiro', tabs=['condominios'], subtabs={'condominios': ['sessoes']}),
}
ESPIA = "window.__espia = { abas: function(){ return tabsCatalog.filter(function(t){ return (currentProfile.tabs || []).indexOf(t.id) !== -1; }).map(function(t){ return t.id; }).sort(); }, subs: function(id){ var t = tabsCatalog.find(function(x){ return x.id === id; }); return subabasPermitidas(t).map(function(s){ return s.id || s; }); } };\n  function subabasPermitidas(t){"
DENTRO = {   # o que cada um deve ver dentro das abas (pasta:item)
    'secretaria': ['condominios:consultar', 'condominios:notificacao', 'gestao:colaboradores', 'gestao:compras'],
    'cliente': ['condominios:sessoes'], 'sindico': ['condominios:sessoes'], 'conselheiro': ['condominios:sessoes'],
}
def site(mod):
    original = mod.Site._enviar
    def enviar(self, corpo, tipo):
        if b'function subabasPermitidas(t){' in corpo: corpo = corpo.replace(b'function subabasPermitidas(t){', ESPIA.encode(), 1)
        return original(self, corpo, tipo)
    mod.Site._enviar = enviar; mod.subir_site()
def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    for i, (tid, (rot, pasta, subs)) in enumerate(ABAS.items()): F.gravar(f'tabs/{tid}', dict({'label': rot, 'url': f'tools/{pasta}/index.html', 'order': i}, **({'subtabs': subs} if subs else {})))
    for k, d in list(PESSOAS.items()) + [('pendente', dict(role='membro', tabs=[], acesso='pendente')), ('bloqueado', dict(role='membro', tabs=[], acesso='bloqueado'))]:
        uid = F.criar_conta(f'{k}@exemplo.test'); F.gravar(f'users/{uid}', dict({'email': f'{k}@exemplo.test', 'displayName': k.title() + ' Fictício', 'acesso': 'ativo', 'pixChave': 'x'}, **d)); F.gravar(f'perfis/{uid}', {'displayName': k})
    site(F); V = None
    if ANTIGA:
        sp = importlib.util.spec_from_file_location('func_antiga', F.__file__); V = importlib.util.module_from_spec(sp); sp.loader.exec_module(V)
        V.RAIZ = ANTIGA; V.PORTA_SITE = F.PORTA_SITE + 1; V.BASE = f'http://127.0.0.1:{V.PORTA_SITE}'; site(V)
    pronto = "document.getElementById('app-screen') && document.getElementById('app-screen').style.display === 'flex' && window.__espia && window.__espia.abas().length === %d"
    ver = "() => { const r = {}; window.__espia.abas().forEach(a => r[a] = window.__espia.subs(a)); return r; }"
    with sync_playwright() as p:
        b = p.chromium.launch(args=F.ARGS_NAVEGADOR)
        for k, d in PESSOAS.items():
            ctx = F.novo_contexto(b); erros = []; ctx.on('page', lambda pg: pg.on('pageerror', lambda e: erros.append(str(e)[:160])))
            pg = F.entrar(ctx, f'{k}@exemplo.test'); F.esperar(pg, pronto % len(d['tabs']), 20000); pg.wait_for_timeout(1200)
            novo = pg.evaluate(ver); ok('/novo/' in pg.url, f'{k}: o endereço de sempre abre a versão nova e a pessoa fica nela', pg.url)
            ok(sorted(novo) == sorted(d['tabs']), f'{k}: abas iguais ao cadastro ({len(novo)})', novo)
            if V:
                cv = V.novo_contexto(b); pv = V.entrar(cv, f'{k}@exemplo.test'); V.esperar(pv, pronto % len(d['tabs']), 20000); velho = pv.evaluate(ver); cv.close()
                ok(velho == novo, f'{k}: abas e sub-abas iguais às da versão antiga', (velho, novo))
            # nada fora do cadastro na lateral, nem por endereço direto
            fora = [t for t in ABAS if t not in d['tabs']]
            itens = pg.evaluate("() => [...document.querySelectorAll('[data-tab-id]')].filter(e => e.offsetParent).map(e => e.dataset.tabId)"); ok(not set(itens) & set(fora), f'{k}: nenhuma aba fora do cadastro na tela', itens)
            pg.evaluate("f => f.forEach(t => { try { window.__fbPortal.selectTab(t); } catch (e) {} })", fora); pg.wait_for_timeout(500)
            quadros = pg.evaluate("() => [...document.querySelectorAll('iframe')].map(f => f.src)"); ok(not [q for q in quadros for t in fora if f'/tools/{ABAS[t][1]}/' in q], f'{k}: pedir uma aba não liberada não abre nada', quadros)
            txt = pg.evaluate("document.body.innerText"); ok('Voltar ao portal atual' not in txt and 'versão nova' not in txt.lower(), f'{k}: sem botão para a versão antiga')
            ok(not [e for e in erros if 'iniciarChamadas' not in e], f'{k}: sem erro de script', erros)
            if FOTOS and k in ('advogada', 'secretaria', 'sindico', 'sem'): pg.screenshot(path=os.path.join(FOTOS, k + '.png'))
            if k == 'sindico' and FOTOS: pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(500); pg.screenshot(path=os.path.join(FOTOS, 'sindico_cel.png'))
            # itens de dentro (menu lateral, + Novo e Todas as páginas): só os que a própria ferramenta confirma para a pessoa
            if k in DENTRO:
                ctx2 = F.novo_contexto(b); pd = F.entrar(ctx2, f'{k}@exemplo.test'); F.esperar(pd, pronto % len(d['tabs']), 20000); pd.wait_for_timeout(9000)
                pd.evaluate("document.querySelectorAll('.show[id$=backdrop]').forEach(e => e.classList.remove('show'))")
                vis = pd.evaluate("() => [...document.querySelectorAll('#tabstrip .vg-promo')].filter(e => getComputedStyle(e).display !== 'none' && !(e.closest('.rt-area') && getComputedStyle(e.closest('.rt-area')).display === 'none') && getComputedStyle(e.closest('.vg-cat')).display !== 'none').map(e => e.dataset.vgPasta + ':' + e.dataset.vgDest).sort()")
                ok(vis == sorted(DENTRO[k]), f'{k}: dentro das abas, a lateral mostra só o liberado', vis)
                pag = pd.evaluate("() => { window.__ptMapa.abrir(); const r = [...document.querySelectorAll('#pt-mapa .pt-pag')].map(e => e.innerText.split('\\n')[0].trim()); window.__ptMapa.fechar(); return r; }"); print('       todas as páginas:', k, pag)
                pd.evaluate("document.getElementById('pt-novo').click()"); print('       + Novo:', k, pd.evaluate("[...document.querySelectorAll('#pt-menu-novo button')].map(e => e.innerText.replace(/\\n/g, ' / '))")); pd.evaluate("document.body.click()")
                if d['role'] in ('cliente', 'sindico', 'conselheiro'):
                    ok(pd.evaluate("window.__fbPortal.ativa()") == 'condominios', f'{k}: no computador entra direto na aba dele')
                    ok(pd.evaluate("['sistemas-status-btn', 'comunicados-btn'].every(i => getComputedStyle(document.getElementById(i)).display === 'none')"), f'{k}: sem os botões internos da equipe no topo')
                if FOTOS: pd.screenshot(path=os.path.join(FOTOS, f'dentro_{k}.png'))
                pd.goto(F.BASE + '/novo/#treinamentos'); pd.reload(); pd.wait_for_timeout(2500); ok(pd.evaluate("window.__fbPortal.ativa()") != 'treinamentos' or 'treinamentos' in d['tabs'], f'{k}: endereço direto de aba não liberada não abre'); ctx2.close()
            if k == 'estagiario':
                ok(pg.evaluate("navigator.serviceWorker.getRegistration().then(r => r && new URL(r.scope).pathname)") == '/', 'cópia offline e notificações valem para o portal todo')
                n = ctx.new_page(); n.goto(F.BASE + '/?conversa=abc&x=1#chat'); n.wait_for_url('**/novo/**', timeout=15000); ok('/novo/?conversa=abc&x=1#chat' in n.url or n.url.endswith('#chat'), 'link de conversa leva os dados para a versão nova', n.url)
                n.goto(F.BASE + '/tools/treinamentos/index.html?a=1#b'); n.wait_for_url('**/novo/tools/treinamentos/**', timeout=15000); ok(n.url.endswith('/novo/tools/treinamentos/index.html?a=1#b'), 'página antiga abre a mesma ferramenta na nova', n.url)
                n.goto(F.BASE + '/novo/tools/fb-sac/index.html'); n.wait_for_timeout(2500); ok(not n.is_visible('#app'), 'Atendimento aberto direto, sem ter a aba: não mostra nada')
            ctx.close()
        for k in ('pendente', 'bloqueado'):
            ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{k}@exemplo.test'); pg.wait_for_timeout(2500)
            ok(pg.evaluate("document.getElementById('app-screen').style.display") != 'flex' and '/novo/' in pg.url, f'{k}: continua sem entrar', pg.url); ctx.close()
        ctx = F.novo_contexto(b); pg = ctx.new_page(); voltas = []; pg.on('framenavigated', lambda f: voltas.append(f.url) if f == pg.main_frame else None); pg.goto(F.BASE + '/'); pg.wait_for_timeout(4000)
        ok(len(voltas) <= 4 and pg.is_visible('#login-screen'), 'sem login: tela de entrada, sem ficar indo e voltando', voltas)
        b.close()
    print('\n%s' % ('TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'), flush=True); os._exit(1 if falhas else 0)
if __name__ == '__main__': main()
