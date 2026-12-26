import { expect, test, type Locator, type Page } from '@playwright/test';

async function drag(page: Page, from: Locator, to: Locator) {
  const title = await from.innerText();
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  // The drag starts only after the pointer moves some distance.
  await page.mouse.move(start.x + start.width / 2 + 10, start.y + start.height / 2, { steps: 5 });
  const pointer = { x: end.x + end.width / 2, y: end.y + end.height / 2 };
  await page.mouse.move(pointer.x, pointer.y, { steps: 20 });
  // The dragged card stays below the pointer, also over a different list.
  await expect.poll(() => isAt(page.getByText(title, { exact: true }), pointer)).toBe(true);
  await page.mouse.up();
}

/** Tells if one of the elements covers the point. */
async function isAt(elements: Locator, { x, y }: { x: number; y: number }) {
  const boxes = await Promise.all((await elements.all()).map((element) => element.boundingBox()));
  return boxes.some((b) => b && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height);
}

test('a person drags a card to another list, and it is still there after a reload', async ({ page }) => {
  const list = (name: string) => page.getByRole('region', { name });
  const cards = (name: string) => list(name).getByRole('listitem');

  await page.goto('/');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name').fill('Ada');
  await page.getByLabel('Email').fill('ada@example.com');
  await page.getByLabel('Password').fill('correct horse');
  await page.getByRole('button', { name: 'Sign up' }).click();

  await page.getByLabel('Board name').fill('Launch');
  await page.getByRole('button', { name: 'Create board' }).click();
  await page.getByRole('link', { name: 'Launch' }).click();

  for (const name of ['To do', 'Doing']) {
    await page.getByLabel('List name').fill(name);
    await page.getByRole('button', { name: 'Add list' }).click();
    await expect(list(name)).toBeVisible();
  }
  for (const title of ['Write the text', 'Send the text']) {
    await list('To do').getByLabel('Card title').fill(title);
    await list('To do').getByRole('button', { name: 'Add card' }).click();
    await expect(cards('To do').filter({ hasText: title })).toBeVisible();
  }

  const saved = () => page.waitForResponse((r) => r.url().endsWith('/move') && r.ok());

  // Into an empty list.
  let move = saved();
  await drag(page, cards('To do').filter({ hasText: 'Write the text' }), list('Doing'));
  await move;
  await page.reload();
  await expect(cards('To do')).toHaveText(['Send the text']);
  await expect(cards('Doing')).toHaveText(['Write the text']);

  // Above a card in another list.
  move = saved();
  await drag(page, cards('To do').filter({ hasText: 'Send the text' }), cards('Doing').first());
  await move;
  await page.reload();
  await expect(cards('Doing')).toHaveText(['Send the text', 'Write the text']);
  await expect(cards('To do')).toHaveCount(0);

  // Down in the same list.
  move = saved();
  await drag(page, cards('Doing').first(), cards('Doing').last());
  await move;
  await page.reload();
  await expect(cards('Doing')).toHaveText(['Write the text', 'Send the text']);
});
