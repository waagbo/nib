import type { Browser, Dialog, Page } from '@playwright/test';
import { createTestDatabase } from '../database.js';
import { addCard, addList, afterDrop, card, createBoard, drag, expect, list, runServer, signUp, test } from './fixtures.js';

const members = (page: Page) => page.getByRole('region', { name: 'Members' });
const emailField = (page: Page) => page.getByLabel('Email of a user');
const inviteButton = (page: Page) => page.getByRole('button', { name: /^Invit/ });
const removeButton = (page: Page, name: string) => page.getByRole('button', { name: `Remove ${name}` });

/** Another user, in a browser of their own. */
async function another(browser: Browser, name = 'Bob') {
  const page = await (await browser.newContext()).newPage();
  const email = await signUp(page, name);
  return { page, email };
}

async function invite(page: Page, email: string) {
  await emailField(page).fill(email);
  await inviteButton(page).click();
}

test('the owner invites by email, the invited user sees the board, and only the owner can manage members', async ({
  page,
  browser,
}) => {
  const bob = await another(browser);
  await signUp(page, 'Ada');
  await createBoard(page);
  await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);

  await invite(page, 'nobody@example.com');
  await expect(members(page).getByRole('alert')).toHaveText('No user with that email.');
  await expect(emailField(page)).toHaveValue('nobody@example.com');

  await invite(page, bob.email.toUpperCase());
  await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)', 'BobRemove']);
  await expect(emailField(page)).toHaveValue('');
  await expect(members(page).getByRole('alert')).toHaveCount(0);
  await expect(removeButton(page, 'Ada')).toHaveCount(0);

  await invite(page, bob.email);
  await expect(members(page).getByRole('alert')).toHaveText('That user is already a member.');

  await bob.page.reload();
  await bob.page.getByRole('link', { name: 'Work' }).click();
  await expect(members(bob.page).getByRole('listitem')).toHaveText(['Ada (owner)', 'Bob']);
  await expect(emailField(bob.page)).toHaveCount(0);
  await expect(members(bob.page).getByRole('button')).toHaveCount(0);
});

/** Ada's board with Bob on it, with Bob's tab open on it. */
async function sharedBoard(page: Page, browser: Browser) {
  const bob = await another(browser);
  await signUp(page, 'Ada');
  await createBoard(page);
  await addList(page, 'To do');
  await invite(page, bob.email);
  await expect(removeButton(page, 'Bob')).toBeVisible();
  await bob.page.reload();
  await bob.page.getByRole('link', { name: 'Work' }).click();
  await expect(list(bob.page, 'To do')).toBeVisible();
  return bob;
}

test.describe('removing', () => {
  test('asks first, and does nothing when the answer is no', async ({ page, browser }) => {
    await sharedBoard(page, browser);
    const asked: string[] = [];
    let sent = 0;
    page.on('request', (request) => void (request.method() === 'DELETE' && sent++));
    page.once('dialog', (dialog) => {
      asked.push(dialog.message());
      void dialog.dismiss();
    });
    await removeButton(page, 'Bob').click();
    expect(asked).toEqual([expect.stringMatching(/^Remove Bob \(user.*\) from this board\?$/)]);
    await expect(removeButton(page, 'Bob')).toBeEnabled();
    expect(sent).toBe(0);

    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
    await page.reload();
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
  });

  const nextRequests = {
    'adding a card': async (tab: Page) => {
      await list(tab, 'To do').getByLabel('Card title').fill('Late');
      await list(tab, 'To do').getByRole('button', { name: 'Add card' }).click();
    },
    'adding a list': async (tab: Page) => {
      await tab.getByLabel('List name').fill('Late');
      await tab.getByRole('button', { name: 'Add list' }).click();
    },
    'opening the board again': async (tab: Page) => {
      await tab.getByRole('link', { name: 'My boards' }).click();
      await tab.goBack();
    },
  };
  for (const [what, next] of Object.entries(nextRequests)) {
    test(`makes the removed member's open tab say the board is not found: ${what}`, async ({ page, browser }) => {
      const bob = await sharedBoard(page, browser);
      page.once('dialog', (dialog) => void dialog.accept());
      await removeButton(page, 'Bob').click();
      await expect(removeButton(page, 'Bob')).toHaveCount(0);

      await next(bob.page);
      await expect(bob.page.getByRole('alert')).toHaveText('Board not found.');
      await expect(list(bob.page, 'To do')).toHaveCount(0);
    });
  }

  test('waits for changes still being saved', async ({ page, browser }) => {
    await sharedBoard(page, browser);
    let answer: (() => Promise<void>) | undefined;
    const sent: string[] = [];
    page.on('request', (request) => void (request.method() !== 'GET' && sent.push(request.method())));
    await page.route('**/api/lists/*/cards', (route) => {
      answer = () => route.fallback();
    });
    await list(page, 'To do').getByLabel('Card title').fill('Slow');
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect.poll(() => !!answer).toBe(true);

    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(removeButton(page, 'Bob')).toBeDisabled();
    await expect(removeButton(page, 'Bob')).toHaveText('Removing…');
    // Gives a removal that does not wait the time to be sent.
    await page.waitForTimeout(500);
    expect(sent).toEqual(['POST']);
    await answer!();
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
    expect(sent).toEqual(['POST', 'DELETE']);
    await expect(list(page, 'To do').locator('li.card')).toHaveText(['Slow']);
  });
});

test.describe('when a request about members fails', () => {
  /** Lets the server do the work, and then tells the page otherwise, once. */
  async function loseAnswer(page: Page, method: 'POST' | 'DELETE') {
    let lost = false;
    await page.route('**/api/boards/*/members**', async (route) => {
      if (route.request().method() !== method || lost) return route.fallback();
      lost = true;
      await route.fetch();
      await route.abort();
    });
  }

  test('an invite whose answer is lost shows the member, keeps the email, and can be tried again', async ({
    page,
    browser,
  }) => {
    const bob = await another(browser);
    await signUp(page, 'Ada');
    await createBoard(page);
    await loseAnswer(page, 'POST');

    await invite(page, bob.email);
    await expect(members(page).getByRole('alert')).toHaveText('Could not reach the server.');
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)', 'BobRemove']);
    await expect(emailField(page)).toHaveValue(bob.email);

    await inviteButton(page).click();
    await expect(members(page).getByRole('alert')).toHaveText('That user is already a member.');
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)', 'BobRemove']);
  });

  test('a removal whose answer is lost shows that the member is gone', async ({ page, browser }) => {
    await sharedBoard(page, browser);
    await loseAnswer(page, 'DELETE');
    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
    await expect(members(page).getByRole('alert')).toContainText(
      'Could not confirm that Bob was removed. Could not reach the server.',
    );
    await members(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(members(page).getByRole('alert')).toHaveCount(0);
  });

  test('a removal of someone already removed in another tab shows that they are gone', async ({ page, browser }) => {
    await sharedBoard(page, browser);
    const second = await page.context().newPage();
    await second.goto(page.url());
    for (const tab of [second, page]) {
      tab.once('dialog', (dialog) => void dialog.accept());
      await removeButton(tab, 'Bob').click();
      await expect(members(tab).getByRole('listitem')).toHaveText(['Ada (owner)']);
    }
    await expect(members(page).getByRole('alert')).toHaveCount(0);
  });

  test('a server error is shown, the member stays, and removing again works', async ({ page, browser }) => {
    await sharedBoard(page, browser);
    let broken = true;
    await page.route('**/api/boards/*/members**', (route) =>
      broken ? route.fulfill({ status: 503, json: { error: 'The database is not available.' } }) : route.fallback(),
    );
    page.on('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(members(page).getByRole('alert')).toHaveText('Could not confirm that Bob was removed. The database is not available.');
    await expect(removeButton(page, 'Bob')).toBeEnabled();
    await invite(page, 'typed@example.com');
    await expect(members(page).getByRole('alert')).toHaveText([
      'Could not confirm that Bob was removed. The database is not available.',
      'The database is not available.',
    ]);
    await expect(emailField(page)).toHaveValue('typed@example.com');

    broken = false;
    await removeButton(page, 'Bob').click();
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
  });

  test('no answer is waited for 10 seconds, and leaving or logging out meanwhile asks first', async ({
    page,
    browser,
  }) => {
    await page.clock.install();
    await sharedBoard(page, browser);
    let asked = 0;
    await page.route('**/api/boards/*/members**', () => void asked++);
    const dialogs: string[] = [];
    let answer = true;
    page.on('dialog', (dialog) => {
      dialogs.push(dialog.message());
      void (answer ? dialog.accept() : dialog.dismiss());
    });

    await removeButton(page, 'Bob').click();
    await expect.poll(() => asked).toBe(1);
    answer = false;
    await page.getByRole('button', { name: 'Log out' }).click();
    expect(dialogs.at(-1)).toBe('You have unsaved changes. Log out and lose them?');
    await page.clock.fastForward(10_000);
    await expect(members(page).getByRole('alert')).toHaveText('Could not confirm that Bob was removed. The server did not answer in time.');
    await expect(removeButton(page, 'Bob')).toBeEnabled();

    await emailField(page).fill('slow@example.com');
    await inviteButton(page).click();
    await expect.poll(() => asked).toBe(2);
    await expect(page.getByRole('button', { name: 'Inviting…' })).toBeDisabled();
    await page.clock.fastForward(10_000);
    await expect(members(page).getByRole('alert').last()).toHaveText('The server did not answer in time.');
    await expect(emailField(page)).toHaveValue('slow@example.com');
    await expect(inviteButton(page)).toBeEnabled();
  });

  test('a server that is gone is said, and the typed email stays', async ({ page, browser }) => {
    const db = await createTestDatabase();
    const server = await runServer(db.url);
    try {
      const bob = await (await browser.newContext()).newPage();
      const email = await signUp(bob, 'Bob', server.url);
      await signUp(page, 'Ada', server.url);
      await createBoard(page);
      await invite(page, email);
      await expect(removeButton(page, 'Bob')).toBeVisible();
      await server.stop();

      page.once('dialog', (dialog) => void dialog.accept());
      await removeButton(page, 'Bob').click();
      await expect(members(page).getByRole('alert')).toHaveText('Could not confirm that Bob was removed. Could not reach the server.');
      await invite(page, 'typed@example.com');
      await expect(members(page).getByRole('alert').last()).toHaveText('Could not reach the server.');
      await expect(emailField(page)).toHaveValue('typed@example.com');
      await expect(members(page).getByRole('listitem')).toHaveCount(2);
    } finally {
      await server.stop();
      await db.drop();
    }
  });
});

test('long names and emails do not widen the page', async ({ page, browser }) => {
  const long = 'N'.repeat(100);
  const bob = await another(browser, long);
  await signUp(page, long);
  await createBoard(page);
  await invite(page, bob.email);
  await expect(removeButton(page, long)).toBeVisible();
  await invite(page, `${'e'.repeat(200)}@example.com`);
  await expect(members(page).getByRole('alert')).toHaveText('No user with that email.');
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

/** Keeps a card move unanswered, so that a removal has to wait behind it. */
async function removalWaitingForMove(page: Page) {
  await addList(page, 'Done');
  await addCard(page, 'To do', 'A');
  const held: { answer?: () => Promise<void>; sent: string[] } = { sent: [] };
  page.on('request', (request) => void (request.method() !== 'GET' && held.sent.push(new URL(request.url()).pathname)));
  await page.route('**/api/cards/*/move', (route) => {
    held.answer = () => route.fallback();
  });
  await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
  await expect.poll(() => !!held.answer).toBe(true);
  await afterDrop(page);
  page.once('dialog', (dialog) => void dialog.accept());
  await removeButton(page, 'Bob').click();
  await expect(removeButton(page, 'Bob')).toHaveText('Removing…');
  return held;
}

test('a removal still waiting at logout is never sent', async ({ page, browser }) => {
  await page.clock.install();
  await sharedBoard(page, browser);
  const held = await removalWaitingForMove(page);
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await held.answer!();
  // Gives a removal that was not given up the time to be sent.
  await page.waitForTimeout(500);
  expect(held.sent.filter((path) => path.includes('/members/'))).toEqual([]);
});

test('a removal refused because the session ended says so after logging in again', async ({ page, browser }) => {
  const bob = await another(browser);
  const email = await signUp(page, 'Ada');
  await createBoard(page);
  await invite(page, bob.email);
  await expect(removeButton(page, 'Bob')).toBeVisible();
  await emailField(page).fill('draft@example.com');
  await page.context().clearCookies();
  page.once('dialog', (dialog) => void dialog.accept());
  await removeButton(page, 'Bob').click();

  // Until the refusal arrives the board is still there, and its "Email of a user" matches "Email" too.
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill('correct horse');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(members(page).getByRole('alert')).toHaveText(
    'Bob was not removed, because you were not logged in. Try again.',
  );
  await expect(emailField(page)).toHaveValue('draft@example.com');
});

test('a removal that waits for a card move goes after it', async ({ page, browser }) => {
  await page.clock.install();
  await sharedBoard(page, browser);
  const held = await removalWaitingForMove(page);
  // Gives a removal that does not wait the time to be sent.
  await page.waitForTimeout(500);
  expect(held.sent).toEqual([expect.stringMatching(/\/move$/)]);
  await held.answer!();
  await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
  expect(held.sent).toEqual([expect.stringMatching(/\/move$/), expect.stringMatching(/\/members\//)]);
});

test('a removed member who drags a card is told the board is not found', async ({ page, browser }) => {
  const bob = await sharedBoard(page, browser);
  await addList(bob.page, 'Done');
  await addCard(bob.page, 'To do', 'A');
  page.once('dialog', (dialog) => void dialog.accept());
  await removeButton(page, 'Bob').click();
  await expect(removeButton(page, 'Bob')).toHaveCount(0);

  await drag(bob.page, card(bob.page, 'A'), list(bob.page, 'Done').locator('ul'));
  await expect(bob.page.getByRole('alert')).toHaveText('Board not found.');
  await expect(list(bob.page, 'To do')).toHaveCount(0);
});

test('an invited user is shown where their name sorts', async ({ page, browser }) => {
  const adam = await another(browser, 'adam');
  await signUp(page, 'Zoe');
  await createBoard(page);
  await invite(page, adam.email);
  await expect(members(page).getByRole('listitem')).toHaveText(['adamRemove', 'Zoe (owner)']);
});

test('after a refusal the screen shows what the server holds', async ({ page }) => {
  await signUp(page, 'Ada');
  await createBoard(page);
  await page.route('**/api/boards/*/members', (route) =>
    route.fulfill({ status: 403, json: { error: 'Only the owner of the board can do that.' } }),
  );
  // A change the screen has not seen.
  const boardId = new URL(page.url()).pathname.split('/').at(-1);
  expect((await page.request.post(`/api/boards/${boardId}/lists`, { data: { name: 'Elsewhere' } })).status()).toBe(201);

  await invite(page, 'typed@example.com');
  await expect(members(page).getByRole('alert')).toHaveText('Only the owner of the board can do that.');
  await expect(list(page, 'Elsewhere')).toBeVisible();
  await expect(emailField(page)).toHaveValue('typed@example.com');
});

test.describe('a removal does not wait for changes made after the click', () => {
  test('cards added', async ({ page, browser }) => {
    await sharedBoard(page, browser);
    await addList(page, 'Done');
    const held: (() => Promise<void>)[] = [];
    await page.route('**/api/lists/*/cards', (route) => void held.push(() => route.fallback()));
    const add = async (listName: string) => {
      await list(page, listName).getByLabel('Card title').fill('Slow');
      await list(page, listName).getByRole('button', { name: 'Add card' }).click();
    };
    await add('To do');
    await expect.poll(() => held.length).toBe(1);
    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await add('Done');
    await expect.poll(() => held.length).toBe(2);

    await held[0]!();
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
    await expect(list(page, 'Done').getByRole('button', { name: 'Adding…' })).toBeVisible();
  });

  test('cards moved', async ({ page, browser }) => {
    await page.clock.install();
    await sharedBoard(page, browser);
    await addList(page, 'Done');
    await addCard(page, 'To do', 'A');
    await addCard(page, 'To do', 'B');
    const held: (() => Promise<void>)[] = [];
    await page.route('**/api/cards/*/move', (route) => void held.push(() => route.fallback()));
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect.poll(() => held.length).toBe(1);
    await afterDrop(page);
    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(removeButton(page, 'Bob')).toHaveText('Removing…');
    await drag(page, card(page, 'B'), card(page, 'A'));

    await held[0]!();
    await expect.poll(() => held.length).toBe(2);
    await expect(members(page).getByRole('listitem')).toHaveText(['Ada (owner)']);
  });
});

test.describe('text typed on a board', () => {
  /** Clicks "Log out", says no to the question if one is asked, and tells what it was. */
  async function logOutAsks(page: Page) {
    const asked: string[] = [];
    const answer = (dialog: Dialog) => {
      asked.push(dialog.message());
      void dialog.dismiss();
    };
    page.on('dialog', answer);
    await page.getByRole('button', { name: 'Log out' }).click();
    page.off('dialog', answer);
    return asked;
  }
  const question = 'You have unsaved changes. Log out and lose them?';

  test('that is gone for the user is not warned about, and is there again when the board is', async ({
    page,
    browser,
  }) => {
    const bob = await sharedBoard(page, browser);
    await bob.page.getByLabel('List name').fill('My list');
    await list(bob.page, 'To do').getByLabel('Card title').fill('My card');
    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(removeButton(page, 'Bob')).toHaveCount(0);
    await list(bob.page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect(bob.page.getByRole('alert')).toHaveText('Board not found.');

    // The browser's own warning before the page is left.
    const warns = () =>
      bob.page.evaluate(() => {
        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);
        return event.defaultPrevented;
      });
    expect(await warns()).toBe(false);

    await invite(page, bob.email);
    await expect(removeButton(page, 'Bob')).toBeVisible();
    await bob.page.getByRole('link', { name: 'My boards', exact: true }).click();
    await bob.page.getByRole('link', { name: 'Work' }).click();
    await expect(bob.page.getByLabel('List name')).toHaveValue('My list');
    await expect(list(bob.page, 'To do').getByLabel('Card title')).toHaveValue('My card');
    expect(await warns()).toBe(true);
    expect(await logOutAsks(bob.page)).toEqual([question]);
  });

  test('that is gone does not make logout ask', async ({ page, browser }) => {
    const bob = await sharedBoard(page, browser);
    await bob.page.getByLabel('List name').fill('My list');
    page.once('dialog', (dialog) => void dialog.accept());
    await removeButton(page, 'Bob').click();
    await expect(removeButton(page, 'Bob')).toHaveCount(0);
    await bob.page.getByRole('button', { name: 'Add list' }).click();
    await expect(bob.page.getByRole('alert')).toHaveText('Board not found.');

    expect(await logOutAsks(bob.page)).toEqual([]);
    await expect(bob.page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  });

  test('is still warned about when the board only failed to load', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    await page.getByLabel('List name').fill('My list');
    await page.route('**/api/boards/*', (route) =>
      route.fulfill({ status: 503, json: { error: 'The database is not available.' } }),
    );
    await page.getByRole('link', { name: 'My boards' }).click();
    await page.getByRole('link', { name: 'Work' }).click();
    await expect(page.getByRole('alert')).toContainText('The database is not available.');
    expect(await logOutAsks(page)).toEqual([question]);
  });
});
