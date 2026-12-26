import type pg from 'pg';
import type { Board } from '../shared/types.js';
import { transaction } from './db.js';
import { HttpError, notFound } from './errors.js';

/** An id from an address. Anything that cannot be an id names nothing. */
export function id(value: unknown): number {
  const number = typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : 0;
  if (number < 1 || number > 2_147_483_647) throw notFound();
  return number;
}

export const BOARD = 'id, name, owner_id AS "ownerId"';

/**
 * Runs a change to one board, for a member of it. Changes to a board take turns: each one
 * holds the board's row until it is saved, so it sees all that came before it.
 */
export function onBoard<T>(
  pool: pg.Pool,
  userId: number,
  boardId: number,
  work: (client: pg.PoolClient, board: Board) => Promise<T>,
): Promise<T> {
  return transaction(pool, async (client) => {
    await client.query('SELECT 1 FROM boards WHERE id = $1 FOR NO KEY UPDATE', [boardId]);
    return work(client, await memberBoard(client, userId, boardId));
  });
}

/** The board, if the user is a member of it. To anyone else it does not exist. */
export async function memberBoard(client: pg.PoolClient, userId: number, boardId: number): Promise<Board> {
  const { rows } = await client.query<Board>(
    `SELECT ${BOARD} FROM boards WHERE id = $1
     AND EXISTS (SELECT 1 FROM members WHERE board_id = $1 AND user_id = $2)`,
    [boardId, userId],
  );
  if (!rows[0]) throw notFound();
  return rows[0];
}

export function ownerOnly(board: Board, userId: number) {
  if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner of the board can do that');
}

/**
 * Runs a change to one list or card. It names no board, so the board is looked up first,
 * and the item is read again once the board is held: it may have gone in the meantime.
 */
export async function onItem<T, Item extends { boardId: number }>(
  pool: pg.Pool,
  userId: number,
  find: (client: pg.Pool | pg.PoolClient) => Promise<Item | undefined>,
  work: (client: pg.PoolClient, item: Item) => Promise<T>,
): Promise<T> {
  const found = await find(pool);
  if (!found) throw notFound();
  return onBoard(pool, userId, found.boardId, async (client) => {
    const item = await find(client);
    if (!item) throw notFound();
    return work(client, item);
  });
}
