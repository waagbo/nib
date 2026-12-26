import { randomBytes } from 'node:crypto';
import { expect, test, type Locator, type Page } from '@playwright/test';

const newEmail = () => `${randomBytes(6).toString('hex')}@example.com`;

async function signUp(page: Page, email = newEmail()) {
  await page.getByLabel('Name', { exact: true }).fill('Ada');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();
}

async function createBoard(page: Page, name: string) {
  await page.getByLabel('Board name').fill(name);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

const list = (page: Page, name: string) => page.getByRole('region', { name });
const cards = (page: Page, listName: string) => list(page, listName).getByRole('listitem');

async function addList(page: Page, name: string) {
  await page.getByLabel('List name').fill(name);
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(list(page, name)).toBeVisible();
}

async function addCard(page: Page, listName: string, title: string) {
  await list(page, listName).getByLabel('Card title').fill(title);
  await list(page, listName).getByRole('button', { name: 'Add card' }).click();
  await expect(cards(page, listName).filter({ hasText: title })).toBeVisible();
}

/** Drags with the mouse, in steps, as the drag and drop library expects of a person. */
async function drag(page: Page, from: Locator, to: Locator) {
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  const x = start.x + start.width / 2;
  const y = start.y + start.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y + 10, { steps: 5 });
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 20 });
  // Wait for the other cards to make room before letting go.
  await page.waitForTimeout(300);
  await page.mouse.up();
}

const moved = (page: Page) =>
  page.waitForResponse((response) => response.url().endsWith('/move') && response.ok());

async function boardWithTwoLists(page: Page) {
  await page.goto('/');
  await signUp(page);
  await createBoard(page, 'Release');
  await addList(page, 'To do');
  await addList(page, 'Done');
}

test('sign up, make a board, and move a card that stays moved after a reload', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');

  const saved = moved(page);
  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));
  await saved;
  await page.reload();

  await expect(cards(page, 'Done')).toHaveText(['Write notes']);
  await expect(cards(page, 'To do')).toHaveCount(0);

  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
});

test('a card dragged within its list keeps its new place', async ({ page }) => {
  await boardWithTwoLists(page);
  for (const title of ['A', 'B', 'C']) await addCard(page, 'To do', title);

  const saved = moved(page);
  await drag(page, cards(page, 'To do').nth(0), cards(page, 'To do').nth(2));
  await expect(cards(page, 'To do')).toHaveText(['B', 'C', 'A']);
  await saved;
  await page.reload();

  await expect(cards(page, 'To do')).toHaveText(['B', 'C', 'A']);
});

/** Adds a card behind the page's back, as someone else would. */
async function addCardElsewhere(page: Page, listName: string, title: string) {
  const boardId = page.url().split('/').pop();
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  const { id } = board.lists.find((l: { name: string }) => l.name === listName);
  await page.request.post(`/api/lists/${id}/cards`, { data: { title } });
}

test('a failed move reloads the board', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');
  await addCardElsewhere(page, 'Done', 'Added elsewhere');
  await page.route('**/api/cards/*/move', (route) =>
    route.fulfill({ status: 500, json: { error: 'something went wrong' } }),
  );

  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));

  await expect(page.getByRole('alert')).toContainText('something went wrong');
  await expect(cards(page, 'Done')).toHaveText(['Added elsewhere']);
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
});

test('a failed addition reloads the board and keeps what was typed', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCardElsewhere(page, 'Done', 'Added elsewhere');
  await page.route('**/api/lists/*/cards', (route) => route.abort());

  const input = list(page, 'To do').getByLabel('Card title');
  await input.fill('Write notes');
  await input.press('Enter');

  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(cards(page, 'Done')).toHaveText(['Added elsewhere']);
  await expect(input).toHaveValue('Write notes');
});

test('a refused sign-up says why', async ({ page, browser }) => {
  const email = newEmail();
  await page.goto('/');
  await signUp(page, email);
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await signUp(other, email.toUpperCase());

  await expect(other.getByRole('alert')).toContainText('already taken');
});

test('a board is hidden from the signed-out and from non-members', async ({ page, browser }) => {
  await boardWithTwoLists(page);

  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await expect(other.getByRole('button', { name: 'Sign up' })).toBeVisible();
  await signUp(other);

  await expect(other.getByText('This board does not exist')).toBeVisible();
  await expect(other.getByText('To do')).toHaveCount(0);
});
