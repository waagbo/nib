// What a finger does, sent through Chromium's own input, so that the page scrolls and drags as on a phone.
import type { Locator, Page } from '@playwright/test';

type Point = { x: number; y: number };

export async function centre(locator: Locator): Promise<Point> {
  const box = (await locator.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A finger on the screen: it goes down, moves in steps, and is lifted. */
export async function finger(page: Page, start: Point) {
  const session = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  let at = start;
  await send('touchStart', [at]);
  return {
    async move(to: Point, steps = 15) {
      const from = at;
      for (let step = 1; step <= steps; step++) {
        at = { x: from.x + ((to.x - from.x) * step) / steps, y: from.y + ((to.y - from.y) * step) / steps };
        await send('touchMove', [at]);
        await page.waitForTimeout(16);
      }
    },
    async lift() {
      await send('touchEnd', []);
      await session.detach();
    },
  };
}

/** Presses on something for long enough to pick it up. */
export async function pickUp(page: Page, locator: Locator) {
  await locator.scrollIntoViewIfNeeded();
  const held = await finger(page, await centre(locator));
  await page.waitForTimeout(300);
  return held;
}

/** A quick stroke of the finger, which scrolls. */
export async function swipe(page: Page, from: Point, to: Point) {
  const stroke = await finger(page, from);
  await stroke.move(to, 6);
  await stroke.lift();
}
