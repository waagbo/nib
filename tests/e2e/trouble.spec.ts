import { expect, test, type Page, type Route } from "@playwright/test";
import { api, card, dialog, list, openBoard, PASSWORD, signedUp, teammate, titles } from "./helpers.js";

const unavailable = (route: Route) =>
  route.fulfill({ status: 503, json: { error: "The database is unavailable. Try again in a moment." } });

/** Holds matching requests until `release` is called. */
async function hold(page: Page, url: string, method: string) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(url, async (route) => {
    if (route.request().method() === method) await gate;
    await route.continue();
  });
  return release;
}

test("a screen says it is loading, and one that fails offers to try again", async ({ page }) => {
  await signedUp(page);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  let fail = true;
  await page.route("**/api/boards", async (route) => {
    await gate;
    return fail ? unavailable(route) : route.continue();
  });
  await page.goto("/");
  await expect(page.getByText("Loading your boards…")).toBeVisible();
  release();
  await expect(page.getByRole("alert")).toContainText("unavailable");
  fail = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("You have no boards yet")).toBeVisible();
});

test("a failed request shows a message and keeps what was typed", async ({ page }) => {
  await openBoard(page, { "To do": ["Plan"] });
  await page.route("**/api/**", (route) => (route.request().method() === "GET" ? route.continue() : unavailable(route)));
  const add = list(page, "To do").getByLabel("New card title");
  await add.fill("Keep me");
  await add.press("Enter");
  await expect(list(page, "To do").getByRole("alert")).toContainText("unavailable");
  await expect(add).toHaveValue("Keep me");
  await add.fill("");
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("Long text");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("alert")).toContainText("unavailable");
  await expect(box.getByLabel("Description")).toHaveValue("Long text");
});

test("text typed while a save is slow is kept", async ({ page }) => {
  await openBoard(page, { "To do": ["Plan"] });
  const releaseAdd = await hold(page, "**/api/lists/*/cards", "POST");
  const add = list(page, "To do").getByLabel("New card title");
  await add.fill("first");
  await add.press("Enter");
  await add.fill("second");
  releaseAdd();
  await expect(titles(page, "To do")).toHaveText(["Plan", "first"]);
  await expect(add).toHaveValue("second");
  await add.fill("");

  const releaseSave = await hold(page, "**/api/cards/*", "PATCH");
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("sent");
  await box.getByRole("button", { name: "Save" }).click();
  await box.getByLabel("Description").fill("sent, then more");
  releaseSave();
  await expect(box.getByRole("status")).toHaveText("Saved");
  await expect(box.getByLabel("Description")).toHaveValue("sent, then more");
  await page.keyboard.press("Escape");
  await expect(dialog(page, "Discard your changes?")).toBeVisible();
});

test("saving one field keeps another person's change to a different one", async ({ page, browser }) => {
  const { board, cardIds } = await openBoard(page, { "To do": ["Plan"] });
  const grace = await teammate(browser, page, board.id);
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Title").fill("My title");
  await api(grace.page, "patch", `/api/cards/${cardIds.Plan}`, { description: "Grace's words" });
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("status")).toHaveText("Saved");
  await expect(box.getByLabel("Description")).toHaveValue("Grace's words");
  await grace.close();
});

test("acting on a deleted list shows a message, reloads, and keeps the typed text", async ({ page }) => {
  const { listIds } = await openBoard(page, { "To do": [], Done: [] });
  await list(page, "To do").getByLabel("New card title").fill("Precious words");
  await api(page, "delete", `/api/lists/${listIds["To do"]}`);
  await list(page, "To do").getByRole("button", { name: "Add card" }).click();
  await expect(list(page, "To do")).toHaveCount(0);
  await expect(page.getByRole("alert").filter({ hasText: "deleted" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Precious words" })).toBeVisible();
});

test("saving a card someone else deleted keeps the text on screen", async ({ page }) => {
  const { cardIds } = await openBoard(page, { "To do": ["Plan"] });
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("Precious words");
  await api(page, "delete", `/api/cards/${cardIds.Plan}`);
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByText("Someone else deleted this card")).toBeVisible();
  await expect(box.getByLabel("Description")).toHaveValue("Precious words");
  await expect(card(page, "Plan")).toHaveCount(0);
});

test("a removed user is sent to My boards on their next action, with a message", async ({ page, browser }) => {
  const { board } = await openBoard(page, { "To do": [] });
  const grace = await teammate(browser, page, board.id);
  await grace.page.goto(`/boards/${board.id}`);
  const add = list(grace.page, "To do").getByLabel("New card title");
  await add.fill("Grace's idea");
  await api(page, "delete", `/api/boards/${board.id}/members/${grace.user.id}`);
  await add.press("Enter");
  await expect(grace.page.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(grace.page.getByRole("alert").filter({ hasText: "removed" })).toBeVisible();
  await expect(grace.page.getByRole("alert").filter({ hasText: "Grace's idea" })).toBeVisible();
  await grace.close();
});

test("an ended login shows the login screen, and what was typed is there after logging in", async ({ page }) => {
  const { user } = await openBoard(page, { "To do": ["Plan"] });
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("half written");
  await page.context().clearCookies();
  await box.getByRole("button", { name: "Save" }).click();
  const login = dialog(page, "Log in");
  await expect(login.getByRole("heading", { name: "Log in" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(login).toBeVisible();
  await login.getByLabel("Email").fill(user.email);
  await login.getByLabel("Password").fill(PASSWORD);
  await login.getByRole("button", { name: "Log in" }).click();
  await expect(login).toHaveCount(0);
  await expect(box.getByLabel("Description")).toHaveValue("half written");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("status")).toHaveText("Saved");
});

test("someone else logging in after an ended login sees nothing of the first user", async ({ page, browser }) => {
  await openBoard(page, { "To do": [] });
  const other = await signedUp(await (await browser.newContext()).newPage(), "Linus");
  const add = list(page, "To do").getByLabel("New card title");
  await add.fill("private");
  await page.context().clearCookies();
  await add.press("Enter");
  const login = dialog(page, "Log in");
  await login.getByLabel("Email").fill(other.email);
  await login.getByLabel("Password").fill(PASSWORD);
  await login.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(page.getByText("private")).toHaveCount(0);
});

test("leaving a screen with typed text asks first", async ({ page }) => {
  await signedUp(page);
  await page.goto("/");
  await page.getByLabel("New board name").fill("Work");
  await page.getByRole("button", { name: "Create board" }).click();
  await page.getByRole("link", { name: "Work" }).click();
  await page.getByLabel("New list name").fill("unsent");
  let asked = 0;
  page.on("dialog", (d) => { asked++; void (asked <= 2 ? d.dismiss() : d.accept()); });
  await page.getByRole("link", { name: "Taskboard" }).click();
  await page.goBack();
  await expect.poll(() => asked).toBe(2);
  await expect(page.getByLabel("New list name")).toHaveValue("unsent");
  await expect(page).toHaveURL(/\/boards\/\d+$/);
  await page.getByRole("link", { name: "Taskboard" }).click();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("a save that fails after its card was closed still says so", async ({ page }) => {
  await openBoard(page, { "To do": ["Plan"] });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/cards/*", async (route) => {
    await gate;
    await unavailable(route);
  });
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("words");
  await box.getByRole("button", { name: "Save" }).click();
  await box.getByRole("button", { name: "Close" }).click();
  await dialog(page, "Discard your changes?").getByRole("button", { name: "Discard changes" }).click();
  release();
  await expect(page.getByRole("alert")).toContainText("unavailable");
});

test("following the link to the screen already open keeps the text guarded", async ({ page }) => {
  await signedUp(page);
  await page.goto("/");
  await page.getByLabel("New board name").fill("unsent");
  let asked = 0;
  page.on("dialog", (d) => { asked++; void d.dismiss(); });
  await page.getByRole("link", { name: "Taskboard" }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect.poll(() => asked).toBe(1);
  await expect(page.getByLabel("New board name")).toHaveValue("unsent");
});

test("a delete question cannot be dragged along with its list", async ({ page }) => {
  await openBoard(page, { A: [], B: [] });
  let moves = 0;
  page.on("request", (r) => { if (r.method() === "PATCH") moves++; });
  await page.getByRole("button", { name: "Delete list A" }).click();
  const text = dialog(page, /Delete the list/).getByText("Delete the list");
  const from = (await text.boundingBox())!;
  await page.mouse.move(from.x + 5, from.y + 5);
  await page.mouse.down();
  await page.mouse.move(from.x + 500, from.y + 5, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(moves).toBe(0);
});

test("a list of boards that cannot be refreshed says so", async ({ page }) => {
  await signedUp(page);
  await page.goto("/");
  await expect(page.getByText("You have no boards yet")).toBeVisible();
  await page.route("**/api/boards", (route) => (route.request().method() === "GET" ? unavailable(route) : route.continue()));
  await page.getByLabel("New board name").fill("Work");
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("alert")).toContainText("unavailable");
});

test("a field that was cleared and not saved is guarded too", async ({ page }) => {
  const { cardIds, board } = await openBoard(page, { "To do": ["Plan"] });
  await api(page, "patch", `/api/cards/${cardIds.Plan}`, { description: "keep or not" });
  await page.goto("/");
  await page.getByRole("link", { name: board.name }).click();
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("");
  let asked = 0;
  page.on("dialog", (d) => { asked++; void d.dismiss(); });
  await page.goBack();
  await expect.poll(() => asked).toBe(1);
  await expect(box.getByLabel("Description")).toHaveValue("");
});

test("unsaved card changes that lose their screen are shown in words", async ({ page, browser }) => {
  const { board } = await openBoard(page, { "To do": ["Plan"] });
  const grace = await teammate(browser, page, board.id);
  await grace.page.goto(`/boards/${board.id}`);
  await card(grace.page, "Plan").click();
  const box = dialog(grace.page, "Card");
  await box.getByLabel("Assigned to").selectOption("Ada");
  await box.getByLabel("Due date").fill("2027-03-01");
  await api(page, "delete", `/api/boards/${board.id}/members/${grace.user.id}`);
  await box.getByRole("button", { name: "Save" }).click();
  await expect(grace.page.getByRole("alert").filter({ hasText: "Not saved" }))
    .toContainText("Due date: 2027-03-01 · Assigned to: Ada");
  await grace.close();
});

for (const [what, rename, field] of [
  ["board", "Rename board", "Board name"], ["list", "Rename list To do", "List name"],
] as const) {
  test(`an untouched ${what} rename form does not undo another person's rename`, async ({ page, browser }) => {
    const { board, listIds } = await openBoard(page, { "To do": [] });
    const grace = await teammate(browser, page, board.id);
    await page.getByRole("button", { name: rename }).click();
    const url = what === "board" ? `/api/boards/${board.id}` : `/api/lists/${listIds["To do"]}`;
    await api(grace.page, "patch", url, { name: "Grace's name" });
    // Anything that loads the board again brings the new name.
    await page.getByRole("button", { name: "Members" }).click();
    await dialog(page, "Members").getByRole("button", { name: "Close" }).click();
    await expect(page.getByLabel(field, { exact: true })).toHaveValue("Grace's name");
    await page.getByLabel(field, { exact: true }).press("Enter");
    await expect(page.getByRole("heading", { name: "Grace's name" })).toBeVisible();
    await grace.close();
  });
}

test("a card cannot be told to delete while its save is still running", async ({ page }) => {
  await openBoard(page, { "To do": ["Plan"] });
  const release = await hold(page, "**/api/cards/*", "PATCH");
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("words");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("button", { name: "Delete card" })).toBeDisabled();
  release();
  await box.getByRole("button", { name: "Delete card" }).click();
  await dialog(page, "Delete this card?").getByRole("button", { name: "Delete" }).click();
  await expect(card(page, "Plan")).toHaveCount(0);
});

test("a half-typed due date is not dropped without asking", async ({ page }) => {
  await openBoard(page, { "To do": ["Plan"] });
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Due date").focus();
  await page.keyboard.type("12");
  await box.getByRole("button", { name: "Close" }).click();
  await expect(dialog(page, "Discard your changes?")).toBeVisible();
});
