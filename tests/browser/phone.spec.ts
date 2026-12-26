import { type Browser, expect, type Locator, type Page, test } from '@playwright/test'
import { addCard, addList, answered, card, createBoard, list, signUp, titles } from './helpers'

const phone = { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true }

/** A finger, through the browser's own touch input. */
async function finger(page: Page) {
  const cdp = await page.context().newCDPSession(page)
  let at = { x: 0, y: 0 }
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd') =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [at] })
  return {
    async down(on: Locator) {
      const box = (await on.boundingBox())!
      at = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
      await send('touchStart')
    },
    async to(x: number, y = at.y, steps = 10) {
      const from = at
      for (let i = 1; i <= steps; i++) {
        at = { x: from.x + ((x - from.x) * i) / steps, y: from.y + ((y - from.y) * i) / steps }
        await send('touchMove')
        await page.waitForTimeout(16)
      }
    },
    up: () => send('touchEnd'),
  }
}

async function boardOnPhone(browser: Browser, listNames: string[]) {
  const { page } = await signUp(browser, 'Ada', phone)
  await createBoard(page)
  for (const name of listNames) await addList(page, name)
  await addCard(page, listNames[0], 'Carry me')
  await page.locator('[data-lists]').evaluate((lists) => lists.scrollTo(0, 0))
  return page
}

const scrolled = (page: Page) => page.locator('[data-lists]').evaluate((lists) => lists.scrollLeft)

test('a swipe that starts on a card scrolls, and moves nothing', async ({ browser }) => {
  const page = await boardOnPhone(browser, ['A', 'B', 'C'])
  const touch = await finger(page)
  await touch.down(card(page, 'Carry me'))
  await touch.to(20)
  await touch.up()
  await expect.poll(() => scrolled(page)).toBeGreaterThan(50)
  await expect(titles(page, 'A')).toHaveText(['Carry me'])
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('press and hold lifts a card, which can then be carried to another list', async ({ browser }) => {
  const page = await boardOnPhone(browser, ['A', 'B'])
  const touch = await finger(page)
  const moved = answered(page, 'POST', /\/move$/)
  await touch.down(card(page, 'Carry me'))
  await page.waitForTimeout(400)
  const target = (await list(page, 'B').boundingBox())!
  // Just inside the list that peeks in from the right, short of the screen's edge.
  await touch.to(target.x + 30, target.y + 60)
  await page.waitForTimeout(100)
  await touch.up()
  await moved
  await page.reload()
  await expect(titles(page, 'B')).toHaveText(['Carry me'])
})

test('a card held at the edge of the screen scrolls the lists slowly', async ({ browser }) => {
  const page = await boardOnPhone(browser, ['A', 'B', 'C', 'D', 'E'])
  const touch = await finger(page)
  await touch.down(card(page, 'Carry me'))
  await page.waitForTimeout(400)
  await touch.to(370)
  const before = await scrolled(page)
  await page.waitForTimeout(1000)
  const perSecond = (await scrolled(page)) - before
  await touch.up()
  // A list is 272px wide. At most one and a half of them pass in a second.
  expect(perSecond).toBeGreaterThan(40)
  expect(perSecond).toBeLessThan(400)
})

test('the header stays on one row on a narrow screen, with a long name', async ({ browser }) => {
  const { page } = await signUp(browser, 'Bartholomew Maximilian Featherstonehaugh', {
    ...phone,
    viewport: { width: 320, height: 568 },
  })
  await createBoard(page, 'A board with quite a long name to it')
  const home = (await page.getByRole('link', { name: 'Taskboard' }).boundingBox())!
  const logOut = (await page.getByRole('button', { name: 'Log out' }).boundingBox())!
  expect(logOut.y).toBeLessThan(home.y + home.height)
  expect(logOut.y + logOut.height).toBeGreaterThan(home.y)
  expect(logOut.x + logOut.width).toBeLessThanOrEqual(320)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
