import { randomInt, randomUUID } from "node:crypto";
import { test as base, expect, type Locator, type Page } from "@playwright/test";

export { expect };
export const password = "correct horse";

export const test = base.extend({
  extraHTTPHeaders: async ({}, use) => {
    await use({ "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}` });
  },
});

export const uniqueEmail = () => `${randomUUID()}@example.com`;

export async function signUp(page: Page, name = "Ada") {
  const email = uniqueEmail();
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  return { name, email };
}

export async function createBoard(page: Page, name = "Roadmap") {
  await page.getByLabel("New board").fill(name);
  await page.getByRole("button", { name: "Create board" }).click();
  await page.getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

export const list = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

export const card = (scope: Page | Locator, title: string) => scope.getByRole("button", { name: title });

export async function addList(page: Page, name: string) {
  await page.getByLabel("New list").fill(name);
  await page.getByRole("button", { name: "Add list" }).click();
  await expect(list(page, name)).toBeVisible();
}

export async function addCard(page: Page, listName: string, title: string) {
  await list(page, listName).getByLabel("New card").fill(title);
  await list(page, listName).getByRole("button", { name: "Add card" }).click();
  await expect(card(list(page, listName), title)).toBeVisible();
}

export async function drag(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
  await page.mouse.up();
}
