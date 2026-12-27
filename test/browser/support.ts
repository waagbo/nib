import { randomUUID } from "node:crypto";
import { expect, test as base, type Browser, type Locator, type Page, type Route } from "@playwright/test";

/** Every test also fails on a script error or a blocked resource. */
export const test = base.extend<{ noPageErrors: void }>({
  noPageErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        if (/content security policy|warning:/i.test(message.text())) errors.push(message.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const newEmail = () => `${randomUUID()}@example.com`;

/** A word too long for any line. */
export const long = "Pneumonoultramicroscopicsilicovolcanoconiosis_without_any_place_to_break_it";

/** Another user, logged in on a page of their own. */
export async function otherUser(browser: Browser, name = "Grace", email = newEmail()) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const response = await page.request.post("/api/signup", { data: { name, email, password: "correct horse" } });
  expect(response.status()).toBe(201);
  return { page, email, id: (await response.json()).id as number, close: () => context.close() };
}

export async function signUp(page: Page, email = newEmail()) {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Ada");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
}

/** Signs up and opens a new board that holds these lists and cards. */
export async function openBoard(page: Page, lists: Record<string, string[]>) {
  await signUp(page);
  const post = async (path: string, data: object) => (await page.request.post(path, { data })).json();
  const board = await post("/api/boards", { name: "Project" });
  for (const [name, titles] of Object.entries(lists)) {
    const list = await post(`/api/boards/${board.id}/lists`, { name });
    for (const title of titles) await post(`/api/lists/${list.id}/cards`, { title });
  }
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole("heading", { name: "Project" })).toBeVisible();
  return board.id as number;
}

export const list = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
export const cards = (page: Page, name: string) => list(page, name).getByRole("listitem");
export const grip = (page: Page, name: string) => page.getByRole("button", { name: `Move list ${name}`, exact: true });
export const members = (page: Page) => page.getByRole("region", { name: "Members" });
export const membersToggle = (page: Page) => page.getByRole("button", { name: "Members", exact: true });
export const inviteInput = (page: Page) => page.getByLabel("Invite by email");
export const card = (page: Page, title: string) => page.locator(".lists").getByRole("listitem").filter({ hasText: title });

/** The part of a card that is dragged and focused. */
export const handle = (page: Page, title: string) => card(page, title).locator("[aria-roledescription=sortable]");

export const moveAnswered = (page: Page) => page.waitForResponse((r) => r.url().endsWith("/move"));

/** A point in `target` that is well inside the screen, away from where it scrolls by itself. */
export async function pointIn(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  const x = Math.min(box.x + box.width / 2, page.viewportSize()!.width * 0.75);
  return { x, y: box.y + box.height / 2 };
}

export async function drag(page: Page, from: Locator, to: Locator) {
  // As a user would swipe first, so that both ends of the drag are on the screen.
  await from.evaluate((element) => element.closest(".lists")?.scrollTo(0, 0));
  const start = await pointIn(page, from);
  const end = await pointIn(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 15 });
  await page.mouse.up();
}

/** Sends touch events as a finger on the screen would. */
export async function touchSender(page: Page) {
  const session = await page.context().newCDPSession(page);
  return (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number }[]) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: points });
}

export const unavailable = { status: 503, json: { error: "The database is not available. Try again shortly." } };

/** Holds matching requests until the test answers them. */
export async function hold(page: Page, url: string, method: string) {
  const held: Route[] = [];
  await page.route(url, (route) => (route.request().method() === method ? void held.push(route) : route.fallback()));
  return {
    async next() {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      return held.shift()!;
    },
    /** Lets the held and all later requests through. */
    async release() {
      await page.unroute(url);
      for (const route of held.splice(0)) await route.continue();
    },
  };
}

/** Ends the page's session on the server, as 30 days without use would. */
export const endSession = (page: Page) => page.request.post("/api/logout");

export async function logIn(page: Page, email: string, password = "correct horse") {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/**
 * For 50 ms after a drag, dnd-kit swallows clicks and clears text selections,
 * which `fill` needs. No user is quick enough to meet that; a test is. Needs
 * `page.clock.install()`.
 */
export const afterDrag = (page: Page) => page.clock.runFor(50);

/** Invites as the owner, who is logged in on `page`. */
export async function invite(page: Page, boardId: number, email: string) {
  const response = await page.request.post(`/api/boards/${boardId}/members`, { data: { email } });
  expect(response.status()).toBe(201);
}

/** Opens the member panel, which a window as narrow as a phone folds away. */
export async function showMembers(page: Page) {
  await expect(members(page)).toBeVisible();
  const toggle = membersToggle(page);
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) === "false") await toggle.click();
}

export const lists = (page: Page) => page.locator(".lists section");
export const listNames = (page: Page) => lists(page).getByRole("heading", { level: 2 });

/** How many pixels in a second `target` scrolls, measured in the page over one second. */
export function scrollSpeed(target: Locator, side: "scrollLeft" | "scrollTop" = "scrollLeft") {
  return target.evaluate(async (element, side) => {
    const from = element[side];
    const start = performance.now();
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return ((element[side] - from) * 1000) / (performance.now() - start);
  }, side);
}

