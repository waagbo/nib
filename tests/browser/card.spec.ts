import { expect, type Page, test } from '@playwright/test'
import { addCard, addList, answered, card, createBoard, PASSWORD, signUp, titles } from './helpers'

async function withCard(page: Page) {
  await createBoard(page)
  await addList(page, 'To do')
  await addCard(page, 'To do', 'Draft')
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Card' })

/** Answers the next question the app asks, and gives back what it asked. */
function answerNext(page: Page, accept: boolean) {
  return new Promise<string>((resolve) => {
    page.once('dialog', (question) => {
      resolve(question.message())
      return accept ? question.accept() : question.dismiss()
    })
  })
}

test('every field of a card is edited and saved with the button, sending only what changed', async ({ browser }) => {
  const { page } = await signUp(browser)
  await withCard(page)

  await card(page, 'Draft').click()
  await expect(dialog(page).getByRole('button', { name: 'Save' })).toBeDisabled()
  await dialog(page).getByLabel('Title').fill('Final')
  await dialog(page).getByLabel('Description').fill('All the details')
  await dialog(page).getByLabel('Due date').fill('2031-05-04')
  await dialog(page).getByLabel('Assigned to').selectOption({ label: 'Ada' })
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(dialog(page)).toBeHidden()

  await page.reload()
  await expect(card(page, 'Final')).toContainText('Ada')
  await expect(card(page, 'Final')).toContainText('2031')
  await card(page, 'Final').press('Enter')
  await expect(dialog(page).getByLabel('Description')).toHaveValue('All the details')
  await expect(dialog(page).getByLabel('Due date')).toHaveValue('2031-05-04')

  await dialog(page).getByLabel('Description').fill('New details')
  const request = page.waitForRequest((r) => r.method() === 'PATCH')
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  expect((await request).postDataJSON()).toEqual({ description: 'New details' })
})

test('the app asks before it throws away unsaved text', async ({ browser }) => {
  const { page } = await signUp(browser)
  await withCard(page)

  // Nothing to lose, nothing asked.
  await card(page, 'Draft').click()
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()

  await card(page, 'Draft').click()
  await dialog(page).getByLabel('Description').fill('Precious words')
  for (const close of [
    () => dialog(page).getByRole('button', { name: 'Close' }).click(),
    () => page.keyboard.press('Escape'),
    () => page.keyboard.press('Escape'),
    () => page.evaluate(() => history.back()),
  ]) {
    const asked = answerNext(page, false)
    await close()
    expect(await asked).toBe('Throw away your unsaved text?')
    await expect(dialog(page).getByLabel('Description')).toHaveValue('Precious words')
  }
  await expect(page.getByRole('heading', { name: 'Launch', level: 1 })).toBeVisible()

  const asked = answerNext(page, true)
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await asked
  await expect(dialog(page)).toBeHidden()
  await card(page, 'Draft').click()
  await expect(dialog(page).getByLabel('Description')).toHaveValue('')
})

test('deleting a card asks first', async ({ browser }) => {
  const { page } = await signUp(browser)
  await withCard(page)

  await card(page, 'Draft').click()
  let asked = answerNext(page, false)
  await dialog(page).getByRole('button', { name: 'Delete card' }).click()
  expect(await asked).toBe('Delete the card "Draft"? This cannot be undone.')
  await expect(dialog(page)).toBeVisible()

  asked = answerNext(page, true)
  await dialog(page).getByRole('button', { name: 'Delete card' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(titles(page, 'To do')).toHaveCount(0)
})

test('unsaved text in a card survives an expired login', async ({ browser }) => {
  const { page, context, email } = await signUp(browser)
  await withCard(page)

  await card(page, 'Draft').click()
  await dialog(page).getByLabel('Description').fill('Precious words')
  await context.clearCookies()
  await dialog(page).getByRole('button', { name: 'Save' }).click()

  const login = page.getByRole('dialog', { name: 'Log in again' })
  await expect(login).toBeVisible()
  // It cannot be dismissed.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(login.getByLabel('Email')).toHaveValue(email)
  await login.getByLabel('Password').fill(PASSWORD)
  await login.getByRole('button', { name: 'Log in' }).click()
  await expect(login).toBeHidden()

  await expect(dialog(page).getByLabel('Description')).toHaveValue('Precious words')
  const saved = answered(page, 'PATCH', /cards/)
  await dialog(page).getByRole('button', { name: 'Save' }).click()
  expect((await saved).status()).toBe(200)
})
