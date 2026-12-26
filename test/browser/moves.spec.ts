import type { Page } from "@playwright/test";
import { card, cards, drag, expect, handle, hold, list, openBoard, pointIn, test, unavailable } from "./support.js";

const start = { "To do": ["one", "two"], Done: [] };

/** The move requests that the page has sent. */
function sentMoves(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/move")) sent.push(request.url());
  });
  return sent;
}

/** Drags both cards to Done while the first move is still on its way. */
async function moveBoth(page: Page) {
  const save = await hold(page, "**/api/cards/*/move", "POST");
  await drag(page, card(page, "one"), list(page, "Done"));
  await expect(cards(page, "Done")).toHaveText(["one"]);
  await drag(page, card(page, "two"), card(page, "one"));
  await expect(cards(page, "Done")).toHaveText(["two", "one"]);
  return save;
}

test("two moves are sent one after the other and both saved", async ({ page }) => {
  await openBoard(page, start);
  const sent = sentMoves(page);
  const save = await moveBoth(page);

  const first = await save.next();
  expect(sent).toHaveLength(1);
  await first.continue();
  const second = await save.next();
  const answered = page.waitForResponse((r) => r.url() === second.request().url());
  await second.continue();
  await answered;

  await page.reload();
  await expect(cards(page, "Done")).toHaveText(["two", "one"]);
});

test("when a move fails, the moves waiting behind it are dropped and said so", async ({ page }) => {
  await openBoard(page, start);
  const sent = sentMoves(page);
  const save = await moveBoth(page);

  await (await save.next()).fulfill(unavailable);

  const alert = page.getByRole("alert");
  await expect(alert).toContainText('Could not move "one", so it is back where it was.');
  await expect(alert).toContainText('Also not sent: "two". Those cards are back too.');
  await expect(cards(page, "To do")).toHaveText(["one", "two"]);
  await expect(cards(page, "Done")).toHaveCount(0);
  expect(sent).toHaveLength(1);

  await alert.getByRole("button", { name: "Dismiss" }).click();
  await expect(alert).toHaveCount(0);

  // And the board works on.
  await save.release();
  const answered = page.waitForResponse((r) => r.url().endsWith("/move"));
  await drag(page, card(page, "two"), list(page, "Done"));
  expect((await answered).status()).toBe(200);
});

test("a failed move on one board does not hide that of another", async ({ page }) => {
  await openBoard(page, start);
  await page.route("**/api/cards/*/move", (route) => route.fulfill(unavailable));
  await drag(page, card(page, "one"), list(page, "Done"));
  await expect(page.getByRole("alert")).toContainText('"one"');

  await page.getByRole("link", { name: "My boards" }).click();
  await page.getByLabel("New board name").fill("Other");
  await page.getByRole("button", { name: "Create board" }).click();
  await page.getByLabel("New list name").fill("Inbox");
  await page.getByRole("button", { name: "Add list" }).click();
  await page.getByLabel("New card in Inbox").fill("first");
  await page.getByRole("button", { name: "Add card" }).click();
  await page.getByLabel("New card in Inbox").fill("second");
  await page.getByRole("button", { name: "Add card" }).click();
  await expect(cards(page, "Inbox")).toHaveText(["first", "second"]);
  await drag(page, card(page, "second"), card(page, "first"));
  await expect(page.getByRole("alert")).toContainText('"second"');

  await page.getByRole("link", { name: "My boards" }).click();
  await page.getByRole("link", { name: "Project" }).click();
  await expect(page.getByRole("alert")).toContainText('"one"');
});

test("closing the page while a move is being saved asks first, and afterwards does not", async ({ page }) => {
  await openBoard(page, start);
  const save = await hold(page, "**/api/cards/*/move", "POST");
  await drag(page, card(page, "one"), list(page, "Done"));
  const request = await save.next();

  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();

  const answered = page.waitForResponse((r) => r.url().endsWith("/move"));
  await request.continue();
  await answered;
  await expect(cards(page, "Done")).toHaveText(["one"]);
  const closed = page.waitForEvent("close");
  await page.close({ runBeforeUnload: true });
  await closed; // A prompt would keep it open.
});

test("a drag cancelled with Escape changes nothing", async ({ page }) => {
  await openBoard(page, start);
  const sent = sentMoves(page);
  const from = await pointIn(page, card(page, "one"));
  const to = await pointIn(page, list(page, "Done"));

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 15 });
  await expect(cards(page, "Done")).toHaveText(["one"]);
  await page.keyboard.press("Escape");
  await page.mouse.up();

  await expect(cards(page, "To do")).toHaveText(["one", "two"]);
  await expect(cards(page, "Done")).toHaveCount(0);
  expect(sent).toEqual([]);
});

for (const [where, from] of [
  ["another list", "To do"],
  ["its own list", "Done"],
] as const) {
  test(`a card from ${where} dropped below the last card goes last`, async ({ page }) => {
    await openBoard(page, from === "To do" ? { "To do": ["one"], Done: ["x", "y"] } : { Done: ["one", "x", "y"] });
    const start = await pointIn(page, card(page, "one"));
    const over = await pointIn(page, card(page, "x"));

    // Into the list first, between its cards, and from there to below them.
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(over.x, over.y, { steps: 15 });
    await expect(cards(page, "Done")).toHaveCount(3);
    const last = (await card(page, "y").boundingBox())!;
    await page.mouse.move(over.x, last.y + last.height + 4, { steps: 5 });
    // The screen shows where it will land before it is released.
    await expect(cards(page, "Done")).toHaveText(["x", "y", "one"]);
    const saved = page.waitForResponse((r) => r.url().endsWith("/move"));
    await page.mouse.up();
    await saved;

    await page.reload();
    await expect(cards(page, "Done")).toHaveText(["x", "y", "one"]);
  });
}

test("the mouse drags only after moving more than 4 pixels", async ({ page }) => {
  await openBoard(page, start);
  const sent = sentMoves(page);
  const from = await pointIn(page, card(page, "one"));
  const frame = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r))));

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, from.y);
  await frame();
  await expect(handle(page, "one")).not.toHaveClass(/dragging/);
  await page.mouse.move(from.x + 5, from.y);
  await expect(handle(page, "one")).toHaveClass(/dragging/);
  await page.mouse.up();
  expect(sent).toEqual([]);
});

test.describe("touch", () => {
  test.skip(({ isMobile }) => !isMobile, "needs a touch screen");

  async function touchCard(page: Page) {
    await page.clock.install();
    await openBoard(page, start);
    const box = (await card(page, "one").boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    const session = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) =>
      session.send("Input.dispatchTouchEvent", { type, touchPoints: points });
    // From here on, time passes only when the test says so.
    await page.clock.pauseAt(Date.now() + 60_000);
    return { at, send };
  }

  test("a press of 249 ms does not drag, one of 250 ms does", async ({ page }) => {
    const { at, send } = await touchCard(page);

    await send("touchStart", [at]);
    await page.clock.runFor(249);
    await expect(handle(page, "one")).not.toHaveClass(/dragging/);
    await page.clock.runFor(1);
    await expect(handle(page, "one")).toHaveClass(/dragging/);
    await send("touchEnd", []);
  });

  test("a short press and release does not drag", async ({ page }) => {
    const sent = sentMoves(page);
    const { at, send } = await touchCard(page);

    await send("touchStart", [at]);
    await page.clock.runFor(100);
    await send("touchEnd", []);
    await page.clock.runFor(500);

    await expect(handle(page, "one")).not.toHaveClass(/dragging/);
    expect(sent).toEqual([]);
  });

  test("a swipe does not drag", async ({ page }) => {
    const sent = sentMoves(page);
    const { at, send } = await touchCard(page);

    await send("touchStart", [at]);
    for (const dx of [20, 40, 60]) await send("touchMove", [{ x: at.x - dx, y: at.y }]);
    await page.clock.runFor(500);

    await expect(handle(page, "one")).not.toHaveClass(/dragging/);
    await send("touchEnd", []);
    expect(sent).toEqual([]);
  });
});

test("a link clicked right after a drag changes the screen without loading the page anew", async ({ page }) => {
  await page.clock.install();
  await openBoard(page, start);
  const link = (await page.getByRole("link", { name: "My boards" }).boundingBox())!;
  // Gone if the page is loaded anew, as are unsaved text and error messages.
  await page.evaluate(() => Object.assign(window, { samePage: true }));
  // dnd-kit keeps the next click to itself until a timer of its own has run.
  await page.clock.pauseAt(Date.now() + 60_000);

  await drag(page, card(page, "one"), list(page, "Done"));
  await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);

  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  expect(await page.evaluate(() => "samePage" in window)).toBe(true);
});
