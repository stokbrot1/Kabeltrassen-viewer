# Chess game review app: full specification

There is nothing to fill in. Usernames are entered inside the app, never in the code. My phone is Android; the app must work there and on desktop. Make decisions yourself and note them in `DECISIONS.md`.

**Build only one stage at a time.** The stages are in "Build stages" below. Everything else in this file describes the finished app.

## What I want

I play on chess.com. After a game I want a full game review like chess.com's, in as few taps as possible. Existing tools are cluttered and push payments, so simplicity matters as much as analysis quality.

This is for one person: me, with two chess.com accounts. No logins, payments, ads, tracking, tutorials or marketing page. It should still feel like a finished app, not a developer tool.

**Main flow:** I finish a game, open the app, and my newest game is already loading and being analysed. No button press needed. Or I tap Share on chess.com and send the game straight to the app. Maximum 3 taps on my phone, 1 click on desktop.

## Screens

Build the first-open step, the account menu and the three main screens. Nothing else.

**First open**

- One clean screen: app name, one field "Your chess.com username", one button
- Check the name with chess.com, show the profile picture and rating so I can see it is me, then go straight to my newest game
- This appears only until the first account is added. A shared or pasted game must open even before that

**Account menu (profile picture at the top of the Summary and Games screens)**

- Works like switching accounts in any good phone app: tap the picture, see my accounts with picture, name and rating, tap one to switch
- "All accounts" is the first choice and the default: it opens the newest game from any of my accounts
- "Add account" uses the same simple step as first open. I can add or remove accounts at any time
- The app remembers accounts and the last choice on this device

**1. Summary (opens by default with my newest game, or the game I just shared)**

`summary.jpg` in this repository is a screenshot of chess.com's summary. Use it as a reference for what it contains and in what order. Two columns, White left and Black right, with the row name on the left and the label icon between the two numbers:

- Players: picture, name, and a clear highlight on the winner
- Accuracy for both, one decimal, in large boxes
- Move counts for both, each row with its own coloured icon: Brilliant `!!`, Great `!`, Best (star), Mistake `?`, Miss (cross), Blunder `??`
- A small arrow expands the remaining rows: Excellent, Good, Inaccuracy `?!`, Book, Forced
- Game Rating: the estimated playing strength of each player in this game
- One large "Start Review" button at the bottom

It must fit on one phone screen without scrolling while collapsed. Numbers fill in as analysis runs, with a thin progress line. Tapping a count opens the review at the first move with that label. Leave out chess.com's "Skills" row. The counts of all rows, including expanded ones, must add up to the moves each player made.

**2. Review (after "Start Review")**

- Board from my side, based on which of my accounts played. If both did, use the selected account, or White under All. If neither did, use White
- Eval bar, player names and ratings, and clocks when the data has them
- Eval graph; tapping it jumps to that move
- Move list with labels
- Label icon on the destination square, plus a best-move arrow
- One or two plain sentences per move: what went wrong, what was better and why
- Previous and next: arrow keys on desktop, large thumb-reach buttons on mobile
- "Next key moment" button that jumps between mistakes, misses, blunders, great and brilliant moves
- Retry: on a mistake, let me find the better move on the board
- Free exploration: drag any piece to try a line with live engine evaluation, then one tap back to the game
- "Go deeper" button that re-analyses the current position with a much larger budget

**3. Games**

- My recent games for the selected account, newest first, with the account used (under All), opponent, result, time control, date, and accuracy if already reviewed
- One "Paste" button that reads the clipboard

Follow chess.com's review flow and label names so it feels familiar. Use your own visual design and openly licensed pieces, icons and sounds. Do not copy chess.com's logo, artwork, piece sets or sound files.

## Stack

- React, TypeScript (strict), Vite, installable PWA
- `chess.js` for rules, `react-chessboard` for the board
- `stockfish` npm package (v19) in Web Workers
- IndexedDB for finished reviews; a reviewed game must reopen instantly and offline
- Vitest and Playwright
- No backend, unless the import check below proves one is needed

## Known facts (checked December 2026)

- `stockfish` 19.0.2 ships `stockfish-19-lite-single` (about 1.8 MB, needs no special headers) and a full version (about 99 MB). Use lite-single. The full one is too heavy for phones, and it exceeds Cloudflare Pages' limit of 25 MiB per file.
- Benchmark of lite-single in Node on one ordinary cloud CPU core, MultiPV 2, 33 positions: 100,000 nodes per position took 5 s in total (median depth 14); 400,000 nodes took 20 s (median depth 17).
- Monthly games: `https://api.chess.com/pub/player/{username}/games/{YYYY}/{MM}`. No key needed. Fields include `pgn`, `url`, `end_time`, `rules`, `time_control`, and `accuracies` when chess.com has already reviewed the game.
- Profile with picture: `https://api.chess.com/pub/player/{username}`. Ratings: the same address plus `/stats`.
- Send API requests one at a time. Parallel requests can return 429.
- The docs say data may refresh only every 12 to 24 hours. Some developers report it is much faster. Treat this as unknown until measured.

## API check (stage 1)

Find out:

1. Can a browser on another origin call the API, or does CORS block it? Test this from the deployed page on my phone, not only from the cloud session, and show the result on the page. If blocked, add one minimal Cloudflare Worker that proxies only the three player endpoints listed above, read-only, for valid chess.com usernames and only from my app's origin.
2. How long after a game ends does it appear? Put this on the stage 1 test page: I enter my username, finish a game and tap Start; the page checks once a minute and shows how long it took. I report the number. Do not wait for it inside the session.
If the API delay is usually over 2 minutes, present sharing as the main route in the app and tell me.

Already known: chess.com's share gives me the full PGN, as in the reference game below. It has players, ratings, result, date and moves, but no game link, no clock times and no opening name.

## Importing games

- On open and whenever the app regains focus, fetch the current month for every saved account, one after the other, whichever is selected. Also fetch the previous month when the current one is empty or it is the first two days of a month.
- Match usernames case-insensitively. Store each game once by its `url`, even if two of my accounts played in it.
- If one account fails to load, still show the others and name the one that failed.
- If the newest game is already reviewed, show it and keep checking quietly every 20 seconds for 3 minutes, alternating between the accounts in view. Switch to a new game when it arrives, unless I have started interacting.
- Only import finished games. Never analyse a game in progress.
- Support standard chess only. For other variants, show a short message.

## Sharing from chess.com to the app

This is a main feature, not a fallback. After sharing, the app opens with that game and starts the review immediately.

- **Android:** register the installed PWA as a share target so it appears in the normal share menu with its own icon. Use a POST share target handled by the service worker, and accept text, links and `.pgn` files.
- **Desktop:** a small Manifest V3 browser extension that adds a "Review" button with the app's icon in two places on chess.com: the game-over screen and the share menu. One click opens the review. Inspect the real page rather than guessing selectors, and fail with a clear message if the page changes.
- **Every device:** a "Paste" button that reads the clipboard and accepts a PGN or a game link.

Rules for all routes:

- If a PGN arrives, use it directly and start at once. This is the normal case and has no API delay.
- A shared PGN has no game ID. Recognise the same game from the API by players, date, result and moves, merge the two, and add clocks and the link later. Never list it twice.
- If neither player is one of my saved accounts, still review it.
- If only a link arrives, match the game ID against the `url` field in the monthly API data of my saved accounts. If it is not there yet, show "Waiting for chess.com to publish this game", check every 20 seconds, and offer Paste. If no account is saved, ask for the username first.
- If something unusable arrives, such as an image, say so in one sentence and offer Paste.
- Do not depend on undocumented chess.com endpoints.
- A short "Set up sharing" page, opened from the account menu, shows only the steps for the device I am using.
- The extension passes data in the URL fragment (`#pgn=` or `#game=`), not the query string.

## It should feel finished

- Give the app a short original name, its own icon, a splash screen and a proper installed full-screen look. Nothing should look like a template or a default component library.
- Dark theme by default, light theme following the device setting.
- Smooth piece movement, instant response to taps, move sounds with a mute button on the review screen, and no layout jumps while results arrive.
- Design the loading, empty, offline and error states as carefully as the main screen. Never show raw errors, technical terms or engine settings.
- Touch targets at least 44 px, and respect the notch and home bar.
- Before calling it done, take screenshots of every screen and state at phone and desktop size, review them critically and fix what looks unfinished.

## Analysis engine

- Run a worker pool: `min(4, hardwareConcurrency - 1)`, at least 1. Use 1 or 2 on phones.
- **Pass 1:** every position, MultiPV 2, about 100,000 nodes. Show the report as results arrive.
- **Pass 2:** re-run key positions at 1 to 2 million nodes: expected points loss of 0.05 or more, candidate Brilliant, Great and Miss moves, and close calls near a label boundary. Update labels quietly.
- Limit by nodes, not time, so results are repeatable across devices.
- Evaluate each position once. The evaluation after move N is the evaluation before move N+1.
- Stockfish reports scores from the side to move. Convert to one perspective in a single place and test it.
- Handle mate scores, checkmate, stalemate, draws and positions with one legal move explicitly.
- Cancel running work when I switch games. Keep the interface responsive throughout.

## Scoring

**Win chance (starting formula, from Lichess):**

`win% = 50 + 50 * (2 / (1 + exp(-0.00368208 * centipawns)) - 1)`

Expected points = win% / 100. Chess.com also adjusts for player rating but does not publish that formula, so make the curve a function of rating with parameters you can tune.

**Labels by expected points lost (chess.com's published cutoffs):**

| Label | Loss |
|---|---|
| Best | 0.00 |
| Excellent | up to 0.02 |
| Good | 0.02 to 0.05 |
| Inaccuracy | 0.05 to 0.10 |
| Mistake | 0.10 to 0.20 |
| Blunder | 0.20 or more |

If the played move is the engine's first choice, it is Best regardless of search noise.

**Special labels.** Chess.com describes these only in words, so the numbers below are starting values to tune:

- **Brilliant:** best or nearly best (loss up to 0.02) and a real piece sacrifice. My position is not bad afterwards (at least 0.50), and I was not already completely winning without it (second-best line below 0.95). Verify the sacrifice with static exchange evaluation, not just "a piece is attacked". Be more generous at lower ratings.
- **Great:** the best move, and critical to the result: the only good move, or one that turns losing into equal or equal into winning. Start with the second-best line losing at least 0.10. Exclude obvious recaptures and forced moves.
- **Miss:** the opponent just made a mistake or blunder, I could have reached a winning position, and my move left me equal or worse. If my move leaves me clearly losing, label it Blunder.
- **Book:** position is in a bundled openly licensed opening database. Show the opening name.
- **Forced:** only one legal move.

**Accuracy (starting formula, from Lichess):**

`move accuracy = 103.1668 * exp(-0.04354 * (win% before - win% after)) - 3.1669`, clamped to 0 to 100.

Game accuracy is the average of the volatility-weighted mean and the harmonic mean of move accuracies.

Keep all thresholds in one config file.

**Game Rating.** Chess.com does not publish its formula. Estimate it from the player's accuracy, average expected points lost and actual rating, then round to the nearest 50. Fit it to real examples. Two known points: rating 707 with accuracy 91.6 gave 1450, and rating 668 with accuracy 80.6 gave 1250. Two points are not enough for a reliable formula, so keep the model very simple until I add more.

## Reference game with chess.com's real result

Save this as the first calibration case and use it as the shared fixture:

```
[Event "stokbrot vs. fahadkhan1059"]
[Site "Chess.com"]
[Date "2026-12-05"]
[White "stokbrot"]
[Black "fahadkhan1059"]
[Result "1-0"]
[WhiteElo "707"]
[BlackElo "668"]
[TimeControl "600"]
[Termination "stokbrot won by checkmate"]

1. d4 d5 2. Bf4 Nc6 3. Nf3 Nf6 4. Nc3 Bg4 5. e3 e6 6. Be2 Bb4 7. O-O O-O 8. Nb5
Rc8 9. c3 Bd6 10. c4 Bxf4 11. exf4 Ne4 12. h3 Bxf3 13. Bxf3 dxc4 14. Bxe4 a6 15.
Nc3 Nxd4 16. Bxb7 Rb8 17. Bxa6 Rxb2 18. Bxc4 Qa8 19. Qxd4 Rd8 20. Nd5 exd5 21.
Qxb2 dxc4 22. Rad1 Re8 23. Rd7 c5 24. Qb5 c3 25. Ra7 Qxa7 26. Qxe8# 1-0
```

| | White | Black |
|---|---|---|
| Accuracy | 91.6 | 80.6 |
| Brilliant | 1 | 0 |
| Great | 2 | 0 |
| Best | 10 | 8 |
| Mistake | 1 | 3 |
| Miss | 0 | 0 |
| Blunder | 0 | 1 |
| Game Rating | 1450 | 1250 |

The other 12 White and 13 Black moves were in rows I did not expand.

I already ran this game through `stockfish-19-lite-single` at 1 million nodes per position with the formulas above:

| Curve constant | White accuracy | Black accuracy | White mistakes / blunders | Black mistakes / blunders |
|---|---|---|---|---|
| 0.00368 (Lichess) | 89.6 | 75.4 | 0 / 1 | 1 / 1 |
| 0.0030 | 91.2 | 78.0 | 1 / 0 | 1 / 1 |
| 0.0025 | 92.4 | 80.0 | 1 / 0 | 1 / 1 |
| chess.com | 91.6 | 80.6 | 1 / 0 | 3 / 1 |

- Start at 0.0025 for ratings around 700. A flatter curve at low ratings also fits chess.com's statement that winning chances depend on rating.
- The engine's first choice was played 13 times by White, exactly chess.com's Brilliant + Great + Best total (1 + 2 + 10). For Black it was 10 against chess.com's 8.
- Known gap: chess.com counts 3 Black mistakes and this method finds 1. Investigate, but do not bend the rules to fit a single game.
- Never hardcode anything for this game.

## Calibrating against chess.com

- My API data already contains chess.com's accuracy for games I reviewed there. Ask me for both usernames when you get here, collect up to 50 games and tune the accuracy curve to them. Hold back 30% for testing.
- For labels, create `calibration/README.md` with a simple format where I paste a PGN and type in the numbers from chess.com's summary screen, as in the reference game. Labels for single moves are optional. Tune against those when they exist.
- Report the measured results: average accuracy difference, percentage of matching labels, and a confusion table. Never claim it matches without numbers.
- Do not scrape chess.com's review pages.

## Move explanations

Generate them from engine facts, with no AI service: lost material, allowed mate, missed mate, hanging piece, missed fork, pin or skewer, missed winning capture, or a plain evaluation swing. State only what the engine line proves. If no reason is certain, write something like "Nf3 keeps the advantage" and show the line.

## Use subagents

You are the lead. Use subagents only for the current stage and only where work can really run in parallel. In stage 1, work alone: set up the repo and commit shared TypeScript types plus the reference game as a fixture. Everyone builds against those.

| Stage | Subagents |
|---|---|
| 1 | None |
| 2 | **Engine** (worker pool, two passes, cancellation, score conversion), **Scoring** (pure functions: win chance, labels, accuracy, Game Rating, calibration tool), **Interface** (Summary screen, built against the fixture) |
| 3 | **Interface** (Review screen), **Explanations** (text from engine facts) |
| 4 | **Import** (accounts, API client, polling, storage, shared games), **Interface** (first open, account menu, Games screen) |
| 5 | **Reviewer**: a fresh agent that wrote none of the code. It tests against "Done means" and tries to break the app |
| 6 | None |

Give every subagent its exact scope, the shared types and its own tests to pass. Do not let two agents edit the same files. You handle merging and check their work by running it, not by trusting their summaries.

## Build stages

At the start of every session, read `PROGRESS.md` first. At the end of every stage:

1. Run all tests and the production build, and fix what fails.
2. Check the result yourself in a real browser at 375 px and desktop width, if one is available in the session.
3. Update `PROGRESS.md`: what is finished, what is open, known problems, next step.
4. Push the branch and open a pull request.
5. Tell me in under 10 lines what to test on my phone. Then stop. Do not start the next stage until I say so.

### Stage 1: foundation and API check

- Vite, React, TypeScript, Vitest, Playwright, PWA basics, shared types, reference game fixture
- `npm run build` outputs to `dist`
- A `CLAUDE.md` with the commands, folder layout and rules from this file that every session needs
- One simple page that runs the API check above and analyses one position with Stockfish in a worker, showing the time it took on my phone
- **I test:** the page opens on my phone, the API result, the engine speed
- **Finished when:** the build deploys and we know whether the proxy Worker is needed

### Stage 2: paste a game, get the summary

- PGN parsing, engine pool with both passes, scoring, labels, accuracy, Game Rating
- Summary screen with all rows and icons, progress line, Paste button
- Comparison of the reference game with chess.com's result in the README
- **I test:** pasting two or three of my games and comparing them with chess.com
- **Finished when:** the reference game is within 3 points of accuracy for both players and all counts add up

### Stage 3: review screen

- Everything listed under "2. Review", including explanations, retry, free exploration and "Go deeper"
- **I test:** stepping through a full game with one thumb, and whether the explanations are true
- **Finished when:** every move has a label and a correct sentence, and stepping stays smooth during analysis

### Stage 4: accounts, games and Android sharing

- First open, account menu, Games screen, automatic import, storage and offline use
- Android share target for PGN text, links and `.pgn` files, plus the "Set up sharing" page
- The proxy Worker, only if stage 1 showed it is needed
- **I test:** both accounts, then Share on chess.com to the installed app. The app must be installed from the main address, so I merge first and test sharing there
- **Finished when:** a shared game opens and starts its review with no extra tap

### Stage 5: polish and independent review

- Everything under "It should feel finished"
- Calibration with the games I have collected in `calibration/`
- The Reviewer checks the whole app. Fix what it finds and have it check again
- **Finished when:** every item in "Done means" is ticked, except the desktop extension

### Stage 6: desktop extension (when I am home)

- The browser extension described under "Sharing", with steps to install it in Chrome
- **I test:** one finished game on my computer

## Deployment

Cloudflare Pages is connected to this GitHub repository. Pushing to `main` updates the live app, and pull requests get a preview link. Build command `npm run build`, output folder `dist`. Never ask for or store a Cloudflare password or token in the repository. If something must be set in Cloudflare, give me exact steps I can do on my phone.

## Done means

- [ ] A new user gets from first open to a running review by typing one username
- [ ] Sharing a game works on Android and desktop, for both a PGN and a link. Say clearly which real devices you could not test
- [ ] The reference game gives accuracy within 3 points of chess.com for both players. Show all its numbers side by side with chess.com's in the README
- [ ] The summary shows every row with its icon, and the counts add up to each player's moves
- [ ] Opening the app shows my newest available game and starts the review with no taps
- [ ] I can add, switch and remove accounts in the app. Switching shows the right games and board side, and cancels the old analysis. A new game on any account appears under All accounts
- [ ] A 40-move game has a full first report within 10 s on a laptop and 20 s on a mid-range phone. Report real measurements, and say which devices you could not test
- [ ] Scrolling and stepping through moves stays smooth during analysis
- [ ] Reviewed games reopen in under 1 second, also offline
- [ ] Works at 375 px wide without horizontal scrolling
- [ ] Tests cover both perspectives, mate scores, checkmate, stalemate, castling, en passant, promotion, very short games and broken PGNs
- [ ] One end-to-end test goes from a mocked API response to a finished report
- [ ] API down, rate limited or wrong username each show one clear sentence and the paste option
- [ ] Calibration numbers are in the README
- [ ] Deployed, with the URL and phone install steps in the README

## Rules

- Nothing beyond this spec: no settings page beyond the account menu and sharing steps, no bots, chat or statistics dashboard. Rated puzzles and the opening trainer exist only as described in `PLAN-TRAINING.md`.
- Make small commits. Fix failing tests instead of skipping them.
- Stockfish is GPL-3.0. Keep its licence file and link its source in the README.
- Ask me only for something you cannot do yourself, such as changing something in Cloudflare or testing on my phone.
- After stage 5, tell me in under 10 lines: the URL, what works, what does not, and the calibration numbers.
