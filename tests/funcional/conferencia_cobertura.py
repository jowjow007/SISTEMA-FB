# -*- coding: utf-8 -*-
"""Conferência de E-mails › aba Cobertura e "Procurar e-mail" (10/12/2026), no emulador. E-mails e ids fictícios.

Cobre: aba Cobertura só para o dono; tabela por dia (chegaram, na conferência, descartados, spam, lixeira, sem destino)
com "ver lista"; aviso vermelho na Conferência quando há e-mail sem destino; Procurar e-mail com link novo do Gmail
(código em consoantes) e antigo (id hexadecimal): na conferência, descartado (com Trazer para a conferência),
desconhecido (Pedir ao robô → resposta do robô: não achou / fora com motivo), link inválido e link de enviado;
regras: membro não lê cobertura/buscas; busca com id inválido ou campos a mais é recusada; Descartados com motivos novos.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/conferencia_cobertura.py"
"""
import base64, datetime, io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


A40 = 'BCDFGHJKLMNPQRSTVWXZbcdfghjklmnpqrstvwxz'
B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'


def link_novo(texto):
    """Monta um link no formato novo do Gmail a partir do texto interno (ex.: 'f:123|msg-f:456')."""
    b = base64.b64encode(texto.encode()).decode().rstrip('=')
    n = 0
    for ch in b: n = n * 64 + B64.index(ch)
    s = ''
    while n: s = A40[n % 40] + s; n //= 40
    return 'https://mail.google.com/mail/u/0/#inbox/' + s


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    dono = F.criar_conta('jonathan@fonsecaebraga.com.br')
    F.gravar(f'users/{dono}', {'email': 'jonathan@fonsecaebraga.com.br', 'displayName': 'Dono Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{dono}', {'displayName': 'Dono Fictício'})
    membro = F.criar_conta('membro@fonsecaebraga.com.br')
    F.gravar(f'users/{membro}', {'email': 'membro@fonsecaebraga.com.br', 'displayName': 'Membro Fictício', 'role': 'member', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{membro}', {'displayName': 'Membro Fictício'})

    agora = datetime.datetime.now(datetime.timezone.utc)
    ts = lambda h: {'__ts__': (agora - datetime.timedelta(hours=h)).strftime('%Y-%m-%dT%H:%M:%SZ')}
    ID_CONF, ID_DESC, ID_NADA, ID_NADA2 = '1a25000000000a01', '1a25000000000b02', '1a25000000000c03', '1a25000000000d04'
    F.gravar(f'emailsConferencia/{ID_CONF}', {'caixa': 'condominio', 'tambemEm': [], 'assunto': 'ASSUNTO-NA-CONFERENCIA', 'deNome': 'Síndica Fictícia',
             'deEmail': 'sindica@exemplo.test', 'para': 'condominio@fonsecaebraga.com.br', 'recebidoEm': ts(3), 'status': 'pendente',
             'threadId': '1a16000000000001', 'responsavelEmail': 'yasmin@fonsecaebraga.com.br', 'responsavelNome': 'Dra. Fictícia', 'trecho': 'x'})
    F.gravar(f'emailsConferenciaDescartes/{ID_DESC}', {'recebidoEm': ts(5), 'deNome': 'Fornecedor Fictício', 'deEmail': 'f@exemplo.test',
             'assunto': 'ASSUNTO-DESCARTADO', 'para': 'outra@exemplo.test', 'cc': 'jonathan@fonsecaebraga.com.br', 'motivo': 'foraDasCaixas',
             'motivoDetalhe': 'Para/Cc sem as caixas conferidas (ou só em cópia)'})
    hoje = (agora - datetime.timedelta(hours=3)).strftime('%Y-%m-%d')
    ontem = (agora - datetime.timedelta(hours=27)).strftime('%Y-%m-%d')
    F.gravar(f'emailsConferenciaCobertura/{hoje}', {'dia': hoje, 'total': 30, 'conferencia': 20, 'descartados': 5, 'enviadosPorVoce': 3,
             'spam': 1, 'lixeira': 0, 'semDestino': 1, 'atualizadoEm': ts(0),
             'listaSpam': [{'id': '1a25000000000e05', 'em': ts(2), 'de': 'Spammer', 'deEmail': 's@exemplo.test', 'assunto': 'ASSUNTO-SPAM', 'para': ''}],
             'listaLixeira': [],
             'listaSemDestino': [{'id': '1a25000000000f06', 'em': ts(1), 'de': 'Cliente Fictício', 'deEmail': 'c@exemplo.test', 'assunto': 'ASSUNTO-SEM-DESTINO', 'para': ''}]})
    F.gravar(f'emailsConferenciaCobertura/{ontem}', {'dia': ontem, 'total': 12, 'conferencia': 9, 'descartados': 1, 'enviadosPorVoce': 2,
             'spam': 0, 'lixeira': 0, 'semDestino': 0, 'atualizadoEm': ts(0), 'listaSpam': [], 'listaLixeira': [], 'listaSemDestino': []})

    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1300, 'height': 900})
        F.entrar(ctx, 'jonathan@fonsecaebraga.com.br').close()
        pg = ctx.new_page(); erros = []; pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(F.BASE + '/tools/conferencia-emails/index.html')
        pg.wait_for_selector('[data-aba="cob"]', state='visible', timeout=20000)
        ok(F.esperar(pg, "getComputedStyle(document.getElementById('alerta-cob')).display === 'block'"), 'aviso vermelho na Conferência com e-mail sem destino')
        ok('1 e-mail(s) chegaram e não entraram' in pg.inner_text('#alerta-cob'), 'aviso diz quantos', pg.inner_text('#alerta-cob'))
        pg.click('#alerta-cob [data-aba="cob"]'); pg.wait_for_timeout(500)
        ok(pg.is_visible('#painel-cob'), 'botão do aviso abre a Cobertura')
        linhas = pg.inner_text('#cob-corpo')
        ok('27' in linhas and '10' in linhas, 'chegaram = total − enviados por você (27 e 10)', linhas)
        ok(pg.query_selector('#cob-corpo td.alerta') is not None, 'coluna Sem destino em vermelho')
        ok('Há e-mail(s) sem destino' in pg.inner_text('#cob-resumo'), 'resumo avisa sem destino', pg.inner_text('#cob-resumo'))
        pg.click('[data-cobdia="' + hoje + '"]'); pg.wait_for_timeout(300)
        det = pg.inner_text('#cob-corpo')
        ok('ASSUNTO-SEM-DESTINO' in det and 'ASSUNTO-SPAM' in det, '"ver lista" mostra sem destino e spam', det)

        def procurar(link):
            pg.fill('#cob-link', link); pg.click('#cob-procurar'); pg.wait_for_timeout(1200)
            return pg.inner_text('#cob-res')

        t = procurar(link_novo('f:%d|msg-f:%d' % (int('1a16000000000001', 16), int(ID_CONF, 16))))
        ok('Está na conferência' in t and 'Condomínio' in t and 'ASSUNTO-NA-CONFERENCIA' in t, 'link novo → está na conferência', t)
        ok(ID_CONF in t, 'mostra o nº do e-mail decodificado', t)
        pg.click('[data-ver-hist]'); pg.wait_for_timeout(500)
        ok(pg.is_visible('#painel-hist') and pg.input_value('#h-q') == 'ASSUNTO-NA-CONFERENCIA', '"Ver no Histórico" abre filtrado')
        pg.click('[data-aba="cob"]'); pg.wait_for_timeout(300)

        t = procurar('https://mail.google.com/mail/u/0/#inbox/' + ID_DESC)
        ok('robô deixou de fora' in t and 'Não endereçado às caixas' in t and 'ASSUNTO-DESCARTADO' in t, 'link antigo → descartado com motivo', t)
        pg.select_option('#cob-res [data-resg-cx]', 'juridico')
        pg.click('#cob-res [data-resg]'); pg.wait_for_timeout(1200)
        r = F.ler(f'emailsConferenciaResgates/{ID_DESC}')
        ok(r and r.get('caixa') == 'juridico' and r.get('status') == 'pedido', 'Trazer para a conferência grava o pedido com a caixa escolhida', r)
        ok('Pedido feito' in pg.inner_text('#cob-res'), 'mostra pedido feito', pg.inner_text('#cob-res'))

        t = procurar(link_novo('thread-f:%d' % int(ID_NADA, 16)))
        ok('Não está na conferência nem nos descartados' in t and 'Pedir ao robô' in t, 'desconhecido → oferece pedir ao robô', t)
        pg.click('[data-pedir-busca]'); pg.wait_for_timeout(1200)
        bq = F.ler(f'emailsConferenciaBuscas/{ID_NADA}')
        ok(bq and bq.get('status') == 'pedido', 'pedido de busca gravado', bq)
        ok('próxima rodada' in pg.inner_text('#cob-res'), 'mostra que aguarda o robô', pg.inner_text('#cob-res'))
        F.gravar(f'emailsConferenciaBuscas/{ID_NADA}', {'status': 'feito', 'achou': False, 'explicacao': 'Este e-mail não existe na caixa (teste).', 'porEmail': 'jonathan@fonsecaebraga.com.br'})
        ok(F.esperar(pg, "document.getElementById('cob-res').innerText.indexOf('não encontrou') >= 0", 8000), 'resposta do robô (não achou) aparece sozinha', pg.inner_text('#cob-res'))
        ok('u/0' in pg.inner_text('#cob-res'), 'lembra a conta u/0 do link')

        t = procurar('https://mail.google.com/mail/u/0/#inbox/' + ID_NADA2)
        pg.click('[data-pedir-busca]'); pg.wait_for_timeout(800)
        F.gravar(f'emailsConferenciaDescartes/{ID_NADA2}', {'recebidoEm': ts(30), 'deNome': 'Colega Fictício', 'deEmail': 'colega@fonsecaebraga.com.br',
                 'assunto': 'ASSUNTO-INTERNO', 'para': 'jonathan@fonsecaebraga.com.br', 'cc': '', 'motivo': 'interno',
                 'motivoDetalhe': 'Enviado por colega do escritório — até 10/12/2026 esses e-mails ficavam fora da conferência.', 'porBusca': True})
        F.gravar(f'emailsConferenciaBuscas/{ID_NADA2}', {'status': 'feito', 'achou': True, 'ondeEsta': 'fora', 'motivo': 'interno', 'porEmail': 'jonathan@fonsecaebraga.com.br'})
        ok(F.esperar(pg, "document.getElementById('cob-res').innerText.indexOf('ASSUNTO-INTERNO') >= 0", 8000), 'resposta do robô (fora) mostra o motivo e o e-mail', pg.inner_text('#cob-res'))
        ok('Colega do escritório' in pg.inner_text('#cob-res') and pg.query_selector('#cob-res [data-resg]') is not None, 'motivo "colega" + botão Trazer')

        ok('Não reconheci' in procurar('https://mail.google.com/mail/u/0/#inbox'), 'link sem e-mail → erro claro')
        ok('enviado ou rascunho' in procurar(link_novo('thread-a:r123|msg-a:r456')), 'link de enviado → pede o recebido')

        pg.click('[data-aba="desc"]'); pg.wait_for_timeout(1200)
        dt = pg.inner_text('#d-lista')
        ok('Colega do escritório (antes de 10/12)' in dt, 'Descartados mostra motivo novo', dt[:300])
        ok('colegas do escritório também entram' in pg.inner_text('#d-resumo'), 'texto dos Descartados atualizado')

        # regras
        ruim = F.sdk(pg, "await firebase.firestore().collection('emailsConferenciaBuscas').doc('nao-e-id').set({status:'pedido', porEmail:'jonathan@fonsecaebraga.com.br', em: firebase.firestore.FieldValue.serverTimestamp()})")
        ok(ruim.startswith('erro'), 'busca com id inválido é recusada', ruim)
        ruim = F.sdk(pg, "await firebase.firestore().collection('emailsConferenciaBuscas').doc('1a25000000000999').set({status:'feito', porEmail:'jonathan@fonsecaebraga.com.br', em: firebase.firestore.FieldValue.serverTimestamp()})")
        ok(ruim.startswith('erro'), 'dono não grava resposta do robô (status feito)', ruim)
        ruim = F.sdk(pg, "await firebase.firestore().collection('emailsConferenciaCobertura').doc('2026-01-01').set({total: 1})")
        ok(ruim.startswith('erro'), 'ninguém grava a cobertura pelo portal', ruim)
        ok(not erros, 'sem erro de script (dono)', erros)

        ctx2 = b.new_context(viewport={'width': 1300, 'height': 900})
        F.entrar(ctx2, 'membro@fonsecaebraga.com.br').close()
        pm = ctx2.new_page(); erros2 = []; pm.on('pageerror', lambda e: erros2.append(str(e)))
        pm.goto(F.BASE + '/tools/conferencia-emails/index.html'); pm.wait_for_timeout(4000)
        ok(not pm.is_visible('[data-aba="cob"]'), 'membro não vê a aba Cobertura')
        ok(not pm.is_visible('#alerta-cob'), 'membro não vê o aviso')
        r1 = F.sdk(pm, "await firebase.firestore().collection('emailsConferenciaCobertura').get()")
        r2 = F.sdk(pm, "await firebase.firestore().collection('emailsConferenciaBuscas').doc('" + ID_NADA + "').get()")
        r3 = F.sdk(pm, "await firebase.firestore().collection('emailsConferenciaBuscas').doc('1a25000000000777').set({status:'pedido', porEmail:'membro@fonsecaebraga.com.br', em: firebase.firestore.FieldValue.serverTimestamp()})")
        ok(r1.startswith('erro') and r2.startswith('erro') and r3.startswith('erro'), 'membro não lê nem pede buscas/cobertura', (r1, r2, r3))
        ok(not erros2, 'sem erro de script (membro)', erros2)
        b.close()
    srv.shutdown()
    print('FALHAS', len(falhas), falhas)
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
