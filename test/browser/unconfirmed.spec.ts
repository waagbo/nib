import { card, cards, drag, expect, hold, list, newEmail, openBoard, test } from "./support.js";

/** The server does what is asked, and the browser never hears. */
const loseReply = async (route: import("@playwright/test").Route) => {
  await route.fetch();
  await route.abort();
};

test("a move whose reply is lost is not said to be undone, and the screen shows what was saved", async ({ page }) => {
  await openBoard(page, { "To do": ["one"], Done: [] });
  await page.route("**/api/cards/*/move", loseReply);

  await drag(page, card(page, "one"), list(page, "Done"));

  await expect(page.getByRole("alert")).toContainText('The move of "one" may or may not have been saved.');
  await expect(page.getByRole("alert")).not.toContainText("back");
  await expect(cards(page, "Done")).toHaveText(["one"]);
});

test("the same for a server that says it does not know", async ({ page }) => {
  await openBoard(page, { "To do": ["one"], Done: [] });
  await page.route("**/api/cards/*/move", (route) =>
    route.fulfill({ status: 503, json: { error: "The database did not confirm the change.", maybeSaved: true } }),
  );

  await drag(page, card(page, "one"), list(page, "Done"));

  await expect(page.getByRole("alert")).toContainText("may or may not have been saved. The database did not confirm");
  await expect(cards(page, "To do")).toHaveText(["one"]);
});

test("a new card whose reply is lost may have been saved: it shows, and the text stays", async ({ page }) => {
  await openBoard(page, { "To do": [] });
  await page.route("**/api/lists/*/cards", loseReply);

  await page.getByLabel("New card in To do").fill("Once only");
  await page.getByRole("button", { name: "Add card" }).click();

  await expect(page.getByRole("alert")).toContainText("It may have been saved. Check before you try again.");
  await expect(cards(page, "To do")).toHaveText(["Once only"]);
  await expect(page.getByLabel("New card in To do")).toHaveValue("Once only");
});

test("a sign-up whose reply is lost says that the account may exist", async ({ page }) => {
  await page.route("**/api/signup", loseReply);
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Ada");
  await page.getByLabel("Email", { exact: true }).fill(newEmail());
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Sign up" }).click();

  await expect(page.getByRole("alert")).toContainText("Your account may have been created.");
});

test("a request without an answer is given up after 20 seconds", async ({ page }) => {
  await page.clock.install();
  await openBoard(page, { "To do": [] });
  const save = await hold(page, "**/api/lists/*/cards", "POST");
  await page.clock.pauseAt(Date.now() + 60_000);

  await page.getByLabel("New card in To do").fill("slow");
  await page.getByLabel("New card in To do").press("Enter");
  await save.next();
  await page.clock.runFor(19_999);
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await page.clock.runFor(1);

  await expect(page.getByRole("alert")).toContainText("It may have been saved.");
  await expect(page.getByRole("alert")).toContainText("Cannot reach the server.");
});
