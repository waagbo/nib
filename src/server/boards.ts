import { Router } from 'express';
import type { Board, Card, FullBoard, List, User } from '../shared/types.js';
import { BOARD, id, memberBoard, onBoard, ownerOnly } from './access.js';
import type { Context } from './app.js';
import { CARD } from './cards.js';
import { transaction } from './db.js';
import { HttpError, notFound } from './errors.js';
import { label, normalEmail, object } from './validate.js';

export function boardRoutes({ pool }: Context): Router {
  const router = Router();
  const me = (response: { locals: Record<string, any> }) => (response.locals.user as User).id;

  router.get('/boards', async (_request, response) => {
    const { rows } = await pool.query<Board>(
      `SELECT ${BOARD} FROM boards WHERE id IN (SELECT board_id FROM members WHERE user_id = $1) ORDER BY id`,
      [me(response)],
    );
    response.json(rows);
  });

  router.post('/boards', async (request, response) => {
    const name = label(object(request.body).name, 'Board name', 100);
    const board = await transaction(pool, async (client) => {
      const { rows } = await client.query<Board>(`INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING ${BOARD}`, [
        name,
        me(response),
      ]);
      await client.query('INSERT INTO members (board_id, user_id) VALUES ($1, $2)', [rows[0]!.id, me(response)]);
      return rows[0]!;
    });
    response.status(201).json(board);
  });

  router.get('/boards/:id', async (request, response) => {
    const boardId = id(request.params.id);
    // All parts are read as they were at one moment.
    const full = await transaction(
      pool,
      async (client): Promise<FullBoard> => {
        const board = await memberBoard(client, me(response), boardId);
        const members = await client.query<User>(
          'SELECT u.id, u.name, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.board_id = $1 ORDER BY m.added',
          [boardId],
        );
        const lists = await client.query<List>('SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position', [boardId]);
        const cards = await client.query<Card>(`SELECT ${CARD} FROM cards WHERE board_id = $1 ORDER BY position`, [boardId]);
        return {
          ...board,
          members: members.rows,
          lists: lists.rows.map((list) => ({ ...list, cards: cards.rows.filter((card) => card.listId === list.id) })),
        };
      },
      'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    );
    response.json(full);
  });

  router.patch('/boards/:id', async (request, response) => {
    const board = await onBoard(pool, me(response), id(request.params.id), async (client, board) => {
      const name = label(object(request.body).name, 'Board name', 100);
      await client.query('UPDATE boards SET name = $1 WHERE id = $2', [name, board.id]);
      return { ...board, name };
    });
    response.json(board);
  });

  router.delete('/boards/:id', async (request, response) => {
    await onBoard(pool, me(response), id(request.params.id), async (client, board) => {
      ownerOnly(board, me(response));
      await client.query('DELETE FROM boards WHERE id = $1', [board.id]);
    });
    response.status(204).end();
  });

  router.post('/boards/:id/members', async (request, response) => {
    const user = await onBoard(pool, me(response), id(request.params.id), async (client, board) => {
      ownerOnly(board, me(response));
      const address = object(request.body).email;
      if (typeof address !== 'string' || address.includes('\0')) throw new HttpError(400, 'Email is required');
      const { rows } = await client.query<User>('SELECT id, name, email FROM users WHERE email = $1', [normalEmail(address)]);
      if (!rows[0]) throw new HttpError(400, 'Nobody has signed up with that email');
      const added = await client.query('INSERT INTO members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [
        board.id,
        rows[0].id,
      ]);
      if (!added.rowCount) throw new HttpError(409, 'They are already a member of this board');
      return rows[0];
    });
    response.status(201).json(user);
  });

  router.delete('/boards/:id/members/:userId', async (request, response) => {
    await onBoard(pool, me(response), id(request.params.id), async (client, board) => {
      const userId = id(request.params.userId);
      if (userId !== me(response)) ownerOnly(board, me(response));
      if (userId === board.ownerId) throw new HttpError(409, 'The owner cannot leave the board or be removed');
      const removed = await client.query('DELETE FROM members WHERE board_id = $1 AND user_id = $2', [board.id, userId]);
      if (!removed.rowCount) throw notFound();
    });
    response.status(204).end();
  });

  return router;
}
