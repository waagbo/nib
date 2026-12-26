import type { Page, Route } from '@playwright/test';
import { createTestDatabase } from '../database.js';
import {
  addList,
  boardWithCards,
  card,
  createBoard,
  drag,
  expect,
  expectCards,
  list,
  runServer,
  signUp,
  test,
} from './fixtures.js';

/** Keeps matching requests waiting until released, then lets them through. */
async function hold(page: Page, path: string, method = 'GET') {
  const held: Route[] = [];
  let open = false;
  await page.route(`**${path}`, (route) => {
    if (route.request().method() !== method || open) return route.fallback();
    held.push(route);
  });
  return {
    get waiting() {
      return held.length;
    },
    async release() {
      open = true;
      for (const route of held.splice(0)) await route.fallback();
    },
  };
}

/** Answers matching requests with a server error until `mend` is called. */
async function breakRequests(page: Page, path: string, method = 'GET') {
  let broken = true;
  await page.route(`**${path}`, (route) => {
    if (!broken || route.request().method() !== method) return route.fallback();
    return route.fulfill({ status: 503, json: { error: 'The database is not available.' } });
  });
  return () => void (broken = false);
}

test.describe('each screen says when it is loading, empty or failed', () => {
  test('sign-up', async ({ page }) => {
    const slow = await hold(page, '/api/me');
    await page.goto('/');
    await expect(page.getByRole('status')).toHaveText('Loading…');
    await slow.release();
    await expect(page.getByRole('heading', { name: 'Sign up' })).toBeVisible();

    const mend = await breakRequests(page, '/api/me');
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('The database is not available.');
    mend();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Sign up' })).toBeVisible();
  });

  test('My boards', async ({ page }) => {
    const slow = await hold(page, '/api/boards');
    await page.goto('/');
    await page.getByLabel('Name').fill('Ada');
    await page.getByLabel('Email').fill(`states-${Date.now()}-${Math.random()}@example.com`);
    await page.getByLabel(/^Password/).fill('correct horse');
    await page.getByRole('button', { name: 'Sign up' }).click();
    await expect(page.getByRole('status')).toHaveText('Loading…');
    await slow.release();
    await expect(page.getByText('You have no boards yet.')).toBeVisible();

    const mend = await breakRequests(page, '/api/boards');
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('The database is not available.');
    await expect(page.getByText('You have no boards yet.')).toHaveCount(0);
    mend();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('You have no boards yet.')).toBeVisible();
  });

  test('board', async ({ page }) => {
    await signUp(page);
    const slow = await hold(page, '/api/boards/*');
    await page.getByLabel('Board name').fill('Work');
    await page.getByRole('button', { name: 'Create board' }).click();
    await page.getByRole('link', { name: 'Work' }).click();
    await expect(page.getByRole('status')).toHaveText('Loading…');
    await slow.release();
    await expect(page.getByText('No lists yet.')).toBeVisible();
    await addList(page, 'To do');
    await expect(list(page, 'To do').getByText('No cards yet.')).toBeVisible();

    const mend = await breakRequests(page, '/api/boards/*');
    await page.reload();
    await expect(page.getByRole('alert')).toContainText('The database is not available.');
    mend();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(list(page, 'To do')).toBeVisible();
  });
});

test.describe('a failed move', () => {
  test('shows the card where it was dropped while the answer is on its way, then puts it back', async ({ page }) => {
    await boardWithCards(page);
    let answer: (() => Promise<void>) | undefined;
    await page.route('**/api/cards/*/move', (route) => {
      answer = () => route.fulfill({ status: 500, json: { error: 'Something went wrong on the server.' } });
    });

    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expectCards(page, 'Done', ['A']);
    await expect.poll(() => !!answer).toBe(true);
    await answer!();

    await expect(page.getByRole('alert')).toHaveText('The card could not be moved. Something went wrong on the server.');
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    await expectCards(page, 'Done', []);
  });

  test('that the server refuses puts the card back', async ({ page }) => {
    await boardWithCards(page);
    await breakRequests(page, '/api/cards/*/move', 'POST');

    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect(page.getByRole('alert')).toHaveText('The card could not be moved. The database is not available.');
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    await expectCards(page, 'Done', []);
  });

  test('also undoes the moves made while it was on its way', async ({ page }) => {
    await boardWithCards(page);
    const answers: (() => Promise<void>)[] = [];
    await page.route('**/api/cards/*/move', (route) => {
      answers.push(() => route.fulfill({ status: 500, json: { error: 'Something went wrong on the server.' } }));
    });

    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await drag(page, card(page, 'B'), card(page, 'A'));
    await expectCards(page, 'Done', ['B', 'A']);
    // One at a time: the second waits for the first.
    expect(answers).toHaveLength(1);
    await answers[0]!();

    await expect(page.getByRole('alert')).toContainText('The card could not be moved.');
    await expectCards(page, 'To do', ['A', 'B', 'C']);
    await expectCards(page, 'Done', []);
    expect(answers).toHaveLength(1);
  });

  test('that gets no answer says so, and then shows what the server did', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    let done = false;
    // The server makes the move, but its answer never arrives.
    await page.route('**/api/cards/*/move', async (route) => {
      await route.fetch();
      done = true;
    });

    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect.poll(() => done).toBe(true);
    await page.clock.fastForward(10_000);

    await expect(page.getByRole('alert')).toHaveText('The card could not be moved. The server did not answer in time.');
    await expectCards(page, 'Done', ['A']);
    await expectCards(page, 'To do', ['B', 'C']);
  });

  test('because the server is gone puts the card back', async ({ page }) => {
    const db = await createTestDatabase();
    const server = await runServer(db.url);
    try {
      await page.goto(server.url);
      await page.getByLabel('Name').fill('Ada');
      await page.getByLabel('Email').fill('gone@example.com');
      await page.getByLabel(/^Password/).fill('correct horse');
      await page.getByRole('button', { name: 'Sign up' }).click();
      await createBoard(page);
      await addList(page, 'To do');
      await addList(page, 'Done');
      await list(page, 'To do').getByLabel('Card title').fill('A');
      await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
      await expectCards(page, 'To do', ['A']);
      await server.stop();

      await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
      await expect(page.getByText('The card could not be moved. Could not reach the server.')).toBeVisible();
      await expectCards(page, 'To do', ['A']);
      await expectCards(page, 'Done', []);

      await list(page, 'Done').getByLabel('Card title').fill('Kept');
      await list(page, 'Done').getByRole('button', { name: 'Add card' }).click();
      await expect(list(page, 'Done').getByRole('alert')).toHaveText('Could not reach the server.');
      await expect(list(page, 'Done').getByLabel('Card title')).toHaveValue('Kept');
    } finally {
      await server.stop();
      await db.drop();
    }
  });
});

test('a board that gets no answer says so', async ({ page }) => {
  await page.clock.install();
  await signUp(page);
  await createBoard(page);
  let asked = 0;
  await page.route('**/api/boards/*', () => void asked++);
  // Away and back, so the page and its clock stay.
  await page.getByRole('link', { name: 'My boards' }).click();
  await page.getByRole('link', { name: 'Work' }).click();
  await expect.poll(() => asked).toBe(1);
  await page.clock.fastForward(10_000);
  await expect(page.getByRole('alert')).toContainText('The server did not answer in time.');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});

test.describe('typed text', () => {
  test('stays when saving fails, on every form', async ({ page }) => {
    await page.goto('/');
    await breakRequests(page, '/api/signup', 'POST');
    await page.getByLabel('Name').fill('Ada');
    await page.getByRole('button', { name: 'Sign up' }).click();
    await expect(page.getByRole('alert')).toHaveText('The database is not available.');
    await expect(page.getByLabel('Name')).toHaveValue('Ada');
    await page.unrouteAll();

    await page.getByRole('button', { name: 'Sign up' }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter a valid email address.');
    await expect(page.getByLabel('Name')).toHaveValue('Ada');

    await signUp(page);
    await breakRequests(page, '/api/boards', 'POST');
    await page.getByLabel('Board name').fill('Work');
    await page.getByRole('button', { name: 'Create board' }).click();
    await expect(page.getByRole('alert')).toHaveText('The database is not available.');
    await expect(page.getByLabel('Board name')).toHaveValue('Work');
    await page.unrouteAll();
    await page.getByRole('button', { name: 'Create board' }).click();
    await page.getByRole('link', { name: 'Work' }).click();

    await breakRequests(page, '/api/boards/*/lists', 'POST');
    await page.getByLabel('List name').fill('To do');
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(page.getByRole('alert')).toHaveText('The database is not available.');
    await expect(page.getByLabel('List name')).toHaveValue('To do');
  });

  test('that gets no answer says so after 10 seconds and stays', async ({ page }) => {
    await page.clock.install();
    await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    let asked = 0;
    await page.route('**/api/lists/*/cards', () => void asked++);

    await list(page, 'To do').getByLabel('Card title').fill('Slow');
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect.poll(() => asked).toBe(1);
    await expect(list(page, 'To do').getByRole('button', { name: 'Adding…' })).toBeDisabled();
    await page.clock.fastForward(10_000);

    await expect(list(page, 'To do').getByRole('alert')).toHaveText('The server did not answer in time.');
    await expect(list(page, 'To do').getByLabel('Card title')).toHaveValue('Slow');
    await expect(list(page, 'To do').getByRole('button', { name: 'Add card' })).toBeEnabled();
  });

  test('during a save is not cleared with what was saved', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    const slow = await hold(page, '/api/lists/*/cards', 'POST');
    const field = list(page, 'To do').getByLabel('Card title');

    await field.fill('First');
    await field.press('Enter');
    await expect.poll(() => slow.waiting).toBe(1);
    await field.fill('Second');
    await slow.release();

    await expectCards(page, 'To do', ['First']);
    await expect(field).toHaveValue('Second');
  });

  test('is still there after leaving the screen, also when the save ends meanwhile', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    await addList(page, 'Done');
    const slow = await hold(page, '/api/lists/*/cards', 'POST');

    await list(page, 'To do').getByLabel('Card title').fill('Sent');
    await list(page, 'To do').getByLabel('Card title').press('Enter');
    await list(page, 'Done').getByLabel('Card title').fill('Draft');
    await expect.poll(() => slow.waiting).toBe(1);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    await slow.release();
    await page.getByRole('link', { name: 'Work' }).click();

    await expectCards(page, 'To do', ['Sent']);
    await expect(list(page, 'To do').getByLabel('Card title')).toHaveValue('');
    await expect(list(page, 'Done').getByLabel('Card title')).toHaveValue('Draft');
  });

  test('makes the browser ask before the page is reloaded or closed', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    const asked: string[] = [];
    page.on('dialog', (dialog) => {
      asked.push(dialog.type());
      void dialog.accept();
    });
    await page.reload();
    await expect(page.getByText('No lists yet.')).toBeVisible();
    expect(asked).toEqual([]);

    await page.getByLabel('List name').fill('Unsaved');
    await page.reload();
    await expect(page.getByText('No lists yet.')).toBeVisible();
    expect(asked).toEqual(['beforeunload']);
  });
});
