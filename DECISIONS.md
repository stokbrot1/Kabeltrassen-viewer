# Decisions

Small decisions made without asking, newest last. Change any of them freely.

## Stage 1

- **Name: "Kibitz".** Short, chess slang for commenting on a game. Icon: a 2×2 board tile with
  a rising evaluation line (`public/icon.svg`, own artwork).
- **`summary.jpg` is not in the repository** (the repo was empty). Stage 2's Summary screen
  will follow the textual description in SPEC.md; please add the image if you want it used.
- **Repo name:** the GitHub repository is `Kabeltrassen-viewer`; the npm package is `chess-review`.
  The name does not matter for Cloudflare Pages.
- **Toolchain versions (latest on 2026-12-16):** Vite 8, React 19, TypeScript 7, Vitest 5,
  Playwright 1.66, vite-plugin-pwa 2, chess.js 1.4, react-chessboard 5.12, stockfish 19.0.2.
  `npm audit` reports 4 moderate issues in workbox's build-time dependencies only (not shipped).
- **Engine files** are copied from `node_modules/stockfish` into `public/engine/` by
  `scripts/copy-engine.mjs` before `dev` and `build` (not committed). They are served as plain
  static files and loaded with `new Worker('/engine/stockfish-19-lite-single.js')`; no bundling.
  The service worker precaches them (≈1.9 MB) so the engine works offline.
- **Node version** pinned with `.node-version` (22) so Cloudflare Pages uses a Node that Vite 8 supports.
- **Engine wrapper** (`src/engine/engine.ts`) handles one worker; the pool and passes are stage 2.
  Search uses `go nodes N` with `MultiPV`, results from the last complete (non-bound) info line per PV.
- **Workers planned:** `min(4, cores − 1)`, at least 1, capped at 2 on phones (detected by user agent).
- **CORS finding (from the cloud session, 2026-12-16):** plain GET responses carry
  `Access-Control-Allow-Origin: *` on all three endpoints; an OPTIONS preflight gets 403.
  So the client must never add custom headers. From the cloud session's headless Chromium,
  chess.com's Cloudflare bot protection answered with a "Just a moment" challenge (403, no CORS
  header), which the browser reports as a CORS failure. curl from the same machine got 200.
  This is why the real answer must come from the phone. If the phone is blocked too, note that
  a Cloudflare Worker proxy may get the same bot challenge (it also runs in a data centre).
- **Archive rate limit:** one games request from the cloud IP got 403 "Archive crawl was too
  heavy" (curl, no compression); with `Accept-Encoding: gzip` and a normal User-Agent it worked.
  Browsers always send both. Keep requests sequential and rare.
- **Publish-delay test:** you finish a game, then tap Start. If a game that ended within the last
  15 minutes is already in the API at the first check, the result is "≤ X" (X = time from game end
  to that check). Otherwise the page waits for a game newer than the newest one seen and reports a
  range "between the last check without it and the first check with it". It checks every minute,
  immediately when the page becomes visible again, keeps the screen awake where allowed, survives
  reloads, and gives up after 90 minutes. "Not this game" ignores a wrong match and keeps waiting.
- **Engine test position:** the reference game before 20. Nd5. The "10 positions" button spreads
  10 positions over the reference game and estimates a 40-move game (81 positions) as
  `average time × 81 ÷ planned workers`.
- **The stage 1 page shows technical details** (status codes, nodes per second). It is a test page;
  the "no technical terms" rule applies to the real app from stage 2 on.
