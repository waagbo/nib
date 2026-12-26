import { expect, test, type Page, type Route } from '@playwright/test';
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

const CARD = '**/api/cards/*';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' });
const field = (page: Page, label: string) => dialog(page).getByLabel(label, { exact: true });
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name, exact: true });
const openCard = async (page: Page, title: string) => {
  await card(page, title).getByRole('button').click();
  await expect(dialog(page)).toBeVisible();
};
const patch = async (page: Page, id: number, data: object) =>
  expect((await page.request.patch(`/api/cards/${id}`, { data })).status()).toBe(200);
const remove = async (page: Page, id: number) =>
  expect((await page.request.delete(`/api/cards/${id}`)).status()).toBe(204);

/** Fails the test if anything is asked from now on. */
const expectNoQuestion = (page: Page) =>
  page.on('dialog', (question) => {
    throw new Error(`Unexpected question: ${question.message()}`);
  });

test('every field of a card can be changed and cleared, and the card shows them', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'] });
  await openCard(page, 'alpha');
  await expect(field(page, 'Title')).toHaveValue('alpha');
  await expect(field(page, 'Description')).toHaveValue('');
  await expect(field(page, 'Due date')).toHaveValue('');
  await expect(field(page, 'Assignee').locator('option:checked')).toHaveText('Nobody');
  await expect(button(page, 'Save')).toBeDisabled();

  await field(page, 'Title').fill('Write the notes');
  await field(page, 'Description').fill('For the <b>release</b>\nsecond line');
  await field(page, 'Due date').fill('2999-03-01');
  await field(page, 'Assignee').selectOption({ label: await field(page, 'Assignee').locator('option').nth(1).innerText() });
  await button(page, 'Save').click();
  await expect(dialog(page)).toHaveCount(0);
  const shown = card(page, 'Write the notes');
  await expect(shown).toContainText('Mar 1, 2999');
  await expect(shown).toContainText('Ada');
  await expect(shown).not.toContainText('Overdue');

  await page.reload();
  await openCard(page, 'Write the notes');
  await expect(field(page, 'Description')).toHaveValue('For the <b>release</b>\nsecond line');
  await expect(field(page, 'Due date')).toHaveValue('2999-03-01');
  await expect(field(page, 'Assignee').locator('option:checked')).toContainText('Ada');

  await field(page, 'Description').fill('');
  await button(page, 'Clear date').click();
  await field(page, 'Assignee').selectOption({ label: 'Nobody' });
  await button(page, 'Save').click();
  await expect(dialog(page)).toHaveCount(0);
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['Write the notes']);
  await openCard(page, 'Write the notes');
  await expect(field(page, 'Description')).toHaveValue('');
  await expect(field(page, 'Due date')).toHaveValue('');
});

test.describe('a due date', () => {
  // Thirteen hours ahead of UTC, so that the viewer's day is not the day in UTC.
  test.use({ timezoneId: 'Pacific/Auckland' });

  test("is marked as overdue from the day after it, by the viewer's clock", async ({ page }) => {
    // 23:59 on 1 March for the viewer.
    await page.clock.install({ time: new Date('2027-03-01T10:59:00Z') });
    const { cardIds } = await openBoard(page, { 'To do': ['today', 'yesterday'] });
    await patch(page, cardIds.today!, { dueDate: '2027-03-01' });
    await patch(page, cardIds.yesterday!, { dueDate: '2027-02-28' });
    await page.reload();
    await expect(card(page, 'yesterday')).toContainText('Overdue');
    await expect(card(page, 'today')).toContainText('Mar 1, 2027');
    await expect(card(page, 'today')).not.toContainText('Overdue');
    // Midnight passes while the board is open.
    await page.clock.fastForward('02:00');
    await expect(card(page, 'today')).toContainText('Overdue');
  });
});

test('a card opens with Enter, and not by being dragged', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha', 'bravo'], Done: [] });
  await moveByDrag(page, card(page, 'alpha'), list(page, 'Done'));
  await expect(cardsIn(page, 'Done')).toHaveText(['alpha']);
  await expect(dialog(page)).toHaveCount(0);
  // Dropped where it was.
  await drag(page, card(page, 'bravo'), card(page, 'bravo'), 12);
  await expect(dialog(page)).toHaveCount(0);

  // The dropped card still glides to its place, and takes no key until it is there.
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  await card(page, 'bravo').getByRole('button').press('Enter');
  await expect(field(page, 'Title')).toHaveValue('bravo');
});

test.describe('closing a card', () => {
  test('without changes does not ask', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    expectNoQuestion(page);
    await openCard(page, 'alpha');
    await button(page, 'Close').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(card(page, 'alpha').getByRole('button')).toBeFocused();
    await openCard(page, 'alpha');
    // Typed and taken back again.
    await field(page, 'Title').fill('beta');
    await field(page, 'Title').fill('alpha');
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
  });

  test('by leaving the page with unsaved changes asks first', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('unsaved');
    const question = new Promise<string>((resolve) =>
      page.once('dialog', (asked) => {
        resolve(asked.type());
        void asked.dismiss();
      }),
    );
    await page.evaluate(() => setTimeout(() => location.reload()));
    expect(await question).toBe('beforeunload');
    await expect(field(page, 'Title')).toHaveValue('unsaved');
  });

  test('by the forward button with unsaved changes asks first', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await page.getByRole('link', { name: 'My boards' }).click();
    await page.getByRole('link', { name: 'Work' }).click();
    await page.getByRole('link', { name: 'My boards' }).click();
    await page.evaluate(() => history.back());
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('unsaved');
    const question = answerNextQuestion(page, 'no');
    await page.evaluate(() => history.forward());
    expect(await question).toContain('unsaved changes');
    await expect(page).toHaveURL(/\/boards\/\d+$/);
    await expect(field(page, 'Title')).toHaveValue('unsaved');
  });

  test('with unsaved changes asks first', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    // Come from My boards, so that the back button stays in the app.
    await page.getByRole('link', { name: 'My boards' }).click();
    await page.getByRole('link', { name: 'Work' }).click();
    await openCard(page, 'alpha');
    await field(page, 'Description').fill('unsaved');
    for (const close of [
      () => button(page, 'Close').click(),
      () => page.keyboard.press('Escape'),
      // A browser may close a dialog by itself when Escape is pressed twice.
      () => page.keyboard.press('Escape'),
      () => page.evaluate(() => history.back()),
    ]) {
      const question = answerNextQuestion(page, 'no');
      await close();
      expect(await question).toContain('unsaved changes');
      await expect(field(page, 'Description')).toHaveValue('unsaved');
    }
    await expect(page).toHaveURL(/\/boards\/\d+$/);

    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Close').click();
    await question;
    await expect(dialog(page)).toHaveCount(0);
    await openCard(page, 'alpha');
    await expect(field(page, 'Description')).toHaveValue('');
  });
});

test('the user is asked before a card is deleted', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha', 'bravo'] });
  await openCard(page, 'alpha');
  let question = answerNextQuestion(page, 'no');
  await button(page, 'Delete card').click();
  expect(await question).toContain('Delete the card “alpha”?');
  await expect(dialog(page)).toBeVisible();

  question = answerNextQuestion(page, 'yes');
  await button(page, 'Delete card').click();
  await question;
  await expect(dialog(page)).toHaveCount(0);
  await expect(cardsIn(page, 'To do')).toHaveText(['bravo']);
  await page.reload();
  await expect(cardsIn(page, 'To do')).toHaveText(['bravo']);
});

test.describe('a save that fails keeps the unsaved text', () => {
  test('and says why', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    const error = dialog(page).getByRole('alert');

    await field(page, 'Title').fill(' ');
    await button(page, 'Save').click();
    await expect(error).toHaveText('The card was not saved. Title is empty');

    await field(page, 'Title').fill('beta');
    await field(page, 'Description').fill('d'.repeat(10_001));
    await button(page, 'Save').click();
    await expect(error).toHaveText('The card was not saved. Description has more than 10000 characters');
    await expect(field(page, 'Description')).toHaveValue('d'.repeat(10_001));
    await field(page, 'Description').fill('kept');

    await page.route(CARD, down);
    await button(page, 'Save').click();
    await expect(error).toHaveText('It is not known whether the card was saved. The database cannot be reached.');
    await expect(field(page, 'Title')).toHaveValue('beta');
    await expect(field(page, 'Description')).toHaveValue('kept');
    await expect(button(page, 'Save')).toBeEnabled();
  });

  test('also when the board is loaded again, which brings what others changed', async ({ page }) => {
    const { cardIds } = await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('mine');
    await patch(page, cardIds.alpha!, { title: 'theirs', description: 'their text' });
    await page.route(CARD, down);
    await button(page, 'Save').click();
    await expect(field(page, 'Description')).toHaveValue('their text');
    await expect(field(page, 'Title')).toHaveValue('mine');
    await expect(card(page, 'theirs')).toBeAttached();
  });

  /** Has the board loaded again, by a save that fails. */
  async function loadAgain(page: Page) {
    await page.route(CARD, down);
    const reloaded = page.waitForResponse(/\/api\/boards\/\d+$/);
    await button(page, 'Save').click();
    await reloaded;
    await page.unroute(CARD);
  }

  test('and a field that was typed and taken back is not saved over what others changed', async ({ page }) => {
    const { cardIds } = await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('beta');
    await field(page, 'Title').fill('alpha');
    await field(page, 'Description').fill('mine');
    await patch(page, cardIds.alpha!, { title: 'theirs' });
    await loadAgain(page);
    await expect(field(page, 'Title')).toHaveValue('theirs');
    await button(page, 'Save').click();
    await expect(dialog(page)).toHaveCount(0);
    await page.reload();
    await expect(cardsIn(page, 'To do')).toHaveText(['theirs']);
  });

  test('and a field that others changed to what was typed follows them from then on', async ({ page }) => {
    const { cardIds } = await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('same');
    await field(page, 'Description').fill('mine');
    await patch(page, cardIds.alpha!, { title: 'same' });
    await loadAgain(page);
    await expect(card(page, 'same')).toBeAttached();
    await patch(page, cardIds.alpha!, { title: 'later' });
    await loadAgain(page);
    await expect(field(page, 'Title')).toHaveValue('later');
    await expect(field(page, 'Description')).toHaveValue('mine');
  });

  test('and offers to load the board again when that failed too', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('beta');
    await page.route('**/api/**', down);
    await button(page, 'Save').click();
    await expect(button(page, 'Try again')).toBeVisible();
    await page.unroute('**/api/**');
    await button(page, 'Try again').click();
    await expect(button(page, 'Try again')).toHaveCount(0);
    await expect(field(page, 'Title')).toHaveValue('beta');
  });

  test('and a save sends only what was changed', async ({ page }) => {
    const { cardIds } = await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('mine');
    await patch(page, cardIds.alpha!, { description: 'their text' });
    await button(page, 'Save').click();
    await expect(dialog(page)).toHaveCount(0);
    await openCard(page, 'mine');
    await expect(field(page, 'Description')).toHaveValue('their text');
  });

  test('when its answer is lost, though the server saved it', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('beta');
    await page.route(CARD, loseAnswer);
    await button(page, 'Save').click();
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'It is not known whether the card was saved. The server cannot be reached.',
    );
    await expect(field(page, 'Title')).toHaveValue('beta');
    await expect(card(page, 'beta')).toBeAttached();
  });

  test('when the assignee has been removed meanwhile', async ({ page, browser }) => {
    const { id } = await openBoard(page, { 'To do': ['alpha'] });
    const grace = await otherUser(browser);
    const added = await post(page, `/api/boards/${id}/members`, { email: grace.email });
    await page.reload();
    await openCard(page, 'alpha');
    await field(page, 'Description').fill('kept');
    await field(page, 'Assignee').selectOption(String(added.id));
    expect((await page.request.delete(`/api/boards/${id}/members/${added.id}`)).status()).toBe(204);
    await button(page, 'Save').click();
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'The card was not saved. The assignee is not a member of this board',
    );
    await expect(field(page, 'Assignee').locator('option:checked')).toHaveText('No longer a member');
    await expect(member(page, 'Grace')).toHaveCount(0);
    await expect(field(page, 'Description')).toHaveValue('kept');
    await field(page, 'Assignee').selectOption({ label: 'Nobody' });
    await button(page, 'Save').click();
    await expect(dialog(page)).toHaveCount(0);
    await grace.close();
  });
});

test.describe('a card that someone else has deleted', () => {
  test('gives a message on save, keeps the text, and the board is reloaded', async ({ page }) => {
    const { cardIds } = await openBoard(page, { 'To do': ['alpha', 'bravo'] });
    await openCard(page, 'alpha');
    await field(page, 'Description').fill('typed');
    await remove(page, cardIds.alpha!);
    await button(page, 'Save').click();
    await expect(dialog(page).getByRole('alert')).toHaveText('This card has been deleted.');
    await expect(field(page, 'Description')).toHaveValue('typed');
    await expect(button(page, 'Save')).toBeDisabled();
    await expect(button(page, 'Delete card')).toBeDisabled();
    await expect(page.locator('.card')).toHaveText(['bravo']);

    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Close').click();
    await question;
    await expect(dialog(page)).toHaveCount(0);
  });

  test('gives a message on delete, and the board is reloaded', async ({ page }) => {
    const { cardIds } = await openBoard(page, { 'To do': ['alpha', 'bravo'] });
    await openCard(page, 'alpha');
    await remove(page, cardIds.alpha!);
    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Delete card').click();
    await question;
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveText('The card “alpha” had already been deleted.');
    await expect(cardsIn(page, 'To do')).toHaveText(['bravo']);
  });
});

test.describe('a delete that fails', () => {
  test('says that the outcome is not known', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await page.route(CARD, down);
    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Delete card').click();
    await question;
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'It is not known whether the card was deleted. The database cannot be reached.',
    );
    await expect(button(page, 'Delete card')).toBeEnabled();
  });

  test('only in its answer shows that the card is gone', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await page.route(CARD, loseAnswer);
    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Delete card').click();
    await question;
    await expect(dialog(page).getByRole('alert')).toHaveText('This card has been deleted.');
    await expect(page.locator('.card')).toHaveCount(0);
  });
});

test.describe('a change of a card that gets no answer for 10 seconds', () => {
  const never = () => new Promise<void>(() => {});

  test('on save keeps the text, and does not claim a failure', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('beta');
    await page.route(CARD, never);
    const started = Date.now();
    await button(page, 'Save').click();
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'It is not known whether the card was saved. The server did not answer in time.',
      { timeout: 15_000 },
    );
    expect(Date.now() - started).toBeGreaterThanOrEqual(9_900);
    await expect(field(page, 'Title')).toHaveValue('beta');
    await expect(button(page, 'Save')).toBeEnabled();
  });

  test('on delete does not claim a failure', async ({ page }) => {
    await openBoard(page, { 'To do': ['alpha'] });
    await openCard(page, 'alpha');
    await page.route(CARD, never);
    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Delete card').click();
    await question;
    await expect(dialog(page).getByRole('alert')).toHaveText(
      'It is not known whether the card was deleted. The server did not answer in time.',
      { timeout: 15_000 },
    );
    await expect(button(page, 'Delete card')).toBeEnabled();
  });
});

test('a delete that fails after the user has left the board is reported where they are', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'] });
  await openCard(page, 'alpha');
  const release = await holdBack(page, CARD, down);
  let question = answerNextQuestion(page, 'yes');
  await button(page, 'Delete card').click();
  await question;
  question = answerNextQuestion(page, 'yes');
  await button(page, 'Close').click();
  await question;
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByRole('link', { name: 'Work' })).toBeVisible();
  release();
  await expect(page.getByRole('alert')).toHaveText(
    'It is not known whether the card “alpha” was deleted. The database cannot be reached.',
  );
  await expect(page).toHaveURL('/');
});

test('a delete by a user who has been removed from the board sends them to My boards', async ({ page, browser }) => {
  const { id } = await openBoard(page, { 'To do': ['alpha'] });
  const grace = await otherUser(browser);
  const added = await post(page, `/api/boards/${id}/members`, { email: grace.email });
  await grace.page.goto(`/boards/${id}`);
  await openCard(grace.page, 'alpha');
  expect((await page.request.delete(`/api/boards/${id}/members/${added.id}`)).status()).toBe(204);
  const question = answerNextQuestion(grace.page, 'yes');
  await button(grace.page, 'Delete card').click();
  await question;
  // Only after the redirect: until then, the board says what else it found.
  await expect(grace.page).toHaveURL('/');
  await expect(grace.page.getByRole('alert')).toHaveText('The board “Work” has been deleted, or you no longer have access to it.');
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
  await grace.close();
});

test('a delete that fails after the card was closed is reported on the board', async ({ page }) => {
  await openBoard(page, { 'To do': ['alpha'] });
  await openCard(page, 'alpha');
  const release = await holdBack(page, CARD, down);
  let question = answerNextQuestion(page, 'yes');
  await button(page, 'Delete card').click();
  await question;
  await expect(button(page, 'Deleting…')).toBeDisabled();
  question = answerNextQuestion(page, 'yes');
  await button(page, 'Close').click();
  expect(await question).toContain('still being deleted');
  release();
  await expect(page.getByRole('alert')).toHaveText(
    'It is not known whether the card “alpha” was deleted. The database cannot be reached.',
  );
  await expect(cardsIn(page, 'To do')).toHaveText(['alpha']);
});

test('a save by a user who has been removed from the board sends them to My boards', async ({ page, browser }) => {
  const { id } = await openBoard(page, { 'To do': ['alpha'] });
  const grace = await otherUser(browser);
  const added = await post(page, `/api/boards/${id}/members`, { email: grace.email });
  await grace.page.goto(`/boards/${id}`);
  await openCard(grace.page, 'alpha');
  await field(grace.page, 'Title').fill('beta');
  expect((await page.request.delete(`/api/boards/${id}/members/${added.id}`)).status()).toBe(204);
  await button(grace.page, 'Save').click();
  await expect(grace.page.getByText('The board “Work” has been deleted, or you no longer have access to it.')).toBeVisible();
  await expect(grace.page).toHaveURL('/');
  await grace.close();
});

test.describe('a card closed while its save is running', () => {
  /** Saves “beta” as the title of “alpha”, and closes the card before the answer. */
  async function saveAndClose(page: Page, handle?: (route: Route) => Promise<void>) {
    await openBoard(page, { 'To do': ['alpha', 'bravo'] });
    await openCard(page, 'alpha');
    await field(page, 'Title').fill('beta');
    const release = await holdBack(page, CARD, handle);
    await button(page, 'Save').click();
    await expect(button(page, 'Saving…')).toBeDisabled();
    await expect(field(page, 'Title')).toHaveAttribute('readonly', '');
    const question = answerNextQuestion(page, 'yes');
    await button(page, 'Close').click();
    expect(await question).toContain('still being saved');
    await expect(dialog(page)).toHaveCount(0);
    return release;
  }

  test('leaves the next card open', async ({ page }) => {
    const release = await saveAndClose(page);
    await openCard(page, 'bravo');
    release();
    await expect(page.locator('.card').first()).toHaveText('beta');
    await expect(field(page, 'Title')).toHaveValue('bravo');
  });

  test('is reported on the board when it fails', async ({ page }) => {
    const release = await saveAndClose(page, down);
    release();
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether the card “alpha” was saved. The database cannot be reached.',
    );
  });

  test('is reported where the user is when it fails after they have left', async ({ page }) => {
    const release = await saveAndClose(page, down);
    await page.getByRole('link', { name: 'My boards' }).click();
    await expect(page.getByRole('link', { name: 'Work' })).toBeVisible();
    release();
    await expect(page.getByRole('alert')).toHaveText(
      'It is not known whether the card “alpha” was saved. The database cannot be reached.',
    );
    await expect(page).toHaveURL('/');
  });
});
