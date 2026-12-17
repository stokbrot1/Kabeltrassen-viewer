# Brotboard: chess.com game review

A personal app that reviews chess.com games like chess.com's Game Review, running Stockfish in
the browser. Specification: [`SPEC.md`](SPEC.md). Status: [`PROGRESS.md`](PROGRESS.md).

**Live: https://kibitz.stokbrot.workers.dev** (stage 6: phone and desktop). Enter a chess.com username
and the newest game is reviewed; tap a game in Games, paste a PGN, or share one to the app.
Reviews are stored on the device and open offline. The check page (API access, engine speed) is at `/#check`.

### Install on Android
1. Open the live URL in Chrome.
2. Menu (⋮) → **Add to Home screen** / **Install app**.
3. Open Brotboard from the home screen. It now appears in Android's share sheet: share a PGN or a
   chess.com game link from the chess.com app to Brotboard to review it.

Measured on a Samsung Galaxy S22+ (`/#check`): chess.com API answers in 41–61 ms directly from the
page (no proxy needed); 10 positions in 7.3 s with 4 engines, which estimates about 15 s for the
fast pass of a 40-move game.

### Install on a computer (Chrome extension)
1. Open the live URL in Chrome → account menu → **Set up sharing** → **Download the extension**
   (or https://kibitz.stokbrot.workers.dev/kibitz-extension.zip) and unzip it.
2. **chrome://extensions** → switch on **Developer mode** → **Load unpacked** → pick the folder.
3. On a finished chess.com game, click **Review** (next to Game Review, in the Share dialog, or
   the floating button bottom-right). Brotboard opens in a new tab and starts the review.

The extension was tested against stand-in pages only: chess.com itself could not be opened from
the build machine. If chess.com changes its page, the floating button still works; if no game is
found, it says so and points to Paste.

## Reference game: ours vs chess.com

The reference game (`src/shared/fixtures/referenceGame.ts`) through the app's own pipeline:
pass 1 at 100,000 nodes for every position, pass 2 at 1,500,000 nodes for 26 key positions
(Stockfish 19 lite, MultiPV 2, hash cleared before every position, so results repeat exactly;
the browser gives the same numbers as `npx tsx scripts/reference-check.ts`).

| | White ours | White chess.com | Black ours | Black chess.com |
|---|---|---|---|---|
| Accuracy | 91.9 | 91.6 (+0.3) | 79.0 | 80.6 (−1.6) |
| Brilliant | 1 | 1 | 0 | 0 |
| Great | 1 | 2 | 0 | 0 |
| Best | 7 | 10 | 9 | 8 |
| Excellent | 9 | – | 8 | – |
| Good | 5 | – | 2 | – |
| Book | 2 | – | 1 | – |
| Inaccuracy | 0 | – | 3 | – |
| Mistake | 1 | 1 | 1 | 3 |
| Miss | 0 | 0 | 0 | 0 |
| Blunder | 0 | 0 | 1 | 1 |
| Forced | 0 | – | 0 | – |
| Game Rating | 1450 | 1450 | 1250 | 1250 |
| Sum of counts / moves | 26 / 26 | | 25 / 25 | |

– = row chess.com showed collapsed. Accuracy is within 3 points for both players; known label
counts match in 8 of 12 cells. Best/Great are low for White, Black's Mistakes are 1 vs 3. This is one game: it is not tuned further until more calibration games exist
(`calibration/README.md`, results in `calibration/RESULTS.md`).

First full report for this 26-move game in headless Chromium on a 4-core cloud machine: 5.1 s with
3 engines, 6.0 s with 2 (phone setting). Not yet measured on a real phone.

## Calibration (accuracy vs chess.com, 50 API games)

35 train / 15 test games (index mod 10 in 2, 5, 8 is test), 100 player sides; numbers are mean absolute
accuracy difference / bias (ours − chess.com) / correlation. Tuned only on train: `winChance.kLow`
0.0025 → 0.0035, `gameAccuracy.weightMax` 12 → 6.

| | Train before | Train after | Test before | Test after |
|---|---|---|---|---|
| All | 6.39 / +3.49 / 0.846 | 5.84 / +1.85 / 0.859 | 7.19 / +4.20 / 0.789 | 6.47 / +2.00 / 0.801 |
| julian_nds | 8.98 / +6.97 | 7.11 / +4.21 | 13.65 / +13.65 | 10.98 / +10.98 |
| stokbrot | 6.52 / +3.56 | 7.01 / +1.14 | 6.65 / −0.30 | 7.26 / −4.71 |
| magnuscarlsen | 3.42 / −0.40 | 3.19 / +0.05 | 1.28 / −0.75 | 1.17 / −0.28 |

Only 36% of sides are within 3 points; rated < 1000: 7.7 MAD, rated ≥ 3000: 2.5 MAD. Stokbrot's
test sides got slightly worse (6.65 → 7.26). chess.com's game rating is not in the API, so it was
not calibrated. Label counts exist only for the reference game (8 of 12 known cells match).
Full tables and the worst games: `calibration/RESULTS.md`.

```
npx tsx scripts/calibrate.ts --api            # score the 50 games (engine runs only for uncached positions)
npx tsx scripts/calibrate.ts --api --tune     # coordinate search on train only (--free ignores the reference limit)
npx tsx scripts/calibrate.ts --api --set winChance.kLow=0.003
```

## Deployment

Cloudflare Pages, connected to this repository: build command `npm run build`, output folder
`dist`. Pushing to `main` rebuilds and updates https://kibitz.stokbrot.workers.dev by itself; other
branches get a preview link. The installed app updates on its next start (service worker with
`autoUpdate`).

The app is only static files (no server code), so any web server can host it:
see [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md).

## Development

```sh
npm ci
npm run dev        # http://localhost:5173
npm test           # unit tests
npm run test:e2e   # browser tests
npm run build      # production build into dist/
```

## Licences

- The chess engine is [Stockfish](https://github.com/official-stockfish/Stockfish), via
  [Stockfish.js](https://github.com/nmrugg/stockfish.js) (npm package `stockfish` 19.0.2), licensed
  **GPL-3.0**. Its licence is in [`licenses/stockfish-COPYING.txt`](licenses/stockfish-COPYING.txt) and is
  served next to the engine at `/engine/Copying.txt`. Source code:
  https://github.com/nmrugg/stockfish.js and https://github.com/official-stockfish/Stockfish.
- Puzzles: a selection of about 150,000 from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0), see [`licenses/lichess-puzzles.md`](licenses/lichess-puzzles.md). Rebuild with `npx tsx scripts/build-puzzles.ts <lichess_db_puzzle.csv.zst>` (output is committed).
- Chess pieces: the "california" set by Jerry S. (CC BY-NC-SA 4.0), unmodified, see [`licenses/pieces-california.md`](licenses/pieces-california.md).
- [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause), [react-chessboard](https://github.com/Clariity/react-chessboard) (MIT).
- This app is not affiliated with chess.com. It uses only chess.com's public API.
