import { Router } from 'express';
import type { Card } from '../shared/types.js';
import { LIMITS } from '../shared/types.js';
import { CARD_COLUMNS, withCard, withList } from './access.js';
import { currentUser } from './auth.js';
import type { Db, Tx } from './db.js';
import { HttpError } from './errors.js';
import { placeAt } from './order.js';
import { orderedIds, renumber } from './positions.js';
import * as check from './validate.js';

type Fields = Partial<Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>>;

/** The card fields present in the body, each checked. */
async function cardFields(tx: Tx, boardId: number, body: check.Body): Promise<Fields> {
  const fields: Fields = {};
  if (body.title !== undefined) fields.title = check.requiredText(body.title, 'title', LIMITS.title);
  if (body.description !== undefined) fields.description = check.description(body.description);
  if (body.dueDate !== undefined) fields.dueDate = check.dueDate(body.dueDate);
  if (body.assigneeId !== undefined) {
    fields.assigneeId = body.assigneeId === null ? null : check.id(body.assigneeId, 'assigneeId');
    if (fields.assigneeId !== null) {
      const member = await tx.query('SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2', [
        boardId,
        fields.assigneeId,
      ]);
      if (!member.rowCount) throw new HttpError(400, 'assigneeId must be a member of the board');
    }
  }
  return fields;
}

async function readCard(tx: Tx, id: number): Promise<Card> {
  const { rows } = await tx.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [id]);
  return rows[0]!;
}

export function cardRoutes(db: Db): Router {
  const router = Router();

  router.post('/lists/:id/cards', async (req, res) => {
    const card = await withList(db, currentUser(res).id, req.params.id, async (tx, list, boardId) => {
      const body = check.asBody(req.body);
      const title = check.requiredText(body.title, 'title', LIMITS.title);
      const fields = await cardFields(tx, boardId, body);
      const position = (await orderedIds(tx, 'cards', list.id)).length;
      const { rows } = await tx.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${CARD_COLUMNS}`,
        [list.id, title, fields.description ?? '', fields.dueDate ?? null, fields.assigneeId ?? null, position],
      );
      return rows[0]!;
    });
    res.status(201).json(card);
  });

  router.patch('/cards/:id', async (req, res) => {
    const updated = await withCard(db, currentUser(res).id, req.params.id, async (tx, card, boardId) => {
      const fields = await cardFields(tx, boardId, check.asBody(req.body));
      if (Object.keys(fields).length === 0) throw new HttpError(400, 'Nothing to change');
      const next = { ...card, ...fields };
      await tx.query(
        'UPDATE cards SET title = $1, description = $2, due_date = $3, assignee_id = $4 WHERE id = $5',
        [next.title, next.description, next.dueDate, next.assigneeId, card.id],
      );
      return next;
    });
    res.json(updated);
  });

  router.post('/cards/:id/move', async (req, res) => {
    const moved = await withCard(db, currentUser(res).id, req.params.id, async (tx, card, boardId) => {
      const body = check.asBody(req.body);
      const listId = check.id(body.listId, 'listId');
      const position = check.position(body.position);
      const target = await tx.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId]);
      if (!target.rowCount) throw new HttpError(400, 'listId must be a list on the same board');

      const ids = await orderedIds(tx, 'cards', listId);
      await tx.query('UPDATE cards SET list_id = $1 WHERE id = $2', [listId, card.id]);
      await renumber(tx, 'cards', placeAt(ids, card.id, position));
      if (listId !== card.listId) {
        await renumber(tx, 'cards', await orderedIds(tx, 'cards', card.listId));
      }
      return readCard(tx, card.id);
    });
    res.json(moved);
  });

  router.delete('/cards/:id', async (req, res) => {
    await withCard(db, currentUser(res).id, req.params.id, async (tx, card) => {
      await tx.query('DELETE FROM cards WHERE id = $1', [card.id]);
      await renumber(tx, 'cards', await orderedIds(tx, 'cards', card.listId));
    });
    res.status(204).end();
  });

  return router;
}
