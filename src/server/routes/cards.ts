import type { FastifyInstance } from 'fastify';
import type { Card } from '../../shared/types.js';
import { boardOfCard, boardOfList, changeBoard } from '../access.js';
import type { Db, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import * as input from '../input.js';
import { nextPosition, place, renumber } from '../order.js';
import { requireUser } from '../sessions.js';

type Params = { Params: { id: string } };

export const CARD_COLUMNS = `id, list_id AS "listId", title, description,
  due_date AS "dueDate", assignee_id AS "assigneeId", position`;

async function readCard(tx: Tx, cardId: number): Promise<Card> {
  const { rows } = await tx.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [cardId]);
  // It may have been deleted while this request waited for the board.
  if (!rows[0]) throw notFound();
  return rows[0];
}

/** The fields a request sets, by column. Fields that were not sent are left out. */
async function cardFields(tx: Tx, boardId: number, body: input.Body) {
  const fields: Record<string, string | number | null> = {};
  if (body.title !== undefined) fields.title = input.title(body.title);
  if (body.description !== undefined) fields.description = input.description(body.description);
  if (body.dueDate !== undefined) fields.due_date = input.dueDate(body.dueDate);
  if (body.assigneeId !== undefined) {
    const assigneeId = body.assigneeId === null ? null : input.id(body.assigneeId, 'Assignee');
    if (assigneeId !== null) {
      const member = await tx.query('SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2', [
        boardId,
        assigneeId,
      ]);
      if (!member.rowCount) throw new HttpError(400, 'The assigned person is not a member of this board');
    }
    fields.assignee_id = assigneeId;
  }
  return fields;
}

export async function cardRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.post<Params>('/api/lists/:id/cards', async (request, reply) => {
    const user = await requireUser(db, request);
    const listId = input.pathId(request.params.id);
    const boardId = await boardOfList(db, listId);
    const card = await changeBoard(db, boardId, user.id, async (tx) => {
      const list = await tx.query('SELECT 1 FROM lists WHERE id = $1', [listId]);
      if (!list.rowCount) throw notFound();
      const body = input.object(request.body);
      input.title(body.title);
      const fields = await cardFields(tx, boardId, body);
      const columns = ['list_id', 'position', ...Object.keys(fields)];
      const values = [listId, await nextPosition(tx, 'cards', listId), ...Object.values(fields)];
      const { rows } = await tx.query<Card>(
        `INSERT INTO cards (${columns.join(', ')})
         VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING ${CARD_COLUMNS}`,
        values,
      );
      return rows[0];
    });
    return reply.code(201).send(card);
  });

  app.patch<Params>('/api/cards/:id', async (request) => {
    const user = await requireUser(db, request);
    const cardId = input.pathId(request.params.id);
    const boardId = await boardOfCard(db, cardId);
    return changeBoard(db, boardId, user.id, async (tx) => {
      await readCard(tx, cardId);
      const fields = await cardFields(tx, boardId, input.object(request.body));
      const columns = Object.keys(fields);
      if (columns.length) {
        await tx.query(
          `UPDATE cards SET ${columns.map((column, i) => `${column} = $${i + 2}`).join(', ')} WHERE id = $1`,
          [cardId, ...Object.values(fields)],
        );
      }
      return readCard(tx, cardId);
    });
  });

  app.post<Params>('/api/cards/:id/move', async (request) => {
    const user = await requireUser(db, request);
    const cardId = input.pathId(request.params.id);
    const boardId = await boardOfCard(db, cardId);
    return changeBoard(db, boardId, user.id, async (tx) => {
      const card = await readCard(tx, cardId);
      const body = input.object(request.body);
      const listId = input.id(body.listId, 'List');
      const position = input.position(body.position);
      // A list on another board is as good as no list at all.
      const list = await tx.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId]);
      if (!list.rowCount) throw notFound();
      await tx.query('UPDATE cards SET list_id = $2 WHERE id = $1', [cardId, listId]);
      await place(tx, 'cards', listId, cardId, position);
      if (card.listId !== listId) await renumber(tx, 'cards', card.listId);
      return readCard(tx, cardId);
    });
  });

  app.delete<Params>('/api/cards/:id', async (request, reply) => {
    const user = await requireUser(db, request);
    const cardId = input.pathId(request.params.id);
    const boardId = await boardOfCard(db, cardId);
    await changeBoard(db, boardId, user.id, async (tx) => {
      const card = await readCard(tx, cardId);
      await tx.query('DELETE FROM cards WHERE id = $1', [cardId]);
      await renumber(tx, 'cards', card.listId);
    });
    return reply.code(204).send();
  });
}
