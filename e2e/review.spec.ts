import { expect, test, type Page } from '@playwright/test';
import { REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';

const TOTAL_PLIES = 51;
const KEY = ['mistake', 'miss', 'blunder', 'great', 'brilliant'];

test.beforeEach(async ({ context }) => {
  await context.addInitScript((p) => localStorage.setItem('kibitz.lastPgn', p), REFERENCE_PGN);
});

async function waitForComplete(page: Page) {
  await expect(page.locator('[data-testid=summary][data-complete=true]')).toBeVisible({ timeout: 90_000 });
}

async function openReview(page: Page) {
  await page.goto('/');
  await waitForComplete(page);
  await page.getByTestId('start-review').click();
  await expect(page.getByTestId('review')).toBeVisible();
}

const review = (page: Page) => page.getByTestId('review');

async function ply(page: Page): Promise<number> {
  return Number(await review(page).getAttribute('data-ply'));
}

/** Centre of a board square on screen. */
async function squareCenter(page: Page, square: string) {
  const box = await page.locator(`[data-square="${square}"]`).boundingBox();
  if (!box) throw new Error(`no square ${square}`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Drags a piece with the pointer, in small steps like a finger. */
async function drag(page: Page, from: string, to: string) {
  const a = await squareCenter(page, from);
  const b = await squareCenter(page, to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 6, a.y + 6, { steps: 3 });
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.up();
}

async function noHorizontalScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
}

test('Start Review opens the review; buttons and arrow keys step through the game', async ({ page }) => {
  await openReview(page);
  await expect(review(page)).toHaveAttribute('data-ply', '-1');
  await expect(page.getByTestId('prev')).toBeDisabled();
  await page.getByTestId('next').click();
  await expect(review(page)).toHaveAttribute('data-ply', '0');
  await page.getByTestId('next').click();
  await expect(review(page)).toHaveAttribute('data-ply', '1');
  await page.getByTestId('prev').click();
  await expect(review(page)).toHaveAttribute('data-ply', '0');
  await page.keyboard.press('ArrowRight');
  await expect(review(page)).toHaveAttribute('data-ply', '1');
  await page.keyboard.press('ArrowLeft');
  await expect(review(page)).toHaveAttribute('data-ply', '0');
  await page.keyboard.press('End');
  await expect(review(page)).toHaveAttribute('data-ply', String(TOTAL_PLIES - 1));
  await expect(page.getByTestId('next')).toBeDisabled();
  await page.keyboard.press('Home');
  await expect(review(page)).toHaveAttribute('data-ply', '-1');
  // The bottom buttons are large thumb targets.
  const box = await page.getByTestId('next').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(56);
  expect(await noHorizontalScroll(page)).toBe(true);
});

test('every move has a label icon and a non-empty explanation', async ({ page }) => {
  await openReview(page);
  const list = page.getByTestId('move-list');
  await expect(list.locator('.rv-move')).toHaveCount(TOTAL_PLIES);
  await expect(list.locator('.rv-move .label-icon')).toHaveCount(TOTAL_PLIES);
  for (let i = 0; i < TOTAL_PLIES; i++) {
    await page.getByTestId('next').click();
    await expect(review(page)).toHaveAttribute('data-ply', String(i));
    const text = (await page.getByTestId('explanation').textContent())?.trim() ?? '';
    expect(text.length, `explanation for ply ${i}`).toBeGreaterThan(5);
    await expect(page.getByTestId('board-badge')).toHaveCount(1);
  }
});

test('tapping the Black blunder count opens the review at that move', async ({ page }) => {
  await page.goto('/');
  await waitForComplete(page);
  await page.getByTestId('count-black-blunder').click();
  await expect(review(page)).toBeVisible();
  await expect(review(page)).toHaveAttribute('data-label', 'blunder');
  const p = await ply(page);
  expect(p % 2).toBe(1); // a Black move
  // It is the first Black blunder.
  const earlier = await page.locator('[data-testid=move-list] [data-label=blunder]').evaluateAll(
    (els) => els.map((e) => Number((e as HTMLElement).dataset.ply)).filter((n) => n % 2 === 1),
  );
  expect(Math.min(...earlier)).toBe(p);
  await expect(page.getByTestId('board-badge')).toHaveAttribute('data-label', 'blunder');
});

test('Next key moment jumps to a key move, and tapping the graph jumps', async ({ page }) => {
  await openReview(page);
  await page.getByTestId('next-key').click();
  const label = await review(page).getAttribute('data-label');
  expect(KEY).toContain(label);
  const first = await ply(page);
  await page.getByTestId('next-key').click();
  expect(KEY).toContain(await review(page).getAttribute('data-label'));
  expect(await ply(page)).not.toBe(first);

  const graph = page.getByTestId('eval-graph');
  await graph.scrollIntoViewIfNeeded();
  const box = (await graph.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
  await expect.poll(() => ply(page)).toBeGreaterThan(20);
  expect(await ply(page)).toBeLessThan(30);
  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect(review(page)).toHaveAttribute('data-ply', '-1');
});

test('Retry on a mistake: the engine’s best move is Correct', async ({ page }) => {
  await openReview(page);
  const mistake = page.locator('[data-testid=move-list] [data-label=mistake]').first();
  await mistake.click();
  await expect(review(page)).toHaveAttribute('data-label', 'mistake');
  await page.getByTestId('retry').click();
  await expect(review(page)).toHaveAttribute('data-mode', 'retry');
  const best = (await review(page).getAttribute('data-best-uci'))!;
  expect(best).toMatch(/^[a-h][1-8][a-h][1-8]/);
  await drag(page, best.slice(0, 2), best.slice(2, 4));
  await expect(page.getByTestId('retry-card')).toHaveAttribute('data-verdict', 'correct');
  await expect(page.getByTestId('retry-text')).toContainText('Correct!');
  await page.getByTestId('back-to-game').click();
  await expect(review(page)).toHaveAttribute('data-mode', 'game');
  await expect(review(page)).toHaveAttribute('data-label', 'mistake');
});

test('free exploration shows an evaluation, and one tap returns to the game', async ({ page }) => {
  await openReview(page);
  // The game opened with d4; try e4 instead.
  await drag(page, 'e2', 'e4');
  await expect(review(page)).toHaveAttribute('data-mode', 'explore');
  await expect(page.getByTestId('back-to-game')).toBeVisible();
  await expect(page.getByTestId('explore-eval')).toHaveText(/^([+−]?\d+\.\d|0\.0|−?M\d+)$/, { timeout: 30_000 });
  await expect(page.getByTestId('explore-line')).toContainText('Best:');
  // Tap-tap also moves: answer with e5.
  await page.locator('[data-square="e7"]').click();
  await page.locator('[data-square="e5"]').click();
  await expect(page.getByTestId('explore-card')).toContainText('e5');
  // Own moves get labels like the game's moves.
  await expect(page.getByTestId('explore-card')).toHaveAttribute('data-label', 'book', { timeout: 30_000 });
  await expect(page.getByTestId('explore-label')).toContainText('1… e5 is a book move');
  await page.locator('[data-square="f1"]').click();
  await page.locator('[data-square="a6"]').click(); // hangs the bishop
  await expect(page.getByTestId('explore-card')).toHaveAttribute('data-label', /^(mistake|blunder)$/, { timeout: 30_000 });
  await expect(page.getByTestId('board-badge')).toHaveAttribute('data-label', /^(mistake|blunder)$/);
  // A selected piece shows dots on free squares and a ring around a piece it can take.
  await page.locator('[data-square="b7"]').click();
  await expect(page.locator('[data-sq="a6"] .rv-ring')).toHaveCount(1);
  await expect(page.locator('[data-sq="b6"] .rv-dot')).toHaveCount(1);
  await expect(page.locator('[data-sq="a6"] .rv-dot')).toHaveCount(0);
  await page.locator('[data-square="b7"]').click();
  await expect(page.locator('.rv-ring')).toHaveCount(0);
  await page.getByTestId('back-to-game').click();
  await expect(review(page)).toHaveAttribute('data-mode', 'game');
  await expect(review(page)).toHaveAttribute('data-ply', '-1');
  await expect(page.getByTestId('board')).toHaveAttribute('data-fen', /^rnbqkbnr\/pppppppp\/8\/8\/8\/8\/PPPPPPPP\/RNBQKBNR w/);
});

test('Go deeper shows a deeper evaluation', async ({ page }) => {
  test.setTimeout(240_000);
  await openReview(page);
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft'); // the final position is checkmate; look one move earlier
  await page.getByTestId('go-deeper').click();
  await expect(page.getByTestId('deeper-result')).toBeVisible();
  await expect(page.getByTestId('deeper-result')).toHaveAttribute('data-state', 'done', { timeout: 180_000 });
  await expect(page.getByTestId('deeper-eval')).toHaveText(/\d/);
});

test('the back gesture returns to the Summary', async ({ page }) => {
  await openReview(page);
  await page.getByTestId('next').click();
  await page.getByTestId('next').click();
  await page.goBack();
  await expect(page.getByTestId('summary')).toBeVisible();
  await expect(review(page)).toHaveCount(0);
  // The back button in the review does the same.
  await page.getByTestId('start-review').click();
  await page.getByTestId('review-back').click();
  await expect(page.getByTestId('summary')).toBeVisible();
});

test('stepping through all moves while the analysis runs is smooth and error-free', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByTestId('summary')).toBeVisible();
  await page.getByTestId('start-review').click();
  await expect(review(page)).toHaveAttribute('data-complete', 'false');
  for (let i = 0; i < TOTAL_PLIES; i++) await page.keyboard.press('ArrowRight');
  await expect(review(page)).toHaveAttribute('data-ply', String(TOTAL_PLIES - 1));
  for (let i = 0; i < TOTAL_PLIES; i++) await page.getByTestId('prev').click();
  await expect(review(page)).toHaveAttribute('data-ply', '-1');
  expect(await noHorizontalScroll(page)).toBe(true);
  await expect(review(page)).toHaveAttribute('data-complete', 'true', { timeout: 90_000 });
  expect(errors).toEqual([]);
});

test('the board adds no Tab stops (dragging is covered by Retry)', async ({ page }) => {
  await openReview(page);
  const tabbable = await page.locator('[data-testid=board] [tabindex]:not([tabindex="-1"])').count();
  expect(tabbable).toBe(0);
});
