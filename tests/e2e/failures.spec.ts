import { card, drag, expect, list, openBoard, signUp, test, titles } from './fixtures.js';

test('screens say they are loading until the data arrives', async ({ page }) => {
  await signUp(page);
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/boards', async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto('/');
  await expect(page.getByText('Loading…')).toBeVisible();
  release();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a screen that cannot load says so and can try again', async ({ page }) => {
  await signUp(page);
  await page.route('**/api/boards', (route) => route.abort());
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('did not answer');
  await page.unroute('**/api/boards');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a wrong password shows an error and keeps what was typed', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Email').fill('nobody@example.com');
  await page.getByLabel('Password').fill('wrong horse');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Wrong email or password');
  await expect(page.getByLabel('Email')).toHaveValue('nobody@example.com');
  await expect(page.getByLabel('Password')).toHaveValue('wrong horse');
});

test('logging out and in again', async ({ page }) => {
  const user = await signUp(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a login that ends while you type asks you to log in, and keeps the text', async ({ page }) => {
  const user = await signUp(page);
  await openBoard(page, { 'To do': [] });
  await page.getByLabel('New card title').fill('My idea');
  await page.request.post('/api/logout');
  await page.getByRole('button', { name: 'Add card' }).click();
  const login = page.getByRole('dialog', { name: 'Log in' });
  await login.getByLabel('Email').fill(user.email);
  await login.getByLabel('Password').fill('correct horse');
  await login.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(login).toBeHidden();
  await expect(page.getByLabel('New card title')).toHaveValue('My idea');
});

test('a drag that fails puts the card back', async ({ page }) => {
  await openBoard(page, { 'To do': ['Write docs'], Done: [] });
  await page.route('**/api/cards/*/move', (route) => route.abort());
  await drag(page, card(page, 'Write docs'), list(page, 'Done').getByTestId('cards'));
  await expect(page.getByRole('alert')).toContainText('could not be moved');
  await expect(titles(page, 'To do')).toHaveText(['Write docs']);
  await expect(titles(page, 'Done')).toHaveText([]);
});

test('a request with no answer fails after 10 seconds', async ({ page }) => {
  await openBoard(page, { 'To do': [] });
  await page.route('**/api/lists/*/cards', () => {});
  await page.getByLabel('New card title').fill('My idea');
  const started = Date.now();
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(page.getByRole('alert')).toContainText('did not answer', { timeout: 13_000 });
  expect(Date.now() - started).toBeGreaterThan(9_000);
  await expect(page.getByLabel('New card title')).toHaveValue('My idea');
});

test('two drags that fail while the board cannot be read put both cards back', async ({ page }) => {
  const board = await openBoard(page, { 'To do': ['one', 'two'], Done: [] });
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/cards/*/move', async (route) => (await gate, route.abort()));
  await page.route(`**/api/boards/${board.id}`, (route) => route.abort());
  for (const title of ['one', 'two']) {
    await card(page, title).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
  }
  await expect(titles(page, 'To do')).toHaveText([]);
  release();
  await expect(titles(page, 'To do')).toHaveText(['one', 'two']);
  await expect(titles(page, 'Done')).toHaveText([]);
});
