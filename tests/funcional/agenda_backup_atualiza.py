# -*- coding: utf-8 -*-
"""Agenda › Importar backup do Astrea (.zip) atualiza o que MUDOU (21/12/2026): DIFFERENTIAL + TOTAL, dados FICTÍCIOS.
Uso (de dentro de tests/): [AGENDA=novo/tools] firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_backup_atualiza.py"
"""
import io, os, sys, csv, zipfile, tempfile
AG = os.environ.get('AGENDA', 'tools') + '/agenda-teste/'
os.environ['IFRAME_OK'] = '/tools/agenda-teste/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests, re  # noqa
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
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
for c in re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
    for k in U: F.gravar(f'comunicadosCiencia/{c}_{U[k]}', {'uid': U[k], 'comunicadoId': c})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'djenAtualizadoEm': '', 'etiquetas': [{'id': 'e1', 'nome': 'Azul Fictícia', 'cor': '#1a2a9c'}, {'id': 'e2', 'nome': 'Verde Fictícia', 'cor': '#2e7d32'}]})
F.gravar('agTeste_clientes/astc_500001', {'tipo': 'PF', 'nome': 'Cliente Fictício', 'astreaId': '500001', 'astrea': True, 'criadoEm': '2026-01-01'})
F.gravar('agTeste_casos/caso_x', {'tipo': 'caso', 'titulo': 'Caso Fictício', 'clientes': ['astc_500001'], 'numero': '', 'status': 'ativo', 'responsavel': U['chefe'], 'astreaId': '600001', 'etiquetas': [], 'criadoEm': '2026-01-01'})
def at(i, tipo, tit, data, **k):
    d = {'tipo': tipo, 'titulo': tit, 'data': data, 'hora': '', 'prioridade': 'Baixa', 'descricao': '', 'concluida': False, 'concluidaEm': None, 'coluna': 'A Fazer', 'casoId': 'caso_x', 'responsavel': U['ana'],
         'etiquetas': ['e1'], 'checklist': [], 'comentarios': [], 'paiId': None, 'pubId': None, 'envolvidos': '', 'criadoEm': '2026-11-01T12:00:00-03:00', 'criadoPor': U['chefe'], 'astrea': True, 'astreaId': str(700000 + i),
         'historico': [{'uid': U['chefe'], 'em': '2026-12-03T12:00:00Z', 'txt': 'importou do Astrea'}]}
    d.update(k); F.gravar(f'agTeste_atividades/ast_{i}', d)
mx = [{'uid': U['ana'], 'em': '2026-12-10T12:00:00Z', 'txt': 'mudou a data'}]
at(1, 'prazo', 'Prazo remarcado', '2026-12-10'); at(2, 'tarefa', 'Tarefa feita', '2026-12-11', comentarios=[{'id': 'act700002', 'uid': U['chefe'], 'em': '2026-12-01T12:00:00Z', 'txt': 'tudo junto', 'astrea': True}, {'id': 'act700002_1', 'uid': U['chefe'], 'em': '2026-12-01T12:00:00Z', 'txt': 'texto antigo', 'astrea': True}, {'id': 'mportal', 'uid': U['ana'], 'em': '2026-12-09T12:00:00Z', 'txt': 'Feito.'}]); at(3, 'prazo', 'Prazo cancelado', '2026-12-12')
at(4, 'prazo', 'Prazo mexido no portal', '2026-12-28', historico=mx)
at(5, 'tarefa', 'Concluída só no portal', '2026-12-13', concluida=True, concluidaEm='2026-12-20T12:00:00Z', historico=mx)
at(6, 'tarefa', 'Fechada antes do total', '2026-11-20')
PZ = ['Código', 'Nome', 'Data de vencimento', 'Dia inteiro', 'Processo', 'Comentários', 'Responsável', 'Status', 'Data da última alteração', 'Quem alterou o status', 'Etiquetas']
TF = ['Código', 'Descrição', 'Realizada', 'Data de vencimento', 'Processo', 'Prioridade', 'Responsável', 'Quem criou', 'Data fim', 'Data de criação', 'Etiquetas', 'Prazos', 'Comentários', 'Autor comentário', 'Data comentário']
PC = ['Código', 'Titulo', 'Tipo', 'Status', 'Clientes', 'Responsável', 'Data de criação', 'Data de encerramento', 'Número do processo']
def pz(i, n, d, st='Em progresso', r='800001', e='900001'): return [str(700000 + i), n, d, 'Sim', '600001', '', r, st, d if st != 'Em progresso' else '', r, e]
def tf(i, n, d, f='Não', r='800001', pr='', cm=()): return [str(700000 + i), n, f, d + ' 06:00', '600001', 'Baixa', r, r, d if f == 'Sim' else '', '01/11/2026 12:00', '900001', pr, '; '.join(c[2] for c in cm), '; '.join(c[0] for c in cm), '; '.join(c[1] for c in cm)]
# comentários como o Astrea exporta: tudo colado com "; ", e há textos com "; " dentro
def dj(d, h): return 'Tue Dec %02d %s UTC 2026' % (d, h)
CM = [('800002', dj(1, '13:00:00'), "Tarefa criada em '1 de dezembro' por 'Chefe Fictício'. Responsável: 'Ana Fictícia'."),
      ('800002', dj(1, '13:05:00'), 'Dra. Ana, gentileza pedir ao cliente: contrato assinado; comprovante de endereço; e cópia do RG.'),
      ('800001', dj(2, '14:00:00'), 'Contato realizado: 2026120212345; 2026120212346'),
      ('800001', dj(3, '14:00:00'), 'Feito.'), ('800001', dj(4, '14:00:00'), 'Feito.'),
      ('800001', dj(4, '15:00:00'), "Data alterada de '4 de dezembro' para '11 de dezembro' por 'Ana Fictícia'. "),
      ('800002', dj(5, '01:00:00'), '@[Ana Fictícia](800001) pode concluir ' + 'x' * 6000)]
tmp = tempfile.mkdtemp()
def zipa(nome, T):
    c = os.path.join(tmp, nome)
    with zipfile.ZipFile(c, 'w', zipfile.ZIP_DEFLATED) as z:
        for n, l in T.items():
            s = io.StringIO(); csv.writer(s).writerows(l); z.writestr(n + '.csv', s.getvalue())
    return c
us = [['Código', 'Apelido', 'Login', 'Status'], ['800001', 'Ana Fictícia', 'ana', 'Ativo'], ['800002', 'Chefe Fictício', 'chefe', 'Ativo']]
caso = ['600001', 'Caso Fictício', 'Caso', 'Ativo', '500001', '800002', '01/01/2026', '', '']
TOT = zipa('BACKUP_TOTAL_1_2026-11-30.zip', {'Usuário': us, 'Etiquetas': [['Código', 'Texto', 'Cor'], ['900001', 'Azul Fictícia', ''], ['900002', 'Verde Fictícia', '']],
  'Contatos': [['Código', 'Nome', 'Tipo do contato', 'Classificação', 'CPF'], ['500001', 'Cliente Fictício', 'Física', 'Cliente', '']], 'Processos': [PC, caso],
  'Prazos': [PZ, pz(1, 'Prazo remarcado', '2026-12-10'), pz(3, 'Prazo cancelado', '2026-12-12'), pz(4, 'Prazo mexido no portal', '2026-12-14')],
  'Tarefas': [TF, tf(2, 'Tarefa feita', '11/12/2026'), tf(5, 'Concluída só no portal', '13/12/2026'), tf(6, 'Fechada antes do total', '20/11/2026', 'Sim')]})
DIF = zipa('BACKUP_DIFFERENTIAL_1_2026-12-21.zip', {'Usuário': [us[0]], 'Etiquetas': [], 'Contatos': [['Código', 'Nome']],
  'Processos': [PC, caso[:7] + ['20/12/2026', ''], ['600002', 'Caso Novo Fictício', 'Caso', 'Ativo', '500001', '800001', '15/12/2026', '', '']],
  'Prazos': [PZ, pz(1, 'Prazo remarcado', '2026-12-30', r='800002', e='900002'), pz(3, 'Prazo cancelado', '2026-12-12', 'Cancelado'), pz(4, 'Prazo mexido no portal', '2026-12-14'), pz(8, 'Prazo novo', '2027-01-05')],
  'Tarefas': [TF, tf(2, 'Tarefa feita', '11/12/2026', 'Sim', cm=CM), tf(5, 'Concluída só no portal', '13/12/2026'), tf(9, 'Tarefa nova', '04/01/2027', pr='700001', cm=CM[5:6] + CM[:1])]})
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
    a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e)))
    a.goto(F.BASE + '/' + AG + 'index.html'); F.esperar(a, "document.querySelector('#pag h1')", 20000); a.wait_for_timeout(1000); pg.close()
    def ler(arqs):
        a.click('#t-importar'); a.click('#im-bkp'); a.set_input_files('#bk-arq', arqs); a.click('#bk-ler')
    ler([DIF]); a.wait_for_timeout(300)
    ok('Falta o BACKUP_TOTAL' in a.inner_text('#bk-st'), 'só o DIFFERENTIAL: avisa que falta o TOTAL e não lê'); a.click('#bk-c')
    ler([TOT, DIF]); F.esperar(a, "document.getElementById('bk-ok').style.display !== 'none'", 15000)
    t = a.inner_text('#bk-res'); print('  ', t.replace('\n', ' | ')[:500], flush=True)
    ok('4 atividades (2 concluídas, 1 canceladas, 1 com data ou hora nova, 1 com responsável novo' in t and '1 processos' in t, 'resumo mostra o que muda')
    a.click('#bk-ok'); F.esperar(a, "document.getElementById('bk-st').textContent.indexOf('Pronto') >= 0", 15000); a.wait_for_timeout(600)
    X = dict(F.listar('agTeste_atividades')); K = dict(F.listar('agTeste_casos'))
    ok(X['ast_1']['data'] == '2026-12-30' and X['ast_1']['responsavel'] == U['chefe'] and X['ast_1']['etiquetas'] == ['e2'], 'prazo: data, responsável e etiqueta do Astrea, sem duplicar')
    ok('10/12/2026 → 30/12/2026' in X['ast_1']['historico'][-1]['txt'], 'histórico guarda a data antiga')
    ok(X['ast_2']['concluida'] and X['ast_2']['concluidaEm'].startswith('2026-12-11'), 'tarefa concluída no Astrea')
    ok(X['ast_3']['concluida'] and len(X['ast_3']['etiquetas']) == 2, 'prazo cancelado com a etiqueta')
    ok(X['ast_4']['data'] == '2026-12-28', 'data mudada no portal fica'); ok(X['ast_5']['concluida'], 'concluída no portal continua concluída')
    ok(X['ast_6']['concluida'], 'fechada antes do TOTAL também fecha')
    n = X['astb_700009']; ok(len(X) == 8 and n['responsavel'] == U['ana'] and n['etiquetas'] == ['e1'] and n['paiId'] == 'ast_1' and n['casoId'] == 'caso_x', 'novas: responsável, etiqueta, prazo e processo certos')
    q = X['ast_2']['comentarios']; da = [c for c in q if c.get('astrea')]
    ok([(c['txt'], c['uid']) for c in da] == [(c[2].strip(), U['ana'] if c[0] == '800001' else U['chefe']) for c in CM], 'comentários separados como no Astrea: textos, autores, ordem, repetidos e sem corte')
    ok([c['em'] for c in da][1:3] == ['2026-12-01T13:05:00.000Z', '2026-12-02T14:00:00.000Z'], 'cada comentário com a sua data')
    ok([c['id'] for c in q if not c.get('astrea')] == ['mportal'], 'comentário escrito no portal continua')
    a.goto(F.BASE + '/' + AG + 'index.html'); F.esperar(a, "document.querySelector('#pag h1')", 20000); a.wait_for_timeout(1000)
    a.evaluate("(function(){ var l = document.createElement('a'); l.href = '?agenda=ast_2'; document.body.appendChild(l); l.click(); l.remove(); })()"); a.wait_for_timeout(900)
    if not a.query_selector('.cm') and a.query_selector('[data-aba=comentarios]'): a.click('[data-aba=comentarios]'); a.wait_for_timeout(400)
    cm = a.evaluate("[...document.querySelectorAll('.cm')].map(function(x){ return x.innerText; }).join('\\n')")
    ok('@Ana Fictícia pode concluir' in cm and '](800001)' not in cm, 'menção do Astrea aparece só com o nome')
    a.goto(F.BASE + '/' + AG + 'index.html'); F.esperar(a, "document.querySelector('#pag h1')", 20000); a.wait_for_timeout(1000)
    # v473: links do Astrea nos comentários abrem o item dentro do portal
    LK = 'https://astrea.net.br/#/main/workspace/%5B,%5D/calendar-event/'
    F.gravar('agTeste_atividades/astb_antiga', dict(X['ast_2'], titulo='Tarefa antiga concluída', astreaId='799001', data='2025-03-01', concluida=True, concluidaEm='2025-03-01T12:00:00Z', comentarios=[]))
    F.gravar('agTeste_atividades/com_links', dict(X['ast_1'], titulo='Com links', astreaId='799002', comentarios=[{'id': 'm1', 'uid': U['ana'], 'em': '2026-12-09T12:00:00Z',
        'txt': f'Nova ({LK}700009/TASK), prazo {LK}700001/DEADLINE. antiga {LK}799001/TASK): processo https://astrea.net.br/#/main/folders/detail/600001?isNew=true falta {LK}711111/TASK'}]))
    a.wait_for_timeout(1200)
    a.evaluate("window.__fora = []; window.open = function(u){ window.__fora.push(u); return null; }; 0")
    def clicar(cod):
        a.evaluate("(function(){ document.querySelectorAll('#fundo-det, #fundo-caso').forEach(function(x){ x.remove(); }); var l = document.createElement('a'); l.href = '?agenda=com_links'; document.body.appendChild(l); l.click(); l.remove(); })()"); a.wait_for_timeout(600)
        if a.query_selector('#fundo-det [data-aba=comentarios]'): a.click('#fundo-det [data-aba=comentarios]'); a.wait_for_timeout(300)
        a.click(f'.cm a[href*="/{cod}"]'); a.wait_for_timeout(1200)
        return a.inner_text('#fundo-det') if a.query_selector('#fundo-det') else ''
    ok('Tarefa nova' in clicar('700009'), 'link do Astrea: abre a tarefa no portal')
    ok('Prazo remarcado' in clicar('700001'), 'link do Astrea: abre o prazo no portal')
    ok('Tarefa antiga concluída' in clicar('799001'), 'link do Astrea: abre a tarefa antiga, buscada no servidor')
    clicar('600001'); ok(bool(a.query_selector('#fundo-caso')) and 'Caso Fictício' in a.inner_text('#fundo-caso'), 'link do Astrea: abre o processo no portal')
    a.screenshot(path=os.path.join(os.environ.get('FOTOS', tmp), 'lk-caso.png'))
    ok(a.evaluate("window.__fora.length") == 0, 'nada foi para o Astrea'); clicar('711111')
    ok('711111' in ''.join(a.evaluate("window.__fora")), 'o que não existe no portal continua indo para o Astrea')
    a.goto(F.BASE + '/' + AG + 'index.html'); F.esperar(a, "document.querySelector('#pag h1')", 20000); a.wait_for_timeout(1000)
    novo = [v for v in K.values() if v['titulo'] == 'Caso Novo Fictício']
    ok(len(K) == 2 and K['caso_x']['status'] == 'arquivado' and novo[0]['clientes'] == ['astc_500001'], 'processo encerrado e caso novo ligado ao cliente')
    ler([DIF, TOT]); F.esperar(a, "document.getElementById('bk-ok').style.display !== 'none'", 15000)
    ok(not a.query_selector('#bk-mud') and '0 novas' in a.inner_text('#bk-res'), 'segunda vez: nada novo nem diferente')
    ok(not erros, 'sem erros de script ' + '; '.join(erros[:3])); b.close()
print('\nRESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas)); sys.exit(1 if falhas else 0)
