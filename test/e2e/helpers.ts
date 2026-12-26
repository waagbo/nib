import { expect, type Locator, type Page } from "@playwright/test";

export async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase()}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/");
  await page.getByRole("button", { name: "New here? Sign up" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("password123");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  return email;
}

export async function newBoard(page: Page, lists: string[]) {
  await page.getByLabel("New board name").fill("Launch");
  await page.getByRole("button", { name: "Create board" }).click();
  for (const name of lists) {
    await page.getByLabel("New list name").fill(name);
    await page.getByRole("button", { name: "Add list" }).click();
    await expect(list(page, name)).toBeVisible();
  }
}

export const list = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
export const titles = (column: Locator) => column.locator(".card .title");
export const card = (page: Page, title: string) => page.locator(".lists .card", { hasText: title });

export async function addCard(page: Page, listName: string, title: string) {
  const column = list(page, listName);
  await column.getByLabel("New card title").fill(title);
  await column.getByRole("button", { name: "Add" }).click();
  await expect(card(page, title)).toBeVisible();
}

export async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 4, { steps: 15 });
  await page.mouse.up();
}

/** Resolves when the server has stored the next card move. */
export const moved = (page: Page) =>
  page.waitForResponse((r) => r.url().endsWith("/move") && r.ok());
