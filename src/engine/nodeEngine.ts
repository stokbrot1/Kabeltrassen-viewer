/**
 * Stockfish lite-single in Node (for scripts, calibration and tests). Not bundled into the app.
 */
import { createRequire } from 'node:module';
import { UciSession } from './uciSession';

const require = createRequire(import.meta.url);

interface NodeStockfish {
  processCommand(cmd: string): void;
  listener?: (line: string) => void;
  terminate?: () => void;
}

export function createNodeEngine(): UciSession {
  const init = require('stockfish') as (flavor: string, onMessage?: (l: string) => void) => NodeStockfish;
  let handler: (l: string) => void = () => undefined;
  const sf = init('lite-single', (l) => handler(l));
  return new UciSession({
    send: (cmd) => sf.processCommand(cmd),
    onLine: (fn) => { handler = fn; },
    close: () => sf.terminate?.(),
  }, { Hash: 32 });
}
