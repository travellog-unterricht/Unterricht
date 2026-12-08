/* Offline-Cache: Online wird immer die neueste Version geladen, offline die gespeicherte. */
const CACHE = 'tl-unterricht-v1.19.0';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'vendor/jspdf.umd.min.js','vendor/fflate.umd.min.js','icons/ferien/herbst.webp','icons/ferien/weihnachten.webp','icons/ferien/ostern.webp','icons/ferien/himmelfahrt.webp','icons/ferien/pfingstmontag.webp','icons/ferien/pfingsten.webp','icons/ferien/sommer.webp','icons/ferien/frei.webp'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    try {
      // Netz zuerst (mit Prüfung, ob sich etwas geändert hat), nach 4 s Wartezeit auf den Speicher ausweichen
      const net = fetch(e.request, { cache: 'no-cache' });
      const r = await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000))]);
      if (r && r.ok) c.put(e.request, r.clone());
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true });
      return hit || Response.error();
    }
  })());
});
