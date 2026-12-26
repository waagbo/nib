import { expect, test, type Page } from "@playwright/test";
import { addList, addMember, createBoard, heading, overflow, signUp } from "../support/browser.js";
import { newUser } from "../support/people.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());

const cards = (page: Page, list: string) => page.getByRole("list", { name: `Cards in ${list}` }).getByRole("button");
const card = (page: Page, title: string) =>
  page.getByRole("list", { name: /^Cards in / }).getByRole("button", { name: title, exact: true });
const dialog = (page: Page) => page.getByRole("dialog");

/** What the browser does when the User comes back to the tab. */
const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));

/**
 * A new Board on screen with the List "To do" and the Card "A". `page.request` then stands for
 * someone else, changing things behind the screen's back.
 */
async function board(page: Page, email: string) {
  await signUp(page, server.url, email);
  await createBoard(page, "Engine");
  const boardUrl = `${server.url}/api/boards/${/\d+$/.exec(page.url())![0]}`;
  const list = await (await page.request.post(`${boardUrl}/lists`, { data: { name: "To do" } })).json();
  const a = await (await page.request.post(`${server.url}/api/lists/${list.id}/cards`, { data: { title: "A" } })).json();
  await page.reload();
  await expect(card(page, "A")).toBeVisible();
  return {
    boardUrl,
    listUrl: `${server.url}/api/lists/${list.id}`,
    cardUrl: `${server.url}/api/cards/${a.id}`,
  };
}

test("coming back to the tab shows what others have done, keeping what is being typed", async ({ page }) => {
  const { boardUrl, listUrl } = await board(page, "ada@example.com");
  await page.getByRole("button", { name: "Rename", exact: true }).click();
  await page.getByLabel("Board name").fill("My new name");
  await page.getByLabel("Add a card to To do").fill("Half a title");
  await page.getByLabel("Add a list").fill("Half a list");
  await page.getByLabel("Add a member by email").fill("half@");

  await page.request.post(`${listUrl}/cards`, { data: { title: "B" } });
  await page.request.post(`${boardUrl}/lists`, { data: { name: "Doing" } });
  await comeBack(page);

  await expect(cards(page, "To do")).toHaveText(["A", "B"]);
  await expect(heading(page, "Doing")).toBeVisible();
  await expect(page.getByLabel("Board name")).toHaveValue("My new name");
  await expect(page.getByLabel("Add a card to To do")).toHaveValue("Half a title");
  await expect(page.getByLabel("Add a list")).toHaveValue("Half a list");
  await expect(page.getByLabel("Add a member by email")).toHaveValue("half@");

  await page.request.patch(boardUrl, { data: { name: "Renamed by another" } });
  await page.getByRole("button", { name: "Cancel" }).click();
  await comeBack(page);
  await expect(heading(page, "Renamed by another")).toBeVisible();
});

test("an open Card takes others' changes, except to the field being edited", async ({ page }) => {
  const { cardUrl } = await board(page, "grace@example.com");
  await card(page, "A").click();
  const title = dialog(page).getByLabel("Title");
  const description = dialog(page).getByLabel("Description");
  await description.fill("Mine, not finished");

  await page.request.patch(cardUrl, { data: { title: "Theirs", description: "Theirs", dueDate: "2027-03-01" } });
  await comeBack(page);

  await expect(title).toHaveValue("Theirs");
  await expect(dialog(page).getByLabel("Due date", { exact: true })).toHaveValue("2027-03-01");
  await expect(description).toHaveValue("Mine, not finished");

  // Finishing the edit is the last write, so it wins, and nothing else is sent back over theirs.
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toBeHidden();
  await page.reload();
  await page.getByRole("button", { name: /^Theirs/ }).click();
  await expect(description).toHaveValue("Mine, not finished");
});

const alert = (page: Page) => page.getByRole("alert");

test("adding a Card to a List someone else deleted says so and reloads", async ({ page }) => {
  const { listUrl } = await board(page, "alan@example.com");
  await page.request.delete(listUrl);

  await page.getByLabel("Add a card to To do").fill("Too late");
  await page.getByRole("button", { name: "Add card to To do" }).click();

  await expect(heading(page, "To do")).toBeHidden();
  await expect(alert(page)).toHaveText("Card not added: List not found");
});

for (const action of ["rename", "delete"]) {
  test(`trying to ${action} a List someone else deleted says so and reloads`, async ({ page }) => {
    const { listUrl } = await board(page, `${action}@example.com`);
    await page.request.delete(listUrl);
    page.on("dialog", (confirm) => confirm.accept());

    await page.getByRole("button", { name: "Menu for To do" }).click();
    await page.getByRole("button", { name: `${action === "rename" ? "Rename" : "Delete"} list` }).click();
    if (action === "rename") await page.getByRole("button", { name: "Save" }).click();

    await expect(page.getByRole("list", { name: "Lists" })).toBeHidden();
    await expect(alert(page)).toHaveText("List not found");
  });
}

test("saving a field of a Card someone else deleted says so and reloads", async ({ page }) => {
  const { cardUrl } = await board(page, "edsger@example.com");
  await card(page, "A").click();
  await page.request.delete(cardUrl);

  await dialog(page).getByLabel("Title").fill("Too late");
  await dialog(page).getByLabel("Title").press("Enter");

  await expect(dialog(page)).toBeHidden();
  await expect(card(page, "A")).toBeHidden();
  await expect(alert(page)).toHaveText("Change not saved: Card not found");
});

test("deleting a Card someone else deleted says so and reloads", async ({ page }) => {
  const { cardUrl } = await board(page, "barbara@example.com");
  await card(page, "A").click();
  await page.request.delete(cardUrl);
  page.on("dialog", (confirm) => confirm.accept());

  await dialog(page).getByRole("button", { name: "Delete card" }).click();

  await expect(dialog(page)).toBeHidden();
  await expect(card(page, "A")).toBeHidden();
  await expect(alert(page)).toHaveText("Not deleted: Card not found");
});

test("moving a Card someone else deleted says so and reloads", async ({ page }) => {
  const { cardUrl } = await board(page, "donald@example.com");
  await card(page, "A").click();
  await page.request.delete(cardUrl);

  await dialog(page).getByRole("button", { name: "Move" }).click();

  await expect(dialog(page)).toBeHidden();
  await expect(card(page, "A")).toBeHidden();
  await expect(alert(page)).toHaveText("Card not moved: Card not found");
});

test("coming back to find the open Card deleted says so, but deleting it oneself does not", async ({ page }) => {
  const { cardUrl, listUrl } = await board(page, "tony@example.com");
  await card(page, "A").click();
  await page.request.delete(cardUrl);
  await comeBack(page);
  await expect(dialog(page)).toBeHidden();
  await expect(alert(page)).toHaveText("The card you had open was deleted");

  await page.request.post(`${listUrl}/cards`, { data: { title: "B" } });
  await comeBack(page);
  await card(page, "B").click();
  await expect(alert(page)).toBeHidden();
  page.on("dialog", (confirm) => confirm.accept());
  await dialog(page).getByRole("button", { name: "Delete card" }).click();
  await expect(card(page, "B")).toBeHidden();
  await expect(alert(page)).toBeHidden();
});

const gone = "This board is no longer available. It may have been deleted, or you may have been removed from it.";

async function expectMyBoards(page: Page) {
  await expect(heading(page, "My boards")).toBeVisible();
  await expect(alert(page)).toHaveText(gone);
  expect(new URL(page.url()).pathname).toBe("/");
}

const ways: Record<string, (page: Page) => Promise<unknown>> = {
  "comes back to the tab": comeBack,
  "adds a List": (page) => addList(page, "Doing"),
  "adds a Card": async (page) => {
    await page.getByLabel("Add a card to To do").fill("B");
    await page.getByRole("button", { name: "Add card to To do" }).click();
  },
  "saves a Card": async (page) => {
    await dialog(page).getByLabel("Title").fill("B");
    await dialog(page).getByLabel("Title").press("Enter");
  },
  "moves a Card": (page) => dialog(page).getByRole("button", { name: "Move" }).click(),
  "adds a Member": (page) => addMember(page, "nobody@example.com"),
  "renames the Board": async (page) => {
    await page.getByRole("button", { name: "Rename", exact: true }).click();
    await page.getByRole("button", { name: "Save" }).click();
  },
  leaves: (page) => page.getByRole("button", { name: "Leave board" }).click(),
};

for (const [way, act] of Object.entries(ways)) {
  test(`a Member who has lost access and ${way} lands on My boards with a message`, async ({ page }) => {
    // Someone else's Board, which the User on screen is a Member of.
    const owner = await newUser(server);
    const email = `${way.replaceAll(" ", ".")}@example.com`;
    await signUp(page, server.url, email, "Grace Hopper");
    await expect(heading(page, "My boards")).toBeVisible();
    const { id } = (await owner.post("/api/boards", { name: "Engine" })).body;
    const member = (await owner.post(`/api/boards/${id}/members`, { email })).body;
    const list = (await owner.post(`/api/boards/${id}/lists`, { name: "To do" })).body;
    await owner.post(`/api/lists/${list.id}/cards`, { title: "A" });
    await page.goto(`${server.url}/boards/${id}`);
    await expect(card(page, "A")).toBeVisible();
    if (way.endsWith("a Card") && way !== "adds a Card") await card(page, "A").click();
    page.on("dialog", (confirm) => confirm.accept());

    await owner.delete(`/api/boards/${id}/members/${member.id}`);
    await act(page);

    await expectMyBoards(page);
  });
}

test("an Owner acting on a Board deleted elsewhere lands on My boards with a message", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const { boardUrl } = await board(page, "kathleen@example.com");
  await page.request.delete(boardUrl);
  page.on("dialog", (confirm) => confirm.accept());

  await page.getByRole("button", { name: "Delete board" }).click();

  await expectMyBoards(page);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("on a phone, the message about something deleted is brought into view", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 480 });
  const { listUrl } = await board(page, "margaret@example.com");
  for (let i = 0; i < 12; i++) await page.request.post(`${listUrl}/cards`, { data: { title: `Card ${i}` } });
  await comeBack(page);
  await expect(card(page, "Card 11")).toBeVisible();
  await page.request.delete(listUrl);

  await page.getByLabel("Add a card to To do").fill("Too late");
  await page.getByRole("button", { name: "Add card to To do" }).click();

  await expect(alert(page)).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

/** Holds back the answer to a DELETE, which the server has carried out, while the User comes back to the tab. */
async function comeBackDuringDelete(page: Page, path: RegExp, meanwhile: () => Promise<unknown>) {
  await page.route(path, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    const response = await route.fetch();
    const reloaded = page.waitForResponse((each) => each.request().method() === "GET" && /\/api\/boards\/\d+$/.test(each.url()));
    await comeBack(page);
    await (await reloaded).finished();
    await meanwhile();
    await route.fulfill({ response });
  });
}

test("a Card being deleted by the User is not said to have been deleted by another", async ({ page }) => {
  await board(page, "frances@example.com");
  await card(page, "A").click();
  page.on("dialog", (confirm) => confirm.accept());
  await comeBackDuringDelete(page, /\/api\/cards\/\d+$/, () => expect(dialog(page)).toBeHidden());

  const done = page.waitForResponse((response) => response.request().method() === "DELETE");
  await dialog(page).getByRole("button", { name: "Delete card" }).click();
  await done;

  await expect(card(page, "A")).toBeHidden();
  await expect(alert(page)).toBeHidden();
});

test("deleting a Board oneself is not reported as losing it", async ({ page }) => {
  await board(page, "jean@example.com");
  page.on("dialog", (confirm) => confirm.accept());
  // Long enough for a message to appear, if one were going to.
  await comeBackDuringDelete(page, /\/api\/boards\/\d+$/, () => page.waitForTimeout(300));

  await page.getByRole("button", { name: "Delete board" }).click();

  await expect(heading(page, "My boards")).toBeVisible();
  await expect(alert(page)).toBeHidden();
});

test("leaving a Board oneself is not reported as losing it", async ({ page }) => {
  const owner = await newUser(server);
  await signUp(page, server.url, "leaver@example.com", "Grace Hopper");
  await expect(heading(page, "My boards")).toBeVisible();
  const { id } = (await owner.post("/api/boards", { name: "Engine" })).body;
  await owner.post(`/api/boards/${id}/members`, { email: "leaver@example.com" });
  await page.goto(`${server.url}/boards/${id}`);
  await expect(heading(page, "Engine")).toBeVisible();
  page.on("dialog", (confirm) => confirm.accept());
  await comeBackDuringDelete(page, /\/members\/\d+$/, () => page.waitForTimeout(300));

  await page.getByRole("button", { name: "Leave board" }).click();

  await expect(heading(page, "My boards")).toBeVisible();
  await expect(alert(page)).toBeHidden();
});

test("a Board that could not be loaded is shown without the complaint on coming back", async ({ page }) => {
  await board(page, "radia@example.com");
  await page.route(/\/api\/boards\/\d+$/, (route) => route.abort());
  await page.reload();
  await expect(alert(page)).toContainText("Could not reach the server");

  await page.unroute(/\/api\/boards\/\d+$/);
  await comeBack(page);

  await expect(card(page, "A")).toBeVisible();
  await expect(alert(page)).toBeHidden();
});

test("an earlier failed move does not hide that the open Card was deleted", async ({ page }) => {
  const { cardUrl } = await board(page, "shafi@example.com");
  await card(page, "A").click();
  await page.route(/\/move$/, (route) => route.abort());
  await dialog(page).getByRole("button", { name: "Move" }).click();
  await expect(alert(page)).toContainText("Card not moved");

  await page.request.delete(cardUrl);
  await comeBack(page);

  await expect(dialog(page)).toBeHidden();
  await expect(alert(page)).toHaveText("The card you had open was deleted");
});
