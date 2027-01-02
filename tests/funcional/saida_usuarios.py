# -*- coding: utf-8 -*-
"""v477: antes de revogar, excluir ou lançar a rescisão, a tela pergunta quem assume e transfere tudo. Regras do repositório, dados fictícios."""
import io, os, sys, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F
import requests
from playwright.sync_api import sync_playwright
falhas, erros, avisos = [], [], []
S = os.environ.get('FOTOS')
def ok(n, c, d=''):
    print(('  ok   ' if c else '  FALHOU ') + n + ('' if c else ' ' + str(d)[:500]), flush=True)
    if not c: falhas.append(n)
DIA = lambda n: (datetime.date.today() + datetime.timedelta(n)).isoformat()
def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'nova', 'rev', 'exc', 'res', 'fut', 'vazia')}
    nomes = {'chefe': 'Chefe Fictício', 'nova': 'Nova Responsável', 'rev': 'Rui Revogado', 'exc': 'Eva Excluída', 'res': 'Rita Rescisão', 'fut': 'Fábio Futuro', 'vazia': 'Vera Vazia'}
    for k, uid in U.items():
        F.gravar(f'users/{uid}', {'email': f'{k}@exemplo.test', 'displayName': nomes[k], 'role': 'admin' if k == 'chefe' else 'membro', 'tabs': ['gestao-mt9hdjwf', 'agenda-teste'], 'acesso': 'ativo', 'versaoNova': True, 'tipoColaborador': 'associado', 'dataIngresso': '2025-02-03', 'sistemasExternos': []})
        F.gravar(f'perfis/{uid}', {'displayName': nomes[k]})
    F.gravar('tabs/gestao-mt9hdjwf', {'label': 'Gestão', 'url': 'tools/gestao/index.html', 'ordem': 1, 'order': 1}); F.gravar('tabs/agenda-teste', {'label': 'F&B-Jur', 'url': 'tools/agenda-teste/index.html', 'order': 2})
    F.gravar('agTeste_config/geral', {'membros': {U[k]: 'advogado' for k in U if k != 'chefe'}, 'etiquetas': [], 'etiquetadores': [U['rev']], 'desligados': []})
    for k in ('rev', 'exc', 'res', 'fut'):
        at = lambda tipo, **x: dict({'tipo': tipo, 'titulo': f'{tipo} {k}', 'data': DIA(2), 'responsavel': U[k], 'criadoPor': U['chefe'], 'criadoEm': DIA(-9) + 'T10:00:00Z', 'concluida': False, 'participantes': [], 'historico': []}, **x)
        F.gravar(f'agTeste_atividades/{k}1', at('prazo')); F.gravar(f'agTeste_atividades/{k}2', at('tarefa')); F.gravar(f'agTeste_atividades/{k}3', at('tarefa', concluida=True, concluidaEm=DIA(-1) + 'T10:00:00Z'))
        F.gravar(f'agTeste_atividades/{k}4', at('compromisso', responsavel=U['chefe'], participantes=[U[k], U['nova']]))
        F.gravar(f'agTeste_casos/{k}1', {'tipo': 'processo', 'titulo': 'Processo ' + k, 'status': 'ativo', 'responsavel': U[k], 'clientes': []}); F.gravar(f'agTeste_casos/{k}2', {'tipo': 'processo', 'titulo': 'Arquivado ' + k, 'status': 'arquivado', 'responsavel': U[k], 'clientes': []})
        F.gravar(f'emailsConferencia/{k}', {'status': 'pendente', 'responsavelEmail': f'{k}@exemplo.test', 'responsavelNome': nomes[k], 'assunto': 'Teste', 'coResponsaveis': [], 'coResponsaveisNomes': []})
    at, ca, em, us = (lambda i: F.ler('agTeste_atividades/' + i)), (lambda i: F.ler('agTeste_casos/' + i)), (lambda i: F.ler('emailsConferencia/' + i)), (lambda k: F.ler('users/' + U[k]))
    conf = lambda: F.ler('agTeste_config/geral'); saiu = lambda k: any(x.get('inativo') and U[k] in x['ids'] for x in conf().get('desligados', []))
    def passou(k, p):
        q = U[p]; r = [at(k + '1')['responsavel'] == q, at(k + '2')['responsavel'] == q, at(k + '3')['responsavel'] == U[k], at(k + '4')['participantes'] == [U['nova']], ca(k + '1')['responsavel'] == q, ca(k + '2')['responsavel'] == U[k], em(k)['responsavelEmail'] == p + '@exemplo.test', 'transferiu de' in at(k + '1')['historico'][0]['txt']]
        return all(r), r
    F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx = F.novo_contexto(b); pg = F.entrar(ctx, 'chefe@exemplo.test'); pg.on('pageerror', lambda e: erros.append(str(e)));
        ctx.route('**/*.workers.dev/**', lambda r: r.abort())   # nenhum servidor de verdade
        pg.on('dialog', lambda d: (avisos.append(d.message), d.dismiss() if 'definitivamente' in d.message or d.message.startswith('Excluir') else d.accept(d.default_value))); pg.set_viewport_size({'width': 1366, 'height': 860})
        pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000); pg.wait_for_timeout(2500)
        # a lista de usuários precisa estar carregada
        pg.evaluate("window.openAdmin ? window.openAdmin() : null"); pg.wait_for_timeout(2500)
        dlg = lambda q=pg: q.locator('dialog.fbs'); pronto = lambda q=pg: q.wait_for_function("()=>{const b=document.querySelector('dialog.fbs .fbs-ok');return b&&!b.disabled}", timeout=20000)
        def espera(f, n=60):
            for _ in range(n):
                if f(): return True
                pg.wait_for_timeout(200)
            return False
        # revogar
        pg.evaluate("u=>window.__revokeUser(u)", U['rev']); pronto(); t = dlg().inner_text(); ok('revogar: mostra o que está em aberto', all(x in t for x in ('Rui Revogado', 'Prazos', 'Tarefas', 'Compromissos', 'Processos', 'E-mails')), t)
        if S: pg.screenshot(path=os.path.join(S, 'revogar.png'))
        opc = dlg().locator('select option').all_inner_texts(); ok('não oferece a própria pessoa', 'Rui Revogado' not in opc and 'Nova Responsável' in opc, opc)
        pg.click('dialog.fbs .fbs-ok'); ok('sem escolher, não segue', 'Escolha quem assume' in dlg().inner_text() and us('rev')['acesso'] == 'ativo')
        pg.click('dialog.fbs .fbs-no'); pg.wait_for_timeout(700); ok('cancelar não muda nada', us('rev')['acesso'] == 'ativo' and at('rev1')['responsavel'] == U['rev'] and dlg().count() == 0)
        pg.evaluate("u=>window.__revokeUser(u)", U['rev']); pronto(); pg.select_option('dialog.fbs select', U['nova']); pg.click('dialog.fbs .fbs-ok')
        ok('revogar: tira o acesso', espera(lambda: us('rev')['acesso'] == 'bloqueado'), us('rev')); v = passou('rev', 'nova'); ok('revogar: tudo passou; concluídas e arquivados ficam', v[0], v[1]); ok('revogar: sai da equipe do F&B-Jur', saiu('rev') and U['rev'] not in conf()['membros'] and conf()['etiquetadores'] == [], conf())
        pg.evaluate("u=>window.__aprovarUser&&window.__aprovarUser(u)", U['rev']); ok('devolver o acesso volta para a equipe', espera(lambda: us('rev')['acesso'] == 'ativo' and conf()['membros'].get(U['rev']) == 'advogado' and not saiu('rev')), (us('rev').get('acesso'), conf()))
        # sem nada em aberto
        pg.evaluate("u=>window.__revokeUser(u)", U['vazia']); pronto(); ok('sem nada em aberto: avisa e segue', 'Nada em aberto' in dlg().inner_text()); pg.click('dialog.fbs .fbs-ok'); ok('e tira o acesso', espera(lambda: us('vazia')['acesso'] == 'bloqueado'))
        # excluir: uma pessoa para cada tipo, depois desiste na hora de excluir a conta? a exclusão em si usa o servidor (fora do teste)
        pg.evaluate("([u,n])=>{const b=document.createElement('button');document.body.appendChild(b);window.__tb=b;window.__deleteUser.length>2?window.__deleteUser(b,u,n):window.__deleteUser(u,n)}", [U['exc'], nomes['exc']])
        try:
            pronto(); pg.click('dialog.fbs .fbs-tg'); ok('pode escolher uma pessoa por tipo', dlg().locator('select').count() == 5, dlg().inner_text())
            for s in pg.query_selector_all('dialog.fbs select'): s.select_option(U['nova'] if s.get_attribute('data-t') != 'caso' else U['chefe'])
            pg.click('dialog.fbs .fbs-ok'); ok('excluir: transfere antes', espera(lambda: ca('exc1')['responsavel'] == U['chefe'] and at('exc1')['responsavel'] == U['nova'] and em('exc')['responsavelEmail'] == 'nova@exemplo.test'), (at('exc1'), ca('exc1')))
            ok('excluir: marcado como saída', espera(lambda: saiu('exc')))
        except Exception as e: ok('excluir: abre a tela', False, (e, avisos[-3:]))
        # rescisões, em Gestão
        g = ctx.new_page(); g.on('pageerror', lambda e: erros.append(str(e))); g.on('dialog', lambda d: (avisos.append(d.message), d.accept()))
        g.goto(F.BASE + '/novo/tools/gestao/index.html'); g.wait_for_function("window.fbNav && window.fbNav.disponivel('rescisao') === true", timeout=25000); g.evaluate("window.fbNav.abrir('rescisao')"); g.wait_for_selector('#dc-novo-assoc', timeout=15000)
        def lancar(k, dia): g.click('#dc-novo-assoc'); g.select_option('#dc-uid', U[k]); g.fill('#dc-saida', dia); g.click('#dc-form [type=submit]')
        lancar('res', DIA(-1)); pronto(g); g.click('dialog.fbs .fbs-no'); g.wait_for_timeout(600); ok('rescisão: cancelar não lança nem bloqueia', us('res')['acesso'] == 'ativo' and g.locator('#dc-form [type=submit]').is_enabled() and not F.ler('pagamentosColaboradores/rescisao_' + U['res']))
        g.click('#dc-form [type=submit]'); pronto(g); g.select_option('dialog.fbs select', U['nova']); g.click('dialog.fbs .fbs-ok'); g.wait_for_selector('#dc-canc', timeout=15000); v = passou('res', 'nova'); ok('rescisão: transfere tudo e bloqueia', v[0] and us('res')['acesso'] == 'bloqueado', (v[1], us('res')['acesso'])); g.click('#dc-canc [data-canc=fechar]')
        lancar('fut', '2099-01-10'); g.wait_for_selector('#dc-canc', timeout=15000); ok('saída futura: não pergunta nem transfere ainda', dlg(g).count() == 0 and at('fut1')['responsavel'] == U['fut'] and us('fut')['acesso'] == 'ativo'); g.click('#dc-canc [data-canc=fechar]')
        g.locator('.dc-card', has_text=nomes['fut']).locator('[data-dc=datas]').click(); g.fill('#dc-saida', DIA(0)); g.click('#dc-form [type=submit]'); pronto(g); ok('chegou a data: pergunta quem assume', nomes['fut'] in dlg(g).inner_text())
        g.select_option('dialog.fbs select', U['nova']); g.click('dialog.fbs .fbs-ok'); ok('e transfere e bloqueia', espera(lambda: us('fut')['acesso'] == 'bloqueado' and passou('fut', 'nova')[0]), (us('fut')['acesso'], passou('fut', 'nova')[1])); g.wait_for_timeout(1200); ok('pergunta uma vez só', dlg(g).count() == 0, dlg(g).all_inner_texts())
        if g.locator('#dc-canc [data-canc=fechar]').count(): g.click('#dc-canc [data-canc=fechar]')
        g.locator('.dc-card', has_text=nomes['res']).locator('[data-dc=desistir]').click(); ok('excluir a rescisão devolve acesso e equipe', espera(lambda: us('res')['acesso'] == 'ativo' and not saiu('res') and U['res'] in conf()['membros']), (us('res')['acesso'], conf()))
        b.close()
    ok('sem erro de script', not erros, erros[:5]); print('TUDO CERTO' if not falhas else 'FALHAS: ' + ', '.join(falhas), flush=True); os._exit(1 if falhas else 0)
main()
