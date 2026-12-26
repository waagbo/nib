import type { FastifyRequest } from "fastify";
import type pg from "pg";
import { HttpError } from "./errors.js";
import type { SessionStore } from "./sessions.js";

export interface Board {
  id: number;
  name: string;
  ownerId: number;
}

export type BoardRequest = { Params: { id: string } };

export const BOARD_COLUMNS = 'boards.id, boards.name, boards.owner_id AS "ownerId"';

/** The id a URL segment names, if it can be one. PostgreSQL would reject anything else as an integer. */
export function parseId(segment: string) {
  const id = Number(segment);
  return /^\d+$/.test(segment) && id <= 2 ** 31 - 1 ? id : undefined;
}

// A non-Member gets the same answer as for a Board that was never there.
export const boardNotFound = () => new HttpError(404, "That board is no longer available");

/** The Board named in the URL, for a logged-in Member of it. Throws 401 or 404 otherwise. */
export async function requireBoard(request: FastifyRequest<BoardRequest>, pool: pg.Pool, sessionStore: SessionStore) {
  const user = await sessionStore.requireUser(request);
  const id = parseId(request.params.id);
  if (id === undefined) throw boardNotFound();
  const { rows } = await pool.query<Board>(
    `SELECT ${BOARD_COLUMNS} FROM boards JOIN board_members ON board_members.board_id = boards.id
      WHERE boards.id = $1 AND board_members.user_id = $2`,
    [id, user.id],
  );
  if (!rows[0]) throw boardNotFound();
  return { user, board: rows[0] };
}
