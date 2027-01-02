# -*- coding: utf-8 -*-
"""/novo/ Gestão › Rescisões: ao lançar a saída o usuário fica inativo e abre a lista dos sistemas a cancelar (v465).
No emulador, com as regras do repositório (nenhuma nova). Pessoas fictícias."""
import io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F
import requests
from playwright.sync_api import sync_playwright
falhas, erros, avisos = [], [], []
FOTOS = os.environ.get('FOTOS')
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)
def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'clt', 'est', 'futuro', 'antigo', 'preso')}
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo'})
    abas = ['gestao-mt9hdjwf', 'contratos-msmo451y']
    def gente(k, nome, tipo, sist, **x):
        F.gravar(f'users/{U[k]}', dict({'email': f'{k}@exemplo.test', 'displayName': nome, 'role': 'membro', 'tabs': abas, 'acesso': 'ativo', 'versaoNova': True, 'tipoColaborador': tipo, 'dataIngresso': '2025-02-03', 'sistemasExternos': sist}, **x))
        F.gravar(f'perfis/{U[k]}', {'displayName': nome, 'sistemasExternos': sist})
    gente('clt', 'Secretária Fictícia', 'clt', ['google-workspace', 'digisac', 'astrea'])
    gente('est', 'Estagiária Fictícia', 'estagiario', [])
    gente('futuro', 'Associado Futuro', 'associado', ['zapsign'])
    gente('antigo', 'Associada Antiga', 'associado', ['token', 'astrea'])
    gente('preso', 'Estagiário Bloqueado', 'estagiario', ['astrea'], acesso='bloqueado')
    F.gravar(f"colaboradoresDesligados/{U['antigo']}", {'displayName': 'Associada Antiga', 'tipoColaborador': 'associado', 'dataIngresso': '2025-02-03', 'dataSaida': '2026-12-10', 'rescisaoLancada': True})
    F.gravar('tabs/gestao-mt9hdjwf', {'label': 'Gestão', 'url': 'tools/gestao/index.html', 'ordem': 1, 'order': 1})
    F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 950}, service_workers='block'); ctx.add_init_script("setInterval(()=>{const b=document.querySelector('dialog.fbs .fbs-ok');if(b&&!b.disabled)b.click()},150)")   # v477: ninguém tem nada em aberto aqui; segue a tela "quem assume" (testada em saida_usuarios)
        F.entrar(ctx, 'chefe@exemplo.test').close(); pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.on('dialog', lambda d: (avisos.append(d.message), d.accept()))
        def abrir():
            pg.goto(F.BASE + '/novo/tools/gestao/index.html'); pg.wait_for_function("window.fbNav && window.fbNav.disponivel('rescisao') === true", timeout=25000); pg.evaluate("window.fbNav.abrir('rescisao')"); pg.wait_for_selector('.dc-card', timeout=15000)
        abrir(); card = lambda n: pg.locator('.dc-card', has_text=n)
        vê = lambda sel, t: F.esperar(pg, "(document.querySelector('%s') || {textContent: ''}).textContent.includes('%s')" % (sel, t), 12000)
        def espera(n, t): return F.esperar(pg, "[...document.querySelectorAll('.dc-card')].some(c => c.textContent.includes('%s') && c.textContent.includes('%s'))" % (n, t), 12000)
        us = lambda k: F.ler(f'users/{U[k]}'); fi = lambda k: F.ler(f'pagamentosColaboradores/rescisao_{U[k]}')
        def fica(k, v):   # a tela mostra antes de o servidor confirmar: espera a gravação chegar
            for _ in range(40):
                if us(k)['acesso'] == v: return True
                pg.wait_for_timeout(200)
            return False
        entra = lambda k: (lambda c: (lambda g: (g.evaluate("document.getElementById('app-screen').style.display === 'flex'"), g.inner_text('#login-error'), c.close())[:2])(F.entrar(c, f'{k}@exemplo.test')))(b.new_context(service_workers='block'))
        ok(entra('clt')[0], 'antes da rescisão a pessoa entra no portal')
        # CLT
        pg.click('#dc-novo'); pg.select_option('#dc-uid', U['clt']); pg.fill('#dc-saida', '2026-12-25'); pg.fill('#dc-liq', '1.000,00'); ok('acesso ao portal é bloqueado' in pg.inner_text('#dc-form'), 'formulário avisa antes de salvar')
        pg.click('#dc-form [type=submit]'); pg.wait_for_selector('#dc-canc', timeout=12000); tx = pg.inner_text('#dc-canc')
        ok('Secretária Fictícia' in tx and 'Portal: inativo' in tx and 'Falta cancelar 3 sistemas' in tx and pg.locator('#dc-canc [data-sist]').count() == 3, 'lista abre sozinha com os sistemas liberados', tx)
        u = us('clt'); ok(u['acesso'] == 'bloqueado' and u['inativoRescisao'] is True and u['tabs'] == abas, 'usuário inativo, abas guardadas', u)
        if FOTOS: pg.wait_for_timeout(400); pg.screenshot(path=os.path.join(FOTOS, 'lista.png'))
        r = entra('clt'); ok(not r[0] and 'bloqueado' in r[1], 'a pessoa não entra mais no portal', r)
        pg.check('#dc-canc [data-sist=digisac]'); ok(vê('#dc-canc', 'Cancelado em') and vê('#dc-canc', 'Falta cancelar 2 sistemas'), 'marcar mostra quem e quando')
        f, pf = fi('clt'), F.ler(f"perfis/{U['clt']}"); ok(f['cancelar']['digisac']['por'] == 'Chefe Fictício' and f['cancelar']['astrea']['em'] == '' and us('clt')['sistemasExternos'] == ['google-workspace', 'astrea'] == pf['sistemasExternos'], 'grava na ficha e tira do cadastro', f)
        pg.uncheck('#dc-canc [data-sist=digisac]'); vê('#dc-canc', 'Falta cancelar 3 sistemas'); ok('digisac' in us('clt')['sistemasExternos'], 'desmarcar devolve')
        pg.check('#dc-canc [data-sist=digisac]'); vê('#dc-canc', 'Falta cancelar 2'); pg.select_option('#dc-canc-mais', 'token'); ok(vê('#dc-canc', 'Falta cancelar 3') and pg.locator('#dc-canc [data-sist=token]').count() == 1, 'inclui sistema que faltava no cadastro')
        pg.keyboard.press('Escape'); ok(not pg.locator('#dc-canc').count() and 'Falta cancelar 3 sistemas' in card('Secretária').inner_text(), 'Esc fecha; a ficha continua avisando', card('Secretária').inner_text())
        abrir(); card('Secretária').locator('[data-dc=sistemas]').click()
        for k in ('astrea', 'token', 'google-workspace'):
            pg.check(f'#dc-canc [data-sist={k}]'); F.esperar(pg, "document.querySelector('#dc-canc [data-sist=%s]').checked && !document.querySelector('#dc-canc [data-sist=%s]').disabled" % (k, k), 8000)
        ok(vê('#dc-canc', 'Sistemas cancelados') and vê('#dc-canc', 'Concluir') and us('clt')['sistemasExternos'] == [], 'depois de recarregar continua de onde parou até concluir', us('clt'))
        pg.click('#dc-canc [data-canc=fechar]'); ok('Sistemas cancelados' in card('Secretária').inner_text(), 'ficha mostra tudo cancelado')
        # estagiária sem sistema marcado
        def lancar(botao, k, saida): pg.click(botao); pg.select_option('#dc-uid', U[k]); pg.fill('#dc-saida', saida); pg.click('#dc-form [type=submit]'); pg.wait_for_selector('#dc-canc', timeout=12000)
        lancar('#dc-novo-est', 'est', '2026-12-20'); ok('Nenhum sistema estava marcado' in pg.inner_text('#dc-canc') and us('est')['acesso'] == 'bloqueado', 'sem sistema no cadastro: avisa e deixa incluir'); pg.click('#dc-canc [data-canc=fechar]')
        # saída futura: só na data
        lancar('#dc-novo-assoc', 'futuro', '2099-01-10'); ok('fica inativo a partir de 10/01/2099' in pg.inner_text('#dc-canc') and us('futuro')['acesso'] == 'ativo', 'saída futura não bloqueia antes', pg.inner_text('#dc-canc')); pg.click('#dc-canc [data-canc=fechar]')
        card('Associado Futuro').locator('[data-dc=datas]').click(); pg.fill('#dc-saida', '2026-12-31'); pg.click('#dc-form [type=submit]'); ok(espera('Associado Futuro', 'Portal: inativo') and fica('futuro', 'bloqueado'), 'chegada a data, bloqueia', us('futuro'))
        # rescisão lançada antes desta versão: nada muda sozinho, mas a ficha oferece
        ok('Portal: ainda ativo' in card('Associada Antiga').inner_text() and us('antigo')['acesso'] == 'ativo', 'rescisão antiga não bloqueia sozinha')
        card('Associada Antiga').locator('[data-dc=sistemas]').click(); ok(pg.locator('#dc-canc [data-sist]').count() == 2, 'e já mostra os sistemas dela'); pg.click('[data-canc=inativar]'); ok(vê('#dc-canc', 'Portal: inativo') and fica('antigo', 'bloqueado'), 'botão inativa na hora')
        pg.check('#dc-canc [data-sist=token]'); ok(vê('#dc-canc', 'Falta cancelar 1 sistema') and fi('antigo')['vinculo'] == 'associado', 'e guarda o andamento', fi('antigo')); pg.click('#dc-canc [data-canc=fechar]')
        if FOTOS:
            pg.screenshot(path=os.path.join(FOTOS, 'fichas.png'), full_page=True); pg.set_viewport_size({'width': 390, 'height': 844}); card('Associada Antiga').locator('[data-dc=sistemas]').click(); pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(FOTOS, 'cel.png'))
            ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), 'celular sem rolagem para o lado'); pg.click('#dc-canc [data-canc=fechar]'); pg.set_viewport_size({'width': 1360, 'height': 950})
        # excluir a rescisão devolve o acesso; quem já estava bloqueado continua
        card('Associado Futuro').locator('[data-dc=desistir]').click(); F.esperar(pg, "![...document.querySelectorAll('.dc-card')].some(c => c.textContent.includes('Associado Futuro'))", 12000); fica('futuro', 'ativo'); u = us('futuro'); ok(u['acesso'] == 'ativo' and 'inativoRescisao' not in u and u['tabs'] == abas and entra('futuro')[0], 'excluir a rescisão devolve o acesso com as mesmas abas', (u, avisos))
        card('Secretária').locator('[data-dc=apagar]').click(); F.esperar(pg, "![...document.querySelectorAll('.dc-card')].some(c => c.textContent.includes('Secretária'))", 12000); ok(fica('clt', 'ativo'), 'excluir a ficha CLT também')
        pg.click('#dc-novo-est'); tem = pg.locator(f"#dc-uid option[value='{U['preso']}']").count(); pg.click('#dc-cancelar')
        if tem:
            lancar('#dc-novo-est', 'preso', '2026-12-20'); pg.click('#dc-canc [data-canc=fechar]'); card('Estagiário Bloqueado').locator('[data-dc=desistir]').click(); F.esperar(pg, "![...document.querySelectorAll('.dc-card')].some(c => c.textContent.includes('Estagiário Bloqueado'))", 12000)
            pg.wait_for_timeout(1500); ok(us('preso')['acesso'] == 'bloqueado', 'quem já estava bloqueado por outro motivo continua bloqueado')
        b.close()
    ok(not erros, 'sem erro de script', erros)
    print('\n%s' % ('TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'), flush=True); os._exit(1 if falhas else 0)
main()
