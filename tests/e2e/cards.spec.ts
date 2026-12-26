import { expect, test, type Page, type Route } from '@playwright/test';
import { addCard, boardWithTwoLists, cards, createBoard, drag, list, moved, addList, newEmail, signUp } from './board-page.js';

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card', exact: true });
const confirmation = (page: Page) => page.getByRole('dialog', { name: /^Delete / });

/** Presses delete on the open card, and confirms. */
async function deleteCard(page: Page) {
  await button(page, 'Delete card').click();
  await confirmation(page).getByRole('button', { name: 'Delete' }).click();
}
const title = (page: Page) => dialog(page).getByLabel('Title');
const description = (page: Page) => dialog(page).getByLabel('Description');
const dueDate = (page: Page) => dialog(page).getByLabel('Due date');
const assignee = (page: Page) => dialog(page).getByLabel('Assignee');
const button = (page: Page, name: string) => dialog(page).getByRole('button', { name });

const open = (page: Page, text: string) => page.getByRole('button', { name: text }).click();

async function save(page: Page) {
  await button(page, 'Save').click();
  await expect(dialog(page)).toHaveCount(0);
}

async function boardWithCard(page: Page) {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');
}

/** The id of the one card in "To do", for changes made behind the page's back. */
async function cardId(page: Page): Promise<number> {
  const board = await (await page.request.get(`/api/boards/${page.url().split('/').pop()}`)).json();
  return board.lists[0].cards[0].id;
}

test('a card opens over the board with every field, and saves them', async ({ page }) => {
  await boardWithCard(page);

  await open(page, 'Write notes');
  await expect(title(page)).toHaveValue('Write notes');
  await expect(description(page)).toHaveValue('');
  await expect(dueDate(page)).toHaveValue('');
  await expect(assignee(page).locator('option:checked')).toHaveText('Nobody');

  await title(page).fill('Publish notes');
  await description(page).fill('For the release.\nIn two parts.');
  await dueDate(page).fill('2099-03-01');
  await assignee(page).selectOption({ index: 1 });
  await save(page);
  await page.reload();

  await expect(cards(page, 'To do')).toContainText('Publish notes');
  await expect(cards(page, 'To do')).toContainText('Mar 1, 2099');
  await expect(cards(page, 'To do')).toContainText('Ada');
  await expect(cards(page, 'To do')).not.toContainText('Overdue');

  await open(page, 'Publish notes');
  await expect(description(page)).toHaveValue('For the release.\nIn two parts.');
  await expect(dueDate(page)).toHaveValue('2099-03-01');
  await expect(assignee(page).locator('option:checked')).toContainText('Ada');

  await dueDate(page).fill('');
  await assignee(page).selectOption({ label: 'Nobody' });
  await save(page);
  await page.reload();

  await expect(cards(page, 'To do')).toHaveText(['Publish notes']);
});

test('a card closed without saving keeps what it had', async ({ page }) => {
  await boardWithCard(page);

  await open(page, 'Write notes');
  await title(page).fill('Not this');
  await button(page, 'Cancel').click();
  await expect(dialog(page)).toHaveCount(0);

  await open(page, 'Write notes');
  await title(page).fill('Nor this');
  await page.keyboard.press('Escape');

  await expect(dialog(page)).toHaveCount(0);
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
});

test('a card opens from the keyboard, and focus returns to it', async ({ page }) => {
  await boardWithCard(page);
  const card = page.getByRole('button', { name: 'Write notes' });

  await card.press('Enter');
  await expect(title(page)).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(card).toBeFocused();
});

test('saving sends only what was changed, so that others’ changes stay', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  await page.request.patch(`/api/cards/${await cardId(page)}`, { data: { description: 'Added elsewhere' } });

  await title(page).fill('Publish notes');
  await save(page);

  await open(page, 'Publish notes');
  await expect(description(page)).toHaveValue('Added elsewhere');
});

test('a failed save says why and keeps what was typed', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  await page.route('**/api/cards/*', (route) => route.abort());

  await title(page).fill('Publish notes');
  await button(page, 'Save').click();

  await expect(dialog(page).getByRole('alert')).toContainText('could not reach the server');
  await expect(title(page)).toHaveValue('Publish notes');

  await page.unroute('**/api/cards/*');
  await save(page);
  await expect(cards(page, 'To do')).toHaveText(['Publish notes']);
});

/** Holds every change to a card until the test lets it through. */
async function holdCardChanges(page: Page) {
  const held: Route[] = [];
  await page.route('**/api/cards/*', (route) => void held.push(route));
  return held;
}

test('a card stays open while it is being saved, however often Escape is pressed', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  const held = await holdCardChanges(page);
  await title(page).fill('Publish notes');
  await button(page, 'Save').click();
  await expect.poll(() => held.length).toBe(1);

  await expect(button(page, 'Cancel')).toBeDisabled();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // A browser that closes it regardless does so after the key press.
  await page.waitForTimeout(200);
  await expect(dialog(page)).toBeVisible();

  await held[0]!.abort();
  await expect(dialog(page).getByRole('alert')).toContainText('could not reach the server');
  await expect(title(page)).toHaveValue('Publish notes');
});

test('a failed delete keeps the card open and says why', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  await page.route('**/api/cards/*', (route) => route.abort());

  await deleteCard(page);

  await expect(dialog(page).getByRole('alert')).toContainText('could not reach the server');
  await expect(button(page, 'Delete card')).toBeEnabled();
});

test('a blank title cannot be saved, and saving nothing sends nothing', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  const held = await holdCardChanges(page);

  await title(page).fill('  ');
  await expect(button(page, 'Save')).toBeDisabled();

  await title(page).fill('Write notes');
  await save(page);
  expect(held).toHaveLength(0);
});

test('an assignee who joined since the board was loaded is kept by a save', async ({ page, browser }) => {
  await boardWithCard(page);
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  const email = newEmail();
  await signUp(other, email, 'Grace');
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  const boardId = page.url().split('/').pop();
  const invited = await (await page.request.post(`/api/boards/${boardId}/members`, { data: { email } })).json();
  const id = await cardId(page);
  await page.request.patch(`/api/cards/${id}`, { data: { assigneeId: invited.id } });
  // Saving the title brings the assignee to this page, but not the member.
  await open(page, 'Write notes');
  await title(page).fill('Publish notes');
  await save(page);

  await open(page, 'Publish notes');
  await expect(assignee(page).locator('option:checked')).toHaveText('Someone not in the member list');
  await title(page).fill('Ship notes');
  await save(page);

  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  expect(board.lists[0].cards[0]).toMatchObject({ title: 'Ship notes', assigneeId: invited.id });
});

test('a card deleted elsewhere closes when saved, and says so', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  await page.request.delete(`/api/cards/${await cardId(page)}`);

  await title(page).fill('Publish notes');
  await button(page, 'Save').click();

  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('no such card');
  await expect(cards(page, 'To do')).toHaveCount(0);
});

test('a card is deleted from its dialog', async ({ page }) => {
  await boardWithCard(page);
  await addCard(page, 'To do', 'Keep me');

  await open(page, 'Write notes');
  await deleteCard(page);

  await expect(dialog(page)).toHaveCount(0);
  await expect(cards(page, 'To do')).toHaveText(['Keep me']);
  await page.reload();
  await expect(cards(page, 'To do')).toHaveText(['Keep me']);
});

test('a card not confirmed for deletion stays, open as it was', async ({ page }) => {
  await boardWithCard(page);
  await open(page, 'Write notes');
  await title(page).fill('Half typed');

  await button(page, 'Delete card').click();
  await expect(confirmation(page)).toContainText('Write notes');
  await page.keyboard.press('Escape');

  await expect(confirmation(page)).toHaveCount(0);
  await expect(title(page)).toHaveValue('Half typed');
  await button(page, 'Cancel').click();
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
});

test('a dragged card does not open', async ({ page }) => {
  await boardWithCard(page);

  const saved = moved(page);
  await drag(page, cards(page, 'To do').first(), list(page, 'Done').getByRole('list'));
  await saved;

  await expect(cards(page, 'Done')).toHaveText(['Write notes']);
  await expect(dialog(page)).toHaveCount(0);
});

test('the text fields stop at the length limits', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveAttribute('maxlength', '100');
  await expect(page.getByLabel('Email')).toHaveAttribute('maxlength', '254');
  await page.getByRole('button', { name: 'I already have an account' }).click();

  await signUp(page, newEmail());
  await expect(page.getByLabel('Board name')).toHaveAttribute('maxlength', '100');
  await createBoard(page, 'Release');
  await expect(page.getByLabel('List name')).toHaveAttribute('maxlength', '100');
  await expect(page.getByLabel('Email to invite')).toHaveAttribute('maxlength', '254');
  await addList(page, 'To do');
  await expect(page.getByLabel('Card title')).toHaveAttribute('maxlength', '200');
  await addCard(page, 'To do', 'Write notes');
  await open(page, 'Write notes');
  await expect(title(page)).toHaveAttribute('maxlength', '200');
  await expect(description(page)).toHaveAttribute('maxlength', '10000');
});

test.describe('for a viewer far ahead of UTC', () => {
  test.use({ timezoneId: 'Pacific/Auckland' });

  test('a card is marked overdue from the day after its due date, also on an open board', async ({ page }) => {
    // 23:59 on 1 March in Auckland.
    await page.clock.install({ time: new Date('2027-03-01T10:59:00Z') });
    await boardWithCard(page);
    await open(page, 'Write notes');
    await dueDate(page).fill('2027-03-01');
    await save(page);

    await expect(cards(page, 'To do')).toContainText('Mar 1, 2027');
    await expect(cards(page, 'To do')).not.toContainText('Overdue');

    await page.clock.fastForward('02:00');

    await expect(cards(page, 'To do')).toContainText('Overdue');
  });
});
