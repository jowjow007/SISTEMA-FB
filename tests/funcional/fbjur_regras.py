# -*- coding: utf-8 -*-
"""F&B-Jur, regras de cadastro (01/01/2027), no emulador com regras reais e pessoas FICTÍCIAS: cliente com CPF/CNPJ e endereço
com CEP obrigatórios, documento repetido barrado, aviso de nome parecido, processo só com número, aviso de número repetido,
caso sempre com cliente, etiquetas só por quem o administrador marcou (tela e servidor), filtro dos processos em menu, topo numa linha.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/fbjur_regras.py"
"""
import io, os, sys, json
os.environ['IFRAME_OK'] = '/tools/agenda-teste/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
FOTOS = os.environ.get('FOTOS', ''); falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
NOMES = {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro'), 'bia': ('Bia Fictícia', 'membro')}
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in NOMES}
for k, (nome, role) in NOMES.items():
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado', U['bia']: 'advogado'}, 'etiquetas': [{'id': 'e1', 'nome': 'Urgente', 'cor': '#ef5b04'}], 'djenAtualizadoEm': ''})
END = [{'rotulo': 'Residencial', 'cep': '38400000', 'logradouro': 'Rua Fictícia', 'numero': '1', 'complemento': '', 'bairro': 'Centro', 'cidade': 'Cidade Teste', 'uf': 'MG'}]
F.gravar('agTeste_clientes/c1', {'tipo': 'PF', 'perfil': 'cliente', 'nome': 'João Carlos Exemplo', 'doc': '52998224725', 'enderecos': END, 'obs': '', 'seq': 1})
F.gravar('agTeste_clientes/c2', {'tipo': 'PF', 'perfil': 'cliente', 'nome': 'Cadastro Antigo Incompleto', 'doc': '', 'obs': '', 'seq': 2})
N1 = '50001112220268130702'
for i, (st, resp) in enumerate([('ativo', 'ana'), ('ativo', 'bia'), ('arquivado', 'ana')]):
    F.gravar(f'agTeste_casos/k{i}', {'tipo': 'processo', 'titulo': f'Processo Fictício {i}', 'clientes': ['c1'], 'contraria': '', 'numero': N1 if i == 0 else f'5000111222026813071{i}', 'area': 'Cível', 'fase': 'Inicial',
        'responsavel': U[resp], 'status': st, 'etiquetas': [], 'obs': '', 'seq': i + 1})
F.subir_site(); URL = F.BASE + '/tools/agenda-teste/index.html'
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    def abrir(quem):
        ctx = F.novo_contexto(b)
        ctx.route('https://viacep.com.br/**', lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'logradouro': 'Avenida Ficticia', 'bairro': 'Centro', 'localidade': 'Cidade Teste', 'uf': 'MG'})))
        pg = F.entrar(ctx, f'{quem}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        t = ctx.new_page(); t.set_viewport_size({'width': 1440, 'height': 860}); t.on('dialog', F.aceitar); t.on('pageerror', lambda e: erros.append(quem + ': ' + str(e)))
        t.goto(URL); F.esperar(t, "document.querySelector('#pag h1') && !window.__fbjurParcial", 30000); t.wait_for_timeout(1000); pg.close(); return t
    def foto(t, n):
        if FOTOS: t.screenshot(path=os.path.join(FOTOS, n + '.png'))
    def sub(t, s): t.click(f'#subnav button[data-sub="{s}"]'); t.wait_for_timeout(400)
    def endereco(t):
        t.click('#fc-end-add'); t.wait_for_timeout(200); t.type('#en-cep', '38400000'); t.wait_for_timeout(700); t.fill('#en-num', '120'); t.click('#en-ok'); t.wait_for_timeout(200)
    def nomes(): return sorted(d.get('nome') for i, d in F.listar('agTeste_clientes'))
    a = abrir('ana')
    # ---- topo
    y = a.evaluate("['#f-visao','#b-novo'].map(s => Math.round(document.querySelector(s).getBoundingClientRect().top))")
    ok(y[0] == y[1], f'filtros na mesma altura do +: {y}')
    ok('Prazos, tarefas, audiências e compromissos' not in a.inner_text('#pag') and 'TESTE' not in a.inner_text('#pag'), 'frase e TESTE saíram do topo')
    foto(a, '1-agenda')
    # ---- cliente
    ok(a.locator('.desatual').count() == 1 and 'confira prazos e tarefas no Astrea' in a.inner_text('.desatual'), 'faixa vermelha de dados desatualizados na agenda')
    sub(a, 'clientes'); ok(a.locator('.desatual').count() == 0, 'faixa só na tela de tarefas'); foto(a, '2-clientes'); a.click('#c-novo'); a.wait_for_timeout(300)
    av = lambda: a.inner_text('#fc-aviso')
    a.fill('#fc-nome', 'Pedro Novo Ficticio'); a.click('#fc-salvar'); ok('CPF' in av() and 'obrigatório' in av(), 'sem CPF não cadastra: ' + av())
    a.type('#fc-doc', '11111111112'); a.click('#fc-salvar'); ok('não existe' in av(), 'CPF inválido barrado')
    a.fill('#fc-doc', ''); a.type('#fc-doc', '52998224725'); a.click('#fc-salvar'); a.wait_for_timeout(200)
    ok(a.locator('.je .je-item').count() == 1 and a.locator('#je-ok').count() == 0, 'CPF repetido: mostra o cadastro e não oferece cadastrar outro'); foto(a, '3-cpf-repetido'); a.click('#je-v')
    a.fill('#fc-doc', ''); a.type('#fc-doc', '11144477735'); a.click('#fc-salvar'); ok('endereço com CEP' in av(), 'sem endereço não cadastra')
    endereco(a); a.fill('#fc-nome', 'joao carlos de exemplo'); a.click('#fc-salvar'); a.wait_for_timeout(200)
    ok('João Carlos Exemplo' in a.inner_text('.je'), 'nome parecido abre o aviso'); foto(a, '4-nome-parecido')
    a.click('#je-v'); a.wait_for_timeout(100); ok(a.locator('#fc-nome').count() == 1 and len(nomes()) == 2, 'Voltar mantém o formulário e nada foi gravado')
    a.click('#fc-salvar'); a.click('#je-ok'); a.wait_for_timeout(1500); ok(len(nomes()) == 3, 'é outra pessoa: cadastra'); a.click('#cl-x')
    a.click('#c-novo'); a.wait_for_timeout(200); a.fill('#fc-nome', 'João Carlos Exemplo'); a.type('#fc-doc', '39053344705'); endereco(a); a.click('#fc-salvar'); a.wait_for_timeout(200)
    a.click('[data-je="0"]'); a.wait_for_timeout(400); ok(a.locator('#cl-ed').count() == 1 and len(nomes()) == 3, '"É esta" abre o cadastro que já existe, sem criar outro'); a.click('#cl-x')
    a.click('#c-novo'); a.wait_for_timeout(200); a.select_option('#fc-tipo', 'PJ'); a.fill('#fc-nome', 'Padaria Inventada Ltda'); a.type('#fc-doc', '12abc34501de35')
    ok(a.input_value('#fc-doc') == '12.ABC.345/01DE-35', 'CNPJ novo, com letras: ' + a.input_value('#fc-doc')); endereco(a); a.click('#fc-salvar'); a.wait_for_timeout(1500)
    ok('Padaria Inventada Ltda' in nomes(), 'CNPJ com letras aceito'); a.click('#cl-x')
    a.click('#c-novo'); a.wait_for_timeout(200); a.select_option('#fc-perfil', 'contato'); a.fill('#fc-nome', 'Contato Solto'); a.click('#fc-salvar'); a.wait_for_timeout(1500)
    ok('Contato Solto' in nomes(), 'contato (parte contrária) entra só com o nome'); a.click('#cl-x')
    a.click('[data-cli="c2"]'); a.click('#cl-ed'); a.wait_for_timeout(200); a.fill('#fc-obs', 'anotação'); a.click('#fc-salvar'); a.wait_for_timeout(1000)
    ok((F.ler('agTeste_clientes/c2') or {}).get('obs') == 'anotação', 'cadastro antigo incompleto continua editável'); a.click('#cl-x')
    a.click('[data-cli="c1"]'); a.click('#cl-ed'); a.wait_for_timeout(200); a.fill('#fc-doc', ''); a.click('#fc-salvar'); ok('não pode ficar sem' in av(), 'não deixa apagar o CPF de quem já tem'); a.click('#fc-x')
    # ---- processo
    sub(a, 'processos'); a.click('#k-novo'); a.wait_for_timeout(300); ak = lambda: a.inner_text('#fk-aviso'); n0 = len(F.listar('agTeste_casos'))
    a.fill('#fk-tit', 'Ação fictícia'); a.click('#fk-salvar'); ok('cliente' in ak(), 'sem cliente não cadastra')
    a.select_option('#fk-tipo', 'caso'); a.click('#fk-salvar'); ok('cliente' in ak(), 'caso sem cliente não cadastra'); a.select_option('#fk-tipo', 'processo')
    a.click('#fk-addcli input'); a.type('#fk-addcli input', 'João Carlos Exemplo'); a.wait_for_timeout(200); a.keyboard.press('Enter'); a.wait_for_timeout(200)
    a.click('#fk-salvar'); ok('Informe o número' in ak(), 'processo sem número não cadastra')
    a.fill('#fk-num', N1); a.click('#fk-salvar'); a.wait_for_timeout(200); ok('já está cadastrado' in a.inner_text('.je'), 'número repetido abre o aviso'); foto(a, '5-processo-repetido')
    a.click('#je-v'); ok(len(F.listar('agTeste_casos')) == n0, 'Voltar não grava'); a.click('#fk-salvar'); a.click('#je-ok'); a.wait_for_timeout(1500)
    ok(len(F.listar('agTeste_casos')) == n0 + 1, 'Cadastrar outro grava'); a.keyboard.press('Escape'); a.evaluate("document.querySelectorAll('.fundo-modal').forEach(f => f.remove())")
    # ---- filtro em menu
    linhas = lambda: a.locator('#pag [data-k]').count()
    ok(linhas() == 3, f'só ativos no começo: {linhas()}'); a.click('#k-filtro'); a.wait_for_timeout(200); foto(a, '6-menu-processos')
    a.click('[data-ks="arquivado"]'); a.click('#kp-ok'); a.wait_for_timeout(300); ok(linhas() == 4, f'ativos e arquivados: {linhas()}')
    a.click('#k-filtro'); a.click('#kp-eu'); a.click('#kp-ok'); a.wait_for_timeout(300); ok(linhas() == 3 and 'minha responsabilidade' in a.inner_text('#k-filtro').lower(), f'só eu: {linhas()}')
    a.click('#k-filtro'); a.click(f'[data-kp="{U["ana"]}"]'); a.click(f'[data-kp="{U["bia"]}"]'); a.click('#kp-ok'); a.wait_for_timeout(300); ok(linhas() == 1, f'só a Bia: {linhas()}')
    # ---- etiquetas
    def etq(t): return t.evaluate("""async () => { const r = firebase.firestore().collection('agTeste_config').doc('geral'); const e = (await r.get()).data().etiquetas;
        try { await r.set({etiquetas: e.concat([{id:'x' + Date.now(), nome:'Via servidor', cor:'#000000'}])}, {merge:true}); return 'gravou'; } catch (x) { return x.code; } }""")
    def ver_et(t): sub(t, 'agenda'); t.click('#f-tags'); t.wait_for_timeout(200); t.click('#et-ger'); t.wait_for_timeout(300); return t.locator('#et-add').count()
    ok(ver_et(a) == 0, 'advogada sem autorização não vê Adicionar etiqueta'); ok(etq(a) == 'permission-denied', 'e o servidor também recusa')
    r = a.evaluate("async () => { try { await firebase.firestore().collection('agTeste_config').doc('geral').set({etiquetadores:[firebase.auth().currentUser.uid]}, {merge:true}); return 'gravou'; } catch (x) { return x.code; } }")
    ok(r == 'permission-denied', 'ninguém se autoriza sozinho'); r = a.evaluate("async () => { try { await firebase.firestore().collection('agTeste_config').doc('geral').set({djenAtualizadoEm:'2027-01-01'}, {merge:true}); return 'gravou'; } catch (x) { return x.code; } }")
    ok(r == 'gravou', 'busca do DJEN continua gravando a data')
    c = abrir('chefe'); ok(ver_et(c) == 1, 'administrador cria etiqueta')
    c.click('#t-equipe'); c.wait_for_timeout(700); c.check(f'[data-etiq="{U["ana"]}"]'); foto(c, '7-equipe'); c.click('#eq-ok'); c.wait_for_timeout(1000)
    ok((F.ler('agTeste_config/geral') or {}).get('etiquetadores') == [U['ana']], 'administrador autoriza a Ana')
    a.wait_for_timeout(600); ok(ver_et(a) == 1 and etq(a) == 'gravou', 'Ana autorizada cria etiqueta (tela e servidor)')
    d = abrir('bia'); ok(ver_et(d) == 0 and etq(d) == 'permission-denied', 'Bia continua sem poder'); sub(d, 'publicacoes'); foto(d, '8-publicacoes')
    d.set_viewport_size({'width': 390, 'height': 800}); sub(d, 'processos'); ok(d.evaluate('document.documentElement.scrollWidth') <= 392, 'celular sem rolagem para o lado'); foto(d, '9-celular')
    ok(not erros, 'sem erro de script: ' + ' | '.join(erros)[:300]); b.close()
print('\nFALHAS: ' + str(len(falhas)) if falhas else '\nTUDO CERTO', flush=True); sys.exit(1 if falhas else 0)
