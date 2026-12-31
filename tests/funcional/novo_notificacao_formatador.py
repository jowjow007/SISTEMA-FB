# -*- coding: utf-8 -*-
"""Formatador do /novo/ › Formatar notificação (30/12/2026). Texto FICTÍCIO com a estrutura de uma notificação ao consumidor colada em Markdown."""
import importlib.util, io, os, re, sys, time, base64, zipfile
T = os.path.dirname(os.path.abspath(__file__))
def carregar(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = carregar('func', 'funcional.py'); NF = carregar('nf', 'novo_fotos.py')
from playwright.sync_api import sync_playwright
FOTOS = os.environ.get('FOTOS', ''); R = []
def caso(n, ok, det=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ('' if ok else ' — ' + str(det)[:600]), flush=True)
def foto(pg, n):
    if FOTOS: os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
MD = """**NOTIFICAÇÃO EXTRAJUDICIAL**

**NOTIFICANTE:** FULANO DE TESTE, brasileiro, casado, inscrito no CPF sob o nº 000.000.000-00, residente e domiciliado em Uberlândia/MG, neste ato representado por seu advogado Advogado Fictício, OAB/MG 000.001.

**NOTIFICADO:** BELTRANO DE EXEMPLO, identificado no comprovante de pagamento referente à contratação objeto desta notificação.

**ASSUNTO: INADIMPLEMENTO CONTRATUAL E RESTITUIÇÃO DE VALORES**

Prezado Senhor,

Na qualidade de representantes jurídicos do notificante, vimos formalmente NOTIFICÁ-LO acerca do inadimplemento contratual referente ao serviço fictício.

Em 30 de março de 2026, foi realizado o pagamento de R$ 1.000,00 (mil reais), mediante cartão de crédito, em quatro parcelas.

O Código de Defesa do Consumidor estabelece expressamente, em seu art. 35, inciso III, o direito do consumidor de:

*“Rescindir o contrato, com direito à restituição de quantia eventualmente antecipada, monetariamente atualizada, e a perdas e danos.”*

Além da responsabilidade civil, dispõe o art. 168 do Código Penal:

*“Apropriar-se de coisa alheia móvel, de que tem a posse ou a detenção:*

*Pena – reclusão, de um a quatro anos, e multa.”*

Diante do exposto, fica V.Sa. formalmente NOTIFICADA da resolução do contrato, devendo promover, **impreterivelmente até o dia 08 de janeiro de 2027**, a restituição integral dos valores recebidos.

O montante devido compreenderá:

- Valor principal de R$ 1.000,00;
- Correção monetária pelo IPCA;
- Juros de mora à taxa legal;
- Multa contratual, quando aplicável.

**O não pagamento até 08/01/2027 ensejará a adoção imediata das medidas judiciais cíveis cabíveis, independentemente de nova notificação.**

Ressaltamos que o prazo concedido é definitivo e improrrogável.

Uberlândia/MG, 30 de dezembro de 2026.

**ADVOGADO FICTÍCIO**  
OAB/MG 000.001  
**ESCRITÓRIO FICTÍCIO SOCIEDADE DE ADVOGADOS**
"""
def achar(pg, trecho, cond, seg=30):
    for _ in range(seg * 4):
        for f in pg.frames:
            if trecho in f.url:
                try:
                    if f.evaluate(cond): return f
                except Exception: pass
        pg.wait_for_timeout(250)
def main():
    site = F.subir_site(); erros = []
    try:
        with sync_playwright() as p:
            NF.preparar(); b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            pg = F.entrar(ctx, 'admin@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)))
            F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pg.set_viewport_size({'width': 1440, 'height': 1000}); pg.goto(F.BASE + '/novo/index.html')
            F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')", 30000); pg.wait_for_timeout(2000)
            pg.add_style_tag(content='#ca-bd,#com-backdrop{display:none!important}')
            pg.evaluate("window.__fbPortal.selectTab('peticoes')")
            fr = achar(pg, '/tools/peticoes/', "!!document.querySelector('#import-txt')"); pg.wait_for_timeout(1500); foto(pg, '1-entrada')
            abas = pg.evaluate("Array.from(document.querySelectorAll('button')).filter(b => b.offsetParent && b.textContent.trim() === 'Formatar notificação').length")
            caso('aba Formatar notificação aparece no Formatador', abas == 1, abas)
            BL = "montarBlocos(coletar())"
            def importar(txt):
                fr.evaluate("window.confirm = () => true"); fr.fill('#import-txt', txt); fr.click('#btn-importar'); pg.wait_for_timeout(1500)
                return fr.evaluate(BL)
            def conferir(nome, B):
                tx = lambda t: [x['texto'] for x in B if x['t'] == t]
                caso(nome + ': abre na aba de notificação, título certo', 'modo-notificacao' in fr.evaluate("document.body.className") and tx('titulo') == ['NOTIFICAÇÃO EXTRAJUDICIAL'])
                caso(nome + ': notificante, notificado e assunto nessa ordem', [x['rot'] for x in B if x['t'] == 'rotulo'] == ['NOTIFICANTE:', 'NOTIFICADO:', 'ASSUNTO:'], B[:4])
                caso(nome + ': parágrafos sem número', not [x for x in B if x.get('n')])
                caso(nome + ': citações recuadas (a do art. 168 com os dois parágrafos)', len(tx('cit')) == 3 and all(x.get('recuo') for x in B if x['t'] == 'cit') and tx('cit')[2].startswith('Pena'), tx('cit'))
                its = [x for x in B if x['t'] == 'alinea']
                caso(nome + ': lista com 4 itens, sem traço sobrando', len(its) == 4 and all(x['letra'] == '•' and not x['texto'].startswith('-') for x in its) and its[3]['texto'].startswith('Multa'), its)
                sg = [x for x in B if x['t'] == 'sig']
                caso(nome + ': assinatura com OAB e escritório', len(sg) == 1 and sg[0]['lista'][0]['oab'] == '000.001' and sg[0]['lista'][0]['funcao'] == 'ESCRITÓRIO FICTÍCIO SOCIEDADE DE ADVOGADOS' and not tx('secao'), sg)
                txt = fr.evaluate("document.getElementById('doc-pages').innerText")
                caso(nome + ': nenhum asterisco na folha', '*' not in txt)
                caso(nome + ': nada do texto se perdeu', all(k in txt for k in ('Prezado Senhor', '35, inciso III', 'V.Sa.', '08/01/2027', 'improrrogável', '%d de %s de %d' % (time.localtime().tm_mday, 'janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro'.split()[time.localtime().tm_mon - 1], time.localtime().tm_year))))
            B1 = importar(MD); foto(pg, '2-importada'); conferir('texto do chat (Markdown)', B1)
            negr = fr.evaluate("Array.from(document.querySelectorAll('#doc-pages strong')).map(e => e.textContent)")
            caso('negritos do texto mantidos (prazo, advertência, assunto, escritório)', all(any(k in n for n in negr) for k in ('impreterivelmente', 'O não pagamento', 'INADIMPLEMENTO', 'ESCRITÓRIO')), negr)
            for i in range(fr.locator('.doc-page').count()):
                if FOTOS: fr.locator('.doc-page').nth(i).screenshot(path=os.path.join(FOTOS, 'pag%d.png' % (i + 1)))
            dx = base64.b64decode(fr.evaluate("(async () => { const b = await gerarDocx(coletar()); const u = new Uint8Array(await new Response(b).arrayBuffer()); let s = ''; u.forEach(x => s += String.fromCharCode(x)); return btoa(s); })()"))
            xml = zipfile.ZipFile(io.BytesIO(dx)).read('word/document.xml').decode()
            if FOTOS: open(os.path.join(FOTOS, 'saida.docx'), 'wb').write(dx)
            caso('Word/Google Docs: citação em itálico, lista e escritório', re.search(r'<w:i/>.{0,200}Rescindir', xml) and xml.count('>•<') == 4 and re.search(r'<w:b/>.{0,200}ESCRITÓRIO', xml) and '**' not in xml)
            ed = fr.evaluate("htmlParaEditor(coletar())")
            caso('Editor de petições: citação em itálico e escritório em negrito', '<em>“Rescindir' in ed and '<strong>ESCRITÓRIO' in ed and '**' not in ed)
            fr.evaluate("document.getElementById('opt-num').click()"); pg.wait_for_timeout(500)
            caso('ligar Numerar parágrafos volta a numerar', any(x.get('n') for x in fr.evaluate(BL)))
            # colado do Word/Docs/chat com formatação (HTML): sem asteriscos e com lista de marcadores automática
            linhas = MD.replace('  \n', '\n').strip().split('\n'); h, li = [], False
            for l in linhas:
                if not l.strip(): continue
                x = re.sub(r'\*(.+?)\*', r'<em>\1</em>', re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', l))
                if x.startswith('- '):
                    if not li: h.append('<ul>'); li = True
                    h.append('<li>' + x[2:] + '</li>')
                else:
                    if li: h.append('</ul>'); li = False
                    h.append('<p>' + x + '</p>')
            conferir('texto colado do Word', importar(fr.evaluate("(h) => stripHtml(h)", ''.join(h))))
            # a notificação com tópicos numerados continua como antes
            B3 = importar("""NOTIFICAÇÃO EXTRAJUDICIAL

À SENHORA CICRANA DE TESTE

ASSUNTO: Entrega de documentos
NOTIFICANTE: FULANO DE TESTE

Prezada Senhora,

O NOTIFICANTE vem NOTIFICAR Vossa Senhoria.

1. DOS FATOS

Os documentos fictícios não foram entregues.

“Citação fictícia de contrato.”

2. DO PRAZO

Fica fixado o prazo de cinco dias.

Uberlândia/MG, 30 de dezembro de 2026.

ADVOGADO FICTÍCIO
OAB/MG 000.001
Procurador de Fulano
""")
            caso('notificação com tópicos: continua numerada, com seções e função', len([x for x in B3 if x['t'] == 'secao']) == 2 and [x['n'] for x in B3 if x.get('n')] == [1, 2] and not any(x.get('recuo') for x in B3) and [x for x in B3 if x['t'] == 'sig'][0]['lista'][0]['funcao'] == 'Procurador de Fulano', B3)
            caso('sem erros de script', not erros, erros[:4]); b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    print('%d/%d' % (sum(R), len(R))); sys.exit(0 if all(R) else 1)
if __name__ == '__main__': main()
