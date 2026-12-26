import { expect, type Page, test } from '@playwright/test'
import { addCard, addList, card, createBoard, list, signUp, titles } from './helpers'

const names = (page: Page) => page.getByRole('region').getByRole('heading', { level: 2 })
const members = (page: Page) => page.getByRole('dialog', { name: 'Members' })

function answerNext(page: Page, accept: boolean) {
  return new Promise<string>((resolve) => {
    page.once('dialog', (question) => {
      resolve(question.message())
      return accept ? question.accept() : question.dismiss()
    })
  })
}

async function openMembers(page: Page) {
  await page.getByRole('button', { name: /^Members/ }).click()
}

async function invite(page: Page, email: string) {
  await openMembers(page)
  await members(page).getByLabel('Email to invite').fill(email)
  await members(page).getByRole('button', { name: 'Invite' }).click()
}

const closeMembers = (page: Page) => members(page).getByRole('button', { name: 'Close' }).click()

test('lists are renamed, moved left and right, and deleted after a question', async ({ browser }) => {
  const { page } = await signUp(browser)
  await createBoard(page)
  await addList(page, 'To do')
  await addList(page, 'Done')

  await expect(page.getByRole('button', { name: 'Move left: To do' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Move right: Done' })).toBeDisabled()
  await page.getByRole('button', { name: 'Move left: Done' }).click()
  await expect(names(page)).toHaveText(['Done', 'To do'])
  await page.getByRole('button', { name: 'Move right: Done' }).click()
  await expect(names(page)).toHaveText(['To do', 'Done'])

  await list(page, 'To do').getByRole('button', { name: 'To do', exact: true }).click()
  await page.getByLabel('List name', { exact: true }).fill('Doing')
  await page.getByLabel('List name', { exact: true }).press('Enter')
  await expect(names(page)).toHaveText(['Doing', 'Done'])

  await addCard(page, 'Doing', 'x')
  let asked = answerNext(page, false)
  await page.getByRole('button', { name: 'Delete list: Doing' }).click()
  expect(await asked).toBe('Delete the list "Doing" and its 1 card? This cannot be undone.')
  await expect(names(page)).toHaveText(['Doing', 'Done'])
  asked = answerNext(page, true)
  await page.getByRole('button', { name: 'Delete list: Doing' }).click()
  await expect(names(page)).toHaveText(['Done'])
  await page.reload()
  await expect(names(page)).toHaveText(['Done'])
})

test('the owner renames and deletes a board', async ({ browser }) => {
  const { page } = await signUp(browser)
  await createBoard(page)

  await page.getByRole('button', { name: 'Rename board' }).click()
  await page.getByLabel('Board name').fill('Ship it')
  await page.getByLabel('Board name').press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ship it')

  let asked = answerNext(page, false)
  await page.getByRole('button', { name: 'Delete board' }).click()
  expect(await asked).toBe('Delete the board "Ship it" with all its lists and cards? This cannot be undone.')
  asked = answerNext(page, true)
  await page.getByRole('button', { name: 'Delete board' }).click()
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Ship it' })).toHaveCount(0)
})

test('the owner invites and removes; a member sees no owner actions and can leave', async ({ browser }) => {
  const ada = await signUp(browser, 'Ada')
  const bob = await signUp(browser, 'Bob')
  await createBoard(ada.page)

  await invite(ada.page, 'nobody@example.com')
  await expect(members(ada.page).getByRole('alert')).toHaveText('No account has that email. Ask them to sign up first.')
  await members(ada.page).getByLabel('Email to invite').fill(bob.email)
  await members(ada.page).getByRole('button', { name: 'Invite' }).click()
  await expect(members(ada.page)).toContainText(bob.email)

  await bob.page.reload()
  await bob.page.getByRole('link', { name: 'Launch' }).click()
  await expect(bob.page.getByRole('heading', { level: 1 })).toHaveText('Launch')
  await expect(bob.page.getByRole('button', { name: 'Rename board' })).toHaveCount(0)
  await expect(bob.page.getByRole('button', { name: 'Delete board' })).toHaveCount(0)
  await openMembers(bob.page)
  await expect(members(bob.page)).toContainText(ada.email)
  await expect(members(bob.page).getByLabel('Email to invite')).toHaveCount(0)
  await expect(members(bob.page).getByRole('button', { name: /^Remove/ })).toHaveCount(0)

  let asked = answerNext(bob.page, true)
  await members(bob.page).getByRole('button', { name: 'Leave board' }).click()
  expect(await asked).toBe('Leave the board "Launch"? Cards assigned to you will have nobody.')
  await expect(bob.page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await expect(bob.page.getByRole('link', { name: 'Launch' })).toHaveCount(0)

  await closeMembers(ada.page)
  await ada.page.reload()
  await invite(ada.page, bob.email)
  asked = answerNext(ada.page, true)
  await members(ada.page).getByRole('button', { name: 'Remove Bob' }).click()
  expect(await asked).toBe('Remove Bob from the board? Cards assigned to them will have nobody.')
  await expect(members(ada.page)).not.toContainText(bob.email)
})

test('when someone else has deleted it, the app says so and shows the board as it is', async ({ browser }) => {
  const ada = await signUp(browser, 'Ada')
  const bob = await signUp(browser, 'Bob')
  await createBoard(ada.page)
  await invite(ada.page, bob.email)
  await closeMembers(ada.page)
  await addList(ada.page, 'To do')
  await addCard(ada.page, 'To do', 'one')
  await addCard(ada.page, 'To do', 'two')
  await bob.page.reload()
  await bob.page.getByRole('link', { name: 'Launch' }).click()
  await card(bob.page, 'two').click()
  await bob.page.getByLabel('Description').fill('Precious words')

  await card(ada.page, 'two').click()
  answerNext(ada.page, true)
  await ada.page.getByRole('button', { name: 'Delete card' }).click()
  await expect(titles(ada.page, 'To do')).toHaveText(['one'])

  // Bob saves the card that is gone. The text stays until Bob lets go of it.
  await bob.page.getByRole('button', { name: 'Save' }).click()
  const open = bob.page.getByRole('dialog', { name: 'Card' })
  await expect(open.getByRole('alert')).toHaveText(
    'This card was deleted by someone else. Copy anything you want to keep.',
  )
  await expect(open.getByLabel('Description')).toHaveValue('Precious words')
  answerNext(bob.page, true)
  await open.getByRole('button', { name: 'Close' }).click()
  await expect(titles(bob.page, 'To do')).toHaveText(['one'])
  await expect(bob.page.getByRole('alert')).toHaveText('That was already deleted. The board has been reloaded.')

  // And the whole board.
  answerNext(ada.page, true)
  await ada.page.getByRole('button', { name: 'Delete board' }).click()
  await addBobCard(bob.page)
  await expect(bob.page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await expect(bob.page.getByRole('alert')).toHaveText(
    'That board no longer exists, or you are no longer a member of it.',
  )
})

async function addBobCard(page: Page) {
  await page.getByLabel('New card in To do').fill('late')
  await list(page, 'To do').getByRole('button', { name: 'Add card' }).click()
}

test('unsaved text stays on screen when the whole board is taken away', async ({ browser }) => {
  const ada = await signUp(browser, 'Ada')
  const bob = await signUp(browser, 'Bob')
  await createBoard(ada.page)
  await invite(ada.page, bob.email)
  await closeMembers(ada.page)
  await addList(ada.page, 'To do')
  await addCard(ada.page, 'To do', 'one')
  await bob.page.reload()
  await bob.page.getByRole('link', { name: 'Launch' }).click()
  await card(bob.page, 'one').click()
  await bob.page.getByLabel('Description').fill('Precious words')

  answerNext(ada.page, true)
  await ada.page.getByRole('button', { name: 'Delete board' }).click()
  await expect(ada.page.getByRole('heading', { name: 'My boards' })).toBeVisible()

  await bob.page.getByRole('button', { name: 'Save' }).click()
  const open = bob.page.getByRole('dialog', { name: 'Card' })
  await expect(open.getByRole('alert')).toHaveText(
    'This board was deleted, or you are no longer a member of it. Copy anything you want to keep.',
  )
  await expect(open.getByLabel('Description')).toHaveValue('Precious words')
  answerNext(bob.page, true)
  await open.getByRole('button', { name: 'Close' }).click()
  await expect(bob.page.getByRole('heading', { name: 'My boards' })).toBeVisible()
})

test('Back does not return to a board that is gone', async ({ browser }) => {
  const { page } = await signUp(browser)
  const gone = page.getByRole('alert')

  // An address of a board that does not exist.
  await page.goto('/boards/999999')
  await expect(gone).toHaveText('That board no longer exists, or you are no longer a member of it.')
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await expect(gone).toHaveCount(0)

  // A board this person has just deleted.
  await createBoard(page)
  page.once('dialog', (question) => question.accept())
  await page.getByRole('button', { name: 'Delete board' }).click()
  await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/$/)
  await expect(gone).toHaveCount(0)
})
