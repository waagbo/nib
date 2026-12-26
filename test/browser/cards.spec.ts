import { expect, test, type Page } from "@playwright/test";
import { addList, addMember, createBoard, members, overflow, signUp } from "../support/browser.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());
// West of Greenwich, where a date read as a moment in time would show as the day before.
test.use({ timezoneId: "America/Los_Angeles", locale: "en-GB" });

const cards = (page: Page, list: string) => page.getByRole("list", { name: `Cards in ${list}` }).getByRole("button");
const card = (page: Page, title: string) =>
  page.getByRole("list", { name: /^Cards in / }).getByRole("button", { name: title });
const dialog = (page: Page) => page.getByRole("dialog");
const title = (page: Page) => dialog(page).getByLabel("Title");
const description = (page: Page) => dialog(page).getByLabel("Description");
const due = (page: Page) => dialog(page).getByLabel("Due date", { exact: true });
const assignee = (page: Page) => dialog(page).getByLabel("Assignee");
const close = (page: Page) => dialog(page).getByRole("button", { name: "Close" }).click();

async function addCard(page: Page, list: string, name: string) {
  await page.getByLabel(`Add a card to ${list}`).fill(name);
  await page.getByRole("button", { name: `Add card to ${list}` }).click();
}

async function boardWithList(page: Page, email: string) {
  await signUp(page, server.url, email);
  await createBoard(page, "Engine");
  await addList(page, "To do");
}

/** Resolves once the server has answered a change to a Card. */
const saved = (page: Page) => page.waitForResponse((response) => response.request().method() === "PATCH");

test("a Member adds a Card, and each field saves when they finish editing it", async ({ page }) => {
  await boardWithList(page, "ada@example.com");
  await addCard(page, "To do", " ");
  await expect(page.getByRole("alert")).toHaveText("Enter a title for the card");
  await addCard(page, "To do", "First");
  await expect(cards(page, "To do")).toHaveText(["First"]);
  await expect(page.getByLabel("Add a card to To do")).toHaveValue("");
  await expect(page.getByRole("alert")).toBeHidden();
  await addCard(page, "To do", "Second");
  await expect(cards(page, "To do")).toHaveText(["First", "Second"]);

  await card(page, "First").click();
  await expect(title(page)).toHaveValue("First");
  await expect(description(page)).toHaveValue("");
  await expect(due(page)).toHaveValue("");

  let done = saved(page);
  await title(page).fill("Renamed");
  await title(page).press("Enter");
  await done;
  done = saved(page);
  await description(page).fill("Line one\nLine two");
  await title(page).focus();
  await done;
  await page.reload();

  await card(page, "Renamed").click();
  await expect(title(page)).toHaveValue("Renamed");
  await expect(description(page)).toHaveValue("Line one\nLine two");

  // Closing finishes the edit too, whichever way it is done.
  await description(page).fill("Closed with the button");
  await close(page);
  await expect(dialog(page)).toBeHidden();
  await card(page, "Renamed").click();
  await expect(description(page)).toHaveValue("Closed with the button");
  await description(page).fill("Closed with Escape");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await page.reload();
  await card(page, "Renamed").click();
  await expect(description(page)).toHaveValue("Closed with Escape");
});

test("a failed save is reported, and the typed text is kept", async ({ page }) => {
  await boardWithList(page, "grace@example.com");
  await addCard(page, "To do", "Keep me");
  await card(page, "Keep me").click();

  await title(page).fill(" ");
  await description(page).focus();
  await expect(dialog(page).getByRole("alert")).toHaveText("Title not saved: Enter a title for the card");
  await title(page).fill("Keep me");
  await description(page).focus();
  await expect(dialog(page).getByRole("alert")).toBeHidden();

  await page.route(/\/api\/cards\/\d+$/, (route) => route.abort());
  await description(page).fill("Precious");
  await close(page);
  // Stays open the first time, so that the failure is seen.
  await expect(dialog(page).getByRole("alert")).toContainText("Description not saved: Could not reach the server");
  await expect(description(page)).toHaveValue("Precious");
  await close(page);
  await expect(dialog(page)).toBeHidden();
});

test("a Due date is set, shown, marked when Overdue and cleared", async ({ page }) => {
  // Late in the evening, west of Greenwich: already the next day in UTC.
  await page.clock.setFixedTime(new Date("2027-03-02T04:00:00Z"));
  await boardWithList(page, "alan@example.com");
  await addList(page, "Done");
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
  await addCard(page, "To do", "Yesterday");
  await addCard(page, "To do", "Today");
  await addCard(page, "Done", "Old");

  for (const [name, date] of [
    ["Yesterday", "2027-02-28"],
    ["Today", "2027-03-01"],
    ["Old", "2026-12-31"],
  ] as const) {
    await card(page, name).click();
    const done = saved(page);
    await due(page).fill(date);
    await close(page);
    await done;
  }

  await expect(card(page, "Yesterday")).toContainText("28 Feb 2027");
  await expect(card(page, "Yesterday")).toContainText("Overdue");
  await expect(card(page, "Today")).toContainText("1 Mar 2027");
  await expect(card(page, "Today")).not.toContainText("Overdue");
  await expect(card(page, "Old")).toContainText("Overdue");

  await page.reload();
  await card(page, "Today").click();
  await expect(due(page)).toHaveValue("2027-03-01");
  const done = saved(page);
  await dialog(page).getByRole("button", { name: "Clear due date" }).click();
  await done;
  await expect(due(page)).toHaveValue("");
  await close(page);
  await expect(card(page, "Today")).toHaveText("Today");

  // The next day, what was due today becomes Overdue without reloading.
  await card(page, "Today").click();
  await due(page).fill("2027-03-01");
  await close(page);
  await expect(card(page, "Today")).not.toContainText("Overdue");
  await page.clock.setFixedTime(new Date("2027-03-02T12:00:00Z"));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(card(page, "Today")).toContainText("Overdue");
});

test("a Card is deleted only after confirming", async ({ page }) => {
  await boardWithList(page, "joan@example.com");
  await addCard(page, "To do", "Keep");
  await addCard(page, "To do", "Drop");
  const remove = () => dialog(page).getByRole("button", { name: "Delete card" }).click();

  await card(page, "Drop").click();
  page.once("dialog", (confirm) => confirm.dismiss());
  await remove();
  await expect(dialog(page)).toBeVisible();
  page.once("dialog", (confirm) => confirm.accept());
  await remove();
  await expect(dialog(page)).toBeHidden();
  await expect(cards(page, "To do")).toHaveText(["Keep"]);
  await page.reload();
  await expect(cards(page, "To do")).toHaveText(["Keep"]);
});

test("Cards can be added and edited on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await boardWithList(page, "dorothy@example.com");
  const long = "Averyveryveryveryveryveryveryveryveryveryverylongcardtitle";
  await addCard(page, "To do", long);
  await addCard(page, "To do", "Short");
  await expect(cards(page, "To do")).toHaveText([long, "Short"]);
  // One under the other.
  const [upper, lower] = await Promise.all((await cards(page, "To do").all()).map((each) => each.boundingBox()));
  expect(lower!.y).toBeGreaterThanOrEqual(upper!.y + upper!.height);
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await card(page, long).click();
  const box = (await dialog(page).boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  expect(box.height).toBeLessThanOrEqual(480);
  const remove = dialog(page).getByRole("button", { name: "Delete card" });
  await remove.scrollIntoViewIfNeeded();
  await expect(remove).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

/** Holds back every change to a Card until released, then lets it through or makes it fail. */
async function holdSaves(page: Page, outcome: "continue" | "abort") {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/api\/cards\/\d+$/, async (route) => {
    await held;
    await route[outcome]();
  });
  return () => release();
}

test("a failure is still shown after pressing Escape twice", async ({ page }) => {
  await boardWithList(page, "edsger@example.com");
  await addCard(page, "To do", "Stay");
  await card(page, "Stay").click();
  const release = await holdSaves(page, "abort");

  await description(page).fill("Precious");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  release();

  await expect(dialog(page).getByRole("alert")).toContainText("Description not saved");
  await expect(description(page)).toHaveValue("Precious");
});

test("double-clicking Close does not dismiss a failure unseen", async ({ page }) => {
  await boardWithList(page, "barbara@example.com");
  await addCard(page, "To do", "Stay");
  await card(page, "Stay").click();

  await title(page).fill(" ");
  await dialog(page).getByRole("button", { name: "Close" }).dblclick();

  await expect(dialog(page).getByRole("alert")).toContainText("Title not saved");
  // Long enough for a second attempt to have closed it.
  await page.waitForTimeout(500);
  await expect(dialog(page)).toBeVisible();
});

test("closing in a hurry does not let a partly typed date erase the saved one", async ({ page }) => {
  await boardWithList(page, "donald@example.com");
  await addCard(page, "To do", "Dated");
  await card(page, "Dated").click();
  let done = saved(page);
  await due(page).fill("2027-03-01");
  await title(page).focus();
  await done;
  const release = await holdSaves(page, "continue");

  await title(page).fill("Renamed");
  await due(page).focus();
  await page.keyboard.press("Delete");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  done = saved(page);
  release();
  await done;

  await expect(dialog(page).getByRole("alert")).toContainText("Due date not saved");
  await page.reload();
  await card(page, "Renamed").click();
  await expect(due(page)).toHaveValue("2027-03-01");
});

test("a Card that was deleted is not reported otherwise when the Board cannot be reloaded", async ({ page }) => {
  await boardWithList(page, "frances@example.com");
  await addCard(page, "To do", "Drop");
  await card(page, "Drop").click();
  await page.route(/\/api\/boards\/\d+$/, (route) => route.abort());

  page.once("dialog", (confirm) => confirm.accept());
  await dialog(page).getByRole("button", { name: "Delete card" }).click();

  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("alert")).toContainText("Could not reach the server");
});

test("an edit is saved when the User goes Back while still typing", async ({ page }) => {
  await boardWithList(page, "niklaus@example.com");
  await addCard(page, "To do", "Stay");
  const board = page.url();
  await card(page, "Stay").click();

  const done = saved(page);
  await description(page).fill("Half a thought");
  await page.goBack();
  await done;

  await page.goto(board);
  await card(page, "Stay").click();
  await expect(description(page)).toHaveValue("Half a thought");
});

/** Signs up a second User, then makes them a Member of the Board the first one is on. */
async function addSecondMember(page: Page, email: string, name: string) {
  const other = await page.context().browser()!.newPage();
  await signUp(other, server.url, email, name);
  await expect(other.getByRole("button", { name: "Log out" })).toBeVisible();
  await other.close();
  await addMember(page, email);
  await expect(members(page)).toContainText(name);
}

test("a Member picks a Card's Assignee, which saves at once and shows on the Board", async ({ page }) => {
  await boardWithList(page, "katherine@example.com");
  await addSecondMember(page, "mary@example.com", "Mary Jackson");
  await addCard(page, "To do", "Trajectory");

  await card(page, "Trajectory").click();
  await expect(assignee(page).locator("option")).toHaveText(["Nobody", "Ada Lovelace", "Mary Jackson"]);
  await expect(assignee(page)).toHaveValue("");
  let done = saved(page);
  await assignee(page).selectOption("Mary Jackson");
  // Without leaving the field or closing the Card.
  await done;
  await page.reload();
  await expect(card(page, "Trajectory")).toContainText("Mary Jackson");

  await card(page, "Trajectory").click();
  await expect(assignee(page).locator("option:checked")).toHaveText("Mary Jackson");
  done = saved(page);
  await assignee(page).selectOption("Nobody");
  await done;
  await close(page);
  await expect(card(page, "Trajectory")).toHaveText("Trajectory");

  await card(page, "Trajectory").click();
  done = saved(page);
  await assignee(page).selectOption("Mary Jackson");
  await done;
  await close(page);
  await expect(card(page, "Trajectory")).toContainText("Mary Jackson");

  // Removing them frees the Card, on screen too.
  page.once("dialog", (confirm) => confirm.accept());
  await page.getByRole("button", { name: "Remove Mary Jackson" }).click();
  await expect(card(page, "Trajectory")).toHaveText("Trajectory");
  await card(page, "Trajectory").click();
  await expect(assignee(page).locator("option")).toHaveText(["Nobody", "Ada Lovelace"]);
  await expect(assignee(page)).toHaveValue("");
});

test("Members who share a name are told apart when picking an Assignee", async ({ page }) => {
  await boardWithList(page, "jean@example.com");
  await addSecondMember(page, "other.ada@example.com", "Ada Lovelace");
  await addCard(page, "To do", "Whose");

  await card(page, "Whose").click();

  await expect(assignee(page).locator("option")).toHaveText([
    "Nobody",
    "Ada Lovelace (jean@example.com)",
    "Ada Lovelace (other.ada@example.com)",
  ]);
  const done = saved(page);
  await assignee(page).selectOption("Ada Lovelace (other.ada@example.com)");
  await done;
  await close(page);
  await expect(card(page, "Whose")).toContainText("Ada Lovelace (other.ada@example.com)");
});

/** Removes a Member of the Board on screen without the screen knowing, as someone else would. */
async function removeElsewhere(page: Page, name: string) {
  const board = `${server.url}/api/boards/${new URL(page.url()).pathname.split("/").pop()}`;
  const { members: all } = await (await page.request.get(board)).json();
  const gone = all.find((member: { name: string }) => member.name === name);
  await page.request.delete(`${board}/members/${gone.id}`);
}

test("picking someone who has been removed meanwhile is reported, and they are no longer offered", async ({ page }) => {
  await boardWithList(page, "hedy@example.com");
  await addSecondMember(page, "gone@example.com", "Gone Already");
  await addCard(page, "To do", "Orphan");
  await card(page, "Orphan").click();
  await removeElsewhere(page, "Gone Already");

  await assignee(page).selectOption("Gone Already");

  await expect(dialog(page).getByRole("alert")).toHaveText(
    "Assignee not saved: The assignee must be a member of the board, or null",
  );
  await expect(assignee(page).locator("option")).toHaveText(["Nobody", "Ada Lovelace"]);
  await expect(assignee(page)).toHaveValue("");
  await close(page);
  await expect(dialog(page)).toBeHidden();
});

test("an open Card shows that its Assignee has been removed, even once they are added again", async ({ page }) => {
  await boardWithList(page, "karen@example.com");
  await addSecondMember(page, "back@example.com", "Back Again");
  await addCard(page, "To do", "Mine");
  await card(page, "Mine").click();
  let done = saved(page);
  await assignee(page).selectOption("Back Again");
  await done;
  await removeElsewhere(page, "Back Again");
  const board = `${server.url}/api/boards/${new URL(page.url()).pathname.split("/").pop()}`;
  await page.request.post(`${board}/members`, { data: { email: "back@example.com" } });

  // Saving anything loads the Board again.
  done = saved(page);
  await title(page).fill("Still mine?");
  await title(page).press("Enter");
  await done;

  await expect(assignee(page)).toHaveValue("");
});

test("an Assignee can be picked and seen on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await boardWithList(page, "radia@example.com");
  const long = "Averyveryveryveryveryveryveryveryveryveryverylongname";
  await addSecondMember(page, "long@example.com", long);
  await addCard(page, "To do", "Short");

  await card(page, "Short").click();
  const box = (await assignee(page).boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.x + box.width).toBeLessThanOrEqual(320);
  const done = saved(page);
  await assignee(page).selectOption(long);
  await done;
  await close(page);

  await expect(card(page, "Short")).toContainText(long);
  const outer = (await card(page, "Short").boundingBox())!;
  const inner = (await card(page, "Short").getByText(long).boundingBox())!;
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
