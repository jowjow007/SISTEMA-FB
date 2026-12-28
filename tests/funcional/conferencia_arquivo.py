# -*- coding: utf-8 -*-
"""Conferência de E-mails › aba "Arquivo do condomínio" (28/12/2026), no emulador. Contas e e-mails fictícios.

Cobre: a aba aparece para quem o robô libera (leitores em emailsArquivoAcesso) e para o dono, e some para os outros;
situação (total, desde, ainda trazendo os antigos); lista do mais novo para o mais antigo com "Carregar mais";
automáticos escondidos por padrão; busca por palavra (sem acento, várias palavras, palavra só do texto, palavra curta);
Só recebidos / Só enviados; abrir (cabeçalhos, texto inteiro, anexos só pelo nome); Ver a conversa inteira em ordem;
assunto com HTML aparece como texto; regras: ninguém grava pelo portal e quem não é leitor não lê;
celular sem rolagem lateral; na versão nova a aba aparece na pílula do título para o leitor.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/conferencia_arquivo.py"
"""
import datetime, importlib.util, os, re, sys, time, unicodedata
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')

falhas = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)

def foto(pg, nome, **k):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'), **k)

LEITOR, OUTRO, DONO = 'leitor@exemplo.test', 'outro@exemplo.test', 'jonathan@fonsecaebraga.com.br'
CX = 'emailsArquivo/condominio'
AGORA = datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0)

def ts(d): return {'__ts__': d.strftime('%Y-%m-%dT%H:%M:%SZ')}

def palavras(*partes):
    """Igual ao robô (palavrasBusca): minúsculas, sem acento, 3+ letras; e-mails também em partes."""
    s = unicodedata.normalize('NFD', ' '.join(partes).lower()); s = ''.join(c for c in s if not unicodedata.combining(c))
    vistas, lista = set(), []
    def por(w):
        if 3 <= len(w) <= 60 and w not in vistas: vistas.add(w); lista.append(w)
    for w in re.split(r'[^a-z0-9@._-]+', s):
        w = re.sub(r'^[._@-]+|[._@-]+$', '', w)
        if not w: continue
        por(w)
        if re.search(r'[@._-]', w):
            for x in re.split(r'[@._-]+', w): por(x)
    return lista

N = [0]
def msg(quando, assunto, de_nome, de_email, para, texto, sentido='recebido', thread=None, anexos=(), auto=False, cc=''):
    N[0] += 1
    gid = '19%014x' % N[0]
    ms = int(quando.timestamp() * 1000)
    id_ = str(9000000000000 - ms).zfill(13) + '-' + gid
    trecho = texto[:140]
    F.gravar(f'{CX}/msgs/{id_}', {'data': ts(quando), 'gmailId': gid, 'threadId': thread or ('t' + gid), 'sentido': sentido,
             'deNome': de_nome, 'deEmail': de_email, 'para': para, 'cc': cc, 'assunto': assunto, 'trecho': trecho,
             'anexos': [{'nome': a, 'tamanho': 204800} for a in anexos], 'auto': auto,
             'palavras': palavras(assunto, de_nome, de_email, para, cc, trecho, ' '.join(anexos), texto), 'arquivadoEm': ts(AGORA)})
    F.gravar(f'{CX}/textos/{id_}', {'texto': texto, 'gmailId': gid})
    return id_

def semear_arquivo():
    CONDO = 'condominio@exemplo.test'
    for i in range(125):
        q = AGORA - datetime.timedelta(days=10 + i)
        env = i % 5 == 4
        msg(q, 'Pedido %03d do Condomínio Fictício' % i, 'Condomínio' if env else 'Síndico Fictício %d' % (i % 7),
            CONDO if env else 'sindico%d@condominio-ficticio.test' % (i % 7), 'sindico@condominio-ficticio.test' if env else CONDO,
            'Texto do pedido %03d, sem nada de especial.' % i, sentido='enviado' if env else 'recebido')
    th = 'th-especial'
    ids = {}
    ids['a'] = msg(AGORA - datetime.timedelta(days=3), 'Vazamento no bloco B — Edifício Ipê', 'Síndica Fictícia', 'sindica@ipe-ficticio.test', CONDO,
                   'Bom dia,\n\nHá vazamento na garagem do bloco B desde ontem. Também há infiltração no teto do salão.\n\nAtenciosamente,\nSíndica Fictícia',
                   thread=th, anexos=['foto-garagem.jpg', 'orcamento.pdf'])
    ids['b'] = msg(AGORA - datetime.timedelta(days=2), 'RE: Vazamento no bloco B — Edifício Ipê', 'Condomínio', CONDO, 'sindica@ipe-ficticio.test',
                   'Prezada síndica, recebemos as fotos. Vamos notificar a construtora ainda hoje.', sentido='enviado', thread=th)
    ids['c'] = msg(AGORA - datetime.timedelta(days=1), 'RE: Vazamento no bloco B — Edifício Ipê', 'Síndica Fictícia', 'sindica@ipe-ficticio.test', CONDO,
                   'Obrigada! Aguardo o retorno.', thread=th)
    ids['auto'] = msg(AGORA - datetime.timedelta(hours=5), 'Boleto disponível AUTOMATICOTESTE', 'Banco Fictício', 'nao-responda@banco-ficticio.test', CONDO,
                      'Seu boleto está disponível.', auto=True)
    ids['xss'] = msg(AGORA - datetime.timedelta(hours=8), '<img src=x onerror="window.__xss=1"> Assunto com HTML', 'Fulano <b>Fictício</b>', 'fulano@exemplo.test', CONDO,
                     '<script>window.__xss=2</script> texto com marcação')
    F.gravar('emailsArquivoAcesso/condominio', {'leitores': [LEITOR], 'endereco': CONDO, 'total': 130, 'concluido': False,
             'ate': ts(AGORA - datetime.timedelta(days=200)), 'maisAntigo': ts(AGORA - datetime.timedelta(days=134)), 'atualizadoEm': ts(AGORA)})
    return ids

def conta(email, U=None):
    uid = F.criar_conta(email)
    F.gravar(f'users/{uid}', {'email': email, 'displayName': email.split('@')[0].title() + ' Fictício', 'role': 'membro',
             'tabs': ['conferencia-emails'], 'acesso': 'ativo', 'pixChave': 'x', 'versaoNova': True})
    F.gravar(f'perfis/{uid}', {'displayName': email.split('@')[0].title() + ' Fictício', 'email': email})
    # comunicados obrigatórios já com ciência (como o semear faz com as contas dele): aqui não é isso que se confere
    cids = set()
    for arq in ('comunicados.js', os.path.join('novo', 'comunicados.js')):
        c = os.path.join(F.RAIZ, arq)
        if os.path.isfile(c): cids.update(re.findall(r"^\s*id:\s*'([^']+)'", open(c, encoding='utf-8').read(), re.M))
    for cid in cids:
        F.gravar(f'comunicadosCiencia/{cid}_{uid}', {'comunicadoId': cid, 'uid': uid, 'nome': email, 'em': {'__ts__': '2026-10-30T12:00:00Z'}})
    return uid

def abrir(ctx, email, largura=1300):
    for tentativa in range(2):
        F.entrar(ctx, email).close()
        pg = ctx.new_page(); pg.set_viewport_size({'width': largura, 'height': 900})
        erros = []; pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(F.BASE + '/novo/tools/conferencia-emails/index.html')
        if F.esperar(pg, "document.getElementById('abas').style.display === 'flex'", 25000): break
        print('  (entrada de', email, 'não abriu a conferência:', pg.inner_text('#gate')[:120], '— tentando de novo)')
        pg.close()
    pg.wait_for_timeout(1500)
    return pg, erros

def texto_lista(pg): return pg.inner_text('#arq-lista')

def buscar(pg, q):
    pg.fill('#arq-q', q); pg.wait_for_timeout(500)
    F.esperar(pg, "!document.getElementById('arq-resumo').textContent.startsWith('Carregando') && document.getElementById('arq-lista').innerText.indexOf('Carregando') < 0", 10000)
    pg.wait_for_timeout(300)
    return texto_lista(pg)

def main():
    site = F.subir_site()
    U = NF.preparar()   # base do portal novo (abas, admin/membro fictícios); limpa o banco antes
    conta(LEITOR); conta(OUTRO)
    dono = F.criar_conta(DONO)
    F.gravar(f'users/{dono}', {'email': DONO, 'displayName': 'Dono Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{dono}', {'displayName': 'Dono Fictício', 'email': DONO})
    ids = semear_arquivo()
    F.regras_firestore(open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())

    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)

        # ---------- leitor
        ctx = F.novo_contexto(b)
        pg, erros = abrir(ctx, LEITOR)
        ok(F.esperar(pg, "getComputedStyle(document.getElementById('aba-arq')).display !== 'none'", 10000), 'leitor: aba Arquivo do condomínio aparece')
        ok(all(pg.evaluate("Array.from(document.querySelectorAll('[data-so-dono]')).map(b => getComputedStyle(b).display === 'none')")), 'leitor: abas só do dono continuam escondidas')
        pg.click('[data-aba="arq"]')
        F.esperar(pg, "document.querySelectorAll('#arq-lista .mail.arq').length >= 20", 15000)
        situ = pg.inner_text('#arq-situ')
        ok('130 e-mails' in situ and 'condominio@exemplo.test' in situ and 'desde' in situ and 'ainda está trazendo os antigos' in situ, 'situação: total, endereço, desde e ainda trazendo', situ)
        ok('Só leitura' in situ, 'avisa que é só leitura', situ)
        n1 = pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length")
        prim = pg.evaluate("Array.from(document.querySelectorAll('#arq-lista .mail.arq .assunto')).slice(0, 5).map(e => e.textContent)")
        ok(prim and 'Assunto com HTML' in prim[0] and 'Vazamento' in prim[1], 'mais novo primeiro (automático escondido)', prim)
        ok('AUTOMATICOTESTE' not in texto_lista(pg), 'automáticos escondidos por padrão')
        ok(not pg.evaluate("!!document.querySelector('#arq-lista img') || !!window.__xss"), 'assunto e remetente com HTML aparecem como texto')
        ok('<img src=x' in texto_lista(pg), 'o HTML aparece escrito', texto_lista(pg)[:200])
        foto(pg, 'arq-01-lista')
        # Carregar mais até o fim
        voltas = 0
        while pg.is_visible('#arq-mais') and voltas < 6:
            pg.click('#arq-mais'); pg.wait_for_timeout(1200); voltas += 1
        n2 = pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length")
        ok(n1 >= 20 and n1 < 130 and n2 == 129, 'Carregar mais traz o resto (129 sem o automático)', (n1, n2))
        ok(pg.inner_text('#arq-resumo').startswith('129 e-mails'), 'resumo com o total no fim', pg.inner_text('#arq-resumo'))
        ultimo = pg.evaluate("Array.from(document.querySelectorAll('#arq-lista .mail.arq .assunto')).pop().textContent")
        ok('Pedido 124' in ultimo, 'o mais antigo por último', ultimo)
        pg.uncheck('#arq-auto'); pg.wait_for_timeout(1500)
        ok('AUTOMATICOTESTE' in texto_lista(pg) and 'automático' in texto_lista(pg).lower(), 'desmarcar mostra os automáticos com etiqueta')
        pg.check('#arq-auto'); pg.wait_for_timeout(1000)

        # busca
        t = buscar(pg, 'vazamento')
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 3 and 'Vazamento' in t, 'busca "vazamento" acha a conversa (3)', t[:200])
        ok(pg.evaluate("document.querySelectorAll('#arq-lista mark').length") >= 3, 'palavra destacada')
        t = buscar(pg, 'Edifício IPÊ')
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 3, 'busca sem acento e sem maiúsculas, duas palavras', t[:200])
        t = buscar(pg, 'infiltração')
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 1 and 'Vazamento' in t, 'palavra que só está no texto', t[:200])
        t = buscar(pg, 'orcamento.pdf')
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 1, 'nome do anexo', t[:200])
        t = buscar(pg, 'vazamento construtora')
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 1 and 'RE: Vazamento' in t, 'duas palavras: só o que tem as duas', t[:200])
        t = buscar(pg, 'xyzinexistente')
        ok('Nenhum e-mail com essas palavras' in t, 'sem resultado: aviso claro', t)
        t = buscar(pg, 'ab')
        ok('pelo menos uma palavra' in t, 'palavra curta: pede 3 letras', t)
        t = buscar(pg, 'pedido 077')
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 1 and 'Pedido 077' in t, 'busca acha e-mail antigo (fora da 1ª página)', t[:200])
        t = buscar(pg, 'vazamento')
        pg.select_option('#arq-sentido', 'enviado'); pg.wait_for_timeout(1500)
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 1 and 'enviado' in texto_lista(pg).lower(), 'Só enviados', texto_lista(pg)[:200])
        pg.select_option('#arq-sentido', 'recebido'); pg.wait_for_timeout(1500)
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .mail.arq').length") == 2, 'Só recebidos')
        pg.select_option('#arq-sentido', ''); pg.wait_for_timeout(1500)

        # abrir e conversa
        pg.click(f'[data-arq-abrir="{ids["a"]}"]')
        ok(F.esperar(pg, "document.querySelector('#arq-lista .arq-corpo') && document.querySelector('#arq-lista .arq-corpo').innerText.indexOf('infiltração') >= 0", 8000), 'abrir mostra o texto inteiro')
        corpo = pg.inner_text('#arq-lista .arq-corpo')
        ok('sindica@ipe-ficticio.test' in corpo and 'condominio@exemplo.test' in corpo and 'Data' in corpo, 'cabeçalhos De/Para/Data', corpo[:300])
        ok('foto-garagem.jpg' in corpo and 'orcamento.pdf' in corpo and 'fica no Gmail' in corpo, 'anexos pelo nome, com o aviso', corpo)
        ok(pg.get_attribute(f'[data-arq-abrir="{ids["a"]}"]', 'aria-expanded') == 'true', 'botão marca aberto')
        foto(pg, 'arq-02-aberto')
        pg.click(f'[data-arq-conversa="{ids["a"]}"]')
        ok(F.esperar(pg, "document.querySelectorAll('#arq-lista .arq-conversa .bolha').length === 3 && document.querySelector('#arq-lista .arq-conversa').innerText.indexOf('Carregando') < 0", 8000), 'conversa inteira: 3 e-mails')
        rots = pg.evaluate("Array.from(document.querySelectorAll('#arq-lista .arq-conversa .bolha .rot')).map(e => e.textContent)")
        conv = pg.inner_text('#arq-lista .arq-conversa')
        rots = [r.lower() for r in rots]
        ok(len(rots) == 3 and rots[0].startswith('recebido') and rots[1].startswith('enviado') and rots[2].startswith('recebido')
           and conv.index('infiltração') < conv.index('construtora') < conv.index('Aguardo'), 'conversa na ordem em que aconteceu', rots)
        ok(pg.evaluate("document.querySelectorAll('#arq-lista .arq-conversa .bolha.atual').length") == 1, 'o e-mail aberto fica destacado na conversa')
        foto(pg, 'arq-03-conversa')
        pg.evaluate("document.documentElement.setAttribute('data-theme', 'light')"); pg.wait_for_timeout(300)
        cor = pg.evaluate("(() => { const a = document.querySelector('#arq-lista .mail.arq .assunto'); return getComputedStyle(a).color; })()")
        ok(cor not in ('rgb(255, 255, 255)',), 'tema claro: assunto legível (não branco)', cor)
        foto(pg, 'arq-03b-claro')
        pg.evaluate("document.documentElement.removeAttribute('data-theme')")
        pg.click(f'[data-arq-abrir="{ids["a"]}"]'); pg.wait_for_timeout(300)
        ok(pg.query_selector('#arq-lista .arq-corpo') is None, 'Fechar recolhe')
        buscar(pg, '')
        pg.click(f'[data-arq-abrir="{ids["xss"]}"]')
        F.esperar(pg, "document.querySelector('#arq-lista .arq-corpo') && document.querySelector('#arq-lista .arq-corpo').innerText.indexOf('marcação') >= 0", 8000)
        ok(not pg.evaluate("!!document.querySelector('#arq-lista script, #arq-lista img') || !!window.__xss") and '<script>' in pg.inner_text('#arq-lista .arq-corpo'), 'texto com <script> aparece escrito, sem rodar')

        # regras
        r = F.sdk(pg, f"await firebase.firestore().collection('emailsArquivo').doc('condominio').collection('msgs').doc('{ids['a']}').update({{assunto:'mudado'}});")
        ok(r.startswith('erro'), 'leitor não altera e-mail do arquivo', r)
        r = F.sdk(pg, "await firebase.firestore().collection('emailsArquivoAcesso').doc('condominio').set({leitores:['x@exemplo.test']});")
        ok(r.startswith('erro'), 'leitor não muda a lista de leitores', r)
        ok(not erros, 'leitor: sem erro de script', erros)

        # celular
        pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(600)
        lado = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        ok(lado <= 1, 'celular: sem rolagem lateral', lado)
        foto(pg, 'arq-04-celular', full_page=False)
        ctx.close()

        # ---------- quem não é leitor
        ctx = F.novo_contexto(b)
        pg, erros = abrir(ctx, OUTRO)
        pg.wait_for_timeout(1500)
        ok(pg.evaluate("getComputedStyle(document.getElementById('aba-arq')).display") == 'none', 'quem não é leitor não vê a aba')
        r = F.sdk(pg, "const s = await firebase.firestore().collection('emailsArquivo').doc('condominio').collection('msgs').limit(1).get(); return s.size;")
        ok(r.startswith('erro'), 'quem não é leitor não lê o arquivo', r)
        r = F.sdk(pg, f"const d = await firebase.firestore().collection('emailsArquivo').doc('condominio').collection('textos').doc('{ids['a']}').get(); return d.exists;")
        ok(r.startswith('erro'), 'quem não é leitor não lê o texto', r)
        ok(not erros, 'não leitor: sem erro de script', erros)
        ctx.close()

        # ---------- dono
        ctx = F.novo_contexto(b)
        pg, erros = abrir(ctx, DONO)
        ok(F.esperar(pg, "getComputedStyle(document.getElementById('aba-arq')).display !== 'none'", 10000), 'dono vê a aba')
        pg.click('[data-aba="arq"]')
        ok(F.esperar(pg, "document.querySelectorAll('#arq-lista .mail.arq').length >= 20", 15000), 'dono vê a lista')
        ok(not erros, 'dono: sem erro de script', erros)
        ctx.close()

        # ---------- versão nova: a aba aparece na pílula do título para o leitor
        ctx = F.novo_contexto(b)
        ctx.route(re.compile(r'.*/novo/tools/(condominios|gestao|agenda-teste|documentos)/.*'), lambda r: r.fulfill(status=200, content_type='text/html', body='<!doctype html><title>vazio</title>'))
        pn = F.entrar(ctx, LEITOR)
        F.esperar(pn, "document.getElementById('app-screen').style.display === 'flex'", 30000)
        pn.set_viewport_size({'width': 1440, 'height': 900})
        pn.goto(F.BASE + '/novo/index.html')
        F.esperar(pn, "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')", 30000)
        pn.wait_for_timeout(2000)
        pn.evaluate("(() => { const t = window.__fbPortal.abas().find(a => (a.url || '').indexOf('tools/conferencia-emails/') >= 0); if (t) window.__fbPortal.selectTab(t.id); })()")
        ok(F.esperar(pn, "Array.from(document.querySelectorAll('#gl-cab [role=tab]')).some(b => /Arquivo do condom/.test(b.textContent))", 20000),
           'versão nova: "Arquivo do condomínio" na pílula do título',
           pn.evaluate("Array.from(document.querySelectorAll('#gl-cab [role=tab]')).map(b => b.textContent.trim())"))
        rot = pn.evaluate("Array.from(document.querySelectorAll('#gl-cab [role=tab]')).map(b => b.textContent.trim())")
        ok(not any(x in rot for x in ('Histórico', 'Cobertura', 'Descartados')), 'versão nova: abas só do dono continuam fora', rot)
        print('  quadros:', [f.url for f in pn.frames if '/tools/' in f.url][:6])
        btn = next((b2 for b2 in pn.query_selector_all('#gl-cab [role=tab]') if 'Arquivo do condom' in b2.text_content()), None)
        if btn:
            try: btn.click(timeout=8000)
            except Exception as e:
                print('  clique:', str(e).splitlines()[0:12]); foto(pn, 'arq-05x-clique')
                F.dar_ciencia(pn); pn.wait_for_timeout(800); btn.click(timeout=8000)
        fr = next((f for f in pn.frames if '/tools/conferencia-emails/' in f.url), None)
        ok(fr is not None and F.esperar(fr, "document.getElementById('painel-arq').classList.contains('ativo') && document.querySelectorAll('#arq-lista .mail.arq').length >= 20", 15000),
           'versão nova: tocar na pílula abre o arquivo')
        foto(pn, 'arq-05-versao-nova')
        ctx.close()
        b.close()
    site.shutdown()
    print('\n%d falha(s)' % len(falhas) if falhas else '\nTUDO OK')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
