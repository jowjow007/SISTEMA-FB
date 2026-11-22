// Gera assets/glass/icones.js só com os ícones Lucide usados (cópia exata dos nós do pacote, lucide v1.8.0, ISC).
const path = require('path'), fs = require('fs');
const [, , origem, destino] = process.argv;
const lucide = require(path.resolve(origem));
const NOMES = ['layout-dashboard', 'layers', 'scale', 'building-2', 'graduation-cap', 'users', 'chart-no-axes-combined', 'settings-2', 'star',
  'search', 'sun-moon', 'menu', 'chevron-right', 'calendar-days', 'mail', 'list-checks', 'files', 'file-text', 'file-pen-line', 'notebook-pen',
  'megaphone', 'arrow-up-right', 'arrow-left', 'plus', 'zap', 'sparkles', 'command', 'globe', 'loader-circle', 'circle-check', 'x', 'bell',
  'panel-left', 'log-out', 'messages-square', 'mail-check', 'kanban', 'wand-sparkles', 'file-signature', 'calculator', 'bot', 'app-window',
  'contact', 'gavel', 'clipboard-list', 'workflow', 'book-open', 'school', 'newspaper', 'network', 'cake', 'lightbulb', 'chart-line',
  'id-card', 'receipt', 'hand-coins', 'receipt-text', 'shopping-cart', 'package', 'shield', 'key-round', 'monitor', 'shield-alert',
  'refresh-cw', 'house', 'user-round', 'circle-alert', 'radio', 'folder', 'chevrons-left'];
const pascal = n => n.split('-').map(p => p[0].toUpperCase() + p.slice(1)).join('');
const saida = {};
const attrs = o => Object.keys(o).map(k => k + '="' + o[k] + '"').join(' ');
for (const n of NOMES) {
  const no = lucide.icons[pascal(n)] || lucide[pascal(n)];
  if (!no) { console.error('FALTA', n); process.exitCode = 1; continue; }
  saida[n] = no.map(([tag, a]) => '<' + tag + ' ' + attrs(Object.fromEntries(Object.entries(a).filter(([k]) => k !== 'key'))) + '/>').join('');
}
const js = `/* Ícones Lucide (lucide v1.8.0, licença ISC — ver LUCIDE-LICENSE.txt), só os usados no portal novo.
   Gerado a partir da cópia do pacote por extrair_icones.js: os nós são os originais, sem redesenho.
   Uso: FBIcone('star') devolve o <svg> (17x17, traço 1,7, currentColor, aria-hidden). */
(function () {
  var I = ${JSON.stringify(saida, null, 0).replace(/","/g, '",\n    "')};
  window.FB_ICONES = I;
  window.FBIcone = function (nome, extra) {
    var d = I[nome] || I.folder;
    return '<svg class="gl-ic' + (extra ? ' ' + extra : '') + '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-icone="' + nome + '">' + d + '</svg>';
  };
})();
`;
fs.writeFileSync(destino, js);
console.log(Object.keys(saida).length, 'ícones ->', destino, js.length, 'bytes');
