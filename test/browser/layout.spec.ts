import { expect, long, newEmail, openBoard, test, unavailable } from "./support.js";

test("long words do not make a page wider than the window", async ({ page }) => {
  const post = async (path: string, data: object) => (await page.request.post(path, { data })).json();
  await page.goto("/");
  await post("/api/signup", { name: long, email: newEmail(), password: "correct horse" });
  const board = await post("/api/boards", { name: long });
  const list = await post(`/api/boards/${board.id}/lists`, { name: long });
  await post(`/api/lists/${list.id}/cards`, { title: long });

  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.goto("/");
  await expect(page.getByRole("link", { name: long })).toBeVisible();
  expect(await overflow()).toBe(0);
  await page.goto(`/boards/${board.id}`);
  await expect(page.getByRole("heading", { name: long, level: 1 })).toBeVisible();
  expect(await overflow()).toBe(0);

  const fits = async () => expect(await overflow()).toBe(0);
  await page.getByRole("button", { name: "Rename board" }).click();
  await fits();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Rename list" }).click();
  await fits();
  await page.getByRole("button", { name: "Cancel" }).click();

  // Messages that name long things.
  await page.route("**/api/lists/*", (route) => route.fulfill(unavailable));
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete list" }).click();
  await expect(page.getByRole("alert")).toContainText("Could not delete");
  await fits();
  await page.getByLabel(`New card in ${long}`).fill(long);
  await page.request.delete(`/api/boards/${board.id}`);
  await page.getByRole("button", { name: "Add card" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "not saved" })).toBeVisible();
  await fits();
});

test("a card with long words and a long description fits 375px, open and closed", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  const post = async (path: string, data: object) => (await page.request.post(path, { data })).json();
  await page.goto("/");
  await post("/api/signup", { name: long, email: newEmail(), password: "correct horse" });
  const board = await post("/api/boards", { name: "Project" });
  const list = await post(`/api/boards/${board.id}/lists`, { name: long });
  await post(`/api/lists/${list.id}/cards`, {
    title: long,
    description: `${long}${long}\n${"many words ".repeat(500)}`,
    dueDate: "2000-01-01",
  });
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  };

  await page.goto(`/boards/${board.id}`);
  await expect(page.getByText("Overdue")).toBeVisible();
  await fits();
  await page.getByRole("button", { name: `Open card ${long}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await fits();
  // Nothing inside the window is wider than it either.
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);

  // Messages that name the card or quote what was typed.
  await dialog.getByLabel("Description", { exact: true }).fill(long + long);
  page.on("dialog", (asked) => void asked.accept());
  await page.route("**/api/cards/*", (route) => route.fulfill(unavailable));
  await dialog.getByRole("button", { name: "Delete card" }).click();
  await expect(page.getByRole("alert")).toContainText("Could not delete");
  await fits();
  await page.unroute("**/api/cards/*");
  await page.request.delete(`/api/boards/${board.id}`);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Board not found.")).toBeVisible();
  await fits();
  await page.getByRole("link", { name: "Back to my boards" }).click();
  await expect(page.getByRole("alert")).toContainText("not saved");
  await fits();
});

test("the shade behind a card reaches the foot of the window", async ({ page }) => {
  await openBoard(page, { "To do": ["one"] });
  await page.getByRole("button", { name: "Open card one" }).click();

  const gap = () =>
    page.locator(".card-overlay").evaluate((shade) => window.innerHeight - shade.getBoundingClientRect().bottom);
  // What is left is the padding of the page.
  await expect.poll(gap).toBeLessThanOrEqual(16);
});

test("no grey text in a field of a board is cut off", async ({ page }) => {
  await openBoard(page, { "To do": [], "A list with a rather long name": [] });

  const cut = () =>
    page.locator("input[placeholder]").evaluateAll((inputs: HTMLInputElement[]) => {
      const draw = document.createElement("canvas").getContext("2d")!;
      return inputs
        .filter((input) => input.checkVisibility())
        .filter((input) => {
          const style = getComputedStyle(input);
          draw.font = style.font;
          const room = input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return draw.measureText(input.placeholder).width > room;
        })
        .map((input) => input.placeholder);
    });
  await expect(page.getByLabel("New card in To do")).toBeVisible();
  expect(await cut()).toEqual([]);
});

