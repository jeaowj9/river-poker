// Everything the app needs is saved on first open. FILES and VERSION are filled in by tools/build-app.js.
const VERSION = '073b9fdf4b', PREFIX = 'river-', CACHE = PREFIX + VERSION;
const FILES = [["./","7de3c7bc94c4"],["index.html","7de3c7bc94c4"],["blueprint.json","b8c436f7c3d5"],["fonts/besley.woff2","f6acafeade51"],["fonts/figtree.woff2","8330490a01c6"],["icons/180.png","b2e3ed7e87fd"],["icons/192.png","57abcf52bd91"],["icons/512.png","6b1d4b96a95c"],["manifest.webmanifest","643e9fcc8e26"],["LICENCES.txt","f49d5bfbaf77"]];

const hashOf = async (body) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 12);
const tell = async (n) => { for (const c of await self.clients.matchAll({ includeUncontrolled: true })) c.postMessage({ n, of: FILES.length }); };

/** Every file is checked against its hash, so a half-finished update is refused and the old version keeps working. */
async function download(file, hash) {
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(`${file}?v=${hash}${tries ? `.${tries}` : ''}`, { cache: 'no-cache' });
      if (!r.ok) throw new Error(`${file} ${r.status}`);
      const body = await r.arrayBuffer();
      if (await hashOf(body) !== hash) throw new Error(`${file} is out of date`);
      const headers = new Headers(r.headers);
      headers.set('x-hash', hash);
      headers.delete('content-encoding');
      headers.delete('content-length');
      return new Response(body, { status: 200, headers });
    } catch (e) {
      if (tries >= 2) throw e;
      await new Promise((done) => setTimeout(done, 1500 * (tries + 1)));
    }
  }
}

/** Unchanged files are copied from the version before, or from an interrupted download. */
async function saved(file, hash, names) {
  for (const name of names) {
    const r = await (await caches.open(name)).match(new Request(file));
    if (r && r.headers.get('x-hash') === hash && await hashOf(await r.clone().arrayBuffer()) === hash) return r;
  }
  return null;
}

self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  const names = [CACHE, ...(await caches.keys()).filter((n) => n !== CACHE && n.startsWith(PREFIX))];
  let n = 0;
  for (const [file, hash] of FILES) {
    await cache.put(new Request(file), await saved(file, hash, names) || await download(file, hash));
    await tell(++n);
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith(PREFIX) && n !== CACHE) await caches.delete(n);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }) || fetch(e.request);
  })());
});

self.addEventListener('message', async (e) => {
  if (e.data !== 'status') return;
  const cache = await caches.open(CACHE);
  let n = 0;
  for (const [file] of FILES) if (await cache.match(file)) n++;
  e.source.postMessage({ n, of: FILES.length });
});
