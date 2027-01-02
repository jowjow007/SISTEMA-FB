# -*- coding: utf-8 -*-
"""App no celular: os botões das telas internas fazem o que dizem (voltar, pílulas, folhas, responder, enviar…), a tela larga volta ao normal
e o computador não recebe nada. Usa os dados de novo_celular_telas.py (emuladores ligados). PARTE=1..4 roda só um bloco."""
import os, subprocess, sys
import novo_celular_telas as N
from playwright.sync_api import sync_playwright
F, C, t, ok = N.F, N.C, N.t, N.ok
topo = lambda pg: pg.evaluate("document.getElementById('mfb-t').textContent")
volta = lambda pg: (pg.evaluate("document.getElementById('mfb-voltar').click()"), pg.wait_for_timeout(700))
acao = lambda pg, rot: (pg.evaluate("r => { const b = [...document.querySelectorAll('#mfb-acoes button')].find(x => x.getAttribute('aria-label').includes(r)); if (!b) throw Error('sem ação ' + r); b.click(); }", rot), pg.wait_for_timeout(500))
folha = lambda pg: pg.evaluate("[...document.querySelectorAll('#mfb-avisos.on [data-f]')].map(b => b.textContent.trim())")
def opcao(pg, rot): pg.evaluate("r => { const b = [...document.querySelectorAll('#mfb-avisos.on [data-f]')].find(x => x.textContent.includes(r)); if (!b) throw Error('sem opção ' + r); b.click(); }", rot); pg.wait_for_timeout(700)
def pil(q, rot): q.evaluate("r => { const b = [...document.querySelectorAll('.mfb-pil button')].find(x => x.textContent.startsWith(r)); if (!b) throw Error('sem pílula ' + r); b.click(); }", rot); q.page.wait_for_timeout(600)

def p1(pg):
    q = N.x_validacoes(pg); pil(q, 'Concluídas'); t('validações: pílula troca a lista', q.evaluate("document.querySelector('.mfb-pil [aria-pressed=true]').textContent").startswith('Concl')); pil(q, 'Com você')
    N.toca(q, '.val .mfb-bt.pri', 1200); t('validações: Responder abre e foca a caixa', q.evaluate("!!document.activeElement.dataset.resp && document.activeElement.getBoundingClientRect().height > 20"))
    acao(pg, 'Pesquisar'); t('validações: lupa mostra o campo', q.evaluate("document.getElementById('busca').offsetHeight > 30"))
    acao(pg, 'Mais'); t('validações: ⋮ com opções', len(folha(pg)) > 0, folha(pg)); pg.keyboard.press('Escape')
    q = N.x_emails(pg); n = q.evaluate("document.querySelectorAll('#lista .mail').length"); q.evaluate("document.querySelector('.mail .mfb-cab').click()"); t('e-mails: toque abre o trecho', q.evaluate("document.querySelector('.mail.aberta .trecho').offsetHeight > 10"))
    N.toca(q, '.mail .mfb-dupla .mfb-bt:nth-child(2)'); t('e-mails: Enviar para mostra as pessoas', len(folha(pg)) > 0, folha(pg)); pg.evaluate("document.querySelector('#mfb-avisos').classList.remove('on')")
    N.toca(q, '.mail .mfb-dupla .mfb-bt', 1500); t('e-mails: Respondido pede a confirmação de sempre', q.evaluate("[...document.querySelectorAll('.modal,[role=dialog],dialog')].some(e => e.offsetHeight > 100)")); N.foto(pg, 'a-modal'); q.evaluate("[...document.querySelectorAll('button')].find(b => b.offsetHeight && /Cancelar/.test(b.textContent)).click()"); pg.wait_for_timeout(300)
    acao(pg, 'Mais'); l = folha(pg); t('e-mails: ⋮ com caixas e lote', any('caixas' in x for x in l) and any('Responsável' in x for x in l), l)

def p2(pg):
    q = N.x_resposta(pg); N.toca(q, '.msg-row.other .mfb-bt:nth-child(2)', 2500); t('assistente: Enviar no chat abre o Chat', topo(pg) == 'Chat', topo(pg))
    c = N.quadro(pg, 'chat'); N.toca(c, '.conv-item[data-id=celConv0]', 1500); t('assistente: o texto chega ao campo da conversa', 'fase de defesa' in c.evaluate("document.getElementById('composer-input').value")); volta(pg); t('conversa: voltar leva à lista', topo(pg) == 'Chat', topo(pg))
    q = N.x_assistente(pg); N.toca(q, '#msg-empty .mfb-li') if q.evaluate("!!document.querySelector('#msg-empty .mfb-li') && document.querySelector('#msg-empty').offsetHeight > 0") else None
    q = N.x_perfil(pg); N.toca(q, '[data-p=te]', 1500); t('perfil: tema escuro liga', pg.evaluate("document.documentElement.getAttribute('data-theme')") != 'light'); N.toca(q, '[data-p=te]', 1500); t('perfil: e desliga', pg.evaluate("document.documentElement.getAttribute('data-theme')") == 'light')
    N.toca(q, '[data-p=ed]'); t('perfil: editar mostra o formulário', topo(pg) == 'Editar perfil' and q.evaluate("document.getElementById('nome-input').offsetHeight > 20")); volta(pg); t('perfil: voltar', topo(pg) == 'Meu perfil', topo(pg))
    N.x_menu(pg); pg.fill('#drawer-global-search', 'arquivos'); pg.wait_for_timeout(700); t('menu: pesquisa mostra os resultados', pg.evaluate("document.getElementById('mfb-areas').offsetHeight === 0 && [...document.querySelectorAll('#vg-menu .tab-btn')].some(b => b.offsetHeight > 20 && /Arquivos/.test(b.textContent))")); pg.fill('#drawer-global-search', ''); pg.wait_for_timeout(500)
    pg.evaluate("[...document.querySelectorAll('#mfb-areas .mfb-li')].find(b => /^Jur/.test(b.querySelector('b').textContent)).click()"); pg.wait_for_timeout(400); pg.evaluate("document.getElementById('mfb-menu-volta').click()"); pg.wait_for_timeout(300); t('menu: voltar da área', pg.evaluate("document.querySelector('#mfb-menu-cab h2').textContent") == 'Menu')
    pg.evaluate("[...document.querySelectorAll('#mfb-areas .mfb-li')].find(b => /^Jur/.test(b.querySelector('b').textContent)).click()"); pg.wait_for_timeout(400); pg.evaluate("[...document.querySelectorAll('#mfb-areas .mfb-li')].find(b => /^Valida/.test(b.querySelector('b').textContent)).click()"); pg.wait_for_timeout(2500); t('menu: item da área abre a tela', topo(pg) == 'Validações', topo(pg))

def p3(pg):
    q = N.x_condominios(pg); q.evaluate("document.querySelector('.mfb-hub input').value = 'exemplo'; document.querySelector('.mfb-hub input').dispatchEvent(new Event('input'))"); t('condomínios: pesquisa filtra', q.evaluate("[...document.querySelectorAll('.mfb-hub [data-i]')].filter(b => b.offsetHeight).length") == 1)
    N.toca(q, '.mfb-hub [data-i="1"]', 1000); t('condomínios: abre a ficha', topo(pg) == 'Condomínio Exemplo', topo(pg)); pil(q, 'Convenção'); t('condomínios: pílula da ficha', q.evaluate("document.querySelector('#mfb-pil-s [aria-pressed=true]').textContent").startswith('Conven')); volta(pg); t('condomínios: volta à lista', topo(pg) == 'Condomínios', topo(pg))
    N.toca(q, '[data-h=notificacao]', 1200); t('condomínios: Gerar notificação', topo(pg) == 'Notificações', topo(pg)); volta(pg); t('condomínios: volta da notificação', topo(pg) == 'Condomínios', topo(pg))
    N.toca(q, '[data-h=sessoes]', 3000); t('condomínios: Sessões abre a ferramenta', topo(pg) == 'Sessões de julgamento', topo(pg)); volta(pg); pg.wait_for_timeout(2500); t('condomínios: volta das Sessões', topo(pg) == 'Condomínios', topo(pg))
    q = N.x_sessoes(pg); pil(q, 'Julgados'); t('sessões: Julgados mostra só os julgados', q.evaluate("[...document.querySelectorAll('.card-oc')].filter(c => c.offsetHeight).length") == 1); pil(q, 'Todos'); t('sessões: Todos mostra', q.evaluate("[...document.querySelectorAll('.card-oc')].filter(c => c.offsetHeight).length") == 3)
    N.toca(q, '#mfb-condo'); t('sessões: trocar de condomínio', len(folha(pg)) > 1, folha(pg)); pg.evaluate("document.querySelector('#mfb-avisos').classList.remove('on')"); N.toca(q, '[data-recurso]'); pil(q, 'Provas'); t('sessões: passo Provas', q.evaluate("document.querySelector('#mfb-pil-p [aria-pressed=true]').textContent") == 'Provas'); acao(pg, 'Mais'); t('recurso: ⋮', len(folha(pg)) > 1, folha(pg)); pg.evaluate("document.querySelector('#mfb-avisos').classList.remove('on')"); volta(pg); t('sessões: volta à lista', topo(pg) == 'Sessões de julgamento', topo(pg))

def p4(pg):
    q = N.x_arquivos(pg); q.click('#busca-geral'); q.type('#busca-geral', 'exemplo b'); pg.wait_for_timeout(900); t('arquivos: a busca sugere a pasta', q.evaluate("(() => { const s = document.getElementById('sugest'), r = s.getBoundingClientRect(); return r.height > 30 && r.left >= 8 && r.right <= innerWidth && /Exemplo B/.test(s.textContent) })()")); N.foto(pg, 'a-busca'); q.fill('#busca-geral', ''); pg.wait_for_timeout(500); t('arquivos: abre nas pastas, sem os recentes', topo(pg) == 'Arquivos' and q.evaluate("document.getElementById('principal').offsetHeight === 0 && document.querySelector('#lista-cli .cli').offsetHeight > 20")); N.foto(pg, 'a-pastas'); pil(q, 'Recentes'); pg.wait_for_timeout(900); t('arquivos: Recentes a um toque', topo(pg) == 'Recentes' and q.evaluate("[...document.querySelectorAll('.arq')].filter(a => a.offsetHeight > 20).length > 0"), topo(pg)); N.foto(pg, 'a-recentes'); volta(pg); t('arquivos: voltar às pastas', topo(pg) == 'Arquivos', topo(pg)); pil(q, 'Condomínios'); pil(q, 'Todos')
    N.toca(q, '#lista-cli .cli', 1500); t('arquivos: abre a pasta do cliente', topo(pg).startswith('Cliente'), topo(pg)); N.toca(q, '#principal .pasta', 900); t('arquivos: abre a subpasta', topo(pg) == 'Documentos', topo(pg)); volta(pg); t('arquivos: voltar sobe um nível', topo(pg).startswith('Cliente'), topo(pg)); acao(pg, 'Mais'); t('arquivos: ⋮ com filtros e links', any('filtros' in x for x in folha(pg)) and any('Links' in x for x in folha(pg)), folha(pg)); opcao(pg, 'filtros'); t('arquivos: filtros aparecem', q.evaluate("document.querySelector('#principal .filtros').offsetHeight > 20")); volta(pg); t('arquivos: volta ao início', topo(pg) == 'Arquivos', topo(pg))
    acao(pg, 'Novo'); t('arquivos: + pergunta a pasta', len(folha(pg)) > 2, folha(pg)); pg.evaluate("document.querySelector('#mfb-avisos').classList.remove('on')")
    q = N.x_codigos(pg); t('códigos: anel com os segundos', q.evaluate("/^\\d+$/.test(document.querySelector('.mfb-ver .mfb-aro b').textContent)")); pil(q, 'Registro'); t('códigos: aba Registro', q.evaluate("!document.getElementById('p-registro').hidden")); pil(q, 'Códigos')
    q = N.x_emails(pg); pg.set_viewport_size({'width': 1280, 'height': 800}); pg.wait_for_timeout(1200); t('tela larga: nada do celular sobra', pg.evaluate("![...document.querySelectorAll('#mfb-nav,#mfb-topo,#mfb-areas,#mfb-menu-cab')].some(e => e.offsetHeight)") and q.evaluate("![...document.querySelectorAll('[id^=mfb-],[class^=mfb-]')].some(e => e.offsetHeight) && document.querySelector('#abas').offsetHeight > 0 || 'sobrou: ' + [...document.querySelectorAll('[id^=mfb-],[class^=mfb-]')].filter(e => e.offsetHeight).map(e => e.id || e.className).slice(0, 5)") is True); N.foto(pg, 'a-largo')
    pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(1200); t('volta ao celular: cartões de novo', q.evaluate("document.querySelectorAll('.mail .mfb-cab').length > 0 && document.querySelectorAll('.mail .mfb-cab').length === document.querySelectorAll('#lista .mail').length"))

if __name__ == '__main__':
    parte = os.environ.get('PARTE')
    if not parte:
        N.dados(N.NF.preparar()); ps = []
        for par in ((1, 2), (3, 4)):   # duas por vez: quatro juntas derrubavam o login do servidor de teste
            ps += [subprocess.Popen([sys.executable, os.path.abspath(__file__)], env=dict(os.environ, PARTE=str(i), SITE_PORTA=str(int(os.environ.get('SITE_PORTA', '8766')) + i))) for i in par]
            [x.wait() for x in ps]
        pass
        sys.exit(max(p.wait() for p in ps))
    F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); ctx, pg, erros = C.abrir(b, 'admin@exemplo.test', 'light'); ctx.route('https://portal-fb-codigos.jowjow07.workers.dev/**', N.servidor_codigos)
        try: globals()['p' + parte](pg)
        except Exception as e: t('parte %s chegou ao fim' % parte, False, str(e).split('\n')[0]); N.foto(pg, 'a-erro-' + parte)
        t('parte %s sem erro de script' % parte, not erros, erros); b.close()
    print('PARTE %s: %d ok, %d falha(s)' % (parte, ok[0], ok[1]), flush=True); sys.exit(1 if ok[1] else 0)
