// What a person does on the screens, for the browser tests.
import { randomBytes } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';

export const newEmail = () => `${randomBytes(6).toString('hex')}@example.com`;

export async function logIn(page: Page, email: string) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Log in' }).click();
}

/** From the log in screen, which is what the signed-out see. */
export async function signUp(page: Page, email = newEmail(), name = 'Ada') {
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();
}

export async function createBoard(page: Page, name: string) {
  await page.getByLabel('Board name').fill(name);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

export const list = (page: Page, name: string) => page.getByRole('region', { name });
export const cards = (page: Page, listName: string) => list(page, listName).getByRole('listitem');

export async function addList(page: Page, name: string) {
  await page.getByLabel('List name').fill(name);
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(list(page, name)).toBeVisible();
}

export async function addCard(page: Page, listName: string, title: string) {
  await list(page, listName).getByLabel('Card title').fill(title);
  await list(page, listName).getByRole('button', { name: 'Add card' }).click();
  await expect(cards(page, listName).filter({ hasText: title })).toBeVisible();
}

/** Drags with the mouse, in steps, as the drag and drop library expects of a person. */
export async function drag(page: Page, from: Locator, to: Locator) {
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  const x = start.x + start.width / 2;
  const y = start.y + start.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 10, y + 10, { steps: 5 });
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 20 });
  // Wait for the other cards to make room before letting go.
  await page.waitForTimeout(300);
  await page.mouse.up();
}

export const moved = (page: Page) =>
  page.waitForResponse((response) => response.url().endsWith('/move') && response.ok());

export const listsSaved = (page: Page) =>
  page.waitForResponse((response) => response.request().method() === 'PATCH' && response.ok());

export async function boardWithTwoLists(page: Page) {
  await page.goto('/');
  await signUp(page);
  await createBoard(page, 'Release');
  await addList(page, 'To do');
  await addList(page, 'Done');
}

/** Adds a card behind the page's back, as someone else would. */
export async function addCardElsewhere(page: Page, listName: string, title: string) {
  const boardId = page.url().split('/').pop();
  const board = await (await page.request.get(`/api/boards/${boardId}`)).json();
  const { id } = board.lists.find((l: { name: string }) => l.name === listName);
  await page.request.post(`/api/lists/${id}/cards`, { data: { title } });
}
