import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { createTestDatabase } from '../database.js';

/** The built server, run the way `npm start` runs it. */
export async function runServer(databaseUrl: string, settings: Record<string, string> = {}) {
  const child = spawn(process.execPath, ['dist/server/main.js'], {
    env: { ...process.env, LOGIN_FAILURE_LIMIT: '', TRUST_PROXY: '', DATABASE_URL: databaseUrl, PORT: '0', ...settings },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const url = await new Promise<string>((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      const found = /listening on (\S+)/.exec(String(chunk));
      if (found) resolve(found[1]!);
    });
    child.once('exit', (code) => reject(new Error(`The server stopped with code ${code}`)));
  });
  // It listens before its tables are ready, and answers 503 until they are.
  await expect.poll(async () => (await fetch(`${url}/api/me`)).status).toBe(401);
  return {
    url,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      await exited;
    },
  };
}

export const test = base.extend<object, { serverUrl: string }>({
  serverUrl: [
    async ({}, use) => {
      const db = await createTestDatabase();
      const server = await runServer(db.url);
      await use(server.url);
      await server.stop();
      await db.drop();
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ serverUrl }, use) => use(serverUrl),
});

export { expect };

let users = 0;

export async function signUp(page: Page, name = 'Ada', address = '/') {
  await page.goto(address);
  return fillSignUp(page, name);
}

/** Signs up on the sign-up screen that is showing. */
export async function fillSignUp(page: Page, name = 'Ada') {
  const email = `user${++users}-${process.pid}-${Date.now()}@example.com`;
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel(/^Password/).fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  return email;
}

export async function createBoard(page: Page, name = 'Work') {
  await page.getByLabel('Board name').fill(name);
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

export const card = (page: Page, title: string) => page.locator('li.card', { hasText: title });

export async function addList(page: Page, name: string) {
  await page.getByLabel('List name').fill(name);
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(list(page, name)).toBeVisible();
}

export async function addCard(page: Page, listName: string, title: string) {
  await list(page, listName).getByLabel('Card title').fill(title);
  await list(page, listName).getByRole('button', { name: 'Add card' }).click();
  await expect(list(page, listName).locator('li.card').last()).toHaveText(title);
}

export async function expectCards(page: Page, listName: string, titles: string[]) {
  await expect(list(page, listName).locator('li.card')).toHaveText(titles);
}

/** Signs up, and makes a board with "To do" (cards A, B, C) and an empty "Done". */
export async function boardWithCards(page: Page) {
  await signUp(page);
  await createBoard(page);
  await addList(page, 'To do');
  await addList(page, 'Done');
  for (const title of ['A', 'B', 'C']) await addCard(page, 'To do', title);
}

/** Drags with the mouse and lets go over the middle of the target. */
export async function drag(page: Page, source: Locator, target: Locator) {
  // Hovering waits until a card has stopped sliding.
  await target.hover();
  const to = (await target.boundingBox())!;
  await source.hover();
  const from = (await source.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 10, from.y + from.height / 2 + 2, { steps: 3 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 15 });
  await page.mouse.up();
}

/**
 * For 50 ms after a drop, dnd-kit swallows clicks and clears every text selection, on a timer of its
 * own. A test can click or fill within that time; a person is never that fast. Needs
 * `page.clock.install()`.
 */
export const afterDrop = (page: Page) => page.clock.runFor(50);

/** Runs the action and waits until the server has answered the move. */
export async function moveSaved(page: Page, action: () => Promise<unknown>) {
  const answered = page.waitForResponse((res) => res.url().endsWith('/move') && res.status() === 200);
  await action();
  await answered;
}
