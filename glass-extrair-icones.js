// Gera assets/glass/icones.js só com os ícones Lucide usados (cópia exata dos nós do pacote, lucide v1.8.0, ISC).
const path = require('path'), fs = require('fs');
const [, , origem, destino] = process.argv;
const lucide = require(path.resolve(origem));
const NOMES = ["house", "star", "layers", "notebook-pen", "messages-square", "mail", "mail-check", "scale", "calendar-days", "git-branch", "file-pen-line", "files", "file-signature", "calculator", "sparkles", "external-link", "building-2", "contact-round", "file-warning", "gavel", "chart-no-axes-combined", "workflow", "graduation-cap", "presentation", "network", "trophy", "newspaper", "briefcase-business", "users-round", "cake", "lightbulb", "chart-column", "chart-pie", "users", "receipt-text", "wallet", "file-chart-column", "shopping-cart", "package", "settings-2", "shield-check", "key-round", "monitor", "database-backup", "user-round", "search", "sun-moon", "menu", "chevron-right", "chevron-up", "chevron-down", "list-checks", "file-text", "megaphone", "arrow-up-right", "arrow-left", "arrow-up", "plus", "minus", "x", "circle-help", "globe", "loader-circle", "circle-check", "circle-alert", "bell", "panel-left", "log-out", "folder", "layout-list", "command", "book-open", "refresh-cw", "calendar-clock", "printer", "square-pen", "send-horizontal", "shield-alert", "ellipsis-vertical", "archive", "list", "square-kanban", "user-check", "landmark", "tags", "arrow-left-right", "file-check", "hand-coins", "id-card", "eye", "history", "building", "handshake", "clipboard-list", "list-ordered", "percent", "clock-alert", "trending-up", "flag", "file-plus", "lock", "package-check", "video", "badge-check", "send", "info", "paperclip", "message-square-text", "panels-top-left", "inbox"];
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
   Uso: FBIcone('star') devolve o <svg> (16x16, traço 1,4, currentColor, aria-hidden). */
(function () {
  var I = ${JSON.stringify(saida, null, 0).replace(/","/g, '",\n    "')};
  window.FB_ICONES = I;
  window.FBIcone = function (nome, extra) {
    var d = I[nome] || I.folder;
    return '<svg class="gl-ic' + (extra ? ' ' + extra : '') + '" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-icone="' + nome + '">' + d + '</svg>';
  };
})();
`;
fs.writeFileSync(destino, js);
console.log(Object.keys(saida).length, 'ícones ->', destino, js.length, 'bytes');
