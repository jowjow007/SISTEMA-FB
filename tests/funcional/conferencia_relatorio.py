# -*- coding: utf-8 -*-
"""Conferência de E-mails › Relatório para imprimir com várias caixas marcadas, no emulador. E-mails fictícios.

Cobre: menu com caixinhas (Meu e-mail, Condomínio, Jurídico) e "Gerar relatório"; Condomínio + Jurídico traz só os
e-mails dessas duas caixas (inclusive o que chegou no Meu e-mail com cópia para o Jurídico) e o título com as duas;
nenhuma marcada = todas; uma só = como antes; "Só os parados" respeita as caixas marcadas.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/conferencia_relatorio.py"
  (com outro emulador aberto: PORTAS_TESTE=9299,8280 e um firebase.json temporário com essas portas)
"""
import datetime, io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

if os.environ.get('PORTAS_TESTE'):
    _pa, _pf = os.environ['PORTAS_TESTE'].split(',')
    F.AUTH = 'http://127.0.0.1:' + _pa; F.FS = 'http://127.0.0.1:' + _pf
    F.DOCS = f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents'
    _env = (io.open(os.path.join(F.AQUI, 'emuladores.js'), encoding='utf-8').read()
            .replace("'http://127.0.0.1:9099'", "'http://127.0.0.1:" + _pa + "'").replace("'127.0.0.1', 8080", "'127.0.0.1', " + _pf)).encode('utf-8')
    _get = F.Site.do_GET
    def _do_get(self):
        if self.path.split('?')[0] == '/__emuladores.js': return self._enviar(_env, 'application/javascript')
        return _get(self)
    F.Site.do_GET = _do_get

falhas = []


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    dono = F.criar_conta('jonathan@fonsecaebraga.com.br')
    F.gravar(f'users/{dono}', {'email': 'jonathan@fonsecaebraga.com.br', 'displayName': 'Dono Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{dono}', {'displayName': 'Dono Fictício'})
    agora = datetime.datetime.now(datetime.timezone.utc)
    ts = lambda h: {'__ts__': (agora - datetime.timedelta(hours=h)).strftime('%Y-%m-%dT%H:%M:%SZ')}
    mails = [('m1', 'meu', [], 'ASSUNTO-MEU-SO', 'pendente'), ('m2', 'condominio', [], 'ASSUNTO-CONDOMINIO', 'pendente'),
             ('m3', 'juridico', [], 'ASSUNTO-JURIDICO', 'respondido'), ('m4', 'meu', ['juridico'], 'ASSUNTO-MEU-COM-COPIA-JURIDICO', 'pendente')]
    for i, (id_, cx, tb, ass, stt) in enumerate(mails):
        d = {'caixa': cx, 'tambemEm': tb, 'assunto': ass, 'deNome': 'Remetente Fictício', 'deEmail': 'r@exemplo.test', 'para': 'x@exemplo.test',
             'recebidoEm': ts(2 + i), 'status': stt, 'trecho': 'texto fictício'}
        if stt == 'respondido': d.update({'respondidoEm': ts(1), 'respondidoPor': 'jonathan@fonsecaebraga.com.br'})
        F.gravar(f'emailsConferencia/{id_}', d)

    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 1300, 'height': 900})
        F.entrar(ctx, 'jonathan@fonsecaebraga.com.br').close()
        pg = ctx.new_page(); erros = []; pg.on('pageerror', lambda e: erros.append(str(e)))
        pg.goto(F.BASE + '/tools/conferencia-emails/index.html')
        pg.wait_for_selector('[data-aba="rel"]', state='visible', timeout=20000)
        pg.click('[data-aba="rel"]'); pg.wait_for_timeout(800)

        def gerar(caixas, tipo='completo'):
            pg.click('#r-baixar'); pg.wait_for_selector('#r-baixar-menu:not([hidden])')
            pg.click(f'[data-rtipo="{tipo}"]')
            for k in ('meu', 'condominio', 'juridico'):
                pg.set_checked(f'[data-rcx="{k}"]', k in caixas)
            dica = pg.inner_text('#r-cx-dica')
            with pg.expect_popup() as pop: pg.click('#r-gerar')
            w = pop.value; w.wait_for_load_state(); w.wait_for_timeout(500)
            t = w.inner_text('body'); tit = w.title(); w.close()
            return dica, tit, t

        dica, tit, t = gerar(['condominio', 'juridico'])
        ok(dica == 'Relatório de: Condomínio + Jurídico', 'dica mostra as caixas marcadas', dica)
        ok('Condomínio + Jurídico' in tit, 'título do relatório com as duas caixas', tit)
        ok('ASSUNTO-CONDOMINIO' in t and 'ASSUNTO-JURIDICO' in t and 'ASSUNTO-MEU-COM-COPIA-JURIDICO' in t and 'ASSUNTO-MEU-SO' not in t,
           'Condomínio + Jurídico: só os e-mails dessas caixas (inclusive cópia para o Jurídico)')
        dica, tit, t = gerar([])
        ok('todas as caixas' in dica and 'Todas as caixas' in tit and all(x in t for x in ('ASSUNTO-MEU-SO', 'ASSUNTO-CONDOMINIO', 'ASSUNTO-JURIDICO')), 'nenhuma marcada = todas', tit)
        dica, tit, t = gerar(['meu', 'condominio', 'juridico'])
        ok('Todas as caixas' in tit, 'as três marcadas = todas as caixas', tit)
        dica, tit, t = gerar(['condominio'])
        ok('Condomínio' in tit and '+' not in tit and 'ASSUNTO-CONDOMINIO' in t and 'ASSUNTO-JURIDICO' not in t, 'uma caixa só, como antes', tit)
        dica, tit, t = gerar(['condominio', 'juridico'], 'pend')
        ok('ASSUNTO-CONDOMINIO' in t and 'ASSUNTO-MEU-COM-COPIA-JURIDICO' in t and 'ASSUNTO-JURIDICO\n' not in t and 'ASSUNTO-MEU-SO' not in t,
           '"Só os parados" com as caixas marcadas (o respondido sai)')
        ok(not erros, 'sem erros de script', erros)
        b.close()
    srv.shutdown()
    print('RESULTADO:', 'TUDO OK' if not falhas else f'{len(falhas)} falha(s)')
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
