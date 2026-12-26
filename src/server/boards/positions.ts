import { sql } from 'kysely';
import type { Tx } from './access.js';

/** What holds things in order: a board holds lists, a list holds cards. */
export type Container = { kind: 'board' | 'list'; id: string };

/** The position after the last one, which is also how many there are. */
export async function nextPosition(tx: Tx, { kind, id }: Container): Promise<number> {
  const count = sql<number>`count(*)::int`.as('count');
  const query =
    kind === 'board'
      ? tx.selectFrom('lists').select(count).where('board_id', '=', id)
      : tx.selectFrom('cards').select(count).where('list_id', '=', id);
  return (await query.executeTakeFirstOrThrow()).count;
}
