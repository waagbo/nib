import type { Page, Route } from "@playwright/test";
import {
  afterDrag,
  card,
  cards,
  drag,
  endSession,
  expect,
  handle,
  hold,
  list,
  logIn,
  newEmail,
  openBoard,
  test,
  unavailable,
} from "./support.js";

const start = { "To do": ["one", "two", "three"], Doing: [] };

const dialog = (page: Page) => page.getByRole("dialog");
const field = (page: Page, name: "Title" | "Description" | "Due date") => dialog(page).getByLabel(name, { exact: true });
const button = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true });
const opener = (page: Page, title: string) => page.getByRole("button", { name: `Open card ${title}`, exact: true });
async function open(page: Page, title: string) {
  await handle(page, title).click();
  await expect(dialog(page)).toBeVisible();
}
const returnToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
/** Whether the browser would ask before the page closes. */
const asksBeforeClosing = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
const loseReply = async (route: Route) => {
  await route.fetch();
  await route.abort();
};
function sent(page: Page, method: string) {
  const bodies: unknown[] = [];
  page.on("request", (request) => void (request.method() === method && bodies.push(request.postDataJSON())));
  return bodies;
}
function dialogs(page: Page, accept = true) {
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}
async function onServer(page: Page, title: string) {
  const id = page.url().split("/").pop();
  const board = await (await page.request.get(`/api/boards/${id}`)).json();
  return board.lists
    .flatMap((l: { cards: { title: string }[] }) => l.cards)
    .find((c: { title: string }) => c.title === title) as {
    id: number;
    listId: number;
    title: string;
    description: string;
    dueDate: string | null;
    position: number;
  };
}
const patchCard = async (page: Page, id: number, data: object) =>
  expect((await page.request.patch(`/api/cards/${id}`, { data })).status()).toBe(200);
const removeElsewhere = async (page: Page, path: string) => expect((await page.request.delete(path)).status()).toBe(204);

test.describe("opening a card", () => {
  test("a click or tap opens it with every field, and closing needs no question", async ({ page, hasTouch }) => {
    await openBoard(page, start);
    const asked = dialogs(page);

    if (hasTouch) await handle(page, "two").tap();
    else await handle(page, "two").click();

    await expect(dialog(page)).toBeVisible();
    await expect(field(page, "Title")).toHaveValue("two");
    await expect(field(page, "Description")).toHaveValue("");
    await expect(field(page, "Due date")).toHaveValue("");
    await button(page, "Close").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(asked).toEqual([]);
  });

  test("by keyboard it has its own control, and Enter on the card still picks it up", async ({ page }) => {
    await openBoard(page, start);

    await handle(page, "one").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByText(/^(Picked up one|one is at place)/)).toBeAttached();
    await expect(dialog(page)).toHaveCount(0);
    // dnd-kit starts to listen for Escape in a timer of its own, after it has
    // announced the pick-up. A timer set after that one fires after it.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
    await page.keyboard.press("Escape");
    // The drag library sees to the focus as it ends; move it only after that.
    await expect(page.getByText("Stopped moving one.")).toBeAttached();

    await opener(page, "one").focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toBeFocused();
    await page.keyboard.press("Escape");

    await expect(dialog(page)).toHaveCount(0);
    await expect(opener(page, "one")).toBeFocused();
  });

  test("a drag does not open the card", async ({ page }) => {
    await openBoard(page, start);
    const moved = page.waitForResponse((r) => r.url().endsWith("/move"));
    await drag(page, handle(page, "one"), list(page, "Doing"));
    await moved;

    await expect(cards(page, "Doing")).toHaveText(["one"]);
    await expect(dialog(page)).toHaveCount(0);
  });
});

test.describe("editing", () => {
  test("Save stores the fields, which the card and the next visit show", async ({ page }) => {
    await openBoard(page, start);
    const patches = sent(page, "PATCH");
    await open(page, "two");
    await field(page, "Title").fill("Write it");
    await field(page, "Description").fill("first\nsecond");
    await field(page, "Due date").fill("2099-03-01");

    await button(page, "Save").click();

    await expect(dialog(page)).toHaveCount(0);
    await expect(card(page, "Write it")).toContainText("Due 1 Mar 2099");
    expect(patches).toEqual([{ title: "Write it", description: "first\nsecond", dueDate: "2099-03-01" }]);
    await page.reload();
    await open(page, "Write it");
    await expect(field(page, "Description")).toHaveValue("first\nsecond");
    await expect(field(page, "Due date")).toHaveValue("2099-03-01");
    await field(page, "Due date").fill("");
    await button(page, "Save").click();
    await expect(card(page, "Write it")).not.toContainText("Due");
    expect(patches[1]).toEqual({ dueDate: null });
  });

  test("only changed fields are sent, so another member's change to the rest stays", async ({ page }) => {
    await openBoard(page, start);
    const id = (await onServer(page, "two")).id;
    const patches = sent(page, "PATCH");
    await open(page, "two");
    await field(page, "Title").fill("mine");
    await patchCard(page, id, { description: "theirs", title: "their title" });
    await returnToTab(page);
    await expect(field(page, "Description")).toHaveValue("theirs");
    await expect(field(page, "Title")).toHaveValue("mine");
    patches.length = 0;

    await button(page, "Save").click();

    await expect(dialog(page)).toHaveCount(0);
    expect(patches).toEqual([{ title: "mine" }]);
    expect(await onServer(page, "mine")).toMatchObject({ description: "theirs" });
  });

  test("Save without a change sends nothing", async ({ page }) => {
    await openBoard(page, start);
    const patches = sent(page, "PATCH");
    await open(page, "two");
    await field(page, "Title").fill("other");
    await field(page, "Title").fill("two");

    await button(page, "Save").click();

    await expect(dialog(page)).toHaveCount(0);
    expect(patches).toEqual([]);
  });

  test("closing with unsaved changes asks first, by button and by Escape", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Description").fill("half");
    let accept = false;
    const asked: string[] = [];
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      void (accept ? dialog.accept() : dialog.dismiss());
    });

    await button(page, "Close").click();
    await field(page, "Description").press("Escape");
    await expect(field(page, "Description")).toHaveValue("half");
    expect(asked).toEqual(Array(2).fill("Close the card? What you changed is not saved and will be lost."));

    accept = true;
    await button(page, "Close").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await asksBeforeClosing(page)).toBe(false);
    await open(page, "two");
    await expect(field(page, "Description")).toHaveValue("");
  });

  test("logout and closing the page ask while there are unsaved changes", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    expect(await asksBeforeClosing(page)).toBe(false);
    await field(page, "Title").fill("half");
    expect(await asksBeforeClosing(page)).toBe(true);
    const asked = dialogs(page, false);

    await page.getByRole("button", { name: "Log out" }).click();

    expect(asked[0]).toContain("will be lost");
    await expect(field(page, "Title")).toHaveValue("half");
  });

  test("leaving the board keeps the changes, and the card is open on return", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").fill("half");
    await page.getByRole("link", { name: "My boards" }).click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await asksBeforeClosing(page)).toBe(true);

    await page.getByRole("link", { name: "Project" }).click();

    await expect(field(page, "Title")).toHaveValue("half");
  });

  test("a card left open without changes is closed on return", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await page.getByRole("link", { name: "My boards" }).click();
    await page.getByRole("link", { name: "Project" }).click();

    await expect(cards(page, "To do")).toHaveText(["one", "two", "three"]);
    await expect(dialog(page)).toHaveCount(0);
  });

  test("a due date that is only partly typed is neither saved nor dropped unasked", async ({ page }) => {
    await openBoard(page, start);
    const patches = sent(page, "PATCH");
    await open(page, "two");
    await field(page, "Due date").focus();
    await page.keyboard.type("12");

    await button(page, "Save").click();

    await expect(dialog(page).getByRole("alert")).toHaveText("Not saved: the due date is not complete");
    const asked = dialogs(page, false);
    await button(page, "Close").click();
    expect(asked).toHaveLength(1);
    await expect(dialog(page)).toBeVisible();
    expect(patches).toEqual([]);
  });

  test("a save that is refused or fails keeps the text and says why", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").fill(" ");
    await field(page, "Description").fill("keep");
    await button(page, "Save").click();
    await expect(dialog(page).getByRole("alert")).toHaveText("Not saved: title is required");

    await field(page, "Title").fill("new");
    await page.route("**/api/cards/*", (route) => route.fulfill(unavailable));
    await button(page, "Save").click();

    await expect(dialog(page).getByRole("alert")).toContainText("Not saved: The database is not available");
    await expect(field(page, "Title")).toHaveValue("new");
    await expect(field(page, "Description")).toHaveValue("keep");
  });

  test("an unconfirmed save says it may have been saved, and reloads the board", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").fill("maybe");
    await page.route("**/api/cards/*", loseReply);

    await button(page, "Save").click();

    await expect(dialog(page).getByRole("alert")).toContainText("It may have been saved.");
    await expect(field(page, "Title")).toHaveValue("maybe");
    await expect(cards(page, "To do")).toHaveText(["one", "maybe", "three"]);
  });

  test("while saving, neither a second save nor closing is possible, and what is typed stays", async ({ page }) => {
    await openBoard(page, start);
    const patch = await hold(page, "**/api/cards/*", "PATCH");
    const patches = sent(page, "PATCH");
    await open(page, "two");
    await field(page, "Title").fill("first");
    await field(page, "Title").press("Enter");
    const request = await patch.next();
    await field(page, "Title").press("Enter");

    await expect(button(page, "Saving…")).toBeDisabled();
    await expect(button(page, "Close")).toBeDisabled();
    await field(page, "Title").press("Escape");
    // Back to what it was before: still a change to what is being saved.
    await field(page, "Title").fill("two");
    await request.continue();

    await expect(button(page, "Save")).toBeEnabled();
    await expect(field(page, "Title")).toHaveValue("two");
    expect(patches).toHaveLength(1);
    await patch.release();
    await button(page, "Save").click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cards(page, "To do")).toHaveText(["one", "two", "three"]);
  });

  test("a save that ends while the user is on another screen shows on return", async ({ page }) => {
    await openBoard(page, start);
    const patch = await hold(page, "**/api/cards/*", "PATCH");
    await open(page, "two");
    await field(page, "Title").fill("later");
    await button(page, "Save").click();
    const request = await patch.next();
    await page.getByRole("link", { name: "My boards" }).click();
    await page.getByRole("link", { name: "Project" }).click();
    await expect(button(page, "Saving…")).toBeDisabled();

    await request.fulfill(unavailable);

    await expect(dialog(page).getByRole("alert")).toContainText("Not saved:");
    await expect(field(page, "Title")).toHaveValue("later");
  });

  test("a session that ends keeps the text for the same user", async ({ page }) => {
    await openBoard(page, start);
    const { email } = await (await page.request.get("/api/me")).json();
    await open(page, "two");
    await field(page, "Description").fill("keep me");
    await endSession(page);

    await button(page, "Save").click();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await logIn(page, email);

    await expect(field(page, "Description")).toHaveValue("keep me");
    await button(page, "Save").click();
    await expect(dialog(page)).toHaveCount(0);
    expect(await onServer(page, "two")).toMatchObject({ description: "keep me" });
  });

  test("a logout clears the text", async ({ page }) => {
    await openBoard(page, start);
    const { email } = await (await page.request.get("/api/me")).json();
    const url = page.url();
    await open(page, "two");
    await field(page, "Description").fill("secret");
    dialogs(page);

    await page.getByRole("button", { name: "Log out" }).click();
    await logIn(page, email);
    await page.getByRole("link", { name: "Project" }).click();

    await expect(page).toHaveURL(url);
    await expect(cards(page, "To do")).toHaveText(["one", "two", "three"]);
    await expect(dialog(page)).toHaveCount(0);
    expect(await asksBeforeClosing(page)).toBe(false);
  });
});

test.describe("due dates", () => {
  // Noon UTC on 1 March is already 2 March in Auckland, and still 1 March in Honolulu.
  const now = new Date("2027-03-01T12:00:00Z");
  for (const [timezoneId, overdue] of [
    ["Pacific/Auckland", ["past", "first"]],
    ["Pacific/Honolulu", ["past"]],
  ] as const) {
    test.describe(timezoneId, () => {
      test.use({ timezoneId });

      test("a card is overdue from the day after its date, where the viewer is", async ({ page }) => {
        await page.clock.setFixedTime(now);
        await openBoard(page, { "To do": ["past", "first", "second"] });
        for (const [title, dueDate] of [["past", "2027-02-28"], ["first", "2027-03-01"], ["second", "2027-03-02"]]) {
          await patchCard(page, (await onServer(page, title!)).id, { dueDate });
        }

        await returnToTab(page);

        await expect(card(page, "second")).toContainText("Due 2 Mar 2027");
        for (const title of ["past", "first", "second"]) {
          const marked = (overdue as readonly string[]).includes(title);
          await expect(card(page, title).getByText("Overdue")).toHaveCount(marked ? 1 : 0);
        }
      });
    });
  }

  test("a tab left open marks the card when midnight passes", async ({ page }) => {
    await page.clock.install({ time: new Date(2027, 2, 1, 23, 59, 0) });
    await openBoard(page, { "To do": ["one"] });
    await patchCard(page, (await onServer(page, "one")).id, { dueDate: "2027-03-01" });
    await returnToTab(page);
    await expect(card(page, "one")).toContainText("Due 1 Mar 2027");
    await expect(card(page, "one").getByText("Overdue")).toHaveCount(0);

    await page.clock.fastForward("02:00");

    await expect(card(page, "one").getByText("Overdue")).toBeVisible();
  });
});

test.describe("deleting", () => {
  const ask = 'Delete the card "two"? This cannot be undone.';
  const why = (page: Page) => page.getByRole("alert").filter({ hasText: "Did not delete" });

  test("asks first, then removes the card and leaves no gap", async ({ page }) => {
    await openBoard(page, start);
    const deletes = sent(page, "DELETE");
    await open(page, "two");
    let accept = false;
    const asked: string[] = [];
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      void (accept ? dialog.accept() : dialog.dismiss());
    });
    await button(page, "Delete card").click();
    await field(page, "Description").fill("half");
    await button(page, "Delete card").click();
    expect(asked).toEqual([ask, `${ask} Text you typed there will be lost too.`]);
    expect(deletes).toEqual([]);

    accept = true;
    await button(page, "Delete card").click();

    await expect(dialog(page)).toHaveCount(0);
    await expect(cards(page, "To do")).toHaveText(["one", "three"]);
    expect(await onServer(page, "three")).toMatchObject({ position: 1 });
    expect(await asksBeforeClosing(page)).toBe(false);
  });

  /** A move of "two" and a save of it under way, both held. */
  async function busy(page: Page) {
    await page.clock.install();
    await openBoard(page, start);
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    const patches = await hold(page, "**/api/cards/*", "PATCH");
    await drag(page, handle(page, "two"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    await open(page, "two");
    await field(page, "Description").fill("new");
    await button(page, "Save").click();
    const save = await patches.next();
    dialogs(page);
    return { move, save };
  }

  test("waits for the move and the save of the card", async ({ page }) => {
    const deletes = sent(page, "DELETE");
    const { move, save } = await busy(page);
    await button(page, "Delete card").click();
    await expect(dialog(page).getByRole("status")).toHaveText("Deleting…");
    await expect(button(page, "Delete card")).toBeDisabled();
    await expect(button(page, "Close")).toBeDisabled();

    await move.continue();
    await expect(cards(page, "Doing")).toHaveText(["two"]);
    expect(deletes).toEqual([]);
    await save.continue();

    await expect(dialog(page)).toHaveCount(0);
    await expect(cards(page, "Doing")).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  for (const [how, answer, said] of [
    ["fails", (route: Route) => route.fulfill(unavailable), "a change there was not saved."],
    ["is unconfirmed", loseReply, "a change there may have been saved."],
  ] as const) {
    test(`is not carried out when a save of the card ${how}, before or after its turn`, async ({ page }) => {
      const deletes = sent(page, "DELETE");
      const { move, save } = await busy(page);
      await button(page, "Delete card").click();
      // The save fails while the deletion is still behind the move.
      await answer(save);
      await expect(dialog(page).getByRole("alert")).toBeVisible();

      await move.continue();

      await expect(why(page)).toContainText(`Did not delete the card "two", because ${said}`);
      await expect(field(page, "Description")).toHaveValue("new");
      await expect(button(page, "Delete card")).toBeEnabled();
      expect(deletes).toEqual([]);
    });

    test(`is not carried out when the save it waits for ${how}`, async ({ page }) => {
      const deletes = sent(page, "DELETE");
      const { move, save } = await busy(page);
      const moved = page.waitForResponse((r) => r.url().endsWith("/move"));
      await move.continue();
      await moved;
      await button(page, "Delete card").click();

      await answer(save);

      await expect(why(page)).toContainText(said);
      await expect(field(page, "Description")).toHaveValue("new");
      expect(deletes).toEqual([]);
    });
  }

  test("is not carried out when the move of the card fails", async ({ page }) => {
    const deletes = sent(page, "DELETE");
    const { move, save } = await busy(page);
    await button(page, "Delete card").click();
    const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
    await save.continue();
    await saved;
    // The window stays, to show the deletion that still waits.
    await expect(button(page, "Save")).toBeDisabled();
    await expect(dialog(page).getByRole("status")).toHaveText("Deleting…");

    await move.fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Also not sent: deleting the card "two".');
    await expect(cards(page, "To do")).toHaveText(["one", "two", "three"]);
    expect(deletes).toEqual([]);
  });

  test("a session that ends drops a deletion that waits, and keeps the text", async ({ page }) => {
    const deletes = sent(page, "DELETE");
    const { move, save } = await busy(page);
    const { email } = await (await page.request.get("/api/me")).json();
    await button(page, "Delete card").click();
    await endSession(page);
    await save.continue();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    await move.continue();

    await logIn(page, email);

    await expect(page.getByRole("alert").filter({ hasText: "deleting" })).toContainText('deleting the card "two"');
    await expect(field(page, "Description")).toHaveValue("new");
    await expect(button(page, "Delete card")).toBeEnabled();
    expect(deletes).toEqual([]);
  });

  test("still shows as waiting after a visit to another screen", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, start);
    const moves = await hold(page, "**/api/cards/*/move", "POST");
    await drag(page, handle(page, "two"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    await open(page, "two");
    dialogs(page);
    await button(page, "Delete card").click();

    await page.getByRole("link", { name: "My boards" }).click();
    await page.getByRole("link", { name: "Project" }).click();

    await expect(dialog(page).getByRole("status")).toHaveText("Deleting…");
    await move.continue();
    await expect(dialog(page)).toHaveCount(0);
    await expect(cards(page, "To do")).toHaveText(["one", "three"]);
  });

  test("that fails says so and leaves the card open", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await page.route("**/api/cards/*", (route) => route.fulfill(unavailable));
    dialogs(page);

    await button(page, "Delete card").click();

    await expect(page.getByRole("alert")).toContainText('Could not delete the card "two".');
    await expect(dialog(page)).toBeVisible();
    await expect(button(page, "Delete card")).toBeEnabled();
  });

  test("whose reply is lost says it may have happened", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").fill("edited");
    await page.route("**/api/cards/*", loseReply);
    dialogs(page);

    await button(page, "Delete card").click();

    await expect(page.getByRole("alert").filter({ hasText: "may or may not" })).toContainText(
      'The card "two" may or may not have been deleted.',
    );
    await expect(cards(page, "To do")).toHaveText(["one", "three"]);
    await expect(dialog(page)).toContainText("This card can no longer be found");
    await expect(field(page, "Title")).toHaveValue("edited");
  });
});

test.describe("a card that someone else has deleted", () => {
  async function editing(page: Page) {
    const id = await openBoard(page, start);
    const two = await onServer(page, "two");
    await open(page, "two");
    await field(page, "Description").fill("orphan text");
    return { id, two };
  }
  async function stillThere(page: Page) {
    await expect(dialog(page)).toContainText("This card can no longer be found, so your changes are not saved.");
    await expect(field(page, "Description")).toHaveValue("orphan text");
    await expect(field(page, "Description")).not.toBeEditable();
    await expect(field(page, "Description")).toBeEnabled();
    await expect(button(page, "Save")).toBeDisabled();
    await expect(button(page, "Delete card")).toBeDisabled();
  }

  for (const [how, path] of [
    ["the card", (c: { id: number }) => `/api/cards/${c.id}`],
    ["its list", (c: { listId: number }) => `/api/lists/${c.listId}`],
  ] as const) {
    test(`${how}: saving gives a message, and the text can still be copied`, async ({ page }) => {
      const { two } = await editing(page);
      await removeElsewhere(page, path(two as never));

      await button(page, "Save").click();

      await stillThere(page);
      await expect(card(page, "two")).toHaveCount(0);
      expect(await asksBeforeClosing(page)).toBe(false);
    });

    test(`${how}: the same on return to the tab`, async ({ page }) => {
      const { two } = await editing(page);
      await removeElsewhere(page, path(two as never));

      await returnToTab(page);

      await stillThere(page);
      const asked = dialogs(page);
      await button(page, "Close").click();
      await expect(dialog(page)).toHaveCount(0);
      expect(asked).toHaveLength(1);
    });
  }

  test("deleting it says that it was already gone", async ({ page }) => {
    const { two } = await editing(page);
    await removeElsewhere(page, `/api/cards/${two.id}`);
    dialogs(page);

    await button(page, "Delete card").click();

    await expect(page.getByRole("alert")).toContainText('The card "two" was already deleted.');
    await expect(dialog(page)).toHaveCount(0);
  });

  test("with its board: the message and the text stay, then follow to my boards", async ({ page }) => {
    const { id } = await editing(page);
    await removeElsewhere(page, `/api/boards/${id}`);

    await button(page, "Save").click();

    await expect(page.getByText("Board not found.")).toBeVisible();
    await stillThere(page);
    await page.getByRole("link", { name: "Back to my boards" }).click();
    await expect(page.getByRole("alert")).toContainText(
      'The card "two" can no longer be found, so this was not saved: "orphan text"',
    );
  });

  test("its board, noticed on my boards, says what was typed", async ({ page }) => {
    const { id } = await editing(page);
    await page.getByRole("link", { name: "My boards" }).click();
    await removeElsewhere(page, `/api/boards/${id}`);

    await returnToTab(page);

    await expect(page.getByRole("alert")).toContainText('not saved: "orphan text"');
    expect(await asksBeforeClosing(page)).toBe(false);
  });

  test("its board, while its save is under way and the user is on my boards", async ({ page }) => {
    const id = await openBoard(page, start);
    const patch = await hold(page, "**/api/cards/*", "PATCH");
    await open(page, "two");
    await field(page, "Description").fill("orphan text");
    await button(page, "Save").click();
    const request = await patch.next();
    await page.getByRole("link", { name: "My boards" }).click();
    await removeElsewhere(page, `/api/boards/${id}`);
    await returnToTab(page);
    await expect(page.getByText("No boards yet")).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);

    await request.fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('not saved: "orphan text"');
  });
});

test("an email that signs up does not see another's card text", async ({ page }) => {
  await openBoard(page, start);
  await open(page, "two");
  await field(page, "Title").fill("private");
  await endSession(page);
  await returnToTab(page);
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await page.getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Name").fill("Eve");
  await page.getByLabel("Email", { exact: true }).fill(newEmail());
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Sign up" }).click();

  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  expect(await asksBeforeClosing(page)).toBe(false);
});

test.describe("a partly typed due date", () => {
  const notKept = "The due date you had partly typed was not kept.";
  async function typeHalf(page: Page) {
    await field(page, "Due date").focus();
    await page.keyboard.type("12");
  }

  test("counts as unsaved for logout and closing the page", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    expect(await asksBeforeClosing(page)).toBe(false);
    await typeHalf(page);

    expect(await asksBeforeClosing(page)).toBe(true);
    const asked = dialogs(page, false);
    await page.getByRole("button", { name: "Log out" }).click();
    expect(asked[0]).toContain("will be lost");
    await expect(dialog(page)).toBeVisible();
  });

  test("that leaving the board cannot keep is said on return, and still counts", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await typeHalf(page);
    await page.getByRole("link", { name: "My boards" }).click();
    expect(await asksBeforeClosing(page)).toBe(true);

    await page.getByRole("link", { name: "Project" }).click();

    await expect(dialog(page).getByRole("alert")).toHaveText(notKept);
    await field(page, "Due date").press("Tab");
    await expect(dialog(page).getByRole("alert")).toHaveText(notKept);
    const asked = dialogs(page, false);
    await button(page, "Close").click();
    expect(asked).toHaveLength(1);
    expect(await asksBeforeClosing(page)).toBe(true);
    await field(page, "Due date").fill("2099-01-02");
    await expect(dialog(page).getByText(notKept)).toHaveCount(0);
  });

  test("in place of a date brings the saved date back, rather than clearing it", async ({ page }) => {
    await openBoard(page, start);
    await patchCard(page, (await onServer(page, "two")).id, { dueDate: "2099-03-01" });
    await returnToTab(page);
    await expect(card(page, "two")).toContainText("Due 1 Mar 2099");
    await open(page, "two");
    await field(page, "Due date").focus();
    await page.keyboard.press("Delete");
    await page.getByRole("link", { name: "My boards" }).click();
    await page.getByRole("link", { name: "Project" }).click();

    await expect(field(page, "Due date")).toHaveValue("2099-03-01");
    await expect(dialog(page).getByRole("alert")).toHaveText(notKept);
  });
});

test.describe("focus stays in the card window", () => {
  for (const action of ["Save", "Delete card"]) {
    test(`after "${action}" fails, so Escape still closes`, async ({ page }) => {
      await openBoard(page, start);
      await open(page, "two");
      await field(page, "Title").fill("edited");
      const request = await hold(page, "**/api/cards/*", action === "Save" ? "PATCH" : "DELETE");
      const asked = dialogs(page);
      await button(page, action).click();
      await (await request.next()).fulfill(unavailable);
      await expect(page.getByRole("alert")).toBeVisible();
      await expect(button(page, "Close")).toBeEnabled();
      asked.length = 0;

      await page.keyboard.press("Escape");

      await expect(dialog(page)).toHaveCount(0);
      expect(asked).toHaveLength(1);
    });
  }

  test("after a click beside it", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").focus();
    await page.locator(".card-overlay").click({ position: { x: 2, y: 2 } });

    await page.keyboard.press("Escape");

    await expect(dialog(page)).toHaveCount(0);
  });
});

test("Escape that ends an input method's composition does not close the card", async ({ page }) => {
  await openBoard(page, start);
  await open(page, "two");
  await field(page, "Title").evaluate((input) =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", isComposing: true, bubbles: true })),
  );

  await expect(dialog(page)).toBeVisible();
});

test.describe("a failure while the user is on my boards", () => {
  /** A save or deletion of "two" under way, and the user gone to My boards. */
  async function leave(page: Page, method: "PATCH" | "DELETE") {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").fill("edited");
    const held = await hold(page, "**/api/cards/*", method);
    dialogs(page);
    await button(page, method === "PATCH" ? "Save" : "Delete card").click();
    const request = await held.next();
    await page.getByRole("link", { name: "My boards" }).click();
    await expect(page.getByRole("link", { name: "Project" })).toBeVisible();
    return request;
  }

  for (const [method, how, answer, message] of [
    ["PATCH", "fails", (r: Route) => r.fulfill(unavailable), 'The card "two": Not saved: The database is not available'],
    ["PATCH", "is unconfirmed", loseReply, 'The card "two": It may have been saved.'],
    ["DELETE", "fails", (r: Route) => r.fulfill(unavailable), 'Could not delete the card "two".'],
    ["DELETE", "is unconfirmed", loseReply, 'The card "two" may or may not have been deleted.'],
  ] as const) {
    test(`a card ${method === "PATCH" ? "save" : "deletion"} that ${how} is said there`, async ({ page }) => {
      await answer(await leave(page, method));

      await expect(page.getByRole("alert")).toContainText(message);
      await page.getByRole("button", { name: "Dismiss" }).click();
      await expect(page.getByRole("alert")).toHaveCount(0);
    });
  }

  test("a save for a card that is gone is said there", async ({ page }) => {
    const request = await leave(page, "PATCH");

    await request.fulfill({ status: 404, json: { error: "Card not found" } });

    await expect(page.getByRole("alert")).toContainText('The card "two" can no longer be found, so your changes are not saved.');
  });

  test("a failure that was seen on the board is not said again", async ({ page }) => {
    await openBoard(page, start);
    await open(page, "two");
    await field(page, "Title").fill("edited");
    await page.route("**/api/cards/*", (route) => route.fulfill(unavailable));
    await button(page, "Save").click();
    await expect(dialog(page).getByRole("alert")).toBeVisible();

    await page.getByRole("link", { name: "My boards" }).click();

    await expect(page.getByRole("link", { name: "Project" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
});

test("a move of another card that fails drops a deletion behind it, and says so", async ({ page }) => {
  await page.clock.install();
  await openBoard(page, start);
  const deletes = sent(page, "DELETE");
  const moves = await hold(page, "**/api/cards/*/move", "POST");
  await drag(page, handle(page, "one"), list(page, "Doing"));
  const move = await moves.next();
  await afterDrag(page);
  await open(page, "two");
  dialogs(page);
  await button(page, "Delete card").click();

  await move.fulfill(unavailable);

  await expect(page.getByRole("alert")).toContainText('Could not move "one"');
  await expect(page.getByRole("alert")).toContainText('Also not sent: deleting the card "two".');
  await expect(button(page, "Delete card")).toBeEnabled();
  await expect(cards(page, "To do")).toHaveText(["one", "two", "three"]);
  expect(deletes).toEqual([]);
});

test.describe("another tab during a card save", () => {
  async function saving(page: Page) {
    await openBoard(page, start);
    const { email } = await (await page.request.get("/api/me")).json();
    await open(page, "two");
    await field(page, "Description").fill("typed");
    const patch = await hold(page, "**/api/cards/*", "PATCH");
    await button(page, "Save").click();
    const request = await patch.next();
    const other = await page.context().newPage();
    await other.goto("/");
    await other.getByRole("button", { name: "Log out" }).click();
    await expect(other.getByRole("heading", { name: "Log in" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
    const ended = { status: 401, json: { error: "Not logged in" } };
    return { email: email as string, other, answer: () => request.fulfill(ended) };
  }

  test("that logs out: the text is there when the same user logs in again", async ({ page }) => {
    const { email, answer } = await saving(page);
    expect(await asksBeforeClosing(page)).toBe(true);
    await answer();

    await logIn(page, email);

    await expect(field(page, "Description")).toHaveValue("typed");
    await expect(dialog(page).getByRole("alert")).toContainText("Not saved: Not logged in");
  });

  test("that logs in as someone else: this tab waits, and that user sees none of the text", async ({ page }) => {
    const { other, answer } = await saving(page);
    const email = newEmail();
    const signedUp = await other.request.post("/api/signup", {
      data: { name: "Eve", email, password: "correct horse" },
    });
    expect(signedUp.status()).toBe(201);
    await answer();
    await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();

    await logIn(page, email);

    await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(dialog(page)).toHaveCount(0);
    expect(await asksBeforeClosing(page)).toBe(false);
  });
});
