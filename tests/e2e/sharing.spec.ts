import { expect, test, type Browser, type Page } from '@playwright/test';
import { addCard, addList, card, createBoard, failure, signUp, titles, openBoardMenu } from '../support/board.js';

const members = (page: Page) => page.getByRole('region', { name: 'Members' });
const member = (page: Page, name: string) => members(page).getByRole('listitem').filter({ hasText: name });

async function invite(page: Page, email: string) {
  await members(page).getByLabel('Invite by email').fill(email);
  await members(page).getByRole('button', { name: 'Invite' }).click();
}

/** Ada's board on `page`, and Bo signed up in a browser of their own, not yet invited. */
async function twoUsers(page: Page, browser: Browser) {
  await signUp(page);
  await createBoard(page, 'Shared');
  await addList(page, 'To do');
  await openBoardMenu(page);
  const other = await browser.newPage();
  const bo = await signUp(other, 'Bo');
  // Removing and leaving ask first: say yes, unless a test says otherwise.
  for (const asked of [page, other]) asked.on('dialog', (question) => void question.accept());
  return { other, bo };
}

/** The same, with Bo a member who has the board open. */
async function sharedBoard(page: Page, browser: Browser) {
  const { other, bo } = await twoUsers(page, browser);
  await invite(page, bo.email);
  await expect(member(page, 'Bo')).toBeVisible();
  await other.goto(page.url());
  await expect(other.getByRole('heading', { name: 'Shared' })).toBeVisible();
  await openBoardMenu(other);
  return { other, bo };
}

test('the owner invites by email, and the invited member can work on the board', async ({ page, browser }) => {
  const { other, bo } = await twoUsers(page, browser);
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await expect(member(page, 'Ada')).toContainText('Owner');

  await invite(page, bo.email.toUpperCase());

  await expect(member(page, 'Bo')).toContainText(bo.email);
  await expect(members(page).getByLabel('Invite by email')).toHaveValue('');
  // The owner can remove others, and has no way to be removed or to leave.
  await expect(member(page, 'Bo').getByRole('button', { name: 'Remove Bo' })).toBeVisible();
  await expect(member(page, 'Ada').getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Leave board' })).toHaveCount(0);

  await other.getByRole('link', { name: 'My boards' }).click();
  await other.reload();
  await other.getByRole('link', { name: 'Shared' }).click();
  await openBoardMenu(other);
  await addCard(other, 'To do', 'From Bo');
  await expect(member(other, 'Ada')).toBeVisible();
  await expect(member(other, 'Bo')).toBeVisible();
  await expect(other.getByRole('button', { name: 'Leave board' })).toBeVisible();
  await expect(other.getByLabel('Invite by email')).toHaveCount(0);
  await expect(other.getByRole('button', { name: /^Remove/ })).toHaveCount(0);

  await page.reload();
  await openBoardMenu(page);
  await expect(titles(page, 'To do')).toHaveText(['From Bo']);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  await other.close();
});

test('the owner removes a member, who finds the board gone', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);

  await page.getByRole('button', { name: 'Remove Bo' }).click();

  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await openBoardMenu(page);
  // Bo's screen is from before, and learns of it on the next change.
  await other.getByLabel('New list name').fill('Too late');
  await other.getByRole('button', { name: 'Add list' }).click();
  await expect(other.getByRole('alert')).toHaveText('board not found');
  await other.getByRole('link', { name: 'My boards' }).click();
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Shared' })).toHaveCount(0);
  await other.close();
});

test('a member leaves, and lands on My boards without the board', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);

  await other.getByRole('button', { name: 'Leave board' }).click();

  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Shared' })).toHaveCount(0);
  await page.reload();
  await openBoardMenu(page);
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await other.close();
});

test('a refused or failed invite says why, keeps the email and can be tried again', async ({ page, browser }) => {
  const { other, bo } = await twoUsers(page, browser);
  const field = members(page).getByLabel('Invite by email');
  const alert = members(page).getByRole('alert');

  // A mistyped email is no reason to read the board again.
  let reloads = 0;
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url().includes('/api/boards/')) reloads++;
  });
  await invite(page, 'nobody@example.com');
  await expect(alert).toHaveText('no user with that email');
  expect(reloads).toBe(0);
  await expect(field).toHaveValue('nobody@example.com');
  await expect(page.getByRole('heading', { name: 'Shared' })).toBeVisible();

  await page.route('**/members', (route) => route.fulfill(failure), { times: 1 });
  await invite(page, bo.email);
  await expect(alert).toHaveText('something went wrong');
  await expect(field).toHaveValue(bo.email);
  await expect(members(page).getByRole('listitem')).toHaveCount(1);

  await members(page).getByRole('button', { name: 'Invite' }).click();
  await expect(member(page, 'Bo')).toBeVisible();
  await expect(alert).toHaveCount(0);

  await invite(page, bo.email);
  await expect(alert).toHaveText('already a member of this board');
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  await other.close();
});

test('a failed removal says so, keeps the member and can be tried again', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route(
    '**/members/*',
    async (route) => {
      await held;
      await route.fulfill(failure);
    },
    { times: 1 },
  );
  const remove = page.getByRole('button', { name: 'Remove Bo' });

  await remove.click();
  await expect(remove).toBeDisabled();
  fail();

  await expect(members(page).getByRole('alert')).toHaveText('Could not remove Bo: something went wrong');
  await expect(member(page, 'Bo')).toBeVisible();
  await remove.click();
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await expect(members(page).getByRole('alert')).toHaveCount(0);
  await other.close();
});

test('removing a member who has already left reloads the board', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  await other.getByRole('button', { name: 'Leave board' }).click();
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();

  await page.getByRole('button', { name: 'Remove Bo' }).click();

  await expect(members(page).getByRole('alert')).toHaveText('Could not remove Bo: member not found');
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await other.close();
});

test('a failed leave says so, stays on the board and can be tried again', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  await other.route('**/members/*', (route) => route.abort(), { times: 1 });

  await other.getByRole('button', { name: 'Leave board' }).click();
  await expect(members(other).getByRole('alert')).toHaveText('You have not left the board: could not reach the server');
  await expect(other.getByRole('heading', { name: 'Shared' })).toBeVisible();

  await other.getByRole('button', { name: 'Leave board' }).click();
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await other.close();
});

test('leaving a board you were already removed from shows that it is gone', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  await page.getByRole('button', { name: 'Remove Bo' }).click();
  await expect(members(page).getByRole('listitem')).toHaveCount(1);

  await other.getByRole('button', { name: 'Leave board' }).click();

  await expect(other.getByRole('alert')).toHaveText('board not found');
  await other.close();
});

test('many members leave room for the lists on screen', async ({ page }) => {
  await signUp(page);
  await createBoard(page, 'Crowded');
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Still here');
  const boardId = page.url().split('/').pop()!;
  for (let i = 0; i < 12; i++) {
    const account = { name: `Member ${i}`, email: `${boardId}-${i}@example.com`, password: 'correct horse' };
    const visitor = await page.context().browser()!.newContext();
    await visitor.request.post(new URL('/api/signup', page.url()).href, { data: account });
    await visitor.close();
    await page.request.post(`/api/boards/${boardId}/members`, { data: { email: account.email } });
  }

  await page.reload();
  await openBoardMenu(page);

  await expect(members(page).getByRole('listitem')).toHaveCount(13);
  await expect(card(page, 'Still here')).toBeInViewport();
  await expect(page.getByLabel('New list name')).toBeInViewport({ ratio: 0.1 });
});

test('an invite answered "board not found" shows that the board is gone', async ({ page }) => {
  await signUp(page);
  await createBoard(page, 'Gone');
  await openBoardMenu(page);
  const gone = { status: 404, json: { error: 'board not found' } };
  await page.route('**/api/boards/**', (route) => route.fulfill(gone));

  await invite(page, 'bo@example.com');

  await expect(page.getByRole('alert')).toHaveText('board not found');
  await expect(members(page)).toHaveCount(0);
});

test('members are in the same order right after an invite as after a reload', async ({ page, browser }) => {
  await signUp(page);
  await createBoard(page, 'Ordered');
  await openBoardMenu(page);
  // Names that code point order and alphabetical order place differently.
  for (const name of ['zed', 'Émile', 'bo', 'Cy']) {
    const other = await browser.newPage();
    const account = await signUp(other, name);
    await other.close();
    await invite(page, account.email);
    await expect(member(page, name)).toBeVisible();
  }
  const names = members(page).getByRole('listitem').locator('span:first-child');
  const inOrder = ['Ada', 'bo', 'Cy', 'Émile', 'zed'];

  await expect(names).toHaveText(inOrder);
  await page.reload();
  await openBoardMenu(page);
  await expect(names).toHaveText(inOrder);
});

test('the leave button is disabled while leaving is on its way', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await other.route('**/members/*', async (route) => {
    await held;
    await route.continue();
  });
  const leave = other.getByRole('button', { name: 'Leave board' });

  await leave.click();
  await expect(leave).toBeDisabled();
  answer();

  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await other.close();
});

test('leaving does not pull someone back who has gone elsewhere meanwhile', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  await other.getByRole('link', { name: 'My boards' }).click();
  await createBoard(other, 'Elsewhere');
  const elsewhere = other.url();
  await other.getByRole('link', { name: 'My boards' }).click();
  await other.getByRole('link', { name: 'Shared' }).click();
  await openBoardMenu(other);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await other.route('**/members/*', async (route) => {
    await held;
    await route.continue();
  });

  await other.getByRole('button', { name: 'Leave board' }).click();
  await other.getByRole('link', { name: 'My boards' }).click();
  await other.getByRole('link', { name: 'Elsewhere' }).click();
  await expect(other.getByRole('heading', { name: 'Elsewhere' })).toBeVisible();
  const left = other.waitForResponse((response) => response.url().includes('/members/'));
  answer();
  await (await left).finished();
  // Time for the page to act on the answer.
  await other.waitForTimeout(500);

  expect(other.url()).toBe(elsewhere);
  await expect(other.getByRole('heading', { name: 'Elsewhere' })).toBeVisible();
  await other.close();
});

test('removing a member and leaving a board ask first', async ({ page, browser }) => {
  const { other } = await sharedBoard(page, browser);
  let sent = 0;
  for (const asker of [page, other]) {
    asker.removeAllListeners('dialog');
    asker.on('request', (request) => void (request.method() === 'DELETE' && sent++));
  }
  /** Presses the button and answers no, and says what was asked. */
  async function refused(on: Page, button: string) {
    let asked = '';
    on.once('dialog', (question) => {
      asked = question.message();
      void question.dismiss();
    });
    await on.getByRole('button', { name: button }).click();
    return asked;
  }

  expect(await refused(page, 'Remove Bo')).toBe('Remove Bo from this board? Cards assigned to them become unassigned.');
  expect(await refused(other, 'Leave board')).toBe(
    'Leave this board? Cards assigned to you become unassigned, and only the owner can invite you back.',
  );
  expect(sent).toBe(0);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  await expect(other.getByRole('heading', { name: 'Shared' })).toBeVisible();
  await other.close();
});
