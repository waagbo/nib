/**
 * The one place that keeps positions numbered from 0 without gaps. Every change to the order of
 * a Board's Lists and of a List's Cards goes through it, inside a transaction. Each
 * change first locks the row that holds the items, so that changes to one order take turns.
 * A change to Cards across a whole Board takes its turn here too.
 */
import type pg from "pg";

/** Something kept in order: its table, and what it is ordered within. Names go into SQL as they are. */
export interface Order {
  table: string;
  parentTable: string;
  parentColumn: string;
}

export const listOrder: Order = { table: "lists", parentTable: "boards", parentColumn: "board_id" };
export const cardOrder: Order = { table: "cards", parentTable: "lists", parentColumn: "list_id" };

/** Makes this change and every other to the same order take turns. False when the parent is gone. */
async function lock(client: pg.PoolClient, order: Order, parentId: number): Promise<boolean> {
  // NO KEY: rows that merely refer to the parent, such as a new membership, need not wait.
  const { rowCount } = await client.query(`SELECT 1 FROM ${order.parentTable} WHERE id = $1 FOR NO KEY UPDATE`, [parentId]);
  return rowCount === 1;
}

/** Takes a turn at the order of the Lists on the Board. */
export async function lockListOrder(client: pg.PoolClient, boardId: number): Promise<void> {
  await lock(client, listOrder, boardId);
}

/**
 * Takes a turn at the order of the Lists on the Board and of the Cards in each, for a change to
 * Cards across them. Without it, that change and a renumbering could each wait for a row the other holds.
 */
export async function lockBoardOrders(client: pg.PoolClient, boardId: number): Promise<void> {
  // The Board first: while it is held, no other request is renumbering the Lists.
  await lockListOrder(client, boardId);
  await client.query(`SELECT 1 FROM lists WHERE board_id = $1 ORDER BY id FOR NO KEY UPDATE`, [boardId]);
}

async function count(client: pg.PoolClient, order: Order, parentId: number): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    `SELECT count(*)::integer AS count FROM ${order.table} WHERE ${order.parentColumn} = $1`,
    [parentId],
  );
  return rows[0]!.count;
}

/** Where the item is now. Undefined when it is gone. Call only after locking the parent. */
async function positionOf(client: pg.PoolClient, order: Order, parentId: number, id: number): Promise<number | undefined> {
  const { rows } = await client.query<{ position: number }>(
    `SELECT position FROM ${order.table} WHERE id = $1 AND ${order.parentColumn} = $2`,
    [id, parentId],
  );
  return rows[0]?.position;
}

/**
 * Locks the order and answers the position that places a new item last. The caller inserts the
 * item there, in the same transaction. Undefined when the parent no longer exists.
 */
export async function lockForAppend(client: pg.PoolClient, order: Order, parentId: number): Promise<number | undefined> {
  return (await lock(client, order, parentId)) ? count(client, order, parentId) : undefined;
}

/**
 * Puts the item at this position, a whole number from 0, and the others make room. A position
 * past the end means last. False when the item no longer exists.
 */
export async function moveTo(client: pg.PoolClient, order: Order, parentId: number, id: number, position: number): Promise<boolean> {
  if (!(await lock(client, order, parentId))) return false;
  const from = await positionOf(client, order, parentId, id);
  if (from === undefined) return false;
  const to = Math.min(position, (await count(client, order, parentId)) - 1);
  // Those between the old place and the new one each shift by one, towards the old place.
  await client.query(
    `UPDATE ${order.table} SET position = position + $1
     WHERE ${order.parentColumn} = $2 AND position BETWEEN $3 AND $4 AND id <> $5`,
    [to > from ? -1 : 1, parentId, Math.min(from, to), Math.max(from, to), id],
  );
  await client.query(`UPDATE ${order.table} SET position = $1 WHERE id = $2`, [to, id]);
  return true;
}

/** Moves those after a position that has been left one towards the start. */
async function closeGap(client: pg.PoolClient, order: Order, parentId: number, left: number): Promise<void> {
  await client.query(`UPDATE ${order.table} SET position = position - 1 WHERE ${order.parentColumn} = $1 AND position > $2`, [
    parentId,
    left,
  ]);
}

/** The parent the item is in now. Undefined when it is gone. Call only after locking the parents it can move between. */
export async function parentOf(client: pg.PoolClient, order: Order, id: number): Promise<number | undefined> {
  const { rows } = await client.query<{ parent: number }>(
    `SELECT ${order.parentColumn} AS parent FROM ${order.table} WHERE id = $1`,
    [id],
  );
  return rows[0]?.parent;
}

/**
 * Takes the item from one parent and puts it at this position in another, as `moveTo` does within
 * one. The caller has locked both, and found the item in the first and the second still there.
 */
export async function transfer(
  client: pg.PoolClient,
  order: Order,
  fromParentId: number,
  toParentId: number,
  id: number,
  position: number,
): Promise<void> {
  const from = (await positionOf(client, order, fromParentId, id))!;
  const to = Math.min(position, await count(client, order, toParentId));
  await client.query(`UPDATE ${order.table} SET position = position + 1 WHERE ${order.parentColumn} = $1 AND position >= $2`, [
    toParentId,
    to,
  ]);
  await client.query(`UPDATE ${order.table} SET ${order.parentColumn} = $1, position = $2 WHERE id = $3`, [toParentId, to, id]);
  await closeGap(client, order, fromParentId, from);
}

/** Deletes the item and closes the gap it leaves. False when it no longer exists. */
export async function remove(client: pg.PoolClient, order: Order, parentId: number, id: number): Promise<boolean> {
  if (!(await lock(client, order, parentId))) return false;
  const from = await positionOf(client, order, parentId, id);
  if (from === undefined) return false;
  await client.query(`DELETE FROM ${order.table} WHERE id = $1`, [id]);
  await closeGap(client, order, parentId, from);
  return true;
}
