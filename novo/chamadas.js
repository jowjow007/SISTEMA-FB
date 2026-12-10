/* ============================================================
 * Ligações de voz e vídeo entre a equipe (v367 voz; v368 câmera e compartilhar a tela)
 * ============================================================
 * Roda na moldura do Portal (index.html), não dentro do Chat: assim a ligação toca em qualquer aba e não cai
 * ao trocar de página. O botão "Ligar" fica na conversa do Chat (tools/chat), que chama window.__fbChamadas.ligar.
 *
 * Como funciona (WebRTC, nativo do Chrome/Edge/WebView2):
 *  - o áudio vai direto de um computador ao outro, criptografado (DTLS-SRTP); nada é gravado;
 *  - o "aperto de mão" passa pelo Firestore, em chamadas/{id}: quem liga grava a oferta (status "tocando"),
 *    quem atende grava a resposta (status "atendida"); depois só muda o status (encerrada, recusada…);
 *  - cada lado só grava depois de juntar todos os caminhos de rede (sem subcoleção de candidatos);
 *  - fora da rede do escritório, um servidor TURN da Cloudflare repassa o áudio quando a conexão direta não passa
 *    (credenciais curtas pedidas ao Worker portal-fb-push, rota /turn). Sem ele, só STUN (conexão direta).
 *  - quem ligou registra o resultado na conversa do Chat (mensagem tipo "chamada": perdida, duração…), o que já
 *    conta como não lida e avisa o celular de quem não atendeu.
 * ============================================================ */
(function(){
  'use strict';
  var TEMPO_TOQUE = 45000;          // chama por 45 s; depois vira "perdida"
  var TEMPO_CONECTAR = 25000;       // atendeu e não conectou em 25 s: falhou
  var APARELHO = Math.random().toString(36).slice(2, 10);   // esta janela (a pessoa pode estar em dois aparelhos)
  var STUN = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

  var db = null, FV = null, auth = null, meuUid = null, meuNome = '', ops = {};
  var unsubEntrada = null, atual = null, gelo = { lista: null, expira: 0, pedindo: null };
  var ui = null, somTimer = null, ac = null, relogio = null, fimTimer = null;

  function noop(){}
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function primeiro(n){ return String(n || '').trim().split(/\s+/)[0] || 'Colega'; }
  function iniciais(n){ var p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase(); }
  function mmss(s){ s = Math.max(0, Math.round(s || 0)); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); }

  // ---------------- som (WebAudio: sem arquivo) ----------------
  function audioCtx(){
    var C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    if (!ac) { try { ac = new C(); } catch (e) { return null; } }
    if (ac.state === 'suspended') ac.resume().catch(noop);
    return ac;
  }
  function bip(freqs, dur, vol){
    var c = audioCtx(); if (!c) return;
    var t = c.currentTime, g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.setValueAtTime(vol, t + dur - 0.05); g.gain.linearRampToValueAtTime(0, t + dur);
    g.connect(c.destination);
    freqs.forEach(function(f){ var o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + dur + 0.02); });
  }
  function tocarSom(tipo){
    pararSom();
    var passo = tipo === 'entrada'
      ? function(){ bip([660], 0.16, 0.22); setTimeout(function(){ bip([880], 0.16, 0.22); }, 200); setTimeout(function(){ bip([660, 990], 0.28, 0.16); }, 400); }
      : function(){ bip([425], 1.0, 0.09); };      // chamando: tom do Brasil (1 s ligado, 4 s desligado)
    passo(); somTimer = setInterval(passo, tipo === 'entrada' ? 2200 : 5000);
  }
  function pararSom(){ if (somTimer) { clearInterval(somTimer); somTimer = null; } }
  function somCurto(){ bip([480, 620], 0.12, 0.12); setTimeout(function(){ bip([380], 0.18, 0.12); }, 160); }

  // ---------------- tela ----------------
  function montarUI(){
    if (ui) return ui;
    var css = document.createElement('style');
    css.textContent =
      '#fbch{position:fixed;right:22px;bottom:22px;z-index:2147483000;width:310px;max-width:calc(100vw - 28px);font-family:inherit;color:#f3ece4;display:none;}' +
      '#fbch.show{display:block;animation:fbchIn .22s ease-out;}' +
      '@keyframes fbchIn{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}' +
      '#fbch .cx{background:rgba(32,22,22,.97);border:1px solid rgba(255,255,255,.12);border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.55);padding:18px 18px 16px;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);}' +
      '#fbch .top{display:flex;align-items:center;gap:12px;}' +
      '#fbch .av{position:relative;flex:0 0 auto;width:52px;height:52px;border-radius:50%;background:#5a2a2a center/cover no-repeat;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:1.05rem;color:#fff;}' +
      '#fbch.entrando .av::after,#fbch.saindo .av::after{content:"";position:absolute;inset:-6px;border-radius:50%;border:2px solid #2ECC71;animation:fbchPulso 1.6s ease-out infinite;}' +
      '@keyframes fbchPulso{from{opacity:.9;transform:scale(.9)}to{opacity:0;transform:scale(1.35)}}' +
      '#fbch .nm{font-weight:600;font-size:1rem;line-height:1.25;overflow-wrap:anywhere;}' +
      '#fbch .st{font-size:.78rem;color:#bfb3a8;margin-top:3px;}' +
      '#fbch .st.erro{color:#ff9d93;}' +
      '#fbch .tm{font-variant-numeric:tabular-nums;color:#2ECC71;font-weight:600;}' +
      '#fbch .bts{display:flex;gap:10px;margin-top:16px;justify-content:center;}' +
      '#fbch .bt{flex:1 1 0;display:inline-flex;align-items:center;justify-content:center;gap:7px;border:0;border-radius:99px;padding:10px 12px;font:inherit;font-size:.86rem;font-weight:600;cursor:pointer;color:#fff;transition:filter .15s,transform .1s;}' +
      '#fbch .bt:hover{filter:brightness(1.12);} #fbch .bt:active{transform:scale(.97);}' +
      '#fbch .bt.ok{background:#1f9d55;} #fbch .bt.nao{background:#c0392b;} #fbch .bt.neutro{background:rgba(255,255,255,.12);}' +
      '#fbch .bt.neutro.on{background:#e0963c;}' +
      '#fbch .bt svg{width:17px;height:17px;flex:0 0 auto;}' +
      '#fbch .nota{font-size:.7rem;color:#9d9087;margin-top:10px;text-align:center;line-height:1.4;}' +
      '@media (max-width:600px){#fbch{left:14px;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));width:auto;}}' +
      // em ligação: botões redondos só com ícone (mudo, câmera, tela, ampliar, desligar)
      '#fbch.em-chamada .bt{flex:0 0 auto;width:46px;height:46px;padding:0;border-radius:50%;}' +
      '#fbch.em-chamada .bt span{display:none;}' +
      '#fbch.em-chamada .bt svg{width:20px;height:20px;}' +
      // vídeo (v368): janela maior com a imagem do outro, a sua câmera pequena no canto e o botão ampliar
      '#fbch.video{width:min(720px,calc(100vw - 28px));}' +
      '#fbch.video.grande{left:14px;right:14px;top:14px;bottom:14px;width:auto;}' +
      '#fbch.video.grande .cx{height:100%;display:flex;flex-direction:column;box-sizing:border-box;}' +
      '#fbch .vid{display:none;position:relative;margin-top:12px;border-radius:12px;overflow:hidden;background:#000;aspect-ratio:16/9;}' +
      '#fbch.video .vid{display:block;}' +
      '#fbch.video.grande .vid{flex:1 1 auto;aspect-ratio:auto;min-height:0;}' +
      '#fbch .v-principal{display:block;width:100%;height:100%;object-fit:contain;background:#000;}' +
      '#fbch .v-pip{position:absolute;bottom:10px;width:24%;max-width:220px;aspect-ratio:16/9;object-fit:cover;border-radius:8px;border:2px solid rgba(255,255,255,.35);background:#111;display:none;}' +
      '#fbch .v-pip.on{display:block;}' +
      '#fbch .v-eu{right:10px;transform:scaleX(-1);}' +
      '#fbch .v-outro{right:calc(24% + 20px);}' +
      '#fbch .v-aviso{position:absolute;left:10px;top:10px;background:rgba(0,0,0,.6);color:#fff;font-size:.74rem;padding:4px 10px;border-radius:99px;display:none;}' +
      '#fbch .v-aviso.on{display:block;}' +
      '#fbch .v-vazio{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:20px;color:#bfb3a8;font-size:.84rem;pointer-events:none;}' +
      '#fbch.video .top{display:none;}' +
      '#fbch .v-nome{position:absolute;left:10px;bottom:10px;background:rgba(0,0,0,.55);color:#fff;font-size:.78rem;padding:4px 10px;border-radius:99px;}' +
      '#fbch .v-nome .tm{color:#7be3a4;}';
    document.head.appendChild(css);
    var el = document.createElement('div');
    el.id = 'fbch'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-live', 'polite');
    el.innerHTML = '<div class="cx"><div class="top"><div class="av"></div><div style="min-width:0"><div class="nm"></div><div class="st"></div></div></div>' +
      '<div class="vid"><video class="v-principal" autoplay playsinline muted></video><div class="v-vazio"></div>' +
      '<video class="v-pip v-outro" autoplay playsinline muted></video><video class="v-pip v-eu" autoplay playsinline muted></video>' +
      '<span class="v-aviso"></span><span class="v-nome"></span></div>' +
      '<div class="bts"></div><div class="nota"></div></div>' +
      '<audio autoplay playsinline style="display:none"></audio>';
    document.body.appendChild(el);
    el.addEventListener('click', function(e){
      var b = e.target.closest('[data-ch]'); if (!b || !atual) return;
      var c = atual, a = b.getAttribute('data-ch');
      if (a === 'atender') atender(c);
      else if (a === 'recusar') encerrar(c, 'recusada');
      else if (a === 'cancelar') encerrar(c, c.estado === 'tocando' || c.estado === 'preparando' ? 'cancelada' : 'encerrada');
      else if (a === 'desligar') encerrar(c, 'encerrada');
      else if (a === 'mudo') alternarMudo(c);
      else if (a === 'camera') alternarCamera(c);
      else if (a === 'tela') alternarTela(c);
      else if (a === 'ampliar') { c.grande = !c.grande; redesenhar(c); }
    });
    ui = { el: el, av: el.querySelector('.av'), nm: el.querySelector('.nm'), st: el.querySelector('.st'), bts: el.querySelector('.bts'), nota: el.querySelector('.nota'), audio: el.querySelector('audio'),
      vPrincipal: el.querySelector('.v-principal'), vOutro: el.querySelector('.v-outro'), vEu: el.querySelector('.v-eu'),
      vAviso: el.querySelector('.v-aviso'), vVazio: el.querySelector('.v-vazio'), vNome: el.querySelector('.v-nome') };
    return ui;
  }
  var ICO = {
    tel: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>',
    desl: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1a1 1 0 0 1-.56.9 11.3 11.3 0 0 0-2.66 1.85 1 1 0 0 1-1.4 0L.29 13.08a1 1 0 0 1 0-1.41A16.9 16.9 0 0 1 12 7c4.5 0 8.6 1.75 11.7 4.67a1 1 0 0 1 0 1.41l-2.48 2.49a1 1 0 0 1-1.4 0 11.2 11.2 0 0 0-2.67-1.85 1 1 0 0 1-.56-.9v-3.1A15 15 0 0 0 12 9z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2.5" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5"/></svg>',
    cam: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/></svg>',
    camOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15.5 13.5v2A2.5 2.5 0 0 1 13 18H5a2.5 2.5 0 0 1-2.5-2.5v-7A2.5 2.5 0 0 1 5 6h1.5M10 6h3a2.5 2.5 0 0 1 2.5 2.5v2l6-3.5v10M3 3l18 18"/></svg>',
    tela: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4M12 13.5V7.5M9.2 10.2 12 7.4l2.8 2.8"/></svg>',
    ampliar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
    reduzir: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
    micOff: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M15 9.3V5.5a3 3 0 0 0-5.7-1.3M9 9v2.5a3 3 0 0 0 4.6 2.5M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 10.6 6M12 18v3.5M3 3l18 18"/></svg>'
  };
  function mostrar(c, modo, status, erro){
    var u = montarUI();
    if (fimTimer) { clearTimeout(fimTimer); fimTimer = null; }
    u.el.className = 'show ' + modo;
    u.nm.textContent = c.outroNome || 'Colega';
    var foto = c.foto || (ops.fotoDe ? ops.fotoDe(c.outroUid) : '');
    if (foto && !/^(https:|data:image\/)/.test(foto)) foto = '';
    u.av.style.backgroundImage = foto ? 'url("' + String(foto).replace(/"/g, '%22') + '")' : '';
    u.av.textContent = foto ? '' : iniciais(c.outroNome);
    u.st.className = 'st' + (erro ? ' erro' : '');
    u.st.innerHTML = status || '';
    var b = '';
    if (modo === 'entrando') b = '<button type="button" class="bt nao" data-ch="recusar">' + ICO.desl + ' Recusar</button><button type="button" class="bt ok" data-ch="atender">' + ICO.tel + ' Atender</button>';
    else if (modo === 'saindo') b = '<button type="button" class="bt nao" data-ch="cancelar">' + ICO.desl + ' Cancelar</button>';
    else if (modo === 'em-chamada') {
      var bt = function(acao, cls, ico, rot, on){ return '<button type="button" class="bt ' + cls + (on ? ' on' : '') + '" data-ch="' + acao + '" title="' + rot + '" aria-label="' + rot + '"' +
        (on != null ? ' aria-pressed="' + (on ? 'true' : 'false') + '"' : '') + '>' + ico + '<span> ' + rot + '</span></button>'; };
      var podeVideo = c.temVideo && c.estado === 'conectada';
      b = bt('mudo', 'neutro', c.mudo ? ICO.micOff : ICO.mic, c.mudo ? 'Ligar o microfone' : 'Desligar o microfone (mudo)', !!c.mudo) +
        (podeVideo ? bt('camera', 'neutro', c.camTrack ? ICO.cam : ICO.camOff, c.camTrack ? 'Desligar a câmera' : 'Ligar a câmera', !!c.camTrack) : '') +
        (podeVideo && telaDisponivel() ? bt('tela', 'neutro', ICO.tela, c.telaTrack ? 'Parar de compartilhar a tela' : 'Compartilhar a tela', !!c.telaTrack) : '') +
        (podeVideo && temImagem(c) ? bt('ampliar', 'neutro', c.grande ? ICO.reduzir : ICO.ampliar, c.grande ? 'Diminuir a janela' : 'Ampliar a janela') : '') +
        bt('desligar', 'nao', ICO.desl, 'Desligar');
    }
    u.bts.innerHTML = b;
    u.bts.style.display = b ? '' : 'none';
    u.nota.textContent = modo === 'entrando' ? 'Ligação de voz pelo Portal' : '';
    if (modo === 'entrando') { var at = u.bts.querySelector('[data-ch="atender"]'); if (at) try { at.focus({ preventScroll: true }); } catch (e) {} }
    if (modo === 'em-chamada') pintarVideo(c);
  }
  function statusEmLigacao(c){
    return 'Em ligação · <span class="tm">' + mmss((Date.now() - (c.inicio || Date.now())) / 1000) + '</span>' +
      (c.mudo ? ' · <b style="color:#e0963c">seu microfone está desligado</b>' : '');
  }
  function redesenhar(c){ if (atual === c && c.estado === 'conectada') mostrar(c, 'em-chamada', statusEmLigacao(c)); }

  // ---------------- vídeo e tela (v368) ----------------
  // Os dois canais de vídeo (câmera e tela) e o canal de dados já vão na oferta, sem imagem: ligar a câmera ou a tela
  // no meio da ligação só troca a faixa (replaceTrack), sem renegociar. O canal de dados avisa o outro lado do que está ligado.
  function telaDisponivel(){ return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia); }
  function temImagem(c){ return !!((c.remTelaOn && c.remTela) || (c.remCamOn && c.remCam) || c.camTrack || c.telaTrack); }
  function prepararVideo(c, criar){
    if (criar) {
      c.tvCam = c.pc.addTransceiver('video', { direction: 'sendrecv' });
      c.tvTela = c.pc.addTransceiver('video', { direction: 'sendrecv' });
      abrirCanal(c, c.pc.createDataChannel('estado'));
    } else {
      var vs = c.pc.getTransceivers().filter(function(t){ return t.receiver && t.receiver.track && t.receiver.track.kind === 'video'; });
      c.tvCam = vs[0] || null; c.tvTela = vs[1] || null;
      [c.tvCam, c.tvTela].forEach(function(t){ if (t) try { t.direction = 'sendrecv'; } catch (e) {} });
    }
    c.temVideo = !!(c.tvCam && c.tvTela);
  }
  function abrirCanal(c, dc){
    c.dc = dc;
    dc.onopen = function(){ enviarEstado(c); };
    dc.onmessage = function(ev){
      var m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || m.t !== 'estado') return;
      c.remCamOn = !!m.cam; c.remTelaOn = !!m.tela;
      if (m.cam || m.tela) c.usouVideo = true;
      redesenhar(c);
    };
  }
  function enviarEstado(c){
    if (c.dc && c.dc.readyState === 'open') try { c.dc.send(JSON.stringify({ t: 'estado', cam: !!c.camTrack, tela: !!c.telaTrack })); } catch (e) {}
  }
  function trocarFaixa(tv, t){ if (tv && tv.sender) tv.sender.replaceTrack(t).catch(function(e){ console.warn('vídeo', e); }); }
  function avisoVideo(c, txt){
    if (!ui) return;
    ui.vAviso.textContent = txt; ui.vAviso.classList.add('on');
    if (!temImagem(c)) { ui.st.innerHTML = statusEmLigacao(c) + ' · <b style="color:#ff9d93">' + esc(txt) + '</b>'; }
    clearTimeout(c.timerAviso); c.timerAviso = setTimeout(function(){ c.timerAviso = null; if (ui) ui.vAviso.classList.remove('on'); redesenhar(c); }, 6000);
  }
  function alternarCamera(c){
    if (!c.tvCam || c.estado !== 'conectada' || c.ligandoCam) return;
    if (c.camTrack) {
      var t0 = c.camTrack; c.camTrack = null; c.camStream = null;
      trocarFaixa(c.tvCam, null); try { t0.stop(); } catch (e) {}
      enviarEstado(c); redesenhar(c); return;
    }
    c.ligandoCam = true;
    navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } }, audio: false }).then(function(s){
      c.ligandoCam = false;
      var t = s.getVideoTracks()[0];
      if (c.finalizado || atual !== c) { t.stop(); return; }
      c.camTrack = t; c.camStream = s; c.usouVideo = true;
      trocarFaixa(c.tvCam, t);
      t.onended = function(){ if (c.camTrack === t) { c.camTrack = null; c.camStream = null; trocarFaixa(c.tvCam, null); enviarEstado(c); redesenhar(c); } };
      enviarEstado(c); redesenhar(c);
    }).catch(function(e){
      c.ligandoCam = false;
      var n = e && e.name;
      avisoVideo(c, n === 'NotAllowedError' ? 'Sem permissão para usar a câmera.' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'Nenhuma câmera encontrada.' :
        n === 'NotReadableError' ? 'A câmera está sendo usada por outro programa.' : 'Não foi possível ligar a câmera.');
    });
  }
  function alternarTela(c){
    if (!c.tvTela || c.estado !== 'conectada' || c.ligandoTela || !telaDisponivel()) return;
    if (c.telaTrack) {
      var t0 = c.telaTrack; c.telaTrack = null;
      trocarFaixa(c.tvTela, null); try { t0.stop(); } catch (e) {}
      enviarEstado(c); redesenhar(c); return;
    }
    c.ligandoTela = true;
    navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 15, max: 30 } }, audio: false }).then(function(s){
      c.ligandoTela = false;
      var t = s.getVideoTracks()[0];
      if (c.finalizado || atual !== c) { t.stop(); return; }
      try { t.contentHint = 'detail'; } catch (e) {}   // texto nítido (documentos) em vez de movimento suave
      c.telaTrack = t; c.usouVideo = true;
      trocarFaixa(c.tvTela, t);
      // "Parar de compartilhar" na barra do navegador
      t.onended = function(){ if (c.telaTrack === t) { c.telaTrack = null; trocarFaixa(c.tvTela, null); enviarEstado(c); redesenhar(c); } };
      enviarEstado(c); redesenhar(c);
    }).catch(function(e){
      c.ligandoTela = false;
      if (e && e.name === 'NotAllowedError') return;   // a pessoa fechou a janela de escolha: nada a avisar
      avisoVideo(c, 'Não foi possível compartilhar a tela.');
    });
  }
  function porSrc(v, s){ if (v.srcObject !== s) { v.srcObject = s; if (s) { var p = v.play(); if (p && p.catch) p.catch(noop); } } }
  function pintarVideo(c){
    var u = ui; if (!u || atual !== c) return;
    var remTela = c.remTelaOn && c.remTela, remCam = c.remCamOn && c.remCam;
    var principal = remTela ? c.remTela : remCam ? c.remCam : null;
    porSrc(u.vPrincipal, principal);
    porSrc(u.vOutro, remTela && remCam ? c.remCam : null);
    porSrc(u.vEu, c.camStream || null);
    u.vOutro.classList.toggle('on', !!(remTela && remCam));
    u.vEu.classList.toggle('on', !!c.camStream);
    var nome = primeiro(c.outroNome);
    u.vVazio.textContent = principal ? '' : (c.telaTrack ? 'Você está compartilhando a tela. ' : '') + 'A câmera de ' + nome + ' está desligada.';
    if (!c.timerAviso) {
      u.vAviso.textContent = c.telaTrack ? 'Você está compartilhando a tela' : remTela ? nome + ' está compartilhando a tela' : '';
      u.vAviso.classList.toggle('on', !!(c.telaTrack || remTela));
    }
    u.vNome.innerHTML = esc(c.outroNome || '') + ' · <span class="tm">' + mmss((Date.now() - (c.inicio || Date.now())) / 1000) + '</span>' + (c.mudo ? ' · mudo' : '');
    var video = c.estado === 'conectada' && temImagem(c);
    u.el.classList.toggle('video', video);
    u.el.classList.toggle('grande', video && !!c.grande);
  }
  function esconder(ms){
    if (!ui) return;
    if (fimTimer) clearTimeout(fimTimer);
    fimTimer = setTimeout(function(){ fimTimer = null; if (!atual) ui.el.className = ''; }, ms || 0);
  }
  function atualizarRelogio(){
    if (!atual || !atual.inicio || !ui) return;
    var txt = mmss((Date.now() - atual.inicio) / 1000);
    Array.prototype.forEach.call(ui.el.querySelectorAll('.tm'), function(tm){ tm.textContent = txt; });
  }

  // ---------------- rede ----------------
  // credenciais do TURN (Cloudflare) pelo Worker; guardadas até perto de vencer. Falhou: só STUN.
  function servidores(){
    if (gelo.lista && Date.now() < gelo.expira) return Promise.resolve(gelo.lista);
    if (gelo.pedindo) return gelo.pedindo;
    var base = (typeof PUSH_CONFIG !== 'undefined' && PUSH_CONFIG.workerUrl) ? String(PUSH_CONFIG.workerUrl).replace(/\/+$/, '') : '';
    if (!base || !auth || !auth.currentUser) return Promise.resolve(STUN);
    var espera = new Promise(function(r){ setTimeout(function(){ r(null); }, 4000); });
    gelo.pedindo = Promise.race([espera, auth.currentUser.getIdToken().then(function(t){
      return fetch(base + '/turn', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + t }, body: '{}' });
    }).then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; })]).then(function(d){
      gelo.pedindo = null;
      var lista = d && Array.isArray(d.iceServers) ? d.iceServers.filter(function(s){ return s && s.urls; }) : [];
      if (!lista.length) { gelo.lista = STUN; gelo.expira = Date.now() + 10 * 60 * 1000; return STUN; }   // sem TURN: tenta de novo em 10 min
      gelo.lista = STUN.concat(lista); gelo.expira = Date.now() + Math.max(60, (Number(d.ttl) || 43200) - 600) * 1000;
      return gelo.lista;
    });
    return gelo.pedindo;
  }
  function esperarCaminhos(pc){
    return new Promise(function(r){
      if (pc.iceGatheringState === 'complete') return r();
      var t = setTimeout(r, 3500);
      pc.addEventListener('icegatheringstatechange', function(){ if (pc.iceGatheringState === 'complete') { clearTimeout(t); r(); } });
    });
  }
  function pegarMicrofone(){
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(Object.assign(new Error('sem-suporte'), { name: 'sem-suporte' }));
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
  }
  function novaConexao(c, ice){
    var pc = new RTCPeerConnection({ iceServers: ice });
    pc.ontrack = function(e){
      var u = montarUI();
      if (e.track.kind === 'video') {
        var vs = pc.getTransceivers().filter(function(t){ return t.receiver && t.receiver.track && t.receiver.track.kind === 'video'; });
        var s = new MediaStream([e.track]);
        if (vs.indexOf(e.transceiver) === 1) c.remTela = s; else c.remCam = s;
        redesenhar(c);
        return;
      }
      u.audio.srcObject = new MediaStream([e.track]);
      var p = u.audio.play(); if (p && p.catch) p.catch(noop);
    };
    pc.ondatachannel = function(e){ abrirCanal(c, e.channel); };
    pc.onconnectionstatechange = function(){
      if (atual !== c || c.finalizado) return;
      var s = pc.connectionState;
      if (s === 'connected') {
        if (c.timerConexao) { clearTimeout(c.timerConexao); c.timerConexao = null; }
        if (c.timerQueda) { clearTimeout(c.timerQueda); c.timerQueda = null; }
        if (!c.inicio) { c.inicio = Date.now(); somCurto(); }
        var primeira = c.estado !== 'conectada' && !c.jaConectou;
        c.estado = 'conectada'; c.jaConectou = true;
        mostrar(c, 'em-chamada', statusEmLigacao(c));
        if (!relogio) relogio = setInterval(atualizarRelogio, 1000);
        if (primeira && c.comVideo && c.papel === 'de') alternarCamera(c);   // "Vídeo" no Chat: a câmera de quem ligou já entra
      } else if (s === 'disconnected' && c.inicio) {
        mostrar(c, 'em-chamada', 'Conexão instável… tentando voltar', true);
        if (!c.timerQueda) c.timerQueda = setTimeout(function(){ if (atual === c && pc.connectionState !== 'connected') encerrar(c, 'falhou'); }, 12000);
      } else if (s === 'failed') {
        encerrar(c, 'falhou');
      }
    };
    return pc;
  }
  function vigiarConexao(c){
    if (c.timerConexao) clearTimeout(c.timerConexao);
    c.timerConexao = setTimeout(function(){ if (atual === c && !c.inicio) encerrar(c, 'falhou'); }, TEMPO_CONECTAR);
  }
  function alternarMudo(c){
    c.mudo = !c.mudo;
    if (c.stream) c.stream.getAudioTracks().forEach(function(t){ t.enabled = !c.mudo; });
    redesenhar(c);
  }
  function msgDoErro(e){
    var n = e && (e.name || e.message) || '';
    if (n === 'sem-suporte') return 'Este navegador não faz ligações. Use o Chrome ou o Edge atualizados, ou o app do Portal.';
    if (n === 'NotAllowedError' || n === 'SecurityError') return 'Sem permissão para usar o microfone. Libere o microfone para o Portal (cadeado ao lado do endereço) e tente de novo.';
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'Nenhum microfone encontrado neste computador.';
    if (n === 'NotReadableError') return 'O microfone está ocupado por outro programa (Teams, Meet, WhatsApp…).';
    return 'Não foi possível completar a ligação' + (e && e.message ? ': ' + e.message : '.');
  }

  // ---------------- quem liga ----------------
  function ligar(o){
    if (!db || !meuUid) { alert('As ligações ainda estão carregando. Tente de novo em instantes.'); return; }
    if (!o || !o.uid || o.uid === meuUid) return;
    if (atual) { alert('Você já está em uma ligação.'); return; }
    if (!window.RTCPeerConnection) { alert(msgDoErro({ name: 'sem-suporte' })); return; }
    audioCtx();   // o clique em "Ligar" libera o som desta página
    var c = atual = { papel: 'de', outroUid: o.uid, outroNome: o.nome || 'Colega', conversaId: o.conversaId || '', foto: o.foto || '', comVideo: !!o.video, estado: 'preparando' };
    mostrar(c, 'saindo', 'Preparando o microfone…');
    pegarMicrofone().then(function(stream){
      c.stream = stream;
      if (c.finalizado) { pararMidia(c); return; }
      mostrar(c, 'saindo', 'Chamando…');
      return servidores().then(function(ice){
        if (c.finalizado) return;
        c.pc = novaConexao(c, ice);
        stream.getTracks().forEach(function(t){ c.pc.addTrack(t, stream); });
        prepararVideo(c, true);
        return c.pc.createOffer().then(function(of){ return c.pc.setLocalDescription(of); })
          .then(function(){ return esperarCaminhos(c.pc); })
          .then(function(){
            if (c.finalizado) return;
            c.ref = db.collection('chamadas').doc(); c.id = c.ref.id;
            return c.ref.set({ de: meuUid, deNome: meuNome, para: c.outroUid, paraNome: c.outroNome, conversaId: c.conversaId,
              status: 'tocando', criadoEm: FV.serverTimestamp(), oferta: { type: 'offer', sdp: c.pc.localDescription.sdp } });
          })
          .then(function(){
            if (!c.ref) return;
            if (c.finalizado) { c.ref.update({ status: 'cancelada', encerradaEm: FV.serverTimestamp(), encerradaPor: meuUid }).catch(noop); return; }
            c.estado = 'tocando'; c.tocouEm = Date.now();
            tocarSom('saida');
            c.timerToque = setTimeout(function(){ if (atual === c && c.estado === 'tocando') encerrar(c, 'perdida'); }, TEMPO_TOQUE);
            c.unsubDoc = c.ref.onSnapshot(function(s){
              var d = s.data(); if (!d || atual !== c || c.finalizado) return;
              if (d.status === 'atendida' && d.resposta && c.estado === 'tocando') {
                c.estado = 'conectando'; pararSom(); clearTimeout(c.timerToque);
                mostrar(c, 'em-chamada', 'Conectando…');
                vigiarConexao(c);
                c.pc.setRemoteDescription({ type: 'answer', sdp: d.resposta.sdp }).catch(function(e){ falha(c, e); });
              } else if (d.status === 'recusada' || d.status === 'ocupado') fim(c, d.status);
              else if (d.status === 'encerrada') fim(c, d.motivo === 'falhou' ? 'falhou' : 'encerrada');
            }, noop);
          });
      });
    }).catch(function(e){ falha(c, e); });
  }

  // ---------------- quem recebe ----------------
  function ouvirEntrada(){
    if (unsubEntrada) unsubEntrada();
    unsubEntrada = db.collection('chamadas').where('para', '==', meuUid).where('status', '==', 'tocando').onSnapshot(function(snap){
      snap.docChanges().forEach(function(ch){
        if (ch.type !== 'added') return;
        var d = ch.doc.data(), t = d.criadoEm && d.criadoEm.toMillis ? d.criadoEm.toMillis() : Date.now();
        if (Math.abs(Date.now() - t) > TEMPO_TOQUE + 45000) return;     // chamada esquecida (quem ligou fechou a página)
        if (atual) {
          if (atual.id !== ch.doc.id) ch.doc.ref.update({ status: 'ocupado', encerradaEm: FV.serverTimestamp(), encerradaPor: meuUid }).catch(noop);
          return;
        }
        receber(ch.doc.id, ch.doc.ref, d);
      });
    }, function(e){ console.warn('chamadas: sem acesso', e && e.code); });
  }
  function receber(id, ref, d){
    var c = atual = { papel: 'para', id: id, ref: ref, outroUid: d.de, outroNome: d.deNome || 'Colega', conversaId: d.conversaId || '', oferta: d.oferta, estado: 'entrando' };
    mostrar(c, 'entrando', 'está ligando para você…');
    tocarSom('entrada');
    try { if (window.chrome && window.chrome.webview) window.chrome.webview.postMessage('piscar'); } catch (e) {}   // app do Windows: pisca na barra de tarefas
    if (ops.aoTocar) try { ops.aoTocar(c.outroNome); } catch (e) {}
    c.timerToque = setTimeout(function(){ if (atual === c && c.estado === 'entrando') fim(c, 'sumiu'); }, TEMPO_TOQUE + 5000);
    c.unsubDoc = ref.onSnapshot(function(s){
      var x = s.data(); if (!x || atual !== c || c.finalizado) return;
      if (c.estado === 'entrando' && x.status !== 'tocando') fim(c, x.status === 'atendida' && x.aparelho !== APARELHO ? 'outro-aparelho' : 'sumiu');
      else if (c.estado === 'atendendo' && (x.status === 'cancelada' || x.status === 'perdida')) fim(c, 'sumiu');
      else if (x.status === 'encerrada') fim(c, x.motivo === 'falhou' ? 'falhou' : 'encerrada');
    }, noop);
  }
  function atender(c){
    if (c.estado !== 'entrando') return;
    c.estado = 'atendendo'; pararSom(); clearTimeout(c.timerToque);
    audioCtx();
    mostrar(c, 'em-chamada', 'Conectando…');
    pegarMicrofone().then(function(stream){
      c.stream = stream;
      if (c.finalizado) { pararMidia(c); return; }
      return servidores().then(function(ice){
        if (c.finalizado) return;
        c.pc = novaConexao(c, ice);
        return c.pc.setRemoteDescription({ type: 'offer', sdp: c.oferta.sdp })
          .then(function(){ stream.getTracks().forEach(function(t){ c.pc.addTrack(t, stream); }); prepararVideo(c, false); return c.pc.createAnswer(); })
          .then(function(a){ return c.pc.setLocalDescription(a); })
          .then(function(){ return esperarCaminhos(c.pc); })
          .then(function(){
            if (c.finalizado) return;
            return db.runTransaction(function(tx){
              return tx.get(c.ref).then(function(s){
                if (!s.exists || s.data().status !== 'tocando') throw Object.assign(new Error('ja-atendida'), { name: 'ja-atendida' });
                tx.update(c.ref, { status: 'atendida', resposta: { type: 'answer', sdp: c.pc.localDescription.sdp }, atendidaEm: FV.serverTimestamp(), aparelho: APARELHO });
              });
            }).then(function(){ vigiarConexao(c); });
          });
      });
    }).catch(function(e){ if (e && e.name === 'ja-atendida') fim(c, 'sumiu'); else falha(c, e); });
  }

  // ---------------- fim ----------------
  // ação deste lado: grava o status e fecha
  function encerrar(c, motivo, texto){
    if (!c || c.finalizado) return;
    var st = { perdida: 'perdida', cancelada: 'cancelada', recusada: 'recusada', encerrada: 'encerrada', falhou: 'encerrada' }[motivo] || 'encerrada';
    if (c.ref && !(c.papel === 'de' && c.estado === 'preparando')) {
      var dados = { status: st, encerradaEm: FV.serverTimestamp(), encerradaPor: meuUid };
      if (c.inicio) dados.duracao = Math.round((Date.now() - c.inicio) / 1000);
      if (motivo === 'falhou') dados.motivo = 'falhou';
      c.ref.update(dados).catch(noop);
    }
    fim(c, motivo, texto);
  }
  function pararMidia(c){
    if (c.stream) c.stream.getTracks().forEach(function(t){ try { t.stop(); } catch (e) {} });
    [c.camTrack, c.telaTrack].forEach(function(t){ if (t) try { t.stop(); } catch (e) {} });
    c.camTrack = c.telaTrack = c.camStream = null;
    if (c.dc) try { c.dc.close(); } catch (e) {}
    clearTimeout(c.timerAviso);
    if (c.pc) try { c.pc.close(); } catch (e) {}
  }
  function fim(c, motivo, texto){
    if (!c || c.finalizado) return;
    c.finalizado = true;
    var dur = c.inicio ? Math.round((Date.now() - c.inicio) / 1000) : 0;
    pararSom();
    ['timerToque', 'timerConexao', 'timerQueda'].forEach(function(k){ if (c[k]) clearTimeout(c[k]); });
    if (c.unsubDoc) try { c.unsubDoc(); } catch (e) {}
    pararMidia(c);
    if (ui) { try { ui.audio.pause(); } catch (e) {} ui.audio.srcObject = null; [ui.vPrincipal, ui.vOutro, ui.vEu].forEach(function(v){ v.srcObject = null; }); ui.vAviso.classList.remove('on'); }
    if (relogio) { clearInterval(relogio); relogio = null; }
    if (atual === c) atual = null;
    if (ops.aoTerminar) try { ops.aoTerminar(); } catch (e) {}
    var nome = primeiro(c.outroNome), msg;
    if (texto) msg = texto;
    else if (dur) msg = 'Ligação encerrada · ' + mmss(dur);
    else msg = {
      recusada: c.papel === 'de' ? nome + ' não pode atender agora.' : 'Ligação recusada.',
      ocupado: nome + ' está em outra ligação.',
      perdida: nome + ' não atendeu.',
      cancelada: 'Ligação cancelada.',
      'outro-aparelho': 'Atendida em outro aparelho.',
      sumiu: 'Chamada perdida de ' + nome + '.',
      falhou: 'A ligação não conectou. A rede de um dos lados pode estar bloqueando; tente de novo.',
      encerrada: 'Ligação encerrada.'
    }[motivo] || 'Ligação encerrada.';
    mostrar(c, 'fim', esc(msg), motivo === 'falhou' || motivo === 'erro');
    esconder(motivo === 'falhou' || motivo === 'erro' ? 7000 : 2600);
    if (dur || ['encerrada', 'falhou'].indexOf(motivo) < 0) somCurto();
    // quem ligou registra na conversa (uma vez só): duração, não atendida, recusada…
    if (c.papel === 'de' && c.conversaId && ops.registrar) {
      var r = null;
      if (dur) r = 'atendida';
      else if (motivo === 'recusada') r = 'recusada';
      else if (motivo === 'ocupado') r = 'ocupado';
      else if ((motivo === 'perdida' || motivo === 'cancelada') && c.tocouEm) r = 'perdida';
      else if (motivo === 'falhou' || motivo === 'erro') r = c.ref ? 'falhou' : null;
      if (r) try { ops.registrar(c.conversaId, { status: r, duracao: dur, para: c.outroUid, chamadaId: c.id || '', video: !!(c.usouVideo || c.comVideo) }); } catch (e) {}
    }
  }
  function falha(c, e){
    console.warn('ligação', e);
    if (!c || c.finalizado) return;
    if (c.papel === 'para' && c.ref && !c.inicio) {   // recebia e deu erro (ex.: microfone): avisa quem ligou
      c.ref.update({ status: 'recusada', encerradaEm: FV.serverTimestamp(), encerradaPor: meuUid, motivo: 'falhou' }).catch(noop);
      fim(c, 'erro', msgDoErro(e));
      return;
    }
    if (c.ref && c.estado !== 'preparando') c.ref.update({ status: c.inicio ? 'encerrada' : 'cancelada', encerradaEm: FV.serverTimestamp(), encerradaPor: meuUid, motivo: 'falhou' }).catch(noop);
    fim(c, 'erro', msgDoErro(e));
  }
  window.addEventListener('pagehide', function(){
    if (atual && atual.ref && !atual.finalizado) {
      var c = atual;
      var st = c.papel === 'para' && c.estado === 'entrando' ? null : (c.inicio || c.estado === 'atendendo' || c.estado === 'conectando' ? 'encerrada' : c.papel === 'de' ? 'cancelada' : null);
      if (st) c.ref.update({ status: st, encerradaEm: FV.serverTimestamp(), encerradaPor: meuUid }).catch(noop);
    }
  });

  // ---------------- API ----------------
  window.FBChamadas = {
    // opts: { db, auth, uid, nome, registrar(conversaId, info), fotoDe(uid), aoTocar(nome), aoTerminar() }
    iniciar: function(opts){
      if (!window.RTCPeerConnection || !opts || !opts.db || !opts.uid) return;
      if (meuUid === opts.uid && unsubEntrada) return;
      db = opts.db; auth = opts.auth; FV = firebase.firestore.FieldValue; meuUid = opts.uid; meuNome = opts.nome || ''; ops = opts;
      ouvirEntrada();
      setTimeout(function(){ servidores().catch(noop); }, 8000);   // já deixa o TURN pronto
    },
    parar: function(){
      if (atual) encerrar(atual, atual.papel === 'para' && atual.estado === 'entrando' ? 'recusada' : 'encerrada');
      if (unsubEntrada) { unsubEntrada(); unsubEntrada = null; }
      meuUid = null; db = null; gelo = { lista: null, expira: 0, pedindo: null };
    },
    ligar: ligar,
    emLigacao: function(){ return !!atual; },
    _estado: function(){ return atual ? { papel: atual.papel, estado: atual.estado, id: atual.id || '', inicio: atual.inicio || 0, mudo: !!atual.mudo,
      camera: !!atual.camTrack, tela: !!atual.telaTrack, remCam: !!atual.remCamOn, remTela: !!atual.remTelaOn, temVideo: !!atual.temVideo, grande: !!atual.grande } : null; }
  };
  window.__fbChamadas = { ligar: function(o){ window.FBChamadas.ligar(o); }, video: true, disponivel: function(){ return !!meuUid; } };
})();
