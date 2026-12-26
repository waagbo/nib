import { expect, type Locator, type Page } from '@playwright/test';
import { card, cardsIn, list, openBoard, post, signedUp, test, violations, down } from './helpers.js';

/** A small phone, worked with a finger. */
test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

/** What a finger needs to hit a control without hitting its neighbour, in CSS pixels. */
const TAP_SIZE = 44;

/** The controls on the screen that are too small to tap, with their size. */
const tooSmall = (scope: Page | Locator) =>
  scope.locator('button:visible, [role=button]:visible, input:visible, select:visible, textarea:visible, a:visible').evaluateAll(
    (controls, size) =>
      controls.flatMap((control) => {
        const { width, height } = control.getBoundingClientRect();
        const name = control.getAttribute('aria-label') ?? control.textContent;
        return width < size || height < size ? [`${name}: ${Math.round(width)}×${Math.round(height)}`] : [];
      }),
    TAP_SIZE,
  );

test('the buttons, links and fields of a board are large enough to tap', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'], Done: [] });
  await expect(page.getByRole('button', { name: 'Move list To do right' })).toBeVisible();
  expect(await tooSmall(page)).toEqual([]);

  await page.getByRole('button', { name: 'alpha' }).tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(await tooSmall(page)).toEqual([]);
});

test('the log-in screen and My boards are large enough to tap', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  expect(await tooSmall(page)).toEqual([]);

  await signedUp(page);
  await post(page, '/api/boards', { name: 'W' });
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'W', exact: true })).toBeVisible();
  expect(await tooSmall(page)).toEqual([]);
});

test('opening a card does not bring up the keyboard', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'] });
  await page.getByRole('button', { name: 'alpha' }).tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // The keyboard comes up for a text field with the focus. The dialog keeps it instead, so that
  // Escape and a screen reader still start there.
  await expect(dialog).toBeFocused();

  await dialog.getByLabel('Title').tap();
  await expect(dialog.getByLabel('Title')).toBeFocused();
});

/** A finger on the screen, as the browser gets it: it can scroll, unlike events made in the page. */
async function finger(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  return {
    down: (point: { x: number; y: number }) => send('touchStart', point),
    async move(from: { x: number; y: number }, to: { x: number; y: number }, steps = 20) {
      for (let step = 1; step <= steps; step++) {
        const at = (start: number, end: number) => start + ((end - start) * step) / steps;
        await send('touchMove', { x: at(from.x, to.x), y: at(from.y, to.y) });
        await page.waitForTimeout(16);
      }
    },
    up: () => send('touchEnd'),
  };
}

const middle = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** How far the lists are scrolled sideways. */
const scrolled = (page: Page) => page.locator('.lists').evaluate((lists) => lists.scrollLeft);

for (const width of [320, 360]) {
  test(`at ${width} pixels the lists scroll sideways, and the page does not`, async ({ page }) => {
    await page.setViewportSize({ width, height: 640 });
    const long = 'Antidisestablishmentarianism'.repeat(3);
    await openBoard(page, { [long]: [long], Doing: [], Done: [] });

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    // The next list shows at the edge, so that it can be seen that there is more.
    const next = (await list(page, 'Doing').boundingBox())!;
    expect(next.x).toBeLessThan(width - 16);
  });
}

test('a swipe over a card scrolls the lists and leaves the card', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'], Doing: [], Done: [] });
  const moves: string[] = [];
  page.on('request', (request) => request.url().endsWith('/move') && moves.push(request.url()));
  const touch = await finger(page);
  const from = await middle(card(page, 'alpha'));
  const to = { x: from.x - 130, y: from.y };

  await touch.down(from);
  await touch.move(from, to, 8);
  await touch.up();

  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
  expect(moves).toEqual([]);
});

test('press and hold drags a card to another list, within the Content Security Policy', async ({ page }) => {
  const refused = await violations(page);
  await openBoard(page, { 'To do': ['alpha'], Doing: ['bravo'] });
  const touch = await finger(page);
  const from = await middle(card(page, 'alpha'));
  // The edge of the next list is on the screen; a finger there is over that list.
  const bravo = (await card(page, 'bravo').boundingBox())!;
  const to = { x: bravo.x + 20, y: bravo.y + bravo.height / 2 };
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));

  await touch.down(from);
  await page.waitForTimeout(400);
  await touch.move(from, to);
  await page.waitForTimeout(150);
  await touch.up();

  expect((await saved).status()).toBe(200);
  await expect(cardsIn(page, 'Doing')).toContainText(['alpha']);
  await page.reload();
  await expect(cardsIn(page, 'Doing')).toContainText(['alpha']);
  expect(refused).toEqual([]);
});

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1280, height: 720 }, hasTouch: false, isMobile: false });

  test('the controls stay compact, and a card opens ready to type in its title', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    const rename = (await page.getByRole('button', { name: 'Rename list To do' }).boundingBox())!;
    expect(rename.height).toBeLessThan(TAP_SIZE);

    await page.getByRole('button', { name: 'alpha' }).click();
    await expect(page.getByRole('dialog').getByLabel('Title')).toBeFocused();
  });
});

test('a card held at the edge scrolls the lists slowly enough to stop at one that was off screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await openBoard(page, { 'To do': ['alpha'], Doing: [], Review: [], Done: [], Later: [] });
  const touch = await finger(page);
  const from = await middle(card(page, 'alpha'));
  const edge = { x: 385, y: from.y };
  await touch.down(from);
  await page.waitForTimeout(400);
  await touch.move(from, edge);

  const start = await scrolled(page);
  await page.waitForTimeout(1000);
  const inOneSecond = (await scrolled(page)) - start;
  // A list and its gap take 288 pixels. Faster than two of them a second, and a finger cannot stop in time.
  expect(inOneSecond).toBeGreaterThan(100);
  expect(inOneSecond).toBeLessThan(2 * 288);

  // Review is the third list: off screen at the start.
  await expect.poll(async () => (await list(page, 'Review').boundingBox())!.x, { intervals: [50] }).toBeLessThan(200);
  const review = (await list(page, 'Review').boundingBox())!;
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await touch.move(edge, { x: review.x + 60, y: from.y }, 5);
  await page.waitForTimeout(150);
  await touch.up();

  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(cardsIn(page, 'Review')).toHaveText(['alpha']);
});

for (const width of [320, 390]) {
  test(`at ${width} pixels Log out shares its row, and a long title has the whole width`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await signedUp(page, 'Alexandra Konstantinopoulou');
    const board = await post(page, '/api/boards', { name: 'Website relaunch and summer campaign' });
    await page.goto(`/boards/${board.id}`);

    const header = page.getByRole('banner');
    const title = header.getByRole('heading', { name: 'Website relaunch' });
    await expect(title).toBeVisible();
    const link = header.getByRole('link', { name: 'My boards' });
    const logOut = header.getByRole('button', { name: 'Log out' });
    expect(Math.abs((await middle(logOut)).y - (await middle(link)).y)).toBeLessThan(4);
    // The screen, less the margin of 16 pixels on each side.
    expect((await title.boundingBox())!.width).toBe(width - 32);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(await tooSmall(page.locator('header'))).toEqual([]);

    await page.route('**/api/logout', down);
    await logOut.click();
    const failure = header.getByRole('alert');
    await expect(failure).toContainText('You are still logged in');
    const box = (await failure.boundingBox())!;
    expect(box.width).toBe(width - 32);
    expect(box.y).toBeGreaterThan((await title.boundingBox())!.y);
    await expect(failure).toHaveCSS('margin-bottom', '0px');
  });
}
