import type { FastifyInstance } from 'fastify';
import { LIMITS, type Board, type Card, type FullBoard, type List, type User } from '../../shared/types.js';
import { BOARD_COLUMNS, changeBoard, memberBoard, requireOwner } from '../access.js';
import { transaction, type Db } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import * as input from '../input.js';
import { requireUser } from '../sessions.js';
import { CARD_COLUMNS } from './cards.js';

type Params = { Params: { id: string } };

export async function boardRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/api/boards', async (request) => {
    const user = await requireUser(db, request);
    const { rows } = await db.query<Board>(
      `SELECT ${BOARD_COLUMNS} FROM boards
       WHERE id IN (SELECT board_id FROM board_members WHERE user_id = $1)
       ORDER BY lower(name), id`,
      [user.id],
    );
    return rows;
  });

  app.post('/api/boards', async (request, reply) => {
    const user = await requireUser(db, request);
    const name = input.line(input.object(request.body).name, 'Name', LIMITS.name);
    const board = await transaction(db, async (tx) => {
      const { rows } = await tx.query<Board>(
        `INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING ${BOARD_COLUMNS}`,
        [name, user.id],
      );
      await tx.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [
        rows[0].id,
        user.id,
      ]);
      return rows[0];
    });
    reply.code(201);
    return board;
  });

  app.get<Params>('/api/boards/:id', async (request) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    // One snapshot, so a change halfway through cannot show a card twice or not at all.
    return transaction(
      db,
      async (tx): Promise<FullBoard> => {
        const board = await memberBoard(tx, boardId, user.id);
        const members = await tx.query<User>(
          `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
           WHERE m.board_id = $1 ORDER BY lower(u.name), u.id`,
          [boardId],
        );
        const lists = await tx.query<List>(
          'SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position, id',
          [boardId],
        );
        const cards = await tx.query<Card>(
          `SELECT ${CARD_COLUMNS} FROM cards
           WHERE list_id IN (SELECT id FROM lists WHERE board_id = $1) ORDER BY position, id`,
          [boardId],
        );
        return {
          ...board,
          members: members.rows,
          lists: lists.rows.map((list) => ({
            ...list,
            cards: cards.rows.filter((card) => card.listId === list.id),
          })),
        };
      },
      'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    );
  });

  app.patch<Params>('/api/boards/:id', async (request) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    return changeBoard(db, boardId, user.id, async (tx, board) => {
      requireOwner(board, user.id);
      const name = input.line(input.object(request.body).name, 'Name', LIMITS.name);
      await tx.query('UPDATE boards SET name = $1 WHERE id = $2', [name, boardId]);
      return { ...board, name };
    });
  });

  app.delete<Params>('/api/boards/:id', async (request, reply) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    await changeBoard(db, boardId, user.id, async (tx, board) => {
      requireOwner(board, user.id);
      await tx.query('DELETE FROM boards WHERE id = $1', [boardId]);
    });
    return reply.code(204).send();
  });

  app.post<Params>('/api/boards/:id/members', async (request, reply) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    const invited = await changeBoard(db, boardId, user.id, async (tx, board) => {
      requireOwner(board, user.id);
      const email = input.email(input.object(request.body).email);
      const found = await tx.query<User>(
        'SELECT id, name, email FROM users WHERE lower(email) = lower($1)',
        [email],
      );
      // Not 404, which would read as if the board were gone.
      if (!found.rows[0]) throw new HttpError(400, `No account uses ${email}. Ask them to sign up first`);
      const added = await tx.query(
        'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [boardId, found.rows[0].id],
      );
      if (!added.rowCount) throw new HttpError(409, `${found.rows[0].name} is already a member`);
      return found.rows[0];
    });
    reply.code(201);
    return invited;
  });

  app.delete<{ Params: { id: string; userId: string } }>(
    '/api/boards/:id/members/:userId',
    async (request, reply) => {
      const user = await requireUser(db, request);
      const boardId = input.pathId(request.params.id);
      await changeBoard(db, boardId, user.id, async (tx, board) => {
        const memberId = input.pathId(request.params.userId);
        if (memberId !== user.id) requireOwner(board, user.id);
        if (memberId === board.ownerId) throw new HttpError(400, 'The owner cannot leave the board');
        const removed = await tx.query(
          'DELETE FROM board_members WHERE board_id = $1 AND user_id = $2',
          [boardId, memberId],
        );
        if (!removed.rowCount) throw notFound();
        await tx.query(
          `UPDATE cards SET assignee_id = NULL
           WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
          [boardId, memberId],
        );
      });
      return reply.code(204).send();
    },
  );
}
