(function(){
  'use strict';
  // Worker do Cloudflare que guarda as chaves (ver worker.js nesta pasta e a seção 19 do README-SETUP.md)
  var SERVIDOR = 'https://portal-fb-codigos.jowjow07.workers.dev';
  var MOSTRAR = 60 * 1000, ESPERA = 15 * 1000;   // sem resposta em 15 s: avisa, em vez de ficar carregando
  var $ = function(id){ return document.getElementById(id); };
  var esc = function(s){ return String(s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); };
  var hora = function(ms){ return new Date(ms).toLocaleTimeString('pt-BR', { hour:'2-digit', minute:'2-digit' }); };

  var eu = null, admin = false, livreAte = 0, sistemas = [], abertos = {}, aba = 'codigos';   // abertos[id] = { codigo, ate, periodo, some }

  function fora(txt){ $('app').hidden = true; $('fora').hidden = false; $('fora-txt').textContent = txt; }
  async function api(rota, corpo, renovar){
    if (!eu) throw new Error('Entre no portal de novo.');
    var r, d;
    try {
      var tk = await eu.getIdToken(!!renovar);
      r = await fetch(SERVIDOR + rota, { method: corpo ? 'POST' : 'GET', cache: 'no-store', signal: AbortSignal.timeout(ESPERA),
        headers: Object.assign({ Authorization: 'Bearer ' + tk }, corpo ? { 'Content-Type': 'application/json' } : {}), body: corpo ? JSON.stringify(corpo) : undefined });
      d = await r.json();
    } catch (e) { throw new Error('Sem conexão com o servidor dos códigos. Se for urgente, use o celular do escritório.'); }
    if (!r.ok) {
      if (d.cod === 'senha') trancarTela();
      throw Object.assign(new Error(d.erro || 'Erro no servidor dos códigos.'), { cod: d.cod });
    }
    return d;
  }

  // ---------------------------------------------------------------- abrir e trancar
  // o cabeçalho do portal lembra os botões das partes; só saem de lá quando cada botão está escondido, não a faixa
  function mostrarPartes(sim){ ['codigos','acesso','registro'].forEach(function(x){ $('aba-' + x).hidden = !sim; }); }
  function receber(d){
    admin = d.admin; livreAte = d.restam ? Date.now() + d.restam : 0; sistemas = d.sistemas;
    $('fora').hidden = true; $('app').hidden = false;
    $('abas').hidden = !admin; $('novo').hidden = !admin;
    if (!livreAte) return trancarTela();
    mostrarPartes(admin);
    $('tranca').hidden = true; $('aberto').hidden = false; $('geral').textContent = '';
    $('livre').textContent = 'Liberado até ' + hora(livreAte);
  }
  function trancarTela(){
    livreAte = 0; abertos = {}; sistemas = [];
    ['grade','t-acesso','t-registro'].forEach(function(x){ $(x).innerHTML = ''; });
    fecharNovo(); if ($('d-editar').open) $('d-editar').close();
    mostrarPartes(false); $('aberto').hidden = true; $('tranca').hidden = false;
  }
  async function carregar(){
    try { receber(await api('/estado')); if (livreAte) irPara('codigos'); }
    catch (e) { fora(e.message); }
  }
  $('f-senha').addEventListener('submit', async function(e){
    e.preventDefault();
    var s = $('senha').value; $('senha').value = ''; $('senha-erro').textContent = ''; $('liberar').disabled = true;
    try {
      await eu.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(eu.email, s));
      receber(await api('/liberar', {}, true)); irPara('codigos'); $('busca').focus();
    } catch (x) {
      var c = x.code || '';
      $('senha-erro').textContent = /wrong-password|invalid-credential|invalid-login/.test(c) ? 'Senha incorreta.' :
        c === 'auth/too-many-requests' ? 'Muitas tentativas. Espere alguns minutos.' :
        c === 'auth/network-request-failed' ? 'Sem conexão. Tente de novo.' : c ? 'Não consegui confirmar a senha. Tente de novo.' : x.message;
    }
    $('liberar').disabled = false;
  });
  $('trancar').addEventListener('click', async function(){
    trancarTela(); $('senha').focus();
    try { await api('/trancar', {}); $('senha-erro').textContent = ''; }
    catch (e) { $('senha-erro').textContent = 'Fechei nesta tela, mas o servidor não confirmou o bloqueio. ' + e.message; }
  });

  // ---------------------------------------------------------------- partes da página
  async function irPara(a){
    aba = a; $('geral').textContent = '';
    ['codigos','acesso','registro'].forEach(function(x){
      $('p-' + x).hidden = x !== a; $('aba-' + x).setAttribute('aria-selected', String(x === a)); $('aba-' + x).tabIndex = x === a ? 0 : -1;
    });
    try {
      if (a === 'codigos') pintarCodigos();
      if (a === 'acesso') { $('t-acesso').innerHTML = carregando; pintarAcesso(await api('/admin/acessos')); }
      if (a === 'registro') { $('t-registro').innerHTML = carregando; pintarRegistro((await api('/admin/registro')).linhas); }
    } catch (e) { $('t-acesso').innerHTML = $('t-registro').innerHTML = ''; $('geral').textContent = e.message; }
  }
  var carregando = '<tbody><tr><td class="vazio">Carregando…</td></tr></tbody>';
  $('abas').addEventListener('click', function(e){ var b = e.target.closest('[data-aba]'); if (b) irPara(b.dataset.aba); });

  // ---------------------------------------------------------------- códigos
  function pintarCodigos(){
    var q = $('busca').value.trim().toLowerCase();
    var l = sistemas.filter(function(s){ return (s.nome + ' ' + s.titular).toLowerCase().indexOf(q) >= 0; });
    $('grade').innerHTML = l.map(function(s){
      return '<article class="card" data-id="' + esc(s.id) + '"><h2>' + esc(s.nome) + '</h2><div class="tit">' + esc(s.titular) + '</div>' +
        '<div class="linha"><span class="cod"></span><button type="button" class="btn secondary"></button></div>' +
        '<div class="tempo"><i></i></div><div class="nota" role="status"></div></article>';
    }).join('') || '<p class="vazio">' + (sistemas.length ? 'Nenhum sistema com esse nome.' : admin ? 'Nenhum sistema cadastrado. Use "Adicionar sistema".' : 'Nenhum código liberado para você. Peça ao administrador.') + '</p>';
    l.forEach(function(s){ pintarCard(s.id); });
    tique();
  }
  function card(id){ return Array.from($('grade').children).find(function(c){ return c.dataset.id === id; }); }
  function pintarCard(id){
    var c = card(id), a = abertos[id]; if (!c) return;
    var cod = c.querySelector('.cod'), b = c.querySelector('.btn'), meio = a ? a.codigo.length / 2 : 0;
    cod.textContent = a ? a.codigo.slice(0, meio) + ' ' + a.codigo.slice(meio) : '••• •••'; cod.classList.toggle('oculto', !a);
    if (a) cod.removeAttribute('aria-label'); else cod.setAttribute('aria-label', 'Código escondido');
    b.textContent = a ? 'Copiar' : 'Ver código'; b.classList.toggle('primary', !!a); b.classList.toggle('secondary', !a);
    c.querySelector('.tempo').style.visibility = a ? '' : 'hidden';
    if (!a) c.querySelector('.nota').textContent = '';
    // a barra corre por animação, sem mexer em atributos: o cabeçalho do portal observa a página e seria acordado à toa
    var i = c.querySelector('.tempo i'), falta = a ? Math.max(0, a.ate - Date.now()) : 0;
    i.getAnimations().forEach(function(x){ x.cancel(); });
    if (a) i.animate([{ transform: 'scaleX(' + Math.min(1, falta / a.periodo) + ')' }, { transform: 'scaleX(0)' }], { duration: falta, fill: 'forwards' });
  }
  function avisar(id, txt){ var c = card(id); if (c) c.querySelector('.nota').textContent = txt; }
  async function buscar(id, novo){
    var c = card(id), b = c && c.querySelector('.btn');
    if (novo && b) { if (b.disabled) return; b.disabled = true; }
    try {
      var r = await api('/codigo', { id: id });
      if (!livreAte || (!novo && !abertos[id])) return;   // trancou ou sumiu enquanto buscava
      abertos[id] = { codigo:r.codigo, ate:Date.now() + r.restam, periodo:r.periodo * 1000, some:novo ? Date.now() + MOSTRAR : abertos[id].some };
      pintarCard(id); avisar(id, ''); tique();
    } catch (e) { delete abertos[id]; pintarCard(id); avisar(id, e.message); }
    finally { if (b) b.disabled = false; }
  }
  async function copiar(id){
    var a = abertos[id]; if (!a) return;
    if (a.ate <= Date.now()) return avisar(id, 'Trocando o código. Copie de novo em instantes.');
    try { await navigator.clipboard.writeText(a.codigo); avisar(id, a.ate - Date.now() < 6000 ? 'Copiado, mas já vai trocar. Se não aceitar, copie o próximo.' : 'Copiado.'); }
    catch (e) { avisar(id, 'Não deu para copiar. Digite o código.'); }
  }
  function tique(){
    if ($('aberto').hidden) return;
    var agora = Date.now();
    if (agora >= livreAte) return trancarTela();
    Object.keys(abertos).forEach(function(id){
      var a = abertos[id];
      if (agora >= a.some) { delete abertos[id]; pintarCard(id); return; }
      if (agora >= a.ate) { if (!a.indo) { a.indo = true; buscar(id, false); } return; }
      var c = card(id); if (!c) return;
      var t = c.querySelector('.tempo'), fim = a.ate - agora < 6000;
      if (t.classList.contains('fim') !== fim) t.classList.toggle('fim', fim);
    });
  }
  setInterval(tique, 250);
  $('busca').addEventListener('input', pintarCodigos);
  $('grade').addEventListener('click', function(e){
    var b = e.target.closest('.btn'); if (!b) return;
    var id = b.closest('.card').dataset.id; if (abertos[id]) copiar(id); else buscar(id, true);
  });

  // ---------------------------------------------------------------- quem tem acesso e registro (administrador)
  function pintarAcesso(d){
    if (!livreAte) return;
    $('t-acesso').innerHTML = !d.sistemas.length ? '<tbody><tr><td class="vazio">Nenhum sistema cadastrado.</td></tr></tbody>' :
      '<thead><tr><th scope="col">Sistema</th>' + d.pessoas.map(function(p){ return '<th scope="col">' + esc(p.nome) + '<label class="todos"><input type="checkbox" data-p="' + esc(p.uid) + '" data-todos aria-label="' + esc(p.nome + ': todos os sistemas') + '">Todos</label></th>'; }).join('') + '<th></th></tr></thead><tbody>' +
      d.sistemas.map(function(s){
        return '<tr data-s="' + esc(s.id) + '"><td>' + esc(s.nome) + '<small>' + esc(s.titular) + '</small></td>' + d.pessoas.map(function(p){
          return '<td><label><input type="checkbox" data-p="' + esc(p.uid) + '"' + (s.quem.indexOf(p.uid) >= 0 ? ' checked' : '') + ' aria-label="' + esc(p.nome + ': ' + s.nome + ', ' + s.titular) + '"></label></td>';
        }).join('') + '<td class="acoes-l"><button type="button" class="btn secondary" data-editar aria-label="' + esc('Editar ' + s.nome + ', ' + s.titular) + '">Editar</button></td></tr>';
      }).join('') + '</tbody>';
    $('sem-gente').hidden = d.pessoas.length > 0;
    d.pessoas.forEach(function(p){ marcarTodos(p.uid); });
  }
  function daPessoa(uid){ return Array.from($('t-acesso').querySelectorAll('input')).filter(function(i){ return i.dataset.p === uid; }); }
  // "Todos" acompanha a coluna: marcado, vazio ou traço quando só parte está liberada
  function marcarTodos(uid){
    var l = daPessoa(uid), t = l.shift(), n = l.filter(function(i){ return i.checked; }).length; if (!t) return;
    t.checked = !!n && n === l.length; t.indeterminate = n > 0 && n < l.length;
  }
  $('t-acesso').addEventListener('change', async function(e){
    var i = e.target, uid = i.dataset.p, sim = i.checked, tudo = 'todos' in i.dataset, col = daPessoa(uid);
    col.forEach(function(x){ x.disabled = true; }); $('geral').textContent = '';   // uma mudança por pessoa de cada vez
    try {
      await api('/admin/acesso', tudo ? { todos: true, uid: uid, sim: sim } : { id: i.closest('tr').dataset.s, uid: uid, sim: sim });
      if (tudo) col.forEach(function(x){ x.checked = sim; });
    } catch (x) { if (!tudo) i.checked = !sim; $('geral').textContent = 'Não mudou: ' + x.message; }
    marcarTodos(uid); col.forEach(function(x){ x.disabled = false; });
  });
  var ACAO = { pegou:'Pegou o código', liberou:'Liberou para', retirou:'Retirou de', cadastrou:'Cadastrou', renomeou:'Renomeou', excluiu:'Excluiu' };
  function pintarRegistro(l){
    if (!livreAte) return;
    $('t-registro').innerHTML = l.length ? '<thead><tr><th scope="col">Quando</th><th scope="col">Quem</th><th scope="col">O que fez</th><th scope="col">Sistema</th></tr></thead><tbody>' + l.map(function(r){
      return '<tr><td>' + new Date(r.em).toLocaleString('pt-BR', { dateStyle:'short', timeStyle:'medium' }) + '</td><td>' + esc(r.quem) + '</td><td>' + esc(ACAO[r.acao] || r.acao) + (r.detalhe ? ' ' + esc(r.detalhe) : '') + '</td><td>' + esc(r.nome) + '<small>' + esc(r.titular) + '</small></td></tr>';
    }).join('') + '</tbody>' : '<tbody><tr><td class="vazio">Nada registrado ainda.</td></tr></tbody>';
  }

  // ---------------------------------------------------------------- editar e excluir
  var editando = '';
  $('t-acesso').addEventListener('click', function(e){
    if (!e.target.closest('[data-editar]')) return;
    editando = e.target.closest('tr').dataset.s;
    var s = sistemas.find(function(x){ return x.id === editando; }); if (!s) return;
    $('e-nome').value = s.nome; $('e-titular').value = s.titular; $('e-erro').textContent = ''; $('d-editar').showModal();
  });
  async function mudar(rota, corpo){
    try { await api(rota, corpo); receber(await api('/estado')); if ($('d-editar').open) $('d-editar').close(); irPara('acesso'); }
    catch (x) { $('e-erro').textContent = x.message; }
  }
  $('f-editar').addEventListener('submit', function(e){ e.preventDefault(); mudar('/admin/editar', { id: editando, nome: $('e-nome').value, titular: $('e-titular').value }); });
  $('e-excluir').addEventListener('click', function(){
    if (confirm('Excluir "' + $('e-nome').value + '" do portal? O celular continua gerando o código. Para voltar, será preciso ler o QR Code de novo.')) mudar('/admin/excluir', { id: editando });
  });
  $('e-cancelar').addEventListener('click', function(){ $('d-editar').close(); });

  // ---------------------------------------------------------------- adicionar (QR Code ou chave digitada)
  var itens = [], partes = {}, lote = null, video = null, pedidoCam = 0;
  function pararCamera(){ pedidoCam++; if (video) { video.getTracks().forEach(function(t){ t.stop(); }); video = null; } $('i-video').srcObject = null; }
  function limparNovo(){ pararCamera(); itens = []; partes = {}; lote = null; $('i-lista').innerHTML = ''; $('i-chave').value = ''; $('i-aviso').textContent = $('i-erro').textContent = ''; $('i-rev').hidden = $('i-cam').hidden = $('i-manual').hidden = true; $('n-salvar').disabled = true; }
  function fecharNovo(){ if ($('d-novo').open) $('d-novo').close(); limparNovo(); }
  $('novo').addEventListener('click', function(){ limparNovo(); $('d-novo').showModal(); });
  $('d-novo').addEventListener('close', limparNovo);
  $('n-cancelar').addEventListener('click', fecharNovo);
  $('i-digitar').addEventListener('click', function(){ limparNovo(); $('i-manual').hidden = false; $('i-chave').focus(); });
  function leitor(){
    return window.jsQR ? Promise.resolve() : new Promise(function(ok, no){ var s = document.createElement('script'); s.src = 'vendor/jsQR.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
  }
  $('i-camera').addEventListener('click', async function(){
    limparNovo(); $('i-cam').hidden = false; $('i-aviso').textContent = 'Abrindo a câmera…';
    var meu = pedidoCam;
    try {
      await leitor();
      var m = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
      if (meu !== pedidoCam) return m.getTracks().forEach(function(t){ t.stop(); });
      video = m; $('i-video').srcObject = m; await $('i-video').play(); $('i-aviso').textContent = 'Procurando o QR Code…';
    } catch (e) { if (meu === pedidoCam) { $('i-cam').hidden = true; $('i-aviso').textContent = 'Não consegui usar a câmera. Libere a câmera no navegador ou abra o portal em um celular.'; } return; }
    var tela = document.createElement('canvas'), cx = tela.getContext('2d', { willReadFrequently: true }), v = $('i-video');
    (function olhar(){
      if (meu !== pedidoCam) return;
      if (v.videoWidth) {
        tela.width = v.videoWidth; tela.height = v.videoHeight; cx.drawImage(v, 0, 0);
        var q = window.jsQR(cx.getImageData(0, 0, tela.width, tela.height).data, tela.width, tela.height);
        if (q && q.data) aoLer(q.data);
      }
      setTimeout(olhar, 200);
    })();
  });
  function aoLer(txt){
    var r; try { r = window.lerAutenticador(txt); } catch (e) { $('i-aviso').textContent = e.message; return; }
    if (lote !== null && r.lote !== lote) { $('i-aviso').textContent = 'Este QR Code é de outra exportação. Continue com a mesma.'; return; }
    if (partes[r.parte]) return;
    lote = r.lote; partes[r.parte] = 1; juntar(r.itens);
    var n = Object.keys(partes).length;
    if (n >= r.total) { pararCamera(); $('i-cam').hidden = true; $('i-aviso').textContent = 'QR Code lido.'; }
    else $('i-aviso').textContent = 'Lidos ' + n + ' de ' + r.total + ' QR Codes. No celular, toque em Próximo.';
  }
  $('i-manual').addEventListener('submit', function(e){
    e.preventDefault(); var c = $('i-chave').value.trim(); $('i-aviso').textContent = '';
    if (/^otpauth/i.test(c)) { aoLer(c); $('i-chave').value = ''; if (itens.length) $('i-manual').hidden = true; return; }
    c = c.toUpperCase().replace(/[\s-]/g, '');
    if (!/^[A-Z2-7]{16,}=*$/.test(c)) { $('i-aviso').textContent = 'Chave inválida. Ela tem pelo menos 16 letras de A a Z e números de 2 a 7.'; return; }
    $('i-chave').value = ''; $('i-manual').hidden = true;
    juntar([{ nome:'', titular:'', segredo:c, algoritmo:'SHA1', digitos:6, periodo:30, aceito:true }]);
  });
  function juntar(novos){
    novos.forEach(function(x){
      var i = itens.push(x) - 1, li = document.createElement('li');
      li.innerHTML = '<input type="checkbox" aria-label="Incluir"' + (x.aceito ? ' checked' : ' disabled') + '><input maxlength="80" placeholder="Sistema" aria-label="Sistema"><input maxlength="80" placeholder="Titular" aria-label="Titular">';
      li.dataset.i = i; var c = li.querySelectorAll('input'); c[1].value = x.nome; c[2].value = x.titular;
      if (!x.aceito) { c[1].disabled = c[2].disabled = true; c[1].value += ' (tipo não aceito)'; }
      $('i-lista').appendChild(li);
    });
    $('i-rev').hidden = false; $('n-salvar').disabled = false;
  }
  $('f-novo').addEventListener('submit', async function(e){
    e.preventDefault(); $('i-erro').textContent = '';
    var l = Array.from($('i-lista').children).filter(function(li){ return li.querySelector('input').checked; }).map(function(li){
      var c = li.querySelectorAll('input'), x = itens[li.dataset.i];
      return { nome:c[1].value.trim(), titular:c[2].value.trim(), segredo:x.segredo, algoritmo:x.algoritmo, digitos:x.digitos, periodo:x.periodo };
    });
    if (!l.length) { $('i-erro').textContent = 'Marque pelo menos um sistema.'; return; }
    if (l.some(function(x){ return !x.nome || !x.titular; })) { $('i-erro').textContent = 'Preencha o sistema e o titular de cada um.'; return; }
    $('n-salvar').disabled = true;
    try { await api('/admin/sistemas', { itens: l }); fecharNovo(); $('busca').value = ''; receber(await api('/estado')); irPara('codigos'); }
    catch (x) { $('i-erro').textContent = x.message; $('n-salvar').disabled = false; }
  });

  var semLogin = 'Não consegui carregar a página. Recarregue. Se for urgente, use o celular do escritório.';
  if (typeof firebase === 'undefined') return fora(semLogin);
  if (typeof firebaseConfig === 'undefined') return fora('Configuração do portal ausente.');
  firebase.initializeApp(firebaseConfig);
  var demora = setTimeout(function(){ fora(semLogin); }, ESPERA);
  firebase.auth().onAuthStateChanged(function(u){
    clearTimeout(demora);
    if (u && eu && u.uid === eu.uid) { eu = u; return; }
    trancarTela(); eu = u;
    if (u) carregar(); else fora('Entre no portal para ver os códigos.');
  });
})();
