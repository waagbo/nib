import { expect, type Locator, type Page, type PlaywrightWorkerArgs, test } from '@playwright/test';
import { addMember, cardsOn, list, makeBoard, saving, signedUp, touch } from './helpers.ts';

type Playwright = PlaywrightWorkerArgs['playwright'];

/** How far the page itself, and not the lists in it, can be scrolled sideways. */
const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('on a 390 px screen', () => {
  // The height that a phone leaves with its browser's bars showing.
  test.use({ viewport: { width: 390, height: 664 } });
  test.skip(({ isMobile }) => !isMobile, 'the phone layout');

  /** A board with 10 members: the owner and the first invited are both called `name`. */
  async function crowdedBoard(page: Page, playwright: Playwright, baseURL: string, name: string, lists: Record<string, string[]>) {
    await signedUp(page, name);
    const board = await makeBoard(page, lists);
    for (let number = 1; number < 10; number++) {
      const other = await playwright.request.newContext({ baseURL });
      const member = await signedUp(other, number === 1 ? name : `Member ${number}`);
      await addMember(page, board.id, member.email);
      await other.dispose();
    }
    return board;
  }

  const members = (page: Page) => page.getByRole('region', { name: 'Members' }).getByRole('listitem');

  test('the first list is in view when a board with 10 members opens', async ({ page, playwright, baseURL }) => {
    const board = await crowdedBoard(page, playwright, baseURL!, 'Ada', { 'To do': ['one'], Doing: [] });
    await page.goto(`/boards/${board.id}`);
    await expect(members(page)).toHaveCount(10);
    await expect(cardsOn(page, 'To do').first()).toBeInViewport({ ratio: 1 });

    // The members that do not fit are reached by scrolling their own box.
    const last = members(page).last().getByRole('button', { name: /^Remove/ });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 1 });
  });

  test('a member who is not the owner sees a long board name without sideways scrolling', async ({ page, playwright, baseURL }) => {
    const long = 'w'.repeat(100);
    const member = await signedUp(page);
    const owner = await playwright.request.newContext({ baseURL });
    await signedUp(owner);
    const board = await makeBoard(owner, { Todo: [] });
    await owner.patch(`/api/boards/${board.id}`, { data: { name: long } });
    await addMember(owner, board.id, member.email);
    await owner.dispose();

    await page.goto(`/boards/${board.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(long);
    expect(await sideways(page)).toBe(0);
  });

  test('only the lists scroll sideways, also with the longest names', async ({ page, playwright, baseURL }) => {
    const long = 'w'.repeat(100);
    const board = await crowdedBoard(page, playwright, baseURL!, long, { [long]: [long], Doing: [], Done: [] });
    await page.request.patch(`/api/boards/${board.id}`, { data: { name: long } });
    await page.goto(`/boards/${board.id}`);
    await expect(members(page)).toHaveCount(10);
    expect(await sideways(page)).toBe(0);

    await cardsOn(page, long).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await sideways(page)).toBe(0);

    await page.goto('/');
    await expect(page.getByRole('link', { name: long })).toBeVisible();
    expect(await sideways(page)).toBe(0);
  });
});

/** Carries a card by its left part to the empty space below a list, by finger or mouse. */
async function dropBelow(page: Page, isMobile: boolean, source: Locator, under: Locator) {
  const from = (await source.boundingBox())!;
  const to = (await under.boundingBox())!;
  const start = { x: from.x + 30, y: from.y + from.height / 2 };
  const end = { x: to.x + to.width / 2, y: to.y + to.height + 60 };
  expect(end.y).toBeLessThan(page.viewportSize()!.height);
  if (isMobile) {
    const finger = await touch(page);
    await finger.start(start);
    await page.waitForTimeout(400);
    await finger.move(start, end);
    await page.waitForTimeout(150);
    await finger.end();
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 12 });
    await page.mouse.up();
  }
}

test('a card dropped below a short list lands at its end', async ({ page, isMobile }) => {
  await signedUp(page);
  const board = await makeBoard(page, { Done: ['old'], Todo: ['one', 'two', 'three', 'four', 'five'] });
  await page.goto(`/boards/${board.id}`);

  // From another list.
  await saving(page, () => dropBelow(page, isMobile, cardsOn(page, 'Todo').first(), list(page, 'Done')));
  await expect(cardsOn(page, 'Done')).toHaveText(['old', 'one']);

  // Within its own list.
  await saving(page, () => dropBelow(page, isMobile, cardsOn(page, 'Done').first(), list(page, 'Done')));
  await expect(cardsOn(page, 'Done')).toHaveText(['one', 'old']);

  await page.reload();
  await expect(cardsOn(page, 'Done')).toHaveText(['one', 'old']);
});

test('below a list, only the space under that list counts as its end', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the edges are measured with a mouse');
  await signedUp(page);
  const board = await makeBoard(page, { Todo: ['one', 'two', 'three'], Done: ['old'] });
  await page.goto(`/boards/${board.id}`);
  let moves = 0;
  page.on('request', (request) => void (request.url().endsWith('/move') && moves++));
  const done = (await list(page, 'Done').boundingBox())!;
  const bottom = done.y + done.height;

  async function release(title: string, x: number, y: number) {
    const from = (await cardsOn(page, 'Todo').filter({ hasText: title }).boundingBox())!;
    await page.mouse.move(from.x + 30, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(x, y, { steps: 12 });
    await page.mouse.up();
  }

  // In the gap beside the list, and below the form that adds a list.
  await release('one', done.x - 3, bottom + 60);
  await release('one', done.x + done.width + 3, bottom + 60);
  const form = (await page.getByLabel('New list name').boundingBox())!;
  await release('one', form.x + form.width / 2, bottom + 60);
  await expect(cardsOn(page, 'Todo')).toHaveText(['one', 'two', 'three']);
  expect(moves).toBe(0);

  // Just inside each side, and just under the list.
  await saving(page, () => release('one', done.x + 2, bottom + 2));
  await saving(page, () => release('two', done.x + done.width - 2, bottom + 130));
  await expect(cardsOn(page, 'Done')).toHaveText(['old', 'one', 'two']);
});
