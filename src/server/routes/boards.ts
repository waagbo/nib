import type { FastifyInstance } from 'fastify';
import type { Board, BoardDetail, Card, ListWithCards, User } from '../../shared/types.js';
import { changeBoard, requireMember, requireOwner } from '../access.js';
import { transaction, type Db } from '../db.js';
import { HttpError, notFound } from '../errors.js';
import * as input from '../input.js';
import { requireUser } from '../sessions.js';
import { CARD_COLUMNS } from './cards.js';

type Params = { Params: { id: string; userId: string } };

export async function boardRoutes(app: FastifyInstance, { db }: { db: Db }) {
  app.get('/api/boards', async (request) => {
    const user = await requireUser(db, request);
    const { rows } = await db.query<Board>(
      `SELECT b.id, b.name, b.owner_id AS "ownerId"
       FROM boards b JOIN board_members m ON m.board_id = b.id
       WHERE m.user_id = $1 ORDER BY b.id`,
      [user.id],
    );
    return rows;
  });

  app.post('/api/boards', async (request, reply) => {
    const user = await requireUser(db, request);
    const name = input.name(input.object(request.body).name);
    const board = await transaction(db, async (tx) => {
      const { rows } = await tx.query<Board>(
        'INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING id, name, owner_id AS "ownerId"',
        [name, user.id],
      );
      await tx.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [rows[0].id, user.id]);
      return rows[0];
    });
    return reply.code(201).send(board);
  });

  app.get<Params>('/api/boards/:id', async (request): Promise<BoardDetail> => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    return transaction(
      db,
      async (tx) => {
        const board = await requireMember(tx, boardId, user.id);
        const members = await tx.query<User>(
          `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
           WHERE m.board_id = $1 ORDER BY u.name, u.id`,
          [boardId],
        );
        const lists = await tx.query<ListWithCards>(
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
      // One picture of the board, however many queries it takes.
      'BEGIN ISOLATION LEVEL REPEATABLE READ',
    );
  });

  app.patch<Params>('/api/boards/:id', async (request) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    return changeBoard(db, boardId, user.id, async (tx, board) => {
      requireOwner(board, user.id);
      const name = input.name(input.object(request.body).name);
      await tx.query('UPDATE boards SET name = $2 WHERE id = $1', [boardId, name]);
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
      const { rows } = await tx.query<User>('SELECT id, name, email FROM users WHERE email = $1', [email]);
      if (!rows[0]) {
        throw new HttpError(400, 'No account uses that email. Ask them to sign up first.');
      }
      const added = await tx.query(
        'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [boardId, rows[0].id],
      );
      if (!added.rowCount) throw new HttpError(409, 'They are already a member of this board');
      return rows[0];
    });
    return reply.code(201).send(invited);
  });

  // The owner removes a member, or a member leaves.
  app.delete<Params>('/api/boards/:id/members/:userId', async (request, reply) => {
    const user = await requireUser(db, request);
    const boardId = input.pathId(request.params.id);
    await changeBoard(db, boardId, user.id, async (tx, board) => {
      const memberId = input.pathId(request.params.userId);
      if (memberId !== user.id) requireOwner(board, user.id);
      if (memberId === board.ownerId) throw new HttpError(400, 'The owner cannot leave the board');
      const removed = await tx.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [
        boardId,
        memberId,
      ]);
      if (!removed.rowCount) throw notFound();
      await tx.query(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [boardId, memberId],
      );
    });
    return reply.code(204).send();
  });
}
