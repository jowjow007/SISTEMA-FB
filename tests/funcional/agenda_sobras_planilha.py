# -*- coding: utf-8 -*-
"""Agenda (/novo/) › Importar do Astrea › Sobras da planilha (29/12/2026, v439; Baixar para conferência v442): junta a cópia antiga da planilha à certa
(do backup), leva comentários/checklist/tarefas/publicações, cancela a antiga e desfaz. Dados FICTÍCIOS.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_sobras_planilha.py"
"""
import io, os, sys, re, json
os.environ['IFRAME_OK'] = '/tools/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x', 'versaoNova': True})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
for c in re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
    for k in U: F.gravar(f'comunicadosCiencia/{c}_{U[k]}', {'uid': U[k], 'comunicadoId': c})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})

BKP = '2026-12-03T10:00:00-03:00'
def preparar():
    for col in ('agTeste_atividades', 'agTeste_casos', 'agTeste_publicacoes'):
        for i, _ in F.listar(col): F.apagar(f'{col}/{i}')
    F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': [{'id': 'e1', 'nome': 'Azul Fictícia', 'cor': '#1a2a9c'}]})
    F.gravar('agTeste_casos/k1', {'tipo': 'caso', 'titulo': '(COND. MODELO) MIGRAÇÃO FICTÍCIA', 'clientes': [], 'numero': '', 'status': 'ativo', 'astrea': True, 'seq': 3445, 'etiquetas': []})
    F.gravar('agTeste_casos/k2', {'tipo': 'caso', 'titulo': 'Caso Fictício Dois', 'clientes': [], 'numero': '', 'status': 'ativo', 'astrea': True, 'etiquetas': []})
    def at(i, **k):
        d = {'tipo': 'tarefa', 'titulo': 'X', 'data': '2026-11-11', 'hora': '', 'prioridade': 'Baixa', 'descricao': '', 'concluida': False, 'concluidaEm': None, 'coluna': 'A Fazer',
             'casoId': 'k1', 'responsavel': U['ana'], 'etiquetas': [], 'checklist': [], 'comentarios': [], 'historico': [], 'paiId': None, 'pubId': None, 'criadoPor': U['chefe'], 'astrea': True}
        d.update(k); F.gravar(f'agTeste_atividades/{i}', d)
    at('ast_p1', tipo='prazo', titulo='ACOMPANHAR TRATATIVAS ', data='2026-11-10', criadoEm='2026-09-22T15:30:00-03:00')
    at('ast_t1', titulo='ACOMPANHAR TRATATIVAS', criadoEm='2026-09-22T15:31:00-03:00', paiId='ast_p1', paiAstrea=True,
       comentarios=[{'id': 'c_eq1', 'uid': U['ana'], 'em': '2026-11-12T10:00:00Z', 'txt': 'Comentário da equipe na cópia antiga'}], checklist=[{'t': 'Ligar para o síndico fictício', 'f': True}])
    at('ast_t2', titulo='PARALEGAL', criadoEm='2026-10-23T10:11:00-03:00')
    at('a_port', titulo='Tarefa criada no portal', paiId='ast_p1', criadoEm='2026-11-15T08:00:00Z', astrea=False)
    at('astb_P', tipo='prazo', titulo='ACOMPANHAR TRATATIVAS', data='2026-11-16', concluida=True, concluidaEm='2026-11-16T12:00:00-03:00', coluna='Concluído', astreaId='P', criadoEm=BKP)
    at('astb_T', titulo='ACOMPANHAR TRATATIVAS', data='2026-12-09', criadoEm='2026-09-22T15:31:00-03:00', astreaId='T', paiId='astb_P', paiAstrea=True,
       comentarios=[{'id': 'actT_%d' % i, 'uid': 'ex:Fulano', 'em': '2026-10-%02dT10:00:00Z' % (i + 1), 'txt': 'Comentário do Astrea %d' % i, 'astrea': True} for i in range(13)])
    at('ast_t3', titulo='PARALEGAL', data='2026-11-13', concluida=True, concluidaEm='2026-11-13T12:00:00-03:00', coluna='Concluído', astreaId='T2', criadoEm='2026-10-23T10:11:00-03:00')
    at('ast_p2', tipo='prazo', titulo='MANIFESTAÇÃO', data='2026-10-01', casoId='k2', criadoEm='2026-08-01T09:00:00-03:00')
    at('astb_P2', tipo='prazo', titulo='Manifestação', data='2026-10-05', casoId='k2', astreaId='P2', criadoEm=BKP)
    at('astb_P3', tipo='prazo', titulo='MANIFESTACAO', data='2026-12-05', casoId='k2', astreaId='P3', criadoEm=BKP)
    at('ast_s1', titulo='Tarefa apagada no Astrea', casoId='k2', criadoEm='2026-07-01T10:00:00-03:00', data='2026-12-20')
    at('ast_s2', titulo='Antiga concluída', casoId='k2', concluida=True, concluidaEm='2026-06-01T12:00:00Z', coluna='Concluído', criadoEm='2026-06-01T10:00:00-03:00', data='2026-06-01')
    F.gravar('agTeste_publicacoes/pub1', {'numero': '', 'status': 'tratada', 'atividadeId': 'ast_p1', 'tratamentos': [{'tipo': 'prazo', 'por': U['chefe'], 'em': '2026-11-01T10:00:00Z', 'atividadeId': 'ast_p1'}],
                                          'disponibilizacao': '2026-11-01', 'tipoAto': 'Intimação', 'texto': '', 'trazidaPor': U['chefe'], 'trazidaEm': '2026-11-01T10:00:00Z'})
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    base = 'novo/tools'
    preparar()
    ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
    a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(F.BASE + '/' + base + '/agenda-teste/index.html'); a.wait_for_timeout(1500); pg.close()
    F.esperar(a, "document.querySelector('#pag h1')", 20000)
    a.click('#t-importar'); ok(a.is_visible('#im-sob'), 'Importar do Astrea mostra o botão Sobras da planilha')
    a.click('#im-sob'); F.esperar(a, "document.querySelector('[data-sb]')", 15000)
    txt = a.inner_text('#sb-res')
    marcadas = sorted(a.evaluate("[...document.querySelectorAll('[data-sb]')].filter(c=>c.checked).map(c=>c.getAttribute('data-sb'))"))
    todas = a.evaluate("[...document.querySelectorAll('[data-sb]')].map(c=>c.getAttribute('data-sb'))")
    print('   marcadas', marcadas, 'todas', todas, flush=True)
    ok(marcadas == ['ast_p1', 'ast_t1', 'ast_t2'], 'parte 1 (certas) vem marcada: prazo, tarefa e PARALEGAL antigos')
    ok(set(todas) == {'ast_p1', 'ast_t1', 'ast_t2', 'ast_p2', 'ast_s1', 'ast_s2'}, 'portal, certas e as do backup ficam fora da lista')
    ok('2) Para conferir' in txt and '3) Sem a certa' in txt and '4) Sem a certa' in txt, 'partes para conferir e sem a certa aparecem')
    ok('tarefas em comum' in txt and 'mesma data e hora de criação' in txt, 'mostra como achou a certa')
    ok('13 coment.' in txt and 'Cas-3445' in txt, 'mostra comentários da certa e o número do processo')
    ok(a.inner_text('#sb-ok') == 'Juntar e cancelar 3', 'botão conta as marcadas')
    a.check('[data-sb="ast_s1"]'); a.wait_for_timeout(200)
    ok(a.inner_text('#sb-ok') == 'Juntar e cancelar 4', 'marcar uma sem a certa soma no botão')
    # v442: Baixar para conferência — só lê; arquivo com códigos, criação, quem comentou e a análise; sem o texto dos comentários
    antes_bd = json.dumps(sorted(F.listar('agTeste_atividades')), sort_keys=True, default=str) + json.dumps(F.ler('agTeste_config/geral'), sort_keys=True, default=str)
    F.esperar(a, "!document.getElementById('sb-baixar').disabled", 8000)
    with a.expect_download() as dl: a.click('#sb-baixar')
    d = dl.value; ok(re.match(r'^conferencia-agenda-\d{4}-\d{2}-\d{2}\.json$', d.suggested_filename or ''), 'nome do arquivo (' + str(d.suggested_filename) + ')')
    bruto = io.open(d.path(), encoding='utf-8').read(); J = json.loads(bruto)
    ok(J['formato'] == 'conferencia-agenda-1' and J['contagem']['atividades'] == 12 and J['contagem']['casos'] == 2, 'contagem: 12 atividades, 2 processos/casos (%s)' % J['contagem'])
    JA = {x['id']: x for x in J['atividades']}
    ok(JA['astb_T']['astreaId'] == 'T' and JA['astb_T']['criadoEm'] == '2026-09-22T15:31:00-03:00' and len(JA['astb_T']['comentarios']) == 13 and JA['astb_T']['comentarios'][0].get('astrea'), 'leva código, criação e os 13 comentários do Astrea (só quem/quando)')
    ok(JA['ast_t1']['comentarios'] == [{'id': 'c_eq1', 'uid': U['ana'], 'em': '2026-11-12T10:00:00Z'}] and JA['ast_t1']['checklist'] == 1, 'comentário da equipe: só quem e quando; checklist só a contagem')
    ok('Comentário da equipe' not in bruto and 'Comentário do Astrea' not in bruto and 'síndico fictício' not in bruto, 'sem o texto dos comentários nem do checklist')
    ok(J['usuarios'].get(U['ana']) == 'Ana Fictícia', 'nomes de quem aparece')
    ok(any(p['l'] == 'ast_t1' and p['b'] == 'astb_T' and p['certo'] for p in J['analise']['pares']) and len(J['analise']['pares']) == J['contagem']['pares'], 'leva o que a análise propõe (%d pares)' % len(J['analise']['pares']))
    ok('Arquivo salvo em Downloads' in a.inner_text('#sb-st') and 'Nada foi mudado' in a.inner_text('#sb-st'), 'avisa que salvou e que nada mudou')
    a.locator('#sb-baixar').scroll_into_view_if_needed(); a.wait_for_timeout(200); a.screenshot(path=os.path.join(os.path.dirname(__file__), 'fotos-sobras-baixar.png'))
    a.wait_for_timeout(800)
    depois_bd = json.dumps(sorted(F.listar('agTeste_atividades')), sort_keys=True, default=str) + json.dumps(F.ler('agTeste_config/geral'), sort_keys=True, default=str)
    ok(antes_bd == depois_bd, 'banco igual depois de baixar (nada gravado)')
    ok(a.inner_text('#sb-ok') == 'Juntar e cancelar 4', 'as marcadas continuam como estavam')
    # abrir a certa pela data (detalhe por cima da lista)
    a.click('[data-sb-ab="astb_T"]'); F.esperar(a, "document.getElementById('fundo-det')", 8000)
    ok('Comentário do Astrea' in a.inner_text('#fundo-det') or '13' in a.inner_text('#fundo-det'), 'clicar na data abre a atividade')
    a.click('#d-fechar'); a.wait_for_timeout(300)
    a.click('#sb-ok'); F.esperar(a, "document.getElementById('sb-st').textContent.indexOf('Pronto') >= 0", 20000)
    print('   ', a.inner_text('#sb-st'), flush=True)
    ok('4 cópias antigas canceladas' in a.inner_text('#sb-st') and '3 juntadas' in a.inner_text('#sb-st') and '1 comentário da equipe levado' in a.inner_text('#sb-st') and '1 tarefa mudou de prazo' in a.inner_text('#sb-st'), 'resumo do que foi feito')
    A = dict(F.listar('agTeste_atividades')); cfg = F.ler('agTeste_config/geral'); pub = F.ler('agTeste_publicacoes/pub1')
    edup = [e['id'] for e in cfg['etiquetas'] if e['nome'] == 'Duplicada da planilha']
    ok(len(edup) == 1, 'etiqueta "Duplicada da planilha" criada')
    for i, para in (('ast_p1', 'astb_P'), ('ast_t1', 'astb_T'), ('ast_t2', 'ast_t3')):
        x = A[i]; ok(x.get('cancelada') and x.get('concluida') and x.get('duplicadaDe') == para and edup[0] in x['etiquetas'] and x.get('sobra', {}).get('para') == para
                     and 'cancelada: cópia antiga' in x['historico'][0]['txt'], i + ' cancelada e juntada a ' + para)
    T = A['astb_T']
    ok(len(T['comentarios']) == 14 and any(c['id'] == 'c_eq1' and c.get('deCopia') == 'ast_t1' for c in T['comentarios']), 'comentário da equipe passou para a certa (14)')
    ok([c['t'] for c in T['checklist']] == ['Ligar para o síndico fictício'], 'checklist passou para a certa')
    ok('juntou a cópia antiga' in T['historico'][0]['txt'], 'histórico da certa registra a junção')
    ok(A['a_port']['paiId'] == 'astb_P' and A['ast_t1']['paiId'] == 'ast_p1', 'tarefa do portal foi para o prazo certo; a antiga ficou onde estava')
    ok(pub['atividadeId'] == 'astb_P' and pub['tratamentos'][0]['atividadeId'] == 'astb_P', 'publicação aponta para o prazo certo')
    ok(A['ast_s1'].get('cancelada') and A['ast_s1']['sobra'].get('semPar') and not A['ast_s1'].get('duplicadaDe'), 'sem a certa: só cancelada')
    ok(not A['ast_p2'].get('cancelada') and not A['ast_s2'].get('cancelada') and not A['astb_P2'].get('cancelada'), 'não marcadas ficam como estavam')
    ok(not A['astb_T'].get('cancelada') and A['astb_P'].get('concluida') and not A['astb_P'].get('cancelada'), 'as certas não são canceladas')
    # a lista é refeita: as juntadas somem e aparece o desfazer
    todas2 = a.evaluate("[...document.querySelectorAll('[data-sb]')].map(c=>c.getAttribute('data-sb'))")
    ok(set(todas2) == {'ast_p2', 'ast_s2'} and a.is_visible('#sb-desf') and '(4)' in a.inner_text('#sb-desf'), 'depois de juntar: sobram só as não marcadas; Desfazer (4)')
    a.click('#sb-c'); a.wait_for_timeout(300)
    # link antigo (sino, ?agenda=ID) abre a certa; abrir a antiga direto mostra o aviso
    a.evaluate("window.__agenda.abrirPorId('ast_t1')"); F.esperar(a, "document.getElementById('fundo-det')", 8000); a.wait_for_timeout(300)
    det = a.inner_text('#fundo-det'); ok('9 de dez' in det and 'Cópia antiga' not in det, 'link da cópia antiga abre a certa (' + det[:80].replace('\n', ' ') + ')')
    a.click('#d-fechar'); a.evaluate("window.__agenda.abrirDetalhe('ast_t1')"); F.esperar(a, "document.getElementById('d-dup')", 8000)
    ok('Cópia antiga da planilha' in a.inner_text('#fundo-det'), 'a antiga mostra o aviso com o link para a certa')
    a.click('#d-dup'); a.wait_for_timeout(600); ok(not a.query_selector('#d-dup') and '9 de dez' in a.inner_text('#fundo-det'), 'o link do aviso abre a certa')
    a.click('#d-fechar'); a.wait_for_timeout(300)
    # lista da Agenda: a antiga some das "a concluir"
    tela = a.evaluate("window.__agenda.D().atividades.filter(function(x){return !x.concluida}).map(function(x){return x.id}).sort().join(',')")
    ok('ast_t1' not in tela and 'ast_p1' not in tela and 'ast_s1' not in tela, 'canceladas saem das a concluir (' + tela + ')')
    # desfazer
    a.click('#t-importar'); a.click('#im-sob'); F.esperar(a, "document.getElementById('sb-desf').style.display !== 'none'", 15000)
    a.click('#sb-desf'); F.esperar(a, "document.getElementById('sb-st').textContent.indexOf('Desfeito') >= 0", 20000)
    A = dict(F.listar('agTeste_atividades')); pub = F.ler('agTeste_publicacoes/pub1')
    ok(all(not A[i].get('cancelada') and not A[i].get('duplicadaDe') and not A[i].get('sobra') and not A[i]['concluida'] for i in ('ast_p1', 'ast_t1', 'ast_t2', 'ast_s1')), 'desfazer: antigas voltam abertas')
    ok(all(edup[0] not in A[i]['etiquetas'] for i in ('ast_p1', 'ast_t1')), 'desfazer: etiqueta sai')
    ok(len(A['astb_T']['comentarios']) == 13 and not A['astb_T']['checklist'], 'desfazer: comentário e checklist saem da certa')
    ok(A['a_port']['paiId'] == 'ast_p1' and pub['atividadeId'] == 'ast_p1' and pub['tratamentos'][0]['atividadeId'] == 'ast_p1', 'desfazer: tarefa do portal e publicação voltam')
    ok(len(A['ast_t1']['comentarios']) == 1, 'a antiga manteve o próprio comentário o tempo todo')
    marcadas = sorted(a.evaluate("[...document.querySelectorAll('[data-sb]')].filter(c=>c.checked).map(c=>c.getAttribute('data-sb'))"))
    ok(marcadas == ['ast_p1', 'ast_t1', 'ast_t2'], 'depois de desfazer, a lista volta como no começo')
    # celular: sem rolagem lateral
    a.set_viewport_size({'width': 390, 'height': 800}); a.wait_for_timeout(400)
    ok(a.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), 'celular: sem rolagem lateral')
    a.locator('#sb-baixar').scroll_into_view_if_needed(); a.wait_for_timeout(200); a.screenshot(path=os.path.join(os.path.dirname(__file__), 'fotos-sobras-baixar-celular.png'))
    bx = a.evaluate("(()=>{var r=document.getElementById('sb-baixar').getBoundingClientRect();return r.right<=window.innerWidth+1&&r.left>=0})()"); ok(bx, 'celular: botão Baixar para conferência cabe na tela')
    a.screenshot(path=os.path.join(os.path.dirname(__file__), 'fotos-sobras-celular.png'))
    a.set_viewport_size({'width': 1280, 'height': 900}); a.wait_for_timeout(300)
    a.screenshot(path=os.path.join(os.path.dirname(__file__), 'fotos-sobras.png'), full_page=False)
    ctx.close()
    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3])); b.close()
print('RESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
