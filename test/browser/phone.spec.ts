import type { Locator, Page } from "@playwright/test";
import {
  card,
  cards,
  expect,
  grip,
  handle,
  invite,
  inviteInput,
  list,
  listNames,
  long,
  members,
  membersToggle,
  moveAnswered,
  newEmail,
  openBoard,
  otherUser,
  scrollSpeed,
  test,
  touchSender,
  unavailable,
} from "./support.js";

/** Another account, whose user does nothing more. */
async function otherAccount(page: Page, name?: string, email?: string) {
  const user = await otherUser(page.context().browser()!, name, email);
  await user.close();
  return user.email;
}

test.describe("the member panel on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "a wide window shows the panel");

  test("is folded behind a Members button, which opens and folds it", async ({ page }) => {
    await openBoard(page, { "To do": ["one"] });
    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(members(page).getByRole("listitem")).toHaveCount(0);
    await expect(inviteInput(page)).toBeHidden();

    await membersToggle(page).tap();
    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "true");
    await expect(members(page).getByRole("listitem")).toHaveCount(1);
    await expect(inviteInput(page)).toBeVisible();

    await membersToggle(page).tap();
    await expect(inviteInput(page)).toBeHidden();
  });

  test("leaves the lists in view, also with long names and emails", async ({ page }) => {
    const id = await openBoard(page, { "To do": ["one"] });
    for (const n of [1, 2, 3]) await invite(page, id, await otherAccount(page, long, `${n}.${long}.${newEmail()}`));
    await page.reload();
    await expect(membersToggle(page)).toBeVisible();

    const first = (await list(page, "To do").boundingBox())!;
    expect(first.y).toBeLessThan(page.viewportSize()!.height / 3);
  });

  test("shows the email typed for an invite on return to the board", async ({ page }) => {
    await openBoard(page, {});
    await membersToggle(page).tap();
    await inviteInput(page).fill("grace@example");
    await page.getByRole("link", { name: "My boards" }).tap();
    await page.getByRole("link", { name: "Project" }).tap();

    await expect(inviteInput(page)).toHaveValue("grace@example");
  });

  test("opens to say that an invite failed, when it was folded meanwhile", async ({ page }) => {
    await openBoard(page, {});
    await membersToggle(page).tap();
    await inviteInput(page).fill(newEmail());
    await page.getByRole("button", { name: "Invite", exact: true }).tap();
    await expect(members(page).getByRole("alert")).toContainText(/no account/i);
    await membersToggle(page).tap();

    // The second failure, with the panel folded while it is on its way.
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/members", async (route) => {
      await held;
      await route.continue();
    });
    await membersToggle(page).tap();
    await page.getByRole("button", { name: "Invite", exact: true }).tap();
    await membersToggle(page).tap();
    await expect(inviteInput(page)).toBeHidden();
    answer();

    await expect(members(page).getByRole("alert")).toContainText(/no account/i);
    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("stays folded on return when only spaces were typed for an invite", async ({ page }) => {
    await openBoard(page, {});
    await membersToggle(page).tap();
    await inviteInput(page).fill("   ");
    await page.getByRole("link", { name: "My boards" }).tap();
    await page.getByRole("link", { name: "Project" }).tap();

    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "false");
    await membersToggle(page).tap();
    // An email field gives the app no spaces, so none are waiting in it.
    await expect(inviteInput(page)).toHaveValue("");
  });

  test("stays folded when folded again after a failed invite", async ({ page }) => {
    const id = await openBoard(page, {});
    await membersToggle(page).tap();
    await inviteInput(page).fill(newEmail());
    await page.getByRole("button", { name: "Invite", exact: true }).tap();
    await expect(members(page).getByRole("alert")).toContainText(/no account/i);
    await membersToggle(page).tap();

    // The board is read again, and drawn with what another did.
    await page.request.patch(`/api/boards/${id}`, { data: { name: "Renamed" } });
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Renamed");

    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(inviteInput(page)).toBeHidden();
  });

  test("is open on return when an invite failed while the user was away", async ({ page }) => {
    await openBoard(page, {});
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/members", async (route) => {
      await held;
      await route.continue();
    });
    await membersToggle(page).tap();
    await inviteInput(page).fill("nobody@example.com");
    await page.getByRole("button", { name: "Invite", exact: true }).tap();
    await page.getByRole("link", { name: "My boards" }).tap();
    await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
    const answered = page.waitForResponse((r) => r.url().endsWith("/members"));
    answer();
    await answered;

    await page.getByRole("link", { name: "Project" }).tap();

    await expect(members(page).getByRole("alert")).toContainText(/no account/i);
    await expect(inviteInput(page)).toHaveValue("nobody@example.com");
    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "true");
  });

  test("is folded on a phone held sideways, and leaves the lists in view", async ({ page }) => {
    const id = await openBoard(page, { "To do": ["one"] });
    for (const n of [1, 2, 3]) await invite(page, id, await otherAccount(page, long, `${n}.${long}.${newEmail()}`));
    await page.setViewportSize({ width: 915, height: 412 });
    await page.reload();

    await expect(membersToggle(page)).toHaveAttribute("aria-expanded", "false");
    await expect(inviteInput(page)).toBeHidden();
    // The top of the list and its first card are on the screen.
    const first = (await card(page, "one").boundingBox())!;
    expect(first.y + first.height).toBeLessThan(412);
  });

  // 30rem of height, under a finger.
  for (const [height, folded] of [
    [480, true],
    [481, false],
  ] as const) {
    test(`in a wide window ${height} pixels high it is ${folded ? "folded" : "open"}`, async ({ page }) => {
      await page.setViewportSize({ width: 915, height });
      await openBoard(page, {});

      await expect(members(page)).toBeVisible();
      await expect(membersToggle(page)).toHaveCount(folded ? 1 : 0);
      await expect(inviteInput(page)).toBeVisible({ visible: !folded });
    });
  }
});

// 40rem of width, whatever the pointer.
for (const [width, folded] of [
  [640, true],
  [641, false],
] as const) {
  test(`in a window ${width} pixels wide the member panel is ${folded ? "folded" : "open"}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await openBoard(page, {});

    await expect(members(page)).toBeVisible();
    await expect(membersToggle(page)).toHaveCount(folded ? 1 : 0);
    await expect(inviteInput(page)).toBeVisible({ visible: !folded });
  });
}

test("a short window of a desktop shows the member panel", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a mouse");
  await page.setViewportSize({ width: 915, height: 412 });
  await openBoard(page, {});

  await expect(inviteInput(page)).toBeVisible();
  await expect(membersToggle(page)).toHaveCount(0);
});

test("controls are taller under a finger, but for the one that opens a card", async ({ page, hasTouch }) => {
  await openBoard(page, { "To do": ["one"] });
  const height = async (target: Locator) => (await target.boundingBox())!.height;
  const [control, small] = hasTouch ? [44, 36] : [40, 32];
  const section = list(page, "To do");

  expect(await height(section.getByRole("button", { name: "Add card" }))).toBe(control);
  expect(await height(section.getByLabel("New card in To do"))).toBe(control);
  expect(await height(section.getByRole("button", { name: "Rename list" }))).toBe(small);
  expect(await height(page.getByRole("button", { name: "Move list To do" }))).toBe(small);
  const opener = page.getByRole("button", { name: "Open card one" });
  expect(await height(opener)).toBe(32);
  await opener.click();
  const dialog = page.getByRole("dialog");
  expect(await height(dialog.getByLabel("Assignee", { exact: true }))).toBe(control);
  expect(await height(dialog.getByRole("button", { name: "Save" }))).toBe(control);
});

// Two of these do not fit on one line of a card, so each takes a line of its own.
const word = "M".repeat(11);
for (const [what, name, lines, cut] of [
  ["a name of two lines stays whole", word, 2, false],
  ["a name's third line is cut", `${word} ${word}`, 2, true],
] as const) {
  test(`on a card, ${what}, and the email stops at one line`, async ({ page }) => {
    const id = await openBoard(page, { "To do": ["one"] });
    // Two of one name, so that the card shows the email too.
    const email = `${long}.${newEmail()}`;
    await invite(page, id, await otherAccount(page, name, email));
    await invite(page, id, await otherAccount(page, name));
    const board = await (await page.request.get(`/api/boards/${id}`)).json();
    const member = board.members.find((m: { email: string }) => m.email === email);
    await page.request.patch(`/api/cards/${board.lists[0].cards[0].id}`, { data: { assigneeId: member.id } });
    await page.reload();

    const measure = (target: Locator) =>
      target.evaluate((element) => ({
        lines: Math.round(element.clientHeight / parseFloat(getComputedStyle(element).lineHeight)),
        cut: element.scrollHeight > element.clientHeight,
      }));
    const item = list(page, "To do").getByRole("listitem");
    expect(await measure(item.getByText(`Assigned to ${name}`))).toEqual({ lines, cut });
    expect(await measure(item.getByText(`(${email})`))).toEqual({ lines: 1, cut: true });
  });
}

test("a wide window shows the member panel without a button", async ({ page, isMobile }) => {
  test.skip(isMobile, "needs a wide window");
  await openBoard(page, {});
  await expect(members(page).getByRole("listitem")).toHaveCount(1);
  await expect(membersToggle(page)).toHaveCount(0);
});

test("a long assignee does not make a card tall", async ({ page }) => {
  const id = await openBoard(page, { "To do": ["one"] });
  // Two of one name, so that the card shows the email too.
  const email = `${long}.${newEmail()}`;
  await invite(page, id, await otherAccount(page, long, email));
  await invite(page, id, await otherAccount(page, long));
  const board = await (await page.request.get(`/api/boards/${id}`)).json();
  const member = board.members.find((m: { email: string }) => m.email === email);
  await page.request.patch(`/api/cards/${board.lists[0].cards[0].id}`, { data: { assigneeId: member.id } });
  await page.reload();

  const item = list(page, "To do").getByRole("listitem");
  await expect(item).toContainText(email);
  expect((await item.boundingBox())!.height).toBeLessThan(120);
});

test.describe("touch on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "needs a touch screen");

  const many = Array.from({ length: 20 }, (_, n) => `card ${String(n + 1).padStart(2, "0")}`);
  const board = { "To do": many, Doing: ["busy"], Done: [] };

  async function centre(target: Locator) {
    const box = (await target.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
  const scrolled = (page: Page) =>
    page.evaluate(() => ({ lists: document.querySelector(".lists")!.scrollLeft, page: window.scrollY }));

  /** A finger that stays down, to be moved step by step. */
  async function finger(page: Page) {
    const send = await touchSender(page);
    let at = { x: 0, y: 0 };
    return {
      async down(point: typeof at) {
        at = point;
        await send("touchStart", [at]);
      },
      async move(to: typeof at) {
        const from = at;
        for (let step = 1; step <= 10; step++) {
          at = { x: from.x + ((to.x - from.x) * step) / 10, y: from.y + ((to.y - from.y) * step) / 10 };
          await send("touchMove", [at]);
        }
      },
      up: () => send("touchEnd", []),
    };
  }

  /**
   * A finger that moves over the screen at once, as when scrolling, and then
   * rests there for longer than the press that drags.
   */
  async function swipe(page: Page, from: Locator, dx: number, dy: number) {
    const start = await centre(from);
    await page.clock.pauseAt(Date.now() + 60_000);
    const touch = await finger(page);
    await touch.down(start);
    await touch.move({ x: start.x + dx, y: start.y + dy });
    await page.clock.runFor(500);
    await expect(page.locator(".dragging, .dragging-list")).toHaveCount(0);
    await touch.up();
  }

  function changes(page: Page) {
    const sent: string[] = [];
    page.on("request", (request) => void (request.method() !== "GET" && sent.push(request.url())));
    return sent;
  }

  for (const [where, target] of [
    ["a card", (page: Page) => card(page, "card 03")],
    ["the bar that drags a list", (page: Page) => grip(page, "To do")],
    ["a list, beside its cards", (page: Page) => list(page, "To do").getByRole("heading", { level: 2 })],
  ] as const) {
    test(`a sideways swipe that starts on ${where} scrolls the lists, and drags nothing`, async ({ page }) => {
      await page.clock.install();
      await openBoard(page, board);
      const sent = changes(page);

      await swipe(page, target(page), -150, 0);

      await expect.poll(async () => (await scrolled(page)).lists).toBeGreaterThan(100);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(sent).toEqual([]);
    });
  }

  test("a swipe up that starts on a card scrolls the page, and drags nothing", async ({ page }) => {
    await page.clock.install();
    await openBoard(page, board);
    const sent = changes(page);

    await swipe(page, card(page, "card 06"), 0, -250);

    await expect.poll(async () => (await scrolled(page)).page).toBeGreaterThan(200);
    expect(sent).toEqual([]);
  });

  test("after a press and hold, the finger moves the card and not the screen", async ({ page }) => {
    await openBoard(page, board);
    const from = await centre(card(page, "card 06"));
    const to = await centre(card(page, "card 02"));
    const touch = await finger(page);

    await touch.down(from);
    await expect(handle(page, "card 06")).toHaveClass(/dragging/);
    // Up and to the side, both of which would scroll after a swipe.
    await touch.move({ x: to.x - 40, y: to.y });
    await expect(page.getByRole("status")).toContainText("card 06 is at place 2 of 20");
    expect(await scrolled(page)).toEqual({ lists: 0, page: 0 });
    const saved = moveAnswered(page);
    await touch.up();
    expect((await saved).status()).toBe(200);
  });

  test("a card held at the bottom edge scrolls down a long list, to be dropped at its end", async ({ page }) => {
    await openBoard(page, board);
    const from = await centre(card(page, "card 02"));
    const furthest = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    // The last place, measured while nothing is shifted to make room.
    const last = await centre(card(page, "card 20"));
    const touch = await finger(page);

    await touch.down(from);
    await expect(handle(page, "card 02")).toHaveClass(/dragging/);
    await touch.move({ x: from.x, y: page.viewportSize()!.height - 8 });
    await expect.poll(async () => (await scrolled(page)).page).toBeGreaterThanOrEqual(furthest - 1);
    // To the last place, now that it is on the screen.
    await touch.move({ x: last.x, y: last.y - (await scrolled(page)).page });
    await expect(page.getByRole("status")).toContainText("card 02 is at place 20 of 20 in To do");
    const saved = moveAnswered(page);
    await touch.up();
    expect((await saved).status()).toBe(200);

    await page.reload();
    await expect(cards(page, "To do").last()).toContainText("card 02");
  });

  /** How far the lists are scrolled, and how far they can be. */
  const extent = (page: Page) =>
    page.locator(".lists").evaluate((lists) => ({
      left: lists.scrollLeft,
      top: lists.scrollTop,
      width: lists.scrollWidth,
      height: lists.scrollHeight,
      furthest: lists.scrollWidth - lists.clientWidth,
      page: document.documentElement.scrollHeight,
    }));

  /** Holds the finger at the right edge until the lists have scrolled to their end, and stopped. */
  async function scrollToEnd(page: Page, touch: Awaited<ReturnType<typeof finger>>, y: number) {
    const before = await extent(page);
    await touch.move({ x: page.viewportSize()!.width - 8, y });
    await expect.poll(async () => (await extent(page)).left).toBe(before.furthest);
  }

  /** Near the right side of a list, where the finger does not scroll the lists back. */
  async function rightPart(target: Locator) {
    const box = (await target.boundingBox())!;
    return box.x + box.width - 16;
  }

  for (const [what, from, held] of [
    ["card", (page: Page) => card(page, "card 02"), ".dragging"],
    ["list", (page: Page) => grip(page, "To do"), ".dragging-list"],
  ] as const) {
    for (const edge of ["right", "bottom"] as const) {
      test(`a ${what} held at the ${edge} edge does not scroll past the end of the board`, async ({ page }) => {
        await openBoard(page, { "To do": ["card 01", "card 02"], Doing: [], Done: [] });
        const before = await extent(page);
        const start = await centre(from(page));
        const touch = await finger(page);

        await touch.down(start);
        await expect(page.locator(held)).toHaveCount(1);
        const { width, height } = page.viewportSize()!;
        await touch.move(edge === "right" ? { x: width - 8, y: start.y } : { x: start.x, y: height - 8 });
        if (edge === "right") await expect.poll(async () => (await extent(page)).left).toBeGreaterThanOrEqual(before.furthest);
        // Time for the board to run away, if it is going to.
        await page.waitForTimeout(1000);

        const after = await extent(page);
        expect(after.width).toBe(before.width);
        expect(after.height).toBe(before.height);
        expect(after.page).toBe(before.page);
        expect(after.top).toBe(0);
        expect(after.left).toBe(edge === "right" ? before.furthest : 0);
        await touch.up();
      });
    }
  }

  test("a card can be dragged to a list beside the screen", async ({ page }) => {
    await openBoard(page, board);
    const from = await centre(card(page, "card 02"));
    const touch = await finger(page);

    await touch.down(from);
    await expect(handle(page, "card 02")).toHaveClass(/dragging/);
    await scrollToEnd(page, touch, from.y);
    await touch.move({ x: await rightPart(list(page, "Done")), y: from.y });
    await expect(page.getByRole("status")).toContainText("card 02 is at place 1 of 1 in Done");
    const saved = moveAnswered(page);
    await touch.up();
    expect((await saved).status()).toBe(200);

    await page.reload();
    await expect(cards(page, "Done")).toHaveText(["card 02"]);
  });

  test("a finger held at the edge scrolls slowly enough to stop at the next list", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openBoard(page, { "To do": ["card 01"], Two: [], Three: [], Four: [], Five: [], Six: [], Seven: [], Eight: [] });
    const from = await centre(card(page, "card 01"));
    const touch = await finger(page);

    await touch.down(from);
    await expect(handle(page, "card 01")).toHaveClass(/dragging/);
    await touch.move({ x: page.viewportSize()!.width - 8, y: from.y });
    const speed = await scrollSpeed(page.locator(".lists"));
    await touch.up();

    // A list and its gap are 250px here: at most two go by in a second.
    expect(speed).toBeLessThan(500);
    expect(speed).toBeGreaterThan(150);
  });

  test("a finger held at the bottom edge scrolls down no faster", async ({ page }) => {
    await openBoard(page, { "To do": Array.from({ length: 40 }, (_, i) => `card ${String(i + 1).padStart(2, "0")}`) });
    const from = await centre(card(page, "card 02"));
    const touch = await finger(page);

    await touch.down(from);
    await expect(handle(page, "card 02")).toHaveClass(/dragging/);
    await touch.move({ x: from.x, y: page.viewportSize()!.height - 8 });
    const speed = await scrollSpeed(page.locator("html"), "scrollTop");
    await touch.up();

    expect(speed).toBeLessThan(500);
    expect(speed).toBeGreaterThan(150);
  });

  test("a list can be dragged to a place beside the screen", async ({ page }) => {
    await openBoard(page, board);
    const from = await centre(grip(page, "To do"));
    const touch = await finger(page);

    await touch.down(from);
    await expect(list(page, "To do")).toHaveClass(/dragging-list/);
    await scrollToEnd(page, touch, from.y);
    // Back from the edge. The other lists have stepped aside, so the screen's middle will do.
    await touch.move({ x: page.viewportSize()!.width / 2, y: from.y });
    await expect(page.getByRole("status")).toContainText("To do is at place 3 of 3");
    const saved = page.waitForResponse((r) => r.request().method() === "PATCH");
    await touch.up();
    expect((await saved).status()).toBe(200);

    await page.reload();
    await expect(listNames(page)).toHaveText(["Doing", "Done", "To do"]);
  });
});

// The other browser tests run on the phone too, but click. This one uses the
// app as a finger does, and checks the width at each screen on the way.
test("every action can be tapped on a phone, and no screen is wider than it", async ({ page, isMobile }) => {
  test.skip(!isMobile, "needs a touch screen");
  const width = page.viewportSize()!.width;
  // A page that is too wide makes a phone zoom out, so the window is no measure.
  const fits = async () => {
    const widths = await page.evaluate(() => {
      const window_ = document.querySelector(".card-window");
      return [document.documentElement.scrollWidth, window_ ? window_.scrollWidth - window_.clientWidth : 0];
    });
    expect(widths[0]).toBeLessThanOrEqual(width);
    expect(widths[1]).toBe(0);
  };
  const tap = async (name: string, within: Page | Locator = page) => {
    await within.getByRole("button", { name, exact: true }).tap();
  };
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void dialog.accept();
  });

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await fits();
  await page.getByRole("link", { name: "Sign up" }).tap();
  const email = newEmail();
  await page.getByLabel("Name").fill(long);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill("correct horse");
  await fits();
  await tap("Sign up");
  await expect(page.getByText("No boards yet")).toBeVisible();
  await fits();

  await tap("Log out");
  await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill("wrong password");
  await tap("Log in");
  await expect(page.getByRole("alert")).toBeVisible();
  await fits();
  await page.getByLabel("Password").fill("correct horse");
  await tap("Log in");

  await page.getByLabel("New board name").fill(long);
  await tap("Create board");
  await expect(page.getByText("No lists yet")).toBeVisible();
  await fits();
  await tap("Rename board");
  await fits();
  await page.getByLabel("Board name").fill(`${long}_renamed`);
  await tap("Save");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(`${long}_renamed`);

  const grace = await otherAccount(page, long, `${long}.${newEmail()}`);
  await tap("Members");
  await inviteInput(page).fill(grace);
  await tap("Invite");
  await expect(members(page).getByRole("listitem")).toHaveCount(2);
  await fits();

  for (const name of [long, "Other"]) {
    // The place for a new list is beside the screen: a tap scrolls to it.
    await page.getByLabel("New list name").fill(name);
    await tap("Add list");
    await expect(list(page, name)).toBeVisible();
  }
  await fits();
  await list(page, "Other").getByRole("button", { name: "Rename list" }).tap();
  await fits();
  await tap("Cancel");
  await list(page, "Other").getByRole("button", { name: "Rename list" }).tap();
  await page.getByLabel("List name", { exact: true }).fill("Done");
  await tap("Save");
  await expect(listNames(page)).toHaveText([long, "Done"]);

  await page.getByLabel(`New card in ${long}`).fill(long);
  await tap("Add card", list(page, long));
  await expect(cards(page, long)).toHaveCount(1);
  await fits();

  // The card opens by its own control, and by a tap on the card.
  const dialog = page.getByRole("dialog");
  await tap(`Open card ${long}`);
  await tap("Close", dialog);
  await expect(dialog).toHaveCount(0);
  await handle(page, long).tap();
  await dialog.getByLabel("Title", { exact: true }).fill(`${long}_title`);
  await dialog.getByLabel("Description", { exact: true }).fill(`${long} ${long}`);
  await dialog.getByLabel("Due date", { exact: true }).fill("2000-01-01");
  await dialog.getByLabel("Assignee", { exact: true }).selectOption({ label: `${long} (${grace})` });
  await fits();
  await tap("Save", dialog);
  await expect(dialog).toHaveCount(0);
  await expect(card(page, long)).toContainText("Overdue");
  await fits();

  // A failure, its message, and reading it away.
  await page.route("**/api/cards/*", (route) => route.fulfill(unavailable));
  await handle(page, long).tap();
  await tap("Delete card", dialog);
  await expect(page.getByRole("alert")).toContainText("Could not delete");
  await fits();
  await tap("Close", dialog);
  await tap("Dismiss");
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.unroute("**/api/cards/*");
  await handle(page, long).tap();
  await tap("Delete card", dialog);
  await expect(cards(page, long)).toHaveCount(0);

  await page.getByRole("button", { name: `Remove ${long} (${grace})` }).tap();
  await expect(members(page).getByRole("listitem")).toHaveCount(1);
  await list(page, "Done").getByRole("button", { name: "Delete list" }).tap();
  await expect(listNames(page)).toHaveText([long]);

  await page.route("**/api/boards/*", (route) => route.fulfill(unavailable));
  await page.reload();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await fits();
  await page.unroute("**/api/boards/*");
  await tap("Try again");
  await expect(listNames(page)).toHaveText([long]);

  await page.getByRole("link", { name: "My boards" }).tap();
  await expect(page.getByRole("link", { name: `${long}_renamed` })).toBeVisible();
  await fits();
  await page.getByRole("link", { name: `${long}_renamed` }).tap();
  await tap("Delete board");
  await expect(page.getByText("No boards yet")).toBeVisible();
  await fits();
  expect(asked).toHaveLength(5);

  await page.goto("/boards/999999");
  await expect(page.getByText("Board not found.")).toBeVisible();
  await fits();
  await page.getByRole("link", { name: "Back to my boards" }).tap();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
});
