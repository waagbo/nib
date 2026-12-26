import { expect, newEmail, test } from "./support.js";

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
});
