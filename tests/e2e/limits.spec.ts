/** The rate limits, the caps and the Content Security Policy, as a user meets them. */
import { expect, type Page } from '@playwright/test';
import { query, testDatabaseUrl } from '../database.js';
import { card, cardsIn, list, newAddress, newEmail, openBoard, post, signedUp, test } from './helpers.js';

const attempt = (page: Page, email: string) => page.request.post('/api/login', { data: { email, password: 'wrong one' } });

test.describe('a rate limit is said clearly, and the typed text stays', () => {
  test('failed logins', async ({ page }) => {
    const email = await signedUp(page);
    await page.context().clearCookies();
    for (let i = 0; i < 10; i++) expect((await attempt(page, email)).status()).toBe(401);
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('correct horse');
    await page.getByRole('button', { name: 'Log in', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Too many failed logins for this email. Try again in 15 minutes.');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByLabel('Password')).toHaveValue('correct horse');
  });

  test('sign-ups', async ({ page }) => {
    for (let i = 0; i < 10; i++) await signedUp(page);
    await page.context().clearCookies();
    const email = newEmail();
    await page.goto('/login');
    await page.getByRole('button', { name: 'New here? Sign up' }).click();
    await page.getByLabel('Name').fill('Grace');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('correct horse');
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Too many sign-ups from your address. Try again in 60 minutes.');
    await expect(page.getByLabel('Name')).toHaveValue('Grace');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByLabel('Password')).toHaveValue('correct horse');
  });

  test('member additions', async ({ page }) => {
    const board = await openBoard(page, {});
    const data = { email: newEmail() };
    for (let i = 0; i < 30; i++) {
      expect((await page.request.post(`/api/boards/${board.id}/members`, { data })).status()).toBe(404);
    }
    await page.getByLabel('Email of the new member').fill(data.email);
    await page.getByRole('button', { name: 'Add member' }).click();
    await expect(page.getByRole('alert')).toHaveText(
      'Too many member additions from your address. Try again in 60 minutes.',
    );
    await expect(page.getByLabel('Email of the new member')).toHaveValue(data.email);
  });
});

test.describe('a full cap is said clearly, and the typed text stays', () => {
  test('boards', async ({ page }) => {
    await signedUp(page);
    await Promise.all(Array.from({ length: 50 }, () => post(page, '/api/boards', { name: 'Work' })));
    await page.goto('/');
    await page.getByLabel('New board').fill('One more');
    await page.getByRole('button', { name: 'Create board' }).click();
    await expect(page.getByRole('alert')).toHaveText('You can own at most 50 boards.');
    await expect(page.getByLabel('New board')).toHaveValue('One more');
  });

  test('lists', async ({ page }) => {
    const board = await openBoard(page, {});
    await Promise.all(Array.from({ length: 50 }, () => post(page, `/api/boards/${board.id}/lists`, { name: 'List' })));
    await page.getByLabel('New list').fill('One more');
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(page.getByRole('alert')).toHaveText('A board can have at most 50 lists.');
    await expect(page.getByLabel('New list')).toHaveValue('One more');
  });

  test('cards', async ({ page }) => {
    const board = await openBoard(page, { 'To do': [] });
    await query(
      testDatabaseUrl,
      `INSERT INTO cards (list_id, title, position) SELECT $1, 'c', n FROM generate_series(0, 999) n`,
      [board.listIds[0]],
    );
    await list(page, 'To do').getByLabel('New card').fill('One more');
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect(list(page, 'To do').getByRole('alert')).toHaveText('A board can have at most 1,000 cards.');
    await expect(list(page, 'To do').getByLabel('New card')).toHaveValue('One more');
  });

  test('members', async ({ page, browser }) => {
    const board = await openBoard(page, {});
    // Each in a browser of their own, at an address of their own.
    const emails = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const context = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': newAddress() } });
        const email = await signedUp(await context.newPage());
        await context.close();
        return email;
      }),
    );
    const last = emails.pop()!;
    for (const email of emails) {
      const headers = { 'x-forwarded-for': newAddress() };
      const answer = await page.request.post(`/api/boards/${board.id}/members`, { data: { email }, headers });
      expect(answer.status()).toBe(201);
    }
    await page.getByLabel('Email of the new member').fill(last);
    await page.getByRole('button', { name: 'Add member' }).click();
    await expect(page.getByRole('alert')).toHaveText('A board can have at most 50 members.');
    await expect(page.getByLabel('Email of the new member')).toHaveValue(last);
  });
});

/** Notes what the page is stopped from doing by its Content Security Policy, and returns a way to ask. */
async function watchPolicy(page: Page) {
  await page.addInitScript(() => {
    const broken: string[] = [];
    Object.assign(window, { broken });
    document.addEventListener('securitypolicyviolation', (event) => broken.push(event.violatedDirective));
  });
  return () => page.evaluate(() => (window as unknown as { broken: string[] }).broken);
}

/** Set by the `<style>` element that drag and drop adds, so it holds only when that element is let in. */
const expectDragStyles = (page: Page) => expect(page.locator('[data-dnd-dragging]')).toHaveCSS('pointer-events', 'none');

test('drag and drop works under the Content Security Policy, which nothing on the page breaks', async ({ page }) => {
  const brokenRules = await watchPolicy(page);
  await openBoard(page, { 'To do': ['alpha', 'bravo'], Done: [] });
  const from = (await card(page, 'alpha').boundingBox())!;
  const to = (await list(page, 'Done').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
  await expectDragStyles(page);
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await page.mouse.up();
  expect((await saved).status()).toBe(200);
  await expect(cardsIn(page, 'Done')).toHaveText(['alpha']);
  expect(await brokenRules()).toEqual([]);
});

test('a card is dragged by keyboard under the Content Security Policy', async ({ page }) => {
  const brokenRules = await watchPolicy(page);
  await openBoard(page, { 'To do': ['alpha', 'bravo'], Done: ['charlie'] });
  await card(page, 'alpha').getByRole('button').focus();
  await page.keyboard.press('Space');
  await expectDragStyles(page);
  await page.keyboard.press('ArrowRight');
  await expect(cardsIn(page, 'Done').filter({ hasText: 'alpha' })).toHaveCount(1);
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await page.keyboard.press('Space');
  expect((await saved).status()).toBe(200);

  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['bravo']);
  await expect(cardsIn(page, 'Done').filter({ hasText: 'alpha' })).toHaveCount(1);
  expect(await brokenRules()).toEqual([]);
});
