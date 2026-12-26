import { Router } from 'express';
import type { List, User } from '../shared/types.js';
import { id, onBoard, onItem } from './access.js';
import type { Context } from './app.js';
import { HttpError } from './errors.js';
import { order, place, renumber } from './positions.js';
import { label, object, position } from './validate.js';

export const findList = (listId: number) => async (client: { query: import('pg').Pool['query'] }) => {
  const { rows } = await client.query<List & { boardId: number }>(
    'SELECT id, name, position, board_id AS "boardId" FROM lists WHERE id = $1',
    [listId],
  );
  return rows[0];
};

export function listRoutes({ pool }: Context): Router {
  const router = Router();

  router.post('/boards/:id/lists', async (request, response) => {
    const user = response.locals.user as User;
    const list = await onBoard(pool, user.id, id(request.params.id), async (client, board) => {
      const name = label(object(request.body).name, 'List name', 100);
      const { rows } = await client.query<List>(
        `INSERT INTO lists (board_id, name, position) VALUES ($1, $2, (SELECT count(*) FROM lists WHERE board_id = $1))
         RETURNING id, name, position`,
        [board.id, name],
      );
      return rows[0]!;
    });
    response.status(201).json(list);
  });

  router.patch('/lists/:id', async (request, response) => {
    const user = response.locals.user as User;
    const list = await onItem(pool, user.id, findList(id(request.params.id)), async (client, list) => {
      const body = object(request.body);
      if (body.name === undefined && body.position === undefined) throw new HttpError(400, 'Send a name or a position');
      const name = body.name === undefined ? list.name : label(body.name, 'List name', 100);
      const wanted = body.position === undefined ? undefined : position(body.position);
      await client.query('UPDATE lists SET name = $1 WHERE id = $2', [name, list.id]);
      const at = wanted === undefined ? list.position : await place(client, 'lists', list.boardId, list.id, wanted);
      return { id: list.id, name, position: at };
    });
    response.json(list);
  });

  router.delete('/lists/:id', async (request, response) => {
    const user = response.locals.user as User;
    await onItem(pool, user.id, findList(id(request.params.id)), async (client, list) => {
      await client.query('DELETE FROM lists WHERE id = $1', [list.id]);
      await renumber(client, 'lists', await order(client, 'lists', list.boardId));
    });
    response.status(204).end();
  });

  return router;
}
