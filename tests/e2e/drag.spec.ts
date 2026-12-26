import { expect, test, type Page } from '@playwright/test';
import { addCard, addList, card, centre, createBoard, drag, list, signUp, titles, touch } from '../support/board.js';

async function boardWithCards(page: Page) {
  await signUp(page);
  await createBoard(page, 'Moves');
  await addList(page, 'To do');
  await addList(page, 'Done');
  for (const title of ['Alpha', 'Bravo', 'Charlie']) await addCard(page, 'To do', title);
}

/** Checks the screen, then again after a reload, so that the server is what is being read. */
async function expectCards(page: Page, todo: string[], done: string[]) {
  for (let pass = 0; pass < 2; pass++) {
    await expect(titles(page, 'To do')).toHaveText(todo);
    await expect(titles(page, 'Done')).toHaveText(done);
    if (pass === 0) await page.reload();
  }
}

/** On a phone the second list is partly off screen, so aim at the part that shows. */
async function visiblePointIn(page: Page, listName: string, y: number) {
  const box = (await list(page, listName).boundingBox())!;
  const right = Math.min(box.x + box.width, page.viewportSize()!.width);
  return { x: (box.x + right) / 2, y };
}

test('a card dragged within its list keeps its place after a reload', async ({ page, hasTouch }) => {
  await boardWithCards(page);

  await drag(page, hasTouch, await centre(card(page, 'Charlie')), await centre(card(page, 'Alpha')));
  await expectCards(page, ['Charlie', 'Alpha', 'Bravo'], []);

  await drag(page, hasTouch, await centre(card(page, 'Charlie')), await centre(card(page, 'Bravo')));
  await expectCards(page, ['Alpha', 'Bravo', 'Charlie'], []);
});

test('a card dragged to another list keeps its place after a reload', async ({ page, hasTouch }) => {
  await boardWithCards(page);
  const top = (await centre(card(page, 'Alpha'))).y;

  // Into an empty list.
  await drag(page, hasTouch, await centre(card(page, 'Bravo')), await visiblePointIn(page, 'Done', top));
  await expectCards(page, ['Alpha', 'Charlie'], ['Bravo']);

  // Above a card that is already there.
  await drag(page, hasTouch, await centre(card(page, 'Charlie')), await visiblePointIn(page, 'Done', top - 10));
  await expectCards(page, ['Alpha'], ['Charlie', 'Bravo']);

  // Below the last card there.
  const below = await centre(list(page, 'Done').getByRole('button', { name: 'Add card' }));
  await drag(page, hasTouch, await centre(card(page, 'Alpha')), await visiblePointIn(page, 'Done', below.y));
  await expectCards(page, [], ['Charlie', 'Bravo', 'Alpha']);
});

test('a failed move says so and shows the board as the server has it', async ({ page, hasTouch }) => {
  await boardWithCards(page);
  await page.route('**/move', (route) => route.fulfill({ status: 500, json: { error: 'something went wrong' } }));

  const from = await centre(card(page, 'Charlie'));
  const to = await centre(card(page, 'Alpha'));
  const answered = page.waitForResponse('**/move');
  if (hasTouch) await touch(page, from, to, 400);
  else {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 20 });
    await page.waitForTimeout(100);
    await page.mouse.up();
  }
  await answered;

  await expect(page.getByRole('alert')).toHaveText('The card was not moved: something went wrong');
  await expect(titles(page, 'To do')).toHaveText(['Alpha', 'Bravo', 'Charlie']);
});

test('a swipe that starts on a card scrolls the board and moves nothing', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'touch only');
  await boardWithCards(page);
  for (let i = 1; i <= 12; i++) await addCard(page, 'To do', `Filler ${i}`);
  await page.reload();
  const lists = page.getByTestId('lists');
  const scrolled = () => lists.evaluate((element) => ({ x: element.scrollLeft, y: element.scrollTop }));
  let moves = 0;
  page.on('request', (request) => void (request.url().endsWith('/move') && moves++));
  await expect(titles(page, 'To do')).toHaveCount(15);
  const before = await titles(page, 'To do').allTextContents();

  const onCard = await centre(card(page, 'Charlie'));
  await touch(page, onCard, { x: onCard.x - 150, y: onCard.y }, 0);
  await expect.poll(async () => (await scrolled()).x).toBeGreaterThan(50);

  await lists.evaluate((element) => element.scrollTo(0, 0));
  const lower = await centre(card(page, 'Filler 4'));
  await touch(page, lower, { x: lower.x, y: lower.y - 200 }, 0);
  await expect.poll(async () => (await scrolled()).y).toBeGreaterThan(50);

  await expect(titles(page, 'To do')).toHaveText(before);
  expect(moves).toBe(0);
});
