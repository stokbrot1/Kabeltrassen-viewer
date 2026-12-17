import { expect, test, type Page } from '@playwright/test';
import { Chess } from 'chess.js';
import { REFERENCE_PGN } from '../src/shared/fixtures/referenceGame';

const puzzle = (page: Page) => page.getByTestId('puzzle');

async function open(page: Page) {
  await page.goto('/#train/puzzles');
  await expect(puzzle(page)).toBeVisible();
  await expect(puzzle(page)).toHaveAttribute('data-phase', 'solving', { timeout: 30_000 });
}

async function tapMove(page: Page, uci: string) {
  await page.locator(`[data-square="${uci.slice(0, 2)}"]`).click();
  await page.locator(`[data-square="${uci.slice(2, 4)}"]`).click();
}

/** Plays the stored solution until the puzzle is solved. */
async function solve(page: Page) {
  for (let i = 0; i < 6; i++) {
    const phase = await puzzle(page).getAttribute('data-phase');
    if (phase === 'solved' || phase === 'retried') return;
    if (phase === 'solving' || phase === 'retry') {
      const sol = await puzzle(page).getAttribute('data-solution');
      await tapMove(page, sol!);
    }
    await page.waitForTimeout(800);
  }
}

test.describe('puzzles', () => {
  test('the Train button opens two tiles; puzzles start at 1000', async ({ page, context }) => {
    await context.addInitScript((p) => localStorage.setItem('kibitz.lastPgn', p), REFERENCE_PGN);
    await page.goto('/');
    await page.getByTestId('train-button').click();
    await expect(page.getByTestId('train')).toBeVisible();
    await expect(page.getByTestId('tile-puzzles')).toBeVisible();
    await expect(page.getByTestId('tile-openings')).toBeVisible();
    await expect(page.getByTestId('puzzle-rating')).toHaveText('1000');
    await page.getByTestId('tile-puzzles').click();
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'solving', { timeout: 30_000 });
  });

  test('the header with the Train button fits the width', async ({ page, context }) => {
    await context.addInitScript((p) => localStorage.setItem('kibitz.lastPgn', p), REFERENCE_PGN);
    await page.goto('/');
    await expect(page.getByTestId('train-button')).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    const row = await page.locator('.kz-header-row').boundingBox();
    const last = await page.getByTestId('paste-button').boundingBox();
    const vw = page.viewportSize()!.width;
    expect(last!.x + last!.width).toBeLessThanOrEqual(vw);
    expect(row!.x).toBeGreaterThanOrEqual(0);
  });

  test('solving a puzzle raises the rating, shows the change, and the rating is kept after a reload', async ({ page }) => {
    await open(page);
    const id = await puzzle(page).getAttribute('data-puzzle-id');
    expect(id).toBeTruthy();
    await solve(page);
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'solved');
    await expect(page.getByTestId('puzzle-result')).toHaveAttribute('data-result', 'solved');
    await expect(page.getByTestId('puzzle-delta')).toHaveText(/^\+\d+$/);
    const rating = Number(await puzzle(page).getAttribute('data-rating'));
    expect(rating).toBeGreaterThan(1000);
    await page.reload();
    await page.goto('/#train');
    await expect(page.getByTestId('puzzle-rating')).toHaveText(String(rating));
    // The next puzzle is a different one.
    await page.getByTestId('tile-puzzles').click();
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'solving', { timeout: 30_000 });
    expect(await puzzle(page).getAttribute('data-puzzle-id')).not.toBe(id);
  });

  test('a wrong move fails the puzzle: rating drops once, the board returns, Retry is not rated', async ({ page }) => {
    await open(page);
    const fen = (await puzzle(page).getAttribute('data-fen'))!;
    const sol = (await puzzle(page).getAttribute('data-solution'))!;
    const wrong = new Chess(fen).moves({ verbose: true }).find((m) => m.from + m.to !== sol.slice(0, 4) && !m.san.includes('#') && !m.san.includes('='));
    expect(wrong).toBeTruthy();
    await tapMove(page, wrong!.from + wrong!.to);
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'failed');
    await expect(page.getByTestId('puzzle-result')).toHaveAttribute('data-result', 'failed');
    await expect(page.getByTestId('puzzle-delta')).toHaveText(/^−\d+$/);
    const after = await puzzle(page).getAttribute('data-rating');
    expect(Number(after)).toBeLessThan(1000);
    // The wrong move is shown briefly, then the position is back with the solution arrow.
    await expect(puzzle(page)).toHaveAttribute('data-fen', fen, { timeout: 5000 });
    // Retry: solving it now is not rated.
    await page.getByTestId('puzzle-retry').click();
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'retry');
    await solve(page);
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'retried');
    expect(await puzzle(page).getAttribute('data-rating')).toBe(after);
    await page.getByTestId('puzzle-next').click();
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'solving', { timeout: 30_000 });
  });

  test('Show solution counts as a miss; Next gives a new puzzle', async ({ page }) => {
    await open(page);
    const id = await puzzle(page).getAttribute('data-puzzle-id');
    await page.getByTestId('show-solution').click();
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'failed');
    await expect(page.getByTestId('puzzle-delta')).toHaveText(/^−\d+$/);
    await page.getByTestId('puzzle-next').click();
    await expect(puzzle(page)).toHaveAttribute('data-phase', 'solving', { timeout: 30_000 });
    expect(await puzzle(page).getAttribute('data-puzzle-id')).not.toBe(id);
  });

  test('ten puzzles in a row: always a new one, board on screen, no horizontal scroll', async ({ page }) => {
    await open(page);
    const ids = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const id = (await puzzle(page).getAttribute('data-puzzle-id'))!;
      expect(ids.has(id)).toBe(false);
      ids.add(id);
      const box = await page.locator('.rv-board').boundingBox();
      const vp = page.viewportSize()!;
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(vp.width);
      expect(box!.y + box!.height).toBeLessThanOrEqual(vp.height);
      await solve(page);
      await expect(puzzle(page)).toHaveAttribute('data-phase', 'solved');
      const next = page.getByTestId('puzzle-next');
      const nb = await next.boundingBox();
      expect(nb!.y + nb!.height).toBeLessThanOrEqual(vp.height);
      await next.click();
      await expect(puzzle(page)).toHaveAttribute('data-phase', 'solving', { timeout: 30_000 });
    }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    expect(Number(await puzzle(page).getAttribute('data-rating'))).toBeGreaterThan(1200);
  });
});
