import type { Query } from "./db.js";

/** `ids` with `id` taken out and put back at `position`, or last if past the end. */
export function placed(ids: number[], id: number, position: number): number[] {
  const rest = ids.filter((other) => other !== id);
  rest.splice(position, 0, id);
  return rest;
}

/** Numbers the rows from 0 in the order of `ids`. The caller holds the board's lock. */
export async function renumber(query: Query, table: "lists" | "cards", ids: number[]) {
  await query(
    `UPDATE ${table} t SET position = v.position - 1
     FROM unnest($1::int[]) WITH ORDINALITY AS v(id, position) WHERE t.id = v.id`,
    [ids],
  );
}

export async function listIds(query: Query, boardId: number): Promise<number[]> {
  const rows = await query("SELECT id FROM lists WHERE board_id = $1 ORDER BY position", [boardId]);
  return rows.map((row) => row.id);
}

export async function cardIds(query: Query, listId: number): Promise<number[]> {
  const rows = await query("SELECT id FROM cards WHERE list_id = $1 ORDER BY position", [listId]);
  return rows.map((row) => row.id);
}
