import type { Browser, Locator, Page, Route } from '@playwright/test';
import { createTestDatabase } from '../database.js';
import {
  addCard,
  addList,
  afterDrop,
  boardWithCards,
  card,
  createBoard,
  drag,
  expect,
  expectCards,
  list,
  moveSaved,
  runServer,
  signUp,
  test,
} from './fixtures.js';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const boardName = (page: Page) => page.getByLabel('Name of the board', { exact: true });
const listName = (page: Page) => page.getByLabel('Name of the list', { exact: true });
const inList = (page: Page, name: string, control: string) =>
  list(page, name).getByRole('button', { name: control, exact: true });
/** The names of the lists, in order. */
const headings = (page: Page) => page.locator('section.list h2');
const alerts = (page: Page) => page.getByRole('alert');

const unavailable = { status: 503, json: { error: 'The database is not available.' } };

/** Answers every dialog of the browser the same way, and collects the questions. */
function answerDialogs(page: Page, accept = true) {
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message() || dialog.type());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}

/** What the browser does before the page is left. */
const warns = (page: Page) =>
  page.evaluate(() => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });

/** Keeps the matching requests unanswered until they are released, and lists them. */
async function hold(page: Page, path: string, method: string) {
  const held: Route[] = [];
  await page.route(path, (route) => {
    if (route.request().method() !== method) return route.fallback();
    held.push(route);
  });
  return held;
}

/**
 * Drags with the mouse without waiting for either end to take the pointer, which what is inert never
 * does.
 */
async function forceDrag(page: Page, source: Locator, target: Locator) {
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 2, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await page.mouse.up();
}

/** The requests that change something, as `METHOD kind`. */
function changes(page: Page) {
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push(`${request.method()} ${new URL(request.url()).pathname.split('/')[2]}`);
  });
  return sent;
}

/** Types a new title for the card and leaves it unsaved: closed while being saved, and the save fails. */
async function leaveUnsaved(page: Page, title: string) {
  const saves = await hold(page, '**/api/cards/*', 'PATCH');
  const window = page.getByRole('dialog');
  await card(page, title).click();
  await window.getByLabel('Title', { exact: true }).fill('Unsaved');
  await window.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => saves.length).toBe(1);
  // The question about closing is answered by whoever called.
  await window.getByRole('button', { name: 'Close' }).click();
  await saves[0]!.fulfill(unavailable);
  await expect(card(page, title)).toContainText('Changes not saved');
  await page.unroute('**/api/cards/*');
}

/** Loads the board afresh without reloading the page, which would lose what is typed. */
async function leaveAndReturn(page: Page) {
  await page.getByRole('link', { name: 'My boards', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Loading…')).toHaveCount(0);
  await expect(page.locator('section.list').first()).toBeVisible();
}

/** Ada's board with the lists "To do" and "Done", and Bob's tab open on it. */
async function sharedBoard(page: Page, browser: Browser) {
  const bob = await (await browser.newContext()).newPage();
  const email = await signUp(bob, 'Bob');
  await signUp(page, 'Ada');
  await createBoard(page);
  await addList(page, 'To do');
  await addList(page, 'Done');
  await page.getByLabel('Email of a user').fill(email);
  await button(page, 'Invite').click();
  await expect(button(page, 'Remove Bob')).toBeVisible();
  await bob.reload();
  await bob.getByRole('link', { name: 'Work' }).click();
  await expect(list(bob, 'Done')).toBeVisible();
  return bob;
}

test('a member renames the board and a list, and the names are there after a reload', async ({ page, browser }) => {
  const bob = await sharedBoard(page, browser);
  await expect(button(bob, 'Delete board')).toHaveCount(0);

  await button(bob, 'Rename board').click();
  await expect(boardName(bob)).toHaveValue('Work');
  await expect(boardName(bob)).toBeFocused();
  await boardName(bob).fill('  Plans ');
  await boardName(bob).press('Enter');
  await expect(bob.getByRole('heading', { level: 1 })).toHaveText('Plans');
  await expect(boardName(bob)).toHaveCount(0);
  await expect(button(bob, 'Rename board')).toBeFocused();

  await inList(bob, 'To do', 'Rename list').click();
  await listName(bob).fill('Doing');
  await button(bob, 'Save name').click();
  await expect(headings(bob)).toHaveText(['Doing', 'Done']);

  await bob.reload();
  await expect(bob.getByRole('heading', { level: 1 })).toHaveText('Plans');
  await expect(headings(bob)).toHaveText(['Doing', 'Done']);
  await bob.getByRole('link', { name: 'My boards', exact: true }).click();
  await expect(bob.getByRole('link', { name: 'Plans' })).toBeVisible();
});

test.describe('a rename', () => {
  test('that is empty is refused and what was typed stays', async ({ page }) => {
    await boardWithCards(page);
    await button(page, 'Rename board').click();
    await boardName(page).fill('   ');
    await button(page, 'Save name').click();
    await expect(alerts(page)).toHaveText('Not saved. Enter a name for the board.');
    await expect(boardName(page)).toHaveValue('   ');
  });

  test('is given up with Cancel or Escape, after asking when something was typed', async ({ page }) => {
    await boardWithCards(page);
    const asked = answerDialogs(page, false);
    await inList(page, 'To do', 'Rename list').click();
    await button(page, 'Cancel').click();
    await expect(listName(page)).toHaveCount(0);
    expect(asked).toEqual([]);

    await inList(page, 'To do', 'Rename list').click();
    await listName(page).fill('Half');
    await listName(page).press('Escape');
    await expect(listName(page)).toHaveValue('Half');
    expect(asked).toEqual(['Discard the new name?']);
    page.removeAllListeners('dialog');
    answerDialogs(page, true);
    await button(page, 'Cancel').click();
    await expect(listName(page)).toHaveCount(0);
    await expect(headings(page)).toHaveText(['To do', 'Done']);
    expect(await warns(page)).toBe(false);
  });

  test('half typed is kept across screens, and leaving and logging out ask', async ({ page }) => {
    await boardWithCards(page);
    await inList(page, 'To do', 'Rename list').click();
    expect(await warns(page)).toBe(false);
    await listName(page).fill('Half');
    await button(page, 'Rename board').click();
    await boardName(page).fill('Also half');
    await page.getByRole('link', { name: 'My boards', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Work' })).toBeVisible();
    expect(await warns(page)).toBe(true);
    const asked = answerDialogs(page, false);
    await button(page, 'Log out').click();
    await expect.poll(() => asked).toEqual(['You have unsaved changes. Log out and lose them?']);
    await page.getByRole('link', { name: 'Work' }).click();
    await expect(listName(page)).toHaveValue('Half');
    await expect(boardName(page)).toHaveValue('Also half');
  });

  const failures = {
    'answered with an error': {
      arrange: (page: Page) => page.route('**/api/lists/*', (route) => route.fulfill(unavailable)),
      message: 'Could not confirm that this was saved. The database is not available.',
    },
    'without a connection': {
      arrange: (page: Page) => page.route('**/api/lists/*', (route) => route.abort()),
      message: 'Could not confirm that this was saved. Could not reach the server.',
    },
  };
  for (const [how, { arrange, message }] of Object.entries(failures)) {
    test(`${how} keeps the name, says so, and can be tried again`, async ({ page }) => {
      await boardWithCards(page);
      await arrange(page);
      await inList(page, 'To do', 'Rename list').click();
      await listName(page).fill('Kept');
      await button(page, 'Save name').click();
      await expect(alerts(page)).toHaveText(message);
      await expect(listName(page)).toHaveValue('Kept');
      await page.unroute('**/api/lists/*');
      await button(page, 'Save name').click();
      await expect(headings(page)).toHaveText(['Kept', 'Done']);
      await expect(alerts(page)).toHaveCount(0);
    });
  }

  test('without an answer says so after 10 seconds, and typing during a save is kept', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const held = await hold(page, '**/api/boards/*', 'PATCH');
    await button(page, 'Rename board').click();
    await boardName(page).fill('Late');
    await button(page, 'Save name').click();
    await expect.poll(() => held.length).toBe(1);
    await expect(button(page, 'Saving…')).toBeDisabled();
    expect(await warns(page)).toBe(true);
    await page.clock.fastForward(10_000);
    await expect(alerts(page)).toHaveText('Could not confirm that this was saved. The server did not answer in time.');
    await expect(boardName(page)).toHaveValue('Late');

    await button(page, 'Save name').click();
    await expect.poll(() => held.length).toBe(2);
    await boardName(page).fill('Later');
    await held[1]!.fallback();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Late');
    await expect(boardName(page)).toHaveValue('Later');
    await expect(button(page, 'Save name')).toBeEnabled();
  });

  test('refused because the session ended keeps the name for after logging in', async ({ page, context }) => {
    const email = await signUp(page);
    await createBoard(page);
    await button(page, 'Rename board').click();
    await boardName(page).fill('Kept');
    await context.clearCookies();
    await button(page, 'Save name').click();
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel(/^Password/).fill('correct horse');
    await button(page, 'Log in').click();
    await expect(boardName(page)).toHaveValue('Kept');
    await expect(alerts(page)).toHaveText('Not saved, because you were not logged in. Try again.');
  });
});

test.describe('saving a name that is unchanged', () => {
  test('sends nothing', async ({ page }) => {
    await boardWithCards(page);
    const sent = changes(page);
    await button(page, 'Rename board').click();
    await button(page, 'Save name').click();
    await inList(page, 'To do', 'Rename list').click();
    await button(page, 'Save name').click();
    await expect(button(page, 'Save name')).toHaveCount(0);
    expect(sent).toEqual([]);
  });

  test('sends it again after a failure', async ({ page }) => {
    await boardWithCards(page);
    // The server saves it, and the page is told it failed.
    await page.route('**/api/lists/*', async (route) => {
      await route.fetch();
      await route.fulfill(unavailable);
    });
    await inList(page, 'To do', 'Rename list').click();
    await listName(page).fill('Doing');
    await button(page, 'Save name').click();
    await expect(headings(page)).toHaveText(['Doing', 'Done']);
    await expect(listName(page)).toHaveValue('Doing');
    await page.unroute('**/api/lists/*');
    const sent = changes(page);
    await button(page, 'Save name').click();
    await expect(listName(page)).toHaveCount(0);
    expect(sent).toEqual(['PATCH lists']);
  });

  test('that another member has changed meanwhile shows theirs, warns of nothing and sends nothing', async ({
    page,
    browser,
  }) => {
    const bob = await sharedBoard(page, browser);
    await button(bob, 'Rename board').click();
    await button(page, 'Rename board').click();
    await boardName(page).fill('Plans');
    await button(page, 'Save name').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Plans');

    await leaveAndReturn(bob);
    await expect(boardName(bob)).toHaveValue('Plans');
    expect(await warns(bob)).toBe(false);
    const sent = changes(bob);
    await button(bob, 'Save name').click();
    await expect(boardName(bob)).toHaveCount(0);
    await expect(bob.getByRole('heading', { level: 1 })).toHaveText('Plans');
    expect(sent).toEqual([]);
  });
});

test.describe('a change refused because the session ended says so after logging in again', () => {
  const cases = {
    'a reorder': {
      act: (page: Page) => inList(page, 'Done', 'Move list left').click(),
      message: 'The list “Done” was not moved, because you were not logged in. Try again.',
    },
    'a list deletion': {
      act: (page: Page) => inList(page, 'To do', 'Delete list').click(),
      message: '“To do” was not deleted, because you were not logged in. Try again.',
    },
    'a board deletion': {
      act: (page: Page) => button(page, 'Delete board').click(),
      message: '“Work” was not deleted, because you were not logged in. Try again.',
    },
  };
  for (const [what, { act, message }] of Object.entries(cases)) {
    test(what, async ({ page, context }) => {
      const email = await signUp(page);
      await createBoard(page);
      await addList(page, 'To do');
      await addList(page, 'Done');
      await context.clearCookies();
      answerDialogs(page);
      await act(page);
      await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
      await page.getByLabel('Email').fill(email);
      await page.getByLabel(/^Password/).fill('correct horse');
      await button(page, 'Log in').click();
      await expect(alerts(page)).toHaveText(message);
      await expect(headings(page)).toHaveText(['To do', 'Done']);
    });
  }
});

test.describe('reordering lists', () => {
  async function threeLists(page: Page) {
    await boardWithCards(page);
    await addList(page, 'Later');
    await expect(headings(page)).toHaveText(['To do', 'Done', 'Later']);
  }

  test('with the mouse and the keyboard, kept after a reload', async ({ page }) => {
    await threeLists(page);
    await expect(inList(page, 'To do', 'Move list left')).toBeDisabled();
    await expect(inList(page, 'Later', 'Move list right')).toBeDisabled();
    await inList(page, 'Later', 'Move list left').click();
    await expect(headings(page)).toHaveText(['To do', 'Later', 'Done']);
    await expect(inList(page, 'To do', 'Move list right')).toBeEnabled();

    // The focus follows the list, so the same key moves it on.
    await inList(page, 'To do', 'Move list right').focus();
    await page.keyboard.press('Enter');
    await expect(headings(page)).toHaveText(['Later', 'To do', 'Done']);
    await expect(inList(page, 'To do', 'Move list right')).toBeFocused();
    await expect(inList(page, 'To do', 'Move list right')).toBeEnabled();
    await page.keyboard.press('Space');
    await expect(headings(page)).toHaveText(['Later', 'Done', 'To do']);
    await expect(inList(page, 'To do', 'Move list right')).toBeFocused();

    await page.reload();
    await expect(headings(page)).toHaveText(['Later', 'Done', 'To do']);
    await expectCards(page, 'To do', ['A', 'B', 'C']);
  });

  test('shows at once, and one that fails puts the list back and says so', async ({ page }) => {
    await threeLists(page);
    const held = await hold(page, '**/api/lists/*', 'PATCH');
    await inList(page, 'Done', 'Move list left').click();
    await expect(headings(page)).toHaveText(['Done', 'To do', 'Later']);
    await expect(inList(page, 'Later', 'Move list left')).toBeDisabled();
    expect(await warns(page)).toBe(true);
    await expect.poll(() => held.length).toBe(1);
    await held[0]!.fulfill(unavailable);
    await expect(headings(page)).toHaveText(['To do', 'Done', 'Later']);
    await expect(alerts(page)).toHaveText('The list “Done” could not be moved. The database is not available.');
    expect(await warns(page)).toBe(false);
  });

  test('without an answer says so after 10 seconds, and then shows what the server did', async ({ page }) => {
    await page.clock.install();
    await threeLists(page);
    await page.route('**/api/lists/*', async (route) => {
      await route.fetch();
    });
    await inList(page, 'Done', 'Move list left').click();
    await expect(headings(page)).toHaveText(['Done', 'To do', 'Later']);
    const answered = page.waitForResponse((res) => res.request().method() === 'GET');
    await page.clock.fastForward(10_000);
    await expect(alerts(page)).toHaveText('The list “Done” could not be moved. The server did not answer in time.');
    await answered;
    await expect(headings(page)).toHaveText(['Done', 'To do', 'Later']);
  });
});

test.describe('deleting a list', () => {
  test('asks first, and takes its cards with it', async ({ page }) => {
    await boardWithCards(page);
    const sent = changes(page);
    const asked = answerDialogs(page, false);
    await inList(page, 'To do', 'Delete list').click();
    expect(asked).toEqual(['Delete the list “To do” and its 3 cards? This cannot be undone.']);
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    expect(sent).toEqual([]);

    page.removeAllListeners('dialog');
    answerDialogs(page, true);
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);
    await page.reload();
    await expect(headings(page)).toHaveText(['Done']);
  });

  test('waits for a card move out of it, and that card stays', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const moves = await hold(page, '**/api/cards/*/move', 'POST');
    const sent = changes(page);
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect.poll(() => moves.length).toBe(1);
    await afterDrop(page);
    const asked = answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    // The card that the screen shows elsewhere is not counted.
    expect(asked).toEqual(['Delete the list “To do” and its 2 cards? This cannot be undone.']);
    await expect(inList(page, 'To do', 'Deleting…')).toBeDisabled();
    // Gives a deletion that does not wait the time to be sent.
    await page.waitForTimeout(500);
    expect(sent).toEqual(['POST cards']);
    await moves[0]!.fallback();
    await expect(headings(page)).toHaveText(['Done']);
    await expectCards(page, 'Done', ['A']);
    expect(sent).toEqual(['POST cards', 'DELETE lists']);
    await page.reload();
    await expectCards(page, 'Done', ['A']);
  });

  test('is not sent when a card move out of it fails', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const moves = await hold(page, '**/api/cards/*/move', 'POST');
    const sent = changes(page);
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect.poll(() => moves.length).toBe(1);
    await afterDrop(page);
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await expect(inList(page, 'To do', 'Deleting…')).toBeDisabled();
    await moves[0]!.fulfill(unavailable);
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(
      '“To do” was not deleted, because a card could not be moved first. Check the cards and try again.',
    );
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    expect(sent).toEqual(['POST cards']);
  });

  test('under way takes no card, keeps its own, and leaves later changes elsewhere alone', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    await addCard(page, 'Done', 'D');
    const deletions = await hold(page, '**/api/lists/*', 'DELETE');
    const sent = changes(page);
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await expect.poll(() => deletions.length).toBe(1);
    expect(await warns(page)).toBe(true);
    // Its cards cannot be opened or dragged away, and none can be dragged onto it.
    await card(page, 'A').click({ force: true });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await forceDrag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await afterDrop(page);
    await forceDrag(page, card(page, 'D'), card(page, 'B'));
    await afterDrop(page);
    // Still under way, or the above would show nothing.
    await expect(inList(page, 'To do', 'Deleting…')).toBeDisabled();
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    await expectCards(page, 'Done', ['D']);
    await expect(inList(page, 'Done', 'Move list left')).toBeDisabled();
    expect(sent).toEqual(['DELETE lists']);
    await deletions[0]!.fallback();
    await expect(headings(page)).toHaveText(['Done']);
    await expectCards(page, 'Done', ['D']);
  });

  test('waits for a card being added at the click, but not for one added later', async ({ page }) => {
    await boardWithCards(page);
    const adds = await hold(page, '**/api/lists/*/cards', 'POST');
    const sent = changes(page);
    const add = async (name: string) => {
      await list(page, name).getByLabel('Card title').fill('Slow');
      await list(page, name).getByRole('button', { name: 'Add card' }).click();
    };
    await add('To do');
    await expect.poll(() => adds.length).toBe(1);
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await add('Done');
    await expect.poll(() => adds.length).toBe(2);
    expect(sent).toEqual(['POST lists', 'POST lists']);
    await adds[0]!.fallback();
    await expect(headings(page)).toHaveText(['Done']);
    expect(sent).toEqual(['POST lists', 'POST lists', 'DELETE lists']);
  });

  test('with an unsaved card on it says so, and then no longer warns about it', async ({ page }) => {
    await boardWithCards(page);
    const asked = answerDialogs(page);
    await leaveUnsaved(page, 'A');
    expect(await warns(page)).toBe(true);

    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);
    expect(asked.at(-1)).toBe(
      'Delete the list “To do” and its 3 cards? This cannot be undone. Your unsaved changes on this list will be lost.',
    );
    await expect(alerts(page)).toHaveCount(0);
    expect(await warns(page)).toBe(false);
  });

  test('with an unsaved card title and a new name says so, and then no longer warns', async ({ page }) => {
    await boardWithCards(page);
    await list(page, 'To do').getByLabel('Card title').fill('Typed');
    await inList(page, 'To do', 'Rename list').click();
    await listName(page).fill('Half');
    expect(await warns(page)).toBe(true);
    const asked = answerDialogs(page);
    await list(page, 'To do').getByRole('button', { name: 'Delete list' }).click();
    await expect(headings(page)).toHaveText(['Done']);
    expect(asked).toEqual([
      'Delete the list “To do” and its 3 cards? This cannot be undone. Your unsaved changes on this list will be lost.',
    ]);
    await expect(alerts(page)).toHaveCount(0);
    expect(await warns(page)).toBe(false);
  });

  test('elsewhere shows what was typed for it, until that is discarded', async ({ page, browser }) => {
    const bob = await sharedBoard(page, browser);
    await list(bob, 'To do').getByLabel('Card title').fill('My card');
    await inList(bob, 'To do', 'Rename list').click();
    await listName(bob).fill('My name');
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);

    await button(bob, 'Save name').click();
    await expect(headings(bob)).toHaveText(['Done']);
    await expect(alerts(bob)).toContainText('The list “To do” has been deleted, so what you typed for it was not saved.');
    await expect(alerts(bob)).toContainText('New card: My card');
    await expect(alerts(bob)).toContainText('New name: My name');
    expect(await warns(bob)).toBe(true);
    await button(bob, 'Discard this text').click();
    await expect(alerts(bob)).toHaveCount(0);
    expect(await warns(bob)).toBe(false);
  });

  test('waits for a card deletion that is itself still waiting', async ({ page }) => {
    await boardWithCards(page);
    const saves = await hold(page, '**/api/cards/*', 'PATCH');
    const deletions = await hold(page, '**/api/cards/*', 'DELETE');
    const sent = changes(page);
    answerDialogs(page);
    const window = page.getByRole('dialog');
    await card(page, 'A').click();
    await window.getByLabel('Title', { exact: true }).fill('Apple');
    await window.getByRole('button', { name: 'Save' }).click();
    await window.getByRole('button', { name: 'Delete card' }).click();
    await window.getByRole('button', { name: 'Close' }).click();
    await inList(page, 'To do', 'Delete list').click();
    await expect.poll(() => saves.length).toBe(1);
    await saves[0]!.fallback();
    await expect.poll(() => deletions.length).toBe(1);
    // Gives a deletion that does not wait the time to be sent.
    await page.waitForTimeout(500);
    expect(sent).toEqual(['PATCH cards', 'DELETE cards']);
    await deletions[0]!.fallback();
    await expect(headings(page)).toHaveText(['Done']);
    expect(sent).toEqual(['PATCH cards', 'DELETE cards', 'DELETE lists']);
  });

  test('elsewhere tells whoever has a card of it open', async ({ page, browser }) => {
    const bob = await sharedBoard(page, browser);
    await addCard(bob, 'To do', 'Open');
    await card(bob, 'Open').click();
    const window = bob.getByRole('dialog');
    await window.getByLabel('Title', { exact: true }).fill('Half typed');
    answerDialogs(page);
    await page.reload();
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);

    await window.getByRole('button', { name: 'Save' }).click();
    await expect(window.getByText('This card has been deleted.')).toBeVisible();
    await expect(window.getByLabel('Your unsaved title')).toHaveValue('Half typed');
  });

  test('with one card says so', async ({ page }) => {
    await boardWithCards(page);
    await addCard(page, 'Done', 'D');
    const asked = answerDialogs(page, false);
    await inList(page, 'Done', 'Delete list').click();
    expect(asked).toEqual(['Delete the list “Done” and its card? This cannot be undone.']);
  });

  test('keeps the unsaved text of a card that another member has moved off it', async ({ page, browser }) => {
    const bob = await sharedBoard(page, browser);
    await addCard(page, 'To do', 'A');
    answerDialogs(page);
    await leaveUnsaved(page, 'A');
    await bob.reload();
    await moveSaved(bob, () => drag(bob, card(bob, 'A'), list(bob, 'Done').locator('ul')));

    // This tab still shows the card on the list.
    await expectCards(page, 'To do', ['AChanges not saved']);
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);
    await expect(card(page, 'A')).toContainText('Changes not saved');
    await expect(alerts(page)).toHaveCount(0);
    expect(await warns(page)).toBe(true);
    await card(page, 'A').click();
    await expect(page.getByRole('dialog').getByLabel('Title', { exact: true })).toHaveValue('Unsaved');
  });

  test('whose answer is lost says it could not be confirmed, although the list is gone', async ({ page }) => {
    await boardWithCards(page);
    await page.route('**/api/lists/*', async (route) => {
      await route.fetch();
      await route.abort();
    });
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);
    await expect(alerts(page)).toContainText('Could not confirm that “To do” was deleted. Could not reach the server.');
    await button(page, 'Dismiss').click();
    await expect(alerts(page)).toHaveCount(0);
  });

  for (const [how, typed] of [['emptied', ''], ['of spaces only', '   ']] as const) {
    test(`elsewhere leaves nothing to warn about for a new name ${how}`, async ({ page, browser }) => {
      const bob = await sharedBoard(page, browser);
      await inList(bob, 'To do', 'Rename list').click();
      await listName(bob).fill(typed);
      answerDialogs(page);
      await inList(page, 'To do', 'Delete list').click();
      await expect(headings(page)).toHaveText(['Done']);

      await leaveAndReturn(bob);
      await expect(headings(bob)).toHaveText(['Done']);
      await expect(alerts(bob)).toHaveCount(0);
      expect(await warns(bob)).toBe(false);
    });
  }

  /** "To do" (A, B, C), "Done" (D) and an empty "Later", with card moves held back. */
  async function movesHeld(page: Page) {
    await page.clock.install();
    await boardWithCards(page);
    await addList(page, 'Later');
    await addCard(page, 'Done', 'D');
    const moves = await hold(page, '**/api/cards/*/move', 'POST');
    const move = async (title: string, to: string) => {
      await drag(page, card(page, title), list(page, to).locator('ul'));
      await afterDrop(page);
    };
    answerDialogs(page);
    return { moves, move };
  }
  const refused = '“To do” was not deleted, because a card could not be moved first. Check the cards and try again.';

  test('goes on when a move that does not involve it fails', async ({ page }) => {
    const { moves, move } = await movesHeld(page);
    await move('D', 'Later');
    await expect.poll(() => moves.length).toBe(1);
    await inList(page, 'To do', 'Delete list').click();
    await moves[0]!.fulfill(unavailable);
    await expect(headings(page)).toHaveText(['Done', 'Later']);
  });

  test('is not sent when a move onto it fails', async ({ page }) => {
    const { moves, move } = await movesHeld(page);
    await move('D', 'To do');
    await expect.poll(() => moves.length).toBe(1);
    await inList(page, 'To do', 'Delete list').click();
    await moves[0]!.fulfill(unavailable);
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(refused);
    await expectCards(page, 'Done', ['D']);
  });

  test('is not sent when another failed move undoes a later move off it', async ({ page }) => {
    const { moves, move } = await movesHeld(page);
    await move('D', 'Later');
    await expect.poll(() => moves.length).toBe(1);
    await move('A', 'Done');
    await expectCards(page, 'Done', ['A']);
    await inList(page, 'To do', 'Delete list').click();
    await moves[0]!.fulfill(unavailable);
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(refused);
    await expectCards(page, 'To do', ['A', 'B', 'C']);
  });

  test('already deleted elsewhere does no harm', async ({ page, browser }) => {
    const bob = await sharedBoard(page, browser);
    answerDialogs(page);
    answerDialogs(bob);
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);
    await inList(bob, 'To do', 'Delete list').click();
    await expect(headings(bob)).toHaveText(['Done']);
    await expect(alerts(bob)).toHaveCount(0);
  });

  test('answered with an error keeps the list and says it was not confirmed', async ({ page }) => {
    await boardWithCards(page);
    await page.route('**/api/lists/*', (route) => route.fulfill(unavailable));
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(
      'Could not confirm that “To do” was deleted. The database is not available.',
    );
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    await page.unroute('**/api/lists/*');
    await inList(page, 'To do', 'Delete list').click();
    await expect(headings(page)).toHaveText(['Done']);
    await expect(alerts(page)).toHaveCount(0);
  });

  test('without an answer says after 10 seconds that it could not be confirmed', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const deletions = await hold(page, '**/api/lists/*', 'DELETE');
    answerDialogs(page);
    await inList(page, 'To do', 'Delete list').click();
    await expect.poll(() => deletions.length).toBe(1);
    await page.clock.fastForward(10_000);
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(
      'Could not confirm that “To do” was deleted. The server did not answer in time.',
    );
    await expect(inList(page, 'To do', 'Delete list')).toBeEnabled();
  });
});

test.describe('deleting a board', () => {
  test('asks first, lands the owner on My boards without it, and tells another member’s tab', async ({
    page,
    browser,
  }) => {
    const bob = await sharedBoard(page, browser);
    const sent = changes(page);
    const asked = answerDialogs(page, false);
    await button(page, 'Delete board').click();
    expect(asked).toEqual(['Delete the board “Work” with all its lists and cards? This cannot be undone.']);
    expect(sent).toEqual([]);

    page.removeAllListeners('dialog');
    answerDialogs(page);
    await list(page, 'To do').getByLabel('Card title').fill('Typed');
    const again = page.waitForEvent('dialog');
    await button(page, 'Delete board').click();
    expect((await again).message()).toMatch(/cannot be undone\. Your unsaved changes on it will be lost\.$/);
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    await expect(page.getByText('You have no boards yet.')).toBeVisible();
    expect(await warns(page)).toBe(false);

    await list(bob, 'To do').getByLabel('Card title').fill('Late');
    await list(bob, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect(alerts(bob)).toHaveText('Board not found.');
    expect(await warns(bob)).toBe(false);
  });

  test('waits for changes pending at the click, and shows that it is under way', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const moves = await hold(page, '**/api/cards/*/move', 'POST');
    const sent = changes(page);
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect.poll(() => moves.length).toBe(1);
    await afterDrop(page);
    const asked = answerDialogs(page);
    await button(page, 'Delete board').click();
    await expect(button(page, 'Deleting…')).toBeDisabled();
    await expect(button(page, 'Rename board')).toBeDisabled();
    expect(await warns(page)).toBe(true);
    // Gives a deletion that does not wait the time to be sent.
    await page.waitForTimeout(500);
    expect(sent).toEqual(['POST cards']);
    await moves[0]!.fallback();
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    expect(sent).toEqual(['POST cards', 'DELETE boards']);
    expect(asked).toHaveLength(1);
  });

  test('answered with an error keeps the board and says it was not confirmed', async ({ page }) => {
    await boardWithCards(page);
    await page.route('**/api/boards/*', (route) =>
      route.request().method() === 'DELETE' ? route.fulfill(unavailable) : route.fallback(),
    );
    answerDialogs(page);
    await button(page, 'Delete board').click();
    await expect(alerts(page)).toHaveText('Could not confirm that “Work” was deleted. The database is not available.');
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    await page.unroute('**/api/boards/*');
    await button(page, 'Delete board').click();
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  });

  test('whose answer is lost says so, and that the board is gone', async ({ page }) => {
    await boardWithCards(page);
    await page.route('**/api/boards/*', async (route) => {
      if (route.request().method() !== 'DELETE') return route.fallback();
      await route.fetch();
      await route.abort();
    });
    answerDialogs(page);
    await button(page, 'Delete board').click();
    await expect(alerts(page)).toHaveText([
      'Could not confirm that “Work” was deleted. Could not reach the server.',
      'Board not found.',
    ]);
  });

  const unsavedOnly = {
    'a new name of a list': async (page: Page) => {
      await inList(page, 'Done', 'Rename list').click();
      await listName(page).fill('Half');
    },
    'the text of a card': async (page: Page) => {
      page.once('dialog', (dialog) => void dialog.accept());
      await leaveUnsaved(page, 'A');
    },
  };
  for (const [what, type] of Object.entries(unsavedOnly)) {
    test(`says that unsaved text goes with it, when that is only ${what}`, async ({ page }) => {
      await boardWithCards(page);
      await type(page);
      const asked = answerDialogs(page, false);
      await button(page, 'Delete board').click();
      expect(asked).toEqual([
        'Delete the board “Work” with all its lists and cards? This cannot be undone. Your unsaved changes on it will be lost.',
      ]);
    });
  }

  test('that another tab has deleted already does no harm', async ({ page }) => {
    await boardWithCards(page);
    const second = await page.context().newPage();
    await second.goto(page.url());
    for (const tab of [second, page]) {
      answerDialogs(tab);
      await button(tab, 'Delete board').click();
      await expect(tab.getByRole('heading', { name: 'My boards' })).toBeVisible();
      await expect(tab.getByRole('alert')).toHaveCount(0);
    }
  });
});

test('a server that is gone is said for every change, and typed names stay', async ({ page }) => {
  const db = await createTestDatabase();
  const server = await runServer(db.url);
  try {
    await signUp(page, 'Ada', server.url);
    await createBoard(page);
    await addList(page, 'To do');
    await addList(page, 'Done');
    await server.stop();
    answerDialogs(page);

    await inList(page, 'Done', 'Move list left').click();
    await expect(alerts(page)).toContainText(['The list “Done” could not be moved. Could not reach the server.']);
    await expect(headings(page)).toHaveText(['To do', 'Done']);
    await inList(page, 'To do', 'Delete list').click();
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(
      'Could not confirm that “To do” was deleted. Could not reach the server.',
    );
    await button(page, 'Rename board').click();
    await boardName(page).fill('Kept');
    await button(page, 'Save name').click();
    await expect(boardName(page)).toHaveValue('Kept');
    await expect(page.getByText('Could not confirm that this was saved. Could not reach the server.')).toBeVisible();
    await button(page, 'Delete board').click();
    await expect(page.getByText('Could not confirm that “Work” was deleted. Could not reach the server.')).toBeVisible();
    await expect(headings(page)).toHaveText(['To do', 'Done']);
  } finally {
    await server.stop();
    await db.drop();
  }
});

for (const width of [375, 1280]) {
  test(`long names do not widen the page at ${width} px, also while renaming`, async ({ page }) => {
    const long = 'x'.repeat(100);
    await page.setViewportSize({ width, height: 800 });
    await signUp(page);
    await createBoard(page, long);
    await addList(page, long);
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    expect(await fits()).toBe(true);
    await button(page, 'Rename board').click();
    await inList(page, long, 'Rename list').click();
    expect(await fits()).toBe(true);
    // The controls of a list stay within it.
    expect(
      await page.locator('section.list').evaluate((element) => element.scrollWidth <= element.clientWidth),
    ).toBe(true);
  });
}
