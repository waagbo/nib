import { expect, test, type Page } from '@playwright/test'
import { newUser, signUp } from './users.js'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const cards = (page: Page) => page.getByRole('list', { name: 'Cards in To do' }).getByRole('listitem')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' })
const assignee = (page: Page) => dialog(page).getByLabel('Assignee')
const open = (page: Page) => cards(page).getByRole('button', { name: 'Write brief' }).click()

const grace = { ...newUser(), name: 'Grace Hopper' }

/** Ada's Board, with Grace as a Member and one Card. Grace signs up first, elsewhere. */
test.beforeEach(async ({ page, browser }) => {
  grace.email = newUser().email
  const elsewhere = await browser.newContext()
  const theirs = await elsewhere.newPage()
  await theirs.goto('/login')
  await signUp(theirs, grace)
  await expect(theirs.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await elsewhere.close()

  await page.goto('/login')
  await signUp(page)
  await page.getByLabel('Board name').fill('Launch')
  await button(page, 'Create board').click()
  await page.getByLabel('Email').fill(grace.email)
  await button(page, 'Invite').click()
  await page.getByLabel('New list').fill('To do')
  await button(page, 'Add list').click()
  await page.getByLabel('New card in To do').fill('Write brief')
  await button(page, 'Add card to To do').click()
  await expect(cards(page)).toHaveText(['Write brief'])
})

test('a Member assigns a Card, sees who has it, and clears it', async ({ page }) => {
  await open(page)
  await expect(assignee(page).getByRole('option')).toHaveText(['No one', 'Ada Lovelace', 'Grace Hopper'])
  await expect(assignee(page)).toHaveValue('')
  await assignee(page).selectOption('Grace Hopper')
  await button(page, 'Save').click()
  await expect(dialog(page)).toBeHidden()
  await expect(cards(page)).toContainText('Assignee: Grace Hopper')

  await page.reload()
  await expect(cards(page)).toContainText('Assignee: Grace Hopper')
  await open(page)
  await assignee(page).selectOption('No one')
  await button(page, 'Save').click()
  await expect(cards(page)).toHaveText(['Write brief'])
})

test('removing a Member takes them off their Cards at once, and for good', async ({ page }) => {
  await open(page)
  await assignee(page).selectOption('Grace Hopper')
  await button(page, 'Save').click()

  await button(page, 'Remove Grace Hopper').click()
  await expect(cards(page)).toHaveText(['Write brief'])
  await page.getByLabel('Email').fill(grace.email)
  await button(page, 'Invite').click()

  await expect(page.getByRole('list', { name: 'Members' }).getByRole('listitem')).toHaveCount(2)
  await expect(cards(page)).toHaveText(['Write brief'])
})

test('choosing someone who has just left says so, and no longer offers them', async ({ page, context }) => {
  await open(page)
  const other = await context.newPage()
  await other.goto(page.url())
  await assignee(page).selectOption('Grace Hopper')
  await button(other, 'Remove Grace Hopper').click()
  await expect(button(other, 'Remove Grace Hopper')).toBeHidden()

  await button(page, 'Save').click()

  await expect(dialog(page).getByRole('alert')).toHaveText('AssigneeId must be a member of the board, or null')
  await expect(assignee(page).getByRole('option')).toHaveText(['No one', 'Ada Lovelace'])
  await expect(assignee(page)).toHaveValue('')
  // Nothing is left to save.
  await button(page, 'Save').click()
  await expect(dialog(page)).toBeHidden()
})

test('Members who share a name can be told apart, and long names fit the screen', async ({ page, browser }) => {
  const name = 'W'.repeat(100)
  const twins = [
    { ...newUser(), name },
    { ...newUser(), name },
  ]
  for (const twin of twins) {
    const elsewhere = await browser.newContext()
    const theirs = await elsewhere.newPage()
    await theirs.goto('/login')
    await signUp(theirs, twin)
    await expect(theirs.getByRole('heading', { name: 'My boards' })).toBeVisible()
    await elsewhere.close()
    await page.getByLabel('Email').fill(twin.email)
    await button(page, 'Invite').click()
    await expect(page.getByRole('list', { name: 'Members' }).getByText(twin.email)).toBeVisible()
  }

  await open(page)
  await assignee(page).selectOption(`${name} (${twins[1]!.email})`)
  const box = (await assignee(page).boundingBox())!
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await button(page, 'Save').click()

  await expect(cards(page)).toContainText(`Assignee: ${name} (${twins[1]!.email})`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
