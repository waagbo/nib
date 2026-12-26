import { expect, test } from '@playwright/test';
import { boardWithTwoLists, createBoard, logIn, newEmail, signUp } from './board-page.js';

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
