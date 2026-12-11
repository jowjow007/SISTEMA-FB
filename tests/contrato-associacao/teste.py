import json, os, sys, threading, functools, http.server, socketserver, time, re
from playwright.sync_api import sync_playwright

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
AQUI = os.path.dirname(os.path.abspath(__file__))
FAKE = open(os.path.join(AQUI, 'fake-firebase.js'), encoding='utf8').read()
PORTA = 8765
BASE = f'http://127.0.0.1:{PORTA}'
FOTOS = os.path.join(AQUI, 'fotos'); os.makedirs(FOTOS, exist_ok=True)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.ThreadingTCPServer(('127.0.0.1', PORTA), functools.partial(Q, directory=REPO))
srv.daemon_threads = True
threading.Thread(target=srv.serve_forever, daemon=True).start()

falhas = []
def ok(cond, msg):
    print(('  OK   ' if cond else '  FALHA ') + msg)
    if not cond: falhas.append(msg)

USERS = {
  'adm':   {'role': 'admin', 'displayName': 'Jonathan Silva Fonseca', 'email': 'jonathan@exemplo.test', 'cpf': '11122233344', 'oab': '163443/MG',
            'estadoCivil': 'Casado', 'nacionalidade': 'brasileiro', 'tabs': ['x'], 'acesso': 'ativo'},
  'hecy':  {'role': 'membro', 'displayName': 'Hecy Braga de Oliveira', 'email': 'hecy@exemplo.test', 'cpf': '55566677788', 'oab': '95948/MG',
            'estadoCivil': 'Divorciado', 'nacionalidade': 'brasileiro', 'tabs': ['x'], 'acesso': 'ativo'},
  'assoc1': {'role': 'membro', 'tipoColaborador': 'associado', 'displayName': 'Fulana de Teste Silva', 'email': 'fulana@exemplo.test',
            'cpf': '07358094611', 'rg': 'MG-11.686.233 SSP/MG', 'oab': '163041/MG', 'estadoCivil': 'Solteira', 'nacionalidade': 'brasileira',
            'telefone': '34992964090', 'endereco': 'Rua Teste, 192, Bairro Jardim, CEP 38081-505, Uberaba/MG', 'dataIngresso': '2026-12-01',
            'pixTipo': 'CPF', 'pixChave': '073.580.946-11', 'remuneracao': 'R$ 3.500,00', 'tabs': ['x'], 'acesso': 'ativo'},
  'novo':  {'role': 'membro', 'tipoColaborador': 'associado', 'displayName': 'Novo Associado Incompleto', 'email': 'novo@exemplo.test',
            'tabs': ['x'], 'acesso': 'ativo'},
  'ext1':  {'role': 'membro', 'tipoColaborador': 'associado', 'displayName': 'Beltrano Contrato Externo', 'email': 'beltrano@exemplo.test',
            'cpf': '12345678909', 'oab': '123456/MG', 'estadoCivil': 'Solteiro', 'nacionalidade': 'brasileiro', 'dataIngresso': '2026-08-11',
            'tabs': ['x'], 'acesso': 'ativo'},
  'teste': {'role': 'membro', 'tipoColaborador': 'estagiario', 'displayName': 'TESTE MEMBROS', 'email': 'teste@exemplo.test', 'tabs': ['x'], 'acesso': 'ativo'},
  'semcargo': {'role': 'membro', 'displayName': 'Sem Cargo Ficticio', 'email': 'semcargo@exemplo.test', 'tabs': [], 'acesso': 'pendente'},
}
STORE = {f'users/{k}': v for k, v in USERS.items()}
STORE['perfis/assoc1'] = {'displayName': 'Fulana de Teste Silva', 'birthDate': '1990-03-13'}
STORE['perfis/adm'] = {'displayName': 'Jonathan Silva Fonseca'}
# excluído do Portal (retrato antigo, sem OAB) e uma estagiária desligada (não entra na lista)
STORE['colaboradoresDesligados/desl1'] = {'displayName': 'Cesario Desligado Teste', 'email': 'desl@exemplo.test', 'cpf': '98765432100', 'tipoColaborador': 'associado',
                                          'dataIngresso': '2026-08-11', 'dataSaida': '2026-12-08'}
STORE['colaboradoresDesligados/desl2'] = {'displayName': 'Estagiaria Desligada', 'tipoColaborador': 'estagiario', 'dataSaida': '2026-11-30',
                                          'custos': {'remuneracao': 1500, 'valeTransporte': 200}}

def contexto(p, user, store):
    ctx = p.chromium.launch().new_context(viewport={'width': 1300, 'height': 950}, accept_downloads=True, geolocation={'latitude': -18.9186, 'longitude': -48.2772},
                                         permissions=['geolocation'])
    externos = []
    def rota(route):
        u = route.request.url
        if u.startswith(BASE):
            if u.split('?')[0].endswith(('.html', '/')):
                r = route.fetch(); body = re.sub(r'\s+integrity="[^"]+"', '', r.text())
                return route.fulfill(response=r, body=body)
            return route.continue_()
        if 'firebase-app-compat' in u: return route.fulfill(status=200, content_type='application/javascript', body=FAKE)
        if 'firebasejs' in u: return route.fulfill(status=200, content_type='application/javascript', body='')
        if 'ipify' in u: return route.fulfill(status=200, content_type='application/json', body='{"ip":"203.0.113.5"}')
        if 'fonts.googleapis' in u or 'fonts.gstatic' in u or 'cdnjs.cloudflare.com' in u: return route.continue_()
        externos.append(u); return route.abort()
    ctx.route('**/*', rota)
    ctx.add_init_script(f'window.__FAKE_STORE = {json.dumps(store)}; window.__FAKE_USER = {json.dumps(user)}; window.__FAKE_LOG = [];')
    return ctx, externos

def assinar_canvas(page, sel):
    page.locator(sel).scroll_into_view_if_needed(); page.wait_for_timeout(150)
    box = page.locator(sel).bounding_box()
    page.mouse.move(box['x'] + 30, box['y'] + 100); page.mouse.down()
    for i in range(12): page.mouse.move(box['x'] + 40 + i * 25, box['y'] + 60 + (i % 3) * 25)
    page.mouse.up()

erros_js = []
with sync_playwright() as p:
    # ================= 1) página do administrador =================
    print('1) Administrador: configuração, preparo, prévia e envio')
    ctx, ext = contexto(p, {'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, STORE)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros_js.append('admin: ' + str(e)))
    pg.goto(BASE + '/tools/contratos/associacao.html'); pg.wait_for_selector('#conteudo', state='visible')
    linhas = pg.locator('#lista tr').all_inner_texts()
    ok(any('Fulana' in l for l in linhas) and any('Novo Associado' in l for l in linhas), 'lista traz os associados do cadastro (inclusive o novo)')
    ok(not any('TESTE MEMBROS' in l for l in linhas), 'quem tem outro cargo (estagiário) não entra na lista')
    ok(any('Sem Cargo Ficticio' in l and 'cargo não definido' in l for l in linhas), 'cadastro novo sem cargo aparece, com aviso')
    ok(not any('Jonathan' in l for l in linhas) and not any('Cesario' in l for l in linhas), 'titular e desligados não aparecem na lista de cima')
    dl = pg.inner_text('#desl-lista')
    ok('Cesario Desligado Teste' in dl and '08/12/2026' in dl and 'Sem distrato' in dl and 'Estagiaria Desligada' in dl and 'Sem rescisão do estágio' in dl and '+ Rescisão do estágio' in dl, 'seção Desligados: associado e estagiária excluídos aparecem: ' + dl[:300])
    # funções
    f = pg.evaluate('''() => { const c = window.__contratoAssoc; return {
        a: c.valorExtenso(3500), b: c.valorExtenso(1234.56), c: c.valorExtenso(1), d: c.valorExtenso(2000000), e: c.valorExtenso(10101),
        h0: c.calcHabilitacao('2026-12-01', 0), h12: c.calcHabilitacao('2026-12-01', 12), h1: c.calcHabilitacao('2027-01-31', 1),
        hS: c.calcHabilitacao('2026-03-07', 1), hFer: c.calcHabilitacao('2026-08-30', 12), o: c.fmtOAB('163041/MG') } }''')
    ok(f['a'] == 'três mil e quinhentos reais', 'extenso 3.500 → ' + f['a'])
    ok(f['b'] == 'mil duzentos e trinta e quatro reais e cinquenta e seis centavos', 'extenso 1.234,56 → ' + f['b'])
    ok(f['c'] == 'um real', 'extenso 1 → ' + f['c'])
    ok(f['d'] == 'dois milhões de reais', 'extenso 2.000.000 → ' + f['d'])
    ok(f['e'] == 'dez mil cento e um reais', 'extenso 10.101 → ' + f['e'])
    ok(f['h0'] == '2026-12-01', 'habilitação com 0 meses = data de início')
    ok(f['h12'] == '2027-12-02', 'habilitação 12 meses de 01/12/2026 → 02/12/2027 (dia útil seguinte) → ' + f['h12'])
    ok(f['h1'] == '2027-03-01', '31/01 + 1 mês = 28/02 (último dia) → próximo dia útil 01/03/2027 → ' + f['h1'])
    ok(f['hS'] == '2026-04-08', '07/03 + 1 mês = 07/04 (terça) → 08/04/2026 → ' + f['hS'])
    ok(f['hFer'] == '2027-09-01', '30/08/2027 + 1 dia = 31/08 (feriado de Uberlândia) → 01/09/2027 → ' + f['hFer'])
    ok(f['o'] == 'OAB/MG 163.041', 'OAB formatada → ' + f['o'])

    # configuração: modelo + titular + diretor
    pg.set_input_files('#cfg-modelo', os.path.join(REPO, 'privado', 'contrato-associacao-modelo.txt'))
    pg.wait_for_function("document.getElementById('cfg-msg').textContent.indexOf('Modelo lido') !== -1")
    pg.set_input_files('#cfg-termos', os.path.join(REPO, 'privado', 'termos-associacao.txt'))
    pg.wait_for_function("document.getElementById('cfg-msg').textContent.indexOf('termos lidos') !== -1")
    pg.select_option('#cfg-titular', 'adm'); pg.select_option('#cfg-diretor', 'hecy')
    pg.click('#cfg-salvar'); pg.wait_for_function("document.getElementById('cfg-msg').textContent === 'Configuração salva.'")
    st = pg.evaluate('window.__FAKE_STORE')
    ok(len(st.get('contratosAssociacaoConfig/modelo', {}).get('texto', '')) > 10000, 'modelo gravado no Firestore (não no código)')
    ok(st.get('contratosAssociacaoConfig/regras', {}).get('exigirAssinatura') is False, 'exigir assinatura começa desligado')

    # associado com cadastro incompleto: envio bloqueado
    pg.click('button[data-preparar="novo"]')
    ok('falta no cadastro' in pg.inner_text('#ed-dados'), 'cadastro incompleto aparece marcado')
    pg.fill('#ed-valor', '2.000,00'); pg.click('#ed-previa')
    pg.wait_for_function("document.getElementById('ed-msg').textContent.length > 0")
    ok('Faltam dados' in pg.inner_text('#ed-msg'), 'prévia avisa os dados que faltam: ' + pg.inner_text('#ed-msg')[:120])
    pg.click('#ed-enviar')
    ok(not pg.is_visible('#ass-bd'), 'com dados faltando não abre a assinatura')

    # associado completo
    pg.click('button[data-preparar="assoc1"]')
    ok(pg.input_value('#ed-valor') == '3.500,00', 'valor fixo pré-preenchido do cadastro')
    ok(pg.input_value('#ed-habilitacao') == '2027-12-02', 'data de habilitação calculada no formulário')
    ok('três mil e quinhentos reais' in pg.inner_text('#ed-valor-ext'), 'valor por extenso no formulário')
    pg.fill('#ed-prazo', '15'); pg.dispatch_event('#ed-prazo', 'input')
    ok(pg.input_value('#ed-prazo') == '12', 'prazo acima de 12 volta para 12 (teto)')
    pg.click('#ed-enviar')
    ok('Pré-visualizar' in pg.inner_text('#ed-msg'), 'não envia sem prévia')
    pg.click('#ed-previa'); pg.wait_for_function("document.getElementById('ed-msg').textContent.indexOf('Prévia pronta') !== -1")
    fr = pg.frame_locator('#ed-frame')
    fr.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(2500)
    paginas = fr.locator('.doc-page').count()
    texto = fr.locator('#doc-pages').inner_text()
    ok(paginas >= 8, f'prévia com timbrado: {paginas} páginas')
    ok('[FALTA' not in texto and '{{' not in texto, 'prévia sem campos faltando nem chaves')
    ok('FULANA DE TESTE SILVA' in texto and 'OAB/MG 163.041' in texto and '073.580.946-11' in texto, 'qualificação do associado preenchida')
    ok('R$ 3.500,00 (três mil e quinhentos reais)' in texto, 'cláusula 7.1 com valor e extenso')
    ok('12 (doze) meses' in texto and '02/12/2027' in texto, 'Anexo I com prazo e data de habilitação')
    # cláusulas do modelo (o texto fica só em privado/, fora do repositório público): cada uma tem de aparecer na prévia
    with open(os.path.join(REPO, 'privado', 'contrato-associacao-modelo.txt'), encoding='utf8') as f:
        modelo = {l.split(' ', 1)[0]: l for l in f.read().splitlines() if re.match(r'^(A?\d+\.\d+\.|III – )', l)}
    for item in ['1.3.', '4.1.', '4.3.', '4.6.', '7.1.', '10.2.', '15.6.', '17.6.', 'A1.6.', 'A2.3.', 'A2.4.', 'A5.2.', 'A6.1.', 'A6.3.', 'A7.4.', 'A7.5.']:
        linha = modelo[item]
        trechos = [t for t in re.split(r'\{\{\w+\}\}', linha) if len(t.strip()) > 25]
        ok(all(' '.join(t.split()) in ' '.join(texto.split()) for t in trechos), 'cláusula ' + item + ' do modelo aparece na prévia')
    fr.locator('.doc-page').first.screenshot(path=os.path.join(FOTOS, 'previa-p1.png'))
    ok(pg.is_visible('#ed-imprimir') and pg.is_visible('#ed-pdf'), 'prévia pronta mostra Imprimir e Baixar PDF')
    with pg.expect_download(timeout=120000) as dl: pg.click('#ed-pdf')
    nomepdf = dl.value.suggested_filename
    ok(nomepdf.startswith('(FULANA DE TESTE SILVA) – MINUTA DO CONTRATO DE ASSOCIAÇÃO') and nomepdf.endswith('.pdf'), 'PDF da prévia baixado como minuta: ' + nomepdf)
    caminho = os.path.join(FOTOS, 'minuta.pdf'); dl.value.save_as(caminho)
    ok(os.path.getsize(caminho) > 200000 and open(caminho, 'rb').read(4) == b'%PDF', f'PDF válido ({os.path.getsize(caminho)//1024} KB)')
    pg.wait_for_function("document.getElementById('ed-msg').textContent.indexOf('PDF da minuta baixado') !== -1")
    pg.evaluate("() => { document.getElementById('ed-frame').contentWindow.print = function(){ window.__imprimiu = true; }; }")
    pg.click('#ed-imprimir')
    ok(pg.evaluate("window.__imprimiu === true"), 'Imprimir chama a impressão da prévia (timbrado)')   # a função falsa foi criada nesta página
    pg.fill('#ed-prazo', '6'); pg.dispatch_event('#ed-prazo', 'input')
    ok(not pg.is_visible('#ed-pdf'), 'mudou um campo: botões somem até nova prévia')
    pg.fill('#ed-prazo', '12'); pg.dispatch_event('#ed-prazo', 'input')
    pg.click('#ed-previa'); pg.wait_for_function("document.getElementById('ed-msg').textContent.indexOf('Prévia pronta') !== -1")
    fr.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(2500)

    # assinar pela sociedade
    pg.click('#ed-enviar'); pg.wait_for_selector('#ass-bd.show')
    pg.fill('#ass-senha', 'errada'); assinar_canvas(pg, '#ass-canvas'); pg.click('#ass-ok')
    pg.wait_for_function("document.getElementById('ass-err').textContent.length > 0")
    ok(pg.inner_text('#ass-err') == 'Senha incorreta.', 'senha errada não envia')
    pg.fill('#ass-senha', 'certa'); pg.click('#ass-ok')
    pg.wait_for_selector('#ass-bd', state='hidden')
    st = pg.evaluate('window.__FAKE_STORE')
    cts = {k: v for k, v in st.items() if k.startswith('contratosAssociacao/')}
    ok(len(cts) == 1, 'um contrato criado')
    cid, c = list(cts.items())[0]
    ok(c['status'] == 'aguardando_associado' and c['associadoUid'] == 'assoc1', 'status aguardando o associado')
    ok(c['sociedade']['assinaturaPng'].startswith('data:image/png') and c['sociedade']['registroAssinatura']['ip'] == '203.0.113.5', 'assinatura da sociedade com IP')
    ok(c['sociedade']['registroAssinatura']['localizacao']['status'] == 'ok', 'localização registrada')
    ok(len(c['hashTexto']) == 64 and 'FALTA' not in c['textoFinal'], 'texto final com SHA-256')
    ok(c['diretorUid'] == 'hecy' and c['dados']['prazoMeses'] == 12, 'diretor e dados negociados gravados')
    ok('Aguardando o associado' in pg.inner_text('#lista'), 'lista mostra "Aguardando o associado"')
    pg.screenshot(path=os.path.join(FOTOS, 'admin-lista.png'), full_page=True)
    ok(not ext, 'nenhum pedido a servidores externos: ' + str(ext[:3]))
    STORE2 = pg.evaluate('JSON.parse(JSON.stringify(window.__FAKE_STORE))')
    ctx.close()

    # ================= 2) tela obrigatória no login (associado) =================
    print('2) Login do associado: tela obrigatória')
    HARNESS = '''<!doctype html><html><head><meta charset="utf-8"><script src="https://www.gstatic.com/firebasejs/10.13.0/firebase-app-compat.js"></script>
    <script src="/contrato-associacao.js"></script></head><body style="background:#161010;color:#eee;font-family:Segoe UI"><p>PORTAL</p>
    <script>firebase.initializeApp({}); window.__res = null;
    FBContratoAssociacao.verificar({ db: firebase.firestore(), auth: firebase.auth(), perfil: window.__PERFIL }).then(function(r){ window.__res = r; });</script></body></html>'''
    def gate(user, perfil, store, nome):
        ctx, ext = contexto(p, user, store)
        ctx.add_init_script(f'window.__PERFIL = {json.dumps(perfil)};')
        ctx.route(BASE + '/__gate.html', lambda r: r.fulfill(status=200, content_type='text/html', body=HARNESS))
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros_js.append(nome + ': ' + str(e)))
        pg.goto(BASE + '/__gate.html'); pg.wait_for_function('window.__res !== null')
        return ctx, pg, ext

    ctx, pg, ext = gate({'uid': 'assoc1', 'email': 'fulana@exemplo.test', 'senha': 's1'}, {'uid': 'assoc1', 'tipoColaborador': 'associado', 'role': 'membro'}, STORE2, 'gate-assoc')
    ok(pg.evaluate('window.__res') == 'assinar' and pg.is_visible('#ca-bd'), 'associado com contrato enviado vê a tela de assinatura')
    ok(pg.locator('#ca-sair').count() == 1 and pg.locator('#ca-depois').count() == 0, 'só dá para assinar ou sair (sem "depois")')
    pg.frame_locator('#ca-frame').locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(2500)
    ok(pg.frame_locator('#ca-frame').locator('.doc-page').count() >= 8, 'contrato aparece com o timbrado na tela')
    pg.screenshot(path=os.path.join(FOTOS, 'gate-associado.png'))
    ok(pg.is_enabled('#ca-pdf') and pg.is_enabled('#ca-imprimir'), 'botões Baixar PDF e Imprimir liberados antes de assinar')
    with pg.expect_download(timeout=90000) as dl: pg.click('#ca-pdf')
    nome_pdf = dl.value.suggested_filename; caminho_pdf = dl.value.path()
    ok(nome_pdf.endswith('.pdf') and open(caminho_pdf, 'rb').read(5) == b'%PDF-', 'associado baixa o PDF para ler antes de assinar (' + nome_pdf + ')')
    ok('baixado' in pg.inner_text('#ca-st'), 'aviso de PDF baixado')
    pg.click('#ca-assinar'); ok('Marque' in pg.inner_text('#ca-err'), 'exige marcar que leu')
    pg.check('#ca-li'); pg.click('#ca-assinar'); ok('senha' in pg.inner_text('#ca-err'), 'exige senha')
    pg.fill('#ca-senha', 'x'); pg.click('#ca-assinar'); ok('assinatura' in pg.inner_text('#ca-err'), 'exige desenhar a assinatura')
    assinar_canvas(pg, '#ca-canvas'); pg.click('#ca-assinar')
    pg.wait_for_function("document.getElementById('ca-err').textContent.length > 0")
    ok(pg.inner_text('#ca-err') == 'Senha incorreta.', 'senha errada não assina')
    pg.fill('#ca-senha', 's1'); pg.click('#ca-assinar')
    pg.wait_for_selector('#ca-continuar')
    st = pg.evaluate('window.__FAKE_STORE'); c = st[cid]
    ok(c['status'] == 'assinado' and c['associado']['uid'] == 'assoc1' and c['associado']['assinaturaPng'].startswith('data:image/png'), 'contrato assinado pelo associado')
    upd = [l for l in pg.evaluate('window.__FAKE_LOG') if l[0] == 'update']
    ok(set(upd[-1][2].keys()) == {'status', 'associado', 'assinadoEm', 'assinadoEmISO'}, 'só grava os campos que a regra permite: ' + str(sorted(upd[-1][2].keys())))
    pg.click('#ca-continuar'); ok(pg.locator('#ca-bd').count() == 0, 'depois de assinar, o Portal fica livre')
    STORE3 = pg.evaluate('JSON.parse(JSON.stringify(window.__FAKE_STORE))'); ctx.close()

    # já assinado: entra livre
    ctx, pg, ext = gate({'uid': 'assoc1', 'email': 'fulana@exemplo.test', 'senha': 's1'}, {'uid': 'assoc1', 'tipoColaborador': 'associado', 'role': 'membro'}, STORE3, 'gate-assinado')
    ok(pg.evaluate('window.__res') == 'livre' and pg.locator('#ca-bd').count() == 0, 'associado com contrato assinado entra sem tela'); ctx.close()

    # ================= 3) diretor interveniente =================
    print('3) Diretor interveniente')
    ctx, pg, ext = gate({'uid': 'hecy', 'email': 'hecy@exemplo.test', 'senha': 'h1'}, {'uid': 'hecy', 'role': 'membro'}, STORE3, 'gate-diretor')
    ok(pg.is_visible('#ca-bd') and pg.locator('#ca-depois').count() == 1, 'diretor vê a assinatura com opção "Assinar depois"')
    ok('coobrigado solidário' in pg.inner_text('#ca-bd'), 'tela do diretor avisa da responsabilidade pessoal e solidária')
    pg.click('#ca-depois'); ok(pg.locator('#ca-bd').count() == 0, '"Assinar depois" libera o Portal'); ctx.close()
    ctx, pg, ext = gate({'uid': 'hecy', 'email': 'hecy@exemplo.test', 'senha': 'h1'}, {'uid': 'hecy', 'role': 'membro'}, STORE3, 'gate-diretor2')
    pg.check('#ca-li'); pg.fill('#ca-senha', 'h1'); pg.wait_for_timeout(300); assinar_canvas(pg, '#ca-canvas'); pg.click('#ca-assinar'); pg.wait_for_selector('#ca-continuar')
    st = pg.evaluate('window.__FAKE_STORE')
    upd = [l for l in pg.evaluate('window.__FAKE_LOG') if l[0] == 'update']
    ok(st[cid].get('interveniente', {}).get('uid') == 'hecy' and list(upd[-1][2].keys()) == ['interveniente'], 'diretor assina e só acrescenta a assinatura dele')
    STORE4 = pg.evaluate('JSON.parse(JSON.stringify(window.__FAKE_STORE))'); ctx.close()

    # ================= 4) exigir assinatura =================
    print('4) Exigir contrato assinado')
    ctx, pg, ext = gate({'uid': 'novo', 'email': 'novo@exemplo.test', 'senha': 'n'}, {'uid': 'novo', 'tipoColaborador': 'associado', 'role': 'membro'}, STORE4, 'gate-novo-off')
    ok(pg.evaluate('window.__res') == 'livre', 'sem a chave ligada, associado sem contrato entra normalmente (modo teste)'); ctx.close()
    S5 = dict(STORE4); S5['contratosAssociacaoConfig/regras'] = {'exigirAssinatura': True}
    ctx, pg, ext = gate({'uid': 'novo', 'email': 'novo@exemplo.test', 'senha': 'n'}, {'uid': 'novo', 'tipoColaborador': 'associado', 'role': 'membro'}, S5, 'gate-novo-on')
    ok(pg.evaluate('window.__res') == 'aguardando' and 'sendo preparado' in pg.inner_text('#ca-bd'), 'com a chave ligada, associado sem contrato fica bloqueado')
    pg.screenshot(path=os.path.join(FOTOS, 'gate-aguardando.png')); ctx.close()
    ctx, pg, ext = gate({'uid': 'teste', 'email': 'teste@exemplo.test', 'senha': 't'}, {'uid': 'teste', 'role': 'membro'}, S5, 'gate-membro')
    ok(pg.evaluate('window.__res') == 'livre', 'quem não é associado nunca é bloqueado'); ctx.close()
    ctx, pg, ext = gate({'uid': 'assoc1', 'email': 'fulana@exemplo.test', 'senha': 's1'}, {'uid': 'assoc1', 'tipoColaborador': 'associado', 'role': 'membro'}, S5, 'gate-assinado-on')
    ok(pg.evaluate('window.__res') == 'livre', 'associado com contrato assinado entra com a chave ligada'); ctx.close()

    # ================= 5) texto adulterado =================
    print('5) Texto adulterado depois da assinatura da sociedade')
    S6 = json.loads(json.dumps(STORE2)); S6[cid]['textoFinal'] = S6[cid]['textoFinal'].replace('3.500,00', '35.000,00')
    ctx, pg, ext = gate({'uid': 'assoc1', 'email': 'fulana@exemplo.test', 'senha': 's1'}, {'uid': 'assoc1', 'tipoColaborador': 'associado', 'role': 'membro'}, S6, 'gate-adulterado')
    pg.check('#ca-li'); pg.fill('#ca-senha', 's1'); assinar_canvas(pg, '#ca-canvas'); pg.click('#ca-assinar')
    pg.wait_for_function("document.getElementById('ca-err').textContent.length > 0")
    ok('não confere' in pg.inner_text('#ca-err'), 'texto alterado é recusado antes de assinar')
    ok(pg.evaluate('window.__FAKE_STORE')[cid]['status'] == 'aguardando_associado', 'nada foi gravado'); ctx.close()

    # ================= 6) documento assinado =================
    print('6) Documento final assinado')
    ctx, ext = contexto(p, {'uid': 'assoc1', 'email': 'fulana@exemplo.test', 'senha': 's1'}, STORE4)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros_js.append('doc: ' + str(e)))  # downloads aceitos no contexto
    pg.goto(BASE + '/tools/contratos/associacao-documento.html?id=' + cid.split('/')[1]); pg.wait_for_selector('.doc-page', timeout=60000); pg.wait_for_timeout(2500)
    t = pg.inner_text('#doc-pages'); n = pg.locator('.doc-page').count()
    ok('Código de verificação' in t and 'SHA-256' in t, 'rodapé com código de verificação e SHA-256')
    ok(t.count('Assinado eletronicamente no Portal') >= 6, 'três assinaturas aparecem nos dois blocos (contrato e anexo)')
    ok('DIRETOR INTERVENIENTE E COOBRIGADO SOLIDÁRIO' in t, 'assinatura do diretor como coobrigado solidário')
    ok('data da última assinatura' not in t and re.search(r'Uberlândia/MG, \d{1,2} de \w+ de \d{4}\.', t) is not None, 'data por extenso das assinaturas preenchida')
    ok(pg.locator('.doc-page').last.locator('.doc-pagenum').inner_text() == f'{n}/{n}', f'numeração das páginas ({n})')
    for i in [0, n // 2, n - 1]:
        pg.locator('.doc-page').nth(i).screenshot(path=os.path.join(FOTOS, f'assinado-p{i+1}.png'))
    # nenhuma página com texto escondido (a última linha não pode passar do quadro de conteúdo)
    with pg.expect_download(timeout=120000) as dl: pg.click('#btn-pdf')
    caminho = os.path.join(FOTOS, 'assinado.pdf'); dl.value.save_as(caminho)
    tam = os.path.getsize(caminho)
    ok(open(caminho, 'rb').read(4) == b'%PDF' and tam < 2 * 1024 * 1024, f'PDF do contrato assinado em texto, leve ({tam // 1024} KB)')
    ok(b'/FontFile2' in open(caminho, 'rb').read() and b'Poppins' in open(caminho, 'rb').read(), 'PDF com a fonte Poppins embutida (texto, não imagem)')
    vaz = pg.evaluate('''() => Array.from(document.querySelectorAll('.doc-content')).filter(c => c.scrollHeight > c.clientHeight + 1).length''')
    ok(vaz == 0, 'nenhuma página com texto cortado')
    ctx.close()

    # ================= 8) termos e remuneração da Diretoria =================
    print('8) Termos e remuneração da Diretoria')
    ctx, ext = contexto(p, {'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, STORE4)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros_js.append('termos: ' + str(e)))
    pg.goto(BASE + '/tools/contratos/associacao.html'); pg.wait_for_selector('#conteudo', state='visible')
    ok('7 modelos de termo carregados' in pg.inner_text('#cfg-termos-info'), 'modelos de termos carregados na configuração')
    ok('Pendente' in pg.inner_text('#dir-alerta'), 'remuneração da Diretoria do ano aparece pendente (depois de 25/01)')
    pg.click('button[data-termo]')
    opcoes = pg.locator('#te-escolha option').all_inner_texts()
    ok(len(opcoes) == 5 and 'Renegociação do repasse fixo' in opcoes and any('Distrato' in o for o in opcoes), 'cinco termos do associado (com o distrato): ' + ', '.join(opcoes))
    pg.select_option('#te-escolha', 'renegociacao-fixo')
    pg.fill('[data-campo="VALOR_NOVO"]', '4.000,00')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') !== -1")
    tf = pg.frame_locator('#te-frame'); tf.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    tt = tf.locator('#doc-pages').inner_text()
    ok('de R$ 3.500,00 (três mil e quinhentos reais) para R$ 4.000,00 (quatro mil reais)' in tt, 'termo de renegociação com valor atual e novo')
    ok('Contrato de Associação Profissional de Advogado de 01/12/2026' in tt and '[FALTA' not in tt, 'termo cita o contrato e não tem campos faltando')
    pg.click('#te-enviar'); pg.wait_for_selector('#ass-bd.show')
    pg.fill('#ass-senha', 'certa'); assinar_canvas(pg, '#ass-canvas'); pg.click('#ass-ok'); pg.wait_for_selector('#ass-bd', state='hidden')
    st = pg.evaluate('window.__FAKE_STORE')
    termo = [ (k, v) for k, v in st.items() if k.startswith('contratosAssociacao/') and v.get('tipo') == 'termo' ]
    ok(len(termo) == 1 and termo[0][1]['status'] == 'aguardando_associado' and termo[0][1]['associadoUid'] == 'assoc1' and termo[0][1]['dados']['campos']['VALOR_NOVO'] == 4000,
       'termo enviado ao associado, assinado pela sociedade')
    ok('Renegociação do repasse fixo' in pg.inner_text('#termos-lista'), 'termo aparece na lista de termos')
    # distrato para quem assinou o contrato fora do Portal
    linha_ext = pg.locator('#lista tr', has_text='Beltrano').inner_text()
    ok('+ Distrato' in linha_ext and '+ Termo' not in linha_ext, 'sem contrato no Portal: botão "+ Distrato" (e não "+ Termo")')
    ok(pg.locator('#lista tr', has_text='Fulana').locator('[data-termo-avulso]').count() == 0, 'com contrato assinado no Portal não aparece "+ Distrato"')
    pg.click('button[data-termo-avulso="ext1"]')
    ok(pg.locator('#te-escolha option').count() == 1 and not pg.is_visible('#te-escolha-wrap'), 'só os termos avulsos (o distrato)')
    ok('fora do Portal' in pg.inner_text('#te-titulo'), 'título indica contrato fora do Portal')
    ok(pg.input_value('[data-campo="CONTRATO_INICIO"]') == '2026-08-11', 'data do contrato vem da data de ingresso do cadastro')
    ok(pg.locator('[data-campo="QUEM_AVISOU"] option').all_inner_texts() == ['a SOCIEDADE', 'o ASSOCIADO'], 'escolha de quem comunicou')
    ok('substabelecerá' in pg.input_value('[data-campo="OBSERVACOES"]'), 'transição vem com texto padrão editável')
    pg.select_option('[data-campo="QUEM_AVISOU"]', 'o ASSOCIADO')
    pg.fill('[data-campo="DATA_AVISO"]', '2026-12-01'); pg.fill('[data-campo="DATA_TERMINO"]', '2026-12-08'); pg.fill('[data-campo="DATA_PAGAMENTO"]', '2026-12-15')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.length > 0")
    ok('valor acordado' in pg.inner_text('#te-msg').lower(), 'sem o valor acordado não monta: ' + pg.inner_text('#te-msg'))
    pg.fill('[data-campo="VALOR_ACORDO"]', '1.000,00')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') !== -1")
    tf = pg.frame_locator('#te-frame'); pg.wait_for_timeout(300); tf.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    tt = tf.locator('#doc-pages').inner_text()
    ok('TERMO DE DISTRATO' in tt.upper() and 'Contrato de Associação Profissional de Advogado de 11/08/2026' in tt, 'distrato cita o contrato de fora do Portal')
    ok('Em 01/12/2026, o ASSOCIADO comunicou' in tt and 'encerram a associação em 08/12/2026' in tt, 'aviso e data do término')
    ok('R$ 1.000,00 (mil reais), em parcela única, até 15/12/2026' in tt, 'valor acordado por extenso e prazo de pagamento')
    ok('BELTRANO CONTRATO EXTERNO' in tt and 'OAB/MG 123.456' in tt and '[FALTA' not in tt and '{{' not in tt, 'qualificação preenchida, sem campos faltando')
    ok(pg.is_visible('#te-dir-wrap') and pg.is_checked('#te-diretor'), 'distrato: "Incluir o diretor interveniente" aparece marcado')
    ok('DIRETOR INTERVENIENTE: HECY BRAGA DE OLIVEIRA' in tt and 'O DIRETOR INTERVENIENTE anui a este distrato' in tt, 'distrato qualifica o diretor e traz a anuência dele')
    ok(tf.locator('.sig-grid .sig').count() == 3 or tt.count('DIRETOR INTERVENIENTE') >= 3, 'bloco de assinaturas com o diretor')
    oab_cad = pg.input_value('#te-dir-oab')
    ok(pg.is_visible('#te-dir-campos') and oab_cad != '' and oab_cad in tt, 'OAB do diretor vem do cadastro e aparece no termo: ' + oab_cad)
    pg.fill('#te-dir-oab', '')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') === -1")
    ok('diretor oab' in pg.inner_text('#te-msg').lower(), 'sem a OAB do diretor a prévia avisa: ' + pg.inner_text('#te-msg'))
    pg.fill('#te-dir-oab', '99999/MG')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') !== -1")
    pg.wait_for_timeout(300); tf.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    tt = tf.locator('#doc-pages').inner_text()
    ok('HECY BRAGA DE OLIVEIRA, OAB/MG 99.999' in tt, 'OAB do diretor digitada no termo entra na qualificação')
    pg.screenshot(path=os.path.join(FOTOS, 'distrato-preparo.png'), full_page=True)
    pg.click('#te-enviar'); pg.wait_for_selector('#ass-bd.show')
    pg.fill('#ass-senha', 'certa'); assinar_canvas(pg, '#ass-canvas'); pg.click('#ass-ok'); pg.wait_for_selector('#ass-bd', state='hidden')
    st = pg.evaluate('window.__FAKE_STORE')
    dis = [ v for k, v in st.items() if k.startswith('contratosAssociacao/') and v.get('termoId') == 'distrato' ]
    ok(len(dis) == 1 and dis[0]['associadoUid'] == 'ext1' and dis[0]['contratoId'] == '' and dis[0].get('contratoExterno') is True
       and dis[0]['status'] == 'aguardando_associado' and dis[0]['dados']['campos']['VALOR_ACORDO'] == 1000
       and dis[0]['dados']['campos']['CONTRATO_INICIO'] == '2026-08-11', 'distrato gravado para o associado, com a data do contrato externo')
    ok(dis[0].get('diretorUid') == 'hecy' and dis[0].get('assinaturaFora') is False and dis[0].get('diretorNome') == 'HECY BRAGA DE OLIVEIRA', 'distrato gravado com o diretor para assinar')
    ok('Distrato' in pg.inner_text('#termos-lista') and 'falta o diretor' in pg.inner_text('#termos-lista'), 'distrato aparece na lista de termos (falta o diretor)')
    # distrato de quem já foi excluído do Portal (seção Desligados), com a OAB que faltava no retrato
    pg.click('#desl-lista button[data-termo-avulso="desl1"]')
    ok('Cesario Desligado Teste' in pg.inner_text('#te-titulo') and pg.input_value('[data-campo="ASSOCIADO_OAB"]') == ''
       and pg.input_value('[data-campo="ASSOCIADO_CPF"]') == '987.654.321-00' and pg.input_value('[data-campo="CONTRATO_INICIO"]') == '2026-08-11',
       'desligado: OAB em branco para preencher, CPF e data do contrato vêm do retrato')
    pg.fill('[data-campo="VALOR_ACORDO"]', '1.000,00')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.length > 0")
    ok('associado oab' in pg.inner_text('#te-msg').lower(), 'sem OAB a prévia avisa e não deixa enviar: ' + pg.inner_text('#te-msg'))
    pg.fill('[data-campo="ASSOCIADO_OAB"]', '163041/MG')
    pg.uncheck('#te-diretor')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') !== -1")
    pg.wait_for_timeout(300); tf.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    tt = tf.locator('#doc-pages').inner_text()
    ok('CESARIO DESLIGADO TESTE, OAB/MG 163.041, CPF 987.654.321-00' in tt and '[FALTA' not in tt, 'qualificação do desligado com a OAB digitada')
    ok('DIRETOR INTERVENIENTE' not in tt and 'anui a este distrato' not in tt, 'diretor desmarcado: sai da qualificação, da cláusula e das assinaturas')
    ok('Assinatura eletrônica por link pessoal do Portal, com confirmação do CPF' in tt and tt.count('confirmação da senha pessoal do Portal') == 1, 'desligado: a assinatura dele é por link pessoal com CPF (só a da sociedade é pela senha do Portal)')
    pg.click('#te-enviar'); pg.wait_for_selector('#ass-bd.show')
    pg.fill('#ass-senha', 'certa'); assinar_canvas(pg, '#ass-canvas'); pg.click('#ass-ok'); pg.wait_for_selector('#ass-bd', state='hidden')
    st = pg.evaluate('window.__FAKE_STORE')
    d2 = [ v for k, v in st.items() if k.startswith('contratosAssociacao/') and v.get('associadoUid') == 'desl1' ]
    d2_id = [ k.split('/')[1] for k, v in st.items() if k.startswith('contratosAssociacao/') and v.get('associadoUid') == 'desl1' ][0]
    ok(len(d2) == 1 and d2[0]['associadoOab'] == 'OAB/MG 163.041' and d2[0]['dados']['campos']['ASSOCIADO_OAB'] == 'OAB/MG 163.041' and d2[0].get('diretorUid') == '' and d2[0].get('assinaturaFora') is True, 'distrato do desligado registrado com a OAB (sem diretor, assinatura dele por fora)')
    ok('Assinado pela sociedade' in pg.inner_text('#desl-lista') and pg.locator('#desl-lista [data-ver]').count() == 1, 'Desligados mostra o distrato e o botão Abrir')
    pg.screenshot(path=os.path.join(FOTOS, 'desligados.png'), full_page=True)
    # link pessoal de assinatura (v360): o desligado assina sem login, confirmando o CPF
    ok('falta a assinatura da pessoa' in pg.inner_text('#desl-lista') and pg.locator('#desl-lista [data-link]').count() == 1, 'Desligados: botão "Link para assinar"')
    ok(pg.locator('#termos-lista [data-link]').count() == 1 and 'assina pelo link' in pg.inner_text('#termos-lista'), 'Termos enviados: botão "Link para assinar" também')
    pg.click('#desl-lista [data-link]'); pg.wait_for_selector('#link-bd.show')
    url = pg.input_value('#link-url'); tok = url.split('t=')[-1]
    st = pg.evaluate('window.__FAKE_STORE'); lk = st.get('assinaturaLink/' + tok, {})
    import hashlib
    ok(url.startswith(BASE + '/assinar/?t=') and len(tok) >= 32 and lk.get('contratoId') == d2_id and lk.get('status') == 'pendente'
       and lk.get('cpfHash') == hashlib.sha256((tok + ':98765432100').encode()).hexdigest() and lk.get('doc', {}).get('textoFinal') == d2[0]['textoFinal'],
       'link criado: código aleatório, hash do CPF, cópia do termo')
    ok(pg.get_attribute('#link-zap', 'href').startswith('https://wa.me/') and 'vale até' in pg.inner_text('#link-sub').lower(), 'modal com WhatsApp e validade')
    pg.click('#link-fechar')
    ok('link enviado, vale até' in pg.inner_text('#desl-lista') and 'Ver link' in pg.inner_text('#desl-lista'), 'Desligados mostra o link enviado')
    pg.click('#desl-lista [data-link]'); pg.wait_for_selector('#link-bd.show')
    ok(pg.input_value('#link-url') == url, 'abrir de novo reaproveita o mesmo link'); pg.click('#link-fechar')
    st = pg.evaluate('window.__FAKE_STORE')
    ctx3, _ = contexto(p, None, st)
    pl = ctx3.new_page(); pl.on('pageerror', lambda e: erros_js.append('link: ' + str(e)))
    pl.goto(url); pl.wait_for_selector('#assinar')
    fl = pl.frame_locator('#frame'); fl.locator('.doc-page').first.wait_for(timeout=60000); pl.wait_for_timeout(1200)
    tl = fl.locator('#doc-pages').inner_text()
    ok('CESARIO DESLIGADO TESTE' in tl and 'por link pessoal do Portal, com confirmação do CPF' in tl, 'link abre sem login e mostra o termo')
    pl.check('#li'); pl.fill('#cpf', '111.222.333-44'); assinar_canvas(pl, '#cv'); pl.click('#assinar')
    pl.wait_for_function("document.getElementById('err').textContent.length > 0")
    ok('CPF não confere' in pl.inner_text('#err'), 'CPF errado não assina')
    pl.fill('#cpf', ''); pl.type('#cpf', '98765432100'); ok(pl.input_value('#cpf') == '987.654.321-00', 'máscara do CPF')
    pl.click('#assinar'); pl.wait_for_selector('text=✓ Assinado')
    st = pl.evaluate('window.__FAKE_STORE'); lk = st.get('assinaturaLink/' + tok, {})
    ok(lk.get('status') == 'assinado' and lk['assinatura']['cpf'] == '98765432100' and lk['assinatura']['linkId'] == tok
       and lk['assinatura']['registroAssinatura']['ip'] == '203.0.113.5' and lk['assinatura']['assinaturaPng'].startswith('data:image/png'), 'assinatura gravada no link (CPF, IP, imagem)')
    f2 = pl.frame_locator('#frame2'); f2.locator('.doc-page').first.wait_for(timeout=60000); pl.wait_for_timeout(1200)
    ok('Assinado eletronicamente por link pessoal do Portal em' in f2.locator('#doc-pages').inner_text(), 'cópia assinada para baixar na hora')
    pl.screenshot(path=os.path.join(FOTOS, 'link-assinado.png'), full_page=True)
    ctx3.close()
    ctx5, _ = contexto(p, None, st); p5 = ctx5.new_page(); p5.goto(url); p5.wait_for_selector('.aviso')
    ok('já registrada' in p5.inner_text('.aviso'), 'link usado não assina de novo'); ctx5.close()
    # admin abre a página: a assinatura vai para o termo e o link é apagado
    ctx4, _ = contexto(p, {'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, st)
    pa = ctx4.new_page(); pa.on('pageerror', lambda e: erros_js.append('admin2: ' + str(e)))
    pa.goto(BASE + '/tools/contratos/associacao.html'); pa.wait_for_selector('#conteudo', state='visible'); pa.wait_for_timeout(500)
    st4 = pa.evaluate('window.__FAKE_STORE'); c4 = st4.get('contratosAssociacao/' + d2_id, {})
    ok(c4.get('status') == 'assinado' and c4.get('associado', {}).get('linkId') == tok and ('assinaturaLink/' + tok) not in st4, 'assinatura copiada para o termo e link apagado')
    ok(pa.locator('#desl-lista tr', has_text='Cesario').locator('.pill', has_text='Assinado').count() == 1, 'Desligados: distrato assinado')
    ctx4.close()
    # (o iframe de outra página lê o armazenamento falso do início; abre o documento numa sessão com o estado novo)
    ctx6, _ = contexto(p, {'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, st4)
    p6 = ctx6.new_page(); p6.goto(BASE + '/tools/contratos/associacao-documento.html?id=' + d2_id); p6.locator('.doc-page').first.wait_for(timeout=60000); p6.wait_for_timeout(1500)
    tv = p6.locator('#doc-pages').inner_text()
    ok('Assinado eletronicamente por link pessoal do Portal em' in tv and 'por link pessoal com confirmação do CPF' in tv, 'documento final mostra a assinatura pelo link')
    p6.screenshot(path=os.path.join(FOTOS, 'distrato-assinado-link.png'), full_page=True); ctx6.close()
    # rescisão do estágio (estagiária já excluída do Portal)
    pg.click('#desl-lista button[data-termo-avulso="desl2"]')
    ok('Rescisão do estágio de Estagiaria Desligada' in pg.inner_text('#te-titulo') and pg.locator('#te-escolha option').count() == 1
       and pg.locator('[data-campo="ASSOCIADO_OAB"]').count() == 0 and pg.locator('[data-campo="CONTRATO_INICIO"]').count() == 0,
       'estagiária: só o modelo de rescisão do estágio, sem OAB e sem data de contrato de associação')
    ok(pg.is_visible('#te-dir-wrap') and pg.is_checked('#te-diretor'), 'rescisão do estágio: "Incluir o diretor interveniente" aparece marcado')
    ok(pg.input_value('[data-campo="DATA_TERMINO"]') == '2026-11-30', 'último dia vem da data de saída anotada na exclusão')
    pg.fill('[data-campo="ASSOCIADO_CPF"]', '11122233344'); pg.fill('[data-campo="INSTITUICAO"]', 'Faculdade Fictícia')
    pg.fill('[data-campo="DATA_TCE"]', '2026-03-02'); pg.select_option('[data-campo="INICIATIVA"]', 'a pedido do(a) ESTAGIÁRIO(A)')
    pg.wait_for_timeout(200)
    v = lambda n: pg.input_value('[data-campo="' + n + '"]')
    ok(v('BOLSA_PROPORCIONAL') == '1.500,00' and v('AUXILIO_TRANSPORTE') == '200,00' and v('RECESSO_DIAS') == '22,5' and v('RECESSO_VALOR') == '1.125,00',
       'cálculo automático: novembro inteiro (30/30), 9 meses de estágio = 22,5 dias de recesso × 1.500/30: ' + str([v(n) for n in ('BOLSA_PROPORCIONAL', 'AUXILIO_TRANSPORTE', 'RECESSO_DIAS', 'RECESSO_VALOR')]))
    ok('22,5 dias' in pg.inner_text('#tc-conta') and '9 meses' in pg.inner_text('#tc-conta'), 'mostra a conta do recesso')
    pg.fill('[data-campo="DATA_TERMINO"]', '2026-11-12'); pg.dispatch_event('[data-campo="DATA_TERMINO"]', 'change'); pg.wait_for_timeout(150)
    ok(v('BOLSA_PROPORCIONAL') == '600,00' and v('AUXILIO_TRANSPORTE') == '80,00' and v('RECESSO_DIAS') == '20' and v('RECESSO_VALOR') == '1.000,00',
       'mudar o último dia (12/11) recalcula: 12/30 da bolsa e do auxílio, 8 meses = 20 dias: ' + str([v(n) for n in ('BOLSA_PROPORCIONAL', 'AUXILIO_TRANSPORTE', 'RECESSO_DIAS', 'RECESSO_VALOR')]))
    pg.fill('[data-campo="DATA_TERMINO"]', '2026-11-30'); pg.dispatch_event('[data-campo="DATA_TERMINO"]', 'change'); pg.wait_for_timeout(150)
    pg.fill('#tc-goz', '5'); pg.wait_for_timeout(150)
    ok(v('RECESSO_DIAS') == '17,5' and v('RECESSO_VALOR') == '875,00', 'recesso já tirado (5 dias) desconta: 17,5 dias = 875,00')
    # acordo: valores digitados à mão ficam
    pg.fill('[data-campo="BOLSA_PROPORCIONAL"]', '1.200,00'); pg.fill('[data-campo="AUXILIO_TRANSPORTE"]', '0,00')
    pg.fill('#tc-goz', '0'); pg.wait_for_timeout(150)
    ok(v('BOLSA_PROPORCIONAL') == '1.200,00' and v('AUXILIO_TRANSPORTE') == '0,00' and v('RECESSO_DIAS') == '22,5' and pg.locator('.tag-manual').count() == 2,
       'valor alterado à mão (acordo) não é recalculado e fica marcado "alterado"; o resto continua automático')
    pg.click('#tc-recalc'); pg.wait_for_timeout(150)
    ok(v('BOLSA_PROPORCIONAL') == '1.500,00' and pg.locator('.tag-manual').count() == 0, '"Recalcular" volta ao cálculo')
    pg.fill('[data-campo="BOLSA_PROPORCIONAL"]', '1.200,00'); pg.fill('[data-campo="AUXILIO_TRANSPORTE"]', '0,00')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') !== -1")
    pg.wait_for_timeout(300); tf.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    tt = tf.locator('#doc-pages').inner_text()
    ok('TERMO DE RESCISÃO DO TERMO DE COMPROMISSO DE ESTÁGIO' in tt.upper() and 'ESTAGIARIA DESLIGADA, CPF 111.222.333-44' in tt.upper()
       and 'Faculdade Fictícia' in tt and 'em 02/03/2026' in tt and 'a pedido do(a) ESTAGIÁRIO(A), sendo 30/11/2026' in tt, 'rescisão do estágio: partes, TCE, iniciativa e último dia')
    ok('DIRETOR INTERVENIENTE: HECY BRAGA DE OLIVEIRA' in tt and 'O DIRETOR INTERVENIENTE, integrante da Diretoria da SOCIEDADE, anui a esta rescisão' in tt
       and 'COOBRIGADO' not in tt.upper(), 'rescisão do estágio qualifica o diretor, traz a anuência e assina como interveniente (sem coobrigação)')
    ok('22,5 dia(s): R$ 1.125,00' in tt and 'R$ 1.200,00' in tt and 'auxílio-transporte proporcional: R$ 0,00' in tt and '[FALTA' not in tt, 'bolsa, recesso proporcional e auxílio (zero aceito)')
    pg.screenshot(path=os.path.join(FOTOS, 'rescisao-estagio.png'), full_page=True)
    pg.click('#te-enviar'); pg.wait_for_selector('#ass-bd.show')
    pg.fill('#ass-senha', 'certa'); assinar_canvas(pg, '#ass-canvas'); pg.click('#ass-ok'); pg.wait_for_selector('#ass-bd', state='hidden')
    st = pg.evaluate('window.__FAKE_STORE')
    d3 = [ v for k, v in st.items() if k.startswith('contratosAssociacao/') and v.get('associadoUid') == 'desl2' ]
    ok(len(d3) == 1 and d3[0]['termoId'] == 'rescisao-estagio' and d3[0]['rotuloSignatario'] == 'ESTAGIÁRIO(A)' and d3[0]['dados']['campos']['AUXILIO_TRANSPORTE'] == 0 and d3[0].get('assinaturaFora') is True and d3[0].get('diretorUid') == 'hecy',
       'rescisão do estágio registrada (assinatura da estagiária por fora + diretor para assinar)')
    ok('falta o diretor' in pg.locator('#desl-lista tr', has_text='Estagiaria').inner_text(), 'Desligados: rescisão mostra que falta o diretor')
    ok(pg.locator('#desl-lista tr', has_text='Estagiaria').locator('.pill', has_text='Assinado pela sociedade').count() == 1, 'Desligados mostra a rescisão assinada pela sociedade')
    # remuneração da Diretoria
    pg.click('#dir-fixar')
    pg.fill('[data-campo="VALOR_TITULAR"]', '8.000,00'); pg.fill('[data-campo="VALOR_DIRETOR"]', '6.000,00')
    pg.click('#te-previa'); pg.wait_for_function("document.getElementById('te-msg').textContent.indexOf('Prévia pronta') !== -1")
    tf.locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    tt = tf.locator('#doc-pages').inner_text()
    ok('R$ 8.000,00 (oito mil reais)' in tt and 'R$ 6.000,00 (seis mil reais)' in tt and 'HECY BRAGA DE OLIVEIRA' in tt, 'documento da Diretoria com os dois valores')
    pg.click('#te-enviar'); pg.wait_for_selector('#ass-bd.show')
    pg.fill('#ass-senha', 'certa'); assinar_canvas(pg, '#ass-canvas'); pg.click('#ass-ok'); pg.wait_for_selector('#ass-bd', state='hidden')
    st = pg.evaluate('window.__FAKE_STORE')
    pl = [ v for k, v in st.items() if k.startswith('contratosAssociacao/') and v.get('tipo') == 'prolabore' ]
    ok(len(pl) == 1 and pl[0]['associadoUid'] == 'hecy' and pl[0]['rotuloSignatario'] == 'DIRETOR', 'documento da Diretoria vai para o diretor assinar')
    ok('fixada' in pg.inner_text('#dir-alerta'), 'alerta da Diretoria fica verde depois de fixada')
    STORE5 = pg.evaluate('JSON.parse(JSON.stringify(window.__FAKE_STORE))'); ctx.close()

    ctx, pg, ext = gate({'uid': 'assoc1', 'email': 'fulana@exemplo.test', 'senha': 's1'}, {'uid': 'assoc1', 'tipoColaborador': 'associado', 'role': 'membro'}, STORE5, 'gate-termo')
    ok(pg.evaluate('window.__res') == 'assinar' and 'Renegociação do repasse fixo' in pg.inner_text('#ca-bd') and pg.locator('#ca-sair').count() == 1, 'termo é obrigatório para o associado (assinar ou sair)')
    pg.check('#ca-li'); pg.fill('#ca-senha', 's1'); pg.wait_for_timeout(300); assinar_canvas(pg, '#ca-canvas'); pg.click('#ca-assinar'); pg.wait_for_selector('#ca-continuar')
    st = pg.evaluate('window.__FAKE_STORE')
    ok(any(v.get('tipo') == 'termo' and v.get('status') == 'assinado' for v in st.values()), 'associado assinou o termo')
    STORE6 = pg.evaluate('JSON.parse(JSON.stringify(window.__FAKE_STORE))'); ctx.close()
    ctx, pg, ext = gate({'uid': 'ext1', 'email': 'beltrano@exemplo.test', 'senha': 'e1'}, {'uid': 'ext1', 'tipoColaborador': 'associado', 'role': 'membro'}, STORE6, 'gate-distrato')
    ok(pg.evaluate('window.__res') == 'assinar' and 'Distrato' in pg.inner_text('#ca-bd'), 'associado de contrato externo assina o distrato no login')
    pg.frame_locator('#ca-frame').locator('.doc-page').first.wait_for(timeout=60000); pg.wait_for_timeout(1500)
    pg.screenshot(path=os.path.join(FOTOS, 'gate-distrato.png'))
    pg.check('#ca-li'); pg.fill('#ca-senha', 'e1'); pg.wait_for_timeout(300); assinar_canvas(pg, '#ca-canvas'); pg.click('#ca-assinar'); pg.wait_for_selector('#ca-continuar')
    st = pg.evaluate('window.__FAKE_STORE')
    ok(any(v.get('termoId') == 'distrato' and v.get('status') == 'assinado' for v in st.values()), 'distrato assinado pelo associado')
    ctx.close()
    ctx, pg, ext = gate({'uid': 'hecy', 'email': 'hecy@exemplo.test', 'senha': 'h1'}, {'uid': 'hecy', 'role': 'membro'}, STORE6, 'gate-diretoria')
    ok('Remuneração fixa da Diretoria' in pg.inner_text('#ca-bd') and pg.locator('#ca-depois').count() == 1, 'diretor assina a remuneração da Diretoria, podendo deixar para depois')
    pg.click('#ca-depois'); pg.wait_for_timeout(800)
    # depois: o diretor tem a rescisão do estágio e o distrato como interveniente (a ordem é a da fila)
    vistos = []
    for _ in range(2):
        tx = pg.inner_text('#ca-bd'); vistos.append(tx[:120])
        ok('diretor interveniente' in tx and ('Distrato' in tx or 'Rescisão do Termo de Compromisso de Estágio' in tx) and 'coobrigad' not in tx.lower(), 'diretor assina como interveniente: ' + tx[:120])
        pg.check('#ca-li'); pg.fill('#ca-senha', 'h1'); pg.wait_for_timeout(300); assinar_canvas(pg, '#ca-canvas'); pg.click('#ca-assinar'); pg.wait_for_selector('#ca-continuar')
        pg.click('#ca-continuar'); pg.wait_for_timeout(900)
    st = pg.evaluate('window.__FAKE_STORE')
    ok(any(v.get('termoId') == 'distrato' and (v.get('interveniente') or {}).get('uid') == 'hecy' for v in st.values()), 'diretor assinou o distrato como interveniente')
    ok(any(v.get('termoId') == 'rescisao-estagio' and (v.get('interveniente') or {}).get('uid') == 'hecy' for v in st.values()), 'diretor assinou a rescisão do estágio como interveniente')
    ctx.close()
    ctx, pg, ext = gate({'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, {'uid': 'adm', 'role': 'admin'}, STORE4, 'gate-lembrete')
    ok(pg.evaluate('window.__res') == 'lembrete' and 'Remuneração fixa da Diretoria' in pg.inner_text('#ca-bd'), 'admin sem a remuneração do ano: lembrete no login')
    ctx.close()
    ctx, pg, ext = gate({'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, {'uid': 'adm', 'role': 'admin'}, STORE5, 'gate-sem-lembrete')
    ok(pg.evaluate('window.__res') == 'livre', 'admin com a remuneração do ano fixada: sem lembrete')
    ctx.close()

    # ================= 7) sub-aba em Contratos =================
    print('7) Sub-aba dentro de Contratos')
    ctx, ext = contexto(p, {'uid': 'adm', 'email': 'jonathan@exemplo.test', 'senha': 'certa'}, STORE4)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: erros_js.append('contratos: ' + str(e)))
    pg.goto(BASE + '/tools/contratos/index.html'); pg.wait_for_selector('#ctr-subnav')
    ok(pg.is_visible('body > main') and not pg.is_visible('#ctr-assoc'), 'abre em "Contratos e propostas"')
    pg.click('[data-sub="associacao"]'); pg.wait_for_timeout(800)
    ok(not pg.is_visible('body > main') and pg.is_visible('#ctr-assoc'), 'sub-aba "Contrato de associação" abre a página nova')
    pg.frame_locator('#ctr-assoc-frame').locator('#conteudo').wait_for(state='visible')
    pg.screenshot(path=os.path.join(FOTOS, 'contratos-subaba.png'))
    pg.goto(BASE + '/tools/contratos/index.html?_subtabs=gerador'); pg.wait_for_timeout(500)
    ok(not pg.is_visible('#ctr-subnav') and pg.is_visible('body > main'), 'quem só tem a sub-aba do gerador não vê a de associação')
    pg.goto(BASE + '/tools/contratos/index.html?_subtabs=associacao'); pg.wait_for_timeout(500)
    ok(pg.is_visible('#ctr-assoc') and not pg.is_visible('body > main'), 'só associação: abre direto nela')
    ctx.close()

    # membro com a aba Contratos: não vê a sub-aba de associação (por enquanto só o admin)
    ctx, ext = contexto(p, {'uid': 'teste', 'email': 'teste@exemplo.test', 'senha': 't'}, STORE4)
    pg = ctx.new_page(); pg.goto(BASE + '/tools/contratos/index.html'); pg.wait_for_timeout(1200)
    ok(not pg.is_visible('[data-sub="associacao"]') and not pg.is_visible('#ctr-subnav') and pg.is_visible('body > main'), 'não-admin não vê a sub-aba de associação'); ctx.close()
    # membro comum abrindo a página do admin
    ctx, ext = contexto(p, {'uid': 'teste', 'email': 'teste@exemplo.test', 'senha': 't'}, STORE4)
    pg = ctx.new_page(); pg.goto(BASE + '/tools/contratos/associacao.html'); pg.wait_for_timeout(600)
    ok('Só o administrador' in pg.inner_text('#bloqueio') and not pg.is_visible('#conteudo'), 'não-admin não usa a página de preparo'); ctx.close()

print('\nErros de script:', erros_js or 'nenhum')
print('RESULTADO:', 'TUDO OK' if not falhas and not erros_js else f'{len(falhas)} falha(s)')
srv.shutdown()
