import type { Board, Card, List } from '../shared/types.js';
import { transaction, type Db, type Tx } from './db.js';
import { notFound } from './errors.js';
import { isId } from './validate.js';

export const CARD_COLUMNS = `id, list_id AS "listId", title, description,
  due_date AS "dueDate", assignee_id AS "assigneeId", position`;

function pathId(value: unknown, what: string): number {
  const id = Number(value);
  if (!isId(id)) throw notFound(what);
  return id;
}

// Every request about a board goes through one of these three. Each locks the board's row,
// so changes to one board happen one at a time, and checks membership under that lock.
// Someone who is not a member gets the same 404 as for a thing that does not exist.

async function lockBoard(tx: Tx, boardId: number, userId: number): Promise<Board | undefined> {
  const { rows } = await tx.query<Board>(
    'SELECT id, name, owner_id AS "ownerId" FROM boards WHERE id = $1 FOR UPDATE',
    [boardId],
  );
  // A second query, so that it sees what was committed while we waited for the lock.
  const member = await tx.query('SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2', [
    boardId,
    userId,
  ]);
  return member.rowCount ? rows[0] : undefined;
}

export function withBoard<T>(
  db: Db,
  userId: number,
  param: unknown,
  work: (tx: Tx, board: Board) => Promise<T>,
): Promise<T> {
  const boardId = pathId(param, 'Board');
  return transaction(db, async (tx) => {
    const board = await lockBoard(tx, boardId, userId);
    if (!board) throw notFound('Board');
    return work(tx, board);
  });
}

export function withList<T>(
  db: Db,
  userId: number,
  param: unknown,
  work: (tx: Tx, list: List, boardId: number) => Promise<T>,
): Promise<T> {
  const listId = pathId(param, 'List');
  return transaction(db, async (tx) => {
    const owner = await tx.query<{ board_id: number }>('SELECT board_id FROM lists WHERE id = $1', [listId]);
    const boardId = owner.rows[0]?.board_id;
    if (!boardId || !(await lockBoard(tx, boardId, userId))) throw notFound('List');
    // Read again under the lock: it may have changed or gone while we waited.
    const { rows } = await tx.query<List>('SELECT id, name, position FROM lists WHERE id = $1', [listId]);
    if (!rows[0]) throw notFound('List');
    return work(tx, rows[0], boardId);
  });
}

export function withCard<T>(
  db: Db,
  userId: number,
  param: unknown,
  work: (tx: Tx, card: Card, boardId: number) => Promise<T>,
): Promise<T> {
  const cardId = pathId(param, 'Card');
  return transaction(db, async (tx) => {
    const owner = await tx.query<{ board_id: number }>(
      'SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1',
      [cardId],
    );
    const boardId = owner.rows[0]?.board_id;
    if (!boardId || !(await lockBoard(tx, boardId, userId))) throw notFound('Card');
    const { rows } = await tx.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [cardId]);
    if (!rows[0]) throw notFound('Card');
    return work(tx, rows[0], boardId);
  });
}
