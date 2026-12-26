import { expect } from 'vitest';
import type { Sql, Tx } from '../../src/server/db.js';

/**
 * Sends the request while the board is held as a change to it holds it, and runs
 * `meanwhile` in the holding transaction once the request waits its turn.
 */
export async function sendWhileBoardHeld<T>(
  sql: Sql,
  boardId: number,
  send: () => Promise<T>,
  meanwhile?: (tx: Tx) => Promise<unknown>,
) {
  let pending: Promise<T>;
  await sql.begin(async (tx) => {
    const [holder] = await tx`select pg_backend_pid() as pid from boards where id = ${boardId} for no key update`;
    pending = send();
    await expect
      .poll(async () => (await sql`select from pg_stat_activity where ${holder!.pid} = any(pg_blocking_pids(pid))`).count)
      .toBe(1);
    await meanwhile?.(tx);
  });
  return pending!;
}
