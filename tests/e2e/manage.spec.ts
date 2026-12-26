import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import { addCard, addList, card, centre, createBoard, drag, dragWithoutWaiting, failure, list, signUp, titles, openBoardMenu } from '../support/board.js';

async function boardWithLists(page: Page) {
  const ada = await signUp(page);
  await createBoard(page, 'Manage');
  for (const name of ['To do', 'Doing', 'Done']) await addList(page, name);
  await addCard(page, 'To do', 'Alpha');
  await addCard(page, 'To do', 'Bravo');
  await addCard(page, 'Doing', 'Charlie');
  return ada;
}

/** Ada's board on `page`, and Bo, a member, with it open in a browser of their own. */
async function sharedBoard(page: Page, browser: Browser) {
  await boardWithLists(page);
  const other = await browser.newPage();
  const bo = await signUp(other, 'Bo');
  await page.request.post(`/api/boards/${boardId(page)}/members`, { data: { email: bo.email } });
  await other.goto(page.url());
  await expect(other.getByRole('heading', { name: 'Manage' })).toBeVisible();
  return other;
}

const boardId = (page: Page) => page.url().split('/').pop()!;
const read = async (page: Page) => (await page.request.get(`/api/boards/${boardId(page)}`)).json();
const idOf = async (page: Page, name: string) =>
  (await read(page)).lists.find((found: { name: string }) => found.name === name).id as string;

const listNames = (page: Page) => page.getByTestId('lists').getByRole('heading', { level: 2 });
const actions = (page: Page, name: string) => list(page, name).getByRole('button', { name: `Actions for ${name}` });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const listName = (page: Page) => page.getByLabel('List name', { exact: true });
const boardName = (page: Page) => page.getByLabel('Board name', { exact: true });

async function renameList(page: Page, from: string, to: string) {
  await actions(page, from).click();
  await button(page, 'Rename').click();
  await listName(page).fill(to);
  await button(page, 'Save').click();
}

/** Every request that changes something. */
function changes(page: Page) {
  const sent: string[] = [];
  page.on('request', (request) => void (request.method() !== 'GET' && sent.push(`${request.method()} ${request.url()}`)));
  return sent;
}

/** Answers, from now on, what the test chooses, for requests of one method. */
const answer = (page: Page, url: string, method: string, handle: (route: Route) => unknown) =>
  page.route(url, (route) => (route.request().method() === method ? handle(route) : route.fallback()));

test('a member renames a list, and the name survives a reload', async ({ page, browser }) => {
  const other = await sharedBoard(page, browser);

  await renameList(other, 'Doing', '  In progress ');

  for (let pass = 0; pass < 2; pass++) {
    await expect(listNames(other)).toHaveText(['To do', 'In progress', 'Done']);
    await expect(titles(other, 'In progress')).toHaveText(['Charlie']);
    if (pass === 0) await other.reload();
  }
  await other.close();
});

test('a name that is unchanged, cancelled, blank or too long is not sent', async ({ page }) => {
  await boardWithLists(page);
  const sent = changes(page);

  await actions(page, 'Doing').click();
  await button(page, 'Rename').click();
  await expect(listName(page)).toHaveValue('Doing');
  await button(page, 'Save').click();
  await expect(listName(page)).toHaveCount(0);

  for (const leave of [() => button(page, 'Cancel').click(), () => listName(page).press('Escape')]) {
    await actions(page, 'Doing').click();
    await button(page, 'Rename').click();
    await listName(page).fill('Thrown away');
    await leave();
    await expect(listName(page)).toHaveCount(0);
  }

  await actions(page, 'Doing').click();
  await button(page, 'Rename').click();
  for (const [name, problem] of [
    ['   ', 'A name can’t be blank.'],
    ['x'.repeat(101), 'A name can have at most 100 characters.'],
  ] as const) {
    await listName(page).fill(name);
    await button(page, 'Save').click();
    await expect(page.getByRole('alert')).toHaveText(problem);
    await expect(listName(page)).toHaveValue(name);
  }
  expect(sent).toEqual([]);

  await listName(page).fill('🙂'.repeat(100));
  await listName(page).press('Enter');
  await expect(listNames(page)).toHaveText(['To do', '🙂'.repeat(100), 'Done']);
});

test('a member moves lists, cards and all, and the order survives a reload', async ({ page, hasTouch }) => {
  await boardWithLists(page);

  await actions(page, 'To do').click();
  await expect(button(page, 'Move left')).toBeDisabled();
  await button(page, 'Move right').click();
  await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);
  await button(page, 'Move right').click();
  await expect(listNames(page)).toHaveText(['Doing', 'Done', 'To do']);
  await expect(button(page, 'Move right')).toBeDisabled();
  // Followed to where it went, also where only one list fits the screen.
  await expect(list(page, 'To do')).toBeInViewport({ ratio: 0.9 });
  await button(page, 'Move left').click();
  await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);

  await page.reload();
  await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);
  await expect(titles(page, 'To do')).toHaveText(['Alpha', 'Bravo']);
  await expect(titles(page, 'Doing')).toHaveText(['Charlie']);

  // Cards still drag after their lists have moved, without a reload in between.
  await actions(page, 'Doing').click();
  await button(page, 'Move right').click();
  await expect(listNames(page)).toHaveText(['To do', 'Doing', 'Done']);
  await page.getByTestId('lists').evaluate((element) => element.scrollTo(0, 0));
  await drag(page, hasTouch, await centre(card(page, 'Bravo')), await centre(card(page, 'Alpha')));
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Bravo', 'Alpha']);
});

test('lists moved one right after another end up as on the server', async ({ page }) => {
  await boardWithLists(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await answer(page, '**/api/lists/*', 'PATCH', async (route) => {
    await held;
    await route.continue();
  });

  await actions(page, 'To do').click();
  await button(page, 'Move right').click();
  // Nothing more from this list until the answer is in.
  await expect(button(page, 'Move right')).toBeDisabled();
  await expect(button(page, 'Delete list')).toBeDisabled();
  await actions(page, 'Done').click();
  await list(page, 'Done').getByRole('button', { name: 'Move left' }).click();
  release();

  await expect(listNames(page)).toHaveText(['Doing', 'Done', 'To do']);
  await page.reload();
  await expect(listNames(page)).toHaveText(['Doing', 'Done', 'To do']);
});

test('deleting a list asks first, and takes its cards with it', async ({ page }) => {
  await boardWithLists(page);
  const sent = changes(page);
  await actions(page, 'To do').click();

  let asked = '';
  page.once('dialog', (dialog) => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await button(page, 'Delete list').click();
  expect(asked).toBe('Delete the list “To do” and its cards? This cannot be undone.');
  await expect(titles(page, 'To do')).toHaveCount(2);
  expect(sent).toEqual([]);

  page.once('dialog', (dialog) => dialog.accept());
  await button(page, 'Delete list').click();
  for (let pass = 0; pass < 2; pass++) {
    await expect(listNames(page)).toHaveText(['Doing', 'Done']);
    await expect(page.getByTestId('card')).toHaveText(['Charlie']);
    if (pass === 0) await page.reload();
  }
});

test('a failed rename, move or delete of a list says so, keeps what was typed and can be tried again', async ({ page }) => {
  await boardWithLists(page);
  let failing = true;
  for (const method of ['PATCH', 'DELETE']) {
    await answer(page, '**/api/lists/*', method, (route) => (failing ? route.fulfill(failure) : route.continue()));
  }

  await renameList(page, 'Doing', 'In progress');
  await expect(page.getByRole('alert')).toHaveText('Not renamed: something went wrong');
  await expect(listName(page)).toHaveValue('In progress');
  failing = false;
  await button(page, 'Save').click();
  await expect(listNames(page)).toHaveText(['To do', 'In progress', 'Done']);

  failing = true;
  await actions(page, 'To do').click();
  await button(page, 'Move right').click();
  await expect(page.getByRole('alert')).toHaveText('The list was not moved: something went wrong');
  await expect(listNames(page)).toHaveText(['To do', 'In progress', 'Done']);
  page.on('dialog', (dialog) => dialog.accept());
  await button(page, 'Delete list').click();
  await expect(page.getByRole('alert')).toHaveText('The list was not deleted: something went wrong');
  await expect(titles(page, 'To do')).toHaveCount(2);

  failing = false;
  await button(page, 'Delete list').click();
  await expect(listNames(page)).toHaveText(['In progress', 'Done']);
});

test('a name put back after a save whose answer was lost is saved as put back', async ({ page }) => {
  await boardWithLists(page);
  let lose = true;
  await answer(page, '**/api/lists/*', 'PATCH', async (route) => {
    if (!lose) return route.continue();
    await route.fetch();
    await route.abort();
  });

  await renameList(page, 'Doing', 'In progress');
  await expect(page.getByRole('alert')).toHaveText('Not renamed: could not reach the server');
  lose = false;
  await listName(page).fill('Doing');
  await button(page, 'Save').click();
  await expect(listName(page)).toHaveCount(0);

  await page.reload();
  await expect(listNames(page)).toHaveText(['To do', 'Doing', 'Done']);
});

test('a list being renamed can not be closed until the answer is in', async ({ page }) => {
  await boardWithLists(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await answer(page, '**/api/lists/*', 'PATCH', async (route) => {
    await held;
    await route.fulfill(failure);
  });

  await renameList(page, 'Doing', 'In progress');
  await expect(button(page, 'Cancel')).toBeDisabled();
  await listName(page).press('Escape');
  release();

  await expect(page.getByRole('alert')).toHaveText('Not renamed: something went wrong');
  await expect(listName(page)).toHaveValue('In progress');
});

test('changing a list deleted elsewhere says so, keeps the text and reloads the board', async ({ page }) => {
  await boardWithLists(page);
  const remove = async (name: string) => page.request.delete(`/api/lists/${await idOf(page, name)}`);

  await remove('To do');
  await list(page, 'To do').getByLabel('New card title').fill('Precious thought');
  await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
  await expect(listNames(page)).toHaveText(['Doing', 'Done']);
  await expect(page.getByRole('alert')).toHaveText(
    'The card was not added, because its list has been deleted. Its title was: Precious thought',
  );

  await actions(page, 'Doing').click();
  await button(page, 'Rename').click();
  await listName(page).fill('Precious name');
  await remove('Doing');
  await button(page, 'Save').click();
  await expect(listNames(page)).toHaveText(['Done']);
  await expect(page.getByRole('alert')).toHaveText(
    'The list was not renamed, because it has been deleted. The name typed was: Precious name',
  );
});

test('moving or deleting a list deleted elsewhere says so and reloads the board', async ({ page }) => {
  await boardWithLists(page);
  const remove = async (name: string) => page.request.delete(`/api/lists/${await idOf(page, name)}`);

  await remove('To do');
  await actions(page, 'To do').click();
  await button(page, 'Move right').click();
  await expect(listNames(page)).toHaveText(['Doing', 'Done']);
  await expect(page.getByRole('alert')).toHaveText('The list was not moved, because it has been deleted.');

  await remove('Doing');
  page.once('dialog', (dialog) => dialog.accept());
  await actions(page, 'Doing').click();
  await button(page, 'Delete list').click();
  await expect(listNames(page)).toHaveText(['Done']);
  await expect(page.getByRole('alert')).toHaveText('That list had already been deleted.');
});

test('only the owner can rename or delete the board, and a new name is seen by all', async ({ page, browser }) => {
  const other = await sharedBoard(page, browser);
  await openBoardMenu(other);
  await expect(button(other, 'Rename board')).toHaveCount(0);
  await expect(button(other, 'Delete board')).toHaveCount(0);

  await openBoardMenu(page);
  await button(page, 'Rename board').click();
  await expect(boardName(page)).toHaveValue('Manage');
  await boardName(page).fill('Launch');
  await button(page, 'Save').click();

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');
  await other.getByRole('link', { name: 'My boards' }).click();
  await expect(other.getByRole('link', { name: 'Launch' })).toBeVisible();
  await other.close();
});

test("the owner deletes the board after confirming, and it is gone from everyone's My boards", async ({ page, browser }) => {
  const other = await sharedBoard(page, browser);
  const sent = changes(page);

  let asked = '';
  page.once('dialog', (dialog) => {
    asked = dialog.message();
    void dialog.dismiss();
  });
  await openBoardMenu(page);
  await button(page, 'Delete board').click();
  expect(asked).toBe('Delete the board “Manage” with all its lists and cards, for every member? This cannot be undone.');
  expect(sent).toEqual([]);

  page.once('dialog', (dialog) => dialog.accept());
  await button(page, 'Delete board').click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Manage' })).toHaveCount(0);

  // Bo's screen is from before, and learns of it on the next change.
  await list(other, 'To do').getByLabel('New card title').fill('Too late');
  await list(other, 'To do').getByRole('button', { name: 'Add card' }).click();
  await expect(other.getByRole('alert')).toHaveText('board not found');
  await other.getByRole('link', { name: 'My boards' }).click();
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(other.getByRole('link', { name: 'Manage' })).toHaveCount(0);
  await other.close();
});

test('a failed rename or delete of the board says so, keeps what was typed and can be tried again', async ({ page }) => {
  await boardWithLists(page);
  let failing = true;
  for (const method of ['PATCH', 'DELETE']) {
    await answer(page, '**/api/boards/*', method, (route) => (failing ? route.fulfill(failure) : route.continue()));
  }
  page.on('dialog', (dialog) => dialog.accept());

  await openBoardMenu(page);
  await button(page, 'Delete board').click();
  await expect(page.getByRole('alert')).toHaveText('The board was not deleted: something went wrong');
  await button(page, 'Rename board').click();
  await boardName(page).fill('Launch');
  await button(page, 'Save').click();
  await expect(page.getByRole('alert').filter({ hasText: 'renamed' })).toHaveText('Not renamed: something went wrong');
  await expect(boardName(page)).toHaveValue('Launch');

  failing = false;
  await button(page, 'Save').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');
  await button(page, 'Delete board').click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Launch' })).toHaveCount(0);
});

test('a card held while a list move is answered can still be dropped where it is aimed', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'the mouse can be held still partway');
  await boardWithLists(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await answer(page, '**/api/lists/*', 'PATCH', async (route) => {
    await held;
    await route.continue();
  });
  await actions(page, 'Done').click();
  await button(page, 'Move left').click();

  // Bravo, from To do into Doing, which changes places with Done while the button is down.
  const from = await centre(card(page, 'Bravo'));
  const over = await centre(card(page, 'Charlie'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(over.x, over.y, { steps: 20 });
  release();
  await expect(listNames(page)).toHaveText(['To do', 'Done', 'Doing']);
  const aim = await centre(list(page, 'Doing').getByRole('button', { name: 'Add card' }));
  await page.mouse.move(aim.x, aim.y, { steps: 20 });
  const saved = page.waitForResponse((response) => response.url().endsWith('/move') && response.ok());
  await page.mouse.up();
  await saved;

  for (let pass = 0; pass < 2; pass++) {
    await expect(titles(page, 'To do')).toHaveText(['Alpha']);
    await expect(titles(page, 'Doing')).toHaveText(['Charlie', 'Bravo']);
    await expect(titles(page, 'Done')).toHaveCount(0);
    if (pass === 0) await page.reload();
  }
});

const removeBoard = (page: Page) => page.request.delete(`/api/boards/${boardId(page)}`);
const removeBo = async (page: Page) => {
  const bo = (await read(page)).members.find((member: { name: string }) => member.name === 'Bo');
  await page.request.delete(`/api/boards/${boardId(page)}/members/${bo.id}`);
};
const alerts = (page: Page) => page.getByRole('alert');

test('a board name typed for a board deleted meanwhile is shown', async ({ page }) => {
  await boardWithLists(page);
  await openBoardMenu(page);
  await button(page, 'Rename board').click();
  await boardName(page).fill('Precious board');
  await removeBoard(page);
  await button(page, 'Save').click();

  await expect(alerts(page)).toHaveText(['board not found', 'The name typed was not saved: Precious board']);
});

for (const [lost, lose] of [
  ['the board is deleted', removeBoard],
  ['the member is removed', removeBo],
] as const) {
  test(`a list name typed when ${lost} is shown, whatever finds out`, async ({ page, browser }) => {
    for (const finds of ['the save', 'another change'] as const) {
      const other = await sharedBoard(page, browser);
      await actions(other, 'Doing').click();
      await button(other, 'Rename').click();
      await listName(other).fill('Precious name');
      await lose(page);
      if (finds === 'the save') await button(other, 'Save').click();
      else {
        await other.getByLabel('New list name').fill('More');
        await other.getByRole('button', { name: 'Add list' }).click();
      }
      await expect(alerts(other)).toHaveText(['board not found', 'The name typed was not saved: Precious name']);
      await other.close();
      await page.context().clearCookies();
    }
  });
}

test('a list name typed for a list another change finds deleted is shown', async ({ page }) => {
  await boardWithLists(page);
  await actions(page, 'Doing').click();
  await button(page, 'Rename').click();
  await listName(page).fill('Precious name');
  await page.request.delete(`/api/lists/${await idOf(page, 'Doing')}`);
  await page.request.delete(`/api/lists/${await idOf(page, 'To do')}`);
  await actions(page, 'To do').click();
  await button(page, 'Move right').click();

  await expect(listNames(page)).toHaveText(['Done']);
  await expect(alerts(page)).toHaveText([
    'The list was not moved, because it has been deleted.',
    'The list was not renamed, because it has been deleted. The name typed was: Precious name',
  ]);
});

for (const [how, lose] of [
  ['the connection drops', (route: Route) => route.abort()],
  ['the server errs', (route: Route) => route.fulfill(failure)],
] as const) {
  test(`when ${how} after a list move or delete was saved, the board is read again`, async ({ page }) => {
    await boardWithLists(page);
    for (const method of ['PATCH', 'DELETE']) {
      await answer(page, '**/api/lists/*', method, async (route) => {
        await route.fetch();
        await lose(route);
      });
    }

    await actions(page, 'To do').click();
    await button(page, 'Move right').click();
    await expect(listNames(page)).toHaveText(['Doing', 'To do', 'Done']);
    // It did happen, so nothing says otherwise.
    await expect(button(page, 'Move left')).toBeEnabled();
    await expect(alerts(page)).toHaveCount(0);

    page.once('dialog', (dialog) => dialog.accept());
    await button(page, 'Delete list').click();
    await expect(listNames(page)).toHaveText(['Doing', 'Done']);
    await expect(alerts(page)).toHaveCount(0);
  });
}

test('an alert goes once something done after it succeeds', async ({ page, hasTouch }) => {
  await boardWithLists(page);
  page.on('dialog', (dialog) => dialog.accept());
  const succeed = async (title: string) => {
    await addCard(page, 'Done', title);
    await expect(alerts(page)).toHaveCount(0);
  };

  await page.route('**/api/lists/*', (route) => route.fulfill(failure), { times: 2 });
  await actions(page, 'To do').click();
  await button(page, 'Move right').click();
  await expect(alerts(page)).toHaveText('The list was not moved: something went wrong');
  await succeed('One');
  await button(page, 'Delete list').click();
  await expect(alerts(page)).toHaveText('The list was not deleted: something went wrong');
  await succeed('Two');

  await page.route('**/api/boards/*', (route) => (route.request().method() === 'DELETE' ? route.fulfill(failure) : route.fallback()), {
    times: 1,
  });
  await openBoardMenu(page);
  await button(page, 'Delete board').click();
  await expect(alerts(page)).toHaveText('The board was not deleted: something went wrong');
  await succeed('Three');

  await page.route('**/move', (route) => route.fulfill(failure), { times: 1 });
  // Back from the last list, where the phone's screen went to add cards.
  await page.getByTestId('lists').evaluate((element) => element.scrollTo(0, 0));
  await dragWithoutWaiting(page, hasTouch, await centre(card(page, 'Bravo')), await centre(card(page, 'Alpha')));
  await expect(alerts(page)).toHaveText('The card was not moved: something went wrong');
  await succeed('Four');

  await page.request.delete(`/api/lists/${await idOf(page, 'Doing')}`);
  await list(page, 'Doing').getByLabel('New card title').fill('Lost');
  await list(page, 'Doing').getByRole('button', { name: 'Add card' }).click();
  await expect(alerts(page)).toContainText('its list has been deleted');
  await succeed('Five');
});

for (const change of ['renaming', 'deleting'] as const) {
  test(`${change} a board already deleted says so`, async ({ page }) => {
    await boardWithLists(page);
    page.on('dialog', (dialog) => dialog.accept());
    await removeBoard(page);
    await openBoardMenu(page);
    if (change === 'renaming') {
      await button(page, 'Rename board').click();
      await boardName(page).fill('Gone');
      await button(page, 'Save').click();
    } else await button(page, 'Delete board').click();

    await expect(alerts(page).first()).toHaveText('board not found');
    await expect(page.getByTestId('lists')).toHaveCount(0);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByRole('link', { name: 'Manage' })).toHaveCount(0);
  });
}

test('a blank or too long board name is refused on screen, and not sent', async ({ page }) => {
  await boardWithLists(page);
  const sent = changes(page);
  await openBoardMenu(page);
  await button(page, 'Rename board').click();
  for (const [name, problem] of [
    ['  ', 'A name can’t be blank.'],
    ['x'.repeat(101), 'A name can have at most 100 characters.'],
  ] as const) {
    await boardName(page).fill(name);
    await button(page, 'Save').click();
    await expect(alerts(page)).toHaveText(problem);
  }
  expect(sent).toEqual([]);

  await boardName(page).fill(`  ${'x'.repeat(100)}  `);
  await button(page, 'Save').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('x'.repeat(100));
});

test('a title of 500 characters with spaces around it can be saved', async ({ page }) => {
  await boardWithLists(page);
  await card(page, 'Alpha').click();
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await dialog.getByLabel('Title').fill(`  ${'x'.repeat(500)}  `);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card(page, 'x'.repeat(500))).toBeVisible();
});

for (const [which, deleted, left] of [
  ['into', 'Doing', ['Alpha']],
  ['out of', 'To do', ['Charlie', 'Bravo']],
] as const) {
  test(`a list deleted while a card move ${which} it is pending ends up as on the server`, async ({ page, hasTouch }) => {
    await boardWithLists(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/move', async (route) => {
      await held;
      await route.continue();
    });
    // Onto Charlie, from To do into Doing.
    const doing = (await list(page, 'Doing').boundingBox())!;
    const to = { x: (doing.x + Math.min(doing.x + doing.width, page.viewportSize()!.width)) / 2, y: (await centre(card(page, 'Charlie'))).y };
    await dragWithoutWaiting(page, hasTouch, await centre(card(page, 'Bravo')), to);
    await expect(titles(page, 'Doing')).toHaveCount(2);

    page.once('dialog', (dialog) => dialog.accept());
    await actions(page, deleted).click();
    await button(page, 'Delete list').click();
    release();

    const kept = deleted === 'Doing' ? 'To do' : 'Doing';
    for (let pass = 0; pass < 2; pass++) {
      await expect(listNames(page)).toHaveText(deleted === 'Doing' ? ['To do', 'Done'] : ['Doing', 'Done']);
      if (which === 'into') await expect(titles(page, kept)).toHaveText(left);
      else expect((await titles(page, kept).allTextContents()).sort()).toEqual([...left].sort());
      await expect(alerts(page)).toHaveCount(0);
      if (pass === 0) await page.reload();
    }
  });
}
