import { randomUUID } from 'node:crypto'
import { expect, type Browser, type Page } from '@playwright/test'

export const newUser = () => ({ name: 'Ada Lovelace', email: `${randomUUID()}@example.com`, password: 'correct horse' })

export async function signUp(page: Page, user = newUser()) {
  await page.getByRole('button', { name: 'Sign up', exact: true }).click()
  await page.getByLabel('Name').fill(user.name)
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill(user.password)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
}

/** Another person, logged in on their own device. */
export async function someoneElse(browser: Browser, name: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const user = { ...newUser(), name }
  await page.goto('/login')
  await signUp(page, user)
  await expect(page.getByRole('heading', { name: 'My boards', exact: true })).toBeVisible()
  return { page, user }
}
