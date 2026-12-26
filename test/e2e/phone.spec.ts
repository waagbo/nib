import type { CDPSession, Locator, Page } from "@playwright/test";
import { addCard, addList, card, createBoard, expect, list, signUp, test } from "./app.js";

type Point = { x: number; y: number };

const centre = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** Real touch events, which the mouse of Playwright does not send. */
async function finger(page: Page) {
  const cdp: CDPSession = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: Point) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
  return {
    down: (at: Point) => send("touchStart", at),
    async slide(from: Point, to: Point, steps = 12) {
      for (let i = 1; i <= steps; i++) {
        await send("touchMove", {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
        });
        await page.waitForTimeout(16);
      }
    },
    up: () => send("touchEnd"),
  };
}

const scrolled = (page: Page) =>
  page
    .getByRole("region")
    .first()
    .evaluate((region) => region.parentElement!.scrollLeft);

async function board(page: Page, lists: string[]) {
  await signUp(page);
  await createBoard(page);
  for (const name of lists) await addList(page, name);
  await addCard(page, lists[0], "Carry me");
  await page
    .getByRole("region")
    .first()
    .evaluate((region) => (region.parentElement!.scrollLeft = 0));
}

test("a swipe over a card scrolls, and lifts nothing", async ({ page }) => {
  await board(page, ["One", "Two", "Three"]);
  const moves: string[] = [];
  page.on("request", (req) => req.url().endsWith("/move") && moves.push(req.url()));
  const touch = await finger(page);
  const start = await centre(card(page, "Carry me"));

  await touch.down(start);
  await touch.slide(start, { x: start.x - 150, y: start.y }, 6);
  await touch.up();

  await expect.poll(() => scrolled(page)).toBeGreaterThan(50);
  expect(moves).toEqual([]);
  await expect(card(list(page, "One"), "Carry me")).toBeVisible();
});

test("press and hold lifts a card, which can be put in another list", async ({ page }) => {
  await board(page, ["One", "Two"]);
  const touch = await finger(page);
  const start = await centre(card(page, "Carry me"));
  const two = (await list(page, "Two").boundingBox())!;

  await touch.down(start);
  await page.waitForTimeout(400);
  const moved = page.waitForResponse((res) => res.url().endsWith("/move"));
  await touch.slide(start, { x: two.x + 10, y: start.y });
  await touch.up();
  await moved;
  await page.reload();

  await expect(card(list(page, "Two"), "Carry me")).toBeVisible();
});

test("at the edge of the screen, the lists scroll slowly enough to stop at one", async ({ page }) => {
  await board(page, ["One", "Two", "Three", "Four", "Five", "Six"]);
  const touch = await finger(page);
  const start = await centre(card(page, "Carry me"));
  const edge = { x: page.viewportSize()!.width - 5, y: start.y + 60 };

  await touch.down(start);
  await page.waitForTimeout(400);
  await touch.slide(start, edge);
  const before = await scrolled(page);
  await page.waitForTimeout(1000);
  const speed = (await scrolled(page)) - before;
  await touch.up();

  // It moves, and a list of some 300 pixels takes more than half a second to pass.
  expect(speed).toBeGreaterThan(60);
  expect(speed).toBeLessThan(550);
});

test("Log out stays on the row of the header, also with a long name", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, "Maximiliana-Alexandrina Featherstonehaugh-Cholmondeley the Third");

  const brand = await centre(page.getByRole("link", { name: "Taskboard" }));
  const out = (await page.getByRole("button", { name: "Log out" }).boundingBox())!;

  expect(Math.abs(brand.y - (out.y + out.height / 2))).toBeLessThan(5);
  expect(out.x + out.width).toBeLessThanOrEqual(320);
});

test("nothing but the lists is wider than the screen", async ({ page }) => {
  await board(page, ["One", "Two", "Three"]);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});
