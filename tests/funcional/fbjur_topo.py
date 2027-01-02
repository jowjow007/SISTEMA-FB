# -*- coding: utf-8 -*-
"""F&B-Jur v477: tudo na linha do título, filtro sem quem já saiu, transferência pelo administrador, comentários com foto e anexos.
Dados fictícios; o armazenamento (Worker) é simulado. FOTOS=pasta"""
import io, os, json, importlib.util
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('rl', os.path.join(AQUI, 'relevo.py')); R = importlib.util.module_from_spec(spec); spec.loader.exec_module(R); F, N, S, ok, iso = R.F, R.N, R.S, R.ok, R.iso
PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
def main():
    F.subir_site(); erros = []; enviados = []
    with sync_playwright() as p:
        U = N.preparar(); R.semear(U); eu, ana = U['admin'], U['membro']
        F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
        u = F.ler('users/' + ana); u.update({'acesso': 'ativo', 'role': 'membro', 'displayName': 'Ana Fictícia', 'tabs': ['agenda-teste', 'arquivos']}); F.gravar('users/' + ana, u)
        F.gravar('perfis/' + ana, {'displayName': 'Ana Fictícia', 'photoBase64': PNG})
        F.gravar('users/uBia', {'email': 'bia@exemplo.test', 'displayName': 'Bia Saiu', 'role': 'membro', 'tabs': [], 'acesso': 'bloqueado'}); F.gravar('perfis/uBia', {'displayName': 'Bia Saiu'})
        F.gravar('users/uCaio', {'email': 'caio@exemplo.test', 'displayName': 'Caio Semtarefa', 'role': 'membro', 'tabs': ['agenda-teste'], 'acesso': 'ativo'}); F.gravar('perfis/uCaio', {'displayName': 'Caio Semtarefa'})
        F.gravar('agTeste_config/geral', {'membros': {eu: 'admin', ana: 'advogado', 'uBia': 'assistente', 'uCaio': 'assistente'}, 'etiquetas': [], 'djenAtualizadoEm': '', 'desligados': [{'id': 'd1', 'nome': 'Davi Antigo', 'ids': ['ex:Davi Antigo']}]})
        F.gravar('agTeste_clientes/c1', {'nome': 'Cliente Exemplo B', 'seq': 7, 'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'})
        k = F.ler('agTeste_casos/k1'); k.update({'clientes': ['c1'], 'status': 'ativo', 'numero': '', 'criadoEm': '2026-01-02T10:00:00Z'}); F.gravar('agTeste_casos/k1', k)
        F.gravar('agTeste_casos/k2', dict(k, titulo='Processo da Bia', responsavel='uBia'))
        base = F.ler('agTeste_atividades/a2')
        F.gravar('agTeste_atividades/b1', dict(base, titulo='Tarefa da Bia', responsavel='uBia'))
        F.gravar('agTeste_atividades/b2', dict(base, titulo='Tarefa antiga do Davi', responsavel='ex:Davi Antigo', concluida=True, concluidaEm=iso(0) + 'T12:00:00Z'))
        F.gravar('agTeste_atividades/a2', dict(base, comentarios=[{'id': 'm1', 'uid': ana, 'em': iso(-1) + 'T12:00:00Z', 'txt': 'Já conferi a procuração.'}, {'id': 'm2', 'uid': 'ex:Davi Antigo', 'em': iso(-1) + 'T13:00:00Z', 'txt': 'Falta o comprovante.'}]))
        F.gravar('arquivos/x1', {'chave': 'c/c1/k1/outros/20261201-100000-abcdef-contrato.pdf', 'nome': 'contrato.pdf', 'tamanho': 123456, 'tipo': 'application/pdf', 'clienteId': 'c1', 'clienteNome': 'Cliente Exemplo B', 'casoId': 'k1', 'casoTitulo': 'Cliente Exemplo B x Loja Fictícia',
            'categoria': 'outros', 'obs': '', 'enviadoPor': ana, 'enviadoPorNome': 'Ana', 'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'}, 'excluido': False, 'origem': 'portal', 'pasta': 'PROVAS'})
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
        def worker(r):
            q = r.request; H = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
            if q.method == 'OPTIONS': return r.fulfill(status=204, headers=H)
            if '/enviar' in q.url:
                enviados.append(q.url)
                if 'falha' in q.url: return r.fulfill(status=500, headers=H, json={'error': 'Falha simulada'})
                return r.fulfill(headers=H, json={'tamanho': 11})
            if '/link' in q.url: return r.fulfill(headers=H, json={'url': PNG})
            r.fulfill(headers=H, json={'ok': True})
        ctx.route('**/portal-fb-arquivos.jowjow07.workers.dev/**', worker)
        pg = F.entrar(ctx, 'admin@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.evaluate("localStorage.setItem('fb-portal-theme','light')"); pg.set_viewport_size({'width': 1440, 'height': 860})
        pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2000)
        for f in (lambda: F.dar_ciencia(pg), lambda: F.fechar_lembrete_diretoria(pg, 2000)):
            try: f()
            except Exception: pass
        pg.evaluate("document.querySelectorAll('.modal-backdrop.show').forEach(x=>x.classList.remove('show'));const c=document.getElementById('cel-backdrop');if(c)c.remove()")
        pg.evaluate("window.__fbPortal.selectTab('agenda-teste')"); pg.wait_for_function("()=>{const f=window.__fbPortal.quadro('agenda-teste');return f&&f.contentWindow.__fbjur&&f.contentWindow.__fbjur.PRONTO}", timeout=30000); pg.wait_for_timeout(1200)
        Q = pg.evaluate_handle("window.__fbPortal.quadro('agenda-teste')").as_element().content_frame(); foto = lambda n: pg.screenshot(path=os.path.join(S, n + '.png'))
        ok('balança no ícone do F&B-Jur', pg.evaluate("window.__fbGlass.icone('agenda-teste','F&B-Jur')==='scale'&&window.__fbGlass.iconeNome('F&B-Jur')==='scale'"))
        print('\n[linha do título]', flush=True)
        for w in (1920, 1536, 1440, 1366, 1280):
            pg.set_viewport_size({'width': w, 'height': 860}); pg.wait_for_timeout(700)
            for sub in ('clientes', 'processos', 'publicacoes', 'relatorios', 'agenda'):
                Q.evaluate("(s)=>__agenda.irPara(s)", sub); pg.wait_for_timeout(450)
                m = pg.evaluate("""()=>{const f=__fbPortal.quadro('agenda-teste'),d=f.contentDocument,fr=f.getBoundingClientRect(),t=d.querySelector('#pag > .topo'),e=document.getElementById('gl-cab-ext').getBoundingClientRect(),h=document.getElementById('gl-cab-tit').getBoundingClientRect();
                  const bs=[...t.querySelectorAll('button,input')].map(x=>x.getBoundingClientRect()).filter(r=>r.width>1);const c=d.querySelector('#pag .linha,#pag .tab-linha,#pag .lista-cab,#pag .tab-cab');
                  return {enc:f.classList.contains('gl-enc-q'),curto:d.documentElement.className,ic:document.getElementById('gl-cab').className,sobra:Math.round(Math.min(...bs.map(r=>r.left))+fr.left-e.right),dir:Math.round(fr.width-Math.max(...bs.map(r=>r.right))),alt:Math.round(Math.max(...bs.map(r=>r.bottom))-Math.min(...bs.map(r=>r.top))),meio:Math.round(bs[0].top+bs[0].height/2+fr.top-h.top-h.height/2),lista:c?Math.round(c.getBoundingClientRect().top+fr.top):0,larg:d.documentElement.scrollWidth-d.documentElement.clientWidth}}""")
                bom = (m['enc'] and m['sobra'] >= 6 and m['dir'] >= 0 and m['alt'] <= 46 and abs(m['meio']) <= 4) or (not m['enc'] and sub in ('publicacoes', 'relatorios'))
                ok(f'{w} {sub}: uma linha só', bom and m['larg'] <= 0, m); print('      ', 'encaixou' if m['enc'] else 'duas linhas', 'curto' if 'gl-curto' in m['curto'] else '', 'icones' if 'gl-enc-ic' in m['ic'] else '', 'lista em', m['lista'], flush=True)
                if sub in ('agenda', 'processos') and w in (1920, 1440, 1366): foto(f'{sub}-{w}')
        pg.set_viewport_size({'width': 1440, 'height': 860}); pg.wait_for_timeout(700)
        Q.click('#f-periodo'); ok('período abre do cabeçalho da lista', Q.locator('.menu [data-p="hoje"]').count() == 1); Q.evaluate("document.body.click()")
        print(pg.evaluate("""()=>['#gl-cab','.gl-cab-pagina','.gl-cab-txt','.gl-h1linha','#gl-cab-tit','#gl-cab-ext'].map(s=>{const e=document.querySelector(s.startsWith('.')?'#gl-cab '+s:s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return [s,r.y,r.height,c.padding,c.margin,c.lineHeight].join(' ')}).join('\\n')"""), flush=True)
        print('\n[filtro de pessoas]', flush=True)
        Q.click('#f-resp'); t = Q.inner_text('.menu'); foto('filtro')
        ok('a concluir: Ana sim; Davi, Caio e "Já saíram" não', 'Ana Fictícia' in t and 'Davi' not in t and 'Caio' not in t and 'já saíram' not in t.lower(), t)
        ok('administrador vê o que falta transferir', '1 pessoa que já saiu ainda tem 1 atividade' in t, t)
        Q.click('#pp-saidas'); Q.wait_for_selector('#ts-l [data-ts]'); Q.click('#ts-l [data-ts]'); Q.wait_for_selector('.fbs select[data-t="*"]', timeout=10000); foto('transferir')
        Q.select_option('.fbs select[data-t="*"]', ana); Q.click('.fbs .fbs-ok'); F.ate(lambda: F.ler('agTeste_atividades/b1')['responsavel'] == ana); pg.wait_for_timeout(2500)
        ok('tarefa e processo foram para a Ana', F.ler('agTeste_atividades/b1')['responsavel'] == ana and F.ler('agTeste_casos/k2')['responsavel'] == ana)
        c = F.ler('agTeste_config/geral'); ok('Bia fora da equipe e marcada', 'uBia' not in c['membros'] and any(x.get('inativo') and 'uBia' in x['ids'] for x in c['desligados']), c)
        ok('lista ficou vazia', 'Tudo transferido' in Q.inner_text('#ts-l'), Q.inner_text('#ts-l')); Q.click('#ts-x')
        Q.click('#f-resp'); t = Q.inner_text('.menu'); ok('Bia saiu do filtro', 'Bia' not in t, t); Q.click('#pp-c')
        Q.click('#f-status'); Q.click('.menu input[value="todas"]'); Q.click('#st-ok'); Q.wait_for_timeout(900); Q.click('#f-resp'); t = Q.inner_text('.menu')
        ok('em Todas: Bia e Davi em "Já saíram"', 'Bia Saiu' in t.split('JÁ SAÍRAM')[-1] and 'Davi Antigo' in t.split('JÁ SAÍRAM')[-1], [t, Q.evaluate("[...document.querySelectorAll('.menu [data-pessoa]')].map(x=>x.dataset.pessoa)"), F.ler('agTeste_config/geral')['desligados']])
        Q.evaluate("document.querySelectorAll('.menu [data-pessoa]').forEach(c=>c.checked=c.parentElement.textContent.includes('Davi'))"); Q.click('#pp-ok'); ok('filtra pelo Davi', 'Tarefa antiga do Davi' in Q.inner_text('#principal'))
        Q.click('#f-status'); Q.click('.menu input[value="abertas"]'); Q.click('#st-ok'); Q.wait_for_timeout(500); ok('voltando para a concluir, tira o Davi do filtro', 'Davi' not in Q.inner_text('#f-resp'), Q.inner_text('#f-resp'))
        print('\n[comentários]', flush=True)
        Q.evaluate("__agenda.abrirDetalhe('a2')"); pg.wait_for_timeout(500)
        if not Q.locator('.coms').count(): Q.click('#fundo-det .abas button:has-text("oment")')
        Q.wait_for_selector('.coms .cm'); pg.wait_for_timeout(900)
        v = Q.evaluate("()=>{const c=document.querySelector('.coms .cm'),b=c.querySelector('.q b'),g=getComputedStyle;return {foto:c.querySelector('.cm-av').style.backgroundImage.startsWith('url(\"data:image'),peso:g(b).fontWeight,nome:parseFloat(g(b).fontSize),txt:parseFloat(g(c.querySelector('.cm-t')).fontSize),ini:document.querySelectorAll('.cm-av')[1].textContent,raio:g(c.querySelector('.cm-av')).borderRadius}}")
        ok('foto redonda, nome em negrito e maior; sem foto, iniciais', v['foto'] and int(v['peso']) >= 700 and v['nome'] > v['txt'] and v['ini'] == 'DA' and v['raio'] == '50%', v)
        ok('título fica atrás da janela', 'gl-enc-sob' in pg.evaluate("document.getElementById('gl-cab').className"))
        Q.fill('[data-cm-txt="a2"]', 'Segue o documento'); Q.click('[data-cm-clip="a2"]')
        with pg.expect_file_chooser() as fc: Q.click('.menu [data-v="pc"]')
        fc.value.set_files([{'name': 'falha.pdf', 'mimeType': 'application/pdf', 'buffer': b'%PDF-falha'}]); Q.wait_for_selector('.cm-anx:has-text("falha.pdf")')
        ok('texto digitado continua', Q.input_value('[data-cm-txt="a2"]') == 'Segue o documento'); Q.click('[data-cm-env="a2"]'); pg.wait_for_timeout(1500)
        ok('envio que falha não grava e mantém o rascunho', len(F.ler('agTeste_atividades/a2')['comentarios']) == 2 and Q.input_value('[data-cm-txt="a2"]') == 'Segue o documento' and Q.locator('[data-cm-tira]').count() == 1)
        Q.click('[data-cm-tira]'); Q.click('[data-cm-clip="a2"]')
        with pg.expect_file_chooser() as fc: Q.click('.menu [data-v="pc"]')
        fc.value.set_files([{'name': 'recibo.png', 'mimeType': 'image/png', 'buffer': b'arquivo0001'}]); Q.wait_for_selector('.cm-anx:has-text("recibo.png")')
        Q.click('[data-cm-clip="a2"]'); Q.click('.menu [data-v="sis"]'); Q.wait_for_selector('#ax-l [data-ax]'); foto('sistema'); Q.fill('#ax-q', 'contr'); Q.click('#ax-l [data-ax]'); Q.click('#ax-ok'); pg.wait_for_timeout(300); foto('rascunho')
        Q.click('[data-cm-env="a2"]'); F.ate(lambda: len(F.ler('agTeste_atividades/a2')['comentarios']) == 3); pg.wait_for_timeout(900)
        cm = F.ler('agTeste_atividades/a2')['comentarios'][-1]; ok('comentário com os dois anexos', cm['txt'] == 'Segue o documento' and [x['nome'] for x in cm['anexos']] == ['recibo.png', 'contrato.pdf'], cm)
        fx = F.ler('arquivos/' + cm['anexos'][0]['arq']); ok('guardado na pasta do processo, na aba Arquivos', fx['clienteId'] == 'c1' and fx['casoId'] == 'k1' and fx['pasta'] == 'Anexos dos comentários' and fx['enviadoPor'] == eu, fx)
        foto('comentarios'); Q.click('[data-anx-n="recibo.png"]'); Q.wait_for_selector('.ax-img'); ok('abre o anexo na tela', True); Q.click('#av-x')
        pg.evaluate("document.documentElement.setAttribute('data-theme','dark')"); pg.wait_for_timeout(600); foto('comentarios-escuro'); pg.evaluate("document.documentElement.setAttribute('data-theme','light')")
        pg.set_viewport_size({'width': 390, 'height': 800}); pg.wait_for_timeout(1500); ok('celular: solta o encaixe', not pg.evaluate("__fbPortal.quadro('agenda-teste').classList.contains('gl-enc-q')")); Q.evaluate("__agenda.abrirDetalhe('a2')"); pg.wait_for_timeout(1200)
        if Q.locator('.mfb-cm').count(): Q.locator('.mfb-cm').first.scroll_into_view_if_needed(); pg.wait_for_timeout(400)
        ok('celular: foto, anexos e clipe', Q.locator('.mfb-cm [data-foto]').count() == 3 and Q.locator('.mfb-cm [data-anx]').count() == 2 and Q.locator('[data-cm-clip]').count() == 1); foto('celular')
        b.close()
    ok('sem erro de script', not erros, erros[:5]); print('TUDO CERTO' if not R.falhas else 'FALHAS: ' + ', '.join(R.falhas), flush=True); os._exit(1 if R.falhas else 0)
if __name__ == '__main__': main()
