const CACHE = 'hppy-v44';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './parser.js',
  './sample.md',
  './sample-values.md',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

function saveSharedToIDB(text, filename, key = 'current') {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('hppy-db', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('state');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('state', 'readwrite');
      tx.objectStore('state').put(
        { text, filename, updatedAt: Date.now(), handle: null },
        key,
      );
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith((async () => {
      const form = await event.request.formData();
      const file = form.get('file');
      let text = '';
      let filename = 'shared.md';

      if (file && typeof file.text === 'function') {
        text = await file.text();
        filename = file.name || filename;
      } else {
        const sharedText = form.get('text');
        const title = form.get('title');
        if (typeof sharedText === 'string' && sharedText.trim()) {
          text = sharedText;
          filename = typeof title === 'string' && title.trim() ? `${title.trim()}.md` : filename;
        }
      }

      const isValues = /\bvalues?\b/i.test(filename);
      if (text.trim()) {
        await saveSharedToIDB(text, filename, isValues ? 'values' : 'current');
      }
      return Response.redirect(isValues ? './?shared=values' : './?shared=1', 303);
    })());
    return;
  }

  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request)),
  );
});
