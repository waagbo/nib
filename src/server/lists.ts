import type pg from 'pg';
import type { List, PatchListBody } from '../shared/api.js';
import { listColumns } from './columns.js';
import { cleanText } from './input.js';

/** Puts a new list last on the board. The caller must hold the board lock. */
export async function createList(db: pg.PoolClient, boardId: number, name: string) {
  const { rows } = await db.query<List>(
    `INSERT INTO lists (board_id, name, position)
     VALUES ($1, $2, (SELECT count(*) FROM lists WHERE board_id = $1))
     RETURNING ${listColumns}`,
    [boardId, cleanText(name, 'name', 100)],
  );
  return rows[0]!;
}

/**
 * Changes the name and the place of a list, as the body asks. A position past the
 * last list means last. The caller must hold the board lock.
 */
export async function changeList(db: pg.PoolClient, boardId: number, listId: number, { name, position }: PatchListBody) {
  if (name !== undefined) {
    await db.query('UPDATE lists SET name = $2 WHERE id = $1', [listId, cleanText(name, 'name', 100)]);
  }
  if (position !== undefined) await moveList(db, boardId, listId, position);
  const { rows } = await db.query<List>(`SELECT ${listColumns} FROM lists WHERE id = $1`, [listId]);
  return rows[0]!;
}

async function moveList(db: pg.PoolClient, boardId: number, listId: number, position: number) {
  // Read after the lock, because an earlier move can have changed it.
  const { rows } = await db.query<{ from: number; count: number }>(
    `SELECT position AS "from", (SELECT count(*) FROM lists WHERE board_id = $2)::int AS count
     FROM lists WHERE id = $1`,
    [listId, boardId],
  );
  const { from, count } = rows[0]!;
  const to = Math.min(position, count - 1);

  // Take the list out: the lists after it move back. Then the lists from the new position make room.
  await db.query('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [boardId, from]);
  await db.query('UPDATE lists SET position = position + 1 WHERE board_id = $1 AND position >= $2 AND id <> $3', [
    boardId,
    to,
    listId,
  ]);
  await db.query('UPDATE lists SET position = $2 WHERE id = $1', [listId, to]);
}

/**
 * Deletes a list, and moves the lists after it back. The database deletes its
 * cards with it. The caller must hold the board lock.
 */
export async function deleteList(db: pg.PoolClient, boardId: number, listId: number) {
  const { rows } = await db.query<{ position: number }>('DELETE FROM lists WHERE id = $1 RETURNING position', [listId]);
  await db.query('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [
    boardId,
    rows[0]!.position,
  ]);
}
