import { expect, type Page, type Route, test } from '@playwright/test';
import { card, cardsOn, drag, list, makeBoard, moveByKeyboard, newEmail, signedUp } from './helpers.ts';

const unavailable = (route: Route) =>
  route.fulfill({ status: 503, json: { error: 'The database is not available, try again soon' } });

/** Holds the answer to a request back until `release` is called. */
async function held(page: Page, path: string) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(path, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

for (const [screen, request] of [
  ['the start of the app', '**/api/me'],
  ['the boards', '**/api/boards'],
  ['a board', '**/api/boards/*'],
] as const) {
  test(`${screen} shows loading, then a failure that can be retried`, async ({ page }) => {
    await signedUp(page);
    const board = await makeBoard(page, { todo: ['one'] });
    const release = await held(page, request);
    await page.goto(screen === 'a board' ? `/boards/${board.id}` : '/');
    await expect(page.getByText('Loading…')).toBeVisible();
    release();
    await expect(page.getByText('Loading…')).toHaveCount(0);

    await page.route(request, unavailable);
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('The database is not available');
    await page.unroute(request);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: screen === 'a board' ? 'Work' : 'My boards' })).toBeVisible();
  });
}

test('a board that does not exist, or is another’s, says so', async ({ page }) => {
  await signedUp(page);
  await page.goto('/boards/999999');
  await expect(page.getByRole('alert')).toContainText('does not exist, or you have no access');
});

test('sign-up and login keep what was typed when they fail', async ({ page }) => {
  await page.route('**/api/{signup,login}', (route) => route.abort());
  for (const [path, button] of [
    ['/signup', 'Sign up'],
    ['/login', 'Log in'],
  ] as const) {
    await page.goto(path);
    if (path === '/signup') await page.getByLabel('Name').fill('Ada');
    await page.getByLabel('Email').fill('ada@example.com');
    await page.getByLabel('Password').fill('correct horse');
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('alert')).toHaveText('Could not reach the server');
    await expect(page.getByLabel('Email')).toHaveValue('ada@example.com');
    await expect(page.getByLabel('Password')).toHaveValue('correct horse');
  }
});

test('the name of a new board, list or card stays when saving fails', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: [] });
  const fail = (route: Route) => (route.request().method() === 'POST' ? unavailable(route) : route.continue());
  await page.route('**/api/**', fail);

  const check = async (field: string, button: string) => {
    await page.getByLabel(field).fill('typed text');
    await page.getByRole('button', { name: button }).click();
    await expect(page.getByRole('alert')).toContainText('The database is not available');
    await expect(page.getByLabel(field)).toHaveValue('typed text');
  };

  await page.goto('/');
  await check('New board name', 'Create board');
  await page.goto(`/boards/${board.id}`);
  await check('New list name', 'Add list');
  await page.reload();
  await check('New card title', 'Add card');

  await page.unroute('**/api/**');
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(cardsOn(page, 'todo')).toHaveText(['typed text']);
  await expect(page.getByLabel('New card title')).toHaveValue('');
});

test('a failed move reloads the board and says so', async ({ page, isMobile }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one'], done: [] });
  await page.route('**/move', unavailable);
  await page.goto(`/boards/${board.id}`);

  const reloaded = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${board.id}`));
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);
  await reloaded;
  const again = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${board.id}`));
  await drag(page, isMobile, card(page, 'one'), list(page, 'done').getByRole('heading'));
  await again;
  await expect(page.getByRole('alert')).toContainText('The card may not have moved');
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);
  await expect(cardsOn(page, 'done')).toHaveCount(0);
});

test('a move that fails while the board cannot be reloaded is not shown as made', async ({ page, isMobile }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one'], done: [] });
  await page.goto(`/boards/${board.id}`);
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);
  await page.route('**/api/**', unavailable);

  await drag(page, isMobile, card(page, 'one'), list(page, 'done').getByRole('heading'));
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);
});

test('a move with no answer is given up after 15 seconds', async ({ page, isMobile }) => {
  test.setTimeout(45_000);
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one'], done: [] });
  await page.route('**/move', () => {});
  await page.goto(`/boards/${board.id}`);
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);

  await drag(page, isMobile, card(page, 'one'), list(page, 'done').getByRole('heading'));
  await expect(page.getByRole('alert')).toContainText('did not answer in time', { timeout: 20_000 });
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);
});

test('an expired session leads to the login screen', async ({ page }) => {
  await signedUp(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await page.context().clearCookies();
  await page.getByLabel('New board name').fill('Work');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
});

test('when a later move fails, an earlier saved one stays shown, also without a reload', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one', 'two'] });
  await page.goto(`/boards/${board.id}`);
  await expect(cardsOn(page, 'todo')).toHaveText(['one', 'two']);

  // The first move is saved. The second fails, and so does every reload.
  let moves = 0;
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/**', async (route) => {
    if (!route.request().url().endsWith('/move') || ++moves > 1) return unavailable(route);
    await gate;
    await route.continue();
  });

  await moveByKeyboard(page, 'one', 'ArrowDown');
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'one']);
  await moveByKeyboard(page, 'one', 'ArrowUp');
  await expect(cardsOn(page, 'todo')).toHaveText(['one', 'two']);
  release();

  const notice = page.getByRole('alert').filter({ hasText: 'may not have moved' });
  await expect(notice).toBeVisible();
  await expect(notice).not.toContainText('reloaded');
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'one']);
});

test('a reload that arrives during a drag does not disturb it', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: ['one', 'two'] });
  await page.goto(`/boards/${board.id}`);
  await page.getByRole('button', { name: 'one', exact: true }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown');

  await page.request.post(`/api/lists/${board.lists.todo}/cards`, { data: { title: 'from elsewhere' } });
  const answered = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${board.id}`));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await answered;
  await expect(cardsOn(page, 'todo')).toHaveCount(2);

  await page.keyboard.press('Space');
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'one', 'from elsewhere']);
});

test('a failed logout says so and stays logged in', async ({ page }) => {
  await signedUp(page);
  await page.goto('/');
  await page.route('**/api/logout', unavailable);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('alert')).toContainText('The database is not available');
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a password that is too long is refused, not cut', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill('p'.repeat(201));
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('alert')).toHaveText('The password must have 8 to 200 characters');
});
