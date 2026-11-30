# -*- coding: utf-8 -*-
"""
Monta a VERSÃO NOVA do portal (/novo/) a partir deste ramo (test/layout-visao-geral-v3).

Rodada 20/11/2026: o ramo foi refeito sobre o portal v270 (origin/main) reaplicando, arquivo a arquivo, o
redesenho do ramo test/layout-visao-geral-v2 (diferença b49e1bc..983a618) por mescla de 3 vias; onde o portal
mudou dentro do bloco de estilos já redesenhado, ficou o bloco redesenhado + as regras novas do portal
(marcadas "regras do portal atual"), com as cores fixas trocadas pela paleta nova.

Este script faz o resto, sempre de forma repetível (pode rodar de novo):
  1. adapta ao desenho novo as ferramentas que nasceram depois de 07/11 (Agenda (teste) e Computadores);
  2. com --publicar, copia o resultado para <portal-fb>/novo/ (index, scripts da raiz, assets e tools; sw.js fica fora:
     a versão de teste não tem cache offline).

Uso:  python montar_novo.py [--publicar C:/Users/jowjo/portal-fb]
"""
import os, re, shutil, sys

RAIZ = os.path.dirname(os.path.abspath(__file__))
INC = ('\n<link rel="stylesheet" href="../../assets/ds-teste.css?v=38">\n'
       '<script src="../../assets/ds-teste.js?v=35" defer></script>\n')


def ler(p):
    with open(os.path.join(RAIZ, p), encoding='utf-8') as f:
        return f.read()


def gravar(p, t):
    with open(os.path.join(RAIZ, p), 'w', encoding='utf-8', newline='\n') as f:
        f.write(t)


def incluir_ds(t):
    """põe o CSS/JS do desenho novo logo depois do PRIMEIRO </style> do <head> (há </head> dentro de strings JS)."""
    if '<link rel="stylesheet" href="../../assets/ds-teste.css' in t:
        return t
    i = t.index('</style>') + len('</style>')
    return t[:i] + INC + t[i:]


def agenda():
    p = 'tools/agenda-teste/index.html'
    t = ler(p)
    if 'DESENHO NOVO' in t:
        gravar(p, incluir_ds(t)); return
    # 1) o tema passa a ser o do portal (ds-teste.js); sai o claro/escuro próprio da Agenda
    t = re.sub(r"<script>\n\(function\(\)\{\n  // a Agenda tem o próprio claro/escuro.*?</script>\n", '', t, count=1, flags=re.S)
    # 2) sem a fonte Lato: a fonte é a do desenho novo
    t = re.sub(r'<link rel="preconnect" href="https://fonts.googleapis.com">.*?\n<link href="https://fonts.googleapis.com/css2\?family=Lato[^>]*>\n', '', t, count=1, flags=re.S)
    # 3) paleta: as cores-base vêm de ds-teste.css (mesmos nomes); ficam aqui só as cores próprias da Agenda
    a = t.index('  :root{'); b = t.index('  *{box-sizing:border-box;}')
    t = t[:a] + (
        '  /* DESENHO NOVO (20/11/2026): cores-base (--panel, --paper, --red, --line...) vêm de ../../assets/ds-teste.css */\n'
        '  :root{ --azul:var(--ds-info); --roxo:#b597f0; --laranja:var(--ds-warn); --amarelo:#e9c46a; --hover:var(--ds-hover); --hoje:transparent; --atras:transparent; }\n'
        '  :root[data-theme="light"]{ --roxo:#7b5bc4; --amarelo:#b7860b; }\n') + t[b:]
    # 4) cores fixas que sobravam no CSS
    for x, y in [('.barra-teste{position:fixed;left:0;right:0;bottom:0;background:#0d0909;color:#eceff1;',
                  '.barra-teste{position:fixed;left:0;right:0;bottom:0;background:var(--ds-card-2);color:var(--ds-tx);'),
                 ('.barra-teste .perm{color:#b9aca6;}', '.barra-teste .perm{color:var(--ds-mu);}'),
                 ('.barra-teste button{background:var(--red-deep);color:#fff;', '.barra-teste button{background:var(--ds-acf);color:var(--ds-on-ac);'),
                 ('.pill.processo{background:rgba(90,169,240,.18);', '.pill.processo{background:var(--ds-info-bg);'),
                 ('.pill.caso{background:rgba(240,162,74,.18);', '.pill.caso{background:var(--ds-warn-bg);'),
                 ('.pill.nova{background:rgba(201,70,60,.2);', '.pill.nova{background:var(--ds-err-bg);'),
                 ('.pill.tratada{background:rgba(76,175,125,.18);', '.pill.tratada{background:var(--ds-ok-bg);')]:
        t = t.replace(x, y)
    # 5) o botão de tema da Agenda some (o tema se troca no topo do portal novo); cantos do padrão novo
    t = t.replace('</style>', '  #b-tema{display:none !important;}\n'
                  '  .subnav button{border-radius:999px;border-bottom:1px solid var(--line-strong);margin-bottom:8px;}\n'
                  '  .subnav{padding-bottom:0;}\n'
                  '  .btn,.ico-btn{border-radius:999px;}\n</style>', 1)
    gravar(p, incluir_ds(t))


def computadores():
    p = 'tools/monitor-pcs/index.html'
    t = ler(p)
    if 'DESENHO NOVO' in t:
        gravar(p, incluir_ds(t)); return
    a = t.index('  :root{'); b = t.index('  *{box-sizing:border-box}')
    t = t[:a] + (
        '  /* DESENHO NOVO (20/11/2026): cores-base vêm de ../../assets/ds-teste.css */\n'
        '  :root{ --good:var(--ds-ok); --crit:var(--ds-err); --s-ram:#3987e5; --s-cpu:#199e70; }\n'
        '  :root[data-theme="light"]{ --s-ram:#2a78d6; --s-cpu:#1baf7a; }\n') + t[b:]
    gravar(p, incluir_ds(t))


def novas_v310():
    """ferramentas que nasceram entre a v271 e a v310 (28/11/2026): recebem o CSS/JS do desenho novo (as cores-base
    com os nomes antigos -- --panel, --paper, --red... -- já são mapeadas por ds-teste.css)."""
    for p in ['tools/validacoes/index.html', 'tools/zapsign-teste/index.html', 'tools/condominios/conferencia-brcondos.html']:
        if os.path.exists(os.path.join(RAIZ, p)):
            gravar(p, incluir_ds(ler(p)))


COPIAR = ['index.html', 'admin-config.js', 'autorizacao-restrita.js', 'comunicados.js', 'contrato-associacao.js', 'firebase-config.js', 'push-config.js',
          'manifest.json', 'assets', 'tools']


def publicar(destino_portal):
    dst = os.path.join(destino_portal, 'novo')
    for item in COPIAR:
        s, d = os.path.join(RAIZ, item), os.path.join(dst, item)
        if os.path.isdir(s):
            shutil.copytree(s, d, dirs_exist_ok=True, ignore=shutil.ignore_patterns('node_modules', '*.py'))
        else:
            shutil.copy2(s, d)
    # Números do Escritório: o robô do DJEN só atualiza o portal principal; aqui a página nova é a do principal (dados do dia)
    # com o estilo da versão nova (fora o <style>, as duas são iguais)
    try:
        pn = os.path.join(destino_portal, 'tools', 'numeros-escritorio', 'index.html')
        prin = open(pn, encoding='utf-8-sig').read()
        nova = ler('tools/numeros-escritorio/index.html')
        est_novo = re.search(r'<style[^>]*>.*?</style>', nova, re.S).group(0)
        prin = re.sub(r'<style[^>]*>.*?</style>', lambda m: est_novo, prin, count=1, flags=re.S)
        prin = incluir_ds(prin)
        open(os.path.join(dst, 'tools', 'numeros-escritorio', 'index.html'), 'w', encoding='utf-8', newline=chr(10)).write(prin)
        for extra in ('atualizar-astrea.js',):   # arquivos novos da página de Números (botão do Astrea, 30/11/2026)
            orig = os.path.join(destino_portal, 'tools', 'numeros-escritorio', extra)
            if os.path.exists(orig): shutil.copy2(orig, os.path.join(dst, 'tools', 'numeros-escritorio', extra))
        print('números do escritório: dados do portal principal')
    except Exception as e:
        print('AVISO: números não atualizados:', e)
    # o número da versão é o do portal principal (versão única portal + app)
    try:
        prin = open(os.path.join(destino_portal, 'index.html'), encoding='utf-8-sig').read()
        v = re.search(r'<span class="version-tag">(v\d+)</span>', prin).group(1)
        pn = os.path.join(dst, 'index.html'); t = open(pn, encoding='utf-8').read()
        t = re.sub(r'<span class="version-tag">v\d+</span>', '<span class="version-tag">%s</span>' % v, t, count=1)
        open(pn, 'w', encoding='utf-8', newline=chr(10)).write(t)
        print('versão', v)
    except Exception as e:
        print('AVISO: versão não copiada:', e)
    print('copiado para', dst)


if __name__ == '__main__':
    agenda()
    computadores()
    novas_v310()
    if '--publicar' in sys.argv:
        publicar(sys.argv[sys.argv.index('--publicar') + 1])
