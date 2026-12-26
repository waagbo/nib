import { expect, test, type Browser, type Page } from '@playwright/test';

let people = 0;

/** A page of its own, as on a different device, with a new user who is logged in. */
async function signedUp(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = `${name.toLowerCase()}-${process.pid}-${++people}@example.com`;
  const response = await page.request.post('/api/signup', { data: { name, email, password: 'correct horse' } });
  const { id } = await response.json();
  return { page, id: id as number, name, email };
}

/** A board of Ada with one card, and a second user, Grace, who is not a member yet. */
async function adasBoard(browser: Browser) {
  const ada = await signedUp(browser, 'Ada');
  const grace = await signedUp(browser, 'Grace');
  const post = async (url: string, data: object) => (await ada.page.request.post(url, { data })).json();
  const board = await post('/api/boards', { name: 'Launch' });
  const list = await post(`/api/boards/${board.id}/lists`, { name: 'To do' });
  await post(`/api/lists/${list.id}/cards`, { title: 'Write' });
  const url = `/boards/${board.id}`;
  await ada.page.goto(url);
  return { ada, grace, url };
}

const members = (page: Page) => page.getByRole('region', { name: 'Members' });
const memberItems = (page: Page) => members(page).getByRole('listitem');
const card = (page: Page) => page.getByRole('region', { name: 'To do' }).getByRole('listitem');
const dialog = (page: Page) => page.getByRole('dialog');

async function invite(page: Page, email: string) {
  await members(page).getByLabel('Email').fill(email);
  await members(page).getByRole('button', { name: 'Invite' }).click();
}

async function assign(page: Page, option: string) {
  await card(page).click();
  await dialog(page).getByLabel('Assigned member').selectOption({ label: option });
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(page)).toBeHidden();
}

test('the owner invites a member, who assigns a card, and the owner removes them', async ({ browser }) => {
  const { ada, grace, url } = await adasBoard(browser);
  await expect(memberItems(ada.page)).toHaveText([`Ada (${ada.email}), owner`]);

  await invite(ada.page, 'nobody@example.com');
  await expect(members(ada.page).getByRole('alert')).toHaveText('no user with that email');
  await invite(ada.page, grace.email.toUpperCase());
  await expect(memberItems(ada.page)).toHaveCount(2);
  await expect(memberItems(ada.page).last()).toContainText(`Grace (${grace.email})`);

  await grace.page.goto(url);
  // Only the owner can invite and remove.
  await expect(members(grace.page).getByRole('button')).toHaveText(['Leave board']);
  await assign(grace.page, `Grace (${grace.email})`);
  await expect(card(grace.page)).toContainText('Assigned to Grace');
  await grace.page.reload();
  await card(grace.page).click();
  await expect(dialog(grace.page).getByLabel('Assigned member')).toHaveValue(String(grace.id));
  await dialog(grace.page).getByRole('button', { name: 'Close' }).click();

  await ada.page.reload();
  await expect(card(ada.page)).toContainText('Assigned to Grace');
  ada.page.once('dialog', (confirm) => void confirm.accept());
  await members(ada.page).getByRole('button', { name: 'Remove Grace' }).click();
  await expect(memberItems(ada.page)).toHaveCount(1);
  await expect(card(ada.page)).toHaveText('Write');

  await grace.page.reload();
  await expect(grace.page.getByRole('alert')).toHaveText('board not found');
});

test('a member leaves the board, and the browser shows their boards', async ({ browser }) => {
  const { ada, grace, url } = await adasBoard(browser);
  await invite(ada.page, grace.email);
  await expect(memberItems(ada.page)).toHaveCount(2);
  await assign(ada.page, `Grace (${grace.email})`);
  await grace.page.goto(url);

  grace.page.once('dialog', (confirm) => void confirm.dismiss());
  await members(grace.page).getByRole('button', { name: 'Leave board' }).click();
  await expect(card(grace.page)).toContainText('Assigned to Grace');
  grace.page.once('dialog', (confirm) => void confirm.accept());
  await members(grace.page).getByRole('button', { name: 'Leave board' }).click();

  await expect(grace.page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(grace.page.getByRole('link', { name: 'Launch' })).toHaveCount(0);
  await ada.page.reload();
  await expect(card(ada.page)).toHaveText('Write');
});

test('an assignment of a member who was removed fails, and another one succeeds', async ({ browser }) => {
  const { ada, grace } = await adasBoard(browser);
  await invite(ada.page, grace.email);
  await expect(memberItems(ada.page)).toHaveCount(2);
  await card(ada.page).click();
  await dialog(ada.page).getByLabel('Assigned member').selectOption({ label: `Grace (${grace.email})` });
  // The removal comes from a different device while the card is open.
  await ada.page.request.delete(`/api/boards/${ada.page.url().split('/').pop()}/members/${grace.id}`);

  await dialog(ada.page).getByRole('button', { name: 'Save' }).click();

  await expect(dialog(ada.page).getByRole('alert')).toHaveText('the assigned member must be a member of the board');
  await dialog(ada.page).getByLabel('Assigned member').selectOption({ label: 'Nobody' });
  await dialog(ada.page).getByRole('button', { name: 'Save' }).click();
  await expect(dialog(ada.page)).toBeHidden();
  await expect(card(ada.page)).toHaveText('Write');
});

/** The board of Ada, open on the page of Ada, with Grace as a member. */
async function sharedBoard(browser: Browser) {
  const board = await adasBoard(browser);
  await invite(board.ada.page, board.grace.email);
  await expect(memberItems(board.ada.page)).toHaveCount(2);
  return board;
}

const fail = { status: 500, json: { error: 'something went wrong' } };
const removeGrace = (page: Page) => members(page).getByRole('button', { name: 'Remove Grace' });
const leaveBoard = (page: Page) => members(page).getByRole('button', { name: 'Leave board' });

/** Removes the member from a different device, so that the page does not know. */
async function removeElsewhere(page: Page, url: string, userId: number) {
  const response = await page.request.delete(`/api${url}/members/${userId}`);
  expect(response.status()).toBe(204);
}

test('a failed removal shows the reason, and the owner can try again', async ({ browser }) => {
  const { ada } = await sharedBoard(browser);
  await ada.page.route('**/members/*', (route) => route.fulfill(fail));
  ada.page.once('dialog', (confirm) => void confirm.accept());

  await removeGrace(ada.page).click();

  await expect(members(ada.page).getByRole('alert')).toHaveText('something went wrong');
  await expect(removeGrace(ada.page)).toBeEnabled();
  await expect(memberItems(ada.page)).toHaveCount(2);
});

test('when the board cannot load after a removal, the reason shows and the buttons work', async ({ browser }) => {
  const { ada, url } = await sharedBoard(browser);
  await ada.page.route(`**/api${url}`, (route) => route.fulfill(fail));
  ada.page.once('dialog', (confirm) => void confirm.accept());

  await removeGrace(ada.page).click();

  await expect(members(ada.page).getByRole('alert')).toHaveText('something went wrong');
  await expect(removeGrace(ada.page)).toBeEnabled();
});

test('a removal of a member who is gone updates the list', async ({ browser }) => {
  const { ada, grace, url } = await sharedBoard(browser);
  await removeElsewhere(ada.page, url, grace.id);
  ada.page.once('dialog', (confirm) => void confirm.accept());

  await removeGrace(ada.page).click();

  await expect(memberItems(ada.page)).toHaveCount(1);
  await expect(members(ada.page).getByRole('alert')).toHaveCount(0);
});

test('a failed leave shows the reason, and the member stays on the board', async ({ browser }) => {
  const { grace, url } = await sharedBoard(browser);
  await grace.page.goto(url);
  await grace.page.route('**/members/*', (route) => route.fulfill(fail));
  grace.page.once('dialog', (confirm) => void confirm.accept());

  await leaveBoard(grace.page).click();

  await expect(members(grace.page).getByRole('alert')).toHaveText('something went wrong');
  await expect(leaveBoard(grace.page)).toBeEnabled();
});

test('a member who was removed and then leaves sees their boards', async ({ browser }) => {
  const { ada, grace, url } = await sharedBoard(browser);
  await grace.page.goto(url);
  await expect(leaveBoard(grace.page)).toBeVisible();
  await removeElsewhere(ada.page, url, grace.id);
  grace.page.once('dialog', (confirm) => void confirm.accept());

  await leaveBoard(grace.page).click();

  await expect(grace.page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('an invitation of a member who the page does not show updates the list', async ({ browser }) => {
  const { ada, grace, url } = await adasBoard(browser);
  await expect(memberItems(ada.page)).toHaveCount(1);
  await ada.page.request.post(`/api${url}/members`, { data: { email: grace.email } });

  await invite(ada.page, grace.email);

  await expect(members(ada.page).getByRole('alert')).toHaveText('that user is already a member');
  await expect(memberItems(ada.page)).toHaveCount(2);
});

test('a card saves another field after its assigned member was removed', async ({ browser }) => {
  const { ada, grace, url } = await sharedBoard(browser);
  await assign(ada.page, `Grace (${grace.email})`);
  await card(ada.page).click();
  await removeElsewhere(ada.page, url, grace.id);
  await dialog(ada.page).getByLabel('Title').fill('Send');
  const request = ada.page.waitForRequest((r) => r.method() === 'PATCH');

  await dialog(ada.page).getByRole('button', { name: 'Save' }).click();

  expect((await request).postDataJSON()).toEqual({ title: 'Send' });
  await expect(dialog(ada.page)).toBeHidden();
  await expect(card(ada.page)).toHaveText('Send');
});
