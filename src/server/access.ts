import type { FastifyRequest } from "fastify";
import type pg from "pg";
import { transaction } from "./db.js";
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

/**
 * Runs `work` as the only such change to this Board, for a User who is still a Member. Everything that
 * sets positions or Assignees, or ends a membership, goes through here: that keeps positions contiguous
 * and every Assignee a Member.
 */
export function changingBoard<T>(
  pool: pg.Pool,
  boardId: number,
  userId: number,
  notFound: () => HttpError,
  work: (client: pg.PoolClient) => Promise<T>,
) {
  return transaction(pool, async (client) => {
    // Changes to one Board take turns here.
    await client.query("SELECT FROM boards WHERE id = $1 FOR NO KEY UPDATE", [boardId]);
    // The Board may be gone or the User removed since we looked. The lock holds off a removal.
    const { rowCount } = await client.query(
      "SELECT FROM board_members WHERE board_id = $1 AND user_id = $2 FOR KEY SHARE",
      [boardId, userId],
    );
    if (!rowCount) throw notFound();
    return work(client);
  });
}
