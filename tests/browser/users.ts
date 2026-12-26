import { randomUUID } from 'node:crypto'
import type { Page } from '@playwright/test'

export const newUser = () => ({ name: 'Ada Lovelace', email: `${randomUUID()}@example.com`, password: 'correct horse' })

export async function signUp(page: Page, user = newUser()) {
  await page.getByRole('button', { name: 'Sign up', exact: true }).click()
  await page.getByLabel('Name').fill(user.name)
  await page.getByLabel('Email').fill(user.email)
  await page.getByLabel('Password').fill(user.password)
  await page.locator('form').getByRole('button', { name: 'Sign up' }).click()
}
