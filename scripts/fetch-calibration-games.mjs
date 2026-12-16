// Collects games that carry chess.com's accuracies from the public API (one request at a time).
// Usage: node scripts/fetch-calibration-games.mjs user1 user2 ... > writes calibration/api/<user>.json
import { writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const PER_USER = Number(process.env.PER_USER ?? 20);
const UA = 'Mozilla/5.0 (compatible; calibration-script)';

async function get(url) {
  for (let i = 0; i < 3; i++) {
    const res = await fetch(url, { headers: { 'accept-encoding': 'gzip', 'user-agent': UA } });
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 5000 * (i + 1))); continue; }
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    return res.json();
  }
  throw new Error(`${url} kept answering 429`);
}

for (const user of process.argv.slice(2)) {
  const name = user.toLowerCase();
  const { archives } = await get(`https://api.chess.com/pub/player/${name}/games/archives`);
  const out = [];
  for (const url of [...archives].reverse()) {
    if (out.length >= PER_USER) break;
    const { games } = await get(url);
    for (const g of [...games].reverse()) {
      if (g.rules !== 'chess' || !g.accuracies || !g.pgn) continue;
      out.push({
        url: g.url, end_time: g.end_time, time_class: g.time_class, rated: g.rated,
        white: { username: g.white.username, rating: g.white.rating },
        black: { username: g.black.username, rating: g.black.rating },
        accuracies: g.accuracies, pgn: g.pgn,
      });
      if (out.length >= PER_USER) break;
    }
  }
  writeFileSync(new URL(`../calibration/api/${name}.json`, import.meta.url), JSON.stringify(out, null, 1));
  console.log(user, out.length, 'games with accuracies');
}
