import type { FastifyInstance } from 'fastify';
import { LIMITS, type Card } from '../../shared/types.js';
import { changeBoard } from '../access.js';
import type { Db, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import * as input from '../input.js';
import { CARDS, nextPosition, place, renumber } from '../order.js';
import { requireUser } from '../sessions.js';
import { changeList } from './lists.js';

type Params = { Params: { id: string } };

export const CARD_COLUMNS = `id, list_id AS "listId", title, description, due_date AS "dueDate",
  assignee_id AS "assigneeId", position`;

/** The card fields that are in the body, checked, by column name. */
async function cardFields(tx: Tx, boardId: number, body: input.Body) {
  const fields: Record<string, unknown> = {};
  if (body.title !== undefined) fields.title = input.line(body.title, 'Title', LIMITS.title);
  if (body.description !== undefined) fields.description = input.description(body.description);
  if (body.dueDate !== undefined) fields.due_date = input.dueDate(body.dueDate);
  if (body.assigneeId !== undefined) {
    const assigneeId = body.assigneeId === null ? null : input.id(body.assigneeId, 'assigneeId');
    if (assigneeId !== null) {
      const member = await tx.query(
        'SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2',
        [boardId, assigneeId],
      );
      if (!member.rowCount) throw new HttpError(400, 'That person is not a member of this board');
    }
    fields.assignee_id = assigneeId;
  }
  return fields;
}

async function getCard(tx: Tx, cardId: number): Promise<Card> {
  const { rows } = await tx.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [cardId]);
  return rows[0];
}

/** Runs a change to the board that a card is on. */
async function changeCard<T>(
  db: Db,
  cardId: number,
  userId: number,
  work: (tx: Tx, boardId: number, card: Card) => Promise<T>,
): Promise<T> {
  const found = await db.query<{ boardId: number }>(
    `SELECT l.board_id AS "boardId" FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1`,
    [cardId],
  );
  if (!found.rows[0]) throw notFound();
  const { boardId } = found.rows[0];
  return changeBoard(db, boardId, userId, async (tx) => {
    // It may have been moved or deleted while waiting for our turn.
    const card = await getCard(tx, cardId);
    if (!card) throw notFound();
    return work(tx, boardId, card);
  });
}

export async function cardRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.post<Params>('/api/lists/:id/cards', async (request, reply) => {
    const user = await requireUser(db, request);
    const listId = input.pathId(request.params.id);
    const card = await changeList(db, listId, user.id, async (tx, boardId) => {
      const body = input.object(request.body);
      const title = input.line(body.title, 'Title', LIMITS.title);
      const fields = { ...(await cardFields(tx, boardId, body)), title };
      const columns = ['list_id', 'position', ...Object.keys(fields)];
      const values = [listId, await nextPosition(tx, CARDS, listId), ...Object.values(fields)];
      const { rows } = await tx.query<Card>(
        `INSERT INTO cards (${columns.join(', ')})
         VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${CARD_COLUMNS}`,
        values,
      );
      return rows[0];
    });
    reply.code(201);
    return card;
  });

  app.patch<Params>('/api/cards/:id', async (request) => {
    const user = await requireUser(db, request);
    const cardId = input.pathId(request.params.id);
    return changeCard(db, cardId, user.id, async (tx, boardId) => {
      const fields = await cardFields(tx, boardId, input.object(request.body));
      // The column names come from cardFields, never from the request.
      const columns = Object.keys(fields);
      if (columns.length) {
        await tx.query(
          `UPDATE cards SET ${columns.map((column, i) => `${column} = $${i + 2}`).join(', ')}
           WHERE id = $1`,
          [cardId, ...Object.values(fields)],
        );
      }
      return getCard(tx, cardId);
    });
  });

  app.post<Params>('/api/cards/:id/move', async (request) => {
    const user = await requireUser(db, request);
    const cardId = input.pathId(request.params.id);
    return changeCard(db, cardId, user.id, async (tx, boardId, card) => {
      const body = input.object(request.body);
      const listId = input.id(body.listId, 'listId');
      const position = input.position(body.position);
      const target = await tx.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [
        listId,
        boardId,
      ]);
      // A list on another board is the same as no list.
      if (!target.rowCount) throw notFound();
      await tx.query('UPDATE cards SET list_id = $1 WHERE id = $2', [listId, cardId]);
      await place(tx, CARDS, listId, cardId, position);
      if (listId !== card.listId) await renumber(tx, CARDS, card.listId);
      return getCard(tx, cardId);
    });
  });

  app.delete<Params>('/api/cards/:id', async (request, reply) => {
    const user = await requireUser(db, request);
    const cardId = input.pathId(request.params.id);
    await changeCard(db, cardId, user.id, async (tx, _boardId, card) => {
      await tx.query('DELETE FROM cards WHERE id = $1', [cardId]);
      await renumber(tx, CARDS, card.listId);
    });
    return reply.code(204).send();
  });
}
