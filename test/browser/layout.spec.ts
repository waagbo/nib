import { expect, newEmail, test, unavailable } from "./support.js";

const long = "Pneumonoultramicroscopicsilicovolcanoconiosis_without_any_place_to_break_it";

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
