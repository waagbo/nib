import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { addMember, card, cardsOn, list, makeBoard, PASSWORD, signedUp } from './helpers.ts';

const members = (page: Page) => page.getByRole('region', { name: 'Members' });
const rows = (page: Page) => members(page).getByRole('listitem');
const email = (page: Page) => page.getByLabel('Email to invite');
const invite = (page: Page) => members(page).getByRole('button', { name: 'Invite' }).click();
const dialog = (page: Page) => page.getByRole('dialog');
const assignee = (page: Page) => dialog(page).getByLabel('Assignee');
const description = (page: Page) => dialog(page).getByLabel('Description');
const unsaved = (page: Page) => dialog(page).getByText('Not saved yet');
const press = (page: Page, name: string) => dialog(page).getByRole('button', { name }).click();
const openCard = async (page: Page, title: string) => {
  await card(page, title).getByRole('button').click();
  await expect(dialog(page)).toBeVisible();
};
const returnToTab = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const NO_ACCESS = 'This board does not exist, or you have no access to it.';

/** Answers the question that comes first, and gives its wording. */
const answer = (page: Page, yes: boolean) =>
  new Promise<string>((resolve) =>
    page.once('dialog', async (asked) => {
      const said = asked.message();
      await (yes ? asked.accept() : asked.dismiss());
      resolve(said);
    }),
  );

/** The page's user owns the board, and Bo, who has no screen, has signed up. */
async function asOwner(page: Page, other: APIRequestContext, { invited = true } = {}) {
  const ada = await signedUp(page);
  const board = await makeBoard(page, { todo: ['one', 'two'] });
  const bo = await signedUp(other, 'Bo');
  if (invited) await addMember(page, board.id, bo.email);
  await page.goto(`/boards/${board.id}`);
  await expect(list(page, 'todo')).toBeVisible();
  return { ada, bo, board };
}

/** The page's user is Bo, a member of a board that Ada, who has no screen, owns. */
async function asMember(page: Page, owner: APIRequestContext) {
  const ada = await signedUp(owner);
  const board = await makeBoard(owner, { todo: ['one'] });
  const bo = await signedUp(page, 'Bo');
  await addMember(owner, board.id, bo.email);
  await page.goto(`/boards/${board.id}`);
  await expect(list(page, 'todo')).toBeVisible();
  const remove = async () => {
    expect((await owner.delete(`/api/boards/${board.id}/members/${bo.id}`)).status()).toBe(204);
  };
  return { ada, bo, board, remove };
}

async function assigneesOf(page: Page, boardId: number) {
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  return board.lists.flatMap((l: any) => l.cards).map((c: any) => c.assigneeId);
}

test('the owner sees the members and invites by email', async ({ page, request }) => {
  const { ada, bo } = await asOwner(page, request, { invited: false });
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText([ada.email]);

  await email(page).fill('nobody@example.com');
  await invite(page);
  await expect(members(page).getByRole('alert')).toHaveText('Nobody has signed up with that email');
  await expect(email(page)).toHaveValue('nobody@example.com');

  await email(page).fill(` ${bo.email.toUpperCase()} `);
  await invite(page);
  await expect(rows(page)).toHaveCount(2);
  await expect(rows(page).nth(1)).toContainText('Bo');
  await expect(rows(page).nth(1)).toContainText(bo.email);
  await expect(email(page)).toHaveValue('');

  await email(page).fill(bo.email);
  await invite(page);
  await expect(members(page).getByRole('alert')).toHaveText('That user is already a member');
  // The owner cannot leave.
  await expect(members(page).getByRole('button', { name: 'Leave board' })).toHaveCount(0);
  await expect(members(page).getByRole('button', { name: /^Remove/ })).toHaveCount(1);
});

test('removing a member asks first, and unassigns their cards', async ({ page, request }) => {
  const { bo, board } = await asOwner(page, request);
  await openCard(page, 'one');
  await assignee(page).selectOption({ label: `Bo (${bo.email})` });
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  await press(page, 'Close');
  await expect(card(page, 'one')).toContainText('Assigned to Bo');

  let asked = answer(page, false);
  await members(page).getByRole('button', { name: 'Remove Bo' }).click();
  expect(await asked).toContain(`Remove Bo (${bo.email}) from the board “Work”?`);
  await page.reload();
  await expect(rows(page)).toHaveCount(2);

  asked = answer(page, true);
  await members(page).getByRole('button', { name: 'Remove Bo' }).click();
  await asked;
  await expect(rows(page)).toHaveCount(1);
  await expect(card(page, 'one')).toHaveText('one');
  expect(await assigneesOf(page, board.id)).toEqual([null, null]);
});

test('a failed removal says so and can be tried again', async ({ page, request }) => {
  await asOwner(page, request);
  await page.route('**/api/boards/*/members/*', (route) =>
    route.fulfill({ status: 503, json: { error: 'The database is not available, try again soon' } }),
  );
  void answer(page, true);
  await members(page).getByRole('button', { name: 'Remove Bo' }).click();
  await expect(members(page).getByRole('alert')).toContainText('The database is not available');
  await expect(rows(page)).toHaveCount(2);
  await expect(members(page).getByRole('button', { name: 'Remove Bo' })).toBeEnabled();
});

test('removing a member who has already left says so', async ({ page, request }) => {
  const { bo, board } = await asOwner(page, request);
  expect((await request.delete(`/api/boards/${board.id}/members/${bo.id}`)).status()).toBe(204);
  void answer(page, true);
  await members(page).getByRole('button', { name: 'Remove Bo' }).click();
  await expect(page.getByRole('alert')).toHaveText('Bo was no longer a member of this board.');
  await expect(rows(page)).toHaveCount(1);
});

test('a member sees the others, and leaves after being asked', async ({ page, request }) => {
  const { ada } = await asMember(page, request);
  await expect(rows(page)).toContainText([ada.email, 'Bo']);
  await expect(email(page)).toHaveCount(0);
  await expect(members(page).getByRole('button', { name: /^Remove/ })).toHaveCount(0);

  let asked = answer(page, false);
  await members(page).getByRole('button', { name: 'Leave board' }).click();
  expect(await asked).toContain('Leave the board “Work”?');
  await page.reload();
  await expect(rows(page)).toHaveCount(2);

  asked = answer(page, true);
  await members(page).getByRole('button', { name: 'Leave board' }).click();
  await asked;
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a removed user with the board open is told on return to the tab', async ({ page, request }) => {
  const { remove } = await asMember(page, request);
  await remove();
  await returnToTab(page);
  await expect(page.getByRole('alert')).toHaveText(NO_ACCESS);
  await expect(list(page, 'todo')).toHaveCount(0);
});

/** What the screen of a board that is gone says, line by line. */
const goneLines = (page: Page) => page.getByRole('alert').getByRole('paragraph');

for (const [what, act, lost] of [
  [
    'adding a card',
    async (page: Page) => {
      await page.getByLabel('New card title').fill('late');
      await page.getByRole('button', { name: 'Add card' }).click();
    },
    'The card “late” was not added.',
  ],
  [
    'adding a list',
    async (page: Page) => {
      await page.getByLabel('New list name').fill('late');
      await page.getByRole('button', { name: 'Add list' }).click();
    },
    'The list “late” was not added.',
  ],
  [
    'renaming a list',
    async (page: Page) => {
      await page.getByRole('button', { name: 'Rename list' }).click();
      await page.getByLabel('Name of the list').fill('late');
      await page.getByLabel('Name of the list').press('Enter');
    },
    'The name “late” was not saved.',
  ],
  [
    'deleting a list',
    async (page: Page) => {
      void answer(page, true);
      await page.getByRole('button', { name: 'Delete list' }).click();
    },
    'The list “todo” was not deleted.',
  ],
  [
    'deleting a card',
    async (page: Page) => {
      await openCard(page, 'one');
      void answer(page, true);
      await press(page, 'Delete card');
    },
    'The card “one” was not deleted.',
  ],
] as const) {
  test(`a removed user is told they have no access when ${what}, and what was lost`, async ({ page, request }) => {
    const { remove } = await asMember(page, request);
    await remove();
    await act(page);
    await expect(goneLines(page)).toHaveText([NO_ACCESS, lost]);
  });
}

for (const [what, act, lost] of [
  [
    'removing a member',
    async (page: Page) => {
      void answer(page, true);
      await members(page).getByRole('button', { name: 'Remove Bo' }).click();
    },
    'Bo was not removed.',
  ],
  [
    'inviting',
    async (page: Page) => {
      await email(page).fill('cy@example.com');
      await invite(page);
    },
    '“cy@example.com” was not invited.',
  ],
] as const) {
  test(`the owner of a board deleted elsewhere is told so when ${what}`, async ({ page, request }) => {
    const { board } = await asOwner(page, request);
    expect((await page.request.delete(`/api/boards/${board.id}`)).status()).toBe(204);
    await act(page);
    await expect(goneLines(page)).toHaveText([NO_ACCESS, lost]);
  });
}

test('an email that nobody has is not brought up when the board is deleted later', async ({ page, request }) => {
  const { board } = await asOwner(page, request);
  await email(page).fill('nobody@example.com');
  const reloaded = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${board.id}`));
  await invite(page);
  await reloaded;
  expect((await page.request.delete(`/api/boards/${board.id}`)).status()).toBe(204);
  await returnToTab(page);
  await expect(goneLines(page)).toHaveText([NO_ACCESS]);
});

test('a failed leave says so and can be tried again', async ({ page, request }) => {
  await asMember(page, request);
  const path = '**/api/boards/*/members/*';
  await page.route(path, (route) =>
    route.fulfill({ status: 503, json: { error: 'The database is not available, try again soon' } }),
  );
  void answer(page, true);
  await members(page).getByRole('button', { name: 'Leave board' }).click();
  await expect(members(page).getByRole('alert')).toHaveText('The database is not available, try again soon');
  await expect(rows(page)).toHaveCount(2);

  await page.unroute(path);
  void answer(page, true);
  await members(page).getByRole('button', { name: 'Leave board' }).click();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('members of the same name are told apart on a card and on their buttons', async ({ page, request }) => {
  const { bo, board } = await asOwner(page, request);
  const other = await signedUp(request, 'Bo');
  await addMember(page, board.id, other.email);
  await page.reload();
  await openCard(page, 'one');
  await assignee(page).selectOption(String(other.id));
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  await press(page, 'Close');
  await expect(card(page, 'one')).toHaveText(`oneAssigned to Bo (${other.email})`);
  await expect(members(page).getByRole('button', { name: `Remove Bo (${bo.email})` })).toBeVisible();

  void answer(page, true);
  await members(page).getByRole('button', { name: `Remove Bo (${other.email})` }).click();
  await expect(rows(page)).toHaveCount(2);
  // Alone with the name again.
  await expect(members(page).getByRole('button', { name: 'Remove Bo', exact: true })).toBeVisible();
});

test('a removed user saving a card is told, and keeps what they typed', async ({ page, request }) => {
  const { bo, remove } = await asMember(page, request);
  await openCard(page, 'one');
  await description(page).fill('typed text');
  await assignee(page).selectOption({ label: `Bo (${bo.email})` });
  await remove();
  // The card is not said to be gone while it is being found out what is.
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/boards/*', async (route) => {
    await gate;
    await route.continue();
  });
  const refused = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await press(page, 'Save');
  await refused;
  await page.waitForTimeout(200);
  await expect(dialog(page).getByRole('alert')).toHaveCount(0);
  release();
  await expect(dialog(page).getByRole('alert')).toHaveText(NO_ACCESS);
  await expect(description(page)).toHaveValue('typed text');
  await expect(dialog(page).getByLabel('Assignee')).toHaveValue(`Bo (${bo.email})`);
});

test('a card is assigned in the card, shows who has it, and can be taken back', async ({ page, request }) => {
  const { bo, board } = await asOwner(page, request);
  await openCard(page, 'one');
  await expect(assignee(page)).toHaveValue('');
  await assignee(page).selectOption({ label: `Bo (${bo.email})` });
  await expect(unsaved(page)).toBeVisible();
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  await page.reload();
  await expect(assignee(page)).toHaveValue(String(bo.id));
  await press(page, 'Close');
  await expect(card(page, 'one')).toHaveText('oneAssigned to Bo');
  await expect(card(page, 'two')).toHaveText('two');

  await openCard(page, 'one');
  await assignee(page).selectOption({ label: 'Nobody' });
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  await press(page, 'Close');
  await expect(card(page, 'one')).toHaveText('one');
  expect(await assigneesOf(page, board.id)).toEqual([null, null]);
});

test('a chosen assignee is kept over an expired session', async ({ page, request }) => {
  const { ada, bo, board } = await asOwner(page, request);
  await openCard(page, 'one');
  await assignee(page).selectOption(String(bo.id));
  await page.context().clearCookies();
  await returnToTab(page);
  await page.getByLabel('Email').fill(ada.email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(assignee(page)).toHaveValue(String(bo.id));
  await expect(unsaved(page)).toBeVisible();
  expect(await assigneesOf(page, board.id)).toEqual([null, null]);
});

/** Bo is removed while Ada has chosen them, and typed something, but saved neither. */
for (const when of ['the board reloads', 'the page reloads', 'it is saved'] as const) {
  test(`a draft that names a removed member does not break the card when ${when}`, async ({ page, request }) => {
    const { bo, board } = await asOwner(page, request);
    await openCard(page, 'one');
    await assignee(page).selectOption(String(bo.id));
    await description(page).fill('typed text');
    expect((await page.request.delete(`/api/boards/${board.id}/members/${bo.id}`)).status()).toBe(204);

    if (when === 'the board reloads') await returnToTab(page);
    if (when === 'the page reloads') {
      void answer(page, true);
      await page.reload();
    }
    if (when === 'it is saved') {
      await press(page, 'Save');
      await expect(dialog(page).getByRole('alert')).toHaveText('That user is not a member of this board');
    }

    await expect(dialog(page).getByText('The member you chose is no longer on this board.')).toBeVisible();
    await expect(assignee(page)).toHaveValue('');
    await expect(description(page)).toHaveValue('typed text');
    await press(page, 'Save');
    await expect(unsaved(page)).toHaveCount(0);
    await expect(dialog(page).getByText('The member you chose is no longer on this board.')).toHaveCount(0);
    const saved = await (await page.request.get(`/api/boards/${board.id}`)).json();
    expect(saved.lists[0].cards[0]).toMatchObject({ description: 'typed text', assigneeId: null });
  });
}

test('closing asks when only the assignee has changed', async ({ page, request }) => {
  const { bo } = await asOwner(page, request);
  await openCard(page, 'one');
  await assignee(page).selectOption(String(bo.id));
  const asked = answer(page, false);
  await press(page, 'Close');
  expect(await asked).toContain('Discard');
  await expect(assignee(page)).toHaveValue(String(bo.id));
});

