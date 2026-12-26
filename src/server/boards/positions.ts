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

/** Moves everything after a position one place back, over the gap left there. */
export async function closeGap(tx: Tx, { kind, id }: Container, position: number): Promise<void> {
  if (kind === 'board') {
    await tx
      .updateTable('lists')
      .set((eb) => ({ position: eb('position', '-', 1) }))
      .where('board_id', '=', id)
      .where('position', '>', position)
      .execute();
  } else {
    await tx
      .updateTable('cards')
      .set((eb) => ({ position: eb('position', '-', 1) }))
      .where('list_id', '=', id)
      .where('position', '>', position)
      .execute();
  }
}

/** Makes room at a position, moving on what is there and after it, except the one being put there. */
export async function openGap(tx: Tx, { kind, id }: Container, position: number, except: string): Promise<void> {
  if (kind === 'board') {
    await tx
      .updateTable('lists')
      .set((eb) => ({ position: eb('position', '+', 1) }))
      .where('board_id', '=', id)
      .where('position', '>=', position)
      .where('id', '!=', except)
      .execute();
  } else {
    await tx
      .updateTable('cards')
      .set((eb) => ({ position: eb('position', '+', 1) }))
      .where('list_id', '=', id)
      .where('position', '>=', position)
      .where('id', '!=', except)
      .execute();
  }
}
