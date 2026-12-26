import { expect, test } from '@playwright/test';
import { addList, createBoard, signUp } from '../support/board.js';

test('on a phone the lists have most of the screen, and the rest is in the board menu', async ({ page, isMobile }) => {
  await signUp(page);
  await createBoard(page, 'A board with a name long enough to need more than one line on a phone');
  await addList(page, 'To do');
  const invite = page.getByLabel('Invite by email');
  const rename = page.getByRole('button', { name: 'Rename board' });
  const menu = page.getByRole('button', { name: 'Board menu' });

  if (!isMobile) {
    await expect(menu).toBeHidden();
    await expect(invite).toBeVisible();
    await expect(rename).toBeVisible();
    return;
  }
  await expect(invite).toBeHidden();
  await expect(rename).toBeHidden();
  const lists = (await page.getByTestId('lists').boundingBox())!;
  expect(lists.height / page.viewportSize()!.height).toBeGreaterThan(0.75);

  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(invite).toBeVisible();
  await expect(rename).toBeVisible();
  await menu.click();
  await expect(invite).toBeHidden();
});

test('the board menu is for narrow screens, and for short ones that are touched', async ({ page, isMobile }) => {
  await signUp(page);
  await createBoard(page, 'Sizes');
  const menu = page.getByRole('button', { name: 'Board menu' });
  // The widest and tallest that count as a phone, and one pixel past each.
  for (const [width, height, shown] of [
    [640, 800, true],
    [641, 800, false],
    // A short window on a desktop keeps everything on show.
    [900, 480, isMobile],
    [900, 481, false],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(menu, `${width} by ${height}`).toBeVisible({ visible: shown });
  }
});

test('a failure in the board menu is still seen when the menu has been closed', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'only a phone has the menu');
  await signUp(page);
  await createBoard(page, 'Closed');
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/members', async (route) => {
    await held;
    await route.continue();
  });
  const menu = page.getByRole('button', { name: 'Board menu' });
  await menu.click();
  await page.getByLabel('Invite by email').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Invite' }).click();
  await menu.click();
  answer();

  await expect(page.getByRole('alert')).toHaveText('no user with that email');
});
