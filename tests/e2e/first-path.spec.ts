import { expect, test } from '@playwright/test';
import { addCard, addList, createBoard, list, signUp, titles } from '../support/board.js';

test('sign up, make a board with lists and cards, log out and back in', async ({ page }) => {
  const account = await signUp(page);
  await createBoard(page, 'Launch');
  await addList(page, 'To do');
  await addList(page, 'Done');
  await addCard(page, 'To do', 'Write');
  await addCard(page, 'To do', 'Ship');
  await expect(titles(page, 'To do')).toHaveText(['Write', 'Ship']);

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await page.reload();

  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password').fill('wrong horse');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('wrong email or password');

  await page.getByLabel('Password').fill(account.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Launch' }).click();
  await expect(titles(page, 'To do')).toHaveText(['Write', 'Ship']);
  await expect(list(page, 'Done')).toBeVisible();

  // The board's own address opens it directly.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Launch' })).toBeVisible();
});

test("someone else's board is not found", async ({ page, browser }) => {
  await signUp(page);
  await createBoard(page, 'Private');

  const other = await browser.newPage();
  await signUp(other, 'Eve');
  await other.goto(page.url());
  await expect(other.getByRole('alert')).toHaveText('board not found');
  await other.close();
});
