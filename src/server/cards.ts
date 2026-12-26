import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { LIMITS, type Card } from '../shared/api.js'
import { withBoardLocked } from './boards.js'
import { HttpError } from './errors.js'
import { isId } from './ids.js'
import { findList, listNotFound, type ListParams } from './lists.js'
import {
  notAMember,
  notOnBoard,
  readAssigneeId,
  readBody,
  readDescription,
  readDueDate,
  readListId,
  readPosition,
  readTrimmed,
} from './validation.js'

// The date is made text here, since as a Date it would shift with the server's time zone.
const columns = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') AS "dueDate", cards.assignee_id AS "assigneeId", cards.position`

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

/** Refuses an Assignee who is not a Member. Needs the Board locked, so that they remain one. */
async function requireMember(client: pg.PoolClient, boardId: number, userId: number) {
  const { rowCount } = await client.query('SELECT FROM board_members WHERE board_id = $1 AND user_id = $2', [
    boardId,
    userId,
  ])
  if (!rowCount) throw notAMember()
}

/** Leaves the Board's Cards that were this User's with no Assignee. Needs the Board locked. */
export async function unassign(client: pg.PoolClient, boardId: number, userId: number) {
  await client.query(
    `UPDATE cards SET assignee_id = NULL FROM lists
     WHERE lists.id = cards.list_id AND lists.board_id = $1 AND cards.assignee_id = $2`,
    [boardId, userId],
  )
}

/** Takes the Card at `position` out of its List's order: those after it move up. Needs the Board locked. */
async function closeGap(client: pg.PoolClient, listId: number, position: number) {
  await client.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
    listId,
    position,
  ])
}

/**
 * Puts the Card at `position` in the List, or at the end if that is past it, and
 * the others make room. Needs the Board locked.
 */
async function moveCard(client: pg.PoolClient, boardId: number, cardId: number, listId: number, position: number) {
  const { rows: found } = await client.query<{ listId: number; position: number }>(
    'SELECT list_id AS "listId", position FROM cards WHERE id = $1',
    [cardId],
  )
  // It may have been deleted since it was found.
  const from = found[0]
  if (!from) throw cardNotFound()
  const { rowCount } = await client.query('SELECT FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId])
  if (!rowCount) throw notOnBoard()

  await closeGap(client, from.listId, from.position)
  const { rows: counted } = await client.query<{ others: number }>(
    'SELECT count(*)::integer AS others FROM cards WHERE list_id = $1 AND id <> $2',
    [listId, cardId],
  )
  const to = Math.min(position, counted[0]!.others)
  await client.query('UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3', [
    listId,
    to,
    cardId,
  ])
  const { rows } = await client.query<Card>(
    `UPDATE cards SET list_id = $2, position = $3 WHERE id = $1 RETURNING ${columns}`,
    [cardId, listId, to],
  )
  return rows[0]!
}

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
    const assigneeId = body.assigneeId === undefined ? null : readAssigneeId(body)

    const card = await withBoardLocked(pool, list.boardId, async (client) => {
      if (assigneeId !== null) await requireMember(client, list.boardId, assigneeId)
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
         SELECT lists.id, $2, $3, $4, $5, (SELECT count(*) FROM cards WHERE list_id = $1)
         FROM lists WHERE lists.id = $1
         RETURNING ${columns}`,
        [list.id, title, description, dueDate, assigneeId],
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
    const assigneeId = body.assigneeId === undefined ? undefined : readAssigneeId(body)
    if (title === undefined && description === undefined && dueDate === undefined && assigneeId === undefined) {
      throw new HttpError(400, 'title, description, dueDate or assigneeId is required')
    }

    return withBoardLocked(pool, card.boardId, async (client) => {
      if (typeof assigneeId === 'number') await requireMember(client, card.boardId, assigneeId)
      // One statement touching only the fields sent, so that a teammate's change to another field stands.
      const { rows } = await client.query<Card>(
        `UPDATE cards SET
           title = coalesce($2, title),
           description = coalesce($3, description),
           due_date = CASE WHEN $4 THEN $5::date ELSE due_date END,
           assignee_id = CASE WHEN $6 THEN $7::integer ELSE assignee_id END
         WHERE id = $1
         RETURNING ${columns}`,
        [
          card.id,
          title ?? null,
          description ?? null,
          dueDate !== undefined,
          dueDate ?? null,
          assigneeId !== undefined,
          assigneeId ?? null,
        ],
      )
      // It may have been deleted since it was found.
      if (!rows[0]) throw cardNotFound()
      return rows[0]
    })
  })

  api.post<CardParams>('/cards/:id/move', async (request) => {
    const card = await findCard(pool, request.params.id, request.user!.id)
    const body = readBody(request.body)
    const listId = readListId(body)
    const position = readPosition(body)
    return withBoardLocked(pool, card.boardId, (client) => moveCard(client, card.boardId, card.id, listId, position))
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
      await closeGap(client, rows[0].listId, rows[0].position)
    })
    return reply.code(204).send()
  })
}
