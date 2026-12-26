import { sql } from 'kysely';
import type { Tx } from './access.js';

/** What holds things in order: a board holds lists, a list holds cards. */
export type Container = { kind: 'board' | 'list'; id: string };

/** The table of what each kind of container holds, and the column that says in which one. */
const held = {
  board: { table: 'lists', column: 'board_id' },
  list: { table: 'cards', column: 'list_id' },
} as const;

/** That table, and the condition for being in this container. */
function contents({ kind, id }: Container) {
  const { table, column } = held[kind];
  return { table: sql.table(table), inIt: sql`${sql.ref(column)} = ${id}` };
}

/** The position after the last one, which is also how many there are. */
export async function nextPosition(tx: Tx, container: Container): Promise<number> {
  const { table, inIt } = contents(container);
  const { rows } = await sql<{ count: number }>`select count(*)::int as count from ${table} where ${inIt}`.execute(tx);
  return rows[0]!.count;
}

/** Moves everything after a position one place back, over the gap left there. */
export async function closeGap(tx: Tx, container: Container, position: number): Promise<void> {
  const { table, inIt } = contents(container);
  await sql`update ${table} set position = position - 1 where ${inIt} and position > ${position}`.execute(tx);
}

/** Makes room at a position, moving on what is there and after it, except the one being put there. */
export async function openGap(tx: Tx, container: Container, position: number, except: string): Promise<void> {
  const { table, inIt } = contents(container);
  await sql`update ${table} set position = position + 1 where ${inIt} and position >= ${position} and id != ${except}`.execute(tx);
}
