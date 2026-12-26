import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { id, memberBoard } from './access.js'
import { transaction } from './db.js'
import { changeItem, LIST } from './items.js'
import { closeGaps, count, place } from './positions.js'
import * as valid from './validate.js'

type Params = { id: string }

export function listRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post<{ Params: Params }>('/api/boards/:id/lists', async (request, reply) => {
    const list = await transaction(pool, async (db) => {
      const board = await memberBoard(db, id(request.params.id), request.user.id, { lock: true })
      const name = valid.line(valid.bodyOf(request.body).name, 'Name')
      const inserted = await db.query(`INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING ${LIST}`, [
        board.id,
        name,
        await count(db, 'lists', board.id),
      ])
      return inserted.rows[0]
    })
    reply.status(201)
    return list
  })

  app.patch<{ Params: Params }>('/api/lists/:id', async (request) =>
    changeItem(pool, 'lists', id(request.params.id), request.user.id, async (db, list, boardId) => {
      const body = valid.bodyOf(request.body)
      if (body.name !== undefined) {
        list.name = valid.line(body.name, 'Name')
        await db.query('UPDATE lists SET name = $2 WHERE id = $1', [list.id, list.name])
      }
      if (body.position !== undefined) {
        list.position = await place(db, 'lists', boardId, list.id, valid.position(body.position))
      }
      return list
    }),
  )

  app.delete<{ Params: Params }>('/api/lists/:id', async (request, reply) => {
    await changeItem(pool, 'lists', id(request.params.id), request.user.id, async (db, list, boardId) => {
      await db.query('DELETE FROM lists WHERE id = $1', [list.id])
      await closeGaps(db, 'lists', boardId)
    })
    reply.status(204)
  })
}
