# -*- coding: utf-8 -*-
"""/novo/ Gestão › Rescisões: botões de associado e estagiário (usuário ainda ativo), acerto, PIX (QR Code e copia e cola) e pago na
própria ficha. No emulador, com as regras do repositório (nenhuma nova). Pessoas, chaves e valores fictícios; nada é pago."""
import io, os, sys, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F
import requests
from playwright.sync_api import sync_playwright
falhas, erros, prompts = [], [], []
FOTOS = os.environ.get('FOTOS')
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)
T = lambda s: s.replace('\xa0', ' ')
def crc(s):
    r = 0xFFFF
    for b in s.encode('ascii'):
        r ^= b << 8
        for _ in range(8): r = ((r << 1) ^ 0x1021 if r & 0x8000 else r << 1) & 0xFFFF
    return '%04X' % r
def campos(s):
    d = {}
    while s: d[s[:2]] = s[4:4 + int(s[2:4])]; s = s[4 + int(s[2:4]):]
    return d
def main():
    bc = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D'
    ok(crc(bc[:-4]) == bc[-4:], 'conferência do teste bate com o exemplo do Banco Central')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'clt', 'est', 'assoc')}
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo'})
    base = {'role': 'membro', 'tabs': [], 'acesso': 'ativo'}
    F.gravar(f"users/{U['clt']}", dict(base, email='clt@exemplo.test', displayName='Secretária Fictícia', tipoColaborador='clt', dataIngresso='2025-02-03', pixTipo='email', pixChave='CLT@exemplo.test'))
    F.gravar(f"users/{U['est']}", dict(base, email='est@exemplo.test', displayName='Estagiária Fictícia', tipoColaborador='estagiario', dataIngresso='2026-03-10', custos={'remuneracao': 1200}, pixTipo='telefone', pixChave='(34) 90000-0000'))
    F.gravar(f"users/{U['assoc']}", dict(base, email='assoc@exemplo.test', displayName='Associado Fictício', tipoColaborador='associado', dataIngresso='2026-01-05', custos={'remuneracao': 3000}, pixTipo='cpf', pixChave='111.222.333-44'))
    F.gravar('tabs/gestao-mt9hdjwf', {'label': 'Gestão', 'url': 'tools/gestao/index.html', 'ordem': 1, 'order': 1})
    for k in U: F.gravar(f'perfis/{U[k]}', {'displayName': k})
    F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 950}, service_workers='block'); ctx.add_init_script("setInterval(()=>{const b=document.querySelector('dialog.fbs .fbs-ok');if(b&&!b.disabled)b.click()},150)")   # v477: ninguém tem nada em aberto aqui; segue a tela "quem assume" (testada em saida_usuarios)
        F.entrar(ctx, 'chefe@exemplo.test').close(); pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.on('dialog', lambda d: (prompts.append(d.type + ': ' + d.message), d.accept()))
        pg.goto(F.BASE + '/novo/tools/gestao/index.html'); pg.wait_for_function("window.fbNav && window.fbNav.disponivel('rescisao') === true", timeout=25000); pg.evaluate("window.fbNav.abrir('rescisao')")
        F.esperar(pg, "document.querySelector('#dc-lista').textContent.includes('Nenhuma rescisão')", 15000)
        card = lambda n: pg.locator('.dc-card', has_text=n)
        espera = lambda n, t: F.esperar(pg, "(() => { const c = [...document.querySelectorAll('.dc-card')].find(x => x.textContent.includes('%s')); return c && c.innerText.replace(/\\u00a0/g, ' ').includes('%s'); })()" % (n, t), 15000)
        def lancar(botao, uid, saida):
            pg.click(botao); pg.select_option('#dc-uid', uid); pg.fill('#dc-saida', saida); pg.click('#dc-form [type=submit]'); pg.click('#dc-canc [data-canc=fechar]')
        def pix(n):
            c = card(n); c.locator('[data-dc="pix"]').click(); c.locator('.dc-qr svg').wait_for(timeout=15000); cod = c.locator('.dc-cod').inner_text(); d = campos(cod)
            return cod, d, campos(d['26'])
        # estagiária
        pg.click('#dc-novo-est'); nomes = pg.inner_text('#dc-uid'); ok('Estagiária' in nomes and 'Associado' not in nomes, 'botão de estagiário só lista estagiários'); pg.click('#dc-form [type=submit]')
        ok('Escolha a pessoa' in pg.inner_text('#dc-err'), 'sem pessoa não salva'); pg.click('#dc-cancelar')
        lancar('#dc-novo-est', U['est'], '2026-11-20'); espera('Estagiária', 'A pagar: R$ 800,00'); tx = T(card('Estagiária').inner_text())
        ok('R$ 800,00' in tx and '20 de 30 dias' in tx and '(34) 90000-0000' in tx and 'Rescisão do estágio' in tx, 'ficha do estágio: proporcional, PIX e rescisão', tx)
        card('Estagiária').locator('[data-acerto]').click(); pg.click('#pga-add-recesso'); pg.wait_for_selector('.pga-item'); pg.click('#pga-salvar'); espera('Estagiária', '+ acerto')
        tx = T(card('Estagiária').inner_text()); ok('A pagar: R$ 1.600,00' in tx and 'acerto R$ 800,00' in tx, 'acerto lançado na própria ficha soma no total (8 meses × 2,5 dias)', tx)
        cod, d, k = pix('Estagiária')
        ok(crc(cod[:-4]) == cod[-4:] and d['54'] == '1600.00' and k == {'00': 'br.gov.bcb.pix', '01': '+5534900000000'} and d['59'] == 'Estagiaria Ficticia' and d['53'] == '986', 'código PIX: valor, chave do telefone com +55, nome e verificador', cod)
        pg.add_script_tag(url='https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js')
        lido = pg.evaluate("""async () => { const s = document.querySelector('.dc-qr svg').cloneNode(true); s.setAttribute('width', 600); s.setAttribute('height', 600); const i = new Image(); i.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(new XMLSerializer().serializeToString(s)); await i.decode();
          const c = document.createElement('canvas'); c.width = c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 600); x.drawImage(i, 0, 0, 600, 600); const r = jsQR(x.getImageData(0, 0, 600, 600).data, 600, 600); return r && r.data; }""")
        ok(lido == cod, 'QR Code lido dá o mesmo código', lido)
        if FOTOS:
            card('Estagiária').screenshot(path=os.path.join(FOTOS, 'pix.png')); pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(400); pg.screenshot(path=os.path.join(FOTOS, 'pix_cel.png'), full_page=True)
            ok(pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), 'celular sem rolagem para o lado'); pg.set_viewport_size({'width': 1360, 'height': 950})
        card('Estagiária').locator('[data-dc="termo"]').click(); q = pg.frame_locator('.dc-termo iframe'); q.locator('#desl-lista tr').first.wait_for(timeout=20000)
        ok(q.locator('#desl-lista tr').count() == 1 and 'Estagiária' in q.locator('#desl-lista').inner_text(), 'rescisão do estágio abre com o usuário ainda ativo'); card('Estagiária').locator('[data-dc="termo"]').click()
        card('Estagiária').locator('[data-pagar]').click(); espera('Estagiária', 'Pago em'); r = F.ler(f"pagamentosColaboradores/2026-11_{U['est']}")
        ok(r and r['valor'] == 1600 and len(r['acerto']) == 1 and not card('Estagiária').locator('[data-dc="pix"]').count(), 'marcar como pago grava o mesmo registro de Pagamentos', r)
        # associado: chave errada, correção, datas e exclusão
        lancar('#dc-novo-assoc', U['assoc'], '2026-12-10'); espera('Associado', 'A pagar: R$ 967,74'); card('Associado').locator('[data-dc="pix"]').click()
        ok('não é um CPF válido' in card('Associado').inner_text() and not card('Associado').locator('.dc-cod').count(), 'chave CPF inválida não gera código')
        card('Associado').locator('[data-dc="banco"]').click(); pg.fill('#pgb-pix', '529.982.247-25'); pg.click('#pgb-salvar'); espera('Associado', '529.982.247-25')
        cod, d, k = pix('Associado'); ok(k['01'] == '52998224725' and d['54'] == '967.74' and crc(cod[:-4]) == cod[-4:], 'corrigida a chave, o código sai', cod)
        card('Associado').locator('[data-dc="datas"]').click(); pg.fill('#dc-saida', '2026-12-31'); pg.click('#dc-form [type=submit]'); espera('Associado', 'A pagar: R$ 3.000,00'); ok('31/12/2026' in card('Associado').inner_text(), 'editar datas refaz a conta')
        card('Associado').locator('[data-dc="pagamentos"]').click(); F.esperar(pg, "document.querySelectorAll('.pg-card').length >= 1", 15000)
        ok(pg.input_value('#pg-mes') == '2026-12' and pg.locator('.pg-card', has_text='Associado').count() == 1, 'em Pagamentos a pessoa aparece uma vez só', pg.locator('.pg-card').all_inner_texts())
        pg.fill('#pg-mes', '2026-11'); pg.wait_for_timeout(1500); ok(pg.locator('.pg-card', has_text='Estagiária').count() == 1 and 'R$ 1.600,00' in T(pg.locator('.pg-card', has_text='Estagiária').inner_text()), 'estagiária paga aparece em novembro, sem repetir')
        pg.fill('#pg-mes', '2027-01'); pg.wait_for_timeout(1500); ok(not pg.locator('.pg-card', has_text='Estagiária').count() and not pg.locator('.pg-card', has_text='Associado').count(), 'mês depois da saída não cobra mais ninguém')
        pg.evaluate("window.fbNav.abrir('rescisao')"); card('Estagiária').locator('[data-desfazer]').click(); espera('Estagiária', 'A pagar: R$ 1.600,00'); ok(F.ler(f"pagamentosColaboradores/2026-11_{U['est']}") is None, 'desfazer na ficha usa o mês certo, mesmo com Pagamentos em outro mês')
        card('Associado').locator('[data-dc="desistir"]').click(); F.esperar(pg, "document.querySelectorAll('.dc-card').length === 1", 15000); pg.wait_for_timeout(1500); ok(F.ler(f"colaboradoresDesligados/{U['assoc']}") is None and F.ler(f"users/{U['assoc']}")['acesso'] == 'ativo', 'excluir rescisão: a pessoa volta a ficar ativa')
        # CLT
        pg.click('#dc-novo'); pg.select_option('#dc-uid', U['clt']); pg.fill('#dc-saida', '2026-12-25'); pg.fill('#dc-liq', '3.210,45'); pg.click('#dc-form [type=submit]'); pg.click('#dc-canc [data-canc=fechar]'); espera('Secretária', 'CLT@exemplo.test')
        cod, d, k = pix('Secretária'); ok(k['01'] == 'clt@exemplo.test' and d['54'] == '3210.45', 'CLT: PIX com o líquido do TRCT', cod)
        card('Secretária').locator('.dc-pago').fill('3.000,00'); ok(not card('Secretária').locator('.dc-cod').count(), 'mudar o valor fecha o código antigo')
        pg.click('#dc-novo'); pg.select_option('#dc-uid', 'outro'); pg.fill('#dc-nome', 'Pessoa de Fora'); pg.fill('#dc-saida', '2026-12-20'); pg.fill('#dc-liq', '100,00'); pg.click('#dc-form [type=submit]'); espera('Pessoa de Fora', 'incluir dados do PIX')
        card('Pessoa de Fora').locator('[data-dc="banco"]').click(); pg.select_option('#pgb-pix-tipo', 'aleatoria'); pg.fill('#pgb-pix', '123e4567-e12b-12d1-a456-426655440000'); pg.click('#pgb-salvar'); espera('Pessoa de Fora', '123e4567')
        cod, d, k = pix('Pessoa de Fora'); ok(k['01'].startswith('123e4567') and d['54'] == '100.00', 'quem não está no portal: PIX guardado na ficha', cod)
        if FOTOS: pg.screenshot(path=os.path.join(FOTOS, 'rescisoes.png'), full_page=True)
        # excluir o usuário depois: não pergunta a saída de novo e mantém o registro (o servidor de exclusão é bloqueado no teste)
        antes = F.ler(f"colaboradoresDesligados/{U['est']}"); ad = ctx.new_page(); ad.on('dialog', lambda d: (prompts.append(d.type + ': ' + d.message), d.dismiss() if d.type == 'confirm' else d.accept()))
        ad.route(re.compile(r'workers\.dev'), lambda r: r.abort()); ad.goto(F.BASE + '/novo/index.html'); F.esperar(ad, "document.getElementById('app-screen').style.display === 'flex'", 30000); prompts.clear()
        ad.evaluate("u => window.__deleteUser(document.createElement('button'), u, 'Estagiária Fictícia')", U['est']); ad.wait_for_timeout(2500)
        ok(len(prompts) == 1 and prompts[0].startswith('confirm') and F.ler(f"colaboradoresDesligados/{U['est']}") == antes, 'excluir o usuário depois não pede a data de novo nem apaga o que foi lançado', prompts)
        b.close()
    ok(not erros, 'sem erro de script', erros)
    print('\n%s' % ('TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'), flush=True); os._exit(1 if falhas else 0)
main()
