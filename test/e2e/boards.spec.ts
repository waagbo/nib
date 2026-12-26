import type { Browser, Page } from "@playwright/test";
import { addCard, addList, card, createBoard, expect, password, signUp, test } from "./app.js";

const members = (page: Page) => page.getByRole("dialog", { name: "Members" });
const openMembers = (page: Page) => page.getByRole("button", { name: /^Members/ }).click();

/** Two people in browsers of their own, the second invited to the first one's board. */
async function pair(page: Page, browser: Browser) {
  await signUp(page, "Olga");
  await createBoard(page, "Shared");
  const context = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    extraHTTPHeaders: { "x-forwarded-for": "10.9.9.9" },
  });
  const theirs = await context.newPage();
  const mika = await signUp(theirs, "Mika");
  await openMembers(page);
  await members(page).getByLabel("Email to invite").fill(mika.email);
  await members(page).getByRole("button", { name: "Invite" }).click();
  await expect(members(page).getByText(mika.email)).toBeVisible();
  await members(page).getByRole("button", { name: "Close" }).click();
  await theirs.reload();
  await theirs.getByRole("link", { name: "Shared" }).click();
  await expect(theirs.getByRole("heading", { name: "Shared" })).toBeVisible();
  return { theirs, mika };
}

test("you log out, and log in again", async ({ page }) => {
  const me = await signUp(page);
  await page.getByRole("button", { name: "Log out" }).click();
  await page.reload();

  await page.getByLabel("Email").fill(me.email);
  await page.getByLabel("Password").fill("wrong horse");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
});

test("the owner renames the board, and deletes it after a question", async ({ page }) => {
  await signUp(page);
  await createBoard(page, "Old");

  await page.getByRole("button", { name: "Rename board" }).click();
  await page.getByLabel("Name of the board").fill("New");
  await page.getByLabel("Name of the board").press("Enter");
  await expect(page.getByRole("heading", { name: "New" })).toBeVisible();

  page.once("dialog", (question) => question.dismiss());
  await page.getByRole("button", { name: "Delete board" }).click();
  await expect(page.getByRole("heading", { name: "New" })).toBeVisible();
  page.once("dialog", (question) => question.accept());
  await page.getByRole("button", { name: "Delete board" }).click();

  await expect(page.getByText("You have no boards yet.")).toBeVisible();
});

test("an email without an account gives a clear message", async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await openMembers(page);

  await members(page).getByLabel("Email to invite").fill("nobody-here@example.com");
  await members(page).getByRole("button", { name: "Invite" }).click();

  await expect(members(page).getByRole("alert")).toHaveText("There is no account with this email");
});

test("a member sees no owner controls, and can leave after a question", async ({ page, browser }) => {
  const { theirs } = await pair(page, browser);
  await expect(theirs.getByRole("button", { name: "Rename board" })).toBeHidden();
  await expect(theirs.getByRole("button", { name: "Delete board" })).toBeHidden();
  await openMembers(theirs);
  await expect(members(theirs).getByText("Olga")).toBeVisible();
  await expect(members(theirs).getByLabel("Email to invite")).toBeHidden();

  theirs.once("dialog", (question) => question.dismiss());
  await members(theirs).getByRole("button", { name: "Leave board" }).click();
  await expect(members(theirs)).toBeVisible();
  theirs.once("dialog", (question) => question.accept());
  await members(theirs).getByRole("button", { name: "Leave board" }).click();

  await expect(theirs.getByText("You have no boards yet.")).toBeVisible();
});

test("a removed member is told that the board is gone at their next change", async ({ page, browser }) => {
  const { theirs } = await pair(page, browser);
  await addList(theirs, "To do");
  await openMembers(page);
  page.once("dialog", (question) => question.accept());
  await members(page).getByRole("button", { name: "Remove Mika" }).click();
  await expect(members(page).getByText("Mika")).toBeHidden();

  await theirs.getByLabel("New card", { exact: true }).fill("x");
  await theirs.getByRole("button", { name: "Add card" }).click();

  await expect(theirs.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(theirs.getByText("not available")).toBeVisible();
  await expect(card(theirs, "x")).toBeHidden();
});

test("the address of a board you are not on leads to your boards", async ({ page }) => {
  await signUp(page);

  await page.goto("/boards/2000000000");

  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(page.getByText("not available")).toBeVisible();
});

test("after a failed change, the board is read again", async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, "To do");
  await addCard(page, "To do", "one");
  await page.route("**/api/lists/*", (route) => route.fulfill({ status: 500, json: { error: "Disk full" } }));

  const read = page.waitForResponse((res) => /\/api\/boards\/\d+$/.test(res.url()));
  page.once("dialog", (question) => question.accept());
  await page.getByRole("region", { name: "To do" }).getByRole("button", { name: "Delete" }).click();

  await read;
  await expect(page.getByText("Disk full")).toBeVisible();
  await expect(card(page, "one")).toBeVisible();
});

test("a board that goes away while its members are open is reported", async ({ page, browser }) => {
  const { theirs } = await pair(page, browser);
  await openMembers(theirs);
  await openMembers(page);
  page.once("dialog", (question) => question.accept());
  await members(page).getByRole("button", { name: "Remove Mika" }).click();
  await expect(members(page).getByText("Mika")).toBeHidden();

  theirs.once("dialog", (question) => question.accept());
  await members(theirs).getByRole("button", { name: "Leave board" }).click();

  await expect(theirs.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(theirs.getByText("not available")).toBeVisible();
});

test("a member is told why leaving did not work", async ({ page, browser }) => {
  const { theirs } = await pair(page, browser);
  await openMembers(theirs);
  await theirs.route("**/api/boards/*/members/*", (route) =>
    route.fulfill({ status: 500, json: { error: "Disk full" } }),
  );

  const read = theirs.waitForResponse((res) => /\/api\/boards\/\d+$/.test(res.url()));
  theirs.once("dialog", (question) => question.accept());
  await members(theirs).getByRole("button", { name: "Leave board" }).click();
  await read;

  await expect(members(theirs).getByRole("alert")).toHaveText("Disk full");
});

test("pressing Create board twice makes one board", async ({ page }) => {
  await signUp(page);
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/boards", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.getByLabel("New board").fill("Once");

  await page.getByRole("button", { name: "Create board" }).dblclick();
  answer();
  await expect(page.getByRole("link", { name: "Once" }).first()).toBeVisible();
  await expect(page.getByLabel("New board")).toHaveValue("");
  await page.reload();

  await expect(page.getByRole("link", { name: "Once" })).toHaveCount(1);
});
