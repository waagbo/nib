import { expect, type Browser, type Locator, type Page } from "@playwright/test";

export const PASSWORD = "correct horse";
let count = 0;
export const uniqueEmail = (name: string) =>
  `${name.toLowerCase()}.${process.pid}.${Date.now()}.${++count}@example.com`;

/** Signs a new user up through the API; the page shares the cookie. */
export async function signedUp(page: Page, name = "Ada") {
  const email = uniqueEmail(name);
  const res = await page.request.post("/api/signup", { data: { name, email, password: PASSWORD } });
  expect(res.status()).toBe(201);
  return { ...(await res.json() as { id: number; name: string }), email };
}

export async function api(page: Page, method: "post" | "patch" | "delete", url: string, data?: object) {
  const res = await page.request[method](url, { data });
  expect(res.ok(), `${method} ${url}: ${res.status()}`).toBeTruthy();
  return res.status() === 204 ? null : res.json();
}

/** A board with lists and cards, made through the API, and open on the page. */
export async function openBoard(page: Page, lists: Record<string, string[]> = {}) {
  const user = await signedUp(page);
  const board = await api(page, "post", "/api/boards", { name: "Work" });
  const listIds: Record<string, number> = {};
  const cardIds: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    listIds[name] = (await api(page, "post", `/api/boards/${board.id}/lists`, { name })).id;
    for (const title of titles) {
      cardIds[title] = (await api(page, "post", `/api/lists/${listIds[name]}/cards`, { title })).id;
    }
  }
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();
  return { user, board, listIds, cardIds };
}

/** A second person in their own browser, a member of the board. */
export async function teammate(browser: Browser, owner: Page, boardId: number, name = "Grace") {
  const context = await browser.newContext();
  const page = await context.newPage();
  const user = await signedUp(page, name);
  await api(owner, "post", `/api/boards/${boardId}/members`, { email: user.email });
  return { page, user, close: () => context.close() };
}

export const list = (page: Page, name: string): Locator => page.getByRole("region", { name: `List ${name}` });
export const titles = (page: Page, name: string) => list(page, name).getByTestId("card-title");
export const card = (page: Page, title: string) => page.getByRole("button", { name: new RegExp(`^Open card ${title}`) });
export const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
