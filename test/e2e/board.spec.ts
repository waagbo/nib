import { expect, test } from "@playwright/test";
import { addCard, card, drag, list, moved, newBoard, signUp, titles } from "./helpers.js";

test("cards are dragged within and between lists, and stay there after a reload", async ({ page }) => {
  await signUp(page, "Ada");
  await newBoard(page, ["To do", "Doing"]);
  for (const title of ["one", "two", "three"]) await addCard(page, "To do", title);

  let stored = moved(page);
  await drag(page, card(page, "three"), card(page, "one"));
  await stored;
  await expect(titles(list(page, "To do"))).toHaveText(["three", "one", "two"]);

  stored = moved(page);
  await drag(page, card(page, "one"), list(page, "Doing").locator(".cards"));
  await stored;
  await expect(titles(list(page, "Doing"))).toHaveText(["one"]);

  await page.reload();
  await expect(titles(list(page, "To do"))).toHaveText(["three", "two"]);
  await expect(titles(list(page, "Doing"))).toHaveText(["one"]);
});

test("a card can be moved with the keyboard", async ({ page }) => {
  await signUp(page, "Kim");
  await newBoard(page, ["To do"]);
  for (const title of ["one", "two"]) await addCard(page, "To do", title);
  const stored = moved(page);
  await card(page, "one").focus();
  await page.keyboard.press("Space");
  // Announced once the cards are measured; until then the arrows have nothing to go to.
  const said = page.locator("[id^=DndLiveRegion]");
  await expect(said).toContainText("moved over");
  await page.keyboard.press("ArrowDown");
  // Over another card than the one being held.
  await expect(said).toHaveText(/item card-(\d+) was moved over droppable area card-(?!\1\.)/);
  await page.keyboard.press("Space");
  await stored;
  await expect(titles(list(page, "To do"))).toHaveText(["two", "one"]);
});

test("a card is edited in its own view, and shows when it is overdue", async ({ page }) => {
  await signUp(page, "Bea");
  await newBoard(page, ["To do"]);
  await addCard(page, "To do", "Write");

  await card(page, "Write").click();
  const dialog = page.getByRole("dialog", { name: "Card" });
  await dialog.getByLabel("Title").fill("Write docs");
  await dialog.getByLabel("Description").fill("Short ones");
  await dialog.getByLabel("Due date").fill("2020-01-02");
  await dialog.getByLabel("Assigned to").selectOption({ label: "Bea" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(card(page, "Write docs")).toContainText("Overdue");
  await expect(card(page, "Write docs").getByLabel("Assigned to Bea")).toBeVisible();

  await page.reload();
  await card(page, "Write docs").focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Description")).toHaveValue("Short ones");
  await expect(dialog.getByLabel("Due date")).toHaveValue("2020-01-02");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await card(page, "Write docs").click();
  page.once("dialog", (d) => d.accept());
  await dialog.getByRole("button", { name: "Delete card" }).click();
  await expect(card(page, "Write docs")).toBeHidden();
});

test("boards and lists are renamed, reordered and deleted", async ({ page }) => {
  await signUp(page, "Cy");
  await newBoard(page, ["A", "B"]);
  await page.getByRole("button", { name: "Launch" }).click();
  await page.getByLabel("Rename board").fill("Landing");
  await page.keyboard.press("Enter");
  await list(page, "A").getByRole("button", { name: "A", exact: true }).click();
  await page.getByLabel("Rename list").fill("Alpha");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Move Alpha right" }).click();
  await expect(page.locator(".listhead h2")).toHaveText(["B", "Alpha"]);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete B", exact: true }).click();
  await expect(page.locator(".listhead h2")).toHaveText(["Alpha"]);

  await page.getByRole("link", { name: "← My boards" }).click();
  await page.getByRole("link", { name: "Landing" }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete board" }).click();
  await expect(page.getByText("No boards yet")).toBeVisible();
});

test("an invited person sees the board until removed", async ({ page, browser, baseURL }) => {
  const other = await (await browser.newContext({ baseURL })).newPage();
  const email = await signUp(other, "Dee");
  await signUp(page, "Eli");
  await newBoard(page, ["To do"]);

  await page.getByText("Members (1)").click();
  await page.getByLabel("Email to invite").fill(email);
  await page.getByRole("button", { name: "Invite" }).click();
  await expect(page.getByText("Members (2)")).toBeVisible();

  await other.reload();
  await other.getByRole("link", { name: "Launch" }).click();
  await expect(list(other, "To do")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Members (1)")).toBeVisible();
  await other.reload();
  await expect(other.getByText("Board not found")).toBeVisible();

  await other.getByRole("button", { name: "Log out" }).click();
  await expect(other.getByRole("heading", { name: "Log in" })).toBeVisible();

  await other.getByLabel("Email").fill(email);
  await other.getByLabel("Password").fill("wrong password");
  await other.getByRole("button", { name: "Log in" }).click();
  await expect(other.getByRole("alert")).toHaveText("Wrong email or password");
  await other.getByLabel("Password").fill("password123");
  await other.getByRole("button", { name: "Log in" }).click();
  await expect(other.getByRole("button", { name: "Log out" })).toBeVisible();
});
