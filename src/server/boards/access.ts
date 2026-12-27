import type { FastifyRequest } from "fastify";
import type { Database, Queryable } from "../db.js";
import { HttpError } from "../errors.js";

export type Item = "board" | "list" | "card";

const boardOf: Record<Item, string> = {
  board: "SELECT id FROM boards WHERE id = $1",
  list: "SELECT board_id AS id FROM lists WHERE id = $1",
  card: "SELECT l.board_id AS id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1",
};

const notFound = (item: Item) =>
  new HttpError(404, `${item[0]!.toUpperCase()}${item.slice(1)} not found`);

/** The id that a part of a path stands for, or `undefined` when none can have it. */
export function parseId(param: string): number | undefined {
  const id = /^[1-9]\d{0,9}$/.test(param) ? Number(param) : undefined;
  // The largest id that an integer column holds.
  return id !== undefined && id <= 2_147_483_647 ? id : undefined;
}

/**
 * The one place that decides who reaches a board. It gives the id of the board
 * that holds the item, and answers 404 alike for "no such thing" and "not yours".
 *
 * With `lock`, changes to one board take turns until the transaction ends, which
 * keeps positions without gaps or duplicates. With `owner`, the other members get
 * 403.
 */
export async function requireMember(
  db: Queryable,
  userId: number,
  item: Item,
  param: string,
  { lock = false, owner = false } = {},
): Promise<number> {
  const id = parseId(param);
  if (id === undefined) throw notFound(item);
  const find = () =>
    db.query<{ id: number; ownerId: number }>(
      `SELECT b.id, b.owner_id AS "ownerId" FROM boards b
       JOIN board_members m ON m.board_id = b.id AND m.user_id = $2
       WHERE b.id = (${boardOf[item]})
       ${lock ? "FOR UPDATE OF b" : ""}`,
      [id, userId],
    );
  let board = (await find()).rows[0];
  // Another change may have removed the item while this one waited for the
  // lock. A second statement sees what that change did.
  if (board && lock) board = (await find()).rows[0];
  if (!board) throw notFound(item);
  if (owner && board.ownerId !== userId) throw new HttpError(403, "Only the owner of the board can do this");
  return board.id;
}

/**
 * Answers 404 or 403 before the body is read, so that only one who may send a
 * request learns what is wrong with it. It takes no lock: the handler asks again.
 */
export const requireAccess =
  (database: Database, item: Item, options: { owner?: boolean } = {}) =>
  async (request: FastifyRequest): Promise<void> => {
    const { id } = request.params as { id: string };
    await database.transaction((db) => requireMember(db, request.user.id, item, id, options), "READ ONLY");
  };
