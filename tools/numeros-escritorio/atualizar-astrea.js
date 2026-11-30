/* ================================================================================================
   NÚMEROS DO ESCRITÓRIO — atualizar com as planilhas do Astrea (30/11/2026)
   Só o administrador. Lê NESTE navegador a planilha de Processos (obrigatória) e a da Agenda (opcional:
   tarefas e pendências), faz as contas, mostra o resumo para conferir e só então grava em dadosPrivados
   (mesmos documentos e mesma divisão do Painel de segurança: geral + Clientes + Juízo + Efetividade).
   As planilhas não são enviadas nem guardadas: só os totais calculados.
   ================================================================================================ */
(function () {
  'use strict';
  var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

  // ---------- leitura ----------
  function carregarXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (ok, erro) {
      var s = document.createElement('script'); s.src = XLSX_URL;
      s.onload = function () { ok(window.XLSX); }; s.onerror = function () { erro(new Error('não consegui carregar o leitor de planilhas (internet?)')); };
      document.head.appendChild(s);
    });
  }
  function lerPlanilha(arquivo) {
    return carregarXlsx().then(function (X) {
      return arquivo.arrayBuffer().then(function (buf) {
        var wb = X.read(buf, { type: 'array' });
        return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: null, raw: true });
      });
    });
  }
  function txt(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function data(v) {   // "28/11/2026" ou data do Excel
    if (v instanceof Date) return v;
    if (typeof v === 'number') return new Date(Math.round((v - 25569) * 864e5));
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(txt(v)); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
  }

  // ---------- regras (as mesmas categorias do painel de agosto/2026) ----------
  var AREAS = [   // etiqueta -> área (a primeira que bater vale)
    [/NOTIFICA[ÇC][ÃA]O CONDOMINIAL/i, 'Condominial'], [/Dir\.? Condominial/i, 'Condominial'],
    [/Dir\.? Civil/i, 'Civel'], [/Dir\.? das Fam[ií]lias|Fam[ií]lia/i, 'Familia'], [/Dir\.? do Trabalho|Trabalhista/i, 'Trabalhista'],
    [/Dir\.? Contratual/i, 'Contratual'], [/Dir\.? Tribut[áa]rio/i, 'Tributario'], [/Dir\.? Criminal|Penal/i, 'Criminal'],
    [/Dir\.? Empresarial/i, 'Empresarial'], [/Dir\.? Administrativo/i, 'Administrativo'], [/Dir\.? Previdenci[áa]rio/i, 'Previdenciario'],
    [/Dir\.? do Consumidor/i, 'Consumidor'], [/Dir\.? Ambiental/i, 'Ambiental'], [/Dir\.? Eleitoral/i, 'Eleitoral']
  ];
  function etiquetas(r) { return txt(r['Etiquetas']).split(/\s*[,;]\s*/).filter(Boolean); }
  function areaEtiqueta(r) {
    var es = etiquetas(r);
    for (var i = 0; i < AREAS.length; i++) for (var j = 0; j < es.length; j++) if (AREAS[i][0].test(es[j])) return AREAS[i][1];
    return '';
  }
  // sem etiqueta de área: deduz pela vara e pela ação (como no painel de agosto); o que não der fica "Não classificado"
  var DEDUZ = [
    [/trabalh|reclama[çc][ãa]o trab|rt|vara do trabalho/i, 'Trabalhista'],
    [/fam[ií]lia|alimentos|div[óo]rcio|guarda|invent[áa]rio|uni[ãa]o est[áa]vel|sucess/i, 'Familia'],
    [/criminal|penal|crime|habeas|inqu[ée]rito/i, 'Criminal'],
    [/previd|inss|aposentadoria|benef[ií]cio/i, 'Previdenciario'],
    [/execu[çc][ãa]o fiscal|tribut|fazenda p[úu]blica/i, 'Tributario'],
    [/c[ií]vel|cobran[çc]a|indeniza|despejo|usucapi|monit[óo]ri|execu[çc][ãa]o de t[ií]tulo|obriga[çc][ãa]o de fazer|consumidor|danos/i, 'Civel']
  ];
  function areaDe(r) {
    var a = areaEtiqueta(r); if (a) return a;
    var base = txt(r['Vara']) + ' | ' + txt(r['Ação']) + ' | ' + txt(r['Foro']);
    for (var i = 0; i < DEDUZ.length; i++) if (DEDUZ[i][0].test(base)) return DEDUZ[i][1];
    return 'NaoClassificado';
  }
  function ehNotificacao(r) { return etiquetas(r).some(function (e) { return /NOTIFICA[ÇC][ÃA]O CONDOMINIAL/i.test(e); }); }
  var AUTOR = /^(autor|requerente|reqte|exequente|exeq|embargante|embte|agravante|agvte|recorrente|recte|apelante|apte|impetrante|reclamante|contratante|cttant|demandante|querelante|notificante|interessad)/i;
  var REU = /^(r[ée]u|r[ée]\b|requerid|reqdo|executad|execdo|embargad|embdo|agravad|agvdo|recorrid|recdo|apelad|apdo|impetrad|reclamad|demandad|querelad|notificad|investigad|acusad)/i;
  function poloDe(r) { var p = txt(r['Papel do cliente']); return AUTOR.test(p) ? 'Autor' : REU.test(p) ? 'Reu' : 'Indeterminado'; }
  // resultado estimado pelo ÚLTIMO andamento (a planilha do Astrea não traz decisão/resultado preenchidos)
  function resultadoDe(r, polo) {
    var h = txt(r['Descrição do último histórico']).toLowerCase();
    if (!h) return 'SemDecisao';
    if (/homolog\w* (o |do |de )?acordo|acordo homologado|transa[çc][ãa]o homologada/.test(h)) return 'Acordo';
    if (/sem resolu[çc][ãa]o (do|de) m[ée]rito|art\.? ?485/.test(h)) return 'Extinto';
    if (/parcialmente procedente|procedente em parte|parcial proced[êe]ncia|parcialmente provido/.test(h)) return 'Parcial';
    var proc = /julg\w* procedente|pedido procedente|\bprocedente o pedido|\bprovido o recurso|dou provimento|deu provimento/.test(h);
    var improc = /improcedente|nego provimento|negou provimento|n[ãa]o provido|desprovido/.test(h);
    if (proc === improc) return 'SemDecisao';
    if (polo === 'Indeterminado') return 'SinalAmbiguo';
    var favoravelAoAutor = proc;
    return (polo === 'Autor') === favoravelAoAutor ? 'Favoravel' : 'Desfavoravel';
  }
  function juizoDe(r) {
    var n = txt(r['Número do Juízo']), v = txt(r['Vara']), f = txt(r['Foro']);
    return [(n && v ? n + 'ª ' + v : v), f].filter(Boolean).join(' ').replace(/\s+/g, ' ');
  }
  function ehCondoCliente(nome, linhas) { return /condom[ií]nio|residencial|edif[ií]cio/i.test(nome) || linhas.some(ehNotificacao); }

  // ---------- contas ----------
  function calcular(procs, agenda, hoje) {
    hoje = hoje || new Date(); hoje.setHours(0, 0, 0, 0);
    if (!procs.length || !('Tipo' in procs[0]) || !('Cliente' in procs[0]) || !('Título' in procs[0]))
      throw new Error('a primeira planilha não parece a de Processos do Astrea (faltam as colunas Tipo, Título e Cliente)');
    if (agenda && agenda.length && !('Título do processo/caso/atendimento' in agenda[0]))
      throw new Error('a segunda planilha não parece a da Agenda do Astrea (falta a coluna "Título do processo/caso/atendimento")');
    var S = { atualizadoEm: hoje.toISOString().slice(0, 10), fonte: 'Astrea (planilhas de Processos' + (agenda ? ' e Agenda' : '') + ')' };
    var ehProc = function (r) { return txt(r['Tipo']).toLowerCase() === 'processo'; };
    S.totalGeral = procs.length;
    S.totalProcessos = procs.filter(ehProc).length;
    S.totalCasos = S.totalGeral - S.totalProcessos;
    S.porArea = {};
    procs.forEach(function (r) {
      var a = areaDe(r), o = S.porArea[a] || (S.porArea[a] = { total: 0, processos: 0, casos: 0 });
      o.total++; if (ehProc(r)) o.processos++; else o.casos++;
    });
    var cond = procs.filter(function (r) { return areaDe(r) === 'Condominial'; });
    S.condominial = { total: cond.length, notificacao: cond.filter(ehNotificacao).length,
      processos: cond.filter(function (r) { return !ehNotificacao(r) && ehProc(r); }).length,
      casosNormais: cond.filter(function (r) { return !ehNotificacao(r) && !ehProc(r); }).length };
    S.instancia = { '1grau': 0, '2grau': 0, outra: 0, nd: 0 };
    procs.filter(ehProc).forEach(function (r) {
      var i = txt(r['Instância Atual']) || txt(r['Instância Original']);
      S.instancia[i === '1' ? '1grau' : i === '2' ? '2grau' : i ? 'outra' : 'nd']++;
    });

    // agenda: atividades por título (processo/caso)
    var porTitulo = {}, tarefas = { realizadas: 0, pendentes: 0, atrasadas: 0 };
    (agenda || []).forEach(function (a) {
      var st = txt(a['Status']).toLowerCase(); if (st.indexOf('cancel') === 0) return;
      if (a['Tipo'] !== undefined && txt(a['Tipo']).toLowerCase() !== 'tarefa') return;   // só tarefas (sem eventos, prazos e audiências), como em agosto
      var t = txt(a['Título do processo/caso/atendimento']), o = t ? (porTitulo[t] || (porTitulo[t] = { tarefas: 0, pendentes: 0 })) : null;
      if (o) o.tarefas++;
      if (st.indexOf('conclu') === 0) tarefas.realizadas++;
      else { var d = data(a['Data']); if (d && d < hoje) tarefas.atrasadas++; else tarefas.pendentes++; if (o) o.pendentes++; }
    });
    S.tarefas = tarefas;

    // clientes
    var cli = {};
    procs.forEach(function (r) { var c = txt(r['Cliente']); if (c) (cli[c] = cli[c] || []).push(r); });
    var lista = Object.keys(cli).map(function (c) {
      var ls = cli[c], o = { cliente: c, processos: ls.filter(ehProc).length, casos: 0, total: ls.length, tarefas: 0, andamentos: 0, pendentes: 0, condo: ehCondoCliente(c, ls) };
      o.casos = o.total - o.processos;
      ls.forEach(function (r) { var t = porTitulo[txt(r['Título'])]; if (t) { o.tarefas += t.tarefas; o.pendentes += t.pendentes; } });
      o.andamentos = o.pendentes;   // coluna "Pendentes" no painel (a planilha não traz o total de andamentos)
      return o;
    }).sort(function (a, b) { return b.total - a.total || a.cliente.localeCompare(b.cliente); });
    S.totalClientesDistintos = lista.length;
    S.totalClientesCondo = lista.filter(function (c) { return c.condo; }).length;
    S.totalClientesDemais = S.totalClientesDistintos - S.totalClientesCondo;
    S.topClientesDemais = lista.filter(function (c) { return !c.condo; }).slice(0, 25);
    S.topClientesCondo = lista.filter(function (c) { return c.condo; }).slice(0, 30);

    // juízos e ações (só processos)
    function ranking(campo, n) {
      var cont = {}; procs.filter(ehProc).forEach(function (r) { var k = campo(r); if (k) cont[k] = (cont[k] || 0) + 1; });
      var ks = Object.keys(cont); return { total: ks.length, top: ks.map(function (k) { return { nome: k, total: cont[k] }; }).sort(function (a, b) { return b.total - a.total; }).slice(0, n) };
    }
    var jz = ranking(juizoDe, 20), ac = ranking(function (r) { return txt(r['Ação']); }, 20);
    S.topJuizos = jz.top; S.totalJuizosDistintos = jz.total; S.topAcoes = ac.top; S.totalAcoesDistintas = ac.total;

    // tempo desde o último andamento (a planilha só traz o último): processos e casos
    var dias = [], semData = 0, parados = [];
    procs.forEach(function (r) {
      var d = data(r['Data do último histórico']);
      if (!d || d.getFullYear() < 2000 || d > hoje) { semData++; return; }   // data digitada errada conta como sem data
      var n = Math.max(0, Math.round((hoje - d) / 864e5)); dias.push(n);
      if (ehProc(r)) parados.push({ titulo: txt(r['Título']), numero: txt(r['Número']) || null, cliente: txt(r['Cliente']), andamentos: n });
    });
    dias.sort(function (a, b) { return a - b; });
    var b = { '0-30': 0, '31-90': 0, '91-180': 0, '181-365': 0, '366+': 0, 'sem': semData };
    dias.forEach(function (n) { b[n <= 30 ? '0-30' : n <= 90 ? '31-90' : n <= 180 ? '91-180' : n <= 365 ? '181-365' : '366+']++; });
    S.andamentos = { tipo: 'parados', total: dias.length, media: dias.length ? Math.round(dias.reduce(function (s, n) { return s + n; }, 0) / dias.length * 10) / 10 : 0,
      mediana: dias.length ? dias[Math.floor(dias.length / 2)] : 0, maximo: dias.length ? dias[dias.length - 1] : 0, buckets: b,
      top10: parados.sort(function (x, y) { return y.andamentos - x.andamentos; }).slice(0, 10) };

    // efetividade (estimada pelo último andamento dos processos)
    S.efetividade = { Autor: { total: 0, resultados: {} }, Reu: { total: 0, resultados: {} }, Indeterminado: { total: 0, resultados: {} }, estimada: true };
    procs.filter(ehProc).forEach(function (r) {
      var p = poloDe(r), res = resultadoDe(r, p), o = S.efetividade[p];
      o.total++; o.resultados[res] = (o.resultados[res] || 0) + 1;
    });

    // qualidade do cadastro
    var falt = { advogado: 0, juizoProcesso: 0, acaoProcesso: 0, etiqueta: 0, papel: 0 }, piores = [];
    procs.forEach(function (r) {
      var n = 0, p = ehProc(r);
      if (!txt(r['Responsável'])) { falt.advogado++; n++; }
      if (p && !juizoDe(r)) { falt.juizoProcesso++; n++; }
      if (p && !txt(r['Ação'])) { falt.acaoProcesso++; n++; }
      if (!areaEtiqueta(r)) { falt.etiqueta++; n++; }
      if (p && !txt(r['Papel do cliente'])) { falt.papel++; n++; }
      if (n) piores.push({ titulo: txt(r['Título']), numero: txt(r['Número']) || null, tipo: txt(r['Tipo']), cliente: txt(r['Cliente']), camposFaltando: n });
    });
    S.qualidade = { faltando: falt, totalComProblemas: piores.filter(function (x) { return x.camposFaltando >= 3; }).length,   // "Fichas com 3+ campos faltando"
      piores: piores.sort(function (x, y) { return y.camposFaltando - x.camposFaltando; }).slice(0, 30) };
    return S;
  }

  // mesma divisão do Painel de segurança (tools/admin-seguranca): o geral para a equipe, o resto só para quem foi liberado
  var RESTRITOS = {
    numerosClientes: ['totalClientesDistintos', 'totalClientesDemais', 'totalClientesCondo', 'topClientesDemais', 'topClientesCondo'],
    numerosJuizo: ['topJuizos', 'totalJuizosDistintos', 'topAcoes', 'totalAcoesDistintas', 'andamentos'],
    numerosEfetividade: ['efetividade']
  };
  function gravar(db, uid, S) {
    var geral = JSON.parse(JSON.stringify(S)), envios = [];
    var doc = function (chave, json) { return db.collection('dadosPrivados').doc(chave).set({ json: json, atualizadoPor: uid, atualizadoEm: firebase.firestore.FieldValue.serverTimestamp() }); };
    Object.keys(RESTRITOS).forEach(function (chave) {
      var parte = {}; RESTRITOS[chave].forEach(function (k) { if (k in geral) { parte[k] = geral[k]; delete geral[k]; } });
      envios.push(doc(chave, JSON.stringify(parte)));
    });
    return Promise.all(envios).then(function () { return doc('numerosStats', JSON.stringify(geral)); });
  }

  // ---------- janela (só administrador) ----------
  function fmt(n) { return Number(n || 0).toLocaleString('pt-BR'); }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  var BT1 = 'font:inherit;font-weight:600;padding:8px 16px;border-radius:999px;border:1px solid var(--red-bright,#c9463c);background:var(--red-bright,#c9463c);color:#fff;cursor:pointer';
  var BT2 = 'font:inherit;font-weight:600;padding:8px 16px;border-radius:999px;border:1px solid var(--line-strong,#555);background:transparent;color:var(--paper,#eee);cursor:pointer';
  function ligarBotao(db, user, atual) {
    var bt = document.getElementById('numAtualizarBtn'); if (!bt) return;
    bt.style.display = '';
    bt.onclick = function () {
      var fundo = document.createElement('div'); fundo.id = 'na-fundo';
      fundo.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;';
      fundo.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Atualizar com as planilhas do Astrea" style="background:var(--panel,#1c1416);color:var(--paper,#eee);border:1px solid var(--line-strong,#444);border-radius:14px;max-width:620px;width:100%;max-height:90vh;overflow:auto;padding:22px;font-size:.9rem;line-height:1.5">'
        + '<h2 style="margin:0 0 6px;font-size:1.15rem">Atualizar com as planilhas do Astrea</h2>'
        + '<p style="margin:0 0 14px;color:var(--muted,#aaa)">As planilhas são lidas só neste navegador; o portal guarda apenas os totais calculados. Nada é gravado antes de você conferir.</p>'
        + '<label style="display:block;margin:0 0 10px"><b>1. Planilha de Processos</b> (Astrea › Processos › Exportar)<br><input type="file" id="na-proc" accept=".xlsx,.xls,.csv"></label>'
        + '<label style="display:block;margin:0 0 14px"><b>2. Planilha da Agenda</b> (a mesma da Agenda; opcional: tarefas e pendências)<br><input type="file" id="na-ag" accept=".xlsx,.xls,.csv"></label>'
        + '<div id="na-res" style="margin:0 0 14px"></div>'
        + '<div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap"><button type="button" id="na-fechar" style="' + BT2 + '">Cancelar</button>'
        + '<button type="button" id="na-calc" style="' + BT2 + '">Calcular</button><button type="button" id="na-gravar" style="' + BT1 + ';display:none">Gravar no portal</button></div></div>';
      document.body.appendChild(fundo);
      var res = fundo.querySelector('#na-res'), S = null;
      var fechar = function () { fundo.remove(); document.removeEventListener('keydown', esc_); };
      var esc_ = function (e) { if (e.key === 'Escape') fechar(); };
      document.addEventListener('keydown', esc_);
      fundo.addEventListener('click', function (e) { if (e.target === fundo) fechar(); });
      fundo.querySelector('#na-fechar').onclick = fechar;
      fundo.querySelector('#na-calc').onclick = function () {
        var fp = fundo.querySelector('#na-proc').files[0], fa = fundo.querySelector('#na-ag').files[0];
        if (!fp) { res.textContent = 'Escolha a planilha de Processos.'; return; }
        res.textContent = 'Lendo as planilhas…';
        Promise.all([lerPlanilha(fp), fa ? lerPlanilha(fa) : Promise.resolve(null)]).then(function (r) {
          S = calcular(r[0], r[1]);
          var antes = atual || {}, linha = function (rot, novo, velho) {
            return '<tr><td>' + rot + '</td><td style="text-align:right"><b>' + fmt(novo) + '</b></td><td style="text-align:right;color:var(--muted,#aaa)">' + (velho === undefined ? '—' : fmt(velho)) + '</td></tr>'; };
          res.innerHTML = '<table style="width:100%;border-collapse:collapse"><thead><tr><th style="text-align:left">Conferir</th><th style="text-align:right">Novo</th><th style="text-align:right">Hoje no portal</th></tr></thead><tbody>'
            + linha('Processos e casos', S.totalGeral, antes.totalGeral) + linha('Processos', S.totalProcessos, antes.totalProcessos) + linha('Casos', S.totalCasos, antes.totalCasos)
            + linha('Condominial', S.condominial.total, antes.condominial && antes.condominial.total) + linha('Clientes', S.totalClientesDistintos, antes.totalClientesDistintos)
            + (r[1] ? linha('Tarefas realizadas', S.tarefas.realizadas, antes.tarefas && antes.tarefas.realizadas) + linha('Tarefas atrasadas', S.tarefas.atrasadas, antes.tarefas && antes.tarefas.atrasadas) : '')
            + '</tbody></table>'
            + (r[1] ? '' : '<p style="color:var(--muted,#aaa)">Sem a planilha da Agenda, tarefas e pendências ficam zeradas.</p>')
            + '<p style="color:var(--muted,#aaa);margin:8px 0 0">Andamentos: a planilha traz só o último andamento de cada processo, então o painel passa a mostrar há quanto tempo cada um está parado. Efetividade: estimada pelo texto do último andamento.</p>';
          fundo.querySelector('#na-gravar').style.display = '';
        }).catch(function (e) { S = null; res.textContent = 'Não consegui calcular: ' + (e && e.message || e); fundo.querySelector('#na-gravar').style.display = 'none'; });
      };
      fundo.querySelector('#na-gravar').onclick = function (ev) {
        if (!S) return; ev.target.disabled = true; res.insertAdjacentHTML('beforeend', '<p>Gravando…</p>');
        gravar(db, user.uid, S).then(function () { res.insertAdjacentHTML('beforeend', '<p><b>Pronto.</b> Recarregando a página…</p>'); setTimeout(function () { location.reload(); }, 900); })
          .catch(function (e) { ev.target.disabled = false; res.insertAdjacentHTML('beforeend', '<p>Não foi possível gravar: ' + esc(e && e.message || e) + '</p>'); });
      };
    };
  }

  window.NumerosAstrea = { ligarBotao: ligarBotao, lerPlanilha: lerPlanilha, calcular: calcular, gravar: gravar, _regras: { areaDe: areaDe, areaEtiqueta: areaEtiqueta, poloDe: poloDe, resultadoDe: resultadoDe, juizoDe: juizoDe } };
})();
