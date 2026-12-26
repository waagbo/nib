import { card, expect, member, openBoard, test } from './fixtures.js';

const dialog = (page: import('@playwright/test').Page) => page.getByRole('dialog', { name: 'Card' });

test('a card shows every field, is saved with Save, and sends only what changed', async ({ page, browser }) => {
  const board = await openBoard(page, { 'To do': ['Write docs'] });
  const mia = await member(browser, page, board.id);
  await page.reload();
  await card(page, 'Write docs').click();
  await dialog(page).getByLabel('Description').fill('All of them');
  await dialog(page).getByLabel('Due date').fill('2020-01-31');
  await dialog(page).getByLabel('Assigned to').selectOption({ label: 'Mia' });

  const sent = page.waitForRequest((request) => request.method() === 'PATCH');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  expect((await sent).postDataJSON()).toEqual({ description: 'All of them', dueDate: '2020-01-31', assigneeId: mia.user.id });
  await expect(dialog(page)).toBeHidden();
  await expect(card(page, 'Write docs')).toContainText('Passed');
  await expect(card(page, 'Write docs')).toContainText('Mia');
  await mia.close();
});

test('closing with unsaved changes asks first, with Close and with Esc', async ({ page }) => {
  await openBoard(page, { 'To do': ['Write docs'] });
  await card(page, 'Write docs').click();
  await dialog(page).getByLabel('Title').fill('Changed');
  for (const close of [() => dialog(page).getByRole('button', { name: 'Close' }).click(), () => page.keyboard.press('Escape'), () => page.keyboard.press('Escape')]) {
    let asked = '';
    page.once('dialog', (question) => ((asked = question.message()), question.dismiss()));
    await close();
    await expect.poll(() => asked).toContain('without saving');
    await expect(dialog(page).getByLabel('Title')).toHaveValue('Changed');
  }
  page.once('dialog', (question) => question.accept());
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(card(page, 'Write docs')).toBeVisible();
});

test('going back or logging out with unsaved text asks first', async ({ page }) => {
  await openBoard(page, { 'To do': ['Write docs'] });
  await page.getByRole('link', { name: 'My boards' }).click();
  await page.getByRole('link', { name: 'Release' }).click();
  await card(page, 'Write docs').click();
  await dialog(page).getByLabel('Title').fill('Changed');
  page.once('dialog', (question) => question.dismiss());
  await page.goBack();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Changed');

  page.once('dialog', (question) => question.accept());
  await page.keyboard.press('Escape');
  await page.getByLabel('New card title').fill('Half typed');
  page.once('dialog', (question) => question.dismiss());
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByLabel('New card title')).toHaveValue('Half typed');
});

test('saving a card that someone else deleted says so and keeps the text', async ({ page }) => {
  const board = await openBoard(page, { 'To do': ['Write docs'] });
  await card(page, 'Write docs').click();
  await dialog(page).getByLabel('Description').fill('Precious words');
  await page.request.delete(`/api/cards/${board.cards['Write docs']}`);
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('was deleted');
  await expect(dialog(page).getByLabel('Description')).toHaveValue('Precious words');
  await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('what is typed during a slow save is not lost', async ({ page }) => {
  await openBoard(page, { 'To do': ['Write docs'] });
  await card(page, 'Write docs').click();
  let release = () => {};
  await page.route('**/api/cards/*', async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue();
  });
  await dialog(page).getByLabel('Title').fill('First');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await dialog(page).getByLabel('Title').fill('First and more');
  release();
  await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeEnabled();
  await expect(card(page, 'First')).toBeAttached();
  await expect(dialog(page).getByLabel('Title')).toHaveValue('First and more');
});

test('a failed save shows the error and keeps the text', async ({ page }) => {
  await openBoard(page, { 'To do': ['Write docs'] });
  await card(page, 'Write docs').click();
  await dialog(page).getByLabel('Title').fill(' ');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('Title is required');
  await expect(dialog(page).getByLabel('Title')).toHaveValue(' ');
});

test('deleting a card asks first', async ({ page }) => {
  await openBoard(page, { 'To do': ['Write docs'] });
  await card(page, 'Write docs').click();
  page.once('dialog', (question) => question.dismiss());
  await dialog(page).getByRole('button', { name: 'Delete card' }).click();
  await expect(dialog(page)).toBeVisible();
  page.once('dialog', (question) => question.accept());
  await dialog(page).getByRole('button', { name: 'Delete card' }).click();
  await expect(card(page, 'Write docs')).toHaveCount(0);
});

test('reloading or closing the tab with unsaved text asks first', async ({ page }) => {
  await openBoard(page, { 'To do': [] });
  await page.getByLabel('New card title').click();
  await page.keyboard.type('Half typed');
  const asked = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const question = await asked;
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await expect(page.getByLabel('New card title')).toHaveValue('Half typed');
});

test('a save that ends after its card was closed leaves the next card alone', async ({ page }) => {
  await openBoard(page, { 'To do': ['first', 'second'] });
  await card(page, 'first').click();
  let release = () => {};
  await page.route('**/api/cards/*', async (route) => {
    await new Promise<void>((resolve) => (release = resolve));
    await route.continue();
  });
  await dialog(page).getByLabel('Title').fill('saved late');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  page.once('dialog', (question) => question.accept());
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await card(page, 'second').click();
  await dialog(page).getByLabel('Description').fill('Precious words');
  release();
  await expect(page.locator('[data-card]').filter({ hasText: 'saved late' })).toBeAttached();
  await expect(dialog(page).getByLabel('Description')).toHaveValue('Precious words');
});

test('a deleted card is reported even when the board cannot be read again', async ({ page }) => {
  const board = await openBoard(page, { 'To do': ['Write docs'] });
  await card(page, 'Write docs').click();
  await dialog(page).getByLabel('Description').fill('Precious words');
  await page.request.delete(`/api/cards/${board.cards['Write docs']}`);
  await page.route(`**/api/boards/${board.id}`, (route) => route.abort());
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('was deleted');
  await expect(dialog(page).getByLabel('Description')).toHaveValue('Precious words');
});

test('the link to the screen you are on asks nothing and keeps the text', async ({ page }) => {
  await openBoard(page);
  await page.getByRole('link', { name: 'My boards' }).click();
  await page.getByLabel('New board name').fill('Half typed');
  let asked = 0;
  page.on('dialog', (question) => (asked++, question.dismiss()));
  await page.getByRole('link', { name: 'My boards' }).click();
  await expect(page.getByLabel('New board name')).toHaveValue('Half typed');
  expect(asked).toBe(0);
});
