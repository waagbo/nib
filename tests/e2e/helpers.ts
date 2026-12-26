import { randomBytes, randomUUID } from 'node:crypto';
import { expect, test as base, type Browser, type Locator, type Page, type Route } from '@playwright/test';

/** An address that no other test has, as the proxy in front of the server would report it. */
export const newAddress = () => `10.${[...randomBytes(3)].join('.')}`;

/**
 * Each test is a visitor of its own, also in the browsers it opens itself. So the rate limits, which count
 * per address, hold for the tests as they do for anyone.
 */
export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => use({ 'x-forwarded-for': newAddress() }),
});

export const newEmail = () => `${randomUUID()}@example.test`;

/** Signs a user up through the API; the page shares the cookie. */
export async function signedUp(page: Page, name = 'Ada') {
  const email = newEmail();
  const answer = await page.request.post('/api/signup', { data: { name, email, password: 'correct horse' } });
  expect(answer.status()).toBe(201);
  return email;
}

export async function post<T = { id: number }>(page: Page, path: string, data: object): Promise<T> {
  const answer = await page.request.post(path, { data });
  expect(answer.ok()).toBe(true);
  return answer.json();
}

/** Signs a user up, makes a board with these lists and cards, and opens it. */
export async function openBoard(page: Page, lists: Record<string, string[]>) {
  const email = await signedUp(page);
  const board = await post(page, '/api/boards', { name: 'Work' });
  const listIds: number[] = [];
  const cardIds: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    const list = await post(page, `/api/boards/${board.id}/lists`, { name });
    listIds.push(list.id);
    for (const title of titles) cardIds[title] = (await post(page, `/api/lists/${list.id}/cards`, { title })).id;
  }
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole('heading', { name: 'Work' })).toBeVisible();
  return { id: board.id, listIds, cardIds, email };
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
export const card = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
export const cardsIn = (page: Page, name: string) => list(page, name).getByRole('listitem');

export const members = (page: Page) => page.getByRole('region', { name: 'Members' });
export const member = (page: Page, name: string) => members(page).getByRole('listitem').filter({ hasText: name });

/** A second user, in a browser of their own. */
export async function otherUser(browser: Browser, name = 'Grace') {
  const page = await (await browser.newContext()).newPage();
  const email = await signedUp(page, name);
  return { page, email, close: () => page.context().close() };
}

/** Answers the question that the next click raises, and returns what it asked. */
export function answerNextQuestion(page: Page, answer: 'yes' | 'no') {
  return new Promise<string>((resolve) =>
    page.once('dialog', (dialog) => {
      resolve(dialog.message());
      void (answer === 'yes' ? dialog.accept() : dialog.dismiss());
    }),
  );
}

/** Drags with the mouse, to a point `below` pixels under the middle of the target. */
export async function drag(page: Page, source: Locator, target: Locator, below = 0) {
  // A card that was just dropped still glides to its place; measure after that.
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  const from = (await source.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2 + below, { steps: 20 });
  // The order follows the pointer a frame later.
  await page.waitForTimeout(150);
  await page.mouse.up();
}

/** Drops a card and waits until the server has answered. */
export async function moveByDrag(page: Page, source: Locator, target: Locator, below = 0) {
  const saved = page.waitForResponse((response) => response.url().endsWith('/move'));
  await drag(page, source, target, below);
  expect((await saved).status()).toBe(200);
}

export const down = (route: Route) => route.fulfill({ status: 503, json: { error: 'The database cannot be reached.' } });

/** The server handles the request, and its answer is lost on the way back. */
export const loseAnswer = async (route: Route) => {
  await route.fetch();
  await route.abort();
};

/** Holds matching requests back until `release` is called, which then lets `handle` answer them. */
export async function holdBack(page: Page, url: string, handle: (route: Route) => Promise<void> = (route) => route.continue()) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    await released;
    await handle(route);
  });
  return release;
}

/** What the Content Security Policy refuses from now on. */
export async function violations(page: Page) {
  const found: string[] = [];
  await page.exposeFunction('refused', (what: string) => found.push(what));
  await page.addInitScript(() =>
    addEventListener('securitypolicyviolation', (event) =>
      (window as unknown as { refused: (what: string) => void }).refused(
        `${event.violatedDirective} ${event.blockedURI}`,
      ),
    ),
  );
  return found;
}
