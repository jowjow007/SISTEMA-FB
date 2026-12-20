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
    # ementas de ocorrências que NÃO estão no portal, com o cabeçalho no mesmo formato das reais (dados fictícios)
    novos = [('(COND. FICTICIO BETA X T 9, APTO 99) #400001 - EMENTA DO JULGAMENTO - 05.06.2026.pdf',
              'Referência: Recurso de Multa - Ocorrência nº 400001<br>Condomínio: Fictício Beta<br>Unidade Recorrente : Fulano Fictício de Tal - Bloco 9, Apto 99<br>'
              'Data da Sessão de Julgamento Colegiado: 05 de Maio de 2026 - 15h00min.<br>EMENTA: TEXTO FICTÍCIO'),
             ('(COND. FICTICIO ALFA X T1, APTO 307) #400002 – ASSUNTO - 24.11.2026.pdf',
              'Referência: Recurso de Multa – Ocorrência nº 400002<br>Condomínio: Condomínio Fictício Alfa<br>Unidade Recorrente: Beltrana Fictícia – BLOCO 1, N° 307<br>'
              'Data da Sessão de Julgamento Colegiado: 19/11/2026, às 13h00<br>EMENTA - TEXTO FICTÍCIO'),
             ('(COND. INEXISTENTE X T1) #400003 - EMENTA.pdf', 'Unidade Recorrente : Ninguém - T1<br>Data da Sessão de Julgamento Colegiado: 01/01/2026')]

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
        gp = b.new_page()
        for n, html in novos:
            gp.set_content('<html><body style="font:14px Arial">' + html + '</body></html>')
            c = os.path.join(pasta, n); gp.pdf(path=c); caminhos.append(c)
        gp.close()
        ctx = F.novo_contexto(b)
        pg = F.entrar(ctx, 'membro@exemplo.test'); pg.close()
        t = ctx.new_page(); erros = []; t.on('pageerror', lambda e: erros.append(str(e)))
        t.goto(F.BASE + '/tools/sessoes-julgamento/index.html')
        ok(F.esperar(t, "window.__julgamentos && window.__julgamentos.estado().equipe && window.__julgamentos.estado().recursos === 5", 25000), 'membro do escritório abre com as 5 ocorrências',
           t.evaluate("window.__julgamentos ? JSON.stringify(window.__julgamentos.estado()) : 'sem'"))
        ok(F.esperar(t, "!!document.getElementById('ementas-lote')", 10000), 'botão "Ementas em lote" aparece para a equipe')
        t.set_input_files('#ementas-lote', caminhos)
        F.esperar(t, "document.querySelectorAll('[data-lote]').length === 9", 8000)
        F.esperar(t, "document.body.innerText.indexOf('lendo o PDF') < 0", 20000)
        info = t.evaluate("""[...document.querySelectorAll('[data-lote]')].map(c => ({ m: c.checked, d: c.disabled, s: document.querySelector('[data-sit="' + c.dataset.lote + '"]').innerText }))""")
        ok(info[0]['m'] and 'Alfa' in info[0]['s'] and '#300001' in info[0]['s'], '#300001 casa com o Alfa e vem marcada', info[0])
        ok(not info[1]['m'] and not info[1]['d'] and 'já tem PDF' in info[1]['s'], '#300002 já tem PDF: desmarcada (pode marcar para trocar)', info[1])
        ok(info[2]['m'] and 'Beta' in info[2]['s'], '#300003 existe nos dois: o nome no arquivo (BETA, com acento) escolhe o Beta', info[2])
        ok(info[3]['m'] and 'ainda não marcada como julgada' in info[3]['s'], '#300004 não julgada: marcada, com aviso', info[3])
        ok(info[4]['d'] and 'não está no portal' in info[4]['s'], '#999999 não está no portal (condomínio desconhecido): não dá para marcar', info[4])
        ok(info[6]['m'] and 'será cadastrada no Condomínio Fictício Beta' in info[6]['s'] and 'Bloco 9, Apto 99' in info[6]['s'] and 'Fulano Fictício de Tal' in info[6]['s'] and '05/05/2026 15:00' in info[6]['s'],
           '#400001 nova: Beta pelo nome do arquivo; unidade, morador e data por extenso lidos do PDF', info[6])
        ok(info[7]['m'] and 'Fictício Alfa' in info[7]['s'] and 'BLOCO 1, N° 307' in info[7]['s'] and 'Beltrana Fictícia' in info[7]['s'] and '19/11/2026 13:00' in info[7]['s'],
           '#400002 nova: Alfa; travessão e data numérica lidos do PDF', info[7])
        ok(info[8]['d'] and 'não reconhecido' in info[8]['s'], '#400003 com condomínio desconhecido: não cadastra', info[8])
        ok(info[5]['d'] and 'Sem nº' in info[5]['s'], 'arquivo sem número: não dá para marcar', info[5])
        ok(t.inner_text('#lote-ok') == 'Enviar 5 marcadas', 'botão conta as marcadas', t.inner_text('#lote-ok'))
        t.click('#lote-ok')
        ok(F.esperar(t, "document.getElementById('lote-st').innerText.indexOf('5 ementas enviadas') >= 0", 40000), 'envia as 5 (2 cadastradas antes)', t.inner_text('#lote-st'))
        n1 = F.ler(f'recursosJulgamento/{BETA}-400001') or {}
        ok(n1.get('ocorrencia') == '400001' and n1.get('unidade') == 'Bloco 9, Apto 99' and n1.get('morador') == 'Fulano Fictício de Tal' and n1.get('dataJulgamento') == '2026-05-05T15:00'
           and n1.get('realizada') is True and n1.get('liberado') is False and n1.get('sessaoId') == f'{BETA}-ocorrencias' and (n1.get('ementaPdf') or {}).get('caminho', '').startswith(f'julgamentos/{BETA}/{BETA}-400001/'),
           '#400001 cadastrada no Beta (julgada, não liberada ao conselho) com a ementa', n1)
        ok((F.ler(f'sessoesJulgamento/{BETA}-ocorrencias') or {}).get('titulo') == 'Ocorrências', 'bloco "Ocorrências" do Beta criado como no "+ Nova ocorrência"')
        n2 = F.ler(f'recursosJulgamento/{ALFA}-400002') or {}
        ok(n2.get('dataJulgamento') == '2026-11-19T13:00' and n2.get('unidade') == 'BLOCO 1, N° 307' and 'ementaPdf' in n2, '#400002 cadastrada no Alfa com data numérica', n2)
        ok(F.ler(f'recursosJulgamento/{ALFA}-400003') is None and F.ler(f'recursosJulgamento/{BETA}-400003') is None, '#400003 não foi cadastrada')
        r1 = F.ler(f'recursosJulgamento/{ALFA}-300001') or {}; r3a = F.ler(f'recursosJulgamento/{ALFA}-300003') or {}; r3b = F.ler(f'recursosJulgamento/{BETA}-300003') or {}
        r2 = F.ler(f'recursosJulgamento/{ALFA}-300002') or {}
        e1 = r1.get('ementaPdf') or {}
        ok(e1.get('nome') == nomes[0] and e1.get('caminho', '').startswith(f'julgamentos/{ALFA}/{ALFA}-300001/ementa-') and e1.get('enviadoPor') == U['membro'], 'ementaPdf gravada no #300001 (nome, caminho, quem)', e1)
        ok('ementaPdf' in r3b and 'ementaPdf' not in r3a, '#300003 foi para o Beta, não para o Alfa')
        ok((r2.get('ementaPdf') or {}).get('nome') == 'antiga.pdf', '#300002 desmarcada continua com a antiga')
        objs = F.objetos_storage(f'julgamentos/{ALFA}/{ALFA}-300001/')
        ok(len(objs) == 1, 'PDF no Storage do #300001', objs)
        # importar de novo a mesma pasta: o que já foi enviado vem reconhecido (desmarcado)
        t.click('#lote-fechar')
        F.esperar(t, "!!document.getElementById('ementas-lote')", 8000)
        t.set_input_files('#ementas-lote', caminhos)
        F.esperar(t, "document.querySelectorAll('[data-lote]').length === 9", 8000); t.wait_for_timeout(800)
        info2 = t.evaluate("""[...document.querySelectorAll('[data-lote]')].map(c => ({ m: c.checked, s: document.querySelector('[data-sit="' + c.dataset.lote + '"]').innerText }))""")
        ok(not any(x['m'] for x in info2) and all('já tem PDF' in info2[i]['s'] for i in (0, 1, 2, 3, 6, 7)), 'segunda vez: todas as enviadas e as cadastradas aparecem como "já tem PDF" e desmarcadas', info2)
        t.click('#lote-fechar')
        ok(F.esperar(t, "document.body.innerText.indexOf('Ementas em lote') >= 0", 5000) and not erros, 'fecha e sem erro de script', erros)
        b.close()
    site.shutdown()
    print('\n' + ('TUDO OK' if not falhas else f'{len(falhas)} FALHA(S): ' + '; '.join(falhas)))
    sys.exit(1 if falhas else 0)

if __name__ == '__main__':
    main()
