import type { Database, Queryable } from '../db.js';
import { AppError } from '../errors.js';
import type { User } from '../users/users.js';

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}
export interface List {
  id: number;
  name: string;
  position: number;
}
export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

const BOARD = 'b.id, b.name, b.owner_id AS "ownerId"';
const CARD = `c.id, c.list_id AS "listId", c.title, c.description, c.due_date AS "dueDate",
  c.assignee_id AS "assigneeId", c.position`;

const notFound = () => new AppError(404, 'Not found');

/** The member check: every read or change of a board goes through here. */
async function memberBoard(tx: Queryable, userId: number, boardId: number, lock = '') {
  const { rows } = await tx.query<Board>(
    `SELECT ${BOARD} FROM boards b
     WHERE b.id = $1
       AND EXISTS (SELECT 1 FROM board_members m WHERE m.board_id = b.id AND m.user_id = $2) ${lock}`,
    [boardId, userId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

/** Changes to the order of one board run one at a time: each holds this lock until it commits. */
const lockBoard = (tx: Queryable, userId: number, boardId: number) =>
  memberBoard(tx, userId, boardId, 'FOR UPDATE OF b');

/** For what only the owner may do. Another member is told so; anyone else learns nothing. */
async function lockOwnBoard(tx: Queryable, userId: number, boardId: number) {
  const board = await lockBoard(tx, userId, boardId);
  if (board.ownerId !== userId) throw new AppError(403, 'Only the owner of the board can do that');
  return board;
}

/** Locks the board that the list is on, and reads the list. */
async function lockList(tx: Queryable, userId: number, listId: number) {
  const found = (await tx.query('SELECT board_id FROM lists WHERE id = $1', [listId])).rows[0];
  if (!found) throw notFound();
  const boardId: number = found.board_id;
  await lockBoard(tx, userId, boardId);
  // Read the list only now: it may have been moved or deleted while we waited.
  const { rows } = await tx.query<List>('SELECT id, name, position FROM lists WHERE id = $1', [listId]);
  if (!rows[0]) throw notFound();
  return { boardId, list: rows[0] };
}

/** Closes the gap that a list leaves at `position`. */
const closeGap = (tx: Queryable, boardId: number, position: number) =>
  tx.query('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [boardId, position]);

async function count(tx: Queryable, sql: string, values: unknown[]) {
  return Number((await tx.query(sql, values)).rows[0].count);
}

export function createBoards(db: Database) {
  return {
    async listBoards(userId: number) {
      const { rows } = await db.query<Board>(
        `SELECT ${BOARD} FROM boards b JOIN board_members m ON m.board_id = b.id
         WHERE m.user_id = $1 ORDER BY b.id`,
        [userId],
      );
      return rows;
    },

    createBoard(userId: number, name: string) {
      return db.transaction(async (tx) => {
        const { rows } = await tx.query<Board>(
          `INSERT INTO boards AS b (name, owner_id) VALUES ($1, $2) RETURNING ${BOARD}`,
          [name, userId],
        );
        const board = rows[0]!;
        await tx.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [board.id, userId]);
        return board;
      });
    },

    getBoard(userId: number, boardId: number) {
      // One snapshot, so that a move in progress is never seen half done.
      return db.transaction(async (tx) => {
        const board = await memberBoard(tx, userId, boardId);
        const members = await tx.query<User>(
          `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
           WHERE m.board_id = $1 ORDER BY u.id`,
          [boardId],
        );
        const lists = await tx.query<List>(
          'SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position',
          [boardId],
        );
        const cards = await tx.query<Card>(
          `SELECT ${CARD} FROM cards c JOIN lists l ON l.id = c.list_id
           WHERE l.board_id = $1 ORDER BY c.position`,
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
      }, 'BEGIN ISOLATION LEVEL REPEATABLE READ');
    },

    renameBoard(userId: number, boardId: number, name: string) {
      return db.transaction(async (tx) => {
        await lockOwnBoard(tx, userId, boardId);
        const { rows } = await tx.query<Board>(`UPDATE boards AS b SET name = $1 WHERE b.id = $2 RETURNING ${BOARD}`, [
          name,
          boardId,
        ]);
        return rows[0]!;
      });
    },

    deleteBoard(userId: number, boardId: number) {
      return db.transaction(async (tx) => {
        await lockOwnBoard(tx, userId, boardId);
        // Its members, lists and cards go with it.
        await tx.query('DELETE FROM boards WHERE id = $1', [boardId]);
      });
    },

    addList(userId: number, boardId: number, name: string) {
      return db.transaction(async (tx) => {
        await lockBoard(tx, userId, boardId);
        const position = await count(tx, 'SELECT count(*) FROM lists WHERE board_id = $1', [boardId]);
        const { rows } = await tx.query<List>(
          'INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id, name, position',
          [boardId, name, position],
        );
        return rows[0]!;
      });
    },

    updateList(userId: number, listId: number, { name, position }: { name?: string; position?: number }) {
      return db.transaction(async (tx) => {
        const { boardId, list } = await lockList(tx, userId, listId);
        let placed = list.position;
        if (position !== undefined) {
          const others = await count(tx, 'SELECT count(*) FROM lists WHERE board_id = $1 AND id <> $2', [
            boardId,
            listId,
          ]);
          placed = Math.min(position, others);
          await closeGap(tx, boardId, list.position);
          await tx.query(
            'UPDATE lists SET position = position + 1 WHERE board_id = $1 AND position >= $2 AND id <> $3',
            [boardId, placed, listId],
          );
        }
        const { rows } = await tx.query<List>(
          'UPDATE lists SET name = $1, position = $2 WHERE id = $3 RETURNING id, name, position',
          [name ?? list.name, placed, listId],
        );
        return rows[0]!;
      });
    },

    deleteList(userId: number, listId: number) {
      return db.transaction(async (tx) => {
        const { boardId, list } = await lockList(tx, userId, listId);
        // Its cards go with it.
        await tx.query('DELETE FROM lists WHERE id = $1', [listId]);
        await closeGap(tx, boardId, list.position);
      });
    },

    addCard(userId: number, listId: number, title: string) {
      return db.transaction(async (tx) => {
        await lockList(tx, userId, listId);
        const position = await count(tx, 'SELECT count(*) FROM cards WHERE list_id = $1', [listId]);
        const { rows } = await tx.query<Card>(
          `INSERT INTO cards AS c (list_id, title, position) VALUES ($1, $2, $3) RETURNING ${CARD}`,
          [listId, title, position],
        );
        return rows[0]!;
      });
    },

    moveCard(userId: number, cardId: number, listId: number, position: number) {
      return db.transaction(async (tx) => {
        const { rows: found } = await tx.query(
          'SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1',
          [cardId],
        );
        if (!found[0]) throw notFound();
        const boardId: number = found[0].board_id;
        await lockBoard(tx, userId, boardId);

        // Read the card only now: another move may have changed it while we waited.
        const card = (await tx.query('SELECT list_id, position FROM cards WHERE id = $1', [cardId])).rows[0];
        if (!card) throw notFound();
        const target = await tx.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId]);
        if (!target.rowCount) throw new AppError(400, 'That list is not on this board');

        await tx.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
          card.list_id,
          card.position,
        ]);
        const others = await count(tx, 'SELECT count(*) FROM cards WHERE list_id = $1 AND id <> $2', [
          listId,
          cardId,
        ]);
        const placed = Math.min(position, others);
        await tx.query(
          'UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3',
          [listId, placed, cardId],
        );
        const { rows } = await tx.query<Card>(
          `UPDATE cards AS c SET list_id = $1, position = $2 WHERE c.id = $3 RETURNING ${CARD}`,
          [listId, placed, cardId],
        );
        return rows[0]!;
      });
    },
  };
}

export type Boards = ReturnType<typeof createBoards>;
