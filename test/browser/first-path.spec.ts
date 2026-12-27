import { card, cards, drag, expect, handle, list, moveAnswered, newEmail, openBoard, pointIn, test } from "./support.js";

test("a user signs up, creates a board, adds lists and a card, drags it, and finds it after a reload", async ({
  page,
}) => {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Ada");
  await page.getByLabel("Email", { exact: true }).fill(newEmail());
  await page.getByLabel("Password").fill("correct horse");
  await page.getByRole("button", { name: "Sign up" }).click();

  await expect(page.getByText("No boards yet")).toBeVisible();
  await page.getByLabel("New board name").fill("Launch");
  await page.getByRole("button", { name: "Create board" }).click();

  await expect(page.getByRole("heading", { name: "Launch" })).toBeVisible();
  await expect(page.getByText("No lists yet")).toBeVisible();
  for (const name of ["To do", "Done"]) {
    await page.getByLabel("New list name").fill(name);
    await page.getByRole("button", { name: "Add list" }).click();
    await expect(list(page, name)).toContainText("No cards yet");
    await expect(page.getByLabel("New list name")).toHaveValue("");
  }
  await page.getByLabel("New card in To do").fill("Write the copy");
  await page.getByLabel("New card in To do").press("Enter");
  await expect(cards(page, "To do")).toHaveText(["Write the copy"]);
  await expect(page.getByLabel("New card in To do")).toHaveValue("");

  // Lists stand side by side.
  const [first, second] = [await list(page, "To do").boundingBox(), await list(page, "Done").boundingBox()];
  expect(second!.y).toBe(first!.y);
  expect(second!.x).toBeGreaterThan(first!.x + first!.width);

  const saved = moveAnswered(page);
  await drag(page, card(page, "Write the copy"), list(page, "Done"));
  await expect(cards(page, "Done")).toHaveText(["Write the copy"]);
  expect((await saved).status()).toBe(200);

  await page.reload();
  await expect(cards(page, "Done")).toHaveText(["Write the copy"]);
  await expect(cards(page, "To do")).toHaveCount(0);

  await page.getByRole("link", { name: "My boards" }).click();
  await expect(page.getByRole("link", { name: "Launch" })).toBeVisible();
});

test("a card dragged within its list keeps its new place after a reload", async ({ page }) => {
  await openBoard(page, { "To do": ["one", "two", "three"] });

  const saved = moveAnswered(page);
  await drag(page, card(page, "three"), card(page, "one"));
  await expect(cards(page, "To do")).toHaveText(["three", "one", "two"]);
  await saved;

  await page.reload();
  await expect(cards(page, "To do")).toHaveText(["three", "one", "two"]);
});

test("a card dragged onto a card of another list takes its place", async ({ page }) => {
  await openBoard(page, { "To do": ["one"], Done: ["x", "y"] });

  const saved = moveAnswered(page);
  await drag(page, card(page, "one"), card(page, "y"));
  await saved;

  await page.reload();
  await expect(cards(page, "Done")).toHaveText(["x", "one", "y"]);
});

test("a card can be moved with the keyboard", async ({ page }) => {
  await openBoard(page, { "To do": ["one", "two"], Done: [] });
  const status = page.getByRole("status");
  const pickUp = async () => {
    await handle(page, "one").focus();
    await page.keyboard.press("Space");
    await expect(status).toContainText("one is at place");
    // dnd-kit starts to listen for the arrow keys in a timer of its own. A timer
    // set after that one fires after it.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)));
  };
  const drop = async () => {
    const saved = moveAnswered(page);
    await page.keyboard.press("Space");
    expect((await saved).status()).toBe(200);
  };

  await pickUp();
  await page.keyboard.press("ArrowDown");
  await expect(status).toContainText("one is at place 2 of 2 in To do");
  await drop();
  await page.reload();
  await expect(cards(page, "To do")).toHaveText(["two", "one"]);

  await pickUp();
  await page.keyboard.press("ArrowRight");
  await expect(status).toContainText("in Done");
  await drop();
  await page.reload();
  await expect(cards(page, "Done")).toHaveText(["one"]);
});

test("on a phone, press and hold drags a card", async ({ page, isMobile }) => {
  test.skip(!isMobile, "needs a touch screen");
  await openBoard(page, { "To do": ["one", "two"] });
  const centre = async (title: string) => {
    const box = (await card(page, title).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await centre("one");
  const to = await centre("two");
  const touch = await page.context().newCDPSession(page);
  const send = (type: string, points: object[]) =>
    touch.send("Input.dispatchTouchEvent", { type: type as "touchStart", touchPoints: points as [] });

  await send("touchStart", [from]);
  // The hold that tells a drag from a swipe.
  await expect(handle(page, "one")).toHaveClass(/dragging/);
  for (let step = 1; step <= 10; step++) {
    await send("touchMove", [{ x: from.x, y: from.y + ((to.y - from.y) * step) / 10 }]);
  }
  await expect(page.getByRole("status")).toContainText("one is at place 2 of 2 in To do");
  const saved = moveAnswered(page);
  await send("touchEnd", []);
  await saved;

  await page.reload();
  await expect(cards(page, "To do")).toHaveText(["two", "one"]);
  // The press that drags is not also a tap that opens.
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a card dropped in the gap between two cards lands there, not at the end", async ({ page }) => {
  await openBoard(page, { "To do": ["one", "two", "three", "four"] });
  const from = await pointIn(page, card(page, "four"));
  const one = (await card(page, "one").boundingBox())!;
  const two = (await card(page, "two").boundingBox())!;

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const saved = moveAnswered(page);
  await page.mouse.move(from.x, (one.y + one.height + two.y) / 2, { steps: 15 });
  await page.mouse.up();
  await saved;

  await page.reload();
  await expect(cards(page, "To do")).not.toHaveText(["one", "two", "three", "four"]);
  await expect(cards(page, "To do").last()).toHaveText("three");
});
