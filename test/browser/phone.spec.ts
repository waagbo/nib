import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { addListByApi, boardPage, card, cardsIn, dialog, list, members } from './helpers.ts';

// A small phone with a touch screen.
const screen = { width: 375, height: 667 };
test.use({ viewport: screen, hasTouch: true, isMobile: true });

/** Names that are as long as the limits, without a space. */
const long = (letter: string) => letter.repeat(100);

async function addList(page: Page, boardId: string, name: string) {
  return (await page.request.post(`/api/boards/${boardId}/lists`, { data: { name } })).json();
}

type Point = { x: number; y: number };

async function centre(target: Locator): Promise<Point> {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Puts one finger down, waits, moves it and lifts it. Chrome makes scrolls from this, as from a real finger. */
async function finger(page: Page, touch: CDPSession, from: Point, to: Point, hold = 0) {
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  if (hold) await page.waitForTimeout(hold);
  for (let step = 1; step <= 12; step++) {
    const point = { x: from.x + ((to.x - from.x) * step) / 12, y: from.y + ((to.y - from.y) * step) / 12 };
    await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] });
    await page.waitForTimeout(16);
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The page is no wider than the screen. */
async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen.width);
}

/** Each button, field and Card that the screen shows is high enough for a finger. */
async function expectTouchSizes(page: Page) {
  const controls = page.locator('button, input, select, textarea, header a, [role="button"]').filter({ visible: true });
  expect(await controls.count()).toBeGreaterThan(0);
  const small = await controls.evaluateAll((elements) => elements
    .filter((e) => e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)
    .map((e) => `${e.tagName} "${e.getAttribute('aria-label') ?? e.textContent}"`));
  expect(small).toEqual([]);
}

test('no screen scrolls sideways, and each control is high enough', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectTouchSizes(page);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expectNoSidewaysScroll(page);
  await expectTouchSizes(page);

  await page.request.post('/api/signup', { data: { name: long('N'), email: 'wide@example.com', password: 'correct horse' } });
  const board = await (await page.request.post('/api/boards', { data: { name: long('B') } })).json();
  await page.goto('/');
  await expect(page.getByRole('link', { name: long('B') })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectTouchSizes(page);

  const todo = await addList(page, board.id, long('L'));
  await addList(page, board.id, 'Done');
  await page.request.post(`/api/lists/${todo.id}/cards`, { data: { title: long('C'), dueDate: '2030-05-17' } });
  await page.goto(`/boards/${board.id}`);
  await expect(card(page, `${long('C')} Due May 17, 2030`)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectTouchSizes(page);
  // The Lists do scroll sideways.
  expect(await page.locator('.lists').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);

  await page.getByRole('button', { name: 'Rename board' }).tap();
  await page.getByRole('button', { name: 'Rename list Done' }).tap();
  await expect(page.getByLabel('List name')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectTouchSizes(page);
});

test('a tap opens a Card, and the open Card fits on the screen', async ({ page }) => {
  await boardPage(page, 'tap@example.com');
  await card(page, 'Card A').tap();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Card A');
  const box = (await dialog(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
  expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
  // Each field and button is in view without a scroll.
  expect(await dialog(page).evaluate((e) => e.scrollHeight <= e.clientHeight && e.scrollWidth <= e.clientWidth)).toBe(true);
  await expectTouchSizes(page);
});

test('a swipe scrolls the Lists, and a long press drags a Card', async ({ page }) => {
  await boardPage(page, `touch-${test.info().repeatEachIndex}@example.com`);
  await addListByApi(page, 'Done');
  await page.reload();
  const touch = await page.context().newCDPSession(page);
  const lists = page.locator('.lists');
  let moves = 0;
  page.on('request', (r) => { if (r.url().endsWith('/move')) moves++; });

  // A swipe that starts on a Card.
  const start = await centre(card(page, 'Card A'));
  await finger(page, touch, start, { x: start.x - 120, y: start.y });
  await expect.poll(() => lists.evaluate((e) => e.scrollLeft)).toBeGreaterThan(50);
  await expect(dialog(page)).toHaveCount(0);
  expect(moves).toBe(0);
  // The swipe has momentum. A finger that comes down during it only stops the scroll.
  let last = -1;
  await expect.poll(async () => {
    const before = last;
    last = await lists.evaluate((e) => e.scrollLeft);
    return last === before;
  }, { intervals: [300] }).toBe(true);
  await lists.evaluate((e) => { e.scrollLeft = 0; });

  // A long press, then a move to the List "Done".
  const target = (await list(page, 'Done').getByRole('list').boundingBox())!;
  const saved = page.waitForResponse((r) => r.url().endsWith('/move'));
  await finger(page, touch, await centre(card(page, 'Card A')), { x: target.x + 40, y: target.y + 20 }, 400);
  expect((await saved).status()).toBe(200);
  await expect(dialog(page)).toHaveCount(0);
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B']);
  await expect(cardsIn(page, 'Done')).toHaveText(['Card A']);
});

test('a long Board name and many Members leave the Lists on the first screen', async ({ page }) => {
  await page.request.post('/api/signup', { data: { name: 'O', email: 'crowd@example.com', password: 'correct horse' } });
  const board = await (await page.request.post('/api/boards', { data: { name: 'Plan the launch of the new product '.repeat(3).slice(0, 100) } })).json();
  const todo = await addList(page, board.id, 'To do');
  await page.request.post(`/api/lists/${todo.id}/cards`, { data: { title: 'Card A' } });
  const others = await page.context().browser()!.newContext({ baseURL: test.info().project.use.baseURL });
  for (let number = 1; number <= 8; number++) {
    const email = `crowd-${number}@example.com`;
    await others.request.post('/api/signup', { data: { name: `Person ${number}`, email, password: 'correct horse' } });
    await page.request.post(`/api/boards/${board.id}/members`, { data: { email } });
  }
  await others.close();
  await page.goto(`/boards/${board.id}`);
  await expect(members(page).getByRole('listitem')).toHaveCount(9);
  await expect(card(page, 'Card A')).toBeInViewport({ ratio: 1 });
  // Each Member is still within reach.
  await members(page).getByRole('button', { name: 'Remove Person 8' }).scrollIntoViewIfNeeded();
  await expect(members(page).getByRole('button', { name: 'Remove Person 8' })).toBeInViewport();
});

test('a Member with a long name fits in the open Card, and can reach "Leave board"', async ({ page }) => {
  await boardPage(page, 'long-member@example.com');
  const id = new URL(page.url()).pathname.split('/')[2];
  const context = await page.context().browser()!.newContext({
    baseURL: test.info().project.use.baseURL, viewport: screen, hasTouch: true, isMobile: true,
  });
  const other = await context.newPage();
  await other.request.post('/api/signup', { data: { name: long('M'), email: 'long-name@example.com', password: 'correct horse' } });
  await page.request.post(`/api/boards/${id}/members`, { data: { email: 'long-name@example.com' } });

  await other.goto(`/boards/${id}`);
  await expect(members(other).getByRole('button', { name: 'Leave board' })).toBeVisible();
  await expectNoSidewaysScroll(other);
  await expectTouchSizes(other);

  await card(other, 'Card A').tap();
  await dialog(other).getByLabel('Assignee').selectOption({ label: long('M') });
  await dialog(other).getByLabel('Title').fill('  ');
  await dialog(other).getByRole('button', { name: 'Save' }).tap();
  await expect(dialog(other).getByRole('alert')).toBeVisible();
  const box = (await dialog(other).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(screen.width);
  expect(box.y + box.height).toBeLessThanOrEqual(screen.height);
  expect(await dialog(other).evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await context.close();
});

test('a finger that moves before the press is long enough does not drag', async ({ page }) => {
  await boardPage(page, `press-${test.info().repeatEachIndex}@example.com`);
  const touch = await page.context().newCDPSession(page);
  const announced = page.locator('[aria-live]');
  const start = await centre(card(page, 'Card A'));
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = start.y) => touch.send(
    'Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: start.x, y }] });

  // Chrome does not send a move of a few pixels to the page. Thus this move is a long one.
  await send('touchStart');
  await send('touchMove', start.y + 40);
  await page.waitForTimeout(400);
  await expect(announced).toHaveText('');
  await send('touchEnd');

  // The same finger, held still.
  await send('touchStart');
  await page.waitForTimeout(400);
  await expect(announced).toContainText('over droppable area');
  await send('touchEnd');
});

test('only a narrow screen limits the height of the list of Members', async ({ page }) => {
  await boardPage(page, 'edge@example.com');
  const height = () => members(page).getByRole('list').evaluate((e) => getComputedStyle(e).maxHeight);
  await page.setViewportSize({ width: 600, height: 667 });
  await expect.poll(height).not.toBe('none');
  await page.setViewportSize({ width: 601, height: 667 });
  await expect.poll(height).toBe('none');
});
