import type { Browser, Page, Route } from "@playwright/test";
import {
  afterDrag,
  card,
  cards,
  drag,
  endSession,
  expect,
  handle,
  hold,
  invite,
  list,
  logIn,
  newEmail,
  openBoard,
  showMembers,
  test,
  unavailable,
} from "./support.js";

const start = { "To do": ["one", "two"], Doing: [] };

const members = (page: Page) => page.getByRole("region", { name: "Members" });
const memberRows = (page: Page) => members(page).getByRole("listitem");
const dialog = (page: Page) => page.getByRole("dialog");
const assignee = (page: Page) => dialog(page).getByLabel("Assignee", { exact: true });
const description = (page: Page) => dialog(page).getByLabel("Description", { exact: true });
const button = (page: Page, name: string) => dialog(page).getByRole("button", { name, exact: true });
const open = async (page: Page, title: string) => {
  await handle(page, title).click();
  await expect(dialog(page)).toBeVisible();
};
const remove = (page: Page, name: string) => members(page).getByRole("button", { name: `Remove ${name}` });
const inviteInput = (page: Page) => page.getByLabel("Invite by email");
const inviteButton = (page: Page) => members(page).getByRole("button", { name: /^(Invite|Saving…)$/ });
const returnToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const boardId = (page: Page) => Number(page.url().split("/").pop());
const toMyBoards = (page: Page) => page.getByRole("link", { name: "My boards" }).click();
const loseReply = async (route: Route) => {
  await route.fetch();
  await route.abort();
};
const asksBeforeClosing = (page: Page) =>
  page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
function dialogs(page: Page, accept = true) {
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}
function sent(page: Page, method: string) {
  const urls: string[] = [];
  page.on("request", (request) => void (request.method() === method && urls.push(request.url())));
  return urls;
}

/** Another user, logged in on a page of their own. */
async function otherUser(browser: Browser, name = "Grace") {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = newEmail();
  const response = await page.request.post("/api/signup", { data: { name, email, password: "correct horse" } });
  return { page, email, id: (await response.json()).id as number, close: () => context.close() };
}

/** A board of the page's user with Grace as a member. */
async function shared(page: Page, browser: Browser, lists: Record<string, string[]> = start) {
  const id = await openBoard(page, lists);
  const grace = await otherUser(browser);
  await invite(page, id, grace.email);
  await page.reload();
  await showMembers(page);
  await expect(memberRows(page)).toHaveCount(2);
  return { id, grace };
}

async function onServer(page: Page, title: string) {
  const board = await (await page.request.get(`/api/boards/${boardId(page)}`)).json();
  return board.lists
    .flatMap((l: { cards: { title: string }[] }) => l.cards)
    .find((c: { title: string }) => c.title === title) as { id: number; assigneeId: number | null };
}

test.describe("the members of a board", () => {
  test("the owner invites a user, who then sees the board and its members, without invite or remove", async ({
    page,
    browser,
  }) => {
    const id = await openBoard(page, start);
    await showMembers(page);
    const grace = await otherUser(browser);
    await expect(memberRows(page)).toHaveCount(1);
    await expect(memberRows(page)).toContainText("Owner");

    await inviteInput(page).fill(grace.email.toUpperCase());
    await inviteInput(page).press("Enter");

    await expect(memberRows(page)).toHaveCount(2);
    await expect(memberRows(page).nth(1)).toContainText("Grace");
    await expect(memberRows(page).nth(1)).toContainText(grace.email);
    await expect(inviteInput(page)).toHaveValue("");
    await expect(remove(page, "Grace")).toBeVisible();
    await expect(remove(page, "Ada")).toHaveCount(0);

    await grace.page.goto(`/boards/${id}`);
    await showMembers(grace.page);
    await expect(memberRows(grace.page)).toHaveCount(2);
    await expect(inviteInput(grace.page)).toHaveCount(0);
    await expect(members(grace.page).getByRole("button", { name: /Remove|Invite/ })).toHaveCount(0);
    await grace.close();
  });

  test("an invite that cannot be made says why and keeps the text", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);

    for (const [text, said] of [
      ["", "email is required"],
      ["nobody@example.com", "There is no account with that email"],
      [grace.email, "That user is already a member of this board"],
    ] as const) {
      await inviteInput(page).fill(text);
      await inviteButton(page).click();
      await expect(members(page).getByRole("alert")).toHaveText(`Not saved: ${said}`);
      await expect(inviteInput(page)).toHaveValue(text);
    }
    await expect(memberRows(page)).toHaveCount(2);
    await grace.close();
  });

  test("an invite of one who is a member already shows them", async ({ page, browser }) => {
    const id = await openBoard(page, start);
    const grace = await otherUser(browser);
    await showMembers(page);
    // Behind the page's back, as from another tab.
    await invite(page, id, grace.email);
    await expect(memberRows(page)).toHaveCount(1);

    await inviteInput(page).fill(grace.email);
    await inviteButton(page).click();

    await expect(members(page).getByRole("alert")).toContainText("already a member");
    await expect(memberRows(page)).toHaveCount(2);
    await grace.close();
  });

  test("a board deletion that waits for an invite is not carried out when the invite fails", async ({ page }) => {
    await openBoard(page, start);
    await showMembers(page);
    const invites = await hold(page, "**/members", "POST");
    const deletes = sent(page, "DELETE");
    await inviteInput(page).fill("nobody@example.com");
    await inviteButton(page).click();
    const post = await invites.next();
    dialogs(page);
    await page.getByRole("button", { name: "Delete board" }).click();

    await post.continue();

    await expect(page.getByRole("alert").filter({ hasText: "Did not delete" })).toContainText(
      'Did not delete the board "Project", because a change there was not saved.',
    );
    await expect(inviteInput(page)).toHaveValue("nobody@example.com");
    expect(deletes).toEqual([]);
  });

  test("an invite under way cannot be sent twice, and its text counts as unsaved", async ({ page, browser }) => {
    const id = await openBoard(page, start);
    const grace = await otherUser(browser);
    await showMembers(page);
    const posts = sent(page, "POST");
    const invites = await hold(page, "**/members", "POST");
    await inviteInput(page).fill(grace.email);
    expect(await asksBeforeClosing(page)).toBe(true);

    await inviteButton(page).click();
    const first = await invites.next();
    await expect(inviteButton(page)).toBeDisabled();
    await inviteInput(page).press("Enter");
    await first.continue();

    await expect(memberRows(page)).toHaveCount(2);
    expect(posts.filter((url) => url.endsWith(`/boards/${id}/members`))).toHaveLength(1);
    expect(await asksBeforeClosing(page)).toBe(false);
    await grace.close();
  });

  test("an invite whose reply is lost says that it may have been saved, and shows who is a member", async ({
    page,
    browser,
  }) => {
    await openBoard(page, start);
    await showMembers(page);
    const grace = await otherUser(browser);
    await page.route("**/members", loseReply);
    await inviteInput(page).fill(grace.email);
    await inviteButton(page).click();

    await expect(members(page).getByRole("alert")).toContainText("It may have been saved.");
    await expect(memberRows(page)).toHaveCount(2);
    await grace.close();
  });
});

test.describe("assigning a card", () => {
  test("the card window saves the assignee with Save, and the card shows who has it", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    const patches: unknown[] = [];
    page.on("request", (request) => void (request.method() === "PATCH" && patches.push(request.postDataJSON())));
    await open(page, "one");
    await expect(assignee(page).locator("option")).toHaveText(["No one", "Ada", "Grace"]);

    await assignee(page).selectOption({ label: "Grace" });
    expect(patches).toEqual([]);
    expect(await asksBeforeClosing(page)).toBe(true);
    await button(page, "Save").click();

    await expect(dialog(page)).toHaveCount(0);
    expect(patches).toEqual([{ assigneeId: grace.id }]);
    await expect(card(page, "one")).toContainText("Grace");
    await expect(card(page, "two")).not.toContainText("Grace");
    await page.reload();
    await open(page, "one");
    await expect(assignee(page)).toHaveValue(String(grace.id));
    await assignee(page).selectOption({ label: "No one" });
    await button(page, "Save").click();
    await expect(card(page, "one")).not.toContainText("Grace");
    expect(patches[1]).toEqual({ assigneeId: null });
    await grace.close();
  });

  test("members who share a name are told apart by their email", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    const namesake = await otherUser(browser);
    await invite(page, id, namesake.email);
    await returnToTab(page);
    await expect(memberRows(page)).toHaveCount(3);
    await open(page, "one");

    await assignee(page).selectOption({ label: `Grace (${namesake.email})` });
    await button(page, "Save").click();

    await expect(card(page, "one")).toContainText(`Assigned to Grace (${namesake.email})`);
    await grace.close();
    await namesake.close();
  });

  test("a member removed while the card is open is no longer offered", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    await open(page, "one");
    await page.request.delete(`/api/boards/${id}/members/${grace.id}`);
    await returnToTab(page);

    await expect(assignee(page).locator("option")).toHaveText(["No one", "Ada"]);
    await grace.close();
  });

  test("a save that names a member who was removed says why it failed", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    await open(page, "one");
    await assignee(page).selectOption({ label: "Grace" });
    await page.request.delete(`/api/boards/${id}/members/${grace.id}`);

    await button(page, "Save").click();

    await expect(dialog(page).getByRole("alert")).toHaveText("Not saved: Grace is no longer a member of this board.");
    // Said to be gone, and not to be picked again, but still shown as what the save named.
    await expect(assignee(page).locator("option:not([disabled])")).toHaveText(["No one", "Ada"]);
    await expect(assignee(page)).toHaveValue(String(grace.id));
    await expect(memberRows(page)).toHaveCount(1);
    await assignee(page).selectOption({ label: "Ada" });
    await button(page, "Save").click();
    await expect(card(page, "one")).toContainText("Ada");
    await grace.close();
  });
});

test.describe("removing a member", () => {
  test("who shares a name is told apart by email, on the button and in messages", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    const namesake = await otherUser(browser);
    await invite(page, id, namesake.email);
    await returnToTab(page);
    await expect(memberRows(page)).toHaveCount(3);
    await page.route("**/members/*", (route) => route.fulfill(unavailable));
    dialogs(page);

    await remove(page, `Grace (${namesake.email})`).click();

    await expect(page.getByRole("alert")).toContainText(`Could not remove the member "Grace (${namesake.email})".`);
    await expect(remove(page, `Grace (${grace.email})`)).toBeVisible();
    await grace.close();
    await namesake.close();
  });

  test("asks first, then removes them and unassigns their cards", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    await page.request.patch(`/api/cards/${(await onServer(page, "one")).id}`, { data: { assigneeId: grace.id } });
    await page.reload();
    await showMembers(page);
    await expect(card(page, "one")).toContainText("Grace");
    let accept = false;
    const asked: string[] = [];
    page.on("dialog", (dialog) => {
      asked.push(dialog.message());
      void (accept ? dialog.accept() : dialog.dismiss());
    });

    await remove(page, "Grace").click();
    await expect(memberRows(page)).toHaveCount(2);
    accept = true;
    await remove(page, "Grace").click();

    await expect(memberRows(page)).toHaveCount(1);
    await expect(card(page, "one")).not.toContainText("Grace");
    expect(asked[0]).toBe(`Remove Grace (${grace.email}) from this board? Their cards on it become unassigned.`);
    expect((await onServer(page, "one")).assigneeId).toBeNull();
    await grace.close();
  });

  /**
   * A move under way, the removal of Grace behind it, and then a save that gives
   * Grace a card, also under way.
   */
  async function busy(page: Page, browser: Browser) {
    const { id, grace } = await shared(page, browser);
    await page.clock.install();
    const moves = await hold(page, "**/move", "POST");
    const patches = await hold(page, "**/api/cards/*", "PATCH");
    const deletes = sent(page, "DELETE");
    await drag(page, handle(page, "two"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    dialogs(page);
    await remove(page, "Grace").click();
    await expect(remove(page, "Grace")).toBeDisabled();
    await expect(memberRows(page).nth(1).getByRole("status")).toHaveText("Removing…");
    await open(page, "one");
    await assignee(page).selectOption({ label: "Grace" });
    await button(page, "Save").click();
    const save = await patches.next();
    return { id, grace, move, save, deletes };
  }

  test("waits for a save that assigns them", async ({ page, browser }) => {
    const { grace, move, save, deletes } = await busy(page, browser);

    await move.continue();
    await expect(cards(page, "Doing")).toHaveText(["two"]);
    expect(deletes).toEqual([]);
    await save.continue();

    await expect(memberRows(page)).toHaveCount(1);
    await expect(card(page, "one")).not.toContainText("Grace");
    expect((await onServer(page, "one")).assigneeId).toBeNull();
    expect(deletes).toHaveLength(1);
    await expect(page.getByRole("alert")).toHaveCount(0);
    await grace.close();
  });

  for (const [how, answer, said] of [
    ["fails", (route: Route) => route.fulfill(unavailable), "was not saved"],
    ["is unconfirmed", loseReply, "may have been saved"],
  ] as const) {
    for (const when of ["before", "during"] as const) {
      test(`is not carried out when that save ${how}, ${when} its turn`, async ({ page, browser }) => {
        const { grace, move, save, deletes } = await busy(page, browser);
        // Its turn comes when the move before it is answered.
        if (when === "during") {
          await move.continue();
          await expect(cards(page, "Doing")).toHaveText(["two"]);
        }
        await answer(save);
        await expect(dialog(page).getByRole("alert")).toBeVisible();
        if (when === "before") await move.continue();

        await expect(page.getByRole("alert").filter({ hasText: "Did not remove" })).toContainText(
          `Did not remove the member "Grace", because a change there ${said}.`,
        );
        await expect(memberRows(page)).toHaveCount(2);
        expect(deletes).toEqual([]);
        await grace.close();
      });
    }
  }

  test("behind a move that fails is dropped and said", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    await page.clock.install();
    const moves = await hold(page, "**/move", "POST");
    const deletes = sent(page, "DELETE");
    await drag(page, handle(page, "two"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    dialogs(page);
    await remove(page, "Grace").click();

    await move.fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Also not sent: removing the member "Grace".');
    await expect(remove(page, "Grace")).toBeEnabled();
    expect(deletes).toEqual([]);
    await grace.close();
  });

  test("that fails says so and keeps the member, also on my boards", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    const removals = await hold(page, "**/members/*", "DELETE");
    dialogs(page);
    await remove(page, "Grace").click();
    const first = await removals.next();
    await toMyBoards(page);
    await first.fulfill(unavailable);

    await expect(page.getByRole("alert")).toContainText('Could not remove the member "Grace".');
    await page.getByRole("link", { name: "Project" }).click();
    await showMembers(page);
    await expect(memberRows(page)).toHaveCount(2);
    await expect(remove(page, "Grace")).toBeEnabled();
    await grace.close();
  });

  test("whose reply is lost says it may have happened, and shows who is a member", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    await page.route("**/members/*", loseReply);
    dialogs(page);
    await remove(page, "Grace").click();

    await expect(page.getByRole("alert")).toContainText('The member "Grace" may or may not have been removed.');
    await expect(memberRows(page)).toHaveCount(1);
    await grace.close();
  });

  test("of one already removed elsewhere says so", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    await page.request.delete(`/api/boards/${id}/members/${grace.id}`);
    dialogs(page);
    await remove(page, "Grace").click();

    await expect(page.getByRole("alert")).toContainText('The member "Grace" was already removed.');
    await expect(memberRows(page)).toHaveCount(1);
    await grace.close();
  });

  /** From now on, asking for the board fails. */
  const boardCannotBeRead = (page: Page, id: number) =>
    page.route(`**/api/boards/${id}`, (route) =>
      route.request().method() === "GET" ? route.fulfill(unavailable) : route.fallback(),
    );
  const said = (page: Page, text: string) => page.getByRole("alert").filter({ hasText: text });

  test("of one already removed is known as such, also when the board cannot be read", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    await page.request.delete(`/api/boards/${id}/members/${grace.id}`);
    await boardCannotBeRead(page, id);
    dialogs(page);

    await remove(page, "Grace").click();

    await expect(said(page, "Grace")).toContainText('The member "Grace" was already removed.');
    await grace.close();
  });

  test("answered 404 for a board that then cannot be read, says only that", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    await page.request.delete(`/api/boards/${id}`);
    await boardCannotBeRead(page, id);
    dialogs(page);

    await remove(page, "Grace").click();

    await expect(said(page, "Could not remove")).toContainText('Could not remove the member "Grace". Board not found.');
    await expect(page.getByRole("main")).not.toContainText("already removed");
    await grace.close();
  });

  test("a move answered 404, on a board that then cannot be read, claims no deletion", async ({ page, browser }) => {
    const { id, grace } = await shared(page, browser);
    await page.request.delete(`/api/cards/${(await onServer(page, "two")).id}`);
    await boardCannotBeRead(page, id);

    await drag(page, handle(page, "two"), list(page, "Doing"));

    await expect(said(page, "Could not move")).toContainText('Could not move "two". Card not found.');
    await expect(page.getByRole("main")).not.toContainText("was deleted");
    await grace.close();
  });

  for (const [how, readable, told] of [
    ["is said to be removed already", true, 'The member "Grace" was already removed.'],
    ["is only said not to be sent, when the board cannot be read", false, 'Did not send the removal of the member "Grace", because a change there was not saved.'],
  ] as const) {
    test(`of one removed elsewhere, stopped by the save that assigns them, ${how}`, async ({ page, browser }) => {
      const { id, grace, move, save, deletes } = await busy(page, browser);
      await page.request.delete(`/api/boards/${id}/members/${grace.id}`);
      // Refused by the server: they are no longer a member.
      await save.continue();
      await expect(dialog(page).getByRole("alert")).toContainText("no longer a member");
      if (!readable) await boardCannotBeRead(page, id);

      await move.continue();

      await expect(said(page, "Grace").filter({ hasText: "removal" }).or(said(page, "already removed"))).toContainText(told);
      await expect(page.getByRole("main")).not.toContainText("Did not remove");
      expect(deletes).toEqual([]);
      await grace.close();
    });
  }

  // Only a save that gives the member a card stands in the way of their removal.
  for (const [what, change] of [
    ["of a title", (page: Page) => dialog(page).getByLabel("Title", { exact: true }).fill("renamed")],
    ["that assigns another", (page: Page) => assignee(page).selectOption({ label: "Ada" })],
  ] as const) {
    for (const how of ["is under way", "fails"] as const) {
      test(`is carried out while a save ${what} ${how}`, async ({ page, browser }) => {
        const { grace } = await shared(page, browser);
        await page.clock.install();
        const moves = await hold(page, "**/move", "POST");
        const patches = await hold(page, "**/api/cards/*", "PATCH");
        const deletes = sent(page, "DELETE");
        await drag(page, handle(page, "two"), list(page, "Doing"));
        const move = await moves.next();
        await afterDrag(page);
        dialogs(page);
        await remove(page, "Grace").click();
        await open(page, "one");
        await change(page);
        await button(page, "Save").click();
        const save = await patches.next();
        if (how === "fails") {
          await save.fulfill(unavailable);
          await expect(dialog(page).getByRole("alert")).toBeVisible();
        }

        await move.continue();

        await expect(memberRows(page)).toHaveCount(1);
        expect(deletes).toHaveLength(1);
        await expect(page.getByRole("main")).not.toContainText("Did not");
        await grace.close();
      });
    }
  }

  test("that waits asks before logout, and is then not sent", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    await page.clock.install();
    const moves = await hold(page, "**/move", "POST");
    const deletes = sent(page, "DELETE");
    await drag(page, handle(page, "two"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    const asked = dialogs(page);
    await remove(page, "Grace").click();
    expect(await asksBeforeClosing(page)).toBe(true);
    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await move.continue();

    expect(asked).toHaveLength(2);
    expect(deletes).toEqual([]);
    await grace.close();
  });

  test("behind a session that ends is dropped and said after the next login", async ({ page, browser }) => {
    const { grace } = await shared(page, browser);
    const email = (await (await page.request.get("/api/me")).json()).email as string;
    await page.clock.install();
    const moves = await hold(page, "**/move", "POST");
    const deletes = sent(page, "DELETE");
    await drag(page, handle(page, "two"), list(page, "Doing"));
    const move = await moves.next();
    await afterDrag(page);
    dialogs(page);
    await remove(page, "Grace").click();
    await endSession(page);
    await move.continue();
    await logIn(page, email);
    await showMembers(page);

    await expect(page.getByRole("alert")).toContainText('removing the member "Grace"');
    await expect(memberRows(page)).toHaveCount(2);
    expect(deletes).toEqual([]);
    await grace.close();
  });
});

test.describe("a removed user's open screen", () => {
  /** Grace has the board open, and is then removed. */
  async function removed(page: Page, browser: Browser) {
    const { id, grace } = await shared(page, browser);
    await grace.page.goto(`/boards/${id}`);
    await showMembers(grace.page);
    await expect(memberRows(grace.page)).toHaveCount(2);
    const removeNow = async () =>
      expect((await page.request.delete(`/api/boards/${id}/members/${grace.id}`)).status()).toBe(204);
    return { id, grace, other: grace.page, removeNow };
  }
  const gone = async (page: Page) => {
    await expect(page.getByText("Board not found.")).toBeVisible();
    await expect(page.getByText("you are not a member of it")).toBeVisible();
  };

  test("says so on the next action, and quotes what was typed", async ({ page, browser }) => {
    const { grace, other, removeNow } = await removed(page, browser);
    await other.getByLabel("New card in Doing").fill("half a card");
    await other.getByLabel("New list name").fill("half a list");
    await removeNow();

    await list(other, "Doing").getByRole("button", { name: "Add card" }).click();

    await gone(other);
    await expect(other.getByRole("alert").filter({ hasText: "half a card" })).toContainText('"half a list"');
    await grace.close();
  });

  test("says so after a move", async ({ page, browser }) => {
    const { grace, other, removeNow } = await removed(page, browser);
    await removeNow();

    await drag(other, handle(other, "one"), list(other, "Doing"));

    await gone(other);
    await expect(other.getByRole("alert").filter({ hasText: "Could not move" })).toContainText(
      'Could not move "one", because you can no longer see its board.',
    );
    await grace.close();
  });

  test("says so after a deletion", async ({ page, browser }) => {
    const { grace, other, removeNow } = await removed(page, browser);
    await removeNow();
    dialogs(other);

    await list(other, "Doing").getByRole("button", { name: "Delete list" }).click();

    await gone(other);
    await expect(other.getByRole("alert").filter({ hasText: "Could not delete" })).toContainText(
      'Could not delete the list "Doing", because you can no longer see its board.',
    );
    await grace.close();
  });

  for (const action of ["Save", "Delete card", "return to the tab"] as const) {
    test(`with a card open, keeps what was typed after ${action}`, async ({ page, browser }) => {
      const { grace, other, removeNow } = await removed(page, browser);
      await open(other, "one");
      await description(other).fill("long thought");
      await assignee(other).selectOption({ label: "Grace" });
      await removeNow();
      dialogs(other);

      if (action === "return to the tab") await returnToTab(other);
      else await button(other, action).click();

      await gone(other);
      await expect(dialog(other)).toContainText("This card can no longer be found, so your changes are not saved.");
      await expect(description(other)).toHaveValue("long thought");
      await grace.close();
    });
  }

  test("on my boards, says what was typed for the card", async ({ page, browser }) => {
    const { grace, other, removeNow } = await removed(page, browser);
    await open(other, "one");
    await description(other).fill("long thought");
    await assignee(other).selectOption({ label: "Ada" });
    await toMyBoards(other);
    await removeNow();
    await returnToTab(other);

    await expect(other.getByRole("alert")).toContainText('"long thought", "assigned to Ada"');
    await grace.close();
  });
});

test("a removal of the assignee that was typed for a board now gone is quoted", async ({ page, browser }) => {
  const { id, grace } = await shared(page, browser);
  await page.request.patch(`/api/cards/${(await onServer(page, "one")).id}`, { data: { assigneeId: grace.id } });
  await page.reload();
  await open(page, "one");
  await assignee(page).selectOption({ label: "No one" });
  await toMyBoards(page);
  await page.request.delete(`/api/boards/${id}`);

  await returnToTab(page);

  await expect(page.getByRole("alert")).toContainText('"assigned to no one"');
  await grace.close();
});

test("long names and emails do not widen the board, the card or a message at 375px", async ({ page, browser }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const long = "Pneumonoultramicroscopicsilicovolcanoconiosis_without_any_place_to_break_it";
  const id = await openBoard(page, start);
  const context = await browser.newContext();
  const email = `${long}.${newEmail()}`;
  const signup = await context.request.post("/api/signup", { data: { name: long, email, password: "correct horse" } });
  const userId = (await signup.json()).id;
  await context.close();
  await showMembers(page);
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  };

  await inviteInput(page).fill(email);
  await inviteButton(page).click();
  await expect(memberRows(page)).toHaveCount(2);
  await fits();
  await inviteInput(page).fill(`${long}@example.com`);
  await inviteButton(page).click();
  await expect(members(page).getByRole("alert")).toBeVisible();
  await fits();

  await open(page, "one");
  await assignee(page).selectOption({ label: long });
  await fits();
  expect(await dialog(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await button(page, "Save").click();
  await expect(card(page, "one")).toContainText(long);
  await fits();

  await page.route("**/members/*", (route) => route.fulfill(unavailable));
  dialogs(page);
  await remove(page, long).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not remove" })).toBeVisible();
  await fits();

  await page.unroute("**/members/*");
  await open(page, "one");
  await assignee(page).selectOption({ label: "No one" });
  await button(page, "Save").click();
  await expect(dialog(page)).toHaveCount(0);
  await open(page, "one");
  await assignee(page).selectOption({ label: long });
  await page.request.delete(`/api/boards/${id}/members/${userId}`);
  await button(page, "Save").click();
  await expect(dialog(page).getByRole("alert")).toContainText("no longer a member");
  await fits();
  expect(await dialog(page).evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
});
