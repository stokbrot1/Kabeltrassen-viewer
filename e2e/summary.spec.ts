import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { REFERENCE_FACTS, REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';
import { LABELS, PRIMARY_LABELS, SECONDARY_LABELS } from '../src/shared/types';
import { PASTE_MESSAGES } from '../src/ui/pasteText';

async function pasteFromClipboard(page: Page, context: BrowserContext, text: string) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.getByTestId('paste-button').click();
}

/** Makes clipboard reading fail, as when the browser denies it. */
async function denyClipboard(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { readText: () => Promise.reject(new DOMException('denied', 'NotAllowedError')), writeText: () => Promise.resolve() },
    });
  });
}

async function waitForComplete(page: Page) {
  await expect(page.locator('[data-testid=summary][data-complete=true]')).toBeVisible({ timeout: 90_000 });
}

async function countsFor(page: Page, side: 'white' | 'black'): Promise<number> {
  let total = 0;
  for (const l of LABELS) {
    const text = (await page.getByTestId(`count-${side}-${l}`).textContent())?.trim() ?? '';
    expect(text, `${side} ${l}`).toMatch(/^\d+$/);
    total += Number(text);
  }
  return total;
}

async function noVerticalScroll(page: Page) {
  return page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight);
}
async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

test('first open shows the username field and a paste button when no game is loaded', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('first-open')).toBeVisible();
  await expect(page.getByTestId('first-open-username')).toBeVisible();
  await expect(page.getByTestId('paste-button')).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('pasting the reference game fills in a summary that adds up', async ({ page, context }) => {
  await page.goto('/');
  await pasteFromClipboard(page, context, REFERENCE_PGN);
  const summary = page.getByTestId('summary');
  await expect(summary).toBeVisible();
  await expect(summary).toHaveAttribute('data-complete', 'false');
  await expect(page.getByTestId('progress')).toHaveAttribute('aria-hidden', 'false');

  // Numbers fill in while the analysis runs.
  await expect(page.getByTestId('count-white-best')).toHaveText(/^\d+$/, { timeout: 10_000 });
  await waitForComplete(page);
  await expect(page.getByTestId('progress')).toHaveAttribute('aria-hidden', 'true');

  await page.getByTestId('expand').click();
  expect(await countsFor(page, 'white')).toBe(REFERENCE_FACTS.whiteMoves);
  expect(await countsFor(page, 'black')).toBe(REFERENCE_FACTS.blackMoves);

  for (const side of ['white', 'black'] as const) {
    await expect(page.getByTestId(`acc-${side}`)).toHaveText(/^\d{1,3}\.\d$/);
    await expect(page.getByTestId(`rating-${side}`)).toHaveText(/^\d+$/);
  }
  await expect(page.getByTestId('player-white')).toHaveAttribute('data-winner', 'true');
  await expect(page.getByTestId('player-black')).toHaveAttribute('data-winner', 'false');
  await expect(page.getByTestId('player-white')).toContainText('stokbrot');
  await expect(page.getByTestId('player-black')).toContainText('668');

  // The game is still there after reopening the app.
  await page.reload();
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('player-black')).toContainText('fahadkhan1059');
});

test('collapsed summary fits one phone screen without scrolling', async ({ page, context }) => {
  await page.goto('/');
  await pasteFromClipboard(page, context, REFERENCE_PGN);
  await waitForComplete(page);
  for (const size of [
    { width: 375, height: 667 },
    { width: 360, height: 740 },
  ]) {
    await page.setViewportSize(size);
    await expect(page.getByTestId('start-review')).toBeInViewport({ ratio: 1 });
    expect(await noVerticalScroll(page), `no vertical scroll at ${size.width}×${size.height}`).toBe(true);
    expect(await noHorizontalScroll(page), `no horizontal scroll at ${size.width}×${size.height}`).toBe(true);
  }
});

test('the arrow shows the five extra rows, and counts open the review', async ({ page, context }) => {
  await page.goto('/');
  await pasteFromClipboard(page, context, REFERENCE_PGN);
  await waitForComplete(page);
  for (const l of PRIMARY_LABELS) await expect(page.getByTestId(`row-${l}`)).toBeVisible();
  for (const l of SECONDARY_LABELS) await expect(page.getByTestId(`row-${l}`)).toHaveCount(0);
  await page.getByTestId('expand').click();
  await expect(page.getByTestId('expand')).toHaveAttribute('aria-expanded', 'true');
  for (const l of SECONDARY_LABELS) await expect(page.getByTestId(`row-${l}`)).toBeVisible();
  expect(await noHorizontalScroll(page)).toBe(true);

  // A zero count cannot be tapped; a non-zero one opens the review at that move.
  await expect(page.getByTestId('count-black-brilliant')).toBeDisabled();
  await page.getByTestId('count-white-brilliant').click();
  await expect(page.getByTestId('review')).toHaveAttribute('data-label', 'brilliant');
  await page.goBack();
  await page.getByTestId('start-review').click();
  await expect(page.getByTestId('review')).toHaveAttribute('data-ply', '-1');
});

test('pasting something that is not a game shows one sentence and Paste again', async ({ page, context }) => {
  await page.goto('/');
  await pasteFromClipboard(page, context, 'just some words, no chess here');
  await expect(page.getByTestId('paste-message')).toHaveText(PASTE_MESSAGES['not-pgn']);
  await expect(page.getByTestId('paste-again')).toBeVisible();
  await expect(page.getByTestId('first-open')).toBeVisible();
  // Paste again with a real game works from the sheet.
  await page.evaluate((t) => navigator.clipboard.writeText(t), REFERENCE_PGN);
  await page.getByTestId('paste-again').click();
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(page.getByTestId('paste-sheet')).toHaveCount(0);
});

test('pasting a chess.com game link before any account is explained, not opened', async ({ page, context }) => {
  await page.route('https://api.chess.com/**', (route) => route.abort());
  await page.goto('/');
  await pasteFromClipboard(page, context, 'https://www.chess.com/game/live/123456789012');
  // The library asks for an account first (need-account), or explains in one sentence.
  await expect(page.getByTestId('first-open-note').or(page.getByTestId('paste-message'))).toBeVisible();
  await expect(page.getByTestId('summary')).toHaveCount(0);
});

test('when the clipboard cannot be read, a text box takes the game', async ({ page }) => {
  await denyClipboard(page);
  await page.goto('/');
  await page.getByTestId('paste-button').click();
  await expect(page.getByTestId('paste-sheet')).toBeVisible();
  await page.getByTestId('paste-textarea').fill('1. e4 e5 2. Ke3');
  await page.getByTestId('paste-submit').click();
  await expect(page.getByTestId('paste-message')).toHaveText(PASTE_MESSAGES['illegal-move']);
  await page.getByTestId('paste-textarea').fill(REFERENCE_PGN);
  await page.getByTestId('paste-submit').click();
  await expect(page.getByTestId('summary')).toBeVisible();
  await waitForComplete(page);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('#check still shows the stage 1 page', async ({ page }) => {
  await page.goto('/#check');
  await expect(page.getByTestId('username')).toBeVisible();
  await expect(page.getByTestId('eng-single')).toBeVisible();
  await expect(page.getByTestId('first-open')).toHaveCount(0);
});
