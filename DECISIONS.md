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

## Stage 2

- **Engines:** every search starts with `ucinewgame` (hash cleared) and all engines use the same
  options (`src/engine/settings.ts`, Hash 32 MB). With a node limit this makes results identical
  whichever engine of the pool runs a position, and identical in Node and the browser.
- **Node engines** run in worker threads (the stockfish npm build keeps module-level state).
- **Pool:** `min(4, cores − 1)`, at least 1, at most 2 on phones (user agent). Priorities: "now"
  (reserved for Go deeper) > pass 1 > pass 2.
- **Summary "done"** when pass 1 is complete; pass 2 (30 of 52 positions in the reference game,
  ≈ 40 s on 2–3 cores) keeps running and updates labels quietly, as the spec asks.
- **Report building** caches everything that depends only on the moves (SEE, SAN), so it costs
  < 1 ms per update; before that it took 300 ms and slowed the whole analysis 3×.
- **Scoring decisions** (curve, label precedence, Brilliant/Great/Miss thresholds, Game Rating
  model) are documented in `src/scoring/config.ts` and `calibration/README.md`. Summary:
  k rises linearly from 0.0025 at rating 700 to 0.00368 at 2200; win chance capped at 97.5 % for
  any non-final position (mate-in-n included); precedence Forced > Book > Brilliant > Great > Best
  (engine first choice or a mating move) > Miss > loss bands. Game Rating = rating + 14.64 ×
  (accuracy − 40.83), rounded to 50 (fits only the two known points).
- **Book:** lichess-org/chess-openings (CC0), stored as a hashed lookup (`src/scoring/openings.json`, 297 KB).
- **Paste:** reads the clipboard; if the browser refuses, a text box opens. Game links show a
  sentence that links work once accounts exist (stage 4). The last pasted game is kept in
  localStorage until IndexedDB storage arrives in stage 4.
- **Stage 1 page** moved to `/#check`.
- **Start Review / tapping a count** show a short note until the review screen exists (stage 3).

## Stage 3

- **Pieces:** Lichess "cburnett" SVG set (Colin M.L. Burnett, GPLv2+ / CC BY-SA 3.0), unmodified,
  in `public/pieces/cburnett/`; attribution in `licenses/pieces-cburnett.md`. The board library's
  default pieces were not used because their origin is not documented.
- **Sounds:** synthesised with the Web Audio API (move, capture, check); no sound files. Mute is
  remembered (`kibitz.muted`).
- **Routes:** `#review` (start position) and `#review=<ply>`; opening the review pushes a history
  entry so Android's back gesture returns to the Summary; stepping only replaces the hash.
- **Next key moment** covers mistake, miss, blunder, great and brilliant, and wraps around.
- **Retry** is judged by a fresh engine check of the tried move: Correct when it is the engine's
  best move or loses ≤ 0.02 expected points (Excellent or better).
- **Budgets:** exploration/retry 150k nodes, Go deeper 8M nodes, both at "now" priority in the
  shared pool (`src/app/engineService.ts`).
- **Explanations** (`src/explain/`) are rule-based from engine lines played out on the board;
  precedence and wording are documented at the top of `explainMove.ts`.
- **Small screens:** the board leaves 370 px of height for the rest of the review, so the move
  card and its buttons stay visible on 375×667.

## Stage 4 (accounts, games, storage)

- **No proxy Worker.** The API sends `access-control-allow-origin: *` on plain GETs; still to be
  confirmed from the phone via `#check`.
- **Storage:** IndexedDB database `kibitz` (accounts, games, reports, meta). A stored report is used
  only if finished, same `SCORING_VERSION` and same move count. Reports saved after pass 1 are
  analysed again when reopened (analysis cannot resume).
- **Polling:** 20 s for 3 min, only after open / return to the app / manual refresh and only when
  the newest game is already reviewed. After 429: retry at 5 s and 15 s.
- **Removing an account** deletes its games but keeps reports.
- **Share target:** own service worker (`injectManifest`); the shared PGN waits in IndexedDB
  (`pendingShare`) and the page opens at `/?shared=1`.
- **First open:** the "this is you" confirmation card was dropped; the newest game opens directly.
- **Redesign (after user feedback):** colours close to chess.com's dark palette, green primary
  button with a darker edge, much less text, no taglines or footers. Only colours and general feel
  are borrowed; no logo, art, pieces or sounds.

## Review follow-ups (before Stage 5)
- Hover styles apply only on devices with a mouse (`@media (hover: hover)`), so taps on the phone leave no stuck highlight.
- The move list is one Tab stop (roving tabindex); arrow keys move through the game and focus follows the current move.
- A PGN ending in a dangling move number ("… 23." or "… 23...") is accepted: the number is dropped before parsing.
- Bug: reports were stored under the PGN hash instead of the game's id, so the Games list never showed accuracy. The app now passes the record id; old reports are re-analysed once.
- A 429 while syncing stays quiet: retry after 5 s and 15 s, the banner only if both fail. The loading state shows meanwhile. The spec asks for nothing faster.
- The small square in a Games row is the colour played (chess.com convention, with a tooltip); kept.

## Stage 6: desktop extension
- **chess.com could not be inspected from here.** The session's network blocks www.chess.com, and
  chess.com showed headless browsers a bot challenge earlier. So the extension does not rely on
  chess.com's class names. It finds its places by text and structure, which change less often:
  the button whose text is exactly "Game Review" (game-over screen) and a dialog that mentions
  "Share" and holds a PGN or a game link (share menu). Tests run against stand-in pages.
- **Fallback:** on any `/game/…` or `/analysis/game/…` page without an inline button, a small floating
  "Review" button appears bottom-right, so a layout change does not hide the feature.
- **What is sent:** the PGN if one is visible (`#pgn=`), else the canonical game link (`#game=`), in
  the URL fragment of the live app. If neither is found: one sentence telling the user to copy the
  PGN and use Paste.
- **Distribution:** no Chrome Web Store. The build zips `extension/` into `/kibitz-extension.zip`
  (own stored-zip writer, no dependency); the desktop Sharing page links it with three steps
  (unzip, Developer mode → Load unpacked, use).
- The service worker now passes requests for files it did not precache (any path with an
  extension) to the network instead of answering with `index.html`, so the zip downloads.
- The extension has no permissions and no background script; it only adds buttons and opens a tab.

## Reviewer pass 2 (fixed / kept)
- Fixed: share text with a bare "Chess.com" before the link; a mate or stalemate with no result
  token counts as finished; Chess960 with HFhf castling says "standard chess only"; board pieces
  are no longer 28 Tab stops; the current move stays in view on desktop and in landscape (the move
  list fills the panel there); full-width "All accounts" row; visible black side square; wording
  (unknown player, "Waiting for chess.com to publish this game", one explanation sentence).
- Adding an account during a 429 retries once after 5 s and then shows "chess.com is busy";
  background syncs keep the 5 s / 15 s backoff.
- Kept: pass 2 changes numbers after the report is shown, without an indicator. The spec says
  "Update labels quietly". A reload during pass 2 re-analyses (analysis cannot resume).
- Kept: unreviewed games show no accuracy in the list (chess.com's own accuracy is not shown
  anywhere; Kibitz's numbers only). The ~70 ms flash after adding an account was left as is.

## User feedback round (sounds, badges, sharing others' games)

- **Shared links of other players' games**: chess.com's share text names both players
  ("A vs B - <link>"). When the link is not in the saved accounts, Kibitz searches those players'
  public monthly archives, one request at a time: current month, previous month, then older months
  from the documented `/games/archives` list, up to 8 months. If the first name is unknown (404) it
  tries the second. While waiting, every 20 s tick also checks the players' current month. A link
  with player names no longer needs a saved account first. Such games are stored like shared games.
- **Move sound**: the old sound had a falling sine "boing" plus a long hiss. Now a 30 ms click plus
  three damped wood resonances (430/1010/2150 Hz, ≤75 ms), no pitch slide; capture = two contacts,
  check = knock plus a quiet 880 Hz tone. Measured in an offline render: peak ≤0.6, audible 43 ms
  (move), 79 ms (capture), 114 ms (check). Still synthesised, no sound files.
- **Label badges**: own glyphs, bolder, disc with a darker lower rim; Excellent is a thumbs-up.
  On the board the move's two squares take the label colour (55 %), and the badge sits over the
  square's top-right corner (kept on the board at the top/right edge).

## Stage 7: rated puzzles

- **Data**: Lichess puzzle database (CC0). `scripts/build-puzzles.ts` keeps popularity ≥ 85, plays ≥ 300,
  rating deviation ≤ 90, at most 8 moves (even length), rating 400–2799; per 50-point bucket at most 4,000
  puzzles (600–1799) or 2,500 (others), chosen by a stable id hash. Result: 153,683 puzzles in 332 chunk
  files of 500 (about 19 MB), committed. Chunks are loaded one at a time and kept in the Cache API
  (`kibitz-train`), so visited chunks work offline. The service worker does not precache them (json is
  not in its glob).
- **Lichess file format**: the `.zst` is written in blocks, each preceded by a skippable frame holding the
  next frame's size. Node's stream decoder stops there, so the script cuts the blocks out itself.
- **Rating**: Glicko-2, start 1000, RD 250 (350 made the first puzzle move the rating by ±220), RD floor 60,
  puzzle RD 75, one game per rating period. Only the first attempt counts; "Show solution" counts as a
  miss; Retry is not rated. Verified against Glickman's worked example.
- **Next puzzle**: random target within ±100 of my rating, nearest bucket first, never a seen id (kept in
  `meta` as `train.puzzle`).
- **No skip while solving**: only "Show solution" (a miss). Otherwise the rating could be farmed by
  skipping hard puzzles.
- Wrong move: it is shown for 650 ms, then the position returns with the solution arrow.
- The Train button shows its word only from 480 px; below that Train and Paste are icon-only so the
  header fits 375 px.

## Stage 8: opening trainer
- Curated catalogue (`scripts/openings-catalogue.ts`, 18 openings, 9 per colour, 1–3 lines each, my own wording). `scripts/build-opening-trees.ts` replays every line with chess.js, merges them into trees, stops on two different own moves in one position, and checks every move with Stockfish (300k nodes; own moves losing more than 0.05 expected points stop the build). Output `public/openings/` is committed (about 40 KB).
- Learn flow per line: watch it once (skippable), then play my side; wrong move is taken back and the right one shown. A learned line enters the schedule at box 0. Practice grades only due positions: right first try → one box up, wrong or "Show move" → box 0.
- Boxes: 0 now, 1 → 1 day, 2 → 3, 3 → 7, 4 → 21, 5 → 60. Progress = positions in box ≥ 2 / all my positions. At most 3 new lines per day (local date).
- Dropped on purpose to stay minimal: the "you play this" mark from the user's games; opponent branches only come from the curated lines.
- Stored state is sanitised on load (old or damaged data cannot crash the screen or switch the daily limit off); saves are written in order.
- Known limit: the catalogue covers the common replies only, not every sideline. Lines off the book simply are not trained.

## Rename: "Brotboard"
- The app is now **Brotboard** (user's choice). Logo: a pixel-art toast rook with a cat face (48×48 grid, own drawing, `public/icon.svg`, PNGs via `scripts/make-icons.mjs`). Not chess.com art.
- Only visible names changed. Internal names stay (`kibitz` IndexedDB, `kibitz.*` localStorage keys, `kibitz-*` caches, repo, workers.dev URL, `kibitz-extension.zip`) so nothing stored on the phone is lost and the deployment keeps working.
- Share sheet label: a web manifest has no separate label for the share target; Android shows the app name. `name` is now "Review in Brotboard" and `short_name` stays "Brotboard" (home screen). Whether the share sheet uses `name` or `short_name` depends on the Android version and could not be tested here.

## Performance and offline (after stage 8)
- Measured with Playwright, 375 px, CPU slowed 4×, 1.6 Mbit/s and 150 ms latency, gzip like a normal web server. First open: 2.16 s → 1.62 s until the first screen, 269 KB → 156 KB downloaded. Later opens: about 0.4 s, nothing downloaded (unchanged, from the service worker). Fully offline-ready (precache done): 18.1 s → 12.2 s.
- The opening book (`src/scoring/openings.json`, about 105 KB compressed) is now its own chunk, loaded by `loadBook()` before a game is analysed. `bookName` throws if it was not loaded, so a missing load can never quietly drop the Book labels. Node scripts and Vitest (`src/testSetup.ts`) call `loadBook()` first.
- Train, puzzles, openings, the sharing page and `#check` are lazy chunks. They are precached, so they still open offline.
- The service worker precaches four files at a time instead of one by one, and now also the opening trees (`openings/*.json`, about 40 KB), so the opening trainer works offline.
- Puzzles: the Train screen quietly stores one chunk per 50-point bucket within ±125 of my rating when it is missing (about 6 small files once, then only when the rating moves). Offline, the picker skips chunks it cannot load. So puzzles work offline after one online visit to Train.
- `/assets/*` gets `immutable` cache headers (file names carry a hash).
- Kept on purpose: react-chessboard and React itself (most of the remaining 143 KB); replacing them is a rewrite for a few tenths of a second, and later opens are from the cache anyway.
- Self-hosting: the app is static files only; `docs/SELF-HOSTING.md` has Caddy and nginx settings. Not verified on the user's server.

## Feedback round (Dec 17, 2nd)
- react-chessboard can lose a drag (its drag-end handler reads stale state). When a pointer/touch ends while a drag is open and no drop or cancel follows within 30 ms, the board is remounted via `key`. Position and arrows come from props, so nothing is lost.
- Opening trainer header: the opening name is ellipsised, the side/"Line done" text never wraps; the full name is shown in the done card.
- Explored moves in Review are labelled with the same `labelMove` rules (`src/ui/review/lineLabels.ts`). Both positions are evaluated at the explore budget (150k nodes), so labels may differ slightly from the game's two-pass labels. Book only while the game itself was all book up to the branch point and the move is in the book; the first explored move uses the game's previous move and its loss (for "miss"). No label while an eval is still running.

## Board look (Dec 17, 3rd)
- Board coordinates are drawn above pieces and highlights (z-index), like on chess.com; they ignore taps.
- The user asked for chess.com's pieces. Those are chess.com's own art and not allowed (spec: own design, no chess.com piece sets). Instead: the "california" set from the Lichess repo (Jerry S., CC BY-NC-SA 4.0), chunky with bold outlines, the closest free set to that look. Compared with cburnett, staunty, maestro, caliente, chessnut, cardinal, fresca, gioco and tatiana on a 375 px board. The app is personal and non-commercial, so NC is fine; files are unmodified, licence in `licenses/pieces-california.md`, credited in the README. cburnett removed.
- Reverted: the user did not like "california", back to cburnett. The user then asked for chess.com's pieces; not done, they are chess.com's copyrighted art and the app is published on a public URL. Option offered instead: an own piece set drawn in a similar chunky style.

## Calibration round (Dec 17, 4th)
- Data: 9 chess.com Game Review summaries from the user's screenshots (`calibration/games/001…009`, 18 sides, 14 with Game Rating) and 81 more games fetched from the public API (`calibration/api/extra.json`, `scripts/fetch-extra-games.mjs`, one request at a time). The 81 games are a holdout: never used for tuning, only for checking (`calibrate.ts --api --extra`).
- Move accuracy: `b` 0.04354 → 0.075, `bonus` 0 → 10 (tuned on the API train split only). Mean abs diff against chess.com: train 5.84 → 5.05, test 6.47 → 5.11, holdout 6.98 → 4.85 (correlation 0.715 → 0.872, bias 0.03). Screenshot games 8.20 → 5.85. The reference game's Black side drifts to 76.2 vs 80.6 (−4.4); accepted, the gain on 162 unseen sides is larger.
- Sides rated 1000+ were already at chess.com's own re-review noise (about ±2–3); the error was in sides below 1000. Time class did not help; aggregation (weighted + harmonic mean) kept.
- Game Rating: `0.694 × rating + 38.84 × (accuracy − 63.27)`, rounded to 50, clamped 100–3500. Least squares on the 14 screenshot points with chess.com's own accuracy: mean abs error 86, max 200, leave-one-out 105. Opponent rating and result did not help. With our accuracy instead of chess.com's the error is 204 (accuracy errors multiply by 39).
- Labels (9 summaries): a second engine line that ties the first counts as Best; `blunderFrom` 0.2 → 0.3 (chess.com publishes 0.2, but 0.3 fits their actual labels); Miss: winning chance available ≥ 0.6, left ≤ 0.8, loss ≥ 0.05. Sum of |ours − chess.com| over known label counts 212 → 164 (leave-one-game-out 191). Miss 4 → 20 (chess.com 25), Blunder 35 → 21 (21), Best 210 → 245 (248).

## Capture ring (Dec 17)
- A selected piece shows a dot on free target squares and a thin ring (same colour as the dot, `.rv-ring`) around a piece it can take; en passant gets the ring on the empty target square.
- Targets are shown after a tap only, not while dragging: setting the selection at drag start re-renders the board mid-drag and brought back the stuck-board bug (the wobble e2e test failed on phone-375 and pixel7).

## Openings: repeat, traps, free board (Dec 17, 5th)
- Repeat: when an opening has nothing due and at least one learned line, the detail screen shows "Repeat" instead of "Practise". It plays the learned lines one after another (round-robin, never the same line twice in a row) and saves nothing, so the schedule is not disturbed. First try per position is counted in the result.
- Traps: a third group "Traps" (9 traps, 13 short lines, our own wording) in `scripts/traps-catalogue.ts`, built by the same `build-opening-trees.ts`. White: Légal, Petrov (Nxe5 Qe7), Caro-Kann smothered mate, Damiano, Queen's Gambit (…b5). Black: Elephant, Lasker, Kieninger, Siberian. Chosen for low-rated games: they happen there and end fast.
- Trap checks with Stockfish: my moves may lose at most 0.15 expected points (openings: 0.05), because a trap is by design not the safest move; a move that mates is always allowed. Every line must end at ≥ 0.6 expected points for me and the best line of each trap at ≥ 0.8 or mate. Petrov's second line (Qe7 Qxe7) was removed: only 0.56.
- Traps play exactly like an opening (learn, practise, repeat); every line ends on my move, the punishing one.
- Free board (`#train/board`, third Train row "Free board"): both sides are mine, every move gets the review label (`labelLine`, explore budget 150k nodes), eval bar, eval chip, the better move as arrow and text when the move was not good. Undo, Reset, Play best, Flip. Not a bot: the engine never replies on its own. Labels use the puzzle rating as the player strength (1500 until known).
- "Play on" at the end of an opening line opens the free board at that position from my side (`#train/board/<w|b>/<fen>`); a broken position in the address falls back to the start.
- `src/ui/review/parts.tsx`: `applyUci`, `EvalChip`, `Spinner`, `PHRASE`, `moveNumber` moved out of ReviewScreen so the free board shares them.

## Brilliant: only real sacrifices (Dec 17, 6th)
- The user saw "18. h3 is brilliant: a strong sacrifice of the knight on f3". Stockfish (2M nodes): after h3 Rxf3 hxg4 White is +6.0, Qxf3 gxf3 loses the queen too. The knight only "hung" by SEE because g2 was pinned by the queen on g4, which h3 attacks. Nothing was sacrificed.
- Sacrifice test (`src/scoring/see.ts`): when SEE says a piece can be won, the taker's captures on that square are tried one ply deeper. The mover's answer counts the recapture plus any capture the move already threatened (null-move SEE right after the move, capped at that value). If the mover wins as much back, the piece was not offered. Captures that create a new target (deflection, e.g. Ra7 Qxa7 Qxe8#, Nxc7+ Qxc7 Bxe6) are still sacrifices. No change when the move gives check.
- Rejected first try: "a piece that was already attacked before the move is not a sacrifice". It also removed 22. Rd8 in game 003, which matches chess.com's one Brilliant there.
- Numbers. Screenshot games (18 sides): Brilliant ours 5 → 4, chess.com 4, now every side matches (game 006: 15. dxe5 dropped). 131 API games (cached pipeline evals): sides below 1500 0.23 → 0.14 Brilliants per side (43 → 26), 1500+ 30 → 18. Stockfish spot checks of 6 dropped ones: taking the "sacrificed" piece was bad for the taker in 5, the 6th was in a position already −7.
- Great left as is: on the screenshot games we give fewer than chess.com (25 vs 30 known), below 1500 1.37 per side. No evidence it is too often.
- Cost: the deeper check runs only when SEE alone would call the move a sacrifice; about +6 ms per move on desktop in pass-2 selection.
