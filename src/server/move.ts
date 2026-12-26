import type pg from 'pg';
import type { Card, MoveBody } from '../shared/api.js';
import { parseId } from './access.js';
import { cardColumns } from './columns.js';
import { HttpError } from './errors.js';

/**
 * Puts a card at a position in a list of the same board, and keeps the positions
 * of both lists without gaps. The caller must hold the board lock.
 */
export async function moveCard(db: pg.PoolClient, boardId: number, cardId: number, { listId, position }: MoveBody) {
  // Read the card after the lock, because an earlier move can have changed it.
  const card = await db.query<{ list_id: number; position: number }>(
    'SELECT list_id, position FROM cards WHERE id = $1',
    [cardId],
  );
  if (!card.rows[0]) throw new HttpError(404, 'card not found');
  const from = card.rows[0];

  const target = await db.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [
    parseId(listId),
    boardId,
  ]);
  if (target.rowCount === 0) throw new HttpError(404, 'list not found');

  // Take the card out: the cards below it move up.
  await db.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
    from.list_id,
    from.position,
  ]);

  const others = await db.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM cards WHERE list_id = $1 AND id <> $2',
    [listId, cardId],
  );
  const to = Math.min(position, others.rows[0]!.count);

  // Put the card in: the cards from that position move down.
  await db.query('UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3', [
    listId,
    to,
    cardId,
  ]);
  const { rows } = await db.query<Card>(
    `UPDATE cards SET list_id = $2, position = $3 WHERE id = $1
     RETURNING ${cardColumns}`,
    [cardId, listId, to],
  );
  return rows[0]!;
}
