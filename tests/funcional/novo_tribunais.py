# -*- coding: utf-8 -*-
"""Versão nova: Administração › Tribunais e o uso na Agenda (28/12/2026). Emulador, contas e dados fictícios; DJEN e DataJud simulados.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_tribunais.py"
"""
import importlib.util, json, os, re, sys, time
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
def mod(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = mod('func', 'funcional.py'); NF = mod('nf', 'novo_fotos.py')
FOTOS = os.environ.get('FOTOS', ''); R = []
def caso(n, ok, d=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ((' — ' + str(d)[:500]) if d and not ok else '')); sys.stdout.flush()
def foto(pg, n):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
def main():
    site = F.subir_site(); djen = []; dj = []
    H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
    def r_djen(r): djen.append(r.request.url); r.fulfill(status=200, content_type='application/json', headers=H, body=json.dumps({'items': [{'id': 1}, {'id': 2}] if 'numeroOab=163443' in r.request.url else []}))
    def r_dj(r):
        if r.request.method == 'OPTIONS': r.fulfill(status=204, headers=H); return
        dj.append(r.request.post_data); r.fulfill(status=200, content_type='application/json', headers=H, body=json.dumps({'encontrado': True, 'tribunal': 'TJMG', 'classe': 'Ação fictícia', 'graus': [], 'movimentos': [{'data': '2026-12-01T10:00:00Z', 'nome': 'Juntada fictícia'}]}))
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            for i, (n, s) in enumerate([('00000010120268130001', 'ativo'), ('00000020220268130001', 'ativo'), ('00000030320265030001', 'ativo'), ('00000040420268050001', 'ativo'), ('00000050520268130001', 'arquivado'), ('123', 'ativo')]):
                F.gravar('agTeste_casos/c%d' % i, {'tipo': 'processo', 'titulo': 'Processo fictício %d' % i, 'numero': n, 'status': s, 'clientes': [], 'etiquetas': [], 'tribunal': '', 'orgao': '', 'fase': 'Inicial', 'area': 'Cível', 'contraria': '', 'responsavel': U['admin']})
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []; ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'.*/novo/tools/(?!agenda-teste).*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>')); ctx.route(re.compile(r'https://comunicaapi\.pje\.jus\.br.*'), r_djen); ctx.route(re.compile(r'https://portal-fb-datajud.*'), r_dj); ctx.route(re.compile(r'https://portal-fb-whatsapp-dev.*'), lambda r: r.abort())
            pg = F.entrar(ctx, 'admin@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)[:200])); pg.set_viewport_size({'width': 1440, 'height': 1000}); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')", 30000); pg.set_default_timeout(8000)
            u = pg.evaluate("""() => ({l: FBTribunais.limpar({oabs: [{num: '0163.443', uf: 'MG'}, {num: '163443', uf: 'MG'}, {num: '1', uf: 'XX'}, {num: '<b>', uf: 'SP'}], links: {tjmg: 'javascript:alert(1)', tjba: 'http://x.test', tjgo: 'https://a:b@x.test', tjrj: 'https://ok.test/'}}),
                t: ['00000010120268130001', '00000010120265030001', '00000010120264060001', '00000010120268070001', '00000010120261000001', '1'].map(FBTribunais.tribunalDe)})""")
            caso('limpeza: OAB repetida ou inválida e endereço que não é https ficam fora', u['l']['oabs'] == [{'num': '163443', 'uf': 'MG', 'nome': ''}] and u['l']['links']['tjmg'].startswith('https://pje.tjmg') and 'tjba' not in u['l']['links'] and 'tjgo' not in u['l']['links'] and u['l']['links']['tjrj'] == 'https://ok.test/', u['l'])
            caso('tribunal pelo número do processo', u['t'] == ['tjmg', 'trt3', 'trf6', 'tjdft', 'stf', None], u['t'])
            try: F.fechar_lembrete_diretoria(pg, 6000)
            except Exception: pass
            pg.evaluate("window.__fbPortal.selectTab('__admin__')"); pg.wait_for_timeout(1800)
            pg.locator('#gl-cab-ext [role=tab][title*="Tribunais"], .rt-config-barra button[title*="Tribunais"], #gl-cab-ext [role=tab][title*="OABs"], .rt-config-barra button[title*="OABs"]').locator('visible=true').first.click()
            pg.wait_for_selector('.rdr [data-trb="num"]'); pg.wait_for_timeout(500)
            caso('sem configuração, vem a OAB que a Agenda já usava', pg.input_value('.rdr [data-trb="num"]') == '163443')
            pg.locator('.trb-oab >> text="Testar"').click(); F.esperar(pg, "document.querySelector('.trb-oab .rdr-msg').textContent.includes('2 publicações')", 8000); caso('testar no DJEN mostra o total', 'ufOab=MG' in djen[-1], djen)
            pg.click('text="Incluir OAB"'); pg.locator('[data-trb="num"]').nth(1).fill('163.443'); pg.locator('.rdr section >> text="Salvar"').first.click(); caso('OAB repetida: avisa e não grava', 'repetida' in pg.inner_text('.rdr section:first-child') and F.ler('configPortal/tribunais') is None)
            pg.locator('[data-trb="num"]').nth(1).fill('99.001'); pg.locator('.trb-oab select').nth(1).select_option('GO'); pg.locator('.trb-nome').nth(1).fill('Advogado Fictício'); pg.locator('.rdr section >> text="Salvar"').first.click()
            F.esperar(pg, "document.querySelector('.rdr section').innerText.includes('Salvo.')", 8000); g = F.ler('configPortal/tribunais'); caso('grava as duas OABs', [(o['num'], o['uf']) for o in g['oabs']] == [('163443', 'MG'), ('99001', 'GO')], g)
            pg.fill('.trb-cnj', '123'); pg.locator('.rdr section:nth-child(2) >> text="Testar"').click(); caso('DataJud: número incompleto não consulta', '20 dígitos' in pg.inner_text('.rdr section:nth-child(2)') and not dj)
            pg.fill('.trb-cnj', '0000001-01.2026.8.13.0001'); pg.locator('.rdr section:nth-child(2) >> text="Testar"').click(); F.esperar(pg, "document.querySelector('.rdr section:nth-child(2)').innerText.includes('Funcionou: TJMG')", 8000); caso('DataJud: testa e mostra o resultado', True)
            pg.click('text="Contar os processos"'); F.esperar(pg, "document.querySelector('.rdr').innerText.includes('5 processos ativos')", 8000); l = pg.evaluate("[...document.querySelectorAll('.trb-sites tr')].slice(1).map(t => t.cells[0].textContent + t.cells[1].textContent)")
            caso('conta os processos por tribunal, sem os arquivados', l[0] == 'TJMG2' and 'TRT31' in l and 'TJBA1' in l and '1 sem número' in pg.inner_text('.rdr'), l)
            foto(pg, 'trib-1-escuro'); pg.locator('.trb-sites').scroll_into_view_if_needed(); pg.wait_for_timeout(300); foto(pg, 'trib-2-sites')
            pg.fill('[data-trb="link.tjba"]', 'http://inseguro.test'); s3 = pg.locator('.rdr section:nth-child(3) >> text="Salvar"'); s3.click(); caso('endereço sem https: avisa e não grava', 'https://' in pg.inner_text('.rdr section:nth-child(3)') and 'links' not in F.ler('configPortal/tribunais'))
            pg.fill('[data-trb="link.tjba"]', ''); pg.fill('[data-trb="link.tjmg"]', 'https://tribunal.exemplo.test/entrar'); s3.click(); F.esperar(pg, "document.querySelector('.rdr section:nth-child(3)').innerText.includes('Salvo.')", 8000)
            g = F.ler('configPortal/tribunais'); caso('grava o endereço e mantém as OABs', g['links']['tjmg'] == 'https://tribunal.exemplo.test/entrar' and len(g['oabs']) == 2, g)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')"); pg.evaluate("document.querySelector('.rdr section').scrollIntoView()"); pg.wait_for_timeout(500); foto(pg, 'trib-3-claro')
            # Agenda: usa a lista de OABs e mostra o site do tribunal no processo
            ag = ctx.new_page(); ag.on('pageerror', lambda e: erros.append('agenda: ' + str(e)[:200])); ag.goto(F.BASE + '/novo/tools/agenda-teste/index.html'); F.esperar(ag, "!!window.__agenda && (__agenda.D().casos || []).some(c => c.id === 'c0')", 20000); ag.wait_for_timeout(800); ag.evaluate("__agenda.irPara('publicacoes')"); ag.wait_for_selector('#pb-buscar'); antes = len(djen); ag.click('#pb-buscar'); t = ag.inner_text('#dj-st >> xpath=..'); ag.click('#dj-ok'); F.esperar(ag, "!document.getElementById('dj-ok')", 15000)
            caso('Agenda: a busca no DJEN usa as duas OABs', '163.443/MG' in t and '99.001/GO' in t and any('numeroOab=99001&ufOab=GO' in u for u in djen[antes:]) and any('numeroOab=163443&ufOab=MG' in u for u in djen[antes:]), (t, djen[antes:]))
            ag.evaluate("__agenda.abrirCaso('c0')"); ag.click('[data-ab="cnj"]'); F.esperar(ag, "!!document.getElementById('k-cnj-site')", 10000)
            caso('Agenda: o processo mostra o link do tribunal', ag.get_attribute('#k-cnj-site', 'href') == 'https://tribunal.exemplo.test/entrar' and 'noopener' in ag.get_attribute('#k-cnj-site', 'rel')); foto(ag, 'trib-4-agenda')
            caso('sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
main()
