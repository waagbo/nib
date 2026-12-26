import { expect, test, type Page } from "@playwright/test";
import { overflow, signUp } from "../support/browser.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());

const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const noBoards = (page: Page) => page.getByText("You have no boards yet");

async function createBoard(page: Page, name: string) {
  await page.getByLabel("New board name").fill(name);
  await page.getByRole("button", { name: "Create board" }).click();
  await expect(heading(page, name)).toBeVisible();
}

test("a User creates a Board, opens it again, renames it and deletes it", async ({ page }) => {
  await signUp(page, server.url, "ada@example.com");
  await expect(noBoards(page)).toBeVisible();

  await createBoard(page, "Engine");
  await expect(page).toHaveURL(/\/boards\/\d+$/);
  await page.reload();
  await expect(heading(page, "Engine")).toBeVisible();

  await page.getByRole("link", { name: "Taskboard" }).click();
  await page.getByRole("link", { name: "Engine" }).click();

  await page.getByRole("button", { name: "Rename" }).click();
  await page.getByLabel("Board name").fill(" ");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a name for the board");
  await page.getByLabel("Board name").fill("Difference engine");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(heading(page, "Difference engine")).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
  await page.reload();
  await expect(heading(page, "Difference engine")).toBeVisible();

  // Declining the confirmation keeps the Board.
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Delete board" }).click();
  await page.reload();
  await expect(heading(page, "Difference engine")).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete board" }).click();
  await expect(heading(page, "My boards")).toBeVisible();
  await expect(noBoards(page)).toBeVisible();
});

test("a Member who is not the Owner can rename a Board but is not offered to delete it", async ({ page, browser }) => {
  await signUp(page, server.url, "owner@example.com");
  await createBoard(page, "Shared");
  const boardId = Number(page.url().split("/").pop());

  const other = await (await browser.newContext()).newPage();
  await signUp(other, server.url, "grace@example.com", "Grace Hopper");
  await expect(noBoards(other)).toBeVisible();
  const me = await (await other.request.get(`${server.url}/api/me`)).json();
  await server.addMember(boardId, me.id);
  await other.reload();
  await other.getByRole("link", { name: "Shared" }).click();

  await expect(other.getByRole("button", { name: "Rename" })).toBeVisible();
  await expect(other.getByRole("button", { name: "Delete board" })).toBeHidden();
  await other.context().close();
});

test("the address of a Board that is not the User's leads to My boards", async ({ page }) => {
  await signUp(page, server.url, "mallory@example.com");
  await expect(heading(page, "My boards")).toBeVisible();

  await page.goto(`${server.url}/boards/999999`);

  await expect(page.getByRole("alert")).toHaveText("Board not found");
  await expect(heading(page, "My boards")).toBeVisible();
  await expect(page).toHaveURL(`${server.url}/`);
});

test("Back and Forward move between My boards and a Board", async ({ page }) => {
  await signUp(page, server.url, "katherine@example.com");
  await createBoard(page, "Orbit");

  await page.goBack();
  await expect(heading(page, "My boards")).toBeVisible();
  await page.goForward();
  await expect(heading(page, "Orbit")).toBeVisible();
});

test("Boards with long names fit a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await signUp(page, server.url, "dorothy@example.com");

  await createBoard(page, "Averyveryveryveryveryveryveryveryveryverylongboardname");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Rename" }).click();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "Taskboard" }).click();
  await expect(heading(page, "My boards")).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
