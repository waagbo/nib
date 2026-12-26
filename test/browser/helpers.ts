import { randomBytes } from 'node:crypto';
import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test';

export const newEmail = () => `user-${randomBytes(6).toString('hex')}@example.com`;
export const PASSWORD = 'correct horse';

/**
 * The header a proxy would send for an address that no one else has. The limits count by
 * address, and all the tests sign up from this computer.
 */
export function ownAddress() {
  const [a, b, c] = randomBytes(3);
  return { 'x-forwarded-for': `10.${a}.${b}.${c}` };
}

/** Signs up without the screens; the page keeps the session cookie. */
export async function signedUp(caller: Caller, name = 'Ada') {
  const email = newEmail();
  const response = await requests(caller).post('/api/signup', {
    data: { name, email, password: PASSWORD },
    headers: ownAddress(),
  });
  expect(response.status()).toBe(201);
  const { id } = await response.json();
  return { id: id as number, email, name };
}

/** Who sends a request: the user of a page, or one without a screen, such as the `request` fixture. */
type Caller = Page | APIRequestContext;
const requests = (caller: Caller) => ('request' in caller ? caller.request : caller);

export async function makeBoard(owner: Caller, lists: Record<string, string[]>) {
  const post = async (path: string, data: object) => (await requests(owner).post(path, { data })).json();
  const board = await post('/api/boards', { name: 'Work' });
  const listIds: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    listIds[name] = (await post(`/api/boards/${board.id}/lists`, { name })).id;
    for (const title of titles) await post(`/api/lists/${listIds[name]}/cards`, { title });
  }
  return { id: board.id as number, lists: listIds };
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
/** A card on the board, and not another item that has the words. */
export const card = (page: Page, title: string) =>
  page.getByRole('listitem').filter({ has: page.locator('[data-card]') }).filter({ hasText: title });
export const cardsOn = (page: Page, name: string) => list(page, name).getByRole('listitem');

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Real touch events, which Playwright has no call of its own for. */
export async function touch(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  return {
    start: (point: { x: number; y: number }) => send('touchStart', point),
    async move(from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
      for (let step = 1; step <= steps; step++) {
        await send('touchMove', {
          x: from.x + ((to.x - from.x) * step) / steps,
          y: from.y + ((to.y - from.y) * step) / steps,
        });
        await page.waitForTimeout(20);
      }
    },
    end: () => send('touchEnd'),
  };
}

/** Drags a card onto another card or a list, by finger on the phone and by mouse on the desktop. */
export async function drag(page: Page, isMobile: boolean, source: Locator, target: Locator) {
  await source.scrollIntoViewIfNeeded();
  const from = await centre(source);
  const to = await centre(target);
  if (isMobile) {
    const finger = await touch(page);
    await finger.start(from);
    await page.waitForTimeout(400);
    let at = from;
    const { width } = page.viewportSize()!;
    // A target off the screen: hold the card near the edge until the lists have scrolled to it.
    // The nearer the edge, the faster they scroll, so not too near.
    if (to.x > width - 40) {
      const edge = { x: width - 60, y: to.y };
      await finger.move(at, edge);
      for (let wait = 0; wait < 100 && (await centre(target)).x > width - 90; wait++) {
        await page.waitForTimeout(20);
      }
      // Back to the middle, where nothing scrolls.
      at = { x: width / 2, y: to.y };
      await finger.move(edge, at, 1);
      await page.waitForTimeout(100);
    }
    // Follow the target sideways, but not down: it moves down as it makes room.
    await finger.move(at, { x: (await centre(target)).x, y: to.y });
    await page.waitForTimeout(150);
    await finger.end();
  } else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await page.mouse.up();
  }
}

/** Waits for the server to have answered the move that `act` makes. */
export async function saving(page: Page, act: () => Promise<void>) {
  const saved = page.waitForResponse((r) => r.url().endsWith('/move'));
  await act();
  expect((await saved).status()).toBe(200);
}

/** Picks a card up with the keyboard, presses the arrows, and puts it down. */
export async function moveByKeyboard(page: Page, title: string, ...arrows: string[]) {
  await page.getByRole('button', { name: title, exact: true }).focus();
  for (const key of ['Space', ...arrows, 'Space']) {
    await page.keyboard.press(key);
    await page.waitForTimeout(200);
  }
}

export async function addMember(owner: Caller, boardId: number, email: string) {
  const response = await requests(owner).post(`/api/boards/${boardId}/members`, { data: { email } });
  expect(response.status()).toBe(201);
}
