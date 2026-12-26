import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import {
  answerNextQuestion,
  card,
  cardsIn,
  down,
  drag,
  holdBack,
  list,
  loseAnswer,
  member,
  moveByDrag,
  openBoard,
  otherUser,
  post,
} from './helpers.js';

const BOARD = /\/api\/boards\/\d+$/;
const LIST = '**/api/lists/*';

const dialog = (page: Page) => page.getByRole('dialog');
const name = (page: Page) => dialog(page).getByLabel('Name', { exact: true });
const button = (page: Page, label: string) => page.getByRole('button', { name: label, exact: true });
const save = (page: Page) => dialog(page).getByRole('button', { name: 'Save' });
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const listNames = (page: Page) => page.locator('section.list > h2');

/** Ada's board, with Grace as a member who has it open too. */
async function sharedBoard(page: Page, browser: Browser, lists: Record<string, string[]> = {}) {
  const board = await openBoard(page, lists);
  const grace = await otherUser(browser);
  await post(page, `/api/boards/${board.id}/members`, { email: grace.email });
  await page.reload();
  await grace.page.goto(`/boards/${board.id}`);
  await expect(member(grace.page, 'Grace')).toBeVisible();
  return { ...board, grace };
}

async function rename(page: Page, opener: string, to: string) {
  await button(page, opener).click();
  await name(page).fill(to);
  await save(page).click();
}

/** Clicks a button that asks first, and says yes. */
async function confirmed(page: Page, label: string) {
  const question = answerNextQuestion(page, 'yes');
  await button(page, label).click();
  return question;
}

const serverRenames = async (page: Page, path: string, to: string) =>
  expect((await page.request.patch(path, { data: { name: to } })).status()).toBe(200);
const serverDeletes = async (page: Page, path: string) => expect((await page.request.delete(path)).status()).toBe(204);

const listNotFound = (list: string) =>
  `The list “${list}” was not found. It may have been deleted, or you may no longer have access to the board.`;

/** Loads of the board fail from now on; changes still reach the server. */
const failLoads = (page: Page) =>
  page.route(BOARD, (route) => (route.request().method() === 'GET' ? down(route) : route.fallback()));

const gone = 'The board “Work” has been deleted, or you no longer have access to it.';

test('the owner renames the board', async ({ page }) => {
  await openBoard(page, {});
  await button(page, 'Rename board').click();
  await expect(name(page)).toHaveValue('Work');
  await expect(save(page)).toBeDisabled();
  await name(page).fill(' Release ');
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(title(page)).toHaveText('Release');
  await page.reload();
  await expect(title(page)).toHaveText('Release');
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Release' })).toBeVisible();
});

test('a member can change lists, but not rename or delete the board', async ({ page, browser }) => {
  const { grace } = await sharedBoard(page, browser, { 'To do': ['alpha'] });
  await expect(button(page, 'Rename board')).toBeVisible();
  await expect(button(page, 'Delete board')).toBeVisible();
  await expect(button(grace.page, 'Rename board')).toHaveCount(0);
  await expect(button(grace.page, 'Delete board')).toHaveCount(0);
  await rename(grace.page, 'Rename list To do', 'Doing');
  await expect(list(grace.page, 'Doing')).toBeVisible();
  await page.reload();
  await expect(cardsIn(page, 'Doing')).toHaveText(['alpha']);
  await grace.close();
});

test('lists are renamed and reordered, and stay so after a reload', async ({ page }) => {
  const { id } = await openBoard(page, { 'To do': ['alpha'], Doing: [], Done: ['bravo'] });
  await expect(button(page, 'Move list To do left')).toBeDisabled();
  await expect(button(page, 'Move list Done right')).toBeDisabled();

  await button(page, 'Move list To do right').click();
  await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);
  await expect(button(page, 'Move list Done left')).toBeEnabled();
  await button(page, 'Move list Done left').click();
  await expect(listNames(page)).toHaveText(['Doing', 'Done', 'To do']);
  await rename(page, 'Rename list Doing', 'Next');
  await expect(listNames(page)).toHaveText(['Next', 'Done', 'To do']);

  await page.reload();
  await expect(listNames(page)).toHaveText(['Next', 'Done', 'To do']);
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
  const board = await (await page.request.get(`/api/boards/${id}`)).json();
  expect(board.lists.map((each: { position: number }) => each.position)).toEqual([0, 1, 2]);
  // Cards can still be dragged between lists that have changed places.
  await moveByDrag(page, card(page, 'alpha'), list(page, 'Next'));
  await expect(cardsIn(page, 'Next')).toHaveText(['alpha']);
});

test('a list and its cards are deleted after a confirmation', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'], Done: ['bravo'] });
  const question = answerNextQuestion(page, 'no');
  await button(page, 'Delete list To do').click();
  expect(await question).toBe('Delete the list “To do” and every card on it? This cannot be undone.');
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);

  await confirmed(page, 'Delete list To do');
  await expect(listNames(page)).toHaveText(['Done']);
  await expect(card(page, 'alpha')).toHaveCount(0);
  await page.reload();
  await expect(listNames(page)).toHaveText(['Done']);
  await confirmed(page, 'Delete list Done');
  await expect(page.getByText('No lists yet')).toBeVisible();
});

test('the owner deletes the board after a confirmation', async ({ page, browser }) => {
  const { id, grace } = await sharedBoard(page, browser, { 'To do': ['alpha'] });
  const question = answerNextQuestion(page, 'no');
  await button(page, 'Delete board').click();
  expect(await question).toContain('Delete the board “Work” with all its lists and cards');
  await page.reload();
  await expect(title(page)).toHaveText('Work');

  await confirmed(page, 'Delete board');
  await expect(page).toHaveURL('/');
  await expect(page.getByText('No boards yet')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect((await page.request.get(`/api/boards/${id}`)).status()).toBe(404);
  await grace.close();
});

test.describe('a rename that fails keeps the typed name', () => {
  for (const [thing, opener, url] of [
    ['board', 'Rename board', BOARD],
    ['list', 'Rename list To do', LIST],
  ] as const) {
    test(`of a ${thing}, and says why`, async ({ page }) => {
      await openBoard(page, { 'To do': [] });
      const error = dialog(page).getByRole('alert');
      await rename(page, opener, ' ');
      await expect(error).toHaveText(`The ${thing} was not renamed. Name is empty`);
      await name(page).fill('n'.repeat(101));
      await save(page).click();
      await expect(error).toHaveText(`The ${thing} was not renamed. Name has more than 100 characters`);
      await expect(name(page)).toHaveValue('n'.repeat(101));

      await page.route(url, (route) => (route.request().method() === 'PATCH' ? down(route) : route.fallback()));
      await name(page).fill('mine');
      await save(page).click();
      await expect(error).toHaveText(`It is not known whether the ${thing} was renamed. The database cannot be reached.`);
      await expect(name(page)).toHaveValue('mine');
      await expect(save(page)).toBeEnabled();
    });

    test(`of a ${thing} whose answer is lost, and shows what the server has`, async ({ page }) => {
      await openBoard(page, { 'To do': [] });
      await page.route(url, (route) => (route.request().method() === 'PATCH' ? loseAnswer(route) : route.fallback()));
      await rename(page, opener, 'mine');
      await expect(dialog(page).getByRole('alert')).toHaveText(
        `It is not known whether the ${thing} was renamed. The server cannot be reached.`,
      );
      await expect(name(page)).toHaveValue('mine');
      await expect(thing === 'board' ? title(page) : listNames(page)).toHaveText('mine');
    });
  }

  test('also when it brings what others changed', async ({ page }) => {
    const { listIds } = await openBoard(page, { 'To do': [] });
    await button(page, 'Rename list To do').click();
    await name(page).fill('mine');
    await serverRenames(page, `/api/lists/${listIds[0]}`, 'theirs');
    await page.route(LIST, down);
    await save(page).click();
    await expect(listNames(page)).toHaveText('theirs');
    await expect(name(page)).toHaveValue('mine');
  });

  test('and a name that was typed and taken back is not saved over what others changed', async ({ page }) => {
    const { listIds } = await openBoard(page, { 'To do': [] });
    await button(page, 'Rename list To do').click();
    await name(page).fill('mine');
    await page.route('**/api/**', down);
    await save(page).click();
    await expect(dialog(page).getByRole('button', { name: 'Try again' })).toBeVisible();
    await name(page).fill('To do');
    await expect(save(page)).toBeDisabled();
    await page.unroute('**/api/**');
    await serverRenames(page, `/api/lists/${listIds[0]}`, 'theirs');
    await dialog(page).getByRole('button', { name: 'Try again' }).click();
    await expect(name(page)).toHaveValue('theirs');
    await expect(save(page)).toBeDisabled();
  });

  test('and an open field follows the board once it matches it', async ({ page }) => {
    const { id } = await openBoard(page, {});
    await button(page, 'Rename board').click();
    await name(page).fill('same');
    await serverRenames(page, `/api/boards/${id}`, 'same');
    await page.route(BOARD, (route) => (route.request().method() === 'PATCH' ? down(route) : route.fallback()));
    await save(page).click();
    await expect(title(page)).toHaveText('same');
    await expect(save(page)).toBeDisabled();
    // With nothing of their own left in it, the field takes what others change next.
    await serverRenames(page, `/api/boards/${id}`, 'later');
    await page.route('**/api/boards/*/lists', down);
    await button(page, 'Close').click();
    await page.getByLabel('New list').fill('x');
    await button(page, 'Add list').click();
    await expect(title(page)).toHaveText('later');
  });

  test('after 10 seconds without an answer, without claiming a failure', async ({ page }) => {
    await openBoard(page, { 'To do': [] });
    await page.route(LIST, () => new Promise<void>(() => {}));
    await rename(page, 'Rename list To do', 'mine');
    await expect(button(page, 'Saving…')).toBeDisabled();
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'It is not known whether the list was renamed. The server did not answer in time.',
      { timeout: 15_000 },
    );
    await expect(name(page)).toHaveValue('mine');
  });
});

test.describe('an unsaved name is not lost by accident', () => {
  test('closing asks first', async ({ page }) => {
    await openBoard(page, { 'To do': [] });
    for (const close of [() => button(page, 'Close').click(), () => page.keyboard.press('Escape')]) {
      await button(page, 'Rename list To do').click();
      await name(page).fill('mine');
      let question = answerNextQuestion(page, 'no');
      await close();
      expect(await question).toBe('Close the list and discard your unsaved changes?');
      await expect(name(page)).toHaveValue('mine');
      question = answerNextQuestion(page, 'yes');
      await close();
      await question;
      await expect(dialog(page)).toHaveCount(0);
      await expect(listNames(page)).toHaveText('To do');
    }
  });

  test('the back button asks first, and so does leaving the page', async ({ page }) => {
    const { id } = await openBoard(page, {});
    await page.getByRole('link', { name: 'My boards' }).click();
    await page.getByRole('link', { name: 'Work' }).click();
    await button(page, 'Rename board').click();
    await name(page).fill('mine');
    const prevented = () => page.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true })));
    expect(await prevented()).toBe(true);

    let question = answerNextQuestion(page, 'no');
    await page.evaluate(() => history.back());
    expect(await question).toContain('discard your unsaved changes');
    await expect(name(page)).toHaveValue('mine');
    await expect(page).toHaveURL(`/boards/${id}`);

    question = answerNextQuestion(page, 'yes');
    await page.evaluate(() => history.back());
    await question;
    await expect(page).toHaveURL('/');
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe('a change of a list or a board that fails shows what the server has', () => {
  const unknown: [string, (route: Route) => Promise<void>, string][] = [
    ['the server fails', down, 'The database cannot be reached.'],
    ['the answer is lost', loseAnswer, 'The server cannot be reached.'],
  ];
  for (const [when, handle, reason] of unknown) {
    const saved = handle === loseAnswer;

    test(`moving a list, when ${when}`, async ({ page }) => {
      await openBoard(page, { a: [], b: [] });
      await page.route(LIST, handle);
      await button(page, 'Move list a right').click();
      await expect(page.getByRole('alert')).toHaveText(`It is not known whether the list “a” was moved. ${reason}`);
      await expect(listNames(page)).toHaveText(saved ? ['b', 'a'] : ['a', 'b']);
    });

    test(`deleting a list, when ${when}`, async ({ page }) => {
      await openBoard(page, { a: [], b: [] });
      await page.route(LIST, handle);
      await confirmed(page, 'Delete list a');
      await expect(page.getByRole('alert')).toHaveText(`It is not known whether the list “a” was deleted. ${reason}`);
      await expect(listNames(page)).toHaveText(saved ? ['b'] : ['a', 'b']);
    });

    test(`deleting a board, when ${when}`, async ({ page }) => {
      await openBoard(page, {});
      await page.route(BOARD, (route) => (route.request().method() === 'DELETE' ? handle(route) : route.fallback()));
      await confirmed(page, 'Delete board');
      if (saved) {
        await expect(page).toHaveURL('/');
        await expect(page.getByRole('alert')).toHaveText(gone);
      } else {
        await expect(page.getByRole('alert')).toHaveText(`It is not known whether the board “Work” was deleted. ${reason}`);
        await expect(button(page, 'Delete board')).toBeEnabled();
      }
    });
  }

  test('a list is deleted from the screen also when the reload fails', async ({ page }) => {
    await openBoard(page, { a: [], b: [] });
    await page.route(BOARD, down);
    await confirmed(page, 'Delete list a');
    await expect(button(page, 'Try again')).toBeVisible();
    await expect(listNames(page)).toHaveText(['b']);
  });
});

test.describe('what someone else has deleted', () => {
  test('a list being renamed: the dialog says so and keeps the typed name', async ({ page }) => {
    const { listIds } = await openBoard(page, { 'To do': [], Done: [] });
    await button(page, 'Rename list To do').click();
    await name(page).fill('mine');
    await serverDeletes(page, `/api/lists/${listIds[0]}`);
    await save(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('This list has been deleted.');
    await expect(name(page)).toHaveValue('mine');
    await expect(save(page)).toBeDisabled();
    await expect(listNames(page)).toHaveText(['Done']);
  });

  for (const [change, act] of [
    ['moving', (page: Page) => button(page, 'Move list To do right').click()],
    ['deleting', (page: Page) => confirmed(page, 'Delete list To do')],
  ] as const) {
    test(`a list: ${change} it says so and reloads the board`, async ({ page }) => {
      const { listIds } = await openBoard(page, { 'To do': [], Done: [] });
      await serverDeletes(page, `/api/lists/${listIds[0]}`);
      await act(page);
      await expect(page.getByRole('alert')).toHaveText(listNotFound('To do'));
      await expect(listNames(page)).toHaveText(['Done']);
    });
  }

  test('a list: adding a card to it says what was not added', async ({ page }) => {
    const { listIds } = await openBoard(page, { 'To do': [], Done: [] });
    await serverDeletes(page, `/api/lists/${listIds[0]}`);
    await list(page, 'To do').getByLabel('New card').fill('Write');
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect(listNames(page)).toHaveText(['Done']);
    await expect(page.getByRole('alert')).toHaveText(`The card “Write” was not added. ${listNotFound('To do')}`);
  });

  const actions: Record<string, (page: Page) => Promise<unknown>> = {
    'renaming a list': (page) => rename(page, 'Rename list To do', 'mine'),
    'moving a list': (page) => button(page, 'Move list To do right').click(),
    'deleting a list': (page) => confirmed(page, 'Delete list To do'),
    'adding a card': async (page) => {
      await list(page, 'To do').getByLabel('New card').fill('Write');
      await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    },
  };
  for (const [action, act] of Object.entries(actions)) {
    test(`the board: a member ${action} is told and sent to My boards`, async ({ page, browser }) => {
      const { grace } = await sharedBoard(page, browser, { 'To do': [], Done: [] });
      await confirmed(page, 'Delete board');
      await expect(page).toHaveURL('/');
      await act(grace.page);
      await expect(grace.page.getByText(gone)).toBeVisible();
      await expect(grace.page).toHaveURL('/');
      await expect(grace.page.getByText('No boards yet')).toBeVisible();
      await grace.close();
    });
  }

  test('the board, with its name being typed elsewhere: the owner is sent to My boards', async ({ page }) => {
    const { id } = await openBoard(page, {});
    await button(page, 'Rename board').click();
    await name(page).fill('mine');
    await serverDeletes(page, `/api/boards/${id}`);
    await save(page).click();
    await expect(page).toHaveURL('/');
    await expect(page.getByRole('alert')).toHaveText(gone);
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe('a slow change does not pull the user back', () => {
  async function toMyBoards(page: Page) {
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByRole('link', { name: 'Other' })).toBeVisible();
  }

  /** Holds back the changes of one kind until `release` is called. */
  async function held(page: Page, url: string | RegExp, method: string, handle?: (route: Route) => Promise<void>) {
    let release = () => {};
    const released = new Promise<void>((resolve) => (release = resolve));
    await page.route(url, async (route) => {
      if (route.request().method() !== method) return route.fallback();
      await released;
      await (handle ? handle(route) : route.continue());
    });
    return release;
  }

  test('deleting a board: the user stays where they went, and hears of it', async ({ page }) => {
    await openBoard(page, {});
    await post(page, '/api/boards', { name: 'Other' });
    const release = await held(page, BOARD, 'DELETE');
    await confirmed(page, 'Delete board');
    await expect(button(page, 'Delete board')).toBeDisabled();
    await toMyBoards(page);
    await page.getByRole('link', { name: 'Other' }).click();
    await expect(title(page)).toHaveText('Other');
    release();
    await expect(page.getByRole('alert')).toHaveText('The board “Work” has been deleted.');
    await expect(title(page)).toHaveText('Other');
  });

  test('deleting a list: a failure is reported where the user is', async ({ page }) => {
    await openBoard(page, { a: [] });
    await post(page, '/api/boards', { name: 'Other' });
    const release = await held(page, LIST, 'DELETE', down);
    await confirmed(page, 'Delete list a');
    await expect(button(page, 'Delete list a')).toBeDisabled();
    await toMyBoards(page);
    release();
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether the list “a” was deleted. The database cannot be reached.',
    );
    await expect(page).toHaveURL('/');
  });

  test('a rename closed while it runs: a failure is reported on the board', async ({ page }) => {
    await openBoard(page, { a: [] });
    const release = await holdBack(page, LIST, down);
    await rename(page, 'Rename list a', 'mine');
    await expect(name(page)).toHaveAttribute('readonly', '');
    const question = await confirmed(page, 'Close');
    expect(question).toBe('The list is still being renamed. Close it anyway? You will be told if that fails.');
    release();
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether the list “a” was renamed. The database cannot be reached.',
    );
  });
});

test.describe('a change that was saved still shows when the board cannot be loaded again', () => {
  for (const [thing, opener, shown] of [
    ['board', 'Rename board', title],
    ['list', 'Rename list a', listNames],
  ] as const) {
    test(`a new name of a ${thing}`, async ({ page }) => {
      await openBoard(page, { a: [] });
      await failLoads(page);
      await rename(page, opener, 'mine');
      await expect(dialog(page)).toHaveCount(0);
      await expect(button(page, 'Try again')).toBeVisible();
      await expect(shown(page)).toHaveText('mine');
    });
  }

  test('a new place of a list', async ({ page }) => {
    await openBoard(page, { a: [], b: [] });
    await failLoads(page);
    await button(page, 'Move list a right').click();
    await expect(button(page, 'Try again')).toBeVisible();
    await expect(listNames(page)).toHaveText(['b', 'a']);
  });
});

test('the arrows and delete buttons wait while a list is being changed', async ({ page }) => {
  await openBoard(page, { a: [], b: [], c: [] });
  const release = await holdBack(page, LIST);
  await button(page, 'Move list b right').click();
  for (const label of ['Move list a right', 'Move list b left', 'Move list c left', 'Delete list a']) {
    await expect(button(page, label)).toBeDisabled();
  }
  // Pressing one does nothing meanwhile.
  let requests = 0;
  page.on('request', (request) => request.method() !== 'GET' && requests++);
  await button(page, 'Move list a right').click({ force: true });
  await button(page, 'Delete list a').click({ force: true });
  expect(requests).toBe(0);
  release();
  await expect(listNames(page)).toHaveText(['a', 'c', 'b']);
  await expect(button(page, 'Move list a right')).toBeEnabled();
});

test('the only list of a board cannot be moved', async ({ page }) => {
  await openBoard(page, { a: [] });
  await expect(button(page, 'Move list a left')).toBeDisabled();
  await expect(button(page, 'Move list a right')).toBeDisabled();
  await confirmed(page, 'Delete list a');
  await expect(page.getByText('No lists yet')).toBeVisible();
});

test.describe('the keyboard keeps its place', () => {
  async function press(page: Page, label: string) {
    await button(page, label).focus();
    await page.keyboard.press('Enter');
  }

  test('on the arrow of a list that moves, also to the end', async ({ page }) => {
    await openBoard(page, { a: [], b: [], c: [] });
    await press(page, 'Move list a right');
    await expect(listNames(page)).toHaveText(['b', 'a', 'c']);
    await expect(button(page, 'Move list a right')).toBeEnabled();
    await expect(button(page, 'Move list a right')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(listNames(page)).toHaveText(['b', 'c', 'a']);
    await expect(button(page, 'Move list c left')).toBeEnabled();
    await expect(button(page, 'Move list a right')).toBeFocused();
    await press(page, 'Move list a left');
    await expect(listNames(page)).toHaveText(['b', 'a', 'c']);
    await expect(button(page, 'Move list c left')).toBeEnabled();
    await expect(button(page, 'Move list a left')).toBeFocused();
  });

  test('on the arrow when the move fails', async ({ page }) => {
    await openBoard(page, { a: [], b: [] });
    await page.route(LIST, down);
    await press(page, 'Move list a right');
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button(page, 'Move list a right')).toBeEnabled();
    await expect(button(page, 'Move list a right')).toBeFocused();
  });

  test('on the next list, the one before, or the new list field after a delete', async ({ page }) => {
    await openBoard(page, { a: [], b: [], c: [] });
    const remove = async (label: string) => {
      const question = answerNextQuestion(page, 'yes');
      await press(page, label);
      await question;
    };
    await remove('Delete list b');
    await expect(button(page, 'Rename list c')).toBeFocused();
    await remove('Delete list c');
    await expect(button(page, 'Rename list a')).toBeFocused();
    await remove('Delete list a');
    await expect(page.getByLabel('New list')).toBeFocused();
  });

  test('on Delete board when that fails', async ({ page }) => {
    await openBoard(page, {});
    await page.route(BOARD, (route) => (route.request().method() === 'DELETE' ? down(route) : route.fallback()));
    const question = answerNextQuestion(page, 'yes');
    await press(page, 'Delete board');
    await question;
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button(page, 'Delete board')).toBeEnabled();
    await expect(button(page, 'Delete board')).toBeFocused();
  });
});

test.describe('deleting a board that has been deleted already', () => {
  const already = 'The board “Work” had already been deleted.';

  for (const [when, prepare] of [
    ['', async () => {}],
    [', also when the board cannot be loaded again', failLoads],
  ] as const) {
    test(`says so and leaves${when}`, async ({ page }) => {
      const { id } = await openBoard(page, {});
      await serverDeletes(page, `/api/boards/${id}`);
      await prepare(page);
      await confirmed(page, 'Delete board');
      await expect(page).toHaveURL('/');
      await expect(page.getByRole('alert')).toHaveText(already);
    });
  }

  test('says so where the user has gone', async ({ page }) => {
    const { id } = await openBoard(page, {});
    await serverDeletes(page, `/api/boards/${id}`);
    const release = await holdBack(page, `**/api/boards/${id}`);
    await confirmed(page, 'Delete board');
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByText('No boards yet')).toBeVisible();
    release();
    await expect(page.getByRole('alert')).toHaveText(already);
  });
});

test.describe('a list that someone else has deleted, when the board cannot be loaded again', () => {
  test('is not claimed to be deleted when the user may have lost the board', async ({ page, browser }) => {
    const { id, grace } = await sharedBoard(page, browser, { a: [], b: [] });
    const { members } = await (await page.request.get(`/api/boards/${id}`)).json();
    await serverDeletes(page, `/api/boards/${id}/members/${members[1].id}`);
    await failLoads(grace.page);
    await button(grace.page, 'Move list a right').click();
    await expect(grace.page.getByText(listNotFound('a'))).toBeVisible();
    await grace.close();
  });
});

test('a card dragged into a list that someone else has deleted stays, and the message names both', async ({ page }) => {
  const { listIds } = await openBoard(page, { 'To do': ['alpha'], Done: [] });
  await serverDeletes(page, `/api/lists/${listIds[1]}`);
  await drag(page, card(page, 'alpha'), list(page, 'Done'));
  await expect(listNames(page)).toHaveText(['To do']);
  await expect(page.getByRole('alert')).toHaveText(
    'The card “alpha” was not moved. The list “Done” is no longer on this board.',
  );
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
});
