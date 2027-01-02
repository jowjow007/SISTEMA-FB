# -*- coding: utf-8 -*-
"""Mede o F&B-Jur com volume parecido com o real (dados fictícios, emulador): tempo até ver a agenda, até tudo carregado, e troca de tela."""
import io, os, sys, json, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F, requests
from playwright.sync_api import sync_playwright
N = {'cli': 1200, 'caso': 1500, 'aberta': 1100, 'recente': 350, 'pub': 1500}   # metade do real: o emulador aborta com mais de 10 mil mensagens na fila
TX = 'Texto fictício de publicação para medir o tamanho da leitura. ' * 30
def semear():
    w = []
    def g(col, i, d): w.append({'update': {'name': f'projects/{F.PROJ}/databases/(default)/documents/{col}/{i}', 'fields': {k: F.fs_valor(v) for k, v in d.items()}}})
    return w, g
def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts'); requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents')
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    u = F.criar_conta('chefe@exemplo.test'); F.gravar(f'users/{u}', {'email': 'chefe@exemplo.test', 'displayName': 'Chefe Fictício', 'role': 'admin', 'tabs': [], 'acesso': 'ativo'}); F.gravar(f'perfis/{u}', {'displayName': 'Chefe Fictício'})
    w, g = semear(); hoje = time.time(); dia = lambda n: time.strftime('%Y-%m-%d', time.localtime(hoje + n * 86400))
    g('agTeste_config', 'geral', {'membros': {u: 'admin'}, 'etiquetas': [{'id': 'e1', 'nome': 'URGENTE', 'cor': '#c62828'}], 'djenAtualizadoEm': '', 'desligados': []})
    for i in range(N['cli']): g('agTeste_clientes', f'c{i}', {'nome': f'Cliente Fictício {i}', 'tipo': 'PF', 'doc': '', 'fone': '', 'email': '', 'endereco': 'Rua Fictícia', 'obs': 'obs ' * 20, 'seq': i + 1, 'criadoEm': dia(-90)})
    for i in range(N['caso']): g('agTeste_casos', f'k{i}', {'titulo': f'Ação Fictícia {i}', 'tipo': 'processo', 'numero': f'{i:07d}0020268130702', 'clientes': [f"c{i % N['cli']}"], 'contraria': 'Parte Fictícia', 'orgao': '1ª Vara', 'responsavel': u, 'obs': 'detalhe ' * 40, 'seq': i + 1, 'etiquetas': [], 'historico': [], 'comentarios': []})
    def at(i, feita, d): g('agTeste_atividades', f'a{i}', dict({'tipo': ['tarefa', 'prazo'][i % 2], 'titulo': f'Atividade fictícia {i}', 'descricao': 'descrição ' * 20, 'data': dia(d), 'hora': '', 'responsavel': u, 'criadoPor': u, 'casoId': f"k{i % N['caso']}", 'paiId': '', 'concluida': feita, 'coluna': 'A Fazer', 'prioridade': 'Baixa', 'etiquetas': [], 'comentarios': [], 'historico': [{'quem': u, 'quando': dia(-5), 'txt': 'criou'}]}, **({'concluidaEm': dia(-3)} if feita else {})))
    for i in range(N['aberta']): at(i, False, i % 60 - 40)
    for i in range(N['recente']): at(N['aberta'] + i, True, -(i % 20))
    for i in range(N['pub']): g('agTeste_publicacoes', f'p{i}', {'djenId': i, 'fonte': 'DJEN', 'disponibilizacao': dia(-(i % 200)), 'tribunal': 'TJMG', 'numero': f'{i:07d}0020268130702', 'tipoAto': 'Intimação', 'orgao': 'Vara', 'texto': TX, 'status': 'nova' if i < 40 else 'tratada'})
    for i in range(0, len(w), 400): requests.post(f'{F.DOCS}:commit', headers=F.DONO, json={'writes': w[i:i + 400]}).raise_for_status()
    F.subir_site(); rs = []; erros = []
    with sync_playwright() as p:
        b = p.chromium.launch(); ctx = b.new_context(viewport={'width': 1360, 'height': 900}, service_workers='block'); F.entrar(ctx, 'chefe@exemplo.test').close()
        for v in range(int(os.environ.get('VEZES', '3'))):
            pg = ctx.new_page(); pg.on('pageerror', lambda e: erros.append(str(e))); t = time.time(); pg.goto(F.BASE + '/novo/tools/agenda-teste/index.html', wait_until='commit')
            try: pg.wait_for_selector('#pag .linha', timeout=45000)
            except Exception: print('  PAROU', pg.inner_text('#pag')[:300], erros, F.console[-5:], flush=True); os._exit(1)
            a = time.time() - t
            pg.wait_for_function("!window.__fbjurParcial", timeout=90000); c = time.time() - t; pg.wait_for_timeout(900)
            tr = pg.evaluate("""async () => { const r = {}; for (const s of ['processos','clientes','publicacoes','agenda']) { const t = performance.now(); document.querySelector('#subnav [data-sub="' + s + '"]').click(); document.body.offsetHeight; await new Promise(z => requestAnimationFrame(() => setTimeout(z, 0))); r[s] = Math.round(performance.now() - t); } return r; }""")
            rs.append({'agenda_s': round(a, 2), 'tudo_s': round(c, 2), 'troca_ms': tr, 'mem_MB': round(pg.evaluate('performance.memory.usedJSHeapSize') / 1e6)}); print('  ', rs[-1], flush=True); pg.close()
        b.close()
    print('ERROS', erros, flush=True); os._exit(0)
main()
