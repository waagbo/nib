import type { Page, Route } from "@playwright/test";
import {
  card,
  cards,
  drag,
  endSession,
  expect,
  hold,
  list,
  newEmail,
  openBoard,
  signUp,
  test,
  unavailable,
} from "./support.js";

const password = "correct horse";
const logoutButton = (page: Page) => page.getByRole("button", { name: "Log out" });
const loginHeading = (page: Page) => page.getByRole("heading", { name: "Log in" });
const myBoards = (page: Page) => page.getByRole("heading", { name: "My boards" });
const returnToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

async function logIn(page: Page, email: string, secret = password) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: "Log in" }).click();
}

/**
 * For 50 ms after a drag, dnd-kit swallows clicks and clears text selections,
 * which `fill` needs. No user is quick enough to meet that; a test is. Needs
 * `page.clock.install()`.
 */
const afterDrag = (page: Page) => page.clock.runFor(50);

/** Records the questions the page asks, and answers each. */
function answerDialogs(page: Page, accept: boolean) {
  const asked: string[] = [];
  page.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  return asked;
}

test("the login and sign-up screens link to each other, keeping what was typed", async ({ page }) => {
  await page.goto("/");
  await expect(loginHeading(page)).toBeVisible();
  await page.getByLabel("Email").fill("eve@example.com");

  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByRole("heading", { name: "Sign up" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("eve@example.com");
  await page.getByLabel("Name").fill("Eve");

  await page.getByRole("link", { name: "Log in" }).click();
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("eve@example.com");
  await page.getByRole("link", { name: "Sign up" }).click();
  await expect(page.getByLabel("Name")).toHaveValue("Eve");
});

test("a user logs out and back in", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await expect(page).toHaveURL("/");
  const asked = answerDialogs(page, false);
  const [session] = await page.context().cookies();

  await logoutButton(page).click();
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  expect(asked).toEqual([]);
  expect(await page.context().cookies()).toEqual([]);
  const old = await page.request.get("/api/me", { headers: { cookie: `session=${session!.value}` } });
  expect(old.status()).toBe(401);
  await page.reload();
  await expect(loginHeading(page)).toBeVisible();

  // With the keyboard alone.
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Password").press("Enter");
  await expect(myBoards(page)).toBeVisible();
});

test("a wrong email and a wrong password give the same message and keep what was typed", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await logoutButton(page).click();

  await logIn(page, email, "not it");
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("not it");

  await logIn(page, newEmail());
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
});

test("after too many wrong passwords the screen says to wait", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  for (let i = 0; i < 10; i++) await page.request.post("/api/login", { data: { email, password: "wrong" } });

  await logIn(page, email);

  await expect(page.getByRole("alert")).toHaveText("Too many wrong passwords. Try again in 15 minutes.");
  await expect(page.getByLabel("Password")).toHaveValue(password);
});

test("login says it is under way, shows a failure and keeps what was typed", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await logoutButton(page).click();
  const login = await hold(page, "**/api/login", "POST");

  await logIn(page, email);
  await expect(page.getByRole("button", { name: "Logging in…" })).toBeDisabled();
  await (await login.next()).fulfill(unavailable);
  await expect(page.getByRole("alert")).toContainText("The database is not available");
  await page.getByRole("button", { name: "Log in" }).click();
  await (await login.next()).abort();
  await expect(page.getByRole("alert")).toHaveText("Cannot reach the server.");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue(password);

  await login.release();
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(myBoards(page)).toBeVisible();
});

test("logout asks first when text is typed, and clears it", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await page.getByLabel("New board name").fill("Half typed");

  page.once("dialog", (dialog) => void dialog.dismiss());
  await logoutButton(page).click();
  await expect(page.getByLabel("New board name")).toHaveValue("Half typed");
  expect((await page.request.get("/api/me")).status()).toBe(200);

  const asked = answerDialogs(page, true);
  await logoutButton(page).click();
  await expect(loginHeading(page)).toBeVisible();
  expect(asked).toEqual([expect.stringContaining("will be lost")]);

  await logIn(page, email);
  await expect(page.getByLabel("New board name")).toHaveValue("");
});

test("logout asks first when moves are waiting, and does not send them", async ({ page }) => {
  await page.clock.install();
  await openBoard(page, { "To do": ["one", "two"], Done: [] });
  const moves = await hold(page, "**/api/cards/*/move", "POST");
  let sent = 0;
  page.on("request", (request) => void (request.url().endsWith("/move") && sent++));
  await drag(page, card(page, "one"), list(page, "Done"));
  await drag(page, card(page, "two"), list(page, "Done"));
  const first = await moves.next();
  await afterDrag(page);

  const asked = answerDialogs(page, true);
  await logoutButton(page).click();
  await expect(loginHeading(page)).toBeVisible();
  expect(asked).toHaveLength(1);

  // The answer to the move that was under way comes late, and nothing follows it.
  const answered = page.waitForResponse((r) => r.url().endsWith("/move"));
  await first.continue();
  expect((await answered).status()).toBe(401);
  await expect(page.getByText("Your session has ended")).toHaveCount(0);
  expect(sent).toBe(1);
});

test("a logout that fails keeps the user logged in, with their text, and can be tried again", async ({ page }) => {
  await signUp(page);
  await page.getByLabel("New board name").fill("Keep me");
  const logout = await hold(page, "**/api/logout", "POST");
  answerDialogs(page, true);

  await logoutButton(page).click();
  await expect(page.getByRole("button", { name: "Logging out…" })).toBeDisabled();
  const request = await logout.next();
  // What is typed now would be lost unasked, so nothing takes it.
  await page.getByLabel("New board name").click({ force: true });
  await page.keyboard.type(" and more");
  await expect(page.getByLabel("New board name")).toHaveValue("Keep me");
  await request.fulfill(unavailable);

  await expect(page.getByRole("alert")).toContainText("Not logged out: The database is not available");
  await expect(page.getByLabel("New board name")).toHaveValue("Keep me");
  await logoutButton(page).click();
  await (await logout.next()).abort();
  await expect(page.getByRole("alert")).toContainText("Could not confirm the logout. Cannot reach the server.");
  await logout.release();
  await logoutButton(page).click();
  await expect(loginHeading(page)).toBeVisible();
});

test("a session that ended leads to login, and back on the board the text is still there", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await page.getByLabel("New board name").fill("Project");
  await page.getByRole("button", { name: "Create board" }).click();
  await page.getByLabel("New list name").fill("To do");
  await page.getByRole("button", { name: "Add list" }).click();
  await page.getByLabel("New card in To do").fill("Not lost");
  const url = page.url();
  await endSession(page);

  await page.getByRole("button", { name: "Add card" }).click();

  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByText("Your session has ended. Log in again.")).toBeVisible();
  await logIn(page, email);
  await expect(page).toHaveURL(url);
  await expect(page.getByLabel("New card in To do")).toHaveValue("Not lost");
  await page.getByRole("button", { name: "Add card" }).click();
  await expect(cards(page, "To do")).toHaveText(["Not lost"]);
});

for (const request of [
  { what: "a move", act: (page: Page) => drag(page, card(page, "one"), list(page, "Done")) },
  { what: "a reload on return to the tab", act: returnToTab },
  { what: "a new list", act: async (page: Page) => {
      await page.getByLabel("New list name").fill("x");
      await page.getByRole("button", { name: "Add list" }).click();
    },
  },
]) {
  test(`${request.what} after the session ended leads to login`, async ({ page }) => {
    await openBoard(page, { "To do": ["one"], Done: [] });
    await endSession(page);

    await request.act(page);

    await expect(loginHeading(page)).toBeVisible();
  });
}

test("a move that the ended session refused is reported after the next login", async ({ page }) => {
  const email = newEmail();
  await page.clock.install();
  await signUp(page, email);
  const post = async (path: string, data: object) => (await page.request.post(path, { data })).json();
  const board = await post("/api/boards", { name: "Project" });
  const todo = await post(`/api/boards/${board.id}/lists`, { name: "To do" });
  await post(`/api/boards/${board.id}/lists`, { name: "Done" });
  await post(`/api/lists/${todo.id}/cards`, { title: "one" });
  await page.goto(`/boards/${board.id}`);
  await expect(cards(page, "To do")).toHaveText(["one"]);
  await endSession(page);

  await drag(page, card(page, "one"), list(page, "Done"));
  await expect(loginHeading(page)).toBeVisible();
  await afterDrag(page);
  await logIn(page, email);

  await expect(page.getByRole("alert")).toContainText('Could not move "one"');
  await expect(cards(page, "To do")).toHaveText(["one"]);
});

test("after a session ended, another user does not get the first one's text", async ({ page }) => {
  const other = newEmail();
  await signUp(page, other);
  await logoutButton(page).click();
  await page.getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Name").fill("Bob");
  await page.getByLabel("Email").fill(newEmail());
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up" }).click();
  await page.getByLabel("New board name").fill("Bob's secret");
  await endSession(page);
  await returnToTab(page);

  await logIn(page, other);

  await expect(page.getByLabel("New board name")).toHaveValue("");
});

test("a late 401 for the old session does not end the new one", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await expect(page.getByText("No boards yet")).toBeVisible();
  const held: Route[] = [];
  await page.route("**/api/boards", (route) => void held.push(route), { times: 1 });
  await returnToTab(page);
  await expect.poll(() => held.length).toBe(1);
  await logoutButton(page).click();
  await logIn(page, email);
  await expect(myBoards(page)).toBeVisible();

  const answered = page.waitForResponse((r) => r.url().endsWith("/api/boards"));
  await held[0]!.fulfill({ status: 401, json: { error: "Not logged in" } });
  await (await answered).finished();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))));

  await expect(myBoards(page)).toBeVisible();
  await expect(loginHeading(page)).toHaveCount(0);
});

test("long words do not widen the login screen or the header at 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const long = "w".repeat(120);
  const width = () => page.evaluate(() => document.documentElement.scrollWidth);
  await page.goto("/");
  await logIn(page, `${long}@example.com`);
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await width()).toBeLessThanOrEqual(375);

  await page.getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Name").fill(long);
  await page.getByLabel("Email").fill(newEmail());
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(myBoards(page)).toBeVisible();

  expect(await width()).toBeLessThanOrEqual(375);
  await expect(logoutButton(page)).toBeInViewport({ ratio: 1 });
});
