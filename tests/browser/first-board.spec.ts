import type { Page } from '@playwright/test';
import {
  addCard,
  addList,
  boardWithCards,
  card,
  createBoard,
  drag,
  expect,
  expectCards,
  list,
  moveSaved,
  signUp,
  test,
} from './fixtures.js';

test('a user signs up, creates a board, adds lists and cards, drags them and finds the order after a reload', async ({
  page,
}) => {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    // The first visit asks who is logged in and is told "nobody".
    if (message.type() === 'error' && !message.text().includes('401')) problems.push(message.text());
  });

  await boardWithCards(page);

  await moveSaved(page, () => drag(page, card(page, 'A'), card(page, 'C')));
  await expectCards(page, 'To do', ['B', 'C', 'A']);

  // To an empty list.
  await moveSaved(page, () => drag(page, card(page, 'C'), list(page, 'Done').locator('ul')));
  await expectCards(page, 'Done', ['C']);
  await expectCards(page, 'To do', ['B', 'A']);

  // To a list with a card, taking that card's place.
  await moveSaved(page, () => drag(page, card(page, 'A'), card(page, 'C')));
  await expectCards(page, 'Done', ['A', 'C']);
  await expectCards(page, 'To do', ['B']);

  await page.reload();
  await expectCards(page, 'To do', ['B']);
  await expectCards(page, 'Done', ['A', 'C']);
  expect(problems).toEqual([]);
});

/**
 * Picks up the focused card and waits until it takes arrow keys. The drag library starts listening
 * in a timer, which a busy page may run after it has announced the card and after the next key
 * press. A timer queued later runs after that one.
 */
async function pickUp(page: Page, title: string, listName: string) {
  await card(page, title).focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[aria-live]')).toHaveText(`${title} is over ${listName}.`);
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
}

test('cards can be moved with the keyboard', async ({ page }) => {
  await boardWithCards(page);
  const announced = page.locator('[aria-live]');

  await pickUp(page, 'A', 'To do');
  await page.keyboard.press('ArrowDown');
  await expect(card(page, 'B')).toHaveAttribute('style', /translate3d\(0px, -/);
  await moveSaved(page, () => page.keyboard.press('Space'));
  await expectCards(page, 'To do', ['B', 'A', 'C']);

  await pickUp(page, 'B', 'To do');
  await page.keyboard.press('ArrowRight');
  await expect(announced).toHaveText('B is over Done.');
  await moveSaved(page, () => page.keyboard.press('Space'));
  await expectCards(page, 'Done', ['B']);

  await page.reload();
  await expectCards(page, 'To do', ['A', 'C']);
  await expectCards(page, 'Done', ['B']);
});

test('a drag that is called off changes nothing', async ({ page }) => {
  await boardWithCards(page);
  let moves = 0;
  page.on('request', (request) => void (request.url().endsWith('/move') && moves++));

  await card(page, 'A').hover();
  await page.mouse.down();
  const done = (await list(page, 'Done').boundingBox())!;
  await page.mouse.move(done.x + 50, done.y + 60, { steps: 15 });
  await expectCards(page, 'Done', ['A']);
  await page.keyboard.press('Escape');
  await page.mouse.up();

  await expectCards(page, 'To do', ['A', 'B', 'C']);
  await expectCards(page, 'Done', []);
  expect(moves).toBe(0);
});

test('lists are side by side', async ({ page }) => {
  await boardWithCards(page);
  const todo = (await list(page, 'To do').boundingBox())!;
  const done = (await list(page, 'Done').boundingBox())!;
  expect(done.y).toBe(todo.y);
  expect(done.x).toBeGreaterThan(todo.x + todo.width);
});

test('My boards lists the boards of this user only', async ({ page, browser, baseURL }) => {
  await signUp(page);
  await createBoard(page, 'Mine');
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Secret');
  const address = page.url();

  const other = await (await browser.newContext({ baseURL })).newPage();
  await signUp(other, 'Eve');
  await expect(other.getByText('You have no boards yet.')).toBeVisible();
  await other.goto(address);
  await expect(other.getByRole('alert')).toHaveText('Board not found.');
  await expect(other.getByText('Secret')).toHaveCount(0);
  await other.getByRole('link', { name: 'Back to My boards' }).click();
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await other.context().close();
});

test('a card let go below the cards of its list is placed last', async ({ page }) => {
  await boardWithCards(page);
  await moveSaved(page, () => drag(page, card(page, 'A'), list(page, 'To do').getByLabel('Card title')));
  await expectCards(page, 'To do', ['B', 'C', 'A']);
});
