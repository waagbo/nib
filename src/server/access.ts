import { transaction, type Db, type Tx } from './db.js';
import { HttpError, notFound } from './errors.js';

export interface BoardAccess {
  id: number;
  name: string;
  ownerId: number;
}

/** The board, if this person is one of its members. Otherwise 404. */
export async function requireMember(tx: Tx, boardId: number, userId: number): Promise<BoardAccess> {
  const { rows } = await tx.query<BoardAccess>(
    `SELECT b.id, b.name, b.owner_id AS "ownerId"
     FROM boards b JOIN board_members m ON m.board_id = b.id
     WHERE b.id = $1 AND m.user_id = $2`,
    [boardId, userId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

export function requireOwner(board: BoardAccess, userId: number) {
  if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner of the board can do that');
}

/**
 * Every change to a board goes through here. It locks the board, so changes to
 * one board happen one at a time: positions stay in order, and nobody acts on a
 * membership that is being taken away.
 */
export function changeBoard<T>(
  db: Db,
  boardId: number,
  userId: number,
  work: (tx: Tx, board: BoardAccess) => Promise<T>,
): Promise<T> {
  return transaction(db, async (tx) => {
    await tx.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
    // Asked after the lock, so it sees what the change before this one did.
    return work(tx, await requireMember(tx, boardId, userId));
  });
}

export async function boardOfList(db: Db, listId: number): Promise<number> {
  const { rows } = await db.query<{ board_id: number }>('SELECT board_id FROM lists WHERE id = $1', [listId]);
  if (!rows[0]) throw notFound();
  return rows[0].board_id;
}

export async function boardOfCard(db: Db, cardId: number): Promise<number> {
  const { rows } = await db.query<{ board_id: number }>(
    'SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1',
    [cardId],
  );
  if (!rows[0]) throw notFound();
  return rows[0].board_id;
}
