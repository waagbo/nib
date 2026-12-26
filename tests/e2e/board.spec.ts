import { expect, test } from '@playwright/test';
import {
  addCard,
  addCardElsewhere,
  boardWithTwoLists,
  cards,
  drag,
  list,
  moved,
  newEmail,
  signUp,
} from './board-page.js';

test('sign up, make a board, and move a card that stays moved after a reload', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');

  const saved = moved(page);
  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));
  await saved;
  await page.reload();

  await expect(cards(page, 'Done')).toHaveText(['Write notes']);
  await expect(cards(page, 'To do')).toHaveCount(0);

  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
});

test('a card dragged within its list keeps its new place', async ({ page }) => {
  await boardWithTwoLists(page);
  for (const title of ['A', 'B', 'C']) await addCard(page, 'To do', title);

  const saved = moved(page);
  await drag(page, cards(page, 'To do').nth(0), cards(page, 'To do').nth(2));
  await expect(cards(page, 'To do')).toHaveText(['B', 'C', 'A']);
  await saved;
  await page.reload();

  await expect(cards(page, 'To do')).toHaveText(['B', 'C', 'A']);
});

test('a failed move reloads the board', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');
  await addCardElsewhere(page, 'Done', 'Added elsewhere');
  await page.route('**/api/cards/*/move', (route) =>
    route.fulfill({ status: 500, json: { error: 'something went wrong' } }),
  );

  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));

  await expect(page.getByRole('alert')).toContainText('something went wrong');
  await expect(cards(page, 'Done')).toHaveText(['Added elsewhere']);
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
});

test('a failed addition reloads the board and keeps what was typed', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCardElsewhere(page, 'Done', 'Added elsewhere');
  await page.route('**/api/lists/*/cards', (route) => route.abort());

  const input = list(page, 'To do').getByLabel('Card title');
  await input.fill('Write notes');
  await input.press('Enter');

  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(cards(page, 'Done')).toHaveText(['Added elsewhere']);
  await expect(input).toHaveValue('Write notes');
});

test('a refused sign-up says why', async ({ page, browser }) => {
  const email = newEmail();
  await page.goto('/');
  await signUp(page, email);
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await signUp(other, email.toUpperCase());

  await expect(other.getByRole('alert')).toContainText('already taken');
});

test('a board is hidden from the signed-out and from non-members', async ({ page, browser }) => {
  await boardWithTwoLists(page);

  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await expect(other.getByRole('button', { name: 'Sign up' })).toBeVisible();
  await signUp(other);

  await expect(other.getByText('This board does not exist')).toBeVisible();
  await expect(other.getByText('To do')).toHaveCount(0);
});

test('when the reload fails too, unsaved changes are not shown as saved, and can be retried', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');
  await addCard(page, 'To do', 'Already moved');
  const saved = moved(page);
  await drag(page, cards(page, 'To do').nth(1), list(page, 'Done').getByRole('list'));
  await saved;
  await addCardElsewhere(page, 'Done', 'Added elsewhere');
  await page.route('**/api/cards/*/move', (route) => route.abort());
  await page.route('**/api/boards/*', (route) => route.abort());

  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));

  await expect(page.getByRole('alert')).toContainText('could not be loaded');
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
  await expect(cards(page, 'Done')).toHaveText(['Already moved']);

  await page.unroute('**/api/boards/*');
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(cards(page, 'Done')).toHaveText(['Already moved', 'Added elsewhere']);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a board that fails to load can be retried', async ({ page }) => {
  await boardWithTwoLists(page);
  await page.route('**/api/boards/*', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('could not reach the server');

  await page.unroute('**/api/boards/*');
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(list(page, 'To do')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
