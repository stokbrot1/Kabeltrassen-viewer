// Copies the Stockfish lite single-threaded engine (and its GPL licence) from
// node_modules into public/engine so Vite serves and bundles it as static files.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', 'stockfish');
const out = join(root, 'public', 'engine');
mkdirSync(out, { recursive: true });
for (const f of ['bin/stockfish-19-lite-single.js', 'bin/stockfish-19-lite-single.wasm', 'Copying.txt']) {
  copyFileSync(join(src, f), join(out, f.replace('bin/', '')));
}
console.log('engine copied to public/engine');
