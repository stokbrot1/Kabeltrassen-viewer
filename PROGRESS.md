# Progress

Read this first in every session. Then `CLAUDE.md`, then the relevant part of `SPEC.md`.

## Stage 1: foundation and API check (built, waiting for phone results)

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
- [ ] CORS result from the deployed page on the phone → decides if the proxy Worker is needed.
- [ ] Publish delay (minutes) from the phone → decides if sharing is presented as the main route
      (if usually over 2 minutes).
- [ ] Engine speed on the phone (one position, 10 positions, estimate).
- [ ] Cloudflare Pages: confirm the build deploys; record the live URL in README.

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

## Next step
Wait for the user's stage 2 feedback. Then stage 3 (review screen) with subagents Interface
(Review screen) and Explanations (see SPEC "Use subagents").
