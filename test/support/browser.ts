import { expect, type Page } from "@playwright/test";

import { password } from "./password.js";

export { password };

export async function signUp(page: Page, url: string, email: string, name = "Ada Lovelace") {
  await page.goto(url);
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
}

/** How far the page scrolls sideways, which on a phone it should not. */
export const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

export const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });

export async function createBoard(page: Page, name: string) {
  await page.getByLabel("New board name").fill(name);
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(heading(page, name)).toBeVisible();
}

/** The list of Members on the Board screen. */
export const members = (page: Page) => page.getByRole("list", { name: "Members" });

export async function addMember(page: Page, email: string) {
  await page.getByLabel("Add a member by email").fill(email);
  await page.getByRole("button", { name: "Add member" }).click();
}

export async function addList(page: Page, name: string) {
  await page.getByLabel("Add a list").fill(name);
  await page.getByRole("button", { name: "Add list" }).click();
}
