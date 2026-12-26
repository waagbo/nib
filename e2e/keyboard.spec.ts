import { expect, test, type Page } from '@playwright/test';
import { cards, moveSaved, openBoard, sentMoves } from './open.js';

const card = (page: Page, title: string) => page.getByRole('button', { name: title, exact: true });

/** Presses the keys one by one, with time for the board to follow each one. */
async function press(page: Page, ...keys: string[]) {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(150);
  }
}

/** Picks up the card, moves it with the arrow keys, drops it and waits for the save. */
async function move(page: Page, title: string, ...arrows: string[]) {
  const saved = moveSaved(page);
  await card(page, title).focus();
  await press(page, 'Space', ...arrows, 'Space');
  await saved;
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(card(page, title)).toBeFocused();
}

test('a member moves a card up, down and to another list with the keyboard', async ({ page }) => {
  await openBoard(page, { 'To do': ['A', 'B', 'C'], Doing: ['X', 'Y'], Done: [] });

  await move(page, 'A', 'ArrowDown', 'ArrowDown');
  await expect(cards(page, 'To do')).toHaveText(['B', 'C', 'A']);
  await move(page, 'A', 'ArrowUp');
  await expect(cards(page, 'To do')).toHaveText(['B', 'A', 'C']);

  // To the same place in the next list, and then last in it.
  await move(page, 'A', 'ArrowRight');
  await expect(cards(page, 'Doing')).toHaveText(['X', 'A', 'Y']);
  await move(page, 'B', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown');
  await expect(cards(page, 'Doing')).toHaveText(['X', 'A', 'Y', 'B']);

  // Into an empty list, and back.
  await move(page, 'B', 'ArrowRight');
  await expect(cards(page, 'Done')).toHaveText(['B']);
  await move(page, 'B', 'ArrowLeft');
  await expect(cards(page, 'Doing')).toHaveText(['B', 'X', 'A', 'Y']);

  await page.reload();
  await expect(cards(page, 'To do')).toHaveText(['C']);
  await expect(cards(page, 'Doing')).toHaveText(['B', 'X', 'A', 'Y']);
});

test('Escape puts a picked up card back, and Enter opens a card', async ({ page }) => {
  await openBoard(page, { 'To do': ['A', 'B'] });
  const moves = sentMoves(page);

  await card(page, 'A').focus();
  await press(page, 'Space', 'ArrowDown', 'Escape');
  await expect(cards(page, 'To do')).toHaveText(['A', 'B']);
  await expect(page.getByRole('dialog')).toBeHidden();

  await press(page, 'Enter');
  await expect(page.getByRole('dialog').getByLabel('Title')).toHaveValue('A');
  expect(moves).toEqual([]);
});

test('the keyboard moves a card to lists that are not on the screen', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 500 });
  const titles = Array.from({ length: 10 }, (_, i) => `Card ${i + 1}`);
  await openBoard(page, { 'To do': titles, Doing: ['X'], Done: ['Y'] });

  await move(page, 'Card 10', 'ArrowRight', 'ArrowRight');
  await expect(cards(page, 'Done')).toHaveText(['Y', 'Card 10']);
  await move(page, 'Card 10', 'ArrowLeft', 'ArrowLeft');
  await expect(cards(page, 'To do').first()).toHaveText('Card 1');
  await expect(cards(page, 'Done')).toHaveText(['Y']);

  await move(page, 'Card 1', ...Array<string>(9).fill('ArrowDown'));
  await expect(cards(page, 'To do').last()).toHaveText('Card 1');
});

test('the arrow keys stop at the ends of the board', async ({ page }) => {
  await openBoard(page, { 'To do': ['A', 'B'], Doing: ['X'] });
  const moves = sentMoves(page);

  await card(page, 'A').focus();
  await press(page, 'Space', 'ArrowUp', 'ArrowLeft', 'Space');
  await expect(cards(page, 'To do')).toHaveText(['A', 'B']);
  expect(moves).toEqual([]);

  // One press more than there are places does not count.
  await move(page, 'A', 'ArrowDown', 'ArrowDown');
  await expect(cards(page, 'To do')).toHaveText(['B', 'A']);
  await move(page, 'A', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowUp');
  await expect(cards(page, 'Doing')).toHaveText(['A', 'X']);
});

for (const key of ['Enter', 'Tab']) {
  test(`${key} drops a picked up card, and does not open it`, async ({ page }) => {
    await openBoard(page, { 'To do': ['A', 'B'] });
    const saved = moveSaved(page);

    await card(page, 'A').focus();
    await press(page, 'Space', 'ArrowDown', key);
    await saved;

    await expect(cards(page, 'To do')).toHaveText(['B', 'A']);
    await expect(page.getByRole('dialog')).toBeHidden();
  });
}

test('the arrow keys follow a board that loads again during the drag', async ({ page }) => {
  await openBoard(page, { 'To do': ['A', 'B'], Doing: ['X'] });
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route('**/api/cards/*/move', async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { error: 'something went wrong' } });
  }, { times: 1 });
  await card(page, 'B').focus();
  await press(page, 'Space', 'ArrowRight', 'Space');
  await card(page, 'A').focus();
  await press(page, 'Space');

  // A different member adds a list. The failure of the first move loads the board again.
  await page.request.post(`/api/boards/${page.url().split('/').pop()}/lists`, { data: { name: 'Later' } });
  fail();
  await expect(page.getByRole('region', { name: 'Later' })).toBeVisible();
  const saved = moveSaved(page);
  await press(page, 'ArrowRight', 'ArrowRight', 'Space');
  await saved;

  await expect(cards(page, 'Later')).toHaveText(['A']);
});
