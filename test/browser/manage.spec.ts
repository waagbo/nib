import { expect, type Locator, type Page, type Request, type Route, test } from '@playwright/test';
import { card, cardsOn, drag, list, makeBoard, moveByKeyboard, newEmail, PASSWORD, signedUp, touch } from './helpers.ts';

const unavailable = (route: Route) =>
  route.fulfill({ status: 503, json: { error: 'The database is not available, try again soon' } });

const names = (page: Page) => page.getByRole('region').getByRole('heading');
const handle = (page: Page, name: string) => list(page, name).getByRole('button', { name, exact: true });

/**
 * Drags a list by its name to the place where another list is. On the phone the finger goes
 * as far as the places are apart, holding the list at an edge if that place is off the screen.
 */
async function dragList(page: Page, isMobile: boolean, name: string, over: string) {
  if (!isMobile) return drag(page, isMobile, handle(page, name), handle(page, over));
  await handle(page, name).scrollIntoViewIfNeeded();
  const lists = list(page, name).locator('..');
  const scrolled = () => lists.evaluate((element) => element.scrollLeft);
  const apart = (await list(page, over).boundingBox())!.x - (await list(page, name).boundingBox())!.x;
  const box = (await handle(page, name).boundingBox())!;
  const { width } = page.viewportSize()!;
  // Near the left of the name, so that there is room to carry it to the right.
  const from = { x: Math.max(box.x + 30, 90), y: box.y + box.height / 2 };
  const before = await scrolled();
  const goal = async () => from.x + apart - ((await scrolled()) - before);

  const finger = await touch(page);
  await finger.start(from);
  await page.waitForTimeout(400);
  let at = from;
  const first = await goal();
  if (first > width - 80 || first < 80) {
    const right = apart > 0;
    at = { x: right ? width - 60 : 60, y: from.y };
    await finger.move(from, at);
    for (let wait = 0; wait < 100 && (right ? (await goal()) > width - 80 : (await goal()) < 80); wait++) {
      await page.waitForTimeout(20);
    }
    // Back to the middle, where nothing scrolls.
    const middle = { x: width / 2, y: from.y };
    await finger.move(at, middle, 1);
    at = middle;
    await page.waitForTimeout(150);
  }
  await finger.move(at, { x: await goal(), y: from.y });
  await page.waitForTimeout(150);
  await finger.end();
}

/** Waits for the server to have saved the new place of a list. */
async function savingList(page: Page, act: () => Promise<void>) {
  const saved = page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/lists/'));
  await act();
  expect((await saved).status()).toBe(200);
}

async function open(page: Page, lists: Record<string, string[]>) {
  await signedUp(page);
  const board = await makeBoard(page, lists);
  await page.goto(`/boards/${board.id}`);
  await expect(names(page)).toHaveText(Object.keys(lists));
  return board;
}

/** Answers the question that comes before a deletion, and gives its wording. */
function answer(page: Page, yes: boolean) {
  return new Promise<string>((resolve) =>
    page.once('dialog', async (dialog) => {
      resolve(dialog.message());
      await (yes ? dialog.accept() : dialog.dismiss());
    }),
  );
}

test('the owner renames and deletes the board', async ({ page }) => {
  await open(page, { todo: ['one'] });
  await page.getByRole('button', { name: 'Rename board' }).click();
  await page.getByLabel('Name of the board').fill('Home');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home');

  let asked = answer(page, false);
  await page.getByRole('button', { name: 'Delete board' }).click();
  expect(await asked).toContain('Delete the board “Home”');
  await page.reload();
  await expect(cardsOn(page, 'todo')).toHaveText(['one']);

  asked = answer(page, true);
  await page.getByRole('button', { name: 'Delete board' }).click();
  await asked;
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a member who is not the owner is not offered to rename or delete the board', async ({ page }) => {
  await signedUp(page);
  const board = await makeBoard(page, { todo: [] });
  // Inviting is not built yet: the answer says that someone else owns the board.
  await page.route(`**/api/boards/${board.id}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ownerId: 0 } });
  });
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole('button', { name: 'Rename list' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rename board' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete board' })).toHaveCount(0);
});

test('a list is renamed and deleted', async ({ page }) => {
  await open(page, { todo: ['one', 'two'], done: [] });
  await list(page, 'todo').getByRole('button', { name: 'Rename list' }).click();
  await page.getByLabel('Name of the list').fill('Doing');
  await page.getByLabel('Name of the list').press('Enter');
  await expect(names(page)).toHaveText(['Doing', 'done']);
  await expect(list(page, 'Doing').getByRole('button', { name: 'Rename list' })).toBeFocused();
  await page.reload();
  await expect(names(page)).toHaveText(['Doing', 'done']);

  let asked = answer(page, false);
  await list(page, 'Doing').getByRole('button', { name: 'Delete list' }).click();
  expect(await asked).toBe('Delete the list “Doing” and its 2 cards? This cannot be undone.');
  await page.reload();
  await expect(cardsOn(page, 'Doing')).toHaveText(['one', 'two']);

  asked = answer(page, true);
  await list(page, 'Doing').getByRole('button', { name: 'Delete list' }).click();
  await asked;
  await expect(names(page)).toHaveText(['done']);
  await page.reload();
  await expect(names(page)).toHaveText(['done']);
});

test('leaving the name as it was, or cancelling, sends nothing', async ({ page }) => {
  await open(page, { todo: [] });
  let changes = 0;
  page.on('request', (request) => void (request.method() === 'PATCH' && changes++));
  for (const close of [
    () => page.getByRole('button', { name: 'Save' }).click(),
    () => page.getByRole('button', { name: 'Cancel' }).click(),
    () => page.getByLabel('Name of the list').press('Escape'),
  ]) {
    await page.getByRole('button', { name: 'Rename list' }).click();
    await close();
    await expect(names(page)).toHaveText(['todo']);
  }
  expect(changes).toBe(0);
});

for (const what of ['board', 'list'] as const) {
  test(`the typed name of a ${what} stays when saving fails, also over a reload`, async ({ page }) => {
    const board = await open(page, { todo: [] });
    const fail = (route: Route) => (route.request().method() === 'GET' ? route.continue() : unavailable(route));
    await page.route('**/api/**', fail);
    await page.getByRole('button', { name: `Rename ${what}` }).click();
    const field = page.getByLabel(`Name of the ${what}`);
    await field.fill('typed text');
    const reloaded = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${board.id}`));
    await page.getByRole('button', { name: 'Save' }).click();
    await reloaded;
    await expect(page.getByRole('alert')).toContainText('The database is not available');
    await expect(field).toHaveValue('typed text');

    await page.unroute('**/api/**', fail);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { name: 'typed text' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test(`a ${what} that could not be deleted stays, and it says why`, async ({ page }) => {
    await open(page, { todo: [] });
    await page.route('**/api/**', (route) =>
      route.request().method() === 'DELETE' ? unavailable(route) : route.continue(),
    );
    const asked = answer(page, true);
    await page.getByRole('button', { name: `Delete ${what}` }).click();
    await asked;
    await expect(page.getByRole('alert')).toContainText('The database is not available');
    await expect(names(page)).toHaveText(['todo']);
  });
}

test('a list is reordered by dragging its name', async ({ page, isMobile }) => {
  await open(page, { first: ['one'], second: [], third: ['three'] });

  await savingList(page, () => dragList(page, isMobile, 'first', 'second'));
  await expect(names(page)).toHaveText(['second', 'first', 'third']);
  await savingList(page, () => dragList(page, isMobile, 'first', 'second'));
  await expect(names(page)).toHaveText(['first', 'second', 'third']);
  await savingList(page, () => dragList(page, isMobile, 'first', 'third'));
  await expect(names(page)).toHaveText(['second', 'third', 'first']);

  await page.reload();
  await expect(names(page)).toHaveText(['second', 'third', 'first']);
  await expect(cardsOn(page, 'first')).toHaveText(['one']);
  await expect(cardsOn(page, 'third')).toHaveText(['three']);
});

test('a list is reordered by keyboard, past lists of other heights', async ({ page }) => {
  await open(page, { first: [], tall: ['1', '2', '3', '4', '5', '6', '7', '8'], third: [], fourth: ['x'] });
  await savingList(page, () => moveByKeyboard(page, 'first', 'ArrowRight'));
  await expect(names(page)).toHaveText(['tall', 'first', 'third', 'fourth']);
  await savingList(page, () => moveByKeyboard(page, 'first', 'ArrowRight', 'ArrowRight'));
  await expect(names(page)).toHaveText(['tall', 'third', 'fourth', 'first']);
  await savingList(page, () => moveByKeyboard(page, 'first', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'));
  await expect(names(page)).toHaveText(['first', 'tall', 'third', 'fourth']);
  await page.reload();
  await expect(names(page)).toHaveText(['first', 'tall', 'third', 'fourth']);
});

test('a swipe over the name of a list scrolls the lists and moves nothing', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'touch only');
  await open(page, { first: [], second: [], third: [] });
  let changes = 0;
  page.on('request', (request) => void (request.method() === 'PATCH' && changes++));
  const box = (await handle(page, 'first').boundingBox())!;
  const from = { x: box.x + box.width - 20, y: box.y + box.height / 2 };

  const finger = await touch(page);
  await finger.start(from);
  await finger.move(from, { x: from.x - 200, y: from.y }, 6);
  await finger.end();

  await expect.poll(async () => (await handle(page, 'first').boundingBox())!.x).toBeLessThan(box.x - 50);
  await expect(names(page)).toHaveText(['first', 'second', 'third']);
  expect(changes).toBe(0);
});

test('a failed reorder of a list reloads the board and says so', async ({ page, isMobile }) => {
  const board = await open(page, { first: [], second: [] });
  await page.route('**/api/lists/*', unavailable);
  const reloaded = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${board.id}`));
  await dragList(page, isMobile, 'first', 'second');
  await reloaded;
  await expect(page.getByRole('alert')).toContainText('The list may not have moved');
  await expect(page.getByRole('alert')).toContainText('The board was reloaded');
  await expect(names(page)).toHaveText(['first', 'second']);
});

test('a card still moves after its list has moved', async ({ page, isMobile }) => {
  await open(page, { first: [], second: ['one'] });
  await savingList(page, () => dragList(page, isMobile, 'first', 'second'));
  await expect(names(page)).toHaveText(['second', 'first']);
  const saved = page.waitForResponse((r) => r.url().endsWith('/move'));
  await drag(page, isMobile, card(page, 'one'), list(page, 'first').getByRole('heading'));
  expect((await saved).status()).toBe(200);
  await expect(cardsOn(page, 'first')).toHaveText(['one']);
});

for (const [when, act] of [
  ['the user returns to the tab', (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))],
  [
    'a card is added',
    async (page: Page) => {
      await list(page, 'todo').getByLabel('New card title').fill('late');
      await list(page, 'todo').getByRole('button', { name: 'Add card' }).click();
    },
  ],
  [
    'it is renamed',
    async (page: Page) => {
      await page.getByRole('button', { name: 'Rename board' }).click();
      await page.getByLabel('Name of the board').fill('late');
      await page.getByRole('button', { name: 'Save' }).click();
    },
  ],
] as const) {
  test(`a board deleted while open says it does not exist when ${when}`, async ({ page }) => {
    const board = await open(page, { todo: [] });
    expect((await page.request.delete(`/api/boards/${board.id}`)).status()).toBe(204);
    await act(page);
    await expect(page.getByText('This board does not exist, or you have no access to it.')).toBeVisible();
    await expect(names(page)).toHaveCount(0);
  });
}

/** Holds back the requests that `which` picks, until `release` is called. */
async function hold(page: Page, which: (request: Request) => boolean) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/**', async (route) => {
    if (which(route.request())) await gate;
    await route.continue();
  });
  return release;
}

const movesList = (request: Request) => request.method() === 'PATCH' && 'position' in request.postDataJSON();

async function renameTo(page: Page, what: 'board' | 'list', name: string, within: Page | Locator = page) {
  await within.getByRole('button', { name: `Rename ${what}` }).click();
  await page.getByLabel(`Name of the ${what}`).fill(name);
  await page.getByRole('button', { name: 'Save' }).click();
}

test('a name can be set back after a save whose answer was lost', async ({ page }) => {
  await open(page, { A: [] });
  // The server saves the name, and the browser never hears of it.
  const lose = async (route: Route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    await route.fetch();
    await route.abort();
  };
  await page.route('**/api/**', lose);
  await renameTo(page, 'list', 'B');
  await expect(page.getByRole('alert')).toHaveText('Could not reach the server');
  await expect(list(page, 'B')).toBeVisible();

  await page.unroute('**/api/**', lose);
  await page.getByLabel('Name of the list').fill('A');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(names(page)).toHaveText(['A']);
  await page.reload();
  await expect(names(page)).toHaveText(['A']);
});

test('names and titles of the full length in emoji can be typed and changed', async ({ page }) => {
  const full = '😀'.repeat(100);
  const changed = `${'😀'.repeat(99)}a`;
  await page.goto('/signup');
  await page.getByLabel('Name').fill(full);
  await page.getByLabel('Email').fill(newEmail());
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('banner')).toContainText(full);
  await page.getByLabel('New board name').fill(full);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(full);
  await page.getByLabel('New list name').fill(full);
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(names(page)).toHaveText([full]);
  await page.getByLabel('New card title').fill('😀'.repeat(200));
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(cardsOn(page, full)).toHaveText(['😀'.repeat(200)]);

  for (const what of ['board', 'list'] as const) {
    await page.getByRole('button', { name: `Rename ${what}` }).click();
    const field = page.getByLabel(`Name of the ${what}`);
    await field.press('End');
    await field.press('Backspace');
    await field.pressSequentially('a');
    await expect(field).toHaveValue(changed);
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(field).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(changed);
  await expect(names(page)).toHaveText([changed]);
});

test('a rename or deletion shows as done only once it shows, also while a move is being saved', async ({ page }) => {
  await open(page, { first: [], second: [], third: [] });
  const release = await hold(page, movesList);
  await moveByKeyboard(page, 'first', 'ArrowRight');
  await expect(names(page)).toHaveText(['second', 'first', 'third']);

  const renamed = page.waitForResponse((r) => r.request().method() === 'PATCH');
  await renameTo(page, 'list', 'renamed', list(page, 'second'));
  await renamed;
  const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE');
  const asked = answer(page, true);
  await list(page, 'third').getByRole('button', { name: 'Delete list' }).click();
  await asked;
  await deleted;
  await page.waitForTimeout(300);
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await expect(list(page, 'third').getByRole('button', { name: 'Delete list' })).toBeDisabled();

  release();
  await expect(names(page)).toHaveText(['renamed', 'first']);
  await expect(page.getByLabel('Name of the list')).toHaveCount(0);
});

test('renaming a list that was deleted elsewhere says so, with the typed name', async ({ page }) => {
  const board = await open(page, { todo: [], done: [] });
  await page.request.delete(`/api/lists/${board.lists.todo}`);
  await renameTo(page, 'list', 'typed text', list(page, 'todo'));
  await expect(names(page)).toHaveCount(1);
  await expect(page.getByRole('alert')).toHaveText(
    'The list “todo” no longer exists, so the name “typed text” was not saved.',
  );
  await expect(names(page)).toHaveText(['done']);
});

test('deleting a list that was deleted elsewhere says so', async ({ page }) => {
  const board = await open(page, { todo: [] });
  await page.request.delete(`/api/lists/${board.lists.todo}`);
  const asked = answer(page, true);
  await page.getByRole('button', { name: 'Delete list' }).click();
  await asked;
  await expect(names(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText('The list “todo” had already been deleted.');
  await expect(names(page)).toHaveCount(0);
});

test('adding a card to a list that was deleted elsewhere says so, with the typed title', async ({ page }) => {
  const board = await open(page, { todo: [] });
  await page.request.delete(`/api/lists/${board.lists.todo}`);
  await page.getByLabel('New card title').fill('typed text');
  await page.getByRole('button', { name: 'Add card' }).click();
  await expect(names(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveText(
    'The list “todo” no longer exists, so the card “typed text” was not added.',
  );
});

test('renaming a board that was deleted elsewhere says so, with the typed name', async ({ page }) => {
  const board = await open(page, { todo: [] });
  await page.request.delete(`/api/boards/${board.id}`);
  await renameTo(page, 'board', 'typed text');
  await expect(page.getByText('The name “typed text” was not saved.')).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('This board does not exist, or you have no access to it.');
});

test('moving a list on a board that was deleted elsewhere says that it does not exist', async ({ page }) => {
  const board = await open(page, { first: [], second: [] });
  await page.request.delete(`/api/boards/${board.id}`);
  await moveByKeyboard(page, 'first', 'ArrowRight');
  await expect(page.getByRole('alert')).toHaveText('This board does not exist, or you have no access to it.');
  await expect(names(page)).toHaveCount(0);
});

test('a list with no cards, or one, is asked about in those words', async ({ page }) => {
  await open(page, { empty: [], single: ['one'] });
  for (const [name, question] of [
    ['empty', 'Delete the list “empty”? This cannot be undone.'],
    ['single', 'Delete the list “single” and its card? This cannot be undone.'],
  ] as const) {
    const asked = answer(page, false);
    await list(page, name).getByRole('button', { name: 'Delete list' }).click();
    expect(await asked).toBe(question);
  }
});

test('a list drag that is cancelled, or ends where it began, sends nothing', async ({ page, isMobile }) => {
  await open(page, { first: [], second: [] });
  let changes = 0;
  page.on('request', (request) => void (request.method() !== 'GET' && changes++));
  for (const [name, ...keys] of [
    // Past either end, and up and down, lead nowhere.
    ['first', 'ArrowLeft'],
    ['second', 'ArrowRight'],
    ['first', 'ArrowUp'],
    ['first', 'ArrowDown'],
    ['first'],
  ] as const) {
    await moveByKeyboard(page, name, ...keys);
    await expect(names(page)).toHaveText(['first', 'second']);
  }
  for (const key of ['Space', 'ArrowRight', 'Escape']) {
    if (key === 'Space') await handle(page, 'first').focus();
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }
  await expect(names(page)).toHaveText(['first', 'second']);
  await dragList(page, isMobile, 'first', 'first');
  await page.waitForTimeout(300);
  await expect(names(page)).toHaveText(['first', 'second']);
  expect(changes).toBe(0);
});

test('while a name is being saved, or a list deleted, nothing else can be started', async ({ page }) => {
  await open(page, { todo: [] });
  let release = await hold(page, (request) => request.method() === 'PATCH');
  await renameTo(page, 'list', 'doing');
  await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await page.getByLabel('Name of the list').press('Escape');
  await expect(page.getByLabel('Name of the list')).toHaveValue('doing');
  release();
  await expect(names(page)).toHaveText(['doing']);

  await page.unroute('**/api/**');
  release = await hold(page, (request) => request.method() === 'DELETE');
  const asked = answer(page, true);
  await page.getByRole('button', { name: 'Delete list' }).click();
  await asked;
  await expect(page.getByRole('button', { name: 'Delete list' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Rename list' })).toBeDisabled();
  release();
  await expect(names(page)).toHaveCount(0);
});
