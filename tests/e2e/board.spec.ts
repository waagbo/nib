import { expect } from '@playwright/test';
import { card, drag, list, makeBoard, otherPerson, settled, signup, test, titles } from './helpers.js';

test('a new user makes a board and moves a card, and it stays moved', async ({ page }) => {
  await signup(page);
  await page.getByLabel('Name of the new board').fill('Launch');
  await page.getByRole('button', { name: 'Create board' }).click();
  for (const name of ['To do', 'Doing']) {
    await page.getByLabel('Name of the new list').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(page, name)).toBeVisible();
  }
  await page.getByLabel('New card in To do').fill('Write the plan');
  await page.getByLabel('New card in To do').press('Enter');
  await expect(titles(page, 'To do')).toHaveText(['Write the plan']);

  await drag(page, 'Write the plan', list(page, 'Doing'));
  await expect(titles(page, 'Doing')).toHaveText(['Write the plan']);
  await settled(page);
  await page.reload();
  await expect(titles(page, 'Doing')).toHaveText(['Write the plan']);
  await expect(titles(page, 'To do')).toHaveCount(0);
});

test('cards are reordered with the mouse and the keyboard', async ({ page }) => {
  await signup(page);
  await makeBoard(page, { 'To do': ['One', 'Two', 'Three'], Doing: ['Four', 'Five'] });

  await drag(page, 'Three', card(page, 'One'));
  await expect(titles(page, 'To do')).toHaveText(['Three', 'One', 'Two']);
  await settled(page);

  await drag(page, 'One', card(page, 'Five'));
  await expect(titles(page, 'Doing')).toHaveText(['Four', 'One', 'Five']);
  await settled(page);

  await card(page, 'Three').focus();
  await page.keyboard.press('Space');
  const heard = page.getByRole('status');
  await expect(heard).toContainText('Three');
  // dnd-kit starts listening for the arrows a moment after it has lifted the card.
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowDown');
  await expect(heard).toHaveText('Three is over Two.');
  await page.keyboard.press('Space');
  await expect(titles(page, 'To do')).toHaveText(['Two', 'Three']);
  await settled(page);
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Two', 'Three']);
  await expect(titles(page, 'Doing')).toHaveText(['Four', 'One', 'Five']);
});

test('lists and boards are renamed, moved and deleted, after asking', async ({ page }) => {
  await signup(page);
  await makeBoard(page, { A: ['One'], B: [] });
  const names = page.getByRole('region').getByRole('heading');

  await page.getByLabel('Actions for A').click();
  await expect(page.getByRole('button', { name: 'Move left' })).toBeDisabled();
  await page.getByRole('button', { name: 'Move right' }).click();
  await expect(names).toHaveText(['B', 'A']);

  await page.getByRole('button', { name: 'B', exact: true }).click();
  await page.getByLabel('List name').fill('Thrown away');
  await page.getByLabel('List name').press('Escape');
  await expect(names).toHaveText(['B', 'A']);

  await page.getByRole('button', { name: 'B', exact: true }).click();
  await page.getByLabel('List name').fill('Done');
  await page.getByLabel('List name').press('Enter');
  await expect(names).toHaveText(['Done', 'A']);
  await settled(page);
  await page.reload();
  await expect(names).toHaveText(['Done', 'A']);

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByLabel('Actions for A').click();
  await page.getByRole('button', { name: 'Delete list' }).click();
  await expect(names).toHaveText(['Done', 'A']);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByLabel('Actions for A').click();
  await page.getByRole('button', { name: 'Delete list' }).click();
  await expect(names).toHaveText(['Done']);

  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByLabel('Board name').fill('Renamed');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed' })).toBeVisible();

  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByRole('heading', { name: 'Renamed' })).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a card is edited, and asks before it is deleted', async ({ page }) => {
  const me = await signup(page);
  await makeBoard(page, { 'To do': ['One'] });
  await card(page, 'One').click();
  await page.getByLabel('Title').fill('Better');
  await page.getByLabel('Description').fill('All the details');
  await page.getByLabel('Due date').fill('2099-03-01');
  await page.getByLabel('Assigned to').selectOption({ label: `Ada (${me.email})` });
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'Better')).toContainText('Due Mar 1, 2099');
  await expect(card(page, 'Better')).toContainText('Ada');

  await page.reload();
  await card(page, 'Better').press('Enter');
  await expect(page.getByLabel('Description')).toHaveValue('All the details');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete card' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete card' }).click();
  await expect(card(page, 'Better')).toHaveCount(0);
});

test('unsaved text is not thrown away without asking', async ({ page }) => {
  await signup(page);
  await page.getByLabel('Name of the new board').fill('First');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name: 'First' })).toBeVisible();
  await page.getByLabel('Name of the new list').fill('To do');
  await page.getByRole('button', { name: 'Add list' }).click();
  await page.getByLabel('New card in To do').fill('One');
  await page.getByLabel('New card in To do').press('Enter');
  await card(page, 'One').click();
  await page.getByLabel('Description').fill('Not saved yet');

  const questions: string[] = [];
  page.on('dialog', (dialog) => {
    questions.push(dialog.message());
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Close' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.mouse.click(5, 5);
  await page.goBack();
  await expect.poll(() => questions.length).toBe(5);
  expect(new Set(questions)).toEqual(new Set(['Throw away your unsaved changes?']));
  await expect(page.getByLabel('Description')).toHaveValue('Not saved yet');
  await expect(page).toHaveURL(/\/boards\/\d+/);

  page.removeAllListeners('dialog');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await card(page, 'One').click();
  await expect(page.getByLabel('Description')).toHaveValue('');
});

test('unsaved text in a card survives an expired login', async ({ page, context }) => {
  const me = await signup(page);
  await makeBoard(page, { 'To do': ['One'] });
  await card(page, 'One').click();
  await page.getByLabel('Description').fill('Typed before the login ran out');
  await context.clearCookies();
  await page.getByRole('button', { name: 'Save' }).click();

  const login = page.getByRole('dialog', { name: 'Log in again' });
  await login.getByLabel('Email').fill(me.email);
  await login.getByLabel('Password').fill('password123');
  await login.getByRole('button', { name: 'Log in' }).click();
  await expect(login).toHaveCount(0);

  await expect(page.getByLabel('Description')).toHaveValue('Typed before the login ran out');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await card(page, 'One').click();
  await expect(page.getByLabel('Description')).toHaveValue('Typed before the login ran out');
});

test('overdue starts the day after the due date, by the viewer’s calendar', async ({ browser }) => {
  // The same moment is 1 March in one place and 2 March in the other.
  for (const [timezoneId, overdue] of [['America/New_York', false], ['Asia/Tokyo', true]] as const) {
    const context = await browser.newContext({
      timezoneId,
      extraHTTPHeaders: { 'X-Forwarded-For': `10.9.9.${overdue ? 1 : 2}` },
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date('2027-03-01T20:00:00Z'));
    await signup(page);
    const board = await makeBoard(page, { Done: ['One'] });
    await page.request.patch(`/api/cards/${board.ids.One}`, { data: { dueDate: '2027-03-01' } });
    await page.reload();
    await expect(card(page, 'One')).toContainText(overdue ? 'Overdue: Mar 1, 2027' : 'Due Mar 1, 2027');
    await context.close();
  }
});

test('saving a card sends only the fields that changed', async ({ page }) => {
  await signup(page);
  const board = await makeBoard(page, { 'To do': ['One'] });
  await card(page, 'One').click();
  // Meanwhile the description changes elsewhere.
  await page.request.patch(`/api/cards/${board.ids.One}`, { data: { description: 'From elsewhere' } });
  await page.getByLabel('Title').fill('Renamed');
  const sent = page.waitForRequest((request) => request.method() === 'PATCH');
  await page.getByRole('button', { name: 'Save' }).click();
  expect((await sent).postDataJSON()).toEqual({ title: 'Renamed' });
  await card(page, 'Renamed').click();
  await expect(page.getByLabel('Description')).toHaveValue('From elsewhere');
});

test('when something was deleted by someone else, the app says so and reloads', async ({ page }) => {
  await signup(page);
  const board = await makeBoard(page, { 'To do': ['One', 'Two'] });
  await card(page, 'One').click();
  await page.request.delete(`/api/cards/${board.ids.One}`);
  await page.getByLabel('Title').fill('Too late');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toContainText('already deleted by someone else');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(titles(page, 'To do')).toHaveText(['Two']);

  await page.request.delete(`/api/boards/${board.id}`);
  await page.getByLabel('New card in To do').fill('Three');
  await page.getByLabel('New card in To do').press('Enter');
  await expect(page.getByRole('status')).toContainText('That board was deleted');
  await expect(page).toHaveURL(/\/$/);
});

test('members are invited, leave and are removed', async ({ page, browser }) => {
  await signup(page, 'Owner');
  const bo = await otherPerson(browser, 'Bo');
  const board = await makeBoard(page, { 'To do': ['One'] });

  await page.getByRole('button', { name: 'Members (1)' }).click();
  const members = page.getByRole('dialog', { name: 'Members' });
  await members.getByLabel('Invite by email').fill('nobody@example.com');
  await members.getByRole('button', { name: 'Invite' }).click();
  await expect(members.getByRole('alert')).toContainText('No account uses nobody@example.com');
  const invite = async () => {
    await members.getByLabel('Invite by email').fill(bo.email);
    await members.getByRole('button', { name: 'Invite' }).click();
    await expect(members.getByText(bo.email)).toBeVisible();
  };
  await invite();

  await bo.page.goto(`/boards/${board.id}`);
  await expect(card(bo.page, 'One')).toBeVisible();
  await expect(bo.page.getByRole('button', { name: 'Delete board' })).toHaveCount(0);
  await expect(bo.page.getByRole('button', { name: 'Rename', exact: true })).toHaveCount(0);
  await bo.page.getByRole('button', { name: 'Members (2)' }).click();
  await expect(bo.page.getByLabel('Invite by email')).toHaveCount(0);
  bo.page.once('dialog', (dialog) => dialog.accept());
  await bo.page.getByRole('button', { name: 'Leave board' }).click();
  await expect(bo.page.getByText('You have no boards yet')).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Members (1)' }).click();
  await invite();
  page.once('dialog', (dialog) => dialog.accept());
  await members.getByRole('button', { name: 'Remove' }).click();
  await expect(members.getByText(bo.email)).toHaveCount(0);
  await bo.context.close();
});

test('logging out ends the login', async ({ page }) => {
  const me = await signup(page);
  await page.getByRole('button', { name: 'Log out' }).click();
  await page.reload();
  await page.getByLabel('Email').fill(me.email);
  await page.getByLabel('Password').fill('wrong-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password');
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a member who is removed while their card is open leaves no unsaved change', async ({ page, browser }) => {
  await signup(page, 'Owner');
  const bo = await otherPerson(browser, 'Bo');
  const board = await makeBoard(page, { 'To do': ['One'] });
  const invited = await page.request.post(`/api/boards/${board.id}/members`, { data: { email: bo.email } });
  const { id } = await invited.json();
  await page.request.patch(`/api/cards/${board.ids.One}`, { data: { assigneeId: id } });
  await page.reload();
  await card(page, 'One').click();

  // Removed elsewhere. A save that fails makes the board load again.
  await page.request.delete(`/api/boards/${board.id}/members/${id}`);
  await page.getByLabel('Title').fill(' ');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('Assigned to')).toHaveValue('');
  await page.getByLabel('Title').fill('One');

  const questions: string[] = [];
  page.on('dialog', (dialog) => {
    questions.push(dialog.message());
    void dialog.dismiss();
  });
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(questions).toEqual([]);
  await bo.context.close();
});

test('a slow save does not close the card opened after it', async ({ page }) => {
  await signup(page);
  await makeBoard(page, { 'To do': ['One', 'Two'] });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/cards/*', async (route) => {
    await held;
    await route.continue();
  });

  await card(page, 'One').click();
  await page.getByLabel('Title').fill('Renamed');
  await page.getByRole('button', { name: 'Save' }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Close' }).click();
  await card(page, 'Two').click();
  await page.getByLabel('Description').fill('Still typing');

  release();
  await settled(page);
  await expect(card(page, 'Renamed')).toBeVisible();
  await expect(page.getByLabel('Description')).toHaveValue('Still typing');
});

test('leaving or deleting a board that is already gone says so', async ({ page, browser }) => {
  await signup(page, 'Owner');
  const bo = await otherPerson(browser, 'Bo');
  const board = await makeBoard(page, {});
  await page.request.post(`/api/boards/${board.id}/members`, { data: { email: bo.email } });
  await bo.page.goto(`/boards/${board.id}`);
  await bo.page.getByRole('button', { name: 'Members (2)' }).click();
  await page.request.delete(`/api/boards/${board.id}`);

  bo.page.once('dialog', (dialog) => dialog.accept());
  await bo.page.getByRole('button', { name: 'Leave board' }).click();
  await expect(bo.page.getByRole('status')).toContainText('That board was deleted');
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'Delete board' }).click();
  await expect(page.getByRole('status')).toContainText('That board was deleted');
  await bo.context.close();
});

test('messages do not linger after what they were about', async ({ page, context }) => {
  const me = await signup(page);
  const board = await makeBoard(page, {});
  await page.request.delete(`/api/boards/${board.id}`);
  await page.reload();
  await expect(page.getByRole('status')).toContainText('That board was deleted');
  await page.getByLabel('Name of the new board').fill('Next');
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name: 'Next' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'Next' })).toBeVisible();
  await expect(page.getByText('That board was deleted')).toHaveCount(0);

  // The list of boards is asked for without a login, and again after logging in.
  await page.getByRole('link', { name: 'Next' }).click();
  await expect(page.getByRole('heading', { name: 'Next' })).toBeVisible();
  await context.clearCookies();
  await page.goBack();
  const login = page.getByRole('dialog', { name: 'Log in again' });
  await login.getByLabel('Email').fill(me.email);
  await login.getByLabel('Password').fill('password123');
  await login.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('link', { name: 'Next' })).toBeVisible();
  await expect(page.getByText('Log in first')).toHaveCount(0);
});
