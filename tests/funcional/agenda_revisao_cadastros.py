# -*- coding: utf-8 -*-
"""Agenda › Importar do Astrea › Atualizar cadastros (11/12/2026), no emulador com regras reais e pessoas FICTÍCIAS:
lê o pacote .json, compara com todos os clientes e contatos, mostra Preencher / Conferidos / Dúvidas, baixa as dúvidas,
grava só o que foi marcado, guarda o histórico na ficha, campos novos no formulário, membro não vê o botão.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/agenda_revisao_cadastros.py"
"""
import io, os, sys, json, time, tempfile
os.environ['IFRAME_OK'] = '/tools/agenda-teste/'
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
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['agenda-teste'], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U[k]}', {'displayName': nome}); F.gravar(f'organograma/{U[k]}', {'nome': nome})
import re as _re
for _cid in _re.findall(r"id: *'([^']+)'", io.open(os.path.join(F.RAIZ, 'comunicados.js'), encoding='utf-8').read()):
    for k in U: F.gravar(f'comunicadosCiencia/{_cid}_{U[k]}', {'uid': U[k], 'comunicadoId': _cid})
F.gravar('tabs/agenda-teste', {'label': 'Agenda (teste)', 'url': 'tools/agenda-teste/index.html', 'order': 57})
F.gravar('agTeste_config/geral', {'membros': {U['ana']: 'advogado'}, 'etiquetas': [], 'djenAtualizadoEm': ''})
CL = {
  'astc_1': {'tipo': 'PF', 'perfil': 'cliente', 'nome': 'Cliente Fictício Um', 'astreaId': '9000000000000001', 'doc': '', 'fone': '', 'email': '', 'endereco': '', 'estadoCivil': '', 'nacionalidade': 'Brasileira', 'obs': '', 'seq': 1},
  'astc_2': {'tipo': 'PF', 'perfil': 'contato', 'nome': 'Contato Fictício Dois', 'astreaId': '9000000000000002', 'doc': '', 'fone': '', 'email': '', 'enderecos': [{'logradouro': 'Rua Antiga', 'numero': '5', 'bairro': 'Centro', 'cidade': 'Cidade Teste', 'uf': 'MG', 'cep': ''}], 'obs': '', 'seq': 2},
  'c_3': {'tipo': 'PF', 'perfil': 'contato', 'nome': 'Pessoa Sem Astrea', 'doc': '11144477735', 'fone': '', 'email': '', 'endereco': '', 'profissao': '', 'obs': '', 'seq': 3},
  'astc_4': {'tipo': 'PJ', 'perfil': 'cliente', 'nome': 'Empresa Fictícia Ltda', 'astreaId': '9000000000000004', 'astreaIds': ['9000000000000099'], 'idsAntigos': ['astc_99'], 'doc': '11222333000181', 'fone': '', 'email': '', 'endereco': '', 'obs': '', 'seq': 4},
}
for k, v in CL.items(): F.gravar(f'agTeste_clientes/{k}', v)
PAC = {'formato': 'fb-cadastros-revisao', 'versao': 1, 'base': {'9000000000000001': {'nome': 'Cliente Fictício Um', 'doc': '', 'tipo': 'PF'},
        '9000000000000002': {'nome': 'Contato Fictício Dois', 'doc': '', 'tipo': 'PF'}, '9000000000000004': {'nome': 'Empresa Fictícia Ltda', 'doc': '11222333000181', 'tipo': 'PJ'}},
  'propostas': [
    {'id': 'p1', 'astreaId': '9000000000000001', 'campo': 'fone', 'valores': ['34999990000'], 'auto': True, 'vinculo': 'doc', 'fonte': 'PASTA FICTICIA/procuracao.pdf', 'pagina': '1'},
    {'id': 'p2', 'astreaId': '9000000000000001', 'campo': 'estadoCivil', 'valores': ['Casado(a)', 'Solteiro(a)'], 'auto': False, 'vinculo': 'doc', 'fonte': 'a.pdf'},
    {'id': 'p3', 'astreaId': '9000000000000001', 'campo': 'naturalidade', 'valores': ['Cidade Teste/MG'], 'auto': True, 'vinculo': 'doc', 'fonte': 'rg.pdf'},
    {'id': 'p4', 'astreaId': '9000000000000002', 'campo': 'endereco', 'valores': ['Rua Nova, 99 - Bairro Novo'], 'auto': True, 'vinculo': 'doc', 'fonte': 'b.pdf'},
    {'id': 'p5', 'astreaId': '9000000000000004', 'campo': 'im', 'valores': ['123.456-00'], 'auto': True, 'vinculo': 'doc', 'fonte': 'contrato.pdf'},
    # cadastro do Astrea que foi juntado no astc_4 (Juntar repetidos): o código antigo ainda acha o que ficou
    {'id': 'p6', 'astreaId': '9000000000000099', 'campo': 'site', 'valores': ['www.ficticia.test'], 'auto': True, 'vinculo': 'doc', 'fonte': 'site.pdf'},
  ],
  'novos': [{'id': 'n1', 'nome': 'PESSOA SEM ASTREA', 'doc': '11144477735', 'tipo': 'PF', 'campos': {'profissao': 'Motorista', 'cnh': '01234567890'}, 'auto': ['profissao', 'cnh'], 'fonte': 'c.pdf'}],
  'respostas': [{'astreaId': '9000000000000002', 'campo': 'endereco', 'valor': 'Rua Nova, 99 - Bairro Novo', 'decisao': 'confirmado', 'documento': 'PASTA FICTICIA/comprovante.pdf', 'pagina': '1', 'dataDoc': '2026-11-01'}]}
tmp = tempfile.mkdtemp(); ARQ = os.path.join(tmp, 'revisao-ficticia.json'); io.open(ARQ, 'w', encoding='utf-8').write(json.dumps(PAC, ensure_ascii=False))
F.subir_site()
URL = F.BASE + '/tools/agenda-teste/index.html'
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
    erros = []
    def abrir(quem):
        ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{quem}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
        t = ctx.new_page(); t.on('dialog', F.aceitar); t.on('pageerror', lambda e: erros.append(quem + ': ' + str(e)))
        t.goto(URL); F.esperar(t, "document.querySelector('#pag h1')", 20000); t.wait_for_timeout(1200); pg.close(); t.wait_for_timeout(500); return t
    a = abrir('chefe')
    a.click('#t-importar'); a.wait_for_timeout(300)
    ok(a.is_visible('#im-rev'), 'admin vê "Atualizar cadastros" na janela Importar do Astrea')
    a.click('#im-rev'); a.wait_for_timeout(300)
    a.set_input_files('#rc-arq', ARQ); a.click('#rc-ler')
    F.esperar(a, "document.getElementById('rc-g-pre')", 10000); a.wait_for_timeout(300)
    txt = a.inner_text('#rc-res'); print('  resumo:', txt.replace('\n', ' | ')[:600], flush=True)
    ok('Preencher campos vazios: 6 campos em 3 cadastros' in txt, 'preencher: fone + naturalidade (Um), IM + site pelo código antigo do Astrea (Empresa juntada), profissão + CNH (Sem Astrea)')
    ok('Conferidos no documento pessoal: 1 campos em 1 cadastros' in txt and 'Rua Antiga' in txt, 'conferido: endereço do Dois, mostrando o antigo riscado')
    ok('Dúvidas (não grava): 1 campos' in txt and 'vários valores encontrados 1' in txt, 'dúvida: estado civil com 2 valores')
    ok(a.is_visible('#rc-duv'), 'botão Baixar dúvidas aparece')
    with a.expect_download() as dl: a.click('#rc-duv')
    d = json.loads(io.open(dl.value.path(), encoding='utf-8').read())
    ok(d['formato'] == 'fb-cadastros-duvidas' and len(d['itens']) == 1 and d['itens'][0]['campo'] == 'estadoCivil' and d['itens'][0]['cid'] == 'astc_1', 'arquivo de dúvidas com o cadastro e o campo')
    # grava só "preencher" primeiro
    a.uncheck('#rc-g-conf'); a.click('#rc-ok'); F.esperar(a, "document.getElementById('rc-st').textContent.indexOf('Pronto') >= 0", 15000); a.wait_for_timeout(800)
    cl = dict(F.listar('agTeste_clientes'))
    ok(cl['astc_1'].get('fone') == '(34) 99999-0000' and cl['astc_1'].get('naturalidade') == 'Cidade Teste/MG', 'gravou telefone (com máscara) e naturalidade')
    ok(cl['c_3'].get('profissao') == 'Motorista' and cl['c_3'].get('cnh') == '01234567890', 'pessoa sem Astrea completada pelo CPF')
    ok(cl['astc_4'].get('im') == '123.456-00', 'PJ ganhou inscrição municipal')
    ok(cl['astc_4'].get('site') == 'www.ficticia.test', 'cadastro juntado: dado do código antigo do Astrea foi para o que ficou')
    ok(not cl['astc_1'].get('estadoCivil'), 'dúvida não foi gravada')
    ok(cl['astc_2']['enderecos'][0]['logradouro'] == 'Rua Antiga' and len(cl['astc_2']['enderecos']) == 1, 'conferido desmarcado não foi gravado')
    h = cl['astc_1'].get('atualizacoes') or []
    ok(len(h) == 2 and h[0]['por'] == U['chefe'] and h[0]['fonte'], 'histórico com quem gravou e a fonte')
    ok(cl['astc_1'].get('seq') == 1 and cl['astc_1'].get('nacionalidade') == 'Brasileira', 'resto do cadastro intacto')
    # de novo: agora só o conferido
    a.click('#rc-x'); a.click('#t-importar'); a.wait_for_timeout(300); a.click('#im-rev'); a.wait_for_timeout(300)
    a.set_input_files('#rc-arq', ARQ); a.click('#rc-ler'); F.esperar(a, "document.getElementById('rc-g-pre')", 10000); a.wait_for_timeout(300)
    txt = a.inner_text('#rc-res')
    ok('Preencher campos vazios: 0 campos' in txt, 'segunda vez: nada a preencher (não repete)')
    a.click('#rc-ok'); F.esperar(a, "document.getElementById('rc-st').textContent.indexOf('Pronto') >= 0", 15000); a.wait_for_timeout(800)
    cl = dict(F.listar('agTeste_clientes')); e = cl['astc_2']['enderecos']
    ok(len(e) == 2 and e[0]['logradouro'] == 'Rua Nova, 99 - Bairro Novo' and e[1]['logradouro'] == 'Rua Antiga', 'conferido: endereço novo no topo, antigo mantido')
    ok(cl['astc_2']['atualizacoes'][0]['antes'].startswith('Rua Antiga, 5'), 'histórico guarda o endereço anterior')
    a.click('#rc-x')
    # ficha e formulário
    a.click('#subnav button[data-sub="clientes"]'); a.wait_for_timeout(500)
    a.click('[data-cli="astc_1"]'); a.wait_for_timeout(400)
    fic = a.inner_text('.fundo-modal')
    ok('Naturalidade' in fic and 'Cidade Teste/MG' in fic and 'Dados atualizados pelos documentos (2)' in fic, 'ficha mostra naturalidade e o histórico')
    a.click('#cl-ed'); a.wait_for_timeout(400)
    ok(a.input_value('#fc-natu') == 'Cidade Teste/MG' and a.is_visible('#fc-cnh') and not a.is_visible('#fc-im'), 'formulário PF: naturalidade/CNH visíveis, IM escondido')
    a.fill('#fc-pis', '12345678901'); a.click('#fc-salvar'); a.wait_for_timeout(1200)
    cl = dict(F.listar('agTeste_clientes'))
    ok(cl['astc_1'].get('pis') == '12345678901' and len(cl['astc_1'].get('atualizacoes') or []) == 2, 'editar à mão grava PIS e mantém o histórico')
    a.click('#cl-x'); a.wait_for_timeout(300); a.click('[data-cli="astc_4"]'); a.wait_for_timeout(400); a.click('#cl-ed'); a.wait_for_timeout(400)
    ok(a.is_visible('#fc-im') and a.input_value('#fc-im') == '123.456-00' and not a.is_visible('#fc-natu'), 'formulário PJ: IM visível, naturalidade escondida')
    a.click('#fc-cancelar')
    # 20/12: contato mostra Ctt-, cliente Cli- (mesmo número); busca acha pelos dois
    a.wait_for_timeout(300); a.keyboard.press('Escape'); a.wait_for_timeout(200)
    l2 = a.inner_text('[data-cli="astc_2"]'); l1 = a.inner_text('[data-cli="astc_1"]')
    ok('Ctt-2' in l2 and 'Cli-2' not in l2 and 'Cli-1' in l1, 'lista: contato com Ctt-2, cliente com Cli-1')
    a.fill('#c-busca', 'Cli-2'); a.wait_for_timeout(500)
    ok(a.is_visible('[data-cli="astc_2"]') and not a.is_visible('[data-cli="astc_1"]'), 'busca por Cli-2 ainda acha o contato')
    a.fill('#c-busca', 'Ctt-2'); a.wait_for_timeout(500)
    ok(a.is_visible('[data-cli="astc_2"]'), 'busca por Ctt-2 acha o contato')
    a.fill('#c-busca', ''); a.wait_for_timeout(300)
    a.click('[data-cli="astc_2"]'); a.wait_for_timeout(400)
    ok('Ctt-2' in a.inner_text('.fundo-modal'), 'ficha do contato mostra Ctt-2'); a.click('#cl-x'); a.wait_for_timeout(300)
    a.click('#t-importar'); a.wait_for_timeout(300); a.set_input_files('#im-ct', ARQ); a.click('#im-ler'); a.wait_for_timeout(500)
    ok('Atualizar cadastros' in a.inner_text('#im-st'), '.json no campo de contatos avisa para usar Atualizar cadastros')
    a.click('#im-c'); a.wait_for_timeout(300)
    # membro não vê
    t = abrir('ana')
    ok(not t.is_visible('#t-importar'), 'membro não vê Importar do Astrea (nem Atualizar cadastros)')
    ok(not erros, 'sem erros de script: ' + '; '.join(erros[:3]))
    b.close()
print('\nRESULTADO:', 'TUDO OK' if not falhas else '%d FALHA(S)' % len(falhas))
sys.exit(1 if falhas else 0)
