/* Relatórios Condominiais gerados pelo portal (v406, 22/12/2026). Só o administrador usa.
   Junta, para cada condomínio e período: tarefas e prazos da Agenda (importada do Astrea), e-mails da Conferência,
   atendimentos do WhatsApp (planilha "histórico de chamados" do Digisac, lida só neste computador) e valores do Asaas.
   O ajuste de cada condomínio (clientes ligados, contatos, reuniões, destaques) fica em dadosPrivados/relatoriosAuto.
   O relatório é um HTML com tudo embutido, guardado em arquivosPrivados como os PDFs; imprimir gera o PDF.
   Nenhum dado de cliente entra neste arquivo. Documento ao condomínio: sem "atrasada/vencida", só "pendente". */
var RA = { cfg: {}, d: null, csv: null, csvNome: '', rel: {}, img: {}, abertos: {} };
var RA_EMAIL_DESDE = '2026-10-28';   // começo da Conferência de E-mails
var RA_ASAAS = 'https://portal-fb-asaas.jowjow07.workers.dev';
var RA_PARA = ['condominio', 'condominios', 'cond', 'residencial', 'residence', 'edificio', 'edif', 'ed', 'do', 'da', 'de', 'dos', 'das', 'e', 'conjunto', 'condominos'];
var RA_TEMAS = [
  ['jud', 'Ações na Justiça', '#8E2A2F', 'bal'],
  ['mor', 'Ocorrências com moradores', '#2F6FB0', 'casa'],
  ['par', 'Pareceres jurídicos', '#6D4BA8', 'doc'],
  ['ctr', 'Contratos e fornecedores', '#1F8A7A', 'mao'],
  ['ass', 'Assembleias, convenção e regimento', '#C77D0A', 'gente'],
  ['adm', 'Administração e consultoria', '#3C8D40', 'pasta']];
var RA_MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
var RA_MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function raE(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function raNorm(s){ return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9@.]+/g, ' ').trim(); }
function raDig(s){ return String(s || '').replace(/\D/g, ''); }
function raChave(nome){ return raNorm(nome).split(' ').filter(function(w){ return w && RA_PARA.indexOf(w) < 0; }).join(' '); }
function raTem(txt, chave){ if (!chave) return false; return (' ' + raNorm(txt).replace(/[.@]/g, ' ') + ' ').indexOf(' ' + chave + ' ') >= 0; }
function raPad(n){ return (n < 10 ? '0' : '') + n; }
function raIso(dt){ return dt.getFullYear() + '-' + raPad(dt.getMonth() + 1) + '-' + raPad(dt.getDate()); }
function raHoje(){ return raIso(new Date()); }
function raDia(v){   // texto ISO, Timestamp ou Date → 'AAAA-MM-DD' (hora de Brasília)
  if (!v) return '';
  if (typeof v === 'string') return /^\d{4}-\d\d-\d\d/.test(v) ? v.slice(0, 10) : '';
  var d = v.toDate ? v.toDate() : (v instanceof Date ? v : null); return d && !isNaN(d) ? raIso(d) : '';
}
function raBr(iso, curto){ if (!iso) return ''; var p = iso.split('-'); return p[2] + '/' + p[1] + (curto && p[0] === raHoje().slice(0, 4) ? '' : '/' + (curto ? p[0].slice(2) : p[0])); }
function raMesNome(ym){ return RA_MESES[+ym.slice(5, 7) - 1] + '/' + ym.slice(2, 4); }
function raReais(v){ return 'R$ ' + (Math.round(v * 100) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function raHm(h){ var m = Math.round(h * 60), hh = Math.floor(m / 60), mm = m % 60; return hh && mm ? hh + 'h' + raPad(mm) : hh ? hh + 'h' : mm + ' min'; }
function raPeriodoTexto(de, ate){
  var a = de.split('-'), b = ate.split('-');
  return (a[0] === b[0] && a[1] === b[1]) ? RA_MESES_L[+a[1] - 1] + ' de ' + a[0] : raBr(de) + ' a ' + raBr(ate);
}
function raPeriodoCurto(de, ate){ var b = ate.split('-'); return RA_MESES[+b[1] - 1].replace(/^./, function(c){ return c.toUpperCase(); }) + '/' + b[0]; }
function raSlug(s){ return typeof slugify === 'function' ? slugify(s) : raNorm(s).replace(/ /g, '-'); }
function raNomeC(c){ return typeof nomeCondo === 'function' ? nomeCondo(c) : c.nome; }
function raFicha(c){ try { return typeof fcFicha === 'function' ? fcFicha(c) || {} : {}; } catch (e) { return {}; } }
function raCnpj(c){ return raDig(raFicha(c).cnpj || c.cnpj || ''); }
function raCfgDe(c){ return RA.cfg[c.nome] || {}; }
// documentos procurados no Asaas: CNPJ da ficha + os marcados no Ajustar (síndico, administradora…)
function raDocValido(d){ return d.length === 11 || d.length === 14; }
function raDocs(c){ var l = [], cn = raCnpj(c); if (raDocValido(cn)) l.push(cn); (raCfgDe(c).docsAsaas || []).forEach(function(d){ d = raDig(d); if (raDocValido(d) && l.indexOf(d) < 0) l.push(d); }); return l; }
function raFmtDoc(d){ d = raDig(d); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; }

/* ---------- planilha do Digisac (CSV com ; e aspas; o resumo pode ter quebra de linha) ---------- */
function raLerCsv(txt){
  var L = [], row = [], f = '', q = false, i = 0, n = txt.length;
  if (txt.charCodeAt(0) === 0xFEFF) i = 1;
  for (; i < n; i++){
    var ch = txt[i];
    if (q){ if (ch === '"'){ if (txt[i + 1] === '"'){ f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ';'){ row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r'){ if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(f); f = ''; L.push(row); row = []; }
    else f += ch;
  }
  if (f || row.length){ row.push(f); L.push(row); }
  var cab = (L.shift() || []).map(function(h){ return h.trim(); }), ix = function(nm){ return cab.indexOf(nm); };
  var c = { nome: ix('Nome'), num: ix('Número'), ini: ix('Data de início'), tipo: ix('Tipo (Receptivo/Ativo)'), at: ix('Atendente') };
  if (c.nome < 0 || c.num < 0 || c.ini < 0) throw new Error('a planilha não parece ser o histórico de chamados do Digisac (faltam as colunas Nome, Número e Data de início)');
  return L.filter(function(r){ return r.length > c.ini; }).map(function(r){
    var m = /(\d\d)\/(\d\d)\/(\d{4})/.exec(r[c.ini] || '');
    return { nome: (r[c.nome] || '').trim(), num: raDig(r[c.num]), dia: m ? m[3] + '-' + m[2] + '-' + m[1] : '', tipo: c.tipo >= 0 ? (r[c.tipo] || '').trim() : '', at: c.at >= 0 ? (r[c.at] || '').trim() : '' };
  }).filter(function(r){ return r.dia && (r.num || r.nome); });
}

/* ---------- carga ---------- */
function raGetTodos(col){ return db.collection(col).get().then(function(s){ return s.docs.map(function(d){ var o = d.data(); o.id = d.id; return o; }); }); }
function raAsaas(de, ate){
  if (typeof currentUser === 'undefined' || !currentUser) return Promise.resolve({ erro: 'sem login' });
  var janelas = [], a = new Date(de + 'T12:00:00');
  while (raIso(a) <= ate){ var b = new Date(a); b.setDate(b.getDate() + 364); var f = raIso(b) > ate ? ate : raIso(b); janelas.push([raIso(a), f]); a = new Date(f + 'T12:00:00'); a.setDate(a.getDate() + 1); }
  return currentUser.getIdToken().then(function(tok){
    return Promise.all(janelas.map(function(j){
      return fetch(RA_ASAAS + '/financeiro/cobrancas?inicio=' + j[0] + '&fim=' + j[1], { headers: { Authorization: 'Bearer ' + tok } })
        .then(function(r){ return r.json().catch(function(){ return {}; }).then(function(d){ if (!r.ok) throw new Error(d.error || 'erro ' + r.status); return d.linhas || []; }); });
    }));
  }).then(function(v){ var vis = {}, l = []; v.forEach(function(x){ x.forEach(function(r){ var k = r['Identificador']; if (!vis[k]){ vis[k] = 1; l.push(r); } }); }); return { linhas: l }; })
    .catch(function(e){ return { erro: e.message }; });
}
function raCarregar(de, ate, st){
  st('Lendo a Agenda, os e-mails e o Asaas…');
  var ini = firebase.firestore.Timestamp.fromDate(new Date(de + 'T00:00:00')), fim = firebase.firestore.Timestamp.fromDate(new Date(ate + 'T23:59:59'));
  return Promise.all([
    db.collection('dadosPrivados').doc('relatoriosAuto').get().then(function(s){ return s.exists ? JSON.parse(s.data().json || '{}') : {}; }),
    raGetTodos('perfis').catch(function(){ return []; }),
    db.collection('agTeste_config').doc('geral').get().then(function(s){ return s.exists ? s.data() : {}; }).catch(function(){ return {}; }),
    raGetTodos('agTeste_clientes'), raGetTodos('agTeste_casos'),
    db.collection('emailsConferencia').where('recebidoEm', '>=', ini).where('recebidoEm', '<=', fim).get().then(function(s){ return s.docs.map(function(d){ var o = d.data(); o.id = d.id; return o; }); }).catch(function(){ return null; }),
    raAsaas(de, ate),
    typeof carregarUnidades === 'function' && typeof unidadesState !== 'undefined' && !unidadesState.loaded ? (carregarUnidades(), new Promise(function(ok){ var t = 0, i = setInterval(function(){ if (unidadesState.loaded || ++t > 40){ clearInterval(i); ok(); } }, 150); })) : null
  ]).then(function(v){
    var nomes = {};
    v[1].forEach(function(p){ nomes[p.id] = p.displayName || p.nome || ''; });
    (v[2].desligados || []).forEach(function(d){ (d.ids || []).concat(d.id).forEach(function(i){ if (i && !nomes[i]) nomes[i] = d.nome || ''; }); });
    RA.cfg = v[0].condominios || {};
    RA.d = { de: de, ate: ate, nomes: nomes, clientes: v[3], casos: v[4], emails: v[5], asaas: v[6], ats: {}, csv: RA.csv };
    var ids = {}; CONDOMINIOS.forEach(function(c){ raCasosDe(c).forEach(function(k){ ids[k.id] = 1; }); });
    return raAtividades(Object.keys(ids), st);
  });
}
function raAtividades(ids, st){
  var lotes = []; for (var i = 0; i < ids.length; i += 30) lotes.push(ids.slice(i, i + 30));
  var feitos = 0, prox = 0;
  function um(){
    if (prox >= lotes.length) return Promise.resolve();
    var l = lotes[prox++];
    return db.collection('agTeste_atividades').where('casoId', 'in', l).get().then(function(s){
      s.docs.forEach(function(d){ var o = d.data(); o.id = d.id; (RA.d.ats[o.casoId] = RA.d.ats[o.casoId] || []).push(o); });
      feitos++; st('Lendo as atividades dos processos: ' + feitos + ' de ' + lotes.length + '…'); return um();
    });
  }
  var p = []; for (var k = 0; k < Math.min(5, lotes.length); k++) p.push(um());
  return Promise.all(p);
}

/* ---------- quem é de cada condomínio (o ajuste salvo vence a sugestão) ---------- */
function raClientesSug(c){
  var ch = raChave(c.nome), cn = raCnpj(c);
  return RA.d.clientes.filter(function(k){ return (cn && raDig(k.doc) === cn) || raTem(k.nome, ch); }).map(function(k){ return k.id; });
}
function raClientes(c){ var g = raCfgDe(c); return g.clientes ? g.clientes : raClientesSug(c); }
function raPalavra(c){ var g = raCfgDe(c); return g.palavra != null ? raNorm(g.palavra) : raChave(c.nome); }
function raCasosDe(c){
  var cl = raClientes(c), pw = raPalavra(c), fora = raCfgDe(c).casosFora || [];
  return RA.d.casos.filter(function(k){ return fora.indexOf(k.id) < 0 && ((k.clientes || []).some(function(x){ return cl.indexOf(x) >= 0; }) || (pw && raTem(k.titulo, pw))); });
}
function raWhatsSug(c){
  var ch = raChave(c.nome), n = {}; (RA.d.csv || []).forEach(function(r){ if (r.num && raTem(r.nome, ch)) n[r.num] = 1; }); return Object.keys(n);
}
function raWhats(c){ var g = raCfgDe(c); return g.whats ? g.whats : raWhatsSug(c); }
function raEmailCasa(m, lista, ch){
  var de = String(m.deEmail || m.remetenteEmail || '').toLowerCase();
  if (lista.some(function(x){ x = x.toLowerCase(); return x && (x[0] === '@' ? de.slice(-x.length) === x : de === x); })) return true;
  return raTem(m.assunto, ch) || raTem(m.deNome, ch);
}

/* ---------- números de um condomínio ---------- */
function raTema(caso){
  var u = raNorm(caso.titulo);
  if (caso.tipo === 'processo' || caso.numero || /\b(acao|execucao|cumprimento|monitoria|processo judicial|juizado)\b/.test(u)) return 'jud';
  if (/\bparecer/.test(u)) return 'par';
  if (/contrat|minuta|aditivo|fornecedor|prestador|orcamento/.test(u)) return 'ctr';
  if (/assembl|edital|convencao|regimento|\bata\b|convocacao/.test(u)) return 'ass';
  if (/\b(unidade|apto|apartamento|morador|condomino|notificacao|advertencia|multa|ocorrencia|vaga|garagem|barulho|animal|pet)\b|#\s?\d|\b\d{2,4}\s?[a-d]\b/.test(u)) return 'mor';
  return 'adm';
}
function raPessoa(id){
  var n = String(id || '').indexOf('ex:') === 0 ? id.slice(3) : (RA.d.nomes[id] || '');
  n = n.trim(); if (!n) return 'Equipe';
  var p = n.split(/\s+/); return /^(dr|dra|dr\.|dra\.)$/i.test(p[0]) && p[1] ? p[0] + ' ' + p[1] : p[0];
}
function raCalcular(c){
  var de = RA.d.de, ate = RA.d.ate, hoje = raHoje(), g = raCfgDe(c), ch = raChave(c.nome);
  var casos = raCasosDe(c), porId = {}; casos.forEach(function(k){ porId[k.id] = k; });
  var conc = [], pend = [], aud = [];
  casos.forEach(function(k){
    (RA.d.ats[k.id] || []).forEach(function(a){
      if (['tarefa', 'prazo', 'audiencia'].indexOf(a.tipo) < 0 || a.paiExcluido || a.excluida) return;
      if ((a.etiquetas || []).indexOf('Cancelada no Astrea') >= 0 || a.cancelada || a.duplicadaDe) return;   // v439: cancelada e cópia antiga da planilha (Sobras da planilha) não contam
      var x = { caso: k, tema: raTema(k), tipo: a.tipo, titulo: String(a.titulo || '').replace(/\s+/g, ' ').trim(), resp: raPessoa(a.responsavel), quem: raPessoa(a.astreaAlteradoPor || a.concluidaPor || a.responsavel),
        criada: raDia(a.criadoEm), data: raDia(a.data) || a.data || '', fim: raDia(a.concluidaEm) };
      if (a.concluida){ if (x.fim >= de && x.fim <= ate){ conc.push(x); if (a.tipo === 'audiencia') aud.push(x); } }
      else if (!x.criada || x.criada <= ate) pend.push(x);
    });
  });
  var wl = raWhats(c), wa = (RA.d.csv || []).filter(function(r){ return r.num && wl.indexOf(r.num) >= 0 && r.dia >= de && r.dia <= ate; });
  var em = RA.d.emails ? RA.d.emails.filter(function(m){ return raEmailCasa(m, g.emails || [], ch); }) : null;
  var docs = raDocs(c), pg = null, pgMotivo = RA.d.asaas.erro ? 'asaas' : (docs.length ? '' : 'sem-doc');
  if (!pgMotivo){
    pg = RA.d.asaas.linhas.filter(function(r){
      var dp = (r['Data de Pagamento'] || '').split('/'), d = dp.length === 3 ? dp[2] + '-' + dp[1] + '-' + dp[0] : '';
      r._dia = d; return docs.indexOf(raDig(r['CPF ou CNPJ'])) >= 0 && /recebid|confirmad|recuperad/i.test(r['Situação'] || '') && d >= de && d <= ate;
    });
    if (!pg.length) pgMotivo = RA.d.asaas.linhas.some(function(r){ return docs.indexOf(raDig(r['CPF ou CNPJ'])) >= 0; }) ? 'nada-pago' : 'sem-cobranca';
  }
  var reu = (g.reunioes || []).filter(function(r){ return r.d >= de && r.d <= ate; }).sort(function(a, b){ return (a.d + a.i).localeCompare(b.d + b.i); });
  var horas = function(r){ if (r.h) return +r.h; var p = function(s){ var m = /^(\d{1,2}):(\d\d)/.exec(s || ''); return m ? +m[1] + m[2] / 60 : null; }, a = p(r.i), b = p(r.f); return a != null && b != null && b > a ? b - a : 0; };
  reu.forEach(function(r){ r._h = r.s === 'realizada' ? horas(r) : 0; });
  return { c: c, casos: casos, conc: conc, pend: pend, aud: aud, wa: wa, em: em, pg: pg, pgMotivo: pgMotivo, reu: reu, hoje: hoje,
    atendidos: Object.keys(conc.concat(pend).reduce(function(o, x){ o[x.caso.id] = 1; return o; }, {})).length };
}

/* ---------- o relatório (HTML com imagens embutidas; o PDF sai pela impressão) ---------- */
function raImg(nome){
  if (RA.img[nome]) return Promise.resolve(RA.img[nome]);
  return fetch('/assets/' + nome).then(function(r){ if (!r.ok) throw 0; return r.blob(); }).then(function(b){
    return new Promise(function(ok){ var f = new FileReader(); f.onload = function(){ RA.img[nome] = f.result; ok(f.result); }; f.onerror = function(){ ok(''); }; f.readAsDataURL(b); });
  }).catch(function(){ return ''; });
}
var RA_IC = { ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.8 2.8L16 9.5"/>', pasta: '<path d="M3 6h6l2 2h10v11H3z"/>', rel: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  moeda: '<circle cx="12" cy="12" r="9"/><path d="M15 8.7c-.7-1-1.8-1.4-3-1.4-1.7 0-3 .8-3 2.2 0 3.2 6 1.6 6 4.8 0 1.4-1.3 2.3-3 2.3-1.4 0-2.6-.5-3.2-1.6M12 5.5v13"/>',
  doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>', mao: '<path d="M4 20l1-4L16 5l3 3L8 19zM13 8l3 3"/><path d="M12 21h8"/>', gente: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-4 2.5-6 6-6s6 2 6 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.5 0 4 1.7 4 4.5"/>',
  bal: '<path d="M12 3v18M7 21h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z"/>', mail: '<path d="M3 5h18v14H3zM3 6l9 7 9-7"/>', chat: '<path d="M4 4h16v12H10l-5 4v-4H4z"/>',
  casa: '<path d="M4 21V9l8-6 8 6v12zM10 21v-6h4v6"/>', cal: '<path d="M4 5h16v16H4zM4 10h16M8 3v4M16 3v4"/>', est: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>' };
function raIc(n, s, cor){ return '<svg class="ic" viewBox="0 0 24 24" style="width:' + s + 'mm;height:' + s + 'mm" fill="none" stroke="' + (cor || '#fff') + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + RA_IC[n] + '</svg>'; }
var RA_CSS = '@page{size:A4;margin:11mm 11mm 13mm;@bottom-left{content:"Fonseca e Braga Sociedade de Advogados";font:7pt Segoe UI,Arial,sans-serif;color:#777}@bottom-right{content:"página " counter(page) " de " counter(pages);font:7pt Segoe UI,Arial,sans-serif;color:#777}}' +
  '@page capa{margin:0;@bottom-left{content:none}@bottom-right{content:none}}' +
  '*{box-sizing:border-box;margin:0;padding:0}body{font-family:"Segoe UI",Arial,sans-serif;color:#2b2b2b;-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:8.4pt;background:#fff}' +
  '@media screen{body{background:#e9e4e4;padding:8mm 0}.pg,.capa{margin:0 auto 8mm;box-shadow:0 2px 12px rgba(0,0,0,.18)}.pg{width:210mm;min-height:297mm;padding:11mm;background:#fff}}' +
  '.capa{page:capa;position:relative;width:210mm;height:297mm;overflow:hidden;background:linear-gradient(180deg,#2a0b10 0%,#1c080b 55%,#120506 100%);color:#f3ebe3;font-family:Poppins,"Segoe UI",sans-serif}' +
  '.capa-foto{position:absolute;left:0;top:0;width:210mm;height:160mm;object-fit:cover}.capa-veu{position:absolute;left:0;top:0;width:210mm;height:161mm;background:linear-gradient(180deg,rgba(28,8,11,.35) 0%,rgba(28,8,11,0) 30%,rgba(28,8,11,.45) 70%,#200a0d 100%)}' +
  '.capa-moldura{position:absolute;left:9mm;top:9mm;right:9mm;bottom:9mm;border:.3mm solid rgba(201,164,106,.45)}.capa-corpo{position:absolute;left:24mm;right:24mm;top:166mm}' +
  '.capa-rotulo{font-size:8.2pt;letter-spacing:.3em;color:#c9a46a;text-transform:uppercase;font-weight:500;line-height:1.6}.capa-fio{height:.45mm;width:42mm;background:linear-gradient(90deg,#c9a46a,rgba(201,164,106,0));margin:6mm 0 9mm}' +
  '.capa-pref{font-size:7.6pt;letter-spacing:.28em;color:rgba(243,235,227,.62);text-transform:uppercase}.capa-nome{font-family:"Cormorant Garamond",Georgia,serif;font-size:28pt;line-height:1.08;font-weight:600;margin-top:3mm;color:#fbf6f0}' +
  '.capa-sub{font-size:9.2pt;line-height:1.55;color:rgba(243,235,227,.78);margin-top:5mm}.capa-pe{position:absolute;left:24mm;right:24mm;bottom:20mm;display:flex;justify-content:space-between;align-items:flex-end;gap:8mm;border-top:.3mm solid rgba(201,164,106,.4);padding-top:5mm}' +
  '.capa-pe img{height:9.5mm}.capa-pe .dir{text-align:right;font-size:7.4pt;color:rgba(243,235,227,.72);line-height:1.65}' +
  '.pg{break-before:page}.top{display:flex;align-items:center;justify-content:space-between;border-bottom:2.5px solid #8E2A2F;padding-bottom:2.5mm;margin-bottom:4mm}.top img{height:12mm}.top .t{text-align:right}.top h1{font-size:15pt;color:#8E2A2F}.top .s{font-size:8pt;color:#555}' +
  '.ic{display:block;flex:none}.g4{display:grid;grid-template-columns:repeat(4,1fr);gap:2.6mm}.g3{display:grid;grid-template-columns:repeat(3,1fr);gap:2.6mm}' +
  '.he{border-radius:2.4mm;color:#fff;padding:3.2mm;display:flex;gap:2.6mm;align-items:center}.he b{display:block;font-size:17pt;line-height:1.05;white-space:nowrap}.he span{font-size:7.6pt;line-height:1.25;display:block}' +
  '.H{font-size:11pt;color:#8E2A2F;margin:4.5mm 0 2mm;break-after:avoid}.en{border:1px solid #e3d6d6;border-radius:2.4mm;padding:2.4mm;display:flex;gap:2.4mm;align-items:center;background:#fff}' +
  '.q{border-radius:1.8mm;display:flex;align-items:center;justify-content:center;width:9.5mm;height:9.5mm;flex:none}.en b{font-size:14pt;line-height:1}.en .l{display:block;font-size:7.4pt;line-height:1.25;color:#444}' +
  '.c2{display:flex;gap:4mm;margin-top:4mm}.c2>div{flex:1;min-width:0}.cx{border:1px solid #e3d6d6;border-radius:2.4mm;padding:3mm 3.4mm;background:#fcfafa;break-inside:avoid}.cx h3{font-size:9.6pt;color:#8E2A2F;margin-bottom:1.8mm}.cx p{font-size:8.4pt;line-height:1.45}' +
  '.br{display:flex;align-items:center;gap:2mm;font-size:7.8pt;margin:.9mm 0}.br .n{width:30mm;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.br .tr{flex:1;height:2.6mm;background:#f0eaea;border-radius:1mm;overflow:hidden}.br .tr i{display:block;height:100%}.br .v{width:9mm;text-align:right;font-weight:700}' +
  '.li{display:flex;gap:2mm;font-size:8.3pt;line-height:1.38;margin-bottom:1.5mm}.ix{display:flex;justify-content:space-between;font-size:8.2pt;border-bottom:1px dotted #cbb;padding:.8mm 0}' +
  '.cat{margin-bottom:3mm}.cat h2{font-size:9pt;color:#fff;padding:.8mm 2.4mm;border-radius:1.2mm;margin-bottom:1.2mm;break-after:avoid}.cs{break-inside:avoid;border-left:1.2mm solid;padding:.6mm 0 .8mm 2mm;margin-bottom:1mm;background:#fafafa;line-height:1.3}.cs b{font-size:8pt}' +
  '.ch{display:inline-block;font-size:7pt;line-height:1.3;padding:0 1mm;border-radius:.9mm;margin:.4mm .6mm 0 0;border:1px solid #e6c77f;background:#fff6e0;color:#6b4a00}' +
  'table{width:100%;border-collapse:collapse;font-size:7.8pt}th{background:#8E2A2F;color:#fff;text-align:left;padding:1.2mm 1.6mm;font-weight:600}td{padding:1mm 1.6mm;border-bottom:1px solid #eee;vertical-align:top}tr{break-inside:avoid}td.r,th.r{text-align:right}td.c,th.c{text-align:center}' +
  '.nt{font-size:7.6pt;color:#666;margin-top:2mm;line-height:1.4}.sem{color:#888;font-style:italic}';
function raBarras(itens, cor){
  var mx = Math.max.apply(null, itens.map(function(x){ return x[1]; }).concat([1]));
  return itens.map(function(x, i){ return '<div class="br"><span class="n">' + raE(x[0]) + '</span><span class="tr"><i style="width:' + (x[1] / mx * 100).toFixed(1) + '%;background:' + (x[2] || (typeof cor === 'object' ? cor[i % cor.length] : cor)) + '"></i></span><span class="v">' + x[1] + '</span></div>'; }).join('');
}
function raMeses(de, ate){ var l = [], y = +de.slice(0, 4), m = +de.slice(5, 7); while (y * 100 + m <= +ate.slice(0, 4) * 100 + +ate.slice(5, 7)){ l.push(y + '-' + raPad(m)); m++; if (m > 12){ m = 1; y++; } } return l; }
function raGrafMes(lista, de, ate){
  var ms = raMeses(de, ate); if (ms.length > 24) ms = ms.slice(-24);
  var cont = {}; lista.forEach(function(d){ cont[d.slice(0, 7)] = (cont[d.slice(0, 7)] || 0) + 1; });
  var W = 86, H = 30, bw = W / ms.length, mm = Math.max.apply(null, ms.map(function(m){ return cont[m] || 0; }).concat([1]));
  var s = '<svg viewBox="0 0 ' + W + ' ' + (H + 4) + '" width="100%" style="display:block;max-height:46mm">';
  ms.forEach(function(q, i){ var v = cont[q] || 0, h = v / mm * (H - 5), x = i * bw + bw / 2;
    s += '<rect x="' + (i * bw + .5).toFixed(2) + '" y="' + (H - h).toFixed(2) + '" width="' + Math.max(bw - 1, .4).toFixed(2) + '" height="' + h.toFixed(2) + '" rx=".6" fill="#8E2A2F"/>' +
      (v ? '<text x="' + x.toFixed(2) + '" y="' + (H - h - .8).toFixed(2) + '" font-size="2.3" text-anchor="middle" font-weight="700" fill="#333">' + v + '</text>' : '') +
      '<text x="' + x.toFixed(2) + '" y="' + (H + 2.9) + '" font-size="' + (ms.length > 14 ? 1.7 : 2.2) + '" text-anchor="middle" fill="#555">' + raMesNome(q) + '</text>'; });
  return s + '</svg>';
}
function raHtml(R, img){
  var c = R.c, g = raCfgDe(c), nome = raNomeC(c), de = RA.d.de, ate = RA.d.ate, per = raPeriodoTexto(de, ate), hojeBr = raBr(R.hoje);
  var top = function(t, s){ return '<div class="top"><img src="' + img.logo + '" alt=""><div class="t"><h1>' + raE(t) + '</h1><div class="s">' + s + '</div></div></div>'; };
  var cnt = function(l, f){ var o = {}; l.forEach(function(x){ var k = f(x); o[k] = (o[k] || 0) + 1; }); return o; };
  var tc = cnt(R.conc, function(x){ return x.tema; }), tp = cnt(R.pend, function(x){ return x.tema; });
  // 22/12/2026: o número do tema é de ATIVIDADES; sempre dizer em quantos casos, para não parecer número de processos
  var casosT = function(l, t){ var o = {}; l.forEach(function(x){ if (x.tema === t) o[x.caso.id] = 1; }); return Object.keys(o).length; };
  var nC = function(n){ return n + (n === 1 ? ' caso' : ' casos'); };
  var reuR = R.reu.filter(function(r){ return r.s === 'realizada'; }), hrs = reuR.reduce(function(s, r){ return s + r._h; }, 0);
  var pago = R.pg ? R.pg.reduce(function(s, r){ return s + (+r['Valor'] || 0); }, 0) : null;
  var emR = R.em ? R.em.length : null, emResp = R.em ? R.em.filter(function(m){ return m.status === 'respondido'; }).length : 0;
  var pre = /^(condominio|residencial|edificio|cond\b)/.test(raNorm(nome)) ? '' : 'Condomínio';
  var h = '<div class="capa">' + (img.capa ? '<img class="capa-foto" src="' + img.capa + '" alt="">' : '') + '<div class="capa-veu"></div><div class="capa-moldura"></div><div class="capa-corpo"><div class="capa-rotulo">Relatório de prestação de<br>serviços advocatícios</div><div class="capa-fio"></div><div class="capa-pref">Apresentado ao</div>' +
    (pre ? '<div class="capa-nome" style="font-size:15pt;font-weight:500;margin-top:3mm">' + pre + '</div>' : '') + '<div class="capa-nome"' + (nome.length > 30 ? ' style="font-size:22pt"' : '') + '>' + raE(nome) + '</div><div class="capa-sub">' + raE(per.replace(/^./, function(x){ return x.toUpperCase(); })) + '</div></div>' +
    '<div class="capa-pe">' + (img.logoEsc ? '<img src="' + img.logoEsc + '" alt="">' : '<span></span>') + '<div class="dir">Uberlândia/MG · ' + hojeBr + '<br>www.fonsecaebraga.com.br</div></div></div>';
  // ---- painel
  var hero = [['ok', R.conc.length, 'atividades concluídas no período', '#2E7D4F'], ['pasta', R.atendidos, 'casos atendidos', '#2F6FB0'], ['rel', R.pend.length, 'tarefas pendentes, em andamento', '#C77D0A'],
    reuR.length ? ['gente', reuR.length, (reuR.length === 1 ? 'reunião ou assembleia' : 'reuniões e assembleias') + (hrs ? ' · ' + raHm(hrs) : ''), '#8E2A2F']
      : R.aud.length ? ['bal', R.aud.length, R.aud.length === 1 ? 'audiência realizada' : 'audiências realizadas', '#8E2A2F']
      : R.wa.length ? ['chat', R.wa.length, 'atendimentos por WhatsApp', '#8E2A2F'] : null].filter(Boolean);
  var ent = RA_TEMAS.map(function(t){ var n = tc[t[0]] || 0; return [t[3], n, (n === 1 ? 'atividade' : 'atividades') + ' · ' + t[1] + ' (' + nC(casosT(R.conc, t[0])) + ')', t[2]]; }).filter(function(x){ return x[1]; });
  if (R.wa.length && !(hero[3] && hero[3][0] === 'chat')) ent.push(['chat', R.wa.length, 'atendimentos por WhatsApp', '#3C8D40']);
  if (emR) ent.push(['mail', emR, 'e-mails recebidos e tratados', '#C77D0A']);
  var dest = String(g.destaques || '').split(/\n+/).map(function(s){ return s.trim(); }).filter(Boolean);
  var prox = R.pend.filter(function(x){ return x.tipo === 'audiencia' && x.data >= R.hoje; }).map(function(x){ return [x.data, x.titulo]; })
    .concat(R.reu.filter(function(r){ return r.s === 'agendada' && r.d >= R.hoje; }).map(function(r){ return [r.d, (r.t || 'Reunião') + (r.a ? ': ' + r.a : '')]; })).sort(function(a, b){ return a[0].localeCompare(b[0]); }).slice(0, 5);
  var idx = [['Tarefas pendentes', 1], ['Atividades concluídas', 1], ['WhatsApp e e-mails', R.wa.length || emR], ['Reuniões e assembleias', R.reu.length], ['Lista completa, uma linha por caso', 1]].filter(function(x){ return x[1]; });
  h += '<div class="pg">' + top('Painel geral', raE(nome) + ' · ' + raE(per)) +
    '<div class="g' + hero.length + '">' + hero.map(function(x){ return '<div class="he" style="background:' + x[3] + '">' + raIc(x[0], 8.5) + '<div><b>' + x[1] + '</b><span>' + raE(x[2]) + '</span></div></div>'; }).join('') + '</div>' +
    (ent.length ? '<h2 class="H">O que entregamos no período</h2><div class="g4">' + ent.map(function(x){ return '<div class="en"><span class="q" style="background:' + x[3] + '">' + raIc(x[0], 6) + '</span><div><b style="color:' + x[3] + '">' + x[1] + '</b><span class="l">' + raE(x[2]) + '</span></div></div>'; }).join('') + '</div>' : '') +
    '<div class="c2"><div class="cx"><h3>Atividades concluídas por mês</h3>' + (R.conc.length ? raGrafMes(R.conc.map(function(x){ return x.fim; }), de, ate) : '<p class="sem">Nenhuma atividade concluída no período.</p>') + '</div>' +
    '<div class="cx"><h3>Atividades concluídas por tema</h3>' + (R.conc.length ? raBarras(RA_TEMAS.filter(function(t){ return tc[t[0]]; }).map(function(t){ return [t[1] + ' (' + nC(casosT(R.conc, t[0])) + ')', tc[t[0]], t[2]]; })) : '<p class="sem">—</p>') + '</div></div>' +
    '<div class="c2">' + (dest.length ? '<div class="cx"><h3>Destaques</h3>' + dest.map(function(s){ return '<div class="li">' + raIc('est', 4.2, '#C77D0A') + '<span>' + raE(s) + '</span></div>'; }).join('') + '</div>' : '') +
    (prox.length ? '<div class="cx"><h3>Próximos compromissos</h3>' + prox.map(function(x){ return '<div class="li">' + raIc('cal', 4.2, '#2F6FB0') + '<span><b>' + raBr(x[0]) + ':</b> ' + raE(x[1]) + '</span></div>'; }).join('') + '</div>' : '') +
    (pago != null && pago > 0 ? '<div class="cx"><h3>Honorários no período</h3><p><b style="font-size:13pt;color:#8E2A2F">' + raReais(pago) + '</b><br>' + R.pg.length + (R.pg.length === 1 ? ' pagamento recebido' : ' pagamentos recebidos') + '</p></div>' : '') +
    '<div class="cx"><h3>Neste documento</h3>' + idx.map(function(x){ return '<div class="ix"><span>' + x[0] + '</span></div>'; }).join('') + '</div></div></div>';
  // ---- pendentes
  var grupos = function(lista){ var o = {}; lista.forEach(function(x){ (o[x.caso.id] = o[x.caso.id] || { k: x.caso, l: [] }).l.push(x); }); return o; };
  var gp = grupos(R.pend), pp = cnt(R.pend, function(x){ return x.resp; });
  var tipoNome = { tarefa: '', prazo: 'Entrega final: ', audiencia: 'Audiência: ' };
  h += '<div class="pg">' + top('Tarefas pendentes', 'Posição em ' + hojeBr + ' · ' + R.pend.length + (R.pend.length === 1 ? ' tarefa' : ' tarefas') + ' em ' + Object.keys(gp).length + (Object.keys(gp).length === 1 ? ' caso' : ' casos')) +
    (R.pend.length ? '<div class="c2" style="margin-top:0"><div class="cx"><h3>Como ler</h3><p>Cada etiqueta traz <b>a etapa · o responsável · a data de criação</b>. Um mesmo caso pode ter várias etapas em andamento.</p></div><div class="cx"><h3>Com quem está</h3>' +
      raBarras(Object.keys(pp).sort(function(a, b){ return pp[b] - pp[a]; }).map(function(k){ return [k, pp[k]]; }), ['#8E2A2F', '#2F6FB0', '#C77D0A', '#1F8A7A', '#6D4BA8', '#3C8D40', '#B0457B', '#777']) + '</div></div><div style="margin-top:4mm;column-count:2;column-gap:4mm">' +
      RA_TEMAS.filter(function(t){ return tp[t[0]]; }).map(function(t){
        var cs = Object.keys(gp).map(function(k){ return gp[k]; }).filter(function(x){ return raTema(x.k) === t[0]; }).sort(function(a, b){ return a.k.titulo.localeCompare(b.k.titulo); });
        return '<div class="cat"><h2 style="background:' + t[2] + '">' + t[1] + ' · ' + tp[t[0]] + (tp[t[0]] === 1 ? ' tarefa' : ' tarefas') + ' em ' + nC(cs.length) + '</h2>' + cs.map(function(x){
          return '<div class="cs" style="border-color:' + t[2] + '"><b>' + raE(x.k.titulo) + '</b><br>' + x.l.sort(function(a, b){ return (a.criada || '').localeCompare(b.criada || ''); }).map(function(a){
            var pre = raNorm(a.titulo).indexOf(raNorm(tipoNome[a.tipo]).split(' ')[0] || '-') === 0 ? '' : tipoNome[a.tipo];
            return '<span class="ch">' + raE(pre + (a.titulo.length > 60 ? a.titulo.slice(0, 58) + '…' : a.titulo)) + ' · ' + raE(a.resp) + (a.criada ? ' · desde ' + raBr(a.criada, true) : '') + '</span>'; }).join('') + '</div>'; }).join('') + '</div>';
      }).join('') + '</div>' : '<p class="sem">Nenhuma tarefa pendente.</p>') + '</div>';
  // ---- concluídas
  var pc = cnt(R.conc, function(x){ return x.quem; }), gc = grupos(R.conc);
  h += '<div class="pg">' + top('Atividades concluídas', raE(per) + ' · ' + R.conc.length + (R.conc.length === 1 ? ' atividade' : ' atividades')) +
    (R.conc.length ? '<div class="c2" style="margin-top:0"><div class="cx" style="flex:1.3"><h3>Por mês</h3>' + raGrafMes(R.conc.map(function(x){ return x.fim; }), de, ate) + '</div><div class="cx"><h3>Quem concluiu</h3>' +
      raBarras(Object.keys(pc).sort(function(a, b){ return pc[b] - pc[a]; }).slice(0, 9).map(function(k){ return [k, pc[k]]; }), '#8E2A2F') + '</div></div>' +
      '<div class="cx" style="margin-top:4mm"><h3>Como ler</h3><p>Cada serviço prestado ao condomínio vira uma ou mais atividades no sistema do escritório: uma <b>tarefa</b> para cada etapa (analisar, redigir, revisar, enviar) e, quando há data combinada, uma <b>entrega final</b>. Abaixo, os casos trabalhados em cada tema, com a quantidade de atividades concluídas.</p></div><div style="margin-top:4mm;column-count:2;column-gap:4mm">' +
      RA_TEMAS.filter(function(t){ return tc[t[0]]; }).map(function(t){
        var cs = Object.keys(gc).map(function(k){ return gc[k]; }).filter(function(x){ return raTema(x.k) === t[0]; }).sort(function(a, b){ return b.l.length - a.l.length || a.k.titulo.localeCompare(b.k.titulo); });
        return '<div class="cat"><h2 style="background:' + t[2] + '">' + t[1] + ' · ' + tc[t[0]] + (tc[t[0]] === 1 ? ' atividade' : ' atividades') + ' em ' + nC(cs.length) + '</h2>' + cs.map(function(x){ return '<div class="cs" style="border-color:' + t[2] + '"><b>' + raE(x.k.titulo) + '</b> · ' + x.l.length + (x.l.length === 1 ? ' atividade' : ' atividades') + '</div>'; }).join('') + '</div>';
      }).join('') + '</div>' : '<p class="sem">Nenhuma atividade concluída no período.</p>') + '</div>';
  // ---- WhatsApp e e-mails
  if (R.wa.length || emR){
    h += '<div class="pg">' + top('WhatsApp e e-mails', raE(per));
    if (R.wa.length){
      var wt = cnt(R.wa, function(r){ return /ativo/i.test(r.tipo) ? 'Ativo' : /recept/i.test(r.tipo) ? 'Receptivo' : ''; }), wc = cnt(R.wa, function(r){ return r.nome || r.num.slice(-4); });
      var dias = R.wa.map(function(r){ return r.dia; }).sort();
      h += '<h2 class="H" style="margin-top:0">WhatsApp</h2><div class="g3">' + [['chat', R.wa.length, 'atendimentos', '#3C8D40'], ['gente', Object.keys(wc).length, 'contatos atendidos', '#2F6FB0'], ['ok', wt.Ativo || 0, 'iniciados pelo escritório', '#8E2A2F']].map(function(x){ return '<div class="he" style="background:' + x[3] + '">' + raIc(x[0], 7) + '<div><b>' + x[1] + '</b><span>' + x[2] + '</span></div></div>'; }).join('') + '</div>' +
        '<div class="c2"><div class="cx" style="flex:1.3"><h3>Atendimentos por mês</h3>' + raGrafMes(dias, de, ate) + '</div><div class="cx"><h3>Contatos com mais atendimentos</h3>' + raBarras(Object.keys(wc).sort(function(a, b){ return wc[b] - wc[a]; }).slice(0, 8).map(function(k){ return [k, wc[k]]; }), '#3C8D40') + '</div></div>' +
        '<p class="nt">Cada atendimento é uma conversa aberta e encerrada no WhatsApp do escritório, com várias mensagens dentro. Entram os contatos identificados como do condomínio.</p>';
    }
    if (emR){
      var eg = cnt(R.em, function(m){ return m.status; });
      h += '<h2 class="H">E-mails</h2><div class="g3">' + [['mail', emR, 'e-mails recebidos', '#C77D0A'], ['ok', emResp, 'respondidos', '#2E7D4F'], ['doc', eg.ignorado || 0, 'apenas informativos, sem resposta necessária', '#2F6FB0']].map(function(x){ return '<div class="he" style="background:' + x[3] + '">' + raIc(x[0], 7) + '<div><b>' + x[1] + '</b><span>' + x[2] + '</span></div></div>'; }).join('') + '</div>' +
        '<div class="c2"><div class="cx"><h3>E-mails por mês</h3>' + raGrafMes(R.em.map(function(m){ return raDia(m.recebidoEm); }), de < RA_EMAIL_DESDE ? RA_EMAIL_DESDE : de, ate) + '</div></div>' +
        '<p class="nt">Contagem da caixa do escritório' + (de < RA_EMAIL_DESDE ? ', a partir de ' + raBr(RA_EMAIL_DESDE) + ', quando começou a conferência diária de e-mails' : '') + '.</p>';
    }
    h += '</div>';
  }
  // ---- reuniões
  if (R.reu.length){
    var nr = R.reu.filter(function(r){ return r.s !== 'realizada'; }).length;
    h += '<div class="pg">' + top('Reuniões e assembleias', raE(per) + ' · ' + reuR.length + (reuR.length === 1 ? ' realizada' : ' realizadas') + (hrs ? ', ' + raHm(hrs) + ' no total' : '')) +
      '<table><thead><tr><th>Data</th><th>Horário</th><th>Tipo</th><th>Assunto</th><th>Formato</th><th>Situação</th><th class="r">Duração</th></tr></thead><tbody>' +
      R.reu.map(function(r){ return '<tr><td>' + raBr(r.d) + '</td><td>' + raE(r.i ? r.i + (r.f ? ' às ' + r.f : '') : '') + '</td><td>' + raE(r.t || '') + '</td><td>' + raE(r.a || '') + '</td><td>' + raE(r.fmt || '') + '</td><td>' + raE({ realizada: 'realizada', nao: 'não ocorreu', agendada: 'agendada', incerta: 'não confirmada' }[r.s] || '') + '</td><td class="r">' + (r._h ? raHm(r._h) : '—') + '</td></tr>'; }).join('') +
      '</tbody></table>' + (nr ? '<div class="cx" style="margin-top:4mm"><h3>Como ler</h3><p>As reuniões que não ocorreram tiveram agendamento, mas as horas delas não entram no total.</p></div>' : '') + '</div>';
  }
  // ---- uma linha por caso
  var todos = {}; R.conc.concat(R.pend).forEach(function(x){ var o = todos[x.caso.id] = todos[x.caso.id] || { k: x.caso, c: 0, p: 0, ini: '' }; x.fim && x.fim >= de ? o.c++ : o.p++; var d = x.criada || x.fim; if (d && (!o.ini || d < o.ini)) o.ini = d; });
  var lin = Object.keys(todos).map(function(k){ return todos[k]; }).sort(function(a, b){ return RA_TEMAS.findIndex(function(t){ return t[0] === raTema(a.k); }) - RA_TEMAS.findIndex(function(t){ return t[0] === raTema(b.k); }) || a.k.titulo.localeCompare(b.k.titulo); });
  var porTema = RA_TEMAS.map(function(t){ var n = lin.filter(function(o){ return raTema(o.k) === t[0]; }).length; return n ? t[1] + ': ' + n : ''; }).filter(Boolean).join(' · ');
  h += '<div class="pg">' + top('Lista completa, uma linha por caso', raE(per) + ' · ' + lin.length + (lin.length === 1 ? ' caso' : ' casos') + (porTema ? '<br>' + raE(porTema) : '')) +
    (lin.length ? '<table><thead><tr><th>Tema</th><th>Caso</th><th class="c">Concluídas</th><th class="c">Pendentes</th><th>Desde</th></tr></thead><tbody>' + lin.map(function(o){ var t = RA_TEMAS.filter(function(t){ return t[0] === raTema(o.k); })[0];
      return '<tr><td style="color:' + t[2] + ';font-weight:600;white-space:nowrap">' + t[1] + '</td><td>' + raE(o.k.titulo) + (o.k.numero ? '<br><span style="color:#777">' + raE(o.k.numero) + '</span>' : '') + '</td><td class="c">' + (o.c || '') + '</td><td class="c">' + (o.p || '') + '</td><td>' + (o.ini ? raBr(o.ini) : '') + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="nt">“Pendentes” indica quantas atividades do mesmo caso ainda estão em andamento.</p>' : '<p class="sem">Nenhum caso com atividade no período.</p>') + '</div>';
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + raE(nome) + ' · Relatório ' + raE(per) + '</title>' +
    '<link href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600&family=Cormorant+Garamond:wght@500;600&display=swap" rel="stylesheet"><style>' + RA_CSS + '</style></head><body>' + h + '</body></html>';
}
function raGerar(c){
  return Promise.all([raImg('logo-light.png'), raImg('capa-contratos.jpg'), raImg('logo-dark.png')]).then(function(v){
    var R = raCalcular(c); R.html = raHtml(R, { logo: v[0], capa: v[1], logoEsc: v[2] }); RA.rel[c.nome] = R; return R;
  });
}

/* ---------- tela ---------- */
function raCampo(){ return 'box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid var(--card-line);background:var(--paper);color:var(--text);font:inherit;font-size:.86rem;'; }
function raAbrir(){
  if (!isAdminUser()) return;
  var velha = document.getElementById('ra-jan'); if (velha) velha.remove();
  var f = document.createElement('div'); f.id = 'ra-jan'; f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true'); f.setAttribute('aria-label', 'Gerar relatórios do período');
  f.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;padding:20px 12px;overflow:auto;';
  var h = new Date(), ini = new Date(h.getFullYear(), h.getMonth(), 1);
  f.innerHTML = '<div style="background:var(--card);color:var(--text);border:1px solid var(--card-line);border-radius:12px;padding:20px;width:100%;max-width:1100px;box-sizing:border-box;">' +
    '<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;"><h2 style="margin:0 0 6px;font-size:1.15rem;">Gerar relatórios do período</h2><button type="button" class="btn ghost" id="ra-x">Fechar</button></div>' +
    '<p style="margin:0 0 14px;font-size:.84rem;opacity:.85;">Junta a Agenda, a Conferência de E-mails, o Asaas e o WhatsApp de cada condomínio. Confira cada relatório antes de publicar.</p>' +
    '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-bottom:12px;">' +
    '<label style="font-size:.78rem;font-weight:700;">De<br><input type="date" id="ra-de" value="' + raIso(ini) + '" style="' + raCampo() + '"></label>' +
    '<label style="font-size:.78rem;font-weight:700;">Até<br><input type="date" id="ra-ate" value="' + raHoje() + '" style="' + raCampo() + '"></label>' +
    '<label style="font-size:.78rem;font-weight:700;flex:1;min-width:220px;">Planilha do Digisac (histórico de chamados, .csv), opcional<br><input type="file" id="ra-csv" accept=".csv,text/csv" style="' + raCampo() + 'width:100%;"></label>' +
    '<button type="button" class="btn" id="ra-ir">Carregar dados</button></div>' +
    '<div id="ra-st" role="status" style="font-size:.84rem;min-height:1.3em;margin-bottom:8px;"></div><div id="ra-corpo"></div></div>';
  document.body.appendChild(f);
  var $ = function(i){ return f.querySelector('#' + i); }, st = function(t){ $('ra-st').textContent = t; };
  $('ra-x').onclick = function(){ f.remove(); }; f.onkeydown = function(e){ if (e.key === 'Escape' && !f.querySelector('#ra-aj')) f.remove(); };
  if (RA.csvNome) st('Planilha do WhatsApp já lida nesta sessão: ' + RA.csvNome + '. Escolha outra só se quiser trocar.');
  $('ra-csv').onchange = function(){
    var a = this.files[0]; if (!a) return; st('Lendo a planilha do WhatsApp…');
    a.text().then(function(t){ RA.csv = raLerCsv(t); RA.csvNome = a.name; st('Planilha lida: ' + RA.csv.length.toLocaleString('pt-BR') + ' atendimentos. Agora clique em Carregar dados.'); })
      .catch(function(e){ RA.csv = null; st('Não consegui ler a planilha: ' + e.message); });
  };
  $('ra-ir').onclick = function(){
    var de = $('ra-de').value, ate = $('ra-ate').value;
    if (!de || !ate || ate < de) return st('Confira o período.');
    $('ra-ir').disabled = true; RA.rel = {};
    raCarregar(de, ate, st).then(function(){ raTabela(f); var a = RA.d.asaas.erro ? ' O Asaas não respondeu (' + RA.d.asaas.erro + '), então os valores ficam de fora.' : '';
      st('Dados carregados.' + (RA.d.emails ? '' : ' Não consegui ler os e-mails.') + a + (RA.csv ? '' : ' Sem a planilha do Digisac, o WhatsApp fica de fora.')); })
      .catch(function(e){ st('Não foi possível carregar: ' + e.message); }).then(function(){ $('ra-ir').disabled = false; });
  };
  f.addEventListener('click', raCliques);
}
function raCelPago(R){
  var obs = function(t, cor){ return '<br><span style="font-size:.7rem;' + (cor ? 'color:var(--red-bright,#c33);' : 'opacity:.7;') + '">' + t + '</span>'; };
  if (R.pgMotivo === 'asaas') return '<span title="O Asaas não respondeu">—</span>';
  if (R.pgMotivo === 'sem-doc') return '—' + obs('sem CNPJ na ficha', 1);
  var v = raReais((R.pg || []).reduce(function(s, r){ return s + (+r['Valor'] || 0); }, 0));
  if (R.pgMotivo === 'sem-cobranca') return v + obs('nenhuma cobrança no Asaas com este CNPJ', 1);
  if (R.pgMotivo === 'nada-pago') return v + obs('nenhum pagamento no período');
  return v;
}
function raTabela(f){
  var linhas = CONDOMINIOS.map(function(c, i){
    var R = raCalcular(c), cl = raClientes(c).length, sem = !cl && !raPalavra(c);
    return '<tr><td style="padding:8px 6px;"><b>' + raE(raNomeC(c)) + '</b>' + (sem ? '<br><span style="color:var(--red-bright,#c33);font-size:.75rem;">nenhum cliente da Agenda ligado</span>' : '') + '</td>' +
      '<td class="ra-n">' + R.casos.length + '</td><td class="ra-n">' + R.conc.length + '</td><td class="ra-n">' + R.pend.length + '</td><td class="ra-n">' + (RA.d.csv ? R.wa.length : '—') + '</td><td class="ra-n">' + (R.em ? R.em.length : '—') + '</td><td class="ra-n">' + R.reu.length + '</td>' +
      '<td class="ra-n">' + raCelPago(R) + '</td>' +
      '<td style="white-space:nowrap;padding:6px;"><button type="button" class="btn ghost" data-ra-ajustar="' + i + '">Ajustar</button> <button type="button" class="btn ghost" data-ra-ver="' + i + '">Ver</button> ' +
      '<label style="font-size:.8rem;margin-left:4px;"><input type="checkbox" data-ra-marca="' + i + '"' + (R.conc.length + R.pend.length ? ' checked' : '') + '> publicar</label></td></tr>';
  }).join('');
  f.querySelector('#ra-corpo').innerHTML = '<style>#ra-jan table{width:100%;border-collapse:collapse;font-size:.84rem}#ra-jan th{text-align:left;font-size:.72rem;text-transform:uppercase;letter-spacing:.04em;opacity:.75;padding:6px;border-bottom:1px solid var(--card-line)}#ra-jan td{border-bottom:1px solid var(--card-line)}#ra-jan .ra-n{text-align:center;padding:6px}</style>' +
    '<div style="overflow-x:auto;"><table><thead><tr><th>Condomínio</th><th>Casos</th><th>Concluídas</th><th>Pendentes</th><th>WhatsApp</th><th>E-mails</th><th>Reuniões</th><th>Pago</th><th></th></tr></thead><tbody>' + linhas + '</tbody></table></div>' +
    '<p style="font-size:.78rem;opacity:.8;margin:10px 0;">Os números contam o período escolhido; pendentes são as de hoje. Use <b>Ajustar</b> para ligar clientes, contatos e e-mails, lançar reuniões e escrever destaques. Isso fica salvo para os próximos meses.</p>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;"><button type="button" class="btn" id="ra-pub">Publicar os marcados no portal</button></div><div id="ra-pst" role="status" style="font-size:.84rem;margin-top:8px;"></div>';
}
function raSalvarCfg(){
  var ref = db.collection('dadosPrivados').doc('relatoriosAuto');
  return db.runTransaction(function(tx){
    return tx.get(ref).then(function(s){
      var d = s.exists ? JSON.parse(s.data().json || '{}') : {}; d.condominios = d.condominios || {};
      Object.keys(RA.cfg).forEach(function(k){ d.condominios[k] = RA.cfg[k]; });
      tx.set(ref, { json: JSON.stringify(d), atualizadoPor: currentUser.uid, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() });
    });
  });
}
function raAjustar(i){
  var c = CONDOMINIOS[i], g = JSON.parse(JSON.stringify(raCfgDe(c))), f = document.getElementById('ra-jan');
  var cl = raClientes(c).slice(), ch = raChave(c.nome), wl = raWhats(c).slice();
  var cand = RA.d.clientes.filter(function(k){ return cl.indexOf(k.id) >= 0 || ch.split(' ').some(function(w){ return w.length >= 4 && raTem(k.nome, w); }); });
  var contatos = {}; (RA.d.csv || []).forEach(function(r){ if (!r.num) return; var o = contatos[r.num] = contatos[r.num] || { num: r.num, nome: r.nome, n: 0 }; o.n++; });
  var wcand = Object.keys(contatos).map(function(k){ return contatos[k]; }).filter(function(o){ return wl.indexOf(o.num) >= 0 || ch.split(' ').some(function(w){ return w.length >= 3 && raTem(o.nome, w); }); });
  var cb = function(nm, v, on, txt){ return '<label style="display:block;font-size:.82rem;margin:3px 0;"><input type="checkbox" name="' + nm + '" value="' + raE(v) + '"' + (on ? ' checked' : '') + '> ' + txt + '</label>'; };
  var lb = function(t, x){ return '<div style="margin-bottom:14px;"><div style="font-size:.8rem;font-weight:700;margin-bottom:5px;">' + t + '</div>' + x + '</div>'; };
  var caixa = 'max-height:180px;overflow:auto;border:1px solid var(--card-line);border-radius:8px;padding:6px 10px;';
  var reu = (g.reunioes || []).slice();
  var linhaReu = function(r, j){ return '<div class="ra-reu" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">' +
    '<input type="date" data-k="d" value="' + raE(r.d || '') + '" style="' + raCampo() + '"><input type="time" data-k="i" value="' + raE(r.i || '') + '" title="início" style="' + raCampo() + '"><input type="time" data-k="f" value="' + raE(r.f || '') + '" title="fim" style="' + raCampo() + '">' +
    '<select data-k="t" style="' + raCampo() + '">' + ['Reunião', 'Assembleia', 'Audiência', 'Visita'].map(function(o){ return '<option' + (r.t === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>' +
    '<input data-k="a" placeholder="Assunto" value="' + raE(r.a || '') + '" maxlength="120" style="' + raCampo() + 'flex:1;min-width:140px;">' +
    '<select data-k="fmt" style="' + raCampo() + '">' + ['Presencial', 'Online', 'Híbrida', 'No escritório'].map(function(o){ return '<option' + (r.fmt === o ? ' selected' : '') + '>' + o + '</option>'; }).join('') + '</select>' +
    '<select data-k="s" style="' + raCampo() + '">' + [['realizada', 'realizada'], ['nao', 'não ocorreu'], ['incerta', 'não confirmada'], ['agendada', 'agendada']].map(function(o){ return '<option value="' + o[0] + '"' + (r.s === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
    '<input data-k="h" type="number" step="0.25" min="0" placeholder="horas" title="Duração em horas, quando o horário real não é conhecido" value="' + raE(r.h || '') + '" style="' + raCampo() + 'width:80px;">' +
    '<button type="button" class="btn ghost" data-ra-tirar-reu>✕</button></div>'; };
  var a = document.createElement('div'); a.id = 'ra-aj';
  a.style.cssText = 'position:fixed;inset:0;z-index:61;background:rgba(0,0,0,.5);display:flex;align-items:flex-start;justify-content:center;padding:20px 12px;overflow:auto;';
  a.innerHTML = '<div style="background:var(--card);color:var(--text);border:1px solid var(--card-line);border-radius:12px;padding:20px;width:100%;max-width:820px;box-sizing:border-box;">' +
    '<h2 style="margin:0 0 12px;font-size:1.05rem;">Ajustar · ' + raE(raNomeC(c)) + '</h2>' +
    lb('Clientes da Agenda que são deste condomínio', '<div style="' + caixa + '">' + (cand.length ? cand.map(function(k){ return cb('cli', k.id, cl.indexOf(k.id) >= 0, raE(k.nome) + (k.doc ? ' <span style="opacity:.6">' + raE(k.doc) + '</span>' : '')); }).join('') : '<span style="font-size:.82rem;opacity:.7">Nenhum cliente com nome parecido.</span>') + '</div>' +
      '<input id="ra-busca-cli" placeholder="Procurar outro cliente pelo nome" style="' + raCampo() + 'width:100%;margin-top:6px;"><div id="ra-res-cli"></div>') +
    lb('Palavra que identifica o condomínio no título dos processos (deixe vazio para não usar)', '<input id="ra-palavra" value="' + raE(g.palavra != null ? g.palavra : ch) + '" maxlength="60" style="' + raCampo() + 'width:100%;">') +
    (RA.d.csv ? lb('Contatos do WhatsApp (síndico, administradora, portaria…)', '<div style="' + caixa + '">' + (wcand.length ? wcand.map(function(o){ return cb('wa', o.num, wl.indexOf(o.num) >= 0, raE(o.nome || 'sem nome') + ' <span style="opacity:.6">final ' + raE(o.num.slice(-4)) + ' · ' + o.n + ' atend.</span>'); }).join('') : '<span style="font-size:.82rem;opacity:.7">Nenhum contato com nome parecido.</span>') + '</div>' +
      '<input id="ra-busca-wa" placeholder="Procurar outro contato pelo nome ou número" style="' + raCampo() + 'width:100%;margin-top:6px;"><div id="ra-res-wa"></div>') : '') +
    raAjAsaas(c, g, cb, caixa, lb) +
    lb('E-mails ou domínios do condomínio, um por linha (ex.: sindico@x.com ou @administradora.com.br). E-mails com o nome do condomínio no assunto já entram.', '<textarea id="ra-emails" rows="3" style="' + raCampo() + 'width:100%;">' + raE((g.emails || []).join('\n')) + '</textarea>') +
    lb('Reuniões e assembleias', '<div id="ra-reus">' + reu.map(linhaReu).join('') + '</div><button type="button" class="btn ghost" id="ra-mais-reu">＋ Reunião ou assembleia</button>') +
    lb('Destaques para o painel, um por linha (vão para o condomínio)', '<textarea id="ra-dest" rows="3" maxlength="1500" style="' + raCampo() + 'width:100%;">' + raE(g.destaques || '') + '</textarea>') +
    '<div id="ra-ast" role="status" style="font-size:.82rem;min-height:1.2em;margin-bottom:8px;"></div>' +
    '<div style="display:flex;gap:8px;justify-content:flex-end;"><button type="button" class="btn ghost" id="ra-aj-x">Cancelar</button><button type="button" class="btn" id="ra-aj-ok">Salvar</button></div></div>';
  document.body.appendChild(a);
  var $ = function(s){ return a.querySelector(s); };
  var fechar = function(){ a.remove(); };
  $('#ra-aj-x').onclick = fechar; a.onkeydown = function(e){ if (e.key === 'Escape') fechar(); };
  $('#ra-mais-reu').onclick = function(){ $('#ra-reus').insertAdjacentHTML('beforeend', linhaReu({ t: 'Reunião', fmt: 'Presencial', s: 'realizada' })); };
  a.addEventListener('click', function(e){ var t = e.target.closest('[data-ra-tirar-reu]'); if (t) t.parentNode.remove();
    var add = e.target.closest('[data-ra-add]'); if (!add) return;
    var nm = add.getAttribute('data-ra-add'), v = add.getAttribute('data-v'), box = $(nm === 'cli' ? '#ra-busca-cli' : '#ra-busca-wa').previousElementSibling;
    if (!a.querySelector('input[name="' + nm + '"][value="' + CSS.escape(v) + '"]')) box.insertAdjacentHTML('afterbegin', cb(nm, v, true, raE(add.getAttribute('data-t'))));
    else a.querySelector('input[name="' + nm + '"][value="' + CSS.escape(v) + '"]').checked = true;
    add.parentNode.innerHTML = '';
  });
  var busca = function(inp, res, lista, nm, txt){ inp.oninput = function(){ var q = raNorm(inp.value), qd = raDig(inp.value); if (q.length < 3){ res.innerHTML = ''; return; }
    res.innerHTML = lista.filter(function(o){ return raNorm(o.nome).indexOf(q) >= 0 || (nm === 'wa' && qd.length >= 4 && o.num.indexOf(qd) >= 0); }).slice(0, 12).map(function(o){
      return '<button type="button" class="btn ghost" style="display:block;width:100%;text-align:left;margin-top:4px;font-size:.8rem;" data-ra-add="' + nm + '" data-v="' + raE(nm === 'cli' ? o.id : o.num) + '" data-t="' + raE(txt(o)) + '">＋ ' + raE(txt(o)) + '</button>'; }).join(''); }; };
  busca($('#ra-busca-cli'), $('#ra-res-cli'), RA.d.clientes, 'cli', function(o){ return o.nome + (o.doc ? ' · ' + o.doc : ''); });
  if (RA.d.csv) busca($('#ra-busca-wa'), $('#ra-res-wa'), Object.keys(contatos).map(function(k){ return contatos[k]; }), 'wa', function(o){ return (o.nome || 'sem nome') + ' · final ' + o.num.slice(-4); });
  $('#ra-aj-ok').onclick = function(){
    var marc = function(nm){ return [].map.call(a.querySelectorAll('input[name="' + nm + '"]:checked'), function(x){ return x.value; }); };
    var n = { clientes: marc('cli'), palavra: $('#ra-palavra').value.trim(), emails: $('#ra-emails').value.split(/[\s,;]+/).map(function(s){ return s.trim().toLowerCase(); }).filter(function(s){ return /^[^\s@]*@[^\s@]+\.[^\s@]+$/.test(s); }).slice(0, 60),
      destaques: $('#ra-dest').value.trim().slice(0, 1500), casosFora: g.casosFora || [], reunioes: [] };
    var docsT = $('#ra-docs').value.split(/[\n,;]+/).map(raDig).filter(function(d){ return d; });
    if (docsT.some(function(d){ return !raDocValido(d); })) return ($('#ra-ast').textContent = 'Confira os CPF/CNPJ do Asaas: cada um precisa ter 11 ou 14 números.');
    n.docsAsaas = marc('doc').concat(docsT).map(raDig).filter(function(d, k, l){ return raDocValido(d) && d !== raCnpj(c) && l.indexOf(d) === k; }).slice(0, 20);
    n.whats = RA.d.csv ? marc('wa') : (g.whats || raWhats(c));
    var ruim = '';
    [].forEach.call(a.querySelectorAll('.ra-reu'), function(l){ var r = {}; [].forEach.call(l.querySelectorAll('[data-k]'), function(x){ if (x.value) r[x.getAttribute('data-k')] = x.value.trim().slice(0, 120); });
      if (!r.d) ruim = 'Toda reunião precisa de data.'; else n.reunioes.push(r); });
    if (ruim) return ($('#ra-ast').textContent = ruim);
    var antes = RA.cfg[c.nome]; RA.cfg[c.nome] = n; $('#ra-aj-ok').disabled = true; $('#ra-ast').textContent = 'Salvando…';
    raSalvarCfg().then(function(){ var novos = raCasosDe(c).filter(function(k){ return !RA.d.ats[k.id]; }).map(function(k){ return k.id; });
      return novos.length ? raAtividades(novos, function(t){ $('#ra-ast').textContent = t; }) : null; })
      .then(function(){ delete RA.rel[c.nome]; fechar(); raTabela(f); })
      .catch(function(e){ RA.cfg[c.nome] = antes; $('#ra-aj-ok').disabled = false; $('#ra-ast').textContent = 'Não foi possível salvar: ' + e.message; });
  };
}
// Ajustar › Asaas: CNPJ da ficha (fixo) + clientes do Asaas com nome parecido + campo livre
function raAjAsaas(c, g, cb, caixa, lb){
  var cn = raCnpj(c), salvos = (g.docsAsaas || []).map(raDig), ch = raChave(c.nome), cli = {};
  ((RA.d.asaas && RA.d.asaas.linhas) || []).forEach(function(r){ var d = raDig(r['CPF ou CNPJ']); if (!raDocValido(d) || d === cn) return; var o = cli[d] = cli[d] || { d: d, nome: r['Nome'] || '', n: 0 }; o.n++; });
  var cand = Object.keys(cli).map(function(k){ return cli[k]; }).filter(function(o){ return salvos.indexOf(o.d) >= 0 || ch.split(' ').some(function(w){ return w.length >= 4 && raTem(o.nome, w); }); });
  var livres = salvos.filter(function(d){ return !cand.some(function(o){ return o.d === d; }); });
  return lb('Pagamentos no Asaas: CPF/CNPJ procurados',
    '<div style="font-size:.82rem;margin-bottom:6px;">CNPJ da ficha: ' + (raDocValido(cn) ? '<b>' + raFmtDoc(cn) + '</b>' : '<span style="color:var(--red-bright,#c33)">não cadastrado (preencha na ficha do condomínio)</span>') + '</div>' +
    (cand.length ? '<div style="' + caixa + '">' + cand.map(function(o){ return cb('doc', o.d, salvos.indexOf(o.d) >= 0, raE(o.nome || 'sem nome') + ' <span style="opacity:.6">' + raFmtDoc(o.d) + ' · ' + o.n + ' cobr.</span>'); }).join('') + '</div>' : '') +
    '<div style="font-size:.78rem;opacity:.8;margin:6px 0 3px;">Outros CPF/CNPJ em que o escritório cobra este condomínio no Asaas (síndico, administradora…), um por linha:</div>' +
    '<textarea id="ra-docs" rows="2" style="' + raCampo() + 'width:100%;">' + raE(livres.map(raFmtDoc).join('\n')) + '</textarea>');
}
function raVer(i){
  var c = CONDOMINIOS[i], w = window.open('', '_blank');
  raGerar(c).then(function(R){
    var url = URL.createObjectURL(new Blob([R.html], { type: 'text/html' }));
    if (w) w.location.href = url; else window.open(url, '_blank');
    setTimeout(function(){ URL.revokeObjectURL(url); }, 120000);
  }).catch(function(e){ if (w) w.close(); alert('Não foi possível montar o relatório: ' + e.message); });
}
function raPublicar(f){
  var marcados = [].map.call(f.querySelectorAll('[data-ra-marca]:checked'), function(x){ return CONDOMINIOS[+x.getAttribute('data-ra-marca')]; });
  var st = function(t){ f.querySelector('#ra-pst').textContent = t; };
  if (!marcados.length) return st('Marque ao menos um condomínio.');
  var per = raPeriodoCurto(RA.d.de, RA.d.ate), txt = raPeriodoTexto(RA.d.de, RA.d.ate);
  if (!confirm('Publicar ' + marcados.length + (marcados.length === 1 ? ' relatório' : ' relatórios') + ' (' + txt + ') no portal? Se o condomínio já tiver um relatório gerado para o mesmo período, ele é trocado.')) return;
  var bt = f.querySelector('#ra-pub'); bt.disabled = true;
  var feitos = 0, erros = [], p = Promise.resolve();
  marcados.forEach(function(c){ p = p.then(function(){
    st('Publicando ' + (feitos + 1) + ' de ' + marcados.length + ': ' + raNomeC(c) + '…');
    return raGerar(c).then(function(R){
      var id = 'relatorio-' + raSlug(c.nome) + '-' + Date.now() + '.html', blob = new Blob([R.html], { type: 'text/html' }), velho = null;
      var arq = new File([blob], raNomeC(c) + ' - Relatorio - ' + RA.d.ate + '.html', { type: 'text/html' });
      return rcEnviar(id, arq, function(){}).then(function(){
        return rcMudarLista(c.nome, function(l){
          var item = { periodo: per, titulo: 'Relatório de serviços advocatícios', desc: 'Gerado pelo portal: ' + txt + '. ' + R.conc.length + ' atividades concluídas e ' + R.pend.length + ' pendentes.', pdf: id, html: true, auto: true, de: RA.d.de, ate: RA.d.ate };
          var j = l.findIndex(function(x){ return x.auto && x.de === RA.d.de && x.ate === RA.d.ate; });
          if (j >= 0){ velho = l[j].pdf; l[j] = item; } else l.unshift(item);
          return l;
        }).catch(function(e){ return rcApagar(id).catch(function(){}).then(function(){ throw e; }); });
      }).then(function(){ feitos++; return velho ? rcApagar(velho).catch(function(){}) : null; });
    }).catch(function(e){ erros.push(raNomeC(c) + ': ' + e.message); });
  }); });
  p.then(function(){ bt.disabled = false; st(feitos + (feitos === 1 ? ' relatório publicado.' : ' relatórios publicados.') + (erros.length ? ' Falharam: ' + erros.join('; ') : ' Eles já aparecem em Relatórios Condominiais.')); });
}
function raCliques(e){
  var f = document.getElementById('ra-jan'), b = e.target.closest && e.target.closest('[data-ra-ajustar],[data-ra-ver],#ra-pub'); if (!b || !f) return;
  if (b.id === 'ra-pub') return raPublicar(f);
  if (b.hasAttribute('data-ra-ajustar')) return raAjustar(+b.getAttribute('data-ra-ajustar'));
  if (b.hasAttribute('data-ra-ver')) return raVer(+b.getAttribute('data-ra-ver'));
}
document.addEventListener('click', function(e){ var b = e.target.closest && e.target.closest('[data-ra-abrir]'); if (b) raAbrir(); });
