import { expect, test } from '@playwright/test';
import { drag } from './drag.js';

test('a person drags a card to another list, and it is still there after a reload', async ({ page }) => {
  const list = (name: string) => page.getByRole('region', { name });
  const cards = (name: string) => list(name).getByRole('listitem');

  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();

  await page.getByLabel('Board name').fill('Launch');
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name: 'Launch' }).click();

  for (const name of ['To do', 'Doing']) {
    await page.getByLabel('List name').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(name)).toBeVisible();
  }
  for (const title of ['Write the text', 'Send the text']) {
    await list('To do').getByLabel('Card title').fill(title);
    await list('To do').getByRole('button', { name: 'Add card' }).click();
    await expect(cards('To do').filter({ hasText: title })).toBeVisible();
  }

  const saved = () => page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());

  // Into an empty list.
  let move = saved();
  await drag(page, cards('To do').filter({ hasText: 'Write the text' }), list('Doing'));
  await move;
  await page.reload();
  await expect(cards('To do')).toHaveText(['Send the text']);
  await expect(cards('Doing')).toHaveText(['Write the text']);

  // Above a card in another list.
  move = saved();
  await drag(page, cards('To do').filter({ hasText: 'Send the text' }), cards('Doing').first());
  await move;
  await page.reload();
  await expect(cards('Doing')).toHaveText(['Send the text', 'Write the text']);
  await expect(cards('To do')).toHaveCount(0);

  // Down in the same list.
  move = saved();
  await drag(page, cards('Doing').first(), cards('Doing').last());
  await move;
  await page.reload();
  await expect(cards('Doing')).toHaveText(['Write the text', 'Send the text']);
});
