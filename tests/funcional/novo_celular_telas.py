# -*- coding: utf-8 -*-
"""
App no celular (/novo/): telas internas no desenho aprovado (esboço "mista", 01/01/2027). Dados fictícios no emulador.
Uso (de dentro de tests/): FS_PORTA=8091 AUTH_PORTA=9091 SITE_PORTA=8766 <firebase> --config firebase-outra-porta.json
  emulators:exec --only auth,firestore,storage --project demo-portal-func "py -3 funcional/novo_celular_telas.py"
FOTOS=pasta; TELAS=chat,conversa,... (padrão: todas); TEMA=light,dark; LARGURA=390; PARTES=n (telas em paralelo); SEM_DADOS=1 não grava de novo
"""
import datetime, importlib.util, json, os, subprocess, sys
from playwright.sync_api import sync_playwright
AQUI = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('nc', os.path.join(AQUI, 'novo_celular.py')); C = importlib.util.module_from_spec(spec); spec.loader.exec_module(C); F, NF = C.F, C.NF
t, foto, ok = C.t, C.foto, C.ok
H = datetime.date.today(); iso = lambda n=0: (H + datetime.timedelta(days=n)).isoformat(); ts = lambda n=0, h='12:00': {'__ts__': '%sT%s:00Z' % (iso(n), h)}


def dados(U):
    C.dados(U); eu, col, mem = U['admin'], U['colega'], U['membro']
    F.gravar('perfis/' + col, dict(F.ler('perfis/' + col) or {}, displayName='Rafael Costa')); F.gravar('perfis/' + mem, dict(F.ler('perfis/' + mem) or {}, displayName='Júlia Prado'))
    d = F.ler('users/' + eu); d['displayName'] = 'Marina Exemplo'; d['tabs'] = list(dict.fromkeys(d['tabs'] + ['sj-x'])); F.gravar('users/' + eu, d)
    # Chat
    m = lambda i, autor, **k: F.gravar('conversas/celConv0/mensagens/m%d' % i, dict({'autorUid': autor, 'tipo': 'texto', 'criadoEm': ts(0, '09:%02d' % (i * 2))}, **k))
    m(0, col, texto='Boa tarde! Terminei a minuta do acordo.'); m(1, eu, texto='Vou olhar agora.')
    m(2, col, tipo='documento', documentoNome='Minuta de acordo.pdf', documentoUrl='https://exemplo.test/minuta.pdf', documentoTamanho=245760); m(3, col, tipo='audio', audioUrl='https://exemplo.test/a.mp3', audioDuracao=32, transcricao='Só falta confirmar a data da primeira parcela.')
    m(4, col, texto='Pode revisar a minuta?')
    for i, (n, tx, tp) in enumerate((('Equipe Condomínios', 'a ata chegou', 'grupo'), ('Financeiro', 'Comprovante anexado', 'grupo'), ('Comercial', 'Obrigada!', 'grupo'))):
        F.gravar(f'conversas/telaConv{i}', {'participantes': [eu, col, mem], 'criadoPor': col, 'tipo': tp, 'nomeGrupo': n, 'ultimaMensagemPreview': tx, 'ultimaMensagemAutor': mem, 'naoLidoPor': {eu: 0}, 'atualizadoEm': ts(-i), 'ultimaMensagemEm': ts(-i, '10:20')})
    # Minhas Anotações
    for g, n, e, ts_ in (('g1', 'Prazos da semana', '📌', (('Ligar para o Cliente Exemplo A', 0), ('Enviar proposta revisada', 0), ('Separar documentos da audiência', 1))), ('g2', 'Para lembrar', '📝', (('Agendar revisão do contrato', 0), ('Comprar pastas para o arquivo', 1)))):
        F.gravar('pendGrupos/' + g, {'ownerUid': eu, 'nome': n, 'emoji': e, 'criadoEm': ts(-3 if g == 'g1' else -2)})
        for i, (x, f) in enumerate(ts_): F.gravar(f'pendTarefas/{g}-{i}', {'ownerUid': eu, 'grupoId': g, 'texto': x, 'concluida': bool(f), 'concluidaEm': ts(0) if f else None, 'dataVencimento': None, 'criadoEm': ts(-2, '1%d:00' % i)})
    for i, (de, pa, tx, s) in enumerate(((col, eu, 'Conferir a planilha do acordo', 'pendente'), (eu, mem, 'Separar as atas de dezembro', 'pendente'), (eu, col, 'Revisar a notificação', 'concluida'))):
        F.gravar(f'tarefasEnviadas/te{i}', {'remetenteUid': de, 'remetenteNome': 'Rafael Costa' if de == col else 'Marina Exemplo', 'destinatarioUid': pa, 'destinatarioNome': 'Júlia Prado', 'texto': tx, 'dataVencimento': iso(1), 'enviarEm': None, 'status': s, 'criadoEm': ts(0, '11:05'),
            'concluidaEm': ts(0) if s == 'concluida' else None, 'aprovadoEm': None, 'aprovadoPor': None, 'motivoReprovacao': None, 'justificativaConclusao': 'Feito' if s == 'concluida' else None})
    # F&B-Jur
    F.gravar('agTeste_config/geral', {'membros': {eu: 'admin', col: 'advogado', mem: 'advogado'}, 'etiquetas': [{'id': 'pf', 'nome': 'PRAZO FATAL', 'cor': '#c81e2e'}, {'id': 'civ', 'nome': 'CÍVEL', 'cor': '#1f57d6'}], 'djenAtualizadoEm': iso() + 'T09:00:00Z', 'desligados': []})
    CL = [('Cliente Exemplo A', 'PF'), ('Residencial Modelo', 'PJ'), ('Cliente Exemplo B', 'PF'), ('Cliente Exemplo C', 'PF')]
    for i, (n, tp) in enumerate(CL): F.gravar(f'agTeste_clientes/cl{i}', {'nome': n, 'tipo': tp, 'seq': i + 1, 'doc': '', 'fone': '', 'email': '', 'obs': '', 'criadoEm': iso(-30)})
    CS = ('Ação de cobrança', 'Execução de cotas', 'Indenizatória', 'Reclamatória')
    for i, a in enumerate(CS):
        F.gravar(f'agTeste_casos/cs{i}', {'tipo': 'processo', 'seq': i + 1, 'titulo': '%s x Parte Fictícia' % CL[i][0], 'acao': a, 'area': 'Cível', 'numero': '000000%d0020268130000' % (i + 1), 'clientes': ['cl%d' % i], 'contraria': 'Parte Fictícia', 'vara': '%dª Vara Cível' % (i + 1), 'orgao': '%dª Vara Cível' % (i + 1),
            'status': 'ativo', 'responsavel': eu if i % 2 == 0 else col, 'etiquetas': ['civ'] if i == 0 else [], 'historico': [{'uid': eu, 'em': iso(-i) + 'T10:00:00Z', 'txt': 'atualizou'}], 'comentarios': [], 'criadoEm': iso(-20), 'atualizadoEm': iso(-i)})
    for i, (x, n) in enumerate((('Prazo aberto para contestação', 0), ('Audiência sem acordo', -15), ('Citação cumprida', -31))): F.gravar(f'agTeste_andamentos/an{i}', {'casoId': 'cs2', 'data': iso(n) + 'T10:00', 'tipo': 'Andamento', 'txt': x})
    base = {'descricao': '', 'criadoPor': eu, 'paiId': '', 'concluidaEm': None, 'coluna': 'A Fazer', 'prioridade': 'Média', 'etiquetas': [], 'comentarios': [], 'checklist': [], 'historico': [{'uid': eu, 'em': iso(-1) + 'T10:00:00Z', 'txt': 'criou'}], 'criadoEm': iso(-1)}
    for i, (tp, x, h, c, f, k) in enumerate((('prazo', 'Protocolar contestação', '23:59', 2, 0, {'etiquetas': ['pf'], 'checklist': [{'t': 'Conferir documentos do cliente', 'f': True}, {'t': 'Revisar a peça', 'f': True}, {'t': 'Protocolar no PJe', 'f': False}], 'comentarios': [{'id': 'c1', 'uid': col, 'em': iso() + 'T11:20:00Z', 'txt': 'Peça revisada, pode protocolar.'}]}),
            ('audiencia', 'Audiência de conciliação', '14:00', 0, 1, {}), ('compromisso', 'Reunião com a síndica', '16:30', 1, 0, {}), ('tarefa', 'Revisar minuta de acordo', '', 3, 1, {}))):
        F.gravar(f'agTeste_atividades/tela{i}', dict(base, tipo=tp, titulo=x, data=iso(), hora=h, responsavel=eu, casoId='cs%d' % c, concluida=bool(f), **dict({'concluidaEm': iso() + 'T12:00:00Z'} if f else {}, **k)))
    for i, (c, n, tx, s) in enumerate(((2, 0, 'Fica a parte ré intimada para apresentar contestação no prazo legal.', 'nova'), (1, 0, 'Intimação da parte exequente para se manifestar sobre a penhora.', 'nova'), (3, -1, 'Ciência da designação de audiência de instrução.', 'tratada'))):
        F.gravar(f'agTeste_publicacoes/pb{i}', {'djenId': i + 1, 'fonte': 'DJEN', 'disponibilizacao': iso(n), 'trazidaEm': iso(n) + 'T08:00:00Z', 'tribunal': 'TJMG', 'numero': '000000%d0020268130000' % (c + 1), 'tipoAto': 'Intimação', 'orgao': '%dª Vara Cível' % (c + 1), 'texto': tx, 'status': s, 'casoId': 'cs%d' % c})
    # Validações
    for i, (x, c, s, sol, val, prox) in enumerate((('Qual tese usar na defesa?', 'Cliente Exemplo B', 'aguardando', col, eu, eu), ('Conferir cálculo do acordo', 'Cliente Exemplo A', 'aguardando', eu, mem, mem), ('Revisar notificação', 'Residencial Modelo', 'respondida', eu, col, eu), ('Confirmar endereço da citação', 'Cliente Exemplo C', 'concluida', eu, col, ''))):
        N = {eu: 'Marina Exemplo', col: 'Rafael Costa', mem: 'Júlia Prado'}
        F.gravar(f'validacoes/va{i}', {'codigo': 'VAL-%03d' % (i + 1), 'assunto': x, 'processo': {'numero': '', 'cliente': c, 'contraria': ''}, 'status': s, 'solicitanteUid': sol, 'solicitanteNome': N[sol], 'validadorUid': val, 'validadorNome': N[val], 'proximaAcaoUid': prox, 'participantes': [sol, val], 'prazoFatal': iso(3) if i < 2 else '', 'prioridade': 'urgente' if not i else 'normal', 'rodada': 1, 'criadoEm': ts(-1), 'atualizadoEm': ts(0)})
        F.gravar(f'validacoes/va{i}/mensagens/m0', {'tipo': 'solicitacao', 'autorUid': sol, 'autorNome': N[sol], 'texto': x, 'resumo': 'Decisão fictícia resumida.', 'em': ts(-1), 'rodada': 1, 'anexos': []})
    for u in (eu, col, mem): F.gravar('valPermissoes/' + u, {'nome': N[u], 'email': '', 'criar': True, 'responder': True, 'esclarecer': True, 'concluir': True, 'reabrir': True, 'historico': True, 'admin': u == eu})
    # E-mails
    for i, (de, a, cx, n, r) in enumerate((('Residencial Modelo', 'Dúvida sobre multa por barulho', 'condominio', -2, 'membro@exemplo.test'), ('Cliente Exemplo A', 'Documentos para a audiência', 'juridico', -1, 'admin@exemplo.test'), ('Condomínio Exemplo', 'Pedido de cópia da ata', 'condominio', 0, 'membro@exemplo.test'))):
        F.gravar(f'emailsConferencia/e{i}', {'status': 'pendente', 'assunto': a, 'deNome': de, 'deEmail': 'pessoa@exemplo.test', 'caixa': cx, 'trecho': 'Texto fictício do e-mail para conferência.', 'responsavelEmail': r, 'responsavelNome': 'Júlia Prado', 'recebidoEm': ts(n, '08:00')})
    # Condomínios e sessões
    F.gravar('dadosPrivados/condominios', {'json': json.dumps({'condominios': [{'nome': 'Residencial Modelo'}, {'nome': 'Condomínio Exemplo'}, {'nome': 'Edifício Fictício'}], 'relatorios': {}, 'procedimentos': {}})})
    if not any('sessoes-julgamento' in (d.get('url') or '') for _, d in F.listar('tabs')): F.gravar('tabs/sj-x', {'label': 'Sessões de Julgamento', 'url': 'tools/sessoes-julgamento/index.html', 'order': 61})
    F.gravar('sessoesJulgamento/residencial-modelo-ocorrencias', {'condominioSlug': 'residencial-modelo', 'condominioNome': 'Residencial Modelo', 'titulo': 'Ocorrências', 'liberada': True})
    for i, (x, u, d) in enumerate((('Barulho após as 22h', 'Unidade 101', iso(5) + 'T19:00'), ('Vaga de garagem', 'Unidade 204', ''), ('Uso da piscina', 'Unidade 302', iso(-20) + 'T19:00'))):
        F.gravar(f'recursosJulgamento/residencial-modelo-90000{i}', {'condominioSlug': 'residencial-modelo', 'sessaoId': 'residencial-modelo-ocorrencias', 'ocorrencia': '90000%d' % i, 'titulo': x, 'unidade': u, 'morador': 'Morador Fictício', 'liberado': i != 1, 'data': d, 'dataJulgamento': d, 'realizada': i == 2, 'resumo': 'O morador pede o cancelamento da multa. A defesa e o parecer do escritório estão anexados.', 'provas': [], 'alegacoes': 'Alega que não havia festa no horário.'})
    # Arquivos
    for i, (n, c, x, tp, p) in enumerate((('Contestação.pdf', 2, 0, 'application/pdf', 'Petições'), ('Procuração assinada.pdf', 0, -1, 'application/pdf', 'Documentos'), ('Planilha do acordo.xlsx', 0, -2, 'application/vnd.ms-excel', 'Documentos'), ('Foto da fachada.jpg', 1, -3, 'image/jpeg', ''))):
        F.gravar(f'arquivos/arq{i}', {'chave': f'clientes/cl{c}/arq{i}', 'nome': n, 'tamanho': 240000 + i, 'tipo': tp, 'clienteId': 'cl%d' % c, 'clienteNome': CL[c][0], 'casoId': 'cs2' if c == 2 else '', 'pasta': p, 'categoria': p, 'enviadoEm': ts(x), 'enviadoPor': eu, 'enviadoPorNome': 'Marina Exemplo', 'excluido': False})
    F.gravar('arquivosIndice/clientes', {'c': {'cl0': [2], 'cl1': [1], 'cl2': [1]}})


SIS = [{'id': 's%d' % i, 'nome': n, 'titular': 'Acesso do escritório'} for i, n in enumerate(('Tribunal Exemplo', 'Sistema Exemplo 1', 'Sistema Exemplo 2', 'Sistema Exemplo 3'))]


def servidor_codigos(r):
    q = r.request; cors = {'access-control-allow-origin': F.BASE, 'access-control-allow-headers': 'authorization,content-type'}
    if q.method == 'OPTIONS': return r.fulfill(status=204, headers=cors)
    d = {'codigo': '000000', 'restam': 19000, 'periodo': 30} if q.url.endswith('/codigo') else {'admin': True, 'restam': 9000000, 'sistemas': SIS}
    r.fulfill(status=200, headers=dict(cors, **{'content-type': 'application/json'}), body=json.dumps(d))


Q = lambda pasta: "[...document.querySelectorAll('#content iframe')].find(f => f.classList.contains('active') && f.src.includes('tools/%s/'))" % pasta
def quadro(pg, pasta): return pg.evaluate_handle(Q(pasta)).as_element().content_frame()


def ir(pg, pasta, destino='', espera=None):
    """abre a ferramenta pelo portal, como o menu faz, numa página nova (o servidor de teste satura com muitas abertas)"""
    pg.goto('about:blank'); pg.goto(F.BASE + '/novo/index.html'); F.esperar(pg, "document.getElementById('app-screen').style.display === 'flex' && window.__fbPortal && __fbPortal.abas().length && document.getElementById('mfb-nav')", 15000); pg.wait_for_timeout(900)
    pg.evaluate("(() => { const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'Ver depois'); if (b) b.click(); })()")
    pg.evaluate("([p, d]) => { const t = __fbPortal.abas().filter(a => __fbMenuCfg.pasta(a.url) === p && __fbPortal.permitida(a.id))[0]; if (!t) throw Error('sem a aba ' + p); __fbPortal.selectTab(t.id, d ? { destino: d } : {}); }", [pasta, destino])
    F.esperar(pg, "(() => { const f = %s; return f && f.contentDocument && f.contentDocument.readyState === 'complete' && f.contentDocument.getElementById('fb-mfb-css') })()" % Q(pasta), 15000)
    q = quadro(pg, pasta)
    if espera: F.esperar(q, espera, 15000)
    pg.wait_for_timeout(1100); return q


def toca(q, sel, pausa=900): q.evaluate("s => { const e = document.querySelector(s); if (!e) throw Error('não achei ' + s); e.click(); }", sel); q.page.wait_for_timeout(pausa)


J = 'agenda-teste'; CARGA = "!document.querySelector('#carga') && window.__fbjurParcial !== true && document.querySelector('#pag').children.length > 0"
def x_chat(pg): return ir(pg, 'chat', '', "document.querySelectorAll('.conv-item').length > 2")
def x_conversa(pg): q = x_chat(pg); toca(q, '.conv-item[data-id=celConv0]', 1300); return q
def x_anotacoes(pg): return ir(pg, 'minhas-anotacoes', '', "document.querySelectorAll('.tarefa-row').length > 0")
def x_recebida(pg): q = x_anotacoes(pg); q.evaluate("__abrirDetalheEnvio('te0')"); pg.wait_for_timeout(700); return q
def jur(pg, sub): q = ir(pg, J, '', CARGA); toca(q, '#subnav [data-sub=%s]' % sub); return q
def x_agenda(pg): return jur(pg, 'agenda')
def x_tarefa(pg): q = x_agenda(pg); toca(q, '[data-mat=tela0]'); return q
def x_processos(pg): return jur(pg, 'processos')
def x_processo(pg): q = x_processos(pg); toca(q, '[data-mk=cs2]'); return q
def x_publicacoes(pg): return jur(pg, 'publicacoes')
def x_clientes(pg): return jur(pg, 'clientes')
def x_validacoes(pg): return ir(pg, 'validacoes', '', "document.querySelectorAll('#lista .val').length > 0")
def x_emails(pg): return ir(pg, 'conferencia-emails', '', "document.querySelectorAll('.mail').length > 0")
def x_assistente(pg): return ir(pg, 'assistente-ia', '', "document.getElementById('shell').style.display !== 'none'")
def x_perfil(pg): return ir(pg, 'perfil', '', "document.getElementById('app').style.display !== 'none'")
def x_condominios(pg): return ir(pg, 'condominios')
def x_atendidos(pg): q = x_condominios(pg); q.evaluate("go('condominios')"); pg.wait_for_timeout(900); return q
def x_sessoes(pg): return ir(pg, 'sessoes-julgamento')
def x_sessao(pg): q = x_sessoes(pg); toca(q, '[data-recurso]'); return q
def x_arquivos(pg): return ir(pg, 'arquivos', '', "document.querySelectorAll('#lista-cli .cli').length > 0")
def x_pasta(pg): q = x_arquivos(pg); F.esperar(q, "document.querySelector('[data-cli=cl0],[data-id=cl0],[data-c=cl0]')", 6000); q.evaluate("document.querySelector('[data-cli=cl0],[data-id=cl0],[data-c=cl0]').click()"); pg.wait_for_timeout(1200); return q
def x_codigos(pg): q = ir(pg, 'codigos', '', "document.querySelectorAll('#grade .card').length > 0"); toca(q, '#grade .card .btn'); return q
class Casca:   # telas da própria casca (Menu): mesmas conferências, sem quadro
    def __init__(s, pg): s.page = pg; s.pg = pg
    def __getattr__(s, n): return getattr(s.pg, n)
def x_menu(pg):
    pg.evaluate("document.querySelector('.ta-depois') && document.querySelector('.ta-depois').click()"); pg.wait_for_timeout(300); toca(Casca(pg), '#mfb-nav [data-a=menu]'); return pg.main_frame
def x_condo(pg): q = x_condominios(pg); q.evaluate('openCondo(0)'); pg.wait_for_timeout(900); return q
def x_notif(pg): q = x_condominios(pg); q.evaluate("fbNav.abrir('notificacao')"); pg.wait_for_timeout(900); return q
def x_proced(pg): q = x_condominios(pg); q.evaluate("fbNav.abrir('procedimentos')"); pg.wait_for_timeout(900); return q
def x_favoritos(pg):
    pg.evaluate("async () => { const P = __fbPortal, ids = ['agenda-teste','arquivos','codigos','conferencia-emails'].map(x => P.abas().filter(a => __fbMenuCfg.pasta(a.url) === x)[0].id); await firebase.firestore().collection('perfis').doc(firebase.auth().currentUser.uid).set({ navFavoritos: ids }, { merge: true }); }"); pg.reload(); pg.wait_for_function("window.__fbPortal && document.querySelector('#mfb-nav')"); pg.wait_for_timeout(3500); return x_menu(pg)
def x_juridico(pg): q = x_menu(pg); q.evaluate("[...document.querySelectorAll('#mfb-areas .mfb-li')].filter(b => /^Jur/.test(b.querySelector('b').textContent))[0].click()"); pg.wait_for_timeout(500); return q
def x_resposta(pg):
    q = x_assistente(pg)
    q.evaluate("() => { const l = document.getElementById('msg-list'); document.getElementById('msg-empty').style.display = 'none'; l.insertAdjacentHTML('beforeend', '<div class=\"msg-row own\"><div class=\"msg-bubble\">Resuma o último andamento em linguagem simples para o cliente.</div></div><div class=\"msg-row other\"><div class=\"msg-author\">Assistente</div><div class=\"msg-bubble\">O processo entrou na fase de defesa. O próximo passo é entregar a contestação dentro do prazo.</div></div>'); }"); pg.wait_for_timeout(300); return q
TELAS = {k[2:]: v for k, v in list(globals().items()) if k.startswith('x_')}


def percorrer(b, nomes, tema):
    ctx, pg, erros = C.abrir(b, 'admin@exemplo.test', tema); ctx.route('https://portal-fb-codigos.jowjow07.workers.dev/**', servidor_codigos); ctx.route('https://portal-fb-arquivos.jowjow07.workers.dev/**', lambda r: r.fulfill(status=200, headers={'access-control-allow-origin': F.BASE, 'content-type': 'application/json'}, body='{"ok":true}'))
    for n in nomes:
        try: q = TELAS[n](pg)
        except Exception as e: t('%s (%s) abriu' % (n, tema), False, str(e).split('\n')[0]); foto(pg, 't-%s-%s' % (n, tema)); continue
        foto(pg, 't-%s-%s' % (n, tema)); lado = q.evaluate(C.SEM_LADO); t('%s (%s): sem rolagem lateral' % (n, tema), lado is True, lado)
        if n in CONFERE:
            for nome, js in CONFERE[n]: r = q.evaluate(js); t('%s (%s): %s' % (n, tema, nome), r is True, r)
        peq = q.evaluate("[...document.querySelectorAll('button,a[href],[role=button]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && r.top < innerHeight && r.bottom > 0 && getComputedStyle(e).visibility !== 'hidden' && (r.height < 32 || r.width < 32) }).map(e => (e.id || e.className || e.textContent).toString().slice(0, 30)).slice(0, 6)")
        if peq: print('  toque pequeno em %s: %s' % (n, peq), flush=True)
    t('sem erro de script (%s: %s)' % (tema, ','.join(nomes)), not erros, erros); ctx.close()


CONFERE = {}


if __name__ == '__main__':
    nomes = [x for x in (os.environ.get('TELAS') or ','.join(TELAS)).split(',') if x]; temas = (os.environ.get('TEMA') or 'light,dark').split(','); n = int(os.environ.get('PARTES_N') or 1)
    if not os.environ.get('SEM_DADOS'): U = NF.preparar(); dados(U)
    if n > 1:
        js = [(x, te) for te in temas for x in [nomes[i::n] for i in range(n)] if x]; ps = []
        for i, (x, te) in enumerate(js): ps.append(subprocess.Popen([sys.executable, os.path.abspath(__file__)], env=dict(os.environ, SEM_DADOS='1', PARTES_N='1', TELAS=','.join(x), TEMA=te, SITE_PORTA=str(int(os.environ.get('SITE_PORTA', '8766')) + i))))
        sys.exit(max([p.wait() for p in ps]))
    F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR)
        for te in temas: percorrer(b, nomes, te)
        b.close()
    print('\nRESULTADO: %d ok, %d falha(s)' % tuple(ok), flush=True); sys.exit(1 if ok[1] else 0)
