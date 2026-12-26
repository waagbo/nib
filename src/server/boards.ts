import type pg from 'pg';
import type { Board, BoardDetail, Card, List, User } from '../shared/types.js';
import { transaction, type Db } from './db.js';
import { HttpError } from './errors.js';

export const BOARD_COLUMNS = 'b.id, b.name, b.owner_id AS "ownerId"';
export const CARD_COLUMNS = `id, list_id AS "listId", title, description,
  due_date AS "dueDate", assignee_id AS "assigneeId", position`;

/**
 * Loads a board the user is a member of. Anyone else gets the same "not found"
 * as for a board that does not exist.
 */
async function memberBoard(db: Db, boardId: number, userId: number, lock: string): Promise<Board> {
  // Lock first, then check membership in a second statement: a member who was
  // removed while we waited for the lock must not get through.
  if (lock) await db.query(`SELECT 1 FROM boards WHERE id = $1 ${lock}`, [boardId]);
  const { rows } = await db.query<Board>(
    `SELECT ${BOARD_COLUMNS} FROM boards b
     JOIN board_members m ON m.board_id = b.id AND m.user_id = $2
     WHERE b.id = $1`,
    [boardId, userId],
  );
  if (!rows[0]) throw new HttpError(404, 'Board not found');
  return rows[0];
}

/**
 * Runs a change to a board. Changes to one board take turns, which keeps list and
 * card positions gapless when several people work at once.
 */
export function changeBoard<T>(
  pool: pg.Pool,
  boardId: number,
  userId: number,
  work: (db: Db, board: Board) => Promise<T>,
): Promise<T> {
  return transaction(pool, async (db) =>
    work(db, await memberBoard(db, boardId, userId, 'FOR UPDATE')),
  );
}

async function boardOf(pool: pg.Pool, sql: string, id: number, what: string): Promise<number> {
  const { rows } = await pool.query<{ board_id: number }>(sql, [id]);
  if (!rows[0]) throw new HttpError(404, `${what} not found`);
  return rows[0].board_id;
}

/** Like changeBoard, for the board a list is on. */
export async function changeList<T>(
  pool: pg.Pool,
  listId: number,
  userId: number,
  work: (db: Db, list: List, boardId: number) => Promise<T>,
): Promise<T> {
  const boardId = await boardOf(pool, 'SELECT board_id FROM lists WHERE id = $1', listId, 'List');
  return changeBoard(pool, boardId, userId, async (db) => {
    const { rows } = await db.query<List>('SELECT id, name, position FROM lists WHERE id = $1', [
      listId,
    ]);
    if (!rows[0]) throw new HttpError(404, 'List not found');
    return work(db, rows[0], boardId);
  }).catch(hideBoard('List'));
}

/** Like changeBoard, for the board a card is on. */
export async function changeCard<T>(
  pool: pg.Pool,
  cardId: number,
  userId: number,
  work: (db: Db, card: Card, boardId: number) => Promise<T>,
): Promise<T> {
  const boardId = await boardOf(
    pool,
    'SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1',
    cardId,
    'Card',
  );
  return changeBoard(pool, boardId, userId, async (db) => {
    const { rows } = await db.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [
      cardId,
    ]);
    if (!rows[0]) throw new HttpError(404, 'Card not found');
    return work(db, rows[0], boardId);
  }).catch(hideBoard('Card'));
}

// An outsider must not be able to tell an existing list or card from a missing one.
const hideBoard = (what: string) => (err: unknown): never => {
  if (err instanceof HttpError && err.message === 'Board not found') {
    throw new HttpError(404, `${what} not found`);
  }
  throw err;
};

export async function requireMember(db: Db, boardId: number, userId: number) {
  const { rowCount } = await db.query(
    'SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2',
    [boardId, userId],
  );
  if (!rowCount) throw new HttpError(400, 'The assigned person is not a member of this board');
}

export function boardDetail(pool: pg.Pool, boardId: number, userId: number): Promise<BoardDetail> {
  // One snapshot, so that a card being moved is never seen twice or not at all.
  return transaction(
    pool,
    async (db) => {
      const board = await memberBoard(db, boardId, userId, '');
      const members = await db.query<User>(
        `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
         WHERE m.board_id = $1 ORDER BY lower(u.name), u.id`,
        [boardId],
      );
      const lists = await db.query<List>(
        'SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position',
        [boardId],
      );
      const cards = await db.query<Card>(
        `SELECT ${CARD_COLUMNS} FROM cards
         WHERE list_id IN (SELECT id FROM lists WHERE board_id = $1) ORDER BY position`,
        [boardId],
      );
      return {
        ...board,
        members: members.rows,
        lists: lists.rows.map((list) => ({
          ...list,
          cards: cards.rows.filter((card) => card.listId === list.id),
        })),
      };
    },
    'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  );
}
