import { expect, test } from '@playwright/test';
import { card, cardsOn, drag, list, makeBoard, moveByKeyboard, newEmail, ownAddress, PASSWORD, saving, signedUp, touch } from './helpers.ts';

test('a user signs up, builds a board and drags a card to the other list', async ({ page, isMobile }) => {
  await page.setExtraHTTPHeaders(ownAddress());
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign up' }).click();
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();

  await expect(page.getByText('You have no boards yet')).toBeVisible();
  await page.getByLabel('New board name').fill('Work');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByText('This board has no lists yet')).toBeVisible();

  for (const name of ['To do', 'Done']) {
    await page.getByLabel('New list name').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(page, name)).toContainText('No cards yet');
  }
  await list(page, 'To do').getByLabel('New card title').fill('Write the report');
  await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
  await expect(cardsOn(page, 'To do')).toHaveText(['Write the report']);

  await saving(page, () => drag(page, isMobile, card(page, 'Write the report'), list(page, 'Done').getByRole('heading')));
  await expect(cardsOn(page, 'Done')).toHaveText(['Write the report']);

  await page.reload();
  await expect(cardsOn(page, 'Done')).toHaveText(['Write the report']);
  await expect(cardsOn(page, 'To do')).toHaveCount(0);
});

test('a card moves within its list, and between cards of another', async ({ page, isMobile }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one', 'two', 'three'], done: ['x', 'y'] });
  await page.goto(`/boards/${board.id}`);

  await saving(page, () => drag(page, isMobile, card(page, 'three'), card(page, 'one')));
  await expect(cardsOn(page, 'todo')).toHaveText(['three', 'one', 'two']);
  await saving(page, () => drag(page, isMobile, card(page, 'three'), card(page, 'two')));
  await expect(cardsOn(page, 'todo')).toHaveText(['one', 'two', 'three']);

  await saving(page, () => drag(page, isMobile, card(page, 'one'), card(page, 'y')));
  await expect(cardsOn(page, 'done')).toHaveText(['x', 'one', 'y']);
  await page.reload();
  await expect(cardsOn(page, 'done')).toHaveText(['x', 'one', 'y']);
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'three']);
});

test('a card moves by keyboard', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one', 'two'] });
  await page.goto(`/boards/${board.id}`);
  await page.getByRole('button', { name: 'one', exact: true }).focus();
  await saving(page, async () => {
    for (const key of ['Space', 'ArrowDown', 'Space']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(200);
    }
  });
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'one']);
});

test('a swipe over a card scrolls the lists and moves nothing', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only');
  await signedUp(page);
  const board = await makeBoard(page, { first: ['one'], second: [], third: [] });
  await page.goto(`/boards/${board.id}`);
  const box = (await card(page, 'one').boundingBox())!;
  const from = { x: box.x + box.width - 20, y: box.y + box.height / 2 };

  const finger = await touch(page);
  await finger.start(from);
  await finger.move(from, { x: from.x - 200, y: from.y }, 6);
  await finger.end();

  await expect.poll(async () => (await card(page, 'one').boundingBox())!.x).toBeLessThan(box.x - 50);
  await expect(cardsOn(page, 'first')).toHaveText(['one']);
});

test('logging out and in again', async ({ page }) => {
  const { email } = await signedUp(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong horse');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
  await expect(page.getByLabel('Email')).toHaveValue(email);

  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('the board reloads when the user returns to the tab', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: [] });
  await page.goto(`/boards/${board.id}`);
  await expect(list(page, 'todo')).toBeVisible();

  await page.request.post(`/api/lists/${board.lists.todo}/cards`, { data: { title: 'from elsewhere' } });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(cardsOn(page, 'todo')).toHaveText(['from elsewhere']);
});

test('a card moves to another list by keyboard', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one'], done: ['x'] });
  await page.goto(`/boards/${board.id}`);
  await saving(page, () => moveByKeyboard(page, 'one', 'ArrowRight'));
  await expect(cardsOn(page, 'todo')).toHaveCount(0);
  await expect(cardsOn(page, 'done')).toContainText(['one']);
});

test('a card held at the screen edge scrolls slowly enough to stop at a list', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone-sized screen');
  await page.setViewportSize({ width: 390, height: 844 });
  await signedUp(page);
  const board = await makeBoard(page, { first: ['one'], second: [], third: [], fourth: [], fifth: [] });
  await page.goto(`/boards/${board.id}`);
  const box = (await card(page, 'one').boundingBox())!;
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const edge = { x: 390 - 4, y: from.y };
  const left = async (name: string) => (await list(page, name).boundingBox())!.x;
  const start = await left('third');

  const finger = await touch(page);
  await finger.start(from);
  await page.waitForTimeout(400);
  await finger.move(from, edge);
  await expect.poll(() => left('third')).toBeLessThan(start - 20);
  const before = { x: await left('third'), at: Date.now() };
  await page.waitForTimeout(500);
  const speed = ((before.x - (await left('third'))) / (Date.now() - before.at)) * 1000;
  // Pixels a second: a list is about 280 wide, so there is time to see it and stop.
  expect(speed).toBeGreaterThan(150);
  expect(speed).toBeLessThan(700);

  // Stop when the third list is in view, a moment late as a person would be.
  await expect.poll(() => left('third'), { intervals: [50] }).toBeLessThan(150);
  await page.waitForTimeout(250);
  await finger.move(edge, { x: 195, y: from.y }, 1);
  await page.waitForTimeout(150);
  await saving(page, async () => void (await finger.end()));
  await expect(cardsOn(page, 'third')).toHaveText(['one']);
});
