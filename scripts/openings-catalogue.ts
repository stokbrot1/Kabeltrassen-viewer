/**
 * The openings the trainer teaches: our own selection and wording. Every line is a list of SAN
 * moves from the start position. `scripts/build-opening-trees.ts` merges the lines of one opening
 * into a tree, checks every move for legality and, with Stockfish, that no move of the learner's
 * side is a mistake. The first line is the main line (it is learned first).
 */
export interface CatalogueEntry {
  id: string;
  name: string;
  /** The side the learner plays. */
  color: 'white' | 'black';
  idea: string;
  keyIdeas: string[];
  lines: string[];
}

export const CATALOGUE: CatalogueEntry[] = [
  {
    id: 'italian',
    name: 'Italian Game',
    color: 'white',
    idea: 'Develop fast, aim the bishop at f7, and build a strong centre with c3 and d3.',
    keyIdeas: ['The bishop on c4 eyes f7.', 'Play c3 and d3, then castle early.', 'Later you can push d4 or start a slow kingside attack.'],
    lines: [
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3',
      'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O Re1 d6 c3',
    ],
  },
  {
    id: 'ruy-lopez',
    name: 'Ruy Lopez',
    color: 'white',
    idea: 'Pressure the knight that guards e5, keep the bishop pair, and build a big centre.',
    keyIdeas: ['Bb5 attacks the defender of e5.', 'Retreat to a4 and keep the bishop on the diagonal.', 'Re1, c3 and d4 build the centre.'],
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Nxe4 d4 b5 Bb3 d5 dxe5 Be6 c3 Be7 Nbd2',
      'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8 Nc3',
    ],
  },
  {
    id: 'scotch',
    name: 'Scotch Game',
    color: 'white',
    idea: 'Open the centre at once with d4 and get easy, active piece play.',
    keyIdeas: ['Trade on d4 and keep the knight in the centre.', 'Develop quickly and castle.', 'Watch for ...Bc5 and ...Nf6.'],
    lines: [
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6 g3',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Be3 Qf6 c3 Nge7 Bc4 Ne5 Bb3',
    ],
  },
  {
    id: 'vienna',
    name: 'Vienna Game',
    color: 'white',
    idea: 'Develop the queen’s knight first and prepare f4 for a quick fight for the centre.',
    keyIdeas: ['Nc3 first, then f4 when it is safe.', 'Take back in the centre and develop.', 'Aim for d4 and quick castling.'],
    lines: ['e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3 f5 exf6 Bxf6 O-O'],
  },
  {
    id: 'london',
    name: 'London System',
    color: 'white',
    idea: 'A simple setup that works against almost everything: bishop out first, then e3, Nf3 and c3.',
    keyIdeas: ['Bring the bishop to f4 before playing e3.', 'Build the same pawn triangle every game: d4, e3, c3.', 'Castle, then play Nbd2 and Bd3.'],
    lines: [
      'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2 Bd6 Bg3 O-O Bd3',
      'd4 Nf6 Nf3 g6 Bf4 Bg7 e3 O-O Be2 d6 h3',
    ],
  },
  {
    id: 'queens-gambit',
    name: 'Queen’s Gambit',
    color: 'white',
    idea: 'Offer a pawn to pull Black’s centre pawn away, then take the centre yourself.',
    keyIdeas: ['The c-pawn is a lure: Black cannot keep the pawn for free.', 'Develop Nc3 and Nf3, then e3.', 'Pin the knight with Bg5 when Black plays ...e6.'],
    lines: [
      'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1',
      'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 Qe2 b5 Bb3 Bb7 Rd1',
      'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O',
    ],
  },
  {
    id: 'english',
    name: 'English Opening',
    color: 'white',
    idea: 'Control d5 from the side and play on the light squares; flexible and solid.',
    keyIdeas: ['The c-pawn fights for d5.', 'Fianchetto the bishop with g3 and Bg2.', 'Castle early and decide the centre later.'],
    lines: [
      'c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O',
      'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 Nf3 e6 O-O Nge7 d3 O-O',
    ],
  },
  {
    id: 'caro-kann',
    name: 'Caro-Kann Defence',
    color: 'black',
    idea: 'Solid: support d5 with ...c6 and, usually, bring the light bishop out before ...e6.',
    keyIdeas: ['...c6 prepares ...d5 without blocking the bishop.', 'Get the bishop to f5 or g6 before playing ...e6.', 'Your pawn structure is sound; play for the long game.'],
    lines: [
      'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
      'e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5 Be3 Nc6',
      'e4 c6 d4 d5 exd5 cxd5 c4 Nf6 Nc3 e6 Nf3 Be7',
      'e4 c6 d4 d5 Nd2 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6',
    ],
  },
  {
    id: 'french',
    name: 'French Defence',
    color: 'black',
    idea: 'Strike at White’s centre with ...d5 and later ...c5. Solid, but the light bishop needs care.',
    keyIdeas: ['Attack the pawn chain at its base with ...c5.', 'The bishop on c8 is the problem piece; plan its way out.', 'Get the light-squared bishop out early or trade it.'],
    lines: [
      'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7 Bxe7 Qxe7 f4 O-O Nf3 c5',
      'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 c4',
      'e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6 O-O O-O',
      'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7 Bd3 c5 c3 Nc6 Ne2 cxd4 cxd4 f6',
    ],
  },
  {
    id: 'scandinavian',
    name: 'Scandinavian Defence',
    color: 'black',
    idea: 'Take the centre pawn at once and keep the queen safe with ...Qa5.',
    keyIdeas: ['Recapture with the queen, then step back to a5.', 'Develop with ...Nf6, ...c6 and ...Bf5.', 'The structure is easy to play; avoid early queen trades that lose time.'],
    lines: ['e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5 Bd2 e6'],
  },
  {
    id: 'sicilian',
    name: 'Sicilian Defence',
    color: 'black',
    idea: 'Fight for the centre from the side with ...c5 and play for a win with a counterattack.',
    keyIdeas: ['...c5 trades a wing pawn for the centre pawn.', 'Against the main line play ...d6 and ...Nf6, then ...a6 and ...e5, and castle.', 'Against 2.c3 hit the centre at once with ...Nf6.'],
    lines: [
      'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O',
      'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3 Nc6 cxd4 d6 Bc4 Nb6 Bb5 dxe5 Nxe5 Bd7',
    ],
  },
  {
    id: 'open-game',
    name: 'Open Game (1…e5)',
    color: 'black',
    idea: 'Meet 1.e4 with ...e5: simple development and equal chances.',
    keyIdeas: ['Mirror White: take the centre and develop.', 'Defend e5 with ...Nc6.', 'Know the three replies: Ruy Lopez, Italian and Scotch.'],
    lines: [
      'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3',
      'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O',
      'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6',
      'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O Bg4 h3 h5',
    ],
  },
  {
    id: 'qgd',
    name: 'Queen’s Gambit Declined',
    color: 'black',
    idea: 'Hold the centre with ...e6 and ...d5. Solid and classical.',
    keyIdeas: ['Decline the pawn: ...e6 keeps your centre.', 'Break the pin with ...Be7 and castle.', 'Free your game with ...b6 or ...c5 at the right time.'],
    lines: ['d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6'],
  },
  {
    id: 'slav',
    name: 'Slav Defence',
    color: 'black',
    idea: 'Support d5 with ...c6 and bring the light bishop out before ...e6.',
    keyIdeas: ['...c6 supports d5 and keeps the bishop free.', 'Take on c4 and develop the bishop to f5.', 'Then ...e6 and castle.'],
    lines: ['d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5 e3 e6 Bxc4 Bb4 O-O Nbd7'],
  },
  {
    id: 'kings-indian',
    name: 'King’s Indian Defence',
    color: 'black',
    idea: 'Let White build a big centre, then attack it with ...e5 and a kingside attack.',
    keyIdeas: ['Fianchetto the bishop on g7 and castle.', 'Hit the centre with ...e5.', 'When the centre closes, attack with ...f5.'],
    lines: ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7'],
  },
  {
    id: 'dutch',
    name: 'Dutch Defence (Leningrad)',
    color: 'black',
    idea: 'Control e4 with ...f5 and play for a kingside attack.',
    keyIdeas: ['...f5 stops e4 and claims space.', 'Fianchetto the bishop on g7.', 'Keep an eye on your king: the e8–h5 diagonal is weak.'],
    lines: ['d4 f5 g3 Nf6 Bg2 g6 Nf3 Bg7 O-O O-O c4 d6 Nc3 Qe8'],
  },
  {
    id: 'vs-english',
    name: 'Against 1.c4',
    color: 'black',
    idea: 'Meet 1.c4 with ...e5 and take the centre like a Sicilian with the colours reversed.',
    keyIdeas: ['...e5 grabs the centre at once.', 'Develop with ...Nf6 and ...Nc6.', 'Hit the c4 pawn with ...d5 when White fianchettoes.'],
    lines: ['c4 e5 Nc3 Nf6 Nf3 Nc6 g3 d5 cxd5 Nxd5 Bg2 Nb6 O-O Be7 d3 O-O'],
  },
  {
    id: 'vs-nf3',
    name: 'Against 1.Nf3',
    color: 'black',
    idea: 'A calm setup: ...d5, ...Nf6, ...e6 and ...c5. Easy to learn and hard to crack.',
    keyIdeas: ['Take the centre with ...d5.', 'Castle quickly with ...e6 and ...Be7.', 'Play ...c5 to fight for space.'],
    lines: ['Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O Nbd2 c5'],
  },
];
