import { devices, expect, test, type Locator, type Page } from "@playwright/test";
import { api, card, dialog, list, openBoard, titles } from "./helpers.js";

const lists = (page: Page) => page.locator("main h2");

async function centre(target: Locator, dy = 0) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 + dy };
}

async function drag(page: Page, from: Locator, to: Locator, dy = 0) {
  const start = await centre(from);
  const end = await centre(to, dy);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 10, start.y + 10, { steps: 3 });
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.waitForTimeout(100);
  await page.mouse.up();
}

const moved = (page: Page) => page.waitForResponse((r) => /\/move$|\/api\/lists\/\d+$/.test(r.url()));

test("drag a card within its list, to another list and to an empty list", async ({ page }) => {
  await openBoard(page, { "To do": ["a", "b", "c"], Doing: ["d"], Done: [] });
  let saved = moved(page);
  await drag(page, card(page, "c"), card(page, "a"));
  await saved;
  await expect(titles(page, "To do")).toHaveText(["c", "a", "b"]);
  saved = moved(page);
  await drag(page, card(page, "a"), card(page, "d"), -10);
  await saved;
  await expect(titles(page, "Doing")).toHaveText(["a", "d"]);
  saved = moved(page);
  await drag(page, card(page, "b"), list(page, "Done"));
  await saved;
  await page.reload();
  await expect(titles(page, "To do")).toHaveText(["c"]);
  await expect(titles(page, "Doing")).toHaveText(["a", "d"]);
  await expect(titles(page, "Done")).toHaveText(["b"]);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("drag a list to another place", async ({ page }) => {
  await openBoard(page, { A: ["x"], B: [], C: [] });
  const saved = moved(page);
  await drag(page, page.getByRole("heading", { name: "C" }), page.getByRole("heading", { name: "A" }));
  await saved;
  await expect(lists(page)).toHaveText(["C", "A", "B"]);
  await page.reload();
  await expect(lists(page)).toHaveText(["C", "A", "B"]);
});

test("a move shows at once; if it fails the card goes back and a message says why", async ({ page }) => {
  await openBoard(page, { "To do": ["a"], Done: [] });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/cards/*/move", async (route) => {
    await gate;
    await route.fulfill({ status: 503, json: { error: "The database is unavailable." } });
  });
  await drag(page, card(page, "a"), list(page, "Done"));
  await expect(titles(page, "Done")).toHaveText(["a"]);
  release();
  await expect(titles(page, "To do")).toHaveText(["a"]);
  await expect(page.getByRole("alert")).toContainText("unavailable");
});

test("move cards with the keyboard", async ({ page }) => {
  await openBoard(page, { "To do": ["a", "b"], Done: ["z"] });
  const handle = page.getByRole("button", { name: "Move card a" });
  await handle.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  await expect(titles(page, "Done")).toHaveText(["z", "a"]);
  await page.keyboard.press("ArrowUp");
  await expect(handle).toBeFocused();
  const saved = moved(page);
  await page.keyboard.press("Space");
  await saved;
  await expect(handle).toBeFocused();
  await page.reload();
  await expect(titles(page, "Done")).toHaveText(["a", "z"]);
  await expect(titles(page, "To do")).toHaveText(["b"]);
});

test("Escape puts a card picked up with the keyboard back", async ({ page }) => {
  await openBoard(page, { "To do": ["a"], Done: [] });
  let requests = 0;
  page.on("request", (r) => { if (r.url().endsWith("/move")) requests++; });
  await page.getByRole("button", { name: "Move card a" }).press("Enter");
  await page.keyboard.press("ArrowRight");
  await expect(titles(page, "Done")).toHaveText(["a"]);
  await page.keyboard.press("Escape");
  await expect(titles(page, "To do")).toHaveText(["a"]);
  expect(requests).toBe(0);
});

test("move lists with the keyboard", async ({ page }) => {
  await openBoard(page, { A: [], B: [], C: [] });
  const handle = page.getByRole("button", { name: "Move list A" });
  await handle.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(lists(page)).toHaveText(["B", "C", "A"]);
  await expect(handle).toBeFocused();
  const saved = moved(page);
  await page.keyboard.press("Enter");
  await saved;
  await page.reload();
  await expect(lists(page)).toHaveText(["B", "C", "A"]);
});

test("a whole card can be made, edited and deleted with the keyboard only", async ({ page }) => {
  await openBoard(page, { "To do": [] });
  await list(page, "To do").getByLabel("New card title").focus();
  await page.keyboard.type("keys");
  await page.keyboard.press("Enter");
  await card(page, "keys").focus();
  await page.keyboard.press("Enter");
  const box = dialog(page, "Card");
  await expect(box.getByLabel("Title")).toBeFocused();
  await page.keyboard.type("!");
  await page.keyboard.press("Enter");
  await expect(box.getByRole("status")).toHaveText("Saved");
  await box.getByRole("button", { name: "Delete card" }).press("Enter");
  await dialog(page, "Delete this card?").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(list(page, "To do").getByText("No cards yet")).toBeVisible();
});

test.describe("on a phone", () => {
  const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];
  test.use(phone);

  async function touch(page: Page) {
    const session = await page.context().newCDPSession(page);
    return (type: "touchStart" | "touchMove" | "touchEnd", point?: { x: number; y: number }) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
  }

  test("the board scrolls sideways by swiping, and nothing else does", async ({ page }) => {
    await openBoard(page, { "To do": ["a"], Doing: [], Done: [] });
    const scroller = list(page, "To do").locator("..");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    const send = await touch(page);
    const start = await centre(card(page, "a"));
    await send("touchStart", start);
    for (let i = 1; i <= 8; i++) await send("touchMove", { x: start.x - i * 20, y: start.y });
    await send("touchEnd");
    await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
    await expect(titles(page, "To do")).toHaveText(["a"]);
  });

  test("pressing and holding starts a drag", async ({ page }) => {
    await openBoard(page, { "To do": ["a", "b"] });
    const send = await touch(page);
    const start = await centre(card(page, "a"));
    const end = await centre(card(page, "b"), 10);
    const saved = moved(page);
    await send("touchStart", start);
    await page.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) {
      await send("touchMove", { x: start.x, y: start.y + ((end.y - start.y) * i) / 8 });
      await page.waitForTimeout(20);
    }
    await send("touchEnd");
    await saved;
    await expect(titles(page, "To do")).toHaveText(["b", "a"]);
  });
});

test("moving a card someone else deleted says so and reloads", async ({ page }) => {
  const { cardIds } = await openBoard(page, { "To do": ["a", "b"], Done: [] });
  await api(page, "delete", `/api/cards/${cardIds.a}`);
  await drag(page, card(page, "a"), list(page, "Done"));
  await expect(page.getByRole("alert")).toContainText("deleted");
  await expect(card(page, "a")).toHaveCount(0);
});

test("after renaming with the keyboard, the focus is back on the rename button", async ({ page }) => {
  await openBoard(page, { "To do": [] });
  for (const [button, field] of [["Rename board", "Board name"], ["Rename list To do", "List name"]]) {
    const opener = page.getByRole("button", { name: button });
    // Unchanged and cancelled.
    await opener.press("Enter");
    await page.keyboard.press("Escape");
    await expect(opener).toBeFocused();
    // Changed and discarded.
    await opener.press("Enter");
    await page.keyboard.type("no");
    await page.keyboard.press("Escape");
    await dialog(page, "Discard your changes?").getByRole("button", { name: "Discard changes" }).press("Enter");
    await expect(opener).toBeFocused();
    // Saved unchanged.
    await opener.press("Enter");
    await page.getByLabel(field, { exact: true }).press("Enter");
    await expect(opener).toBeFocused();
  }
  await page.getByRole("button", { name: "Rename board" }).press("Enter");
  await page.keyboard.type("Renamed");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Rename board" })).toBeFocused();
});

test("after deleting with the keyboard, the focus stays on the screen", async ({ page }) => {
  await openBoard(page, { "To do": ["a"] });
  const heading = page.getByRole("heading", { name: "Work" });
  await card(page, "a").press("Enter");
  await dialog(page, "Card").getByRole("button", { name: "Delete card" }).press("Enter");
  await dialog(page, "Delete this card?").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(card(page, "a")).toHaveCount(0);
  await expect(heading).toBeFocused();
  await page.getByRole("button", { name: "Delete list To do" }).press("Enter");
  await dialog(page, /Delete the list/).getByRole("button", { name: "Delete" }).press("Enter");
  await expect(list(page, "To do")).toHaveCount(0);
  await expect(heading).toBeFocused();
  await page.getByRole("button", { name: "Delete board" }).press("Enter");
  await dialog(page, /Delete the board/).getByRole("button", { name: "Delete" }).press("Enter");
  await expect(page.getByRole("heading", { name: "My boards" })).toBeFocused();
});

test("moves that both fail while the server is gone both go back", async ({ page }) => {
  await openBoard(page, { "To do": ["a", "b"], Doing: [], Done: [] });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  // Nothing gets through any more, not even a reload of the board.
  await page.route("**/api/**", async (route) => {
    await gate;
    await route.abort();
  });
  await drag(page, card(page, "a"), list(page, "Doing"));
  await drag(page, card(page, "b"), list(page, "Done"));
  await expect(titles(page, "Done")).toHaveText(["b"]);
  let reloads = 0;
  page.on("requestfailed", (r) => { if (r.method() === "GET") reloads++; });
  release();
  // Each move fails, and so does the reload after it.
  await expect.poll(() => reloads).toBe(2);
  await expect(titles(page, "To do")).toHaveText(["a", "b"]);
  await expect(titles(page, "Doing")).toHaveText([]);
  await expect(titles(page, "Done")).toHaveText([]);
});
