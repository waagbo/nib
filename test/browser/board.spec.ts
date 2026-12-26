import { expect, test, type Page } from '@playwright/test';

const list = (page: Page, name: string) => page.getByRole('region', { name });
const card = (page: Page, title: string) => page.getByRole('button', { name: title, exact: true });
const cardsIn = (page: Page, name: string) => list(page, name).getByRole('button', { name: /^Card / });

async function drag(page: Page, title: string, onto: ReturnType<Page['locator']>) {
  const from = (await card(page, title).boundingBox())!;
  const to = (await onto.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
  const saved = page.waitForResponse((r) => r.url().endsWith('/move'));
  await page.mouse.up();
  expect((await saved).status()).toBe(200);
}

test('a User signs up, builds a Board and drags Cards, and the order stays', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();

  await page.getByLabel('New board').fill('Launch');
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name: 'Launch' }).click();

  for (const name of ['To do', 'Done']) {
    await page.getByLabel('New list').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(page, name)).toBeVisible();
  }
  for (const title of ['Card A', 'Card B', 'Card C']) {
    await list(page, 'To do').getByLabel('New card').fill(title);
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect(card(page, title)).toBeVisible();
  }

  await drag(page, 'Card C', card(page, 'Card A'));
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card C', 'Card A', 'Card B']);

  await drag(page, 'Card A', list(page, 'Done').getByRole('list'));
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card C', 'Card B']);
  await expect(cardsIn(page, 'Done')).toHaveText(['Card A']);

  await drag(page, 'Card B', card(page, 'Card A'));
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card C']);
  await expect(cardsIn(page, 'Done')).toHaveText(['Card B', 'Card A']);

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Launch' }).click();
  await expect(cardsIn(page, 'Done')).toHaveText(['Card B', 'Card A']);
});

test('a User moves a Card with the keyboard only, and an address of a Board opens it', async ({ page }) => {
  await page.request.post('/api/signup', { data: { name: 'Bo', email: 'bo@example.com', password: 'correct horse' } });
  const board = await (await page.request.post('/api/boards', { data: { name: 'Keys' } })).json();
  const todo = await (await page.request.post(`/api/boards/${board.id}/lists`, { data: { name: 'To do' } })).json();
  const ids: number[] = [];
  for (const title of ['Card A', 'Card B']) {
    const created = await page.request.post(`/api/lists/${todo.id}/cards`, { data: { title } });
    ids.push((await created.json()).id);
  }
  /** The drag library tells a screen reader where the Card is. */
  const over = (id: number) => expect(page.locator('[aria-live]')).toContainText(`over droppable area card-${id}.`);
  await page.goto(`/boards/${board.id}`);

  await card(page, 'Card A').focus();
  await page.keyboard.press('Space');
  await over(ids[0]);
  await page.keyboard.press('ArrowDown');
  await over(ids[1]);
  const saved = page.waitForResponse((r) => r.url().endsWith('/move'));
  await page.keyboard.press('Space');
  expect((await saved).status()).toBe(200);
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B', 'Card A']);
});
