import { expect, test } from '@playwright/test'
import { addList, createBoard, PASSWORD, signUp } from './helpers'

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

test('an expired login leaves no error behind once the person is in again', async ({ browser }) => {
  const { page, context } = await signUp(browser)
  await createBoard(page)

  await context.clearCookies()
  page.once('dialog', (question) => question.accept())
  await page.getByRole('button', { name: 'Delete board' }).click()

  const login = page.getByRole('dialog', { name: 'Log in again' })
  await login.getByLabel('Password').fill(PASSWORD)
  await login.getByRole('button', { name: 'Log in' }).click()
  await expect(login).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Launch', level: 1 })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a failed deletion is reported, and the message goes when the next change works', async ({ browser }) => {
  const { page } = await signUp(browser)
  await createBoard(page)

  await page.route('**/api/boards/*', (route) =>
    route.request().method() === 'DELETE' ? route.abort() : route.continue(),
  )
  page.once('dialog', (question) => question.accept())
  await page.getByRole('button', { name: 'Delete board' }).click()
  await expect(page.getByRole('alert')).toHaveText('Could not reach the server')

  await addList(page, 'To do')
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('a server that cannot be reached is reported where the person is, and not later', async ({ browser }) => {
  const { page, email } = await signUp(browser)
  await page.getByRole('button', { name: 'Log out' }).click()

  await page.route('**/api/me', (route) => route.abort())
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText('Could not reach the server')

  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
