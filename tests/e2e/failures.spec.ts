import { expect, type Page, type Route } from '@playwright/test';
import { card, cardsIn, down, drag, holdBack, list, loseAnswer, openBoard, post, signedUp, test } from './helpers.js';

const logInScreen = (page: Page) => page.getByRole('heading', { name: 'Log in' });

test.describe('loading', () => {
  for (const { screen, url, address } of [
    { screen: 'the first screen', url: '**/api/me', address: '/' },
    { screen: 'My boards', url: '**/api/boards', address: '/' },
    { screen: 'a board', url: '**/api/boards/*', address: undefined },
  ]) {
    test(`${screen} shows that it loads, and offers a retry when that fails`, async ({ page }) => {
      await signedUp(page);
      const board = await post(page, '/api/boards', { name: 'Work' });
      const path = address ?? `/boards/${board.id}`;

      const release = await holdBack(page, url);
      await page.goto(path);
      await expect(page.getByRole('status')).toHaveText('Loading…');
      release();
      await expect(page.getByText('Work')).toBeVisible();

      await page.unroute(url);
      await page.route(url, down);
      await page.reload();
      await expect(page.getByRole('alert')).toContainText('The database cannot be reached.');
      await page.unroute(url);
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText('Work')).toBeVisible();
    });
  }

  test('a board of someone else is not found', async ({ page, browser }) => {
    const theirs = await (await browser.newContext()).newPage();
    await signedUp(theirs);
    const board = await post(theirs, '/api/boards', { name: 'Secret' });
    await theirs.context().close();

    await signedUp(page);
    await page.goto(`/boards/${board.id}`);
    await expect(page.getByRole('alert')).toContainText('Not found');
    await expect(page.getByText('Secret')).toHaveCount(0);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByText('No boards yet')).toBeVisible();
  });
});

test.describe('a create that fails keeps the typed text', () => {
  test('a board', async ({ page }) => {
    await signedUp(page);
    await page.goto('/');
    await expect(page.getByText('No boards yet')).toBeVisible();
    await page.route('**/api/boards', (route) => (route.request().method() === 'POST' ? down(route) : route.continue()));
    await page.getByLabel('New board').fill('Release');
    await page.getByRole('button', { name: 'Create board' }).click();
    await expect(page.getByRole('alert')).toContainText('The database cannot be reached.');
    await expect(page.getByLabel('New board')).toHaveValue('Release');
  });

  test('a list and a card', async ({ page }) => {
    await openBoard(page, { 'To do': [] });
    await page.route('**/api/boards/*/lists', down);
    await page.route('**/api/lists/*/cards', (route) => route.abort());
    await page.getByLabel('New list').fill('Done');
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(page.getByRole('alert')).toContainText('The database cannot be reached.');
    await expect(page.getByLabel('New list')).toHaveValue('Done');
    await page.getByLabel('New card').fill('Write');
    await page.getByRole('button', { name: 'Add card' }).click();
    await expect(list(page, 'To do').getByRole('alert')).toContainText('The server cannot be reached.');
    await expect(page.getByLabel('New card')).toHaveValue('Write');
  });

  test('a card that gets no answer for 10 seconds, though the server saved it', async ({ page }) => {
    await openBoard(page, { 'To do': [] });
    await page.route('**/api/lists/*/cards', async (route) => {
      await route.fetch();
      // The answer is lost on the way back.
    });
    await page.getByLabel('New card').fill('Write');
    const started = Date.now();
    await page.getByRole('button', { name: 'Add card' }).click();
    await expect(page.getByRole('alert')).toContainText('did not answer in time', { timeout: 15_000 });
    expect(Date.now() - started).toBeGreaterThanOrEqual(9_900);
    await expect(page.getByLabel('New card')).toHaveValue('Write');
    await expect(cardsIn(page, 'To do')).toHaveText(['Write']);
  });
});

test.describe('an answer that cannot be read is a failure', () => {
  const garbled = (route: Route, status: number) =>
    route.fulfill({ status, contentType: 'application/json', body: '{"id":' });
  const onPost = (status: number) => (route: Route) =>
    route.request().method() === 'POST' ? garbled(route, status) : route.continue();

  test('when loading', async ({ page }) => {
    await signedUp(page);
    await page.route('**/api/boards', (route) => garbled(route, 200));
    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText('could not be read');
    await page.unroute('**/api/boards');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('No boards yet')).toBeVisible();
  });

  test('when creating a board', async ({ page }) => {
    await signedUp(page);
    await page.goto('/');
    await expect(page.getByText('No boards yet')).toBeVisible();
    await page.route('**/api/boards', onPost(201));
    await page.getByLabel('New board').fill('Release');
    await page.getByRole('button', { name: 'Create board' }).click();
    await expect(page.getByRole('alert')).toContainText('could not be read');
    await expect(page.getByLabel('New board')).toHaveValue('Release');
  });

  test('when creating a card', async ({ page }) => {
    await openBoard(page, { 'To do': [] });
    await page.route('**/api/lists/*/cards', onPost(201));
    await page.getByLabel('New card').fill('Write');
    await page.getByRole('button', { name: 'Add card' }).click();
    await expect(page.getByRole('alert')).toContainText('could not be read');
    await expect(page.getByLabel('New card')).toHaveValue('Write');
  });

  test('when its body stops half way, after 10 seconds', async ({ page }) => {
    await signedUp(page);
    // A route can only answer in one piece, so the half answer is made in the page.
    await page.addInitScript(() => {
      const send = window.fetch;
      window.fetch = async (input, init) => {
        if (input !== '/api/boards') return send(input, init);
        const body = new ReadableStream({
          start(stream) {
            stream.enqueue(new TextEncoder().encode('[{'));
            init?.signal?.addEventListener('abort', () => stream.error(init.signal!.reason));
          },
        });
        return new Response(body, { status: 200 });
      };
    });
    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText('did not answer in time', { timeout: 15_000 });
  });
});

test('a failed sign-up keeps what was typed', async ({ page }) => {
  await page.route('**/api/signup', down);
  await page.goto('/');
  await page.getByRole('button', { name: 'New here? Sign up' }).click();
  await page.getByLabel('Name').fill('Grace');
  await page.getByLabel('Email').fill('grace@example.test');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('The database cannot be reached.');
  await expect(page.getByLabel('Name')).toHaveValue('Grace');
  await expect(page.getByLabel('Email')).toHaveValue('grace@example.test');
  await expect(page.getByLabel('Password')).toHaveValue('correct horse');
});

test('a failed log out says that the user is still logged in', async ({ page }) => {
  await openBoard(page, {});
  await page.route('**/api/logout', down);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('alert')).toContainText('You are still logged in.');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Work' })).toBeVisible();
});

test.describe('a move that fails', () => {
  test('puts the card back, and then shows what the server has', async ({ page }) => {
    const board = await openBoard(page, { 'To do': ['alpha'], Done: [] });
    let answer = () => {};
    const answered = new Promise<void>((resolve) => (answer = resolve));
    await page.route('**/api/cards/*/move', async (route) => {
      await answered;
      await down(route);
    });
    // Someone else adds a card while this user looks at the board.
    await post(page, `/api/lists/${board.listIds[1]}/cards`, { title: 'zulu' });

    await drag(page, card(page, 'alpha'), list(page, 'Done'), 40);
    await expect(cardsIn(page, 'Done')).toContainText(['alpha']);
    answer();
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether the card was moved. The database cannot be reached.',
    );
    await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
    await expect(cardsIn(page, 'Done')).toHaveText(['zulu']);
  });

  test('puts the card back also when the board cannot be reloaded', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'], Done: [] });
    await page.route('**/api/**', down);
    await drag(page, card(page, 'alpha'), list(page, 'Done'));
    await expect(page.getByRole('alert').filter({ hasText: 'It is not known whether the card was moved.' })).toBeVisible();
    await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
    await page.unroute('**/api/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });

  test('only in its answer claims no failure, and shows the card where the server has it', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'], Done: [] });
    await page.route('**/api/cards/*/move', loseAnswer);
    await drag(page, card(page, 'alpha'), list(page, 'Done'));
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether the card was moved. The server cannot be reached.',
    );
    await expect(cardsIn(page, 'Done')).toHaveText(['alpha']);
  });

  test('because the card is gone shows an error and reloads the board', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'], Done: [] });
    await page.route('**/api/cards/*/move', (route) => route.fulfill({ status: 404, json: { error: 'Not found' } }));
    const reloaded = page.waitForResponse(/\/api\/boards\/\d+$/);
    await drag(page, card(page, 'alpha'), list(page, 'Done'));
    await expect(page.getByRole('alert')).toHaveText('The card was not moved. Not found');
    await reloaded;
  });
});

test.describe('a session that has ended sends the user to the log-in screen', () => {
  /** Ends the session on the server, while the browser keeps its cookie. */
  async function endSession(page: Page) {
    const cookies = await page.context().cookies();
    expect((await page.request.post('/api/logout')).status()).toBe(204);
    await page.context().addCookies(cookies);
  }

  test('on a create', async ({ page }) => {
    await openBoard(page, { 'To do': [] });
    await endSession(page);
    await page.getByLabel('New card').fill('Write');
    await page.getByRole('button', { name: 'Add card' }).click();
    await expect(logInScreen(page)).toBeVisible();
    await expect(page.getByText('Your session has ended')).toBeVisible();
  });

  test('on a move', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'], Done: [] });
    await endSession(page);
    await drag(page, card(page, 'alpha'), list(page, 'Done'));
    await expect(logInScreen(page)).toBeVisible();
  });

  test('on opening a screen', async ({ page }) => {
    await openBoard(page, {});
    await endSession(page);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(logInScreen(page)).toBeVisible();
  });
});
