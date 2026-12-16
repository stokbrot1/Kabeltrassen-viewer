# Calibration games

Each file in `games/` is one game that chess.com reviewed. The app's scoring is compared
against chess.com's numbers so the formulas can be tuned. Results: `RESULTS.md`.

## Add a game (on the phone, in GitHub's web editor)

1. Open `games/001-reference.md`, tap the copy button (⧉) to copy its text.
2. Go back to `games/`, tap **Add file → Create new file**. Name it like `002-something.md`.
3. Paste, then replace the PGN and the numbers. Commit.

The file looks like this:

````
# Any title you like

```
[Event "..."]
... paste the whole PGN here, between the two ``` lines ...
```

accuracy: 91.6 80.6
brilliant: 1 0
great: 2 0
best: 10 8
excellent: - -
good: - -
book: - -
inaccuracy: - -
mistake: 1 3
miss: 0 0
blunder: 0 1
forced: - -
game rating: 1450 1250

labels:
````

Rules (everything else in the file is ignored, so notes are fine):

- **First number White, second number Black**, separated by a space.
- Type a **dash `-`** for a row you did not see (for example rows that were not expanded).
- A comma works as decimal point (`91,6`), a `%` sign is ignored.
- Get the PGN from chess.com: game → Share → PGN → Copy.

### Labels of single moves (optional)

After `labels:` write one word per move, in order, White and Black alternating, on as many
lines as you like. Move numbers and move names are ignored, so either of these works:

```
labels:
book book book book best excellent good best
```

```
labels:
1. d4 book d5 book
2. Bf4 book Nc6 good
```

Words: `brilliant great best excellent good book inaccuracy mistake miss blunder forced`,
short forms `br gr be ex go bk in mi ms bl fo`, and `-` or `?` for a move you did not check.
With labels, `RESULTS.md` also shows how often single labels match and a confusion table.

## Run it (lead session, not on the phone)

```
npx tsx scripts/calibrate.ts                  # both modes, writes RESULTS.md
npx tsx scripts/calibrate.ts --nodes 1000000  # every position at 1M nodes
npx tsx scripts/calibrate.ts --pipeline       # like the app: pass 1 at 100k, pass 2 at 1.5M
npx tsx scripts/calibrate.ts --set winChance.kLow=0.0027 --set great.minGap=0.08   # try values
npx tsx scripts/calibrate.ts --moves          # also print every move
```

Engine results are cached in `cache/<game>-<nodes>.json` (one entry per position, MultiPV 2),
so only new games need the engine. Delete a cache file to re-search. `--set` runs do not write
`RESULTS.md`. All thresholds live in `src/scoring/config.ts`.

## Findings so far (one game, so nothing is proven)

- Accuracy is within 3 points for both players in both modes (see `RESULTS.md`).
- **Black's 3 mistakes vs our 1–2.** Black's losses near the Mistake line (0.10) are
  11...Ne4 (0.100 at 1M nodes, 0.121 at 1.5M), 25...Qxa7 (allows mate in 1: 0.119) and
  18...Qa8 (0.072–0.076). Ne4 sits exactly on the boundary, so search depth decides it.
  Qxa7 counts as a mistake only because a forced mate is treated as fully decided (the curve's
  plateau), not as +10 pawns: with a 1000 cp clamp at k = 0.0025 it lost just 0.068.
  Qa8 was played when Black was already lost (0.20 → 0.12): a flat curve squeezes losses in
  lost positions, so chess.com's curve is probably steeper there, or rating-dependent in another
  way. Per-move labels from chess.com for this game would settle which three moves it means.
- White's Great 1 vs 2: the candidates are 19.Qxd4 (alternative 0.075 worse, below the 0.10
  start value) and two recaptures (11.exf4, 13.Bxf3), which the rules exclude.
- No rule was changed to fit this game. More games are needed before tuning further.

## Later: accuracy from the chess.com API

chess.com's API returns its accuracy for games that were reviewed there. Up to 50 such games
from both accounts will be collected later to tune the win-chance curve (70% for tuning,
30% held back for testing). Those give accuracy only, not labels; labels still come from the
files here.

## Opening data

Book moves use the lichess-org/chess-openings data (CC0), see `src/scoring/OPENINGS-LICENSE.md`.
