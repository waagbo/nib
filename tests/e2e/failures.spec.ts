import { expect, test, type Page } from '@playwright/test';
import { addCard, addList, card, centre, createBoard, dragWithoutWaiting, failure, signUp, titles } from '../support/board.js';

async function boardWithCards(page: Page) {
  await signUp(page);
  await createBoard(page, 'Moves');
  await addList(page, 'To do');
  for (const title of ['Alpha', 'Bravo', 'Charlie']) await addCard(page, 'To do', title);
}

test('after a failed move with another queued behind it, the screen matches the server', async ({ page, hasTouch }) => {
  await boardWithCards(page);
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  let moves = 0;
  await page.route('**/move', async (route) => {
    if (++moves > 1) return route.continue();
    await held;
    await route.fulfill(failure);
  });

  await dragWithoutWaiting(page, hasTouch, await centre(card(page, 'Charlie')), await centre(card(page, 'Alpha')));
  await expect(titles(page, 'To do')).toHaveText(['Charlie', 'Alpha', 'Bravo']);
  await dragWithoutWaiting(page, hasTouch, await centre(card(page, 'Bravo')), await centre(card(page, 'Charlie')));
  await expect(titles(page, 'To do')).toHaveText(['Bravo', 'Charlie', 'Alpha']);

  const saved = page.waitForResponse((response) => response.url().endsWith('/move') && response.ok());
  fail();
  await saved;

  // The server only ever got the second move: Bravo to the top.
  await expect(page.getByRole('alert')).toHaveText('The card was not moved: something went wrong');
  await expect(titles(page, 'To do')).toHaveText(['Bravo', 'Alpha', 'Charlie']);
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Bravo', 'Alpha', 'Charlie']);
});

test('a failed log out keeps the app and can be tried again', async ({ page }) => {
  await signUp(page);
  await page.route('**/api/logout', (route) => route.fulfill(failure), { times: 1 });

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('alert')).toHaveText('Could not log out: something went wrong');
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('when asking who is logged in fails, it can be tried again', async ({ page }) => {
  await signUp(page);
  await page.route('**/api/me', (route) => route.abort());
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText('could not reach the server');

  await page.unroute('**/api/me');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a session that has ended returns to the login screen', async ({ page, context }) => {
  await boardWithCards(page);
  await context.clearCookies();
  await page.getByLabel('New list name').fill('Done');
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
});

test('acting on something already gone reloads the board', async ({ page, hasTouch }) => {
  await boardWithCards(page);
  const boardId = page.url().split('/').pop()!;
  const gone = { status: 404, json: { error: 'list not found' } };
  // Something added behind the screen's back shows that the board was read again.
  const addElsewhere = (name: string) => page.request.post(`/api/boards/${boardId}/lists`, { data: { name } });

  await addElsewhere('Added elsewhere');
  await page.route('**/cards', (route) => route.fulfill(gone), { times: 1 });
  await page.getByRole('region', { name: 'To do' }).getByLabel('New card title').fill('Delta');
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click();
  await expect(page.getByRole('alert')).toHaveText('list not found');
  await expect(page.getByRole('region', { name: 'Added elsewhere' })).toBeVisible();

  await page.reload();
  await addElsewhere('And another');
  await page.route('**/move', (route) => route.fulfill(gone), { times: 1 });
  await dragWithoutWaiting(page, hasTouch, await centre(card(page, 'Charlie')), await centre(card(page, 'Alpha')));
  await expect(page.getByRole('region', { name: 'And another' })).toBeVisible();
  await expect(titles(page, 'To do')).toHaveText(['Alpha', 'Bravo', 'Charlie']);
});

test('a board that fails to load says so, with the way back still there', async ({ page }) => {
  await boardWithCards(page);
  await page.route('**/api/boards/*', (route) => route.fulfill(failure));
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await page.unroute('**/api/boards/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Moves' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.route('**/api/boards/*', (route) => route.fulfill(failure));
  await page.reload();
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Moves' })).toBeVisible();
});

test('a failed add says so and keeps what was typed, to try again', async ({ page }) => {
  await signUp(page);
  await page.route('**/api/boards', (route) => (route.request().method() === 'POST' ? route.fulfill(failure) : route.continue()));
  await page.getByLabel('New board name').fill('Launch');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(page.getByLabel('New board name')).toHaveValue('Launch');

  await page.unroute('**/api/boards');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name: 'Launch' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a reload that fails keeps the board on screen, and can be tried again', async ({ page }) => {
  await boardWithCards(page);
  const boardId = page.url().split('/').pop()!;
  await page.request.post(`/api/boards/${boardId}/lists`, { data: { name: 'Added elsewhere' } });
  await page.route('**/cards', (route) => route.fulfill({ status: 404, json: { error: 'list not found' } }), { times: 1 });
  await page.route('**/api/boards/*', (route) => route.fulfill(failure), { times: 1 });

  await page.getByRole('region', { name: 'To do' }).getByLabel('New card title').fill('Delta');
  await page.getByRole('region', { name: 'To do' }).getByRole('button', { name: 'Add card' }).click();

  await expect(page.getByText('Could not load the board: something went wrong')).toBeVisible();
  await expect(titles(page, 'To do')).toHaveText(['Alpha', 'Bravo', 'Charlie']);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('region', { name: 'Added elsewhere' })).toBeVisible();
  await expect(page.getByText('Could not load the board')).toHaveCount(0);
});
