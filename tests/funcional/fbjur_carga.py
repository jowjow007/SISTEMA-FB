# -*- coding: utf-8 -*-
"""F&B-Jur (v468): a agenda aparece antes de tudo chegar; durante a carga nada é gravado e o que foi pedido acontece no fim. Período vale no ano novo."""
import io, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F, requests
from playwright.sync_api import sync_playwright
falhas, erros = [], []
def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:300] + ']') if (det and not c) else ''), flush=True); falhas.append(m) if not c else None
ATRASO = """(() => { const t = setInterval(() => { const q = window.firebase && firebase.firestore && firebase.firestore.Query; if (!q || q.__l) return; q.__l = 1; clearInterval(t);
  const o = q.prototype.onSnapshot; q.prototype.onSnapshot = function () { const a = arguments, e = this; if (e.path === 'agTeste_publicacoes' && !window.__solta) { const k = setInterval(() => { if (window.__solta) { clearInterval(k); o.apply(e, a); } }, 50); return () => {}; } return o.apply(e, a); }; }, 1); })()"""
def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'adv', 'fora')}; ano = int(time.strftime('%Y')); dia = lambda n: time.strftime('%Y-%m-%d', time.localtime(time.time() + n * 86400))
    F.gravar(f"users/{U['chefe']}", {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo'})
    F.gravar(f"users/{U['adv']}", {'email': 'adv@exemplo.test', 'displayName': 'Advogada Fictícia', 'role': 'membro', 'versaoNova': True, 'tabs': ['agenda-teste'], 'acesso': 'ativo'})
    F.gravar(f"users/{U['fora']}", {'email': 'fora@exemplo.test', 'displayName': 'Sem Aba', 'role': 'membro', 'versaoNova': True, 'tabs': [], 'acesso': 'ativo'})
    for k, n in (('chefe', 'Chefe Fictício'), ('adv', 'Advogada Fictícia'), ('fora', 'Sem Aba')): F.gravar(f'perfis/{U[k]}', {'displayName': n, 'photoURL': 'data:image/png;base64,' + 'A' * 5000})
    F.gravar('agTeste_config/geral', {'membros': {U['chefe']: 'admin', U['adv']: 'advogado'}, 'etiquetas': [], 'djenAtualizadoEm': '', 'desligados': []})
    F.gravar('agTeste_clientes/c1', {'nome': 'Cliente Fictício', 'tipo': 'PF', 'doc': '', 'seq': 1}); F.gravar('agTeste_casos/k1', {'titulo': 'Ação Fictícia', 'tipo': 'processo', 'numero': '', 'clientes': ['c1'], 'seq': 1, 'responsavel': U['chefe'], 'etiquetas': [], 'historico': [], 'comentarios': []})
    for i, t, d in ((1, 'Prazo de amanhã', dia(1)), (2, 'Prazo do ano novo', f'{ano}-03-10'), (3, 'Atrasada do ano passado', f'{ano - 1}-12-15')):
        F.gravar(f'agTeste_atividades/a{i}', {'tipo': 'prazo', 'titulo': t, 'descricao': '', 'data': d, 'hora': '', 'responsavel': U['chefe'], 'criadoPor': U['chefe'], 'casoId': 'k1', 'paiId': '', 'concluida': False, 'coluna': 'A Fazer', 'prioridade': 'Baixa', 'etiquetas': [], 'comentarios': [], 'historico': []})
    F.gravar('agTeste_publicacoes/p1', {'djenId': 1, 'fonte': 'DJEN', 'disponibilizacao': dia(0), 'tribunal': 'TJMG', 'numero': '', 'tipoAto': 'Intimação', 'orgao': 'Vara', 'texto': 'Texto fictício', 'status': 'nova'})
    F.subir_site(); URL = F.BASE + '/novo/tools/agenda-teste/index.html'
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 900}, service_workers='block'); F.entrar(ctx, 'chefe@exemplo.test').close()
        def nova(filtro=None):
            pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); pg.add_init_script(ATRASO)
            pg.add_init_script("localStorage.setItem('agendaTestePortal_sub', 'agenda');" + ("localStorage.setItem('agendaTestePortal_filtros', '%s');" % filtro if filtro else "localStorage.removeItem('agendaTestePortal_filtros');"))
            pg.goto(URL); pg.wait_for_selector('#pag .linha', timeout=20000); pg.wait_for_timeout(900); return pg
        fim = lambda pg: (pg.evaluate('window.__solta = 1'), pg.wait_for_function('window.__fbjurParcial === false', timeout=15000), pg.wait_for_timeout(500))
        pg = nova(); tx = pg.text_content('#pag'); ok('Prazo de amanhã' in tx and 'Ação Fictícia' in tx and pg.is_visible('#carga'), 'agenda aparece antes das publicações, com o aviso', tx)
        ok('Prazo do ano novo' in tx and 'Atrasada do ano passado' in tx, 'período padrão mostra o ano novo e as atrasadas do ano passado', pg.inner_text('#f-datas'))
        pg.click('#f-status'); ok(pg.locator('.menu').count() == 1, 'filtro funciona durante a carga'); pg.keyboard.press('Escape'); pg.mouse.click(5, 890)
        pg.locator('[data-chk=a1]').click(); pg.click('#b-novo'); pg.wait_for_timeout(700); ok(F.ler('agTeste_atividades/a1')['concluida'] is False and pg.locator('.fundo-modal').count() == 0, 'concluir e criar esperam: nada é gravado')
        pg.locator('.linha[data-id=a2] .tit').click(); pg.wait_for_timeout(300); ok(pg.locator('#fundo-det').count() == 0, 'abrir espera'); fim(pg)
        ok(not pg.locator('#carga').count() and pg.locator('#fundo-det').count() == 1 and 'Prazo do ano novo' in pg.text_content('#fundo-det'), 'e abre sozinho no fim'); pg.close()
        pg = nova(); pg.click('#subnav [data-sub=publicacoes]'); ok('Carregando publicações' in pg.text_content('#pag'), 'trocar de tela avisa que está carregando', pg.text_content('#pag')); fim(pg); ok('Mostrando 1 publicação' in pg.text_content('#pag'), 'e mostra quando chega', pg.text_content('#pag'))
        pg.click('#subnav [data-sub=agenda]'); pg.locator('[data-chk=a1]').click(); ok(F.ate(lambda: F.ler('agTeste_atividades/a1')['concluida'] is True, 8), 'depois da carga, concluir grava'); ok(len(F.listar('agTeste_clientes')) == 1 and len(F.listar('agTeste_casos')) == 1 and len(F.listar('agTeste_publicacoes')) == 1, 'nada some nem se repete'); pg.close()
        pg = nova('{"ini":"%d-01-01","fim":"%d-12-31","pessoas":["__eu"]}' % (ano - 1, ano - 1)); ok('Prazo do ano novo' in pg.text_content('#pag'), 'período guardado do ano passado passa a incluir este ano', pg.inner_text('#f-datas')); pg.close()
        for quem, t, m in (('adv', 'Agenda', 'advogada com a aba entra'), ('fora', 'ainda não tem acesso', 'sem a aba: aviso de acesso, sem ficar travado')):
            c2 = b.new_context(service_workers='block'); F.entrar(c2, quem + '@exemplo.test').close(); q = c2.new_page(); q.goto(URL); ok(F.esperar(q, "document.querySelector('#pag').innerText.includes('%s')" % t, 15000) and not (quem == 'fora' and q.locator('#carga').count()), m, q.inner_text('#pag')); c2.close()
        b.close()
    ok(not erros, 'sem erro de script', erros); print('\n%s' % ('TUDO CERTO' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'), flush=True); os._exit(1 if falhas else 0)
main()
