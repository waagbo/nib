import { card, drag, expect, list, test, titles } from './fixtures.js';

test('sign up, make a board with a list and a card, drag the card, and find it there after a reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up instead' }).click();
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill(`first-${Date.now()}-${test.info().project.name}@example.com`);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();

  await expect(page.getByText('You have no boards yet')).toBeVisible();
  await page.getByLabel('New board name').fill('Release');
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name: 'Release' }).click();

  await expect(page.getByText('This board has no lists yet')).toBeVisible();
  for (const name of ['To do', 'Done']) {
    await page.getByLabel('New list name').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(page, name)).toBeVisible();
  }
  await list(page, 'To do').getByLabel('New card title').fill('Write docs');
  await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
  await expect(titles(page, 'To do')).toHaveText(['Write docs']);

  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await drag(page, card(page, 'Write docs'), list(page, 'Done').getByTestId('cards'));
  expect((await saved).status()).toBe(200);
  await expect(titles(page, 'Done')).toHaveText(['Write docs']);

  await page.reload();
  await expect(titles(page, 'Done')).toHaveText(['Write docs']);
  await expect(titles(page, 'To do')).toHaveText([]);
});
