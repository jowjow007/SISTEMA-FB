# -*- coding: utf-8 -*-
"""Migração do Drive -> Arquivos dos clientes (scripts/plano-migracao-drive.py + tools/arquivos/migrar.html), no emulador,
com o R2 simulado pelo wrangler dev. Drive, backup do Astrea, mapa, pessoas, clientes e processos são fictícios.

Cobre: o gerador de plano (categorias, nº CNJ em qualquer nível, lixo/Google de fora, só pastas confirmadas no mapa),
a página (só admin; cliente achado pelo código do Astrea, pelo CNPJ ou "não está no portal"; processo ligado pelo CNJ;
arquivo de 92 MB em partes; conteúdo igual no R2; ficha com origem "drive" e caminho do Drive), rodar de novo não duplica,
e o botão "Trazer do Drive" só para o admin; caminho longo / nome com "." (cópia curta + plano à parte, ficha com o
caminho original) e resposta perdida no envio ("Já existe" num envio com chave nova conta como enviado); gravação sem extensão com ponto no nome.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/migrar_drive.py"
"""
import csv, hashlib, io, json, os, shutil, subprocess, sys, tempfile, urllib.parse, zipfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import arquivos as A  # noqa  (reaproveita o Worker local e o desvio da aba para ele)
import requests  # noqa
from openpyxl import Workbook  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = A.falhas
ok = A.ok
_get = F.Site.do_GET


def do_GET(self):
    caminho = urllib.parse.urlparse(self.path).path
    if caminho == '/tools/arquivos/migrar.html':
        html = io.open(os.path.join(F.RAIZ, 'tools', 'arquivos', 'migrar.html'), encoding='utf-8').read()
        html = html.replace("'https://portal-fb-arquivos.jowjow07.workers.dev'", "'" + A.WORKER + "'")
        html = F.SDK_RE.sub(r'\1<script src="/__emuladores.js"></script>', html, count=1)
        return self._enviar(html.encode('utf-8'), 'text/html; charset=utf-8')
    return _get(self)


F.Site.do_GET = do_GET
CNJ = '5001234-56.2026.8.13.0702'
CNJ_D = '50012345620268130702'


def montar(tmp):
    raiz = os.path.join(tmp, 'drive', '1. FONSECA & BRAGA')
    def arq(caminho, dados):
        p = os.path.join(raiz, *caminho.split('/')); os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(dados); return p
    arq('MARIA FICTÍCIA/DOCUMENTOS PESSOAIS (RG, CPF)/RG frente.jpg', F.JPG_FALSO)
    arq('MARIA FICTÍCIA/DOCUMENTOS DE REPRESENTAÇÃO/Procuração.pdf', F.PDF_FALSO)
    arq('MARIA FICTÍCIA/FINANCEIRO/Recibo honorários.pdf', F.PDF_FALSO)
    arq(f'MARIA FICTÍCIA/PROCESSOS (JUDICIAIS E ADM.)/PROCS/(COBRANÇA) - {CNJ}/Petição inicial.pdf', F.PDF_FALSO)
    arq(f'MARIA FICTÍCIA/PROCESSOS (JUDICIAIS E ADM.)/PROCS/(COBRANÇA) - {CNJ}/DECISÕES/Sentença.pdf', F.PDF_FALSO)
    arq(f'MARIA FICTÍCIA/PROCESSOS (JUDICIAIS E ADM.)/PROCS/(COBRANÇA) - {CNJ}/print conversa.png', F.JPG_FALSO)
    arq('MARIA FICTÍCIA/anotações soltas.txt', 'conteúdo fictício'.encode('utf-8'))
    arq('MARIA FICTÍCIA/~$rascunho.docx', b'lixo')
    arq('MARIA FICTÍCIA/atalho.lnk', b'lixo')
    arq('MARIA FICTÍCIA/vazio.pdf', b'')
    arq('MARIA FICTÍCIA/Minuta no Google.gdoc', b'{"doc_id":"ficticio"}')
    grande = os.path.join(raiz, 'MARIA FICTÍCIA', 'PROCESSOS (JUDICIAIS E ADM.)', 'video audiência.mp4')
    with open(grande, 'wb') as g:
        bloco = os.urandom(1024 * 1024)
        for i in range(92): g.write(bloco[:-4] + i.to_bytes(4, 'big'))
    arq('EMPRESA EXEMPLO/contrato social.pdf', F.PDF_FALSO)
    arq('NINGUÉM AQUI/qualquer.pdf', F.PDF_FALSO)
    arq('PASTA NÃO CONFERIDA/x.pdf', F.PDF_FALSO)
    # backup do Astrea
    zp = os.path.join(tmp, 'backup.zip')
    with zipfile.ZipFile(zp, 'w') as z:
        s = io.StringIO(); c = csv.writer(s)
        c.writerow(['Código', 'Nome', 'CPF', 'Classificação'])
        c.writerows([['111', 'Maria Fictícia da Silva', '', 'Cliente'], ['222', 'Empresa Exemplo Ltda', '12.345.678/0001-99', 'Cliente'],
                     ['333', 'Ninguém Aqui', '', 'Cliente'], ['444', 'Pasta Não Conferida', '', 'Cliente']])
        z.writestr('Contatos.csv', '﻿' + s.getvalue())
        s = io.StringIO(); c = csv.writer(s)
        c.writerow(['Código', 'Titulo', 'Clientes', 'Número do processo'])
        c.writerow(['900', 'Maria Fictícia x Banco Fictício', '111', CNJ])
        c.writerows([['901', '(EMPRESA EXEMPLO X FORNECEDOR ALFA) - AÇÃO COBRANÇA INDEVIDA', '222', ''],
                     ['902', '(EMPRESA EXEMPLO X T 3 APTO 407) #1 - BARULHO', '222', ''], ['903', '(EMPRESA EXEMPLO X T 3 APTO 407) #2 - VAGA', '222', '']])
        z.writestr('Processos.csv', '﻿' + s.getvalue())
    # mapa conferido
    xp = os.path.join(tmp, 'mapa.xlsx')
    wb = Workbook(); wb.active.title = 'Resumo'; ws = wb.create_sheet('Pastas')
    ws.append(['Pasta no Drive', 'Situação', 'Cliente no Astrea/portal', 'Código Astrea', 'CORREÇÃO'])
    ws.append(['MARIA FICTÍCIA', 'Casou', 'Maria Fictícia da Silva', '111', ''])
    ws.append(['EMPRESA EXEMPLO', 'Parecido (confirmar)', 'Empresa Exemplo Ltda', '222', 'ok'])
    ws.append(['NINGUÉM AQUI', 'Casou', 'Ninguém Aqui', '333', ''])
    ws.append(['PASTA NÃO CONFERIDA', 'Parecido (confirmar)', 'Pasta Não Conferida', '444', ''])
    wb.save(xp)
    return raiz, zp, xp, grande


def gerar_plano(raiz, zp, xp, saida, *pastas):
    script = os.path.join(F.RAIZ, 'scripts', 'plano-migracao-drive.py')
    args = [sys.executable, '-I', script, raiz, zp, xp, saida] + (['--pastas'] + list(pastas) if pastas else ['--prontas'])
    return subprocess.run(args, capture_output=True, text=True, encoding='utf-8', env=dict(os.environ, PYTHONIOENCODING='utf-8'))


def main():
    estado = tempfile.mkdtemp(prefix='r2-mig-')
    tmp = tempfile.mkdtemp(prefix='drive-mig-')
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
    for k, (nome, role) in {'chefe': ('Chefe Fictício', 'admin'), 'ana': ('Ana Fictícia', 'membro')}.items():
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nome, 'role': role, 'tabs': ['arquivos'], 'acesso': 'ativo', 'pixChave': 'x'})
        F.gravar(f'perfis/{U[k]}', {'displayName': nome})
    F.gravar('agTeste_clientes/astc_111', {'nome': 'Maria Fictícia da Silva', 'seq': 12, 'astrea': True})
    F.gravar('agTeste_clientes/c_manual', {'nome': 'Empresa Exemplo Ltda', 'doc': '12345678000199', 'seq': 13})
    F.gravar('agTeste_casos/k1', {'tipo': 'processo', 'seq': 5, 'numero': CNJ_D, 'titulo': 'Cobrança', 'contraria': 'Banco Fictício', 'clientes': ['astc_111']})

    raiz, zp, xp, grande = montar(tmp)
    sha_grande = hashlib.sha256(open(grande, 'rb').read()).hexdigest()
    print('\n[gerador do plano]')
    r = gerar_plano(raiz, zp, xp, os.path.join(tmp, 'x.json'), 'PASTA NÃO CONFERIDA')
    ok(r.returncode != 0 and 'não confirmadas' in (r.stdout + r.stderr), 'recusa pasta "Parecido" sem ok no mapa', r.stdout + r.stderr)
    plano_p = os.path.join(tmp, 'plano.json')
    r = gerar_plano(raiz, zp, xp, plano_p)
    ok(r.returncode == 0, 'gera o plano das pastas prontas', r.stdout + r.stderr)
    P = json.load(open(plano_p, encoding='utf-8'))
    pastas = {p['pasta']: p for p in P['pastas']}
    ok(sorted(pastas) == ['EMPRESA EXEMPLO', 'MARIA FICTÍCIA', 'NINGUÉM AQUI'], '--prontas leva Casou + Parecido com ok (e deixa a não conferida)', sorted(pastas))
    m = pastas['MARIA FICTÍCIA']; cat = {a['c'].split('/')[-1]: a for a in m['arquivos']}
    ok(len(m['arquivos']) == 8, 'Maria: 8 arquivos (sem lixo, vazio e Google)', sorted(cat))
    ok(m['lixo'] == 3 and len(m['google']) == 1, 'lixo (~$, .lnk, vazio) e documento do Google separados', (m['lixo'], m['google']))
    esperado = {'RG frente.jpg': 'pessoais', 'Procuração.pdf': 'representacao', 'Recibo honorários.pdf': 'financeiro', 'Petição inicial.pdf': 'peticoes',
                'Sentença.pdf': 'decisoes', 'print conversa.png': 'provas', 'anotações soltas.txt': 'outros', 'video audiência.mp4': 'provas'}
    ok(all(cat[k]['cat'] == v for k, v in esperado.items()), 'categorias pelas subpastas e pelos nomes', {k: cat[k]['cat'] for k in cat})
    ok(all(cat[k].get('p', {}).get('cnj') == CNJ_D for k in ('Petição inicial.pdf', 'Sentença.pdf', 'print conversa.png')) and 'p' not in cat['RG frente.jpg'],
       'processo achado pelo nº CNJ em pasta funda (PROCESSOS/PROCS/...)', {k: cat[k].get('p') for k in cat})

    # processo sem nº CNJ, pelo título da pasta (o que está entre parênteses conta; nome do cliente e empate não)
    raiz2 = os.path.join(tmp, 'drive2', '1. FONSECA & BRAGA')
    for sub in ('(CÍVEL) - (EMPRESA EXEMPLO X FORNECEDOR ALFA) AÇÃO COBRANÇA INDEVIDA', '(CIVEL) - (EMPRESA EXEMPLO X T 3 APTO 407) - AÇÃO DE COBRANÇA',
                'OUTRAS EMPRESAS DO GRUPO/TRABALHISTA - FORNECEDOR ALFA'):   # a última: processo 2 níveis abaixo de PROCESSOS
        d = os.path.join(raiz2, 'EMPRESA EXEMPLO', 'PROCESSOS (JUDICIAIS E ADM.)', *sub.split('/')); os.makedirs(d)
        open(os.path.join(d, 'doc.pdf'), 'wb').write(F.PDF_FALSO)
    r = gerar_plano(raiz2, zp, xp, os.path.join(tmp, 'p2.json'), 'EMPRESA EXEMPLO')
    t = {a['c'].split('/')[2][:12]: a.get('p', {}).get('codigo') for a in json.load(open(os.path.join(tmp, 'p2.json'), encoding='utf-8'))['pastas'][0]['arquivos']} if r.returncode == 0 else r.stderr
    ok(t == {'(CÍVEL) - (E': '901', '(CIVEL) - (E': None, 'OUTRAS EMPRE': '901'}, 'processo pelo título entre parênteses, também 2 níveis abaixo; empate fica sem processo', t)

    srv = F.subir_site()
    proc = A.subir_worker(estado)
    try:
        tok_chefe = A.id_token('chefe@exemplo.test')
        with sync_playwright() as p:
            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ca = F.novo_contexto(b); F.entrar(ca, 'ana@exemplo.test').close()
            pa = ca.new_page(); pa.goto(F.BASE + '/tools/arquivos/migrar.html')
            ok(F.esperar(pa, "document.getElementById('gate').innerText.includes('Só o administrador')", 15000), 'membro não usa a migração', pa.inner_text('#gate'))
            pa.goto(F.BASE + '/tools/arquivos/index.html')
            F.esperar(pa, "getComputedStyle(document.getElementById('app')).display === 'block'", 15000)
            ok(pa.evaluate("getComputedStyle(document.getElementById('b-drive')).display") == 'none', 'membro não vê "Trazer do Drive"')
            ca.close()

            cc = F.novo_contexto(b); F.entrar(cc, 'chefe@exemplo.test').close()
            pg = cc.new_page(); pg.on('dialog', F.aceitar)
            pg.goto(F.BASE + '/tools/arquivos/index.html')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('b-drive')).display !== 'none'", 15000), 'admin vê "Trazer do Drive" na aba')
            pg.goto(F.BASE + '/tools/arquivos/migrar.html')
            ok(F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000), 'admin abre a migração', pg.inner_text('#gate'))
            pg.set_input_files('#i-plano', plano_p)
            ok(F.esperar(pg, "document.querySelectorAll('#tab tr').length === 3", 10000), 'plano carregado: 3 pastas na tabela')
            tab = pg.inner_text('#tab')
            ok('achado pelo código do Astrea' in tab and 'achado pelo CPF/CNPJ' in tab and 'não está no portal' in tab,
               'cliente pelo código do Astrea, pelo CNPJ e o que não está no portal', tab)
            pg.set_input_files('#i-pasta', os.path.join(tmp, 'drive', '1. FONSECA & BRAGA'))
            ok(F.esperar(pg, "!document.getElementById('b-ir').disabled", 15000), 'pasta escolhida libera o envio', pg.inner_text('#d-pasta'))
            pg.click('#b-ir')
            ok(F.esperar(pg, "document.getElementById('avisos').innerText.includes('Terminou')", 180000), 'migração termina', pg.inner_text('#avisos') + pg.inner_text('#log'))
            ok('9 enviados' in pg.inner_text('#avisos') and '0 com erro' in pg.inner_text('#avisos'), '9 arquivos enviados, sem erro', pg.inner_text('#avisos'))
            if A.FOTOS: pg.screenshot(path=os.path.join(A.FOTOS, 'mig-1-fim.png'), full_page=True)

            fichas = [d for _, d in F.listar('arquivos')]
            ok(len(fichas) == 9, '9 fichas gravadas', len(fichas))
            por = {d['nome']: d for d in fichas}
            ok(all(d['origem'] == 'drive' and d['enviadoPorNome'] == 'Chefe Fictício' for d in fichas), 'fichas com origem "drive" e quem migrou')
            ok(por['Sentença.pdf']['casoId'] == 'k1' and por['Sentença.pdf']['categoria'] == 'decisoes', 'sentença no processo certo e em Decisões', por['Sentença.pdf'])
            ok(por['RG frente.jpg']['casoId'] == '' and por['RG frente.jpg']['categoria'] == 'pessoais', 'RG em Geral do cliente / Documentos pessoais')
            ok(por['contrato social.pdf']['clienteId'] == 'c_manual', 'empresa vai para o cadastro achado pelo CNPJ')
            ok(por['Procuração.pdf']['obs'].startswith('Do Drive: MARIA FICTÍCIA/DOCUMENTOS DE REPRESENTAÇÃO/Procuração.pdf · alterado em '), 'observação guarda o caminho do Drive',
               por['Procuração.pdf']['obs'])
            ok('qualquer.pdf' not in por, 'pasta de cliente que não está no portal fica de fora')
            v = por['video audiência.mp4']
            ok(v['tamanho'] == 92 * 1024 * 1024, 'arquivo de 92 MB inteiro (envio em partes)', v['tamanho'])
            r = A.w('POST', '/link', tok_chefe, json={'k': v['chave'], 'baixar': True})
            dados = requests.get(r.json()['url'], headers={'Origin': F.BASE}, timeout=120).content if r.ok else b''
            ok(hashlib.sha256(dados).hexdigest() == sha_grande, 'conteúdo no R2 igual ao do Drive', r.text[:200])

            # de novo: nada duplica
            pg.click('#b-ir')
            ok(F.esperar(pg, "document.getElementById('avisos').innerText.includes('Terminou: 0 enviados, 9 já estavam')", 60000), 'rodar de novo pula tudo', pg.inner_text('#avisos'))
            ok(len(F.listar('arquivos')) == 9, 'continua com 9 fichas')
            # um arquivo novo no Drive depois do plano -> plano novo traz só ele
            open(os.path.join(raiz, 'MARIA FICTÍCIA', 'FINANCEIRO', 'Boleto novo.pdf'), 'wb').write(F.PDF_FALSO)
            # caminho longo (>= 260 no Windows) e nome começando com ".": o navegador não lê -> cópia curta + plano à parte
            fundo = os.path.join(raiz, 'MARIA FICTÍCIA', 'PROCESSOS (JUDICIAIS E ADM.)', ('PASTA COM NOME MUITO COMPRIDO ' * 3).strip(), ('SUBPASTA TAMBÉM BEM COMPRIDA ' * 3) + '- fim ')  # a 2ª termina em espaço
            longo_p = os.path.join(fundo, 'Petição com nome extenso para passar do limite do Windows - ' + 'X' * 40 + '.pdf')
            os.makedirs('\\\\?\\' + fundo, exist_ok=True)
            open('\\\\?\\' + longo_p, 'wb').write(F.PDF_FALSO)
            open(os.path.join(raiz, 'MARIA FICTÍCIA', '. Procuração com ponto.pdf'), 'wb').write(F.PDF_FALSO)
            # gravação do Meet sem extensão e com ponto no meio do nome (o Chrome recusa "Name is not allowed")
            GRAV = b'\x00\x00\x00\x18ftypmp42' + os.urandom(2000)
            open(os.path.join(raiz, 'MARIA FICTÍCIA', '(COND. FICTÍCIO) JULGAMENTO #1 - 2025 12 03 17 37 GMT-03 00 - Recording'), 'wb').write(GRAV)
            curtos = os.path.join(tmp, 'CURTOS')
            r = gerar_plano(raiz, zp, xp, plano_p, 'MARIA FICTÍCIA', '--curtos', curtos)
            plano_l = plano_p[:-5] + ' - CAMINHOS LONGOS.json'
            ok(r.returncode == 0 and os.path.exists(plano_l), 'caminho longo e nome com "." vão para o plano à parte', r.stdout + r.stderr)
            PL = json.load(open(plano_l, encoding='utf-8'))
            la = PL['pastas'][0]['arquivos'] if PL['pastas'] else []
            ok(PL['raiz'] == 'CURTOS' and len(la) == 3 and all(a['o'].startswith('MARIA FICTÍCIA/') and len(a['c']) < 90 for a in la)
               and all(os.path.getsize(os.path.join(curtos, *a['c'].split('/'))) == a['t'] for a in la)
               and any(a['o'].endswith('Recording') and a['c'].endswith('.mp4') and '.' not in a['c'][:-4] for a in la),
               'cópias com nome curto, caminho original guardado', la)
            ok(not any(a['c'].startswith('MARIA FICTÍCIA/. ') or len(a['c']) > 150 for a in json.load(open(plano_p, encoding='utf-8'))['pastas'][0]['arquivos']),
               'plano principal sem os de caminho longo')
            # fichas ligadas ao processo errado por um plano antigo: a migração corrige; a que alguém moveu à mão fica como está
            ids = {d['nome']: i for i, d in F.listar('arquivos')}
            def mexer(nome, campos):
                q = '&'.join('updateMask.fieldPaths=' + k for k in campos)
                requests.patch(f'{F.DOCS}/arquivos/{ids[nome]}?{q}', headers=F.DONO, json={'fields': {k: F.fs_valor(v) for k, v in campos.items()}}).raise_for_status()
            mexer('RG frente.jpg', {'casoId': 'k1', 'casoTitulo': 'errado'})
            mexer('Recibo honorários.pdf', {'casoId': 'k1', 'casoTitulo': 'movido à mão', 'alteradoEm': 'x'})
            pg.reload(); F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            pg.set_input_files('#i-plano', plano_p)
            F.esperar(pg, "document.querySelectorAll('#tab tr').length === 1", 10000)
            pg.set_input_files('#i-pasta', os.path.join(tmp, 'drive', '1. FONSECA & BRAGA'))
            F.esperar(pg, "!document.getElementById('b-ir').disabled", 15000)
            # a 1ª tentativa chega ao R2 mas a resposta se perde: a retentativa recebe "Já existe" e deve contar como enviado
            cortes = []
            def cortar(route):
                if not cortes:
                    # o arquivo chega, mas a página já recebe "Já existe" (o Chrome repetiu o pedido sozinho depois de a conexão cair)
                    cortes.append(route.request.url)
                    hd = {k: v for k, v in route.request.headers.items() if k.lower() in ('authorization', 'content-type', 'x-nome')}
                    requests.post(route.request.url, data=F.PDF_FALSO, headers=hd).raise_for_status()   # o arquivo (Boleto novo.pdf) chega de verdade
                    route.fulfill(status=409, headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps({'error': 'Já existe um arquivo com esse endereço.'}), content_type='application/json')
                else: route.continue_()
            pg.route('**/enviar?*', cortar)
            pg.click('#b-ir')
            ok(F.esperar(pg, "document.getElementById('avisos').innerText.includes('Terminou: 1 enviados, 8 já estavam')", 60000), 'plano novo envia só o arquivo novo', pg.inner_text('#avisos'))
            pg.unroute('**/enviar?*')
            fx = {d['nome']: d for _, d in F.listar('arquivos')}
            ok(fx['RG frente.jpg']['casoId'] == '' and fx['RG frente.jpg']['casoTitulo'] == '' and fx['Recibo honorários.pdf']['casoId'] == 'k1'
               and '1 com processo corrigido' in pg.inner_text('#avisos'),
               'rodar o plano novo corrige o processo de ficha vinda do Drive (e não mexe na que foi movida à mão)', (fx['RG frente.jpg'], pg.inner_text('#avisos')))
            bol = [d for _, d in F.listar('arquivos') if d['nome'] == 'Boleto novo.pdf']
            r = A.w('POST', '/link', tok_chefe, json={'k': bol[0]['chave'], 'baixar': True}) if bol else None
            ok(cortes and len(bol) == 1 and r is not None and r.ok and requests.get(r.json()['url'], headers={'Origin': F.BASE}).content == F.PDF_FALSO,
               'resposta perdida no envio ("Já existe" já na 1ª resposta): conta como enviado e a ficha aponta para o arquivo guardado', (cortes, r is not None and (r.status_code, r.text[:200]), bol and len(requests.get(r.json()['url'], headers={'Origin': F.BASE}).content) if r is not None and r.ok else ''))
            # plano dos caminhos longos, com a pasta das cópias
            pg.reload(); F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            pg.set_input_files('#i-plano', plano_l)
            F.esperar(pg, "document.querySelectorAll('#tab tr').length === 1", 10000)
            pg.set_input_files('#i-pasta', curtos)
            F.esperar(pg, "!document.getElementById('b-ir').disabled", 15000)
            pg.click('#b-ir')
            ok(F.esperar(pg, "document.getElementById('avisos').innerText.includes('Terminou: 3 enviados, 0 já estavam')", 60000), 'plano dos caminhos longos envia os 3', pg.inner_text('#avisos'))
            lg = {d['nome']: d for _, d in F.listar('arquivos') if d['obs'].startswith('Do Drive: MARIA FICTÍCIA/PROCESSOS (JUDICIAIS E ADM.)/PASTA COM') or d['nome'].startswith('. Proc')}
            gr = [d for _, d in F.listar('arquivos') if d['nome'].endswith('Recording')]
            ok(len(gr) == 1 and gr[0]['tipo'] == 'video/mp4', 'gravação sem extensão entra com o nome original e como vídeo', gr)
            ok(len(lg) == 2 and '. Procuração com ponto.pdf' in lg and any(n.startswith('Petição com nome extenso') for n in lg),
               'ficha com o nome e o caminho originais do Drive (não o da cópia)', list(lg))
            pg.click('#b-ir')
            ok(F.esperar(pg, "document.getElementById('avisos').innerText.includes('Terminou: 0 enviados, 3 já estavam')", 60000), 'caminhos longos: rodar de novo não duplica', pg.inner_text('#avisos'))
            os.remove('\\\\?\\' + longo_p); os.remove(os.path.join(raiz, 'MARIA FICTÍCIA', '. Procuração com ponto.pdf'))
            pg.reload(); F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 20000)
            pg.set_input_files('#i-plano', plano_p)
            F.esperar(pg, "document.querySelectorAll('#tab tr').length === 1", 10000)
            pg.set_input_files('#i-pasta', os.path.join(tmp, 'drive', '1. FONSECA & BRAGA'))
            F.esperar(pg, "!document.getElementById('b-ir').disabled", 15000)
            pg.click('#b-ir')
            F.esperar(pg, "document.getElementById('avisos').innerText.includes('Terminou')", 60000)
            with pg.expect_download() as dl:
                pg.click('#b-relat')
            rel = open(dl.value.path(), encoding='utf-8-sig').read()
            ok('Boleto novo.pdf' in rel and 'documento do Google: segunda etapa' in rel, 'relatório .csv com enviados e o que ficou para depois', rel[:300])
            # a aba mostra os arquivos migrados no cliente
            pg.goto(F.BASE + '/tools/arquivos/index.html')
            F.esperar(pg, "getComputedStyle(document.getElementById('app')).display === 'block'", 15000)
            pg.fill('#busca-cli', 'maria')
            F.esperar(pg, "document.querySelector('[data-c=\"astc_111\"]') !== null", 15000)
            pg.click('[data-c="astc_111"]')
            ok(F.esperar(pg, "document.querySelectorAll('.arq').length === 12", 15000), 'aba mostra os 12 arquivos da cliente (9 + 3 da cópia curta)')
            ok('Do Drive: MARIA FICTÍCIA' in pg.inner_text('#principal'), 'aba mostra de onde veio cada arquivo')
            if A.FOTOS: pg.screenshot(path=os.path.join(A.FOTOS, 'mig-2-aba.png'), full_page=True)
            cc.close(); b.close()
    finally:
        A.parar(proc); srv.shutdown()
        shutil.rmtree(tmp, ignore_errors=True); shutil.rmtree(estado, ignore_errors=True)

    erros = [c for c in F.console if ('| ERRO |' in c or ('| error |' in c and 'arquivos' in c)) and 'ERR_CONNECTION_RESET' not in c and '409 (Conflict)' not in c]  # o corte é proposital
    ok(not erros, 'sem erros de script nas páginas', ' || '.join(erros[:4]))
    ok(not F.pedidos_producao, 'nenhum pedido a servidores de produção', F.pedidos_producao[:5])
    print('\nResultado: %d falha(s)' % len(falhas))
    for f in falhas: print('  -', f)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
