# Kibitz: chess.com game review

A personal app that reviews chess.com games like chess.com's Game Review, running Stockfish in
the browser. Specification: [`SPEC.md`](SPEC.md). Status: [`PROGRESS.md`](PROGRESS.md).

**Current stage: 1 (foundation and API check).** The live page is a check page that tests the
chess.com API from your device, measures how long chess.com takes to publish a finished game,
and measures engine speed.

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
