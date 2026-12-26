import { randomBytes } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';

export async function signUp(page: Page, name = 'Ada') {
  const email = `${randomBytes(6).toString('hex')}@example.com`;
  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  return { email, password: 'correct horse' };
}

export async function createBoard(page: Page, name: string) {
  await page.getByLabel('New board name').fill(name);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

/** Shows the board's members and actions, which a phone keeps in a menu. Does nothing elsewhere. */
export async function openBoardMenu(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const menu = page.getByRole('button', { name: 'Board menu' });
  if ((await menu.isVisible()) && (await menu.getAttribute('aria-expanded')) === 'false') await menu.click();
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
export const card = (page: Page, title: string) => page.getByTestId('card').filter({ hasText: title });
export const titles = (page: Page, listName: string) => list(page, listName).getByTestId('card');

export async function addList(page: Page, name: string) {
  await page.getByLabel('New list name').fill(name);
  await page.getByRole('button', { name: 'Add list' }).click();
  await expect(list(page, name)).toBeVisible();
}

export async function addCard(page: Page, listName: string, title: string) {
  await list(page, listName).getByLabel('New card title').fill(title);
  await list(page, listName).getByRole('button', { name: 'Add card' }).click();
  await expect(card(page, title)).toBeVisible();
}

export interface Point {
  x: number;
  y: number;
}

export async function centre(target: Locator): Promise<Point> {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const steps = (from: Point, to: Point, count: number) =>
  Array.from({ length: count }, (_, i) => ({
    x: from.x + ((to.x - from.x) * (i + 1)) / count,
    y: from.y + ((to.y - from.y) * (i + 1)) / count,
  }));

async function mouseDrag(page: Page, from: Point, to: Point) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (const point of steps(from, to, 20)) {
    await page.mouse.move(point.x, point.y);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(100);
  await page.mouse.up();
}

/**
 * One finger, sent through Chrome's own input pipeline, so that the browser decides between
 * scrolling and dragging as it would for a real touch. `holdMs` is how long it rests first.
 */
export async function touch(page: Page, from: Point, to: Point, holdMs: number) {
  const chrome = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) =>
    chrome.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [from]);
  await page.waitForTimeout(holdMs);
  for (const point of steps(from, to, 20)) {
    await send('touchMove', [point]);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(100);
  await send('touchEnd', []);
  await chrome.detach();
}

/** Drags the way the device does: a held finger, or the mouse. */
export async function dragWithoutWaiting(page: Page, hasTouch: boolean, from: Point, to: Point) {
  if (hasTouch) await touch(page, from, to, 400);
  else await mouseDrag(page, from, to);
  // The card is still settling for a moment, and can't be picked up or measured until then.
  await page.waitForTimeout(400);
}

/** Drags, and waits for the server to have saved the move. */
export async function drag(page: Page, hasTouch: boolean, from: Point, to: Point) {
  const saved = page.waitForResponse((response) => response.url().endsWith('/move') && response.ok());
  await dragWithoutWaiting(page, hasTouch, from, to);
  await saved;
}

/** What a faked server failure answers. */
export const failure = { status: 500, json: { error: 'something went wrong' } };
