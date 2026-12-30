# -*- coding: utf-8 -*-
"""Versão nova: Chat no tema claro (28/12/2026) — no balão vermelho das minhas mensagens a letra era escura e o link dourado.
Teste no emulador com contas e mensagens FICTÍCIAS.

Confere, no tema claro: texto, link, citação (respondendo a), "Encaminhada de" e cartão de documento legíveis no balão
vermelho (contraste >= 4,5:1); a mensagem da outra pessoa continua igual; no tema escuro nada muda. Fotos em FOTOS=<pasta>.

Rodar de tests/:  firebase emulators:exec --only auth,firestore,storage --project demo-portal-func "python funcional/novo_chat_tema_claro.py"
"""
import importlib.util, io, os, re, sys
from playwright.sync_api import sync_playwright

T = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('func', os.path.join(T, 'funcional.py')); F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)
sp = importlib.util.spec_from_file_location('nf', os.path.join(T, 'novo_fotos.py')); NF = importlib.util.module_from_spec(sp); sp.loader.exec_module(NF)
FOTOS = os.environ.get('FOTOS', '')

R = []
def caso(nome, ok, det=''):
    R.append((nome, bool(ok), det)); print(('OK   ' if ok else 'FALHA') + ' ' + nome + ((' — ' + str(det)[:400]) if det and not ok else ''))
    sys.stdout.flush()

def foto(pg, nome):
    if FOTOS:
        os.makedirs(FOTOS, exist_ok=True); pg.screenshot(path=os.path.join(FOTOS, nome + '.png'))

PRONTO = "document.getElementById('app-screen').style.display === 'flex' && !!document.querySelector('#vg-menu .vg-cat')"

# contraste (WCAG) entre a cor do texto de cada peça e o fundo efetivo dela (sobe até achar um fundo que não seja transparente)
MEDIR = r"""(() => {
  const rgb = s => { const m = (s || '').match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
  const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
  const misturar = (cima, baixo) => { const a = cima.length > 3 ? cima[3] : 1; return [0, 1, 2].map(i => cima[i] * a + baixo[i] * (1 - a)); };
  const fundo = el => { const pilha = []; for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if ((c.length > 3 ? c[3] : 1) > 0) { pilha.push(c); if ((c.length > 3 ? c[3] : 1) >= 1) break; } }
    let base = [255, 255, 255]; for (let i = pilha.length - 1; i >= 0; i--) base = misturar(pilha[i], base); return base; };
  const contraste = el => { if (!el) return null; const cs = getComputedStyle(el); let c = rgb(cs.color), op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity);
    const bg = fundo(el); const tx = misturar([c[0], c[1], c[2], (c.length > 3 ? c[3] : 1) * op], bg); const a = lum(tx), b = lum(bg); return Math.round(((Math.max(a, b) + .05) / (Math.min(a, b) + .05)) * 10) / 10; };
  const q = s => document.querySelector(s);
  const own = Array.from(document.querySelectorAll('.msg-row.own .msg-bubble'));
  const texto = own.map(b => b.querySelector(':scope > div:last-child')).filter(Boolean)[0];
  return {
    tema: document.documentElement.getAttribute('data-theme') || 'escuro',
    fundoBalao: getComputedStyle(q('.msg-row.own .msg-bubble')).backgroundColor,
    texto: contraste(texto), link: contraste(q('.msg-row.own .msg-link')),
    citAutor: contraste(q('.msg-row.own .msg-quote .autor')), citResumo: contraste(q('.msg-row.own .msg-quote .resumo')),
    encaminhada: contraste(q('.msg-row.own .msg-fwd-label')), docNome: contraste(q('.msg-row.own .msg-doc .nome')), docTam: contraste(q('.msg-row.own .msg-doc .tamanho')),
    outro: contraste(q('.msg-row.other .msg-bubble > div:last-child')),
    corOwn: getComputedStyle(q('.msg-row.own .msg-bubble')).color, corLink: getComputedStyle(q('.msg-row.own .msg-link')).color,
    corOutro: getComputedStyle(q('.msg-row.other .msg-bubble')).color, n: own.length };
})()"""


def quadro_chat(pg, ms=30000):
    for _ in range(ms // 250):
        for f in pg.frames:
            if '/tools/chat/' in f.url:
                try:
                    if f.evaluate("typeof window.__abrirConversaPorId === 'function'"): return f
                except Exception: pass
        pg.wait_for_timeout(250)
    return None


def main():
    site = F.subir_site()
    erros = []
    try:
        with sync_playwright() as p:
            U = NF.preparar()
            a, m = U['admin'], U['membro']
            ts = lambda s: {'__ts__': '2026-12-28T%s:00Z' % s}
            F.gravar('conversas/cv-claro', {'participantes': [a, m], 'tipo': 'individual', 'criadoPor': a, 'criadoEm': ts('12:00'),
                                            'ultimaMensagemEm': ts('12:06'), 'ultimaMensagemPreview': 'ok', 'ultimaMensagemAutor': a, 'naoLidoPor': {a: 0, m: 0}})
            msgs = [
                ('m1', m, {'tipo': 'texto', 'texto': 'Sugestão fictícia: trocar o tipo de documento por um campo livre.'}),
                ('m2', a, {'tipo': 'texto', 'texto': 'Vou ajustar'}),
                ('m3', a, {'tipo': 'texto', 'texto': 'https://exemplo.test/pasta/arquivos-ficticios'}),
                ('m4', a, {'tipo': 'texto', 'texto': 'Coloca nessa pasta os documentos fictícios, por favor.',
                           'respondendoA': {'mensagemId': 'm1', 'autorNome': 'Membro Fictício', 'resumo': 'Sugestão fictícia: trocar o tipo de documento'}}),
                ('m5', a, {'tipo': 'texto', 'texto': 'Mensagem encaminhada de teste.', 'encaminhada': True, 'encaminhadaDeAutorNome': 'Pessoa Fictícia'}),
                ('m6', a, {'tipo': 'documento', 'documentoUrl': 'https://exemplo.test/doc-ficticio.pdf', 'documentoNome': 'documento-ficticio.pdf', 'documentoTamanho': 123456}),
            ]
            for i, (mid, autor, d) in enumerate(msgs):
                F.gravar('conversas/cv-claro/mensagens/' + mid, dict(d, autorUid=autor, criadoEm=ts('12:0%d' % (i + 1)), lidoPor=[a, m]))

            b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
            ctx = F.novo_contexto(b)
            ctx.route(re.compile(r'https://[^/]*workers\.dev/.*'), lambda r: r.abort())
            ctx.route(re.compile(r'https://exemplo\.test/.*'), lambda r: r.abort())
            # o servidor de teste (HTTP/1.1) aceita só 6 conexões por endereço; estas ferramentas abrem sozinhas e não entram aqui
            ctx.route(re.compile(r'.*/tools/(condominios|documentos|gestao)/index\.html.*'),
                      lambda r: r.fulfill(status=200, content_type='text/html; charset=utf-8', body='<!DOCTYPE html><html><body></body></html>'))
            pg = F.entrar(ctx, 'admin@exemplo.test')
            pg.on('pageerror', lambda e: erros.append(str(e)))
            F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 30000)
            pg.set_viewport_size({'width': 1440, 'height': 900})
            pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, PRONTO, 30000); pg.wait_for_timeout(2000)
            try: F.fechar_lembrete_diretoria(pg, 2500)
            except Exception: pass

            pg.evaluate("window.__fbPortal.selectTab('chat')")
            fc = quadro_chat(pg)
            caso('Chat abre na versão nova', fc is not None)
            fc.evaluate("(id) => window.__abrirConversaPorId(id)", 'cv-claro')
            try: fc.wait_for_selector('.msg-row.own .msg-doc', timeout=20000)
            except Exception:
                print('DIAG chat:', fc.evaluate("({ linhas: document.querySelectorAll('.msg-row').length, convs: Array.from(document.querySelectorAll('[data-conv-id]')).map(e => e.dataset.convId).slice(0, 8), corpo: document.body.innerText.slice(0, 600) })"))
                print('DIAG msgs:', len(F.listar('conversas/cv-claro/mensagens')), F.ler('conversas/cv-claro'))
                raise
            pg.wait_for_timeout(1200)

            # ---------- tema escuro (antes de trocar): referência do que não pode mudar
            esc = fc.evaluate(MEDIR)
            caso('tema escuro: texto das minhas mensagens com a mesma cor da mensagem da outra pessoa (sem mudança)', esc['tema'] != 'light' and esc['corOwn'] == esc['corOutro'], esc)
            caso('tema escuro: tudo legível no balão vinho (contraste >= 4,5)', all((esc[k] or 0) >= 4.5 for k in ('texto', 'link', 'citAutor', 'citResumo', 'encaminhada', 'docNome', 'docTam')), esc)
            foto(pg, 'chat-01-escuro')

            # ---------- tema claro
            if pg.evaluate("document.documentElement.getAttribute('data-theme')") != 'light':
                pg.evaluate("window.__fbTrocarTema()")
            F.esperar(fc, "document.documentElement.getAttribute('data-theme') === 'light'", 8000); pg.wait_for_timeout(1500)
            cl = fc.evaluate(MEDIR)
            caso('tema claro aplicado dentro do Chat', cl['tema'] == 'light', cl['tema'])
            caso('tema claro: texto no balão vermelho legível (contraste >= 4,5)', (cl['texto'] or 0) >= 4.5, cl)
            caso('tema claro: link no balão vermelho legível (contraste >= 4,5)', (cl['link'] or 0) >= 4.5, cl)
            caso('tema claro: "respondendo a" (nome e resumo) legível', (cl['citAutor'] or 0) >= 4.5 and (cl['citResumo'] or 0) >= 4.5, cl)
            caso('tema claro: "Encaminhada de" legível', (cl['encaminhada'] or 0) >= 4.5, cl)
            caso('tema claro: cartão do documento legível (nome e tamanho)', (cl['docNome'] or 0) >= 4.5 and (cl['docTam'] or 0) >= 4.5, cl)
            caso('tema claro: mensagem da outra pessoa continua legível', (cl['outro'] or 0) >= 4.5, cl)
            caso('balão vinho escuro nos dois temas (v444)', cl['fundoBalao'] == esc['fundoBalao'] == 'rgb(74, 18, 32)', [esc['fundoBalao'], cl['fundoBalao']])
            foto(pg, 'chat-02-claro')

            # ---------- volta ao escuro: igual ao começo
            pg.evaluate("window.__fbTrocarTema()")
            F.esperar(fc, "document.documentElement.getAttribute('data-theme') !== 'light'", 8000); pg.wait_for_timeout(1500)
            e2 = fc.evaluate(MEDIR)
            caso('de volta ao escuro: cores iguais às de antes', e2['corOwn'] == esc['corOwn'] and e2['corLink'] == esc['corLink'], [esc['corOwn'], e2['corOwn'], esc['corLink'], e2['corLink']])

            caso('sem erros de script', not erros, erros[:5])
            b.close()
    finally:
        try: site.shutdown()
        except Exception: pass
    falhas = [r for r in R if not r[1]]
    print('%d/%d' % (len(R) - len(falhas), len(R)))
    sys.exit(1 if falhas else 0)


if __name__ == '__main__':
    main()
