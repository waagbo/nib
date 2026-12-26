import { expect, type Page, type Route, test } from '@playwright/test';
import { addMember, card, cardsOn, drag, list, makeBoard, newEmail, PASSWORD, saving, signedUp } from './helpers.ts';

/** A signed-up user on a board of their own. */
async function open(page: Page, lists: Record<string, string[]>) {
  const user = await signedUp(page);
  const board = await makeBoard(page, lists);
  await page.goto(`/boards/${board.id}`);
  for (const name of Object.keys(lists)) await expect(list(page, name)).toBeVisible();
  return { ...board, user };
}

const dialog = (page: Page) => page.getByRole('dialog');
const title = (page: Page) => dialog(page).getByLabel('Title');
const description = (page: Page) => dialog(page).getByLabel('Description');
const dueDate = (page: Page) => dialog(page).getByLabel('Due date');
const unsaved = (page: Page) => dialog(page).getByText('Not saved yet');
const press = (page: Page, name: string) => dialog(page).getByRole('button', { name }).click();
/** The card on the board, which opens it. */
const face = (page: Page, text: string) => card(page, text).getByRole('button');

async function openCard(page: Page, text: string) {
  await face(page, text).click();
  await expect(dialog(page)).toBeVisible();
}

/** Answers the next of the browser's dialogs, and gives what it said. */
const answer = (page: Page, accept: boolean) =>
  new Promise<string>((resolve) =>
    page.once('dialog', async (asked) => {
      const said = `${asked.type()}: ${asked.message()}`;
      await (accept ? asked.accept() : asked.dismiss());
      resolve(said);
    }),
  );

/** Every card on the board as the server has it. */
async function stored(page: Page, boardId: number) {
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  return board.lists.flatMap((l: any) => l.cards) as any[];
}

const returnToTab = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

const unavailable = (route: Route) =>
  route.fulfill({ status: 503, json: { error: 'The database is not available, try again soon' } });

/** Fails every change, and lets the reads through. */
const failChanges = (route: Route) => (route.request().method() === 'GET' ? route.continue() : unavailable(route));

const DISCARD = 'confirm: Discard what you have changed on this card and not saved?';

test('a card opens on top of the board, is edited and saved, and has its own URL', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}/cards/\\d+$`));
  const url = page.url();

  await title(page).fill('Write the report');
  await description(page).fill('First line\nSecond line');
  await dueDate(page).fill('2999-03-01');
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);

  await page.reload();
  await expect(page).toHaveURL(url);
  await expect(title(page)).toHaveValue('Write the report');
  await expect(description(page)).toHaveValue('First line\nSecond line');
  await expect(dueDate(page)).toHaveValue('2999-03-01');

  await press(page, 'Close');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await expect(cardsOn(page, 'todo')).toContainText(['Write the report']);
  await expect(cardsOn(page, 'todo')).toContainText(['1 Mar 2999']);

  // The date can be taken away again.
  await openCard(page, 'Write the report');
  await dueDate(page).fill('');
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  await expect(cardsOn(page, 'todo')).toHaveText(['Write the report']);
});

test('the back button closes a card and forward opens it again', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  const url = page.url();
  await page.goBack();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await page.goForward();
  await expect(title(page)).toHaveValue('one');

  // Closing goes back, so "back" afterwards does not open the card again.
  await page.reload();
  await press(page, 'Close');
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await page.goForward();
  await expect(page).toHaveURL(url);

  // Reached by its address alone, closing still leads to the board.
  await page.goto('/');
  await page.goto(url);
  await press(page, 'Close');
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await expect(list(page, 'todo')).toBeVisible();
});

test('a click or tap opens a card, and a drag does not', async ({ page, isMobile }) => {
  await open(page, { todo: ['one', 'two'], done: [] });
  await saving(page, () => drag(page, isMobile, card(page, 'one'), card(page, 'two')));
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'one']);
  await expect(dialog(page)).toHaveCount(0);
  // The dropped card is still settling into its place, where it cannot be picked up.
  await page.waitForTimeout(300);
  await saving(page, () => drag(page, isMobile, card(page, 'one'), list(page, 'done').getByRole('heading')));
  await expect(cardsOn(page, 'done')).toHaveText(['one']);
  await page.waitForTimeout(300);
  // A drag that ends where it began is still a drag.
  if (isMobile) {
    await drag(page, isMobile, card(page, 'two'), card(page, 'two'));
  } else {
    const { x, y } = (await face(page, 'two').boundingBox())!;
    await page.mouse.move(x + 20, y + 10);
    await page.mouse.down();
    await page.mouse.move(x + 80, y + 10, { steps: 6 });
    await page.mouse.move(x + 20, y + 10, { steps: 6 });
    await page.mouse.up();
  }
  await page.waitForTimeout(300);
  await expect(dialog(page)).toHaveCount(0);

  if (isMobile) await face(page, 'two').tap();
  else await face(page, 'two').click();
  await expect(title(page)).toHaveValue('two');
});

test('by keyboard, Enter opens a card and Space picks it up', async ({ page }) => {
  await open(page, { todo: ['one', 'two'] });
  await face(page, 'one').focus();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveValue('one');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(face(page, 'one')).toBeFocused();

  // Enter also puts down a card that Space picked up, without opening it.
  await saving(page, async () => {
    for (const key of ['Space', 'ArrowDown', 'Enter']) {
      await page.keyboard.press(key);
      await page.waitForTimeout(200);
    }
  });
  await expect(cardsOn(page, 'todo')).toHaveText(['two', 'one']);
  await expect(dialog(page)).toHaveCount(0);
});

test.describe('due dates, for a viewer ahead of UTC', () => {
  test.use({ timezoneId: 'Pacific/Auckland' });

  test('show on the board, and are marked overdue from the day after, in every list', async ({ page }) => {
    // Half past one on 2 March in Auckland, while it is still 1 March in UTC.
    await page.clock.install({ time: new Date('2027-03-01T12:30:00Z') });
    await signedUp(page);
    const board = await makeBoard(page, { todo: [], Done: [] });
    for (const [name, text, date] of [
      ['todo', 'yesterday', '2027-03-01'],
      ['todo', 'today', '2027-03-02'],
      ['Done', 'finished', '2027-02-28'],
    ] as const) {
      await page.request.post(`/api/lists/${board.lists[name]}/cards`, { data: { title: text, dueDate: date } });
    }
    await page.goto(`/boards/${board.id}`);
    await expect(cardsOn(page, 'todo')).toHaveText(['yesterdayOverdue: 1 Mar 2027', 'todayDue 2 Mar 2027']);
    await expect(cardsOn(page, 'Done')).toHaveText(['finishedOverdue: 28 Feb 2027']);

    // Past midnight, on a board that stayed open.
    await page.clock.fastForward('23:00:00');
    await expect(cardsOn(page, 'todo').nth(1)).toHaveText('todayOverdue: 2 Mar 2027');
  });
});

test('closing with unsaved text asks first', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await description(page).fill('typed text');
  await expect(unsaved(page)).toBeVisible();

  for (const close of [
    () => press(page, 'Close'),
    () => page.keyboard.press('Escape'),
    () => page.goBack(),
    // A second Escape, which a browser may let through by itself.
    () => page.keyboard.press('Escape'),
  ]) {
    const asked = answer(page, false);
    await close();
    expect(await asked).toBe(DISCARD);
    await expect(description(page)).toHaveValue('typed text');
    await expect(page).toHaveURL(/\/cards\/\d+$/);
  }

  // A reload is the browser's own to ask about.
  const asked = answer(page, false);
  await page.evaluate(() => location.reload());
  expect(await asked).toContain('beforeunload');
  await expect(description(page)).toHaveValue('typed text');

  const again = answer(page, true);
  await page.goBack();
  expect(await again).toBe(DISCARD);
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await openCard(page, 'one');
  await expect(description(page)).toHaveValue('');
  expect((await stored(page, board.id))[0].description).toBe('');
});

test('closing asks on a card reached by its address, and not when nothing has changed', async ({ page }) => {
  await open(page, { todo: ['one'] });
  let asked = 0;
  page.on('dialog', (d) => (asked++, d.accept()));
  await openCard(page, 'one');
  await title(page).fill('other');
  await title(page).fill('one');
  await description(page).fill('x');
  await description(page).fill('');
  await press(page, 'Close');
  await expect(dialog(page)).toHaveCount(0);
  expect(asked).toBe(0);

  await openCard(page, 'one');
  await page.reload();
  await title(page).fill('other');
  await press(page, 'Close');
  await expect(dialog(page)).toHaveCount(0);
  expect(asked).toBe(1);
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);
});

test('deleting a card asks first', async ({ page }) => {
  const board = await open(page, { todo: ['one', 'two'] });
  await openCard(page, 'one');
  const no = answer(page, false);
  await press(page, 'Delete card');
  expect(await no).toBe('confirm: Delete the card “one”? This cannot be undone.');
  await expect(title(page)).toHaveValue('one');
  expect(await stored(page, board.id)).toHaveLength(2);

  // Unsaved text goes with the card, without a second question.
  await description(page).fill('typed');
  const yes = answer(page, true);
  await press(page, 'Delete card');
  await yes;
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await expect(cardsOn(page, 'todo')).toHaveText(['two']);
  await page.reload();
  await expect(cardsOn(page, 'todo')).toHaveText(['two']);
});

test('a failed save or deletion keeps the text', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await page.route('**/api/cards/*', failChanges);
  await title(page).fill('new title');
  await description(page).fill('new text');
  await dueDate(page).fill('2999-01-01');

  for (const button of ['Save', 'Delete card']) {
    if (button === 'Delete card') void answer(page, true);
    await press(page, button);
    await expect(dialog(page).getByRole('alert')).toContainText('The database is not available');
    await expect(title(page)).toHaveValue('new title');
    await expect(description(page)).toHaveValue('new text');
    await expect(dueDate(page)).toHaveValue('2999-01-01');
    await expect(unsaved(page)).toBeVisible();
  }

  await page.unroute('**/api/cards/*');
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  expect((await stored(page, board.id))[0]).toMatchObject({ title: 'new title', description: 'new text' });
});

test('lengths are counted as the server counts them, and too much is refused, not cut', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  for (const [field, most, message] of [
    [title(page), 200, 'The title can have at most 200 characters'],
    [description(page), 10_000, 'The description can have at most 10000 characters'],
  ] as const) {
    await field.fill('😀'.repeat(most + 1));
    await press(page, 'Save');
    await expect(dialog(page).getByRole('alert')).toHaveText(message);
    await expect(field).toHaveValue('😀'.repeat(most + 1));
    await field.fill('😀'.repeat(most));
    await press(page, 'Save');
    await expect(unsaved(page)).toHaveCount(0);
    await expect(dialog(page).getByRole('alert')).toHaveCount(0);
  }
  expect((await stored(page, board.id))[0]).toMatchObject({
    title: '😀'.repeat(200),
    description: '😀'.repeat(10_000),
  });
});

test('a reload of the data keeps what was typed, and a save sends only that', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await description(page).fill('typed text');

  const [{ id }] = await stored(page, board.id);
  await page.request.patch(`/api/cards/${id}`, { data: { title: 'from elsewhere', description: 'theirs' } });
  await returnToTab(page);
  await expect(title(page)).toHaveValue('from elsewhere');
  await expect(description(page)).toHaveValue('typed text');

  // Nor does a reload that fails take anything.
  await page.route('**/api/boards/*', unavailable);
  await returnToTab(page);
  await expect(description(page)).toHaveValue('typed text');
  await page.unroute('**/api/boards/*');

  const sent = page.waitForRequest((r) => r.method() === 'PATCH');
  await press(page, 'Save');
  expect((await sent).postDataJSON()).toEqual({ description: 'typed text' });
  await expect(unsaved(page)).toHaveCount(0);
});

test('a field can be set back after a save whose answer was lost', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  // The server saves, and the browser never hears of it, nor of the board afterwards.
  await page.route('**/api/**', async (route) => {
    if (route.request().method() === 'PATCH') await route.fetch();
    await route.abort();
  });
  await title(page).fill('new');
  await press(page, 'Save');
  await expect(dialog(page).getByRole('alert')).toHaveText('Could not reach the server');
  await page.unroute('**/api/**');

  await title(page).fill('one');
  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  expect((await stored(page, board.id))[0].title).toBe('one');
});

test('a card that does not exist says so', async ({ page }) => {
  const board = await open(page, { todo: [] });
  await page.goto(`/boards/${board.id}/cards/999999`);
  await expect(dialog(page).getByRole('alert')).toHaveText('This card no longer exists.');
  await press(page, 'Close');
  await expect(dialog(page)).toHaveCount(0);
});

for (const [when, act] of [
  ['it is saved', (page: Page) => press(page, 'Save')],
  ['the user returns to the tab', returnToTab],
  [
    'it is deleted',
    async (page: Page) => {
      void answer(page, true);
      await press(page, 'Delete card');
    },
  ],
] as const) {
  test(`a card deleted elsewhere says so when ${when}, and keeps what was typed`, async ({ page }) => {
    const board = await open(page, { todo: ['one'] });
    await openCard(page, 'one');
    await description(page).fill('typed text');
    const [{ id }] = await stored(page, board.id);
    await page.request.delete(`/api/cards/${id}`);
    await act(page);

    await expect(dialog(page).getByRole('alert')).toHaveText('This card no longer exists.');
    await expect(dialog(page)).toContainText('What you typed was not saved');
    await expect(description(page)).toHaveValue('typed text');
    const asked = answer(page, true);
    await press(page, 'Close');
    expect(await asked).toBe(DISCARD);
    await expect(dialog(page)).toHaveCount(0);
    await expect(cardsOn(page, 'todo')).toHaveCount(0);
  });
}

test('a board deleted while a card has unsaved text says so, and keeps the text', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await description(page).fill('typed text');
  await page.request.delete(`/api/boards/${board.id}`);
  await press(page, 'Save');
  await expect(dialog(page).getByRole('alert')).toHaveText('This board does not exist, or you have no access to it.');
  await expect(description(page)).toHaveValue('typed text');
});

test('unsaved fields are there again after the session expired, for the same user only', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  const other = newEmail();
  await page.request.post('/api/signup', { data: { name: 'Bo', email: other, password: PASSWORD } });
  await addMember(board.id, other);
  await page.request.post('/api/login', { data: { email: board.user.email, password: PASSWORD } });

  const logIn = async (email: string) => {
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
  };
  const expire = async (notice: () => Promise<unknown>) => {
    await page.context().clearCookies();
    await notice();
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  };

  await openCard(page, 'one');
  const url = page.url();
  await title(page).fill('typed title');
  await description(page).fill('typed text');
  await dueDate(page).fill('2999-03-01');
  await expire(() => press(page, 'Save'));

  // Another user, who may open the same card, does not get it.
  await logIn(other);
  await expect(title(page)).toHaveValue('one');
  await expect(description(page)).toHaveValue('');
  await expect(dueDate(page)).toHaveValue('');
  await expect(unsaved(page)).toHaveCount(0);

  await expire(() => returnToTab(page));
  // Also after a reload of the login screen.
  await page.reload();
  await logIn(board.user.email);
  await expect(page).toHaveURL(url);
  const typed = async () => {
    await expect(title(page)).toHaveValue('typed title');
    await expect(description(page)).toHaveValue('typed text');
    await expect(dueDate(page)).toHaveValue('2999-03-01');
    await expect(unsaved(page)).toBeVisible();
  };
  await typed();
  expect((await stored(page, board.id))[0]).toMatchObject({ title: 'one', description: '', dueDate: null });

  // A reload that the user goes through with keeps them too.
  const asked = answer(page, true);
  await page.evaluate(() => location.reload());
  await asked;
  await typed();

  await press(page, 'Save');
  await expect(unsaved(page)).toHaveCount(0);
  expect((await stored(page, board.id))[0]).toMatchObject({
    title: 'typed title',
    description: 'typed text',
    dueDate: '2999-03-01',
  });
  // Saved, it is kept no longer.
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});

test('a field set back after a refused save is not sent again', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await title(page).fill('t'.repeat(201));
  await press(page, 'Save');
  await expect(dialog(page).getByRole('alert')).toBeVisible();
  await title(page).fill('one');
  await expect(unsaved(page)).toHaveCount(0);

  // So a title given elsewhere since then is not undone.
  const [{ id }] = await stored(page, board.id);
  await page.request.patch(`/api/cards/${id}`, { data: { title: 'from elsewhere' } });
  await returnToTab(page);
  await expect(title(page)).toHaveValue('from elsewhere');
});

/** A date with only its month typed, which the field gives no value for. */
async function typeHalfADate(page: Page) {
  await dueDate(page).focus();
  await page.keyboard.type('12');
  expect(await dueDate(page).evaluate((field: HTMLInputElement) => field.validity.badInput)).toBe(true);
}

test('a half-typed due date counts as unsaved', async ({ page }) => {
  await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await typeHalfADate(page);
  for (const close of [() => press(page, 'Close'), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    const asked = answer(page, false);
    await close();
    expect(await asked).toBe(DISCARD);
    await expect(dialog(page)).toBeVisible();
  }
});

test('a date that is half cleared is not kept as a removal of the date', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  const [{ id }] = await stored(page, board.id);
  await page.request.patch(`/api/cards/${id}`, { data: { dueDate: '2999-03-01' } });
  await page.reload();
  await openCard(page, 'one');
  await dueDate(page).focus();
  await page.keyboard.press('Delete');
  await expect(dueDate(page)).toHaveValue('');
  const asked = answer(page, true);
  await page.evaluate(() => location.reload());
  await asked;
  await expect(dueDate(page)).toHaveValue('2999-03-01');
});

for (const [what, method] of [
  ['save', 'PATCH'],
  ['deletion', 'DELETE'],
] as const) {
  test(`"back" waits for a ${what} that is being sent, so that its failure is told`, async ({ page }) => {
    const board = await open(page, { todo: ['one'] });
    await openCard(page, 'one');
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/api/cards/*', async (route) => {
      await gate;
      await unavailable(route);
    });
    const questions: string[] = [];
    page.on('dialog', (asked) => (questions.push(asked.message()), asked.accept()));
    if (method === 'PATCH') {
      await title(page).fill('new');
      await press(page, 'Save');
    } else {
      await press(page, 'Delete card');
    }
    await page.goBack();
    await expect(page).toHaveURL(/\/cards\/\d+$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/cards\/\d+$/);
    release();
    await expect(dialog(page).getByRole('alert')).toContainText('The database is not available');
    expect(questions.filter((q) => q.startsWith('Discard'))).toEqual([]);

    // Once it has been answered, "back" leaves as before.
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  });
}

test('a double click on Close does not leave the board', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await dialog(page).getByRole('button', { name: 'Close' }).dblclick();
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
  await expect(list(page, 'todo')).toBeVisible();
});

test('a new "#" in the address asks nothing, and "back" goes on working', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await title(page).fill('typed');
  let discard = false;
  const questions: string[] = [];
  page.on('dialog', (asked) => {
    questions.push(asked.message());
    void (discard ? asked.accept() : asked.dismiss());
  });

  await page.evaluate(() => (location.hash = 'x'));
  await page.waitForTimeout(300);
  expect(questions).toEqual([]);
  // Back from the "#" to the card itself, which loses nothing.
  await page.goBack();
  await expect(page).toHaveURL(/\/cards\/\d+$/);
  expect(questions).toEqual([]);

  // Back to the board is asked about, every time.
  for (const times of [1, 2]) {
    await page.goBack();
    await expect.poll(() => questions.length).toBe(times);
    await expect(page).toHaveURL(/\/cards\/\d+$/);
    await expect(title(page)).toHaveValue('typed');
  }

  // Closing from an entry with a "#" still leads to the board.
  await page.evaluate(() => (location.hash = 'y'));
  discard = true;
  await press(page, 'Close');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp(`/boards/${board.id}$`));
});

test.describe('due dates, for a viewer behind UTC', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('are the day that was chosen, and not overdue until it has passed', async ({ page }) => {
    // Nine in the evening on 1 March in Los Angeles, when it is already 2 March in UTC.
    await page.clock.install({ time: new Date('2027-03-02T05:00:00Z') });
    await signedUp(page);
    const board = await makeBoard(page, { todo: [] });
    await page.request.post(`/api/lists/${board.lists.todo}/cards`, { data: { title: 'a', dueDate: '2027-03-01' } });
    await page.goto(`/boards/${board.id}`);
    await expect(cardsOn(page, 'todo')).toHaveText(['aDue 1 Mar 2027']);
    await openCard(page, 'a');
    await expect(dueDate(page)).toHaveValue('2027-03-01');
  });
});

test('closing asks when only the date has changed', async ({ page }) => {
  await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await dueDate(page).fill('2999-03-01');
  const asked = answer(page, false);
  await press(page, 'Close');
  expect(await asked).toBe(DISCARD);
  await expect(dueDate(page)).toHaveValue('2999-03-01');
});

for (const [method, busy] of [
  ['PATCH', 'Saving…'],
  ['DELETE', 'Deleting…'],
] as const) {
  test(`the fields and buttons are locked while ${busy.slice(0, -1).toLowerCase()}`, async ({ page }) => {
    await open(page, { todo: ['one'] });
    await openCard(page, 'one');
    // Held for good: only what shows meanwhile matters.
    await page.route('**/api/cards/*', () => {});
    if (method === 'PATCH') {
      await title(page).fill('new');
      await press(page, 'Save');
    } else {
      void answer(page, true);
      await press(page, 'Delete card');
    }
    for (const field of [title(page), description(page), dueDate(page)]) {
      await expect(field).not.toBeEditable();
    }
    const buttons = dialog(page).getByRole('button');
    await expect(buttons).toHaveCount(3);
    for (const button of await buttons.all()) await expect(button).toBeDisabled();
    await expect(dialog(page).getByRole('button', { name: busy })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeVisible();
  });
}

test('a save that never answers is given up, and keeps the text', async ({ page }) => {
  test.setTimeout(45_000);
  await open(page, { todo: ['one'] });
  await openCard(page, 'one');
  await page.route('**/api/cards/*', () => {});
  await description(page).fill('typed text');
  await press(page, 'Save');
  await expect(dialog(page).getByRole('alert')).toHaveText('The server did not answer in time', { timeout: 20_000 });
  await expect(description(page)).toHaveValue('typed text');
  await expect(description(page)).toBeEditable();
  await expect(unsaved(page)).toBeVisible();
});

test('a card address shows the card once the board has loaded, also after a failure', async ({ page }) => {
  const board = await open(page, { todo: ['one'] });
  const [{ id }] = await stored(page, board.id);
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/boards/*', async (route) => {
    await gate;
    await unavailable(route);
  });
  await page.goto(`/boards/${board.id}/cards/${id}`);
  await expect(page.getByText('Loading…')).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);

  release();
  await expect(page.getByRole('alert')).toContainText('The database is not available');
  // Not knowing is no reason to say that the card is gone.
  await expect(dialog(page)).toHaveCount(0);

  await page.unroute('**/api/boards/*');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(title(page)).toHaveValue('one');
});
