# -*- coding: utf-8 -*-
"""Menu do /novo/ (01/01/2027): Pessoas dentro de Equipe; Todas as páginas e Sistemas em Aprender; Configurações sai da lateral e
Senhas vira ícone no topo, ao lado de Sistemas liberados. Padrão e organização salva antes. Dados fictícios (emulador)."""
import importlib.util, io, json, os, sys
T = os.path.dirname(os.path.abspath(__file__))
def carregar(n, f):
    s = importlib.util.spec_from_file_location(n, os.path.join(T, f)); m = importlib.util.module_from_spec(s); s.loader.exec_module(m); return m
F = carregar('func', 'funcional.py'); M = carregar('ms', 'novo_menu_superior.py')
from playwright.sync_api import sync_playwright
R = []; FOTOS = os.environ.get('FOTOS', ''); PAPEL = os.environ.get('PAPEL', '')
def caso(n, ok, det=''):
    R.append(bool(ok)); print(('OK   ' if ok else 'FALHA') + ' ' + n + ('' if ok else ' — ' + json.dumps(det, ensure_ascii=False, default=str)[:700]), flush=True)
def foto(pg, n):
    if FOTOS: pg.screenshot(path=os.path.join(FOTOS, n + '.png'))
MENU = """() => { const c = window.__fbMenuCfg.config(), r = {}, n = x => x.fixo ? 'fixo:' + x.fixo : x.admin ? 'admin' : x.f + (x.d ? '|' + x.d : '');
  r.areas = {}; r.soltos = {}; c.menu.forEach(g => { r.soltos[g.rot] = g.itens.filter(x => !x.area).map(n); g.itens.filter(x => x.area).forEach(a => r.areas[a.rot] = a.itens.map(n)); });
  r.dir = c.topoDir.map(x => x.botao || n(x)); r.fixos = c.fixos; return r; }"""
TOPO = """() => { const w = document.getElementById('user-menu-wrap'), v = e => e && e.getClientRects().length > 0; const x = e => e.getBoundingClientRect();
  const s = w.querySelector(':scope > .vg-topo-atalho[data-vg-dest="senhas"]'), l = document.getElementById('sistemas-status-btn');
  const todos = [...w.children].filter(e => v(e) && !/dropdown/.test(e.className)).sort((a, b) => x(a).left - x(b).left);
  return { ve: !!v(s), titulo: s && s.title, vizinho: todos.indexOf(s) === todos.indexOf(l) + 1, linha: s && l ? Math.abs(x(s).top + x(s).height / 2 - x(l).top - x(l).height / 2) : -1,
    lateral: [...document.querySelectorAll('#tabstrip .vg-promo[data-vg-dest="senhas"]')].some(v) }; }"""
AREAS = """() => { const r = {}; document.querySelectorAll('#vg-menu .rt-area').forEach(a => { if (a.style.display === 'none') return;
  r[a.querySelector('.rt-area-cab span').textContent] = [...a.querySelectorAll('.rt-subs .tab-btn, .rt-subs .vg-fixo-proxy')].filter(b => b.style.display !== 'none').map(b => b.querySelector(':scope > span').textContent.trim()); }); return r; }"""
ANTIGA = """{ versao: 3, fixos: 2, menu: [
  { id: 'rotina', rot: 'Rotina', itens: [{ fixo: 'inicio' }, { f: 'chat' }, { f: 'documentos' }] },
  { id: 'escritorio', rot: 'Escritório', itens: [{ area: 'gente', rot: 'Equipe', ic: 'users-round', itens: [{ f: 'organograma', rot: 'Quem é quem' }] }, { f: 'aniversariantes' },
    { area: 'config', rot: 'Configurações', ic: 'settings-2', itens: [{ f: 'gestao', d: 'senhas', rot: 'Senhas' }] },
    { area: 'pessoas', rot: 'Pessoas', ic: 'id-card', itens: [{ f: 'gestao', d: 'colaboradores', rot: 'Colaboradores' }, { f: 'gestao', d: 'rescisao', rot: 'Rescisões' }] },
    { f: 'sistemas' }, { area: 'aprender', rot: 'Aprender', ic: 'graduation-cap', itens: [{ f: 'treinamentos' }, { f: 'noticias' }] }] },
  { id: 'adm', rot: 'Administração', itens: [{ admin: true, rot: 'Administração' }, { fixo: 'paginas' }] }],
  topo: [{ botao: 'tema' }, { botao: 'busca' }, { f: 'fb-sac' }], topoDir: [{ botao: 'sistemas' }, { botao: 'comunicados' }, { botao: 'engrenagem' }, { botao: 'perfil-foto' }], engrenagem: [{ botao: 'sair' }], tirados: [], inativos: [{ f: 'calculadoras' }] }"""
def papel(pg, n):
    if not PAPEL: return
    css = io.open(PAPEL, encoding='utf-8').read()
    for passo in ('atual', 'papel'):
        if passo == 'papel':
            for f in pg.frames:
                try: f.add_style_tag(content=css)
                except Exception: pass
        pg.wait_for_timeout(700); foto(pg, 'tela_%s_%s' % (n, passo))
def fotos_papel(pg):   # só fotos de comparação: PAPEL=<arquivo css>
    pg.mouse.move(5, 5); pg.evaluate("document.querySelector('#tabstrip .vg-home').click()"); pg.wait_for_timeout(3000); papel(pg, 'inicio')
    for pasta, d in (('agenda-teste', ''), ('treinamentos', ''), ('documentos', 'procuracao')):
        M.recarregar(pg); M.ir(pg, pasta, d); pg.wait_for_timeout(6000); papel(pg, pasta)
def main():
    with sync_playwright() as p:
        U, b, ctx, pg = M.abrir_portal(p)
        F.esperar(pg, "!!document.querySelector('.vg-topo-atalho[data-vg-dest=\"senhas\"]:not([hidden])')", 60000); pg.wait_for_timeout(1500)
        if PAPEL: fotos_papel(pg); b.close(); return 0
        r = pg.evaluate(MENU)
        caso('padrão: Equipe reúne Colaboradores, Rescisões e Aniversariantes; Pessoas saiu', r['areas'].get('Equipe') == ['organograma', 'gestao|colaboradores', 'gestao|rescisao', 'aniversariantes'] and 'Pessoas' not in r['areas'], r)
        caso('padrão: Todas as páginas e Sistemas dentro de Aprender', r['areas'].get('Aprender', [])[-2:] == ['fixo:paginas', 'sistemas'], r)
        caso('padrão: Configurações saiu', 'Configurações' not in r['areas'], r)
        t = pg.evaluate(TOPO); caso('topo: ícone Senhas à vista, logo depois de Sistemas liberados e alinhado; fora da lateral', t['ve'] and t['vizinho'] and 0 <= t['linha'] <= 2 and not t['lateral'], t)
        a = pg.evaluate(AREAS); caso('lateral: Equipe e Aprender com as páginas novas', 'Aniversariantes' in a.get('Equipe', []) and 'Colaboradores' in a.get('Equipe', []) and 'Todas as páginas' in a.get('Aprender', []), a)
        pg.evaluate("document.querySelectorAll('.rt-area').forEach(a => { if (/Equipe|Aprender/.test(a.textContent) && !a.classList.contains('aberta')) a.querySelector('.rt-area-seta').click(); })"); pg.wait_for_timeout(900)
        pg.evaluate("document.querySelector('.rt-area[data-area=aprender]').scrollIntoView({block:'end'})"); foto(pg, '1_menu')
        pg.click('#user-menu-wrap > .vg-topo-atalho[data-vg-dest="senhas"]'); pg.wait_for_timeout(3500)
        s = pg.evaluate("() => ({ tit: document.getElementById('gl-cab-tit').textContent, h: location.hash, ativos: [...document.querySelectorAll('#vg-menu .tab-btn.active')].filter(b => b.getClientRects().length).map(b => b.textContent.trim()) })")
        caso('o ícone abre Senhas (e nenhuma outra página fica acesa)', s['tit'] == 'Senhas' and s['h'].endswith('/senhas') and not s['ativos'], s); foto(pg, '2_senhas')
        M.lateral(pg, 'organograma'); ok = M.ate(pg, "L.l1.length >= 3 && L.l1.join().includes('Aniversariantes')"); caso('Equipe: a barra de cima mostra as páginas juntas', ok, pg.evaluate(M.LER)); foto(pg, '3_equipe')
        M.clicar(pg, 'Aniversariantes'); caso('Equipe › Aniversariantes abre', M.ate(pg, "L.l1.includes('Aniversariantes*')"), pg.evaluate(M.LER))
        M.lateral(pg, 'treinamentos'); ok = M.ate(pg, "L.l1.includes('Todas as páginas')"); caso('Aprender: Todas as páginas aparece na barra de cima', ok, pg.evaluate(M.LER)); foto(pg, '4_aprender')
        M.clicar(pg, 'Todas as páginas'); pg.wait_for_timeout(900)
        m = pg.evaluate("() => ({ on: document.getElementById('pt-mapa').classList.contains('on'), senhas: [...document.querySelectorAll('#pt-mapa .pt-pag')].filter(x => x.dataset.k === 'gestao|senhas').length })")
        caso('Todas as páginas abre, com Senhas na lista uma vez', m['on'] and m['senhas'] == 1, m)
        pg.click('#pt-mapa-fechar')
        # celular: sem ícone no topo, Senhas continua no menu
        pg.set_viewport_size({'width': 390, 'height': 844}); pg.wait_for_timeout(1200)
        cel = pg.evaluate("() => { const b = document.querySelector('#vg-menu .vg-promo[data-vg-dest=\"senhas\"]'); return !!b && getComputedStyle(b).display !== 'none' && getComputedStyle(b.closest('.vg-linha') || b).display !== 'none' && b.style.display !== 'none'; }")
        caso('celular: Senhas continua no menu', cel); pg.set_viewport_size({'width': 1536, 'height': 864}); pg.wait_for_timeout(900)
        # organização salva antes
        F.sdk(pg, "await firebase.firestore().collection('configPortal').doc('menuNovo').set(" + ANTIGA + ");")
        F.esperar(pg, "window.__fbMenuCfg.config().menu.length === 3", 15000); pg.wait_for_timeout(2500); r = pg.evaluate(MENU)
        caso('salva antes: Equipe recebe Pessoas, com o nome que a pessoa deu, e Aniversariantes no fim', r['areas'].get('Equipe') == ['organograma', 'gestao|colaboradores', 'gestao|rescisao', 'aniversariantes'] and 'Pessoas' not in r['areas'] and r['soltos']['Escritório'] == [], r)
        caso('salva antes: Aprender recebe Todas as páginas e Sistemas', r['areas'].get('Aprender') == ['treinamentos', 'noticias', 'fixo:paginas', 'sistemas'], r)
        caso('salva antes: Configurações (só com Senhas) some; o resto do topo fica igual', 'Configurações' not in r['areas'] and r['dir'] == ['sistemas', 'gestao|senhas', 'comunicados', 'mencoes', 'globo', 'engrenagem', 'perfil-foto'], r)
        caso('salva antes: aba inativa continua inativa', pg.evaluate("window.__fbMenuCfg.inativa('calculadoras')"))
        t = pg.evaluate(TOPO); caso('salva antes: ícone Senhas ao lado de Sistemas liberados', t['ve'] and t['vizinho'] and not t['lateral'], t)
        # o que o administrador mudar depois fica como ele deixou
        F.sdk(pg, "const c = window.__fbMenuCfg.config(); c.topoDir = c.topoDir.filter(x => x.d !== 'senhas'); c.menu[1].itens.push({ area: 'config', rot: 'Configurações', ic: 'settings-2', itens: [{ f: 'gestao', d: 'senhas', rot: 'Senhas' }] }); await window.__fbMenuCfg.salvar(c);")
        M.recarregar(pg); pg.wait_for_timeout(2000); r = pg.evaluate(MENU)
        caso('depois de salvo, a mudança do administrador vale e não é desfeita', r['areas'].get('Configurações') == ['gestao|senhas'] and 'gestao|senhas' not in r['dir'] and r['fixos'] == 3, r)
        # quem não tem Gestão liberada
        F.sdk(pg, "await firebase.firestore().collection('configPortal').doc('menuNovo').delete();")
        uid = F.sdk(pg, "const q = await firebase.firestore().collection('users').get(); const d = q.docs.find(x => x.data().role !== 'admin' && !/cliente|sindico|conselheiro/.test(x.data().role || '') && x.data().status !== 'pendente'); const P = window.__fbPortal; const id = n => P.abas().find(x => (x.url || '').includes('tools/' + n + '/')).id; await d.ref.update({ tabs: [id('chat'), id('organograma')] }); return d.data().email;")
        c2 = F.novo_contexto(b); p2 = F.entrar(c2, uid); p2.set_viewport_size({'width': 1536, 'height': 864}); p2.goto(F.BASE + '/novo/index.html'); F.esperar(p2, "document.querySelectorAll('#vg-menu .tab-btn').length > 1", 30000); p2.wait_for_timeout(5000)
        t = p2.evaluate(TOPO); a = p2.evaluate(AREAS); caso('pessoa sem Gestão: não vê o ícone Senhas nem Colaboradores e Rescisões', not t['ve'] and not ({'Colaboradores', 'Rescisões'} & set(a.get('Equipe', []))), [t, a]); foto(p2, '5_sem_gestao')
        b.close()
    print('%d/%d' % (sum(R), len(R)), 'TUDO CERTO' if all(R) else 'FALHOU'); return 0 if all(R) else 1
if __name__ == '__main__':
    site = F.subir_site()
    sys.exit(main())
