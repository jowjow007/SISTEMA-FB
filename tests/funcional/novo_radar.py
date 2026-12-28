# -*- coding: utf-8 -*-
"""Versão nova: Administração › Radar e urgência e o quadro Radar do Início (28/12/2026). Emulador, contas e dados fictícios.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_radar.py"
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
D = lambda n, f='%Y-%m-%d': time.strftime(f, time.localtime(time.time() + n * 86400))
def dados():
    reg = lambda t, n, r, tag='Prazo fatal': {'Tipo': 'Prazo', 'Título': t, 'Responsáveis': r, 'Data': D(n), 'Etiquetas': tag}
    F.gravar('astreaDiario/' + D(0), {'data': D(0), 'colunas': ['Tipo', 'Título', 'Responsáveis', 'Data', 'Etiquetas'], 'registros': [
        reg('Contestação fictícia', 0, 'Admin Fictício'), reg('Recurso fictício', 1, 'Membro Fictício'), reg('Réplica fictícia', 3, 'Admin Fictício'), reg('Longe fictício', 9, 'Admin Fictício'), reg('Sem etiqueta fictício', 0, 'Admin Fictício', '')]})
    F.gravar('emailsConferencia/e1', {'assunto': 'E-mail fictício velho', 'deNome': 'Fulano Fictício', 'status': 'pendente', 'responsavelEmail': 'membro@exemplo.test', 'recebidoEm': {'__ts__': D(-5, '%Y-%m-%dT12:00:00Z')}})
    F.gravar('emailsConferencia/e2', {'assunto': 'Respondido fictício', 'deNome': 'X', 'status': 'respondido', 'responsavelEmail': 'membro@exemplo.test', 'recebidoEm': {'__ts__': D(-5, '%Y-%m-%dT12:00:00Z')}})
    c = lambda i, t, **k: F.gravar('agTeste_casos/' + i, dict({'titulo': t, 'numero': '1' * 20, 'status': 'ativo', 'astrea': True}, **k))
    c('c1', 'Parado 70 fictício'); c('c2', 'Parado antigo fictício'); c('c3', 'Em dia fictício'); c('c4', 'Arquivado fictício', status='arquivado'); c('c5', 'Atendimento sem número', numero='')
    for i, (k, n) in enumerate([('c1', -70), ('c1', -100), ('c2', -400), ('c3', -5), ('c4', -90)]): F.gravar('agTeste_andamentos/h%d' % i, {'casoId': k, 'data': D(n) + 'T10:00', 'tipo': 'Andamento', 'txt': 'fictício'})
def regras():   # o emulador sobe sem regras (libera tudo): carrega as do repositório para conferir quem pode gravar
    import requests
    c = open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read()
    requests.put(F.FS + '/emulator/v1/projects/' + F.PROJ + ':securityRules', json={'rules': {'files': [{'name': 'firestore.rules', 'content': c}]}}).raise_for_status()
ITENS = "(re) => [...document.querySelectorAll('.rdr .rdr-lista li')].map(l => l.innerText.replace(/\\s+/g, ' '))"
def main():
    site = F.subir_site(); pedidos = []
    def sac(r):
        if r.request.method == 'OPTIONS': r.fulfill(status=204, headers={'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization'}); return
        if '/api/wa/esperando' not in r.request.url: r.abort(); return
        pedidos.append(1); r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'items': [{'id': 'x', 'nome': '<b>Cliente</b> Fictício', 'setor': 'Recepção', 'responsavel': None, 'desde': int((time.time() - 9 * 86400) * 1000)}]}))
    try:
        with sync_playwright() as p:
            U = NF.preparar(); regras(); dados(); x = F.ler('users/' + U['membro']); x['versaoNova'] = True; F.gravar('users/' + U['membro'], x); b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
            def entrar(email):
                ctx = F.novo_contexto(b); ctx.route(re.compile(r'.*/novo/tools/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>')); ctx.route(re.compile(r'https://portal-fb-whatsapp-dev.*'), sac)
                pg = F.entrar(ctx, email); pg.on('pageerror', lambda e: erros.append(str(e)[:200])); pg.set_viewport_size({'width': 1440, 'height': 1000}); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
                pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')", 30000)
                try: F.fechar_lembrete_diretoria(pg, 1500)
                except Exception: pass
                return pg
            pg = entrar('admin@exemplo.test'); F.esperar(pg, "(document.getElementById('vg-radar') || {innerText: ''}).innerText.includes('Cliente')", 20000)
            try: F.fechar_lembrete_diretoria(pg, 6000)
            except Exception: pass
            pg.wait_for_timeout(500); t = pg.inner_text('#vg-radar'); caso('Início: quadro Radar com prazos, e-mail e cliente, do mais urgente ao menos', 'Crítica: 3' in t and 'Alta: 1' in t and 'Média: 1' in t and t.index('Contestação') < t.index('Réplica'), t)
            caso('nome vindo do WhatsApp entra como texto, não como HTML', '<b>Cliente</b>' in t, t); caso('prazo longe e atividade sem etiqueta ficam fora', 'Longe' not in t and 'Sem etiqueta' not in t); foto(pg, 'radar-1-inicio')
            pg.evaluate("window.__fbPortal.selectTab('__admin__')"); pg.wait_for_timeout(1800)
            pg.set_default_timeout(8000); pg.wait_for_timeout(300); foto(pg, 'radar-0-adm'); pilula = lambda x: pg.locator('#gl-cab-ext [role=tab][title*="%s"], .rt-config-barra button[title*="%s"]' % (x, x)).locator('visible=true').first.click()
            pilula('Radar'); pg.wait_for_selector('.rdr [data-rdr="prazo.media"]', timeout=10000); pg.wait_for_timeout(1200)
            v = pg.evaluate("Object.fromEntries([...document.querySelectorAll('.rdr [data-rdr]')].map(i => [i.dataset.rdr, i.type === 'checkbox' ? i.checked : +i.value]))")
            caso('limites sugeridos: 3 dias, 60 dias e 4 horas úteis', v['prazo.media'] == 3 and v['parado.media'] == 60 and v['cliente.media'] == 4 and v['prazo.ligado'], v); foto(pg, 'radar-2-escuro')
            pg.click('text=Conferir processos parados'); F.esperar(pg, "[...document.querySelectorAll('.rdr-lista li')].some(l => l.innerText.includes('Parado antigo'))", 15000); l = pg.evaluate(ITENS); j = ' | '.join(l)
            caso('processos parados: 70 dias = média; mais de 180 = crítica; em dia, arquivado e sem número fora', 'Média Parado 70 fictício sem andamento há 70 dias' in j and 'Crítica Parado antigo fictício sem andamento há mais de 180 dias' in j and not any(x in j for x in ['Em dia', 'Arquivado', 'sem número']), l)
            caso('avisa de quando é o andamento mais novo', 'tem 5 dias' in pg.inner_text('.rdr'), pg.inner_text('.rdr')[-500:]); foto(pg, 'radar-3-parados')
            pg.fill('[data-rdr="prazo.media"]', '0'); pg.click('.rdr >> text="Salvar"'); pg.wait_for_timeout(400); caso('ordem trocada: avisa e não grava', 'Prazo fatal' in pg.inner_text('.rdr-msg') and F.ler('configPortal/radar') is None, pg.inner_text('.rdr-msg'))
            pg.fill('[data-rdr="prazo.media"]', '10'); pg.uncheck('[data-rdr="email.ligado"]'); pg.click('.rdr >> text="Salvar"'); F.esperar(pg, "document.querySelector('.rdr-msg').textContent.startsWith('Salvo')", 8000); g = F.ler('configPortal/radar')
            caso('grava só números', g['prazo']['media'] == 10 and g['email']['ligado'] is False and 'ictício' not in json.dumps(g, default=str, ensure_ascii=False), g); j = ' | '.join(pg.evaluate(ITENS)); caso('a lista muda na hora (prazo de 9 dias entra, e-mail sai)', 'Longe fictício' in j and 'E-mail fictício' not in j, j)
            pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')"); pg.wait_for_timeout(500); foto(pg, 'radar-4-claro')
            pilula('Webhooks')
            pg.wait_for_timeout(500); caso('as outras seções continuam como estavam', pg.locator('.rt-adm-pend').locator('visible=true').count() == 1 and pg.locator('.rdr').locator('visible=true').count() == 0)
            m = entrar('membro@exemplo.test'); F.esperar(m, "(document.getElementById('vg-radar') || {innerText: ''}).innerText.includes('Recurso')", 20000); t = m.inner_text('#vg-radar')
            caso('membro: só os prazos dele, com os limites salvos', 'Contestação' not in t and 'Longe' not in t and 'E-mail fictício' not in t, t); m.goto(F.BASE + '/novo/index.html#admin'); m.wait_for_timeout(1500); caso('membro não abre a Administração', m.locator('.rdr').locator('visible=true').count() == 0)
            r = m.evaluate("firebase.firestore().collection('configPortal').doc('radar').set({x: 1}).then(() => 'gravou', e => e.code)"); caso('membro não muda os limites', r == 'permission-denied', r)
            caso('sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
main()
