# -*- coding: utf-8 -*-
"""Condomínios › Relatórios Condominiais: publicar, trocar, imprimir e remover (v405). Dados FICTÍCIOS; portal e /novo/.
Uso (de dentro de tests/): firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/relatorios_condo.py"
"""
import io, os, sys, json, tempfile, base64
os.environ['IFRAME_OK'] = '/tools/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa
falhas = []
def ok(c, m):
    print(('  OK   ' if c else '  FALHA ') + m, flush=True)
    if not c: falhas.append(m)
requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('chefe', 'ana')}
for k, role in (('chefe', 'admin'), ('ana', 'membro')):
    F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': k, 'role': role, 'tabs': ['condominios'], 'acesso': 'ativo', 'pixChave': 'x'})
F.gravar('tabs/condominios', {'label': 'Condomínios', 'url': 'tools/condominios/index.html', 'order': 5})
BASE = {'condominios': [{'nome': 'Alfa'}, {'nome': 'Alfa Sul'}, {'nome': 'Beta'}], 'relatorios': {'Beta': [{'periodo': 'Ago/2026', 'titulo': 'Antigo', 'desc': 'x', 'pdf': 'antigo.pdf'}]}, 'procedimentos': {'avisos': ['guardar']}}
D = tempfile.mkdtemp(); PDF = b'%PDF-1.4\n' + os.urandom(1500000)   # 3 partes
def arq(n, c):
    p = os.path.join(D, n); open(p, 'wb').write(c); return p
um = arq('Beta - Relatorio - 21.12.26.pdf', PDF); dois = arq('novo.pdf', PDF[::-1]); txt = arq('x.txt', b'a')
def lista(): return json.loads(dict(F.listar('dadosPrivados'))['condominios']['json'])
def arqs(): return dict(F.listar('arquivosPrivados'))
F.subir_site()
with sync_playwright() as p:
    b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR); erros = []
    for base in ('tools', 'novo/tools'):
        print('==', base, flush=True); F.gravar('dadosPrivados/condominios', {'json': json.dumps(BASE, ensure_ascii=False, indent=1)})
        for k in arqs(): requests.delete(f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents/arquivosPrivados/{k}', headers={'Authorization': 'Bearer owner'})
        def abrir(q):
            ctx = F.novo_contexto(b); pg = F.entrar(ctx, f'{q}@exemplo.test'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex'", 25000)
            a = ctx.new_page(); a.on('dialog', F.aceitar); a.on('pageerror', lambda e: erros.append(str(e))); a.goto(f'{F.BASE}/{base}/condominios/index.html'); pg.close()
            F.esperar(a, "dadosCondoStatus === 'ok' && !!currentProfile", 20000); a.evaluate("state.section='relatorios-condominiais'; render()"); return a
        a = abrir('chefe'); ok('Antigo' in a.inner_text('body') and a.locator('[data-rc-publicar]').count() == 1, 'admin vê o relatório antigo e o botão Publicar')
        a.click('[data-rc-publicar]'); a.click('#rc-ok'); ok('Escolha o arquivo' in a.inner_text('#rc-st'), 'sem arquivo: avisa e não grava')
        a.set_input_files('#rc-arq', txt); a.click('#rc-ok'); ok('PDF' in a.inner_text('#rc-st'), 'arquivo que não é PDF: recusa')
        a.set_input_files('#rc-arq', um); ok(a.input_value('#rc-cond') == 'Beta' and a.input_value('#rc-per') == 'Dez/2026', 'sugere condomínio e período pelo nome do arquivo')
        a.fill('#rc-tit', 'Completo <b>'); a.click('#rc-ok'); F.esperar(a, "!document.getElementById('rc-jan')", 20000)
        L = lista(); r = L['relatorios']['Beta']; ok(len(r) == 2 and r[0]['titulo'] == 'Completo <b>' and r[1]['pdf'] == 'antigo.pdf', 'entra em primeiro e mantém o antigo')
        ok(L['condominios'] == BASE['condominios'] and L['procedimentos'] == BASE['procedimentos'], 'condomínios e procedimentos ficam iguais')
        ok('Completo <b>' in a.inner_text('body') and arqs()[r[0]['pdf']]['partes'] == 3, 'aparece na tela como texto; PDF em 3 partes')
        igual = lambda t, id_: t.evaluate("id=>rcBytes(id).then(b=>b.arrayBuffer()).then(x=>{const u=new Uint8Array(x);let s='';for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)})", id_)
        ok(base64.b64decode(igual(a, r[0]['pdf'])) == PDF, 'o PDF volta idêntico')
        m = abrir('ana') if base == 'tools' else None
        if m:
            ok(m.locator('[data-rc-imprimir]').count() == 2 and m.locator('[data-rc-publicar],[data-rc-trocar],[data-rc-remover]').count() == 0, 'membro: imprime e baixa, sem publicar/trocar/remover')
            neg = m.evaluate("()=>rcMudarLista('Beta',l=>[]).then(()=>'gravou',e=>e.code)"); ok(neg == 'permission-denied' and len(lista()['relatorios']['Beta']) == 2, 'membro não grava nem pelo console')
            with m.expect_download() as dl: m.locator('[data-arquivo-privado]').first.click()
            ok(open(dl.value.path(), 'rb').read() == PDF, 'membro baixa o PDF')
        a.click(f'[data-rc-imprimir="{r[0]["pdf"]}"]'); F.esperar(a, "(document.getElementById('rc-print')||{src:''}).src.indexOf('blob:')===0", 10000); ok(True, 'Imprimir carrega o PDF')
        a.click(f'[data-rc-trocar="{r[0]["pdf"]}"]'); a.set_input_files('#rc-arq', dois); a.click('#rc-ok'); F.esperar(a, "!document.getElementById('rc-jan')", 20000)
        n = lista()['relatorios']['Beta']; ok(len(n) == 2 and n[0]['pdf'] != r[0]['pdf'] and n[0]['titulo'] == 'Completo <b>' and r[0]['pdf'] not in arqs(), 'trocar: mesmo cartão, PDF novo, o velho sai')
        a.click(f'[data-rc-remover="{n[0]["pdf"]}"]'); F.esperar(a, "document.querySelectorAll('[data-rc-imprimir]').length===1", 10000); a.wait_for_timeout(800)
        ok(len(lista()['relatorios']['Beta']) == 1 and n[0]['pdf'] not in arqs(), 'remover tira o cartão e o arquivo')
        a.set_viewport_size({'width': 390, 'height': 800}); a.click('[data-rc-publicar]'); a.wait_for_timeout(200)
        ok(a.evaluate("document.documentElement.scrollWidth<=innerWidth"), 'celular sem rolagem lateral'); a.screenshot(path=os.path.join(D, base.replace('/', '-') + '.png'))
        a.click('#rc-x'); a.set_viewport_size({'width': 1200, 'height': 800}); a.screenshot(path=os.path.join(D, base.replace('/', '-') + '-pc.png'))
    ok(not erros, 'sem erros de script ' + str(erros[:3])); b.close()
print('FOTOS', D); print('FALHAS', falhas) if falhas else print('TUDO OK'); sys.exit(bool(falhas))
