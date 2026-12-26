import { expect, type Page } from '@playwright/test';

let people = 0;

/** The card moves that the page sends from now. */
export function sentMoves(page: Page) {
  const moves: string[] = [];
  page.on('request', (r) => r.url().endsWith('/move') && moves.push(r.url()));
  return moves;
}

/** A new user with a board, its lists and their cards. The page shows the board. */
export async function openBoard(page: Page, lists: Record<string, string[]>) {
  const post = async (url: string, data: object) => (await page.request.post(url, { data })).json();
  const email = `open-${process.pid}-${++people}@example.com`;
  await post('/api/signup', { name: 'Ada', email, password: 'correct horse' });
  const board = await post('/api/boards', { name: 'Launch' });
  for (const [name, titles] of Object.entries(lists)) {
    const list = await post(`/api/boards/${board.id}/lists`, { name });
    for (const title of titles) await post(`/api/lists/${list.id}/cards`, { title });
  }
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole('region', { name: Object.keys(lists)[0] })).toBeVisible();
}

export const cards = (page: Page, list: string) => page.getByRole('region', { name: list }).getByRole('listitem');

export const moveSaved = (page: Page) => page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());
