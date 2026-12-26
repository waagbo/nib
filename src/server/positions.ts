import type pg from 'pg';

/** The ids of the lists of a board, or of the cards of a list, in order. */
export async function order(client: pg.PoolClient, table: 'lists' | 'cards', parentId: number): Promise<number[]> {
  const parent = table === 'lists' ? 'board_id' : 'list_id';
  const { rows } = await client.query<{ id: number }>(`SELECT id FROM ${table} WHERE ${parent} = $1 ORDER BY position`, [parentId]);
  return rows.map((row) => row.id);
}

/** Numbers the items 0, 1, 2 … in the order given. */
export async function renumber(client: pg.PoolClient, table: 'lists' | 'cards', ids: number[]) {
  await client.query(
    `UPDATE ${table} SET position = n.ordinality - 1 FROM unnest($1::integer[]) WITH ORDINALITY AS n(id, ordinality)
     WHERE ${table}.id = n.id`,
    [ids],
  );
}

/** Puts an item at a position among the others, or last, and returns where it landed. */
export async function place(client: pg.PoolClient, table: 'lists' | 'cards', parentId: number, itemId: number, position: number) {
  const ids = (await order(client, table, parentId)).filter((other) => other !== itemId);
  const at = Math.min(position, ids.length);
  ids.splice(at, 0, itemId);
  await renumber(client, table, ids);
  return at;
}
