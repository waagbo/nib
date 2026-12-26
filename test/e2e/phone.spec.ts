import { devices, expect, test, type CDPSession, type Page } from "@playwright/test";
import { addCard, card, list, moved, newBoard, signUp, titles } from "./helpers.js";

const { defaultBrowserType: _, ...phone } = devices["Pixel 7"];
test.use(phone);

async function touch(session: CDPSession, type: string, x?: number, y?: number) {
  const touchPoints = x === undefined ? [] : [{ x, y: y! }];
  await session.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints });
}

const middle = async (page: Page, title: string) => {
  const box = (await card(page, title).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test("on a phone the page fits, and a long press drags a card", async ({ page }) => {
  await signUp(page, "Pia");
  await newBoard(page, ["To do", "Done"]);
  await page.locator(".lists").evaluate((el) => (el.scrollLeft = 0));
  for (const title of ["one", "two"]) await addCard(page, "To do", title);
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(width).toBeLessThanOrEqual(phone.viewport.width);

  await page.getByText("Members (1)").click();
  for (const part of [page.getByLabel("Email to invite"), page.getByRole("button", { name: "Invite" })]) {
    await expect(part).toBeInViewport({ ratio: 1 });
  }
  await page.getByText("Members (1)").click();

  const session = await page.context().newCDPSession(page);
  const from = await middle(page, "two");
  const to = await middle(page, "one");
  const stored = moved(page);
  await touch(session, "touchStart", from.x, from.y);
  await expect(page.locator(".card.lifted")).toBeVisible();
  for (let step = 1; step <= 10; step++) {
    await touch(session, "touchMove", from.x, from.y + ((to.y - 4 - from.y) * step) / 10);
  }
  await touch(session, "touchEnd");
  await stored;
  await expect(titles(list(page, "To do"))).toHaveText(["two", "one"]);

  await card(page, "one").tap();
  await expect(page.getByRole("dialog", { name: "Card" })).toBeVisible();
});
