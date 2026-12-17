// Collects extra held-out validation games that carry chess.com's accuracies, from the public API
// (one request at a time, ~300 ms apart). Seeds = opponents found in calibration/api/*.json.
// Per source account: newest month first, at most PER_SOURCE games. Opponents-of-opponents are
// followed if the target is not reached or too few games are rated 1200+.
// Usage: node scripts/fetch-extra-games.mjs   -> writes calibration/api/extra.json
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const TARGET = Number(process.env.TARGET ?? 80);
const PER_SOURCE = 3;
const MAX_MONTHS = 6; // months scanned per source account
const MIN_HIGH = 20; // wish: games with average rating >= 1200
const MAX_SOURCES = 400;
const UA = 'Mozilla/5.0 (compatible; calibration-script)';
const SKIP = new Set(['stokbrot', 'julian_nds', 'magnuscarlsen', 'hikaru']);
const dir = new URL('../calibration/api/', import.meta.url);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 5; i++) {
    await sleep(300);
    const res = await fetch(url, { headers: { 'accept-encoding': 'gzip', 'user-agent': UA } });
    if (res.status === 429) { await sleep(5000 + 3000 * i); continue; }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    return res.json();
  }
  throw new Error(`${url} kept answering 429`);
}

// Existing games (by url) and seed opponents
const seen = new Set();
const queue = [];
const queued = new Set(SKIP);
const addSource = (u) => { u = u.toLowerCase(); if (!queued.has(u)) { queued.add(u); queue.push(u); } };
for (const f of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'extra.json')) {
  for (const g of JSON.parse(readFileSync(new URL(f, dir), 'utf8'))) {
    seen.add(g.url);
    addSource(g.white.username); addSource(g.black.username);
  }
}

const startFen = (pgn) => !/\[FEN "/.test(pgn) && !/\[SetUp "1"\]/.test(pgn);
const plies = (pgn) => {
  const body = pgn.replace(/\[[^\]]*\]\s*/g, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.(\.\.)?/g, ' ');
  return body.split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).length;
};
const avg = (g) => (g.white.rating + g.black.rating) / 2;

const out = [];
const errors = [];
const used = new Map(); // source -> count
let high = 0;

for (let qi = 0; qi < queue.length && qi < MAX_SOURCES; qi++) {
  if (out.length >= TARGET && high >= MIN_HIGH) break;
  const user = queue[qi];
  let taken = 0;
  try {
    const a = await get(`https://api.chess.com/pub/player/${user}/games/archives`);
    if (!a) continue;
    for (const url of [...a.archives].reverse().slice(0, MAX_MONTHS)) {
      if (taken >= PER_SOURCE || (out.length >= TARGET && high >= MIN_HIGH)) break;
      const m = await get(url);
      if (!m) continue;
      for (const g of [...m.games].reverse()) {
        if (taken >= PER_SOURCE) break;
        if (g.rules !== 'chess' || !g.accuracies || !g.pgn || seen.has(g.url)) continue;
        if (!startFen(g.pgn) || plies(g.pgn) < 20) continue;
        if (!g.white.rating || !g.black.rating || g.time_class === 'daily') continue;
        const e = {
          url: g.url, end_time: g.end_time, time_class: g.time_class, rated: g.rated,
          white: { username: g.white.username, rating: g.white.rating },
          black: { username: g.black.username, rating: g.black.rating },
          accuracies: g.accuracies, pgn: g.pgn,
        };
        // keep a rating mix: once the quota is nearly full only accept 1200+ games if still needed
        if (out.length >= TARGET && avg(e) < 1200) continue;
        seen.add(g.url); out.push({ ...e, _src: user }); taken++;
        if (avg(e) >= 1200) high++;
        // follow opponents-of-opponents (appended after the seeds)
        addSource(g.white.username); addSource(g.black.username);
      }
    }
  } catch (err) { errors.push(String(err)); }
  used.set(user, taken);
  console.error(user, taken, 'total', out.length, 'high', high);
}

// newest first per source account, sources in the order they were processed
const sources = [...used.keys()];
out.sort((x, y) => sources.indexOf(x._src) - sources.indexOf(y._src) || y.end_time - x.end_time);
writeFileSync(new URL('extra.json', dir), JSON.stringify(out.map(({ _src, ...g }) => g), null, 1));
console.log(out.length, 'games;', high, 'rated 1200+;', errors.length, 'errors');
errors.forEach((e) => console.log(e));
