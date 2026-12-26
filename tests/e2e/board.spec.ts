import { card, expect, list, member, openBoard, signUp, test, titles } from './fixtures.js';

test('a list is renamed, moved and, after asking, deleted', async ({ page }) => {
  await openBoard(page, { 'To do': [], Done: ['x'] });
  await list(page, 'To do').getByRole('button', { name: 'Rename list' }).click();
  await page.getByLabel('List name', { exact: true }).fill('Later');
  await page.getByRole('button', { name: 'Save name' }).click();
  await list(page, 'Later').getByRole('button', { name: 'Move right' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Done', 'Later']);
  await page.reload();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Done', 'Later']);

  page.once('dialog', (question) => question.dismiss());
  await list(page, 'Done').getByRole('button', { name: 'Delete list' }).click();
  await expect(list(page, 'Done')).toBeVisible();
  page.once('dialog', (question) => question.accept());
  await list(page, 'Done').getByRole('button', { name: 'Delete list' }).click();
  await expect(list(page, 'Done')).toHaveCount(0);
});

test('a board is renamed and, after asking, deleted', async ({ page }) => {
  await signUp(page);
  await openBoard(page);
  await page.getByRole('button', { name: 'Rename board' }).click();
  await page.getByLabel('Board name', { exact: true }).fill('Launch');
  await page.getByRole('button', { name: 'Save name' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');

  page.once('dialog', (question) => question.dismiss());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');
  page.once('dialog', (question) => question.accept());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('the owner invites and removes; a member can only leave', async ({ page, browser }) => {
  await signUp(page, 'Olga');
  const board = await openBoard(page, { 'To do': [] });
  const mia = await member(browser, page, board.id);
  await page.reload();
  await page.getByRole('button', { name: 'Members' }).click();
  await page.getByLabel('Invite by email').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByRole('alert')).toContainText('Nobody has signed up with that email');
  await expect(page.getByLabel('Invite by email')).toHaveValue('nobody@example.com');

  await mia.page.goto(`/boards/${board.id}`);
  await mia.page.getByRole('button', { name: 'Members' }).click();
  await expect(mia.page.getByRole('button', { name: 'Leave board' })).toBeVisible();
  await expect(mia.page.getByLabel('Invite by email')).toHaveCount(0);
  await expect(mia.page.getByRole('button', { name: /Remove|Delete board/ })).toHaveCount(0);
  await mia.page.getByRole('button', { name: 'Leave board' }).click();
  await expect(mia.page.getByRole('heading', { name: 'My boards' })).toBeVisible();

  await page.getByLabel('Invite by email').fill(mia.user.email);
  await page.getByRole('button', { name: 'Invite' }).click();
  await page.getByRole('button', { name: 'Remove Mia' }).click();
  await expect(page.getByText(mia.user.email)).toHaveCount(0);
  await mia.close();
});

test('acting on a board you were removed from returns you to My boards with a message', async ({ page, browser }) => {
  const board = await openBoard(page, { 'To do': [] });
  const mia = await member(browser, page, board.id);
  await mia.page.goto(`/boards/${board.id}`);
  await mia.page.getByLabel('New card title').fill('My idea');
  await page.request.delete(`/api/boards/${board.id}/members/${mia.user.id}`);
  await mia.page.getByRole('button', { name: 'Add card' }).click();
  await expect(mia.page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(mia.page.getByRole('status', { name: 'Notice' })).toContainText('no longer have access');
  await expect(mia.page.getByRole('status', { name: 'Notice' })).toContainText('My idea');
  await mia.close();
});

test('text typed into a list that someone else deletes is shown, not lost', async ({ page }) => {
  const board = await openBoard(page, { 'To do': [], Done: [] });
  await list(page, 'To do').getByLabel('New card title').fill('My idea');
  await page.request.delete(`/api/lists/${board.lists['To do']}`);
  await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
  await expect(list(page, 'To do')).toHaveCount(0);
  await expect(page.getByRole('status', { name: 'Notice' })).toContainText('My idea');
});

test('changes by others appear when you make a change yourself', async ({ page }) => {
  const board = await openBoard(page, { 'To do': [] });
  await page.request.post(`/api/lists/${board.lists['To do']}/cards`, { data: { title: 'Theirs' } });
  await expect(card(page, 'Theirs')).toHaveCount(0);
  await page.getByLabel('New card title').fill('Mine');
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(titles(page, 'To do')).toHaveText(['Theirs', 'Mine']);
});

test('deleting or leaving a board yourself brings no message about lost access', async ({ page, browser }) => {
  const board = await openBoard(page);
  const mia = await member(browser, page, board.id);
  await mia.page.goto(`/boards/${board.id}`);
  await mia.page.getByRole('button', { name: 'Members' }).click();
  await mia.page.getByRole('button', { name: 'Leave board' }).click();
  await expect(mia.page.getByText('You have no boards yet')).toBeVisible();
  await expect(mia.page.getByRole('status', { name: 'Notice' })).toHaveCount(0);

  page.once('dialog', (question) => question.accept());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Notice' })).toHaveCount(0);
  await mia.close();
});

test('leaving a board with typed text asks first', async ({ page, browser }) => {
  const board = await openBoard(page, { 'To do': [] });
  const mia = await member(browser, page, board.id);
  await mia.page.goto(`/boards/${board.id}`);
  await mia.page.getByLabel('New card title').fill('Half typed');
  await mia.page.getByRole('button', { name: 'Members' }).click();
  mia.page.once('dialog', (question) => question.dismiss());
  await mia.page.getByRole('button', { name: 'Leave board' }).click();
  await expect(mia.page.getByLabel('New card title')).toHaveValue('Half typed');
  expect((await mia.page.request.get(`/api/boards/${board.id}`)).status()).toBe(200);
  await mia.close();
});

test('an untouched rename box follows a rename by someone else', async ({ page }) => {
  const board = await openBoard(page, { 'To do': [] });
  await page.getByRole('button', { name: 'Rename board' }).click();
  await page.request.patch(`/api/boards/${board.id}`, { data: { name: 'Theirs' } });
  await page.getByLabel('New card title').fill('x');
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(page.getByLabel('Board name', { exact: true })).toHaveValue('Theirs');
});

test('text typed to invite someone is still there after closing and opening the members', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('button', { name: 'Members' }).click();
  await page.getByLabel('Invite by email').fill('half@example');
  await page.getByRole('button', { name: 'Members' }).click();
  await expect(page.getByRole('region', { name: 'Members' })).toBeHidden();
  await page.getByRole('button', { name: 'Members' }).click();
  await expect(page.getByLabel('Invite by email')).toHaveValue('half@example');
});

test('a rename that ends after its box was cancelled leaves a new box alone', async ({ page }) => {
  await openBoard(page, { 'To do': [] });
  let release = () => {};
  await page.route('**/api/lists/*', async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue();
  });
  const name = page.getByLabel('List name', { exact: true });
  await page.getByRole('button', { name: 'Rename list' }).click();
  await name.fill('Saved late');
  await page.getByRole('button', { name: 'Save name' }).click();
  page.once('dialog', (question) => question.accept());
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Rename list' }).click();
  await name.fill('Half typed');
  release();
  await expect(list(page, 'Saved late')).toBeVisible();
  await expect(name).toHaveValue('Half typed');
});

test('text typed into several lists that someone else deletes is all shown', async ({ page }) => {
  const board = await openBoard(page, { 'To do': [], Doing: [], Done: [] });
  await list(page, 'To do').getByLabel('New card title').fill('First idea');
  await list(page, 'Doing').getByLabel('New card title').fill('Second idea');
  await page.request.delete(`/api/lists/${board.lists['To do']}`);
  await page.request.delete(`/api/lists/${board.lists['Doing']}`);
  await list(page, 'Done').getByLabel('New card title').fill('x');
  await list(page, 'Done').getByRole('button', { name: 'Add card' }).click();
  const notice = page.getByRole('status', { name: 'Notice' });
  await expect(notice).toContainText('First idea');
  await expect(notice).toContainText('Second idea');
});

test('a board you have left the screen of does not call you back', async ({ page, browser }) => {
  const board = await openBoard(page, { 'To do': [] });
  const mia = await member(browser, page, board.id);
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await mia.page.route(`**/api/boards/${board.id}`, async (route) => (await gate, route.continue()));
  await mia.page.goto(`/boards/${board.id}`);
  await expect(mia.page.getByText('Loading…')).toBeVisible();
  await mia.page.getByRole('link', { name: 'My boards' }).click();
  await mia.page.getByLabel('New board name').fill('Mine');
  await page.request.delete(`/api/boards/${board.id}/members/${mia.user.id}`);
  const answered = mia.page.waitForResponse((response) => response.url().endsWith(`/api/boards/${board.id}`));
  release();
  await (await answered).finished();
  // Time for the screen to act on the answer.
  await mia.page.waitForTimeout(300);
  await expect(mia.page.getByRole('status', { name: 'Notice' })).toHaveCount(0);
  await expect(mia.page.getByLabel('New board name')).toHaveValue('Mine');
  await mia.close();
});
