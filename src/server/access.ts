import type { Request } from "express";
import type pg from "pg";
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
