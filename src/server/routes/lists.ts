import type { FastifyInstance } from 'fastify';
import type { List } from '../../shared/types.js';
import { boardOfList, changeBoard } from '../access.js';
import type { Db, Tx } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import * as input from '../input.js';
import { nextPosition, place, renumber } from '../order.js';
import { requireUser } from '../sessions.js';

type Params = { Params: { id: string } };

async function readList(tx: Tx, listId: number): Promise<List> {
  const { rows } = await tx.query<List>('SELECT id, name, position FROM lists WHERE id = $1', [listId]);
  // It may have been deleted while this request waited for the board.
  if (!rows[0]) throw notFound();
  return rows[0];
}

export async function listRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.post<Params>('/api/boards/:id/lists', async (request, reply) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    const list = await changeBoard(db, boardId, user.id, async (tx) => {
      const name = input.name(input.object(request.body).name);
      const { rows } = await tx.query<List>(
        'INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id, name, position',
        [boardId, name, await nextPosition(tx, 'lists', boardId)],
      );
      return rows[0];
    });
    return reply.code(201).send(list);
  });

  app.patch<Params>('/api/lists/:id', async (request) => {
    const user = await requireUser(db, request);
    const listId = input.pathId(request.params.id);
    const boardId = await boardOfList(db, listId);
    return changeBoard(db, boardId, user.id, async (tx) => {
      await readList(tx, listId);
      const body = input.object(request.body);
      if (body.name === undefined && body.position === undefined) {
        throw new HttpError(400, 'Send a name or a position');
      }
      const name = body.name === undefined ? undefined : input.name(body.name);
      const position = body.position === undefined ? undefined : input.position(body.position);
      if (name !== undefined) await tx.query('UPDATE lists SET name = $2 WHERE id = $1', [listId, name]);
      if (position !== undefined) await place(tx, 'lists', boardId, listId, position);
      return readList(tx, listId);
    });
  });

  app.delete<Params>('/api/lists/:id', async (request, reply) => {
    const user = await requireUser(db, request);
    const listId = input.pathId(request.params.id);
    const boardId = await boardOfList(db, listId);
    await changeBoard(db, boardId, user.id, async (tx) => {
      await readList(tx, listId);
      await tx.query('DELETE FROM lists WHERE id = $1', [listId]);
      await renumber(tx, 'lists', boardId);
    });
    return reply.code(204).send();
  });
}
