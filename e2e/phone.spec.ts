import { expect, test, type Locator, type Page } from '@playwright/test';
import { cards, moveSaved, openBoard, sentMoves } from './open.js';

test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

type Point = { x: number; y: number };

async function middle(element: Locator): Promise<Point> {
  const box = (await element.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger on the screen. The browser scrolls for it, as for a real one. */
async function finger(page: Page) {
  const session = await page.context().newCDPSession(page);
  let at: Point = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  return {
    down: (point: Point) => send('touchStart', [(at = point)]),
    async move(to: Point) {
      const from = at;
      for (let step = 1; step <= 10; step++) {
        at = { x: from.x + ((to.x - from.x) * step) / 10, y: from.y + ((to.y - from.y) * step) / 10 };
        await send('touchMove', [at]);
        await page.waitForTimeout(16);
      }
    },
    up: () => send('touchEnd', []),
  };
}

test('a member holds a card and drags it to another place, also in the next list', async ({ page }) => {
  await openBoard(page, { 'To do': ['A', 'B'], Doing: ['X'] });
  const touch = await finger(page);

  let saved = moveSaved(page);
  await touch.down(await middle(cards(page, 'To do').first()));
  await page.waitForTimeout(400);
  await touch.move(await middle(cards(page, 'To do').last()));
  await touch.up();
  await saved;
  await expect(cards(page, 'To do')).toHaveText(['B', 'A']);

  // The finger waits at the edge of the screen, and the board scrolls to the next list.
  saved = moveSaved(page);
  await touch.down(await middle(cards(page, 'To do').first()));
  await page.waitForTimeout(400);
  const height = (await middle(cards(page, 'Doing').first())).y;
  await touch.move({ x: 370, y: height });
  await expect(async () => {
    const box = (await cards(page, 'Doing').first().boundingBox())!;
    expect(box.x + box.width).toBeLessThan(375);
  }).toPass();
  // Away from the edge, so that the board stops. Then the finger finds the list.
  await touch.move({ x: 190, y: height });
  await touch.move({ x: (await middle(cards(page, 'Doing').first())).x, y: height + 60 });
  await touch.up();
  await saved;

  await page.reload();
  await expect(cards(page, 'To do')).toHaveText(['A']);
  await expect(cards(page, 'Doing')).toHaveText(['X', 'B']);
});

test('a tap opens a card', async ({ page }) => {
  await openBoard(page, { 'To do': ['A'] });

  await cards(page, 'To do').first().tap();

  await expect(page.getByRole('dialog').getByLabel('Title')).toHaveValue('A');
});

test('a swipe over the cards scrolls the page and the lists, and moves nothing', async ({ page }) => {
  const titles = Array.from({ length: 14 }, (_, i) => `Card ${i + 1}`);
  await openBoard(page, { 'To do': titles, Doing: ['X'] });
  const moves = sentMoves(page);
  const touch = await finger(page);
  const list = page.getByRole('region', { name: 'To do' });
  await cards(page, 'To do').nth(2).scrollIntoViewIfNeeded();

  const before = (await list.boundingBox())!;
  const start = await middle(cards(page, 'To do').nth(2));
  await touch.down(start);
  await touch.move({ x: start.x, y: start.y - 150 });
  await touch.up();
  await expect.poll(async () => (await list.boundingBox())!.y).toBeLessThan(before.y - 50);

  // The page coasts after a swipe. A finger that comes now only stops it.
  let y = Number.NaN;
  await expect
    .poll(async () => y === (y = (await list.boundingBox())!.y), { intervals: [200] })
    .toBe(true);
  const next = { x: start.x, y: 330 };
  await touch.down(next);
  await touch.move({ x: next.x - 250, y: next.y });
  await touch.up();
  await expect.poll(async () => (await list.boundingBox())!.x).toBeLessThan(before.x - 50);

  await expect(page.getByRole('dialog')).toBeHidden();
  expect(moves).toEqual([]);
});

test('no screen is wider than a phone', async ({ page }) => {
  const long = 'Averylongwordwithoutanyspaces'.repeat(3);
  const fits = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await fits();

  await openBoard(page, { [long]: [long], Doing: [] });
  await fits();
  await cards(page, long).first().tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  const dialog = (await page.getByRole('dialog').boundingBox())!;
  expect(dialog.x).toBeGreaterThanOrEqual(0);
  expect(dialog.x + dialog.width).toBeLessThanOrEqual(375);

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Launch' })).toBeVisible();
  await fits();
});

test('a long email does not break the text of a button for a member', async ({ page, browser }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openBoard(page, { 'To do': [] });
  const other = await browser.newContext();
  const email = `a-person-with-a-very-long-address-${process.pid}@example.com`;
  await other.request.post('/api/signup', { data: { name: 'Grace', email, password: 'correct horse' } });
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Invite' }).click();

  const remove = page.getByRole('button', { name: 'Remove Grace' });
  // One line of text gives the normal height of a button.
  await expect(remove).toBeVisible();
  expect((await remove.boundingBox())!.height).toBe(44);
});
