import { expect, type Locator, type Page } from '@playwright/test';

export async function drag(page: Page, from: Locator, to: Locator) {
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
