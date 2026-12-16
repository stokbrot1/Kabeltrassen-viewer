## Accuracy against chess.com (API games)

Games: 50 used (35 train / 15 test), skipped 0.
Selection: 17 newest julian_nds + 17 newest stokbrot + 16 newest magnuscarlsen, indices 0..49 in that order; index mod 10 in {2,5,8} is test, the rest train. Pipeline: pass 1 at 100k nodes MultiPV 2 on every position, `selectPass2` + 1.5M nodes, `buildReport`.

### Current config

| | sides | mean abs diff | bias (ours − chess.com) | correlation | within 3 pts |
|---|---|---|---|---|---|
| Train (all sides) | 70 | 6.39 | 3.49 | 0.846 | 39% |
| Test (all sides) | 30 | 7.19 | 4.20 | 0.789 | 33% |
| All | 100 | 6.63 | 3.70 | 0.828 | 37% |
| julian_nds games, train | 24 | 8.98 | 6.97 | 0.641 | 29% |
| julian_nds games, test | 10 | 13.65 | 13.65 | 0.825 | 0% |
| stokbrot games, train | 24 | 6.52 | 3.56 | 0.883 | 42% |
| stokbrot games, test | 10 | 6.65 | -0.30 | 0.789 | 20% |
| magnuscarlsen games, train | 22 | 3.42 | -0.40 | 0.829 | 45% |
| magnuscarlsen games, test | 10 | 1.28 | -0.75 | 0.939 | 80% |

Games of an account contain both players (the account holder and the opponent).

By player rating (train + test):

| | sides | mean abs diff | bias (ours − chess.com) | correlation | within 3 pts |
|---|---|---|---|---|---|
| rating < 1000 | 67 | 8.58 | 5.77 | 0.757 | 27% |
| 1000–1999 | 1 | 0.14 | -0.14 | - | 100% |
| 2000–2999 | 7 | 2.69 | 1.81 | 0.932 | 71% |
| ≥ 3000 | 25 | 2.77 | -1.16 | 0.865 | 52% |

Worst 5 sides (absolute difference):

| game | split | side | rating | ours | chess.com | diff |
|---|---|---|---|---|---|---|
| api-13 julian_nds (blitz, 53 plies) | train | black | 861 | 66.8 | 42.5 | 24.3 |
| api-05 julian_nds (blitz, 55 plies) | test | white | 884 | 73.7 | 50.5 | 23.2 |
| api-09 julian_nds (blitz, 73 plies) | train | black | 866 | 87.0 | 64.3 | 22.7 |
| api-13 julian_nds (blitz, 53 plies) | train | white | 899 | 74.3 | 51.6 | 22.6 |
| api-08 julian_nds (blitz, 19 plies) | test | white | 888 | 88.8 | 66.2 | 22.6 |
