import type { Browser, Dialog, Page } from '@playwright/test';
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
  signUp,
  test,
} from './fixtures.js';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' });
const field = (page: Page, label: 'Title' | 'Description' | 'Due date' | 'Assignee') =>
  dialog(page).getByLabel(label, { exact: true });
const saveButton = (page: Page) => dialog(page).getByRole('button', { name: /^Sav/ });
const deleteButton = (page: Page) => dialog(page).getByRole('button', { name: /^Delet/ });
const closeButton = (page: Page) => dialog(page).getByRole('button', { name: 'Close' });
const due = (page: Page, title: string) => card(page, title).locator('.due');

/** Opens the card and waits until its window has read the board again. */
async function open(page: Page, title: string) {
  await card(page, title).click();
  await expect(field(page, 'Title')).toHaveValue(title);
  await expect(dialog(page).getByText('Loading…')).toHaveCount(0);
}

async function save(page: Page) {
  await saveButton(page).click();
  await expect(dialog(page).getByText('Saved.')).toBeVisible();
}

/** Answers every dialog of the browser the same way, and collects the questions. */
function answerDialogs(page: Page, accept: boolean) {
  const asked: string[] = [];
  const answer = (shown: Dialog) => {
    asked.push(shown.message() || shown.type());
    void (accept ? shown.accept() : shown.dismiss());
  };
  page.on('dialog', answer);
  return { asked, stop: () => void page.off('dialog', answer) };
}

/** What a reload asks first. The board must be there afterwards. */
async function reloadAsks(page: Page) {
  const dialogs = answerDialogs(page, true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Work' })).toBeVisible();
  dialogs.stop();
  return dialogs.asked;
}

/** Tries to reload, stays, and answers what was asked. */
async function reloadAsksOnly(page: Page) {
  const dialogs = answerDialogs(page, false);
  await page.evaluate(() => void setTimeout(() => location.reload()));
  await expect.poll(() => dialogs.asked.length).toBe(1);
  dialogs.stop();
  return dialogs.asked;
}

const changes = (page: Page) => {
  const sent: { method: string; body: unknown }[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') sent.push({ method: request.method(), body: request.postDataJSON() });
  });
  return sent;
};

test('a card is opened, edited field by field and still there after a reload', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  await expect(field(page, 'Description')).toHaveValue('');
  await expect(field(page, 'Due date')).toHaveValue('');
  await expect(field(page, 'Assignee')).toHaveValue('');
  await expect(saveButton(page)).toBeDisabled();

  const sent = changes(page);
  await field(page, 'Title').fill('Apple');
  await save(page);
  await field(page, 'Description').fill('Red\nand round');
  await save(page);
  await field(page, 'Due date').fill('2099-03-01');
  await save(page);
  const assignee = await field(page, 'Assignee').locator('option', { hasText: 'Ada' }).getAttribute('value');
  await field(page, 'Assignee').selectOption(assignee);
  await save(page);
  expect(sent.map((each) => each.body)).toEqual([
    { title: 'Apple' },
    { description: 'Red\nand round' },
    { dueDate: '2099-03-01' },
    { assigneeId: assignee },
  ]);

  await closeButton(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'Apple')).toHaveText('AppleDue 1 Mar 2099Ada');
  await page.reload();
  await expect(card(page, 'Apple')).toHaveText('AppleDue 1 Mar 2099Ada');
  await open(page, 'Apple');
  await expect(field(page, 'Description')).toHaveValue('Red\nand round');
  await expect(field(page, 'Due date')).toHaveValue('2099-03-01');
  await expect(field(page, 'Assignee')).toHaveValue(assignee!);

  // Emptied again.
  await field(page, 'Due date').fill('');
  await field(page, 'Assignee').selectOption('');
  await field(page, 'Description').fill('');
  await save(page);
  expect(sent.at(-1)!.body).toEqual({ dueDate: null, assigneeId: null, description: '' });
  await page.reload();
  await expect(card(page, 'Apple')).toHaveText('Apple');
});

test('the keyboard opens a card with Enter and closes it with Escape', async ({ page }) => {
  await boardWithCards(page);
  await card(page, 'B').focus();
  await page.keyboard.press('Enter');
  await expect(field(page, 'Title')).toHaveValue('B');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'B')).toBeFocused();
});

test('an empty title is refused and what was typed stays', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  await field(page, 'Title').fill('   ');
  await field(page, 'Description').fill('Kept');
  await saveButton(page).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved. Enter a title for the card.');
  await expect(field(page, 'Title')).toHaveValue('   ');
  await expect(field(page, 'Description')).toHaveValue('Kept');
});

test('a date typed only in part is not saved as no date', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  await field(page, 'Due date').fill('2099-03-01');
  await save(page);
  const sent = changes(page);
  await field(page, 'Title').fill('Changed');
  // Emptying one part of the date, as a person does before typing another.
  await field(page, 'Due date').focus();
  await page.keyboard.press('Delete');
  await saveButton(page).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Enter a whole date, or clear it.');
  expect(sent).toEqual([]);
});

/** Types a month and nothing else into the empty date field. */
async function typePartOfDate(page: Page) {
  await field(page, 'Due date').focus();
  await page.keyboard.type('03');
}

test.describe('a date typed only in part', () => {
  test('on a card without a date makes closing and reloading ask, and cannot be saved', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await typePartOfDate(page);
    const sent = changes(page);
    await saveButton(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Enter a whole date, or clear it.');
    expect(sent).toEqual([]);
    const no = answerDialogs(page, false);
    await closeButton(page).click();
    await expect.poll(() => no.asked).toEqual(['You have unsaved changes to this card. Close and lose them?']);
    no.stop();
    expect(await reloadAsks(page)).toEqual(['beforeunload']);
  });

  test('and cleared again is nothing to ask about', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await typePartOfDate(page);
    await expect(saveButton(page)).toBeEnabled();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Delete');
    await expect(saveButton(page)).toBeDisabled();
    expect(await reloadAsks(page)).toEqual([]);
  });

  test('never takes the saved date away, also after leaving with Back and returning', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await field(page, 'Due date').fill('2099-03-01');
    await save(page);
    await field(page, 'Due date').focus();
    await page.keyboard.press('Delete');
    await field(page, 'Title').fill('Apple');
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    await page.getByRole('link', { name: 'Work' }).click();
    await expect(field(page, 'Title')).toHaveValue('Apple');
    await expect(field(page, 'Due date')).toHaveValue('2099-03-01');
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'The date you had typed only in part was not kept. Check the due date.',
    );
    const sent = changes(page);
    await save(page);
    expect(sent.map((each) => each.body)).toEqual([{ title: 'Apple' }]);
  });
});

test('after a save that was not confirmed, the old value typed back is still sent', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  // Saved, the answer lost, and the board cannot be read, so the old title is still shown as saved.
  await page.route('**/api/cards/*', async (route) => {
    await route.fetch();
    await route.fulfill(unavailable);
  });
  await page.route('**/api/boards/*', (route) => route.fulfill(unavailable));
  await field(page, 'Title').fill('Other');
  await saveButton(page).click();
  await expect(dialog(page).getByRole('alert').first()).toBeVisible();
  await expect(saveButton(page)).toHaveText('Save');
  await field(page, 'Title').fill('A');
  await page.unroute('**/api/cards/*');
  await page.unroute('**/api/boards/*');
  const sent = changes(page);
  await save(page);
  expect(sent.map((each) => each.body)).toEqual([{ title: 'A' }]);
  await page.reload();
  await expectCards(page, 'To do', ['A', 'B', 'C']);
});

test.describe('a due date', () => {
  // Far from UTC on both sides: 14 hours ahead and 11 behind.
  test('is checked again when a tab that slept is looked at', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-03-01T12:00:00') });
    await boardWithCards(page);
    await open(page, 'A');
    await field(page, 'Due date').fill('2027-03-01');
    await save(page);
    await closeButton(page).click();
    await expect(due(page, 'A')).toHaveText('Due 1 Mar 2027');
    // The time passes without any timer going off, as in a computer that sleeps.
    await page.clock.setSystemTime(new Date('2027-03-02T09:00:00'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(due(page, 'A')).toHaveText('Overdue: 1 Mar 2027');
  });

  for (const timezoneId of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
    test.describe(`in ${timezoneId}`, () => {
      test.use({ timezoneId });

      test('is marked from the day after, in the viewer’s time', async ({ page }) => {
        await page.clock.install();
        await boardWithCards(page);
        // Half a minute before the viewer's midnight.
        const [today, yesterday] = await page.evaluate(() => {
          const day = (date: Date) => date.toLocaleDateString('sv-SE');
          const now = new Date();
          return [day(now), day(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))];
        });
        await page.clock.pauseAt(
          await page.evaluate(() => {
            const now = new Date();
            return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 30).getTime();
          }),
        );
        for (const [title, date] of [['A', yesterday], ['B', today]] as const) {
          await card(page, title).click();
          await field(page, 'Due date').fill(date!);
          await save(page);
          await closeButton(page).click();
        }
        await expect(due(page, 'A')).toContainText('Overdue: ');
        await expect(card(page, 'A')).toHaveClass(/overdue/);
        await expect(due(page, 'B')).toContainText('Due ');
        await expect(card(page, 'B')).not.toHaveClass(/overdue/);

        await page.clock.runFor(29_000);
        await expect(card(page, 'B')).not.toHaveClass(/overdue/);
        await page.clock.runFor(2_000);
        await expect(due(page, 'B')).toContainText('Overdue: ');
      });
    });
  }
});

test.describe('closing with unsaved text', () => {
  test('asks first, keeps the text on no, and gives it up on yes', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await field(page, 'Description').fill('Draft');
    const no = answerDialogs(page, false);
    await closeButton(page).click();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect.poll(() => no.asked.length).toBe(3);
    expect(no.asked[0]).toBe('You have unsaved changes to this card. Close and lose them?');
    await expect(field(page, 'Description')).toHaveValue('Draft');
    no.stop();

    answerDialogs(page, true);
    await closeButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await open(page, 'A');
    await expect(field(page, 'Description')).toHaveValue('');
  });

  test('does not ask when the field is back to what is saved', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await field(page, 'Title').fill('Other');
    await field(page, 'Title').fill('A');
    await expect(saveButton(page)).toBeDisabled();
    const dialogs = answerDialogs(page, false);
    await closeButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(dialogs.asked).toEqual([]);
  });

  test('makes a reload ask', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    expect(await reloadAsks(page)).toEqual([]);
    await open(page, 'A');
    await field(page, 'Title').fill('Draft');
    expect(await reloadAsks(page)).toEqual(['beforeunload']);
  });

  test('is kept when the board is left with Back, and logout asks', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await field(page, 'Title').fill('Draft');
    await page.goBack();
    await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    const no = answerDialogs(page, false);
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect.poll(() => no.asked).toEqual(['You have unsaved changes. Log out and lose them?']);
    await page.getByRole('link', { name: 'Work' }).click();
    await expect(field(page, 'Title')).toHaveValue('Draft');
  });
});

/** Holds back the answers to changes of cards, until `release`. */
async function holdSaves(page: Page, pattern = '**/api/cards/*') {
  const held: (() => Promise<void>)[] = [];
  await page.route(pattern, (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    held.push(() => route.fallback());
  });
  return {
    count: () => held.length,
    release: () => Promise.all(held.splice(0).map((answer) => answer())),
  };
}

const unavailable = { status: 503, json: { error: 'The database is not available.' } };

test.describe('a save that fails', () => {
  const failures = {
    'answered with an error': {
      arrange: (page: Page) =>
        page.route('**/api/cards/*', (route) => route.fulfill(unavailable)),
      message: 'Could not confirm that this was saved. The database is not available.',
    },
    'without a connection': {
      arrange: (page: Page) => page.route('**/api/cards/*', (route) => route.abort()),
      message: 'Could not confirm that this was saved. Could not reach the server.',
    },
  };
  for (const [how, { arrange, message }] of Object.entries(failures)) {
    test(`${how} keeps the text and says so, and can be tried again`, async ({ page }) => {
      await boardWithCards(page);
      await open(page, 'A');
      await arrange(page);
      await field(page, 'Title').fill('Kept');
      await saveButton(page).click();
      await expect(dialog(page).getByRole('alert')).toHaveText(message);
      await expect(field(page, 'Title')).toHaveValue('Kept');
      await page.unroute('**/api/cards/*');
      await save(page);
      await expect(dialog(page).getByRole('alert')).toHaveCount(0);
      await page.reload();
      await expectCards(page, 'To do', ['Kept', 'B', 'C']);
    });
  }

  test('for lack of an answer says so after 10 seconds', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    await open(page, 'A');
    const held = await holdSaves(page);
    await field(page, 'Title').fill('Late');
    await saveButton(page).click();
    await expect.poll(held.count).toBe(1);
    await expect(saveButton(page)).toHaveText('Saving…');
    await page.clock.fastForward(10_000);
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'Could not confirm that this was saved. The server did not answer in time.',
    );
    await expect(field(page, 'Title')).toHaveValue('Late');
  });

  test('after the window was closed is shown on the card, and the text is there', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    let fail: (() => Promise<void>) | undefined;
    await page.route('**/api/cards/*', (route) => {
      fail = () => route.fulfill(unavailable);
    });
    await field(page, 'Title').fill('Kept');
    await saveButton(page).click();
    await expect.poll(() => !!fail).toBe(true);
    const yes = answerDialogs(page, true);
    await closeButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(yes.asked).toEqual(['Your changes are still being saved. Close the card anyway?']);
    yes.stop();
    await fail!();
    await expect(card(page, 'A')).toContainText('Changes not saved');
    await card(page, 'A').click();
    await expect(field(page, 'Title')).toHaveValue('Kept');
  });

  test('because the session ended keeps the text for after logging in', async ({ page, context }) => {
    const email = await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    await addCard(page, 'To do', 'A');
    await open(page, 'A');
    await field(page, 'Description').fill('Kept');
    await context.clearCookies();
    await saveButton(page).click();
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel(/^Password/).fill('correct horse');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(field(page, 'Description')).toHaveValue('Kept');
    await expect(dialog(page).getByRole('alert')).toHaveText('Not saved, because you were not logged in. Try again.');
  });
});

test('a field set back while its new value is being saved is sent back', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  const held = await holdSaves(page);
  await field(page, 'Title').fill('Other');
  await saveButton(page).click();
  await expect.poll(held.count).toBe(1);
  await field(page, 'Title').fill('A');
  await held.release();
  await expect(saveButton(page)).toBeEnabled();
  await expect(field(page, 'Title')).toHaveValue('A');
  await page.unroute('**/api/cards/*');
  await save(page);
  await page.reload();
  await expectCards(page, 'To do', ['A', 'B', 'C']);
});

test('text not sent when the window was closed during a save is pointed out on the card', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  const held = await holdSaves(page);
  await field(page, 'Title').fill('Apple');
  await saveButton(page).click();
  await expect.poll(held.count).toBe(1);
  await field(page, 'Description').fill('Not sent');
  answerDialogs(page, true);
  await closeButton(page).click();
  await held.release();
  await expect(card(page, 'Apple')).toContainText('Changes not saved');
  await card(page, 'Apple').click();
  await expect(field(page, 'Description')).toHaveValue('Not sent');
});

test('text typed while a save is under way stays, and only it is sent next', async ({ page }) => {
  await boardWithCards(page);
  await open(page, 'A');
  const held = await holdSaves(page);
  const sent = changes(page);
  await field(page, 'Title').fill('First');
  await saveButton(page).click();
  await expect.poll(held.count).toBe(1);
  await field(page, 'Description').fill('Since');
  await held.release();
  await expect(saveButton(page)).toHaveText('Save');
  await expect(field(page, 'Title')).toHaveValue('First');
  await expect(field(page, 'Description')).toHaveValue('Since');
  await page.unroute('**/api/cards/*');
  await save(page);
  expect(sent.map((each) => each.body)).toEqual([{ title: 'First' }, { description: 'Since' }]);
});

/** A second tab of the same user on the same board, standing for "someone else, meanwhile". */
async function elsewhere(page: Page) {
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(list(other, 'To do')).toBeVisible();
  return other;
}

async function deleteCard(page: Page, title: string) {
  await card(page, title).click();
  const yes = answerDialogs(page, true);
  await deleteButton(page).click();
  await expect(card(page, title)).toHaveCount(0);
  await expect(dialog(page)).toHaveCount(0);
  yes.stop();
}

test.describe('a card changed elsewhere in the meantime', () => {
  test('deleted: a save says so, shows the text, and nothing warns once it is closed', async ({ page }) => {
    await boardWithCards(page);
    const other = await elsewhere(page);
    await open(page, 'A');
    await field(page, 'Description').fill('Mine');
    await deleteCard(other, 'A');
    await saveButton(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('This card has been deleted.');
    await expect(dialog(page).getByLabel('Your unsaved description')).toHaveValue('Mine');

    const yes = answerDialogs(page, true);
    await closeButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    yes.stop();
    expect(yes.asked).toEqual(['You have unsaved changes to this card. Close and lose them?']);
    await expectCards(page, 'To do', ['B', 'C']);
    expect(await reloadAsks(page)).toEqual([]);
  });

  test('deleted while a save is on its way, with the window closed: the board says so', async ({ page }) => {
    await boardWithCards(page);
    const other = await elsewhere(page);
    await open(page, 'A');
    const held = await holdSaves(page);
    await field(page, 'Description').fill('Mine');
    await saveButton(page).click();
    await expect.poll(held.count).toBe(1);
    const yes = answerDialogs(page, true);
    await closeButton(page).click();
    yes.stop();
    await deleteCard(other, 'A');
    await held.release();

    await expect(page.getByRole('alert')).toContainText(
      'The card “A” has been deleted, so your changes to it were not saved.',
    );
    expect(await reloadAsksOnly(page)).toEqual(['beforeunload']);
    await page.getByRole('button', { name: 'Show my changes' }).click();
    await expect(dialog(page).getByLabel('Your unsaved description')).toHaveValue('Mine');
    answerDialogs(page, true);
    await closeButton(page).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('deleted: opening it says so', async ({ page }) => {
    await boardWithCards(page);
    await deleteCard(await elsewhere(page), 'A');
    await card(page, 'A').click();
    await expect(dialog(page).getByRole('alert')).toHaveText('This card has been deleted.');
  });

  test('moved: the window says where it is now, and saving keeps it there', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const other = await elsewhere(page);
    await open(page, 'A');
    const moved = other.waitForResponse((res) => res.url().endsWith('/move'));
    await drag(other, card(other, 'A'), list(other, 'Done').locator('ul'));
    await moved;
    await field(page, 'Title').fill('Apple');
    await save(page);
    await expect(dialog(page).getByRole('alert')).toHaveText('This card has been moved to the list “Done”.');
    await closeButton(page).click();
    await expectCards(page, 'To do', ['B', 'C']);
    await expectCards(page, 'Done', ['Apple']);
  });

  test('the assignee removed: the save is refused and the members are shown as they are', async ({
    page,
    browser,
  }) => {
    await boardWithCards(page);
    const email = await another(browser);
    await invite(page, email);
    await open(page, 'A');
    const bob = await field(page, 'Assignee').locator('option', { hasText: 'Bob' }).getAttribute('value');
    await field(page, 'Assignee').selectOption(bob);
    const other = await elsewhere(page);
    answerDialogs(other, true);
    await other.getByRole('button', { name: 'Remove Bob' }).click();
    await expect(other.getByRole('button', { name: 'Remove Bob' })).toHaveCount(0);
    await saveButton(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Not saved. That user is not a member of this board.');
    await expect(field(page, 'Assignee').locator('option:checked')).toHaveText('No longer a member');
    await expect(field(page, 'Assignee').locator('option')).toHaveCount(3);
  });
});

async function another(browser: Browser) {
  const page = await (await browser.newContext()).newPage();
  return signUp(page, 'Bob');
}

async function invite(page: Page, email: string) {
  await page.getByLabel('Email of a user').fill(email);
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByRole('button', { name: 'Remove Bob' })).toBeVisible();
}

test.describe('deleting a card', () => {
  test('asks first, and the others close up', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'B');
    const sent = changes(page);
    const no = answerDialogs(page, false);
    await deleteButton(page).click();
    await expect.poll(() => no.asked).toEqual(['Delete the card “B”? This cannot be undone.']);
    no.stop();
    await expect(deleteButton(page)).toHaveText('Delete card');
    expect(sent).toEqual([]);

    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expectCards(page, 'To do', ['A', 'C']);
    await page.reload();
    await expectCards(page, 'To do', ['A', 'C']);
  });

  test('waits for a move not yet saved', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    const held = await holdSaves(page, '**/api/cards/*/move');
    const sent = changes(page);
    await drag(page, card(page, 'A'), list(page, 'Done').locator('ul'));
    await afterDrop(page);
    await expect.poll(held.count).toBe(1);
    await card(page, 'A').click();
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(deleteButton(page)).toHaveText('Deleting…');
    expect(sent.map((each) => each.method)).toEqual(['POST']);
    await held.release();
    await expect(dialog(page)).toHaveCount(0);
    expect(sent.map((each) => each.method)).toEqual(['POST', 'DELETE']);
    await page.reload();
    await expectCards(page, 'To do', ['B', 'C']);
    await expectCards(page, 'Done', []);
  });

  test('waits for a save not yet answered', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    const held = await holdSaves(page);
    const sent = changes(page);
    await field(page, 'Title').fill('Apple');
    await saveButton(page).click();
    await expect.poll(held.count).toBe(1);
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(deleteButton(page)).toHaveText('Deleting…');
    expect(sent.map((each) => each.method)).toEqual(['PATCH']);
    await held.release();
    await expect.poll(held.count).toBe(1);
    expect(sent.map((each) => each.method)).toEqual(['PATCH', 'DELETE']);
    await held.release();
    await expect(dialog(page)).toHaveCount(0);
    await expectCards(page, 'To do', ['B', 'C']);
  });

  test('that timed out is not said to have failed', async ({ page }) => {
    await page.clock.install();
    await boardWithCards(page);
    await open(page, 'A');
    const held = await holdSaves(page);
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect.poll(held.count).toBe(1);
    await page.clock.fastForward(10_000);
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'Could not confirm that “A” was deleted. The server did not answer in time.',
    );
  });

  test('under way makes reload and logout ask', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    const held = await holdSaves(page);
    const yes = answerDialogs(page, true);
    await deleteButton(page).click();
    await expect.poll(held.count).toBe(1);
    await closeButton(page).click();
    yes.stop();
    expect(await reloadAsksOnly(page)).toEqual(['beforeunload']);
    const no = answerDialogs(page, false);
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect.poll(() => no.asked).toEqual(['You have unsaved changes. Log out and lose them?']);
  });

  test('still waiting for a save at logout is never sent', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    const held = await holdSaves(page);
    const sent = changes(page);
    await field(page, 'Title').fill('Apple');
    await saveButton(page).click();
    await expect.poll(held.count).toBe(1);
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(deleteButton(page)).toHaveText('Deleting…');
    await closeButton(page).click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    const answered = page.waitForResponse((res) => res.request().method() === 'PATCH');
    await held.release();
    await (await answered).finished();
    // What waited for that answer has had its turn once the page has drawn twice.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(sent.map((each) => each.method)).toEqual(['PATCH', 'POST']);
  });

  test('answered 401 says so after logging in, and can be done then', async ({ page, context }) => {
    const email = await signUp(page);
    await createBoard(page);
    await addList(page, 'To do');
    await addCard(page, 'To do', 'A');
    await open(page, 'A');
    await context.clearCookies();
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel(/^Password/).fill('correct horse');
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText(
      '“A” was not deleted, because you were not logged in. Try again.',
    );
    await deleteButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expectCards(page, 'To do', []);
  });

  test('that fails says so, in the window or else on the board', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    let fail: (() => Promise<void>) | undefined;
    await page.route('**/api/cards/*', (route) => {
      fail = () => route.fulfill(unavailable);
    });
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect.poll(() => !!fail).toBe(true);
    await fail!();
    const message = 'Could not confirm that “A” was deleted. The database is not available.';
    await expect(dialog(page).getByRole('alert')).toHaveText(message);
    await closeButton(page).click();
    await expect(page.getByRole('alert')).toHaveText(message);
    await expectCards(page, 'To do', ['A', 'B', 'C']);
  });

  test('that was done although the answer was lost is shown as done', async ({ page }) => {
    await boardWithCards(page);
    await open(page, 'A');
    await page.route('**/api/cards/*', async (route) => {
      await route.fetch();
      await route.fulfill(unavailable);
    });
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('This card has been deleted.');
    await closeButton(page).click();
    await expectCards(page, 'To do', ['B', 'C']);
  });

  test('already deleted elsewhere does no harm', async ({ page }) => {
    await boardWithCards(page);
    const other = await elsewhere(page);
    await open(page, 'A');
    await deleteCard(other, 'A');
    answerDialogs(page, true);
    await deleteButton(page).click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expectCards(page, 'To do', ['B', 'C']);
  });
});

test('the window says when the board cannot be read again, and reads it on request', async ({ page }) => {
  await boardWithCards(page);
  await page.route('**/api/boards/*', (route) => route.fulfill(unavailable));
  await card(page, 'A').click();
  await expect(dialog(page).getByRole('alert')).toContainText('The database is not available.');
  await expect(field(page, 'Title')).toHaveValue('A');
  await page.unroute('**/api/boards/*');
  await dialog(page).getByRole('button', { name: 'Try again' }).click();
  await expect(dialog(page).getByRole('alert')).toHaveCount(0);
});

for (const width of [375, 1280]) {
  test(`long words do not widen the page at ${width} px`, async ({ page }) => {
    const long = 'x'.repeat(100);
    await page.setViewportSize({ width, height: 800 });
    await signUp(page, long);
    await createBoard(page, long);
    await addList(page, long);
    await addCard(page, long, long);
    await card(page, long).click();
    await field(page, 'Description').fill(long);
    const self = await field(page, 'Assignee').locator('option').last().getAttribute('value');
    await field(page, 'Assignee').selectOption(self);
    await field(page, 'Due date').fill('2000-01-01');
    await save(page);
    const fits = () =>
      page.evaluate(() =>
        [document.documentElement, document.querySelector('dialog') ?? document.documentElement].every(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      );
    expect(await fits()).toBe(true);
    await closeButton(page).click();
    expect(await fits()).toBe(true);
  });
}
