import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import { addCard, addList, boardWithTwoLists, cards, createBoard, drag, list, newEmail, signUp } from './board-page.js';

const boardTitle = (page: Page) => page.getByRole('heading', { level: 1 });
const listNames = (page: Page) => page.getByRole('heading', { level: 2 });
const confirmation = (page: Page) => page.getByRole('dialog', { name: /^Delete / });
const confirm = (page: Page) => confirmation(page).getByRole('button', { name: 'Delete' }).click();
const cancel = (page: Page) => confirmation(page).getByRole('button', { name: 'Cancel' }).click();
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const lost = (page: Page) => page.getByText('This board does not exist, or you are not a member of it.');
const boardId = (page: Page) => page.url().split('/').pop();

const listsSaved = (page: Page) =>
  page.waitForResponse((response) => response.request().method() === 'PATCH' && response.ok());

/** Someone else on the page's board, in a browser of their own, looking at it. */
async function invited(page: Page, browser: Browser) {
  const other = await (await browser.newContext()).newPage();
  const email = newEmail();
  await other.goto('/');
  await signUp(other, email, 'Grace');
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await page.request.post(`/api/boards/${boardId(page)}/members`, { data: { email } });
  await other.goto(page.url());
  await expect(boardTitle(other)).toBeVisible();
  return other;
}

test('the owner renames the board, and it stays renamed', async ({ page }) => {
  await boardWithTwoLists(page);

  await press(page, 'Rename board');
  const input = page.getByLabel('Board name');
  await expect(input).toHaveValue('Release');
  await expect(input).toHaveAttribute('maxlength', '100');
  await input.fill('Launch');
  await input.press('Enter');

  await expect(boardTitle(page)).toHaveText('Launch');
  await expect(page.getByRole('button', { name: 'Rename board' })).toBeFocused();
  await page.reload();
  await expect(boardTitle(page)).toHaveText('Launch');
});

test('a rename given up, by Escape or Cancel, changes nothing', async ({ page }) => {
  await boardWithTwoLists(page);

  await press(page, 'Rename board');
  await page.getByLabel('Board name').fill('Not this');
  await page.keyboard.press('Escape');
  await press(page, 'Rename list To do');
  await page.getByLabel('Name of list To do').fill('Nor this');
  await press(page, 'Cancel');

  await expect(boardTitle(page)).toHaveText('Release');
  await expect(listNames(page)).toHaveText(['To do', 'Done']);
  await expect(page.getByRole('button', { name: 'Rename list To do' })).toBeFocused();
});

test('a blank name cannot be saved, and an unchanged one sends nothing', async ({ page }) => {
  await boardWithTwoLists(page);
  const sent: string[] = [];
  page.on('request', (request) => request.method() === 'PATCH' && sent.push(request.url()));

  await press(page, 'Rename list To do');
  const input = page.getByLabel('Name of list To do');
  await input.fill('  ');
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  await input.fill('To do');
  await input.press('Enter');

  await expect(page.getByRole('button', { name: 'Rename list To do' })).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('a slow rename does not take the focus from where it has moved', async ({ page }) => {
  await boardWithTwoLists(page);
  const held: Route[] = [];
  await page.route('**/api/lists/*', (route) => void held.push(route));
  await press(page, 'Rename list To do');
  await page.getByLabel('Name of list To do').fill('Under way');
  await page.keyboard.press('Enter');
  await expect.poll(() => held.length).toBe(1);
  const elsewhere = page.getByLabel('List name');
  await elsewhere.focus();

  await held[0]!.continue();

  await expect(listNames(page)).toHaveText(['Under way', 'Done']);
  await expect(elsewhere).toBeFocused();
});

test('a confirmation starts on Cancel, so a stray Enter deletes nothing', async ({ page }) => {
  await boardWithTwoLists(page);
  await press(page, 'Delete list To do');
  await expect(confirmation(page)).toContainText('The list has no cards.');
  await expect(confirmation(page).getByRole('button', { name: 'Cancel' })).toBeFocused();

  await page.keyboard.press('Enter');

  await expect(confirmation(page)).toHaveCount(0);
  await expect(listNames(page)).toHaveText(['To do', 'Done']);
  await expect(page.getByRole('button', { name: 'Delete list To do' })).toBeFocused();
});

test('a list cannot be deleted twice over, and keeps the focus if deleting fails', async ({ page }) => {
  await boardWithTwoLists(page);
  for (const title of ['A', 'B']) await addCard(page, 'To do', title);
  const held: Route[] = [];
  await page.route('**/api/lists/*', (route) => void held.push(route));
  const button = page.getByRole('button', { name: 'Delete list To do' });

  await button.click();
  await expect(confirmation(page)).toContainText('2 cards');
  await confirm(page);
  await expect(button).toBeDisabled();
  await expect.poll(() => held.length).toBe(1);
  await held[0]!.abort();

  await expect(button).toBeEnabled();
  await expect(button).toBeFocused();
});

test('the owner deletes the board only after confirming', async ({ page }) => {
  await boardWithTwoLists(page);

  await press(page, 'Delete board');
  await expect(confirmation(page)).toContainText('Release');
  await cancel(page);
  await expect(confirmation(page)).toHaveCount(0);
  await expect(boardTitle(page)).toHaveText('Release');

  await press(page, 'Delete board');
  await confirm(page);

  await expect(page).toHaveURL('/');
  await expect(page.getByText('You have no boards yet')).toBeVisible();
});

test('a member renames and deletes lists, but has no controls for the board', async ({ page, browser }) => {
  await boardWithTwoLists(page);
  const grace = await invited(page, browser);

  await expect(grace.getByRole('button', { name: /^(Rename|Delete) board$/ })).toHaveCount(0);
  await press(grace, 'Rename list To do');
  const input = grace.getByLabel('Name of list To do');
  await expect(input).toHaveAttribute('maxlength', '100');
  await input.fill('Under way');
  await input.press('Enter');
  await expect(listNames(grace)).toHaveText(['Under way', 'Done']);
  await press(grace, 'Delete list Done');
  await confirm(grace);
  await expect(listNames(grace)).toHaveText(['Under way']);

  await page.reload();
  await expect(listNames(page)).toHaveText(['Under way']);
});

test('a list is deleted with its cards only after confirming', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');

  await press(page, 'Delete list To do');
  await expect(confirmation(page)).toContainText('1 card');
  await cancel(page);
  await expect(cards(page, 'To do')).toHaveCount(1);

  await press(page, 'Delete list To do');
  await confirm(page);

  await expect(listNames(page)).toHaveText(['Done']);
  await page.reload();
  await expect(listNames(page)).toHaveText(['Done']);
});

test('a dragged list keeps its new place, with its cards', async ({ page }) => {
  await boardWithTwoLists(page);
  await addList(page, 'Later');
  await addCard(page, 'To do', 'Write notes');

  const saved = listsSaved(page);
  await drag(page, page.getByRole('heading', { name: 'To do' }), page.getByRole('heading', { name: 'Later' }));
  await expect(listNames(page)).toHaveText(['Done', 'Later', 'To do']);
  await saved;
  await page.reload();

  await expect(listNames(page)).toHaveText(['Done', 'Later', 'To do']);
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
});

test('a failed rename says why and keeps what was typed', async ({ page }) => {
  await boardWithTwoLists(page);
  await page.route('**/api/lists/*', (route) => route.abort());

  await press(page, 'Rename list To do');
  const input = page.getByLabel('Name of list To do');
  await input.fill('Under way');
  await input.press('Enter');

  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(input).toHaveValue('Under way');
});

test('a card open when its list is deleted elsewhere closes at the next save', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');
  await page.getByRole('button', { name: 'Write notes' }).click();
  const card = page.getByRole('dialog', { name: 'Card', exact: true });
  await expect(card).toBeVisible();
  const board = await (await page.request.get(`/api/boards/${boardId(page)}`)).json();
  await page.request.delete(`/api/lists/${board.lists[0].id}`);

  await card.getByLabel('Title').fill('Publish notes');
  await card.getByRole('button', { name: 'Save' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('alert')).toContainText('no such card');
  await expect(listNames(page)).toHaveText(['Done']);
});

test('a board deleted while a member has it open says so at their next change', async ({ page, browser }) => {
  await boardWithTwoLists(page);
  const grace = await invited(page, browser);
  await press(page, 'Delete board');
  await confirm(page);
  await expect(page).toHaveURL('/');

  await list(grace, 'To do').getByLabel('Card title').fill('Too late');
  await list(grace, 'To do').getByLabel('Card title').press('Enter');

  await expect(lost(grace)).toBeVisible();
});

test('a failed board deletion stays on the board and says why', async ({ page }) => {
  await page.goto('/');
  await signUp(page);
  await createBoard(page, 'Release');
  await page.route('**/api/boards/*', (route) =>
    route.request().method() === 'DELETE' ? route.abort() : route.continue(),
  );

  await press(page, 'Delete board');
  await confirm(page);

  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(boardTitle(page)).toHaveText('Release');
  await expect(page.getByRole('button', { name: 'Delete board' })).toBeEnabled();
});
