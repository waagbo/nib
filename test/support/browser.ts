import type { Page } from "@playwright/test";

export const password = "analytical";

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
