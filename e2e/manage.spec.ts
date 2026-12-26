import { expect, test, type Page } from '@playwright/test';

let people = 0;

/** A board of a new user, with the lists "To do" (one card), "Doing" and "Done". The page shows it. */
async function openBoard(page: Page) {
  const post = async (url: string, data: object) => (await page.request.post(url, { data })).json();
  const email = `manage-${process.pid}-${++people}@example.com`;
  await post('/api/signup', { name: 'Ada', email, password: 'correct horse' });
  const board = await post('/api/boards', { name: 'Launch' });
  const ids: Record<string, number> = {};
  for (const name of ['To do', 'Doing', 'Done']) {
    ids[name] = (await post(`/api/boards/${board.id}/lists`, { name })).id;
  }
  await post(`/api/lists/${ids['To do']}/cards`, { title: 'Write' });
  await page.goto(`/boards/${board.id}`);
  await expect(headings(page)).toHaveText(['To do', 'Doing', 'Done']);
  return { id: board.id as number, ids };
}

/** The names of the lists, from left to right. */
const headings = (page: Page) => page.getByRole('region').getByRole('heading').filter({ hasNotText: 'Members' });
const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const answer = (page: Page, accept: boolean) =>
  page.once('dialog', (confirm) => void (accept ? confirm.accept() : confirm.dismiss()));
const fail = { status: 500, json: { error: 'something went wrong' } };

async function rename(page: Page, open: string, field: string, name: string) {
  await button(page, open).click();
  await page.getByLabel(field).fill(name);
  await button(page, 'Save').click();
}

test('the owner renames the board', async ({ page }) => {
  await openBoard(page);

  await rename(page, 'Rename board', 'New board name', 'Release');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Release');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Release');
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
});

test('a member renames a list and moves it, and the order stays after a reload', async ({ page }) => {
  await openBoard(page);
  await expect(button(page, 'Move list To do left')).toBeDisabled();
  await expect(button(page, 'Move list Done right')).toBeDisabled();

  await rename(page, 'Rename list Doing', 'New list name', 'Now');
  await expect(headings(page)).toHaveText(['To do', 'Now', 'Done']);

  // Two moves one after the other, without a wait for the server.
  await button(page, 'Move list To do right').click();
  await button(page, 'Move list To do right').click();
  await expect(headings(page)).toHaveText(['Now', 'Done', 'To do']);
  await expect(async () => {
    await page.reload();
    await expect(headings(page)).toHaveText(['Now', 'Done', 'To do'], { timeout: 1000 });
  }).toPass();
  await expect(list(page, 'To do').getByRole('listitem')).toHaveText(['Write']);

  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.ok());
  await button(page, 'Move list Done left').click();
  await saved;
  await page.reload();
  await expect(headings(page)).toHaveText(['Done', 'Now', 'To do']);
});

test('a rename that is not saved sends nothing, and a refused one shows the reason', async ({ page }) => {
  await openBoard(page);
  const changes: string[] = [];
  page.on('request', (request) => request.method() === 'PATCH' && changes.push(request.url()));

  await button(page, 'Rename list Doing').click();
  await page.getByLabel('New list name').fill('Now');
  await button(page, 'Cancel').click();
  await button(page, 'Rename list Doing').click();
  await expect(page.getByLabel('New list name')).toHaveValue('Doing');
  await button(page, 'Save').click();
  await expect(headings(page)).toHaveText(['To do', 'Doing', 'Done']);
  expect(changes).toEqual([]);

  await rename(page, 'Rename list Doing', 'New list name', 'n'.repeat(101));
  await expect(page.getByRole('alert')).toHaveText('name can have 100 characters at most');
  await page.getByLabel('New list name').fill('Now');
  await button(page, 'Save').click();
  await expect(headings(page)).toHaveText(['To do', 'Now', 'Done']);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a member deletes a list with its cards, after a confirmation', async ({ page }) => {
  await openBoard(page);
  let question = '';
  page.once('dialog', (confirm) => {
    question = confirm.message();
    void confirm.dismiss();
  });
  await button(page, 'Delete list To do').click();
  expect(question).toBe('Delete the list "To do" and its cards?');
  await page.reload();
  await expect(headings(page)).toHaveText(['To do', 'Doing', 'Done']);

  answer(page, true);
  await button(page, 'Delete list To do').click();
  await expect(headings(page)).toHaveText(['Doing', 'Done']);
  await page.reload();
  await expect(headings(page)).toHaveText(['Doing', 'Done']);
  await expect(page.getByText('Write')).toHaveCount(0);
});

test('the owner deletes the board, after a confirmation', async ({ page }) => {
  await openBoard(page);
  let question = '';
  page.once('dialog', (confirm) => {
    question = confirm.message();
    void confirm.dismiss();
  });
  await button(page, 'Delete board').click();
  expect(question).toBe('Delete the board "Launch" with its lists and cards?');
  await page.reload();
  await expect(headings(page)).toHaveCount(3);

  answer(page, true);
  await button(page, 'Delete board').click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Launch' })).toHaveCount(0);
});

test('a failed move or deletion shows the reason, and the board stays as it was', async ({ page }) => {
  const { id } = await openBoard(page);
  await page.route('**/api/lists/*', (route) => route.fulfill(fail));

  await button(page, 'Move list To do right').click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(headings(page)).toHaveText(['To do', 'Doing', 'Done']);

  await page.reload();
  answer(page, true);
  await button(page, 'Delete list Doing').click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(button(page, 'Delete list Doing')).toBeEnabled();

  await page.route(`**/api/boards/${id}`, (route) =>
    route.request().method() === 'DELETE' ? route.fulfill(fail) : route.continue(),
  );
  await page.reload();
  answer(page, true);
  await button(page, 'Delete board').click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(button(page, 'Delete board')).toBeEnabled();
});

test('a list or a board that is already gone goes from the screen', async ({ page }) => {
  const { id, ids } = await openBoard(page);
  // The deletions come from a different device, so the page does not know.
  await page.request.delete(`/api/lists/${ids.Doing}`);
  answer(page, true);
  await button(page, 'Delete list Doing').click();
  await expect(headings(page)).toHaveText(['To do', 'Done']);
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.request.delete(`/api/lists/${ids.Done}`);
  await rename(page, 'Rename list Done', 'New list name', 'Sent');
  await expect(headings(page)).toHaveText(['To do']);

  await page.request.delete(`/api/boards/${id}`);
  answer(page, true);
  await button(page, 'Delete board').click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a member who is not the owner has no board actions', async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  const member = await (await browser.newContext()).newPage();
  const { id } = await openBoard(owner);
  const email = `manage-grace-${process.pid}-${++people}@example.com`;
  await member.request.post('/api/signup', { data: { name: 'Grace', email, password: 'correct horse' } });
  await owner.request.post(`/api/boards/${id}/members`, { data: { email } });

  await member.goto(`/boards/${id}`);

  await expect(button(member, 'Rename list Done')).toBeVisible();
  await expect(button(member, 'Delete list Done')).toBeVisible();
  await expect(button(member, 'Rename board')).toHaveCount(0);
  await expect(button(member, 'Delete board')).toHaveCount(0);
});
