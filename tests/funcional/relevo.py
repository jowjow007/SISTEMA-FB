# -*- coding: utf-8 -*-
"""Portal em relevo (v469): Visão geral com dados fictícios, conclusão pelo "Seu dia", sino único, online no perfil, fotos claro/escuro.
Uso: FOTOS=pasta [FERRAMENTAS=a,b|todas] firebase emulators:exec … "py -3 funcional/relevo.py" """
import os, sys, time, datetime, importlib.util
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('nf', os.path.join(AQUI, 'novo_fotos.py')); N = importlib.util.module_from_spec(spec); spec.loader.exec_module(N); F = N.F
S = os.environ.get('FOTOS') or os.path.join(AQUI, 'fotos-novo-visual'); os.makedirs(S, exist_ok=True)
falhas = []
def ok(n, c, d=''):
    print(('  ok   ' if c else '  FALHOU ') + n + ('' if c else ' ' + str(d)), flush=True)
    if not c: falhas.append(n)
H = datetime.date.today(); iso = lambda n: (H + datetime.timedelta(n)).isoformat(); br = lambda n: (H + datetime.timedelta(n)).strftime('%d/%m/%Y')
def semear(U):
    eu = U['admin']
    F.gravar('agTeste_config/geral', {'membros': {eu: 'admin'}, 'etiquetas': [], 'djenAtualizadoEm': '', 'desligados': []})
    F.gravar('agTeste_casos/k1', {'titulo': 'Cliente Exemplo B x Loja Fictícia', 'tipo': 'processo', 'clientes': [], 'responsavel': eu, 'etiquetas': [], 'historico': [], 'comentarios': []})
    for i, (tp, t, h, f, pai) in enumerate([('prazo', 'Protocolar contestação', '09:30', False, ''), ('compromisso', 'Reunião com a síndica', '14:00', False, ''), ('tarefa', 'Conferir documentos', '16:00', False, ''), ('tarefa', 'Retornar ligação', '17:00', True, '')]):
        F.gravar(f'agTeste_atividades/a{i}', {'tipo': tp, 'titulo': t, 'descricao': '', 'data': iso(0), 'hora': h, 'responsavel': eu, 'criadoPor': eu, 'casoId': 'k1', 'paiId': pai, 'concluida': f, 'concluidaEm': iso(0) + 'T12:00:00Z' if f else None, 'coluna': 'A Fazer', 'prioridade': 'Baixa', 'etiquetas': [], 'comentarios': [], 'checklist': [], 'historico': [{'uid': eu, 'em': iso(-1), 'txt': 'criou'}]})
    F.gravar('agTeste_atividades/f0', {'tipo': 'tarefa', 'titulo': 'Juntar procuração', 'data': iso(0), 'hora': '', 'responsavel': U['membro'], 'criadoPor': eu, 'casoId': 'k1', 'paiId': 'a0', 'concluida': False, 'etiquetas': [], 'comentarios': [], 'historico': []})
    regs = [{'Data': br(d), 'Hora': '', 'Descrição': t, 'Responsável': r, 'Etiquetas': e} for d, t, r, e in
            [(0, 'Protocolar contestação', 'Admin Fictício', 'PRAZO FATAL'), (0, 'Ligar para o cartório', 'Admin Fictício', 'PRAZO INTERNO'), (2, 'Recurso', 'Membro', 'PRAZO FATAL')] + [(d, f'Atividade {d}{k}', 'Membro', 'PRAZO INTERNO' if d in (0, 3) and k == 0 else '') for d in range(0, 15) for k in range((d * 5) % 7)]]
    F.gravar('astreaDiario/' + iso(0), {'colunas': ['Data', 'Hora', 'Descrição', 'Responsável', 'Etiquetas'], 'registros': regs, 'atualizadoEm': iso(0) + 'T10:00:00Z'})
    agora = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
    for i in range(8): F.gravar(f'emailsConferencia/r{i}', {'status': 'pendente' if i < 5 else 'respondido', 'assunto': f'Assunto fictício {i}', 'deNome': 'Cliente Fictício', 'recebidoEm': {'__ts__': agora}, 'responsavelEmail': 'admin@exemplo.test'})
    F.gravar('agTeste_mencoes/m1', {'para': eu, 'deNome': 'Membro Fictício', 'atividadeId': 'a1', 'tipo': 'tarefa', 'titulo': 'Conferir documentos', 'trecho': 'Pode olhar isto hoje?', 'lida': False, 'em': {'__ts__': agora}})
def fotos(ctx, pg, erros):
    todas = sorted(x for x in os.listdir(os.path.join(F.RAIZ, 'novo', 'tools')) if os.path.isfile(os.path.join(F.RAIZ, 'novo', 'tools', x, 'index.html')))
    q = os.environ.get('FERRAMENTAS', 'todas'); lista = todas if q == 'todas' else [x for x in q.split(',') if x]
    for rot in [x for x in os.environ.get('NACASCA', '').split(',') if x]:   # como a equipe vê: dentro do portal
        try:
            pg.evaluate("(r)=>{const b=[...document.querySelectorAll('#tabstrip button')].find(b=>b.textContent.trim()===r);if(!b)throw new Error('sem '+r);b.click()}", rot); pg.wait_for_timeout(3800); pg.screenshot(path=os.path.join(S, 'casca-' + rot + '.png'))
        except Exception as e: print('  casca', rot, str(e)[:140], flush=True)
    fundo = {'light': '#e7e5e9', 'dark': '#212227'}
    for k in range(0, len(lista), 4):
        gs = []
        for f in lista[k:k + 4]:
            g = ctx.new_page(); g.set_viewport_size({'width': 1160, 'height': 760}); g.on('pageerror', lambda e, f=f: erros.append(f + ': ' + str(e)[:160]))
            try: g.goto(F.BASE + f'/novo/tools/{f}/index.html', wait_until='commit'); gs.append((f, g))
            except Exception as e: print('  foto', f, str(e)[:120], flush=True); g.close()
        pg.wait_for_timeout(3500)
        for f, g in gs:
            try:
                for tm in ('light', 'dark'):
                    g.evaluate("([t,c])=>{const h=document.documentElement;h.classList.add('gl-embutido');h.setAttribute('data-theme',t);h.style.setProperty('background',c,'important')}", [tm, fundo[tm]]); g.wait_for_timeout(200)
                    g.screenshot(path=os.path.join(S, f'f-{f}-{"claro" if tm == "light" else "escuro"}.png'), timeout=8000)
            except Exception as e: print('  foto', f, str(e)[:120], flush=True)
            g.close()
def main():
    site = F.subir_site(); erros = []
    with sync_playwright() as p:
        U = N.preparar(); semear(U); u = F.ler('users/' + U['admin'])
        if 'agenda-teste' not in (u.get('tabs') or []): print('  aviso: abas', u.get('tabs'))
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
        pg = F.entrar(ctx, 'admin@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
        pg.on('pageerror', lambda e: erros.append(str(e) + ' ' + str(getattr(e, 'stack', ''))[:700]))
        pg.evaluate("localStorage.setItem('fb-portal-theme','light')"); pg.set_viewport_size({'width': 1440, 'height': 860})
        pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2500)
        for f in (lambda: F.dar_ciencia(pg), lambda: F.fechar_lembrete_diretoria(pg, 3000)):
            try: f()
            except Exception: pass
        pg.evaluate("document.querySelectorAll('.modal-backdrop.show').forEach(x=>x.classList.remove('show'));const c=document.getElementById('cel-backdrop');if(c)c.remove()")
        if os.environ.get('PARTE') == 'fotos': fotos(ctx, pg, erros); b.close(); print('fotos ok; erros:', erros[:12], flush=True); os._exit(0)
        pg.wait_for_selector('#vg-painel [data-vg-ck="a0"]', timeout=20000); pg.wait_for_timeout(2500)
        foto = lambda n: pg.screenshot(path=os.path.join(S, n + '.png'))
        foto('inicio-claro')
        v = pg.evaluate("[...document.querySelectorAll('.pt-kpi')].map(k=>k.getAttribute('aria-label'))"); ok('Feitas hoje 1 de 4', 'Feitas hoje: 1 de 4' in v, v)
        ok('e-mails 5', 'E-mails: 5' in v, v); ok('triângulos em 3 cartões, Seu dia e Próximos dias', pg.locator('.pt-kpi .pt-tri').count() == 3 and pg.locator('.pt-card-cab .pt-tri').count() == 2)
        ok('faixa de dados desatualizados', pg.locator('.pt-desat').is_visible()); ok('sem Equipe agora', 'Equipe agora' not in pg.inner_text('#vg-painel'))
        ok('mesma atividade do Astrea não repete', pg.locator('.pt-ev', has_text='Protocolar contestação').count() == 1 and pg.locator('.pt-ev', has_text='Protocolar contestação').locator('.pt-chip').inner_text() == 'Prazo fatal')
        ok('a que só está no Astrea aparece sem quadradinho', pg.locator('.pt-ev', has_text='Ligar para o cartório').locator('.pt-ck').count() == 0)
        ok('barras: 7 dias, vermelho = prazo interno', pg.locator('.pt-bar').count() == 7 and pg.locator('.pt-bar.interno').count() == 2, pg.locator('.pt-bar.interno').count())
        pg.click('[data-vg-janela="15"]'); ok('15 dias', pg.locator('.pt-bar').count() == 15); pg.click('[data-vg-janela="7"]')
        pg.click('[data-vg-ck="a2"]')
        try: pg.wait_for_selector('.pt-ev.feita >> text=Conferir documentos', timeout=12000)
        except Exception:
            foto('erro-concluir'); print('  tela:', pg.inner_text('#vg-painel .pt-ev:has-text("Conferir documentos")'), '| banco:', F.ler('agTeste_atividades/a2').get('concluida')); print('\n'.join(F.console[-25:]), flush=True); os._exit(1)
        d = F.ler('agTeste_atividades/a2'); ok('conclui no F&B-Jur com histórico', d['concluida'] and d['historico'][0]['txt'] == 'concluiu' and len(d['historico']) == 2, d)
        ok('número sobe', 'Feitas hoje: 2 de 4' in pg.evaluate("[...document.querySelectorAll('.pt-kpi')].map(k=>k.getAttribute('aria-label'))")); foto('inicio-desfazer')
        pg.click('.pt-ev:has-text("Conferir documentos") .pt-link'); F.ate(lambda: not F.ler('agTeste_atividades/a2')['concluida']); ok('Desfazer reabre', not F.ler('agTeste_atividades/a2')['concluida'])
        pg.wait_for_selector('.pt-ev.feita >> text=Conferir documentos', state='detached')
        pg.click('[data-vg-ck="a0"]'); pg.wait_for_selector('.pt-perg'); t = pg.inner_text('.pt-perg'); ok('prazo pergunta antes e avisa da tarefa aberta', 'mesmo cumprido' in t and '1 tarefa em aberto' in t, t); foto('inicio-pergunta')
        ok('ainda não concluiu', not F.ler('agTeste_atividades/a0')['concluida']); pg.click('[data-vg-nao="a0"]'); ok('Não fecha a pergunta', pg.locator('.pt-perg').count() == 0)
        pg.click('[data-vg-ck="a0"]'); pg.click('[data-vg-sim="a0"]'); F.ate(lambda: F.ler('agTeste_atividades/a0')['concluida']); ok('Sim conclui o prazo', F.ler('agTeste_atividades/a0')['concluida'])
        ok('sem Assistente e sem megafone no topo', not pg.locator('#gl-assist-btn').is_visible() and not pg.locator('#comunicados-btn').is_visible())
        ok('online no perfil', 'online' in pg.inner_text('#gl-topo-perfil'), pg.inner_text('#gl-topo-perfil')); pg.click('#mencoes-btn'); pg.wait_for_timeout(500); foto('sino-claro')
        t = pg.inner_text('#mencoes-dropdown'); ok('sino com comunicados e avisos', 'Comunicados e avisos' in t and 'Pode olhar isto hoje' in t and 'Lido' in t, t)
        pg.click('#avisos-todos'); F.ate(lambda: F.ler('agTeste_mencoes/m1')['lida']); ok('marcar como lidos', F.ler('agTeste_mencoes/m1')['lida'])
        pg.keyboard.press('Escape'); ok('Esc fecha o painel', not pg.locator('#mencoes-dropdown').is_visible())
        pg.click('#mencoes-btn'); pg.click('#mencoes-dropdown [data-comun] >> nth=0'); ok('comunicado abre pelo sino', pg.locator('#com-backdrop.show').is_visible()); foto('comunicado'); pg.click('#com-fechar')
        pg.evaluate("document.querySelectorAll('.modal-backdrop.show').forEach(x=>x.classList.remove('show'));const c=document.getElementById('cel-backdrop');if(c)c.remove()")
        pg.click('#rt-tema'); pg.wait_for_timeout(700); foto('inicio-escuro'); pg.click('#mencoes-btn'); pg.wait_for_timeout(400); foto('sino-escuro'); pg.keyboard.press('Escape')
        for w in (1920, 1280, 1024, 390):
            pg.set_viewport_size({'width': w, 'height': 900}); pg.wait_for_timeout(600); foto(f'inicio-{w}'); ok(f'{w}px sem rolagem lateral', pg.evaluate('document.documentElement.scrollWidth <= innerWidth+1 && document.getElementById("vg-painel").scrollWidth <= document.getElementById("vg-painel").clientWidth+1'))
        pg.set_viewport_size({'width': 1440, 'height': 860}); pg.click('#rt-tema')
        b.close()
    ok('sem erro de script', not erros, erros[:6]); print('TUDO CERTO' if not falhas else 'FALHAS: ' + ', '.join(falhas), flush=True); os._exit(1 if falhas else 0)
if __name__ == "__main__": main()
