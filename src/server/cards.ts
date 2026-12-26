import { Router } from 'express';
import type pg from 'pg';
import type { Card, User } from '../shared/types.js';
import { id, onItem } from './access.js';
import type { Context } from './app.js';
import { HttpError } from './errors.js';
import { findList } from './lists.js';
import { order, place, renumber } from './positions.js';
import { dueDate, label, object, position, text, type Body } from './validate.js';

export const CARD = `id, list_id AS "listId", title, description, due_date AS "dueDate", assignee_id AS "assigneeId", position`;

const findCard = (cardId: number) => async (client: { query: pg.Pool['query'] }) => {
  const { rows } = await client.query<Card & { boardId: number }>(
    `SELECT ${CARD}, board_id AS "boardId" FROM cards WHERE id = $1`,
    [cardId],
  );
  return rows[0];
};

type Fields = Partial<Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>>;

/** The fields of a card that the body sends, checked. */
async function fields(client: pg.PoolClient, boardId: number, body: Body): Promise<Fields> {
  const sent: Fields = {};
  if (body.title !== undefined) sent.title = label(body.title, 'Title', 200);
  if (body.description !== undefined) sent.description = text(body.description, 'Description', 0, 10_000);
  if (body.dueDate !== undefined) sent.dueDate = dueDate(body.dueDate);
  if (body.assigneeId !== undefined) {
    const assignee = body.assigneeId;
    if (assignee !== null) {
      // Members change only while the board is held, so this stays true until the card is saved.
      const member =
        Number.isSafeInteger(assignee) &&
        (await client.query('SELECT 1 FROM members WHERE board_id = $1 AND user_id = $2::bigint', [boardId, assignee])).rowCount;
      if (!member) throw new HttpError(400, 'Only a member of the board can be assigned');
    }
    sent.assigneeId = assignee as number | null;
  }
  return sent;
}

export function cardRoutes({ pool }: Context): Router {
  const router = Router();
  const me = (response: { locals: Record<string, any> }) => (response.locals.user as User).id;

  router.post('/lists/:id/cards', async (request, response) => {
    const card = await onItem(pool, me(response), findList(id(request.params.id)), async (client, list) => {
      const body = object(request.body);
      const card = await fields(client, list.boardId, { ...body, title: body.title ?? '' });
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (board_id, list_id, title, description, due_date, assignee_id, position)
         VALUES ($1, $2, $3, $4, $5, $6, (SELECT count(*) FROM cards WHERE list_id = $2))
         RETURNING ${CARD}`,
        [list.boardId, list.id, card.title, card.description ?? '', card.dueDate ?? null, card.assigneeId ?? null],
      );
      return rows[0]!;
    });
    response.status(201).json(card);
  });

  router.patch('/cards/:id', async (request, response) => {
    const card = await onItem(pool, me(response), findCard(id(request.params.id)), async (client, card) => {
      const sent = await fields(client, card.boardId, object(request.body));
      if (!Object.keys(sent).length) throw new HttpError(400, 'Send a field to change');
      const next = { ...card, ...sent };
      const { rows } = await client.query<Card>(
        `UPDATE cards SET title = $1, description = $2, due_date = $3, assignee_id = $4 WHERE id = $5 RETURNING ${CARD}`,
        [next.title, next.description, next.dueDate, next.assigneeId, card.id],
      );
      return rows[0]!;
    });
    response.json(card);
  });

  router.post('/cards/:id/move', async (request, response) => {
    const card = await onItem(pool, me(response), findCard(id(request.params.id)), async (client, card) => {
      const body = object(request.body);
      const wanted = position(body.position);
      const listId = body.listId;
      const target = Number.isInteger(listId) && (listId as number) > 0 && (listId as number) <= 2_147_483_647
        ? await findList(listId as number)(client)
        : undefined;
      if (target?.boardId !== card.boardId) throw new HttpError(400, 'A card can only move to a list on its board');
      await client.query('UPDATE cards SET list_id = $1 WHERE id = $2', [target.id, card.id]);
      if (target.id !== card.listId) await renumber(client, 'cards', await order(client, 'cards', card.listId));
      await place(client, 'cards', target.id, card.id, wanted);
      return (await findCard(card.id)(client))!;
    });
    const { boardId: _, ...moved } = card;
    response.json(moved);
  });

  router.delete('/cards/:id', async (request, response) => {
    await onItem(pool, me(response), findCard(id(request.params.id)), async (client, card) => {
      await client.query('DELETE FROM cards WHERE id = $1', [card.id]);
      await renumber(client, 'cards', await order(client, 'cards', card.listId));
    });
    response.status(204).end();
  });

  return router;
}
