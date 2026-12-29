# -*- coding: utf-8 -*-
"""Condomínios › Relatórios Condominiais › Gerar relatórios do período (v406). Dados FICTÍCIOS; portal e /novo/.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/relatorios_auto.py"
"""
import io, os, re, sys, json, tempfile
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
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
D = tempfile.mkdtemp()
CSV = os.path.join(D, 'historico_de_chamados.csv')
cab = 'Protocolo;Nome;Número;Atendente;Tags;Departamento;Conexão;Data de início;Data de encerramento;Assunto(s);Resumo do chamado;Tipo (Receptivo/Ativo)'
lin = [cab,
  '1;Síndico Alfa;5534999990001;Ana;;Recepção;C1;03/12/2026 09:00:00;03/12/2026 09:30:00;;"resumo com ; e\nquebra";Receptivo',
  '2;Síndico Alfa;5534999990001;Ana;;Recepção;C1;10/12/2026 10:00:00;10/12/2026 10:20:00;;;Ativo',
  '3;Portaria Alfa;5534999990002;Ana;;Recepção;C1;15/11/2026 10:00:00;15/11/2026 10:20:00;;;Receptivo',
  '4;Zé Gestor;5534999990003;Ana;;Recepção;C1;11/12/2026 10:00:00;11/12/2026 10:20:00;;;Receptivo',
  '5;Outro Cliente;5534999990009;Ana;;Recepção;C1;11/12/2026 10:00:00;11/12/2026 10:20:00;;;Receptivo']
io.open(CSV, 'w', encoding='utf-8-sig', newline='').write('\r\n'.join(lin))
ASAAS = {'linhas': [
  {'Identificador': 'a1', 'CPF ou CNPJ': '11111111000111', 'Situação': 'Recebida', 'Valor': 1500.5, 'Data de Pagamento': '05/12/2026'},
  {'Identificador': 'a2', 'CPF ou CNPJ': '11111111000111', 'Situação': 'Aguardando pagamento', 'Valor': 999, 'Data de Pagamento': ''},
  {'Identificador': 'a3', 'CPF ou CNPJ': '11111111000111', 'Situação': 'Recebida', 'Valor': 700, 'Data de Pagamento': '20/11/2026'},
  {'Identificador': 'a4', 'CPF ou CNPJ': '22222222000122', 'Situação': 'Confirmada', 'Valor': 300, 'Data de Pagamento': '07/12/2026'},
  {'Identificador': 'a5', 'CPF ou CNPJ': '123.456.789-01', 'Nome': 'Síndico do Beta Sul', 'Situação': 'Recebida', 'Valor': 450, 'Data de Pagamento': '08/12/2026'},
  {'Identificador': 'a6', 'CPF ou CNPJ': '98765432100', 'Nome': 'Outra Pessoa', 'Situação': 'Recebida', 'Valor': 77, 'Data de Pagamento': '08/12/2026'}]}
def semear():
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    for k, role in (('chefe', 'admin'), ('ana', 'membro')):
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': k, 'role': role, 'tabs': ['condominios'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': {'chefe': 'Dr. Chefe Teste', 'ana': 'Ana Fictícia'}[k]})
    F.gravar('tabs/condominios', {'label': 'Condomínios', 'url': 'tools/condominios/index.html', 'order': 5})
    F.gravar('dadosPrivados/condominios', {'json': json.dumps({'condominios': [{'nome': 'Condomínio Alfa'}, {'nome': 'Residencial Beta Sul'}, {'nome': 'Gama'}], 'relatorios': {}, 'procedimentos': {'avisos': ['guardar']}}, ensure_ascii=False)})
    F.gravar('condoUnidades/condominio-alfa', {'condominio': 'Condomínio Alfa', 'unidades': 120, 'ficha': {'cnpj': '11.111.111/0001-11'}})
    F.gravar('agTeste_config/geral', {'membros': {U['chefe']: 'admin', U['ana']: 'assistente'}, 'desligados': [{'id': 'velho1', 'nome': 'Beatriz Saiu', 'ids': ['velho1']}]})
    for i, d in {'c1': {'nome': 'CONDOMINIO ALFA', 'doc': '11.111.111/0001-11'}, 'c2': {'nome': 'Residencial Beta Sul', 'doc': ''}, 'c3': {'nome': 'Fulano Morador', 'doc': ''},
                 'c4': {'nome': 'Alfa Construtora Ltda', 'doc': '99.999.999/0001-99'}}.items(): F.gravar(f'agTeste_clientes/{i}', d)
    for i, d in {'k1': {'titulo': 'NOTIFICAÇÃO UNIDADE 101A - BARULHO', 'clientes': ['c1'], 'tipo': 'caso'},
                 'k2': {'titulo': 'AÇÃO DE COBRANÇA - UNID 202', 'clientes': ['c1'], 'tipo': 'processo', 'numero': '50000000020268130702'},
                 'k3': {'titulo': 'PARECER - PISCINA ALFA', 'clientes': [], 'tipo': 'caso'},
                 'k4': {'titulo': 'CONTRATO DE MANUTENÇÃO <b>', 'clientes': ['c2'], 'tipo': 'caso'},
                 'k5': {'titulo': 'CASO DE OUTRO CLIENTE', 'clientes': ['c3'], 'tipo': 'caso'}}.items(): F.gravar(f'agTeste_casos/{i}', d)
    A = {'a1': ('k1', 'tarefa', 'Redigir notificação', True, '2026-12-04T10:00:00-03:00', U['ana'], '2026-11-20T09:00:00-03:00', []),
         'a2': ('k1', 'tarefa', 'Revisar notificação', False, None, U['chefe'], '2026-12-01T09:00:00-03:00', []),
         'a3': ('k2', 'prazo', 'Manifestação', True, '2026-12-10T10:00:00-03:00', 'velho1', '', []),
         'a4': ('k2', 'tarefa', 'Antiga fora do período', True, '2026-10-10T10:00:00-03:00', U['ana'], '2026-10-01T09:00:00-03:00', []),
         'a5': ('k3', 'tarefa', 'Parecer piscina', True, {'__ts__': '2026-12-08T15:00:00Z'}, 'ex:Marcos Fora', '2026-12-02T09:00:00-03:00', []),
         'a6': ('k3', 'tarefa', 'Cancelada', True, '2026-12-08T10:00:00-03:00', U['ana'], '', ['Cancelada no Astrea']),
         'a7': ('k1', 'compromisso', 'Publicação', True, '2026-12-08T10:00:00-03:00', U['ana'], '', []),
         'a8': ('k2', 'audiencia', 'Audiência de conciliação', False, None, U['chefe'], '2026-12-01T09:00:00-03:00', []),
         'a9': ('k4', 'tarefa', 'Analisar contrato', True, '2026-12-09T10:00:00-03:00', U['ana'], '2026-12-01T09:00:00-03:00', []),
         'a10': ('k5', 'tarefa', 'De outro cliente', True, '2026-12-09T10:00:00-03:00', U['ana'], '', []),
         'a11': ('k1', 'tarefa', 'Cópia antiga duplicada', True, '2026-12-05T10:00:00-03:00', U['ana'], '2026-11-20T09:00:00-03:00', [])}   # v439: Sobras da planilha
    for i, (k, t, tit, feita, em, resp, cri, et) in A.items():
        F.gravar(f'agTeste_atividades/{i}', {'casoId': k, 'tipo': t, 'titulo': tit, 'concluida': feita, 'concluidaEm': em, 'responsavel': resp, 'criadoEm': cri, 'etiquetas': et,
                                             'data': '2027-01-20' if i == 'a8' else '2026-12-15', 'astreaAlteradoPor': resp, **({'cancelada': True, 'duplicadaDe': 'a1'} if i == 'a11' else {})})
    for i, (de, ass, st, quando) in {'e1': ('sindico@alfa.test', 'Dúvida sobre multa', 'respondido', '2026-12-03T12:00:00Z'), 'e2': ('x@y.test', 'Assunto do Condomínio Alfa', 'ignorado', '2026-12-04T12:00:00Z'),
                                     'e3': ('x@y.test', 'Nada a ver', 'pendente', '2026-12-04T12:00:00Z'), 'e4': ('sindico@alfa.test', 'Antigo', 'respondido', '2026-11-04T12:00:00Z')}.items():
        F.gravar(f'emailsConferencia/{i}', {'deEmail': de, 'deNome': 'Fictício', 'assunto': ass, 'status': st, 'recebidoEm': {'__ts__': quando}, 'caixa': 'condominio'})
def lista(): return json.loads(dict(F.listar('dadosPrivados'))['condominios']['json'])
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    for base in ('tools', 'novo/tools'):
        print('==', base, flush=True); semear()
        def abrir(q):
            ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{q}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
            ctx.route('https://portal-fb-asaas.jowjow07.workers.dev/**', lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(ASAAS)))
            a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(f'{F.BASE}/{base}/condominios/index.html'); pg.close()
            F.esperar(a, "dadosCondoStatus === 'ok' && !!currentProfile", 20000); a.evaluate("state.section='relatorios-condominiais'; render()"); return ctx, a
        ctx, a = abrir('chefe')
        ok(a.locator('[data-ra-abrir]').count() == 1, 'admin vê o botão Gerar relatórios do período')
        a.click('[data-ra-abrir]'); a.fill('#ra-de', '2026-12-01'); a.fill('#ra-ate', '2026-12-21'); a.set_input_files('#ra-csv', CSV)
        F.esperar(a, "/5 atendimentos/.test(document.getElementById('ra-st').textContent)", 10000); ok(True, 'lê a planilha do Digisac (5 atendimentos, aspas e quebra de linha)')
        a.click('#ra-ir'); F.esperar(a, "!!document.querySelector('[data-ra-ver]')", 30000)
        cel = a.evaluate("[...document.querySelectorAll('#ra-corpo tbody tr')].map(t=>[...t.children].slice(0,8).map(x=>x.innerText.trim()))")
        print('   ', cel)
        alfa, beta, gama = cel
        ok(alfa[1:8] == ['3', '3', '2', '2', '1', '0', 'R$ 1.500,50'], 'Alfa: 3 casos (2 pelo cliente + 1 pela palavra), 3 concluídas, 2 pendentes, 2 WhatsApp, 1 e-mail (assunto), valor só do período')
        ok(beta[1:4] == ['1', '1', '0'] and beta[4] == '0' and beta[7].startswith('—') and 'sem CNPJ na ficha' in beta[7], 'Beta Sul: 1 caso, sem WhatsApp sugerido, sem CNPJ (valor — e o motivo)')
        ok('nenhum cliente' in gama[0] or gama[1] == '0', 'Gama sem cliente ligado: avisa')
        # ver o relatório
        with ctx.expect_page() as nv: a.click('[data-ra-ver="0"]')
        r = nv.value; r.wait_for_load_state(); F.esperar(r, "document.body && document.body.innerText.length > 200", 15000)
        t = r.inner_text('body'); html = r.content()
        ok('Condomínio Alfa' in t and 'Painel geral' in t and 'Tarefas pendentes' in t and 'Lista completa' in t, 'relatório tem capa, painel, pendentes e lista')
        temas = r'(Ações na Justiça|Ocorrências com moradores|Pareceres jurídicos|Contratos e fornecedores|Assembleias, convenção e regimento|Administração e consultoria)'
        ok(not re.search(temas + r' · \d+(?! (atividades?|tarefas?) em \d+ casos?)', t) and re.search(r'atividades? em \d+ casos?', t) and re.search(r'tarefas? em \d+ casos?', t) and re.search(r'\(\d+ casos?\)', t),
           'números por tema dizem "N atividades/tarefas em X casos" (não parecem número de processos)')
        ok('Redigir notificação' not in t and 'Revisar notificação' in t and 'Audiência de conciliação' in t, 'pendentes certas (concluída não entra)')
        ok('Cópia antiga duplicada' not in t, 'cópia antiga da planilha (cancelada e juntada) não entra')
        ok('Cancelada' not in t and 'Antiga fora do período' not in t and 'De outro cliente' not in t and 'Publicação' not in t, 'cancelada, fora do período, outro cliente e compromisso não entram')
        ok('Beatriz' in t and 'Marcos' in t and 'Ana' in t, 'nomes: desligada, ex: e equipe')
        ok('R$ 1.500,50' in t and 'WhatsApp' in t and 'E-mails' in t, 'valores, WhatsApp e e-mails no relatório')
        ok(not re.search(r'atrasad|vencid|em aberto', re.sub(r'data:[^"]+', '', html), re.I), 'sem "atrasada/vencida/em aberto"')
        ok(r.evaluate("[...document.images].every(i=>i.src.startsWith('data:'))"), 'imagens embutidas')
        r.pdf(path=os.path.join(D, base.replace('/', '-') + '-alfa.pdf'), prefer_css_page_size=True, print_background=True); r.close()
        # ajustar Beta: reunião, destaque, contato do WhatsApp por busca
        a.click('[data-ra-ajustar="1"]'); F.esperar(a, "!!document.getElementById('ra-aj')", 5000)
        a.fill('#ra-busca-wa', 'Gestor'); a.click('[data-ra-add="wa"]')
        a.click('#ra-mais-reu'); a.click('#ra-mais-reu')
        rr = a.locator('.ra-reu'); rr.nth(0).locator('[data-k=d]').fill('2026-12-05'); rr.nth(0).locator('[data-k=i]').fill('18:30'); rr.nth(0).locator('[data-k=f]').fill('22:00')
        rr.nth(0).locator('[data-k=t]').select_option('Assembleia'); rr.nth(0).locator('[data-k=a]').fill('Assembleia <ordinária>')
        rr.nth(1).locator('[data-k=d]').fill('2026-12-12'); rr.nth(1).locator('[data-k=s]').select_option('nao'); rr.nth(1).locator('[data-k=i]').fill('19:00'); rr.nth(1).locator('[data-k=f]').fill('20:00')
        ok(a.locator('input[name=doc][value="12345678901"]').count() == 1 and a.locator('input[name=doc][value="98765432100"]').count() == 0, 'Ajustar sugere o cliente do Asaas com nome parecido (e não os outros)')
        a.check('input[name=doc][value="12345678901"]'); a.fill('#ra-docs', '123')
        a.fill('#ra-emails', 'sindico@alfa.test\nlixo'); a.fill('#ra-dest', 'Acordo fechado com a unidade 202')
        a.click('#ra-aj-ok'); F.esperar(a, "/11 ou 14/.test(document.getElementById('ra-ast').textContent)", 5000); ok(True, 'CPF/CNPJ inválido no Ajustar: avisa e não salva')
        a.fill('#ra-docs', '33.333.333/0001-33')
        a.click('#ra-aj-ok'); F.esperar(a, "!document.getElementById('ra-aj')", 10000)
        cfg = json.loads(dict(F.listar('dadosPrivados'))['relatoriosAuto']['json'])['condominios']['Residencial Beta Sul']
        ok(cfg['whats'] == ['5534999990003'] and cfg['clientes'] == ['c2'] and cfg['emails'] == ['sindico@alfa.test'] and len(cfg['reunioes']) == 2 and cfg['docsAsaas'] == ['12345678901', '33333333000133'], 'ajuste salvo (contato, cliente, e-mail válido, 2 reuniões, 2 CPF/CNPJ do Asaas)')
        cel = a.evaluate("[...document.querySelectorAll('#ra-corpo tbody tr')].map(t=>[...t.children].slice(0,8).map(x=>x.innerText.trim()))")
        ok(cel[1][4] == '1' and cel[1][5] == '1' and cel[1][6] == '2' and cel[1][7] == 'R$ 450,00', 'tabela atualiza: 1 WhatsApp, 1 e-mail (pelo endereço), 2 reuniões, R$ 450,00 pelo CPF do síndico')
        ok(cel[2][7].startswith('—') and 'sem CNPJ' in cel[2][7], 'Gama sem CNPJ: mostra o motivo')
        a.click('[data-ra-ajustar="1"]'); F.esperar(a, "!!document.getElementById('ra-aj')", 5000)
        ok(a.locator('input[name=doc][value="12345678901"]').is_checked() and a.input_value('#ra-docs').strip() == '33.333.333/0001-33', 'Ajustar reabre com os CPF/CNPJ salvos')
        a.click('#ra-aj-x')
        with ctx.expect_page() as nv: a.click('[data-ra-ver="1"]')
        r = nv.value; r.wait_for_load_state(); F.esperar(r, "document.body && document.body.innerText.length > 200", 15000); t = r.inner_text('body')
        ok('Reuniões e assembleias' in t and '3h30' in t and 'não ocorreu' in t and 'Assembleia <ordinária>' in t and 'Acordo fechado' in t and 'R$ 450,00' in t and 'CONTRATO DE MANUTENÇÃO <b>' in t, 'texto escapado; reuniões (3h30, não ocorreu sem horas) e destaque')
        ok('Como ler' in t and 'não entram no total' in t, 'como ler das reuniões')
        r.pdf(path=os.path.join(D, base.replace('/', '-') + '-beta.pdf'), prefer_css_page_size=True, print_background=True); r.close()
        # publicar Alfa e Beta
        a.evaluate("document.querySelector('[data-ra-marca=\"2\"]').checked=false")
        a.click('#ra-pub'); F.esperar(a, "/publicados/.test(document.getElementById('ra-pst').textContent)", 30000)
        L = lista(); ra, rb = L['relatorios'].get('Condomínio Alfa', []), L['relatorios'].get('Residencial Beta Sul', [])
        ok(len(ra) == 1 and len(rb) == 1 and ra[0]['html'] and ra[0]['periodo'] == 'Dez/2026' and 'Gama' not in L['relatorios'], 'publica os 2 marcados, Gama não')
        ok(L['condominios'][0]['nome'] == 'Condomínio Alfa' and L['procedimentos'] == {'avisos': ['guardar']}, 'resto da lista intacto')
        arq = dict(F.listar('arquivosPrivados')); ok(arq[ra[0]['pdf']]['tipo'] == 'text/html', 'arquivo guardado como HTML')
        primeiro = ra[0]['pdf']
        a.click('#ra-pub'); F.esperar(a, "/publicados/.test(document.getElementById('ra-pst').textContent) && !document.getElementById('ra-pub').disabled", 30000); a.wait_for_timeout(600)
        L = lista(); ra = L['relatorios']['Condomínio Alfa']; ok(len(ra) == 1 and ra[0]['pdf'] != primeiro and primeiro not in dict(F.listar('arquivosPrivados')), 'mesmo período de novo: troca, não duplica, e apaga o velho')
        a.click('#ra-x'); a.wait_for_timeout(300)
        ok(a.locator(f'[data-rc-abrir="{ra[0]["pdf"]}"]').count() == 1, 'cartão mostra Abrir (não Baixar PDF)')
        with ctx.expect_page() as nv: a.click(f'[data-rc-abrir="{ra[0]["pdf"]}"]')
        r = nv.value; F.esperar(r, "document.body && /Painel geral/.test(document.body.innerText)", 15000); ok(True, 'Abrir mostra o relatório'); r.close()
        a.click(f'[data-rc-imprimir="{ra[0]["pdf"]}"]'); F.esperar(a, "(document.getElementById('rc-print')||{src:''}).src.indexOf('blob:')===0", 10000); ok(True, 'Imprimir carrega o relatório')
        a.set_viewport_size({'width': 390, 'height': 800}); a.click('[data-ra-abrir]'); a.wait_for_timeout(300)
        ok(a.evaluate("document.documentElement.scrollWidth<=innerWidth"), 'celular sem rolagem lateral'); a.screenshot(path=os.path.join(D, base.replace('/', '-') + '-cel.png'))
        a.click('#ra-x'); a.set_viewport_size({'width': 1280, 'height': 900})
        if base == 'tools':
            ctx2, m = abrir('ana')
            ok(m.locator('[data-ra-abrir],[data-rc-publicar]').count() == 0 and m.locator('[data-rc-abrir]').count() == 2, 'membro: abre e imprime, sem gerar/publicar')
            neg = m.evaluate("()=>db.collection('dadosPrivados').doc('relatoriosAuto').set({json:'{}'}).then(()=>'gravou',e=>e.code)"); ok(neg == 'permission-denied', 'membro não grava o ajuste')
            ctx2.close()
        ctx.close()
    ok(not erros, 'sem erros de script ' + str(erros[:3])); b.close()
print('ARQUIVOS', D); print('FALHAS', falhas) if falhas else print('TUDO OK'); sys.exit(bool(falhas))
