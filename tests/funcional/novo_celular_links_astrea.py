# -*- coding: utf-8 -*-
"""App no celular: link do Astrea num comentário abre a tarefa, o prazo ou o processo dentro do portal (v473+). Dados fictícios.
Uso: como novo_celular_telas.py, com "py -3 funcional/novo_celular_links_astrea.py" """
import importlib.util, os, sys
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('tl', os.path.join(AQUI, 'novo_celular_telas.py')); T = importlib.util.module_from_spec(spec); spec.loader.exec_module(T); C, F, NF = T.C, T.F, T.NF
LK = 'https://astrea.net.br/#/main/workspace/%5B,%5D/calendar-event/'
U = NF.preparar(); T.dados(U); eu = U['admin']
at0 = F.ler('agTeste_atividades/tela0')
F.gravar('agTeste_atividades/tela3', dict(F.ler('agTeste_atividades/tela3'), titulo='Tarefa de destino', astreaId='799002'))
F.gravar('agTeste_atividades/velha', dict(at0, seq=777, titulo='Prazo antigo de destino', data='2025-03-01', concluida=True, concluidaEm='2025-03-01T12:00:00Z', astreaId='799001', comentarios=[], checklist=[]))
F.gravar('agTeste_casos/cs2', dict(F.ler('agTeste_casos/cs2'), astreaId='600001'))
F.gravar('agTeste_atividades/tela0', dict(at0, seq=12, comentarios=[{'id': 'm1', 'uid': eu, 'em': T.iso() + 'T12:00:00Z', 'astrea': True,
    'txt': f'PRAZO PARA VERIFICAÇÃO DE RETORNO: {LK}799001/DEADLINE'}, {'id': 'm2', 'uid': eu, 'em': T.iso() + 'T12:01:00Z', 'txt': f'Tarefa {LK}799002/TASK e pasta https://astrea.net.br/#/main/folders/detail/600001'}]))
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx, pg, erros = C.abrir(b, 'admin@exemplo.test', 'light'); paginas = []
    ctx.on('page', lambda x: paginas.append(x.url))
    q = T.x_agenda(pg)
    for cod, alvo, tit in (('799001', '#fundo-det', 'Prazo antigo de destino'), ('799002', '#fundo-det', 'Tarefa de destino'), ('600001', '#fundo-caso', 'Prc-3')):
        q.evaluate("(function(){ document.querySelectorAll('#fundo-det, #fundo-caso').forEach(function(x){ x.remove(); }); var l = document.createElement('a'); l.href = '?agenda=tela0'; document.body.appendChild(l); l.click(); l.remove(); })()"); pg.wait_for_timeout(900)
        l = q.locator(f'.mfb-cm a[href*="/{cod}"]'); l.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
        if cod == '799001': C.t('número no alto da atividade (v474)', 'prz-12' in q.inner_text('#fundo-det').lower()); q.evaluate("document.querySelector('#fundo-det').scrollTop = 0"); C.foto(pg, 'num-cel'); l.scroll_into_view_if_needed(); pg.wait_for_timeout(200)
        l.tap(); pg.wait_for_timeout(1800); C.foto(pg, 'lk-' + cod)
        x = q.query_selector(alvo); C.t('toque no link %s abre no portal' % cod, bool(x) and tit in x.inner_text(), x.inner_text()[:120] if x else 'nada abriu')
        if x: C.t('  e fica à vista', q.evaluate("s => { const e = document.querySelector(s), m = document.elementFromPoint(innerWidth / 2, 200); return !!m && e.contains(m); }", alvo))
    q.evaluate("(function(){ document.querySelectorAll('#fundo-det, #fundo-caso').forEach(function(x){ x.remove(); }); __fbjur.render(); })()"); pg.wait_for_timeout(500)
    C.t('número na lista', 'prz-12' in q.inner_text('#pag').lower()); C.foto(pg, 'num-cel-lista')
    q.evaluate("(function(){ __fbjurCel.topo().acoes[0].fn(); })()"); pg.wait_for_timeout(400); q.fill('#mfb-q', 'prz 777'); pg.wait_for_timeout(1800)
    C.t('busca pelo número acha o prazo antigo', [x.get_attribute('data-mat') for x in q.query_selector_all('[data-mat]')] == ['velha'], q.inner_text('#pag')[:200]); C.foto(pg, 'num-cel-busca')
    C.t('nada abriu fora do portal', not paginas, paginas); C.t('sem erro de script', not erros, erros); b.close()
print('\nRESULTADO: %d ok, %d falha(s)' % tuple(C.ok), flush=True); sys.exit(1 if C.ok[1] else 0)
