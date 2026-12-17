# Plan: training (stages 7–9)

Status: **planned, not started.** The user asked for an opening trainer and puzzles (Dec 17), and
asked for one more feature that chess.com sells and that helps players improve. Build nothing
until the user says which stages to start.

The user's top priority: **the app stays clear and minimal.** Every rule below follows from that.

## Product rules

- **One new entry point.** A "Train" button in the app header (icon + short word), next to the
  account picture. No tab bar, no new menu.
- **The Train screen has at most three tiles**: Puzzles, Openings, and (stage 9) "Your focus".
  Each tile shows one number: how many items are due today. One tap starts training.
- **Train from the user's own games first.** No content the user did not play is needed to start;
  the general puzzle pack is a fallback when nothing is due.
- **Trainer screens reuse the review screen's parts**: `ReviewBoard`, the move card, the
  bottom button row, sounds and label icons. No new visual language.
- **No settings.** Difficulty, schedule and repertoire are derived automatically. The only
  controls: "Skip", "Show solution", "Next".
- **No streaks, badges, leaderboards, timers or notifications.**
- **Everything stays on the device** (IndexedDB), like games and reports. No backend.
- Max taps from app open to the first puzzle: 2.

## Spaced repetition (shared by stages 7 and 8)

One small module, `src/train/schedule.ts`, used by both trainers. Leitner boxes:

| Box | Due again after |
|---|---|
| 0 | same session (re-asked after 3 other items) |
| 1 | 1 day |
| 2 | 3 days |
| 3 | 7 days |
| 4 | 21 days |
| 5 | 60 days, then stays |

- Solved on the first try → box + 1. Wrong or "Show solution" → box 0.
- "Due today" = `dueAt <= end of today (local time)`.
- Pure functions, `now` injected, fully unit-tested.

## Stage 7: Puzzles

### 7a. My mistakes (the core)

A puzzle is made from every reviewed position where **I** (one of my accounts) played a move
labelled Mistake, Miss or Blunder, **and** the best move is clearly the only good move:

- Line 1 and line 2 of the stored MultiPV-2 search differ by at least
  `PUZZLE_UNIQUE_GAP` (start: 0.15 expected points, from White's perspective converted to the
  mover's). Thresholds go in `src/scoring/config.ts`.
- Skip positions where line 1 is only a small edge (`expectedAfterBest` < 0.6 for the mover)
  unless the played move threw away a winning position (`expectedBefore` ≥ 0.75).
- Solution = the first move of line 1. Accept any move whose expected points are within 0.03 of
  line 1 (so two equally winning moves both count).
- Follow-up: if line 1's reply is forced (only one legal reply, or line 1 is mate in ≤ 3), the
  opponent's reply is played automatically and the next move is asked too, up to 3 of my moves.
- The puzzle text after solving reuses `explainMove` ("Nxe5 wins a pawn because …") and shows
  "From your game vs <opponent>, <date>" with one tap to open that game's review at that move.

Puzzles are created when a report is complete (pass 2 finished), from data already stored.
No new engine work is needed for reviewed games.

**More puzzles from unreviewed games:** when the Train screen is open, and fewer than 10 puzzles
are due, analyse the most recent unreviewed games of my accounts in the background (pool,
lowest priority, cancelled when leaving the screen). Each finished game becomes a normal
reviewed game too.

### 7b. Puzzle pack (fallback)

- Source: the Lichess puzzle database (`database.lichess.org`, **CC0**). Keep its licence note
  in `licenses/` and the README.
- Build-time script `scripts/build-puzzles.ts` picks about 3,000 puzzles: rating 500–2200,
  popularity ≥ 80, at least 1,000 plays, spread evenly over rating bands and themes. Output a
  compact JSON (`public/puzzles/pack.json`, FEN + UCI moves + rating + one theme), lazy-loaded
  only when the pack is first used and cached by the service worker.
- This session's network does not allow `database.lichess.org`. When stage 7 starts, the lead
  proposes adding that host with `update_environment` (the user approves a prompt). Never ask the
  user to download anything.
- My puzzle rating: simple Elo (K = 32 for the first 30 puzzles, then 16), starting at my
  highest chess.com rapid/blitz rating. The pack serves puzzles within ±150 of it.
- Pack puzzles are not scheduled; missed ones are added to the schedule like my own.

### Screen

Train → Puzzles: the board from the side to move, one line above it ("Find the best move for
White" / "Your move was ?? — find better"), the move card after solving, bottom row
`Show solution · Next`. Order: due "my mistakes" first, then pack puzzles.

## Stage 8: Opening trainer

### Repertoire (derived, never edited)

For each colour, from all my games (no analysis needed for this step):

- Build a tree of positions (EPD keys, like `src/scoring/book.ts`) up to ply 16, counting how
  often each move was played by me and by opponents.
- **My move** in a position = the move I played most often there, if played at least twice.
- **Correction:** if my move there was labelled Inaccuracy, Mistake, Miss or Blunder in any
  reviewed game, the move to learn is the engine's best move from that report (or the most
  common book move from `openings.json` if the position is book). The card says once:
  "You usually play h3 here. Better: Nf3 — …".
- **Opponent moves** = the replies my opponents actually played, at least twice.
- A line ends when I left book, at ply 16, or when no opponent reply was seen twice.

### Drill

- The trainer plays the opponent's moves (weighted by how often they were played), I play mine.
- Each of my positions is one scheduled item (shared Leitner schedule). A line is drilled from
  the start until the first due position, so the context is always there.
- Wrong move: the piece goes back, the correct move is shown as an arrow, the item drops to
  box 0. Book moves show the opening name (already in `openings.json`).

### Screen

Train → Openings: two small chips "White · Black" at the top (the only control), the board,
the opening name above it, bottom row `Show move · Next line`.

## Stage 9 (proposal): "Your focus" — the paid feature worth having

chess.com sells **Insights** (where you lose games) together with unlimited reviews and puzzles.
Unlimited reviews are done; stages 7–8 cover puzzles and openings. What is still missing for
improving is knowing **what to work on**. A statistics dashboard is against the spec and against
"minimal", so this is the small version:

- One tile on the Train screen with **at most three findings**, each one sentence, each with
  one button that starts the matching training. Examples:
  - "Most of your blunders happen with under 30 s on the clock." → no button (advice only)
  - "You lose 64 % of games after 1.e4 c5 as White." → drills that line in the opening trainer
  - "You often miss forks." → puzzles with the theme *fork* (pack) and my missed forks
- Findings come from reviewed games only, need at least 20 reviewed games, and are recomputed
  when a report completes. Each finding needs a minimum sample (thresholds in config) so no
  sentence is built on 3 games.
- Candidate findings (pure functions, unit-tested): phase of blunders (opening/middlegame/
  endgame by ply and material), time trouble (clock data), opening results per line, missed
  tactics by motif (simple detectors: fork, pin, hanging piece, back rank, using chess.js),
  accuracy when ahead vs. behind ("You let winning positions slip").

The user decides whether stage 9 is built.

## Spec changes (lead does them when a stage starts)

- `SPEC.md` rules: "no puzzles" becomes "puzzles and the opening trainer only as in
  PLAN-TRAINING.md". "No statistics dashboard" stays.
- `CLAUDE.md` "Rules": same change; add `src/train/` to the layout.

## Build with Sonnet subagents

The lead (this session's model) writes the shared types and the schedule, then hands out
exactly scoped work. Subagents run with `model: "sonnet"`. Rules:

1. **Lead first, alone:** add `src/train/types.ts` (types below), `src/train/schedule.ts` + tests,
   the repo additions (new IndexedDB stores `puzzles`, `trainItems`, `trainMeta`, with a version
   bump and a migration test), the Train button and an empty Train screen with tiles. Commit.
   Everyone builds against this commit.
2. **One file set per agent; no two agents touch the same file.** The lead merges.
3. **Every brief contains:** goal, files it may create or change (exhaustive list), files it must
   read, the types it builds on, the tests it must add and pass, the commands to run
   (`npm test`, `npx tsc --noEmit`, the relevant Playwright file with `--project=phone-375`),
   and "Do not change shared types; ask the lead in your final report instead."
4. **The lead checks by running**, not by reading summaries: tests, build, screenshots at 375 px
   and desktop, and plays at least 5 puzzles / 2 opening lines in the browser.
5. Each stage ends like every stage: PROGRESS.md, push, PR update, under 10 lines to the user.

### Shared types (stage 7 start)

```ts
// src/train/types.ts
export type TrainKind = 'mistake' | 'pack' | 'opening';
export interface Schedule { box: 0 | 1 | 2 | 3 | 4 | 5; dueAt: number; seen: number; lastResult?: 'ok' | 'fail' }
export interface Puzzle {
  id: string;                 // `${gameId}#${ply}` or `pack:${lichessId}`
  kind: 'mistake' | 'pack';
  fen: string;                // position before my move
  solution: string[];         // UCI, my moves and forced replies alternating
  accept?: string[][];        // per my move: extra UCI moves that also count
  rating?: number;            // pack only
  theme?: string;             // pack only
  source?: { gameId: string; ply: number; playedSan: string; label: Label };
  schedule: Schedule;
}
export interface OpeningItem {
  id: string;                 // `${color}:${epdKey}`
  color: Color;
  line: string[];             // UCI from the start position to this position
  answer: string;             // UCI to learn
  usual?: string;             // what I usually play, when it differs
  openingName?: string;
  schedule: Schedule;
}
```

### Agent split

| Stage | Agent (sonnet) | Owns | Tests |
|---|---|---|---|
| 7 | **PuzzleGen** | `src/train/puzzleGen.ts`, `src/train/rating.ts` + tests | unit tests on the reference report: puzzle count, uniqueness gap, forced follow-ups, accepted alternatives |
| 7 | **PuzzlePack** | `scripts/build-puzzles.ts`, `src/train/pack.ts`, `licenses/lichess-puzzles.md` + tests | script output size < 400 KB, rating spread, loader caches |
| 7 | **PuzzleUI** | `src/ui/train/PuzzleScreen.tsx`, `src/ui/train/TrainScreen.tsx`, CSS block `/* train */` in `styles.css`, `e2e/puzzles.spec.ts` | e2e: solve, fail, show solution, open source game; fits 375 px |
| 8 | **Repertoire** | `src/train/repertoire.ts` + tests | tree from fixture games, corrections from reports, min-count rules |
| 8 | **OpeningUI** | `src/ui/train/OpeningScreen.tsx`, CSS block `/* openings */`, `e2e/openings.spec.ts` | e2e: play a line, wrong move resets, colour chips |
| 9 | **Insights** | `src/train/insights.ts`, `src/train/motifs.ts` + tests | each finding with fixture data, minimum samples respected |
| each | **Reviewer** | none (read-only), report only | tries to break the stage against this plan |

The lead wires everything together: the core/library hooks, the scheduler calls when a report
completes, the background analysis on the Train screen, and the final checks.
