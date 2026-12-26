import { expect, test, type Page } from '@playwright/test'
import { signUp } from './users.js'

const names = (page: Page) => page.getByRole('list', { name: 'Lists' }).getByRole('heading')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

async function addList(page: Page, name: string) {
  await page.getByLabel('New list').fill(name)
  await button(page, 'Add list').click()
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
}

/** The same Board in a second tab, which the first knows nothing about. */
async function otherTab(page: Page) {
  const other = await page.context().newPage()
  await other.goto(page.url())
  return other
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await signUp(page)
  await page.getByLabel('Board name').fill('Launch')
  await button(page, 'Create board').click()
  await expect(page.getByRole('heading', { name: 'Launch', exact: true })).toBeVisible()
})

test('a Member adds Lists and reorders them, and the order survives a reload', async ({ page }) => {
  await addList(page, 'To do')
  await addList(page, 'Doing')
  await addList(page, 'Done')
  await expect(names(page)).toHaveText(['To do', 'Doing', 'Done'])
  await expect(page.getByLabel('New list')).toHaveValue('')
  await expect(button(page, 'Move To do left')).toBeDisabled()
  await expect(button(page, 'Move Done right')).toBeDisabled()

  await button(page, 'Move Done left').click()
  await expect(names(page)).toHaveText(['To do', 'Done', 'Doing'])
  await button(page, 'Move To do right').click()
  await expect(names(page)).toHaveText(['Done', 'To do', 'Doing'])

  await page.reload()
  await expect(names(page)).toHaveText(['Done', 'To do', 'Doing'])
})

test('a Member renames a List', async ({ page }) => {
  await addList(page, 'To do')

  await button(page, 'Rename To do').click()
  await page.getByLabel('List name').fill('   ')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText('Name must not be empty')

  await page.getByLabel('List name').fill('Backlog')
  await button(page, 'Save').click()
  await expect(names(page)).toHaveText(['Backlog'])
  await expect(page.getByRole('alert')).toBeHidden()
  await page.reload()
  await expect(names(page)).toHaveText(['Backlog'])
})

test('a List is deleted only after confirming', async ({ page }) => {
  await addList(page, 'To do')
  await addList(page, 'Done')

  page.once('dialog', (dialog) => dialog.dismiss())
  await button(page, 'Delete To do').click()
  await page.reload()
  await expect(names(page)).toHaveText(['To do', 'Done'])

  page.once('dialog', (dialog) => dialog.accept())
  await button(page, 'Delete To do').click()
  await expect(names(page)).toHaveText(['Done'])
  await expect(button(page, 'Move Done left')).toBeDisabled()
  await page.reload()
  await expect(names(page)).toHaveText(['Done'])
})

for (const action of ['renaming', 'moving', 'deleting']) {
  test(`${action} a List already deleted says so and reloads the Board`, async ({ page }) => {
    await addList(page, 'To do')
    await addList(page, 'Done')
    const other = await otherTab(page)
    other.once('dialog', (dialog) => dialog.accept())
    await button(other, 'Delete Done').click()
    await expect(names(other)).toHaveText(['To do'])

    if (action === 'renaming') {
      await button(page, 'Rename Done').click()
      await button(page, 'Save').click()
    } else if (action === 'moving') {
      await button(page, 'Move Done left').click()
    } else {
      page.once('dialog', (dialog) => dialog.accept())
      await button(page, 'Delete Done').click()
    }

    await expect(page.getByRole('alert')).toHaveText('List not found')
    await expect(names(page)).toHaveText(['To do'])
  })
}

test('a failed change is reported and the Board reloaded', async ({ page }) => {
  await addList(page, 'To do')
  const other = await otherTab(page)
  await addList(other, 'Done')
  await page.route('**/api/lists/*', (route) => route.abort())

  page.once('dialog', (dialog) => dialog.accept())
  await button(page, 'Delete To do').click()

  await expect(page.getByRole('alert')).toHaveText('Could not reach the server. Please try again.')
  await expect(names(page)).toHaveText(['To do', 'Done'])
})

test('many Lists with long names scroll among themselves, not the whole screen', async ({ page }) => {
  for (const letter of ['W', 'M', 'Q', 'O', 'G']) await addList(page, letter.repeat(100))

  expect(await overflow(page)).toBeLessThanOrEqual(0)
})

test('after a move the Lists are in the order everyone else sees', async ({ page }) => {
  for (const name of ['A', 'B', 'C']) await addList(page, name)
  const other = await otherTab(page)
  await button(other, 'Move C left').click()
  await expect(names(other)).toHaveText(['A', 'C', 'B'])
  await button(other, 'Move C left').click()
  await expect(names(other)).toHaveText(['C', 'A', 'B'])

  await button(page, 'Move B left').click()

  // The server had C, A, B, and put B first. This screen had A, B, C.
  await expect(names(page)).toHaveText(['B', 'C', 'A'])
})

test('a name cannot be typed over while a List is being added', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/boards/*/lists', async (route) => {
    await held
    await route.continue()
  })

  await page.getByLabel('New list').fill('To do')
  await button(page, 'Add list').click()

  await expect(page.getByLabel('New list')).not.toBeEditable()
  release()
  await expect(page.getByLabel('New list')).toBeEditable()
  await expect(page.getByLabel('New list')).toHaveValue('')
})

test('a moved List stays in view', async ({ page }) => {
  for (const name of ['A', 'B', 'C', 'D', 'E', 'F']) await addList(page, name)
  const moved = page.getByRole('heading', { name: 'A', exact: true })
  await moved.scrollIntoViewIfNeeded()

  for (let place = 1; place <= 5; place++) {
    await button(page, 'Move A right').click()
    await expect(names(page).nth(place)).toHaveText('A')
    await expect(moved).toBeInViewport({ ratio: 1 })
  }
})
