import type { FastifyInstance } from 'fastify';
import { LIMITS, type List } from '../../shared/types.js';
import { changeBoard } from '../access.js';
import type { Db, Tx } from '../db.js';
import { notFound } from '../errors.js';
import * as input from '../input.js';
import { LISTS, nextPosition, place, renumber } from '../order.js';
import { requireUser } from '../sessions.js';

type Params = { Params: { id: string } };

/** Runs a change to the board that a list is on. */
export async function changeList<T>(
  db: Db,
  listId: number,
  userId: number,
  work: (tx: Tx, boardId: number) => Promise<T>,
): Promise<T> {
  const found = await db.query<{ boardId: number }>(
    'SELECT board_id AS "boardId" FROM lists WHERE id = $1',
    [listId],
  );
  if (!found.rows[0]) throw notFound();
  const { boardId } = found.rows[0];
  return changeBoard(db, boardId, userId, async (tx) => {
    // It may have been deleted while waiting for our turn.
    const still = await tx.query('SELECT 1 FROM lists WHERE id = $1', [listId]);
    if (!still.rowCount) throw notFound();
    return work(tx, boardId);
  });
}

export async function listRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.post<Params>('/api/boards/:id/lists', async (request, reply) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    const list = await changeBoard(db, boardId, user.id, async (tx) => {
      const name = input.line(input.object(request.body).name, 'Name', LIMITS.name);
      const { rows } = await tx.query<List>(
        'INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id, name, position',
        [boardId, name, await nextPosition(tx, LISTS, boardId)],
      );
      return rows[0];
    });
    reply.code(201);
    return list;
  });

  app.patch<Params>('/api/lists/:id', async (request) => {
    const user = await requireUser(db, request);
    const listId = input.pathId(request.params.id);
    return changeList(db, listId, user.id, async (tx, boardId) => {
      const body = input.object(request.body);
      if (body.name !== undefined) {
        const name = input.line(body.name, 'Name', LIMITS.name);
        await tx.query('UPDATE lists SET name = $1 WHERE id = $2', [name, listId]);
      }
      if (body.position !== undefined) {
        await place(tx, LISTS, boardId, listId, input.position(body.position));
      }
      const { rows } = await tx.query<List>('SELECT id, name, position FROM lists WHERE id = $1', [
        listId,
      ]);
      return rows[0];
    });
  });

  app.delete<Params>('/api/lists/:id', async (request, reply) => {
    const user = await requireUser(db, request);
    const listId = input.pathId(request.params.id);
    await changeList(db, listId, user.id, async (tx, boardId) => {
      await tx.query('DELETE FROM lists WHERE id = $1', [listId]);
      await renumber(tx, LISTS, boardId);
    });
    return reply.code(204).send();
  });
}
