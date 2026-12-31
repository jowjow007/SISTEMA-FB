# -*- coding: utf-8 -*-
"""v430: Organizar (/novo/) > 7. Colocar a pasta inteira dentro do processo, somando os sinais dos arquivos dela.
Worker local (wrangler dev) com R2 e D1 simulados; pessoas, clientes, processos e textos fictícios.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "py funcional/arquivos_soltos.py"
"""
import io, os, shutil, sys, tempfile, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import arquivos as A   # noqa
from playwright.sync_api import sync_playwright  # noqa
import requests  # noqa

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:400] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)

NA, NB = '50012345620268130702', '50099887720258130702'
TA, TB = 'autos 5001234-56.2026.8.13.0702', 'autos 5009988-77.2025.8.13.0702'


def main():
    estado = tempfile.mkdtemp(prefix='r2-sol-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
    for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['arquivos'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/c1', {'nome': 'Maria Fictícia da Silva', 'seq': 12})
    F.gravar('agTeste_clientes/c2', {'nome': 'Empresa Exemplo Ltda', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': NA, 'titulo': 'Rescisão de contrato', 'contraria': 'Construtora Fictícia Alfa Ltda', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k2', {'tipo': 'processo', 'seq': 6, 'titulo': 'Revisional', 'contraria': 'Banco Fictício S/A', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k3', {'tipo': 'processo', 'seq': 7, 'numero': NB, 'titulo': 'IPTU', 'contraria': 'Município de Uberlândia', 'clientes': ['c1']})
    F.gravar('agTeste_casos/k4', {'tipo': 'processo', 'seq': 8, 'titulo': 'Cobrança', 'contraria': 'Construtora Fictícia Alfa', 'clientes': ['c2']})

    srv = F.subir_site()
    proc = A.subir_worker(estado)
    try:
        tok = {k: A.id_token(f'{k}@exemplo.test') for k in ('chefe', 'ana')}

        def arq(i, cli, texto, pasta='', caso='', veio=None):
            k = 'c/%s/%s/outros/20261201-1000%02d-abcde%d-%s' % (cli, caso or 'geral', i, i % 10, 'doc%d.pdf' % i)
            rr = A.w('POST', '/enviar?k=' + urllib.parse.quote(k), tok['chefe'], data=b'%PDF-1.4 ficticio ' + str(i).encode(), headers={'Content-Type': 'application/pdf'}); assert rr.ok, rr.text
            F.gravar('arquivos/f%d' % i, {'chave': k, 'nome': 'doc%d.pdf' % i, 'tamanho': 20, 'tipo': 'application/pdf', 'clienteId': cli, 'clienteNome': 'x', 'casoId': caso, 'casoTitulo': '',
                     'categoria': 'outros', 'obs': '', 'enviadoPor': U['chefe'], 'enviadoPorNome': 'Chefe Fictício', 'enviadoEm': {'__ts__': '2026-12-01T13:00:00Z'},
                     'excluido': False, 'origem': 'portal', 'pasta': pasta})
            if veio is not None: F.gravar('arquivos/f%d' % i, dict(F.ler('arquivos/f%d' % i), origem='drive', obs='Do Drive: CLIENTE/%s/doc%d.pdf' % (veio, i), enviadoEm={'__ts__': '2026-12-01T13:00:00Z'}))
            if texto is not None:
                rr = A.w('POST', '/textos/gravar', tok['chefe'], json={'id': 'f%d' % i, 'k': k, 'nome': 'doc%d.pdf' % i, 'texto': texto}); assert rr.ok, rr.text

        # Imóvel Centro: 1 já no processo (veio dessa pasta) + 1 cita o nº na subpasta; os outros 2 sem sinal vão junto
        arq(1, 'c1', 'Contestacao.', 'Imóvel Centro', caso='k1', veio='Imóvel Centro')
        arq(2, 'c1', None, 'Imóvel Centro')
        arq(3, 'c1', TA, 'Imóvel Centro/Laudos')
        arq(4, 'c1', 'Foto.', 'Imóvel Centro/Fotos')
        # Processos (geral): desce; cada subpasta no seu processo, e a sem sinal fica
        arq(5, 'c1', TB, 'Processos/Prefeitura')
        arq(6, 'c1', TB, 'Processos/Prefeitura')
        arq(7, 'c1', TA, 'Processos/Obra')
        arq(8, 'c1', 'Contrato com a CONSTRUTORA FICTICIA ALFA LTDA assinado.', 'Processos/Obra')
        arq(9, 'c1', 'Nada.', 'Processos/Sem sinal')
        # Reuniões: a pasta tem 8 sinais do k1, mas a subpasta Fiscal tem 2 do k3: desce em vez de levar tudo
        for q in range(8): arq(20 + q, 'c1', TA, 'Reuniões/Obra nova')
        arq(28, 'c1', TB, 'Reuniões/Fiscal'); arq(29, 'c1', TB, 'Reuniões/Fiscal')
        # dividida, sem subpastas
        arq(10, 'c1', TA, 'Mistura'); arq(11, 'c1', TB, 'Mistura'); arq(12, 'c1', 'Nada.', 'Mistura')
        # geral: conferir
        arq(13, 'c1', TA, 'Documentos'); arq(14, 'c1', TA, 'Documentos')
        # só banco: conferir; órgão público no texto: sem sinal; solto sem pasta: não entra
        arq(15, 'c1', 'Extrato do Banco Ficticio.', 'Extras'); arq(16, 'c1', 'Extrato do Banco Ficticio.', 'Extras')
        arq(17, 'c1', 'Residente no municipio de Uberlandia.', 'Casa')
        arq(18, 'c1', TA, '')
        # já dentro de um processo, numa pasta de mesmo nome que não é a mesma: não conta
        arq(19, 'c1', 'Nada.', 'Laje'); arq(30, 'c1', 'Nada.', 'Laje', caso='k1', veio='Acao/Laje'); arq(31, 'c1', 'Nada.', 'Laje', caso='k1')
        # outro cliente
        arq(32, 'c2', 'Notificacao a Construtora Ficticia Alfa.', 'Obra Sul'); arq(33, 'c2', 'Construtora Ficticia Alfa.', 'Obra Sul')
        # subpasta que virou pasta própria de processo (passo 2) não puxa a vizinha
        arq(34, 'c1', 'Nada.', '', caso='k1', veio='Chacara/Acao'); arq(35, 'c1', 'Nada.', '', caso='k1', veio='Chacara/Acao'); arq(36, 'c1', 'Nada.', 'Chacara/Outra')

        # v433: nº de outro processo no nome da pasta; só a parte contrária em 2 de 8; pasta de declarações
        CF = 'Construtora Ficticia Alfa.'
        arq(37, 'c1', CF, 'Execucao - 0281927.05.2015.8.09.0017/Recolhimentos'); arq(38, 'c1', CF, 'Execucao - 0281927.05.2015.8.09.0017/Recolhimentos')
        for q in range(8): arq(40 + q, 'c1', CF if q < 2 else 'Nada.', 'Tratativas')
        arq(48, 'c1', TA, "DRP'S"); arq(49, 'c1', TA, "DRP'S")

        # v434: advogado do escritório no campo "contrária", o próprio cliente, a administradora; nº sem o "8."; poucos sinais numa pasta grande
        for q in range(4):
            F.gravar('agTeste_clientes/z%d' % q, {'nome': 'Pessoa Inventada %d' % q, 'seq': 50 + q})
            F.gravar('agTeste_casos/kz%d' % q, {'tipo': 'processo', 'seq': 50 + q, 'titulo': 'Teste', 'contraria': 'Doutor Advogado Inventado, Parte Imaginaria %s' % 'ABCD'[q], 'clientes': ['z%d' % q]})
        F.gravar('agTeste_clientes/c3', {'nome': 'Carlos Imaginário Souza', 'seq': 14})
        F.gravar('agTeste_casos/k5', {'tipo': 'processo', 'seq': 9, 'titulo': 'Um', 'contraria': 'Doutor Advogado Inventado, Padaria Inexistente Ltda', 'clientes': ['c3']})
        F.gravar('agTeste_casos/k6', {'tipo': 'processo', 'seq': 10, 'titulo': 'Dois', 'contraria': 'CARLOS IMAGINARIO SOUZA', 'clientes': ['c3']})
        F.gravar('agTeste_casos/k7', {'tipo': 'processo', 'seq': 11, 'titulo': 'Tres', 'contraria': 'BR CONDOS', 'clientes': ['c3']})
        for q, (tx, pa) in enumerate([('Doutor Advogado Inventado.', 'Contrato novo'), ('Carlos Imaginario Souza.', 'Cartorio'), ('Administradora BR Condos.', 'Cobrancas'), ('Padaria Inexistente.', 'Pao')]):
            arq(50 + q * 2, 'c3', tx, pa); arq(51 + q * 2, 'c3', tx, pa)
        arq(58, 'c1', TA, 'Alimentos - 5012213-87.2018.13.0702'); arq(59, 'c1', TA, 'Alimentos - 5012213-87.2018.13.0702')
        for q in range(16): arq(60 + q, 'c1', TA if q < 2 else 'Nada.', 'Galpao')

        print('\n[Worker]')
        r = A.w('POST', '/textos/termos', tok['ana'], json={'itens': [{'k': 'x', 'frase': 'construtora ficticia alfa', 'clis': ['c1']}]})
        ok(r.status_code == 403, 'membro não usa a procura por frase (só o administrador)', r.text)
        r = A.w('POST', '/textos/termos', tok['chefe'], json={'itens': [{'k': 'a', 'frase': 'Construtora Fictícia Alfa', 'clis': ['c1']}, {'k': 'b', 'frase': 'construtora ficticia alfa', 'clis': ['c2']},
                                                                    {'k': 'c', 'frase': 'abc', 'clis': ['c1']}, {'k': 'd', 'frase': 'banco ficticio', 'clis': ['../x']}]})
        it = {x['k']: sorted(x['ids']) for x in r.json().get('itens', [])}
        ok(it.get('a') == ['f37', 'f38', 'f40', 'f41', 'f8'] and it.get('b') == ['f32', 'f33'], 'acha a frase sem acento e só nos arquivos do cliente pedido', it)
        ok(it.get('c') == [] and it.get('d') == [], 'frase curta demais ou cliente inválido: nada', it)

        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            print('\n[Admin: Organizar > 7]')
            ctx = F.novo_contexto(b)
            F.entrar(ctx, 'chefe@exemplo.test').close()
            po = ctx.new_page(); po.on('dialog', F.aceitar); po.set_viewport_size({'width': 1366, 'height': 900})
            po.goto(F.BASE + '/novo/tools/arquivos/organizar.html')
            F.esperar(po, "getComputedStyle(document.getElementById('app')).display !== 'none'", 15000)
            if not po.is_visible('#b-ler'):
                print('PORTAO:', po.url, po.inner_text('body')[:300], F.console[-8:]); raise SystemExit('a página não abriu')
            po.click('#b-ler')
            ok(F.esperar(po, "document.getElementById('passo7').style.display === ''", 20000), 'aparece o passo 7 depois de ler')
            po.click('#b-sol')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('Pronto')", 30000), 'procura e termina', po.inner_text('#log-sol'))
            lg = po.inner_text('#log-sol')
            ok('Atenção' not in lg, 'usou o número e a parte contrária', lg)
            L = {l[0]: l[1:] for l in po.evaluate("[...document.querySelectorAll('#sol-linhas tr')].map(t => [t.children[1].innerText + '|' + t.querySelector('.pasta b').innerText, t.children[3].innerText, t.querySelector('.m').checked, t.querySelector('.c').value, t.children[5].innerText, t.querySelector('.pasta').innerText])")}
            M = 'Maria Fictícia da Silva|'
            def eh(pasta, qt, marc, caso, txt, cli=M):
                l = L.get(cli + pasta); return bool(l) and l[0] == str(qt) and l[1] == marc and l[2] == caso and txt in l[3]
            ok(eh('Imóvel Centro', 3, True, 'k1', 'Prc-5: 2 sinais') and '2 subpastas' in L[M + 'Imóvel Centro'][4], 'pasta inteira numa linha só, com as subpastas, soma os sinais', L)
            ok(M + 'Processos' not in L and eh('Processos/Prefeitura', 2, True, 'k3', 'número') and eh('Processos/Obra', 2, True, 'k1', 'parte contrária'), 'pasta geral: cada subpasta vai para o seu processo', L)
            ok(M + 'Processos/Sem sinal' not in L and M + 'Casa' not in L, 'pasta sem sinal (ou só com órgão público) fica de fora', L)
            ok(M + 'Reuniões' not in L and eh('Reuniões/Obra nova', 8, True, 'k1', '8 sinais') and eh('Reuniões/Fiscal', 2, True, 'k3', '2 sinais'), '80% num processo não arrasta a subpasta de outro', L)
            ok(eh('Mistura', 3, False, '', 'escolha'), 'dividida: para escolher', L)
            ok(eh('Documentos', 2, False, 'k1', 'pasta geral') and eh('Extras', 2, False, 'k2', 'só banco'), 'geral e só banco: para conferir', L)
            ok(M + 'Laje' not in L and M + 'Chacara' not in L and M + 'Chacara/Outra' not in L, 'pasta de dentro do processo e vizinha já levada não contam', L)
            ok(eh('Obra Sul', 2, True, 'k4', '2 sinais', 'Empresa Exemplo Ltda|') and len(L) == 15, 'outro cliente vai para o processo dele; 15 linhas', L)
            ok(eh('Execucao - 0281927.05.2015.8.09.0017', 2, False, '', '0281927-05.2015.8.09.0017'), 'nº de outro processo no nome da pasta: não sugere nem marca', L)
            ok(eh('Tratativas', 8, False, 'k1', 'mesmas partes') and eh("DRP'S", 2, False, 'k1', 'pasta geral'), 'só a parte contrária em poucos arquivos, e pasta de declarações: conferir', L)
            C = 'Carlos Imaginário Souza|'
            ok(eh('Pao', 2, True, 'k5', 'parte contrária', C) and not any(k.startswith(C) and k != C + 'Pao' for k in L), 'advogado do escritório, o próprio cliente e a administradora não são sinal; vale a parte de verdade', L)
            ok(eh('Alimentos - 5012213-87.2018.13.0702', 2, False, '', '5012213-87.2018.8.13.0702'), 'nº sem o "8." no nome da pasta também é conferido', L)
            ok(eh('Galpao', 16, False, 'k1', 'poucos sinais'), '2 sinais em 16 arquivos: conferir', L)
            with po.expect_download() as dl: po.click('#b-sol-lista')
            csv = open(dl.value.path(), encoding='utf-8-sig', newline='').read().split('\r\n')
            ok(len(csv) == 16 and csv[0].startswith('Linha;Marcada;Situação;Cliente;Pasta') and any(';sim;forte;Maria Fictícia da Silva;Imóvel Centro;3;2;' in x for x in csv), 'baixa a lista completa', csv[:3])
            if A.FOTOS: po.screenshot(path=os.path.join(A.FOTOS, 'arq-10-pastas.png'), full_page=True)
            po.select_option('#f-sol-tipo', 'escolha')
            ok(po.evaluate("document.querySelectorAll('#sol-linhas tr').length") == 1, 'filtro "Divididas"')
            po.select_option('#sol-linhas .c', 'k3')
            ok(po.is_checked('#sol-linhas .m') and '8 pastas marcadas' in po.inner_text('#conta-sol'), 'escolher o processo marca a pasta', po.inner_text('#conta-sol'))
            po.select_option('#f-sol-tipo', '')
            antes = {i: F.ler('arquivos/f%d' % i) for i in range(1, 37)}
            po.click('#b-sol-aplicar')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('24 arquivos entraram')", 20000), 'coloca as 8 pastas (24 arquivos)', po.inner_text('#log-sol'))
            f = {i: F.ler('arquivos/f%d' % i) for i in range(1, 37)}
            ok(all(f[i]['casoId'] == 'k1' for i in (2, 3, 4, 7, 8, *range(20, 28))) and all(f[i]['casoId'] == 'k3' for i in (5, 6, 10, 11, 12, 28, 29)) and f[32]['casoId'] == f[33]['casoId'] == 'k4', 'todos os arquivos da pasta entram, com e sem sinal')
            ok(all(f[i]['pasta'] == antes[i]['pasta'] for i in f) and 'Prc-8' in f[32]['casoTitulo'], 'mantém o nome da pasta e as subpastas')
            ok(all(f[i] == antes[i] for i in (1, 9, 13, 14, 15, 16, 17, 18, 19, 30, 31, 34, 35, 36)), 'o resto não muda (nem o que já estava em processo, nem arquivo sem pasta)')

            print('\n[Desfazer]')
            po.click('#b-desfazer')
            def volta():
                for _ in range(25):
                    if all(F.ler('arquivos/f%d' % i).get('casoId') == '' for i in (2, 5, 12, 27, 33)): return True
                    po.wait_for_timeout(1000)
                return False
            ok(volta(), 'desfazer tira as pastas do processo')
            ok(F.ler('arquivos/f1').get('casoId') == 'k1', 'e não mexe no que já estava')
            po.wait_for_timeout(1500); F.esperar(po, "!document.getElementById('b-ler').disabled", 15000)
            po.click('#b-ler'); po.wait_for_timeout(300); F.esperar(po, "!document.getElementById('b-ler').disabled", 20000)
            po.click('#b-sol'); F.esperar(po, "document.getElementById('log-sol').innerText.includes('Pronto.')", 30000)
            q = po.evaluate("[...document.querySelectorAll('#sol-linhas tr')].map(t => t.children[1].innerText[0] + t.querySelector('.c').options.length)")
            ok(sorted(q) == ['C4', 'E2'] + ['M4'] * 13, 'reler e procurar de novo: mesmas 15 linhas, processos sem repetir', q)
            # v437: lista conferida
            RK1 = po.evaluate("[...document.querySelectorAll('#sol-linhas tr')].find(t => t.querySelector('.c').value === 'k1').querySelector('.ext').innerText")
            RK4 = po.evaluate("[...document.querySelectorAll('#sol-linhas tr')].find(t => t.querySelector('.c').value === 'k4').querySelector('.ext').innerText")
            LM = 'Maria Fictícia da Silva'
            lista = '\ufeffCliente;Pasta;Arquivos;Processo\r\n' + '\r\n'.join([
                LM + ';Imóvel Centro (só os arquivos fora das subpastas);1;' + RK1,
                '"' + LM + '";"Processos/Obra";2;"' + RK1 + '"',
                LM + ';Tratativas;7;' + RK1,          # quantidade diferente
                LM + ';Galpao;16;Prc-999 · nada',      # processo que não existe
                'Ninguém;Galpao;16;' + RK1,
                'Empresa Exemplo Ltda;Obra Sul;2;' + RK4])
            arqv = lambda t: {'name': 'lista.csv', 'mimeType': 'text/csv', 'buffer': t.encode('utf-8')}
            po.set_input_files('#sol-conf-arq', arqv('a;b\r\n1;2'))
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('não é uma lista conferida')", 5000), 'recusa outro arquivo')
            po.set_input_files('#sol-conf-arq', arqv(lista))
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('3 pastas prontas (5 arquivos), 3 puladas')", 5000), 'lista conferida: 3 prontas, 3 puladas', po.inner_text('#log-sol'))
            ok('3 pastas marcadas (5 arquivos)' in po.inner_text('#conta-sol') and po.evaluate("document.querySelectorAll('#sol-linhas tr').length") == 3, 'só as pastas da lista aparecem, todas marcadas', po.inner_text('#conta-sol'))
            po.click('#b-sol-aplicar')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('5 arquivos entraram')", 20000), 'aplica a lista', po.inner_text('#log-sol'))
            ok([F.ler('arquivos/f%d' % i)['casoId'] for i in (2, 3, 4, 7, 8, 32, 33, 40, 60)] == ['k1', '', '', 'k1', 'k1', 'k4', 'k4', '', ''], 'só entrou o que está na lista; subpastas de fora ficam')
            po.set_input_files('#sol-conf-arq', arqv(lista))
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('0 pastas prontas (0 arquivos), 3 já estavam no processo, 3 puladas')", 5000), 'abrir de novo não repete', po.inner_text('#log-sol'))
            # v443: processo só pelo nº e "Sai de" para corrigir
            cn = '%s-%s.%s.%s.%s.%s' % (NB[:7], NB[7:9], NB[9:13], NB[13], NB[14:16], NB[16:])
            lista = '\ufeffCliente;Pasta;Arquivos;Processo;Sai de\r\n' + '\r\n'.join([
                LM + ';Processos/Obra;2;' + cn + ';Prc-5',
                LM + ';Imóvel Centro;2;' + cn + ';',
                LM + ';Processos/Obra;2;' + cn + ';Prc-999',     # não está nesse processo
                LM + ';Galpao;16;0000001-11.2020.8.13.0702;'])   # nº que o cliente não tem
            po.set_input_files('#sol-conf-arq', arqv(lista))
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('2 pastas prontas (4 arquivos), 2 puladas')", 5000), 'acha pelo número e pelo Sai de', po.inner_text('#log-sol'))
            po.click('#b-sol-aplicar')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('4 arquivos entraram')", 20000), 'aplica a correção', po.inner_text('#log-sol'))
            f7 = F.ler('arquivos/f7')
            ok([F.ler('arquivos/f%d' % i)['casoId'] for i in (1, 2, 3, 4, 7, 8, 40)] == ['k1', 'k1', 'k3', 'k3', 'k3', 'k3', ''] and f7['pasta'] == 'Processos/Obra', 'corrige só a pasta pedida, com o mesmo nome', f7)
            # v452: processo de outro cliente do grupo, e quantidade em branco (subpasta primeiro, a pasta de cima leva o resto)
            LE = 'Empresa Exemplo Ltda'
            cab = '\ufeffCliente;Pasta;Arquivos;Processo;Sai de;Cliente do processo\r\n'
            lista = cab + '\r\n'.join([
                LM + ';Reuniões/Fiscal;;' + cn + ';;',
                LM + ';Reuniões;;' + RK4 + ';;' + LE,
                LM + ';Tratativas;8;' + RK4 + ';;',               # o processo não é dela
                LM + ';Galpao;;' + RK4 + ';;Cliente Que Não Existe',
                LM + ';Pasta Inexistente;;' + RK4 + ';;' + LE])
            po.set_input_files('#sol-conf-arq', arqv(lista))
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('2 pastas prontas (10 arquivos), 3 puladas')", 5000), 'outro cliente e sem quantidade: 2 prontas, 3 puladas', po.inner_text('#log-sol'))
            tb = po.inner_text('#sol-linhas')
            ok('vai para o cliente ' + LE in tb and 'cliente do processo não encontrado' in po.inner_text('#log-sol'), 'mostra para qual cliente a pasta vai', tb)
            antes = F.ler('arquivos/f20')
            po.click('#b-sol-aplicar')
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('10 arquivos entraram')", 20000), 'aplica levando para o outro cliente', po.inner_text('#log-sol'))
            f20, f28 = F.ler('arquivos/f20'), F.ler('arquivos/f28')
            ok(all(F.ler('arquivos/f%d' % i)['clienteId'] == 'c2' and F.ler('arquivos/f%d' % i)['casoId'] == 'k4' for i in range(20, 28)) and f20['clienteNome'] == LE and f20['pasta'] == antes['pasta'] and f20['chave'] == antes['chave'], 'muda cliente e processo; pasta e arquivo guardado iguais', f20)
            ok(f28['clienteId'] == 'c1' and f28['casoId'] == 'k3' and F.ler('arquivos/f40')['casoId'] == '' and F.ler('arquivos/f60')['clienteId'] == 'c1', 'o resto não muda de cliente', f28)
            F.esperar(po, "!document.getElementById('b-sol-aplicar').disabled", 15000)
            ix = F.ler('arquivosIndice/clientes')['c']
            ok(int(ix['c2'][0]) == 10, 'contagem por cliente atualizada', ix)
            po.set_input_files('#sol-conf-arq', arqv(lista))
            ok(F.esperar(po, "document.getElementById('log-sol').innerText.includes('0 pastas prontas (0 arquivos), 2 já estavam no processo, 3 puladas')", 5000), 'abrir de novo não repete', po.inner_text('#log-sol'))
            po.click('#b-desfazer')
            for _ in range(25):
                f20 = F.ler('arquivos/f20')
                if f20['clienteId'] == 'c1': break
                po.wait_for_timeout(1000)
            ok(f20['clienteId'] == 'c1' and f20['clienteNome'] == antes['clienteNome'] and f20['casoId'] == '', 'desfazer devolve ao cliente de antes', f20)
            ctx.close(); b.close()
    finally:
        A.parar(proc)
        srv.shutdown()
        shutil.rmtree(estado, ignore_errors=True)

    erros = [c for c in F.console if '| ERRO |' in c]
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
