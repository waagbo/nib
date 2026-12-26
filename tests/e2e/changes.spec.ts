import { expect, test, type Route } from '@playwright/test';
import { addCard, addCardElsewhere, boardWithTwoLists, cards, drag, list } from './board-page.js';

test('a change answered 401 returns to sign-up', async ({ page }) => {
  await boardWithTwoLists(page);
  await page.context().clearCookies();

  await list(page, 'To do').getByLabel('Card title').fill('Write notes');
  await list(page, 'To do').getByLabel('Card title').press('Enter');

  await expect(page.getByRole('button', { name: 'Sign up' })).toBeVisible();
});

test('changes are sent one at a time, in order, and a failure reloads only after the last', async ({ page }) => {
  await boardWithTwoLists(page);
  for (const title of ['A', 'B', 'C']) await addCard(page, 'To do', title);
  await addCardElsewhere(page, 'Done', 'Added elsewhere');

  // Every move waits here until the test lets it through.
  const held: Route[] = [];
  await page.route('**/api/cards/*/move', (route) => void held.push(route));
  let loads = 0;
  page.on('request', (request) => {
    if (request.method() === 'GET' && /\/api\/boards\/\d+$/.test(request.url())) loads++;
  });
  const todo = cards(page, 'To do');

  await drag(page, todo.nth(0), todo.nth(2));
  await expect(todo).toHaveText(['B', 'C', 'A']);
  await drag(page, todo.nth(0), todo.nth(2));
  await expect(todo).toHaveText(['C', 'A', 'B']);
  expect(held).toHaveLength(1);

  await held[0]!.fulfill({ status: 500, json: { error: 'something went wrong' } });
  await expect.poll(() => held.length).toBe(2);
  expect(loads).toBe(0);

  await held[1]!.continue();

  // Only the second move was saved: B went to the end of A, B, C.
  await expect(cards(page, 'Done')).toHaveText(['Added elsewhere']);
  await expect(todo).toHaveText(['A', 'C', 'B']);
  expect(loads).toBe(1);
});
