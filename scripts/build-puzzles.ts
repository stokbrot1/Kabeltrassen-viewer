/**
 * Builds `public/puzzles/` from the Lichess puzzle database (CC0).
 *
 *   npx tsx scripts/build-puzzles.ts <lichess_db_puzzle.csv[.zst]> [outDir]
 *
 * Run by hand; the output is committed (the Cloudflare build does not run this).
 * Download: https://database.lichess.org/lichess_db_puzzle.csv.zst
 */
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { createZstdDecompress, zstdDecompressSync } from 'node:zlib';
import { buildFiles, bucketOf, eligible, parseLine } from '../src/train/puzzleBuild';
import { encodeRow } from '../src/train/puzzleSource';
import type { PuzzleRow } from '../src/train/types';

const SKIPPABLE = 0x184d2a50;

/**
 * Lichess writes the file in blocks: a zstd "skippable frame" holding the size of the next
 * compressed frame, then that frame (pzstd layout). Node's stream decoder stops at the first
 * skippable frame, so each block is cut out and decoded by itself.
 */
async function* zstdBlocks(file: string): AsyncGenerator<Buffer> {
  const fh = await open(file, 'r');
  try {
    let pos = 0;
    const size = (await fh.stat()).size;
    while (pos < size) {
      const h = Buffer.alloc(8);
      await fh.read(h, 0, 8, pos);
      if (((h.readUInt32LE(0) & 0xfffffff0) >>> 0) === SKIPPABLE) {
        const len = h.readUInt32LE(4);
        if (len === 4) {
          const n = Buffer.alloc(4);
          await fh.read(n, 0, 4, pos + 8);
          const frameLen = n.readUInt32LE(0);
          const frame = Buffer.alloc(frameLen);
          await fh.read(frame, 0, frameLen, pos + 12);
          yield zstdDecompressSync(frame);
          pos += 12 + frameLen;
        } else pos += 8 + len;
      } else {
        // A plain frame without size information: decode the rest as one stream.
        const rest = createReadStream(file, { start: pos }).pipe(createZstdDecompress());
        for await (const chunk of rest) yield chunk as Buffer;
        return;
      }
    }
  } finally {
    await fh.close();
  }
}

async function* lines(file: string): AsyncGenerator<string> {
  if (!file.endsWith('.zst')) {
    for await (const l of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) yield l;
    return;
  }
  let rest = '';
  for await (const block of zstdBlocks(file)) {
    const parts = (rest + block.toString('utf8')).split('\n');
    rest = parts.pop() ?? '';
    for (const l of parts) if (l) yield l;
  }
  if (rest) yield rest;
}

const input = process.argv[2];
const out = path.resolve(process.argv[3] ?? 'public/puzzles');
if (!input) {
  console.error('usage: npx tsx scripts/build-puzzles.ts <csv[.zst]> [outDir]');
  process.exit(1);
}

// Pass 1: how many eligible puzzles per bucket. Pass 2: pick and write.
const counts = new Map<number, number>();
let total = 0;
for await (const l of lines(input)) {
  total++;
  const r = parseLine(l);
  if (!r || !eligible(r)) continue;
  const b = bucketOf(r.puzzle.rating);
  counts.set(b, (counts.get(b) ?? 0) + 1);
}
const eligibleCount = [...counts.values()].reduce((a, b) => a + b, 0);
console.log(`read ${total} rows, ${eligibleCount} eligible in ${counts.size} buckets`);

const rows: PuzzleRow[] = [];
for await (const l of lines(input)) {
  const r = parseLine(l);
  if (r && eligible(r)) rows.push(r.puzzle);
}
const built = buildFiles(counts, rows);

await mkdir(out, { recursive: true });
for (const e of await readdir(out)) if (/^\d+$/.test(e) || e === 'index.json') await rm(path.join(out, e), { recursive: true, force: true });
let bytes = 0;
let kept = 0;
for (const [key, list] of built.files) {
  const file = path.join(out, `${key}.json`);
  await mkdir(path.dirname(file), { recursive: true });
  const text = JSON.stringify(list.map(encodeRow));
  bytes += text.length;
  kept += list.length;
  await writeFile(file, text);
}
await writeFile(path.join(out, 'index.json'), JSON.stringify(built.index));
console.log(`kept ${kept} puzzles in ${built.files.size} files, ${(bytes / 1e6).toFixed(1)} MB`);
console.log(JSON.stringify(built.perBucket));
