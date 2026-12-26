import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { id, memberBoard, mustOwn } from './access.js'
import { transaction } from './db.js'
import { HttpError, notFound } from './errors.js'
import { CARD, LIST } from './items.js'
import * as valid from './validate.js'

type Params = { id: string; userId: string }

export function boardRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.get('/api/boards', async (request) => {
    const found = await pool.query(
      `SELECT b.id, b.name, b.owner_id AS "ownerId" FROM boards b
       JOIN members m ON m.board_id = b.id WHERE m.user_id = $1 ORDER BY b.id`,
      [request.user.id],
    )
    return found.rows
  })

  app.post('/api/boards', async (request, reply) => {
    const name = valid.line(valid.bodyOf(request.body).name, 'Name')
    const board = await transaction(pool, async (db) => {
      const inserted = await db.query(
        'INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING id, name, owner_id AS "ownerId"',
        [name, request.user.id],
      )
      await db.query('INSERT INTO members (board_id, user_id) VALUES ($1, $2)', [inserted.rows[0].id, request.user.id])
      return inserted.rows[0]
    })
    reply.status(201)
    return board
  })

  app.get<{ Params: Params }>('/api/boards/:id', async (request) => {
    const board = await memberBoard(pool, id(request.params.id), request.user.id)
    const members = await pool.query(
      `SELECT u.id, u.name, u.email FROM members m JOIN users u ON u.id = m.user_id
       WHERE m.board_id = $1 ORDER BY m.added_at, u.id`,
      [board.id],
    )
    // Both read in one statement's snapshot, so a card being moved is seen exactly once.
    const found = await pool.query(
      `SELECT ${LIST}, coalesce((SELECT json_agg(c ORDER BY c.position) FROM
         (SELECT ${CARD} FROM cards WHERE cards.list_id = lists.id) c), '[]') AS cards
       FROM lists WHERE board_id = $1 ORDER BY position`,
      [board.id],
    )
    return { ...board, members: members.rows, lists: found.rows }
  })

  app.patch<{ Params: Params }>('/api/boards/:id', async (request) => {
    const board = await memberBoard(pool, id(request.params.id), request.user.id)
    mustOwn(board, request.user.id)
    const name = valid.line(valid.bodyOf(request.body).name, 'Name')
    await pool.query('UPDATE boards SET name = $2 WHERE id = $1', [board.id, name])
    return { ...board, name }
  })

  app.delete<{ Params: Params }>('/api/boards/:id', async (request, reply) => {
    const board = await memberBoard(pool, id(request.params.id), request.user.id)
    mustOwn(board, request.user.id)
    await pool.query('DELETE FROM boards WHERE id = $1', [board.id])
    reply.status(204)
  })

  app.post<{ Params: Params }>('/api/boards/:id/members', async (request, reply) => {
    const user = await transaction(pool, async (db) => {
      const board = await memberBoard(db, id(request.params.id), request.user.id, { lock: true })
      mustOwn(board, request.user.id)
      const email = valid.email(valid.bodyOf(request.body).email)
      const found = await db.query('SELECT id, name, email FROM users WHERE lower(email) = lower($1)', [email])
      const user = found.rows[0]
      if (!user) throw new HttpError(400, 'No account has that email. Ask them to sign up first.')
      const added = await db.query('INSERT INTO members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        board.id,
        user.id,
      ])
      if (!added.rowCount) throw new HttpError(409, `${user.name} is already a member`)
      return user
    })
    reply.status(201)
    return user
  })

  app.delete<{ Params: Params }>('/api/boards/:id/members/:userId', async (request, reply) => {
    await transaction(pool, async (db) => {
      const board = await memberBoard(db, id(request.params.id), request.user.id, { lock: true })
      const userId = id(request.params.userId)
      // Anyone may remove themselves, which is leaving.
      if (userId !== request.user.id) mustOwn(board, request.user.id)
      if (userId === board.ownerId) throw new HttpError(400, 'The owner cannot leave the board')
      const removed = await db.query('DELETE FROM members WHERE board_id = $1 AND user_id = $2', [board.id, userId])
      if (!removed.rowCount) throw notFound()
    })
    reply.status(204)
  })
}
