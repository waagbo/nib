import type { Tx } from './db.js';

type Ordered = { table: 'lists'; parent: 'board_id' } | { table: 'cards'; parent: 'list_id' };

export const LISTS: Ordered = { table: 'lists', parent: 'board_id' };
export const CARDS: Ordered = { table: 'cards', parent: 'list_id' };

async function ids(tx: Tx, { table, parent }: Ordered, parentId: number): Promise<number[]> {
  const { rows } = await tx.query<{ id: number }>(
    `SELECT id FROM ${table} WHERE ${parent} = $1 ORDER BY position, id`,
    [parentId],
  );
  return rows.map((row) => row.id);
}

async function number(tx: Tx, { table }: Ordered, order: number[]) {
  await tx.query(
    `UPDATE ${table} SET position = o.n - 1
     FROM unnest($1::int[]) WITH ORDINALITY AS o(id, n) WHERE ${table}.id = o.id`,
    [order],
  );
}

export async function nextPosition(tx: Tx, kind: Ordered, parentId: number): Promise<number> {
  return (await ids(tx, kind, parentId)).length;
}

/** Puts a row at a position among its siblings. Past the end means last. */
export async function place(tx: Tx, kind: Ordered, parentId: number, id: number, position: number) {
  const order = (await ids(tx, kind, parentId)).filter((other) => other !== id);
  order.splice(position, 0, id);
  await number(tx, kind, order);
}

/** Closes the gap after a row has left. */
export async function renumber(tx: Tx, kind: Ordered, parentId: number) {
  await number(tx, kind, await ids(tx, kind, parentId));
}
