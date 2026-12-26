import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { addCard, addList, card, centre, createBoard, drag, dragWithoutWaiting, failure, list, signUp, titles, touch, openBoardMenu } from '../support/board.js';

async function boardWithCard(page: Page) {
  await signUp(page);
  await createBoard(page, 'Details');
  await addList(page, 'To do');
  await addCard(page, 'To do', 'Write');
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' });
const title = (page: Page) => dialog(page).getByLabel('Title');
const description = (page: Page) => dialog(page).getByLabel('Description');
const dueDate = (page: Page) => dialog(page).getByLabel('Due date');
const assignee = (page: Page) => dialog(page).getByLabel('Assignee');
const save = (page: Page) => dialog(page).getByRole('button', { name: 'Save' });

/** A tap on a phone, a click elsewhere. */
const press = (target: Locator, hasTouch: boolean) => (hasTouch ? target.tap() : target.click());

async function open(page: Page, hasTouch: boolean, cardTitle = 'Write') {
  await press(card(page, cardTitle), hasTouch);
  await expect(dialog(page)).toBeVisible();
}

/** The board as the server has it, and ways to change it behind the screen's back. */
async function server(page: Page) {
  const boardId = page.url().split('/').pop()!;
  const read = async () => (await page.request.get(`/api/boards/${boardId}`)).json();
  return {
    boardId,
    read,
    firstCard: async () => (await read()).lists[0].cards[0],
  };
}

/** The bodies of the edits the screen sends. */
function edits(page: Page) {
  const sent: unknown[] = [];
  page.on('request', (request) => void (request.method() === 'PATCH' && sent.push(request.postDataJSON())));
  return sent;
}

test('a card opens over the board, and every field can be edited and survives a reload', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  await open(page, hasTouch);
  await expect(page.getByTestId('lists')).toBeVisible();
  await expect(title(page)).toHaveValue('Write');
  await expect(description(page)).toHaveValue('');
  await expect(dueDate(page)).toHaveValue('');
  await expect(assignee(page)).toHaveValue('');

  await title(page).fill('Write the plan');
  await description(page).fill('First line\nSecond line');
  await dueDate(page).fill('2099-03-01');
  await assignee(page).selectOption({ label: 'Ada' });
  await save(page).click();

  await expect(dialog(page)).toHaveCount(0);
  for (let pass = 0; pass < 2; pass++) {
    const written = card(page, 'Write the plan');
    await expect(written).toContainText('Mar 1, 2099');
    await expect(written).toContainText('Ada');
    await expect(written).not.toContainText('Overdue');
    if (pass === 0) await page.reload();
  }
  await open(page, hasTouch, 'Write the plan');
  await expect(description(page)).toHaveValue('First line\nSecond line');
  await expect(dueDate(page)).toHaveValue('2099-03-01');
  await expect(assignee(page).locator('option:checked')).toHaveText('Ada');

  await dialog(page).getByRole('button', { name: 'Clear date' }).click();
  await assignee(page).selectOption({ label: 'Nobody' });
  await description(page).fill('');
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'Write the plan')).toHaveText('Write the plan');
  const saved = await (await server(page)).firstCard();
  expect(saved).toMatchObject({ description: '', dueDate: null, assigneeId: null });
});

test('an edit sends only the changed fields', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const api = await server(page);
  const { id } = await api.firstCard();
  const sent = edits(page);

  await open(page, hasTouch);
  // Changed by someone else while the card is open.
  await page.request.patch(`/api/cards/${id}`, { data: { description: 'From elsewhere' } });
  await title(page).fill('Rewrite');
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(sent).toEqual([{ title: 'Rewrite' }]);
  expect(await api.firstCard()).toMatchObject({ title: 'Rewrite', description: 'From elsewhere' });

  // Nothing changed, spaces around the title included: nothing is sent.
  await open(page, hasTouch, 'Rewrite');
  await title(page).fill('  Rewrite ');
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect(sent).toHaveLength(1);
});

test('closing a card without saving changes nothing', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const sent = edits(page);
  for (const close of [
    () => dialog(page).getByRole('button', { name: 'Cancel' }).click(),
    () => page.keyboard.press('Escape'),
  ]) {
    await open(page, hasTouch);
    await expect(title(page)).toHaveValue('Write');
    await title(page).fill('Scrapped');
    await close();
    await expect(dialog(page)).toHaveCount(0);
  }
  await expect(titles(page, 'To do')).toHaveText(['Write']);
  expect(sent).toEqual([]);
});

test('a card that can not be saved as typed says why, and sends nothing', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const sent = edits(page);
  await open(page, hasTouch);
  const refused = async (why: string) => {
    await save(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText(why);
  };

  await title(page).fill('   ');
  await refused('A card needs a title.');
  await title(page).fill('a'.repeat(501));
  await refused('The title can have at most 500 characters.');
  await expect(title(page)).toHaveValue('a'.repeat(501));
  await title(page).fill('Write');
  await description(page).fill('a'.repeat(10_001));
  await refused('The description can have at most 10000 characters.');
  await description(page).fill('');
  // The picker allows years of more than four digits.
  await dueDate(page).fill('10000-01-01');
  await refused('Enter a whole date that exists, or clear it.');
  expect(sent).toEqual([]);

  await dueDate(page).fill('');
  await title(page).fill('😀'.repeat(500));
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
});

test('a date that does not exist is refused, not taken as no date', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'typed with a keyboard into the desktop date field');
  await boardWithCard(page);
  const api = await server(page);
  await page.request.patch(`/api/cards/${(await api.firstCard()).id}`, { data: { dueDate: '2027-03-01' } });
  await page.reload();
  const sent = edits(page);
  await open(page, hasTouch);

  // Month, day, year, as the English field orders them: 30 February.
  await dueDate(page).focus();
  await page.keyboard.type('02302027');
  await save(page).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('Enter a whole date that exists, or clear it.');
  expect(sent).toEqual([]);
});

test('a failed save keeps what was typed, to try again', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await description(page).fill('Long thought');
  await dueDate(page).fill('2099-03-01');
  await assignee(page).selectOption({ label: 'Ada' });

  const typed = async () => {
    await expect(title(page)).toHaveValue('Rewrite');
    await expect(description(page)).toHaveValue('Long thought');
    await expect(dueDate(page)).toHaveValue('2099-03-01');
    await expect(assignee(page).locator('option:checked')).toHaveText('Ada');
  };

  await page.route('**/api/cards/*', (route) => route.fulfill(failure), { times: 1 });
  await save(page).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: something went wrong');
  await typed();

  await page.route('**/api/cards/*', (route) => route.abort(), { times: 1 });
  await save(page).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: could not reach the server');
  await typed();

  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'Rewrite')).toContainText('Mar 1, 2099');
});

test('a card can not be closed while it is being saved', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route('**/api/cards/*', async (route) => {
    await held;
    await route.fulfill(failure);
  });
  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await save(page).click();

  await expect(dialog(page).getByRole('button', { name: 'Cancel' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  fail();
  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: something went wrong');
  await expect(title(page)).toHaveValue('Rewrite');
});

test('saving a card deleted elsewhere says so, reloads the board and keeps what was typed', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const api = await server(page);
  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await page.request.delete(`/api/cards/${(await api.firstCard()).id}`);

  await save(page).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: card not found');
  await expect(title(page)).toHaveValue('Rewrite');
  await expect(page.getByTestId('card')).toHaveCount(0);
});

test('assigning someone who has left says so, reloads the board and keeps what was typed', async ({ page, hasTouch, browser, baseURL }) => {
  await boardWithCard(page);
  const api = await server(page);
  const other = await browser.newContext({ baseURL });
  const bo = await signUp(await other.newPage(), 'Bo');
  await other.close();
  const invited = await (await page.request.post(`/api/boards/${api.boardId}/members`, { data: { email: bo.email } })).json();
  await page.reload();
  await openBoardMenu(page);
  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await assignee(page).selectOption({ label: 'Bo' });
  await page.request.delete(`/api/boards/${api.boardId}/members/${invited.id}`);

  await save(page).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: the assignee must be a member of the board');
  await expect(title(page)).toHaveValue('Rewrite');
  await expect(assignee(page).locator('option:checked')).toHaveText('No longer a member');
  await expect(page.getByRole('region', { name: 'Members' })).not.toContainText('Bo');
  await assignee(page).selectOption({ label: 'Nobody' });
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(titles(page, 'To do')).toHaveText(['Rewrite']);
});

test('deleting a card asks first', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  await addCard(page, 'To do', 'Keep');
  let deletes = 0;
  page.on('request', (request) => void (request.method() === 'DELETE' && deletes++));
  const remove = dialog(page).getByRole('button', { name: 'Delete card' });
  await open(page, hasTouch);

  let asked = '';
  page.once('dialog', (question) => {
    asked = question.message();
    void question.dismiss();
  });
  await remove.click();
  expect(asked).toBe('Delete this card? This cannot be undone.');
  await expect(dialog(page)).toBeVisible();
  expect(deletes).toBe(0);

  page.on('dialog', (question) => void question.accept());
  await title(page).fill('Half typed');
  await page.route('**/api/cards/*', (route) => route.fulfill(failure), { times: 1 });
  await remove.click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Not deleted: something went wrong');
  await expect(title(page)).toHaveValue('Half typed');

  await remove.click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(titles(page, 'To do')).toHaveText(['Keep']);
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Keep']);
});

// 23:30 UTC on 1 March 2027: already the 2nd in Auckland, still the 1st in Los Angeles.
const zones = [
  { timezoneId: 'Pacific/Auckland', overdue: ['2027-02-28', '2027-03-01'], not: ['2027-03-02', '2027-03-03'] },
  { timezoneId: 'America/Los_Angeles', overdue: ['2027-02-28'], not: ['2027-03-01', '2027-03-02'] },
];
for (const zone of zones) {
  test.describe(`in ${zone.timezoneId}`, () => {
    test.use({ timezoneId: zone.timezoneId });

    test('a card is overdue when its due date is before today there', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2027-03-01T23:30:00Z'));
      await boardWithCard(page);
      const { lists } = await (await server(page)).read();
      for (const date of [...zone.overdue, ...zone.not]) {
        await page.request.post(`/api/lists/${lists[0].id}/cards`, { data: { title: `due ${date}`, dueDate: date } });
      }
      await page.reload();

      for (const date of zone.overdue) await expect(card(page, `due ${date}`)).toContainText('Overdue');
      for (const date of zone.not) {
        await expect(card(page, `due ${date}`)).toBeVisible();
        await expect(card(page, `due ${date}`)).not.toContainText('Overdue');
      }
      await expect(card(page, 'Write')).toHaveText('Write');
    });
  });
}

test.describe('with the page left open over midnight', () => {
  test.use({ timezoneId: 'Europe/Helsinki' });

  test("a card due that day becomes overdue", async ({ page }) => {
    // 23:58 in Helsinki.
    await page.clock.install({ time: new Date('2027-03-01T21:58:00Z') });
    await boardWithCard(page);
    const api = await server(page);
    await page.request.patch(`/api/cards/${(await api.firstCard()).id}`, { data: { dueDate: '2027-03-01' } });
    await page.reload();
    await expect(card(page, 'Write')).toContainText('Mar 1, 2027');
    await expect(card(page, 'Write')).not.toContainText('Overdue');

    await page.clock.fastForward('05:00');

    await expect(card(page, 'Write')).toContainText('Overdue');
  });
});

test('dragging a card does not open it, and it still opens afterwards', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  await addList(page, 'Done');
  await addCard(page, 'To do', 'Ship');
  const api = await server(page);
  await page.request.patch(`/api/cards/${(await api.firstCard()).id}`, { data: { dueDate: '2000-01-01' } });
  await page.reload();
  await expect(card(page, 'Write')).toContainText('Overdue');

  // Taken by its due date rather than its title.
  const due = card(page, 'Write').getByText('Overdue');
  await drag(page, hasTouch, await centre(due), await centre(card(page, 'Ship')));
  await expect(titles(page, 'To do')).toHaveText([/Ship/, /Write/]);
  await expect(dialog(page)).toHaveCount(0);

  const box = (await list(page, 'Done').boundingBox())!;
  const right = Math.min(box.x + box.width, page.viewportSize()!.width);
  await drag(page, hasTouch, await centre(card(page, 'Write')), { x: (box.x + right) / 2, y: (await centre(card(page, 'Ship'))).y });
  await expect(titles(page, 'Done')).toHaveText([/Write/]);
  await expect(dialog(page)).toHaveCount(0);

  await open(page, hasTouch, 'Ship');
  await expect(title(page)).toHaveValue('Ship');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog(page)).toHaveCount(0);

  await addCard(page, 'To do', 'Test');
  await drag(page, hasTouch, await centre(card(page, 'Test')), await centre(card(page, 'Ship')));
  await expect(titles(page, 'To do')).toHaveText(['Test', 'Ship']);
});

test('a card picked up and put back where it was does not open', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const at = await centre(card(page, 'Write'));
  const nearby = { x: at.x + 12, y: at.y };
  if (hasTouch) {
    // Held long enough to pick up, then let go without moving; and again having moved a little.
    await touch(page, at, at, 400);
    await page.waitForTimeout(400);
    await expect(dialog(page)).toHaveCount(0);
    await touch(page, at, nearby, 400);
  } else {
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(nearby.x, nearby.y, { steps: 5 });
    await page.mouse.move(at.x, at.y, { steps: 5 });
    await page.mouse.up();
  }
  await page.waitForTimeout(400);
  await expect(dialog(page)).toHaveCount(0);
  await open(page, hasTouch);
});

test('with a keyboard, Enter opens a card and Space still picks it up', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'keyboard');
  await boardWithCard(page);
  await addCard(page, 'To do', 'Ship');

  await card(page, 'Write').focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(card(page, 'Write')).toBeFocused();

  const saved = page.waitForResponse((response) => response.url().endsWith('/move') && response.ok());
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(200);
  // Enter also puts a picked up card down, without opening it.
  await page.keyboard.press('Enter');
  await saved;
  await expect(titles(page, 'To do')).toHaveText(['Ship', 'Write']);
  await expect(dialog(page)).toHaveCount(0);
});

test('a slow click opens a card', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'mouse only: a held finger picks the card up');
  await boardWithCard(page);
  const at = await centre(card(page, 'Write'));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.waitForTimeout(600);
  await page.mouse.up();
  await expect(dialog(page)).toBeVisible();
});

/** Signs someone up in a browser of their own, leaving `page` as it is. */
async function otherUser(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const { email } = await signUp(page, name);
  return { context, page, email };
}

/** Invites by the API, behind the screen's back. */
async function invite(page: Page, email: string): Promise<{ id: string }> {
  const { boardId } = await server(page);
  return (await page.request.post(`/api/boards/${boardId}/members`, { data: { email } })).json();
}

/** Changes the one card by the API, behind the screen's back. */
async function changeElsewhere(page: Page, data: object) {
  const { id } = await (await server(page)).firstCard();
  expect((await page.request.patch(`/api/cards/${id}`, { data })).ok()).toBe(true);
}

test("a card shows another member's name", async ({ page, browser }) => {
  await boardWithCard(page);
  const bo = await otherUser(browser, 'Bo');
  await changeElsewhere(page, { assigneeId: (await invite(page, bo.email)).id });
  await page.reload();
  await expect(card(page, 'Write')).toContainText('Bo');
  await bo.context.close();
});

test('a saved card shows an assignee who joined after the board was loaded', async ({ page, hasTouch, browser }) => {
  await boardWithCard(page);
  const bo = await otherUser(browser, 'Bo');
  await changeElsewhere(page, { assigneeId: (await invite(page, bo.email)).id });

  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await save(page).click();

  await expect(card(page, 'Rewrite')).toContainText('Bo');
  await openBoardMenu(page);
  await expect(page.getByRole('region', { name: 'Members' })).toContainText('Bo');
  await bo.context.close();
});

test('an edit of the title sends nothing else of a card that has every field', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const me = await (await page.request.get('/api/me')).json();
  const fields = { description: 'Line\r\nLine', dueDate: '2099-03-01', assigneeId: me.id };
  await changeElsewhere(page, fields);
  await page.reload();
  const sent = edits(page);

  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await save(page).click();

  await expect(dialog(page)).toHaveCount(0);
  expect(sent).toEqual([{ title: 'Rewrite' }]);
  expect(await (await server(page)).firstCard()).toMatchObject({ title: 'Rewrite', ...fields });
});

test('a field put back after a save whose answer was lost is saved as put back', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const api = await server(page);
  await open(page, hasTouch);
  await title(page).fill('Rewrite');
  await dueDate(page).fill('2099-03-01');
  // The server gets the change, and its answer never arrives.
  await page.route(
    '**/api/cards/*',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await save(page).click();
  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: could not reach the server');
  expect(await api.firstCard()).toMatchObject({ title: 'Rewrite', dueDate: '2099-03-01' });

  await title(page).fill('Write');
  await dialog(page).getByRole('button', { name: 'Clear date' }).click();
  await save(page).click();

  await expect(dialog(page)).toHaveCount(0);
  expect(await api.firstCard()).toMatchObject({ title: 'Write', dueDate: null });
  await expect(card(page, 'Write')).toHaveText('Write');
});

for (const before of [null, '2027-03-01']) {
  test(`a half-typed date can be cleared, on a card ${before ? 'with' : 'without'} a date`, async ({ page, hasTouch }) => {
    test.skip(hasTouch, 'typed with a keyboard into the desktop date field');
    await boardWithCard(page);
    if (before) await changeElsewhere(page, { dueDate: before });
    await page.reload();
    await open(page, hasTouch);
    await dueDate(page).focus();
    // 30 February over a date; a month alone where there is none.
    await page.keyboard.type(before ? '02302027' : '02');
    await save(page).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Enter a whole date that exists, or clear it.');

    await dialog(page).getByRole('button', { name: 'Clear date' }).click();
    await save(page).click();

    await expect(dialog(page)).toHaveCount(0);
    expect(await (await server(page)).firstCard()).toMatchObject({ dueDate: null });
  });
}

test('deleting a card already deleted elsewhere says so and reloads the board', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  const api = await server(page);
  await open(page, hasTouch);
  await page.request.delete(`/api/cards/${(await api.firstCard()).id}`);
  page.on('dialog', (question) => void question.accept());

  await dialog(page).getByRole('button', { name: 'Delete card' }).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('Not deleted: card not found');
  await expect(page.getByTestId('card')).toHaveCount(0);
});

test('someone removed from the board while a card is open keeps what they typed', async ({ page, hasTouch, browser }) => {
  await boardWithCard(page);
  const bo = await otherUser(browser, 'Bo');
  const { id } = await invite(page, bo.email);
  const { boardId } = await server(page);
  // Bo is on this test's device, and Ada removes them.
  await page.context().addCookies(await bo.context.cookies());
  await page.goto(`/boards/${boardId}`);
  await open(page, hasTouch);
  await description(page).fill('Long thought');
  const removed = await bo.page.request.delete(`/api/boards/${boardId}/members/${id}`);
  expect(removed.status()).toBe(204);

  await save(page).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('Not saved: card not found');
  await expect(description(page)).toHaveValue('Long thought');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alert')).toHaveText('board not found');
  await bo.context.close();
});

test('a description of 10000 characters is accepted', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  await open(page, hasTouch);
  await description(page).fill('a'.repeat(10_000));
  await save(page).click();
  await expect(dialog(page)).toHaveCount(0);
  expect((await (await server(page)).firstCard()).description).toHaveLength(10_000);
});

test('an edit saved behind a queued move leaves the card where it was moved', async ({ page, hasTouch }) => {
  await boardWithCard(page);
  await addCard(page, 'To do', 'Ship');
  let send = () => {};
  const held = new Promise<void>((resolve) => (send = resolve));
  await page.route('**/move', async (route) => {
    await held;
    await route.continue();
  });
  await dragWithoutWaiting(page, hasTouch, await centre(card(page, 'Ship')), await centre(card(page, 'Write')));
  await expect(titles(page, 'To do')).toHaveText(['Ship', 'Write']);
  await open(page, hasTouch, 'Ship');
  await title(page).fill('Shipped');
  await save(page).click();

  send();

  await expect(dialog(page)).toHaveCount(0);
  await expect(titles(page, 'To do')).toHaveText(['Shipped', 'Write']);
  await page.reload();
  await expect(titles(page, 'To do')).toHaveText(['Shipped', 'Write']);
});

test.describe('with the page asleep over midnight', () => {
  test.use({ timezoneId: 'Europe/Helsinki' });

  test('a card due that day is overdue on coming back to it', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-03-01T10:00:00Z') });
    await boardWithCard(page);
    await changeElsewhere(page, { dueDate: '2027-03-01' });
    await page.reload();
    await expect(card(page, 'Write')).toContainText('Mar 1, 2027');
    await expect(card(page, 'Write')).not.toContainText('Overdue');

    // The clock jumps without any timer running, as after sleep.
    await page.clock.setSystemTime(new Date('2027-03-02T10:00:00Z'));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

    await expect(card(page, 'Write')).toContainText('Overdue');
  });
});
