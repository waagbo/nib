import type { Locator, Page } from '@playwright/test';
import { addCard, addList, card, createBoard, expect, expectCards, list, moveSaved, signUp, test } from './fixtures.js';

const WIDTH = 375;
test.use({ viewport: { width: WIDTH, height: 700 }, hasTouch: true, isMobile: true });

/** A finger on the screen. Playwright itself can only tap, so this goes to Chromium. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  let at = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', touchPoints = [at]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    async down(target: Locator) {
      const box = (await target.boundingBox())!;
      at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await send('touchStart');
    },
    async move(x: number, y: number, steps = 10) {
      const from = at;
      for (let step = 1; step <= steps; step++) {
        at = { x: from.x + ((x - from.x) * step) / steps, y: from.y + ((y - from.y) * step) / steps };
        await send('touchMove');
      }
    },
    up: () => send('touchEnd', []),
    /** What a phone does when a call or a system gesture takes over. */
    cancel: () => send('touchCancel', []),
    /** Holds a card until it is picked up. */
    async hold(target: Locator) {
      await this.down(target);
      await expect(target).toHaveClass(/dragging/);
    },
  };
}

const lists = (page: Page) => page.locator('.lists');
const scrolled = (page: Page) => lists(page).evaluate((element) => element.scrollLeft);
const left = async (target: Locator) => (await target.boundingBox())!.x;

/** How far the page itself can be scrolled sideways. */
const expectNoSidewaysPage = (page: Page, width = WIDTH) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

async function boardOnPhone(page: Page) {
  await signUp(page);
  await createBoard(page);
  for (const name of ['To do', 'Doing', 'Done']) await addList(page, name);
  for (const title of ['A', 'B']) await addCard(page, 'To do', title);
  await lists(page).evaluate((element) => element.scrollTo({ left: 0 }));
  await lists(page).scrollIntoViewIfNeeded();
}

test.describe('the board on a phone', () => {
  test('a list takes most of the width, the next one shows, and scrolling stops at a list', async ({ page }) => {
    await boardOnPhone(page);
    const width = (await list(page, 'To do').boundingBox())!.width;
    expect(width).toBeGreaterThan(WIDTH * 0.7);
    expect(width).toBeLessThan(WIDTH * 0.9);
    expect(await left(list(page, 'Doing'))).toBeLessThan(WIDTH - 10);
    const start = await left(list(page, 'To do'));

    await lists(page).evaluate((element) => element.scrollBy({ left: 200 }));
    await expect.poll(async () => Math.abs((await left(list(page, 'Doing'))) - start)).toBeLessThan(2);
    await expectNoSidewaysPage(page);
  });

  test('the lists and "Add list" come before the members, also in reading order', async ({ page }) => {
    await boardOnPhone(page);
    const order = () =>
      page.locator('main').evaluate((main) => {
        const members = main.querySelector('.members')!;
        const addList = [...main.querySelectorAll('button')].find((b) => b.textContent === 'Add list')!;
        return members.compareDocumentPosition(addList) & Node.DOCUMENT_POSITION_PRECEDING ? 'lists' : 'members';
      });
    expect(await order()).toBe('lists');

    // A wide window keeps the members on top, and what was typed goes along.
    await page.getByLabel('Email of a user').fill('someone@example.com');
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(order).toBe('members');
    await expect(page.getByLabel('Email of a user')).toHaveValue('someone@example.com');
  });

  test('600 px is still a phone, 601 px is not', async ({ page }) => {
    await boardOnPhone(page);
    const layout = () =>
      page.evaluate(() => {
        const lists = document.querySelector('.lists')!;
        const members = document.querySelector('.members')!;
        const first = lists.compareDocumentPosition(members) & Node.DOCUMENT_POSITION_FOLLOWING ? 'lists' : 'members';
        return [first, getComputedStyle(lists).scrollSnapType];
      });
    await page.setViewportSize({ width: 600, height: 700 });
    await expect.poll(layout).toEqual(['lists', 'x mandatory']);
    await page.setViewportSize({ width: 601, height: 700 });
    await expect.poll(layout).toEqual(['members', 'none']);
  });
});

test.describe('a finger on a card', () => {
  test('a tap opens it', async ({ page }) => {
    await boardOnPhone(page);
    await card(page, 'A').tap();
    await expect(page.getByRole('dialog', { name: 'Card' })).toBeVisible();
  });

  /** A board on which time stands still until the test moves it. */
  async function stoppedClock(page: Page) {
    await page.clock.install();
    await boardOnPhone(page);
    await page.clock.pauseAt(Date.now() + 60_000);
    return finger(page);
  }

  test('it is picked up after 250 ms, not before', async ({ page }) => {
    const touch = await stoppedClock(page);
    await touch.down(card(page, 'A'));
    await page.clock.runFor(249);
    await expect(card(page, 'A')).not.toHaveClass(/dragging/);
    await page.clock.runFor(1);
    await expect(card(page, 'A').first()).toHaveClass(/dragging/);
  });

  for (const [distance, picked] of [[5, true], [6, false]] as const) {
    test(`a finger that moves ${distance} px while holding ${picked ? 'still picks' : 'does not pick'} it up`, async ({
      page,
    }) => {
      await stoppedClock(page);
      // Made in the page: Chromium holds back so small a movement of a real finger.
      await card(page, 'A').evaluate((target, by) => {
        const send = (type: string, clientX: number) => {
          const touches = [new Touch({ identifier: 1, target, clientX, clientY: 100 })];
          target.dispatchEvent(new TouchEvent(type, { touches, bubbles: true, cancelable: true }));
        };
        send('touchstart', 100);
        send('touchmove', 100 + by);
      }, distance);
      await page.clock.runFor(250);
      await expect(page.locator('li.card.dragging')).toHaveCount(picked ? 1 : 0);
    });
  }

  test('holding and letting go neither opens nor moves it', async ({ page }) => {
    await boardOnPhone(page);
    const moves: string[] = [];
    page.on('request', (request) => request.url().endsWith('/move') && moves.push(request.url()));
    const touch = await finger(page);
    await touch.hold(card(page, 'A'));
    await touch.up();
    await expect(page.locator('li.card.dragging')).toHaveCount(0);
    await expectCards(page, 'To do', ['A', 'B']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(moves).toEqual([]);
  });

  test('a drag that the phone interrupts puts it back', async ({ page }) => {
    await boardOnPhone(page);
    const touch = await finger(page);
    await touch.hold(card(page, 'A').first());
    const b = (await card(page, 'B').boundingBox())!;
    await touch.move(b.x + b.width / 2, b.y + b.height * 0.75);
    await touch.cancel();
    await expect(page.locator('li.card.dragging')).toHaveCount(0);
    await expectCards(page, 'To do', ['A', 'B']);
  });

  test('while it is dragged, the lists scroll freely and do not snap', async ({ page }) => {
    await boardOnPhone(page);
    const touch = await finger(page);
    await touch.hold(card(page, 'A').first());
    await lists(page).evaluate((element) => element.scrollTo({ left: 100 }));
    await expect.poll(() => scrolled(page)).toBe(100);
    await touch.cancel();
    await expect.poll(() => scrolled(page)).not.toBe(100);
  });

  test('press-and-hold drags it within its list', async ({ page }) => {
    await boardOnPhone(page);
    const touch = await finger(page);
    await touch.hold(card(page, 'A').first());
    const b = (await card(page, 'B').boundingBox())!;
    await touch.move(b.x + b.width / 2, b.y + b.height * 0.75);
    await moveSaved(page, () => touch.up());
    await expectCards(page, 'To do', ['B', 'A']);
    await page.reload();
    await expectCards(page, 'To do', ['B', 'A']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('press-and-hold drags it to a list that is off the screen', async ({ page }) => {
    await boardOnPhone(page);
    const touch = await finger(page);
    await touch.hold(card(page, 'A').first());
    const y = (await card(page, 'A').first().boundingBox())!.y + 10;
    // Held at the right edge, the lists scroll along.
    await touch.move(WIDTH - 5, y);
    await expect
      .poll(async () => {
        await touch.move(WIDTH - 5 - Math.random(), y, 1);
        return left(list(page, 'Done'));
      })
      .toBeLessThan(WIDTH / 2);
    const done = (await list(page, 'Done').boundingBox())!;
    await touch.move(done.x + 40, y);
    await moveSaved(page, () => touch.up());
    await expectCards(page, 'Done', ['A']);
  });

  test('a swipe up scrolls the page and moves nothing', async ({ page }) => {
    const touch = await stoppedClock(page);
    await page.setViewportSize({ width: WIDTH, height: 400 });
    await card(page, 'B').evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const before = await page.evaluate(() => window.scrollY);
    await touch.down(card(page, 'B'));
    const box = (await card(page, 'B').boundingBox())!;
    await touch.move(box.x + box.width / 2, 20, 8);
    await touch.up();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 50);
    await expectCards(page, 'To do', ['A', 'B']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('a swipe scrolls the lists and moves nothing', async ({ page }) => {
    // Time stands still, so however slow the machine, the swipe is never a press-and-hold.
    const touch = await stoppedClock(page);
    await touch.down(card(page, 'A'));
    const y = (await card(page, 'A').boundingBox())!.y + 10;
    await touch.move(20, y, 8);
    await touch.up();
    await expect.poll(() => scrolled(page)).toBeGreaterThan(100);
    await expectCards(page, 'To do', ['A', 'B']);
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
});

test('every action works by tapping', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const inList = (name: string, control: string) => list(page, name).getByRole('button', { name: control, exact: true });
  const headings = page.locator('section.list h2');
  const ok = () => expectNoSidewaysPage(page);

  const friend = await signUp(page, 'Grace');
  await button('Log out').tap();
  await ok();
  await button('Sign up instead').tap();
  const email = await signUp(page, 'Ada');
  await button('Log out').tap();
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse');
  await button('Log in').tap();

  await page.getByLabel('Board name').fill('Work');
  await button('Create board').tap();
  await page.getByRole('link', { name: 'Work' }).tap();
  for (const name of ['One', 'Two']) {
    await page.getByLabel('List name').fill(name);
    await button('Add list').tap();
    await expect(list(page, name)).toBeVisible();
  }
  await ok();

  await button('Rename board').tap();
  await page.getByLabel('Name of the board').fill('Home');
  await button('Save name').tap();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  await inList('One', 'Move list right').tap();
  await expect(headings).toHaveText(['Two', 'One']);
  await inList('One', 'Move list left').tap();
  await expect(headings).toHaveText(['One', 'Two']);
  await inList('One', 'Rename list').tap();
  await page.getByLabel('Name of the list').fill('First');
  await button('Save name').tap();
  await expect(headings).toHaveText(['First', 'Two']);

  await page.getByLabel('Email of a user').fill(friend);
  await button('Invite').tap();
  await button('Remove Grace').tap();
  await expect(button('Remove Grace')).toHaveCount(0);

  await list(page, 'First').getByLabel('Card title').fill('Call');
  await inList('First', 'Add card').tap();
  await card(page, 'Call').tap();
  const cardWindow = page.getByRole('dialog', { name: 'Card' });
  await cardWindow.getByLabel('Title').fill('Call back');
  await cardWindow.getByLabel('Description').fill('Soon');
  await cardWindow.getByLabel('Due date').fill('2030-01-02');
  await cardWindow.getByLabel('Assignee').selectOption({ index: 1 });
  await cardWindow.getByRole('button', { name: 'Save' }).tap();
  await expect(cardWindow.getByRole('status')).toHaveText('Saved.');
  await ok();
  await cardWindow.getByRole('button', { name: 'Close' }).tap();
  await expect(card(page, 'Call back')).toContainText('Ada');
  await card(page, 'Call back').tap();
  await cardWindow.getByRole('button', { name: 'Delete card' }).tap();
  await expect(card(page, 'Call')).toHaveCount(0);

  await inList('Two', 'Delete list').tap();
  await expect(headings).toHaveText(['First']);
  await button('Delete board').tap();
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Home' })).toHaveCount(0);
});

test('a long word never widens a screen, on a phone or a computer', async ({ page }) => {
  const word = 'w'.repeat(100);
  const check = async () => {
    for (const width of [WIDTH, 1280]) {
      await page.setViewportSize({ width, height: 700 });
      await expectNoSidewaysPage(page, width);
    }
    await page.setViewportSize({ width: WIDTH, height: 700 });
  };

  await page.goto('/');
  await page.getByLabel('Name').fill(word);
  await page.getByLabel('Email').fill(`${word}@example.com`);
  await check();
  await page.getByRole('button', { name: 'Log in instead' }).click();
  await page.getByLabel('Email').fill(`${word}@example.com`);
  await page.getByLabel('Password').fill(word);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await check();
  await page.goto('/');
  await signUp(page, word);
  await page.getByLabel('Board name').fill(word);
  await page.getByRole('button', { name: 'Create board' }).click();
  await expect(page.getByRole('link', { name: word })).toBeVisible();
  await check();
  await page.getByRole('link', { name: word }).click();
  await expect(page.getByRole('heading', { name: word })).toBeVisible();
  await addList(page, word);
  await addCard(page, word, word);
  await page.getByLabel('Email of a user').fill(`${word}@example.com`);
  await page.getByRole('button', { name: 'Invite' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await check();
  await page.getByRole('button', { name: 'Rename board' }).click();
  await page.getByRole('button', { name: 'Rename list' }).click();
  await check();

  await card(page, word).click();
  const cardWindow = page.getByRole('dialog', { name: 'Card' });
  await cardWindow.getByLabel('Description').fill(word);
  await check();
  await expect
    .poll(() => cardWindow.evaluate((element) => element.scrollWidth - element.clientWidth))
    .toBeLessThanOrEqual(0);
});

test.describe('a card held at the edge of the screen', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** Five lists, a card picked up in the first and held at the right edge, with time standing still. */
  async function heldAtTheEdge(page: Page) {
    await page.clock.install();
    await signUp(page);
    await createBoard(page);
    for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) await addList(page, name);
    await addCard(page, 'One', 'A');
    await lists(page).evaluate((element) => element.scrollTo({ left: 0 }));
    await lists(page).scrollIntoViewIfNeeded();
    await page.clock.pauseAt(Date.now() + 60_000);
    const touch = await finger(page);
    await touch.down(card(page, 'A'));
    await page.clock.runFor(250);
    await expect(card(page, 'A').first()).toHaveClass(/dragging/);
    const y = (await card(page, 'A').first().boundingBox())!.y + 10;
    await touch.move(385, y);
    return { touch, y };
  }

  test('scrolls the lists slowly enough to stop at one', async ({ page }) => {
    await heldAtTheEdge(page);
    await page.clock.runFor(1000);
    // About one list a second: a list and its gap are 316 px here.
    expect(await scrolled(page)).toBeGreaterThan(200);
    expect(await scrolled(page)).toBeLessThan(450);
  });

  test('can be dropped on a list in the middle', async ({ page }) => {
    const { touch, y } = await heldAtTheEdge(page);
    await page.clock.runFor(800);
    // Back from the edge, onto the list that has come into view.
    await touch.move((await left(list(page, 'Two'))) + 100, y);
    await page.clock.runFor(100);
    await moveSaved(page, () => touch.up());
    await expectCards(page, 'Two', ['A']);
  });
});
