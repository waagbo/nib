import type { Tx } from './db.js';

// Callers hold the board's lock, so no one else changes the order meanwhile.

export async function orderedIds(tx: Tx, table: 'lists' | 'cards', parentId: number): Promise<number[]> {
  const parent = table === 'lists' ? 'board_id' : 'list_id';
  const { rows } = await tx.query<{ id: number }>(
    `SELECT id FROM ${table} WHERE ${parent} = $1 ORDER BY position, id`,
    [parentId],
  );
  return rows.map((row) => row.id);
}

/** Numbers the rows 0, 1, 2 … in the order given. */
export async function renumber(tx: Tx, table: 'lists' | 'cards', ids: number[]): Promise<void> {
  await tx.query(
    `UPDATE ${table} AS t SET position = o.n - 1
     FROM unnest($1::int[]) WITH ORDINALITY AS o(id, n)
     WHERE t.id = o.id`,
    [ids],
  );
}
