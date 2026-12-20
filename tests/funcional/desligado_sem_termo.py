# -*- coding: utf-8 -*-
"""Contratos › Associação › Desligados: "Encerrado sem contrato" (20/12/2026). Pessoas fictícias.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/desligado_sem_termo.py"
"""
import io, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

falhas = []; erros_js = []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)

def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'est', 'assoc', 'mem')}
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f"users/{U['mem']}", {'email': 'mem@exemplo.test', 'displayName': 'Membro Fictício', 'role': 'membro', 'tabs': [], 'acesso': 'ativo', 'pixChave': 'x'})
    F.gravar(f'perfis/{U["chefe"]}', {'displayName': 'Chefe'})
    F.gravar(f"colaboradoresDesligados/{U['est']}", {'displayName': 'Estagiária Fictícia', 'email': 'est@exemplo.test', 'tipoColaborador': 'estagiario', 'dataSaida': '2026-11-27'})
    F.gravar(f"colaboradoresDesligados/{U['assoc']}", {'displayName': 'Associado Fictício', 'email': 'assoc@exemplo.test', 'tipoColaborador': 'associado', 'dataSaida': '2026-11-08'})
    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 950})
        F.entrar(ctx, 'chefe@exemplo.test').close()
        pg = ctx.new_page(); pg.on('pageerror', lambda e: erros_js.append(str(e)))
        resp = {'prompt': None}
        def dialogo(d):
            if d.type == 'prompt':
                resp['prompt'] = d.default_value; d.accept(d.default_value)
            else: d.accept()
        pg.on('dialog', dialogo)
        pg.goto(F.BASE + '/tools/contratos/associacao.html')
        F.esperar(pg, "document.querySelectorAll('#desl-lista tr').length >= 2", 25000)
        lin = lambda n: pg.evaluate("(n) => { const r=[...document.querySelectorAll('#desl-lista tr')].find(x=>x.textContent.indexOf(n)>=0); return r? r.innerText:''; }", n)
        le = lin('Estagiária Fictícia')
        ok('Sem rescisão do estágio' in le and 'Encerrado sem contrato' in le, 'estagiária sem termo: botão "Encerrado sem contrato" aparece', le)
        pg.click(f"button[data-sem-termo='{U['est']}']")
        F.esperar(pg, "[...document.querySelectorAll('#desl-lista .pill.ok')].some(x=>x.textContent.indexOf('Encerrado sem contrato')>=0)", 8000)
        ok(resp['prompt'] == 'Encerrado sem contrato por decisão da diretoria.', 'motivo sugerido = decisão da diretoria', resp['prompt'])
        d = F.ler(f"colaboradoresDesligados/{U['est']}") or {}
        e = d.get('encerradoSemTermo') or {}
        ok(e.get('motivo') == 'Encerrado sem contrato por decisão da diretoria.' and e.get('porUid') == U['chefe'] and e.get('emISO'), 'gravado no cadastro do desligado (motivo, quem, quando)', d)
        ok(d.get('displayName') == 'Estagiária Fictícia' and d.get('dataSaida') == '2026-11-27', 'resto do cadastro intacto', d)
        le = lin('Estagiária Fictícia')
        ok('decisão da diretoria' in le and 'Desfazer' in le and 'Rescisão do estágio' not in le, 'linha mostra encerrado + motivo + Desfazer', le)
        ok('Sem distrato' in lin('Associado Fictício'), 'outra pessoa não muda')
        pg.reload(); F.esperar(pg, "document.querySelectorAll('#desl-lista tr').length >= 2", 25000)
        ok('decisão da diretoria' in lin('Estagiária Fictícia'), 'continua marcado depois de recarregar')
        pg.click(f"button[data-desfazer-sem-termo='{U['est']}']")
        F.esperar(pg, "[...document.querySelectorAll('#desl-lista tr')].some(x=>x.textContent.indexOf('Sem rescisão do estágio')>=0)", 8000)
        ok('encerradoSemTermo' not in (F.ler(f"colaboradoresDesligados/{U['est']}") or {}), 'Desfazer apaga a marcação')
        pg.click(f"button[data-sem-termo='{U['est']}']")
        F.esperar(pg, "[...document.querySelectorAll('#desl-lista .pill.ok')].length >= 1", 8000)
        ok(not erros_js, 'sem erro de script', erros_js)
        b.close()
    srv.shutdown()
    # membro comum não grava
    tok = requests.post(f'{F.AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key',
                        json={'email': 'mem@exemplo.test', 'password': F.SENHA, 'returnSecureToken': True}).json().get('idToken')
    if tok:
        r = requests.patch(f"{F.DOCS}/colaboradoresDesligados/{U['assoc']}?updateMask.fieldPaths=encerradoSemTermo", headers={'Authorization': 'Bearer ' + tok},
                           json={'fields': {'encerradoSemTermo': {'stringValue': 'x'}}})
        ok(r.status_code == 403, 'membro comum não consegue marcar', r.status_code)
    print('\n' + ('TUDO OK' if not falhas else f'{len(falhas)} FALHA(S): ' + '; '.join(falhas)))
    sys.exit(1 if falhas else 0)

if __name__ == '__main__':
    main()
