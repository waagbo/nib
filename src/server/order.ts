import type { Tx } from './db.js';

// Positions run 0, 1, 2 … within a board (lists) or a list (cards).
// Callers hold the lock on the board.

const scope = { lists: 'board_id', cards: 'list_id' } as const;
type Table = keyof typeof scope;

async function idsIn(tx: Tx, table: Table, parentId: number): Promise<number[]> {
  const { rows } = await tx.query<{ id: number }>(
    `SELECT id FROM ${table} WHERE ${scope[table]} = $1 ORDER BY position, id`,
    [parentId],
  );
  return rows.map((row) => row.id);
}

async function number(tx: Tx, table: Table, ids: number[]) {
  await tx.query(
    `UPDATE ${table} SET position = o.n - 1
     FROM unnest($1::int[]) WITH ORDINALITY AS o(id, n) WHERE ${table}.id = o.id`,
    [ids],
  );
}

export async function nextPosition(tx: Tx, table: Table, parentId: number): Promise<number> {
  return (await idsIn(tx, table, parentId)).length;
}

/** Closes the gap after something left. */
export async function renumber(tx: Tx, table: Table, parentId: number) {
  await number(tx, table, await idsIn(tx, table, parentId));
}

/** Puts a row that belongs to the parent at a position. Past the end means last. */
export async function place(tx: Tx, table: Table, parentId: number, id: number, position: number) {
  const ids = (await idsIn(tx, table, parentId)).filter((other) => other !== id);
  ids.splice(Math.min(position, ids.length), 0, id);
  await number(tx, table, ids);
}
