import type { Request } from "express";
import type pg from "pg";
import { inTransaction } from "./db.js";
import { ApiError } from "./errors.js";
import { idParam } from "./input.js";
import { sessions } from "./sessions.js";

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}

export const boardColumns = `boards.id, boards.name, boards.owner_id as "ownerId"`;

/** The Boards that the User given as $1 is a Member of. No other Board exists for them. */
export const memberBoards = `
  select ${boardColumns}
    from boards join board_members on board_members.board_id = boards.id
   where board_members.user_id = $1`;

export const boardNotFound = () => new ApiError(404, "Board not found");

export const listNotFound = () => new ApiError(404, "List not found");

export const cardNotFound = () => new ApiError(404, "Card not found");

/**
 * Runs `work` while no one else can change the positions of the Board's Lists and Cards, so
 * that changes made at the same moment take turns and leave no duplicates or gaps.
 * The User must still be a Member by then, and stays one until the work is done.
 */
export function withBoardLocked<T>(
  pool: pg.Pool,
  boardId: number,
  userId: number,
  notFound: () => ApiError,
  work: (client: pg.PoolClient) => Promise<T>,
) {
  return inTransaction(pool, async (client) => {
    // The Board before the membership, in the order that deleting a Board locks them.
    // Not "for update", which would also hold up adding Members.
    await client.query("select 1 from boards where id = $1 for no key update", [boardId]);
    const { rowCount } = await client.query(
      "select 1 from board_members where board_id = $1 and user_id = $2 for share",
      [boardId, userId],
    );
    // Removed, or the Board deleted, since it was looked up.
    if (!rowCount) throw notFound();
    return work(client);
  });
}

export function boardAccess(pool: pg.Pool) {
  const session = sessions(pool);

  /** The Board named in the address, for a Member of it. To anyone else it does not exist. */
  return async function requireBoard(req: Request) {
    const user = await session.requireUser(req);
    const { rows } = await pool.query<Board>(`${memberBoards} and boards.id = $2`, [user.id, idParam(req.params.id)]);
    const board = rows[0];
    if (!board) throw boardNotFound();
    return { board, user };
  };
}

export function cardAccess(pool: pg.Pool) {
  const session = sessions(pool);

  /** The Card named in the address, for a Member of its Board. To anyone else it does not exist. */
  return async function requireCard(req: Request) {
    const user = await session.requireUser(req);
    const { rows } = await pool.query<{ id: number; boardId: number }>(
      `select cards.id, lists.board_id as "boardId"
         from cards
         join lists on lists.id = cards.list_id
         join board_members on board_members.board_id = lists.board_id
        where cards.id = $1 and board_members.user_id = $2`,
      [idParam(req.params.id), user.id],
    );
    const card = rows[0];
    if (!card) throw cardNotFound();
    return { card, user };
  };
}

export function listAccess(pool: pg.Pool) {
  const session = sessions(pool);

  /** The List named in the address, for a Member of its Board. To anyone else it does not exist. */
  return async function requireList(req: Request) {
    const user = await session.requireUser(req);
    const { rows } = await pool.query<{ id: number; boardId: number }>(
      `select lists.id, lists.board_id as "boardId"
         from lists join board_members on board_members.board_id = lists.board_id
        where lists.id = $1 and board_members.user_id = $2`,
      [idParam(req.params.id), user.id],
    );
    const list = rows[0];
    if (!list) throw listNotFound();
    return { list, user };
  };
}
