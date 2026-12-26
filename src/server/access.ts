import type { Board, Card, List } from "../shared/types.js";
import type { Query } from "./db.js";
import { invalid, notFound } from "./errors.js";

/**
 * The board, if the user is a member. With `lock`, changes to one board take
 * turns, which keeps positions unbroken and checks true until the change ends.
 */
export async function memberBoard(query: Query, boardId: number, userId: number, lock = false): Promise<Board> {
  // Only a member gets to make others wait.
  if (lock) {
    await query(
      `SELECT 1 FROM boards WHERE id = $1
       AND EXISTS (SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2) FOR UPDATE`,
      [boardId, userId],
    );
  }
  // A statement of its own, so that it sees what the change before this one committed.
  const [board] = await query<Board>(
    `SELECT b.id, b.name, b.owner_id AS "ownerId" FROM boards b
     JOIN board_members m ON m.board_id = b.id AND m.user_id = $2
     WHERE b.id = $1`,
    [boardId, userId],
  );
  if (!board) throw notFound();
  return board;
}

/** The list, with its board locked and the user's membership checked. */
export async function memberList(query: Query, listId: number, userId: number) {
  // A list never changes board, so reading the board before the lock is safe.
  const [found] = await query("SELECT board_id FROM lists WHERE id = $1", [listId]);
  if (!found) throw notFound();
  await memberBoard(query, found.board_id, userId, true);
  const [list] = await query<List>("SELECT id, name, position FROM lists WHERE id = $1", [listId]);
  if (!list) throw notFound();
  return { list, boardId: found.board_id as number };
}

export const CARD_COLUMNS =
  `id, list_id AS "listId", title, description, due_date AS "dueDate", assignee_id AS "assigneeId", position`;

/** The card, with its board locked and the user's membership checked. */
export async function memberCard(query: Query, cardId: number, userId: number) {
  // A card only moves between lists of one board, so the board cannot change.
  const [found] = await query(
    "SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1",
    [cardId],
  );
  if (!found) throw notFound();
  await memberBoard(query, found.board_id, userId, true);
  const [card] = await query<Card>(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [cardId]);
  if (!card) throw notFound();
  return { card, boardId: found.board_id as number };
}

export async function requireAssignable(query: Query, boardId: number, assigneeId: number | null) {
  if (assigneeId === null) return;
  const found = await query("SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2", [boardId, assigneeId]);
  if (found.length === 0) throw invalid("A card can only be assigned to a member of the board");
}
