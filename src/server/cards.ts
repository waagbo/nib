import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { LIMITS, type Card } from '../shared/api.js'
import { isId, withBoardLocked } from './boards.js'
import { HttpError } from './errors.js'
import { findList, listNotFound, type ListParams } from './lists.js'
import { readBody, readDescription, readDueDate, readTrimmed } from './validation.js'

// The date is made text here, since as a Date it would shift with the server's time zone.
// Nothing sets an Assignee yet.
const columns = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') AS "dueDate", NULL::integer AS "assigneeId", cards.position`

type CardParams = { Params: { id: string } }

/**
 * The Card and the Board it is on, if the User is a Member of that Board.
 * Otherwise 404, the same as for a Card that does not exist.
 */
async function findCard(pool: pg.Pool, id: string, userId: number): Promise<{ id: number; boardId: number }> {
  if (isId(id)) {
    const { rows } = await pool.query<{ id: number; boardId: number }>(
      `SELECT cards.id, lists.board_id AS "boardId"
       FROM cards
       JOIN lists ON lists.id = cards.list_id
       JOIN board_members ON board_members.board_id = lists.board_id
       WHERE cards.id = $1 AND board_members.user_id = $2`,
      [id, userId],
    )
    if (rows[0]) return rows[0]
  }
  throw cardNotFound()
}

const cardNotFound = () => new HttpError(404, 'card not found')

/** The Cards on all of a Board's Lists, each List's in order. */
export async function cardsOfBoard(pool: pg.Pool, boardId: number): Promise<Card[]> {
  const { rows } = await pool.query<Card>(
    `SELECT ${columns} FROM cards JOIN lists ON lists.id = cards.list_id
     WHERE lists.board_id = $1
     ORDER BY cards.position`,
    [boardId],
  )
  return rows
}

export function cardRoutes(api: FastifyInstance, pool: pg.Pool) {
  api.post<ListParams>('/lists/:id/cards', async (request, reply) => {
    const list = await findList(pool, request.params.id, request.user!.id)
    const body = readBody(request.body)
    const title = readTrimmed(body, 'title', LIMITS.title)
    const description = body.description === undefined ? '' : readDescription(body)
    const dueDate = body.dueDate === undefined ? null : readDueDate(body)

    const card = await withBoardLocked(pool, list.boardId, async (client) => {
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, position)
         SELECT lists.id, $2, $3, $4, (SELECT count(*) FROM cards WHERE list_id = $1)
         FROM lists WHERE lists.id = $1
         RETURNING ${columns}`,
        [list.id, title, description, dueDate],
      )
      // It may have been deleted since it was found.
      if (!rows[0]) throw listNotFound()
      return rows[0]
    })
    return reply.code(201).send(card)
  })

  api.patch<CardParams>('/cards/:id', async (request) => {
    const card = await findCard(pool, request.params.id, request.user!.id)
    const body = readBody(request.body)
    const title = body.title === undefined ? undefined : readTrimmed(body, 'title', LIMITS.title)
    const description = body.description === undefined ? undefined : readDescription(body)
    const dueDate = body.dueDate === undefined ? undefined : readDueDate(body)
    if (title === undefined && description === undefined && dueDate === undefined) {
      throw new HttpError(400, 'title, description or dueDate is required')
    }

    // One statement touching only the fields sent, so that a teammate's change to another field stands.
    const { rows } = await pool.query<Card>(
      `UPDATE cards SET
         title = coalesce($2, title),
         description = coalesce($3, description),
         due_date = CASE WHEN $4 THEN $5::date ELSE due_date END
       WHERE id = $1
       RETURNING ${columns}`,
      [card.id, title ?? null, description ?? null, dueDate !== undefined, dueDate ?? null],
    )
    // It may have been deleted since it was found.
    if (!rows[0]) throw cardNotFound()
    return rows[0]
  })

  api.delete<CardParams>('/cards/:id', async (request, reply) => {
    const card = await findCard(pool, request.params.id, request.user!.id)
    await withBoardLocked(pool, card.boardId, async (client) => {
      const { rows } = await client.query<{ listId: number; position: number }>(
        'DELETE FROM cards WHERE id = $1 RETURNING list_id AS "listId", position',
        [card.id],
      )
      // Someone else may have deleted it since it was found.
      if (!rows[0]) throw cardNotFound()
      await client.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
        rows[0].listId,
        rows[0].position,
      ])
    })
    return reply.code(204).send()
  })
}
