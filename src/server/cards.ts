import type pg from 'pg';
import type { Card, CreateCardBody, PatchCardBody } from '../shared/api.js';
import { parseId } from './access.js';
import { cardColumns } from './columns.js';
import { HttpError } from './errors.js';
import { checkDate, checkText, cleanText } from './input.js';

/** Checks the fields that the body has, and gives the value of each column. An absent field is undefined. */
function cardValues({ title, description, dueDate, assigneeId }: PatchCardBody) {
  return {
    title: title === undefined ? undefined : cleanText(title, 'title', 200),
    description: description === undefined ? undefined : checkText(description, 'description', 10_000),
    due_date: typeof dueDate === 'string' ? checkDate(dueDate, 'dueDate') : dueDate,
    assignee_id: assigneeId,
  };
}

/** Only a member of the board can be an assigned member. The caller must hold the board lock. */
async function checkAssignee(db: pg.PoolClient, boardId: number, assigneeId: number | null | undefined) {
  if (assigneeId === null || assigneeId === undefined) return;
  const { rowCount } = await db.query('SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2', [
    boardId,
    parseId(assigneeId),
  ]);
  if (rowCount === 0) throw new HttpError(400, 'the assigned member must be a member of the board');
}

/** Puts a new card last in the list. The caller must hold the board lock. */
export async function createCard(db: pg.PoolClient, boardId: number, listId: number, body: CreateCardBody) {
  const { title, description = '', due_date = null, assignee_id = null } = cardValues(body);
  await checkAssignee(db, boardId, assignee_id);
  const { rows } = await db.query<Card>(
    `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
     VALUES ($1, $2, $3, $4, $5, (SELECT count(*) FROM cards WHERE list_id = $1))
     RETURNING ${cardColumns}`,
    [listId, title, description, due_date, assignee_id],
  );
  return rows[0]!;
}

/** Changes the fields that the body has. The caller must hold the board lock. */
export async function changeCard(db: pg.PoolClient, boardId: number, cardId: number, body: PatchCardBody) {
  const values = cardValues(body);
  await checkAssignee(db, boardId, values.assignee_id);
  const changes = Object.entries(values).filter(([, value]) => value !== undefined);
  const assignments = changes.map(([column], i) => `${column} = $${i + 2}`).join(', ');
  const { rows } = await db.query<Card>(
    changes.length
      ? `UPDATE cards SET ${assignments} WHERE id = $1 RETURNING ${cardColumns}`
      : `SELECT ${cardColumns} FROM cards WHERE id = $1`,
    [cardId, ...changes.map(([, value]) => value)],
  );
  return rows[0]!;
}

/** Deletes a card, and moves the cards below it up. The caller must hold the board lock. */
export async function deleteCard(db: pg.PoolClient, cardId: number) {
  const { rows } = await db.query<{ list_id: number; position: number }>(
    'DELETE FROM cards WHERE id = $1 RETURNING list_id, position',
    [cardId],
  );
  await db.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
    rows[0]!.list_id,
    rows[0]!.position,
  ]);
}
