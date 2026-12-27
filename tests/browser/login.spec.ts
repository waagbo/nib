import type { Page, Route } from '@playwright/test';
import { createTestDatabase } from '../database.js';
import {
  addCard,
  addList,
  boardWithCards,
  card,
  createBoard,
  drag,
  expect,
  expectCards,
  fillSignUp,
  list,
  runServer,
  signUp,
  test,
} from './fixtures.js';

const loginHeading = (page: Page) => page.getByRole('heading', { name: 'Log in' });
const logOutButton = (page: Page) => page.getByRole('button', { name: 'Log out' });

async function fillLogin(page: Page, email: string, password = 'correct horse') {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
}

async function logIn(page: Page, email: string) {
  await fillLogin(page, email);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(logOutButton(page)).toBeVisible();
}

async function logOut(page: Page) {
  await logOutButton(page).click();
  await expect(loginHeading(page)).toBeVisible();
}

const notSaved = 'Not saved, because you were not logged in. Try again.';

/** Ends the session as logging out in another tab would: this page is not told. */
async function endSession(page: Page) {
  expect((await page.request.post('/api/logout')).status()).toBe(204);
}

/**
 * For 50 ms after a drop, dnd-kit clears every text selection, on a timer of its own. Text filled in
 * by a test within that time is lost; a person is never that fast. Needs `page.clock.install()`.
 */
const afterDrop = (page: Page) => page.clock.runFor(50);

/** A user who has signed up, and a page on the login screen. */
async function onLoginScreen(page: Page) {
  const email = await signUp(page);
  await logOut(page);
  return email;
}

/** Signs up another user from the login screen, in the same tab. */
async function signUpHere(page: Page, name: string) {
  await page.getByRole('button', { name: 'Sign up instead' }).click();
  await fillSignUp(page, name);
}

/** Answers which dialogs the browser shows from now on, and accepts or dismisses them. */
function dialogs(page: Page, accept: () => boolean) {
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void (accept() ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}

test.describe('without a session', () => {
  test('one can switch between sign up and log in, and typed text stays', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Name').fill('Ada');
    await page.getByRole('button', { name: 'Log in instead' }).click();
    await expect(loginHeading(page)).toBeVisible();
    await page.getByLabel('Email').fill('typed@example.com');
    await page.getByRole('button', { name: 'Sign up instead' }).click();
    await expect(page.getByLabel('Name')).toHaveValue('Ada');
    await page.getByRole('button', { name: 'Log in instead' }).click();
    await expect(page.getByLabel('Email')).toHaveValue('typed@example.com');
  });

  test('a wrong password is said, and the right one logs in, whatever the case of the email', async ({ page }) => {
    const email = await onLoginScreen(page);
    await fillLogin(page, email, 'wrong horse');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Wrong email or password.');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByLabel('Password')).toHaveValue('wrong horse');

    await page.getByLabel('Password').fill('correct horse');
    await page.getByLabel('Email').fill(email.toUpperCase());
    await page.getByLabel('Password').press('Enter');
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  });

  test('after too many failed logins, the screen says to try again later', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Log in instead' }).click();
    await fillLogin(page, `nobody-${Date.now()}@example.com`);
    for (let i = 0; i < 10; i++) {
      const answered = page.waitForResponse('**/api/login');
      await page.getByRole('button', { name: 'Log in' }).click();
      expect((await answered).status()).toBe(401);
    }
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Too many failed logins. Try again later.');
    await expect(page.getByLabel('Password')).toHaveValue('correct horse');
  });

  test('the login screen says while it is logging in, and when that failed', async ({ page }) => {
    const email = await onLoginScreen(page);
    let answer: ((route: Route) => Promise<void>) | undefined;
    let held: Route | undefined;
    await page.route('**/api/login', (route) => {
      held = route;
      answer = (each) => each.fulfill({ status: 503, json: { error: 'The database is not available.' } });
    });
    await fillLogin(page, email);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('button', { name: 'Logging in…' })).toBeDisabled();
    await expect.poll(() => !!held).toBe(true);
    await answer!(held!);
    await expect(page.getByRole('alert')).toHaveText('The database is not available.');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByLabel('Password')).toHaveValue('correct horse');

    await page.unrouteAll();
    await logIn(page, email);
  });

  test('a login that gets no answer says so after 10 seconds, and the text stays', async ({ page }) => {
    await page.clock.install();
    const email = await onLoginScreen(page);
    let asked = 0;
    await page.route('**/api/login', () => void asked++);
    await fillLogin(page, email);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect.poll(() => asked).toBe(1);
    await page.clock.fastForward(10_000);
    await expect(page.getByRole('alert')).toHaveText('The server did not answer in time.');
    await expect(page.getByLabel('Email')).toHaveValue(email);
    await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });
});

test.describe('logout', () => {
  test('the next user in the same tab sees none of the boards or typed text', async ({ page }) => {
    await boardWithCards(page);
    await page.getByLabel('List name').fill('Secret list');
    await list(page, 'Done').getByLabel('Card title').fill('Secret card');
    await page.getByRole('link', { name: 'My boards' }).click();
    await page.getByLabel('Board name').fill('Secret board');
    dialogs(page, () => true);
    await logOut(page);
    expect(new URL(page.url()).pathname).toBe('/');
    await expect(page.getByLabel('Email')).toHaveValue('');

    // Not even for a moment, while the new list of boards is on its way.
    let release: (() => Promise<void>) | undefined;
    await page.route('**/api/boards', (route) => void (release = () => route.fallback()));
    await signUpHere(page, 'Grace');
    await expect(page.getByRole('status')).toHaveText('Loading…');
    await expect(page.getByRole('link', { name: 'Work' })).toHaveCount(0);
    await expect.poll(() => !!release).toBe(true);
    await release!();
    await expect(page.getByText('You have no boards yet.')).toBeVisible();
    await expect(page.getByLabel('Board name')).toHaveValue('');
  });

  test('asks first when text would be lost, and not otherwise', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    let accept = false;
    const asked = dialogs(page, () => accept);
    await page.getByLabel('List name').fill('Unsaved');
    await logOutButton(page).click();
    await expect.poll(() => asked).toEqual(['You have unsaved changes. Log out and lose them?']);
    await expect(page.getByLabel('List name')).toHaveValue('Unsaved');
    expect((await page.request.get('/api/me')).status()).toBe(200);

    accept = true;
    await logOut(page);
    expect(asked).toHaveLength(2);
  });

  test('without unsaved text does not ask, and ends the session on the server', async ({ page }) => {
    await signUp(page);
    const asked = dialogs(page, () => true);
    await logOut(page);
    expect(asked).toEqual([]);
    expect((await page.request.get('/api/me')).status()).toBe(401);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sign up' })).toBeVisible();
  });

  test('that fails or gets no answer says so, and nothing is lost', async ({ page }) => {
    await page.clock.install();
    await signUp(page);
    await createBoard(page);
    await page.getByLabel('List name').fill('Kept');
    dialogs(page, () => true);

    let asked = 0;
    await page.route('**/api/logout', () => void asked++);
    await logOutButton(page).click();
    await expect(page.getByRole('button', { name: 'Logging out…' })).toBeDisabled();
    // Nothing more can be typed, which logging out would throw away.
    await expect(page.locator('main')).toHaveAttribute('inert', '');
    await expect.poll(() => asked).toBe(1);
    await page.clock.fastForward(10_000);
    await expect(page.getByRole('alert')).toHaveText('Could not log out. The server did not answer in time.');
    await expect(page.getByLabel('List name')).toHaveValue('Kept');
    await expect(page.locator('main')).not.toHaveAttribute('inert');

    await page.unrouteAll();
    await page.route('**/api/logout', (route) =>
      route.fulfill({ status: 503, json: { error: 'The database is not available.' } }),
    );
    await logOutButton(page).click();
    await expect(page.getByRole('alert')).toHaveText('Could not log out. The database is not available.');
    await expect(page.getByLabel('List name')).toHaveValue('Kept');

    await page.unrouteAll();
    await logOut(page);
  });

  test('keeps the login screen calm when a save is refused during it, and says so if it fails', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    dialogs(page, () => true);
    let save: Route | undefined;
    let logout: Route | undefined;
    await page.route('**/api/lists/*/cards', (route) => void (save = route));
    await page.route('**/api/logout', (route) => void (logout = route));
    const field = list(page, 'To do').getByLabel('Card title');
    await field.fill('Held');
    await field.press('Enter');
    await expect.poll(() => !!save).toBe(true);
    await logOutButton(page).click();
    await expect.poll(() => !!logout).toBe(true);

    await save!.fulfill({ status: 401, json: { error: 'You are not logged in.' } });
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(notSaved);
    await expect(loginHeading(page)).toHaveCount(0);
    await logout!.fulfill({ status: 503, json: { error: 'The database is not available.' } });
    await expect(page.getByRole('alert').filter({ hasText: 'log out' })).toBeVisible();
    await expect(field).toHaveValue('Held');
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(notSaved);

    await page.unrouteAll();
    await logOut(page);
    await expect(page.getByText('Your session has ended.')).toHaveCount(0);
  });

  test('after another tab logged another user in, leaves that user logged in', async ({ page }) => {
    await signUp(page);
    const otherTab = await page.context().newPage();
    await otherTab.goto('/');
    await logOut(otherTab);
    await signUpHere(otherTab, 'Grace');

    await logOut(page);
    await otherTab.reload();
    await expect(logOutButton(otherTab)).toBeVisible();
    await expect(otherTab.getByText('Grace')).toBeVisible();
    await otherTab.close();
  });

  test('with the server gone says so', async ({ page }) => {
    const db = await createTestDatabase();
    const server = await runServer(db.url);
    try {
      await signUp(page, 'Ada', server.url);
      await server.stop();
      await logOutButton(page).click();
      await expect(page.getByRole('alert').filter({ hasText: 'log out' })).toHaveText(
        'Could not log out. Could not reach the server.',
      );
    } finally {
      await server.stop();
      await db.drop();
    }
  });
});

test.describe('when the session ends while a screen is open', () => {
  /** A board with a list, typed text in two fields, and a session that has ended. */
  async function ended(page: Page) {
    const email = await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    await page.getByLabel('List name').fill('Later');
    await list(page, 'To do').getByLabel('Card title').fill('Unsaved card');
    await endSession(page);
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect(loginHeading(page)).toBeVisible();
    await expect(page.getByText('Your session has ended. Log in again.')).toBeVisible();
    return email;
  }

  test('the same user logs in and finds the text', async ({ page }) => {
    const email = await ended(page);
    await logIn(page, email);
    await expect(page.getByRole('heading', { name: 'Work' })).toBeVisible();
    await expect(page.getByLabel('List name')).toHaveValue('Later');
    await expect(list(page, 'To do').getByLabel('Card title')).toHaveValue('Unsaved card');
    await expect(page.getByRole('alert')).toHaveText(notSaved);
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expectCards(page, 'To do', ['Unsaved card']);
  });

  test('another user sees neither the text nor the boards', async ({ page }) => {
    await ended(page);
    await signUpHere(page, 'Grace');
    await expect(page.getByText('You have no boards yet.')).toBeVisible();
    await expect(page.getByLabel('Board name')).toHaveValue('');
    expect(new URL(page.url()).pathname).toBe('/');
    // Back to where the other one was: nothing of it is left.
    await page.goBack();
    await expect(page.getByLabel('List name')).toHaveCount(0);
    await expect(page.getByText('Unsaved card')).toHaveCount(0);
  });

  test('reading a screen asks for login too', async ({ page }) => {
    const email = await signUp(page);
    await createBoard(page);
    await endSession(page);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(loginHeading(page)).toBeVisible();
    await logIn(page, email);
    await expect(page.getByRole('link', { name: 'Work' })).toBeVisible();
  });

  test('a move puts the card back, and says so after login', async ({ page }) => {
    await page.clock.install();
    const email = await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    await addList(page, 'Done');
    await addCard(page, 'To do', 'A');
    await endSession(page);
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await expect(loginHeading(page)).toBeVisible();
    await afterDrop(page);
    await logIn(page, email);
    await expectCards(page, 'To do', ['A']);
    await expectCards(page, 'Done', []);
    await expect(page.getByRole('alert')).toContainText('The card could not be moved.');
  });

  test('moves still waiting are not sent for another user', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    let answer: (() => Promise<void>) | undefined;
    let sent = 0;
    await page.route('**/api/cards/*/move', (route) => {
      sent++;
      answer = () => route.fulfill({ status: 200, json: {} });
    });
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await drag(page, card(page, 'B'), card(page, 'A'));
    await expect.poll(() => sent).toBe(1);
    await endSession(page);
    await afterDrop(page);
    await page.getByLabel('List name').fill('x');
    await page.getByRole('button', { name: 'Add list' }).click();
    await signUpHere(page, 'Grace');

    const answered = page.waitForResponse('**/move');
    await answer!();
    await (await answered).finished();
    await expect(page.getByText('You have no boards yet.')).toBeVisible();
    expect(sent).toBe(1);
  });

  test('because another tab logged another user in, asks for login and saves nothing as them', async ({ page }) => {
    await signUp(page);
    await createBoard(page);
    await page.getByLabel('List name').fill('Mine');

    const otherTab = await page.context().newPage();
    await otherTab.goto('/');
    await logOut(otherTab);
    await signUpHere(otherTab, 'Grace');

    const answered = page.waitForResponse('**/lists');
    await page.getByRole('button', { name: 'Add list' }).click();
    expect((await answered).status()).toBe(401);
    await expect(loginHeading(page)).toBeVisible();
    await expect(page.getByText('Mine')).toHaveCount(0);
    await otherTab.close();
  });

  test('a late answer from before the login does not end the new session', async ({ page }) => {
    const email = await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    let answer: (() => Promise<void>) | undefined;
    await page.route('**/api/lists/*/cards', (route) => {
      answer = () => route.fulfill({ status: 401, json: { error: 'You are not logged in.' } });
    });
    await list(page, 'To do').getByLabel('Card title').fill('Held');
    await list(page, 'To do').getByRole('button', { name: 'Add card' }).click();
    await expect.poll(() => !!answer).toBe(true);
    await endSession(page);
    await page.getByRole('link', { name: 'My boards' }).click();
    await logIn(page, email);

    const answered = page.waitForResponse('**/cards');
    await answer!();
    await (await answered).finished();
    await page.getByRole('link', { name: 'Work' }).click();
    await expect(list(page, 'To do').getByRole('button', { name: 'Add card' })).toBeEnabled();
    await expect(list(page, 'To do').getByLabel('Card title')).toHaveValue('Held');
    await expect(list(page, 'To do').getByRole('alert')).toHaveText(notSaved);
    await expect(logOutButton(page)).toBeVisible();
  });
});

test('long words do not widen the page at 375 px', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await signUp(page, 'N'.repeat(100));
  expect(await wide()).toBe(false);
  await logOut(page);
  await page.getByLabel('Email').fill(`${'e'.repeat(100)}@example.com`);
  expect(await wide()).toBe(false);
});
