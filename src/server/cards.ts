import type pg from 'pg';
import type { Card, PatchCardBody } from '../shared/api.js';
import { cardColumns } from './columns.js';
import { HttpError } from './errors.js';
import { checkDate, checkText, cleanText } from './input.js';

/** Checks the fields that the body has, and gives the value of each column. An absent field is undefined. */
export function cardValues({ title, description, dueDate }: PatchCardBody) {
  return {
    title: title === undefined ? undefined : cleanText(title, 'title', 200),
    description: description === undefined ? undefined : checkText(description, 'description', 10_000),
    due_date: typeof dueDate === 'string' ? checkDate(dueDate, 'dueDate') : dueDate,
  };
}

/** Changes the fields that the body has. The caller must hold the board lock. */
export async function changeCard(db: pg.PoolClient, cardId: number, body: PatchCardBody) {
  const changes = Object.entries(cardValues(body)).filter(([, value]) => value !== undefined);
  const assignments = changes.map(([column], i) => `${column} = $${i + 2}`).join(', ');
  const { rows } = await db.query<Card>(
    changes.length
      ? `UPDATE cards SET ${assignments} WHERE id = $1 RETURNING ${cardColumns}`
      : `SELECT ${cardColumns} FROM cards WHERE id = $1`,
    [cardId, ...changes.map(([, value]) => value)],
  );
  // A deletion can come between the access check and the lock.
  if (!rows[0]) throw new HttpError(404, 'card not found');
  return rows[0];
}

/** Deletes a card, and moves the cards below it up. The caller must hold the board lock. */
export async function deleteCard(db: pg.PoolClient, cardId: number) {
  const { rows } = await db.query<{ list_id: number; position: number }>(
    'DELETE FROM cards WHERE id = $1 RETURNING list_id, position',
    [cardId],
  );
  if (!rows[0]) throw new HttpError(404, 'card not found');
  await db.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
    rows[0].list_id,
    rows[0].position,
  ]);
}
