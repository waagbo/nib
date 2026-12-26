import { expect, type Page, test } from '@playwright/test'
import { addCard, addList, card, createBoard, signUp } from './helpers'

async function withDueCard(page: Page, due: string) {
  await createBoard(page)
  await addList(page, 'Done')
  await addCard(page, 'Done', 'Report')
  await card(page, 'Report').click()
  await page.getByLabel('Due date').fill(due)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

// One moment: the evening of 10 March in Los Angeles, already the 11th in Auckland.
const moment = new Date('2030-03-11T03:00:00Z')

for (const [timezoneId, overdue] of [
  ['America/Los_Angeles', false],
  ['Pacific/Auckland', true],
] as const) {
  test(`a card due on 10 March is ${overdue ? '' : 'not yet '}overdue in ${timezoneId}`, async ({ browser }) => {
    const { page } = await signUp(browser, 'Ada', { timezoneId })
    await page.clock.setFixedTime(moment)
    await withDueCard(page, '2030-03-10')
    await expect(card(page, 'Report')).toContainText('10')
    await expect(card(page, 'Report').getByText('Overdue')).toHaveCount(overdue ? 1 : 0)
  })
}

test('a board left open marks the card when the day turns', async ({ browser }) => {
  const { page } = await signUp(browser, 'Ada', { timezoneId: 'Europe/Oslo' })
  await page.clock.install({ time: new Date('2030-03-10T23:58:00+01:00') })
  await withDueCard(page, '2030-03-10')
  await expect(card(page, 'Report').getByText('Overdue')).toHaveCount(0)
  await page.clock.fastForward('05:00')
  await expect(card(page, 'Report').getByText('Overdue')).toBeVisible()
})
