import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startTestServer } from '../support/server.js'
import { boardSetup } from '../support/users.js'

let server: Awaited<ReturnType<typeof startTestServer>>
const { signedUp, adasBoard } = boardSetup(() => server)

beforeAll(async () => {
  server = await startTestServer()
})
afterAll(async () => {
  await server?.stop()
})

const refusal = { error: 'assigneeId must be a member of the board, or null' }

/** Ada's Board, shared with Grace, with the Card "A" in a List. */
async function sharedBoard() {
  const { ada, stranger, board } = await adasBoard()
  const grace = await signedUp('Grace')
  await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email })
  const list = (await ada.post(`/api/boards/${board.id}/lists`, { name: 'To do' })).body
  const card = (await ada.post(`/api/lists/${list.id}/cards`, { title: 'A' })).body
  /** The Cards as the Board now shows them. */
  const cards = async () => (await ada.get(`/api/boards/${board.id}`)).body.lists[0].cards
  const assignees = async () => (await cards()).map((c: { assigneeId: number | null }) => c.assigneeId)
  return { ada, grace, stranger, board, list, card, cards, assignees }
}

describe('giving a Card to a Member', () => {
  it('can be done when adding it, and shows on the Board', async () => {
    const { ada, grace, list, assignees } = await sharedBoard()

    const added = await ada.post(`/api/lists/${list.id}/cards`, { title: 'B', assigneeId: grace.user.id })

    expect([added.status, added.body.assigneeId]).toEqual([201, grace.user.id])
    expect(await assignees()).toEqual([null, grace.user.id])
  })

  it('can be done, changed and cleared when editing it, and stands through other changes', async () => {
    const { ada, grace, card, cards } = await sharedBoard()
    const path = `/api/cards/${card.id}`

    const given = await ada.patch(path, { assigneeId: grace.user.id })
    const titled = await ada.patch(path, { title: 'Z' })
    const changed = await grace.patch(path, { assigneeId: ada.user.id })
    const cleared = await ada.patch(path, { assigneeId: null })

    expect([given.status, given.body]).toEqual([200, { ...card, assigneeId: grace.user.id }])
    expect(titled.body).toEqual({ ...given.body, title: 'Z' })
    expect(changed.body).toEqual({ ...titled.body, assigneeId: ada.user.id })
    expect(cleared.body).toEqual({ ...changed.body, assigneeId: null })
    expect(await cards()).toEqual([cleared.body])
  })

  it('answers 400 to anyone else, and changes nothing', async () => {
    const { ada, stranger, list, card, cards } = await sharedBoard()

    for (const assigneeId of [stranger.user.id, 999999999, 1e20, 0, -1, 1.5, String(ada.user.id), '', true]) {
      for (const response of [
        await ada.post(`/api/lists/${list.id}/cards`, { title: 'B', assigneeId }),
        await ada.patch(`/api/cards/${card.id}`, { title: 'Z', assigneeId }),
      ]) {
        expect([response.status, response.body]).toEqual([400, refusal])
      }
    }
    expect(await cards()).toEqual([card])
  })
})

describe('losing a Member', () => {
  it.each(['is removed', 'leaves'])('clears them as Assignee on that Board only, when one %s', async (how) => {
    const { ada, grace, board, list, card, assignees } = await sharedBoard()
    await ada.patch(`/api/cards/${card.id}`, { assigneeId: grace.user.id })
    await ada.post(`/api/lists/${list.id}/cards`, { title: 'B', assigneeId: ada.user.id })
    const other = (await ada.post('/api/boards', { name: 'Other' })).body
    await ada.post(`/api/boards/${other.id}/members`, { email: grace.user.email })
    const otherList = (await ada.post(`/api/boards/${other.id}/lists`, { name: 'To do' })).body
    await ada.post(`/api/lists/${otherList.id}/cards`, { title: 'C', assigneeId: grace.user.id })

    const remover = how === 'leaves' ? grace : ada
    expect((await remover.delete(`/api/boards/${board.id}/members/${grace.user.id}`)).status).toBe(204)

    expect(await assignees()).toEqual([null, ada.user.id])
    const untouched = (await grace.get(`/api/boards/${other.id}`)).body.lists[0].cards
    expect(untouched[0].assigneeId).toBe(grace.user.id)
  })

  it('never leaves them as Assignee when Cards are being given to them at that moment', async () => {
    const { ada, grace, board, list, card, assignees } = await sharedBoard()
    const assigneeId = grace.user.id

    const answers = await Promise.all([
      ada.patch(`/api/cards/${card.id}`, { assigneeId }),
      ada.post(`/api/lists/${list.id}/cards`, { title: 'B', assigneeId }),
      ada.delete(`/api/boards/${board.id}/members/${assigneeId}`),
      ada.patch(`/api/cards/${card.id}`, { assigneeId }),
      ada.post(`/api/lists/${list.id}/cards`, { title: 'C', assigneeId }),
    ])

    for (const response of answers) expect([200, 201, 204, 400]).toContain(response.status)
    for (const id of await assignees()) expect(id).toBeNull()
  })
})
