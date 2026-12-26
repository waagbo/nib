import { expect, test, type Page } from '@playwright/test'
import { signUp } from './users.js'

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })

async function createBoard(page: Page, name: string) {
  await page.getByLabel('Board name').fill(name)
  await page.getByRole('button', { name: 'Create board' }).click()
  await expect(heading(page, name)).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.goto('/login')
  await signUp(page)
  await expect(heading(page, 'My boards')).toBeVisible()
})

test('a new User makes a Board and finds it again on the front page', async ({ page }) => {
  await expect(page.getByText('You have no boards yet. Make your first one:')).toBeVisible()

  await createBoard(page, 'Launch')
  await expect(page).toHaveURL(/\/boards\/\d+$/)
  await page.reload()
  await expect(heading(page, 'Launch')).toBeVisible()

  await page.getByRole('link', { name: 'My boards' }).click()
  await expect(page.getByText('You have no boards yet')).toBeHidden()
  await page.getByRole('link', { name: 'Launch' }).click()
  await expect(heading(page, 'Launch')).toBeVisible()
})

test('a Member renames a Board', async ({ page }) => {
  await createBoard(page, 'Launch')

  await page.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Board name').fill('   ')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('Name must not be empty')

  await page.getByLabel('Board name').fill('Lift-off')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(heading(page, 'Lift-off')).toBeVisible()
  await page.reload()
  await expect(heading(page, 'Lift-off')).toBeVisible()
})

test('the Owner deletes a Board only after confirming', async ({ page }) => {
  await createBoard(page, 'Launch')

  page.once('dialog', (dialog) => dialog.dismiss())
  await page.getByRole('button', { name: 'Delete board' }).click()
  await page.reload()
  await expect(heading(page, 'Launch')).toBeVisible()

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete board' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByText('You have no boards yet')).toBeVisible()
})

test('a long name does not make the screen scroll sideways', async ({ page }) => {
  const name = 'W'.repeat(100)
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

  await createBoard(page, name)
  expect(await overflow()).toBeLessThanOrEqual(0)
  await page.getByRole('link', { name: 'My boards' }).click()
  await expect(page.getByRole('link', { name })).toBeVisible()
  expect(await overflow()).toBeLessThanOrEqual(0)
})

test("a Board that is not there says so and leads back to the User's Boards", async ({ page }) => {
  await page.goto('/boards/999999999')

  await expect(heading(page, 'Board not found')).toBeVisible()
  await page.getByRole('link', { name: 'My boards' }).click()
  await expect(heading(page, 'My boards')).toBeVisible()
})

test('a rename cannot be cancelled once it is being saved', async ({ page }) => {
  await createBoard(page, 'Launch')
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/api/boards/*', async (route) => {
    if (route.request().method() === 'PATCH') await held
    await route.continue()
  })

  await page.getByRole('button', { name: 'Rename' }).click()
  await page.getByLabel('Board name').fill('Lift-off')
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('button', { name: 'Cancel' })).toBeDisabled()
  release()
  await expect(heading(page, 'Lift-off')).toBeVisible()
})

test('a failed delete is reported, and the message does not follow into renaming', async ({ page }) => {
  await createBoard(page, 'Launch')
  await page.route('**/api/boards/*', (route) =>
    route.request().method() === 'DELETE' ? route.abort() : route.continue(),
  )

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Delete board' }).click()
  await expect(page.getByRole('alert')).toHaveText('Could not reach the server. Please try again.')

  await page.getByRole('button', { name: 'Rename' }).click()
  await expect(page.getByRole('alert')).toBeHidden()
})
