import { expect, test, type Browser, type Page } from '@playwright/test'
import { newUser, signUp } from './users.js'

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const members = (page: Page) => page.getByRole('list', { name: 'Members' }).getByRole('listitem')
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

/** Another person, logged in on their own device. */
async function someoneElse(browser: Browser, name: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const user = { ...newUser(), name }
  await page.goto('/login')
  await signUp(page, user)
  await expect(heading(page, 'My boards')).toBeVisible()
  return { page, user }
}

async function invite(page: Page, email: string) {
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Invite' }).click()
}

let ada: ReturnType<typeof newUser>

test.beforeEach(async ({ page }) => {
  ada = newUser()
  await page.goto('/login')
  await signUp(page, ada)
  await page.getByLabel('Board name').fill('Launch')
  await page.getByRole('button', { name: 'Create board' }).click()
  await expect(heading(page, 'Launch')).toBeVisible()
})

test('the Owner invites a Member, who sees the Board and who owns it', async ({ page, browser }) => {
  const grace = await someoneElse(browser, 'Grace Hopper')
  await expect(members(page)).toHaveText([/Ada Lovelace.*Owner/])

  await invite(page, 'nobody@example.com')
  await expect(page.getByRole('alert')).toHaveText('No user with that email')
  await invite(page, grace.user.email)
  await expect(members(page)).toHaveText([/Ada Lovelace.*Owner/, /Grace Hopper/])
  await expect(page.getByRole('alert')).toBeHidden()
  await expect(page.getByLabel('Email')).toHaveValue('')
  await invite(page, grace.user.email)
  await expect(page.getByRole('alert')).toHaveText('That user is already a member')

  await grace.page.reload()
  await grace.page.getByRole('link', { name: 'Launch' }).click()
  await expect(members(grace.page)).toHaveText([/Ada Lovelace.*Owner/, /Grace Hopper/])
  await expect(grace.page.getByRole('button', { name: 'Invite' })).toBeHidden()
  await expect(grace.page.getByRole('button', { name: /^Remove/ })).toBeHidden()
  await expect(grace.page.getByRole('button', { name: 'Delete board' })).toBeHidden()
  expect(await overflow(page)).toBeLessThanOrEqual(0)
  expect(await overflow(grace.page)).toBeLessThanOrEqual(0)
})

test('a Member leaves a Board', async ({ page, browser }) => {
  const grace = await someoneElse(browser, 'Grace Hopper')
  await invite(page, grace.user.email)
  await expect(members(page)).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Leave board' })).toBeHidden()

  await grace.page.reload()
  await grace.page.getByRole('link', { name: 'Launch' }).click()
  await grace.page.getByRole('button', { name: 'Leave board' }).click()

  await expect(grace.page).toHaveURL('/')
  await expect(grace.page.getByText('You have no boards yet')).toBeVisible()
})

for (const action of ['renaming it', 'leaving it']) {
  test(`someone removed while the Board is open is told on ${action}`, async ({ page, browser }) => {
    const grace = await someoneElse(browser, 'Grace Hopper')
    await invite(page, grace.user.email)
    await expect(members(page)).toHaveCount(2)
    await grace.page.reload()
    await grace.page.getByRole('link', { name: 'Launch' }).click()
    await expect(heading(grace.page, 'Launch')).toBeVisible()

    await page.getByRole('button', { name: 'Remove Grace Hopper' }).click()
    await expect(members(page)).toHaveCount(1)

    if (action === 'renaming it') {
      await grace.page.getByRole('button', { name: 'Rename' }).click()
      await grace.page.getByRole('button', { name: 'Save' }).click()
    } else {
      await grace.page.getByRole('button', { name: 'Leave board' }).click()
    }

    await expect(grace.page).toHaveURL('/')
    const notice = grace.page.getByText('That board is no longer available to you.')
    await expect(notice).toBeVisible()
    await grace.page.reload()
    await expect(grace.page.getByText('You have no boards yet')).toBeVisible()
    await expect(notice).toBeHidden()
  })
}

test('removing someone who has already left says so and updates the Members', async ({ page, browser }) => {
  const grace = await someoneElse(browser, 'Grace Hopper')
  await invite(page, grace.user.email)
  await expect(members(page)).toHaveCount(2)
  await grace.page.reload()
  await grace.page.getByRole('link', { name: 'Launch' }).click()
  await grace.page.getByRole('button', { name: 'Leave board' }).click()
  await expect(grace.page).toHaveURL('/')

  await page.getByRole('button', { name: 'Remove Grace Hopper' }).click()

  await expect(page.getByRole('alert')).toHaveText('Member not found')
  await expect(members(page)).toHaveCount(1)
})

test('inviting someone who was invited elsewhere shows them among the Members', async ({ page, context, browser }) => {
  const grace = await someoneElse(browser, 'Grace Hopper')
  const otherTab = await context.newPage()
  await otherTab.goto(page.url())
  await invite(otherTab, grace.user.email)
  await expect(members(otherTab)).toHaveCount(2)

  await invite(page, grace.user.email)

  await expect(page.getByRole('alert')).toHaveText('That user is already a member')
  await expect(members(page)).toHaveCount(2)
})

test('a Member cannot leave while another change is being saved', async ({ page, browser }) => {
  const grace = await someoneElse(browser, 'Grace Hopper')
  await invite(page, grace.user.email)
  await expect(members(page)).toHaveCount(2)
  await grace.page.reload()
  await grace.page.getByRole('link', { name: 'Launch' }).click()
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  await grace.page.route('**/api/boards/*', async (route) => {
    if (route.request().method() === 'PATCH') await held
    await route.continue()
  })

  await grace.page.getByRole('button', { name: 'Rename' }).click()
  await grace.page.getByRole('button', { name: 'Save' }).click()

  await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeDisabled()
  release()
  await expect(grace.page.getByRole('button', { name: 'Leave board' })).toBeEnabled()
})
