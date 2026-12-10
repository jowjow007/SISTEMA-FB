# -*- coding: utf-8 -*-
"""Ligações de voz pelo Chat (v367), no emulador, com pessoas fictícias e microfone simulado do Chromium.

Três pessoas, cada uma no seu navegador, com o Portal aberto (moldura + Chat no iframe, como na vida real):
  1. Ana liga para Beto pelo botão "Ligar" da conversa; toca para o Beto; ele atende; o áudio conecta (WebRTC de
     verdade, entre os dois navegadores); mudo; Beto desliga; os dois veem o fim; registro "Ligação de voz · duração"
     na conversa (gravado por quem ligou).
  2. Carla liga para o Beto enquanto ele está em ligação: "ocupado".
  3. Beto recusa: Ana vê "não pode atender agora"; registro "recusada".
  4. Ana cancela enquanto toca: o aviso some para o Beto; registro "Chamada perdida" com "Ligar de volta" para o Beto
     e a conversa fica com 1 não lida para ele.
  5. Conversa em grupo não tem botão Ligar; cliente não recebe ligações.
Regras do Firestore = firestore.rules do repositório.

Uso (de dentro de tests/):
  firebase emulators:exec --only auth,firestore --project demo-portal-func "python funcional/chamadas.py"
  PORTAS_TESTE=9399,8380 (com um firebase.json nessas portas): emuladores próprios
"""
import io, os, sys, time
os.environ['IFRAME_OK'] = '/tools/chat/,/novo/tools/chat/'
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import funcional as F  # noqa
import requests  # noqa
from playwright.sync_api import sync_playwright  # noqa

if os.environ.get('PORTAS_TESTE'):
    _pa, _pf = os.environ['PORTAS_TESTE'].split(',')
    F.AUTH = 'http://127.0.0.1:' + _pa; F.FS = 'http://127.0.0.1:' + _pf
    F.DOCS = f'{F.FS}/v1/projects/{F.PROJ}/databases/(default)/documents'
    _env = (io.open(os.path.join(F.AQUI, 'emuladores.js'), encoding='utf-8').read()
            .replace("'http://127.0.0.1:9099'", "'http://127.0.0.1:" + _pa + "'").replace("'127.0.0.1', 8080", "'127.0.0.1', " + _pf)).encode('utf-8')
    _get = F.Site.do_GET
    def _do_get(self):
        if self.path.split('?')[0] == '/__emuladores.js': return self._enviar(_env, 'application/javascript')
        return _get(self)
    F.Site.do_GET = _do_get

ORIGEM = F.BASE
if os.environ.get('NOVO'):   # NOVO=1: a mesma bateria na versão nova (/novo/)
    F.BASE = F.BASE + '/novo'

_fs_py = F.fs_py
F.fs_py = lambda v: float(v['doubleValue']) if 'doubleValue' in v else _fs_py(v)

falhas = []
erros_js = []
FOTOS = os.environ.get('FOTOS')
MIDIA = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required',
         '--auto-select-desktop-capture-source=Entire screen', '--enable-usermedia-screen-capturing']


def ok(c, m, det=''):
    print(('  OK   ' if c else '  FALHA ') + m + (('  [' + str(det)[:500] + ']') if (det and not c) else ''), flush=True)
    if not c: falhas.append(m)


def chamadas():
    return [dict(d, _id=i) for i, d in F.listar('chamadas')]


def mensagens(conv):
    return [dict(d, _id=i) for i, d in F.listar(f'conversas/{conv}/mensagens')]


def frame_chat(pg):
    for _ in range(120):
        for f in pg.frames:
            if '/tools/chat/' in f.url:
                try:
                    if f.evaluate("typeof window.__abrirConversaPorId === 'function' && !!document.getElementById('btn-ligar') && document.querySelectorAll('.conv-item, [data-conv-id]').length > 0"):
                        return f
                except Exception:
                    pass
        pg.wait_for_timeout(250)
    return None


def abrir_conversa(f, conv):
    f.evaluate("(id) => window.__abrirConversaPorId(id)", conv)
    time.sleep(0.8)


def estado(pg):
    return pg.evaluate("window.FBChamadas && window.FBChamadas._estado()")


def cartao(pg):
    return pg.evaluate("(() => { const e = document.getElementById('fbch'); return e ? e.className + ' | ' + e.innerText.replace(/\\n/g, ' ') : ''; })()")


def esperar_cartao(pg, cond_js, ms=15000):
    return F.esperar(pg, "(() => { const e = document.getElementById('fbch'); if (!e) return false; const t = e.innerText; const c = e.className; return " + cond_js + "; })()", ms)


def entrar(b, email):
    ctx = F.novo_contexto(b)
    ctx.grant_permissions(['microphone', 'camera'], origin=ORIGEM)
    pg = F.entrar(ctx, email)
    pg.on('pageerror', lambda e: erros_js.append(email + ': ' + str(e)))
    F.dar_ciencia(pg)
    return ctx, pg


def main():
    requests.delete(f'{F.AUTH}/emulator/v1/projects/{F.PROJ}/accounts').raise_for_status()
    requests.delete(f'{F.FS}/emulator/v1/projects/{F.PROJ}/databases/(default)/documents').raise_for_status()
    F.regras_firestore(io.open(os.path.join(F.RAIZ, 'firestore.rules'), encoding='utf-8').read())
    U = {k: F.criar_conta(f'{k}@exemplo.test') for k in ('ana', 'beto', 'carla', 'cli')}
    nomes = {'ana': 'Ana Fictícia', 'beto': 'Beto Fictício', 'carla': 'Carla Fictícia', 'cli': 'Síndico Fictício'}
    for k in ('ana', 'beto', 'carla'):
        F.gravar(f'users/{U[k]}', {'email': f'{k}@exemplo.test', 'displayName': nomes[k], 'role': 'membro', 'tabs': ['chat'], 'acesso': 'ativo', 'pixChave': 'x',
                                   'tipoColaborador': 'clt'})
    F.gravar(f"users/{U['cli']}", {'email': 'cli@exemplo.test', 'displayName': nomes['cli'], 'role': 'cliente', 'tabs': ['chat'], 'acesso': 'ativo'})
    for k in U:
        F.gravar(f'perfis/{U[k]}', {'displayName': nomes[k], 'email': f'{k}@exemplo.test'})
    F.gravar('tabs/chat', {'label': 'Chat', 'url': 'tools/chat/index.html', 'order': 0})
    ts = {'__ts__': '2026-12-10T12:00:00Z'}
    conv = lambda a, b2, cid: F.gravar(f'conversas/{cid}', {'participantes': [U[a], U[b2]], 'tipo': 'individual', 'criadoPor': U[a], 'criadoEm': ts,
                                                            'ultimaMensagemEm': ts, 'ultimaMensagemPreview': 'oi', 'ultimaMensagemAutor': U[a], 'naoLidoPor': {U[a]: 0, U[b2]: 0}})
    conv('ana', 'beto', 'cv-ab'); conv('carla', 'beto', 'cv-cb')
    F.gravar('conversas/cv-grupo', {'participantes': [U['ana'], U['beto'], U['carla']], 'tipo': 'grupo', 'nomeGrupo': 'Equipe fictícia', 'criadoPor': U['ana'],
                                    'criadoEm': ts, 'ultimaMensagemEm': ts, 'ultimaMensagemPreview': 'oi', 'naoLidoPor': {}})

    srv = F.subir_site()
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=F.ARGS_NAVEGADOR + MIDIA)
        ca, pa = entrar(b, 'ana@exemplo.test')
        cb, pb = entrar(b, 'beto@exemplo.test')
        cc, pc = entrar(b, 'carla@exemplo.test')
        fa, fb, fc = frame_chat(pa), frame_chat(pb), frame_chat(pc)
        ok(fa and fb and fc, 'Chat carregado dentro do Portal para os três')
        ok(all(x.evaluate("window.__fbChamadas && window.__fbChamadas.disponivel()") for x in (pa, pb, pc)), 'ligações ativas na moldura do Portal (equipe)')

        # ---- grupo: sem botão
        abrir_conversa(fa, 'cv-grupo')
        ok(fa.evaluate("document.getElementById('btn-ligar').style.display === 'none'"), 'conversa em grupo: sem botão Ligar')
        # ---- 1) ligação atendida
        abrir_conversa(fa, 'cv-ab')
        ok(fa.evaluate("document.getElementById('btn-ligar').style.display !== 'none'"), 'conversa com uma pessoa: botão Ligar aparece')
        fa.evaluate("document.getElementById('btn-ligar').click()")
        ok(esperar_cartao(pa, "c.indexOf('saindo') >= 0 && t.indexOf('Beto') >= 0 && t.indexOf('Cancelar') >= 0", 10000), 'Ana vê "Chamando Beto" com Cancelar', cartao(pa))
        ok(esperar_cartao(pb, "c.indexOf('entrando') >= 0 && t.indexOf('Ana Fictícia') >= 0 && t.indexOf('Atender') >= 0 && t.indexOf('Recusar') >= 0", 15000),
           'toca para o Beto: "Ana Fictícia está ligando" com Atender e Recusar', cartao(pb))
        ch = [c for c in chamadas() if c.get('status') == 'tocando']
        ok(len(ch) == 1 and ch[0]['de'] == U['ana'] and ch[0]['para'] == U['beto'] and ch[0]['conversaId'] == 'cv-ab' and 'v=0' in ch[0]['oferta']['sdp'],
           'registro da chamada no Firestore (tocando, com a oferta)', ch)
        if FOTOS: pb.screenshot(path=os.path.join(FOTOS, 'chamada-tocando.png'))
        pb.click('#fbch [data-ch="atender"]')
        conectou = esperar_cartao(pa, "t.indexOf('Em ligação') >= 0", 25000) and esperar_cartao(pb, "t.indexOf('Em ligação') >= 0", 25000)
        ok(conectou, 'atendeu: os dois em "Em ligação" (WebRTC conectado)', cartao(pa) + ' || ' + cartao(pb))
        ea, eb = estado(pa), estado(pb)
        ok(ea and eb and ea['estado'] == 'conectada' and eb['estado'] == 'conectada', 'estado conectada dos dois lados', [ea, eb])
        audio = lambda pg: pg.evaluate("(() => { const a = document.querySelector('#fbch audio'); const s = a && a.srcObject; return s ? s.getAudioTracks().filter(t => t.readyState === 'live').length : 0; })()")
        ok(audio(pa) == 1 and audio(pb) == 1, 'cada lado recebe o áudio do outro (1 faixa ao vivo)', [audio(pa), audio(pb)])
        ch = F.ler(f"chamadas/{ch[0]['_id']}") if ch else {}
        ok(ch.get('status') == 'atendida' and ch.get('resposta', {}).get('type') == 'answer', 'registro atendida com a resposta', ch.get('status'))
        if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'chamada-em-ligacao.png'))
        pa.click('#fbch [data-ch="mudo"]')
        ok(esperar_cartao(pa, "t.indexOf('microfone está desligado') >= 0", 3000) and pa.evaluate("window.FBChamadas._estado().mudo"), 'mudo: aviso e microfone desligado')
        pa.click('#fbch [data-ch="mudo"]')

        # ---- 2) Carla liga para Beto ocupado
        abrir_conversa(fc, 'cv-cb')
        fc.evaluate("document.getElementById('btn-ligar').click()")
        ok(esperar_cartao(pc, "t.indexOf('está em outra ligação') >= 0", 20000), 'Carla liga para o Beto ocupado: "está em outra ligação"', cartao(pc))
        ok(esperar_cartao(pb, "t.indexOf('Em ligação') >= 0 && t.indexOf('Ana') >= 0", 3000), 'a ligação do Beto com a Ana continua', cartao(pb))

        time.sleep(2.2)
        pb.click('#fbch [data-ch="desligar"]')
        ok(esperar_cartao(pa, "c.indexOf('fim') >= 0 && t.indexOf('Ligação encerrada') >= 0", 8000), 'Beto desliga: Ana vê "Ligação encerrada · duração"', cartao(pa))
        ok(not estado(pa) and not estado(pb), 'ninguém fica preso em ligação')
        fim = [c for c in chamadas() if c.get('conversaId') == 'cv-ab'][0]
        ok(fim.get('status') == 'encerrada' and fim.get('encerradaPor') == U['beto'] and (fim.get('duracao') or 0) >= 2, 'registro encerrado pelo Beto, com a duração', fim.get('status'))
        F.ate(lambda: any(m.get('tipo') == 'chamada' for m in mensagens('cv-ab')), 10)
        ms = [m for m in mensagens('cv-ab') if m.get('tipo') == 'chamada']
        ok(len(ms) == 1 and ms[0]['chamadaStatus'] == 'atendida' and ms[0]['autorUid'] == U['ana'] and ms[0]['chamadaDuracao'] >= 2 and 'Ligação de voz' in ms[0]['texto'],
           'na conversa: "Ligação de voz (duração)" registrada uma vez, por quem ligou', ms)
        abrir_conversa(fb, 'cv-ab')
        ok(F.ate(lambda: fb.evaluate("[...document.querySelectorAll('.msg-chamada')].some(e => e.innerText.indexOf('Ligação de voz') >= 0)"), 8),
           'Beto vê "Ligação de voz · duração" na conversa')
        carla_ms = [m for m in mensagens('cv-cb') if m.get('tipo') == 'chamada']
        ok(len(carla_ms) == 1 and carla_ms[0]['chamadaStatus'] == 'ocupado', 'conversa da Carla registra "em outra ligação"', carla_ms)

        # ---- 3) recusada
        time.sleep(3)
        fa.evaluate("document.getElementById('btn-ligar').click()")
        ok(esperar_cartao(pb, "c.indexOf('entrando') >= 0", 15000), 'segunda ligação toca para o Beto')
        pb.click('#fbch [data-ch="recusar"]')
        ok(esperar_cartao(pa, "t.indexOf('não pode atender agora') >= 0", 10000), 'Beto recusa: Ana vê "Beto não pode atender agora"', cartao(pa))
        F.ate(lambda: len([m for m in mensagens('cv-ab') if m.get('tipo') == 'chamada']) == 2, 10)
        ok(any(m.get('chamadaStatus') == 'recusada' for m in mensagens('cv-ab')), 'registro "recusada" na conversa')

        # ---- 4) cancelada enquanto toca = chamada perdida para o Beto
        time.sleep(3)
        abrir_conversa(fb, 'cv-cb')   # Beto fora da conversa com a Ana: a perdida conta como não lida
        time.sleep(1)
        antes = ((F.ler('conversas/cv-ab') or {}).get('naoLidoPor') or {}).get(U['beto'], 0)
        fa.evaluate("document.getElementById('btn-ligar').click()")
        ok(esperar_cartao(pb, "c.indexOf('entrando') >= 0", 15000), 'terceira ligação toca para o Beto')
        esperar_cartao(pa, "t.indexOf('Cancelar') >= 0 && c.indexOf('saindo') >= 0", 5000)
        time.sleep(1)
        pa.click('#fbch [data-ch="cancelar"]')
        ok(esperar_cartao(pb, "t.indexOf('Chamada perdida de Ana') >= 0 || c === '' ", 10000), 'Ana cancela: o toque para e o Beto vê "Chamada perdida de Ana"', cartao(pb))
        F.ate(lambda: any(m.get('chamadaStatus') == 'perdida' for m in mensagens('cv-ab')), 10)
        perd = [m for m in mensagens('cv-ab') if m.get('chamadaStatus') == 'perdida']
        ok(len(perd) == 1 and perd[0]['texto'] == 'Chamada perdida', 'registro "Chamada perdida" na conversa', perd)
        cv = F.ler('conversas/cv-ab') or {}
        ok((cv.get('naoLidoPor') or {}).get(U['beto'], 0) >= 1 and 'Chamada perdida' in cv.get('ultimaMensagemPreview', ''),
           'conversa fica com não lida para o Beto e a prévia "📞 Chamada perdida"', [antes, cv.get('naoLidoPor'), cv.get('ultimaMensagemPreview')])
        abrir_conversa(fb, 'cv-ab')
        F.ate(lambda: fb.evaluate("[...document.querySelectorAll('.msg-chamada')].some(e => e.innerText.indexOf('Chamada perdida de Ana') >= 0 && e.querySelector('[data-ligar-de-volta]'))"), 8)
        txt_b = fb.evaluate("[...document.querySelectorAll('.msg-chamada')].map(e => e.innerText.replace(/\\n/g, ' ')).join(' | ')")
        ok('Chamada perdida de Ana' in txt_b and 'Ligar de volta' in txt_b, 'Beto vê "Chamada perdida de Ana" com "Ligar de volta"', txt_b)
        txt_a = fa.evaluate("[...document.querySelectorAll('.msg-chamada')].map(e => e.innerText.replace(/\\n/g, ' ')).join(' | ')")
        ok('Você ligou' in txt_a and 'recusada' in txt_a and 'Ligar de volta' not in txt_a, 'Ana vê "Você ligou · recusada / não atendida" (sem "Ligar de volta")', txt_a)
        if FOTOS: pb.screenshot(path=os.path.join(FOTOS, 'chamada-perdida-chat.png'))
        # ligar de volta
        time.sleep(3)
        fb.evaluate("document.querySelector('[data-ligar-de-volta]').click()")
        ok(esperar_cartao(pa, "c.indexOf('entrando') >= 0 && t.indexOf('Beto') >= 0", 15000), '"Ligar de volta" liga para a Ana', cartao(pa))
        pa.click('#fbch [data-ch="atender"]')
        ok(esperar_cartao(pa, "t.indexOf('Em ligação') >= 0", 25000), 'Ana atende a volta e conecta', cartao(pa))
        pa.click('#fbch [data-ch="desligar"]')
        ok(esperar_cartao(pb, "c.indexOf('fim') >= 0", 8000), 'Ana desliga: Beto vê o fim', cartao(pb))

        # ---- 6) videochamada (v368): câmera, tela, ampliar
        time.sleep(3)
        abrir_conversa(fa, 'cv-ab')
        ok(fa.evaluate("document.getElementById('btn-video').style.display !== 'none'"), 'botão Vídeo aparece na conversa com uma pessoa')
        fa.evaluate("document.getElementById('btn-video').click()")
        ok(esperar_cartao(pb, "c.indexOf('entrando') >= 0", 15000), 'videochamada toca para o Beto')
        ofertas = sorted(chamadas(), key=lambda x: x.get('criadoEm') or '')
        tam = len(ofertas[-1]['oferta']['sdp']) if ofertas else 0
        ok(0 < tam < 30000, 'oferta com os canais de vídeo cabe no limite das regras (%d de 30000 caracteres)' % tam, tam)
        pb.click('#fbch [data-ch="atender"]')
        ok(esperar_cartao(pa, "t.indexOf('Em ligação') >= 0 || c.indexOf('video') >= 0", 25000), 'videochamada conecta', cartao(pa))
        frames = lambda pg, sel: pg.evaluate("(s) => { const v = document.querySelector(s); return v && v.srcObject ? v.videoWidth : 0; }", sel)
        F.esperar(pb, "(() => { const v = document.querySelector('#fbch .v-principal'); return v && v.srcObject && v.videoWidth > 0; })()", 15000)
        ea, eb = estado(pa), estado(pb)
        ok(ea and ea['camera'] and ea['temVideo'], 'quem ligou pelo "Vídeo" já entra com a câmera ligada', ea)
        ok(eb and eb['remCam'] and frames(pb, '#fbch .v-principal') > 0, 'Beto vê a imagem da câmera da Ana', [eb, frames(pb, '#fbch .v-principal')])
        ok(pa.evaluate("document.getElementById('fbch').classList.contains('video') && document.querySelector('#fbch .v-eu').classList.contains('on')"),
           'Ana vê a própria câmera pequena no canto')
        ok('A câmera de Beto está desligada' in cartao(pa), 'Ana vê "A câmera de Beto está desligada"', cartao(pa))
        if FOTOS: pb.screenshot(path=os.path.join(FOTOS, 'video-beto-ve-ana.png'))
        # Beto liga a câmera
        pb.click('#fbch [data-ch="camera"]')
        F.esperar(pa, "(() => { const v = document.querySelector('#fbch .v-principal'); return v && v.srcObject && v.videoWidth > 0; })()", 15000)
        ok(estado(pb)['camera'] and estado(pa)['remCam'] and frames(pa, '#fbch .v-principal') > 0, 'Beto liga a câmera e a Ana vê', [estado(pb), estado(pa)])
        # Beto compartilha a tela
        pb.click('#fbch [data-ch="tela"]')
        tela_ok = F.esperar(pa, "window.FBChamadas._estado() && window.FBChamadas._estado().remTela", 15000)
        F.esperar(pa, "(() => { const v = document.querySelector('#fbch .v-outro'); return v && v.classList.contains('on') && v.videoWidth > 0; })()", 10000)
        F.esperar(pa, "(() => { const v = document.querySelector('#fbch .v-principal'); return v && v.videoWidth > 0; })()", 15000)
        ok(tela_ok and estado(pb)['tela'], 'Beto compartilha a tela', [estado(pb), estado(pa)])
        ok('Beto está compartilhando a tela' in cartao(pa) and frames(pa, '#fbch .v-principal') > 0 and frames(pa, '#fbch .v-outro') > 0,
           'Ana vê a tela do Beto grande e a câmera dele pequena', [cartao(pa), frames(pa, '#fbch .v-principal'), frames(pa, '#fbch .v-outro')])
        ok('Você está compartilhando a tela' in cartao(pb), 'Beto vê o aviso "Você está compartilhando a tela"', cartao(pb))
        pa.click('#fbch [data-ch="ampliar"]')
        ok(pa.evaluate("document.getElementById('fbch').classList.contains('grande')"), 'ampliar deixa a janela grande')
        if FOTOS: pa.screenshot(path=os.path.join(FOTOS, 'video-ana-ve-tela-grande.png'))
        pa.click('#fbch [data-ch="ampliar"]')
        ok(not pa.evaluate("document.getElementById('fbch').classList.contains('grande')"), 'diminuir volta ao canto')
        pb.click('#fbch [data-ch="tela"]')
        ok(F.esperar(pa, "!window.FBChamadas._estado().remTela", 8000), 'parar de compartilhar: some da tela da Ana')
        pb.click('#fbch [data-ch="camera"]')
        ok(F.esperar(pa, "!window.FBChamadas._estado().remCam", 8000), 'Beto desliga a câmera: a Ana deixa de ver')
        time.sleep(1.5)
        pa.click('#fbch [data-ch="desligar"]')
        ok(esperar_cartao(pb, "c.indexOf('fim') >= 0", 8000), 'videochamada encerrada dos dois lados')
        ok(pa.evaluate("!document.querySelector('#fbch .v-eu').srcObject") and pb.evaluate("!document.querySelector('#fbch .v-principal').srcObject"),
           'câmera e telas param ao desligar')
        ok(F.ate(lambda: any(m.get('chamadaVideo') and m.get('chamadaStatus') == 'atendida' for m in mensagens('cv-ab')), 10)
           and F.ate(lambda: fb.evaluate("[...document.querySelectorAll('.msg-chamada')].some(e => e.innerText.indexOf('Videochamada') >= 0)"), 8),
           'na conversa: "Videochamada · duração"')

        # ---- 5) cliente
        cx, px = entrar(b, 'cli@exemplo.test')
        time.sleep(2)
        ok(not px.evaluate("!!(window.__fbChamadas && window.__fbChamadas.disponivel())"), 'cliente: ligações desligadas')
        r = F.sdk(px, "await firebase.firestore().collection('chamadas').where('para', '==', firebase.auth().currentUser.uid).where('status', '==', 'tocando').get(); return 1;")
        ok(r.startswith('ok') or 'permission' in r, 'cliente não quebra nada ao consultar (sem conversa = sem ligação)', r)
        b.close()

    print('\nPedidos à produção:', F.pedidos_producao or 'nenhum')
    print('Erros de script:', erros_js or 'nenhum')
    erros_console = [c for c in F.console if 'ERRO' in c and ('chamad' in c.lower() or 'ligaç' in c.lower())]
    print('Erros no console ligados às chamadas:', erros_console or 'nenhum')
    print('RESULTADO:', 'TUDO OK' if not falhas and not erros_js else f'{len(falhas)} falha(s)')
    sys.exit(1 if falhas or erros_js else 0)


if __name__ == '__main__':
    main()
