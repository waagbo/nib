import type { Page, Route } from "@playwright/test";
import { card, cards, drag, expect, list, moveAnswered, newEmail, openBoard, signUp, test } from "./support.js";

const unavailable = { status: 503, json: { error: "The database is not available. Try again shortly." } };

/** Holds matching requests until the test answers them. */
async function hold(page: Page, url: string, method: string) {
  const held: Route[] = [];
  await page.route(url, (route) => (route.request().method() === method ? void held.push(route) : route.fallback()));
  return {
    async next() {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      return held.shift()!;
    },
    /** Lets the held and all later requests through. */
    async release() {
      await page.unroute(url);
      for (const route of held.splice(0)) await route.continue();
    },
  };
}

const returnToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

test("sign-up shows why it failed and keeps what was typed", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await page.context().clearCookies();
  await page.goto("/");

  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("alert")).toHaveText("name is required");
  await page.getByLabel("Name").fill("Eve");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("alert")).toHaveText("password must have at least 8 characters");
  await page.getByLabel("Password").fill("long enough");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("alert")).toHaveText("That email is already in use");

  await expect(page.getByLabel("Name")).toHaveValue("Eve");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("long enough");
});

test("the app says it is loading, shows a failure and tries again", async ({ page }) => {
  const me = await hold(page, "**/api/me", "GET");
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("Loading…");

  await (await me.next()).fulfill(unavailable);
  await expect(page.getByRole("alert")).toContainText("The database is not available");
  await me.release();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "Sign up" })).toBeVisible();
});

test("my boards says it is loading, shows a failure and tries again", async ({ page }) => {
  const boards = await hold(page, "**/api/boards", "GET");
  await signUp(page);
  await expect(page.getByRole("status")).toHaveText("Loading…");

  await (await boards.next()).abort();
  await expect(page.getByRole("alert")).toContainText("Cannot reach the server");
  await boards.release();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No boards yet")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a board says it is loading, shows a failure and tries again", async ({ page }) => {
  const id = await openBoard(page, { "To do": ["one"] });
  const board = await hold(page, `**/api/boards/${id}`, "GET");
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: "Loading…" })).toBeVisible();

  await (await board.next()).fulfill(unavailable);
  await expect(page.getByRole("alert")).toContainText("The database is not available");
  await board.release();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(cards(page, "To do")).toHaveText(["one"]);
});

for (const form of [
  { what: "board", path: "**/api/boards", field: "New board name", button: "Create board" },
  { what: "list", path: "**/api/boards/*/lists", field: "New list name", button: "Add list" },
  { what: "card", path: "**/api/lists/*/cards", field: "New card in To do", button: "Add card" },
]) {
  test(`a new ${form.what} that cannot be saved keeps its text and can be sent again`, async ({ page }) => {
    await openBoard(page, { "To do": [] });
    if (form.what === "board") await page.getByRole("link", { name: "My boards" }).click();
    const save = await hold(page, form.path, "POST");

    await page.getByLabel(form.field).fill("Important");
    await page.getByRole("button", { name: form.button }).click();
    await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await (await save.next()).fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText("Not saved: The database is not available");
    await expect(page.getByLabel(form.field)).toHaveValue("Important");
    await save.release();
    await page.getByRole("button", { name: form.button }).click();
    await expect(page.getByText("Important")).not.toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

test("what is typed while a card is being saved stays", async ({ page }) => {
  await openBoard(page, { "To do": [] });
  const save = await hold(page, "**/api/lists/*/cards", "POST");
  const field = page.getByLabel("New card in To do");

  await field.fill("first");
  await field.press("Enter");
  const request = await save.next();
  await field.fill("second");
  await request.continue();

  await expect(cards(page, "To do")).toHaveText(["first"]);
  await expect(field).toHaveValue("second");
});

test("typed text survives leaving the screen during a save that fails", async ({ page }) => {
  await openBoard(page, { "To do": [] });
  const save = await hold(page, "**/api/lists/*/cards", "POST");

  await page.getByLabel("New card in To do").fill("Do not lose me");
  await page.getByLabel("New card in To do").press("Enter");
  const request = await save.next();
  await page.getByRole("link", { name: "My boards" }).click();
  await request.fulfill(unavailable);
  await page.getByRole("link", { name: "Project" }).click();

  await expect(page.getByLabel("New card in To do")).toHaveValue("Do not lose me");
  await expect(page.getByRole("alert")).toContainText("Not saved");
});

test("closing the page with unsaved text asks first", async ({ page }) => {
  await openBoard(page, { "To do": [] });
  await page.getByLabel("New card in To do").fill("half-typed");

  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.accept();
});

test("a move that fails puts the card back and says so", async ({ page }) => {
  await openBoard(page, { "To do": ["one", "two"], Done: [] });
  const save = await hold(page, "**/api/cards/*/move", "POST");

  await drag(page, card(page, "one"), list(page, "Done"));
  // Shown at once, before the server has answered.
  await expect(cards(page, "Done")).toHaveText(["one"]);
  await (await save.next()).fulfill(unavailable);

  await expect(page.getByRole("alert")).toContainText('Could not move "one", so it is back where it was.');
  await expect(cards(page, "To do")).toHaveText(["one", "two"]);
  await expect(cards(page, "Done")).toHaveCount(0);
});

test("a move still being saved is not undone by a reload of the board", async ({ page }) => {
  const id = await openBoard(page, { "To do": ["one"], Done: [] });
  const save = await hold(page, "**/api/cards/*/move", "POST");

  await drag(page, card(page, "one"), list(page, "Done"));
  const request = await save.next();
  const reloaded = page.waitForResponse((r) => r.url().endsWith(`/api/boards/${id}`));
  await returnToTab(page);
  await reloaded;
  await expect(cards(page, "Done")).toHaveText(["one"]);

  const answered = moveAnswered(page);
  await request.continue();
  await answered;
  await expect(cards(page, "Done")).toHaveText(["one"]);
});

test("others' changes appear on return to the tab, and a failed reload keeps the board", async ({ page }) => {
  const id = await openBoard(page, { "To do": [] });
  await page.getByLabel("New card in To do").fill("half-typed");
  // As another member would.
  await page.request.post(`/api/boards/${id}/lists`, { data: { name: "Added elsewhere" } });

  await returnToTab(page);
  await expect(list(page, "Added elsewhere")).toBeVisible();

  await page.route(`**/api/boards/${id}`, (route) => route.fulfill(unavailable));
  await returnToTab(page);
  await expect(page.getByRole("alert")).toContainText("The database is not available");
  await expect(page.getByLabel("New card in To do")).toHaveValue("half-typed");
});

test("another user's board is not found", async ({ page }) => {
  const id = await openBoard(page, {});
  await page.context().clearCookies();
  await signUp(page);

  await page.goto(`/boards/${id}`);

  await expect(page.getByRole("alert")).toHaveText("Board not found.");
  await page.getByRole("link", { name: "Back to my boards" }).click();
  await expect(page.getByText("No boards yet")).toBeVisible();
});

test("a move that fails after the user left the board is still reported", async ({ page }) => {
  await openBoard(page, { "To do": ["one"], Done: [] });
  const save = await hold(page, "**/api/cards/*/move", "POST");

  await drag(page, card(page, "one"), list(page, "Done"));
  const request = await save.next();
  await page.getByRole("link", { name: "My boards" }).click();
  const failed = page.waitForResponse((r) => r.url().endsWith("/move"));
  await request.fulfill(unavailable);
  await failed;
  await page.getByRole("link", { name: "Project" }).click();

  await expect(page.getByRole("alert")).toContainText('Could not move "one"');
  await expect(cards(page, "To do")).toHaveText(["one"]);
});
