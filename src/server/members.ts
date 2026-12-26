import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { LIMITS, type User } from '../shared/api.js'
import { boardNotFound, findBoard, requireOwner, withBoardLocked, type BoardParams } from './boards.js'
import { unassign } from './cards.js'
import { HttpError } from './errors.js'
import { isId } from './ids.js'
import { readBody, readTrimmed } from './validation.js'

const memberNotFound = () => new HttpError(404, 'member not found')

export function memberRoutes(api: FastifyInstance, pool: pg.Pool) {
  api.post<BoardParams>('/boards/:id/members', async (request, reply) => {
    const board = await findBoard(pool, request.params.id, request.user!.id)
    requireOwner(board, request.user!.id, 'only the Owner can invite members')
    const email = readTrimmed(readBody(request.body), 'email', LIMITS.email)

    const { rows } = await pool.query<User>('SELECT id, name, email FROM users WHERE lower(email) = lower($1)', [email])
    const user = rows[0]
    if (!user) throw new HttpError(404, 'no user with that email')

    const added = await pool
      .query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        board.id,
        user.id,
      ])
      .catch((error: unknown) => {
        // A foreign key violation: the Board has been deleted since it was found.
        if ((error as { code?: string }).code === '23503') throw boardNotFound()
        throw error
      })
    if (!added.rowCount) throw new HttpError(409, 'that user is already a member')
    return reply.code(201).send(user)
  })

  api.delete<{ Params: { id: string; userId: string } }>('/boards/:id/members/:userId', async (request, reply) => {
    const board = await findBoard(pool, request.params.id, request.user!.id)
    const { userId } = request.params
    const leaving = userId === String(request.user!.id)
    if (!leaving) requireOwner(board, request.user!.id, 'only the Owner can remove other members')
    if (userId === String(board.ownerId)) throw new HttpError(403, 'the Owner cannot leave or be removed')

    if (!isId(userId)) throw memberNotFound()
    // Together, so that no Card is ever left with an Assignee from outside the Board.
    await withBoardLocked(pool, board.id, async (client) => {
      const removed = await client.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [
        board.id,
        userId,
      ])
      if (!removed.rowCount) throw memberNotFound()
      await unassign(client, board.id, Number(userId))
    })
    return reply.code(204).send()
  })
}
