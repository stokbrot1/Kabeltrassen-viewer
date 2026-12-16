import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect, test, type BrowserContext } from '@playwright/test';
import { REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';

// Desktop only (see playwright.config.ts): loads the real unpacked extension into Chromium and
// serves stand-in chess.com pages. The real site could not be reached from the build machine.
const EXT = resolve('extension');
const APP = 'https://kibitz.stokbrot.workers.dev/';

const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const PAGES: Record<string, string> = {
  // Game over: a modal with chess.com's own "Game Review" button.
  '/game/live/123456': `<main><div class="board"></div><div class="modal"><h2>White Won</h2><button>Game Review</button><button>Rematch</button></div></main>`,
  // Share dialog with the PGN tab open, on a page whose URL has no game id.
  '/play/online': `<main><div role="dialog" aria-modal="true"><header>Share Game</header><nav><button>Link</button><button>PGN</button></nav><textarea>${escape(REFERENCE_PGN)}</textarea></div></main>`,
  // A game page whose layout we do not recognise: only the floating button.
  '/game/daily/987': `<main><p>new layout</p></main>`,
  // No game at all: no button.
  '/home': `<main><p>home</p></main>`,
};

async function launch(): Promise<BrowserContext> {
  const exe = existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined;
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'kbz-ext-')), {
    ...(exe ? { executablePath: exe } : {}),
    headless: true,
    args: ['--headless=new', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await ctx.route('https://www.chess.com/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const body = PAGES[path];
    return route.fulfill({ status: body ? 200 : 404, contentType: 'text/html', body: `<!doctype html><html><body>${body ?? ''}</body></html>` });
  });
  await ctx.route(`${APP}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Kibitz</title>' }));
  return ctx;
}

function fragmentOf(url: string): { kind: string; text: string } {
  const m = /#(pgn|game)=(.*)$/.exec(url);
  if (!m) throw new Error(`no fragment in ${url}`);
  return { kind: m[1]!, text: decodeURIComponent(m[2]!) };
}

test('game-over screen: Review next to Game Review opens the game link', async () => {
  const ctx = await launch();
  const page = await ctx.newPage();
  await page.goto('https://www.chess.com/game/live/123456');
  const btn = page.locator('[data-kibitz="game-over"]');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('Review');
  await expect(page.locator('[data-kibitz="floating"]')).toHaveCount(0);
  const [opened] = await Promise.all([ctx.waitForEvent('page'), btn.click()]);
  await opened.waitForLoadState();
  expect(opened.url().startsWith(APP)).toBe(true);
  expect(opened.url()).not.toContain('?');
  expect(fragmentOf(opened.url())).toEqual({ kind: 'game', text: 'https://www.chess.com/game/live/123456' });
  await ctx.close();
});

test('share dialog: Review sends the whole PGN in the fragment', async () => {
  const ctx = await launch();
  const page = await ctx.newPage();
  await page.goto('https://www.chess.com/play/online');
  const btn = page.locator('[role=dialog] [data-kibitz="share"]');
  await expect(btn).toBeVisible();
  const [opened] = await Promise.all([ctx.waitForEvent('page'), btn.click()]);
  await opened.waitForLoadState();
  expect(fragmentOf(opened.url())).toEqual({ kind: 'pgn', text: REFERENCE_PGN.trim() });
  await ctx.close();
});

test('unknown layout: floating button still works; no button off game pages', async () => {
  const ctx = await launch();
  const page = await ctx.newPage();
  await page.goto('https://www.chess.com/game/daily/987');
  const btn = page.locator('[data-kibitz="floating"]');
  await expect(btn).toBeVisible();
  const [opened] = await Promise.all([ctx.waitForEvent('page'), btn.click()]);
  await opened.waitForLoadState();
  expect(fragmentOf(opened.url())).toEqual({ kind: 'game', text: 'https://www.chess.com/game/daily/987' });
  await page.goto('https://www.chess.com/home');
  await page.waitForTimeout(800);
  await expect(page.locator('[data-kibitz]')).toHaveCount(0);
  await ctx.close();
});

test('nothing usable: one clear sentence instead of a broken review', async () => {
  const ctx = await launch();
  const page = await ctx.newPage();
  await page.goto('https://www.chess.com/game/daily/987');
  // Simulate chess.com changing its URLs after load: the floating button finds no game.
  await page.evaluate(() => history.replaceState(null, '', '/something-else'));
  const tabs = ctx.pages().length;
  await page.locator('[data-kibitz="floating"]').click();
  await expect(page.locator('.kibitz-toast')).toContainText('no game found on this page');
  expect(ctx.pages()).toHaveLength(tabs);
  await ctx.close();
});
