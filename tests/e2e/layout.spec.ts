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
