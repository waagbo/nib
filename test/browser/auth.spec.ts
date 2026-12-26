import { expect, test, type Page } from "@playwright/test";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());

const password = "analytical";

async function signUp(page: Page, email: string) {
  await page.goto(server.url);
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.getByLabel("Name").fill("Ada Lovelace");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
}

const myBoards = (page: Page) => page.getByRole("heading", { name: "My boards" });
const loginScreen = (page: Page) => page.getByRole("heading", { name: "Log in" });

test("a visitor signs up, is logged in at once, logs out and logs back in", async ({ page }) => {
  await signUp(page, "ada@example.com");
  await expect(myBoards(page)).toBeVisible();
  await expect(page.getByText("Ada Lovelace")).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(loginScreen(page)).toBeVisible();
  await page.reload();
  await expect(loginScreen(page)).toBeVisible();

  await page.getByLabel("Email").fill("ADA@example.com");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(myBoards(page)).toBeVisible();
});

test("errors are shown on the log in and sign up screen", async ({ page }) => {
  await signUp(page, "grace@example.com");
  await page.getByRole("button", { name: "Log out" }).click();

  await page.getByLabel("Email").fill("grace@example.com");
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");

  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await expect(page.getByRole("alert")).toBeHidden();
  await page.getByLabel("Name").fill("Grace");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("The password needs at least 8 characters");

  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("That email is already in use");
});

test("a User whose login has ended is sent back to the log in screen", async ({ page, context }) => {
  await signUp(page, "katherine@example.com");
  await expect(myBoards(page)).toBeVisible();

  await context.clearCookies();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));

  await expect(loginScreen(page)).toBeVisible();
});

test("reloading a screen's address keeps the User on the app", async ({ page }) => {
  await signUp(page, "dorothy@example.com");
  await expect(myBoards(page)).toBeVisible();

  await page.goto(`${server.url}/boards/42`);
  await page.reload();

  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
});

test("the screens fit a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

  await page.goto(server.url);
  await expect(loginScreen(page)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);

  await signUp(page, "a-rather-long-address-for-a-small-phone@example.com");
  await expect(myBoards(page)).toBeVisible();
  expect(await overflow()).toBeLessThanOrEqual(0);
});
