import type pg from 'pg';
import { transaction } from './db.js';
import { HttpError } from './errors.js';

/*
 * Each request for a board, a list or a card goes through one of these functions.
 * A person who is not a member gets the same 404 as for a thing that does not exist.
 */

const ownership = `board_members.board_id,
  board_members.user_id = (SELECT owner_id FROM boards WHERE boards.id = board_members.board_id) AS is_owner`;

const accessQueries = {
  board: `SELECT ${ownership} FROM board_members WHERE board_members.board_id = $1`,
  list: `SELECT ${ownership} FROM lists
         JOIN board_members USING (board_id) WHERE lists.id = $1`,
  card: `SELECT ${ownership} FROM cards
         JOIN lists ON lists.id = cards.list_id
         JOIN board_members USING (board_id) WHERE cards.id = $1`,
};

type Kind = keyof typeof accessQueries;

export interface Access {
  /** The id of the board, list or card. */
  id: number;
  boardId: number;
  isOwner: boolean;
}

/** A positive number that fits in an `integer` column. Other ids cannot exist. */
export function parseId(value: string | number) {
  const id = Number(value);
  return /^\d+$/.test(String(value)) && id <= 2147483647 ? id : null;
}

/**
 * Finds a board, list or card for a member of its board.
 * A route that changes something uses `changeAsMember` as an alternative.
 */
export async function findAsMember(
  db: pg.Pool | pg.PoolClient,
  kind: Kind,
  pathId: string,
  userId: number,
): Promise<Access> {
  const id = parseId(pathId);
  if (id !== null) {
    const { rows } = await db.query<{ board_id: number; is_owner: boolean }>(
      `${accessQueries[kind]} AND board_members.user_id = $2`,
      [id, userId],
    );
    if (rows[0]) return { id, boardId: rows[0].board_id, isOwner: rows[0].is_owner };
  }
  throw new HttpError(404, `${kind} not found`);
}

/**
 * Runs a change on a board, in a transaction that locks the board. All changes of
 * one board run one after the other. Without this lock, two requests can give two
 * things the same position.
 *
 * The check of the membership runs again after the lock, because a removal or a
 * deletion can come between the first check and the lock. Thus `work` sees a
 * member, and members and things do not change until it is complete.
 */
export async function changeAsMember<T>(
  pool: pg.Pool,
  kind: Kind,
  pathId: string,
  userId: number,
  work: (db: pg.PoolClient, access: Access) => Promise<T>,
) {
  // The first check only finds the board to lock.
  const { boardId } = await findAsMember(pool, kind, pathId, userId);
  return transaction(pool, async (db) => {
    await db.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
    return work(db, await findAsMember(db, kind, pathId, userId));
  });
}

/** For an action that only the owner of the board can do. */
export function requireOwner({ isOwner }: Access) {
  if (!isOwner) throw new HttpError(403, 'only the owner of the board can do this');
}
