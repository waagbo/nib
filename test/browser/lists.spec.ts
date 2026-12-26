import { expect, test, type Page } from "@playwright/test";
import { createBoard, overflow, signUp } from "../support/browser.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());

const lists = (page: Page) => page.getByRole("list", { name: "Lists" });
/** The names of the Lists on screen, from left to right. */
const names = (page: Page) => lists(page).getByRole("heading");
const prompt = (page: Page) => page.getByText("This board has no lists yet");

async function addList(page: Page, name: string) {
  await page.getByLabel("Add a list").fill(name);
  await page.getByRole("button", { name: "Add list" }).click();
}

async function openMenu(page: Page, list: string) {
  await page.getByRole("button", { name: `Menu for ${list}`, exact: true }).click();
}

const choose = (page: Page, action: string) => page.getByRole("button", { name: action, exact: true }).click();

test("a Member adds, renames and reorders Lists, and finds them so after a reload", async ({ page }) => {
  await signUp(page, server.url, "ada@example.com");
  await createBoard(page, "Engine");
  await expect(prompt(page)).toBeVisible();

  await addList(page, " ");
  await expect(page.getByRole("alert")).toHaveText("Enter a name for the list");
  await addList(page, "To do");
  await expect(names(page)).toHaveText(["To do"]);
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(prompt(page)).toBeHidden();
  await expect(page.getByLabel("Add a list")).toHaveValue("");
  await addList(page, "Doing");
  await addList(page, "Done");
  await expect(names(page)).toHaveText(["To do", "Doing", "Done"]);

  await openMenu(page, "Doing");
  await choose(page, "Rename list");
  await page.getByLabel("List name").fill(" ");
  await choose(page, "Save");
  await expect(page.getByRole("alert")).toHaveText("Enter a name for the list");
  await page.getByLabel("List name").fill("In progress");
  await choose(page, "Save");
  await expect(names(page)).toHaveText(["To do", "In progress", "Done"]);
  await expect(page.getByRole("alert")).toBeHidden();

  await openMenu(page, "Done");
  await choose(page, "Move left");
  await expect(names(page)).toHaveText(["To do", "Done", "In progress"]);
  await openMenu(page, "To do");
  await choose(page, "Move right");
  await expect(names(page)).toHaveText(["Done", "To do", "In progress"]);

  await page.reload();
  await expect(names(page)).toHaveText(["Done", "To do", "In progress"]);
});

test("a List's menu closes, and does not offer to move past either end", async ({ page }) => {
  await signUp(page, server.url, "grace@example.com");
  await createBoard(page, "Ends");
  await addList(page, "First");
  await addList(page, "Last");
  const moveLeft = page.getByRole("button", { name: "Move left" });
  const moveRight = page.getByRole("button", { name: "Move right" });

  await openMenu(page, "First");
  await expect(moveLeft).toBeDisabled();
  await expect(moveRight).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(moveRight).toBeHidden();

  await openMenu(page, "Last");
  await expect(moveLeft).toBeEnabled();
  await expect(moveRight).toBeDisabled();
  await page.getByRole("heading", { name: "Ends" }).click();
  await expect(moveLeft).toBeHidden();
});

test("a List is deleted only after confirming", async ({ page }) => {
  await signUp(page, server.url, "alan@example.com");
  await createBoard(page, "Deletion");
  await addList(page, "Keep");
  await addList(page, "Drop");

  await openMenu(page, "Drop");
  page.once("dialog", (dialog) => dialog.dismiss());
  await choose(page, "Delete list");
  await page.reload();
  await expect(names(page)).toHaveText(["Keep", "Drop"]);

  await openMenu(page, "Drop");
  page.once("dialog", (dialog) => dialog.accept());
  await choose(page, "Delete list");
  await expect(names(page)).toHaveText(["Keep"]);
  await openMenu(page, "Keep");
  page.once("dialog", (dialog) => dialog.accept());
  await choose(page, "Delete list");
  await expect(prompt(page)).toBeVisible();
});

test("Lists sit side by side and can be managed on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, server.url, "dorothy@example.com");
  await createBoard(page, "Small");
  const long = "Averyveryveryveryveryveryveryveryveryverylonglistname";

  await addList(page, long);
  await addList(page, "Second");
  await addList(page, "Third");
  await expect(names(page)).toHaveText([long, "Second", "Third"]);

  const tops = await names(page).evaluateAll((all) => all.map((each) => each.closest("li")!.offsetTop));
  expect(new Set(tops).size).toBe(1);
  // The Lists scroll among themselves, not the whole page.
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await openMenu(page, "Third");
  await choose(page, "Move left");
  await expect(names(page)).toHaveText([long, "Third", "Second"]);
  await openMenu(page, long);
  await choose(page, "Rename list");
  await expect(page.getByRole("button", { name: "Save" })).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("a name typed while the last List is still being added is kept", async ({ page }) => {
  await signUp(page, server.url, "joan@example.com");
  await createBoard(page, "Slow");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/lists$/, async (route) => {
    await held;
    await route.continue();
  });

  await addList(page, "First");
  await page.getByLabel("Add a list").fill("Second");
  release();

  await expect(names(page)).toHaveText(["First"]);
  await expect(page.getByLabel("Add a list")).toHaveValue("Second");
});
