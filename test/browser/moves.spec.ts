import { expect, test, type Locator, type Page } from "@playwright/test";
import { createBoard, overflow, signUp } from "../support/browser.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());

const cards = (page: Page, list: string) => page.getByRole("list", { name: `Cards in ${list}` }).getByRole("button");
const card = (page: Page, title: string) =>
  page.getByRole("list", { name: /^Cards in / }).getByRole("button", { name: title, exact: true });
/** A List as a whole, by its name. */
const wholeList = (page: Page, name: string) =>
  page
    .getByRole("list", { name: "Lists" })
    .locator(":scope > li")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
const dialog = (page: Page) => page.getByRole("dialog");
const toList = (page: Page) => dialog(page).getByRole("combobox", { name: "List", exact: true });
const toPosition = (page: Page) => dialog(page).getByRole("combobox", { name: "Position" });
const move = (page: Page) => dialog(page).getByRole("button", { name: "Move" });

/** A new Board on screen, with these Lists and Cards. Answers the Lists' ids. */
async function boardWith(page: Page, email: string, lists: Record<string, string[]>) {
  await signUp(page, server.url, email);
  await createBoard(page, "Engine");
  const board = /\d+$/.exec(page.url())![0];
  const ids: number[] = [];
  for (const [name, titles] of Object.entries(lists)) {
    const list = await (await page.request.post(`${server.url}/api/boards/${board}/lists`, { data: { name } })).json();
    for (const title of titles) await page.request.post(`${server.url}/api/lists/${list.id}/cards`, { data: { title } });
    ids.push(list.id);
  }
  await page.reload();
  await expect(page.getByRole("heading", { name: Object.keys(lists).at(-1), exact: true })).toBeVisible();
  return ids;
}

async function expectOrder(page: Page, lists: Record<string, string[]>) {
  for (const [name, titles] of Object.entries(lists)) await expect(cards(page, name)).toHaveText(titles);
}

/** The names of the Lists on screen, from left to right. */
const listNames = (page: Page) => page.getByRole("list", { name: "Lists" }).getByRole("heading");
const title = (page: Page, list: string) => page.getByRole("heading", { name: list, exact: true });
const listMoved = (page: Page) => page.waitForResponse((response) => response.request().method() === "PATCH");

const moved = (page: Page) => page.waitForResponse((response) => response.url().endsWith("/move"));

async function middle(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Waits for the Card to finish settling, until when it is still in the way of the next press. */
const dropped = (page: Page) => expect(page.locator(".overlay")).toHaveCount(0);

/** Cards slide into place after a move. Waits until this one has stayed put for longer than that takes. */
async function still(target: Locator) {
  let before = "";
  await expect
    .poll(
      async () => {
        const last = before;
        before = JSON.stringify(await target.boundingBox());
        return before === last;
      },
      { intervals: [300] },
    )
    .toBe(true);
}

async function dragWithMouse(page: Page, from: Locator, to: Locator) {
  await still(from);
  await still(to);
  const start = await middle(from);
  const end = await middle(to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 15 });
  await page.mouse.up();
}

test("a Member drags Cards within and between Lists, including an empty one", async ({ page }) => {
  await boardWith(page, "ada@example.com", { "To do": ["A", "B", "C"], Doing: ["D"], Done: [] });

  let done = moved(page);
  await dragWithMouse(page, card(page, "A"), card(page, "C"));
  await done;
  await expectOrder(page, { "To do": ["B", "C", "A"] });
  // Letting go of a dragged Card does not open it.
  await expect(dialog(page)).toBeHidden();

  done = moved(page);
  await dragWithMouse(page, card(page, "C"), card(page, "D"));
  await done;
  await expect(cards(page, "Doing")).toHaveCount(2);

  done = moved(page);
  await dragWithMouse(page, card(page, "B"), wholeList(page, "Done"));
  await done;
  await expectOrder(page, { "To do": ["A"], Done: ["B"] });

  const order = await cards(page, "Doing").allTextContents();
  await page.reload();
  await expectOrder(page, { "To do": ["A"], Doing: order, Done: ["B"] });

  await card(page, "A").click();
  await expect(dialog(page)).toBeVisible();
});

test("an open Card is moved to a chosen List and position without dragging", async ({ page }) => {
  await boardWith(page, "grace@example.com", { "To do": ["A", "B"], Doing: ["C", "D"] });
  await card(page, "A").click();
  await expect(toList(page).locator("option:checked")).toHaveText("To do");
  await expect(toPosition(page)).toHaveValue("0");
  await expect(toPosition(page).locator("option")).toHaveText(["1", "2"]);

  await toList(page).selectOption({ label: "Doing" });
  // Last, unless another place is picked.
  await expect(toPosition(page)).toHaveValue("2");
  await toPosition(page).selectOption({ label: "2" });
  let done = moved(page);
  await move(page).click();
  await done;

  await expect(dialog(page)).toBeVisible();
  await expect(toList(page).locator("option:checked")).toHaveText("Doing");
  await expect(toPosition(page)).toHaveValue("1");
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expectOrder(page, { "To do": ["B"], Doing: ["C", "A", "D"] });
  await expect(card(page, "A")).toBeFocused();

  await card(page, "A").click();
  await toPosition(page).selectOption({ label: "1" });
  done = moved(page);
  await move(page).click();
  await done;
  await page.reload();
  await expectOrder(page, { "To do": ["B"], Doing: ["A", "C", "D"] });
});

test("a failed move is reported and the true order shown", async ({ page }) => {
  const [, doing] = await boardWith(page, "alan@example.com", { "To do": ["A", "B"], Doing: ["C"] });
  // Someone else deletes a List that is still on screen.
  await page.request.delete(`${server.url}/api/lists/${doing}`);

  await dragWithMouse(page, card(page, "A"), card(page, "C"));

  await expect(page.getByRole("alert")).toHaveText("Card not moved: List not found");
  await expect(wholeList(page, "Doing")).toBeHidden();
  await expectOrder(page, { "To do": ["A", "B"] });

  await page.route(/\/move$/, (route) => route.abort());
  await dragWithMouse(page, card(page, "A"), card(page, "B"));
  await expect(page.getByRole("alert")).toContainText("Card not moved: Could not reach the server");
  await expectOrder(page, { "To do": ["A", "B"] });

  // From the open Card too.
  await card(page, "A").click();
  await toPosition(page).selectOption({ label: "2" });
  await move(page).click();
  await expect(dialog(page).getByRole("alert")).toContainText("Card not moved: Could not reach the server");
  await expect(toPosition(page)).toHaveValue("0");
});

/** Picks a Card up with the mouse and takes it through these points, without letting go. */
async function carry(page: Page, from: Locator, ...through: { x: number; y: number }[]) {
  await still(from);
  const start = await middle(from);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const point of through) await page.mouse.move(point.x, point.y, { steps: 15 });
}

test("releasing away from the Lists moves nothing, and between two it lands where it is shown", async ({ page }) => {
  await boardWith(page, "edsger@example.com", { "To do": ["A", "B"], Doing: ["C"], Done: [] });
  let moves = 0;
  page.on("request", (request) => request.url().endsWith("/move") && moves++);
  const doing = (await wholeList(page, "Doing").boundingBox())!;
  const done = (await wholeList(page, "Done").boundingBox())!;
  const x = doing.x + doing.width / 2;

  // Far below, and above, having passed over a List on the way.
  for (const y of [doing.y + 450, doing.y - 60]) {
    await carry(page, card(page, "A"), await middle(card(page, "C")), { x, y });
    await expect(cards(page, "Doing")).toHaveText(["C"]);
    await page.mouse.up();
    await expectOrder(page, { "To do": ["A", "B"], Doing: ["C"] });
  }
  expect(moves).toBe(0);

  // In the space between two Lists.
  const between = { x: (doing.x + doing.width + done.x) / 2, y: doing.y + 70 };
  await carry(page, card(page, "A"), await middle(card(page, "C")), between);
  const request = moved(page);
  await page.mouse.up();
  await request;
  await page.reload();
  await expect(cards(page, "To do")).toHaveText(["B"]);
  await expect(cards(page, "Doing")).toHaveCount(2);
});

test("a failed move is told even while an earlier complaint is showing", async ({ page }) => {
  await boardWith(page, "barbara@example.com", { "To do": ["A", "B"] });
  await page.getByRole("button", { name: "Add list" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a name for the list");
  await page.route(/\/move$/, (route) => route.abort());

  await dragWithMouse(page, card(page, "A"), card(page, "B"));

  await expect(page.getByRole("alert")).toContainText("Card not moved");
});

test("an open Card cannot be moved again while the first move waits for an edit to save", async ({ page }) => {
  await boardWith(page, "donald@example.com", { "To do": ["A", "B"] });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/cards\/\d+$/, async (route) => {
    await held;
    await route.continue();
  });
  await card(page, "A").click();
  await dialog(page).getByLabel("Title").fill("Renamed");
  await toPosition(page).selectOption({ label: "2" });

  await move(page).click();

  await expect(move(page)).toBeDisabled();
  const done = moved(page);
  release();
  await done;
  await expect(move(page)).toBeEnabled();
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expectOrder(page, { "To do": ["B", "Renamed"] });
});

test("a Member drags a List to another place, and finds it there after a reload", async ({ page }) => {
  await boardWith(page, "tony@example.com", { "To do": ["A", "B"], Doing: ["C"], Done: [] });

  let done = listMoved(page);
  await dragWithMouse(page, title(page, "To do"), title(page, "Done"));
  await done;
  await expect(listNames(page)).toHaveText(["Doing", "Done", "To do"]);
  // Its Cards go with it.
  await expectOrder(page, { "To do": ["A", "B"], Doing: ["C"] });

  done = listMoved(page);
  await dragWithMouse(page, title(page, "Done"), title(page, "Doing"));
  await done;
  await expect(listNames(page)).toHaveText(["Done", "Doing", "To do"]);

  await dropped(page);
  await page.reload();
  await expect(listNames(page)).toHaveText(["Done", "Doing", "To do"]);
});

test("a failed List move is reported and the true order shown", async ({ page }) => {
  const [, doing] = await boardWith(page, "radia@example.com", { "To do": [], Doing: [], Done: [] });
  // Someone else deletes a List that is still on screen.
  await page.request.delete(`${server.url}/api/lists/${doing}`);

  await dragWithMouse(page, title(page, "Doing"), title(page, "Done"));

  await expect(page.getByRole("alert")).toHaveText("List not moved: List not found");
  await expect(listNames(page)).toHaveText(["To do", "Done"]);

  await page.route(/\/lists\/\d+$/, (route) => route.abort());
  await dropped(page);
  await dragWithMouse(page, title(page, "To do"), title(page, "Done"));
  await expect(page.getByRole("alert")).toContainText("List not moved: Could not reach the server");
  await expect(listNames(page)).toHaveText(["To do", "Done"]);

  // From the menu too.
  await page.getByRole("button", { name: "Menu for To do" }).click();
  await page.getByRole("button", { name: "Move right" }).click();
  await expect(page.getByRole("alert")).toContainText("List not moved: Could not reach the server");
  await expect(listNames(page)).toHaveText(["To do", "Done"]);
});

test("a moved List stays where it was put while that is saved, and cannot be dragged until then", async ({ page }) => {
  await boardWith(page, "frances@example.com", { "To do": [], Doing: [], Done: [] });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let moves = 0;
  await page.route(/\/lists\/\d+$/, async (route) => {
    moves++;
    await held;
    await route.continue();
  });

  await dragWithMouse(page, title(page, "To do"), title(page, "Done"));
  await dropped(page);
  await expect(listNames(page)).toHaveText(["Doing", "Done", "To do"]);
  await dragWithMouse(page, title(page, "Doing"), title(page, "To do"));
  await expect(listNames(page)).toHaveText(["Doing", "Done", "To do"]);

  const done = listMoved(page);
  release();
  await done;
  await expect(listNames(page)).toHaveText(["Doing", "Done", "To do"]);
  expect(moves).toBe(1);
});

test("a List move that fails while a Card is being dragged still shows the true order", async ({ page }) => {
  await boardWith(page, "margaret@example.com", { "To do": ["A"], Doing: [], Done: [] });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/lists\/\d+$/, async (route) => {
    await held;
    await route.abort();
  });
  await dragWithMouse(page, title(page, "To do"), title(page, "Done"));
  await dropped(page);
  await still(card(page, "A"));
  await carry(page, card(page, "A"), { ...(await middle(card(page, "A"))), y: 600 });

  release();

  await expect(page.getByRole("alert")).toContainText("List not moved");
  await expect(listNames(page)).toHaveText(["To do", "Doing", "Done"]);
  await page.mouse.up();
});

test("a List let go a little above the Lists still moves", async ({ page }) => {
  await boardWith(page, "katherine@example.com", { "To do": [], Doing: [] });
  await still(title(page, "Doing"));
  const end = await middle(title(page, "Doing"));

  const done = listMoved(page);
  await carry(page, title(page, "To do"), { x: end.x, y: end.y - 50 });
  await page.mouse.up();
  await done;

  await expect(listNames(page)).toHaveText(["Doing", "To do"]);
});

test.describe("on a phone-sized touch screen", () => {
  test.use({ viewport: { width: 375, height: 640 }, hasTouch: true, isMobile: true });

  /** A finger, since Playwright itself can only tap. */
  async function finger(page: Page) {
    const session = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: { x: number; y: number }) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
    type Point = { x: number; y: number };
    async function slide(from: Point, to: Point) {
      for (let step = 1; step <= 10; step++) {
        const part = step / 10;
        await touch("touchMove", { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part });
        await page.waitForTimeout(16);
      }
    }
    return {
      async swipe(from: Point, to: Point) {
        await touch("touchStart", from);
        await slide(from, to);
        // Held still before lifting, so that the screen does not coast on into the next gesture.
        await page.waitForTimeout(150);
        await touch("touchEnd");
      },
      async pressAndDrag(from: Point, to: Point) {
        await touch("touchStart", from);
        await page.waitForTimeout(400);
        await slide(from, to);
        await page.waitForTimeout(100);
        await touch("touchEnd");
      },
    };
  }

  test("a swipe scrolls, and press-and-hold drags", async ({ page }) => {
    const many = Array.from({ length: 12 }, (_, n) => `Card ${n + 1}`);
    await boardWith(page, "joan@example.com", { "To do": many, Doing: [] });
    const { swipe, pressAndDrag } = await finger(page);
    let moves = 0;
    page.on("request", (request) => request.url().endsWith("/move") && moves++);

    // Upwards, starting on a Card, scrolls the page.
    const low = await middle(card(page, "Card 4"));
    await swipe(low, { x: low.x, y: low.y - 200 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(cards(page, "To do")).toHaveText(many);
    expect(moves).toBe(0);

    let done = moved(page);
    await pressAndDrag(await middle(card(page, "Card 1")), await middle(card(page, "Card 3")));
    await done;
    const reordered = ["Card 2", "Card 3", "Card 1", ...many.slice(3)];
    await expect(cards(page, "To do")).toHaveText(reordered);
    await expect(dialog(page)).toBeHidden();

    // The empty List only peeks in from the right.
    const beside = (await wholeList(page, "Doing").boundingBox())!;
    const from = await middle(card(page, "Card 2"));
    done = moved(page);
    await pressAndDrag(from, { x: beside.x + 20, y: from.y });
    await done;
    await expect(cards(page, "Doing")).toHaveText(["Card 2"]);

    await page.reload();
    await expectOrder(page, { "To do": reordered.slice(1), Doing: ["Card 2"] });

    // Sideways, starting on a Card, scrolls the Lists.
    const right = await middle(card(page, "Card 3"));
    await swipe(right, { x: right.x - 120, y: right.y });
    await expect
      .poll(() => wholeList(page, "To do").evaluate((list) => list.getBoundingClientRect().left))
      .toBeLessThan(0);
    expect(moves).toBe(2);
  });

  test("a swipe on a List's name scrolls, and press-and-hold drags the List", async ({ page }) => {
    const many = Array.from({ length: 12 }, (_, n) => `Card ${n + 1}`);
    await boardWith(page, "hedy@example.com", { "To do": many, Doing: ["D"], Done: [] });
    const { swipe, pressAndDrag } = await finger(page);
    let moves = 0;
    page.on("request", (request) => request.method() === "PATCH" && moves++);

    const name = await middle(title(page, "To do"));
    await swipe({ x: name.x, y: name.y }, { x: name.x, y: name.y - 200 });
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
    await page.evaluate(() => window.scrollTo(0, 0));

    await still(title(page, "To do"));
    const right = await middle(title(page, "To do"));
    await swipe(right, { x: right.x - 100, y: right.y });
    await expect
      .poll(() => wholeList(page, "To do").evaluate((list) => list.getBoundingClientRect().left))
      .toBeLessThan(0);
    await expect(listNames(page)).toHaveText(["To do", "Doing", "Done"]);
    expect(moves).toBe(0);

    await page.reload();
    await still(title(page, "To do"));
    // The next List only peeks in from the right.
    const beside = (await wholeList(page, "Doing").boundingBox())!;
    const from = await middle(title(page, "To do"));
    const done = listMoved(page);
    await pressAndDrag(from, { x: beside.x + 20, y: from.y });
    await done;
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
    expect(await overflow(page)).toBeLessThanOrEqual(0);

    await page.reload();
    await expect(listNames(page)).toHaveText(["Doing", "To do", "Done"]);
  });

  test("an open Card can be moved on a narrow screen", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const long = "Averyveryveryveryveryveryveryveryveryverylonglistname";
    await boardWith(page, "dorothy@example.com", { "To do": ["A"], [long]: [] });

    await card(page, "A").tap();
    await toList(page).selectOption({ label: long });
    await move(page).tap();

    await expect(toList(page).locator("option:checked")).toHaveText(long);
    await expect(move(page)).toBeInViewport();
    expect(await dialog(page).evaluate((each) => each.scrollWidth - each.clientWidth)).toBeLessThanOrEqual(0);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await dialog(page).getByRole("button", { name: "Close" }).tap();
    await expect(cards(page, long)).toHaveText(["A"]);
  });
});
