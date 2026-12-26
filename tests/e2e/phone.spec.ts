import { expect, type CDPSession, type Page } from '@playwright/test';
import { card, list, makeBoard, settled, signup, test, titles } from './helpers.js';

type Point = { x: number; y: number };

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', point?: Point) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });

async function middle(page: Page, title: string) {
  const box = (await card(page, title).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function slide(cdp: CDPSession, from: Point, to: Point, steps = 10) {
  for (let i = 1; i <= steps; i++) {
    await touch(cdp, 'touchMove', {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
}

const scrolled = (page: Page) =>
  list(page, 'A').evaluate((element) => element.parentElement!.scrollLeft);

const board = { A: ['One', 'Two'], B: ['Three'], C: [], D: [], E: [] };

test('a swipe scrolls the board and lifts nothing', async ({ page, context }) => {
  await signup(page);
  await makeBoard(page, board);
  const cdp = await context.newCDPSession(page);
  const start = await middle(page, 'One');
  // A quick drag of the finger, starting on a card.
  await touch(cdp, 'touchStart', start);
  await slide(cdp, start, { x: start.x - 200, y: start.y });
  await touch(cdp, 'touchEnd');
  await expect.poll(() => scrolled(page)).toBeGreaterThan(100);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('press and hold lifts a card, which can be dropped in another list', async ({ page, context }) => {
  await signup(page);
  await makeBoard(page, board);
  const cdp = await context.newCDPSession(page);
  const start = await middle(page, 'One');
  const width = page.viewportSize()!.width;

  await touch(cdp, 'touchStart', start);
  await page.waitForTimeout(400);
  await expect(page.locator('[aria-pressed="true"]')).toHaveCount(1);
  // The edge of the next list shows beside the first one.
  const next = (await list(page, 'B').boundingBox())!;
  await slide(cdp, start, { x: (next.x + width) / 2, y: (await middle(page, 'Three')).y + 60 });
  await touch(cdp, 'touchEnd');

  await expect(titles(page, 'B')).toContainText(['One']);
  await settled(page);
  await page.reload();
  await expect(titles(page, 'B')).toContainText(['One']);
  await expect(titles(page, 'A')).toHaveText(['Two']);
});

test('at the edge, the lists scroll slowly enough to stop at one', async ({ page, context }) => {
  await signup(page);
  await makeBoard(page, board);
  const cdp = await context.newCDPSession(page);
  const start = await middle(page, 'One');
  const edge = { x: page.viewportSize()!.width - 3, y: start.y + 60 };

  await touch(cdp, 'touchStart', start);
  await page.waitForTimeout(400);
  await slide(cdp, start, edge);
  const before = await scrolled(page);
  await page.waitForTimeout(1000);
  const perSecond = (await scrolled(page)) - before;
  await touch(cdp, 'touchEnd');
  // A list is about 300 pixels wide.
  expect(perSecond).toBeGreaterThan(80);
  expect(perSecond).toBeLessThan(500);
});

test('the header keeps "Log out" on its row, and the page does not scroll sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signup(page, 'Bartholomew Maximilian Featherstonehaugh');
  await makeBoard(page, { A: ['A title that goes on and on'.repeat(4)] }, 'A'.repeat(100));
  const brand = (await page.getByRole('link', { name: 'Taskboard' }).boundingBox())!;
  const logout = (await page.getByRole('button', { name: 'Log out' }).boundingBox())!;
  expect(Math.abs(brand.y + brand.height / 2 - (logout.y + logout.height / 2))).toBeLessThan(6);
  expect(logout.x + logout.width).toBeLessThanOrEqual(320);
  expect(await page.evaluate(() => document.querySelector('main')!.scrollWidth)).toBeLessThanOrEqual(320);
});
