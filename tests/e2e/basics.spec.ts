import { expect, test } from "@playwright/test";
import { api, card, dialog, list, openBoard, PASSWORD, signedUp, teammate, titles, uniqueEmail } from "./helpers.js";

test("sign up, create a board, add a list and a card, and find them after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Name").fill("Ada");
  await page.getByLabel("Email").fill(uniqueEmail("ada"));
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign up" }).click();

  await expect(page.getByText("You have no boards yet")).toBeVisible();
  await page.getByLabel("New board name").fill("Launch");
  await page.getByRole("button", { name: "Create board" }).click();
  await page.getByRole("link", { name: "Launch" }).click();

  await expect(page.getByText("No lists yet")).toBeVisible();
  await page.getByLabel("New list name").fill("To do");
  await page.getByLabel("New list name").press("Enter");
  await expect(list(page, "To do").getByText("No cards yet")).toBeVisible();
  await list(page, "To do").getByLabel("New card title").fill("Write the plan");
  await list(page, "To do").getByRole("button", { name: "Add card" }).click();
  await expect(titles(page, "To do")).toHaveText(["Write the plan"]);

  await page.reload();
  await expect(titles(page, "To do")).toHaveText(["Write the plan"]);
});

test("log out and log in again, with a message for a wrong password", async ({ page }) => {
  const user = await signedUp(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill("not the password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("alert")).toHaveText("Wrong email or password");
  await expect(page.getByLabel("Email")).toHaveValue(user.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
});

test("edit a card: every field is saved and shown", async ({ page }) => {
  const { board } = await openBoard(page, { "To do": ["Plan"] });
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await expect(box.getByLabel("Title")).toBeFocused();
  await box.getByLabel("Title").fill("Better plan");
  await box.getByLabel("Description").fill("Line one\nLine two");
  await box.getByLabel("Due date").fill("2020-01-31");
  await box.getByLabel("Assigned to").selectOption("Ada");
  await box.getByRole("button", { name: "Save" }).click();
  await expect(box.getByRole("status")).toHaveText("Saved");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await expect(card(page, "Better plan")).toBeFocused();
  await expect(card(page, "Better plan")).toContainText("Overdue");
  await expect(card(page, "Better plan")).toContainText("Ada");
  await page.goto(`/boards/${board.id}`);
  await card(page, "Better plan").click();
  await expect(box.getByLabel("Description")).toHaveValue("Line one\nLine two");
  await expect(box.getByLabel("Due date")).toHaveValue("2020-01-31");
});

test("a due date is passed from the day after it, by the viewer's calendar", async ({ browser }) => {
  for (const [time, overdue] of [["2027-03-01T23:30:00", false], ["2027-03-02T00:30:00", true]] as const) {
    const context = await browser.newContext({ timezoneId: "Pacific/Auckland" });
    const page = await context.newPage();
    // Local time in Auckland, which is 13 hours ahead of UTC in March.
    await page.clock.setFixedTime(new Date(`${time}+13:00`));
    const { cardIds, board } = await openBoard(page, { "To do": ["Due"] });
    await api(page, "patch", `/api/cards/${cardIds.Due}`, { dueDate: "2027-03-01" });
    await page.goto(`/boards/${board.id}`);
    await expect(card(page, "Due")).toContainText("Due");
    await expect(card(page, "Due").getByText("Overdue")).toHaveCount(overdue ? 1 : 0);
    await context.close();
  }
});

test("closing a card with unsaved changes asks first", async ({ page }) => {
  await openBoard(page, { "To do": ["Plan"] });
  await card(page, "Plan").click();
  const box = dialog(page, "Card");
  await box.getByLabel("Description").fill("not saved");
  await page.keyboard.press("Escape");
  const ask = dialog(page, "Discard your changes?");
  await ask.getByRole("button", { name: "Keep editing" }).click();
  await expect(box.getByLabel("Description")).toHaveValue("not saved");
  await box.getByRole("button", { name: "Close" }).click();
  await ask.getByRole("button", { name: "Discard changes" }).click();
  await expect(box).toBeHidden();
  await card(page, "Plan").click();
  await expect(box.getByLabel("Description")).toHaveValue("");
});

test("rename and delete lists, cards and boards, with a confirmation before deleting", async ({ page }) => {
  await openBoard(page, { "To do": ["a", "b"] });
  await page.getByRole("button", { name: "Rename board" }).click();
  await page.getByLabel("Board name").fill("Renamed");
  await page.getByLabel("Board name").press("Enter");
  await expect(page.getByRole("heading", { name: "Renamed" })).toBeVisible();

  await page.getByRole("button", { name: "Rename list To do" }).click();
  await page.getByLabel("List name", { exact: true }).fill("Doing");
  await page.getByLabel("List name", { exact: true }).press("Enter");
  await expect(list(page, "Doing")).toBeVisible();

  await card(page, "a").click();
  await dialog(page, "Card").getByRole("button", { name: "Delete card" }).click();
  await dialog(page, "Delete this card?").getByRole("button", { name: "Delete" }).click();
  await expect(titles(page, "Doing")).toHaveText(["b"]);

  await page.getByRole("button", { name: "Delete list Doing" }).click();
  await dialog(page, "Delete the list “Doing” and its cards?").getByRole("button", { name: "Cancel" }).click();
  await expect(list(page, "Doing")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete list Doing" })).toBeFocused();
  await page.getByRole("button", { name: "Delete list Doing" }).click();
  await dialog(page, /Delete the list/).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No lists yet")).toBeVisible();

  await page.getByRole("button", { name: "Delete board" }).click();
  await dialog(page, /Delete the board/).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("You have no boards yet")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("the owner invites and removes; a member leaves", async ({ page, browser }) => {
  const { board } = await openBoard(page);
  const grace = await teammate(browser, page, board.id);
  const linus = await signedUp(await (await browser.newContext()).newPage(), "Linus");
  await page.getByRole("button", { name: "Members" }).click();
  const box = dialog(page, "Members");
  await box.getByLabel("Email to invite").fill("nobody@example.com");
  await box.getByRole("button", { name: "Invite" }).click();
  await expect(box.getByRole("alert")).toContainText("No account");
  await expect(box.getByLabel("Email to invite")).toHaveValue("nobody@example.com");
  await box.getByLabel("Email to invite").fill(linus.email);
  await box.getByRole("button", { name: "Invite" }).click();
  await expect(box.getByRole("listitem").filter({ hasText: "Linus" })).toBeVisible();
  await box.getByRole("button", { name: "Remove Linus" }).click();
  await expect(box.getByRole("listitem").filter({ hasText: "Linus" })).toHaveCount(0);
  await expect(box.getByRole("heading", { name: "Members" })).toBeFocused();

  await grace.page.goto(`/boards/${board.id}`);
  await expect(grace.page.getByRole("button", { name: "Delete board" })).toHaveCount(0);
  await grace.page.getByRole("button", { name: "Members" }).click();
  await expect(grace.page.getByLabel("Email to invite")).toHaveCount(0);
  await grace.page.getByRole("button", { name: "Leave board" }).click();
  await expect(grace.page.getByText("You have no boards yet")).toBeVisible();
  await expect(grace.page.getByRole("alert")).toHaveCount(0);
  await grace.close();
});
