import { expect, test, type Page } from '@playwright/test';
import { drag } from './drag.js';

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

const cards = (page: Page, name: string) => list(page, name).getByRole('listitem');

/** Holds back each card move until `release`. `sent` gets each change that reaches the server, in order. */
async function holdMoves(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const sent: string[] = [];
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const move = request.url().endsWith('/move');
    if (move) await gate;
    if (request.method() !== 'GET') sent.push(`${request.method()} ${move ? 'move' : new URL(request.url()).pathname}`);
    await route.continue();
  });
  return { release, sent };
}

/** Moves the card "Write" from "To do" to "Doing". The move does not reach the server yet. */
async function moveWrite(page: Page) {
  await drag(page, cards(page, 'To do').filter({ hasText: 'Write' }), list(page, 'Doing'));
  await expect(cards(page, 'Doing')).toHaveText(['Write']);
  // For 50 ms after a drop, the drag library takes the next click.
  await page.waitForTimeout(100);
}

test('a list deletion does not overtake a card move out of the list', async ({ page }) => {
  const { ids } = await openBoard(page);
  const held = await holdMoves(page);
  await moveWrite(page);

  answer(page, true);
  await button(page, 'Delete list To do').click();
  // The screen is right before the server has the changes.
  await expect(headings(page)).toHaveText(['Doing', 'Done']);
  held.release();

  await expect.poll(() => held.sent).toEqual(['POST move', `DELETE /api/lists/${ids['To do']}`]);
  await page.reload();
  await expect(headings(page)).toHaveText(['Doing', 'Done']);
  await expect(cards(page, 'Doing')).toHaveText(['Write']);
});

test('a list deletion does not overtake a card move from before a visit to a different page', async ({ page }) => {
  await openBoard(page);
  const held = await holdMoves(page);
  await moveWrite(page);
  await page.getByRole('link', { name: 'My boards' }).click();
  await page.getByRole('link', { name: 'Launch' }).click();

  answer(page, true);
  await button(page, 'Delete list To do').click();
  await expect(headings(page)).toHaveText(['Doing', 'Done']);
  held.release();

  await expect.poll(() => held.sent.length).toBe(2);
  await page.reload();
  await expect(cards(page, 'Doing')).toHaveText(['Write']);
});

test('a card deletion waits for the card moves', async ({ page }) => {
  const { ids } = await openBoard(page);
  await page.request.post(`/api/lists/${ids.Done}/cards`, { data: { title: 'Send' } });
  await page.reload();
  const held = await holdMoves(page);
  await moveWrite(page);

  await cards(page, 'Done').click();
  answer(page, true);
  await button(page, 'Delete card').click();
  await expect(button(page, 'Delete card')).toBeDisabled();
  held.release();

  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(cards(page, 'Done')).toHaveCount(0);
  expect(held.sent.map((change) => change.split(' ')[0])).toEqual(['POST', 'DELETE']);
});

test('a logout waits for the card moves', async ({ page }) => {
  await openBoard(page);
  const held = await holdMoves(page);
  await moveWrite(page);

  await button(page, 'Log out').click();
  held.release();

  await expect.poll(() => held.sent).toEqual(['POST move', 'POST /api/logout']);
});

test('a member leaves the board after the card moves', async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage();
  const member = await (await browser.newContext()).newPage();
  const { id } = await openBoard(owner);
  const email = `manage-leaver-${process.pid}-${++people}@example.com`;
  await member.request.post('/api/signup', { data: { name: 'Grace', email, password: 'correct horse' } });
  await owner.request.post(`/api/boards/${id}/members`, { data: { email } });
  await member.goto(`/boards/${id}`);
  const held = await holdMoves(member);
  await moveWrite(member);

  answer(member, true);
  await button(member, 'Leave board').click();
  held.release();

  await expect(member.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await owner.reload();
  await expect(cards(owner, 'Doing')).toHaveText(['Write']);
});

test('a new name shows while a card move waits', async ({ page }) => {
  await openBoard(page);
  const held = await holdMoves(page);
  await moveWrite(page);

  await rename(page, 'Rename list Done', 'New list name', 'Sent');
  await expect(headings(page)).toHaveText(['To do', 'Doing', 'Sent']);
  await rename(page, 'Rename board', 'New board name', 'Release');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Release');
  held.release();

  await expect.poll(() => held.sent.length).toBe(3);
  await page.reload();
  await expect(headings(page)).toHaveText(['To do', 'Doing', 'Sent']);
  await expect(cards(page, 'Doing')).toHaveText(['Write']);
});

for (const [action, act] of [
  ['list rename', (page: Page) => rename(page, 'Rename list Done', 'New list name', 'Sent')],
  ['board rename', (page: Page) => rename(page, 'Rename board', 'New board name', 'Release')],
  [
    'list deletion',
    async (page: Page) => {
      answer(page, true);
      await button(page, 'Delete list Done').click();
    },
  ],
] as const) {
  test(`a board that was deleted elsewhere goes from the screen after a ${action}`, async ({ page }) => {
    const { id } = await openBoard(page);
    await page.request.delete(`/api/boards/${id}`);

    await act(page);

    await expect(page.getByRole('alert')).toHaveText('board not found');
    await expect(headings(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add list' })).toHaveCount(0);
  });
}
