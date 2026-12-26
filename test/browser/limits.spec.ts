import { expect, test } from '@playwright/test';
import { newEmail, ownAddress, PASSWORD, signedUp } from './helpers.ts';

test('after 10 failed logins the screen says to wait, and keeps the email', async ({ page, request }) => {
  const { email } = await signedUp(request);
  const address = ownAddress();
  for (let i = 0; i < 10; i++) {
    const failed = await request.post('/api/login', { data: { email, password: 'wrong horse' }, headers: address });
    expect(failed.status()).toBe(401);
  }

  await page.setExtraHTTPHeaders(address);
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByRole('alert')).toHaveText(/^Too many failed logins, try again in 1[45] minutes$/);
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled();
});

test('after 10 sign-ups from an address the screen says to wait, and keeps the email', async ({ page, request }) => {
  const address = ownAddress();
  for (let i = 0; i < 10; i++) {
    const created = await request.post('/api/signup', {
      data: { name: 'Sam', email: newEmail(), password: PASSWORD },
      headers: address,
    });
    expect(created.status()).toBe(201);
  }

  const email = newEmail();
  await page.setExtraHTTPHeaders(address);
  await page.goto('/signup');
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();

  await expect(page.getByRole('alert')).toHaveText(/^Too many sign-ups from your address, try again in (59|60) minutes$/);
  await expect(page.getByLabel('Email')).toHaveValue(email);
  await expect(page.getByRole('button', { name: 'Sign up' })).toBeEnabled();
});
