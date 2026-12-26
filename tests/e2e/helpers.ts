import { randomInt, randomUUID } from 'node:crypto';
import { expect, test as base, type Browser, type Page } from '@playwright/test';

const address = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => use({ 'X-Forwarded-For': address() }),
});

export async function signup(page: Page, name = 'Ada') {
  const email = `${name.split(" ")[0].toLowerCase()}-${randomUUID()}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('password123');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  return { name, email };
}

/** Someone else, in a browser of their own. */
export async function otherPerson(browser: Browser, name: string) {
  const context = await browser.newContext({ extraHTTPHeaders: { 'X-Forwarded-For': address() } });
  const page = await context.newPage();
  return { page, context, ...(await signup(page, name)) };
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
export const card = (page: Page, title: string) =>
  page.locator('li[aria-roledescription="sortable"]').filter({ hasText: title });
/** The card titles in a list, top to bottom. */
export const titles = (page: Page, name: string) => list(page, name).locator('li > span:first-child');

/** Waits until the server has answered everything the page sent. */
export const settled = (page: Page) => page.waitForLoadState('networkidle');

/** Sets up a board through the API, as the person logged in on the page, and opens it. */
export async function makeBoard(page: Page, lists: Record<string, string[]>, name = 'Project') {
  const post = async (url: string, data: object) => {
    const response = await page.request.post(url, { data });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const board = await post('/api/boards', { name });
  const ids: Record<string, number> = {};
  for (const [listName, cards] of Object.entries(lists)) {
    ids[listName] = (await post(`/api/boards/${board.id}/lists`, { name: listName })).id;
    for (const title of cards) {
      ids[title] = (await post(`/api/lists/${ids[listName]}/cards`, { title })).id;
    }
  }
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
  return { id: board.id as number, ids };
}

export async function drag(page: Page, from: string, to: ReturnType<Page['locator']>) {
  const start = (await card(page, from).boundingBox())!;
  const end = (await to.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 10, start.y + start.height / 2, { steps: 3 });
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 12 });
  await page.mouse.up();
}
