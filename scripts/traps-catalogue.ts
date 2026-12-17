/**
 * Short traps for low ratings: a normal opening, one natural mistake by the opponent, and the
 * quick punishment. Our own selection and wording. Same format as `openings-catalogue.ts`; the
 * build script checks that my moves are sound and that every line ends clearly winning for me.
 */
import type { CatalogueEntry } from './openings-catalogue';

export const TRAPS: CatalogueEntry[] = [
  {
    id: 'trap-legal',
    name: 'Légal’s Mate',
    color: 'white',
    idea: 'Black pins your knight to the queen. Take on e5 anyway: if the queen is taken, three minor pieces mate.',
    keyIdeas: ['The pin on f3 is not real when Nxe5 wins material or mates.', 'Bxf7+ and Nd5# finish it.', 'If Black takes the knight instead, Qxg4 wins a pawn and the bishop pair.'],
    lines: ['e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#', 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 dxe5 Qxg4'],
  },
  {
    id: 'trap-petrov',
    name: 'Petrov Copycat',
    color: 'white',
    idea: 'Black copies Nxe4 too early. Qe2 pins the knight on the e-file and wins material.',
    keyIdeas: ['Qe2 attacks the knight on the open e-file.', 'If the knight runs, Nc6+ is a discovered check that wins the queen.', 'Against Qe7, Qxe4 keeps a pawn more.'],
    lines: ['e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+'],
  },
  {
    id: 'trap-caro-nd6',
    name: 'Caro-Kann Smothered Mate',
    color: 'white',
    idea: 'With your queen on e2, the knight on e4 has a mating jump to d6 if Black blocks the e-file.',
    keyIdeas: ['Qe2 lines up on the e-file against the king.', 'After Ngf6 the pawn on e7 is pinned and Nd6 is mate.'],
    lines: ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Nd7 Qe2 Ngf6 Nd6#'],
  },
  {
    id: 'trap-damiano',
    name: 'Damiano Punisher',
    color: 'white',
    idea: 'f6 weakens the king. Give the knight on e5, then Qh5+ breaks in.',
    keyIdeas: ['Nxe5! because fxe5 opens the e8–h5 diagonal.', 'After g6 the queen takes e5 with a fork of king and rook.', 'After Ke7 keep checking and bring the bishop.'],
    lines: ['e4 e5 Nf3 f6 Nxe5 fxe5 Qh5+ g6 Qxe5+ Qe7 Qxh8', 'e4 e5 Nf3 f6 Nxe5 fxe5 Qh5+ Ke7 Qxe5+ Kf7 Bc4+ d5 Bxd5+ Kg6 h4'],
  },
  {
    id: 'trap-qga',
    name: 'Greedy Queen’s Gambit',
    color: 'white',
    idea: 'Black holds the extra pawn with b5. a4 breaks the chain and Qf3 hits the rook.',
    keyIdeas: ['a4 attacks the b5 pawn that guards c4.', 'After cxb5 the long diagonal to a8 is open.', 'Qf3 forks the rook and wins material.'],
    lines: ['d4 d5 c4 dxc4 e3 b5 a4 c6 axb5 cxb5 Qf3'],
  },
  {
    id: 'trap-elephant',
    name: 'Elephant Trap',
    color: 'black',
    idea: 'White grabs the pawn on d5. Let the queen go: Bb4+ wins it back with a piece more.',
    keyIdeas: ['The d5 knight is pinned only in White’s head.', 'After Bxd8 the check on b4 wins the queen back.', 'You end a piece up.'],
    lines: ['d4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8'],
  },
  {
    id: 'trap-lasker',
    name: 'Lasker Trap',
    color: 'black',
    idea: 'In the Albin, e3 lets the d-pawn run. It ends by promoting to a knight with check.',
    keyIdeas: ['Bb4+ then dxe3 keeps the pawn rolling.', 'exf2+ forks king and the g1 knight.', 'fxg1=N+ is the point: a queen would lose to Qxd8+.'],
    lines: ['d4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+ Ke1 Qh4+ Kd2 Nc6', 'd4 d5 c4 e5 dxe5 d4 e3 Bb4+ Bd2 dxe3 Bxb4 exf2+ Ke2 fxg1=N+ Rxg1 Bg4+'],
  },
  {
    id: 'trap-kieninger',
    name: 'Kieninger Trap',
    color: 'black',
    idea: 'In the Budapest, White takes the bishop on b4 and walks into a smothered knight mate.',
    keyIdeas: ['The queen on e7 and knight on e5 aim at d3.', 'After axb4 the d3 square is guarded by nothing.', 'Nd3 is mate: the king is boxed in by its own pieces.'],
    lines: ['d4 Nf6 c4 e5 dxe5 Ng4 Nf3 Nc6 Bf4 Bb4+ Nbd2 Qe7 a3 Ngxe5 axb4 Nd3#'],
  },
  {
    id: 'trap-siberian',
    name: 'Siberian Trap',
    color: 'black',
    idea: 'Against the Smith-Morra, h3 to chase the knight loses at once: Nd4 hits the queen and h2.',
    keyIdeas: ['Ng4 and Qc7 both aim at h2.', 'After h3, Nd4 attacks the queen.', 'If the queen moves, Qh2 is mate; hxg4 loses the queen.'],
    lines: [
      'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3 Nd4 Nxd4 Qh2#',
      'e4 c5 d4 cxd4 c3 dxc3 Nxc3 Nc6 Nf3 e6 Bc4 Qc7 O-O Nf6 Qe2 Ng4 h3 Nd4 hxg4 Nxe2+',
    ],
  },
];
