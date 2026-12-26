import { expect, type Page } from '@playwright/test';

export const list = (page: Page, name: string) => page.getByRole('region', { name });
export const card = (page: Page, title: string) => page.getByRole('button', { name: title, exact: true });
export const cardsIn = (page: Page, name: string) => list(page, name).getByRole('button', { name: /^Card / });

/** A new User with a Board that has the List "To do" with Card A and Card B. */
export async function boardPage(page: Page, email: string) {
  await page.request.post('/api/signup', { data: { name: 'T', email, password: 'correct horse' } });
  const board = await (await page.request.post('/api/boards', { data: { name: 'B' } })).json();
  const todo = await (await page.request.post(`/api/boards/${board.id}/lists`, { data: { name: 'To do' } })).json();
  for (const title of ['Card A', 'Card B']) {
    await page.request.post(`/api/lists/${todo.id}/cards`, { data: { title } });
  }
  await page.goto(`/boards/${board.id}`);
  await expect(card(page, 'Card B')).toBeVisible();
}

export const dialog = (page: Page) => page.getByRole('dialog');

export const members = (page: Page) => page.getByRole('region', { name: 'Members' });

/** Adds a List through the API, to the Board that the page shows. The screen gets it at the next load. */
export async function addListByApi(page: Page, name: string) {
  const boardId = new URL(page.url()).pathname.split('/')[2];
  await page.request.post(`/api/boards/${boardId}/lists`, { data: { name } });
}
