/* Site do escritório (29/12/2026): textos, contatos e fotos que a Administração do portal pode trocar.
   Este arquivo é usado nos dois lados: a tela do portal (site-escritorio.js) monta o formulário com CAMPOS e FOTOS, e o site
   chama FBSite.carregar() antes das animações. Só o que foi mudado fica em siteConteudo/atual (leitura pública); o resto é o
   texto que já está na página, então sem internet ou com erro o site abre com o conteúdo original. */
(function () {
  'use strict';
  var BASE = 'https://firestore.googleapis.com/v1/projects/sistema-fb-4cce5/databases/(default)/documents/siteConteudo/';
  // tipos: t texto, l lista (uma linha por item), n número, tel telefone, mail e-mail, url endereço https
  var C = [], F = [];
  function c(grupo, k, rot, tipo, sel, padrao, x) { C.push(Object.assign({ g: grupo, k: k, rot: rot, tipo: tipo, sel: sel, padrao: padrao }, x || {})); }
  function p2(n) { return String(n).padStart(2, '0'); }
  c('Abertura', 'topo_linha', 'Linha pequena', 't', '.hero__eyebrow', 'Fonseca & Braga Advogados · Uberlândia/MG');
  c('Abertura', 'topo_titulo', 'Título', 't', '.hero h1', 'Inteligência jurídica para *transformar*', { dica: 'A palavra entre *asteriscos* sai em destaque.' });
  c('Abertura', 'topo_itens', 'Etiquetas', 'l', '.hero .tags', 'Assessoria Empresarial\nAssessoria Condominial\nUberlândia/MG', { item: 'span' });
  c('Nosso escritório', 'esc_frase', 'Frase principal', 't', '.mani__txt', 'Um novo tipo de escritório de advocacia para um mundo em mudança.');
  c('Nosso escritório', 'esc_como', 'Como trabalhamos', 'l', '.mani__sub>div:nth-child(1) ul', 'Consistentes\nPacientes\nProfissionais', { item: 'li' });
  c('Nosso escritório', 'esc_porque', 'Por que o Fonseca e Braga?', 'l', '.mani__sub>div:nth-child(2) ul', 'Atenção que cada caso merece\nColaboração estreita com o cliente\nDecisões corretas para suas necessidades legais', { item: 'li' });
  [['20', 'Anos de experiência'], ['700', 'Clientes atendidos'], ['7000', 'Casos resolvidos'], ['19', 'Áreas do direito']].forEach(function (x, i) {
    var s = '.nums .num:nth-child(' + (i + 1) + ') ';
    c('Números', 'num' + (i + 1) + '_v', 'Número ' + (i + 1), 'n', s + '[data-n]', x[0], i === 1 || i === 2 ? { auto: i === 1 ? 'clientes' : 'casos' } : null); c('Números', 'num' + (i + 1) + '_t', 'Legenda ' + (i + 1), 't', s + '>span', x[1]);
  });
  c('Números', 'clientes_linha', 'Linha acima das logomarcas', 't', '.mq__head p:nth-child(1)', '+700 Clientes atendidos', { auto: 'linha' });
  [['Direito Empresarial', 'Societário\nProteção de marca\nBlindagem patrimonial'], ['Direito Penal', 'Crimes contra o patrimônio\nCrimes empresariais\nCrimes ambientais'], ['Direito das Famílias', 'Alimentos\nGuarda e visitas\nDivórcio\nInventário'],
    ['Advocacia de Apoio', 'Produção de teses\nRecursos\nGestão de processos'], ['Direito Civil', 'Indenizações\nDPVAT\nRevisão de contratos'], ['Direito Previdenciário', 'Benefícios\nAposentadorias\nPrevisão de aposentadoria'],
    ['Direito Contratual', 'Análise de contratos\nProdução de contratos'], ['LGPD (Proteção de dados)', 'Implementação\nTestes\nDefesas\nAdequações'], ['Direito Trabalhista', 'Insalubridade\nPericulosidade\nHoras extras\nCoação e ameaça'],
    ['Direito do Consumidor', 'Compra e venda\nVícios e defeitos\nAbusos'], ['Direito Tributário', 'Tributos em espécie\nBitributação\nFato gerador'], ['Direito Eleitoral', 'Consultoria de campanha\nEstruturação jurídica\nPrestação de contas']].forEach(function (x, i) {
    var s = '.hz__track .ac:nth-child(' + (i + 1) + ') '; c('Áreas de atuação', 'area' + p2(i + 1) + '_t', 'Área ' + (i + 1), 't', s + 'h3', x[0]); c('Áreas de atuação', 'area' + p2(i + 1) + '_i', 'Assuntos da área ' + (i + 1), 'l', s + '.tags', x[1], { item: 'span' });
  });
  c('Condomínios', 'condo_titulo', 'Título', 't', '.condo__head h2', 'Assessoria e Consultoria Condominial'); c('Condomínios', 'condo_frase', 'Frase', 't', '.condo__lead', 'Segurança e agilidade para o seu condomínio.');
  [['Convenção e regimento interno', 'Elaboração\nRevisão\nAtualização'], ['Assembleias', 'Edital no prazo\nPauta\nCondução'], ['Notificações a condôminos', 'Descumprimento\nEmbasamento da multa'], ['Recursos de multa', 'Análise do recurso\nSessão de julgamento'],
    ['Contratos', 'Prestadores de serviço\nFornecedores'], ['Portal F&B', 'Notificações\nRecursos\nDocumentos']].forEach(function (x, i) {
    var s = '.clist .ci:nth-child(' + (i + 1) + ') '; c('Condomínios', 'condo' + (i + 1) + '_t', 'Serviço ' + (i + 1), 't', s + 'h3', x[0]); c('Condomínios', 'condo' + (i + 1) + '_i', 'Assuntos do serviço ' + (i + 1), 'l', s + '.tags', x[1], { item: 'span' });
  });
  c('Empresas', 'emp_linha', 'Linha pequena', 't', '.fac .eyebrow', 'Advogados experientes na equipe'); c('Empresas', 'emp_titulo', 'Título', 't', '.fac h2', 'Assessoria e Consultoria Empresarial e Condominial');
  c('Empresas', 'emp_itens', 'Lista de serviços', 'l', '.fac__list', 'Defesas\nEleitoral\nContratos\nPlanejamentos\nLicitações\nSocietário\nBlindagem Patrimonial\nLGPD (Proteção de dados)', { item: 'span' });
  c('Valores, missão e visão', 'val_titulo', 'Título dos valores', 't', '.vals__head h2', 'Conduzir com boa fé');
  [['Excelência', 'Eficiência e qualidade acima das expectativas.'], ['Integridade e Ética', 'Nos negócios e com os colaboradores.'], ['Respeito', 'Nas relações pessoais e profissionais.'], ['Comprometimento', 'Com os objetivos da organização.'],
    ['Trabalho em Equipe', 'Competências reunidas, melhores resultados.'], ['Valorização do Profissional', 'Talentos identificados e investimento no crescimento.']].forEach(function (x, i) {
    var s = '.stack .vc:nth-child(' + (i + 1) + ') '; c('Valores, missão e visão', 'val' + (i + 1) + '_t', 'Valor ' + (i + 1), 't', s + 'h3', x[0]); c('Valores, missão e visão', 'val' + (i + 1) + '_f', 'Frase do valor ' + (i + 1), 't', s + 'p', x[1]);
    F.push({ k: 'valor' + (i + 1), rot: 'Valor ' + (i + 1) + ': ' + x[0], sel: s + '.vc__img img' });
  });
  c('Valores, missão e visão', 'missao', 'Missão', 'l', '.mv__grid>div:nth-child(1) ul', 'Serviços jurídicos com excelência\nEficaz, inovadora e ágil\nEquipe técnica qualificada e dedicada\nResultados expressivos', { item: 'li' });
  c('Valores, missão e visão', 'visao', 'Visão', 'l', '.mv__grid>div:nth-child(2) ul', 'Centro de excelência e referência\nServiços jurídicos completos\nEstrutura tecnológica qualificada\nEquipe altamente qualificada', { item: 'li' });
  [['Advocacia empresarial: a certeza diante das incertezas de 2023', 'https://www.fonsecaebraga.com.br/post/blogujte-ze-sv%C3%A9ho-zve%C5%99ejn%C4%9Bn%C3%A9ho-webu-a-z-mobilu'], ['Minha empresa, minhas regras', 'https://www.fonsecaebraga.com.br/post/navrhn%C4%9Bte-si-%C3%BAchvatn%C3%BD-blog']].forEach(function (x, i) {
    var s = '.blog__grid .post:nth-child(' + (i + 1) + ')', n = 'Post ' + (i + 1); c('Blog', 'post' + (i + 1) + '_t', n + ': título', 't', s + ' h3', x[0]); c('Blog', 'post' + (i + 1) + '_d', n + ': data e leitura', 't', s + ' small', '28 de fev. de 2023 · 2 min de leitura'); c('Blog', 'post' + (i + 1) + '_u', n + ': endereço', 'url', s, x[1]);
    F.push({ k: 'post' + (i + 1), rot: n + ' do blog', sel: s + ' .post__img img' });
  });
  F.unshift({ k: 'fachada', rot: 'Fachada do escritório', sel: '.fac__img img' });
  c('Contatos', 'fim_titulo', 'Título do rodapé', 't', '.end h2', 'Queremos proporcionar a você um atendimento de excelência.');
  c('Contatos', 'endereco', 'Endereço', 't', '.end li:nth-child(1) a', 'R. Senador Salgado Filho, 426 - Tabajaras, Uberlândia - MG');
  c('Contatos', 'mapa', 'Link do mapa', 'url', '.end li:nth-child(1) a', 'https://www.google.com/maps/search/?api=1&query=Rua+Senador+Salgado+Filho+426+Tabajaras+Uberl%C3%A2ndia+MG');
  c('Contatos', 'fone1', 'Telefone fixo', 'tel', '.end li:nth-child(2) .linha:nth-child(1)', '(34) 3225-2737', { links: '.dock a[href^="tel:"]' });
  c('Contatos', 'fone2', 'Celular', 'tel', '.end li:nth-child(2) .linha:nth-child(2)', '(34) 99647-2737');
  c('Contatos', 'email', 'E-mail', 'mail', '.end li:nth-child(3) .linha', 'contato@fonsecaebraga.com.br', { links: '.end a.btn[href^="mailto:"]' });
  [['instagram', 'Instagram', 'https://www.instagram.com/fonsecaebraga'], ['facebook', 'Facebook', 'https://www.facebook.com/fonsecaebraga.com.br'], ['linkedin', 'LinkedIn', 'https://www.linkedin.com/company/fonseca-e-braga-sociedade-de-advogados/']].forEach(function (x, i) { c('Contatos', x[0], x[1], 'url', '.end li:nth-child(5) a:nth-child(' + (i + 1) + ')', x[2]); });

  function linhas(v) { return String(v).split('\n').map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 12); }
  // devolve o valor arrumado, '' quando vazio (volta ao original) ou null quando não serve
  function arrumar(campo, v) {
    v = String(v == null ? '' : v).replace(/[\r<>]/g, ''); // sem < e >: a animação dos títulos do site remonta o texto como HTML
    if (campo.tipo === 'l') return linhas(v).map(function (s) { return s.slice(0, 90); }).join('\n');
    v = v.replace(/\s+/g, ' ').trim().slice(0, 600); if (!v) return '';
    if (campo.tipo === 'n') { v = v.replace(/\./g, ''); return /^\d{1,7}$/.test(v) ? String(+v) : null; }
    if (campo.tipo === 'tel') { var d = v.replace(/\D/g, ''); if (/^55\d{10,11}$/.test(d)) d = d.slice(2); return /^[1-9]\d(9\d{8}|[2-8]\d{7})$/.test(d) ? '(' + d.slice(0, 2) + ') ' + d.slice(2, -4) + '-' + d.slice(-4) : null; }
    if (campo.tipo === 'mail') return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(v) ? v : null;
    if (campo.tipo === 'url') { try { var u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; } catch (e) { return null; } }
    return v;
  }
  function fotoBoa(s) { return typeof s === 'string' && s.length < 950000 && /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+\/=]+$/.test(s); }
  function troca(e, t) { var n = [].filter.call(e.childNodes, function (x) { return x.nodeType === 3 && x.textContent.trim(); }).pop(); if (n && e.children.length) n.textContent = t; else e.textContent = t; }
  function destaque(e, t) { e.textContent = ''; t.split(/\*([^*]+)\*/).forEach(function (s, i) { if (!s) return; if (i % 2) { var m = document.createElement('em'); m.textContent = s; e.append(m); } else e.append(s); }); }
  function um(campo, v) {
    var e = document.querySelector(campo.sel); if (!e) return;
    if (campo.tipo === 'l') { e.textContent = ''; linhas(v).forEach(function (s) { var i = document.createElement(campo.item); i.textContent = s; e.append(i); }); return; }
    if (campo.tipo === 'n') { e.setAttribute('data-n', v); return; }
    if (campo.tipo === 'url') { e.setAttribute('href', v); return; }
    if (campo.tipo === 'tel' || campo.tipo === 'mail') {
      var h = campo.tipo === 'mail' ? 'mailto:' + v : 'tel:+55' + v.replace(/\D/g, ''), a = e.querySelector('a'), b = e.querySelector('[data-copy]');
      if (a) { a.textContent = v; a.setAttribute('href', h); } if (b) { b.setAttribute('data-copy', v); b.setAttribute('aria-label', 'Copiar ' + v); }
      if (campo.links) document.querySelectorAll(campo.links).forEach(function (x) { x.setAttribute('href', h); }); return;
    }
    if (campo.k === 'topo_titulo') destaque(e, v); else troca(e, v);
  }
  function aplicar(d) {
    var t = d && d.textos || {}; C.forEach(function (x) { if (x.auto || typeof t[x.k] !== 'string') return; var v = arrumar(x, t[x.k]); if (v) um(x, v); });
    if (d && d.chat === false) { window.FBSite.chat = false; var ch = document.getElementById('chat'), cp = document.getElementById('chatp'); if (ch) ch.style.display = 'none'; if (cp) cp.style.display = 'none'; }
  }
  function simples(v) {
    if (!v) return null; if ('stringValue' in v) return v.stringValue; if ('booleanValue' in v) return v.booleanValue; if ('integerValue' in v) return +v.integerValue; if ('doubleValue' in v) return +v.doubleValue;
    if (v.mapValue) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = simples(f[k]); }); return o; } return null;
  }
  function ler(base, id, ms) {
    var a = new AbortController(), t = setTimeout(function () { a.abort(); }, ms);
    return fetch(base + id, { signal: a.signal, cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return j ? simples({ mapValue: { fields: j.fields } }) : null; }).finally(function () { clearTimeout(t); });
  }
  // Números automáticos (site-numeros.js): casos = os de antes do sistema (baseCasos) + os catalogados no FBJUR;
  // clientes = pessoas ligadas a processo ou caso. Valor ausente ou estranho: fica o número que está na página, nunca zero.
  var BASE_CASOS = 4000;
  function inteiro(v) { return typeof v === 'number' && v % 1 === 0 && v >= 0 && v <= 1e6; }
  function totais(n) {
    if (!n) return null; var b = inteiro(n.baseCasos) ? n.baseCasos : BASE_CASOS;
    return { casos: inteiro(n.casosCatalogados) && n.casosCatalogados > 0 ? b + n.casosCatalogados : 0, clientes: inteiro(n.clientesComProcesso) ? n.clientesComProcesso : 0 };
  }
  function numeros(n) {
    var t = totais(n); if (!t || !(t.casos || t.clientes)) return false;
    C.forEach(function (x) {
      var e = x.auto && document.querySelector(x.sel), v = x.auto === 'linha' ? t.clientes : t[x.auto]; if (!e || !v) return;
      if (x.auto !== 'linha') return e.setAttribute('data-n', String(v));
      var txt = e.textContent, f = '+' + v.toLocaleString('pt-BR'), r = /^\s*\+?\s*\d[\d.]*/;   // "+700 Clientes atendidos" -> "+812 Clientes atendidos"
      e.textContent = r.test(txt) ? txt.replace(r, f) : f + ' ' + txt.trim();
    });
    return true;
  }
  // Chamado pelo site. Nunca falha: sem resposta em 1,5 s o site segue com o que está na página.
  function carregar(op) {
    var base = op && op.base || BASE, ms = op && op.ms || 1500, nu = ler(base, 'numeros', ms).catch(function () { return null; });
    return ler(base, 'atual', ms).catch(function () { return null; }).then(function (d) {
      if (d) {
        aplicar(d);
        F.forEach(function (f) { if (!(d.fotos && d.fotos[f.k])) return; ler(base, 'foto-' + f.k, 20000).then(function (x) { var i = document.querySelector(f.sel); if (x && fotoBoa(x.dados) && i) { i.removeAttribute('srcset'); i.src = x.dados; } }).catch(function () {}); });
      }
      return nu.then(function (n) { var a = false; try { a = numeros(n); } catch (e) {} return !!d || a; });
    }).catch(function () { return false; });
  }
  // chat: o site confere antes de iniciar o balão (false = não consulta o FB SAC)
  window.FBSite = { chat: true, CAMPOS: C, FOTOS: F, BASE_CASOS: BASE_CASOS, arrumar: arrumar, fotoBoa: fotoBoa, aplicar: aplicar, totais: totais, numeros: numeros, carregar: carregar };
})();
