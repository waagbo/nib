import { expect, test, type Page } from '@playwright/test';

let people = 0;

/** A board with the lists "To do" and "Doing", and these cards on "To do". The page shows it. */
async function openBoard(page: Page, ...cards: { title: string; dueDate?: string }[]) {
  const post = async (url: string, data: object) => (await page.request.post(url, { data })).json();
  await post('/api/signup', { name: 'Ada', email: `card-${process.pid}-${++people}@example.com`, password: 'correct horse' });
  const board = await post('/api/boards', { name: 'Launch' });
  const todo = await post(`/api/boards/${board.id}/lists`, { name: 'To do' });
  await post(`/api/boards/${board.id}/lists`, { name: 'Doing' });
  for (const { title, ...fields } of cards) {
    const card = await post(`/api/lists/${todo.id}/cards`, { title });
    await page.request.patch(`/api/cards/${card.id}`, { data: fields });
  }
  await page.goto(`/boards/${board.id}`);
}

const list = (page: Page, name: string) => page.getByRole('region', { name });
const card = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const dialog = (page: Page) => page.getByRole('dialog');

/** Saves the open card, and returns what the browser sent. */
async function save(page: Page) {
  const request = page.waitForRequest((r) => r.method() === 'PATCH');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  const body = (await request).postDataJSON();
  await expect(dialog(page)).toBeHidden();
  return body;
}

test('a member opens a card and changes it, and the browser sends only the changed fields', async ({ page }) => {
  await openBoard(page, { title: 'Write' });

  await card(page, 'Write').click();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Write');
  await expect(dialog(page).getByLabel('Description')).toHaveValue('');
  await expect(dialog(page).getByLabel('Due date')).toHaveValue('');
  await dialog(page).getByLabel('Description').fill('Two pages.\nShort.');
  await dialog(page).getByLabel('Due date').fill('2999-03-01');
  expect(await save(page)).toEqual({ description: 'Two pages.\nShort.', dueDate: '2999-03-01' });
  await expect(card(page, 'Write')).toContainText('Due 2999-03-01');

  await page.reload();
  await card(page, 'Write').click();
  await expect(dialog(page).getByLabel('Description')).toHaveValue('Two pages.\nShort.');
  await expect(dialog(page).getByLabel('Due date')).toHaveValue('2999-03-01');
  await dialog(page).getByLabel('Title').fill('Write the text');
  expect(await save(page)).toEqual({ title: 'Write the text' });
  await expect(card(page, 'Write the text')).toContainText('Due 2999-03-01');

  await card(page, 'Write the text').click();
  await dialog(page).getByRole('button', { name: 'Remove due date' }).click();
  expect(await save(page)).toEqual({ dueDate: null });
  await expect(card(page, 'Write the text')).toHaveText('Write the text');
});

test('a card that nobody changed, or a closed card, sends nothing', async ({ page }) => {
  await openBoard(page, { title: 'Write' });
  const changes: string[] = [];
  page.on('request', (r) => r.method() === 'PATCH' && changes.push(r.url()));

  // With the keyboard.
  await card(page, 'Write').getByRole('button').press('Enter');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toBeHidden();
  await card(page, 'Write').click();
  await dialog(page).getByLabel('Title').fill('Not saved');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toBeHidden();
  await card(page, 'Write').click();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Write');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();

  expect(changes).toEqual([]);
});

test('a card that the server refuses stays open with the reason', async ({ page }) => {
  await openBoard(page, { title: 'Write' });

  await card(page, 'Write').click();
  await dialog(page).getByLabel('Title').fill('   ');
  await dialog(page).getByRole('button', { name: 'Save' }).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('title cannot be empty');
  await expect(dialog(page).getByLabel('Title')).toHaveValue('   ');
});

test('a drag moves a card and does not open it', async ({ page }) => {
  await openBoard(page, { title: 'Write' });
  const from = (await card(page, 'Write').boundingBox())!;
  const to = (await list(page, 'Doing').boundingBox())!;

  const moved = page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 });
  await page.mouse.up();
  await moved;

  await expect(list(page, 'Doing').getByRole('listitem')).toHaveText(['Write']);
  await expect(dialog(page)).toBeHidden();
  // For a short time after a drag, the drag library stops clicks.
  await expect(async () => {
    await card(page, 'Write').click();
    await expect(dialog(page)).toBeVisible({ timeout: 500 });
  }).toPass();
});

test('a drag in the same list, and a drop in place, do not open the card', async ({ page }) => {
  await openBoard(page, { title: 'Write' }, { title: 'Send' });
  const centre = async (title: string) => {
    const box = (await card(page, title).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  const [x, y] = await centre('Write');
  const below = await centre('Send');

  // Away, and back to the same place.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 40, y, { steps: 10 });
  await page.mouse.move(x, y, { steps: 10 });
  await page.mouse.up();
  await expect(dialog(page)).toBeHidden();

  const moved = page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(...below, { steps: 20 });
  await page.mouse.up();
  await moved;
  await expect(list(page, 'To do').getByRole('listitem')).toHaveText(['Send', 'Write']);
  await expect(dialog(page)).toBeHidden();
});

test('a failed deletion keeps the card open with the reason', async ({ page }) => {
  await openBoard(page, { title: 'Write' });
  await page.route('**/api/cards/*', (route) => route.fulfill({ status: 500, json: { error: 'something went wrong' } }));
  await card(page, 'Write').click();
  page.once('dialog', (confirm) => void confirm.accept());

  await dialog(page).getByRole('button', { name: 'Delete card' }).click();

  await expect(dialog(page).getByRole('alert')).toHaveText('something went wrong');
  await expect(dialog(page).getByRole('button', { name: 'Delete card' })).toBeEnabled();
  await expect(card(page, 'Write')).toBeVisible();
});

for (const action of ['Save', 'Delete card']) {
  test(`after "${action}" fails for a card that is gone, the board does not show it`, async ({ page }) => {
    await openBoard(page, { title: 'Write' });
    await card(page, 'Write').click();
    await dialog(page).getByLabel('Title').fill('Send');
    // A different member deletes the card.
    const board = await (await page.request.get(`/api/boards/${page.url().split('/').pop()}`)).json();
    await page.request.delete(`/api/cards/${board.lists[0].cards[0].id}`);
    page.once('dialog', (confirm) => void confirm.accept());

    await dialog(page).getByRole('button', { name: action }).click();

    await expect(dialog(page).getByRole('alert')).toHaveText('card not found');
    await expect(list(page, 'To do').getByRole('listitem')).toHaveCount(0);
  });
}

test('Close and Escape do not discard a save in progress, so its failure shows', async ({ page }) => {
  await openBoard(page, { title: 'Write' });
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route('**/api/cards/*', async (route) => {
    await held;
    await route.fulfill({ status: 500, json: { error: 'something went wrong' } });
  });
  await card(page, 'Write').click();
  await dialog(page).getByLabel('Title').fill('Send');
  await dialog(page).getByRole('button', { name: 'Save' }).click();

  await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeDisabled();
  // A browser can let a second Escape close a dialog that refused the first one.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  fail();

  await expect(dialog(page).getByRole('alert')).toHaveText('something went wrong');
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Send');
  // After the answer and the new load of the board, the member can close it again.
  await expect(dialog(page).getByRole('button', { name: 'Close' })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
});

test('the browser asks before it deletes a card', async ({ page }) => {
  await openBoard(page, { title: 'Write' }, { title: 'Send' });
  await card(page, 'Write').click();

  let question = '';
  page.once('dialog', (confirm) => {
    question = confirm.message();
    void confirm.dismiss();
  });
  await dialog(page).getByRole('button', { name: 'Delete card' }).click();
  expect(question).toBe('Delete the card "Write"?');
  await expect(dialog(page)).toBeVisible();
  await page.reload();
  await expect(card(page, 'Write')).toBeVisible();

  await card(page, 'Write').click();
  page.once('dialog', (confirm) => void confirm.accept());
  await dialog(page).getByRole('button', { name: 'Delete card' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(card(page, 'Write')).toHaveCount(0);
  await page.reload();
  await expect(list(page, 'To do').getByRole('listitem')).toHaveText(['Send']);
});

// At this moment it is 1 March 2027 in Los Angeles, and 2 March 2027 in Auckland.
const moment = new Date('2027-03-01T23:30:00Z');

for (const [timezoneId, overdue] of [
  ['America/Los_Angeles', ['Yesterday']],
  ['Pacific/Auckland', ['Yesterday', 'First of March']],
] as const) {
  test.describe(`on a device in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('a card is overdue only when its due date is before today there', async ({ page }) => {
      await page.clock.setFixedTime(moment);
      await openBoard(
        page,
        { title: 'Yesterday', dueDate: '2027-02-28' },
        { title: 'First of March', dueDate: '2027-03-01' },
        { title: 'Later', dueDate: '2027-03-02' },
        { title: 'No date' },
      );

      await expect(page.getByRole('listitem').filter({ hasText: 'Overdue' })).toContainText([...overdue]);
      await expect(page.getByRole('listitem').filter({ hasText: 'Overdue' })).toHaveCount(overdue.length);
      await expect(card(page, 'Later')).toContainText('Due 2027-03-02');
    });
  });
}

test.describe('on a page that stays open', () => {
  test.use({ timezoneId: 'UTC' });

  test('a card becomes overdue after midnight', async ({ page }) => {
    await page.clock.install({ time: new Date('2027-03-01T23:59:00Z') });
    await openBoard(page, { title: 'Write', dueDate: '2027-03-01' });
    await expect(card(page, 'Write')).toContainText('Due 2027-03-01');

    await page.clock.fastForward('02:00');

    await expect(card(page, 'Write')).toContainText('Overdue: 2027-03-01');
  });
});
