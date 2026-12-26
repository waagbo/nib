/**
 * The one place that decides who a User is to a Board. Every Board, List and Card route goes
 * through it.
 */
import type pg from "pg";
import { HttpError } from "./errors.js";
import type { User } from "./sessions.js";

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}

/** A Board's columns, in the shape the API answers with. */
export const boardColumns = `boards.id, boards.name, boards.owner_id AS "ownerId"`;

/** An outsider is told the same as for a Board that does not exist, so they cannot tell it does. */
export const boardNotFound = () => new HttpError(404, "That board does not exist");

export const listNotFound = () => new HttpError(404, "That list does not exist");

export const cardNotFound = () => new HttpError(404, "That card does not exist");

/** Anything PostgreSQL could not hold as an id belongs to nothing. */
export const isId = (value: number) => Number.isInteger(value) && value >= 1 && value <= 2147483647;

/** An id from a path. */
export function idFrom(value: string): number | undefined {
  const id = /^\d+$/.test(value) ? Number(value) : 0;
  return isId(id) ? id : undefined;
}

/** The Boards a User is a Member of. $1 is the User's id. */
const boardsOfMember = `SELECT ${boardColumns}
  FROM boards JOIN board_members ON board_members.board_id = boards.id
  WHERE board_members.user_id = $1`;

export async function boardsOf(pool: pg.Pool, user: User): Promise<Board[]> {
  const { rows } = await pool.query<Board>(`${boardsOfMember} ORDER BY boards.id`, [user.id]);
  return rows;
}

/** The Board, for a Member of it. */
export async function requireMember(pool: pg.Pool | pg.PoolClient, user: User, boardId: string): Promise<Board> {
  const id = idFrom(boardId);
  if (id !== undefined) {
    const { rows } = await pool.query<Board>(
      `${boardsOfMember} AND boards.id = $2`,
      [user.id, id],
    );
    if (rows[0]) return rows[0];
  }
  throw boardNotFound();
}

/** The Board, for its Owner. */
export async function requireOwner(pool: pg.Pool | pg.PoolClient, user: User, boardId: string): Promise<Board> {
  const board = await requireMember(pool, user, boardId);
  if (board.ownerId !== user.id) throw new HttpError(403, "Only the owner of the board can do that");
  return board;
}

/**
 * Answers 400 unless this User is a Member of the Board. Until the transaction ends
 * they cannot stop being one, so that a Card is never left assigned to someone without access.
 */
export async function requireAssignee(client: pg.PoolClient, boardId: number, userId: number): Promise<void> {
  const { rowCount } = await client.query(
    "SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2 FOR KEY SHARE",
    [boardId, userId],
  );
  if (!rowCount) throw new HttpError(400, "The assignee must be a member of the board");
}

/** The Board a List is on, for a Member of that Board. */
export async function requireListMember(pool: pg.Pool, user: User, listId: string): Promise<{ id: number; boardId: number }> {
  const id = idFrom(listId);
  if (id !== undefined) {
    const { rows } = await pool.query<{ id: number; boardId: number }>(
      `SELECT lists.id, lists.board_id AS "boardId"
       FROM lists JOIN board_members ON board_members.board_id = lists.board_id
       WHERE board_members.user_id = $1 AND lists.id = $2`,
      [user.id, id],
    );
    if (rows[0]) return rows[0];
  }
  throw listNotFound();
}

/** The Card's Board and the List it is in now, for a Member of that Board. */
export async function requireCardMember(pool: pg.Pool, user: User, cardId: string): Promise<{ id: number; listId: number; boardId: number }> {
  const id = idFrom(cardId);
  if (id !== undefined) {
    const { rows } = await pool.query<{ id: number; listId: number; boardId: number }>(
      `SELECT cards.id, cards.list_id AS "listId", lists.board_id AS "boardId"
       FROM cards
       JOIN lists ON lists.id = cards.list_id
       JOIN board_members ON board_members.board_id = lists.board_id
       WHERE board_members.user_id = $1 AND cards.id = $2`,
      [user.id, id],
    );
    if (rows[0]) return rows[0];
  }
  throw cardNotFound();
}
