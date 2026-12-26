import { randomInt, randomUUID } from 'node:crypto';
import { expect, test as base, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';

// Each person comes from an address of their own, as far as the server's limits know.
const address = () => ({ 'x-forwarded-for': `203.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}` });

/** Errors the browser code threw, and anything the security policy blocked. */
function watch(page: Page, problems: string[]) {
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (entry) => {
    if (entry.text().includes('Content Security Policy')) problems.push(entry.text());
  });
}

export const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({}, use) => {
      const problems: string[] = [];
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
  page: async ({ page, problems }, use) => {
    await page.setExtraHTTPHeaders(address());
    watch(page, problems);
    await use(page);
  },
});

export { expect };

export interface Account {
  name: string;
  email: string;
  password: string;
}

export const account = (name = 'Ada'): Account => ({ name, email: `${randomUUID()}@example.com`, password: 'correct horse' });

export async function signUp(page: Page, who = account()) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign up for a new account' }).click();
  await page.getByLabel('Name').fill(who.name);
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  return who;
}

export async function newPerson(browser: Browser, name: string, options: BrowserContextOptions = {}) {
  const context = await browser.newContext({ ...options, extraHTTPHeaders: address() });
  const page = await context.newPage();
  const who = await signUp(page, account(name));
  return { page, who, context };
}

export async function createBoard(page: Page, name = 'Work') {
  await page.getByLabel('Name of the new board').fill(name);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('button', { name: `Board name: ${name}` })).toBeVisible();
}

export async function addList(page: Page, name: string) {
  await page.getByLabel('Name of a new list').fill(name);
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(list(page, name)).toBeVisible();
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

export const card = (page: Page, title: string) => page.getByTestId('board').getByRole('button', { name: title });

export async function addCard(page: Page, listName: string, title: string) {
  await page.getByLabel(`New card in ${listName}`).fill(title);
  await list(page, listName).getByRole('button', { name: 'Add card' }).click();
  await expect(card(page, title)).toBeVisible();
}

export const titles = (page: Page, listName: string) => list(page, listName).locator('li span:first-child');

/** Lifts a card with the keyboard, and waits until it listens for the next key. */
export async function lift(page: Page, title: string) {
  await card(page, title).focus();
  await page.keyboard.press('Space');
  // What a screen reader is told tells the test when the card is lifted. dnd-kit
  // starts to listen for keys one timer later.
  await expect(page.locator('[id^="DndLiveRegion"]')).toContainText('over droppable area');
  await page.evaluate(() => new Promise((done) => setTimeout(done)));
}

/** Drags with the mouse, in steps, as a hand would. */
export async function drag(page: Page, title: string, target: { x: number; y: number }) {
  const from = (await card(page, title).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 10, { steps: 3 });
  await page.mouse.move(target.x, target.y, { steps: 15 });
  await page.mouse.up();
}

export async function centre(page: Page, title: string) {
  const box = (await card(page, title).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}
