import type pg from "pg";
import type { Board } from "../shared/types.js";
import { transaction } from "./db.js";
import { HttpError, notFound } from "./errors.js";
import { id } from "./input.js";

/** What a request names, and how to find the board it belongs to. */
const boardOf = {
  board: "select $1::integer as board_id",
  list: "select board_id from lists where id = $1",
  card: "select l.board_id from cards c join lists l on l.id = c.list_id where c.id = $1",
};

export interface Access {
  tx: pg.PoolClient;
  board: Board;
  /** The id of what the request names. */
  id: number;
  /** Throws 403 when the person is not the owner. */
  ownerOnly(): void;
}

/**
 * The only way to a board and what is on it. Runs `work` in one transaction, for a member of the board that the
 * named thing belongs to, and answers 404 to anyone else. The board stays locked until the work is done, so that
 * changes to one board happen one at a time: positions stay in order, and nobody acts on a membership that is gone.
 */
export function onBoard<T>(
  pool: pg.Pool,
  userId: number,
  kind: keyof typeof boardOf,
  rawId: unknown,
  work: (access: Access) => Promise<T>,
): Promise<T> {
  const named = id(rawId);
  return transaction(pool, async (tx) => {
    const found = await tx.query(boardOf[kind], [named]);
    const locked = await tx.query<Board>(
      `select id, name, owner_id as "ownerId" from boards where id = $1 for update`,
      [found.rows[0]?.board_id],
    );
    const board = locked.rows[0];
    // Asked after the lock, so that the answer reflects changes this request waited for.
    const member =
      board &&
      (await tx.query("select 1 from members where board_id = $1 and user_id = $2", [board.id, userId])).rowCount;
    const stillThere = member && (await tx.query(boardOf[kind], [named])).rowCount;
    if (!board || !stillThere) throw notFound();

    return work({
      tx,
      board,
      id: named,
      ownerOnly() {
        if (board.ownerId !== userId) throw new HttpError(403, "Only the owner of the board can do that");
      },
    });
  });
}
