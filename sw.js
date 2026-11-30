/* Service worker: guarda o app no aparelho para abrir sem sinal. Os dados vão pela API (não ficam em cache aqui). */
const VERSAO = 'transbordo-v1.1.7';
const ARQUIVOS = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/config.js', 'js/util.js', 'js/db.js', 'js/api.js', 'js/regras.js', 'js/ticket.js', 'js/telas.js', 'js/container.js', 'js/gestor.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'img/logo-mm.png', 'img/endress-hauser.jpg'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSAO).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSAO).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // API do Apps Script passa direto
  // rede primeiro (pega versão nova), cache se estiver sem sinal
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => { // no-cache: sempre confere com o servidor (não usa cópia velha do navegador)
      const copia = r.clone();
      caches.open(VERSAO).then(c => c.put(e.request, copia));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
