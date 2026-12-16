# CLAUDE.md

Chess game review app ("Kibitz") for one person with two chess.com accounts.
The full specification is `SPEC.md`. **Read `PROGRESS.md` first in every session.**

## Commands

| Command | What it does |
|---|---|
| `npm ci` | install |
| `npm run dev` | dev server (copies the engine into `public/engine` first) |
| `npm run build` | typecheck + production build into `dist` |
| `npm test` | Vitest unit tests (`src/**/*.test.ts`) |
| `npm run test:e2e` | Playwright, builds and serves `dist` on :4173 (`--trace off` is in the script) |
| `node scripts/make-icons.mjs` | re-render PNG icons from `public/icon.svg` |
| `npx tsx scripts/reference-check.ts` | reference game through the real app pipeline vs chess.com |
| `npx tsx scripts/calibrate.ts [--pipeline]` | all calibration cases → `calibration/RESULTS.md` |

In cloud sessions Playwright uses the pre-installed Chromium at `/opt/pw-browsers/chromium`
(see `playwright.config.ts`). Never run `playwright install`.

## Layout

```
src/shared/types.ts          shared types: every stage and subagent builds on these
src/shared/fixtures/         reference game (+ chess.com's real result), mocked API month
src/engine/uci.ts            pure UCI parsing + THE single score-perspective conversion
src/engine/uciSession.ts     UCI session (AnalysisEngine) over any transport; clears hash per search
src/engine/pool.ts           EnginePool (priorities, cancellation); analyseGame.ts = two passes
src/engine/browserEngine.ts  / nodeEngine.ts / settings.ts (same options everywhere)
src/engine/engine.ts         stage-1 single-worker wrapper (check page only)
src/game/pgn.ts              PGN parsing -> ParsedGame
src/scoring/                 win chance, labels, SEE, book, accuracy, Game Rating, buildReport,
                             selectPass2; ALL thresholds in src/scoring/config.ts
src/app/useGameReview.ts     wires pool + analyseGame + buildReport into React
src/ui/                      screens (Home, Summary, Paste), icons, styles in src/styles.css
src/api/chesscom.ts          chess.com API client (one request at a time, no custom headers)
src/stage1/                  stage 1 check page at /#check (API check, publish delay, engine speed)
calibration/                 calibration cases (games/*.md), cached evals, RESULTS.md
public/engine/               generated: Stockfish lite-single js+wasm+licence (gitignored)
scripts/                     copy-engine.mjs, make-icons.mjs
e2e/                         Playwright tests
licenses/                    third-party licences (Stockfish GPL-3.0)
```

## Rules every session needs

- Build one stage at a time (SPEC "Build stages"). Stop after each stage: tests, build,
  browser check at 375 px and desktop, update `PROGRESS.md`, push, open a PR, tell the user
  in under 10 lines what to test. Do not start the next stage until the user says so.
- The user only has an Android phone: never ask them to run commands. Ask only for what you
  cannot do (Cloudflare settings, testing on the phone).
- Record decisions in `DECISIONS.md`. Small commits. Fix failing tests, never skip them.
- TypeScript strict. Keep all scoring thresholds in one config file (stage 2).
- Engine: `stockfish` 19 **lite-single** only. Limit by nodes, not time. Scores from
  Stockfish are side-to-move; convert only via `toWhitePerspective` in `src/engine/uci.ts`.
- chess.com API: requests one at a time; plain GETs with **no custom headers** (a CORS
  preflight is answered 403). Do not use undocumented endpoints or scrape review pages.
- Never hardcode anything for the reference game. Never claim calibration matches without numbers.
- No backend unless the stage 1 check proves one is needed. Never store Cloudflare credentials.
- Own visual design; no chess.com logo, art, piece sets or sounds. Stockfish is GPL-3.0:
  keep its licence and the source link in the README.
- Nothing beyond the spec: no settings page, puzzles, bots, chat or statistics dashboard.
- Do not put model names in commits or code.

## Deployment

Cloudflare Pages builds this repo: build `npm run build`, output `dist`, Node from
`.node-version`. `main` is production; other branches/PRs get preview URLs.
`public/_headers` sets cache headers.
