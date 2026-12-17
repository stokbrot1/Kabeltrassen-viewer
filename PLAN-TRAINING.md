# Plan: training (stages 7–8)

Status: **planned, not started.** Revised Dec 17 after the user's answer:

- Puzzles are **general rated puzzles with a puzzle rating, like chess.com**, and there must
  always be new ones.
- The opening trainer is mainly for **learning new openings**.
- No Insights for now.

Build nothing until the user says to start.

The user's top priority: **the app stays clear and minimal.** Every rule below follows from that.

## Product rules

- **One new entry point.** A "Train" button in the app header (icon + short word), next to the
  account picture. No tab bar, no new menu.
- **The Train screen has two tiles**: Puzzles (shows my puzzle rating) and Openings (shows the
  opening I am learning and its progress, e.g. "Italian Game · 14/30"). One tap starts.
- **Trainer screens reuse the review screen's parts**: `ReviewBoard`, the move card, the bottom
  button row, sounds and label icons. No new visual language.
- **No settings.** No streaks, badges, leaderboards, timers or notifications.
- **Everything stays on the device** (IndexedDB) or is a static file. No backend.
- Taps from app open to the first puzzle: 2.

## Stage 7: Rated puzzles

### Puzzle data

- Source: the Lichess puzzle database (`database.lichess.org/lichess_db_puzzle.csv.zst`,
  **CC0**, about 5 million puzzles with Glicko-2 ratings and themes). Keep a licence note in
  `licenses/lichess-puzzles.md` and mention it in the README.
- Build-time script `scripts/build-puzzles.ts` (run by the lead, **output committed**, not run
  in the Cloudflare build):
  - Filter: popularity ≥ 85, plays ≥ 300, rating deviation ≤ 90, no puzzles longer than
    8 plies.
  - Keep about **150,000 puzzles**, rating 400–2800, more of them where club players are
    (600–1800). At 50 puzzles a day that lasts over 8 years: "always new ones".
  - Split into **rating buckets of 50 points**, each bucket into **chunk files of 500 puzzles**:
    `public/puzzles/<bucket>/<n>.json` plus `public/puzzles/index.json` (chunk counts per
    bucket). One puzzle ≈ 110 bytes, one chunk ≈ 55 KB raw / ≈ 20 KB compressed, all ≈ 300
    files and ≈ 16 MB (Cloudflare limits: 20,000 files, 25 MiB per file; fine).
  - Compact row: `[id, fen, moves (UCI, space-separated), rating, themes (short codes)]`.
- The service worker does **not** precache puzzles. The app fetches one chunk at a time when
  needed, keeps it in IndexedDB, and fetches the next chunk while the user is still on the
  current one, so puzzles keep working offline for a while.
- This session's network does not allow `database.lichess.org`. When stage 7 starts, the lead
  proposes adding that host with `update_environment` (the user approves one prompt). Never ask
  the user to download anything.

### Puzzle rules (as Lichess defines its puzzles)

- The puzzle FEN is the position **before the opponent's move**. The first move in `moves` is
  played automatically (animated), then the user must find each of their moves; the
  opponent's replies are played automatically.
- A wrong move fails the puzzle. On the last move, any checkmate counts as correct.
- After a fail: the board shows the right move as an arrow. "Retry" lets the user play it
  out (unrated), "Next" goes on.

### Puzzle rating (like chess.com)

- **Glicko-2**, the same system the puzzle ratings use, so my rating and puzzle ratings are on
  one scale. Start: 1000, RD 350 (moves fast in the first ~20 puzzles), then RD floor 60.
  Pure functions in `src/train/glicko.ts`, `now` injected, unit-tested against published
  Glicko-2 examples.
- **First attempt counts.** Solved → win, failed or "Show solution" → loss. Retries are unrated.
- **Next puzzle:** a not-yet-seen puzzle from the bucket nearest to my rating, randomly
  ±100 around it, so it feels varied. Seen puzzle ids are stored (a compact set per chunk).
- After each puzzle the card shows the rating and the change, coloured: `1043 +9` / `1031 −12`.
- Below the puzzle card one small line: the puzzle's theme in plain words ("Fork",
  "Mate in 2"). Theme names are our own short list, mapped from the Lichess theme codes.
- No puzzle history screen, no charts. The Puzzles tile shows the rating only.

### Screen

Train → Puzzles: a line above the board ("White to move" / "Black to move"), the board from the
side to move, then after the attempt the card with ✓ or ✗, rating change and theme. Bottom
row: `Show solution · Next` while solving, `Retry · Next` after a fail, `Next` after a solve.

## Stage 8: Learn new openings

### Opening data

- Source: `lichess-org/chess-openings` (**CC0**, already used for Book moves). The raw TSV
  files have about 3,500 named lines with their moves.
- A curated catalogue `src/train/openings/catalogue.ts` (our own text) of about **24 openings
  for club players**, half for White, half for Black, for example:
  - White: Italian Game, Ruy Lopez, Scotch, Vienna, London System, Queen's Gambit, English,
    Catalan (lite).
  - Black vs 1.e4: Caro-Kann, French, Scandinavian, Sicilian (Accelerated Dragon or
    Alapin-proof setup), 1…e5 main lines.
  - Black vs 1.d4: Queen's Gambit Declined, Slav, King's Indian, Dutch; vs 1.c4/1.Nf3: one
    simple setup.
  Each entry: name, colour, the TSV name prefix(es) it covers, a one-sentence **idea** in plain
  words ("Fight for the centre with …c6 and …d5; solid and easy to play") and 2–3 key ideas
  shown once while learning.
- Build-time script `scripts/build-opening-trees.ts`: for each catalogue entry, merge its TSV
  lines into a move tree up to 14 plies (16 for very short openings). **Every move of "my"
  side is checked with Stockfish** (node engine, same settings as the app): if it loses more
  than 0.05 expected points against the engine's best, the line is cut there and logged.
  Opponent branches = the variations in the TSV, weighted with the main line first. Output
  `public/openings/<id>.json`, committed.

### Learning flow (the Chessable / chess.com Lessons idea, minimal)

1. **Choose:** Train → Openings shows the openings in two short groups (White, Black), each with
   name and the first moves. Openings I already play (seen in my games) carry a small "You play
   this" mark. One tap chooses; it becomes the current opening on the tile.
2. **Learn:** a new line is shown move by move. The board plays both sides, the card shows the
   move, the variation name when it changes, and the idea sentence at the start. Then the user
   plays the line once themselves with hints (arrow after a wrong move).
3. **Practise:** spaced repetition per position (below). The trainer starts at the root,
   plays the opponent's moves (choosing branches that contain due positions), and I play mine.
   Wrong move: the piece goes back, the right move shows as an arrow, that position resets.
4. **Progress:** "14/30" = positions in box ≥ 2 out of all my positions in that opening. The
   order is fixed: main line first, then side branches, max 3 new lines per day so the
   schedule stays small.

### Spaced repetition

`src/train/schedule.ts`, Leitner boxes, pure functions, `now` injected:

| Box | Due again after |
|---|---|
| 0 | same session (re-asked after 3 other positions) |
| 1 | 1 day |
| 2 | 3 days |
| 3 | 7 days |
| 4 | 21 days |
| 5 | 60 days, then stays |

Right on the first try → box + 1. Wrong or "Show move" → box 0.

### Screen

Train → Openings: opening name and progress above the board, the board from my side, the
move card, bottom row `Show move · Next line`. A small "Change" link next to the opening name
goes back to the list.

### Added after stage 8 (user request, Dec 17)

- **Repeat:** learned lines can be played again when nothing is due; nothing is saved.
- **Traps:** a third group of short, engine-checked trap lines for low-rated games.
- **Free board:** a third, slim row on the Train screen. Both sides are mine, every move gets the
  review label. Analysis only, no bot. "Play on" at the end of an opening line opens it there.

## Later, not planned now

- Insights ("what to work on"), puzzles from my own mistakes, linking my games' Book moves to
  the learned openings. The user decides later.

## Spec changes (lead does them when a stage starts)

- `SPEC.md` rules: "no puzzles" becomes "rated puzzles and the opening trainer only as in
  PLAN-TRAINING.md". "No statistics dashboard" stays.
- `CLAUDE.md` "Rules": same change; add `src/train/`, `public/puzzles/`, `public/openings/` to
  the layout; note that puzzle and opening data are generated by scripts and committed.

## Build with Sonnet subagents

The lead (this session) writes the shared types and the storage, then hands out exactly scoped
work. Subagents run with `model: "sonnet"`. Rules:

1. **Lead first, alone:** `src/train/types.ts` (below), new IndexedDB stores `puzzleChunks`,
   `puzzleState`, `openingState` (version bump + migration test), the Train button and an empty
   Train screen with two tiles. Commit. Everyone builds against this commit.
2. **One file set per agent; no two agents touch the same file.** The lead merges.
3. **Every brief contains:** goal, files it may create or change (exhaustive list), files it must
   read, the types it builds on, the tests it must add and pass, the commands to run
   (`npm test`, `npx tsc --noEmit`, the relevant Playwright file with `--project=phone-375`),
   and "Do not change shared types; ask the lead in your final report instead."
4. **The lead checks by running**, not by reading summaries: tests, build, screenshots at 375 px
   and desktop, and plays at least 10 puzzles and 2 opening lines in the browser.
5. Each stage ends like every stage: PROGRESS.md, push, PR update, under 10 lines to the user.

### Shared types

```ts
// src/train/types.ts
/** One puzzle as stored in a chunk file. */
export interface PuzzleRow { id: string; fen: string; moves: string[]; rating: number; themes: string[] }
export interface PuzzleIndex { bucketSize: 50; buckets: Record<number, number> } // bucket start → chunk count
export interface Glicko { rating: number; rd: number; vol: number; updatedAt: number }
export interface PuzzleState { me: Glicko; seen: Record<string, string[]>; played: number } // chunk key → seen ids
export interface PuzzleOutcome { puzzle: PuzzleRow; solved: boolean; before: number; after: number }

export interface Schedule { box: 0 | 1 | 2 | 3 | 4 | 5; dueAt: number; seen: number }
export interface OpeningNode { uci: string; san: string; name?: string; children: OpeningNode[] }
export interface OpeningTree { id: string; name: string; color: Color; idea: string; keyIdeas: string[]; root: OpeningNode[] }
export interface OpeningState { current?: string; positions: Record<string, Schedule>; learnedLines: Record<string, number> }
```

### Agent split

| Stage | Agent (sonnet) | Owns | Tests |
|---|---|---|---|
| 7 | **PuzzleData** | `scripts/build-puzzles.ts`, `src/train/puzzleSource.ts` (index, chunk fetch + IDB cache, prefetch, pick next unseen), `licenses/lichess-puzzles.md` | script on a 2,000-row sample CSV fixture: filters, buckets, chunk sizes; picker never repeats, stays near rating |
| 7 | **Rating** | `src/train/glicko.ts`, `src/train/puzzleRules.ts` (auto first move, solution check, any-mate rule) | Glicko-2 reference examples; rules on 10 fixture puzzles |
| 7 | **PuzzleUI** | `src/ui/train/PuzzleScreen.tsx`, `src/ui/train/TrainScreen.tsx`, CSS block `/* train */` in `styles.css`, `e2e/puzzles.spec.ts` (with fixture chunks) | e2e: solve, fail, retry, show solution, rating change shown; fits 375 px |
| 8 | **OpeningData** | `src/train/openings/catalogue.ts`, `scripts/build-opening-trees.ts`, `src/train/openingTree.ts` | trees built from TSV fixtures; engine check cuts bad lines; "you play this" detection |
| 8 | **Schedule** | `src/train/schedule.ts`, `src/train/openingDrill.ts` (line order, due positions, 3 new lines per day) | box moves, due today, branch choice |
| 8 | **OpeningUI** | `src/ui/train/OpeningScreen.tsx`, `src/ui/train/OpeningList.tsx`, CSS block `/* openings */`, `e2e/openings.spec.ts` | e2e: choose, learn a line, practise, wrong move resets; fits 375 px |
| each | **Reviewer** | none (read-only), report only | tries to break the stage against this plan |

The lead runs the two data scripts (they need the network and the engine), commits their
output, wires everything into the app, and does the final checks.
