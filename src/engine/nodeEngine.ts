/**
 * Stockfish lite-single in Node (for scripts, calibration and tests). Not bundled into the app.
 *
 * Each engine runs in its own worker thread: the stockfish npm build keeps its state in
 * module-level variables, so a second engine in the same thread would clobber the first.
 * Worker threads also give real parallelism for pool tests and measurements.
 */
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { ENGINE_OPTIONS } from './settings';
import { UciSession } from './uciSession';

const require = createRequire(import.meta.url);

const WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
const init = require(workerData.stockfishPath);
const sf = init('lite-single', (line) => parentPort.postMessage(line));
parentPort.on('message', (cmd) => sf.processCommand(cmd));
`;

export function createNodeEngine(): UciSession {
  const worker = new Worker(WORKER_SOURCE, { eval: true, workerData: { stockfishPath: require.resolve('stockfish') } });
  let handler: (l: string) => void = () => undefined;
  worker.on('message', (l: unknown) => handler(String(l)));
  worker.on('error', (e) => console.error('Node engine worker failed:', e));
  return new UciSession(
    {
      send: (cmd) => worker.postMessage(cmd),
      onLine: (fn) => {
        handler = fn;
      },
      close: () => void worker.terminate(),
    },
    ENGINE_OPTIONS,
  );
}
