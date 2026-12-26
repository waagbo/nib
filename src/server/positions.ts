import type { Db } from './db.js'

/*
 * Keeps the positions of lists on a board, and of cards in a list, at 0, 1, 2 and so on.
 * Callers hold the board's lock.
 */
type Table = 'lists' | 'cards'
const parent = { lists: 'board_id', cards: 'list_id' } as const

async function others(db: Db, table: Table, parentId: number, exceptId = 0) {
  const found = await db.query<{ id: number }>(
    `SELECT id FROM ${table} WHERE ${parent[table]} = $1 AND id <> $2 ORDER BY position, id`,
    [parentId, exceptId],
  )
  return found.rows.map((row) => row.id)
}

async function number(db: Db, table: Table, ids: number[]) {
  await db.query(
    `UPDATE ${table} SET position = o.nth - 1 FROM unnest($1::int[]) WITH ORDINALITY AS o(id, nth)
     WHERE ${table}.id = o.id`,
    [ids],
  )
}

/** Puts an item at a position under its parent, and the others make room. Past the end means last. */
export async function place(db: Db, table: Table, parentId: number, itemId: number, position: number) {
  const ids = await others(db, table, parentId, itemId)
  ids.splice(position, 0, itemId)
  await number(db, table, ids)
  return ids.indexOf(itemId)
}

export async function closeGaps(db: Db, table: Table, parentId: number) {
  await number(db, table, await others(db, table, parentId))
}

export async function count(db: Db, table: Table, parentId: number) {
  return (await others(db, table, parentId)).length
}
