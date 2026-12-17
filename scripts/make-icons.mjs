// Renders public/icon.svg into the PNG icons the manifest needs. Run once after changing the SVG:
//   node scripts/make-icons.mjs
import { readFileSync } from 'node:fs';
import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icon.svg', 'utf8');
const b64 = Buffer.from(svg).toString('base64');
const browser = await chromium.launch(existsSync('/opt/pw-browsers/chromium') ? { executablePath: '/opt/pw-browsers/chromium' } : {});
const page = await browser.newPage();
const jobs = [
  ['public/icon-192.png', 192, 0, 'transparent'],
  ['public/icon-512.png', 512, 0, 'transparent'],
  ['public/apple-touch-icon.png', 180, 0, '#262421'],
  // Maskable: full-bleed background, artwork inside the 80% safe zone.
  ['public/icon-maskable-512.png', 512, 0.04, '#262421'],
  // Desktop browser extension (Stage 6).
  ['extension/icons/icon-16.png', 16, 0, 'transparent'],
  ['extension/icons/icon-32.png', 32, 0, 'transparent'],
  ['extension/icons/icon-48.png', 48, 0, 'transparent'],
  ['extension/icons/icon-128.png', 128, 0, 'transparent'],
];
for (const [out, size, pad, bg] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  const inner = Math.round(size * (1 - 2 * pad));
  await page.setContent(`<html><body style="margin:0;background:${bg};display:grid;place-items:center;width:${size}px;height:${size}px">
    <img src="data:image/svg+xml;base64,${b64}" width="${inner}" height="${inner}"></body></html>`);
  await page.screenshot({ path: out, omitBackground: bg === 'transparent' });
}
await browser.close();
console.log('icons written');
