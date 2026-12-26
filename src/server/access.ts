import type pg from 'pg';
import { HttpError } from './errors.js';

/*
 * Each request for a board, a list or a card goes through one of these functions.
 * A person who is not a member gets the same 404 as for a thing that does not exist.
 */

const boardIdQueries = {
  board: 'SELECT board_members.board_id FROM board_members WHERE board_members.board_id = $1',
  list: `SELECT lists.board_id FROM lists
         JOIN board_members USING (board_id) WHERE lists.id = $1`,
  card: `SELECT lists.board_id FROM cards
         JOIN lists ON lists.id = cards.list_id
         JOIN board_members USING (board_id) WHERE cards.id = $1`,
};

/** A positive number that fits in an `integer` column. Other ids cannot exist. */
export function parseId(value: string | number) {
  const id = Number(value);
  return /^\d+$/.test(String(value)) && id <= 2147483647 ? id : null;
}

/**
 * Finds a board, list or card for a member of its board.
 * Returns the id of the thing as a number, and the id of its board.
 */
export async function findAsMember(
  db: pg.Pool | pg.PoolClient,
  kind: keyof typeof boardIdQueries,
  pathId: string,
  userId: number,
) {
  const id = parseId(pathId);
  if (id !== null) {
    const { rows } = await db.query<{ board_id: number }>(
      `${boardIdQueries[kind]} AND board_members.user_id = $2`,
      [id, userId],
    );
    if (rows[0]) return { id, boardId: rows[0].board_id };
  }
  throw new HttpError(404, `${kind} not found`);
}
