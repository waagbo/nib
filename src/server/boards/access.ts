import type { ExpressionBuilder, Transaction } from 'kysely';
import { listNotFound, type Board } from '../../shared/api.js';
import type { Database, Schema } from '../db/database.js';
import { HttpError } from '../errors.js';

/** What a request names: a board, or something on one. */
export type Target = { kind: 'board' | 'list' | 'card'; id: string };

export const boardColumns = ['boards.id', 'boards.name', 'boards.owner_id as ownerId'] as const;

export type Tx = Transaction<Schema>;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isId = (id: string) => uuid.test(id);

/** The id of the board a target is on: its own, or a subquery for that of a list or card. */
const boardIdOf =
  ({ kind, id }: Target) =>
  (eb: ExpressionBuilder<Schema, 'boards'>) => {
    if (kind === 'board') return eb.val(id);
    if (kind === 'list') return eb.selectFrom('lists').select('board_id').where('lists.id', '=', id);
    return eb
      .selectFrom('cards')
      .innerJoin('lists', 'lists.id', 'cards.list_id')
      .select('lists.board_id')
      .where('cards.id', '=', id);
  };

/** The board a target is on, if the user is a member of it. Otherwise 404, as if nothing were there. */
async function memberBoard(tx: Tx, userId: string, target: Target): Promise<Board> {
  if (isId(target.id)) {
    const board = await tx
      .selectFrom('boards')
      .innerJoin('board_members', 'board_members.board_id', 'boards.id')
      .where('board_members.user_id', '=', userId)
      .where('boards.id', '=', boardIdOf(target))
      .select(boardColumns)
      .executeTakeFirst();
    if (board) return board;
  }
  throw new HttpError(404, target.kind === 'list' ? listNotFound : `${target.kind} not found`);
}

/**
 * Holds back other changes to the board until this transaction ends. This is a statement of its
 * own, run before membership is checked: a statement that waits for a lock still sees the members
 * as they were before it waited.
 */
async function lockBoard(tx: Tx, target: Target): Promise<void> {
  if (isId(target.id)) await tx.selectFrom('boards').select('id').where('id', '=', boardIdOf(target)).forUpdate().execute();
}

/** 403 unless the user owns the board. For what only the owner may do, once membership is known. */
export function requireOwner(userId: string, board: Board) {
  if (board.ownerId !== userId) throw new HttpError(403, 'only the owner can do that');
}

/** Reads a board as it was at one moment. */
export function readBoard<T>(db: Database, userId: string, target: Target, read: (tx: Tx, board: Board) => Promise<T>) {
  return db
    .transaction()
    .setIsolationLevel('repeatable read')
    .execute(async (tx) => read(tx, await memberBoard(tx, userId, target)));
}

/**
 * Changes a board in one transaction, with the board locked. Changes to one board therefore
 * happen one after another, which keeps positions right when people act at once.
 * What was read to find the board may be stale by then, so `change` reads it again.
 */
export function changeBoard<T>(db: Database, userId: string, target: Target, change: (tx: Tx, board: Board) => Promise<T>) {
  return db.transaction().execute(async (tx) => {
    await lockBoard(tx, target);
    return change(tx, await memberBoard(tx, userId, target));
  });
}
