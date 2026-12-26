import type { Page } from "@playwright/test";
import { addCard, addList, card, createBoard, drag, expect, list, signUp, test } from "./app.js";

const dialog = (page: Page) => page.getByRole("dialog", { name: "Card" });

/** A board with the lists "To do" and "Done" and the given cards in "To do". */
async function board(page: Page, ...cards: string[]) {
  const me = await signUp(page);
  await createBoard(page);
  await addList(page, "To do");
  await addList(page, "Done");
  for (const title of cards) await addCard(page, "To do", title);
  return me;
}

const titles = (page: Page, name: string) => list(page, name).getByRole("listitem");

test("every field of a card is edited, saved and shown", async ({ page }) => {
  const { name } = await board(page, "Draft");
  await card(page, "Draft").click();
  await dialog(page).getByLabel("Title").fill("Final");
  await dialog(page).getByLabel("Description").fill("Two\nlines");
  await dialog(page).getByLabel("Due date").fill("2099-03-01");
  await dialog(page).getByLabel("Assigned to").selectOption({ label: name });
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();
  await page.reload();

  await expect(card(page, "Final")).toContainText("2099");
  await expect(card(page, "Final")).toContainText(name);
  await card(page, "Final").click();
  await expect(dialog(page).getByLabel("Description")).toHaveValue("Two\nlines");
});

test("saving sends only the fields that changed", async ({ page }) => {
  await board(page, "Draft");
  await card(page, "Draft").click();
  await dialog(page).getByLabel("Description").fill("Only this");

  const sent = page.waitForRequest((req) => req.method() === "PATCH");
  await dialog(page).getByRole("button", { name: "Save" }).click();

  expect((await sent).postDataJSON()).toEqual({ description: "Only this" });
});

test("closing a card asks before unsaved text is thrown away", async ({ page }) => {
  await board(page, "Draft");
  await card(page, "Draft").click();
  await dialog(page).getByLabel("Title").fill("Changed");
  const questions: string[] = [];
  page.on("dialog", (question) => {
    questions.push(question.message());
    void question.dismiss();
  });

  await dialog(page).getByRole("button", { name: "Close" }).click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await page.goBack();

  await expect(dialog(page).getByLabel("Title")).toHaveValue("Changed");
  await expect.poll(() => questions.length).toBe(5);
  await expect(page).toHaveURL(/\/boards\/\d+$/);

  page.removeAllListeners("dialog");
  page.on("dialog", (question) => question.accept());
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect(card(page, "Draft")).toBeVisible();
});

test("a card without changes closes without a question", async ({ page }) => {
  await board(page, "Draft");
  page.on("dialog", () => {
    throw new Error("asked without unsaved text");
  });
  await card(page, "Draft").click();
  await dialog(page).getByLabel("Title").fill("Changed");
  await dialog(page).getByLabel("Title").fill("Draft");
  await page.keyboard.press("Escape");

  await expect(dialog(page)).toBeHidden();
});

test("unsaved text survives an expired login", async ({ page, context }) => {
  const me = await board(page, "Draft");
  await card(page, "Draft").click();
  await dialog(page).getByLabel("Description").fill("Hours of work");
  await context.clearCookies();

  await dialog(page).getByRole("button", { name: "Save" }).click();
  const login = page.getByRole("dialog", { name: "Your login has ended" });
  await login.getByLabel("Email").fill(me.email);
  await login.getByLabel("Password").fill("correct horse");
  await login.getByRole("button", { name: "Log in" }).click();

  await expect(login).toBeHidden();
  await expect(dialog(page).getByLabel("Description")).toHaveValue("Hours of work");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();
  await page.reload();
  await card(page, "Draft").click();
  await expect(dialog(page).getByLabel("Description")).toHaveValue("Hours of work");
});

test("another member logging in over an expired login does not get the unsaved text", async ({ page, context }) => {
  await board(page, "Plan");
  const other = await context.browser()!.newContext({ baseURL: new URL(page.url()).origin });
  const them = await signUp(await other.newPage(), "Eve");
  await other.close();
  await page.getByRole("button", { name: /^Members/ }).click();
  await page.getByLabel("Email to invite").fill(them.email);
  await page.getByRole("button", { name: "Invite" }).click();
  await page.getByRole("dialog", { name: "Members" }).getByRole("button", { name: "Close" }).click();
  await card(page, "Plan").click();
  await dialog(page).getByLabel("Description").fill("Private");
  await context.clearCookies();
  await dialog(page).getByRole("button", { name: "Save" }).click();

  const login = page.getByRole("dialog", { name: "Your login has ended" });
  await login.getByLabel("Email").fill(them.email);
  await login.getByLabel("Password").fill("correct horse");
  await login.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByRole("heading", { name: "My boards" })).toBeVisible();
  await expect(dialog(page)).toBeHidden();
});

test.describe("overdue", () => {
  // 23:30 on 1 March in UTC is already 2 March in Tokyo.
  const now = new Date("2030-03-01T23:30:00Z");

  for (const [timezoneId, overdue] of [
    ["Europe/London", false],
    ["Asia/Tokyo", true],
  ] as const) {
    test.describe(timezoneId, () => {
      test.use({ timezoneId });

      test(`a card due on 1 March is ${overdue ? "" : "not "}overdue, also in Done`, async ({ page }) => {
        await page.clock.setFixedTime(now);
        await board(page);
        await addCard(page, "Done", "Report");
        await card(page, "Report").click();
        await dialog(page).getByLabel("Due date").fill("2030-03-01");
        await dialog(page).getByRole("button", { name: "Save" }).click();

        await expect(card(page, "Report")).toContainText("2030");
        await expect(card(page, "Report").getByText("Overdue")).toBeVisible({ visible: overdue });
      });
    });
  }
});

test("a card is dragged to another place in its list", async ({ page }) => {
  await board(page, "one", "two", "three");

  const moved = page.waitForResponse((res) => res.url().endsWith("/move"));
  await drag(page, card(page, "three"), card(page, "one"));
  await moved;
  await page.reload();

  await expect(titles(page, "To do")).toHaveText(["three", "one", "two"]);
});

test("a card is dragged between two cards of another list", async ({ page }) => {
  await board(page, "mover");
  await addCard(page, "Done", "first");
  await addCard(page, "Done", "second");

  const moved = page.waitForResponse((res) => res.url().endsWith("/move"));
  await drag(page, card(page, "mover"), card(page, "second"));
  await moved;
  await page.reload();

  await expect(titles(page, "Done")).toHaveText(["first", "mover", "second"]);
});

test("the keyboard opens a card with Enter and moves it with Space and the arrows", async ({ page }) => {
  await board(page, "one", "two");

  await card(page, "one").press("Enter");
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press("Escape");

  await card(page, "one").focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(300);
  const moved = page.waitForResponse((res) => res.url().endsWith("/move"));
  await page.keyboard.press("Space");
  await moved;
  await page.reload();

  await expect(titles(page, "To do")).toHaveText(["two", "one"]);
});

test("lists are reordered with Move left and Move right, renamed, and deleted after a question", async ({ page }) => {
  await board(page, "one");
  const names = page.getByRole("region").getByRole("heading");

  await list(page, "Done").getByRole("button", { name: "Move left" }).click();
  await expect(names).toHaveText(["Done", "To do"]);
  await list(page, "Done").getByRole("button", { name: "Move right" }).click();
  await expect(names).toHaveText(["To do", "Done"]);

  await list(page, "Done").getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Name of the list").fill("Shipped");
  await page.getByLabel("Name of the list").press("Enter");
  await expect(names).toHaveText(["To do", "Shipped"]);

  page.once("dialog", (question) => question.dismiss());
  await list(page, "To do").getByRole("button", { name: "Delete" }).click();
  await expect(card(page, "one")).toBeVisible();
  page.once("dialog", (question) => question.accept());
  await list(page, "To do").getByRole("button", { name: "Delete" }).click();
  await expect(names).toHaveText(["Shipped"]);
});

test("a card is deleted after a question", async ({ page }) => {
  await board(page, "one");
  await card(page, "one").click();

  page.once("dialog", (question) => question.dismiss());
  await dialog(page).getByRole("button", { name: "Delete card" }).click();
  await expect(dialog(page)).toBeVisible();
  page.once("dialog", (question) => question.accept());
  await dialog(page).getByRole("button", { name: "Delete card" }).click();

  await expect(card(page, "one")).toBeHidden();
  await page.reload();
  await expect(list(page, "To do")).toBeVisible();
  await expect(card(page, "one")).toBeHidden();
});

test("when someone else has deleted the card, the app says so and reloads the board", async ({ page, context }) => {
  await board(page, "one");
  const second = await context.newPage();
  await second.goto(page.url());
  await card(second, "one").click();
  await card(page, "one").click();
  page.once("dialog", (question) => question.accept());
  await dialog(page).getByRole("button", { name: "Delete card" }).click();
  await expect(card(page, "one")).toBeHidden();

  await dialog(second).getByLabel("Title").fill("too late");
  await dialog(second).getByRole("button", { name: "Save" }).click();

  await expect(second.getByText("already deleted")).toBeVisible();
  await expect(dialog(second)).toBeHidden();
  await expect(card(second, "one")).toBeHidden();
});

test("a card deleted while your login had ended is reported when you are back", async ({ page, context }) => {
  const me = await board(page, "one");
  await card(page, "one").click();
  await dialog(page).getByLabel("Title").fill("mine");
  const elsewhere = await context.browser()!.newContext({ baseURL: new URL(page.url()).origin });
  await elsewhere.addCookies(await context.cookies());
  const second = await elsewhere.newPage();
  await second.goto(page.url());
  await card(second, "one").click();
  second.once("dialog", (question) => question.accept());
  await dialog(second).getByRole("button", { name: "Delete card" }).click();
  await expect(card(second, "one")).toBeHidden();
  await elsewhere.close();
  await context.clearCookies();
  await dialog(page).getByRole("button", { name: "Save" }).click();

  const login = page.getByRole("dialog", { name: "Your login has ended" });
  await login.getByLabel("Email").fill(me.email);
  await login.getByLabel("Password").fill("correct horse");
  await login.getByRole("button", { name: "Log in" }).click();

  await expect(page.getByText("already deleted")).toBeVisible();
  await expect(dialog(page)).toBeHidden();
});

test("nothing typed while a card is being saved is thrown away", async ({ page }) => {
  await board(page, "Draft");
  await card(page, "Draft").click();
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/cards/*", async (route) => {
    await held;
    await route.continue();
  });
  await dialog(page).getByLabel("Title").fill("Saved");
  await dialog(page).getByRole("button", { name: "Save" }).click();

  // The fields wait for the answer, so nothing can be typed that saving would not send.
  for (const field of ["Title", "Description", "Due date", "Assigned to"]) {
    await expect(dialog(page).getByLabel(field)).toBeDisabled();
  }
  answer();

  await expect(dialog(page)).toBeHidden();
  await expect(card(page, "Saved")).toBeVisible();
});
