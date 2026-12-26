import { expect } from '@playwright/test';
import { card, cardsIn, list, moveByDrag, newEmail, openBoard, test } from './helpers.js';

test('a new user makes a board and moves a card to the other list', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Sign up' }).click();
  await page.getByLabel('Name').fill('Grace');
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();

  await expect(page.getByText('No boards yet')).toBeVisible();
  await page.getByLabel('New board').fill('Release');
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name: 'Release' }).click();

  await expect(page.getByText('No lists yet')).toBeVisible();
  for (const name of ['To do', 'Done']) {
    await page.getByLabel('New list').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(page, name)).toContainText('No cards');
    await expect(page.getByLabel('New list')).toHaveValue('');
  }
  await list(page, 'To do').getByLabel('New card').fill('Write the notes');
  await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
  await expect(cardsIn(page, 'To do')).toHaveText(['Write the notes']);

  await moveByDrag(page, card(page, 'Write the notes'), list(page, 'Done'));
  await expect(cardsIn(page, 'Done')).toHaveText(['Write the notes']);

  await page.reload();
  await expect(cardsIn(page, 'Done')).toHaveText(['Write the notes']);
  await expect(list(page, 'To do')).toContainText('No cards');

  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
});

test('cards keep the order they are dragged into, within a list and across lists', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha', 'bravo', 'charlie'], Doing: ['delta', 'echo'] });

  await moveByDrag(page, card(page, 'alpha'), card(page, 'charlie'), 5);
  await expect(cardsIn(page, 'To do')).toHaveText(['bravo', 'charlie', 'alpha']);
  await moveByDrag(page, card(page, 'alpha'), card(page, 'bravo'), -5);
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha', 'bravo', 'charlie']);
  await moveByDrag(page, card(page, 'bravo'), card(page, 'echo'), -5);
  await expect(cardsIn(page, 'Doing')).toHaveText(['delta', 'bravo', 'echo']);
  // One card below `echo`: it gives way while the pointer passes it.
  await moveByDrag(page, card(page, 'charlie'), card(page, 'echo'), 50);
  await expect(cardsIn(page, 'Doing')).toHaveText(['delta', 'bravo', 'echo', 'charlie']);

  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
  await expect(cardsIn(page, 'Doing')).toHaveText(['delta', 'bravo', 'echo', 'charlie']);
});

test('logging out and in again', async ({ page }) => {
  const { email } = await openBoard(page, {});
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('wrong password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
  await expect(page.getByLabel('Email')).toHaveValue(email);

  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Work' })).toBeVisible();
});
