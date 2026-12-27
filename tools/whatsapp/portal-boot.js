// Aba "FB SAC" do portal do escritório (27/12/2026): a mesma tela da homologação, com o login do próprio
// portal (sem segunda senha). Só a página da aba (tools/fb-sac/index.html no portal, gerada por
// montar_portal.py) carrega este arquivo, depois do Firebase e do firebase-config.js do portal.
// Quem entra é decidido pelo servidor do FB SAC: admin do portal, ou quem tem a aba FB SAC liberada.
(function () {
  var API = 'https://portal-fb-whatsapp-dev.jowjow07.workers.dev';
  window.FBSAC_PORTAL = function () {
    if (typeof firebase === 'undefined' || typeof firebaseConfig === 'undefined') throw new Error('Firebase do portal ausente');
    var app = firebase.apps.length ? firebase.app() : firebase.initializeApp(firebaseConfig);
    return {
      settings: { apiOrigin: API, portal: true },
      auth: app.auth(),
      firebase: {
        onAuthStateChanged: function (a, cb) { return a.onAuthStateChanged(cb); },
        // Nunca desconecta o portal por dentro da aba: sem acesso, a tela só mostra o motivo.
        signOut: function () { return Promise.resolve(); },
        signInWithEmailAndPassword: function () { return Promise.reject(new Error('Use o login do portal.')); }
      }
    };
  };
})();
