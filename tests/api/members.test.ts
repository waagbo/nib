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

describe('inviting a User', () => {
  it('answers 201 with the User, who can then see the Board', async () => {
    const { ada, stranger: grace, board } = await adasBoard()

    const invited = await ada.post(`/api/boards/${board.id}/members`, {
      email: `  ${grace.user.email.toUpperCase()} `,
    })

    expect([invited.status, invited.body]).toEqual([201, grace.user])
    expect((await grace.get('/api/boards')).body).toEqual([board])
    expect((await grace.get(`/api/boards/${board.id}`)).body.members).toEqual([ada.user, grace.user])
  })

  it('answers 404 for an email no User has', async () => {
    const { ada, board } = await adasBoard()

    const invited = await ada.post(`/api/boards/${board.id}/members`, { email: 'nobody@example.com' })

    expect([invited.status, invited.body]).toEqual([404, { error: 'no user with that email' }])
  })

  it('answers 409 for a User who is already a Member, the Owner included', async () => {
    const { ada, stranger: grace, board } = await adasBoard()
    await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email })

    for (const { user } of [grace, ada]) {
      const again = await ada.post(`/api/boards/${board.id}/members`, { email: user.email })
      expect([again.status, again.body]).toEqual([409, { error: 'that user is already a member' }])
    }
  })

  it.each([
    ['missing', {}, 'email is required'],
    ['blank', { email: '   ' }, 'email must not be empty'],
  ])('answers 400 when the email is %s', async (_, body, error) => {
    const { ada, board } = await adasBoard()

    const invited = await ada.post(`/api/boards/${board.id}/members`, body)

    expect([invited.status, invited.body]).toEqual([400, { error }])
  })

  it('answers 403 to a Member who is not the Owner, and invites nobody', async () => {
    const { ada, stranger: grace, board } = await adasBoard()
    const linus = await signedUp('Linus')
    await ada.post(`/api/boards/${board.id}/members`, { email: grace.user.email })

    const invited = await grace.post(`/api/boards/${board.id}/members`, { email: linus.user.email })

    expect([invited.status, invited.body]).toEqual([403, { error: 'only the Owner can invite members' }])
    expect((await linus.get('/api/boards')).body).toEqual([])
  })

  it('answers 404 to a User who is not a Member, and 401 without a login', async () => {
    const { stranger, board } = await adasBoard()
    const body = { email: stranger.user.email }

    const theirs = await stranger.post(`/api/boards/${board.id}/members`, body)

    expect([theirs.status, theirs.body]).toEqual([404, { error: 'board not found' }])
    expect((await server.client().post(`/api/boards/${board.id}/members`, body)).status).toBe(401)
  })
})

/** Ada's Board with two other Members on it. */
async function sharedBoard() {
  const { ada, stranger, board } = await adasBoard()
  const grace = await signedUp('Grace')
  const linus = await signedUp('Linus')
  for (const { user } of [grace, linus]) await ada.post(`/api/boards/${board.id}/members`, { email: user.email })
  const member = (userId: number | string) => `/api/boards/${board.id}/members/${userId}`
  const members = async () => (await ada.get(`/api/boards/${board.id}`)).body.members
  return { ada, grace, linus, stranger, board, member, members }
}

describe('removing a Member', () => {
  it('answers 204 to the Owner, after which the Board is closed to them', async () => {
    const { ada, grace, linus, board, member, members } = await sharedBoard()

    const removed = await ada.delete(member(grace.user.id))

    expect(removed.status).toBe(204)
    expect(await members()).toEqual([ada.user, linus.user])
    expect((await grace.get('/api/boards')).body).toEqual([])
    expect((await grace.get(`/api/boards/${board.id}`)).status).toBe(404)
    expect((await grace.patch(`/api/boards/${board.id}`, { name: 'Mine' })).status).toBe(404)
  })

  it('answers 204 to a Member leaving', async () => {
    const { ada, grace, linus, member, members } = await sharedBoard()

    expect((await grace.delete(member(grace.user.id))).status).toBe(204)
    expect(await members()).toEqual([ada.user, linus.user])
    expect((await grace.get('/api/boards')).body).toEqual([])
  })

  it('answers 403 to a Member removing someone else, the Owner included', async () => {
    const { ada, grace, linus, member, members } = await sharedBoard()

    for (const { user } of [linus, ada]) {
      const removed = await grace.delete(member(user.id))
      expect([removed.status, removed.body]).toEqual([403, { error: 'only the Owner can remove other members' }])
    }
    expect(await members()).toEqual([ada.user, grace.user, linus.user])
  })

  it('answers 403 to the Owner trying to leave', async () => {
    const { ada, grace, linus, member, members } = await sharedBoard()

    const left = await ada.delete(member(ada.user.id))

    expect([left.status, left.body]).toEqual([403, { error: 'the Owner cannot leave or be removed' }])
    expect(await members()).toEqual([ada.user, grace.user, linus.user])
  })

  it('answers 404 for a User who is not a Member of the Board', async () => {
    const { ada, stranger, member } = await sharedBoard()

    for (const id of [stranger.user.id, '999999999', '99999999999999999999', 'abc']) {
      const removed = await ada.delete(member(id))
      expect([removed.status, removed.body]).toEqual([404, { error: 'member not found' }])
    }
  })

  it('answers 404 to a User who is not a Member, and 401 without a login', async () => {
    const { ada, grace, linus, stranger, member, members } = await sharedBoard()

    for (const id of [grace.user.id, stranger.user.id]) {
      const theirs = await stranger.delete(member(id))
      expect([theirs.status, theirs.body]).toEqual([404, { error: 'board not found' }])
    }
    expect((await server.client().delete(member(grace.user.id))).status).toBe(401)
    expect(await members()).toEqual([ada.user, grace.user, linus.user])
  })
})
