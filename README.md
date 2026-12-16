# Kibitz: chess.com game review

A personal app that reviews chess.com games like chess.com's Game Review, running Stockfish in
the browser. Specification: [`SPEC.md`](SPEC.md). Status: [`PROGRESS.md`](PROGRESS.md).

**Current stage: 2 (paste a game, get the summary).** Tap Paste with a chess.com PGN on the
clipboard: the game is analysed in the browser and the Summary fills in. The stage 1 check page
(API access, publish delay, engine speed) is at `/#check`.

## Reference game: ours vs chess.com

The reference game (`src/shared/fixtures/referenceGame.ts`) through the app's own pipeline:
pass 1 at 100,000 nodes for every position, pass 2 at 1,500,000 nodes for 30 key positions
(Stockfish 19 lite, MultiPV 2, hash cleared before every position, so results repeat exactly;
the browser gives the same numbers as `npx tsx scripts/reference-check.ts`).

| | White ours | White chess.com | Black ours | Black chess.com |
|---|---|---|---|---|
| Accuracy | 94.2 | 91.6 (+2.6) | 79.4 | 80.6 (−1.2) |
| Brilliant | 1 | 1 | 0 | 0 |
| Great | 1 | 2 | 0 | 0 |
| Best | 7 | 10 | 9 | 8 |
| Excellent | 11 | – | 9 | – |
| Good | 3 | – | 2 | – |
| Book | 2 | – | 1 | – |
| Inaccuracy | 0 | – | 1 | – |
| Mistake | 1 | 1 | 2 | 3 |
| Miss | 0 | 0 | 0 | 0 |
| Blunder | 0 | 0 | 1 | 1 |
| Forced | 0 | – | 0 | – |
| Game Rating | 1500 | 1450 | 1250 | 1250 |
| Sum of counts / moves | 26 / 26 | | 25 / 25 | |

– = row chess.com showed collapsed. Accuracy is within 3 points for both players; known label
counts match in 8 of 12 cells. White's accuracy is close to the limit, and Best/Great are low for
White. This is one game: it is not tuned further until more calibration games exist
(`calibration/README.md`, results in `calibration/RESULTS.md`).

First full report for this 26-move game in headless Chromium on a 4-core cloud machine: 5.1 s with
3 engines, 6.0 s with 2 (phone setting). Not yet measured on a real phone.

## Deployment

Cloudflare Pages, connected to this repository: build command `npm run build`, output folder
`dist`. Pushing to `main` updates the live app; pull requests get a preview link.
The live URL and phone install steps are added here once the first deploy is confirmed.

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
- [chess.js](https://github.com/jhlywa/chess.js) (BSD-2-Clause), [react-chessboard](https://github.com/Clariity/react-chessboard) (MIT).
- This app is not affiliated with chess.com. It uses only chess.com's public API.
