import type { Queryable } from "../db.js";
import { HttpError } from "../errors.js";

export type Item = "board" | "list" | "card";

const boardOf: Record<Item, string> = {
  board: "SELECT id FROM boards WHERE id = $1",
  list: "SELECT board_id AS id FROM lists WHERE id = $1",
  card: "SELECT l.board_id AS id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1",
};

const notFound = (item: Item) =>
  new HttpError(404, `${item[0]!.toUpperCase()}${item.slice(1)} not found`);

/**
 * The one place that decides who reaches a board. It gives the id of the board
 * that holds the item, and answers 404 alike for "no such thing" and "not yours".
 *
 * With `lock`, changes to one board take turns until the transaction ends, which
 * keeps positions without gaps or duplicates.
 */
export async function requireMember(
  db: Queryable,
  userId: number,
  item: Item,
  param: string,
  { lock = false } = {},
): Promise<number> {
  const id = /^[1-9]\d{0,9}$/.test(param) ? Number(param) : undefined;
  // The largest id that an integer column holds.
  if (id === undefined || id > 2_147_483_647) throw notFound(item);
  const found = await db.query<{ id: number }>(
    `SELECT b.id FROM boards b
     JOIN board_members m ON m.board_id = b.id AND m.user_id = $2
     WHERE b.id = (${boardOf[item]})
     ${lock ? "FOR UPDATE OF b" : ""}`,
    [id, userId],
  );
  const board = found.rows[0];
  if (!board) throw notFound(item);
  return board.id;
}
