import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'

const newUser = () => ({ name: 'Ada Lovelace', email: `${randomUUID()}@example.com`, password: 'correct horse' })

async function signUp(page: Page, user: ReturnType<typeof newUser>) {
  await page.getByRole('button', { name: 'Sign up', exact: true }).click()
  await page.getByLabel('Name').fill(user.name)
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill(user.password)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
}

async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.locator('form').getByRole('button', { name: 'Log in' }).click()
}

const myBoards = (page: Page) => page.getByRole('heading', { name: 'My boards' })

test('a visitor signs up, stays logged in, logs out and logs in again', async ({ page }) => {
  const user = newUser()
  await page.goto('/')
  await expect(page).toHaveURL('/login')

  await signUp(page, user)
  await expect(myBoards(page)).toBeVisible()
  await expect(page.getByText(user.name)).toBeVisible()

  await page.reload()
  await expect(myBoards(page)).toBeVisible()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/login')
  await page.goto('/')
  await expect(page).toHaveURL('/login')

  await logIn(page, user.email, user.password)
  await expect(myBoards(page)).toBeVisible()
})

test('the screen says clearly what is wrong', async ({ page }) => {
  const user = newUser()
  await page.goto('/login')

  await logIn(page, user.email, user.password)
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password')

  await signUp(page, { ...user, password: 'short' })
  await expect(page.getByRole('alert')).toHaveText('Password must be at least 8 characters')

  await page.getByLabel('Password').fill(user.password)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
  await page.getByRole('button', { name: 'Log out' }).click()
  await signUp(page, user)
  await expect(page.getByRole('alert')).toHaveText('That email is already taken')
})

test('a User whose login has ended is sent to log in', async ({ page, context }) => {
  await page.goto('/login')
  await signUp(page, newUser())
  await expect(myBoards(page)).toBeVisible()

  await context.clearCookies()
  await page.getByRole('button', { name: 'Log out' }).click()

  await expect(page).toHaveURL('/login')
  await expect(page.getByText('Your login has ended. Please log in again.')).toBeVisible()
})

test('logging out does not send the next person to the screen that was left', async ({ page }) => {
  const user = newUser()
  await page.goto('/login')
  await signUp(page, user)
  await expect(myBoards(page)).toBeVisible()
  await page.goto('/boards/123')

  await page.getByRole('button', { name: 'Log out' }).click()
  await logIn(page, user.email, user.password)

  await expect(page).toHaveURL('/')
})

test("opening any screen's address serves the app, and logging in leads back to it", async ({ page }) => {
  const user = newUser()
  await page.goto('/login')
  await signUp(page, user)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL('/login')

  const response = await page.goto('/boards/123')

  expect(response?.status()).toBe(200)
  await expect(page).toHaveURL('/login')
  await logIn(page, user.email, user.password)
  await expect(page).toHaveURL('/boards/123')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('says so when the server cannot be reached', async ({ page }) => {
  await page.goto('/login')
  await page.route('**/api/login', (route) => route.abort())

  await logIn(page, 'ada@example.com', 'correct horse')

  await expect(page.getByRole('alert')).toHaveText('Could not reach the server. Please try again.')
})
