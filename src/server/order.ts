import type pg from "pg";
import { HttpError } from "./errors.js";

/** Lists are in order on their board, and cards in their list. */
const groups = { lists: "board_id", cards: "list_id" } as const;

export function position(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new HttpError(400, "A position is a whole number from 0");
  }
  return value;
}

async function idsInOrder(tx: pg.PoolClient, table: keyof typeof groups, group: number): Promise<number[]> {
  const { rows } = await tx.query(`select id from ${table} where ${groups[table]} = $1 order by position, id`, [group]);
  return rows.map((row) => row.id);
}

async function number(tx: pg.PoolClient, table: keyof typeof groups, ids: number[]) {
  await tx.query(
    `update ${table} set position = o.n - 1 from unnest($1::integer[]) with ordinality as o(id, n)
     where ${table}.id = o.id`,
    [ids],
  );
}

/** The position after the last one. */
export async function end(tx: pg.PoolClient, table: keyof typeof groups, group: number): Promise<number> {
  return (await idsInOrder(tx, table, group)).length;
}

/** Puts `id`, already in the group, at `to`. The others make room, and a position past the end means last. */
export async function place(tx: pg.PoolClient, table: keyof typeof groups, group: number, id: number, to: number) {
  const ids = (await idsInOrder(tx, table, group)).filter((other) => other !== id);
  ids.splice(Math.min(to, ids.length), 0, id);
  await number(tx, table, ids);
}

/** Closes the gap after something left the group. */
export async function closeGaps(tx: pg.PoolClient, table: keyof typeof groups, group: number) {
  await number(tx, table, await idsInOrder(tx, table, group));
}
