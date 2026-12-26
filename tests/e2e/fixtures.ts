import { test as base, expect, type Browser, type Locator, type Page } from '@playwright/test';

export { expect };

/** Fails a test whose page threw, or had something blocked by the content security policy. */
export const test = base.extend<{ cleanPage: void }>({
  cleanPage: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => /Content Security Policy/i.test(message.text()) && problems.push(message.text()));
      await use();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

let count = 0;
const unique = () => `${Date.now()}-${process.pid}-${++count}`;

/** Signs a new person up through the API; the page's browser is then logged in as them. */
export async function signUp(page: Page, name = 'Ada') {
  const email = `${name.toLowerCase()}-${unique()}@example.com`;
  const answer = await page.request.post('/api/signup', { data: { name, email, password: 'correct horse' } });
  expect(answer.status()).toBe(201);
  return (await answer.json()) as { id: number; name: string; email: string };
}

/** A board made through the API, with lists and their cards, and opened. */
export async function openBoard(page: Page, lists: Record<string, string[]> = {}) {
  if (!(await page.request.get('/api/me')).ok()) await signUp(page);
  const post = async (path: string, data: object) => (await page.request.post(path, { data })).json();
  const board = await post('/api/boards', { name: 'Release' });
  const cards: Record<string, number> = {};
  const listIds: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    const list = await post(`/api/boards/${board.id}/lists`, { name });
    listIds[name] = list.id;
    for (const title of titles) cards[title] = (await post(`/api/lists/${list.id}/cards`, { title })).id;
  }
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole('heading', { name: 'Release' })).toBeVisible();
  return { id: board.id as number, cards, lists: listIds };
}

/** A second person, in a browser of their own, who is a member of the board. */
export async function member(browser: Browser, owner: Page, boardId: number, name = 'Mia') {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  const page = await context.newPage();
  const user = await signUp(page, name);
  await owner.request.post(`/api/boards/${boardId}/members`, { data: { email: user.email } });
  return { page, user, close: () => context.close() };
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
export const card = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}\\b`) });
export const titles = (page: Page, name: string) => list(page, name).getByTestId('card-title');

/** Drags with the mouse, or on a touch screen by pressing and holding first. */
export async function drag(page: Page, from: Locator, to: Locator) {
  await to.scrollIntoViewIfNeeded();
  const phone = test.info().project.name === 'phone';
  if (!phone) {
    const [a, b] = [(await from.boundingBox())!, (await to.boundingBox())!];
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await page.mouse.up();
    return;
  }
  // On the phone the next list is mostly off the screen: hold the card at the edge and the board scrolls.
  await from.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const session = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  const start = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  await touch('touchStart', start.x, start.y);
  await page.waitForTimeout(400);
  const width = page.viewportSize()!.width;
  const b = (await to.boundingBox())!;
  const end = { x: Math.min(b.x + b.width / 2, width - 40), y: b.y + b.height / 2 };
  for (let step = 1; step <= 12; step++) {
    await touch('touchMove', start.x + ((end.x - start.x) * step) / 12, start.y + ((end.y - start.y) * step) / 12);
    await page.waitForTimeout(30);
  }
  await page.waitForTimeout(150);
  await touch('touchEnd');
}
