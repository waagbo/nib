import { card, expect, list, openBoard, test, titles } from './fixtures.js';

test('a card is opened and moved with the keyboard, and Esc closes it', async ({ page }) => {
  await openBoard(page, { 'To do': ['one', 'two'], Done: ['three'] });
  await card(page, 'one').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Card' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'one')).toBeFocused();

  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await expect(titles(page, 'To do')).toHaveText(['two', 'one']);
  await page.keyboard.press('ArrowRight');
  await expect(titles(page, 'Done')).toHaveText(['three', 'one']);
  await page.keyboard.press('ArrowUp');
  await expect(card(page, 'one')).toBeFocused();
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await page.keyboard.press('Space');
  await saved;
  await page.reload();
  await expect(titles(page, 'Done')).toHaveText(['one', 'three']);
});

test('Esc puts a card that was picked up back', async ({ page }) => {
  await openBoard(page, { 'To do': ['one'], Done: [] });
  await card(page, 'one').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(titles(page, 'To do')).toHaveText(['one']);
  await expect(titles(page, 'Done')).toHaveText([]);
});

test('on a phone you swipe sideways between lists, starting on a card too', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'touch screen only');
  await openBoard(page, { 'To do': ['one'], Doing: [], Done: [] });
  await expect(list(page, 'Done')).not.toBeInViewport();
  const box = (await card(page, 'one').boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: box.y + box.height / 2 }] });
  const from = box.x + box.width / 2 + 100;
  for (let swipe = 0; swipe < 3; swipe++) {
    await touch('touchStart', from);
    for (let step = 1; step <= 8; step++) {
      await touch('touchMove', from - step * 30);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd');
    await page.waitForTimeout(500);
  }
  await expect(list(page, 'Done')).toBeInViewport();
  await expect(titles(page, 'To do')).toHaveText(['one']);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the page itself never scrolls sideways', async ({ page }) => {
  await openBoard(page, { ['A'.repeat(100)]: ['b'.repeat(200)], Done: [] });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('a click elsewhere puts a picked-up card back', async ({ page }) => {
  await openBoard(page, { 'To do': ['one'], Done: [] });
  await card(page, 'one').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.getByRole('heading', { level: 1 }).click();
  await expect(titles(page, 'To do')).toHaveText(['one']);
});

test('putting down a card that was deleted meanwhile says so', async ({ page }) => {
  const board = await openBoard(page, { 'To do': ['one'], Done: [] });
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/lists/*/cards', async (route) => (await gate, route.continue()));
  await list(page, 'Done').getByLabel('New card title').fill('two');
  await list(page, 'Done').getByRole('button', { name: 'Add card' }).click();
  await card(page, 'one').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.request.delete(`/api/cards/${board.cards.one}`);
  const reread = page.waitForResponse((response) => response.url().endsWith(`/api/boards/${board.id}`));
  release();
  await reread;
  await page.keyboard.press('Space');
  await expect(page.getByRole('alert')).toContainText('could not be moved');
  await expect(card(page, 'one')).toHaveCount(0);
  await expect(card(page, 'two')).toBeVisible();
});

test('a card is put down where it was carried, also when the lists were reordered meanwhile', async ({ page }) => {
  const board = await openBoard(page, { 'To do': ['one'], Done: [] });
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/lists/*/cards', async (route) => (await gate, route.continue()));
  await list(page, 'Done').getByLabel('New card title').fill('two');
  await list(page, 'Done').getByRole('button', { name: 'Add card' }).click();
  await card(page, 'one').focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.request.patch(`/api/lists/${board.lists['To do']}`, { data: { position: 1 } });
  const reread = page.waitForResponse((response) => response.url().endsWith(`/api/boards/${board.id}`));
  release();
  await reread;
  await page.keyboard.press('Space');
  await expect(titles(page, 'Done')).toContainText(['one']);
  await expect(titles(page, 'To do')).toHaveText([]);
});
