import { addCard, addList, card, createBoard, drag, expect, list, signUp, test } from "./app.js";

test("a card dragged to another list is found there after a reload", async ({ page }) => {
  await signUp(page);
  await createBoard(page);
  await addList(page, "To do");
  await addList(page, "Done");
  await addCard(page, "To do", "Write the story");

  const moved = page.waitForResponse((res) => res.url().endsWith("/move"));
  await drag(page, card(page, "Write the story"), list(page, "Done"));
  await moved;
  await page.reload();

  await expect(card(list(page, "Done"), "Write the story")).toBeVisible();
  await expect(card(list(page, "To do"), "Write the story")).toBeHidden();
});
