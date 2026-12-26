import type { CDPSession, Page } from '@playwright/test';
import { account, addCard, addList, card, centre, createBoard, expect, list, signUp, test, titles } from './fixtures.ts';

type Point = { x: number; y: number };

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', point?: Point) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });

/** A finger that moves from one point to another. */
async function slide(cdp: CDPSession, from: Point, to: Point) {
  for (let step = 1; step <= 10; step++) {
    await touch(cdp, 'touchMove', {
      x: from.x + ((to.x - from.x) * step) / 10,
      y: from.y + ((to.y - from.y) * step) / 10,
    });
  }
}

const scrolled = (page: Page) => page.getByTestId('board').evaluate((element) => element.scrollLeft);

async function boardWithCard(page: Page) {
  await signUp(page);
  await createBoard(page);
  for (const name of ['To do', 'Doing', 'Review', 'Done']) await addList(page, name);
  await addCard(page, 'To do', 'Carry me');
  await page.getByTestId('board').evaluate((element) => (element.scrollLeft = 0));
  return page.context().newCDPSession(page);
}

test('a swipe scrolls and leaves the card where it was', async ({ page }) => {
  const cdp = await boardWithCard(page);
  const from = await centre(page, 'Carry me');
  await touch(cdp, 'touchStart', from);
  await slide(cdp, from, { x: from.x - 150, y: from.y });
  await touch(cdp, 'touchEnd');

  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
  await expect(titles(page, 'To do')).toHaveText(['Carry me']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('press and hold lifts a card, and the edge scrolls slowly', async ({ page }) => {
  const cdp = await boardWithCard(page);
  const from = await centre(page, 'Carry me');
  const width = page.viewportSize()!.width;
  await touch(cdp, 'touchStart', from);
  await page.waitForTimeout(400);
  const edge = { x: width - 8, y: from.y + 20 };
  await slide(cdp, from, edge);

  const start = await scrolled(page);
  await page.waitForTimeout(500);
  const perSecond = ((await scrolled(page)) - start) * 2;
  // It moves, and takes more than half a second to pass a list.
  expect(perSecond).toBeGreaterThan(50);
  expect(perSecond).toBeLessThan(600);

  // Stop over the list that has come into view.
  const middle = { x: width / 2, y: from.y + 20 };
  await slide(cdp, edge, middle);
  const under = await page.evaluate(
    ({ x, y }) => document.elementsFromPoint(x, y).find((e) => e.tagName === 'SECTION')?.getAttribute('aria-label'),
    middle,
  );
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await touch(cdp, 'touchEnd');
  await saved;
  await page.reload();
  expect(under).not.toBe('To do');
  await expect(titles(page, under!)).toHaveText(['Carry me']);
});

test('a tap opens a card, and nothing is wider than the screen', async ({ page }) => {
  await boardWithCard(page);
  await card(page, 'Carry me').tap();
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await expect(dialog.getByRole('button', { name: 'Save' })).toBeInViewport();
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: 'Close' }).tap();
  await expect(list(page, 'To do')).toBeVisible();
});

test('"Log out" stays on the header row with a long name', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, account('Wolfgang Amadeus Theophilus Longname-Featherstonehaugh'));
  const brand = (await page.getByRole('link', { name: 'Taskboard' }).boundingBox())!;
  const logOut = (await page.getByRole('button', { name: 'Log out' }).boundingBox())!;
  expect(Math.abs(brand.y + brand.height / 2 - (logOut.y + logOut.height / 2))).toBeLessThan(4);
  expect(logOut.x + logOut.width).toBeLessThanOrEqual(320);
});
