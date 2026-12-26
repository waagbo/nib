import type { Transaction } from 'kysely';
import type { Board } from '../../shared/api.js';
import type { Database, Schema } from '../db/database.js';
import { HttpError } from '../errors.js';

/** What a request names: a board, or something on one. */
export type Target = { board: string } | { list: string } | { card: string };

export type Tx = Transaction<Schema>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (id: string) => uuid.test(id);

/** The board a target is on, if the user is a member of it. Otherwise 404, as if nothing were there. */
async function memberBoard(tx: Tx, userId: string, target: Target, lock: boolean): Promise<Board> {
  const [kind, id] = Object.entries(target)[0] as ['board' | 'list' | 'card', string];
  if (isId(id)) {
    let query = tx
      .selectFrom('boards')
      .innerJoin('board_members', 'board_members.board_id', 'boards.id')
      .where('board_members.user_id', '=', userId)
      .select(['boards.id', 'boards.name', 'boards.owner_id as ownerId'])
      .where('boards.id', '=', (eb) => {
        if (kind === 'board') return eb.val(id);
        if (kind === 'list') return eb.selectFrom('lists').select('board_id').where('lists.id', '=', id);
        return eb
          .selectFrom('cards')
          .innerJoin('lists', 'lists.id', 'cards.list_id')
          .select('lists.board_id')
          .where('cards.id', '=', id);
      });
    if (lock) query = query.forUpdate('boards');
    const board = await query.executeTakeFirst();
    if (board) return board;
  }
  throw new HttpError(404, `${kind} not found`);
}

/** Reads a board as it was at one moment. */
export function readBoard<T>(db: Database, userId: string, target: Target, read: (tx: Tx, board: Board) => Promise<T>) {
  return db
    .transaction()
    .setIsolationLevel('repeatable read')
    .execute(async (tx) => read(tx, await memberBoard(tx, userId, target, false)));
}

/**
 * Changes a board in one transaction, with the board locked. Changes to one board therefore
 * happen one after another, which keeps positions right when people act at once.
 * What was read to find the board may be stale by then, so `change` reads it again.
 */
export function changeBoard<T>(db: Database, userId: string, target: Target, change: (tx: Tx, board: Board) => Promise<T>) {
  return db.transaction().execute(async (tx) => change(tx, await memberBoard(tx, userId, target, true)));
}
