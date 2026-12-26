import type { Board } from '../shared/types.js';
import { transaction, type Db, type Tx } from './db.js';
import { HttpError, notFound } from './errors.js';

export const BOARD_COLUMNS = 'id, name, owner_id AS "ownerId"';

/** The board, if this person is a member of it. Otherwise it does not exist for them. */
export async function memberBoard(tx: Tx, boardId: number, userId: number): Promise<Board> {
  const { rows } = await tx.query<Board>(
    `SELECT ${BOARD_COLUMNS} FROM boards
     WHERE id = $1 AND EXISTS (SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2)`,
    [boardId, userId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

export function requireOwner(board: Board, userId: number) {
  if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner of the board can do that');
}

/**
 * Runs a change to one board. Changes to the same board take turns, so positions stay in order
 * and nobody can be assigned a card while being removed.
 */
export function changeBoard<T>(
  db: Db,
  boardId: number,
  userId: number,
  work: (tx: Tx, board: Board) => Promise<T>,
): Promise<T> {
  return transaction(db, async (tx) => {
    await tx.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
    // A statement of its own, so it sees what the change before this one left behind.
    return work(tx, await memberBoard(tx, boardId, userId));
  });
}
