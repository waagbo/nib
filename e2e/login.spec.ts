import { expect, test } from '@playwright/test';

test('a person logs out and logs in again', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Grace');
  await page.getByLabel('Email').fill('grace@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByLabel('Board name').fill('Compiler');
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name: 'Compiler' }).click();
  await expect(page.getByRole('heading', { name: 'Compiler' })).toBeVisible();

  // A logout that fails leaves the person on the same page, and they can try again.
  await page.route('**/api/logout', (route) => route.fulfill({ status: 500, json: { error: 'something went wrong' } }));
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(page.getByRole('heading', { name: 'Compiler' })).toBeVisible();
  await page.unroute('**/api/logout');

  await page.getByRole('button', { name: 'Log out' }).click();

  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  expect(await context.cookies()).toEqual([]);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  await page.getByLabel('Email').fill('grace@example.com');
  await page.getByLabel('Password').fill('wrong horse');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('wrong email or password');

  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Log in' }).click();

  // The front page, not the page that was open at the logout.
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Compiler' })).toBeVisible();
  // A cookie with an end time stays after the browser closes.
  const [cookie] = await context.cookies();
  const days = (cookie!.expires - Date.now() / 1000) / (24 * 60 * 60);
  expect(days).toBeGreaterThan(29.9);
  expect(days).toBeLessThanOrEqual(30);
});

// The server of this run has TRUST_PROXY=loopback, as if a proxy on the same computer is in front of it.
test('the started server obeys TRUST_PROXY and sets a Secure cookie over HTTPS', async ({ request }) => {
  const response = await request.post('/api/signup', {
    headers: { 'x-forwarded-proto': 'https' },
    data: { name: 'Alan', email: 'alan@example.com', password: 'correct horse' },
  });

  expect(response.headers()['set-cookie']).toContain('; Secure');
});
