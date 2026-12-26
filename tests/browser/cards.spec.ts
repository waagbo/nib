import { expect, test, type Page } from '@playwright/test'
import { signUp } from './users.js'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const cards = (page: Page, list = 'To do') => page.getByRole('list', { name: `Cards in ${list}` }).getByRole('listitem')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' })
const title = (page: Page) => dialog(page).getByLabel('Title')
const description = (page: Page) => dialog(page).getByLabel('Description')
const dueDate = (page: Page) => dialog(page).getByLabel('Due date')
const open = (page: Page, card: string) => cards(page).getByRole('button', { name: card }).click()
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

async function addCard(page: Page, name: string) {
  await page.getByLabel('New card in To do').fill(name)
  await button(page, 'Add card to To do').click()
  await expect(cards(page).filter({ hasText: name })).toBeVisible()
}

/** The same Board in a second tab, which the first knows nothing about. */
async function otherTab(page: Page) {
  const other = await page.context().newPage()
  await other.goto(page.url())
  return other
}

/** The bodies of the changes to Cards that the page sends. */
function changesSent(page: Page) {
  const sent: unknown[] = []
  page.on('request', (request) => request.method() === 'PATCH' && sent.push(request.postDataJSON()))
  return sent
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await signUp(page)
  await page.getByLabel('Board name').fill('Launch')
  await button(page, 'Create board').click()
  await page.getByLabel('New list').fill('To do')
  await button(page, 'Add list').click()
  await expect(page.getByRole('heading', { name: 'To do', exact: true })).toBeVisible()
})

test('a Member adds Cards, then edits one and saves, sending only what changed', async ({ page }) => {
  await addCard(page, 'Write brief')
  await addCard(page, 'Book venue')
  await expect(cards(page)).toHaveText(['Write brief', 'Book venue'])
  await expect(page.getByLabel('New card in To do')).toHaveValue('')
  const sent = changesSent(page)

  await open(page, 'Write brief')
  await expect(title(page)).toHaveValue('Write brief')
  await expect(description(page)).toHaveValue('')
  await expect(dueDate(page)).toHaveValue('')
  await description(page).fill('One page')
  await dueDate(page).fill('2099-03-01')
  await button(page, 'Save').click()
  await expect(dialog(page)).toBeHidden()
  await expect(cards(page).first()).toContainText('Due 1 Mar 2099')

  await page.reload()
  await open(page, 'Write brief')
  await expect(description(page)).toHaveValue('One page')
  await expect(dueDate(page)).toHaveValue('2099-03-01')
  await title(page).fill('Write the brief')
  await button(page, 'Save').click()
  await expect(cards(page).first()).toContainText('Write the brief')

  await open(page, 'Write the brief')
  await button(page, 'Clear due date').click()
  await button(page, 'Save').click()
  await expect(cards(page)).toHaveText(['Write the brief', 'Book venue'])

  expect(sent).toEqual([
    { description: 'One page', dueDate: '2099-03-01' },
    { title: 'Write the brief' },
    { dueDate: null },
  ])
})

test('a save leaves a teammate’s change to another field alone', async ({ page }) => {
  await addCard(page, 'Write brief')
  const other = await otherTab(page)
  await open(page, 'Write brief')
  await open(other, 'Write brief')
  await description(other).fill('From a teammate')
  await button(other, 'Save').click()
  await expect(dialog(other)).toBeHidden()

  await title(page).fill('Write the brief')
  await button(page, 'Save').click()
  await expect(dialog(page)).toBeHidden()

  await open(page, 'Write the brief')
  await expect(description(page)).toHaveValue('From a teammate')
})

test('closing with unsaved changes asks first', async ({ page }) => {
  await addCard(page, 'Write brief')
  await open(page, 'Write brief')
  await title(page).fill('Changed')

  for (const close of [() => button(page, 'Close').click(), () => page.keyboard.press('Escape')]) {
    let asked = ''
    page.once('dialog', (confirm) => {
      asked = confirm.message()
      void confirm.dismiss()
    })
    await close()
    await expect.poll(() => asked).toBe('Discard your unsaved changes?')
    await expect(title(page)).toHaveValue('Changed')
  }

  page.once('dialog', (confirm) => confirm.accept())
  await button(page, 'Close').click()
  await expect(dialog(page)).toBeHidden()
  await expect(cards(page)).toHaveText(['Write brief'])
})

test('going Back with unsaved changes asks first', async ({ page }) => {
  await addCard(page, 'Write brief')
  await open(page, 'Write brief')
  await title(page).fill('Changed')
  const back = () => page.evaluate(() => history.back())

  let asked = ''
  page.once('dialog', (confirm) => {
    asked = confirm.message()
    void confirm.dismiss()
  })
  await back()
  await expect.poll(() => asked).toBe('Discard your unsaved changes?')
  await expect(page).toHaveURL(/\/boards\/\d+$/)
  await expect(title(page)).toHaveValue('Changed')

  page.once('dialog', (confirm) => confirm.accept())
  await back()
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
})

test('a field typed back to what it was is not saved over a teammate’s change', async ({ page }) => {
  await addCard(page, 'Write brief')
  const other = await otherTab(page)
  await open(page, 'Write brief')
  await title(page).fill('Changed')
  await title(page).fill('Write brief')
  await description(page).fill('Mine')
  await open(other, 'Write brief')
  await title(other).fill('From a teammate')
  await button(other, 'Save').click()
  await expect(dialog(other)).toBeHidden()

  // The failed save reloads the Board, bringing the teammate's title.
  await page.route('**/api/cards/*', (route) => route.abort())
  await button(page, 'Save').click()
  await expect(title(page)).toHaveValue('From a teammate')
  await page.unroute('**/api/cards/*')
  const sent = changesSent(page)
  await button(page, 'Save').click()

  await expect(dialog(page)).toBeHidden()
  expect(sent).toEqual([{ description: 'Mine' }])
})

test('a Card with nothing changed closes without asking', async ({ page }) => {
  await addCard(page, 'Write brief')
  let asked = false
  page.on('dialog', (confirm) => {
    asked = true
    void confirm.dismiss()
  })
  const sent = changesSent(page)

  await open(page, 'Write brief')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()

  await open(page, 'Write brief')
  await title(page).fill('Changed')
  await title(page).fill('Write brief')
  await button(page, 'Close').click()
  await expect(dialog(page)).toBeHidden()

  await open(page, 'Write brief')
  await button(page, 'Save').click()
  await expect(dialog(page)).toBeHidden()
  expect(asked).toBe(false)
  expect(sent).toEqual([])
})

test('a half-typed date is not saved as no date', async ({ page }) => {
  await addCard(page, 'Write brief')
  await open(page, 'Write brief')
  await dueDate(page).fill('2099-03-01')
  await button(page, 'Save').click()

  await open(page, 'Write brief')
  await dueDate(page).press('Delete')
  await button(page, 'Save').click()

  await expect(dialog(page).getByRole('alert')).toHaveText('Due date is not a complete date')
  await page.reload()
  await open(page, 'Write brief')
  await expect(dueDate(page)).toHaveValue('2099-03-01')
})

test('a Card is deleted only after confirming', async ({ page }) => {
  await addCard(page, 'Write brief')
  await addCard(page, 'Book venue')
  await open(page, 'Write brief')

  page.once('dialog', (confirm) => confirm.dismiss())
  await button(page, 'Delete card').click()
  await expect(dialog(page)).toBeVisible()

  page.once('dialog', (confirm) => confirm.accept())
  await button(page, 'Delete card').click()
  await expect(dialog(page)).toBeHidden()
  await expect(cards(page)).toHaveText(['Book venue'])
  await page.reload()
  await expect(cards(page)).toHaveText(['Book venue'])
})

for (const action of ['saving', 'deleting']) {
  test(`${action} a Card already deleted says so and reloads the Board`, async ({ page }) => {
    await addCard(page, 'Write brief')
    const other = await otherTab(page)
    await open(page, 'Write brief')
    await open(other, 'Write brief')
    other.once('dialog', (confirm) => confirm.accept())
    await button(other, 'Delete card').click()
    await expect(dialog(other)).toBeHidden()

    if (action === 'saving') {
      await title(page).fill('Changed')
      await button(page, 'Save').click()
    } else {
      page.once('dialog', (confirm) => confirm.accept())
      await button(page, 'Delete card').click()
    }

    await expect(page.getByRole('alert')).toHaveText('Card not found')
    await expect(dialog(page)).toBeHidden()
    await expect(cards(page)).toHaveCount(0)
  })
}

test('a failed save is reported, and what was typed is kept', async ({ page }) => {
  await addCard(page, 'Write brief')
  await open(page, 'Write brief')
  await title(page).fill('Changed')
  await page.route('**/api/cards/*', (route) => route.abort())

  await button(page, 'Save').click()

  await expect(dialog(page).getByRole('alert')).toHaveText('Could not reach the server. Please try again.')
  await expect(title(page)).toHaveValue('Changed')
  await expect(cards(page)).toHaveText(['Write brief'])
})

// At this moment it is already 2 March in Auckland, and still 1 March in Los Angeles.
for (const { timezoneId, overdue } of [
  { timezoneId: 'Pacific/Auckland', overdue: true },
  { timezoneId: 'America/Los_Angeles', overdue: false },
]) {
  test.describe(`in ${timezoneId}`, () => {
    test.use({ timezoneId })

    test(`a Card due 1 March ${overdue ? 'is' : 'is not yet'} Overdue`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2027-03-01T12:00:00Z'))
      await addCard(page, 'Write brief')
      await open(page, 'Write brief')
      await dueDate(page).fill('2027-03-01')
      await button(page, 'Save').click()

      await expect(cards(page)).toContainText('Due 1 Mar 2027')
      await expect(cards(page).getByText('Overdue')).toBeVisible({ visible: overdue })
    })
  })
}

test('long titles and an open Card fit the screen', async ({ page }) => {
  await addCard(page, 'W'.repeat(200))
  expect(await overflow(page)).toBeLessThanOrEqual(0)

  await open(page, 'W'.repeat(200))
  await description(page).fill('M'.repeat(2000))

  const box = (await dialog(page).boundingBox())!
  const viewport = page.viewportSize()!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
  for (const name of ['Save', 'Close', 'Delete card']) await expect(button(page, name)).toBeInViewport()
})
