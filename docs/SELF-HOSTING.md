# Self-hosting

Brotboard is only static files. The server runs no code: no Node, no database, no PHP.
Everything happens in the browser: Stockfish (WebAssembly), the scoring, storage (IndexedDB).
The only outside requests go from the browser straight to `api.chess.com` (your games) and
are not proxied. Any static web server works, even on a small home server.

## What the server needs

1. **The `dist` folder.** It is built with `npm run build` (Node 22, see `.node-version`).
   That is the only step that needs Node, and it does not have to run on the server:
   build anywhere (Cloudflare, a GitHub Action, a desktop) and copy `dist` over.
2. **HTTPS.** Without it there is no service worker, so no offline use, no "install app"
   and no Android share target (`localhost` is the only exception).
3. **MIME type** `application/wasm` for `.wasm` files (current nginx and Caddy do this already).
4. **Compression** (gzip, brotli or zstd) for `js css json svg wasm`. It roughly halves the first
   download.
5. **Cache headers** as in `public/_headers` (that file is read only by Cloudflare):

   | Path | Cache-Control |
   |---|---|
   | `/assets/*` (file names contain a hash) | `public, max-age=31536000, immutable` |
   | `/engine/*` | `public, max-age=604800` |
   | `/sw.js`, `/openings/*`, `/puzzles/index.json` | `no-cache` |

   No rewrites are needed: the app uses `#` routes. `POST /share-target` is answered by the
   service worker, never by the server.

## Caddy

```caddyfile
brotboard.example.org {
	root * /srv/brotboard
	encode zstd gzip
	file_server

	@assets path /assets/*
	header @assets Cache-Control "public, max-age=31536000, immutable"
	@engine path /engine/*
	header @engine Cache-Control "public, max-age=604800"
	@fresh path /sw.js /openings/* /puzzles/index.json /index.html /
	header @fresh Cache-Control "no-cache"
}
```

Caddy gets the HTTPS certificate by itself.

## nginx

```nginx
server {
    listen 443 ssl http2;
    server_name brotboard.example.org;
    # ssl_certificate ... (e.g. from certbot)
    root /srv/brotboard;

    gzip on;
    gzip_types text/css text/javascript application/javascript application/json image/svg+xml application/wasm application/manifest+json;

    location /assets/  { add_header Cache-Control "public, max-age=31536000, immutable"; }
    location /engine/  { add_header Cache-Control "public, max-age=604800"; }
    location /openings/ { add_header Cache-Control "no-cache"; }
    location = /sw.js  { add_header Cache-Control "no-cache"; }
    location = /puzzles/index.json { add_header Cache-Control "no-cache"; }
    location = /index.html { add_header Cache-Control "no-cache"; }
}
```

## Moving from workers.dev

- **Stored data stays behind.** The browser keeps accounts, saved reviews, the puzzle rating
  and opening progress per address. On a new address the app starts empty.
- The Chrome extension opens `https://kibitz.stokbrot.workers.dev/`: change `APP_URL` in
  `extension/core.js` (and the address in its tests) to the new address.

## Size

| What | Size | When |
|---|---|---|
| App (`index.html`, JS, CSS) | about 150 KB compressed | first open |
| Opening book for move labels | about 105 KB compressed | first review (or with the precache) |
| Stockfish (wasm) | 1.8 MB (1.2 MB compressed) | in the background after the first open |
| Opening trainer | about 40 KB (5 KB compressed) | in the background after the first open |
| Puzzles | 19 MB on the server, about 60 KB per file | only files near your rating |

After the first open everything except puzzles and chess.com games is stored on the phone, and
the app starts from there without the network.
