import type { Page, Route } from "@playwright/test";
import {
  afterDrag,
  card,
  cards,
  drag,
  endSession,
  expect,
  grip,
  handle,
  hold,
  invite,
  list,
  listNames,
  logIn,
  newEmail,
  openBoard,
  scrollSpeed,
  pointIn,
  test,
  touchSender,
  unavailable,
} from "./support.js";

const start = { "To do": ["one", "two"], Doing: [], Done: [] };
const order = ["To do", "Doing", "Done"];

const returnToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const boardId = (page: Page) => Number(page.url().split("/").pop());
/** The server does what is asked, and the browser never hears. */
const loseReply = async (route: Route) => {
  await route.fetch();
  await route.abort();
};

/** The requests of one kind that the page has sent. */
function sent(page: Page, method: string) {
  const urls: string[] = [];
  page.on("request", (request) => void (request.method() === method && urls.push(request.url())));
  return urls;
}

/** Answers every dialog, and keeps what each one said. */
function dialogs(page: Page, accept = true) {
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.type() === "beforeunload" ? "beforeunload" : dialog.message());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}

async function rename(page: Page, list_: string, name: string) {
  await list(page, list_).getByRole("button", { name: "Rename list" }).click();
  await page.getByLabel("List name", { exact: true }).fill(name);
}
const save = (page: Page) => page.getByRole("button", { name: "Save" }).click();
const deleteList = (page: Page, name: string) => list(page, name).getByRole("button", { name: "Delete list" }).click();

/** Deletes a thing as another member would, behind the page's back. */
const removeElsewhere = async (page: Page, path: string) => expect((await page.request.delete(path)).status()).toBe(204);
async function listId(page: Page, name: string) {
  const board = await (await page.request.get(`/api/boards/${boardId(page)}`)).json();
  return board.lists.find((l: { name: string }) => l.name === name).id as number;
}

test.describe("renaming", () => {
  test("the owner renames the board and a list", async ({ page }) => {
    await openBoard(page, start);

    await page.getByRole("button", { name: "Rename board" }).click();
    await page.getByLabel("Board name", { exact: true }).fill("Roadmap");
    await save(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Roadmap");
    await rename(page, "Doing", "Now");
    await page.getByLabel("List name", { exact: true }).press("Enter");
    await expect(listNames(page)).toHaveText(["To do", "Now", "Done"]);

    await page.reload();
    await expect(listNames(page)).toHaveText(["To do", "Now", "Done"]);
    await page.getByRole("link", { name: "My boards" }).click();
    await expect(page.getByRole("link", { name: "Roadmap" })).toBeVisible();
  });

  test("a member renames and deletes lists, and is offered neither for the board", async ({ page, browser }) => {
    await openBoard(page, start);
    const context = await browser.newContext();
    const other = await context.newPage();
    const email = newEmail();
    await other.request.post("/api/signup", { data: { name: "Grace", email, password: "correct horse" } });
    await invite(page, boardId(page), email);

    await other.goto(page.url());

    await expect(list(other, "To do").getByRole("button", { name: "Rename list" })).toBeVisible();
    await expect(list(other, "To do").getByRole("button", { name: "Delete list" })).toBeVisible();
    await expect(other.getByRole("button", { name: "Rename board" })).toHaveCount(0);
    await expect(other.getByRole("button", { name: "Delete board" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Rename board" })).toBeVisible();
    await context.close();
  });

  test("a rename after one that was given up still shows at once", async ({ page }) => {
    await openBoard(page, start);
    await rename(page, "Doing", "Now");
    await save(page);
    await expect(listNames(page)).toHaveText(["To do", "Now", "Done"]);
    await rename(page, "Now", "never mind");
    await page.getByRole("button", { name: "Cancel" }).click();
    // The reload after the save would hide a result that was passed over.
    await page.route("**/api/boards/*", (route) => route.abort());

    await rename(page, "Now", "Later");
    await save(page);

    await expect(listNames(page)).toHaveText(["To do", "Later", "Done"]);
  });

  test("a name that was not changed is not sent, so another member's stays", async ({ page }) => {
    await openBoard(page, start);
    const patches = sent(page, "PATCH");
    await list(page, "Doing").getByRole("button", { name: "Rename list" }).click();
    await page.request.patch(`/api/lists/${await listId(page, "Doing")}`, { data: { name: "Theirs" } });

    await save(page);

    await expect(page.getByLabel("List name", { exact: true })).toHaveCount(0);
    expect(patches).toEqual([]);
    await returnToTab(page);
    await expect(listNames(page)).toHaveText(["To do", "Theirs", "Done"]);
  });

  test("a rename that fails keeps the text, through a reload of the data and another screen", async ({ page }) => {
    await openBoard(page, start);
    const patch = await hold(page, "**/api/lists/*", "PATCH");
    await rename(page, "Doing", "Important");
    await save(page);
    await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await (await patch.next()).fulfill(unavailable);
    await expect(page.getByRole("alert")).toContainText("Not saved: The database is not available");

    const reloaded = page.waitForResponse((r) => r.url().includes("/api/boards/"));
    await returnToTab(page);
    await reloaded;
    await page.getByRole("link", { name: "My boards" }).click();
    await page.getByRole("link", { name: "Project" }).click();

    await expect(page.getByLabel("List name", { exact: true })).toHaveValue("Important");
    await patch.release();
    await save(page);
    await expect(listNames(page)).toHaveText(["To do", "Important", "Done"]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("an empty name is refused, and Escape gives up", async ({ page }) => {
    await openBoard(page, start);
    await rename(page, "Doing", "  ");
    await save(page);
    await expect(page.getByRole("alert")).toContainText("Not saved: name is required");

    await page.getByLabel("List name", { exact: true }).press("Escape");

    await expect(listNames(page)).toHaveText(order);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a rename whose reply is lost says that it may have been saved, and shows what is", async ({ page }) => {
    await openBoard(page, start);
    await page.route("**/api/lists/*", loseReply);
    const reloaded = page.waitForResponse((r) => r.url().includes("/api/boards/"));
    await rename(page, "Doing", "Now");
    await save(page);

    await expect(page.getByRole("alert")).toContainText("It may have been saved.");
    await reloaded;
    await expect(page.getByRole("region", { name: "Now", exact: true })).toBeVisible();
    await expect(page.getByLabel("List name", { exact: true })).toHaveValue("Now");
  });

  test("an unsaved rename asks before the page closes", async ({ page }) => {
    await openBoard(page, start);
    await rename(page, "Doing", "half-typed");
    const asked = dialogs(page);
    const closed = page.waitForEvent("close");
    await page.close({ runBeforeUnload: true });
    await closed;
    expect(asked).toEqual(["beforeunload"]);
  });
});

test.describe("reordering lists", () => {
  test("by mouse, and the order stays", async ({ page }) => {
    await openBoard(page, start);
    const answered = page.waitForResponse((r) => r.request().method() === "PATCH");

    await drag(page, grip(page, "Doing"), grip(page, "To do"));

    expect((await answered).status()).toBe(200);
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
    await page.reload();
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
    await expect(cards(page, "To do")).toHaveText(["one", "two"]);
  });

  test("by keyboard", async ({ page }) => {
    await openBoard(page, start);
    const status = page.getByRole("status");
    await grip(page, "To do").focus();
    await page.keyboard.press("Space");
    await expect(status).toContainText("To do is at place 1 of 3");
    // dnd-kit starts to listen for the arrow keys in a timer of its own.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
    await page.keyboard.press("ArrowRight");
    await expect(status).toContainText("To do is at place 2 of 3");
    const answered = page.waitForResponse((r) => r.request().method() === "PATCH");
    await page.keyboard.press("Space");
    expect((await answered).status()).toBe(200);

    await page.reload();
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
  });

  test("by press and hold on a phone", async ({ page, isMobile }) => {
    test.skip(!isMobile, "needs a touch screen");
    await openBoard(page, start);
    const from = await pointIn(page, grip(page, "Doing"));
    const to = await pointIn(page, grip(page, "To do"));
    const send = await touchSender(page);

    await send("touchStart", [from]);
    // The hold that tells a drag from a swipe.
    await expect(list(page, "Doing")).toHaveClass(/dragging-list/);
    for (let step = 1; step <= 10; step++) {
      await send("touchMove", [{ x: from.x + ((to.x - from.x) * step) / 10, y: from.y }]);
    }
    await expect(page.getByRole("status")).toContainText("Doing is at place 1 of 3");
    const answered = page.waitForResponse((r) => r.request().method() === "PATCH");
    await send("touchEnd", []);
    expect((await answered).status()).toBe(200);

    await page.reload();
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
  });

  test("a reorder that fails restores the old order and says so", async ({ page }) => {
    await openBoard(page, start);
    const patch = await hold(page, "**/api/lists/*", "PATCH");

    await drag(page, grip(page, "Doing"), grip(page, "To do"));
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
    await (await patch.next()).fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Could not move the list "Doing", so it is back where it was.');
    await expect(listNames(page)).toHaveText(order);
  });

  test("a reorder whose reply is lost says it may have been saved, and shows what was", async ({ page }) => {
    await openBoard(page, start);
    await page.route("**/api/lists/*", loseReply);

    await drag(page, grip(page, "Doing"), grip(page, "To do"));

    await expect(page.getByRole("alert")).toContainText('The move of the list "Doing" may or may not have been saved.');
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
  });
});

test.describe("deleting", () => {
  test("a list: asks first, and removes it with its cards", async ({ page }) => {
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    page.once("dialog", (dialog) => {
      expect(dialog.message()).toBe('Delete the list "To do" and its cards? This cannot be undone.');
      void dialog.dismiss();
    });
    await deleteList(page, "To do");
    await expect(listNames(page)).toHaveText(order);
    expect(deletes).toEqual([]);

    dialogs(page);
    await deleteList(page, "To do");

    await expect(listNames(page)).toHaveText(["Doing", "Done"]);
    await page.reload();
    await expect(listNames(page)).toHaveText(["Doing", "Done"]);
  });

  test("a board: asks first, and goes back to my boards", async ({ page }) => {
    await openBoard(page, start);
    const asked = dialogs(page, false);
    await page.getByRole("button", { name: "Delete board" }).click();
    expect(asked).toEqual(['Delete the board "Project" with all its lists and cards? This cannot be undone.']);
    await expect(listNames(page)).toHaveText(order);

    page.removeAllListeners("dialog");
    dialogs(page);
    await page.getByRole("button", { name: "Delete board" }).click();

    await expect(page.getByText("No boards yet")).toBeVisible();
    await expect(page).toHaveURL("/");
  });

  test("a list waits for the moves under way and behind them, and spares a card moved out", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    await drag(page, card(page, "two"), card(page, "one"));
    await expect(cards(page, "Doing")).toHaveText(["two", "one"]);
    await afterDrag(page);
    const asked = dialogs(page);
    await deleteList(page, "To do");
    await expect(page.getByRole("status").filter({ hasText: "Deleting…" })).toBeVisible();
    // Nothing more can be done with the list, so nothing can be sent twice.
    await expect(list(page, "To do")).toHaveAttribute("inert", "");

    const first = await moves.next();
    expect(deletes).toEqual([]);
    await first.continue();
    const second = await moves.next();
    expect(deletes).toEqual([]);
    await second.continue();

    await expect(listNames(page)).toHaveText(["Doing", "Done"]);
    expect(deletes).toHaveLength(1);
    expect(asked).toHaveLength(1);
    await page.reload();
    await expect(cards(page, "Doing")).toHaveText(["two", "one"]);
  });

  test("a move that fails while a list waits to be deleted keeps the list", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    await afterDrag(page);
    dialogs(page);
    await deleteList(page, "To do");

    await (await moves.next()).fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Also not sent: deleting the list "To do".');
    await expect(cards(page, "To do")).toHaveText(["one", "two"]);
    await expect(list(page, "To do")).not.toHaveAttribute("inert");
    expect(deletes).toEqual([]);
  });

  test("lists stay put while one of them waits to be deleted", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const patches = sent(page, "PATCH");
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    await afterDrag(page);
    dialogs(page);
    await deleteList(page, "To do");

    // Its place would be counted with the list that is about to go.
    await drag(page, grip(page, "Doing"), grip(page, "To do"));
    await expect(listNames(page)).toHaveText(order);
    await (await moves.next()).continue();

    await expect(listNames(page)).toHaveText(["Doing", "Done"]);
    expect(patches).toEqual([]);
  });

  test("a list waits for a card being added to it", async ({ page }) => {
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    const adding = await hold(page, "**/api/lists/*/cards", "POST");
    await page.getByLabel("New card in Doing").fill("three");
    await page.getByLabel("New card in Doing").press("Enter");
    const request = await adding.next();
    dialogs(page);
    await deleteList(page, "Doing");
    await expect(page.getByRole("status").filter({ hasText: "Deleting…" })).toBeVisible();
    expect(deletes).toEqual([]);

    await request.continue();

    await expect(listNames(page)).toHaveText(["To do", "Done"]);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a board waits for a card being added, and keeps it all if that fails", async ({ page }) => {
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    const adding = await hold(page, "**/api/lists/*/cards", "POST");
    await page.getByLabel("New card in Doing").fill("three");
    await page.getByLabel("New card in Doing").press("Enter");
    const request = await adding.next();
    const asked = dialogs(page);
    await page.getByRole("button", { name: "Delete board" }).click();
    expect(asked[0]).toContain("Text you typed there will be lost too.");
    await expect(page.getByRole("status").filter({ hasText: "Deleting…" })).toBeVisible();
    expect(deletes).toEqual([]);

    await request.fulfill(unavailable);

    await expect(page.getByRole("alert").filter({ hasText: "Did not delete" })).toContainText(
      'Did not delete the board "Project", because a change there was not saved.',
    );
    await expect(page.getByLabel("New card in Doing")).toHaveValue("three");
    expect(deletes).toEqual([]);
  });

  test("logging out while a deletion waits asks first, and the deletion is not sent", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    const asked = dialogs(page);
    await deleteList(page, "Done");

    await page.getByRole("button", { name: "Log out" }).click();

    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    expect(asked[1]).toContain("changes that are not yet saved will be lost");
    const finished = page.waitForEvent("requestfinished", (r) => r.url().endsWith("/move"));
    await move.fulfill({ json: {} });
    await finished;
    expect(deletes).toEqual([]);
  });

  test("a list that cannot be deleted stays, with its text", async ({ page }) => {
    await openBoard(page, start);
    await page.route("**/api/lists/*", (route) => route.fulfill(unavailable));
    await page.getByLabel("New card in Doing").fill("keep me");
    dialogs(page);

    await deleteList(page, "Doing");

    await expect(page.getByRole("alert")).toContainText('Could not delete the list "Doing".');
    await expect(page.getByLabel("New card in Doing")).toHaveValue("keep me");
    await expect(list(page, "Doing")).not.toHaveAttribute("inert");
  });

  test("a deletion whose reply is lost says it may have happened, and shows the board gone", async ({ page }) => {
    const id = await openBoard(page, start);
    await page.route(`**/api/boards/${id}`, (route) =>
      route.request().method() === "DELETE" ? loseReply(route) : route.fallback(),
    );
    dialogs(page);

    await page.getByRole("button", { name: "Delete board" }).click();

    await expect(page.getByRole("alert").filter({ hasText: "may or may not" })).toContainText(
      'The board "Project" may or may not have been deleted.',
    );
    await expect(page.getByText("Board not found.")).toBeVisible();
  });
});

test.describe("things that someone else has deleted", () => {
  for (const [what, act] of [
    ["renaming it", async (page: Page) => (await rename(page, "Doing", "Now"), save(page))],
    ["moving it", (page: Page) => drag(page, grip(page, "Doing"), grip(page, "To do"))],
    ["deleting it", (page: Page) => deleteList(page, "Doing")],
    ["adding a card to it", async (page: Page) => {
      await page.getByLabel("New card in Doing").fill("three");
      await page.getByLabel("New card in Doing").press("Enter");
    }],
    ["moving a card into it", (page: Page) => drag(page, card(page, "one"), list(page, "Doing"))],
  ] as const) {
    test(`a list: ${what} gives a message and shows the board as it is`, async ({ page }) => {
      await openBoard(page, start);
      await removeElsewhere(page, `/api/lists/${await listId(page, "Doing")}`);
      dialogs(page);

      await act(page);

      await expect(page.getByRole("alert")).toContainText(/Doing|one/);
      await expect(listNames(page)).toHaveText(["To do", "Done"]);
      await expect(cards(page, "To do")).toHaveText(["one", "two"]);
    });
  }

  test("text for a list that is gone is shown once and blocks neither closing nor logout", async ({ page }) => {
    await openBoard(page, start);
    await page.getByLabel("New card in Doing").fill("orphan");
    await removeElsewhere(page, `/api/lists/${await listId(page, "Doing")}`);

    await returnToTab(page);

    await expect(page.getByRole("alert")).toContainText('The list "Doing" can no longer be found, so this was not saved: "orphan"');
    await expect(listNames(page)).toHaveText(["To do", "Done"]);
    const asked = dialogs(page);
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    expect(asked).toEqual([]);
  });

  test("a board: the next action says it is not there, and its text no longer counts", async ({ page }) => {
    const id = await openBoard(page, start);
    await page.getByLabel("New card in Doing").fill("orphan");
    await removeElsewhere(page, `/api/boards/${id}`);

    await page.getByLabel("New list name").fill("Later");
    await page.getByRole("button", { name: "Add list" }).click();

    await expect(page.getByText("Board not found.")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "orphan" })).toContainText('this was not saved: "orphan"');
    await expect(page.getByRole("alert").filter({ hasText: "Later" })).toContainText('this was not saved: "Later"');
    const asked = dialogs(page);
    await page.getByRole("link", { name: "Back to my boards" }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    expect(asked).toEqual([]);
  });

  test("a board gone while the user is elsewhere is noticed on my boards", async ({ page }) => {
    const id = await openBoard(page, start);
    await page.getByLabel("New card in Doing").fill("orphan");
    await page.getByRole("link", { name: "My boards" }).click();
    await removeElsewhere(page, `/api/boards/${id}`);

    await returnToTab(page);

    await expect(page.getByRole("alert")).toContainText('this was not saved: "orphan"');
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test.describe("a deletion that waits", () => {
  const cannotSave = { status: 503, json: { error: "The database did not confirm the change.", maybeSaved: true } };

  /** A move and a new card under way, both held, and Doing asked to go behind them. */
  async function queueDeletion(page: Page, what: "list" | "board" = "list") {
    await page.clock.install();
    await openBoard(page, start);
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    const adding = await hold(page, "**/api/lists/*/cards", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    await page.getByLabel("New card in Doing").fill("three");
    await page.getByLabel("New card in Doing").press("Enter");
    const add = await adding.next();
    dialogs(page);
    if (what === "list") await deleteList(page, "Doing");
    else await page.getByRole("button", { name: "Delete board" }).click();
    return { move, add };
  }
  const alert = (page: Page) => page.getByRole("alert").filter({ hasText: "Did not delete" });

  for (const what of ["list", "board"] as const) {
    test(`a ${what}: a save that fails before its turn stops it`, async ({ page }) => {
      const deletes = sent(page, "DELETE");
      const { move, add } = await queueDeletion(page, what);
      await add.fulfill(unavailable);
      await expect(page.getByText("Not saved:")).toBeVisible();

      await move.continue();

      await expect(alert(page)).toContainText("because a change there was not saved.");
      await expect(page.getByLabel("New card in Doing")).toHaveValue("three");
      expect(deletes).toEqual([]);
    });
  }

  test("a save with an unknown outcome stops it, and says that it may have been saved", async ({ page }) => {
    const deletes = sent(page, "DELETE");
    const { move, add } = await queueDeletion(page);
    await add.fulfill(cannotSave);
    await move.continue();

    await expect(alert(page)).toContainText("because a change there may have been saved.");
    await expect(alert(page)).not.toContainText("not saved");
    expect(deletes).toEqual([]);
  });

  test("a session ended in another tab: it is not said that the deletion may have happened", async ({ page }) => {
    const deletes = sent(page, "DELETE");
    const { move, add } = await queueDeletion(page);
    const { email } = await (await page.request.get("/api/me")).json();
    const moved = page.waitForResponse((r) => r.url().endsWith("/move"));
    await move.continue();
    await moved;
    const other = await page.context().newPage();
    await other.goto("/");
    await other.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await add.fulfill(unavailable);

    // The same user again, on this tab, which keeps the message.
    await logIn(page, email);
    await expect(page.getByRole("alert").filter({ hasText: "delete" })).toContainText(
      'Could not delete the list "Doing". Not logged in',
    );
    await expect(page.getByText("may or may not have been deleted")).toHaveCount(0);
    await expect(page.getByLabel("New card in Doing")).toHaveValue("three");
    expect(deletes).toEqual([]);
  });

  test("says why lists cannot be moved meanwhile", async ({ page }) => {
    const { move, add } = await queueDeletion(page);

    await expect(page.getByText("Lists cannot be moved while one is being deleted.")).toBeVisible();
    await expect(grip(page, "To do")).toHaveAttribute("aria-disabled", "true");
    await add.continue();
    await move.continue();
    await expect(page.getByText("Lists cannot be moved")).toHaveCount(0);
    await expect(grip(page, "To do")).toHaveAttribute("aria-disabled", "false");
  });
});

test.describe("on my boards", () => {
  async function deleteAndLeave(page: Page) {
    const id = await openBoard(page, start);
    const deletion = await hold(page, `**/api/boards/${id}`, "DELETE");
    dialogs(page);
    await page.getByRole("button", { name: "Delete board" }).click();
    const request = await deletion.next();
    await page.getByRole("link", { name: "My boards" }).click();
    await expect(page.getByRole("link", { name: "Project" })).toBeVisible();
    return request;
  }

  test("a board deletion that ends takes the board off the list", async ({ page }) => {
    await (await deleteAndLeave(page)).continue();

    await expect(page.getByText("No boards yet")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a board deletion that fails is said", async ({ page }) => {
    await (await deleteAndLeave(page)).fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Could not delete the board "Project".');
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("an unconfirmed board deletion is said", async ({ page }) => {
    await loseReply(await deleteAndLeave(page));

    await expect(page.getByRole("alert")).toContainText('The board "Project" may or may not have been deleted.');
    await expect(page.getByText("No boards yet")).toBeVisible();
  });

  test("a move that fails because the board is gone is said", async ({ page }) => {
    await page.clock.install();
    const id = await openBoard(page, start);
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    await page.getByRole("link", { name: "My boards" }).click();
    await expect(page.getByRole("link", { name: "Project" })).toBeVisible();
    await removeElsewhere(page, `/api/boards/${id}`);

    await move.continue();

    await expect(page.getByRole("alert")).toContainText('Could not move "one"');
    await expect(page.getByText("No boards yet")).toBeVisible();
  });
});

test("an add under way to a list that someone deletes leaves no unseen text when it fails", async ({ page }) => {
  await openBoard(page, start);
  const adding = await hold(page, "**/api/lists/*/cards", "POST");
  await page.getByLabel("New card in Doing").fill("orphan");
  await page.getByLabel("New card in Doing").press("Enter");
  const add = await adding.next();
  await removeElsewhere(page, `/api/lists/${await listId(page, "Doing")}`);
  await returnToTab(page);
  await expect(listNames(page)).toHaveText(["To do", "Done"]);
  // Still under way, so nothing is said yet.
  await expect(page.getByRole("alert")).toHaveCount(0);

  await add.fulfill(unavailable);

  await expect(page.getByRole("alert")).toContainText('The list "Doing" can no longer be found, so this was not saved: "orphan"');
  const asked = dialogs(page);
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  expect(asked).toEqual([]);
});

test.describe("around a deletion", () => {
  /** A new card in `name`, sent and held. */
  async function addHeld(page: Page, name: string) {
    const adding = await hold(page, "**/api/lists/*/cards", "POST");
    await page.getByLabel(`New card in ${name}`).fill("three");
    await page.getByLabel(`New card in ${name}`).press("Enter");
    return adding.next();
  }

  test("a board is deleted once a save that was under way has worked", async ({ page }) => {
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    const add = await addHeld(page, "Doing");
    dialogs(page);
    await page.getByRole("button", { name: "Delete board" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Deleting…" })).toBeVisible();
    expect(deletes).toEqual([]);

    await add.continue();

    await expect(page.getByText("No boards yet")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a list does not wait for a save in another list, nor stop if it fails", async ({ page }) => {
    await openBoard(page, start);
    const add = await addHeld(page, "To do");
    dialogs(page);

    await deleteList(page, "Doing");

    await expect(listNames(page)).toHaveText(["To do", "Done"]);
    await add.fulfill(unavailable);
    await expect(page.getByLabel("New card in To do")).toHaveValue("three");
  });

  test("a list's confirmation warns of text typed in it, and not of text in another", async ({ page }) => {
    await openBoard(page, start);
    await page.getByLabel("New card in Doing").fill("half");
    const asked = dialogs(page, false);

    await deleteList(page, "Done");
    await deleteList(page, "Doing");

    expect(asked).toEqual([
      'Delete the list "Done" and its cards? This cannot be undone.',
      'Delete the list "Doing" and its cards? This cannot be undone. Text you typed there will be lost too.',
    ]);
  });

  test("a list reorder behind a move that fails is dropped and said", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const patches = sent(page, "PATCH");
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    await drag(page, grip(page, "Doing"), grip(page, "To do"));
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);

    await move.fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Also not sent: the list "Doing". Those moves are undone too.');
    await expect(listNames(page)).toHaveText(order);
    expect(patches).toEqual([]);
  });

  test("a session that ends with a deletion behind a move drops it", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const { email } = await (await page.request.get("/api/me")).json();
    const deletes = sent(page, "DELETE");
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, card(page, "one"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    dialogs(page);
    await deleteList(page, "Done");

    await endSession(page);
    await move.continue();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await logIn(page, email);

    await expect(page.getByRole("alert")).toContainText('Also not sent: deleting the list "Done".');
    await expect(listNames(page)).toHaveText(order);
    expect(deletes).toEqual([]);
  });

  test("what is typed during a rename save stays, and Escape does not give up on the save", async ({ page }) => {
    await openBoard(page, start);
    const patch = await hold(page, "**/api/lists/*", "PATCH");
    await rename(page, "Doing", "Now");
    await save(page);
    const request = await patch.next();
    const field = page.getByLabel("List name", { exact: true });

    await field.press("Escape");
    await expect(field).toHaveValue("Now");
    await field.fill("Later");
    await request.continue();

    await expect(page.getByRole("button", { name: "Save" })).toBeEnabled();
    await expect(page.getByRole("region", { name: "Now", exact: true })).toBeVisible();
    await expect(field).toHaveValue("Later");
  });
});

test("after a list was dragged, cards still drag", async ({ page }) => {
  await openBoard(page, start);
  const reordered = page.waitForResponse((r) => r.request().method() === "PATCH");
  await drag(page, grip(page, "Doing"), grip(page, "To do"));
  await reordered;
  await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);

  const moved = page.waitForResponse((r) => r.url().endsWith("/move"));
  await drag(page, handle(page, "one"), list(page, "Doing"));

  expect((await moved).status()).toBe(200);
  await expect(cards(page, "Doing")).toHaveText(["one"]);
});

test("a card held by the mouse at the right edge scrolls the lists no faster", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone has no mouse");
  await openBoard(page, { "To do": ["one"], Two: [], Three: [], Four: [], Five: [], Six: [], Seven: [], Eight: [] });
  const from = (await card(page, "one").boundingBox())!;

  await page.mouse.move(from.x + 20, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(page.viewportSize()!.width - 8, from.y + from.height / 2, { steps: 10 });
  const speed = await scrollSpeed(page.locator(".lists"));
  await page.mouse.up();

  expect(speed).toBeLessThan(500);
  expect(speed).toBeGreaterThan(150);
});

