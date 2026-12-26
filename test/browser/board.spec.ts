import { expect, test, type Browser, type Page } from '@playwright/test';
import { boardPage, card, cardsIn, dialog, list, members } from './helpers.ts';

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

/** Drags with the mouse, and does not wait for the server. */
async function dragNow(page: Page, title: string, x: number, y: number) {
  const from = (await card(page, title).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
}

async function middle(page: Page, title: string) {
  const box = (await card(page, title).boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
}

test('a drop below the last Card puts the Card last', async ({ page }) => {
  await boardPage(page, 'below@example.com');
  await drag(page, 'Card A', list(page, 'To do').getByLabel('New card'));
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B', 'Card A']);
});

test('a second drag stays on the screen while the first move is saved', async ({ page }) => {
  await boardPage(page, 'quick@example.com');
  const waiting: (() => void)[] = [];
  await page.route('**/move', async (route) => {
    await new Promise<void>((go) => waiting.push(go));
    await route.continue();
  });
  await dragNow(page, 'Card B', ...await middle(page, 'Card A'));
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B', 'Card A']);
  await page.waitForTimeout(300); // The drop animation ends.
  await dragNow(page, 'Card A', ...await middle(page, 'Card B'));
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B']);

  await expect.poll(() => waiting.length).toBe(1);
  waiting[0]();
  await expect.poll(() => waiting.length).toBe(2);
  // The server has only the first move. The screen must still show the two moves.
  await page.waitForTimeout(500);
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B'], { timeout: 0 });
  waiting[1]();
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B']);
});

test('a failed move shows the error and the order of the server', async ({ page }) => {
  await boardPage(page, 'fail@example.com');
  await page.route('**/move', (route) => route.fulfill({ status: 500, json: { error: 'something went wrong' } }));
  await dragNow(page, 'Card B', ...await middle(page, 'Card A'));
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B']);
});

test('Escape stops a drag, and no move is sent', async ({ page }) => {
  await boardPage(page, 'escape@example.com');
  let moves = 0;
  page.on('request', (r) => { if (r.url().endsWith('/move')) moves++; });
  const from = await middle(page, 'Card B');
  const to = await middle(page, 'Card A');
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 10 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B']);
  expect(moves).toBe(0);
});

test('a failed add keeps the text, and an ended session shows the login screen', async ({ page }) => {
  await boardPage(page, 'ended@example.com');
  const field = list(page, 'To do').getByLabel('New card');
  const add = list(page, 'To do').getByRole('button', { name: 'Add card' });

  await page.route('**/cards', (route) => route.fulfill({ status: 500, json: { error: 'something went wrong' } }));
  await field.fill('Card C');
  await add.click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(field).toHaveValue('Card C');

  await page.unroute('**/cards');
  await page.context().clearCookies();
  await add.click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('a click or Enter opens a Card, and the User changes it', async ({ page }) => {
  await boardPage(page, 'open@example.com');
  const sent: object[] = [];
  page.on('request', (r) => { if (r.method() === 'PATCH') sent.push(r.postDataJSON()); });

  await card(page, 'Card A').click();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Card A');
  await dialog(page).getByLabel('Description').fill('First line\nSecond line');
  await dialog(page).getByLabel('Due date').fill('2030-05-17');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'Card A Due May 17, 2030')).toBeVisible();

  await page.reload();
  await card(page, 'Card A Due May 17, 2030').focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page).getByLabel('Description')).toHaveValue('First line\nSecond line');
  await expect(dialog(page).getByLabel('Due date')).toHaveValue('2030-05-17');
  await dialog(page).getByLabel('Title').fill('Card Z');
  await dialog(page).getByLabel('Title').press('Enter');
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'Card Z Due May 17, 2030')).toBeFocused();

  await card(page, 'Card Z Due May 17, 2030').click();
  await dialog(page).getByLabel('Due date').fill('');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(card(page, 'Card Z')).toBeVisible();
  // Each edit sends only the changed fields.
  expect(sent).toEqual([
    { description: 'First line\nSecond line', dueDate: '2030-05-17' }, { title: 'Card Z' }, { dueDate: null },
  ]);
});

test('Cancel and Escape close a Card without a change, and a User deletes a Card', async ({ page }) => {
  await boardPage(page, 'delete@example.com');
  let changes = 0;
  page.on('request', (r) => { if (r.method() === 'PATCH') changes++; });
  for (const close of [
    () => dialog(page).getByRole('button', { name: 'Cancel' }).click(),
    () => page.keyboard.press('Escape'),
  ]) {
    await card(page, 'Card A').click();
    await dialog(page).getByLabel('Title').fill('Not saved');
    await close();
    await expect(dialog(page)).toHaveCount(0);
  }
  await card(page, 'Card A').click();
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(changes).toBe(0);

  await card(page, 'Card A').click();
  await dialog(page).getByLabel('Title').fill('Not saved');
  const refused = answerConfirm(page, false);
  await dialog(page).getByRole('button', { name: 'Delete card' }).click();
  expect(await refused).toBe('Delete the card "Card A"?');
  // The Card stays open, with the text of the User.
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Not saved');
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B']);

  await card(page, 'Card A').click();
  const accepted = answerConfirm(page, true);
  await dialog(page).getByRole('button', { name: 'Delete card' }).click();
  await accepted;
  await expect(dialog(page)).toHaveCount(0);
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B']);
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B']);
});

test('a failed save shows the error in the Card and keeps the text', async ({ page }) => {
  await boardPage(page, 'save@example.com');
  await card(page, 'Card A').click();
  await dialog(page).getByLabel('Title').fill('   ');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByRole('alert')).toBeVisible();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('   ');

  await dialog(page).getByLabel('Title').fill('Card C');
  await page.route('**/api/cards/*', (route) => route.fulfill({ status: 500, json: { error: 'something went wrong' } }));
  for (const button of ['Save', 'Delete card']) {
    if (button === 'Delete card') void answerConfirm(page, true);
    await dialog(page).getByRole('button', { name: button }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('something went wrong');
    await expect(dialog(page).getByLabel('Title')).toHaveValue('Card C');
  }

  await page.unroute('**/api/cards/*');
  await page.context().clearCookies();
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('a drag does not open the Card', async ({ page }) => {
  await boardPage(page, 'noopen@example.com');
  await drag(page, 'Card B', card(page, 'Card A'));
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B', 'Card A']);
  await expect(dialog(page)).toHaveCount(0);
  await page.waitForTimeout(300); // The drop animation ends.

  // A drag that Escape stops, with the mouse button released later above the same Card.
  const from = await middle(page, 'Card B');
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(from[0] + 40, from[1], { steps: 5 });
  await page.keyboard.press('Escape');
  await page.mouse.move(...from, { steps: 5 });
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect(dialog(page)).toHaveCount(0);

  // A keyboard drag that Enter ends. The next click and the next Enter open the Card.
  await card(page, 'Card B').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('[aria-live]')).toContainText('over droppable area');
  await page.keyboard.press('Enter');
  await expect(page.locator('[aria-live]')).toContainText('was dropped');
  await expect(dialog(page)).toHaveCount(0);
  await card(page, 'Card B').click();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Card B');
});

test('after a drag, a click without a pointer opens a Card', async ({ page }) => {
  await boardPage(page, 'assist@example.com');
  await drag(page, 'Card B', card(page, 'Card A'));
  await expect(cardsIn(page, 'To do')).toHaveText(['Card B', 'Card A']);
  await page.waitForTimeout(300); // The drop animation ends.
  // Some assistive technology sends only the click.
  await card(page, 'Card A').dispatchEvent('click');
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Card A');
});

test('the fields of a Card stop at their limits', async ({ page }) => {
  await boardPage(page, 'fields@example.com');
  await card(page, 'Card A').click();
  await expect(dialog(page).getByLabel('Title')).toHaveAttribute('maxlength', '200');
  await expect(dialog(page).getByLabel('Description')).toHaveAttribute('maxlength', '10000');
});

test.describe('due dates on a device behind UTC', () => {
  test.use({ timezoneId: 'America/Los_Angeles', locale: 'en-US' });

  test('the Board shows the date that the User selected', async ({ page }) => {
    await boardPage(page, 'west@example.com');
    await card(page, 'Card A').click();
    await dialog(page).getByLabel('Due date').fill('2030-05-17');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(card(page, 'Card A Due May 17, 2030')).toBeVisible();
  });
});

test.describe('due dates on a device in Auckland', () => {
  test.use({ timezoneId: 'Pacific/Auckland', locale: 'en-US' });

  test('a date before today of the device is marked as passed, and today is not', async ({ page }) => {
    // 11:30 on 1 March in UTC is already 2 March in Auckland.
    await page.clock.setFixedTime(new Date('2027-03-01T11:30:00Z'));
    await boardPage(page, 'due@example.com');
    for (const [title, date] of [['Card A', '2027-03-01'], ['Card B', '2027-03-02']]) {
      await card(page, title).click();
      await dialog(page).getByLabel('Due date').fill(date);
      await dialog(page).getByRole('button', { name: 'Save' }).click();
      await expect(dialog(page)).toHaveCount(0);
    }
    await expect(card(page, 'Card A Overdue: Mar 1, 2027')).toBeVisible();
    await expect(card(page, 'Card B Due Mar 2, 2027')).toBeVisible();
  });
});

/** An Owner on a Board page, and a second User with their own browser. */
async function ownerAndUser(page: Page, browser: Browser, name: string) {
  const context = await browser.newContext();
  const other = await context.newPage();
  const email = `${name}@example.com`;
  await other.request.post('/api/signup', { data: { name, email, password: 'correct horse' } });
  await boardPage(page, `owner-of-${name}@example.com`);
  return { other, email, close: () => context.close() };
}

async function invite(page: Page, email: string) {
  await members(page).getByLabel('Invite by email').fill(email);
  await members(page).getByRole('button', { name: 'Invite' }).click();
}

test('the Owner invites a User and assigns a Card, and a removal clears the Assignee', async ({ page, browser }) => {
  const { email, close } = await ownerAndUser(page, browser, 'Mia');
  await expect(members(page).getByRole('listitem')).toHaveText([/^T.*owner-of-Mia@example\.com.*Owner/i]);

  await invite(page, 'nobody@example.com');
  await expect(members(page).getByRole('alert')).toHaveText('no user with this email');
  await expect(members(page).getByLabel('Invite by email')).toHaveValue('nobody@example.com');
  // Spaces around a pasted email do not matter.
  await invite(page, ` ${email.toUpperCase()} `);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  await expect(members(page).getByRole('alert')).toHaveCount(0);
  await expect(members(page).getByLabel('Invite by email')).toHaveValue('');

  await card(page, 'Card A').click();
  await dialog(page).getByLabel('Assignee').selectOption({ label: 'Mia' });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(card(page, 'Card A Assigned to Mia')).toBeVisible();
  await page.reload();
  await card(page, 'Card A Assigned to Mia').click();
  await dialog(page).getByLabel('Assignee').selectOption({ label: 'No assignee' });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(card(page, 'Card A')).toBeVisible();

  await card(page, 'Card A').click();
  await dialog(page).getByLabel('Assignee').selectOption({ label: 'Mia' });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(card(page, 'Card A Assigned to Mia')).toBeVisible();
  const refused = answerConfirm(page, false);
  await members(page).getByRole('button', { name: 'Remove Mia' }).click();
  expect(await refused).toBe('Remove Mia from the board? Their cards will have no assignee.');
  await page.reload();
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  const accepted = answerConfirm(page, true);
  await members(page).getByRole('button', { name: 'Remove Mia' }).click();
  await accepted;
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
  await expect(card(page, 'Card A')).toBeVisible();
  await close();
});

test('a Member sees no Owner controls, leaves the Board and sees "My boards"', async ({ page, browser }) => {
  const { other, email, close } = await ownerAndUser(page, browser, 'Lee');
  await expect(members(page).getByRole('button', { name: 'Leave board' })).toHaveCount(0);
  await invite(page, email);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);

  await other.goto('/');
  await other.getByRole('link', { name: 'B', exact: true }).click();
  await expect(members(other).getByRole('listitem')).toHaveCount(2);
  await expect(members(other).getByLabel('Invite by email')).toHaveCount(0);
  await expect(members(other).getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  const refused = answerConfirm(other, false);
  await members(other).getByRole('button', { name: 'Leave board' }).click();
  expect(await refused).toBe('Leave the board "B"? Your cards on it will have no assignee.');
  await other.reload();
  await expect(members(other).getByRole('listitem')).toHaveCount(2);
  const accepted = answerConfirm(other, true);
  await members(other).getByRole('button', { name: 'Leave board' }).click();
  await accepted;
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'B', exact: true })).toHaveCount(0);
  await close();
});

test('an Assignee who was removed at the same time is refused in the open Card', async ({ page, browser }) => {
  const { email, close } = await ownerAndUser(page, browser, 'Kim');
  await invite(page, email);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  await card(page, 'Card A').click();
  await dialog(page).getByLabel('Assignee').selectOption({ label: 'T' });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await card(page, 'Card A Assigned to T').click();
  await dialog(page).getByLabel('Assignee').selectOption({ label: 'Kim' });
  // The Owner removes the Member in a different tab.
  const boardId = new URL(page.url()).pathname.split('/')[2];
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  const kim = board.members.find((member: { email: string }) => member.email.startsWith('kim@'));
  expect((await page.request.delete(`/api/boards/${boardId}/members/${kim.id}`)).status()).toBe(204);
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('the assignee must be a member of the board');
  // The Board loads again, so the Card no longer offers that person.
  await expect(dialog(page).getByLabel('Assignee').getByRole('option')).toHaveText(['No assignee', 'T']);
  await expect(dialog(page).getByLabel('Assignee').locator('option:checked')).toHaveText('T');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await page.reload();
  await expect(card(page, 'Card A Assigned to T')).toBeVisible();
  await close();
});

test('two Members with the same name are different on the Board', async ({ page, browser }) => {
  const { email, close } = await ownerAndUser(page, browser, 'T');
  await expect(members(page).getByLabel('Invite by email')).toHaveAttribute('maxlength', '254');
  await expect(members(page).getByLabel('Invite by email')).toHaveAttribute('inputmode', 'email');
  await invite(page, email);
  const label = 'T (t@example.com)';
  await card(page, 'Card A').click();
  await dialog(page).getByLabel('Assignee').selectOption({ label });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(card(page, `Card A Assigned to ${label}`)).toBeVisible();
  await expect(members(page).getByRole('button', { name: `Remove ${label}` })).toBeVisible();
  await close();
});

test('a failed removal shows the error, and an ended session shows the login screen', async ({ page, browser }) => {
  const { email, close } = await ownerAndUser(page, browser, 'Ola');
  await invite(page, email);
  const remove = members(page).getByRole('button', { name: 'Remove Ola' });

  let answer = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  await page.route('**/api/boards/*/members/*', async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { error: 'something went wrong' } });
  });
  page.on('dialog', (confirmation) => void confirmation.accept());
  await remove.click();
  await expect(remove).toBeDisabled();
  answer();
  await expect(members(page).getByRole('alert')).toHaveText('something went wrong');
  await expect(remove).toBeEnabled();

  await page.unroute('**/api/boards/*/members/*');
  await page.context().clearCookies();
  await remove.click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
  await close();
});

/** The names of the Lists, from left to right. */
const listNames = (page: Page) => page.getByRole('heading', { level: 2 }).filter({ hasNotText: 'Members' });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

async function addList(page: Page, name: string) {
  await page.getByLabel('New list').fill(name);
  await button(page, 'Add list').click();
  await expect(list(page, name)).toBeVisible();
}

/** Answers the next confirmation, and gives its message. */
function answerConfirm(page: Page, accept: boolean) {
  return new Promise<string>((resolve) => {
    page.once('dialog', async (confirmation) => {
      resolve(confirmation.message());
      await (accept ? confirmation.accept() : confirmation.dismiss());
    });
  });
}

test('a Member renames Lists and moves them left and right', async ({ page }) => {
  await boardPage(page, 'lists@example.com');
  await addList(page, 'Doing');
  await addList(page, 'Done');
  await expect(button(page, 'Move list To do left')).toBeDisabled();
  await expect(button(page, 'Move list Done right')).toBeDisabled();

  await button(page, 'Move list Done left').click();
  await expect(listNames(page)).toHaveText(['To do', 'Done', 'Doing']);
  await button(page, 'Move list To do right').click();
  await expect(listNames(page)).toHaveText(['Done', 'To do', 'Doing']);

  await button(page, 'Rename list To do').click();
  const name = page.getByLabel('List name');
  await expect(name).toBeFocused();
  await expect(name).toHaveValue('To do');
  await expect(name).toHaveAttribute('maxlength', '100');
  await name.fill('Thrown away');
  await name.press('Escape');
  await expect(name).toHaveCount(0);
  await expect(button(page, 'Rename list To do')).toBeFocused();

  await button(page, 'Rename list To do').click();
  await name.fill('  ');
  await name.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('The name cannot be blank.');
  await name.fill('Backlog');
  await button(page, 'Save').click();
  await expect(name).toHaveCount(0);
  await page.reload();
  await expect(listNames(page)).toHaveText(['Done', 'Backlog', 'Doing']);
  await expect(cardsIn(page, 'Backlog')).toHaveText(['Card A', 'Card B']);
});

test('the screen asks before it deletes a List that has Cards', async ({ page }) => {
  await boardPage(page, 'delete-list@example.com');
  await addList(page, 'Empty');
  // No confirmation for an empty List. A confirmation here would get "Cancel".
  await button(page, 'Delete list Empty').click();
  await expect(list(page, 'Empty')).toHaveCount(0);

  const refused = answerConfirm(page, false);
  await button(page, 'Delete list To do').click();
  expect(await refused).toBe('Delete the list "To do" and its cards?');
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Card A', 'Card B']);

  const accepted = answerConfirm(page, true);
  await button(page, 'Delete list To do').click();
  await accepted;
  await expect(list(page, 'To do')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'B', exact: true })).toBeVisible();
  await expect(list(page, 'To do')).toHaveCount(0);
});

test('the Owner renames and deletes a Board, and a Member has no controls for that', async ({ page, browser }) => {
  const { other, email, close } = await ownerAndUser(page, browser, 'Ray');
  await invite(page, email);
  await expect(members(page).getByRole('listitem')).toHaveCount(2);
  await other.goto(new URL(page.url()).pathname);
  await expect(button(other, 'Rename list To do')).toBeVisible();
  await expect(button(other, 'Rename board')).toHaveCount(0);
  await expect(button(other, 'Delete board')).toHaveCount(0);

  await button(page, 'Rename board').click();
  await expect(page.getByLabel('Board name')).toHaveAttribute('maxlength', '100');
  await page.getByLabel('Board name').fill('Launch');
  await button(page, 'Save').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');

  const refused = answerConfirm(page, false);
  await button(page, 'Delete board').click();
  expect(await refused).toBe('Delete the board "Launch" with its lists and cards?');
  await page.reload();
  await expect(card(page, 'Card A')).toBeVisible();

  const accepted = answerConfirm(page, true);
  await button(page, 'Delete board').click();
  await accepted;
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Launch' })).toHaveCount(0);
  await close();
});

test('a failed change of a List or a Board shows the error there', async ({ page }) => {
  await boardPage(page, 'failed-manage@example.com');
  await page.route(/\/api\/(lists|boards)\/\d+$/, (route) => (route.request().method() === 'GET'
    ? route.continue()
    : route.fulfill({ status: 500, json: { error: 'something went wrong' } })));

  await button(page, 'Rename board').click();
  await page.getByLabel('Board name').fill('New name');
  await button(page, 'Save').click();
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(page.getByLabel('Board name')).toHaveValue('New name');
  await button(page, 'Cancel').click();
  await expect(page.getByRole('alert')).toHaveCount(0);

  const accepted = answerConfirm(page, true);
  await button(page, 'Delete list To do').click();
  await accepted;
  await expect(list(page, 'To do').getByRole('alert')).toHaveText('something went wrong');
  await expect(button(page, 'Delete list To do')).toBeEnabled();

  await page.context().clearCookies();
  await page.unroute(/\/api\/(lists|boards)\/\d+$/);
  // The read before the confirmation finds that the session ended.
  await button(page, 'Delete list To do').click();
  await expect(page.getByRole('button', { name: 'Log in' })).toBeVisible();
});

test('the screen reads the List again before it deletes it', async ({ page }) => {
  await boardPage(page, 'stale@example.com');
  await addList(page, 'Empty');
  const boardId = new URL(page.url()).pathname.split('/')[2];
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  // A different Member adds a Card. This screen still shows an empty List.
  await page.request.post(`/api/lists/${board.lists[1].id}/cards`, { data: { title: 'Card N' } });

  const refused = answerConfirm(page, false);
  await button(page, 'Delete list Empty').click();
  expect(await refused).toBe('Delete the list "Empty" and its cards?');
  await page.reload();
  await expect(cardsIn(page, 'Empty')).toHaveText(['Card N']);
});

test('a deletion of a List waits for a move that the server does not have yet', async ({ page }) => {
  await boardPage(page, 'pending@example.com');
  await addList(page, 'Doing');
  let send = () => {};
  const held = new Promise<void>((resolve) => { send = resolve; });
  await page.route('**/api/cards/*/move', async (route) => {
    await held;
    await route.continue();
  });
  // The List "To do" keeps Card B. Card A is on its way to "Doing".
  const from = await middle(page, 'Card A');
  const to = (await list(page, 'Doing').getByRole('list').boundingBox())!;
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
  await page.mouse.up();
  await expect(cardsIn(page, 'Doing')).toHaveText(['Card A']);
  await page.waitForTimeout(300); // The drop animation ends.

  // The List "Doing" gets the Card. Its deletion must not be before the move.
  const asked = answerConfirm(page, false);
  await button(page, 'Delete list Doing').click();
  await expect(button(page, 'Delete list Doing')).toBeDisabled();
  send();
  expect(await asked).toBe('Delete the list "Doing" and its cards?');
  await page.reload();
  await expect(cardsIn(page, 'Doing')).toHaveText(['Card A']);
});

test('a List with one Card asks, an unchanged name sends nothing', async ({ page }) => {
  await boardPage(page, 'one@example.com');
  await addList(page, 'One');
  await list(page, 'One').getByLabel('New card').fill('Card O');
  await list(page, 'One').getByRole('button', { name: 'Add card' }).click();
  await expect(card(page, 'Card O')).toBeVisible();
  const refused = answerConfirm(page, false);
  await button(page, 'Delete list One').click();
  expect(await refused).toBe('Delete the list "One" and its cards?');

  let changes = 0;
  page.on('request', (r) => { if (r.method() === 'PATCH') changes++; });
  await button(page, 'Rename list One').click();
  await page.getByLabel('List name').press('Enter');
  await expect(page.getByLabel('List name')).toHaveCount(0);
  expect(changes).toBe(0);
});

test('after "←" or "→", the keyboard focus stays on the controls of that List', async ({ page }) => {
  await boardPage(page, 'focus@example.com');
  await addList(page, 'Doing');
  await addList(page, 'Done');

  await button(page, 'Move list To do right').focus();
  await page.keyboard.press('Enter');
  await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);
  await expect(button(page, 'Move list To do right')).toBeFocused();
  // At the end of the Board, "→" stops. The focus goes to "←".
  await page.keyboard.press('Enter');
  await expect(listNames(page)).toHaveText(['Doing', 'Done', 'To do']);
  await expect(button(page, 'Move list To do left')).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);
  await expect(button(page, 'Move list To do left')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(listNames(page)).toHaveText(['To do', 'Doing', 'Done']);
  await expect(button(page, 'Move list To do right')).toBeFocused();
});

test('the focus stays with the List when a Card move is still on its way', async ({ page }) => {
  await boardPage(page, 'focus-pending@example.com');
  await addList(page, 'Doing');
  let send = () => {};
  const held = new Promise<void>((resolve) => { send = resolve; });
  await page.route('**/api/cards/*/move', async (route) => {
    await held;
    await route.continue();
  });
  await dragNow(page, 'Card B', ...await middle(page, 'Card A'));
  await page.waitForTimeout(300); // The drop animation ends.

  await button(page, 'Move list To do right').focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  send();
  await expect(listNames(page)).toHaveText(['Doing', 'To do']);
  await expect(button(page, 'Move list To do left')).toBeFocused();
});

test('after a failed move of a List the focus stays, and a focus that the User moved stays there', async ({ page }) => {
  await boardPage(page, 'focus-failed@example.com');
  await addList(page, 'Doing');
  let answer = () => {};
  let held = Promise.resolve();
  await page.route(/\/api\/lists\/\d+$/, async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { error: 'something went wrong' } });
  });
  const right = button(page, 'Move list To do right');
  await right.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('something went wrong');
  await expect(right).toBeFocused();

  held = new Promise<void>((resolve) => { answer = resolve; });
  await page.keyboard.press('Enter');
  await expect(right).toBeDisabled();
  await page.getByLabel('New list').focus();
  answer();
  await expect(right).toBeEnabled();
  await expect(page.getByLabel('New list')).toBeFocused();
});
