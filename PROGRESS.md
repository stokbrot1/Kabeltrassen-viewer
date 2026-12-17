# Progress

Read this first in every session. Then `CLAUDE.md`, then the relevant part of `SPEC.md`.

## Stage 1: foundation and API check (done)

### Finished
- Vite 8 + React 19 + TypeScript (strict) + Vitest + Playwright + PWA (manifest, icons, service
  worker that precaches the app and the engine). `npm run build` → `dist`.
- Shared types: `src/shared/types.ts`. Fixtures: reference game with chess.com's real numbers
  (`src/shared/fixtures/referenceGame.ts`) and a mocked monthly API response (`apiMonthly.ts`).
- chess.com API client (`src/api/chesscom.ts`): one request at a time, no custom headers,
  error kinds with one plain sentence each.
- Engine: UCI parser + single perspective conversion (`src/engine/uci.ts`, tested), one-worker
  wrapper (`src/engine/engine.ts`).
- Stage 1 page (`src/stage1/`): (1) chess.com connection check from the browser, (2) publish
  delay test, (3) engine speed (1 position / 10 positions at 100k nodes, MultiPV 2).
- Tests: 20 unit tests, 18 Playwright tests (375 px, Pixel 7, desktop) incl. real Stockfish in a worker.
- Checked in Chromium at 375 px and 1280 px (dark and light). No horizontal scrolling.

### Measured in the cloud session (4 cores, headless Chromium)
- Engine: load ≈ 0.27 s, one position at 100k nodes ≈ 0.25–0.29 s (depth 13),
  10 positions ≈ 2.4 s (median depth 14). Estimated 40-move fast pass with 3 workers ≈ 6.5 s.
- API with curl: `Access-Control-Allow-Origin: *` on all three endpoints; preflight gets 403.
- API from headless Chromium in the cloud: blocked by chess.com's bot challenge (see DECISIONS.md).

### Open (needs the user's phone)
- [x] CORS from the deployed page on the S22+: profile 61 ms, ratings 41 ms, games 47 ms. No proxy needed.
- [ ] Publish delay (minutes) from the phone → decides if sharing is presented as the main route
      (if usually over 2 minutes).
- [x] Engine on the S22+: 10 positions 7.3 s, median depth 14, 4 workers, 40-move fast pass ≈ 14.8 s.
- [x] Cloudflare deploys `main`: https://kibitz.stokbrot.workers.dev (in README).

### Known problems
- `summary.jpg` is not in the repository (needed as reference in stage 2).
- `npm audit`: 4 moderate issues in build-time workbox dependencies only.

## Stage 2: paste a game, get the summary (built, waiting for the user's test)

### Finished
- Engine (`src/engine/`): browser and Node engines over one `UciSession`, `EnginePool` with
  priorities and cancellation, `analyseGame` with pass 1 (100k) and pass 2 (1.5M on key positions),
  terminal positions scored without the engine. Results are repeatable (hash cleared per search).
- Scoring (`src/scoring/`): win chance by rating, labels incl. Brilliant (SEE), Great, Miss, Book
  (CC0 openings), Forced; accuracy; Game Rating; `buildReport` on partial data; `selectPass2`.
  All thresholds in `src/scoring/config.ts`.
- Calibration: `calibration/README.md` (phone-friendly format), `scripts/calibrate.ts`,
  `calibration/RESULTS.md`; `scripts/reference-check.ts` runs the real app pipeline.
- Interface (`src/ui/`): Home (Paste), Summary with all rows and own icons, expand arrow,
  progress line, fixed-size cells, Paste with text-box fallback and one-sentence errors.
  Stage 1 page at `/#check`. Screenshots in `docs/screenshots/stage2/` (made with sample data).
- `src/app/useGameReview.ts` wires engine + scoring into the Summary.
- Tests: 105 unit, 42 Playwright (375 px, Pixel 7, desktop), all passing.

### Results
- Reference game within 3 accuracy points: White 94.2 vs 91.6, Black 79.4 vs 80.6; counts add up
  (README table). Known gaps: White Best 7 vs 10 and Great 1 vs 2; Black Mistakes 2 vs 3.
- First full report, headless Chromium, 4-core cloud: 5.1 s (3 engines), 6.0 s (2 engines).

### Open
- [ ] Stage 1 phone results (CORS, publish delay, engine speed) — still needs a deployed URL.
- [ ] Cloudflare Pages: no build seen on GitHub yet; the user must connect the repo.
- [ ] User test: paste 2–3 own games and compare with chess.com.
- [ ] Tapping a count / Start Review: open the review (stage 3).

## Stage 3: review screen (built)

### Finished
- Review screen (`src/ui/review/`): board from a given side, eval bar, players, clocks when the
  PGN has them, eval graph (tap to jump), move list with label icons, label badge on the
  destination square, best-move arrow, explanation + engine line, prev/next (keys and big
  buttons), Next key moment, Retry, free exploration with live evaluation, Go deeper, sounds
  with mute, cburnett pieces.
- Explanations (`src/explain/`): checked sentence by sentence on the reference game.
- Summary counts open the review at the first move with that label; Start Review opens it.
- Tests: 155 unit, 69 Playwright, all passing. Screenshots in `docs/screenshots/stage3/`
  (made before the real explanations were merged; my own check afterwards looked right).

### Known problems
- Clocks are untested on screen with real data (the reference PGN has no clocks).
- Go deeper takes ≈ 20–30 s at 8M nodes on a cloud core; on a phone it will be slower.

## Stage 4: accounts, games, storage, sharing (built)

### Finished
- Accounts (up to two usernames, checked against the API), "All accounts" view, Games list,
  quiet polling for new games (20 s x 3 min after open), IndexedDB storage (`src/data/`) incl.
  finished reports that reopen instantly and offline.
- Import (`src/import/`): chess.com API games and pasted PGN / chess.com links merge into one
  library; `#pgn=` / `#game=` fragments; Android share target (`src/sw.ts`, POST `/share-target`).
- Pages: first open, account sheet, Games, Waiting, `#sharing` page.
- Tests: 228 unit, Playwright phone-375/pixel7/desktop passing at commit 1041472.

### Open
- [x] Phone check: `#check` passes from the S22+ (see Stage 1).
- [x] Share target: sharing a PGN to the installed app works on the user's S22+.
- [ ] Waiting screen has no screenshot; background re-check of sync failures only after retry.
- [x] Redesign (chess.com-like colours, much less text); see DECISIONS.md.

## Stage 5: polish and independent review (done)

### Finished
- Reviewer pass 1 findings fixed: landscape review, 44 px move rows, dashes for sides without
  moves, "?" names, touch hover, one Tab stop in the move list, dangling move number in PGN,
  Games list accuracy (report was saved under the PGN hash instead of the game id).
- Calibration on 50 API games (julian_nds, stokbrot, magnuscarlsen; 35 train / 15 test):
  test mean abs diff 7.19 → 6.47; `kLow` 0.0035, `weightMax` 6; SCORING_VERSION 2. Numbers in README.
- README: live URL, Android install steps, S22+ measurements.
- Reviewer pass 2: all pass-1 fixes confirmed; its new findings fixed (see DECISIONS
  "Reviewer pass 2"). Done-means checked by the reviewer: all PASS that can be tested here.
- Tests: 236 unit, Playwright 110 passed + 2 desktop-only skips (phone-375, pixel7, desktop).

### Open
- [x] Reviewer pass 2, then fix what it finds.
- [ ] iOS and real desktop chess.com: not tested, no device / host blocked.
- [ ] Calibration: mean difference 6.5 points on test games, only 36% of sides within 3 points.
  The reference game is within 3 for both sides (91.9 vs 91.6, 79.0 vs 80.6).

## Next: training (planned)

`PLAN-TRAINING.md` plans stages 7 (rated puzzles) and 8 (learning new openings). Insights: not now.
Not started: wait until the user says which stages to build.

## Feedback round (Dec 17)

- Sharing a game of other players (or an older one) now finds it via the player names in the share text.
- New softer move sound; review-board style label badges and tinted squares.
- Checks: vitest 240 passed, Playwright 110 passed / 2 skipped; screenshots at 375 px and 1280 px.
- Not testable here: the real chess.com API (this server gets 403 from api.chess.com); the user tests on the phone.

## Stage 6: desktop extension (built, needs the user's test)

### Finished
- `extension/`: Manifest V3, no permissions. "Review" button next to "Game Review" on the
  game-over screen, in the Share dialog, and a floating fallback on game pages. Sends `#pgn=` or
  `#game=` to the live app; one clear sentence if nothing is found.
- Build packs it into `/kibitz-extension.zip`; the desktop Sharing page links it with 3 steps.
- Tests: 3 unit (link forms, PGN check, fragment round-trip), 4 Playwright with the real extension
  loaded in Chromium on stand-in chess.com pages, 1 for the download.

### Open
- [ ] The real chess.com page was never inspected (blocked here). User test on the PC.

## Next step
All stages built. PR open from `claude/exciting-turing-7yo1g1` to `main`. Wait for the user's
tests (extension on the PC, phone after merge), then fix what they report.


## Stages 7 and 8: training (done)
- Stage 7: rated puzzles (`#train/puzzles`), Glicko-2, about 153k Lichess puzzles in `public/puzzles/` (regenerate with `scripts/build-puzzles.ts`).
- Stage 8: opening trainer (`#train/openings`), 18 openings in `public/openings/` (regenerate with `npx tsx scripts/build-opening-trees.ts`, it checks every move with Stockfish).
- Training state lives in IndexedDB `meta` under `train.puzzle` and `train.openings`.
- Renamed to Brotboard with a pixel-art toast-rook logo (see DECISIONS). Internal ids still say kibitz.

## Performance and self-hosting (done)
- First open 2.16 s → 1.62 s and 269 KB → 156 KB on a slowed phone profile; numbers and changes in DECISIONS.md.
- Offline: app, engine, reviews, opening trainer; puzzles after one online visit to Train. Only chess.com games need the network.
- `docs/SELF-HOSTING.md`: any static web server (no Node on the server), Caddy and nginx examples.

## Feedback round (Dec 17, 2nd)
- Opening trainer could lock up: a tap that wobbled a few pixels became a drag that the board library never finished, so every later move was ignored. The board now resets itself when a drag ends without a drop. e2e test for it.
- Opening trainer header: long opening names are cut with "…" so "Line done" no longer wraps; the full name is in the result card.
- Review, free exploration: moves you try yourself now get a label (book, best, … blunder) and a board badge, with the same rules as game moves.
- Calibration against the user's latest stokbrot games (`calibrate.ts --api`, 100 sides): mean abs diff 6.03, bias +1.89, r 0.840. Below 1000 blitz is too high (bias +5.9 over 47 sides); 1000+ blitz fits (−0.1). Game Rating has one chess.com data point only and cannot be calibrated yet.
- Open: plan to get closer to chess.com (more games from the API, deeper re-analysis of the worst games, compare aggregation formulas, Game Rating and labels from review screenshots). Waiting for the user's go.
- Board: coordinates now sit above the pieces. Piece set stays cburnett (the user rejected "california"; chess.com's own pieces are their copyrighted art and are not used).

## Calibration round (Dec 17, 4th)
- 9 chess.com review screenshots + 81 extra API games as a holdout (never tuned on). Details and numbers in DECISIONS.md.
- Accuracy mean abs diff: holdout 6.98 → 4.85 (r 0.87), screenshot games 8.20 → 5.85. Game Rating: ±86 given chess.com's accuracy, ±204 with ours. Label count deviations 212 → 164.
- Open: low-rated games stay noisy; more screenshots (especially with per-move labels) would help the labels most.
- Board: a piece that can be taken shows a thin ring when the capturing piece is selected (dots stay for free squares).

## Openings: repeat, traps, free board (Dec 17, 5th)
- Learned lines can be played again any time ("Repeat" when nothing is due); nothing greys out for good.
- New "Traps" group: 9 short trap lines for low-rated games (e.g. Légal, Caro-Kann smothered mate, Elephant, Siberian), each checked with Stockfish.
- Train → "Free board": play both sides, every move gets a label with eval and the better move. "Play on" after an opening line continues there.
- Tests: 287 unit, Playwright openings/board/review/puzzles 77 passed on 375 px, Pixel 7 and desktop.

## Brilliant fix (Dec 17, 6th)
- A piece that "hangs" only by SEE but cannot be taken without losing more (the move attacked the taker's queen, etc.) no longer counts as a sacrifice. Screenshot games: Brilliant now 4 of 4 like chess.com (was 5). API games below 1500: 0.23 → 0.14 Brilliants per side. Great unchanged (already fewer than chess.com). Details in DECISIONS.md.
