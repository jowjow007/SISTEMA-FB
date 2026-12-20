# -*- coding: utf-8 -*-
"""Sessões de Julgamento › "Ementas em lote" (20/12/2026), no emulador, com dados fictícios.

    cd tests
    firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/ementas_lote.py"
"""
import io, os, sys, tempfile
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import julgamentos as J  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)

ALFA, BETA = 'condominio-ficticio-alfa', 'condominio-ficticio-beta'

def main():
    site = F.subir_site()
    U = J.semear()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    F.regras_storage(io.open(os.path.join(F.RAIZ, 'storage.rules'), encoding='utf-8').read())
    for slug, nome in ((ALFA, 'Condomínio Fictício Alfa'), (BETA, 'Condomínio Fictício Beta')):
        F.gravar(f'sessoesJulgamento/s-{slug}', {'condominioSlug': slug, 'condominioNome': nome, 'titulo': 'Sessão', 'realizada': True})
    def rec(slug, nome, oc, **x):
        d = {'sessaoId': f's-{slug}', 'condominioSlug': slug, 'condominioNome': nome, 'ocorrencia': oc, 'unidade': 'T1 101', 'realizada': True, 'titulo': 'Multa'}
        d.update(x); F.gravar(f'recursosJulgamento/{slug}-{oc}', d)
    rec(ALFA, 'Condomínio Fictício Alfa', '300001')
    rec(ALFA, 'Condomínio Fictício Alfa', '300002', ementaPdf={'nome': 'antiga.pdf', 'caminho': f'julgamentos/{ALFA}/{ALFA}-300002/ementa-1.pdf'})
    rec(ALFA, 'Condomínio Fictício Alfa', '300003')
    rec(BETA, 'Condomínio Fictício Beta', '300003')
    rec(BETA, 'Condomínio Fictício Beta', '300004', realizada=False)

    pasta = tempfile.mkdtemp(prefix='ementas-')
    nomes = ['(COND. FICTICIO ALFA X T1, APTO 101) #300001 - EMENTA DO JULGAMENTO - 03.07.2026.pdf',
             '(COND. FICTICIO ALFA X T1, APTO 102) EMENTA #300002 - 05.06.2026.pdf',
             '(COND. FICTÍCIO BETA X T2, APTO 5) #300003 - EMENTA.pdf',
             '(COND. FICTICIO BETA X T3) #300004 – TRAFEGO - 24.11.2026.pdf',
             '(COND. QUALQUER) #999999 - EMENTA.pdf',
             'sem numero.pdf']
    caminhos = []
    for n in nomes:
        c = os.path.join(pasta, n); open(c, 'wb').write(F.PDF_FALSO); caminhos.append(c)

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
        ctx = F.novo_contexto(b)
        pg = F.entrar(ctx, 'membro@exemplo.test'); pg.close()
        t = ctx.new_page(); erros = []; t.on('pageerror', lambda e: erros.append(str(e)))
        t.goto(F.BASE + '/tools/sessoes-julgamento/index.html')
        ok(F.esperar(t, "window.__julgamentos && window.__julgamentos.estado().equipe && window.__julgamentos.estado().recursos === 5", 25000), 'membro do escritório abre com as 5 ocorrências',
           t.evaluate("window.__julgamentos ? JSON.stringify(window.__julgamentos.estado()) : 'sem'"))
        ok(F.esperar(t, "!!document.getElementById('ementas-lote')", 10000), 'botão "Ementas em lote" aparece para a equipe')
        t.set_input_files('#ementas-lote', caminhos)
        F.esperar(t, "document.querySelectorAll('[data-lote]').length === 6", 8000)
        info = t.evaluate("""[...document.querySelectorAll('[data-lote]')].map(c => ({ m: c.checked, d: c.disabled, s: document.querySelector('[data-sit="' + c.dataset.lote + '"]').innerText }))""")
        ok(info[0]['m'] and 'Alfa' in info[0]['s'] and '#300001' in info[0]['s'], '#300001 casa com o Alfa e vem marcada', info[0])
        ok(not info[1]['m'] and not info[1]['d'] and 'já tem PDF' in info[1]['s'], '#300002 já tem PDF: desmarcada (pode marcar para trocar)', info[1])
        ok(info[2]['m'] and 'Beta' in info[2]['s'], '#300003 existe nos dois: o nome no arquivo (BETA, com acento) escolhe o Beta', info[2])
        ok(info[3]['m'] and 'ainda não marcada como julgada' in info[3]['s'], '#300004 não julgada: marcada, com aviso', info[3])
        ok(info[4]['d'] and 'não está no portal' in info[4]['s'], '#999999 não está no portal: não dá para marcar', info[4])
        ok(info[5]['d'] and 'Sem nº' in info[5]['s'], 'arquivo sem número: não dá para marcar', info[5])
        ok(t.inner_text('#lote-ok') == 'Enviar 3 marcadas', 'botão conta as marcadas', t.inner_text('#lote-ok'))
        t.click('#lote-ok')
        ok(F.esperar(t, "document.getElementById('lote-st').innerText.indexOf('3 ementas enviadas') >= 0", 30000), 'envia as 3', t.inner_text('#lote-st'))
        r1 = F.ler(f'recursosJulgamento/{ALFA}-300001') or {}; r3a = F.ler(f'recursosJulgamento/{ALFA}-300003') or {}; r3b = F.ler(f'recursosJulgamento/{BETA}-300003') or {}
        r2 = F.ler(f'recursosJulgamento/{ALFA}-300002') or {}
        e1 = r1.get('ementaPdf') or {}
        ok(e1.get('nome') == nomes[0] and e1.get('caminho', '').startswith(f'julgamentos/{ALFA}/{ALFA}-300001/ementa-') and e1.get('enviadoPor') == U['membro'], 'ementaPdf gravada no #300001 (nome, caminho, quem)', e1)
        ok('ementaPdf' in r3b and 'ementaPdf' not in r3a, '#300003 foi para o Beta, não para o Alfa')
        ok((r2.get('ementaPdf') or {}).get('nome') == 'antiga.pdf', '#300002 desmarcada continua com a antiga')
        objs = F.objetos_storage(f'julgamentos/{ALFA}/{ALFA}-300001/')
        ok(len(objs) == 1, 'PDF no Storage do #300001', objs)
        t.click('#lote-fechar')
        ok(F.esperar(t, "document.body.innerText.indexOf('Ementas em lote') >= 0", 5000) and not erros, 'fecha e sem erro de script', erros)
        b.close()
    site.shutdown()
    print('\n' + ('TUDO OK' if not falhas else f'{len(falhas)} FALHA(S): ' + '; '.join(falhas)))
    sys.exit(1 if falhas else 0)

if __name__ == '__main__':
    main()
