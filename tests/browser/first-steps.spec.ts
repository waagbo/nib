import { expect, test } from '@playwright/test'
import { addCard, addList, answered, card, createBoard, drag, list, signUp, titles } from './helpers'

test('sign up, make a board with two lists and a card, drag the card over, and find it after a reload', async ({
  browser,
}) => {
  const { page } = await signUp(browser)
  await createBoard(page)
  await addList(page, 'To do')
  await addList(page, 'Doing')
  await addCard(page, 'To do', 'Write the tests')

  const moved = answered(page, 'POST', /\/move$/)
  await drag(page, card(page, 'Write the tests'), list(page, 'Doing'))
  await moved

  await page.reload()
  await expect(titles(page, 'Doing')).toHaveText(['Write the tests'])
  await expect(titles(page, 'To do')).toHaveCount(0)
})

test('cards are dragged to another place in the same list, also with the keyboard', async ({ browser }) => {
  const { page } = await signUp(browser)
  await createBoard(page)
  await addList(page, 'To do')
  for (const title of ['one', 'two', 'three']) await addCard(page, 'To do', title)

  let moved = answered(page, 'POST', /\/move$/)
  await drag(page, card(page, 'three'), card(page, 'one'))
  await moved
  await expect(titles(page, 'To do')).toHaveText(['three', 'one', 'two'])

  moved = answered(page, 'POST', /\/move$/)
  await card(page, 'three').focus()
  // Each key waits for what a screen reader is told, as a person would.
  const told = page.locator('[id^=DndLiveRegion]')
  await page.keyboard.press('Space')
  await expect(told).toContainText(/picked up|moved over/i)
  // dnd-kit starts to listen for the next key a timer's turn after it picks up. This one is queued behind.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve)))
  await page.keyboard.press('ArrowDown')
  const second = (await card(page, 'one').getAttribute('data-id'))!
  await expect(told).toContainText(`over droppable area ${second}`)
  await page.keyboard.press('Space')
  await moved
  await page.reload()
  await expect(titles(page, 'To do')).toHaveText(['one', 'three', 'two'])
})
