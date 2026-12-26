import { expect, test, type Browser, type Page } from "@playwright/test";
import { addMember, createBoard, members, overflow, signUp } from "../support/browser.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
test.beforeAll(async () => {
  server = await startTestServer();
});
test.afterAll(() => server?.close());

const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true });
const row = (page: Page, name: string) => members(page).getByRole("listitem").filter({ hasText: name });

/** A second browser, logged in as a new User. */
async function otherUser(browser: Browser, email: string, name: string) {
  const page = await (await browser.newContext()).newPage();
  await signUp(page, server.url, email, name);
  await expect(heading(page, "My boards")).toBeVisible();
  return page;
}

test("a Member adds another by email, and is told when that cannot be done", async ({ page }) => {
  await signUp(page, server.url, "ada@example.com");
  await createBoard(page, "Engine");
  await expect(members(page).getByRole("listitem")).toHaveCount(1);
  await expect(row(page, "Ada Lovelace")).toContainText("ada@example.com");
  await expect(row(page, "Ada Lovelace")).toContainText("Owner");

  await addMember(page, "alan@example.com");
  await expect(page.getByRole("alert")).toHaveText("No user with that email");
  await addMember(page, "ADA@example.com");
  await expect(page.getByRole("alert")).toHaveText("That user is already a member");

  await (await otherUser(page.context().browser()!, "alan@example.com", "Alan Turing")).context().close();
  await addMember(page, "alan@example.com");
  await expect(row(page, "Alan Turing")).toBeVisible();
  await expect(page.getByRole("alert")).toBeHidden();
  await expect(page.getByLabel("Add a member by email")).toHaveValue("");
  await page.reload();
  await expect(row(page, "Alan Turing")).toBeVisible();
});

test("the Owner removes a Member after confirming", async ({ page, browser }) => {
  await signUp(page, server.url, "owner@example.com");
  await createBoard(page, "Removal");
  const grace = await otherUser(browser, "grace@example.com", "Grace Hopper");
  await addMember(page, "grace@example.com");
  // The Owner cannot leave or be removed, so neither is offered.
  await expect(row(page, "Ada Lovelace").getByRole("button")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Leave board" })).toBeHidden();

  const remove = page.getByRole("button", { name: "Remove Grace Hopper" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await remove.click();
  await page.reload();
  await expect(row(page, "Grace Hopper")).toBeVisible();

  page.once("dialog", (dialog) => dialog.accept());
  await remove.click();
  await expect(members(page).getByRole("listitem")).toHaveCount(1);
  await grace.reload();
  await expect(grace.getByText("You have no boards yet")).toBeVisible();
  await grace.context().close();
});

test("a Member leaves after confirming and lands on My boards", async ({ page, browser }) => {
  const grace = await otherUser(browser, "leaver@example.com", "Grace Hopper");
  await signUp(page, server.url, "stays@example.com");
  await createBoard(page, "Departure");
  await addMember(page, "leaver@example.com");
  await expect(row(page, "Grace Hopper")).toBeVisible();
  await grace.reload();
  await grace.getByRole("link", { name: "Departure" }).click();
  await expect(grace.getByRole("button", { name: /^Remove / })).toHaveCount(0);
  const address = grace.url();

  grace.once("dialog", (dialog) => dialog.dismiss());
  await grace.getByRole("button", { name: "Leave board" }).click();
  await grace.reload();
  await expect(heading(grace, "Departure")).toBeVisible();

  grace.once("dialog", (dialog) => dialog.accept());
  await grace.getByRole("button", { name: "Leave board" }).click();
  await expect(heading(grace, "My boards")).toBeVisible();
  await expect(grace.getByText("You have no boards yet")).toBeVisible();
  await grace.goto(address);
  await expect(grace.getByRole("alert")).toHaveText("Board not found");
  await grace.context().close();
});

test("Members with long names and emails fit a phone", async ({ page, browser }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const long = "averyveryveryveryveryveryveryveryverylongname";
  const other = await otherUser(browser, `${long}@example.com`, long);
  await other.context().close();
  await signUp(page, server.url, "phone@example.com");
  await createBoard(page, "Small");

  await addMember(page, `${long}@example.com`);

  await expect(page.getByRole("button", { name: `Remove ${long}` })).toBeInViewport();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});
