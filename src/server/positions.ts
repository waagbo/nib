import { placeAt } from "../shared/order.js";
import type { Tx } from "./db.js";

// Positions in a list of cards, or a board of lists, always run 0, 1, 2, ...
// Call these only while the board is locked (see onBoard).

const scopes = {
  lists: "board_id",
  cards: "list_id",
} as const;

type Table = keyof typeof scopes;

async function idsIn(tx: Tx, table: Table, parentId: number): Promise<number[]> {
  const found = await tx.query<{ id: number }>(
    `SELECT id FROM ${table} WHERE ${scopes[table]} = $1 ORDER BY position, id`,
    [parentId],
  );
  return found.rows.map((row) => row.id);
}

async function write(tx: Tx, table: Table, ids: number[]): Promise<void> {
  await tx.query(
    `UPDATE ${table} t SET position = o.n - 1
     FROM unnest($1::int[]) WITH ORDINALITY AS o(id, n) WHERE t.id = o.id`,
    [ids],
  );
}

export async function countIn(tx: Tx, table: Table, parentId: number): Promise<number> {
  return (await idsIn(tx, table, parentId)).length;
}

/** Puts a row that already belongs to the parent at a position; the others make room. */
export async function moveTo(tx: Tx, table: Table, parentId: number, id: number, position: number) {
  await write(tx, table, placeAt(await idsIn(tx, table, parentId), id, position));
}

/** Closes the gap left by a row that was deleted or moved away. */
export async function renumber(tx: Tx, table: Table, parentId: number) {
  await write(tx, table, await idsIn(tx, table, parentId));
}
