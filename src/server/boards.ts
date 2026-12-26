import type { Board, Card, FullBoard, List, User } from "../shared/types.js";
import { transaction, type Db, type Tx } from "./db.js";
import { HttpError } from "./http.js";

export const BOARD_COLUMNS = `b.id, b.name, b.owner_id AS "ownerId"`;
export const LIST_COLUMNS = `l.id, l.name, l.position`;
export const CARD_COLUMNS = `c.id, c.list_id AS "listId", c.title, c.description,
  c.due_date AS "dueDate", c.assignee_id AS "assigneeId", c.position`;

export async function isMember(tx: Tx, boardId: number, userId: number): Promise<boolean> {
  const { rowCount } = await tx.query("SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2", [
    boardId,
    userId,
  ]);
  return rowCount === 1;
}

/**
 * Runs a change to one board in a transaction that holds a lock on that board.
 * Changes to a board therefore happen one at a time, which keeps positions free of gaps
 * and duplicates. Outsiders get the same 404 as for a board that does not exist.
 */
export function changeBoard<T>(
  db: Db,
  boardId: number,
  userId: number,
  fn: (tx: Tx, board: Board) => Promise<T>,
): Promise<T> {
  return transaction(db, async (tx) => {
    const { rows } = await tx.query<Board>(`SELECT ${BOARD_COLUMNS} FROM boards b WHERE b.id = $1 FOR UPDATE`, [
      boardId,
    ]);
    // Checked after the lock is held, so that a member who was just removed is turned away.
    if (!rows[0] || !(await isMember(tx, boardId, userId))) throw new HttpError(404, "board not found");
    return fn(tx, rows[0]);
  });
}

export async function changeList<T>(
  db: Db,
  listId: number,
  userId: number,
  fn: (tx: Tx, list: List, boardId: number) => Promise<T>,
): Promise<T> {
  const notFound = new HttpError(404, "list not found");
  const found = await db.query<{ board_id: number }>("SELECT board_id FROM lists WHERE id = $1", [listId]);
  const boardId = found.rows[0]?.board_id;
  if (!boardId) throw notFound;
  return changeBoard(db, boardId, userId, async (tx) => {
    const { rows } = await tx.query<List>(`SELECT ${LIST_COLUMNS} FROM lists l WHERE l.id = $1`, [listId]);
    if (!rows[0]) throw notFound;
    return fn(tx, rows[0], boardId);
  }).catch((err) => {
    throw err instanceof HttpError && err.message === "board not found" ? notFound : err;
  });
}

export async function changeCard<T>(
  db: Db,
  cardId: number,
  userId: number,
  fn: (tx: Tx, card: Card, boardId: number) => Promise<T>,
): Promise<T> {
  const notFound = new HttpError(404, "card not found");
  const found = await db.query<{ board_id: number }>(
    "SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1",
    [cardId],
  );
  const boardId = found.rows[0]?.board_id;
  if (!boardId) throw notFound;
  return changeBoard(db, boardId, userId, async (tx) => {
    const { rows } = await tx.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards c WHERE c.id = $1`, [cardId]);
    if (!rows[0]) throw notFound;
    return fn(tx, rows[0], boardId);
  }).catch((err) => {
    throw err instanceof HttpError && err.message === "board not found" ? notFound : err;
  });
}

const ORDERED = {
  lists: "board_id",
  cards: "list_id",
} as const;

/** Numbers the rows of one board or list 0, 1, 2, ... with `id`, if given, at `position`. */
export async function reorder(
  tx: Tx,
  table: keyof typeof ORDERED,
  parentId: number,
  moved?: { id: number; position: number },
): Promise<void> {
  const { rows } = await tx.query<{ id: number }>(
    `SELECT id FROM ${table} WHERE ${ORDERED[table]} = $1 ORDER BY position, id`,
    [parentId],
  );
  const ids = rows.map((row) => row.id).filter((id) => id !== moved?.id);
  if (moved) ids.splice(Math.min(moved.position, ids.length), 0, moved.id);
  await tx.query(
    `UPDATE ${table} t SET position = o.n - 1
     FROM unnest($1::int[]) WITH ORDINALITY AS o(id, n)
     WHERE t.id = o.id AND t.position <> o.n - 1`,
    [ids],
  );
}

export function readBoard(db: Db, boardId: number, userId: number): Promise<FullBoard> {
  // One snapshot for all the queries, so a card being moved is never missing or listed twice.
  return transaction(
    db,
    async (tx) => {
      const board = await tx.query<Board>(
        `SELECT ${BOARD_COLUMNS} FROM boards b
         JOIN board_members m ON m.board_id = b.id AND m.user_id = $2 WHERE b.id = $1`,
        [boardId, userId],
      );
      if (!board.rows[0]) throw new HttpError(404, "board not found");
      const members = await tx.query<User>(
        `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
         WHERE m.board_id = $1 ORDER BY lower(u.name), u.id`,
        [boardId],
      );
      const lists = await tx.query<List>(
        `SELECT ${LIST_COLUMNS} FROM lists l WHERE l.board_id = $1 ORDER BY l.position, l.id`,
        [boardId],
      );
      const cards = await tx.query<Card>(
        `SELECT ${CARD_COLUMNS} FROM cards c JOIN lists l ON l.id = c.list_id
         WHERE l.board_id = $1 ORDER BY c.position, c.id`,
        [boardId],
      );
      return {
        ...board.rows[0],
        members: members.rows,
        lists: lists.rows.map((list) => ({ ...list, cards: cards.rows.filter((card) => card.listId === list.id) })),
      };
    },
    "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
  );
}
