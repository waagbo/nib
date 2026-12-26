import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { id, memberBoard } from './access.js'
import type { Db } from './db.js'
import { HttpError, notFound } from './errors.js'
import { CARD, changeItem } from './items.js'
import { closeGaps, count, place } from './positions.js'
import * as valid from './validate.js'

type Params = { id: string }

const column = { title: 'title', description: 'description', dueDate: 'due_date', assigneeId: 'assignee_id' } as const

async function checkAssignee(db: Db, boardId: number, assigneeId: number | null | undefined) {
  if (assigneeId == null) return
  const found = await db.query('SELECT 1 FROM members WHERE board_id = $1 AND user_id = $2', [boardId, assigneeId])
  if (!found.rows[0]) throw valid.onlyMembers()
}

export function cardRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post<{ Params: Params }>('/api/lists/:id/cards', async (request, reply) => {
    const listId = id(request.params.id)
    const card = await changeItem(pool, 'lists', listId, request.user.id, async (db, _list, boardId) => {
      const body = valid.bodyOf(request.body)
      const fields = valid.cardFields({ ...body, title: body.title ?? '' })
      await checkAssignee(db, boardId, fields.assigneeId)
      const inserted = await db.query(
        `INSERT INTO cards (list_id, board_id, title, description, due_date, assignee_id, position)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${CARD}`,
        [
          listId,
          boardId,
          fields.title,
          fields.description ?? '',
          fields.dueDate ?? null,
          fields.assigneeId ?? null,
          await count(db, 'cards', listId),
        ],
      )
      return inserted.rows[0]
    })
    reply.status(201)
    return card
  })

  app.patch<{ Params: Params }>('/api/cards/:id', async (request) =>
    changeItem(pool, 'cards', id(request.params.id), request.user.id, async (db, card, boardId) => {
      const fields = valid.cardFields(valid.bodyOf(request.body))
      await checkAssignee(db, boardId, fields.assigneeId)
      const names = Object.keys(fields) as (keyof typeof column)[]
      if (!names.length) return card
      const updated = await db.query(
        `UPDATE cards SET ${names.map((name, i) => `${column[name]} = $${i + 2}`).join(', ')}
         WHERE id = $1 RETURNING ${CARD}`,
        [card.id, ...names.map((name) => fields[name])],
      )
      return updated.rows[0]
    }),
  )

  app.post<{ Params: Params }>('/api/cards/:id/move', async (request) =>
    changeItem(pool, 'cards', id(request.params.id), request.user.id, async (db, card, boardId) => {
      const body = valid.bodyOf(request.body)
      const position = valid.position(body.position)
      const listId = id(body.listId)
      const target = await db.query('SELECT board_id FROM lists WHERE id = $1', [listId])
      if (!target.rows[0]) throw notFound()
      if (target.rows[0].board_id !== boardId) {
        // Only someone who can see that board learns that the list exists.
        await memberBoard(db, target.rows[0].board_id, request.user.id)
        throw new HttpError(400, 'A card cannot move to another board')
      }
      if (listId !== card.listId) {
        await db.query('UPDATE cards SET list_id = $2 WHERE id = $1', [card.id, listId])
        await closeGaps(db, 'cards', card.listId)
      }
      return { ...card, listId, position: await place(db, 'cards', listId, card.id, position) }
    }),
  )

  app.delete<{ Params: Params }>('/api/cards/:id', async (request, reply) => {
    await changeItem(pool, 'cards', id(request.params.id), request.user.id, async (db, card) => {
      await db.query('DELETE FROM cards WHERE id = $1', [card.id])
      await closeGaps(db, 'cards', card.listId)
    })
    reply.status(204)
  })
}
