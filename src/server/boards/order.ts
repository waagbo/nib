import type { Queryable } from "../db.js";

const parent = { lists: "board_id", cards: "list_id" };

/**
 * Positions count from 0 without a gap: after one is taken out of its place, the
 * later ones move up. Call with the board locked.
 */
export async function closeGap(db: Queryable, table: keyof typeof parent, parentId: number, position: number) {
  await db.query(`UPDATE ${table} SET position = position - 1 WHERE ${parent[table]} = $1 AND position > $2`, [
    parentId,
    position,
  ]);
}
