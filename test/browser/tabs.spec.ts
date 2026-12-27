import type { Page, Route } from "@playwright/test";
import pg from "pg";
import { adminUrl } from "../support/database-url.mjs";
import {
  afterDrag,
  card,
  cards,
  drag,
  endSession,
  expect,
  hold,
  list,
  logIn,
  newEmail,
  openBoard,
  signUp,
  test,
} from "./support.js";

const loginHeading = (page: Page) => page.getByRole("heading", { name: "Log in" });
const myBoards = (page: Page) => page.getByRole("heading", { name: "My boards" });
const logOut = (page: Page) => page.getByRole("button", { name: "Log out" }).click();
const returnToTab = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const acceptDialogs = (page: Page) => page.on("dialog", (dialog) => void dialog.accept());

/** A second tab of the same browser, on the app. */
async function openTab(page: Page) {
  const tab = await page.context().newPage();
  await tab.goto("/");
  return tab;
}

/** Signs up on a tab that shows the login screen. */
async function signUpHere(page: Page, email = newEmail()) {
  await page.getByRole("link", { name: "Sign up" }).click();
  await page.getByLabel("Name").fill("Bob");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(myBoards(page)).toBeVisible();
}

/** Holds the next matching request, after the server has done it if `done`. */
async function catchOne(page: Page, url: string, { done = false } = {}) {
  const caught: { route: Route; answer?: Awaited<ReturnType<Route["fetch"]>> }[] = [];
  await page.route(
    url,
    async (route) => void caught.push({ route, answer: done ? await route.fetch() : undefined }),
    { times: 1 },
  );
  return async () => {
    await expect.poll(() => caught.length).toBe(1);
    return caught[0]!;
  };
}

test("a logout or login in one tab reaches the others, and keeps their text for the same user", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await page.getByLabel("New board name").fill("Half typed");
  const other = await openTab(page);
  await expect(myBoards(other)).toBeVisible();

  await logOut(other);
  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByText("Your session has ended")).toBeVisible();

  await logIn(other, email);
  await expect(page.getByLabel("New board name")).toHaveValue("Half typed");
});

test("another user's login in another tab signs this one out, and shows it nothing of theirs", async ({ page }) => {
  const email = newEmail();
  await signUp(page, email);
  await page.getByLabel("New board name").fill("Only for Ada");
  const other = await openTab(page);
  await logOut(other);
  await signUpHere(other);

  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByText("Ada")).toHaveCount(0);

  // The text is kept for as long as nobody else logs in on this tab.
  await logOut(other);
  await logIn(other, email);
  await expect(page.getByLabel("New board name")).toHaveValue("Only for Ada");
});

test("a tab that did not see the session end learns of the next user", async ({ page }) => {
  await signUp(page);
  // An answer still on its way would set the cookie again.
  await expect(page.getByText("No boards yet")).toBeVisible();
  await page.context().clearCookies();
  const other = await openTab(page);

  await signUpHere(other);

  await expect(loginHeading(page)).toBeVisible();
});

test("the queued moves of a tab are not sent once another tab has logged out", async ({ page }) => {
  await page.clock.install();
  await openBoard(page, { "To do": ["one", "two"], Done: [] });
  const moves = await hold(page, "**/api/cards/*/move", "POST");
  let sent = 0;
  page.on("request", (request) => void (request.url().endsWith("/move") && sent++));
  await drag(page, card(page, "one"), list(page, "Done"));
  await drag(page, card(page, "two"), list(page, "Done"));
  const first = await moves.next();
  const other = await openTab(page);
  await logOut(other);
  await signUpHere(other);
  await expect(loginHeading(page)).toBeVisible();

  const answered = page.waitForResponse((r) => r.url().endsWith("/move"));
  await first.fulfill({ json: {} });
  await (await answered).finished();
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))));

  expect(sent).toBe(1);
});

test("a logout whose reply is lost shows that the user is logged out", async ({ page }) => {
  await signUp(page);
  await page.getByLabel("New board name").fill("Gone");
  const other = await openTab(page);
  acceptDialogs(page);
  await page.route("**/api/logout", async (route) => {
    await route.fetch();
    await route.abort();
  });

  await logOut(page);

  await expect(loginHeading(page)).toBeVisible();
  await expect(page.getByText("You are logged out.")).toBeVisible();
  await expect(loginHeading(other)).toBeVisible();
});

test("an unconfirmed logout that did not happen says that the user is still logged in", async ({ page }) => {
  await signUp(page);
  await page.route("**/api/logout", (route) =>
    route.fulfill({ status: 503, json: { error: "The database did not confirm the change.", maybeSaved: true } }),
  );

  await logOut(page);

  await expect(page.getByRole("alert")).toHaveText("Could not confirm the logout. You are still logged in.");
  await expect(myBoards(page)).toBeVisible();
});

test("an unconfirmed logout says so when the session cannot be checked either", async ({ page }) => {
  await signUp(page);
  await page.route("**/api/logout", (route) => route.abort());
  await page.route("**/api/me", (route) => route.abort());

  await logOut(page);

  await expect(page.getByRole("alert")).toHaveText("Could not confirm the logout. Cannot reach the server.");
  await expect(myBoards(page)).toBeVisible();
});

test("login and sign-up cannot be swapped or sent twice while one is under way", async ({ page }) => {
  await page.goto("/signup");
  await page.getByRole("link", { name: "Log in" }).click();
  const login = await hold(page, "**/api/login", "POST");
  let sent = 0;
  page.on("request", (request) => void (request.method() === "POST" && sent++));

  await logIn(page, newEmail());
  const request = await login.next();
  await expect(page.getByRole("link", { name: "Sign up" })).toHaveCount(0);
  // The browser's own button still changes the screen.
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Sign up" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Signing up…" })).toBeDisabled();
  await page.getByLabel("Password").press("Enter");
  await request.fulfill({ status: 401, json: { error: "Wrong email or password" } });

  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
  expect(sent).toBe(1);
});

for (const outcome of ["succeeds", "fails"] as const) {
  test(`a new board whose save ${outcome} after logout leaves nothing behind`, async ({ page }) => {
    const email = newEmail();
    await signUp(page, email);
    const caught = await catchOne(page, "**/api/boards", { done: true });
    // Only the save is to be caught, not the list of boards.
    await expect(page.getByText("No boards yet")).toBeVisible();
    await page.getByLabel("New board name").fill("Under way");
    await page.getByRole("button", { name: "Create board" }).click();
    const { route, answer } = await caught();
    acceptDialogs(page);
    await logOut(page);
    await expect(loginHeading(page)).toBeVisible();

    const answered = page.waitForEvent((outcome === "fails" ? "requestfailed" : "requestfinished") as "requestfinished");
    await (outcome === "fails" ? route.abort() : route.fulfill({ response: answer! }));
    await answered;
    await logIn(page, email);

    await expect(page).toHaveURL("/");
    await expect(page.getByRole("link", { name: "Under way" })).toBeVisible();
    await expect(page.getByLabel("New board name")).toHaveValue("");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

test("a move that succeeds after logout is saved, and reports nothing", async ({ page }) => {
  await page.clock.install();
  const email = newEmail();
  await signUp(page, email);
  const post = async (path: string, data: object) => (await page.request.post(path, { data })).json();
  const board = await post("/api/boards", { name: "Project" });
  const todo = await post(`/api/boards/${board.id}/lists`, { name: "To do" });
  await post(`/api/boards/${board.id}/lists`, { name: "Done" });
  await post(`/api/lists/${todo.id}/cards`, { title: "one" });
  await page.goto(`/boards/${board.id}`);
  const caught = await catchOne(page, "**/api/cards/*/move", { done: true });
  await drag(page, card(page, "one"), list(page, "Done"));
  const { route, answer } = await caught();
  await afterDrag(page);
  acceptDialogs(page);
  await logOut(page);
  await expect(loginHeading(page)).toBeVisible();

  const answered = page.waitForEvent("requestfinished");
  await route.fulfill({ response: answer! });
  await answered;
  await logIn(page, email);
  await page.getByRole("link", { name: "Project" }).click();

  await expect(cards(page, "Done")).toHaveText(["one"]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

/** There is no request for this until invitations exist. */
async function addMember(boardId: number, userId: number) {
  const url = new URL(adminUrl);
  url.pathname = "/taskboard_browser";
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  await client.query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)", [boardId, userId]);
  await client.end();
}

test("another user after an ended session starts at their boards, and no queued move is sent", async ({ page, request }) => {
  await page.clock.install();
  const bob = newEmail();
  await request.post("/api/signup", { data: { name: "Bob", email: bob, password: "correct horse" } });
  await openBoard(page, { "To do": ["one", "two"], Done: [] });
  const moves = await hold(page, "**/api/cards/*/move", "POST");
  let sent = 0;
  page.on("request", (r) => void (r.url().endsWith("/move") && sent++));
  await drag(page, card(page, "one"), list(page, "Done"));
  await drag(page, card(page, "two"), list(page, "Done"));
  const first = await moves.next();
  await afterDrag(page);
  await endSession(page);
  await returnToTab(page);
  await expect(loginHeading(page)).toBeVisible();

  await logIn(page, bob);
  await expect(page).toHaveURL("/");
  const answered = page.waitForEvent("requestfinished", (r) => r.url().endsWith("/move"));
  await first.fulfill({ json: {} });
  await answered;
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))));

  expect(sent).toBe(1);
  // Nothing is left to ask about.
  let asked = 0;
  page.on("dialog", (dialog) => void (asked++, dialog.dismiss()));
  await logOut(page);
  await expect(loginHeading(page)).toBeVisible();
  expect(asked).toBe(0);
});

test("another user after an ended session does not see the first one's failed move", async ({ page, request }) => {
  await page.clock.install();
  const bob = newEmail();
  const signedUp = await request.post("/api/signup", { data: { name: "Bob", email: bob, password: "correct horse" } });
  const boardId = await openBoard(page, { "To do": ["one"], Done: [] });
  await addMember(boardId, (await signedUp.json()).id);
  await endSession(page);
  await drag(page, card(page, "one"), list(page, "Done"));
  await expect(loginHeading(page)).toBeVisible();
  await afterDrag(page);

  await logIn(page, bob);
  await page.getByRole("link", { name: "Project" }).click();

  await expect(cards(page, "To do")).toHaveText(["one"]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
