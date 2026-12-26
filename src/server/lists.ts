import { Router } from 'express';
import type { List } from '../shared/types.js';
import { LIMITS } from '../shared/types.js';
import { withBoard, withList } from './access.js';
import { currentUser } from './auth.js';
import type { Db } from './db.js';
import { HttpError } from './errors.js';
import { placeAt } from './order.js';
import { orderedIds, renumber } from './positions.js';
import * as check from './validate.js';

export function listRoutes(db: Db): Router {
  const router = Router();

  router.post('/boards/:id/lists', async (req, res) => {
    const list = await withBoard(db, currentUser(res).id, req.params.id, async (tx, board) => {
      const name = check.requiredText(check.asBody(req.body).name, 'name', LIMITS.name);
      const position = (await orderedIds(tx, 'lists', board.id)).length;
      const { rows } = await tx.query<List>(
        'INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id, name, position',
        [board.id, name, position],
      );
      return rows[0]!;
    });
    res.status(201).json(list);
  });

  router.patch('/lists/:id', async (req, res) => {
    const updated = await withList(db, currentUser(res).id, req.params.id, async (tx, list, boardId) => {
      const body = check.asBody(req.body);
      if (body.name === undefined && body.position === undefined) {
        throw new HttpError(400, 'name or position is required');
      }
      if (body.name !== undefined) {
        const name = check.requiredText(body.name, 'name', LIMITS.name);
        await tx.query('UPDATE lists SET name = $1 WHERE id = $2', [name, list.id]);
      }
      if (body.position !== undefined) {
        const ids = await orderedIds(tx, 'lists', boardId);
        await renumber(tx, 'lists', placeAt(ids, list.id, check.position(body.position)));
      }
      const { rows } = await tx.query<List>('SELECT id, name, position FROM lists WHERE id = $1', [list.id]);
      return rows[0]!;
    });
    res.json(updated);
  });

  router.delete('/lists/:id', async (req, res) => {
    await withList(db, currentUser(res).id, req.params.id, async (tx, list, boardId) => {
      await tx.query('DELETE FROM lists WHERE id = $1', [list.id]);
      await renumber(tx, 'lists', await orderedIds(tx, 'lists', boardId));
    });
    res.status(204).end();
  });

  return router;
}
