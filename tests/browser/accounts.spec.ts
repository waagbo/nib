import { expect, test } from '@playwright/test'
import { createBoard, PASSWORD, signUp } from './helpers'

test('log out, and log in again at the same board', async ({ browser }) => {
  const { page, email } = await signUp(browser)
  await createBoard(page)
  const address = page.url()

  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
  await page.goto(address)

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('wrong horse')
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Wrong email or password')

  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Launch', level: 1 })).toBeVisible()
})

test('after logging out, the next person does not see the last one’s page', async ({ browser }) => {
  const { page } = await signUp(browser)
  await createBoard(page)
  await page.getByRole('button', { name: 'Log out' }).click()
  await expect(page).toHaveURL(/\/$/)
})
