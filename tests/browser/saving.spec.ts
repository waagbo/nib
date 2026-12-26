import type { Page } from '@playwright/test';
import { createTestDatabase } from '../database.js';
import { databaseProxy } from '../api/proxy.js';
import {
  addCard,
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

/** A board with an empty list "To do". */
async function boardWithList(page: Page) {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
}

const cardField = (page: Page) => list(page, 'To do').getByLabel('Card title');
const addButton = (page: Page) => list(page, 'To do').getByRole('button', { name: /^Add/ });

/** Stops the page's clock, so that only `runFor` passes time in it. */
async function stopClock(page: Page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

test('a card whose saving was not confirmed by the database is shown, and adding it again makes no second one', async ({
  page,
}) => {
  const db = await createTestDatabase();
  const proxy = await databaseProxy(db.url);
  const server = await runServer(proxy.url);
  try {
    await signUp(page, 'Ada', server.url);
    await createBoard(page);
    await addList(page, 'To do');

    proxy.loseReplyTo('COMMIT');
    await cardField(page).fill('Once');
    await addButton(page).click();
    await expect(list(page, 'To do').getByRole('alert')).toContainText('database is not available');
    await expectCards(page, 'To do', ['Once']);
    await expect(cardField(page)).toHaveValue('Once');

    await addButton(page).click();
    await expect(cardField(page)).toHaveValue('');
    await page.reload();
    await expectCards(page, 'To do', ['Once']);
  } finally {
    await server.stop();
    await proxy.close();
    await db.drop();
  }
});

test.describe('after a save that failed', () => {
  /** The server saves what is sent, and the page is told it failed. Only the first time. */
  async function saveButReportFailure(page: Page, path: string) {
    let failed = false;
    await page.route(`**${path}`, async (route) => {
      if (route.request().method() !== 'POST' || failed) return route.fallback();
      failed = true;
      await route.fetch();
      await route.fulfill({ status: 503, json: { error: 'The database is not available.' } });
    });
  }

  test('a board and a list that were saved are shown, once, also after trying again', async ({ page }) => {
    await signUp(page);
    await saveButReportFailure(page, '/api/boards');
    await page.getByLabel('Board name').fill('Work');
    await page.getByRole('button', { name: 'Create board' }).click();
    await expect(page.getByRole('link', { name: 'Work' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Create board' }).click();
    await expect(page.getByLabel('Board name')).toHaveValue('');
    await expect(page.getByRole('link', { name: 'Work' })).toHaveCount(1);

    await page.getByRole('link', { name: 'Work' }).click();
    await saveButReportFailure(page, '/api/boards/*/lists');
    await page.getByLabel('List name').fill('To do');
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(page, 'To do')).toHaveCount(1);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(page.getByLabel('List name')).toHaveValue('');
    await expect(list(page, 'To do')).toHaveCount(1);
  });

  test('changed text is added as a card of its own', async ({ page }) => {
    await boardWithList(page);
    await saveButReportFailure(page, '/api/lists/*/cards');
    await cardField(page).fill('Frist');
    await addButton(page).click();
    await expectCards(page, 'To do', ['Frist']);
    await cardField(page).fill('First');
    await addButton(page).click();
    await expect(cardField(page)).toHaveValue('');
    await expectCards(page, 'To do', ['Frist', 'First']);
  });

  test('the same text typed afresh is added as a card of its own', async ({ page }) => {
    await boardWithList(page);
    await saveButReportFailure(page, '/api/lists/*/cards');
    await cardField(page).fill('Twice');
    await addButton(page).click();
    await expectCards(page, 'To do', ['Twice']);
    await cardField(page).fill('');
    await cardField(page).fill('Twice');
    await addButton(page).click();
    await expectCards(page, 'To do', ['Twice', 'Twice']);
  });

  test('a card that got no answer is read again and shown', async ({ page }) => {
    await page.clock.install();
    await boardWithList(page);
    let saved = false;
    await page.route('**/api/lists/*/cards', async (route) => {
      await route.fetch();
      saved = true;
    });
    await cardField(page).fill('Unheard');
    await addButton(page).click();
    await expect.poll(() => saved).toBe(true);
    await expectCards(page, 'To do', []);
    await page.clock.fastForward(10_000);
    await expectCards(page, 'To do', ['Unheard']);
    await expect(list(page, 'To do').getByRole('alert')).toHaveText('The server did not answer in time.');
  });
});

test('a card saved while the board is being read again stays on the screen', async ({ page }) => {
  await boardWithList(page);
  let release: (() => Promise<void>) | undefined;
  await page.route('**/api/boards/*', async (route) => {
    if (release) return route.fallback();
    // Read now, delivered later: by then it is out of date.
    const before = await route.fetch();
    release = () => route.fulfill({ response: before });
  });
  await page.getByRole('link', { name: 'My boards' }).click();
  await page.getByRole('link', { name: 'Work' }).click();
  await expect.poll(() => !!release).toBe(true);
  await addCard(page, 'To do', 'Meanwhile');

  const readAgain = page.waitForResponse((res) => /\/api\/boards\/[^/]+$/.test(res.url()));
  await release!();
  await (await readAgain).finished();
  await expect(list(page, 'To do').getByText('No cards yet.')).toHaveCount(0);
  await expectCards(page, 'To do', ['Meanwhile']);
});

test('an answer that cannot be read is reported, and the typed text stays', async ({ page }) => {
  await boardWithList(page);
  await page.route('**/api/lists/*/cards', (route) => route.fulfill({ status: 200, body: '<html>proxy page' }));
  await cardField(page).fill('Kept');
  await addButton(page).click();
  await expect(list(page, 'To do').getByRole('alert')).toHaveText('The server gave an answer that could not be read.');
  await expect(cardField(page)).toHaveValue('Kept');
});

test.describe('the 10 seconds the browser waits', () => {
  async function addHeld(page: Page) {
    await page.clock.install();
    await boardWithList(page);
    let answer: (() => Promise<void>) | undefined;
    await page.route('**/api/lists/*/cards', (route) => {
      answer = () => route.fallback();
    });
    await stopClock(page);
    await cardField(page).fill('Late');
    await addButton(page).click();
    await expect.poll(() => !!answer).toBe(true);
    return () => answer!();
  }

  test('an answer just before is accepted', async ({ page }) => {
    const answer = await addHeld(page);
    await page.clock.runFor(9_999);
    await expect(addButton(page)).toHaveText('Adding…');
    await answer();
    await expectCards(page, 'To do', ['Late']);
    await expect(cardField(page)).toHaveValue('');
    await expect(list(page, 'To do').getByRole('alert')).toHaveCount(0);
  });

  test('at 10 seconds it gives up', async ({ page }) => {
    await addHeld(page);
    await page.clock.runFor(10_000);
    await expect(list(page, 'To do').getByRole('alert')).toHaveText('The server did not answer in time.');
  });
});

test.describe('before the page is left', () => {
  /** Reloads, and answers which dialogs the browser showed first. */
  async function reload(page: Page) {
    const asked: string[] = [];
    const answer = (dialog: { type(): string; accept(): Promise<void> }) => {
      asked.push(dialog.type());
      void dialog.accept();
    };
    page.on('dialog', answer);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Work' })).toBeVisible();
    page.off('dialog', answer);
    return asked;
  }

  test('it asks while a move is not yet saved, and not once it is', async ({ page }) => {
    await boardWithCards(page);
    let held = false;
    await page.route('**/api/cards/*/move', () => void (held = true));
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect.poll(() => held).toBe(true);
    expect(await reload(page)).toEqual(['beforeunload']);
    expect(await reload(page)).toEqual([]);
  });

  test('it asks while a save is in progress, also when the field has been emptied', async ({ page }) => {
    await boardWithList(page);
    let held = false;
    await page.route('**/api/lists/*/cards', () => void (held = true));
    await cardField(page).fill('Sent');
    await addButton(page).click();
    await expect.poll(() => held).toBe(true);
    await cardField(page).fill('');
    expect(await reload(page)).toEqual(['beforeunload']);
  });
});

test.describe('the 5 pixels before a press becomes a drag', () => {
  test('5 pixels is still a click, 6 picks the card up', async ({ page }) => {
    await boardWithCards(page);
    const overlay = page.locator('div.card');
    await card(page, 'A').hover();
    const box = (await card(page, 'A').boundingBox())!;
    const [x, y] = [Math.round(box.x + 40), Math.round(box.y + box.height / 2)];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 5, y);
    // Give a drag that should not start the chance to show.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(overlay).toHaveCount(0);
    await page.mouse.move(x + 6, y);
    await expect(overlay).toHaveText('A');
    await page.mouse.up();
    await expectCards(page, 'To do', ['A', 'B', 'C']);
  });
});
