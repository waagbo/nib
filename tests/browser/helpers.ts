import { type Browser, expect, type Locator, type Page, type BrowserContextOptions } from '@playwright/test'

let count = 0
const unique = () => `${Date.now().toString(36)}${process.pid}${++count}`

/** A person with their own browser, coming from their own address so sign-up limits do not add up. */
export async function person(browser: Browser, name: string, options: BrowserContextOptions = {}) {
  count++
  const context = await browser.newContext({
    ...options,
    extraHTTPHeaders: { 'x-forwarded-for': `203.0.${process.pid % 250}.${count % 250}` },
  })
  const page = await context.newPage()
  const email = `${name.split(' ')[0].toLowerCase()}-${unique()}@example.com`
  return { page, context, name, email }
}

export const PASSWORD = 'correct horse'

export async function signUp(browser: Browser, name = 'Ada', options: BrowserContextOptions = {}) {
  const someone = await person(browser, name, options)
  const { page, email } = someone
  await page.goto('/')
  await page.getByRole('button', { name: 'New here? Sign up' }).click()
  await page.getByLabel('Name').fill(name)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign up', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  return someone
}

export async function createBoard(page: Page, name = 'Launch') {
  await page.getByLabel('Board name').fill(name)
  await page.getByRole('button', { name: 'Create board' }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
}

export const list = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
export const card = (page: Page, title: string) => page.getByRole('button', { name: `Card: ${title}`, exact: true })
export const titles = (page: Page, listName: string) => list(page, listName).locator('[data-card-title]')

export async function addList(page: Page, name: string) {
  await page.getByLabel('New list name').fill(name)
  await page.getByRole('button', { name: 'Add list' }).click()
  await expect(list(page, name)).toBeVisible()
}

export async function addCard(page: Page, listName: string, title: string) {
  await page.getByLabel(`New card in ${listName}`).fill(title)
  await list(page, listName).getByRole('button', { name: 'Add card' }).click()
  await expect(card(page, title)).toBeVisible()
}

/** Drags with the mouse, in steps, the way a hand does. */
export async function drag(page: Page, what: Locator, onto: Locator) {
  const from = (await what.boundingBox())!
  const to = (await onto.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 20 })
  await page.mouse.up()
}

/** Resolves when the server has answered the next request that matches. */
export const answered = (page: Page, method: string, path: RegExp) =>
  page.waitForResponse((r) => r.request().method() === method && path.test(new URL(r.url()).pathname))
