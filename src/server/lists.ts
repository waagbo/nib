import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { LIMITS, type List } from '../shared/api.js'
import { boardNotFound, findBoard, isId, type BoardParams } from './boards.js'
import { transaction } from './database.js'
import { HttpError } from './errors.js'
import { readBody, readPosition, readTrimmed } from './validation.js'

const columns = 'id, name, position'

type ListParams = { Params: { id: string } }

/**
 * The List and the Board it is on, if the User is a Member of that Board.
 * Otherwise 404, the same as for a List that does not exist.
 */
async function findList(pool: pg.Pool, id: string, userId: number): Promise<{ id: number; boardId: number }> {
  if (isId(id)) {
    const { rows } = await pool.query<{ id: number; boardId: number }>(
      `SELECT lists.id, lists.board_id AS "boardId"
       FROM lists JOIN board_members ON board_members.board_id = lists.board_id
       WHERE lists.id = $1 AND board_members.user_id = $2`,
      [id, userId],
    )
    if (rows[0]) return rows[0]
  }
  throw listNotFound()
}

const listNotFound = () => new HttpError(404, 'list not found')

/** Puts the List at `position`, or at the end if that is past it, and the others make room. */
async function moveList(client: pg.PoolClient, boardId: number, listId: number, position: number) {
  const { rows } = await client.query<{ id: number }>('SELECT id FROM lists WHERE board_id = $1 ORDER BY position', [
    boardId,
  ])
  const ids = rows.map((row) => row.id).filter((id) => id !== listId)
  ids.splice(position, 0, listId)
  await renumber(client, ids)
}

/** Gives the Lists the positions 0, 1, 2… in the order of `ids`. */
async function renumber(client: pg.PoolClient, ids: number[]) {
  await client.query(
    `UPDATE lists SET position = ordered.number - 1
     FROM unnest($1::integer[]) WITH ORDINALITY AS ordered (id, number)
     WHERE lists.id = ordered.id`,
    [ids],
  )
}

/** A Board's Lists, in order. */
export async function listsOfBoard(pool: pg.Pool, boardId: number): Promise<List[]> {
  const { rows } = await pool.query<List>(`SELECT ${columns} FROM lists WHERE board_id = $1 ORDER BY position`, [
    boardId,
  ])
  return rows
}

/**
 * Runs `work` with the Board's Lists to itself, so that requests arriving at once
 * take turns and positions stay contiguous from 0. Every add, move and delete of
 * a List goes through here.
 */
function withListsLocked<T>(pool: pg.Pool, boardId: number, work: (client: pg.PoolClient) => Promise<T>) {
  return transaction(pool, async (client) => {
    const { rowCount } = await client.query('SELECT FROM boards WHERE id = $1 FOR NO KEY UPDATE', [boardId])
    // It may have been deleted since it was found.
    if (!rowCount) throw boardNotFound()
    return work(client)
  })
}

export function listRoutes(api: FastifyInstance, pool: pg.Pool) {
  api.post<BoardParams>('/boards/:id/lists', async (request, reply) => {
    const board = await findBoard(pool, request.params.id, request.user!.id)
    const name = readTrimmed(readBody(request.body), 'name', LIMITS.name)
    const list = await withListsLocked(pool, board.id, async (client) => {
      const { rows } = await client.query<List>(
        `INSERT INTO lists (board_id, name, position)
         SELECT $1, $2, count(*) FROM lists WHERE board_id = $1
         RETURNING ${columns}`,
        [board.id, name],
      )
      return rows[0]
    })
    return reply.code(201).send(list)
  })

  api.patch<ListParams>('/lists/:id', async (request) => {
    const list = await findList(pool, request.params.id, request.user!.id)
    const body = readBody(request.body)
    const name = body.name === undefined ? undefined : readTrimmed(body, 'name', LIMITS.name)
    const position = body.position === undefined ? undefined : readPosition(body)
    if (name === undefined && position === undefined) throw new HttpError(400, 'name or position is required')

    return withListsLocked(pool, list.boardId, async (client) => {
      if (position !== undefined) await moveList(client, list.boardId, list.id, position)
      const { rows } = await client.query<List>(
        `UPDATE lists SET name = coalesce($1, name) WHERE id = $2 RETURNING ${columns}`,
        [name ?? null, list.id],
      )
      // It may have been deleted since it was found. Nothing is then changed.
      if (!rows[0]) throw listNotFound()
      return rows[0]
    })
  })

  api.delete<ListParams>('/lists/:id', async (request, reply) => {
    const list = await findList(pool, request.params.id, request.user!.id)
    await withListsLocked(pool, list.boardId, async (client) => {
      const { rows } = await client.query<{ position: number }>('DELETE FROM lists WHERE id = $1 RETURNING position', [
        list.id,
      ])
      // Someone else may have deleted it since it was found.
      if (!rows[0]) throw listNotFound()
      await client.query('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [
        list.boardId,
        rows[0].position,
      ])
    })
    return reply.code(204).send()
  })
}
