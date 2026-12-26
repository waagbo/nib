import type pg from 'pg'
import { memberBoard } from './access.js'
import { type Db, transaction } from './db.js'
import { notFound } from './errors.js'

export type List = { id: number; name: string; position: number }
export type Card = {
  id: number
  listId: number
  title: string
  description: string
  dueDate: string | null
  assigneeId: number | null
  position: number
}

export const LIST = 'id, name, position'
export const CARD = `id, list_id AS "listId", title, description, to_char(due_date, 'YYYY-MM-DD') AS "dueDate",
  assignee_id AS "assigneeId", position`

type Items = { lists: List; cards: Card }

/**
 * Changes a list or a card for a member of its board, holding the board's lock.
 * Answers 404 when it does not exist, also when someone deleted it while we waited for the lock.
 */
export function changeItem<T extends keyof Items, R>(
  pool: pg.Pool,
  table: T,
  itemId: number,
  userId: number,
  work: (db: Db, item: Items[T], boardId: number) => Promise<R>,
) {
  return transaction(pool, async (db) => {
    const owner = await db.query(`SELECT board_id FROM ${table} WHERE id = $1`, [itemId])
    if (!owner.rows[0]) throw notFound()
    const boardId: number = owner.rows[0].board_id
    await memberBoard(db, boardId, userId, { lock: true })
    const found = await db.query(`SELECT ${table === 'lists' ? LIST : CARD} FROM ${table} WHERE id = $1`, [itemId])
    if (!found.rows[0]) throw notFound()
    return work(db, found.rows[0] as Items[T], boardId)
  })
}
