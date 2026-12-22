/* Relatórios Condominiais: publicar, trocar, remover e imprimir (v405, 21/12/2026).
   O PDF fica em arquivosPrivados/{id} (partes em base64) e a lista em dadosPrivados/condominios (campo "relatorios"):
   a equipe lê, só o administrador grava (regras já existentes). Nenhum dado de cliente entra neste arquivo. */
var RC_PARTE = 700000, RC_MAX = 20 * 1024 * 1024;
function rcBytes(id){
  var ref = db.collection('arquivosPrivados').doc(id);
  return ref.get().then(function(meta){
    if (!meta.exists) throw new Error('arquivo não encontrado');
    var m = meta.data(), ps = [];
    for (var i = 0; i < m.partes; i++) ps.push(ref.collection('partes').doc(String(i)).get());
    return Promise.all(ps).then(function(v){
      if (v.some(function(p){ return !p.exists; })) throw new Error('o arquivo está incompleto; publique de novo');
      var bin = atob(v.map(function(p){ return p.data().b64; }).join('')), b = new Uint8Array(bin.length);
      for (var j = 0; j < bin.length; j++) b[j] = bin.charCodeAt(j);
      return new Blob([b], { type: m.tipo || 'application/pdf' });
    });
  });
}
function rcImprimir(id, bt){
  var txt = bt.innerHTML; bt.disabled = true; bt.textContent = 'Abrindo…';
  return rcBytes(id).then(function(blob){
    var velho = document.getElementById('rc-print'); if (velho) { URL.revokeObjectURL(velho.src); velho.remove(); }
    var f = document.createElement('iframe'); f.id = 'rc-print'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:.01;';
    var url = URL.createObjectURL(blob);
    f.onload = function(){ setTimeout(function(){ try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } }, 400); };
    f.src = url; document.body.appendChild(f);
  }).catch(function(e){ alert('Não foi possível imprimir: ' + e.message); }).then(function(){ bt.disabled = false; bt.innerHTML = txt; });
}
// relatório gerado pelo portal (HTML): abre numa aba; o PDF sai pela impressão
function rcAbrir(id){
  var w = window.open('', '_blank');
  rcBytes(id).then(function(blob){ var url = URL.createObjectURL(blob); if (w) w.location.href = url; else window.open(url, '_blank'); setTimeout(function(){ URL.revokeObjectURL(url); }, 120000); })
    .catch(function(e){ if (w) w.close(); alert('Não foi possível abrir: ' + e.message); });
}
function rcEnviar(id, file, andamento){
  return new Promise(function(ok, erro){ var r = new FileReader(); r.onload = function(){ ok(r.result); }; r.onerror = function(){ erro(new Error('não consegui ler o arquivo')); }; r.readAsDataURL(file); }).then(function(u){
    var b64 = u.slice(u.indexOf(',') + 1), n = Math.ceil(b64.length / RC_PARTE), ref = db.collection('arquivosPrivados').doc(id), p = Promise.resolve();
    for (var i = 0; i < n; i++) (function(i){ p = p.then(function(){ andamento(i + 1, n); return ref.collection('partes').doc(String(i)).set({ b64: b64.slice(i * RC_PARTE, (i + 1) * RC_PARTE) }); }); })(i);
    return p.then(function(){ return ref.set({ nome: file.name, tipo: file.type === 'text/html' ? 'text/html' : 'application/pdf', tamanho: file.size, partes: n, atualizadoPor: currentUser.uid, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() }); });
  });
}
function rcApagar(id){
  var ref = db.collection('arquivosPrivados').doc(id);
  return ref.get().then(function(m){ if (!m.exists) return; var ps = []; for (var i = 0; i < (m.data().partes || 0); i++) ps.push(ref.collection('partes').doc(String(i)).delete()); return Promise.all(ps).then(function(){ return ref.delete(); }); });
}
// Lê a lista que está no servidor, muda só os relatórios do condomínio e grava: o resto do documento volta igual.
function rcMudarLista(nome, muda){
  var ref = db.collection('dadosPrivados').doc('condominios');
  return db.runTransaction(function(tx){
    return tx.get(ref).then(function(s){
      if (!s.exists) throw new Error('a lista de condomínios ainda não foi enviada');
      var d = JSON.parse(s.data().json); d.relatorios = d.relatorios || {};
      var l = muda((d.relatorios[nome] || []).slice());
      if (l.length) d.relatorios[nome] = l; else delete d.relatorios[nome];
      tx.update(ref, { json: JSON.stringify(d, null, 1), atualizadoPor: currentUser.uid, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() });
      return d.relatorios;
    });
  }).then(function(r){ Object.keys(RELATORIOS).forEach(function(k){ delete RELATORIOS[k]; }); Object.assign(RELATORIOS, r); render(); });
}
function rcBotaoPublicar(nome){
  return isAdminUser() ? '<p style="margin:0 0 18px;display:flex;gap:8px;flex-wrap:wrap;"><button type="button" class="btn" data-rc-publicar="' + escapeHtml(nome || '') + '">＋ Publicar relatório</button>' +
    (typeof raAbrir === 'function' ? '<button type="button" class="btn ghost" style="color:var(--text);" data-ra-abrir>⚙ Gerar relatórios do período</button>' : '') + '</p>' : '';
}
function rcBotoes(r){
  var b = '<div style="margin-top:auto;padding-top:14px;display:flex;gap:8px;flex-wrap:wrap;">';
  if (r.pdf) b += '<button type="button" class="btn" style="flex:1;" data-rc-imprimir="' + escapeHtml(r.pdf) + '">🖨 Imprimir</button>' + (r.html
    ? '<button type="button" class="btn ghost" style="flex:1;color:var(--text);" data-rc-abrir="' + escapeHtml(r.pdf) + '" title="Para ter o PDF, use Imprimir e escolha Salvar como PDF">📄 Abrir</button>'
    : '<button type="button" class="btn ghost" style="flex:1;color:var(--text);" data-arquivo-privado="' + escapeHtml(r.pdf) + '">📄 Baixar PDF</button>');
  if (r.imagem) b += '<button type="button" class="btn ghost" style="flex:1;" data-arquivo-privado="' + escapeHtml(r.imagem) + '">🖼 Imagem</button>';
  if (r.pdf && isAdminUser()) b += '<span style="flex-basis:100%;display:flex;gap:8px;"><button type="button" class="btn ghost" style="flex:1;" data-rc-trocar="' + escapeHtml(r.pdf) + '">Trocar o PDF</button>' +
    '<button type="button" class="btn ghost" style="flex:1;" data-rc-remover="' + escapeHtml(r.pdf) + '">Remover</button></span>';
  return b + '</div>';
}
function rcAchar(pdf){
  var a = null; Object.keys(RELATORIOS).forEach(function(n){ RELATORIOS[n].forEach(function(r){ if (r.pdf === pdf) a = { nome: n, r: r }; }); }); return a;
}
function rcJanela(nome, atual){
  var velha = document.getElementById('rc-jan'); if (velha) velha.remove();
  var f = document.createElement('div'); f.id = 'rc-jan'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
  f.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;padding:24px 14px;overflow:auto;';
  var cp = 'width:100%;box-sizing:border-box;padding:9px 10px;border-radius:8px;border:1px solid var(--card-line);background:var(--paper);color:var(--text);font:inherit;font-size:.86rem;', lb = function(t, c){ return '<label style="display:block;font-size:.78rem;font-weight:700;margin-bottom:12px;">' + t + '<span style="display:block;margin-top:5px;font-weight:400;">' + c + '</span></label>'; }, r = atual || {};
  f.innerHTML = '<div style="background:var(--card);color:var(--text);border:1px solid var(--card-line);border-radius:12px;padding:20px;width:100%;max-width:480px;">' +
    '<h2 style="margin:0 0 14px;font-size:1.1rem;">' + (atual ? 'Trocar o PDF do relatório' : 'Publicar relatório') + '</h2>' +
    lb('Arquivo PDF', '<input type="file" id="rc-arq" accept="application/pdf,.pdf" style="' + cp + '">') +
    lb('Condomínio', '<select id="rc-cond" style="' + cp + '"' + (atual ? ' disabled' : '') + '><option value="">Escolha</option>' + CONDOMINIOS.map(function(c){ return '<option value="' + escapeHtml(c.nome) + '"' + (c.nome === nome ? ' selected' : '') + '>' + escapeHtml(nomeCondo(c)) + '</option>'; }).join('') + '</select>') +
    lb('Período', '<input id="rc-per" maxlength="40" placeholder="Dez/2026" value="' + escapeHtml(r.periodo || '') + '" style="' + cp + '">') +
    lb('Título', '<input id="rc-tit" maxlength="120" value="' + escapeHtml(r.titulo || 'Relatório de serviços advocatícios') + '" style="' + cp + '">') +
    lb('Descrição', '<textarea id="rc-des" maxlength="400" rows="3" style="' + cp + '">' + escapeHtml(r.desc || '') + '</textarea>') +
    '<div id="rc-st" role="status" style="font-size:.82rem;min-height:1.3em;margin-bottom:10px;"></div>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn ghost" id="rc-x">Cancelar</button><button type="button" class="btn" id="rc-ok">' + (atual ? 'Trocar' : 'Publicar') + '</button></div></div>';
  document.body.appendChild(f);
  var $ = function(i){ return f.querySelector('#' + i); }, st = function(t){ $('rc-st').textContent = t; }, ocupado = false;
  var fechar = function(){ if (!ocupado) f.remove(); };
  $('rc-x').onclick = fechar; f.onclick = function(e){ if (e.target === f) fechar(); }; f.onkeydown = function(e){ if (e.key === 'Escape') fechar(); };
  $('rc-arq').onchange = function(){   // sugere condomínio e período pelo nome do arquivo; a pessoa confere
    var a = this.files[0]; if (!a) return; st('');
    var n = ' ' + slugify(a.name).replace(/-/g, ' ') + ' ', c = CONDOMINIOS.filter(function(c){ return n.indexOf(' ' + slugify(c.nome).replace(/-/g, ' ') + ' ') >= 0; });
    if (!$('rc-cond').value && c.length === 1) $('rc-cond').value = c[0].nome;
    var m = a.name.match(/\d{1,2}[.\-](\d{1,2})[.\-](?:20)?(\d{2})(?!\d)/), M = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
    if (m && M[m[1] - 1] && (!$('rc-per').value || atual)) $('rc-per').value = M[m[1] - 1] + '/20' + m[2];
  };
  $('rc-ok').onclick = function(){
    var a = $('rc-arq').files[0], cond = $('rc-cond').value, per = $('rc-per').value.trim(), tit = $('rc-tit').value.trim();
    if (!a) return st('Escolha o arquivo PDF.');
    if (!/\.pdf$/i.test(a.name)) return st('O arquivo precisa ser um PDF.');
    if (a.size > RC_MAX) return st('O PDF passa de 20 MB. Reduza o tamanho e tente de novo.');
    if (!cond) return st('Escolha o condomínio.');
    if (!per || !tit) return st('Preencha o período e o título.');
    ocupado = true; $('rc-ok').disabled = $('rc-x').disabled = true;
    var id = 'relatorio-' + slugify(cond) + '-' + Date.now() + '.pdf';
    // primeiro o arquivo inteiro, só depois a lista: se cair no meio, o relatório anterior continua valendo
    rcEnviar(id, a, function(i, n){ st('Enviando ' + i + ' de ' + n + '…'); }).then(function(){
      return rcMudarLista(cond, function(l){
        var novo = { periodo: per, titulo: tit, desc: $('rc-des').value.trim(), pdf: id }, i = atual ? l.findIndex(function(x){ return x.pdf === atual.pdf; }) : -1;
        if (i >= 0) l[i] = novo; else l.unshift(novo);
        return l;
      }).catch(function(e){ return rcApagar(id).catch(function(){}).then(function(){ throw e; }); });
    }).then(function(){ return atual ? rcApagar(atual.pdf).catch(function(){}) : null; })
      .then(function(){ ocupado = false; f.remove(); })
      .catch(function(e){ ocupado = false; $('rc-ok').disabled = $('rc-x').disabled = false; st('Não foi possível publicar: ' + e.message); });
  };
  $('rc-arq').focus();
}
document.addEventListener('click', function(e){
  var b = e.target.closest && e.target.closest('[data-rc-publicar],[data-rc-imprimir],[data-rc-abrir],[data-rc-trocar],[data-rc-remover]'); if (!b) return;
  if (b.dataset.rcImprimir) return rcImprimir(b.dataset.rcImprimir, b);
  if (b.dataset.rcAbrir) return rcAbrir(b.dataset.rcAbrir);
  if (!isAdminUser()) return;
  if ('rcPublicar' in b.dataset) return rcJanela(b.dataset.rcPublicar);
  var x = rcAchar(b.dataset.rcTrocar || b.dataset.rcRemover); if (!x) return;
  if (b.dataset.rcTrocar) return rcJanela(x.nome, x.r);
  if (!confirm('Remover o relatório "' + x.r.titulo + '" (' + x.r.periodo + ') do portal?')) return;
  b.disabled = true;
  rcMudarLista(x.nome, function(l){ return l.filter(function(r){ return r.pdf !== x.r.pdf; }); }).then(function(){ return rcApagar(x.r.pdf).catch(function(){}); })
    .catch(function(err){ b.disabled = false; alert('Não foi possível remover: ' + err.message); });
});
