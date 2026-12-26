import { transaction, type Db, type Tx } from "./db.js";
import { HttpError } from "./errors.js";
import type { Board } from "../shared/types.js";

/**
 * Runs `work` in a transaction on a board the user is a member of. The board row
 * stays locked until it ends, so changes to one board happen one at a time and
 * positions never collide. To everyone else the board does not exist.
 */
export function onBoard<T>(
  db: Db,
  boardId: number,
  userId: number,
  work: (tx: Tx, board: Board) => Promise<T>,
): Promise<T> {
  return transaction(db, async (tx) => {
    const found = await tx.query<Board>(
      `SELECT id, name, owner_id AS "ownerId" FROM boards WHERE id = $1 FOR UPDATE`,
      [boardId],
    );
    // Asked after the lock is held, so a removal that just finished is seen.
    if (!found.rows[0] || !(await isMember(tx, boardId, userId))) {
      throw new HttpError(404, "Board not found");
    }
    return work(tx, found.rows[0]);
  });
}

export async function isMember(db: Db | Tx, boardId: number, userId: number): Promise<boolean> {
  const found = await db.query("SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2", [
    boardId,
    userId,
  ]);
  return found.rows.length > 0;
}
