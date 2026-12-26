import type { Db } from './db.js'
import { HttpError, notFound } from './errors.js'

export type Board = { id: number; name: string; ownerId: number }

/** An id from an address or a body. Anything that cannot be one does not exist. */
export function id(value: unknown) {
  const number = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 1 || number > 2147483647) throw notFound()
  return number
}

/**
 * The board, for one of its members. With `lock`, other changes to the same board wait until this
 * transaction ends, which keeps positions whole when two people move things at once.
 */
export async function memberBoard(db: Db, boardId: number, userId: number, { lock = false } = {}) {
  const found = await db.query<Board>(
    `SELECT b.id, b.name, b.owner_id AS "ownerId" FROM boards b
     JOIN members m ON m.board_id = b.id AND m.user_id = $2
     WHERE b.id = $1 ${lock ? 'FOR UPDATE OF b' : ''}`,
    [boardId, userId],
  )
  if (!found.rows[0]) throw notFound()
  // A lock that had to wait may follow this person's removal, so look again.
  if (lock) return memberBoard(db, boardId, userId)
  return found.rows[0]
}

export function mustOwn(board: Board, userId: number) {
  if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner of the board can do that')
}
