/* ================================================================================================
   PORTAL NOVO (/novo/) — RECORTE DA FOTO DO PERFIL (27/12/2026, v424)
   Antes a foto era cortada sozinha pelo meio e às vezes cortava o rosto. Agora abre uma janela com a foto: o quadrado
   quadriculado é o que vai aparecer; o que fica de fora aparece escurecido. Dá para arrastar, tocar num ponto para ele ir
   para o centro, usar as setinhas (ou as do teclado) e o zoom. "Usar esta foto" devolve a imagem quadrada já recortada.
   Uso: FBRecorteFoto.abrir(arquivo, { lado: 220, qualidade: 0.82 }).then(function (dataUrl) { ... })  // null = cancelou
   28/12/2026 (v430): também abre a foto que já está salva (arquivo = endereço data:image/...) para mudar o corte. O zoom vai um
   pouco abaixo do mínimo (a foto fica menor que o quadrado e a borda é preenchida com a própria foto desfocada). Com
   { inteira: true } devolve { foto, inteira }: "inteira" é a foto toda, reduzida, guardada para poder mudar o corte depois.
   ================================================================================================ */
(function () {
  'use strict';
  if (window.FBRecorteFoto) return;
  var CSS = ''
    + '.rf-veu{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,9,12,.62);'
    + '-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);opacity:0;transition:opacity 220ms ease;font-family:inherit;}'
    + '.rf-veu.aberto{opacity:1;}'
    + '.rf-caixa{width:min(440px,100%);max-height:calc(100dvh - 32px);overflow:auto;border-radius:22px;background:rgba(28,30,37,.94);color:#f3f2ee;'
    + 'border:1px solid rgba(255,255,255,.09);box-shadow:0 30px 80px -30px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,255,255,.06);padding:18px;'
    + 'scale:.96;transition:scale 250ms cubic-bezier(.22,1,.36,1);}'
    + '.rf-veu.aberto .rf-caixa{scale:1;}'
    + '.rf-cab{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:0 0 12px;}'
    + '.rf-cab h2{margin:0;font-size:16px;font-weight:600;letter-spacing:-.01em;color:#fff;}'
    + '.rf-cab p{margin:3px 0 0;font-size:12px;line-height:1.4;color:#a3a6ae;}'
    + '.rf-x{flex:0 0 auto;width:30px;height:30px;border:0;border-radius:10px;background:rgba(255,255,255,.07);color:#d7d8dc;cursor:pointer;font-size:18px;line-height:1;}'
    + '.rf-x:hover{background:rgba(255,255,255,.14);}'
    + '.rf-palco{position:relative;width:100%;aspect-ratio:1/1;border-radius:16px;overflow:hidden;background:#0d0e12;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none;}'
    + '.rf-palco.arrastando{cursor:grabbing;}'
    + '.rf-palco img{position:absolute;left:0;top:0;max-width:none;transform-origin:0 0;pointer-events:none;will-change:transform;}'
    + '.rf-palco .rf-borda{position:absolute;inset:-10%;background-size:cover;background-position:center;filter:blur(16px);}'
    + '.rf-palco.suave img{transition:transform 320ms cubic-bezier(.22,1,.36,1);}'
    + '.rf-quadro{position:absolute;left:12%;top:12%;width:76%;height:76%;border-radius:4px;box-shadow:0 0 0 9999px rgba(8,9,12,.62);outline:1.5px solid rgba(255,255,255,.95);pointer-events:none;'
    + 'background-image:linear-gradient(rgba(255,255,255,.5),rgba(255,255,255,.5)),linear-gradient(rgba(255,255,255,.5),rgba(255,255,255,.5)),linear-gradient(90deg,rgba(255,255,255,.5),rgba(255,255,255,.5)),linear-gradient(90deg,rgba(255,255,255,.5),rgba(255,255,255,.5));'
    + 'background-size:100% 1px,100% 1px,1px 100%,1px 100%;background-position:0 33.333%,0 66.666%,33.333% 0,66.666% 0;background-repeat:no-repeat;}'
    + '.rf-quadro::after{content:"";position:absolute;inset:0;border-radius:50%;border:1px dashed rgba(255,255,255,.55);}'
    + '.rf-dica{position:absolute;left:50%;bottom:8px;translate:-50% 0;padding:4px 10px;border-radius:999px;background:rgba(8,9,12,.6);color:#e6e7ea;font-size:11px;white-space:nowrap;pointer-events:none;transition:opacity .3s;}'
    + '.rf-controles{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:14px;margin:14px 2px 0;}'
    + '.rf-setas{display:grid;grid-template-columns:repeat(3,30px);grid-template-rows:repeat(3,30px);gap:3px;}'
    + '.rf-setas button,.rf-zoom button{border:0;border-radius:9px;background:rgba(255,255,255,.08);color:#e6e7ea;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:13px;}'
    + '.rf-setas button:hover,.rf-zoom button:hover{background:rgba(255,255,255,.16);}'
    + '.rf-setas button:focus-visible,.rf-zoom button:focus-visible,.rf-zoom input:focus-visible,.rf-acoes button:focus-visible,.rf-x:focus-visible{outline:2px solid #fff;outline-offset:1px;}'
    + '.rf-setas .rf-c{font-size:10px;}'
    + '.rf-zoom{display:flex;align-items:center;gap:8px;}'
    + '.rf-zoom button{width:30px;height:30px;flex:0 0 30px;font-size:16px;}'
    + '.rf-zoom input{flex:1;min-width:0;accent-color:#fff;}'
    + '.rf-prev{width:64px;height:64px;border-radius:50%;overflow:hidden;background:#0d0e12;box-shadow:0 0 0 2px rgba(255,255,255,.15);}'
    + '.rf-prev canvas{width:100%;height:100%;display:block;}'
    + '.rf-acoes{display:flex;justify-content:flex-end;gap:8px;margin:16px 0 0;}'
    + '.rf-acoes button{height:38px;padding:0 16px;border-radius:11px;border:0;font:inherit;font-size:13px;font-weight:600;cursor:pointer;}'
    + '.rf-cancelar{background:rgba(255,255,255,.08);color:#e6e7ea;}.rf-cancelar:hover{background:rgba(255,255,255,.15);}'
    + '.rf-usar{background:#fff;color:#15181e;}.rf-usar:hover{background:#e9e9ec;}'
    + '.rf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;}'
    + '@media (max-width:420px){.rf-controles{grid-template-columns:auto 1fr;}.rf-prev{display:none;}}';

  function estilo() {
    if (document.getElementById('rf-css')) return;
    var s = document.createElement('style'); s.id = 'rf-css'; s.textContent = CSS; (document.head || document.documentElement).appendChild(s);
  }
  function carregar(arquivo) {
    return new Promise(function (ok, erro) {
      var texto = typeof arquivo === 'string';
      if (texto && !/^(data:image\/|blob:)/.test(arquivo)) { erro(new Error('Não consegui abrir essa imagem.')); return; }
      var url = texto ? arquivo : URL.createObjectURL(arquivo), img = new Image();
      img.onload = function () { ok({ img: img, url: url }); };
      img.onerror = function () { URL.revokeObjectURL(url); erro(new Error('Não consegui abrir essa imagem.')); };
      img.src = url;
    });
  }
  var B = function (rot, txt, extra) { return '<button type="button" aria-label="' + rot + '" title="' + rot + '"' + (extra || '') + '>' + txt + '</button>'; };

  function abrir(arquivo, op) {
    op = op || {};
    var lado = op.lado || 220, qualidade = op.qualidade || 0.82;
    if (!arquivo) return Promise.resolve(null);
    estilo();
    return carregar(arquivo).then(function (r) {
      return new Promise(function (fim) {
        var img = r.img, W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
        var veu = document.createElement('div'); veu.className = 'rf-veu';
        veu.innerHTML = '<div class="rf-caixa" role="dialog" aria-modal="true" aria-labelledby="rf-tit" aria-describedby="rf-sub">'
          + '<div class="rf-cab"><div><h2 id="rf-tit">Ajustar a foto</h2><p id="rf-sub">O quadrado é o que vai aparecer; o escurecido fica de fora. Arraste a foto, toque num ponto para trazê-lo ao centro ou use as setas e o zoom.</p></div>'
          + '<button type="button" class="rf-x" aria-label="Cancelar">×</button></div>'
          + '<div class="rf-palco" tabindex="0" aria-label="Foto: arraste, toque para centralizar, setas do teclado movem, + e − aproximam"><div class="rf-borda"></div><img alt=""><div class="rf-quadro"></div><div class="rf-dica">Arraste ou toque para centralizar</div></div>'
          + '<div class="rf-controles"><div class="rf-setas" role="group" aria-label="Mover a foto">'
          + '<span></span>' + B('Mover para cima', '▲', ' data-m="0,-1"') + '<span></span>'
          + B('Mover para a esquerda', '◀', ' data-m="-1,0"') + B('Centralizar', '●', ' class="rf-c" data-m="c"') + B('Mover para a direita', '▶', ' data-m="1,0"')
          + '<span></span>' + B('Mover para baixo', '▼', ' data-m="0,1"') + '<span></span></div>'
          + '<div class="rf-zoom">' + B('Afastar', '−', ' data-z="-1"') + '<input type="range" min="0" max="100" value="0" aria-label="Zoom">' + B('Aproximar', '+', ' data-z="1"') + '</div>'
          + '<div class="rf-prev" aria-hidden="true"><canvas width="128" height="128"></canvas></div></div>'
          + '<div class="rf-acoes"><button type="button" class="rf-cancelar">Cancelar</button><button type="button" class="rf-usar">Usar esta foto</button></div></div>';
        document.body.appendChild(veu);
        var palco = veu.querySelector('.rf-palco'), el = palco.querySelector('img'), quadro = palco.querySelector('.rf-quadro'), faixa = veu.querySelector('.rf-zoom input');
        var prev = veu.querySelector('.rf-prev canvas'), pctx = prev.getContext('2d'), dica = palco.querySelector('.rf-dica');
        el.src = r.url; palco.querySelector('.rf-borda').style.backgroundImage = 'url("' + r.url + '")';
        var origem = document.activeElement;
        // estado: ponto da foto que fica no centro do quadrado (cx, cy) e escala (s, em px da tela por px da foto)
        var S = { cx: W / 2, cy: H / 2, s: 1, sMin: 1, sMax: 4 };
        // tamanhos de layout (sem a animação de abertura, que encolhe a caixa por um instante e deixava o zoom mínimo pequeno)
        function medidas() {
          var cs = getComputedStyle(quadro), c = parseFloat(cs.width) || quadro.offsetWidth, ch = parseFloat(cs.height) || c;
          return { pw: palco.clientWidth, ph: palco.clientHeight, c: c, qx: quadro.offsetLeft + c / 2, qy: quadro.offsetTop + ch / 2 };
        }
        function limitar() {
          var m = medidas(), meio = m.c / (2 * S.s);
          S.s = Math.max(S.sMin, Math.min(S.sMax, S.s));
          meio = m.c / (2 * S.s);
          // foto maior que o quadrado: não deixa sobrar borda; menor: anda só dentro dele
          S.cx = Math.max(Math.min(meio, W - meio), Math.min(Math.max(meio, W - meio), S.cx));
          S.cy = Math.max(Math.min(meio, H - meio), Math.min(Math.max(meio, H - meio), S.cy));
        }
        function desenhar(suave) {
          limitar();
          var m = medidas();
          palco.classList.toggle('suave', !!suave);
          el.style.width = W + 'px'; el.style.height = H + 'px';
          el.style.transform = 'translate(' + (m.qx - S.cx * S.s) + 'px,' + (m.qy - S.cy * S.s) + 'px) scale(' + S.s + ')';
          faixa.value = String(Math.round((Math.log(S.s / S.sMin) / Math.log(S.sMax / S.sMin)) * 100) || 0);
          var meio = m.c / (2 * S.s);
          pctx.clearRect(0, 0, 128, 128);
          try { pintar(pctx, 128, meio); } catch (e) {}
        }
        // desenha o quadrado escolhido num canvas de "l" px; se a foto não cobre tudo, a borda é a própria foto desfocada
        function pintar(cx, l, meio) {
          var sx = S.cx - meio, sy = S.cy - meio, k = l / (meio * 2);
          if (sx < -0.5 || sy < -0.5 || sx + meio * 2 > W + 0.5 || sy + meio * 2 > H + 0.5) {
            var c = Math.min(W, H); cx.save(); cx.filter = 'blur(' + Math.max(4, l / 14) + 'px)';
            cx.drawImage(img, (W - c) / 2, (H - c) / 2, c, c, -l * 0.1, -l * 0.1, l * 1.2, l * 1.2); cx.restore();
          }
          cx.drawImage(img, -sx * k, -sy * k, W * k, H * k);
        }
        function iniciar() {
          var m = medidas();
          S.s0 = m.c / Math.min(W, H); S.sMin = S.s0 * 0.6; S.sMax = S.s0 * 5; S.s = S.s0; S.cx = W / 2; S.cy = H / 2;
          desenhar(false);
        }
        function zoomPara(novo, suave) { S.s = novo; desenhar(suave); }
        function mover(dx, dy, suave) { var m = medidas(), passo = (m.c / S.s) * 0.08; S.cx += dx * passo; S.cy += dy * passo; desenhar(suave); }
        // arrastar × tocar: até 5 px de movimento conta como toque (o ponto tocado vai para o centro)
        var arr = null;
        palco.addEventListener('pointerdown', function (ev) {
          if (ev.button !== undefined && ev.button !== 0) return;
          arr = { x: ev.clientX, y: ev.clientY, cx: S.cx, cy: S.cy, mexeu: false, id: ev.pointerId };
          try { palco.setPointerCapture(ev.pointerId); } catch (e) {}
          palco.classList.add('arrastando');
        });
        palco.addEventListener('pointermove', function (ev) {
          if (!arr || ev.pointerId !== arr.id) return;
          var dx = ev.clientX - arr.x, dy = ev.clientY - arr.y;
          if (!arr.mexeu && Math.abs(dx) + Math.abs(dy) > 5) arr.mexeu = true;
          if (arr.mexeu) { S.cx = arr.cx - dx / S.s; S.cy = arr.cy - dy / S.s; desenhar(false); dica.style.opacity = '0'; }
        });
        function soltar(ev) {
          if (!arr || (ev && ev.pointerId !== arr.id)) return;
          palco.classList.remove('arrastando');
          if (!arr.mexeu && ev && ev.type === 'pointerup') {
            var p = palco.getBoundingClientRect(), m = medidas();
            S.cx += (ev.clientX - p.left - m.qx) / S.s; S.cy += (ev.clientY - p.top - m.qy) / S.s;
            desenhar(true); dica.style.opacity = '0';
          }
          arr = null;
        }
        palco.addEventListener('pointerup', soltar); palco.addEventListener('pointercancel', soltar);
        palco.addEventListener('wheel', function (ev) { ev.preventDefault(); zoomPara(S.s * (ev.deltaY < 0 ? 1.08 : 1 / 1.08), false); }, { passive: false });
        faixa.addEventListener('input', function () { zoomPara(S.sMin * Math.pow(S.sMax / S.sMin, (+faixa.value || 0) / 100), false); });
        veu.querySelector('.rf-setas').addEventListener('click', function (ev) {
          var b = ev.target.closest('button[data-m]'); if (!b) return;
          if (b.dataset.m === 'c') { S.cx = W / 2; S.cy = H / 2; S.s = S.s0; desenhar(true); return; }
          var v = b.dataset.m.split(','); mover(+v[0], +v[1], true);
        });
        veu.querySelector('.rf-zoom').addEventListener('click', function (ev) { var b = ev.target.closest('button[data-z]'); if (b) zoomPara(S.s * (+b.dataset.z > 0 ? 1.2 : 1 / 1.2), true); });
        var fechado = false;
        function fechar(res) {
          if (fechado) return; fechado = true;
          document.removeEventListener('keydown', tecla, true); window.removeEventListener('resize', aoRedimensionar);
          veu.classList.remove('aberto');
          setTimeout(function () { veu.remove(); if (typeof arquivo !== 'string') URL.revokeObjectURL(r.url); }, 200);
          if (origem && origem.focus && document.contains(origem)) try { origem.focus(); } catch (e) {}
          fim(res);
        }
        function usar() {
          var m = medidas(), meio = m.c / (2 * S.s), cv = document.createElement('canvas'); cv.width = lado; cv.height = lado;
          var cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, lado, lado);
          cx.imageSmoothingQuality = 'high';
          pintar(cx, lado, meio);
          var foto = cv.toDataURL('image/jpeg', qualidade);
          if (!op.inteira) { fechar(foto); return; }
          var red = Math.min(1, 480 / Math.max(W, H)), ci = document.createElement('canvas'); ci.width = Math.round(W * red); ci.height = Math.round(H * red);
          var xi = ci.getContext('2d'); xi.fillStyle = '#fff'; xi.fillRect(0, 0, ci.width, ci.height); xi.imageSmoothingQuality = 'high'; xi.drawImage(img, 0, 0, ci.width, ci.height);
          fechar({ foto: foto, inteira: ci.toDataURL('image/jpeg', 0.72) });
        }
        function tecla(ev) {
          if (ev.key === 'Escape') { ev.preventDefault(); fechar(null); return; }
          if (ev.key === 'Tab') {   // o foco fica dentro da janela
            var f = [].slice.call(veu.querySelectorAll('button,input,[tabindex="0"]')), i = f.indexOf(document.activeElement);
            if (ev.shiftKey && i <= 0) { ev.preventDefault(); f[f.length - 1].focus(); } else if (!ev.shiftKey && i === f.length - 1) { ev.preventDefault(); f[0].focus(); }
            return;
          }
          if (document.activeElement === faixa && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) return;
          var k = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[ev.key];
          if (k) { ev.preventDefault(); mover(k[0], k[1], true); return; }
          if (ev.key === '+' || ev.key === '=') { ev.preventDefault(); zoomPara(S.s * 1.2, true); }
          if (ev.key === '-') { ev.preventDefault(); zoomPara(S.s / 1.2, true); }
        }
        function aoRedimensionar() { var m = medidas(), razao = S.s / S.s0; S.s0 = m.c / Math.min(W, H); S.sMin = S.s0 * 0.6; S.sMax = S.s0 * 5; S.s = S.s0 * razao; desenhar(false); }
        document.addEventListener('keydown', tecla, true); window.addEventListener('resize', aoRedimensionar);
        veu.querySelector('.rf-x').addEventListener('click', function () { fechar(null); });
        veu.querySelector('.rf-cancelar').addEventListener('click', function () { fechar(null); });
        veu.querySelector('.rf-usar').addEventListener('click', usar);
        veu.addEventListener('click', function (ev) { if (ev.target === veu) fechar(null); });
        requestAnimationFrame(function () { iniciar(); veu.classList.add('aberto'); try { veu.querySelector('.rf-usar').focus(); } catch (e) {} });
        window.__fbRecorteEstado = function () { return { cx: S.cx, cy: S.cy, s: S.s, sMin: S.s0, W: W, H: H }; };   // usado só pelos testes
      });
    });
  }
  // marca da foto pequena: a "foto toda" guardada só vale enquanto a foto pequena for a mesma (outra tela pode ter trocado)
  function marca(foto) { return foto ? foto.length + ':' + foto.slice(-40) : ''; }
  window.FBRecorteFoto = { abrir: abrir, marca: marca,
    inteiraDe: function (perfil) { return perfil && perfil.fotoInteira && perfil.fotoInteiraDe === marca(perfil.photoBase64) ? perfil.fotoInteira : null; } };
})();
