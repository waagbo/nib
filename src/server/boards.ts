import type { FastifyInstance } from 'fastify'
import type pg from 'pg'
import { LIMITS, type Board, type BoardContents, type User } from '../shared/api.js'
import { cardsOfBoard } from './cards.js'
import { transaction } from './database.js'
import { HttpError } from './errors.js'
import { listsOfBoard } from './lists.js'
import { readBody, readTrimmed } from './validation.js'

const columns = 'boards.id, boards.name, boards.owner_id AS "ownerId"'

/** The Boards a User can see: those they are a Member of. $1 is the User's id. */
const boardsOfMember = `
  SELECT ${columns}
  FROM boards JOIN board_members ON board_members.board_id = boards.id
  WHERE board_members.user_id = $1`

const readName = (body: unknown) => readTrimmed(readBody(body), 'name', LIMITS.name)

export type BoardParams = { Params: { id: string } }

/** Whether an address could name a row: anything else, or too big for an integer column, cannot. */
export const isId = (text: string) => /^[1-9]\d{0,8}$/.test(text)

/**
 * The Board, if the User is a Member of it. Otherwise 404, the same as for a
 * Board that does not exist, so that nobody can probe for other teams' Boards.
 */
export async function findBoard(pool: pg.Pool, id: string, userId: number): Promise<Board> {
  if (isId(id)) {
    const { rows } = await pool.query<Board>(
      `${boardsOfMember} AND boards.id = $2`,
      [userId, id],
    )
    if (rows[0]) return rows[0]
  }
  throw boardNotFound()
}

export const boardNotFound = () => new HttpError(404, 'board not found')

/** For what only the Owner may do: 403 with `refusal` to any other Member. */
export function requireOwner(board: Board, userId: number, refusal: string) {
  if (board.ownerId !== userId) throw new HttpError(403, refusal)
}

/**
 * Runs `work` with the Board's Lists and Cards to itself, so that requests
 * arriving at once take turns and positions stay contiguous from 0. Every add,
 * move and delete of a List or Card goes through here.
 */
export function withBoardLocked<T>(pool: pg.Pool, boardId: number, work: (client: pg.PoolClient) => Promise<T>) {
  return transaction(pool, async (client) => {
    const { rowCount } = await client.query('SELECT FROM boards WHERE id = $1 FOR NO KEY UPDATE', [boardId])
    // It may have been deleted since it was found.
    if (!rowCount) throw boardNotFound()
    return work(client)
  })
}

export function boardRoutes(api: FastifyInstance, pool: pg.Pool) {
  api.get('/boards', async (request) => {
    const { rows } = await pool.query<Board>(
      `${boardsOfMember} ORDER BY boards.id`,
      [request.user!.id],
    )
    return rows
  })

  api.post('/boards', async (request, reply) => {
    const name = readName(request.body)
    // One statement, so that there is never a Board whose Owner is not a Member.
    const { rows } = await pool.query<Board>(
      `WITH created AS (
         INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING *
       ), membership AS (
         INSERT INTO board_members (board_id, user_id) SELECT id, owner_id FROM created
       )
       SELECT ${columns} FROM created AS boards`,
      [name, request.user!.id],
    )
    return reply.code(201).send(rows[0])
  })

  api.get<BoardParams>('/boards/:id', async (request) => {
    const board = await findBoard(pool, request.params.id, request.user!.id)
    const { rows: members } = await pool.query<User>(
      `SELECT users.id, users.name, users.email
       FROM board_members JOIN users ON users.id = board_members.user_id
       WHERE board_members.board_id = $1
       ORDER BY users.name, users.id`,
      [board.id],
    )
    const cards = await cardsOfBoard(pool, board.id)
    const lists = (await listsOfBoard(pool, board.id)).map((list) => ({
      ...list,
      cards: cards.filter((card) => card.listId === list.id),
    }))
    return { ...board, members, lists } satisfies BoardContents
  })

  api.patch<BoardParams>('/boards/:id', async (request) => {
    const board = await findBoard(pool, request.params.id, request.user!.id)
    const name = readName(request.body)
    const { rows } = await pool.query<Board>(`UPDATE boards SET name = $1 WHERE id = $2 RETURNING ${columns}`, [
      name,
      board.id,
    ])
    // It may have been deleted since it was found.
    if (!rows[0]) throw boardNotFound()
    return rows[0]
  })

  api.delete<BoardParams>('/boards/:id', async (request, reply) => {
    const board = await findBoard(pool, request.params.id, request.user!.id)
    requireOwner(board, request.user!.id, 'only the Owner can delete a board')
    await pool.query('DELETE FROM boards WHERE id = $1', [board.id])
    return reply.code(204).send()
  })
}
