import { expect, test, type Locator, type Page } from '@playwright/test';
import { addCard, addList, boardWithTwoLists, cards, list, listsSaved, moved, newEmail, signUp } from './board-page.js';
import { centre, pickUp, swipe } from './touch.js';

const size = { width: 360, height: 640 };
const phone = { viewport: size, hasTouch: true, isMobile: true };
test.use(phone);

const listNames = (page: Page) => page.getByRole('heading', { level: 2 });
const lists = (page: Page) => page.locator('[class*="_lists_"]');
const height = async (locator: Locator) => (await locator.boundingBox())!.height;
/** What a finger takes hold of to drag a list. */
const handle = (page: Page) => listNames(page).first().locator('..');
/** Whether the board scrolls as one page, as on a phone, and not inside the lists. */
const pageScrolls = (page: Page) => page.evaluate(() => document.documentElement.scrollHeight > innerHeight);
const scrolled = (page: Page) =>
  lists(page).evaluate((element) => ({ down: scrollY, across: element.scrollLeft }));
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).tap();
const confirm = (page: Page) => page.getByRole('dialog', { name: /^Delete / }).getByRole('button', { name: 'Delete' }).tap();

/** Holds a finger near the right edge until the target has scrolled into reach. */
async function reach(page: Page, held: Awaited<ReturnType<typeof pickUp>>, target: Locator, y: number) {
  await held.move({ x: size.width - 8, y });
  await expect.poll(async () => (await centre(target)).x, { timeout: 10_000, intervals: [20] }).toBeLessThan(size.width - 40);
  // Drawn back from the edge, or it would scroll on past.
  await held.move({ x: size.width / 2, y }, 2);
}

test('the page does not spill sideways, and the header stays on one line', async ({ page }) => {
  await boardWithTwoLists(page);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
  const header = (await page.getByRole('banner').boundingBox())!;
  expect(header.height).toBeLessThan(75);
  // The next list shows at the edge, as a sign that there is more.
  expect((await list(page, 'Done').boundingBox())!.x).toBeLessThan(size.width - 16);
});

test('the narrowest phones keep the header on one line and show the next list', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await boardWithTwoLists(page);

  expect(await height(page.getByRole('banner'))).toBeLessThan(75);
  expect((await list(page, 'Done').boundingBox())!.x).toBeLessThan(320 - 16);
});

test('buttons and list names are big enough for a finger, and holding them selects nothing', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');

  for (const button of await page.getByRole('button').all()) expect(await height(button)).toBeGreaterThanOrEqual(44);
  expect(await height(handle(page))).toBeGreaterThanOrEqual(44);
  await expect(handle(page)).toHaveCSS('user-select', 'none');
  await expect(cards(page, 'To do').getByRole('button')).toHaveCSS('user-select', 'none');
});

// The last width and height that get the phone layout, and the first that do not.
for (const [width, tall, asPhone] of [
  [640, 800, true],
  [641, 800, false],
  [900, 480, true],
  [900, 481, false],
] as const) {
  test(`a touch screen of ${width} by ${tall} ${asPhone ? 'scrolls as one page' : 'scrolls inside the lists'}`, async ({ page }) => {
    await page.setViewportSize({ width, height: tall });
    await boardWithTwoLists(page);
    for (let i = 1; i <= 12; i++) await addCard(page, 'To do', `Card ${i}`);

    expect(await pageScrolls(page)).toBe(asPhone);
  });
}

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1000, height: 440 }, hasTouch: false, isMobile: false });

  test('a short window keeps its sideways scrollbar in sight, and its small controls', async ({ page }) => {
    await boardWithTwoLists(page);
    for (let i = 1; i <= 12; i++) await addCard(page, 'To do', `Card ${i}`);

    expect(await pageScrolls(page)).toBe(false);
    expect(await height(page.getByRole('button', { name: 'Rename list To do' }))).toBeLessThan(44);
  });
});

test('the lists scroll up to take the whole screen', async ({ page }) => {
  await boardWithTwoLists(page);
  for (let i = 1; i <= 12; i++) await addCard(page, 'To do', `Card ${i}`);
  await page.evaluate(() => scrollTo(0, 0));

  await swipe(page, { x: 100, y: 600 }, { x: 100, y: 100 });

  // The title and the members have gone, and the lists reach the top.
  await expect.poll(async () => (await list(page, 'To do').boundingBox())!.y).toBeLessThan(20);
});

test('a swipe over a card or a list name scrolls, and picks nothing up', async ({ page }) => {
  await boardWithTwoLists(page);
  for (let i = 1; i <= 8; i++) await addCard(page, 'To do', `Card ${i}`);
  await page.evaluate(() => scrollTo(0, 0));

  const name = await centre(listNames(page).first());
  await swipe(page, name, { x: name.x, y: name.y - 200 });
  await expect.poll(async () => (await scrolled(page)).down).toBeGreaterThan(50);

  const card = await centre(cards(page, 'To do').nth(3));
  await swipe(page, { x: 300, y: card.y }, { x: 40, y: card.y });
  await expect.poll(async () => (await scrolled(page)).across).toBeGreaterThan(50);

  await expect(cards(page, 'To do')).toHaveText([1, 2, 3, 4, 5, 6, 7, 8].map((i) => `Card ${i}`));
  await expect(listNames(page)).toHaveText(['To do', 'Done']);
});

test('a card is dragged by touch to another list, and stays there', async ({ page }) => {
  await boardWithTwoLists(page);
  await addList(page, 'Later');
  await addCard(page, 'To do', 'Write notes');
  await lists(page).evaluate((element) => element.scrollTo(0, 0));
  const target = list(page, 'Later').getByRole('list');

  const saved = moved(page);
  const held = await pickUp(page, cards(page, 'To do').first());
  const y = (await centre(cards(page, 'To do').first())).y;
  await reach(page, held, target, y);
  await held.move({ x: (await centre(target)).x, y }, 2);
  await page.waitForTimeout(300);
  await held.lift();
  await saved;
  await page.reload();

  await expect(cards(page, 'Later')).toHaveText(['Write notes']);
});

test('a card dragged to the bottom of the screen scrolls a long list', async ({ page }) => {
  await boardWithTwoLists(page);
  for (let i = 1; i <= 12; i++) await addCard(page, 'To do', `Card ${i}`);
  await page.evaluate(() => scrollTo(0, 0));
  const last = cards(page, 'To do').filter({ hasText: 'Card 12' });

  const saved = moved(page);
  const held = await pickUp(page, cards(page, 'To do').first());
  const x = (await centre(last)).x;
  await held.move({ x, y: size.height - 8 });
  await expect.poll(async () => (await centre(last)).y, { timeout: 10_000 }).toBeLessThan(size.height - 150);
  await held.move(await centre(last));
  await page.waitForTimeout(300);
  await held.lift();
  await saved;
  await page.reload();

  await expect(cards(page, 'To do').first()).toHaveText('Card 2');
  expect((await cards(page, 'To do').allTextContents()).indexOf('Card 1')).toBeGreaterThan(8);
});

test('a list is dragged by its name by touch, and stays moved', async ({ page }) => {
  await boardWithTwoLists(page);

  const saved = listsSaved(page);
  const held = await pickUp(page, listNames(page).first());
  const { y } = await centre(listNames(page).first());
  await reach(page, held, list(page, 'Done'), y);
  await page.waitForTimeout(400);
  await held.lift();
  await saved;
  await page.reload();

  await expect(listNames(page)).toHaveText(['Done', 'To do']);
});

test('a failed change says so where it can be seen, however far down', async ({ page }) => {
  await boardWithTwoLists(page);
  for (let i = 1; i <= 12; i++) await addCard(page, 'To do', `Card ${i}`);
  await page.route('**/api/lists/*/cards', (route) => route.abort());

  const input = list(page, 'To do').getByLabel('Card title');
  await input.fill('One more');
  await input.press('Enter');

  await expect(page.getByRole('alert')).toBeInViewport();
});

test('cards are added, edited and deleted by tapping', async ({ page }) => {
  await boardWithTwoLists(page);
  await addCard(page, 'To do', 'Write notes');

  await cards(page, 'To do').getByText('Write notes').tap();
  const dialog = page.getByRole('dialog', { name: 'Card' });
  await dialog.getByLabel('Title').fill('Write the notes');
  await dialog.getByLabel('Due date').fill('2030-03-01');
  await dialog.getByLabel('Description').fill('For the spring');
  await dialog.getByLabel('Assignee').selectOption({ index: 1 });
  await dialog.getByRole('button', { name: 'Save' }).tap();
  await expect(cards(page, 'To do')).toContainText(['Write the notes']);

  await expect(cards(page, 'To do')).toContainText(['Ada']);

  await cards(page, 'To do').getByText('Write the notes').tap();
  await expect(dialog.getByLabel('Description')).toHaveValue('For the spring');
  await dialog.getByRole('button', { name: 'Delete card' }).tap();
  await confirm(page);
  await expect(cards(page, 'To do')).toHaveCount(0);
});

test('lists and the board are renamed and deleted by tapping', async ({ page }) => {
  await boardWithTwoLists(page);

  await press(page, 'Rename board');
  await page.getByLabel('Board name').fill('Launch');
  await press(page, 'Save');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Launch');

  await press(page, 'Rename list To do');
  await page.getByLabel('Name of list To do').fill('Doing');
  await press(page, 'Save');
  await expect(listNames(page)).toHaveText(['Doing', 'Done']);

  await press(page, 'Rename list Done');
  await press(page, 'Cancel');
  await press(page, 'Delete list Doing');
  await press(page, 'Cancel');
  await expect(listNames(page)).toHaveText(['Doing', 'Done']);
  await press(page, 'Delete list Doing');
  await confirm(page);
  await expect(listNames(page)).toHaveText(['Done']);

  await press(page, 'Delete board');
  await confirm(page);
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
});

test('a member is invited and removed, and another leaves, by tapping', async ({ page, browser }) => {
  await boardWithTwoLists(page);
  const other = await (await browser.newContext(phone)).newPage();
  const email = newEmail();
  await other.goto('/');
  await signUp(other, email, 'Grace');
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  const invite = async () => {
    await page.getByLabel('Email to invite').fill(email);
    await press(page, 'Invite');
  };

  await invite();
  await press(page, `Remove Grace (${email})`);
  await expect(page.getByRole('button', { name: `Remove Grace (${email})` })).toHaveCount(0);

  await invite();
  await expect(page.getByRole('button', { name: `Remove Grace (${email})` })).toBeVisible();
  await other.goto(page.url());
  await press(other, 'Leave board');
  await expect(other.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await press(other, 'Log out');
  await expect(other.getByRole('button', { name: 'Log in' })).toBeVisible();
});
