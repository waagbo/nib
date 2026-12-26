import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import { addCard, cards, createBoard, drag, list, newEmail, addList, signUp } from './board-page.js';

/** Someone else, in a browser of their own, signed up and on My boards. */
async function newPerson(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  const email = newEmail();
  await page.goto('/');
  await signUp(page, email, name);
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  return { page, email };
}

const members = (page: Page) => page.getByRole('region', { name: 'Members' });
const member = (page: Page, email: string) => members(page).getByRole('listitem').filter({ hasText: email });

async function invite(page: Page, email: string) {
  await page.getByLabel('Email to invite').fill(email);
  await page.getByRole('button', { name: 'Invite' }).click();
}

/** Ada on a new board with a list, and Grace, invited and looking at it too. */
async function boardWithGrace(page: Page, browser: Browser) {
  const adaEmail = newEmail();
  await page.goto('/');
  await signUp(page, adaEmail);
  await createBoard(page, 'Release');
  await addList(page, 'To do');
  const grace = await newPerson(browser, 'Grace');
  await invite(page, grace.email);
  await expect(member(page, grace.email)).toBeVisible();

  await grace.page.reload();
  await grace.page.getByRole('link', { name: 'Release' }).click();
  await expect(list(grace.page, 'To do')).toBeVisible();
  return { ada: { page, email: adaEmail }, grace };
}

const removeButton = (page: Page, email: string) => member(page, email).getByRole('button', { name: /^Remove / });
const leaveButton = (page: Page) => page.getByRole('button', { name: 'Leave board' });
const lostAccess = (page: Page) => page.getByText('This board does not exist, or you are not a member of it.');

/** Holds every removal until the test lets it through. */
async function holdRemovals(page: Page) {
  const held: Route[] = [];
  await page.route('**/api/boards/*/members/*', (route) => void held.push(route));
  return held;
}

test('the owner invites by email, and the two work on the board together', async ({ page, browser }) => {
  await page.goto('/');
  await signUp(page);
  await createBoard(page, 'Release');
  await addList(page, 'To do');
  const grace = await newPerson(browser, 'Grace');

  await invite(page, 'nobody@example.com');
  await expect(page.getByRole('alert')).toContainText('no user with that email');
  await expect(page.getByLabel('Email to invite')).toHaveValue('nobody@example.com');

  await invite(page, grace.email.toUpperCase());

  await expect(member(page, grace.email)).toContainText('Grace');
  await expect(page.getByLabel('Email to invite')).toHaveValue('');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await grace.page.reload();
  await grace.page.getByRole('link', { name: 'Release' }).click();
  await addCard(grace.page, 'To do', 'Write notes');
  await page.reload();
  await expect(cards(page, 'To do')).toHaveText(['Write notes']);
});

test('the owner has invite and remove controls, others a leave control', async ({ page, browser }) => {
  const { ada, grace } = await boardWithGrace(page, browser);

  await expect(members(page).getByRole('button', { name: /^Remove / })).toHaveCount(1);
  await expect(member(page, ada.email).getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Leave board' })).toHaveCount(0);

  await expect(member(grace.page, ada.email)).toContainText('Ada');
  await expect(member(grace.page, grace.email)).toContainText('Grace');
  await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeVisible();
  await expect(grace.page.getByRole('button', { name: /^Remove / })).toHaveCount(0);
  await expect(grace.page.getByLabel('Email to invite')).toHaveCount(0);
});

test('a removed member’s open board says so at their next change', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);

  await member(page, grace.email).getByRole('button', { name: /^Remove / }).click();
  await expect(member(page, grace.email)).toHaveCount(0);

  await list(grace.page, 'To do').getByLabel('Card title').fill('Too late');
  await list(grace.page, 'To do').getByLabel('Card title').press('Enter');

  await expect(grace.page.getByText('This board does not exist, or you are not a member of it.')).toBeVisible();
  await grace.page.getByRole('link', { name: 'My boards' }).click();
  await expect(grace.page.getByText('You have no boards yet')).toBeVisible();
  await page.reload();
  await expect(list(page, 'To do')).toBeVisible();
  await expect(cards(page, 'To do')).toHaveCount(0);
});

test('a member leaves, and is back on My boards without it', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);

  await grace.page.getByRole('button', { name: 'Leave board' }).click();

  await expect(grace.page).toHaveURL('/');
  await expect(grace.page.getByText('You have no boards yet')).toBeVisible();
  await page.reload();
  await expect(members(page).getByRole('listitem')).toHaveCount(1);
});

test('a member who left is listed once when invited back to the owner’s open board', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);
  await grace.page.getByRole('button', { name: 'Leave board' }).click();
  await expect(grace.page).toHaveURL('/');

  await invite(page, grace.email);

  await expect(page.getByLabel('Email to invite')).toHaveValue('');
  await expect(member(page, grace.email)).toHaveCount(1);
});

test('a failed removal says why, and can be tried again', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);
  const held = await holdRemovals(page);

  await removeButton(page, grace.email).click();
  await expect(removeButton(page, grace.email)).toBeDisabled();
  await expect.poll(() => held.length).toBe(1);
  await held[0]!.abort();

  await expect(page.getByRole('alert')).toContainText('could not reach the server');
  await expect(removeButton(page, grace.email)).toBeEnabled();
  await removeButton(page, grace.email).click();
  await expect.poll(() => held.length).toBe(2);
  await held[1]!.continue();
  await expect(member(page, grace.email)).toHaveCount(0);
});

test('a failed leave stays on the board, says why, and can be tried again', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);
  const boardUrl = grace.page.url();
  const held = await holdRemovals(grace.page);

  await leaveButton(grace.page).click();
  await expect(leaveButton(grace.page)).toBeDisabled();
  await expect.poll(() => held.length).toBe(1);
  await held[0]!.abort();

  await expect(grace.page.getByRole('alert')).toContainText('could not reach the server');
  await expect(leaveButton(grace.page)).toBeEnabled();
  await expect(grace.page).toHaveURL(boardUrl);
  await leaveButton(grace.page).click();
  await expect.poll(() => held.length).toBe(2);
  await held[1]!.continue();
  await expect(grace.page).toHaveURL('/');
});

test('someone who goes to another board while leaving stays there', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);
  const held = await holdRemovals(grace.page);
  await leaveButton(grace.page).click();
  await expect.poll(() => held.length).toBe(1);
  await grace.page.getByRole('link', { name: 'My boards' }).click();
  await createBoard(grace.page, 'Other');
  const otherUrl = grace.page.url();

  const answered = grace.page.waitForResponse((response) => response.request().method() === 'DELETE');
  await held[0]!.continue();
  await (await answered).finished();

  // Something more is done there, by which time the leave has been dealt with.
  await addList(grace.page, 'Later');
  await expect(grace.page).toHaveURL(otherUrl);
});

test('a removed member finds out by dragging a card', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);
  await addList(grace.page, 'Done');
  await addCard(grace.page, 'To do', 'Write notes');
  await removeButton(page, grace.email).click();
  await expect(member(page, grace.email)).toHaveCount(0);

  await drag(grace.page, cards(grace.page, 'To do').first(), list(grace.page, 'Done').getByRole('list'));

  await expect(lostAccess(grace.page)).toBeVisible();
});

test('a removed member finds out by pressing Leave', async ({ page, browser }) => {
  const { grace } = await boardWithGrace(page, browser);
  const boardUrl = grace.page.url();
  await removeButton(page, grace.email).click();
  await expect(member(page, grace.email)).toHaveCount(0);

  await leaveButton(grace.page).click();

  await expect(lostAccess(grace.page)).toBeVisible();
  await expect(grace.page).toHaveURL(boardUrl);
});
