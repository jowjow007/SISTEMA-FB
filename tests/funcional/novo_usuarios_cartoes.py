# -*- coding: utf-8 -*-
"""Versão nova: Administração › Usuários em cartões (27/12/2026) — teste no emulador com contas e dados fictícios.

Confere: um cartão por pessoa (aguardando primeiro) com foto/iniciais, tipo, situação, anéis de abas e sistemas, todas as abas
por grupo do menu (liberadas acesas, as outras apagadas) e os sistemas; tocar liga/desliga e fica pendente até Salvar (Desfazer
volta; a mudança sobrevive ao redesenho da lista); Salvar grava users.tabs / users.sistemasExternos (+ perfis); área restrita pede
a senha e fica na auditoria; busca, filtro por tipo, "só as liberadas", menu ⋯ (sub-abas, liberar todas), Novo usuário, Aprovar,
tema claro e escuro, celular.
Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_usuarios_cartoes.py"
"""
import importlib.util, os, re, sys, time

from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:300]) if det and not ok else ''))
    sys.stdout.flush()

def foto(pg, nome, **k):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'), **k)

PG = []   # página aberta: a espera roda pelo Playwright (diálogos e rotas continuam sendo atendidos)
def ate(fn, s=15):
    fim = time.time() + s
    while time.time() < fim:
        try:
            if fn(): return True
        except Exception: pass
        if PG: PG[0].wait_for_timeout(400)
        else: time.sleep(0.4)
    return False

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"
CARD = "document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"]')"

def main():
    site = F.subir_site()
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            # uma pessoa nova, aguardando aprovação (fictícia)
            F.gravar('users/pendente-ficticio', {'email': 'nova@exemplo.test', 'displayName': 'Pessoa Nova Fictícia', 'role': 'membro', 'acesso': 'pendente', 'tabs': [],
                                                 'pedidoCadastro': {'tipo': 'sindico', 'condominioNome': 'Condomínio Fictício'}})
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'.*/novo/tools/(condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
            pa = F.entrar(ctx, 'admin@exemplo.test')
            F.esperar(pa, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pa.set_viewport_size({'width': 1440, 'height': 900}); PG.append(pa)
            pa.goto(F.BASE + '/novo/index.html'); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2000)
            try: F.fechar_lembrete_diretoria(pa, 2500)
            except Exception: pass
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1200)
            F.esperar(pa, "!!document.querySelector('#gl-cab .gl-ext-pilula button[role=tab]')", 8000)
            pa.evaluate("(Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula button[role=tab]')).find(b => /^Usu/.test(b.title)) || {click(){}}).click()"); pa.wait_for_timeout(800)
            n_users = len(F.listar('users'))
            ok = F.esperar(pa, "document.querySelectorAll('#uc-grade .uc-card').length === %d" % n_users, 20000)

            # ---------- 1. visão geral sem clicar
            caso('um cartão por pessoa', ok, [pa.evaluate("document.querySelectorAll('#uc-grade .uc-card').length"), n_users])
            caso('a tabela antiga saiu', pa.evaluate("!document.getElementById('users-table') && !document.getElementById('users-tbody')"))
            pri = pa.evaluate("(() => { const c = document.querySelector('#uc-grade .uc-card'); return { uid: c.dataset.uid, st: c.querySelector('.uc-st').textContent, aprovar: !!c.querySelector('[data-uc=aprovar]'), tag: (c.querySelector('.uc-tag.pedido') || {}).textContent || '' }; })()")
            caso('quem aguarda aprovação vem primeiro, com Aprovar e o que pediu', pri['uid'] == 'pendente-ficticio' and pri['st'] == 'Aguardando aprovação' and pri['aprovar'] and 'Condomínio Fictício' in pri['tag'], pri)
            mem = F.ler('users/' + U['colega'])
            ids_cat = [i for i, _ in F.listar('tabs')]
            n_lib = len([t for t in (mem.get('tabs') or []) if t in ids_cat])
            col = pa.evaluate("""(uid) => { const c = document.querySelector('#uc-grade .uc-card[data-uid="' + uid + '"]');
              return { on: c.querySelectorAll('.uc-chip.on[data-uc=aba]').length, off: c.querySelectorAll('.uc-chip.off[data-uc=aba]').length, met: c.querySelector('.uc-met').textContent,
                grupos: Array.from(c.querySelectorAll('.uc-grupo-rot')).map(g => g.textContent), sist: c.querySelectorAll('[data-uc=sist]').length, papel: c.querySelector('.uc-papel').textContent,
                nome: c.querySelector('h4').textContent, total: +((/de (\\d+) abas/.exec(c.querySelector('.uc-met').textContent) || [])[1] || 0), email: c.querySelector('.uc-email').textContent, av: c.querySelector('.uc-av').textContent }; }""", U['colega'])
            caso('cartão mostra nome, e-mail e tipo', col['nome'] == 'Colega Fictício' and col['email'] == 'colega@exemplo.test' and col['papel'] == 'Membro', col)
            caso('com foto no perfil: a foto; sem foto: as iniciais', F.esperar(pa, "(() => { const a = document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] .uc-av'); const b = document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] .uc-av');"
                 " return a.classList.contains('com-foto') && /^url\\(\"?data:image\\/svg/.test(a.style.backgroundImage) && !a.textContent && b.textContent === 'SF'; })()" % (U['colega'], U['legado']), 10000))
            caso('todas as abas à vista: as liberadas acesas e as outras apagadas', col['on'] == n_lib and col['off'] > 0 and col['on'] + col['off'] == col['total'] and col['total'] == len([1 for _, d in F.listar('tabs') if not d.get('soLocal')]), [col['on'], col['off'], n_lib, col['total']])
            caso('abas arrumadas pelos grupos do menu', 'Jurídico' in col['grupos'] and 'Escritório' in col['grupos'], col['grupos'])
            caso('anel com "N de M abas"', ('%d de %d abas' % (n_lib, col['total'])) in col['met'], col['met'])
            caso('equipe: os 8 sistemas à vista', col['sist'] == 8, col['sist'])
            cli = pa.evaluate("(uid) => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"]'); return { sist: c.querySelectorAll('[data-uc=sist]').length, papel: c.querySelector('.uc-papel').textContent }; }", U['cliente'])
            caso('cliente: sem a parte de sistemas (são da equipe)', cli['sist'] == 0 and cli['papel'] == 'Cliente', cli)
            foto(pa, 'uc-01-visao-geral')

            # ---------- 2. tocar liga/desliga, pendente até salvar
            C = U['colega']
            chip_on = pa.evaluate("(uid) => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-chip.on[data-uc=aba]:not(.restrita)'); return c.dataset.id; }", C)
            chip_off = pa.evaluate("(uid) => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-chip.off[data-uc=aba]:not(.restrita)'); return c.dataset.id; }", C)
            sel = lambda uid, tipo, i: '#uc-grade .uc-card[data-uid="%s"] [data-uc="%s"][data-id="%s"]' % (uid, tipo, i)
            pa.click(sel(C, 'aba', chip_on)); pa.wait_for_timeout(200)
            e = pa.evaluate("(s) => { const c = document.querySelector(s); const card = c.closest('.uc-card'); return { cls: c.className, rod: (card.querySelector('.uc-n') || {}).textContent || '' }; }", sel(C, 'aba', chip_on))
            caso('tocar numa aba liberada: apaga, marca como mudada e aparece "1 alteração não salva"', 'off' in e['cls'] and 'mudou' in e['cls'] and e['rod'].startswith('1 alteração'), e)
            caso('nada foi gravado ainda', chip_on in (F.ler('users/' + C).get('tabs') or []))
            pa.click('#uc-grade .uc-card[data-uid="%s"] [data-uc=desfazer]' % C); pa.wait_for_timeout(200)
            caso('Desfazer volta como estava', pa.evaluate("(s) => { const c = document.querySelector(s); return c.classList.contains('on') && !c.classList.contains('mudou') && !c.closest('.uc-card').querySelector('.uc-rodape'); }", sel(C, 'aba', chip_on)))
            pa.click(sel(C, 'aba', chip_on)); pa.click(sel(C, 'aba', chip_off)); pa.click(sel(C, 'sist', 'zapsign')); pa.wait_for_timeout(200)
            caso('três toques: "3 alterações não salvas"', pa.evaluate("(uid) => (document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-n') || {}).textContent", C).startswith('3 alterações'))
            # outra mudança na lista (redesenho de todos os cartões) não apaga o que está pendente
            v = F.ler('users/' + U['vetudo']); v['displayName'] = 'Patrimônio Fictício 2'; F.gravar('users/' + U['vetudo'], v)
            F.esperar(pa, "Array.from(document.querySelectorAll('#uc-grade h4')).some(h => h.textContent === 'Patrimônio Fictício 2')", 15000)
            caso('a lista mudou por fora e o cartão continua com as 3 mudanças', pa.evaluate("(uid) => (document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-n') || {}).textContent", C).startswith('3 alterações'))
            foto(pa, 'uc-02-pendente', clip={'x': 0, 'y': 0, 'width': 1440, 'height': 900})
            pa.click('#uc-grade .uc-card[data-uid="%s"] [data-uc=salvar]' % C)
            gr = ate(lambda: (lambda d: chip_on not in (d.get('tabs') or []) and chip_off in (d.get('tabs') or []) and 'zapsign' in (d.get('sistemasExternos') or []))(F.ler('users/' + C)), 15)
            caso('Salvar grava as abas e os sistemas da pessoa', gr, {k: F.ler('users/' + C).get(k) for k in ('sistemasExternos',)})
            caso('sistemas também no perfil (lido pela Gestão)', ate(lambda: 'zapsign' in ((F.ler('perfis/' + C) or {}).get('sistemasExternos') or []), 10))
            caso('depois de salvar o cartão fica limpo, com o que foi gravado', F.esperar(pa, "(() => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"]'); return !!c && !c.querySelector('.uc-rodape') && !c.querySelector('.mudou') && c.querySelector('[data-uc=sist][data-id=zapsign]').classList.contains('on'); })()" % C, 10000))

            # ---------- 3. área restrita pede a senha
            pa.click(sel(C, 'aba', F.CONTR)); pa.click('#uc-grade .uc-card[data-uid="%s"] [data-uc=salvar]' % C)
            caso('liberar área restrita (Contratos) pede a senha', F.esperar(pa, "!!document.getElementById('ar-senha')", 10000))
            pa.fill('#ar-senha', 'senha-errada-ficticia'); pa.click('#ar-liberar')
            caso('senha errada: não libera', F.esperar(pa, "document.getElementById('ar-senha') && document.getElementById('ar-senha').parentNode.textContent.includes('Senha incorreta')", 15000) and F.CONTR not in (F.ler('users/' + C).get('tabs') or []))
            pa.fill('#ar-senha', F.SENHA); pa.click('#ar-liberar'); t0 = time.time()
            okc = ate(lambda: F.CONTR in (F.ler('users/' + C).get('tabs') or []), 20)
            caso('senha certa: libera Contratos', okc, [round(time.time() - t0, 1), pa.evaluate("(() => { const s = document.getElementById('ar-senha'); return s ? s.parentNode.textContent.slice(-120) : 'janela fechada'; })()"),
                 pa.evaluate("(() => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"]'); return c ? c.className + ' | ' + ((c.querySelector('.uc-erro') || {}).textContent || '') : ''; })()" % C)])
            caso('a liberação fica na auditoria', ate(lambda: any(d.get('tipo') == 'areasRestritas' and d.get('alvoUid') == C for _, d in F.listar('auditoriaSeguranca')), 10))
            caso('cartão mostra a área restrita liberada', F.esperar(pa, "(() => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] .uc-tag.restrita'); return !!c && c.textContent.includes('Contratos'); })()" % C, 10000))

            # ---------- 4. busca, filtros, só as liberadas
            pa.fill('#uc-busca', 'colega'); pa.wait_for_timeout(300)
            caso('busca por nome/e-mail', pa.evaluate("Array.from(document.querySelectorAll('#uc-grade .uc-card')).map(c => c.dataset.uid)") == [C])
            pa.fill('#uc-busca', ''); pa.wait_for_timeout(200)
            pa.click('#uc-filtro [data-f=clientes]'); pa.wait_for_timeout(200)
            caso('filtro Clientes', pa.evaluate("Array.from(document.querySelectorAll('#uc-grade .uc-papel')).every(p => ['Cliente', 'Síndico', 'Conselheiro'].includes(p.textContent))") and pa.evaluate("document.querySelectorAll('#uc-grade .uc-card').length") >= 1)
            pa.click('#uc-filtro [data-f=pendentes]'); pa.wait_for_timeout(200)
            pend = pa.evaluate("Array.from(document.querySelectorAll('#uc-grade .uc-card')).map(c => c.querySelector('.uc-st').textContent)")
            caso('filtro Aguardando (com a contagem no botão)', len(pend) >= 1 and all(x in ('Aguardando aprovação', 'Aprovado, sem abas', 'Sem status') for x in pend)
                 and pa.evaluate("document.querySelector('#uc-filtro [data-f=pendentes] b').textContent") == str(len(pend)), pend)
            pa.click('#uc-filtro [data-f=todos]'); pa.wait_for_timeout(200)
            pa.click('#uc-vista [data-v=liberadas]'); pa.wait_for_timeout(300)
            so = pa.evaluate("(uid) => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"]'); return [c.querySelectorAll('.uc-chip.off').length, c.querySelectorAll('.uc-chip.on').length]; }", C)
            caso('"Só liberadas": cartão só com o que a pessoa tem', so[0] == 0 and so[1] > 0, so)
            foto(pa, 'uc-03-so-liberadas')
            pa.reload(); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(1500)
            try: F.fechar_lembrete_diretoria(pa, 2500)
            except Exception: pass
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); F.esperar(pa, "document.querySelectorAll('#uc-grade .uc-card').length > 3", 20000)
            caso('a escolha fica guardada ao recarregar', pa.evaluate("document.querySelector('#uc-vista [data-v=liberadas]').classList.contains('on') && !document.querySelector('#uc-grade .uc-chip.off')"))
            pa.click('#uc-vista [data-v=todas]'); pa.wait_for_timeout(300)

            # ---------- 5. menu ⋯, liberar todas, Novo usuário
            T_ = U['teste']
            pa.click('#uc-grade .uc-card[data-uid="%s"] .uc-mais summary' % T_); pa.wait_for_timeout(200)
            itens = pa.evaluate("(uid) => Array.from(document.querySelectorAll('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-menu button')).map(b => b.textContent)", T_)
            caso('menu ⋯ com sub-abas, dados, liberar/tirar todas, conta de teste, revogar e excluir', all(any(x in i for i in itens) for x in ('Sub-abas', 'Dados', 'Liberar todas', 'Tirar todas', 'Revogar', 'Excluir')), itens)
            pa.keyboard.press('Escape'); pa.wait_for_timeout(150)
            caso('Esc fecha o menu', pa.evaluate("!document.querySelector('#uc-grade .uc-mais[open]')"))
            pa.click('#uc-grade .uc-card[data-uid="%s"] .uc-mais summary' % T_); pa.click('#uc-grade .uc-card[data-uid="%s"] [data-uc=todas]' % T_); pa.wait_for_timeout(200)
            tt = pa.evaluate("(uid) => { const c = document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"]'); return { offComum: c.querySelectorAll('.uc-chip.off[data-uc=aba]:not(.restrita)').length, cadeado: Array.from(c.querySelectorAll('.uc-chip[data-uc=aba]')).filter(x => x.querySelector('.uc-chip-cad')).map(x => x.className.includes('on')), n: (c.querySelector('.uc-n') || {}).textContent || '' }; }", T_)
            caso('"Liberar todas as abas comuns" acende todas, menos as áreas restritas (pendente)', tt['offComum'] == 0 and not any(tt['cadeado']) and 'não salva' in tt['n'], tt)
            pa.click('#uc-grade .uc-card[data-uid="%s"] [data-uc=desfazer]' % T_); pa.wait_for_timeout(150)
            pa.click('#uc-grade .uc-card[data-uid="%s"] .uc-mais summary' % T_); pa.click('#uc-grade .uc-card[data-uid="%s"] [data-uc=subabas]' % T_)
            caso('"Sub-abas e áreas restritas…" abre o ajuste fino de sempre', F.esperar(pa, "document.getElementById('edit-tabs-backdrop').classList.contains('show') && document.querySelectorAll('.edit-tab-cb').length > 3", 10000))
            pa.click('#edit-tabs-cancelar'); pa.wait_for_timeout(200)
            caso('formulário de novo usuário começa recolhido', pa.evaluate("getComputedStyle(document.getElementById('nu-card')).display === 'none'"))
            pa.click('#uc-novo-bt'); pa.wait_for_timeout(200)
            caso('"Novo usuário" abre o formulário e põe o cursor no nome', pa.evaluate("getComputedStyle(document.getElementById('nu-card')).display !== 'none' && document.activeElement === document.getElementById('nu-nome')"))
            pa.click('#uc-novo-bt'); pa.wait_for_timeout(150)
            # aprovar pela tela (confirmação aceita pelo teste)
            pa.click('#uc-grade .uc-card[data-uid="pendente-ficticio"] [data-uc=aprovar]')
            caso('Aprovar no cartão aprova (como síndico pedido)', ate(lambda: (F.ler('users/pendente-ficticio') or {}).get('acesso') == 'ativo', 15))
            caso('pílula da Administração continua com Usuários aceso', pa.evaluate("(() => { const a = document.querySelector('#gl-cab .gl-ext-pilula button[aria-selected=true]'); return !!a && /^Usu/.test(a.title); })()"))

            # ---------- 5b. versão nova liberada por pessoa (users.versaoNova; só o admin grava)
            # daqui em diante com as regras do Firestore deste ramo (o admin libera sem pedir senha; a pessoa não se libera)
            F.regras_firestore(open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
            C_ = U['colega']
            menu_colega = '#uc-grade .uc-card[data-uid="%s"]' % C_
            pa.click(menu_colega + ' .uc-mais summary'); pa.wait_for_timeout(200)
            itens2 = pa.evaluate("(s) => Array.from(document.querySelectorAll(s + ' .uc-menu button')).map(b => b.textContent)", menu_colega)
            caso('menu ⋯ do membro tem "Liberar a versão nova"', 'Liberar a versão nova' in itens2, itens2)
            caso('administrador não tem o item (já usa a versão nova)', pa.evaluate("(uid) => !document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] [data-uc^=novo]')", U['admin']))
            caso('conta de cliente não tem o item', pa.evaluate("() => Array.from(document.querySelectorAll('#uc-grade .uc-card')).filter(c => /Cliente|Síndico|Conselh/.test((c.querySelector('.uc-papel') || {}).textContent || '')).every(c => !c.querySelector('[data-uc^=novo]'))"))
            pa.click(menu_colega + ' [data-uc=novo-on]')
            caso('liberar grava users.versaoNova = true e quem liberou', ate(lambda: (F.ler('users/' + C_) or {}).get('versaoNova') is True and (F.ler('users/' + C_) or {}).get('versaoNovaPor') == U['admin'], 15), F.ler('users/' + C_))
            caso('cartão ganha a etiqueta "Versão nova"', ate(lambda: pa.evaluate("(s) => !!document.querySelector(s + ' .uc-tag.novo')", menu_colega), 10))
            foto(pa, 'uc-07-versao-nova')
            pa.click(menu_colega + ' .uc-mais summary'); pa.wait_for_timeout(200)
            caso('o item vira "Tirar da versão nova"', pa.evaluate("(s) => !!document.querySelector(s + ' [data-uc=novo-off]') && !document.querySelector(s + ' [data-uc=novo-on]')", menu_colega))
            pa.keyboard.press('Escape'); pa.wait_for_timeout(150)
            stub = lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>')
            cc = F.novo_contexto(b); cc.route(re.compile(r'.*/novo/tools/(condominios|gestao|agenda-teste|documentos)/.*'), stub)
            pc = F.entrar(cc, 'colega@exemplo.test'); F.esperar(pc, "document.getElementById('app-screen').style.display === 'flex'", 30000); pc.wait_for_timeout(1500)
            botoes = lambda pg: pg.evaluate("Array.from(document.querySelectorAll('#user-menu-dropdown button')).map(b => b.textContent.trim())")
            caso('portal atual: quem foi liberado vê "Versão nova (teste)" no menu do perfil', any('Versão nova' in x for x in botoes(pc)), botoes(pc))
            pc.set_viewport_size({'width': 1440, 'height': 900})
            pc.goto(F.BASE + '/novo/index.html'); F.esperar(pc, PRONTO, 30000); pc.wait_for_timeout(2500)
            try: F.fechar_lembrete_diretoria(pc, 2500)
            except Exception: pass
            pc.evaluate("(() => { const b = Array.from(document.querySelectorAll('#vg-menu .tab-btn')).find(x => x.offsetParent && /Chat/.test(x.textContent)); if (b) b.click(); })()")
            pc.wait_for_timeout(7000)
            caso('quem foi liberado abre e fica na versão nova (também com uma ferramenta aberta)', '/novo/' in pc.url and pc.evaluate("document.getElementById('app-screen').style.display === 'flex'"), pc.url)
            caso('na versão nova aparece "Voltar ao portal atual" para quem foi liberado', any('Voltar ao portal atual' in x for x in botoes(pc)), botoes(pc))
            auto = pc.evaluate("(uid) => firebase.firestore().collection('users').doc(uid).update({ versaoNovaPor: uid }).then(() => 'GRAVOU', e => String(e.code || '') + ' ' + String(e.message || '').slice(0, 120))", C_)
            caso('a própria pessoa não consegue se liberar/tirar (regras de users)', 'permission' in auto.lower() and (F.ler('users/' + C_) or {}).get('versaoNovaPor') == U['admin'], [auto, (F.ler('users/' + C_) or {}).get('versaoNovaPor')])
            cm = F.novo_contexto(b)
            pm = F.entrar(cm, 'membro@exemplo.test'); F.esperar(pm, "document.getElementById('app-screen').style.display === 'flex'", 30000); pm.wait_for_timeout(1500)
            caso('quem não foi liberado não vê o botão no portal atual', not any('Versão nova' in x for x in botoes(pm)), botoes(pm))
            pm.goto(F.BASE + '/novo/index.html')
            caso('quem não foi liberado continua voltando ao portal atual', ate(lambda: '/novo/' not in pm.url, 25), pm.url)
            cm.close()
            pa.click(menu_colega + ' .uc-mais summary'); pa.wait_for_timeout(200); pa.click(menu_colega + ' [data-uc=novo-off]')
            caso('"Tirar da versão nova" apaga a liberação', ate(lambda: 'versaoNova' not in (F.ler('users/' + C_) or {}) and 'versaoNovaPor' not in (F.ler('users/' + C_) or {}), 15), F.ler('users/' + C_))
            caso('a etiqueta some do cartão', ate(lambda: pa.evaluate("(s) => !document.querySelector(s + ' .uc-tag.novo')", menu_colega), 10))
            pc.goto(F.BASE + '/novo/index.html')
            caso('depois de tirar, a pessoa volta ao portal atual', ate(lambda: '/novo/' not in pc.url, 25), pc.url)
            cc.close()

            # ---------- 6. tema claro, escuro e celular
            pa.evaluate("window.scrollTo(0, 0)")
            tema = pa.evaluate("document.documentElement.getAttribute('data-theme') || 'escuro'")
            foto(pa, 'uc-04-' + ('claro' if tema == 'light' else 'escuro'))
            pa.evaluate("document.documentElement.setAttribute('data-theme', '%s')" % ('dark' if tema == 'light' else 'light')); pa.wait_for_timeout(400)
            fundo = pa.evaluate("getComputedStyle(document.querySelector('#uc-grade .uc-card')).backgroundColor")
            foto(pa, 'uc-05-' + ('escuro' if tema == 'light' else 'claro'))
            caso('o outro tema muda o cartão (claro ↔ escuro)', bool(fundo), fundo)
            pa.evaluate("document.documentElement.setAttribute('data-theme', '%s')" % tema) if tema == 'light' else pa.evaluate("document.documentElement.removeAttribute('data-theme')")
            pa.set_viewport_size({'width': 390, 'height': 844}); pa.wait_for_timeout(700)
            larg = pa.evaluate("document.documentElement.scrollWidth")
            um = pa.evaluate("(() => { const cs = Array.from(document.querySelectorAll('#uc-grade .uc-card')).slice(0, 2).map(c => c.getBoundingClientRect()); return cs.length < 2 || cs[1].top > cs[0].bottom - 1; })()")
            caso('celular: um cartão por linha e sem rolagem para o lado', larg <= 392 and um, [larg, um])
            foto(pa, 'uc-06-celular')
            pa.set_viewport_size({'width': 1440, 'height': 900})

            erros = [c for c in F.console if '| ERRO |' in c or ('| error |' in c and ('TypeError' in c or 'ReferenceError' in c or 'SyntaxError' in c))]
            caso('sem erros de script', not erros, erros[:6])
            # v424: o numerozinho do FB SAC pergunta /api/wa/pendentes (bloqueado no teste pelo mapa de endereços, como o /turn)
            caso('nenhum pedido à produção (fora o /turn do Chat e o número do FB SAC, bloqueados)', not [u for u in F.pedidos_producao if not u.endswith('/turn') and not u.endswith('/api/wa/pendentes')], F.pedidos_producao[:5])
            b.close()
    finally:
        site.shutdown()
    ok = sum(1 for r in R if r[1])
    print('\n%d/%d' % (ok, len(R)))
    sys.exit(0 if ok == len(R) else 1)

if __name__ == '__main__':
    main()
