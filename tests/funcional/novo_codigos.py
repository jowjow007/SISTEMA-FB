# -*- coding: utf-8 -*-
"""Códigos de acesso (/novo/tools/codigos): tela e worker.js de verdade, contra os emuladores, com contas e chaves fictícias.
A câmera do navegador é falsa e mostra tests/worker-codigos/qr-ficticio.mjpeg (exportação inventada do Google Authenticator).

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_codigos.py"
Fotos em FOTOS=<pasta> (opcional).
"""
import importlib.util, os, subprocess, sys, time, urllib.request, urllib.error
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(os.path.dirname(T), 'worker-codigos')
s = importlib.util.spec_from_file_location('v420', os.path.join(T, 'novo_v420.py')); V = importlib.util.module_from_spec(s); s.loader.exec_module(V)
F, caso, foto = V.F, V.caso, V.foto
API, PORTA = 'https://portal-fb-codigos.jowjow07.workers.dev', os.environ.get('CODIGOS_PORTA', '8783')
PAG = '/novo/tools/codigos/index.html'
fora_do_ar = [False]

def ligar(ctx):
    def rota(r):
        q = r.request; cors = {'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type'}
        if fora_do_ar[0]: return r.abort()
        if q.method == 'OPTIONS': return r.fulfill(status=204, headers=cors)
        p = urllib.request.Request(q.url.replace(API, 'http://127.0.0.1:' + PORTA), method=q.method, data=q.post_data_buffer, headers={'authorization': q.headers.get('authorization', '')})
        try: x = urllib.request.urlopen(p); st = x.status
        except urllib.error.HTTPError as e: x = e; st = e.code
        r.fulfill(status=st, headers=dict(cors, **{'content-type': 'application/json'}), body=x.read())
    ctx.route(API + '/**', rota)

def liberar(q, senha=None):
    q.fill('#senha', senha or F.SENHA); q.click('#liberar')

def main():
    F.subir_site()
    srv = subprocess.Popen(['node', os.path.join(W, 'servidor-local.mjs'), PORTA, F.FS_PORTA], stdout=subprocess.PIPE, text=True); srv.stdout.readline()
    try:
        with sync_playwright() as p:
            U = V.NF.preparar()
            F.gravar('tabs/codigos-teste', {'label': 'Códigos de acesso', 'url': 'tools/codigos/index.html', 'order': 99})
            for k in ('admin', 'membro'):
                d = F.ler('users/' + U[k]); d['tabs'] = (d.get('tabs') or []) + ['codigos-teste']; F.gravar('users/' + U[k], d)
            b = p.chromium.launch(args=F.ARGS_NAVEGADOR + ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + os.path.join(W, 'qr-ficticio.mjpeg')])
            ctx = F.novo_contexto(b); ligar(ctx); ctx.grant_permissions(['clipboard-read', 'clipboard-write', 'camera'], origin=F.BASE)
            pg = V.abrir_novo(ctx, 'admin@exemplo.test'); V.abrir_pasta(pg, 'codigos'); q = V.quadro(pg, 'codigos')
            q.wait_for_selector('#tranca:visible'); caso('abre trancada dentro do portal novo', not q.is_visible('#aberto')); foto(pg, 's1-senha')
            liberar(q, 'errada-123'); q.wait_for_function("document.getElementById('senha-erro').textContent"); caso('senha errada não libera', 'incorreta' in q.inner_text('#senha-erro') and not q.is_visible('#aberto'), q.inner_text('#senha-erro'))
            liberar(q); q.wait_for_selector('#aberto:visible'); caso('senha do portal libera; ainda sem sistemas', 'Nenhum sistema cadastrado' in q.inner_text('#grade'))

            q.click('#novo'); q.click('#i-camera'); q.wait_for_selector('#i-lista li', timeout=20000); foto(pg, 's2-qr')
            v = q.evaluate("[...document.querySelectorAll('#i-lista li')].map(l => [...l.querySelectorAll('input')].map(i => i.type === 'checkbox' ? i.checked : i.value))")
            caso('QR lido pela câmera: nomes certos e contador recusado', v == [[True, 'PJe Fictício', 'titular1@exemplo.test'], [True, 'Outro', 'titular2@exemplo.test'], [False, 'HOTP Fictício (tipo não aceito)', 'contador']], v)
            caso('câmera desligada depois de ler', q.evaluate("document.getElementById('i-video').srcObject === null"))
            q.click('#n-salvar'); q.wait_for_selector('.card'); caso('2 sistemas cadastrados', q.locator('.card').count() == 2)
            q.click('#novo'); q.click('#i-digitar'); q.fill('#i-chave', 'abc'); q.click('#i-manual button'); caso('chave digitada inválida é recusada', 'inválida' in q.inner_text('#i-aviso'))
            q.fill('#i-chave', 'gezd gnbv gy3t qojq gezd gnbv gy3t qojq'); q.click('#i-manual button'); q.click('#n-salvar'); caso('exige nome e titular', 'Preencha' in q.inner_text('#i-erro'))
            q.locator('#i-lista input').nth(1).fill('<b>Digitado</b>'); q.locator('#i-lista input').nth(2).fill('Fulano'); q.click('#n-salvar')
            q.wait_for_function("document.querySelectorAll('.card').length === 3"); caso('chave digitada cadastrada (texto não vira HTML)', q.locator('.card h2 b').count() == 0)

            q.click('#aba-acesso'); q.wait_for_selector('#t-acesso input'); cab = q.inner_text('#t-acesso thead')
            caso('lista a equipe, sem cliente nem admin', 'liente' not in cab and 'Admin' not in cab, cab); foto(pg, 's4-acesso')
            q.locator('#t-acesso tr', has_text='PJe Fictício').locator('input[data-p="%s"]' % U['membro']).check(); pg.wait_for_timeout(600)
            q.locator('#t-acesso tr', has_text='Digitado').locator('[data-editar]').click(); q.fill('#e-nome', 'Renomeado'); q.click('#f-editar .primary'); q.wait_for_function("document.getElementById('t-acesso').innerText.includes('Renomeado')"); caso('renomear', True)
            q.locator('#t-acesso tr', has_text='Renomeado').locator('[data-editar]').click(); q.click('#e-excluir'); q.wait_for_function("!document.getElementById('t-acesso').innerText.includes('Renomeado') && document.querySelector('#t-acesso input')"); caso('excluir', True)
            q.click('#aba-codigos')
            c = q.locator('.card', has_text='PJe Fictício'); c.locator('.btn').click(); q.wait_for_selector('.cod:not(.oculto)')
            cod = c.locator('.cod').inner_text().replace(' ', '')
            certo = q.evaluate("""async () => { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode('12345678901234567890'), {name:'HMAC',hash:'SHA-1'}, false, ['sign']);
              const f = async n => { const m = new DataView(new ArrayBuffer(8)); m.setUint32(4, n); const h = new DataView(await crypto.subtle.sign('HMAC', k, m.buffer)); return String((h.getUint32(h.getUint8(19) & 15) & 0x7fffffff) % 1e6).padStart(6, '0'); };
              const n = Math.floor(Date.now() / 30000); return [await f(n), await f(n - 1)]; }""")
            caso('código certo na tela', cod in certo, [cod, certo]); c.locator('.btn').click(); pg.wait_for_timeout(400)
            caso('copiar', q.evaluate('navigator.clipboard.readText()').isdigit() and 'Copiado' in c.locator('.nota').inner_text(), c.locator('.nota').inner_text()); foto(pg, 's3-codigos')
            visto = time.time()   # as esperas abaixo correm enquanto as outras contas são testadas
            def sem_trava(r):   # até a troca de 28/12 o /novo/ devolve quem não é admin ao portal atual
                x = r.fetch(); r.fulfill(response=x, body=x.text().replace("d.data().role !== 'admin'", 'false'))
            def conta(email):
                x = b.new_context(viewport={'width': 390, 'height': 800}, service_workers='block'); ligar(x); x.route('**/novo/assets/ds-teste.js*', sem_trava)
                m = F.entrar(x, email); m.goto(F.BASE + PAG); return m
            cl = conta('cliente@exemplo.test'); cl.wait_for_timeout(3000); caso('cliente recusado pelo servidor', not cl.is_visible('#app') and 'só para a equipe' in cl.inner_text('#fora'), cl.inner_text('#fora')); foto(cl, 's7-cliente')
            pg.wait_for_timeout(max(0, 31000 - (time.time() - visto) * 1000)); n = c.locator('.cod').inner_text().replace(' ', ''); caso('troca sozinho em 30 s', n.isdigit() and n != cod, [cod, n])
            m = conta('membro@exemplo.test'); m.wait_for_selector('#tranca:visible'); liberar(m); m.wait_for_selector('.card')
            caso('membro vê só o liberado, sem as partes do admin', m.locator('.card').count() == 1 and not m.is_visible('#abas') and not m.is_visible('#novo'))
            m.locator('.card .btn').click(); m.wait_for_selector('.cod:not(.oculto)'); caso('membro pega o código no celular, sem rolagem lateral', m.evaluate('document.documentElement.scrollWidth <= innerWidth')); foto(m, 's6-celular')
            m.click('#trancar'); caso('bloquear agora', m.is_visible('#tranca') and not m.is_visible('#aberto')); m.wait_for_timeout(600); m.reload(); m.wait_for_selector('#tranca:visible'); caso('continua trancado ao recarregar', not m.is_visible('#aberto'))
            pg.wait_for_timeout(max(0, 62000 - (time.time() - visto) * 1000)); caso('some depois de 1 minuto', q.locator('.cod:not(.oculto)').count() == 0)
            q.click('#aba-registro'); q.wait_for_selector('#t-registro tbody tr:nth-child(5)'); t = q.inner_text('#t-registro'); foto(pg, 's5-registro')
            caso('registro: pegou (1 vez cada pessoa), cadastrou, liberou, renomeou, excluiu', t.count('Pegou') == 2 and all(x in t for x in ('Cadastrou', 'Liberou para', 'Renomeou', 'Excluiu')) and cod not in t.replace(' ', ''), t)
            fora_do_ar[0] = True; m.reload(); m.wait_for_function("document.getElementById('fora-txt').textContent.includes('celular do escritório')"); caso('servidor fora do ar: manda usar o celular', True)
            sobra = [u for u in F.pedidos_producao if '.workers.dev/' not in u]   # workers.dev: interceptado aqui ou bloqueado no navegador de teste
            caso('nada foi para a produção', not sobra, sobra)
            b.close()
    finally: srv.kill()

main(); ok = sum(1 for r in V.R if r[1]); print(f'{ok}/{len(V.R)}'); sys.exit(0 if ok == len(V.R) else 1)
