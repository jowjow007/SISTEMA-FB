# -*- coding: utf-8 -*-
"""Versão nova: Administração › Usuários — sub-abas no cartão (28/12/2026). Teste no emulador com contas, abas e sub-abas
FICTÍCIAS e as regras reais do Firestore.

Confere: ao liberar uma aba que tem sub-abas, elas aparecem logo abaixo para escolher (todas as comuns já marcadas); tirar uma
sub-aba fica pendente até Salvar e grava users.subtabs; o botãozinho "n/total ▾" mostra e esconde; sub-aba restrita (Condomínios ›
Sessões de Julgamento) aparece com cadeado e pede a senha ao salvar; tirar a aba esconde as sub-abas; Desfazer; tema claro e escuro.
Fotos em FOTOS=<pasta> (opcional).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_usuarios_subabas.py"
"""
import importlib.util, io, os, re, sys, time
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

# estado do cartão da pessoa: chips da aba, botãozinho e painel de sub-abas
LER = r"""([uid, tab]) => {
  const c = document.querySelector('#uc-grade .uc-card[data-uid="' + uid + '"]'); if (!c) return null;
  const chip = c.querySelector('.uc-chip[data-uc=aba][data-id="' + tab + '"]'), bt = c.querySelector('.uc-sub-bt[data-id="' + tab + '"]'), pn = c.querySelector('.uc-subs[data-tab="' + tab + '"]');
  return { on: !!chip && chip.classList.contains('on'), bt: bt ? bt.textContent.trim() : null, aberto: bt ? bt.getAttribute('aria-expanded') : null,
    painel: !!pn, cab: pn ? pn.querySelector('.uc-subs-cab').textContent : '',
    subs: pn ? Array.from(pn.querySelectorAll('[data-uc=sub]')).map(b => ({ id: b.dataset.sub, on: b.classList.contains('on'), restrita: b.classList.contains('restrita'), cad: !!b.querySelector('.uc-chip-cad'), mudou: b.classList.contains('mudou') })) : [],
    pend: (c.querySelector('.uc-n') || {}).textContent || '' };
}"""

def main():
    site = F.subir_site()
    erros = []
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
            # sub-abas fictícias em duas abas do catálogo de teste
            tp = F.ler('tabs/peticoes'); tp['subtabs'] = [{'id': 'peticao', 'label': 'Formatar petição'}, {'id': 'parecer', 'label': 'Formatar parecer'}, {'id': 'notificacao', 'label': 'Formatar notificação'}]
            F.gravar('tabs/peticoes', tp)
            tc = F.ler('tabs/condominios'); tc['subtabs'] = [{'id': 'consultar', 'label': 'Consultar clientes'}, {'id': 'notificacao', 'label': 'Gerar notificação'}, {'id': 'sessoes-julgamento', 'label': 'Sessões de Julgamento'}]
            F.gravar('tabs/condominios', tc)
            C = U['colega']
            m = F.ler('users/' + C); m['tabs'] = [t for t in (m.get('tabs') or []) if t != 'peticoes']
            if 'condominios' not in m['tabs']: m['tabs'].append('condominios')
            m.pop('subtabs', None); F.gravar('users/' + C, m)

            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            ctx.route(re.compile(r'.*/novo/tools/(chat|condominios|gestao|agenda-teste|documentos)/index\.html.*'),
                      lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!DOCTYPE html><html><body></body></html>'))
            pa = F.entrar(ctx, 'admin@exemplo.test')
            pa.on('pageerror', lambda e: erros.append(str(e)))
            F.esperar(pa, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pa.set_viewport_size({'width': 1440, 'height': 900})
            pa.goto(F.BASE + '/novo/index.html'); F.esperar(pa, PRONTO, 30000); pa.wait_for_timeout(2000)
            try: F.fechar_lembrete_diretoria(pa, 2500)
            except Exception: pass
            pa.evaluate("window.__fbPortal.selectTab('__admin__')"); pa.wait_for_timeout(1200)
            F.esperar(pa, "!!document.querySelector('#gl-cab .gl-ext-pilula button[role=tab]')", 8000)
            pa.evaluate("(Array.from(document.querySelectorAll('#gl-cab .gl-ext-pilula button[role=tab]')).find(b => /^Usu/.test(b.title)) || {click(){}}).click()"); pa.wait_for_timeout(800)
            F.esperar(pa, "!!document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] [data-uc=aba][data-id=peticoes]')" % C, 20000)
            ler = lambda tab: pa.evaluate(LER, [C, tab])
            card = lambda: pa.locator('#uc-grade .uc-card[data-uid="%s"]' % C)

            # ---------- 1. aba liberada com sub-abas (sem escolha salva): botãozinho com a contagem, painel fechado
            s = ler('condominios')
            caso('aba liberada com sub-abas mostra "2/3" (as comuns; a restrita não vem por padrão), sub-abas fechadas', s['on'] and s['bt'] == '2/3' and s['aberto'] == 'false' and not s['painel'], s)
            s = ler('peticoes')
            caso('aba não liberada não mostra o botão das sub-abas', not s['on'] and s['bt'] is None, s)

            # ---------- 2. liberar a aba: as sub-abas aparecem para escolher
            card().locator('.uc-chip[data-uc=aba][data-id=peticoes]').click(); pa.wait_for_timeout(500)
            s = ler('peticoes')
            caso('ao liberar a aba, as sub-abas aparecem logo abaixo (todas já marcadas)', s['on'] and s['painel'] and s['aberto'] == 'true' and [x['id'] for x in s['subs']] == ['peticao', 'parecer', 'notificacao'] and all(x['on'] for x in s['subs']), s)
            caso('cabeçalho "Sub-abas de … 3 de 3 liberadas"', 'Sub-abas de' in s['cab'] and '3 de 3' in s['cab'], s['cab'])
            pa.evaluate("document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] .uc-subs').scrollIntoView({block: 'center'})" % C); pa.wait_for_timeout(300)
            foto(pa, 'subabas-01-liberar')
            card().locator('[data-uc=sub][data-id=peticoes][data-sub=parecer]').click(); pa.wait_for_timeout(400)
            s = ler('peticoes')
            caso('tirar "Formatar parecer": fica apagada e marcada como não salva', [x['on'] for x in s['subs']] == [True, False, True] and s['subs'][1]['mudou'] and s['bt'] == '2/3' and 'não salva' in s['pend'], s)
            caso('nada gravado antes de Salvar', 'peticoes' not in (F.ler('users/' + C).get('tabs') or []))
            card().locator('[data-uc=salvar]').click()
            okg = F.esperar(pa, "!document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] .uc-rodape')" % C, 15000)
            pa.wait_for_timeout(800); d = F.ler('users/' + C)
            caso('Salvar grava a aba e as sub-abas escolhidas', okg and 'peticoes' in d.get('tabs', []) and (d.get('subtabs') or {}).get('peticoes') == ['peticao', 'notificacao'], [d.get('tabs'), d.get('subtabs')])
            caso('as outras abas não ganharam escolha de sub-abas', 'condominios' not in (d.get('subtabs') or {}), d.get('subtabs'))
            s = ler('peticoes')
            caso('depois de salvar: "2/3" e as sub-abas continuam à mostra', s['bt'] == '2/3' and s['painel'], s)

            # ---------- 3. o botãozinho mostra e esconde
            card().locator('.uc-sub-bt[data-id=peticoes]').click(); pa.wait_for_timeout(300)
            s1 = ler('peticoes')
            card().locator('.uc-sub-bt[data-id=peticoes]').click(); pa.wait_for_timeout(300)
            s2 = ler('peticoes')
            caso('"2/3 ▾" esconde e mostra as sub-abas', not s1['painel'] and s1['aberto'] == 'false' and s2['painel'] and s2['aberto'] == 'true', [s1, s2])

            # ---------- 4. sub-aba restrita: cadeado e senha ao salvar
            card().locator('.uc-sub-bt[data-id=condominios]').click(); pa.wait_for_timeout(300)
            s = ler('condominios')
            r = [x for x in s['subs'] if x['id'] == 'sessoes-julgamento']
            caso('Condomínios › Sessões de Julgamento aparece apagada, com cadeado', r and not r[0]['on'] and r[0]['restrita'] and r[0]['cad'], s)
            card().locator('[data-uc=sub][data-id=condominios][data-sub=sessoes-julgamento]').click(); pa.wait_for_timeout(300)
            card().locator('[data-uc=salvar]').click()
            caso('liberar a sub-aba restrita pede a senha', F.esperar(pa, "!!document.getElementById('ar-senha')", 10000))
            foto(pa, 'subabas-02-senha')
            pa.fill('#ar-senha', F.SENHA); pa.click('#ar-liberar')
            ok2 = F.esperar(pa, "!document.getElementById('ar-senha') && !document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"] .uc-rodape')" % C, 20000)
            pa.wait_for_timeout(800); d = F.ler('users/' + C)
            caso('com a senha: grava Sessões de Julgamento junto com as comuns', ok2 and sorted((d.get('subtabs') or {}).get('condominios') or []) == ['consultar', 'notificacao', 'sessoes-julgamento'], d.get('subtabs'))
            s = ler('condominios')
            caso('cartão mostra "3/3" e a etiqueta da área restrita liberada', s['bt'] == '3/3' and pa.evaluate("(uid) => /Sess/.test((document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-tag.restrita') || {}).textContent || '')", C), s)

            # ---------- 5. tirar a aba esconde as sub-abas; Desfazer volta
            card().locator('.uc-chip[data-uc=aba][data-id=peticoes]').click(); pa.wait_for_timeout(300)
            s = ler('peticoes')
            caso('tirar a aba esconde o botão e as sub-abas', not s['on'] and s['bt'] is None and not s['painel'], s)
            card().locator('[data-uc=desfazer]').click(); pa.wait_for_timeout(300)
            s = ler('peticoes')
            caso('Desfazer: aba liberada de novo com "2/3"', s['on'] and s['bt'] == '2/3', s)

            # ---------- 6. teclado: Enter na sub-aba alterna e o foco continua nela
            card().locator('.uc-sub-bt[data-id=peticoes]').click(); pa.wait_for_timeout(300)
            if not ler('peticoes')['painel']:
                card().locator('.uc-sub-bt[data-id=peticoes]').click(); pa.wait_for_timeout(300)
            card().locator('[data-uc=sub][data-id=peticoes][data-sub=parecer]').focus(); pa.keyboard.press('Enter'); pa.wait_for_timeout(300)
            fo = pa.evaluate("(() => { const a = document.activeElement; return [a && a.dataset.uc, a && a.dataset.sub]; })()")
            caso('teclado: Enter liga a sub-aba e o foco continua nela', ler('peticoes')['subs'][1]['on'] and fo == ['sub', 'parecer'], fo)
            pa.evaluate("document.querySelector('#uc-grade .uc-card[data-uid=\"%s\"]').scrollIntoView({block: 'center'})" % C); pa.wait_for_timeout(300)
            foto(pa, 'subabas-03-escuro')

            # ---------- 7. tema claro
            pa.evaluate("window.__fbTrocarTema()"); pa.wait_for_timeout(900)
            claro = pa.evaluate("document.documentElement.getAttribute('data-theme')")
            cor = pa.evaluate("(uid) => { const b = document.querySelector('#uc-grade .uc-card[data-uid=\"' + uid + '\"] .uc-subs'); return b ? getComputedStyle(b).backgroundColor : ''; }", C)
            caso('tema claro: painel das sub-abas visível', claro == 'light' and cor not in ('', 'rgba(0, 0, 0, 0)'), [claro, cor])
            foto(pa, 'subabas-04-claro')
            pa.evaluate("window.__fbTrocarTema()")

            caso('sem erros de script', not erros, erros[:5])
            b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    falhas = [r for r in R if not r[1]]
    print('%d/%d' % (len(R) - len(falhas), len(R)))
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
