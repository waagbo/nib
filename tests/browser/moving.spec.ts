import { expect, test, type Locator, type Page } from '@playwright/test'
import { signUp } from './users.js'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const list = (page: Page, name: string) => page.getByRole('list', { name: `Cards in ${name}` })
const cards = (page: Page, name: string) => list(page, name).getByRole('listitem')
const card = (page: Page, title: string) => page.getByRole('listitem').getByRole('button', { name: title })

async function addList(page: Page, name: string) {
  await page.getByLabel('New list').fill(name)
  await button(page, 'Add list').click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

async function addCard(page: Page, to: string, title: string) {
  await page.getByLabel(`New card in ${to}`).fill(title)
  await button(page, `Add card to ${to}`).click()
  await expect(cards(page, to).filter({ hasText: title })).toBeVisible()
}

async function middle(of: Locator) {
  const box = (await of.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

type Point = { x: number; y: number }
const between = (from: Point, to: Point, part: number) => ({
  x: from.x + (to.x - from.x) * part,
  y: from.y + (to.y - from.y) * part,
})

/** A finger on the screen, which Playwright can only do through Chromium itself. */
async function finger(page: Page) {
  const session = await page.context().newCDPSession(page)
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: Point[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints })
  return {
    down: (at: Point) => send('touchStart', at),
    async slide(from: Point, to: Point) {
      for (let step = 1; step <= 8; step++) await send('touchMove', between(from, to, step / 8))
    },
    up: () => send('touchEnd'),
  }
}

/** Takes hold of a Card as this device does: with the mouse, or by pressing and holding. */
async function pickUp(page: Page, title: string) {
  let at = await middle(card(page, title))
  const touch = test.info().project.name === 'phone' ? await finger(page) : undefined
  if (touch) {
    await touch.down(at)
    // The hold that tells a drag from a swipe.
    await page.waitForTimeout(400)
  } else {
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
  }
  return {
    async to(target: Locator | Point) {
      const end = 'x' in target ? target : await middle(target)
      if (touch) await touch.slide(at, end)
      else await page.mouse.move(end.x, end.y, { steps: 8 })
      at = end
    },
    drop: () => (touch ? touch.up() : page.mouse.up()),
  }
}

async function drag(page: Page, title: string, to: Locator | Point) {
  const held = await pickUp(page, title)
  await held.to(to)
  await held.drop()
}

/** A place in the List near its left edge, which a phone shows without scrolling. */
async function inList(page: Page, name: string): Promise<Point> {
  const heading = (await page.getByRole('heading', { name, exact: true }).boundingBox())!
  return { x: heading.x + 30, y: heading.y + 150 }
}

const saved = (page: Page) =>
  page.waitForResponse((response) => response.url().endsWith('/move') && response.ok())

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await signUp(page)
  await page.getByLabel('Board name').fill('Launch')
  await button(page, 'Create board').click()
  await addList(page, 'To do')
  await addList(page, 'Done')
  for (const title of ['Write brief', 'Book venue', 'Send invites']) await addCard(page, 'To do', title)
})

test('a Card dragged within its List stays there after a reload', async ({ page }) => {
  const done = saved(page)
  await drag(page, 'Send invites', card(page, 'Write brief'))
  await expect(cards(page, 'To do')).toHaveText(['Send invites', 'Write brief', 'Book venue'])
  await done
  // A drag is not also a click.
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.reload()
  await expect(cards(page, 'To do')).toHaveText(['Send invites', 'Write brief', 'Book venue'])
})

test('a Card dragged to an empty List, and another above it, stay there after a reload', async ({ page }) => {
  let done = saved(page)
  await drag(page, 'Book venue', await inList(page, 'Done'))
  await done
  await expect(cards(page, 'Done')).toHaveText(['Book venue'])
  await expect(cards(page, 'To do')).toHaveText(['Write brief', 'Send invites'])

  await page.reload()
  await expect(cards(page, 'Done')).toHaveText(['Book venue'])
  const target = await middle(card(page, 'Book venue'))
  const left = (await card(page, 'Book venue').boundingBox())!.x
  done = saved(page)
  await drag(page, 'Write brief', { x: left + 30, y: target.y - 5 })
  await done

  await page.reload()
  await expect(cards(page, 'Done')).toHaveText(['Write brief', 'Book venue'])
  await expect(cards(page, 'To do')).toHaveText(['Send invites'])
})

test('a dropped Card stays in place while it is saved', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/cards/*/move', async (route) => {
    await held
    await route.continue()
  })

  await drag(page, 'Send invites', card(page, 'Write brief'))

  await expect(button(page, 'Add list')).toBeDisabled()
  await expect(cards(page, 'To do')).toHaveText(['Send invites', 'Write brief', 'Book venue'])
  release()
  await expect(button(page, 'Add list')).toBeEnabled()
  await expect(cards(page, 'To do')).toHaveText(['Send invites', 'Write brief', 'Book venue'])
})

test('a move that fails is reported, and the Card goes back', async ({ page }) => {
  // With the Board out of reach too, so that it cannot be the reload that puts the Card back.
  await page.route('**/api/{cards,boards}/**', (route) => route.abort())

  await drag(page, 'Send invites', card(page, 'Write brief'))

  await expect(page.getByRole('alert')).toHaveText('Could not reach the server. Please try again.')
  await expect(cards(page, 'To do')).toHaveText(['Write brief', 'Book venue', 'Send invites'])
})

test('moving a Card already deleted says so and reloads the Board', async ({ page, context }) => {
  const other = await context.newPage()
  await other.goto(page.url())
  await card(other, 'Send invites').click()
  other.once('dialog', (confirm) => confirm.accept())
  await button(other, 'Delete card').click()
  await expect(cards(other, 'To do')).toHaveCount(2)

  await page.bringToFront()
  await drag(page, 'Send invites', card(page, 'Write brief'))

  await expect(page.getByRole('alert')).toHaveText('Card not found')
  await expect(cards(page, 'To do')).toHaveText(['Write brief', 'Book venue'])
})

test('an ordinary swipe scrolls the Lists and moves nothing', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'only a phone swipes')
  let moves = 0
  page.on('request', (request) => request.url().endsWith('/move') && moves++)
  const row = page.getByRole('list', { name: 'Lists' })
  const scrolled = () => row.evaluate((element) => element.parentElement!.scrollLeft)
  await row.evaluate((element) => (element.parentElement!.scrollLeft = 0))

  const from = await middle(card(page, 'Write brief'))
  const to = { x: from.x - 150, y: from.y }
  const touch = await finger(page)
  await touch.down(from)
  await touch.slide(from, to)
  await touch.up()

  await expect.poll(scrolled).toBeGreaterThan(50)
  await expect(page.getByRole('dialog')).toBeHidden()
  expect(moves).toBe(0)
})

test('a Card let go past the last List goes where it was last shown', async ({ page }) => {
  const held = await pickUp(page, 'Book venue')
  await held.to(await inList(page, 'Done'))
  await expect(cards(page, 'Done')).toHaveText(['Book venue'])
  // Where a phone's finger ends up when the Lists have scrolled along under it.
  await page.getByLabel('New list').scrollIntoViewIfNeeded()
  await held.to(page.getByLabel('New list'))
  const done = saved(page)
  await held.drop()
  await done

  await page.reload()
  await expect(cards(page, 'Done')).toHaveText(['Book venue'])
})

test('a Card held below the last one in its own List is shown there before it is let go', async ({ page }) => {
  const last = (await card(page, 'Send invites').boundingBox())!
  const held = await pickUp(page, 'Write brief')
  await held.to({ x: last.x + 30, y: last.y + last.height + 30 })

  await expect(cards(page, 'To do')).toHaveText(['Book venue', 'Send invites', 'Write brief'])
  const done = saved(page)
  await held.drop()
  await done
  await page.reload()
  await expect(cards(page, 'To do')).toHaveText(['Book venue', 'Send invites', 'Write brief'])
})

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' })
const moveTo = (page: Page) => dialog(page).getByLabel('Move to list')

test('“Move to list” moves the open Card to the end of another List, by keyboard', async ({ page }) => {
  await addCard(page, 'Done', 'Pick a date')
  await card(page, 'Write brief').focus()
  await page.keyboard.press('Enter')
  await expect(moveTo(page).getByRole('option')).toHaveText(['Choose a list', 'Done'])
  await expect(button(page, 'Move')).toBeDisabled()

  await moveTo(page).focus()
  // Typing its name chooses a List.
  await page.keyboard.press('d')
  await page.keyboard.press('Tab')
  await expect(button(page, 'Move')).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(dialog(page)).toContainText('In Done')
  await expect(moveTo(page)).toBeFocused()
  await expect(moveTo(page).getByRole('option')).toHaveText(['Choose a list', 'To do'])
  await page.keyboard.press('Escape')
  await expect(card(page, 'Write brief')).toBeFocused()
  await expect(cards(page, 'Done')).toHaveText(['Pick a date', 'Write brief'])

  await page.reload()
  await expect(cards(page, 'Done')).toHaveText(['Pick a date', 'Write brief'])
  await expect(cards(page, 'To do')).toHaveText(['Book venue', 'Send invites'])
})

test('“Move to list” keeps unsaved changes, which can then be saved', async ({ page }) => {
  await card(page, 'Write brief').click()
  await dialog(page).getByLabel('Title').fill('Write the brief')
  await dialog(page).getByLabel('Description').fill('One page')

  await moveTo(page).selectOption('Done')
  await button(page, 'Move').click()

  await expect(dialog(page)).toContainText('In Done')
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Write the brief')
  await expect(dialog(page).getByLabel('Description')).toHaveValue('One page')
  await button(page, 'Save').click()
  await expect(dialog(page)).toBeHidden()
  await expect(cards(page, 'Done')).toHaveText(['Write the brief'])
})

test('a failed “Move to list” is reported on the open Card, which stays where it was', async ({ page }) => {
  await card(page, 'Write brief').click()
  await dialog(page).getByLabel('Title').fill('Changed')
  await page.route('**/api/cards/*/move', (route) => route.abort())

  await moveTo(page).selectOption('Done')
  await button(page, 'Move').click()

  await expect(dialog(page).getByRole('alert')).toHaveText('Could not reach the server. Please try again.')
  await expect(dialog(page)).toContainText('In To do')
  await expect(dialog(page).getByLabel('Title')).toHaveValue('Changed')
})

test('saving a Card that a teammate has moved shows it where it now is', async ({ page, context }) => {
  await card(page, 'Write brief').click()
  const other = await context.newPage()
  await other.goto(page.url())
  await card(other, 'Write brief').click()
  await moveTo(other).selectOption('Done')
  await button(other, 'Move').click()
  await expect(dialog(other)).toContainText('In Done')

  await page.bringToFront()
  await dialog(page).getByLabel('Title').fill('Write the brief')
  await button(page, 'Save').click()

  await expect(cards(page, 'Done')).toHaveText(['Write the brief'])
  await expect(cards(page, 'To do')).toHaveText(['Book venue', 'Send invites'])
})
