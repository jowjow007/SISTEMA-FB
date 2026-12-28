// FB SAC dentro do portal (27/12/2026): segue o tema claro/escuro do portal. Sem escolha salva, o portal abre no
// tema do sistema; a mesma regra vale aqui. Fora do portal (homologação) este arquivo não é carregado.
(function () {
  var raiz = document.documentElement;
  function aplicar(t) { if (t === 'light') raiz.removeAttribute('data-tema'); else if (t === 'dark') raiz.setAttribute('data-tema', 'escuro'); }
  try {
    var salvo = localStorage.getItem('fb-portal-theme');
    var claro = salvo ? salvo === 'light' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches);
    aplicar(claro ? 'light' : 'dark');
  } catch (e) {}
  window.addEventListener('storage', function (e) { if (e.key === 'fb-portal-theme') aplicar(e.newValue); });
  window.addEventListener('message', function (e) {
    if (e.origin === location.origin && e.data && e.data.type === 'fb-portal-theme') aplicar(e.data.theme);
  });
})();
