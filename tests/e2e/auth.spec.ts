import { expect, test, type Page, type Route } from '@playwright/test';
import {
  addCard,
  addList,
  boardWithTwoLists,
  cards,
  createBoard,
  drag,
  list,
  logIn,
  newEmail,
  signUp,
} from './board-page.js';

test('log out, and log back in', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await signUp(page, email);
  await createBoard(page, 'Release');
  const boardUrl = page.url();
  const cookies = await page.context().cookies();

  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page).toHaveURL('/');
  await page.goto(boardUrl);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  // The old cookie is no good even to someone who kept it.
  await page.context().addCookies(cookies);
  expect((await page.request.get('/api/me')).status()).toBe(401);

  await page.goto('/');
  await logIn(page, email.toUpperCase());

  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
});

test('a refused log in says why, and sign-up is a click away and back', async ({ page }) => {
  await page.goto('/');
  await logIn(page, newEmail());

  await expect(page.getByRole('alert')).toContainText('wrong email or password');

  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'I already have an account' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
});

test('a failed log out says so and stays signed in', async ({ page }) => {
  await boardWithTwoLists(page);
  await page.route('**/api/logout', (route) => route.abort());

  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(page.getByRole('region', { name: 'To do' })).toBeVisible();

  await page.unroute('**/api/logout');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('My boards can be retried when it fails to load', async ({ page }) => {
  await page.goto('/');
  await signUp(page);
  await createBoard(page, 'Release');
  await page.route('**/api/boards', (route) => route.abort());
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(page.getByText('You have no boards yet')).toHaveCount(0);

  await page.unroute('**/api/boards');
  await page.getByRole('button', { name: 'Try again' }).click();

  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});

/** Holds every move until the test lets it through. */
async function holdMoves(page: Page) {
  const held: Route[] = [];
  await page.route('**/api/cards/*/move', (route) => void held.push(route));
  return held;
}

/** The requests to log out made from now on. */
function logOuts(page: Page) {
  const made: string[] = [];
  page.on('request', (request) => request.url().endsWith('/api/logout') && made.push(request.url()));
  return made;
}

test('logging out first sends the changes still waiting, even after leaving the board', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await signUp(page, email);
  await createBoard(page, 'Release');
  await addList(page, 'To do');
  await addList(page, 'Done');
  for (const title of ['A', 'B']) await addCard(page, 'To do', title);
  const held = await holdMoves(page);
  const loggedOut = logOuts(page);
  // A dropped card takes a moment to land, so each drop is waited for.
  await drag(page, cards(page, 'To do').nth(0), list(page, 'Done').getByRole('list'));
  await expect.poll(() => held.length).toBe(1);
  await drag(page, cards(page, 'To do').nth(0), list(page, 'Done').getByRole('list'));
  await expect(cards(page, 'Done').filter({ hasText: /^[AB]$/ })).toHaveCount(2);
  await page.getByRole('link', { name: 'My boards' }).click();

  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page.getByRole('button', { name: 'Log out' })).toBeDisabled();
  await held[0]!.continue();
  await expect.poll(() => held.length).toBe(2);
  expect(loggedOut).toHaveLength(0);
  await held[1]!.continue();

  await logIn(page, email);
  await page.getByRole('link', { name: 'Release' }).click();
  await expect(cards(page, 'Done').filter({ hasText: /^[AB]$/ })).toHaveCount(2);
});

test('a change that never finishes does not stop logging out', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');
  const held = await holdMoves(page);
  const loggedOut = logOuts(page);
  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));
  await expect.poll(() => held.length).toBe(1);
  await page.clock.install();

  await page.getByRole('button', { name: 'Log out' }).click();
  await page.clock.runFor(9_000);
  expect(loggedOut).toHaveLength(0);
  await page.clock.runFor(2_000);

  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('the message of a failed log out is gone after signing in again', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await signUp(page, email);
  await createBoard(page, 'Release');
  await page.route('**/api/logout', (route) => route.abort());
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('alert')).toContainText('could not reach the server');

  // The session ends some other way.
  await page.context().clearCookies();
  await page.getByRole('link', { name: 'My boards' }).click();
  await logIn(page, email);

  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
});
