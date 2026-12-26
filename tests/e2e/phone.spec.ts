import { expect, test, type Locator, type Page } from '@playwright/test';
import { addCard, addList, boardWithTwoLists, cards, list, moved, newEmail, signUp } from './board-page.js';
import { centre, pickUp, swipe } from './touch.js';

const size = { width: 360, height: 640 };
const phone = { viewport: size, hasTouch: true, isMobile: true };
test.use(phone);

const listNames = (page: Page) => page.getByRole('heading', { level: 2 });
const scrolled = (page: Page) =>
  page.evaluate(() => ({ down: scrollY, across: document.querySelector('[class*="_lists_"]')!.scrollLeft }));
const listsSaved = (page: Page) =>
  page.waitForResponse((response) => response.request().method() === 'PATCH' && response.ok());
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
  await page.evaluate(() => document.querySelector('[class*="_lists_"]')!.scrollTo(0, 0));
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
  await dialog.getByRole('button', { name: 'Save' }).tap();
  await expect(cards(page, 'To do')).toContainText(['Write the notes']);

  await cards(page, 'To do').getByText('Write the notes').tap();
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
});
