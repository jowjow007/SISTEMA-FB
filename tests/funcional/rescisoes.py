# -*- coding: utf-8 -*-
"""/novo/ Gestão › Rescisões (CLT, estágio e associado), no emulador, com as regras do repositório (nenhuma nova). Tudo fictício.
Cobre: ficha, prazo de 10 dias (CLT 477 § 6º), guardar/baixar (bytes iguais, inclusive arquivo em várias partes), pago em dia e fora
do prazo, excluir documento, fora da lista de holerites, continua depois de excluir o usuário, e quem não é admin não lê nem baixa.
FS_PORTA=8081 firebase --config firebase-8081.json emulators:exec ... "py funcional/rescisoes.py" """
import io, os, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F
import requests
from playwright.sync_api import sync_playwright
falhas, erros = [], []
FOTOS = os.environ.get('FOTOS')
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)
T = lambda s: s.replace('\xa0', ' ')
def pdf(textos):
    c = ''.join('BT /F1 8 Tf %d %d Td (%s) Tj ET\n' % (x, y, t) for x, y, t in textos).encode('cp1252')
    obs = [b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Kids[3 0 R]/Count 1>>', b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
           b'<</Length %d>>stream\n' % len(c) + c + b'endstream', b'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>']
    r, pos = b'%PDF-1.4\n', []
    for i, o in enumerate(obs, 1): pos.append(len(r)); r += b'%d 0 obj\n' % i + o + b'\nendobj\n'
    x = len(r); return r + b'xref\n0 6\n0000000000 65535 f \n' + b''.join(b'%010d 00000 n \n' % k for k in pos) + b'trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF' % x
def trct_pdf(nome, cpf, causa, adm, saida, bruto, ded, liq):   # mesmas posições do modelo oficial, dados fictícios
    return pdf([(117, 799, 'TERMO DE RESCISÃO DO CONTRATO DE TRABALHO'), (47, 769, '01 CNPJ/CEI'), (215, 768, '02 Razão Social / Nome'), (215, 757, 'EMPRESA FICTÍCIA'), (172, 690, '11 Nome'), (47, 689, '10 PIS/PASEP'),
        (172, 677, nome), (47, 666, '12 Endereço'), (482, 644, '18 CPF'), (482, 632, cpf), (172, 620, '20 Nome da Mãe'), (172, 608, 'MÃE FICTÍCIA'), (47, 620, '19 Data de Nascimento'), (47, 608, '01/01/1990'),
        (47, 550, '22 Causa do Afastamento'), (47, 532, causa), (47, 516, '23 Remuneração Mês Ant.'), (175, 515, '24 Data de Admissão'), (260, 515, '25 Data do Aviso Prévio'), (370, 515, '26 Data de Afastamento'),
        (78, 503, '1.700,00'), (175, 503, adm), (260, 503, '20/11/2026'), (370, 503, saida), (386, 239, 'TOTAL BRUTO'), (510, 238, bruto), (386, 92, 'TOTAL DEDUÇÕES'), (514, 91, ded), (388, 70, 'VALOR LÍQUIDO'), (510, 69, liq)])
def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'lanca', 'clt', 'est', 'assoc')}
    aba = ['gestao-mt9hdjwf']
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo'})
    F.gravar(f"users/{U['lanca']}", {'email': 'lanca@exemplo.test', 'displayName': 'Lança Fictícia', 'role': 'membro', 'versaoNova': True, 'tabs': aba, 'acesso': 'ativo', 'tipoColaborador': 'associado'})
    F.gravar(f"users/{U['clt']}", {'email': 'clt@exemplo.test', 'displayName': 'Secretária Fictícia', 'role': 'membro', 'tabs': aba, 'acesso': 'ativo', 'tipoColaborador': 'clt', 'dataIngresso': '2025-02-03'})
    F.gravar('tabs/gestao-mt9hdjwf', {'label': 'Gestão', 'url': 'tools/gestao/index.html', 'ordem': 1, 'order': 1})
    F.gravar(f"permissoesGestao/{U['lanca']}", {'lancarHolerites': True})
    for k in U: F.gravar(f'perfis/{U[k]}', {'displayName': k})
    trct = b'%PDF-1.4\n' + os.urandom(1_300_000); comp = b'%PDF-1.4\ncomprovante ficticio\n%%EOF'
    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 950}, accept_downloads=True); ctx.add_init_script("setInterval(()=>{const b=document.querySelector('dialog.fbs .fbs-ok');if(b&&!b.disabled)b.click()},150)")   # v477: ninguém tem nada em aberto aqui; segue a tela "quem assume" (testada em saida_usuarios)
        F.entrar(ctx, 'chefe@exemplo.test').close()
        pg = ctx.new_page(); pg.on('dialog', F.aceitar); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(F.BASE + '/novo/tools/gestao/index.html')
        pg.wait_for_function("window.fbNav && window.fbNav.disponivel('rescisao') === true", timeout=25000); pg.evaluate("window.fbNav.abrir('rescisao')")
        F.esperar(pg, "document.querySelector('#dc-lista').textContent.includes('Nenhuma rescisão')", 15000)
        ok(True, 'abre pelo destino da lateral (gestao/rescisao)')
        pg.click('#dc-novo'); pg.wait_for_timeout(500); pg.click('#dc-form [type=submit]')
        ok('Escolha' in pg.inner_text('#dc-err'), 'sem pessoa não salva')
        def ler(dados, nome='TRCT lido.pdf'):
            pg.set_input_files('#dc-trct', {'name': nome, 'mimeType': 'application/pdf', 'buffer': dados})
            F.esperar(pg, "(() => { const t = document.getElementById('dc-lido').textContent; return t && !t.includes('Lendo'); })()", 20000); return T(pg.inner_text('#dc-lido'))
        campos = lambda: [pg.input_value('#dc-' + c) for c in ('uid', 'motivo', 'adm', 'saida', 'liq')]
        bom = trct_pdf('SECRETARIA FICTICIA', '52998224725', 'DESPEDIDA SEM JUSTA CAUSA, PELO EMPREGADOR', '05/02/2025', '25/12/2026', '3.500,00', '289,55', '3.210,45')
        tx = ler(bom); r = campos()
        ok(r == [U['clt'], 'semjusta', '2025-02-05', '2026-12-25', '3.210,45'] and 'Confira' in tx and 'R$ 3.500,00' in tx and 'Atenção' not in tx and not pg.is_visible('#dc-err'), 'TRCT preenche pessoa (sem acento), motivo, datas e líquido', (r, tx))
        if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'trct.png'))
        tx = ler(trct_pdf('OUTRA PESSOA FICTICIA', '11144477735', 'RESCISÃO CONTRATUAL A PEDIDO DO EMPREGADO', '01/03/2024', '10/12/2026', '1.000,00', '100,00', '950,00')); r = campos()
        ok(r == ['outro', 'pedido', '2024-03-01', '2026-12-10', '950,00'] and pg.input_value('#dc-nome') == 'OUTRA PESSOA FICTICIA' and 'não dá o líquido' in tx and 'Não achei essa pessoa' in tx, 'quem não está no portal entra pelo nome; conta errada avisa', (r, tx))
        ok('imagem escaneada' in ler(pdf([])), 'PDF escaneado avisa para preencher à mão')
        ok('não parece ser um TRCT' in ler(pdf([(50, 700, 'Um boleto qualquer')])), 'outro PDF não é aceito como TRCT')
        ok('Não consegui ler' in ler(b'%PDF-1.4 quebrado'), 'PDF com defeito avisa')
        ler(bom); pg.click('#dc-form [type=submit]'); pg.click('#dc-canc [data-canc=fechar]'); pg.wait_for_selector('.dc-card', timeout=15000)
        ok(pg.locator('.dc-doc').count() == 1 and 'TRCT lido.pdf' in pg.inner_text('.dc-doc') and 'R$ 3.210,45' in T(pg.inner_text('.dc-card')), 'salvar cria a ficha já com o TRCT guardado', pg.inner_text('.dc-card'))
        with pg.expect_download(timeout=20000) as dl: pg.click('[data-dc="baixar"]')
        ok(open(dl.value.path(), 'rb').read() == bom, 'TRCT guardado baixa igual ao original')
        pg.click('#dc-novo'); ok('já tem ficha' in ler(bom), 'não cria ficha repetida'); pg.click('#dc-cancelar')
        pg.click('[data-dc="tirar"]'); F.esperar(pg, "!document.querySelector('.dc-doc')", 15000); pg.click('[data-dc="apagar"]'); F.esperar(pg, "!document.querySelector('.dc-card')", 15000)
        pg.click('#dc-novo'); pg.select_option('#dc-uid', U['clt'])
        ok(pg.input_value('#dc-adm') == '2025-02-03', 'admissão vem do cadastro')
        pg.fill('#dc-saida', '2026-12-25'); pg.fill('#dc-liq', '3.210,45'); pg.click('#dc-form [type=submit]'); pg.click('#dc-canc [data-canc=fechar]')
        pg.wait_for_selector('.dc-card', timeout=10000); tx = T(pg.inner_text('.dc-card'))
        ok('Secretária Fictícia' in tx and 'R$ 3.210,45' in tx and '04/01/2027' in tx, 'ficha com líquido e prazo de 10 dias (25/12 → 04/01)', tx)
        ok('Ainda não guardados' in tx and 'TRCT' in tx and 'Seguro-desemprego' in tx, 'mostra o que falta guardar')
        def guardar(tipo, nome, dados, n, mime='application/pdf'):
            if tipo: pg.select_option('.dc-tipo', tipo)
            pg.set_input_files('.dc-arq', {'name': nome, 'mimeType': mime, 'buffer': dados}); pg.click('[data-dc="guardar"]')
            F.esperar(pg, f"document.querySelectorAll('.dc-doc').length === {n}", 20000)
            if pg.locator('.dc-doc').count() != n: print('   situação:', pg.locator('.dc-status').first.inner_text(), flush=True)
        pg.click('[data-dc="guardar"]'); ok('Escolha o arquivo' in pg.inner_text('.dc-status'), 'sem arquivo avisa')
        ok(pg.input_value('.dc-tipo') == 'trct', 'sugere o TRCT primeiro'); guardar(None, 'TRCT ficticio.pdf', trct, 1)
        ok(pg.input_value('.dc-tipo') == 'comprovante', 'depois sugere o comprovante'); guardar(None, 'comprovante ficticio.pdf', comp, 2)
        for i, orig in enumerate((trct, comp)):
            with pg.expect_download(timeout=20000) as d: pg.locator('[data-dc="baixar"]').nth(i).click()
            lido = open(d.value.path(), 'rb').read()
            ok(hashlib.sha256(lido).digest() == hashlib.sha256(orig).digest(), f'baixa idêntico ao original ({len(orig)} bytes, {d.value.suggested_filename})')
        pg.fill('.dc-data', '2026-12-30'); pg.click('[data-dc="pagar"]'); F.esperar(pg, "document.querySelector('.dc-sits').textContent.includes('Pago ')", 10000)
        tx = T(pg.inner_text('.dc-sits')); ok('Pago em 30/12/2026 · R$ 3.210,45' in tx and 'depois do prazo' not in tx, 'pago no prazo', tx)
        pg.click('[data-dc="desfazer"]'); pg.wait_for_selector('.dc-data'); pg.fill('.dc-data', '2027-01-04'); hoje = pg.evaluate("new Date().toLocaleDateString('sv')")
        if hoje < '2027-01-05':
            pg.click('[data-dc="pagar"]'); pg.wait_for_timeout(600); ok(hoje == '2027-01-04' or 'Pago ' not in pg.inner_text('.dc-sits'), 'data futura não vale como pago')
        pg.click('[data-dc="editar"]'); pg.fill('#dc-saida', '2026-12-01'); pg.click('#dc-form [type=submit]')
        F.esperar(pg, "document.querySelector('.dc-sits').textContent.includes('11/12/2026')", 10000)
        pg.fill('.dc-data', '2026-12-20'); pg.click('[data-dc="pagar"]'); F.esperar(pg, "document.querySelector('.dc-sits').textContent.includes('Pago ')", 10000)
        ok('Pago depois do prazo (11/12/2026)' in pg.inner_text('.dc-sits'), 'pago fora do prazo aparece')
        if FOTOS:
            pg.screenshot(path=FOTOS + '/tela.png', full_page=True); pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(400)
            pg.screenshot(path=FOTOS + '/celular.png')
        else: pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(400)
        larg = pg.evaluate("[document.querySelector('#dc-scroll').scrollWidth, document.querySelector('#dc-scroll').clientWidth]")
        ok(larg[0] <= larg[1] + 1, 'celular sem rolagem para o lado', larg); pg.set_viewport_size({'width': 1360, 'height': 950})
        guardar('outro', 'engano.png', b'\x89PNG falso', 3, 'image/png')
        pg.locator('.dc-doc', has_text='engano.png').locator('[data-dc="tirar"]').click(); F.esperar(pg, "document.querySelectorAll('.dc-doc').length === 2", 10000)
        hs = F.listar('holeritesDocs'); ok(len(hs) == 2, 'excluir documento tira o arquivo também', len(hs))
        ok(all('Fictícia' not in str(d) and 'TRCT' not in str(d) for _, d in hs), 'nome da pessoa e do arquivo só na ficha')
        pg.evaluate("document.querySelector('[data-subtab-id=holerites]').click()"); pg.wait_for_timeout(1200)
        ok('Nenhum documento' in pg.inner_text('#hl-tbody'), 'não se mistura com holerites e guias')
        pg.evaluate("window.fbNav.abrir('rescisao')")
        for u, n, t, r in ((U['est'], 'Estagiária Fictícia', 'estagiario', 1200), (U['assoc'], 'Associado Fictício', 'associado', 3000)):
            F.gravar(f'colaboradoresDesligados/{u}', {'displayName': n, 'tipoColaborador': t, 'custos': {'remuneracao': r}, 'dataIngresso': '2026-03-10', 'dataSaida': '2026-11-20' if t == 'estagiario' else '2026-11-08', 'pixChave': 'x'})
        F.gravar('colaboradoresDesligados/ast_1', {'displayName': 'Antigo do Astrea', 'origem': 'astrea'})
        F.esperar(pg, "document.querySelectorAll('.dc-card').length === 3", 10000)
        ce, ca = pg.locator('.dc-card', has_text='Estagiária Fictícia'), pg.locator('.dc-card', has_text='Associado Fictício')
        te = T(ce.inner_text()); ok('Estágio' in te and 'novembro/2026 em aberto' in te and 'Acerto ainda não lançado' in te and 'TRCT' not in te.split('Guardar documento')[1], 'estágio entra sozinho, com a situação do acerto', te)
        ok('Distrato' in ca.inner_text() and 'Antigo do Astrea' not in pg.inner_text('#dc-lista'), 'associado também; nomes antigos do Astrea não')
        ca.locator('[data-dc="termo"]').click(); fr = ca.frame_locator('.dc-termo iframe')
        fr.locator('#desl-lista [data-termo-avulso]').wait_for(timeout=20000)
        ok(fr.locator('#desl-lista tr').count() == 1 and 'Associado Fictício' in fr.locator('#desl-lista').inner_text() and not fr.locator('#card-config').is_visible() and not fr.locator('#lista').is_visible(), 'distrato abre na ficha, só com a linha dessa pessoa')
        if FOTOS: pg.set_viewport_size({'width': 1360, 'height': 2100}); pg.wait_for_timeout(500); pg.screenshot(path=FOTOS + '/lista.png'); pg.set_viewport_size({'width': 1360, 'height': 950})
        ca.locator('[data-dc="termo"]').click(); ok(ca.locator('.dc-termo iframe').count() == 0, 'clicar de novo fecha')
        ce.locator('.dc-arq').set_input_files({'name': 'pix estagio.pdf', 'mimeType': 'application/pdf', 'buffer': comp}); ce.locator('[data-dc="guardar"]').click()
        F.esperar(pg, "[...document.querySelectorAll('.dc-card')].some(c => c.textContent.includes('Estagiária') && c.textContent.includes('pix estagio.pdf'))", 15000)
        fe = F.ler(f"pagamentosColaboradores/rescisao_{U['est']}"); ok(fe and fe.get('vinculo') == 'estagiario' and len(fe['docs']) == 1, 'documento do estágio cria a ficha', fe)
        ce.locator('[data-dc="pagamentos"]').click(); F.esperar(pg, "document.querySelectorAll('.pg-card').length >= 2", 15000)
        ok(pg.input_value('#pg-mes') == '2026-11' and 'R$ 800,00' in T(pg.inner_text('#pg-tbody')), 'Acerto e pagamento abre Pagamentos no mês da saída')
        pg.locator('.pg-card', has_text='Estagiária').locator('[data-pagar]').click(); F.esperar(pg, "document.querySelector('.pg-card.pago')", 10000)
        pg.evaluate("window.fbNav.abrir('rescisao')"); F.esperar(pg, "[...document.querySelectorAll('.dc-card')].some(c => c.textContent.includes('Estagiária') && c.textContent.includes('Pago em'))", 10000)
        ok('R$ 800,00' in T(ce.inner_text()), 'pago em Pagamentos aparece na ficha')
        hid, fid = hs[0][0], 'rescisao_' + U['clt']
        requests.delete(f"{F.DOCS}/users/{U['clt']}", headers={'Authorization': 'Bearer owner'}).raise_for_status()
        pg.reload(); pg.wait_for_function("window.fbNav && window.fbNav.disponivel('rescisao') === true", timeout=25000); pg.evaluate("window.fbNav.abrir('rescisao')")
        F.esperar(pg, "document.querySelectorAll('.dc-doc').length === 3", 15000)
        ok('Secretária Fictícia' in pg.inner_text('#dc-lista'), 'continua tudo depois de excluir o usuário')
        ctx.close()
        cm = b.new_context(service_workers='block'); F.entrar(cm, 'lanca@exemplo.test').close(); pm = cm.new_page(); pm.goto(F.BASE + '/novo/index.html'); F.esperar(pm, "document.getElementById('app-screen').style.display === 'flex'", 30000)
        pm.wait_for_timeout(2500)   # precisa da versão nova liberada: sem ela, as telas de /novo/ devolvem a pessoa ao portal
        pm.evaluate("() => { const f = document.createElement('iframe'); f.id = 'qt'; f.src = '/novo/tools/gestao/index.html'; document.body.appendChild(f); }")
        F.esperar(pm, "(() => { const w = document.getElementById('qt').contentWindow; return w && w.fbNav && w.fbNav.disponivel('rescisao') !== null; })()", 25000)
        r = pm.evaluate("(() => { const n = document.getElementById('qt').contentWindow.fbNav; return [n.disponivel('rescisao'), n.abrir('rescisao'), n.disponivel('holerites')]; })()")
        ok(r == [False, False, True], 'quem não é admin não tem a página, nem com permissão de holerites', r)
        js = "async (c) => { const r = []; for (const f of [() => firebase.firestore().doc('pagamentosColaboradores/' + c[1]).get(), () => firebase.firestore().collection('holeritesDocs/' + c[0] + '/partes').get()]) { try { await f(); r.push('leu'); } catch (e) { r.push(e.code); } } return r; }"
        r = pm.evaluate(js, [hid, fid]); ok(r == ['permission-denied'] * 2, 'regras: não admin não lê a ficha nem baixa o arquivo', r)
        b.close()
    ok(not erros, 'sem erro de script', erros)
    print('\n%s' % ('TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'), flush=True); os._exit(1 if falhas else 0)
main()
