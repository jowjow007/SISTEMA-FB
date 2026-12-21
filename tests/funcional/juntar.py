# -*- coding: utf-8 -*-
"""v391/v392/v397: Arquivos › Juntar repetidos — clientes e processos (a etapa de pastas saiu na v392). Pessoas e dados fictícios, regras reais.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/juntar.py"
"""
import io, os, sys
os.environ['IFRAME_OK'] = '/tools/agenda-teste/,/tools/arquivos/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + ('' if c or not det else '  [' + str(det)[:400] + ']'), flush=True)
    if not c: falhas.append(m)

NA = '50012345620268130702'
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste', 'arquivos', 'redacao'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar(f'organograma/{U[k]}', {'nome': nome})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})

def cli(i, d): F.gravar('agTeste_clientes/' + i, dict({'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': '2026-01-02T10:00:00Z'}, **d))
cli('c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12, 'doc': '11111111111', 'fone': '(34) 99999-0000', 'astreaId': '1000001', 'astrea': True})
cli('c1b', {'nome': 'MARIA FICTICIA SILVA', 'seq': 40, 'doc': '111.111.111-11', 'email': 'maria@exemplo.test', 'obs': 'Observação do cadastro repetido', 'astreaId': '1000002'})
cli('c2', {'nome': 'João Exemplo', 'seq': 13, 'fone': '(34) 98888-1111'})
cli('c2b', {'nome': 'JOAO EXEMPLO', 'seq': 41})
cli('c3', {'nome': 'Pedro Homônimo', 'seq': 14, 'doc': '22222222222'})
cli('c3b', {'nome': 'Pedro Homonimo', 'seq': 42, 'doc': '33333333333'})
cli('c4', {'nome': 'Ana Teste Fictícia', 'seq': 15, 'fone': '(34) 97777-0000'})
cli('c4b', {'nome': 'ANA TESTE FICTICIA', 'seq': 43, 'fone': '(31) 96666-1111', 'email': 'outra@exemplo.test'})
# v397: CPF/CNPJ escrito no nome (números de teste válidos, não pertencem a ninguém) e nomes parecidos
cli('c5', {'nome': 'Beatriz Fictícia Souto', 'seq': 16})
cli('c5b', {'nome': 'BEATRIZ FICTICIA SOUTO - CPF: 529.982.247-25', 'seq': 44})
cli('c6', {'nome': 'Empresa Fictícia Ltda - CNPJ: 11.222.333/0001-81', 'seq': 17})
cli('c7', {'nome': 'Fulano Inválido - CPF: 123.456.789-00', 'seq': 18})
cli('c8', {'nome': 'Carla Fictícia Sardinha', 'seq': 19, 'fone': '(34) 95555-0000'})
cli('c8b', {'nome': 'CARLA FICTICIA SARDNHA', 'seq': 45})
cli('c9', {'nome': 'Rodrigo Fictício Lemos', 'seq': 20, 'fone': '(34) 94444-0000'})
cli('c9b', {'nome': 'RODRIGO FICTICIO LEMOS e outro(a)(s)', 'seq': 46})
cli('c9c', {'nome': 'Rodrigo Fictício Lemos (VÍTIMA)', 'seq': 47})

def caso(i, d): F.gravar('agTeste_casos/' + i, dict({'tipo': 'processo', 'contraria': '', 'numero': '', 'tribunal': '', 'orgao': '', 'status': 'ativo', 'obs': '', 'etiquetas': [], 'criadoEm': '2026-01-03T10:00:00Z'}, **d))
caso('k1', {'seq': 5, 'titulo': 'Ação de cobrança', 'clientes': ['c1'], 'numero': NA, 'tribunal': 'TJMG', 'contraria': 'Banco Fictício', 'astreaId': '5000001'})
caso('k1b', {'seq': 9, 'titulo': 'Cobrança Maria', 'clientes': ['c1b'], 'numero': NA, 'orgao': '2ª Vara Fictícia', 'status': 'arquivado', 'docsAstrea': [{'id': 'd1', 'desc': 'Doc fictício'}]})
caso('k2', {'tipo': 'caso', 'seq': 6, 'titulo': 'Consultoria contrato', 'clientes': ['c2']})
caso('k2b', {'tipo': 'caso', 'seq': 10, 'titulo': 'Consultoria Contrato', 'clientes': ['c2b']})

def arq(i, cli_, caso_, pasta):
    F.gravar('arquivos/' + i, {'chave': 'c/%s/%s/outros/20261201-100000-abcdef-%s.pdf' % (cli_, caso_ or 'geral', i), 'nome': i + '.pdf', 'tamanho': 10, 'tipo': 'application/pdf',
        'clienteId': cli_, 'clienteNome': 'x', 'casoId': caso_, 'casoTitulo': '', 'categoria': 'outros', 'obs': '', 'enviadoPor': U['chefe'], 'enviadoPorNome': 'Chefe Fictício',
        'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'}, 'excluido': False, 'origem': 'portal', 'pasta': pasta})
arq('a1', 'c1b', 'k1b', 'PROCURAÇÃO')
arq('a2', 'c1', 'k1', 'Procurações')
arq('a3', 'c1', 'k1', 'Procurações')
arq('a4', 'c1', 'k1', 'procuracao/2024')
arq('a5', 'c1', '', '1. DOCUMENTOS')
arq('a6', 'c1', '', 'Documentos')
arq('a7', 'c2b', '', '')
arq('a8', 'c5b', '', '')
F.gravar('agTeste_atividades/at1', {'tipo': 'prazo', 'titulo': 'Prazo fictício', 'data': '2026-12-30', 'casoId': 'k1b', 'concluida': False, 'responsavel': U['chefe'], 'etiquetas': [], 'comentarios': [], 'checklist': [], 'historico': [], 'hora': '', 'prioridade': 'Baixa', 'coluna': 'A Fazer', 'descricao': ''})
F.gravar('agTeste_andamentos/an1', {'casoId': 'k1b', 'data': '2026-11-01', 'texto': 'Andamento fictício'})
F.gravar('agTeste_publicacoes/p1', {'casoId': 'k1b', 'numero': NA, 'texto': 'Publicação fictícia', 'status': 'nova'})
F.gravar('peticoes/pt1', {'titulo': 'Petição fictícia', 'clienteId': 'c1b', 'clienteNome': 'x', 'casoId': 'k1b', 'casoTitulo': 'x', 'excluido': False, 'status': 'rascunho', 'modelo': 'peticao'})
F.subir_site()

with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    erros = []
    ctx = F.novo_contexto(b)
    F.entrar(ctx, 'chefe@exemplo.test').close()
    j = ctx.new_page(); j.on('dialog', F.aceitar); j.on('pageerror', lambda e: erros.append(str(e))); j.set_viewport_size({'width': 1366, 'height': 900})

    print('\n[Ana não abre]')
    cta = F.novo_contexto(b); F.entrar(cta, 'ana@exemplo.test').close()
    ja = cta.new_page(); ja.goto(F.BASE + '/tools/arquivos/juntar.html')
    ok(F.esperar(ja, "document.getElementById('gate').innerText.includes('Só o administrador')", 15000), 'membro não usa a página')
    cta.close()

    print('\n[Clientes]')
    j.goto(F.BASE + '/tools/arquivos/juntar.html')
    F.esperar(j, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000)
    j.click('#b-ler')
    ok(F.esperar(j, "document.getElementById('passo-cli').style.display === ''", 20000), 'lê e mostra as etapas')
    with j.expect_download() as dl:
        j.click('#b-planilha')
    txt = open(dl.value.path(), encoding='utf-8-sig', newline='').read()
    linhas = txt.split('\r\n')
    ok(linhas[0].startswith('Código;Nome;Classificação') and len(linhas) == 18, 'planilha dos clientes: cabeçalho + 17 clientes', linhas[:2])
    ok(any(l.startswith('Cli-12;Maria Fictícia da Silva;') and ';1;5;sim;' in l for l in linhas), 'traz processos, arquivos e se veio do Astrea', [l for l in linhas if 'Cli-12' in l])
    print('\n[CPF/CNPJ no nome]')
    nm = j.evaluate("[...document.querySelectorAll('#lista-nomes .grupo')].map(e => [e.innerText.replace(/\\s+/g,' '), e.querySelector('input').checked, e.querySelector('input').disabled])")
    ok(len(nm) == 3, 'acha os 3 cadastros com número no nome', nm)
    ok(any('BEATRIZ' in x[0] and '→ BEATRIZ FICTICIA SOUTO · CPF 529.982.247-25' in x[0] and x[1] for x in nm) and any('→ Empresa Fictícia Ltda · CNPJ 11.222.333/0001-81' in x[0] and x[1] for x in nm),
       'CPF e CNPJ válidos vêm marcados, com o nome limpo', nm)
    ok(any('Fulano' in x[0] and 'não confere' in x[0] and not x[1] and x[2] for x in nm), 'número inválido não muda', nm)
    j.click('#b-nomes')
    ok(F.esperar(j, "document.getElementById('log-nomes').innerText.includes('Pronto') && document.getElementById('log-nomes').innerText.includes('Contagem')", 30000), 'arruma', j.inner_text('#log-nomes'))
    c5b = F.ler('agTeste_clientes/c5b'); c6 = F.ler('agTeste_clientes/c6')
    ok(c5b['nome'] == 'BEATRIZ FICTICIA SOUTO' and c5b['doc'] == '529.982.247-25' and c5b['tipo'] == 'PF' and c6['nome'] == 'Empresa Fictícia Ltda' and c6['doc'] == '11.222.333/0001-81' and c6['tipo'] == 'PJ',
       'número vai para o campo CPF/CNPJ e sai do nome', [c5b, c6])
    ok(F.ler('agTeste_clientes/c7')['nome'] == 'Fulano Inválido - CPF: 123.456.789-00' and F.ler('arquivos/a8')['clienteNome'] == 'BEATRIZ FICTICIA SOUTO', 'inválido fica como estava; arquivo mostra o nome novo')

    print('\n[Clientes, com nomes parecidos]')
    F.esperar(j, "document.querySelectorAll('#lista-cli .grupo').length >= 6", 15000)
    g = j.evaluate("[...document.querySelectorAll('#lista-cli .grupo')].map(e => [e.innerText.replace(/\\s+/g,' '), e.querySelector('.g').checked, e.querySelector('input[type=radio]:checked').value])")
    ok(len(g) == 6, '6 grupos de clientes (Pedro com CPFs diferentes fica de fora)', g)
    ok(any('BEATRIZ' in x[0].upper() and x[1] and x[2] == 'c5b' for x in g), 'Beatriz: depois de arrumar o nome, junta (fica o que tem CPF)', g)
    ok(any('parecido' in x[0] and 'SARDNHA' in x[0] and not x[1] for x in g), 'Carla: erro de digitação, nomes parecidos desmarcado', g)
    ok(any('parecido' in x[0] and 'outro(a)(s)' in x[0] and 'VÍTIMA' in x[0] and not x[1] and x[2] == 'c9' for x in g), 'Rodrigo: "e outros" e "(vítima)" no mesmo grupo de parecidos', g)
    j.select_option('#f-cli-tipo', 'par')
    ok(j.evaluate("document.querySelectorAll('#lista-cli .grupo').length") == 2, 'filtro "Nomes parecidos" mostra só esses')
    j.select_option('#f-cli-tipo', '')
    rod = "[...document.querySelectorAll('#lista-cli .grupo')].find(e => e.innerText.includes('outro(a)(s)'))"
    j.evaluate(rod + ".querySelector('input.sem[value=c9c]').click()")
    j.evaluate(rod + ".querySelector('.g').click()")
    ok(j.evaluate(rod + ".innerText.includes('fica separado')"), 'marca "não é o mesmo" em um deles')
    ok(any('CPF/CNPJ' in x[0] and x[1] and x[2] == 'c1' for x in g), 'Maria: mesmo CPF, marcado, fica o cadastro do Astrea mais completo', g)
    ok(any('JOAO' in x[0].upper() and 'cadastro sem dados' in x[0] and x[1] and x[2] == 'c2' for x in g), 'João: mesmo nome com cadastro vazio, marcado', g)
    ok(any('Ana Teste' in x[0] and 'confira' in x[0] and not x[1] for x in g), 'Ana: mesmo nome com telefones diferentes, para conferir (desmarcado)', g)
    if os.environ.get('FOTOS'): j.screenshot(path=os.path.join(os.environ['FOTOS'], 'juntar-1-clientes.png'), full_page=True)
    j.click('#b-cli')
    ok(F.esperar(j, "document.getElementById('log-cli').innerText.includes('Pronto') && document.getElementById('log-cli').innerText.includes('Contagem')", 30000), 'junta', j.inner_text('#log-cli'))
    c1 = F.ler('agTeste_clientes/c1')
    ok(F.ler('agTeste_clientes/c1b') is None and F.ler('agTeste_clientes/c2b') is None and F.ler('agTeste_clientes/c4b') is not None, 'repetidos marcados somem; o desmarcado fica')
    ok(F.ler('agTeste_clientes/c5') is None and F.ler('agTeste_clientes/c9b') is None and F.ler('agTeste_clientes/c9c') is not None and F.ler('agTeste_clientes/c8b') is not None,
       'parecido marcado junta, sem o "não é o mesmo"; parecido desmarcado fica')
    ok(c1.get('email') == 'maria@exemplo.test' and 'Observação do cadastro repetido' in c1.get('obs', '') and c1.get('fone') == '(34) 99999-0000' and c1.get('nome') == 'Maria Fictícia da Silva',
       'o que fica ganha o que faltava e mantém o que tinha', c1)
    ok('c1b' in c1.get('idsAntigos', []) and '1000002' in c1.get('astreaIds', []) and 40 in c1.get('seqAntigos', []), 'guarda id, código do Astrea e Cli- antigos', c1)
    ok(F.ler('agTeste_casos/k1b')['clientes'] == ['c1'] and F.ler('agTeste_casos/k2b')['clientes'] == ['c2'], 'processos passam para o cliente que ficou')
    ok(F.ler('arquivos/a1')['clienteId'] == 'c1' and F.ler('arquivos/a1')['clienteNome'] == 'Maria Fictícia da Silva' and F.ler('arquivos/a7')['clienteId'] == 'c2', 'arquivos também')
    ok(F.ler('peticoes/pt1')['clienteId'] == 'c1', 'e petições')

    print('\n[Processos]')
    F.esperar(j, "document.querySelectorAll('#lista-proc .grupo').length > 0", 15000)
    g = j.evaluate("[...document.querySelectorAll('#lista-proc .grupo')].map(e => [e.innerText.replace(/\\s+/g,' '), e.querySelector('.g').checked, e.querySelector('input[type=radio]:checked').value])")
    ok(len(g) == 2, '2 grupos: mesmo número e mesmo título (agora com cliente em comum)', g)
    ok(any('número' in x[0] and x[1] and x[2] == 'k1' for x in g), 'mesmo número: marcado, fica o do Astrea', g)
    ok(any('confira' in x[0] and not x[1] for x in g), 'mesmo título sem número: para conferir', g)
    j.click('#b-proc')
    ok(F.esperar(j, "document.getElementById('log-proc').innerText.includes('Pronto') && document.getElementById('log-proc').innerText.includes('Contagem')", 30000), 'junta', j.inner_text('#log-proc'))
    k1 = F.ler('agTeste_casos/k1')
    ok(F.ler('agTeste_casos/k1b') is None and F.ler('agTeste_casos/k2b') is not None, 'o repetido some; o não marcado fica')
    ok(k1.get('orgao') == '2ª Vara Fictícia' and k1.get('status') == 'ativo' and [d['id'] for d in k1.get('docsAstrea', [])] == ['d1'] and 'k1b' in k1.get('idsAntigos', []),
       'o que fica ganha vara e documentos, continua ativo, guarda o id antigo', k1)
    ok(all(F.ler(x)['casoId'] == 'k1' for x in ('agTeste_atividades/at1', 'agTeste_andamentos/an1', 'agTeste_publicacoes/p1', 'peticoes/pt1', 'arquivos/a1')),
       'atividade, andamento, publicação, petição e arquivo passam para o processo que ficou')
    ok('Prc-5' in F.ler('arquivos/a1').get('casoTitulo', ''), 'título do processo no arquivo atualizado')

    print('\n[Sem etapa de pastas]')
    ok(j.query_selector('#passo-pas') is None and j.query_selector('#b-pas') is None, 'a página não oferece juntar pastas')
    ok(F.ler('arquivos/a1')['pasta'] == 'PROCURAÇÃO' and F.ler('arquivos/a5')['pasta'] == '1. DOCUMENTOS', 'pastas dos arquivos não mudam')

    print('\n[Agenda reconhece o id antigo]')
    pg = ctx.new_page(); pg.on('dialog', F.aceitar); pg.on('pageerror', lambda e: erros.append('agenda: ' + str(e) + ' @ ' + str(getattr(e, 'stack', ''))[:600]))
    pg.goto(F.BASE + '/tools/agenda-teste/index.html')
    F.esperar(pg, "window.__agenda && (__agenda.D().casos || []).some(k => k.id === 'k1')", 25000); pg.wait_for_timeout(800)
    pg.evaluate("__agenda.abrirCaso('k1b', 'dados')")
    ok(F.esperar(pg, "!!document.querySelector('#fundo-caso') && document.querySelector('#fundo-caso').innerText.includes('2ª Vara Fictícia')", 10000), 'link antigo do processo juntado abre o que ficou')
    pg.close()

    print('\n[Desfazer]')
    for etapa in ('processos', 'clientes', 'nomes'):
        j.click('#b-desfazer')
        ok(F.esperar(j, "document.getElementById('log-desf').innerText.split('Desfeito').length > %d" % ({'processos': 1, 'clientes': 2, 'nomes': 3}[etapa]), 40000), 'desfaz ' + etapa, j.inner_text('#log-desf'))
        F.esperar(j, "!document.getElementById('b-desfazer').disabled || document.getElementById('desf-txt').innerText.includes('Nenhuma')", 30000)
    c1 = F.ler('agTeste_clientes/c1')
    ok(F.ler('agTeste_clientes/c1b') and F.ler('agTeste_clientes/c1b').get('email') == 'maria@exemplo.test' and F.ler('agTeste_clientes/c2b') is not None, 'clientes apagados voltam com os dados')
    ok(not c1.get('email') and 'idsAntigos' not in c1 and c1.get('obs', '') == '', 'o que ficou volta ao que era', c1)
    ok(F.ler('agTeste_casos/k1b') is not None and F.ler('agTeste_casos/k1b')['clientes'] == ['c1b'] and 'docsAstrea' not in F.ler('agTeste_casos/k1') and F.ler('agTeste_casos/k1').get('orgao') == '',
       'processos voltam', [F.ler('agTeste_casos/k1b'), F.ler('agTeste_casos/k1')])
    ok(F.ler('agTeste_atividades/at1')['casoId'] == 'k1b' and F.ler('peticoes/pt1')['clienteId'] == 'c1b' and F.ler('arquivos/a1')['clienteId'] == 'c1b'
       and F.ler('arquivos/a1')['pasta'] == 'PROCURAÇÃO' and F.ler('arquivos/a5')['pasta'] == '1. DOCUMENTOS', 'referências e pastas voltam')
    ok(F.ler('agTeste_clientes/c5b')['nome'] == 'BEATRIZ FICTICIA SOUTO - CPF: 529.982.247-25' and F.ler('agTeste_clientes/c5b')['doc'] == '' and F.ler('agTeste_clientes/c5') is not None
       and F.ler('arquivos/a8')['clienteNome'] == 'x', 'nomes arrumados e parecidos juntados também voltam')
    b.close()

ok(not erros, 'sem erros de script', erros[:3])
ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
print('\nResultado: %d falha(s)' % len(falhas))
for f in falhas: print('  -', f)
sys.exit(1 if falhas else 0)
