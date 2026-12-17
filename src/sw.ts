/// <reference lib="webworker" />
/**
 * Service worker (vite-plugin-pwa `injectManifest`).
 *
 * - Precaches every built file (app, pieces, icons, the engine js + wasm, opening trees) listed in
 *   `self.__WB_MANIFEST`, keeping unchanged files between versions, and answers navigations
 *   with the cached `index.html` so the app opens offline.
 * - Android share target: `POST /share-target` (multipart form) → the payload is stored in
 *   IndexedDB (`meta.pendingShare`) and the page is redirected (303) to `/?shared=1`, where the
 *   library picks it up and starts the review.
 */
import { idbAdapter } from './data/idb';
import { isImageFile, isTextFile, MAX_SHARED_TEXT, PENDING_SHARE_KEY, type SharedFile, type SharePayload } from './data/share';

interface PrecacheEntry {
  url: string;
  revision: string | null;
}

const sw = self as unknown as ServiceWorkerGlobalScope;
const MANIFEST: Array<PrecacheEntry | string> = (self as unknown as { __WB_MANIFEST: Array<PrecacheEntry | string> }).__WB_MANIFEST;
const CACHE = 'kibitz-precache';

const entries = MANIFEST.map((e) => (typeof e === 'string' ? { url: e, revision: null } : e));
/** Absolute URL → cache key (revisioned files carry their revision, so a changed file is fetched again). */
const keys = new Map<string, string>();
for (const e of entries) {
  const abs = new URL(e.url, sw.location.href).href;
  keys.set(abs, e.revision ? `${abs}?__rev=${e.revision}` : abs);
}
const INDEX = new URL('index.html', sw.location.href).href;

sw.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const have = new Set((await cache.keys()).map((r) => r.url));
      const todo = [...keys].filter(([, key]) => !have.has(key));
      // A few downloads at a time: much faster than one by one, without flooding a slow connection.
      const next = async (): Promise<void> => {
        const item = todo.shift();
        if (!item) return;
        const [url, key] = item;
        const res = await fetch(url, { cache: 'reload' });
        if (!res.ok) throw new Error(`precache failed: ${url} ${res.status}`);
        // Cloudflare Pages redirects /index.html to /: a redirected response must not answer a navigation.
        await cache.put(key, res.redirected ? new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers }) : res);
        return next();
      };
      await Promise.all([next(), next(), next(), next()]);
      await sw.skipWaiting();
    })(),
  );
});

sw.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const wanted = new Set(keys.values());
      for (const r of await cache.keys()) if (!wanted.has(r.url)) await cache.delete(r);
      await sw.clients.claim();
    })(),
  );
});

async function fromCache(key: string, request: Request): Promise<Response> {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key);
  return hit ?? fetch(request);
}

async function readFile(f: File): Promise<SharedFile> {
  const name = f.name || 'shared';
  const type = f.type || '';
  if (isTextFile(name, type) && f.size <= MAX_SHARED_TEXT) return { kind: 'text', name, type, text: await f.text() };
  if (isImageFile(name, type)) return { kind: 'image', name, type };
  // Unknown type: small files may still be a PGN (some apps send application/octet-stream).
  if (f.size <= MAX_SHARED_TEXT && !type.startsWith('video/') && !type.startsWith('audio/')) {
    const text = await f.text();
    if (/\[\w+\s+"|\b1\.\s*[a-hNBRQKO]/.test(text)) return { kind: 'text', name, type, text };
  }
  return { kind: 'other', name, type };
}

async function handleShare(request: Request): Promise<Response> {
  const payload: SharePayload = { files: [], receivedAt: Date.now() };
  try {
    const form = await request.formData();
    for (const k of ['title', 'text', 'url'] as const) {
      const v = form.get(k);
      if (typeof v === 'string' && v.trim()) payload[k] = v;
    }
    for (const v of form.getAll('file')) if (typeof v !== 'string') payload.files.push(await readFile(v));
  } catch {
    /* unreadable form: an empty payload becomes "nothing usable arrived" in the app */
  }
  try {
    await idbAdapter().put('meta', PENDING_SHARE_KEY, payload);
  } catch {
    /* storage blocked: the app opens without the share */
  }
  return Response.redirect(new URL('/?shared=1', sw.location.href).href, 303);
}

sw.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== sw.location.origin) return;
  if (req.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(handleShare(req));
    return;
  }
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    event.respondWith(fetchNavigation(req));
    return;
  }
  const key = keys.get(url.origin + url.pathname);
  if (key) event.respondWith(fromCache(key, req));
});

/** App routes get the cached index.html (precached files like /engine/Copying.txt are served as themselves). */
async function fetchNavigation(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const own = keys.get(url.origin + url.pathname);
  if (own && url.pathname !== '/') return fromCache(own, req);
  // Files that are not precached (e.g. /kibitz-extension.zip) come from the network, never as the app.
  if (/\.[a-z0-9]+$/i.test(url.pathname)) return fetch(req);
  const index = keys.get(INDEX);
  return index ? fromCache(index, req) : fetch(req);
}
