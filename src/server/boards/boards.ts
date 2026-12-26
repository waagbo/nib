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

export interface CardFields {
  title?: string;
  description?: string;
  dueDate?: string | null;
  assigneeId?: number | null;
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

/**
 * Changes to the order and the members of one board run one at a time: each holds this lock
 * until it commits.
 */
async function lockBoard(tx: Queryable, userId: number, boardId: number) {
  await memberBoard(tx, userId, boardId, 'FOR UPDATE OF b');
  // That saw the members as they were before the wait for the lock, and the user may have
  // been removed since.
  return memberBoard(tx, userId, boardId);
}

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

/** Locks the board that the card is on, and reads the card. */
async function lockCard(tx: Queryable, userId: number, cardId: number) {
  const found = (
    await tx.query('SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1', [cardId])
  ).rows[0];
  if (!found) throw notFound();
  const boardId: number = found.board_id;
  await lockBoard(tx, userId, boardId);
  // Read the card only now: it may have been moved or deleted while we waited.
  const { rows } = await tx.query<Card>(`SELECT ${CARD} FROM cards c WHERE c.id = $1`, [cardId]);
  if (!rows[0]) throw notFound();
  return { boardId, card: rows[0] };
}

/**
 * An assignee must be a member. Called with the board locked, so that they are not being
 * removed at the same moment.
 */
async function checkAssignee(tx: Queryable, boardId: number, assigneeId: number | null | undefined) {
  if (assigneeId === null || assigneeId === undefined) return;
  const found = await tx.query('SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2', [
    boardId,
    assigneeId,
  ]);
  if (!found.rowCount) throw new AppError(400, 'That user is not a member of this board');
}

/** Closes the gap that a card leaves at `position` in its list. */
const closeCardGap = (tx: Queryable, listId: number, position: number) =>
  tx.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [listId, position]);

/** Closes the gap that a list leaves at `position`. */
const closeListGap = (tx: Queryable, boardId: number, position: number) =>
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

    addMember(userId: number, boardId: number, email: string) {
      return db.transaction(async (tx) => {
        await lockOwnBoard(tx, userId, boardId);
        // Matched as at login.
        const found = await tx.query<User>('SELECT id, name, email FROM users WHERE lower(email) = lower($1)', [email]);
        const user = found.rows[0];
        if (!user) throw new AppError(404, 'Nobody has signed up with that email');
        const added = await tx.query(
          'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [boardId, user.id],
        );
        if (!added.rowCount) throw new AppError(409, 'That user is already a member');
        return user;
      });
    },

    /** The owner removes another member, or a member leaves. */
    removeMember(userId: number, boardId: number, memberId: number) {
      return db.transaction(async (tx) => {
        const board = await (memberId === userId ? lockBoard : lockOwnBoard)(tx, userId, boardId);
        if (memberId === board.ownerId) throw new AppError(400, 'The owner cannot leave or be removed');
        const removed = await tx.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [
          boardId,
          memberId,
        ]);
        if (!removed.rowCount) throw new AppError(404, 'That user is not a member of this board');
        await tx.query(
          'UPDATE cards SET assignee_id = NULL WHERE assignee_id = $1 AND list_id IN (SELECT id FROM lists WHERE board_id = $2)',
          [memberId, boardId],
        );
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
          await closeListGap(tx, boardId, list.position);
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
        await closeListGap(tx, boardId, list.position);
      });
    },

    addCard(userId: number, listId: number, fields: CardFields & { title: string }) {
      const { title, description = '', dueDate = null, assigneeId = null } = fields;
      return db.transaction(async (tx) => {
        const { boardId } = await lockList(tx, userId, listId);
        await checkAssignee(tx, boardId, assigneeId);
        const position = await count(tx, 'SELECT count(*) FROM cards WHERE list_id = $1', [listId]);
        const { rows } = await tx.query<Card>(
          `INSERT INTO cards AS c (list_id, title, description, due_date, assignee_id, position)
           VALUES ($1, $2, $3, $4, $5, $6)
           RETURNING ${CARD}`,
          [listId, title, description, dueDate, assigneeId, position],
        );
        return rows[0]!;
      });
    },

    updateCard(userId: number, cardId: number, { title, description, dueDate, assigneeId }: CardFields) {
      return db.transaction(async (tx) => {
        const { boardId, card } = await lockCard(tx, userId, cardId);
        await checkAssignee(tx, boardId, assigneeId);
        const { rows } = await tx.query<Card>(
          `UPDATE cards AS c SET title = $1, description = $2, due_date = $3, assignee_id = $4 WHERE c.id = $5
           RETURNING ${CARD}`,
          [
            title ?? card.title,
            description ?? card.description,
            // null takes the date away, so only an absent one keeps it.
            dueDate === undefined ? card.dueDate : dueDate,
            assigneeId === undefined ? card.assigneeId : assigneeId,
            cardId,
          ],
        );
        return rows[0]!;
      });
    },

    deleteCard(userId: number, cardId: number) {
      return db.transaction(async (tx) => {
        const { card } = await lockCard(tx, userId, cardId);
        await tx.query('DELETE FROM cards WHERE id = $1', [cardId]);
        await closeCardGap(tx, card.listId, card.position);
      });
    },

    moveCard(userId: number, cardId: number, listId: number, position: number) {
      return db.transaction(async (tx) => {
        const { boardId, card } = await lockCard(tx, userId, cardId);
        const target = await tx.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId]);
        if (!target.rowCount) throw new AppError(400, 'That list is not on this board');

        await closeCardGap(tx, card.listId, card.position);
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
