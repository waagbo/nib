import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { Board, Card, CreateCardBody, FullBoard, List, MoveBody, PatchCardBody, User } from '../shared/api.js';
import { findAsMember } from './access.js';
import { cardColumns } from './columns.js';
import { transaction } from './db.js';
import { cleanText, stringBody } from './input.js';
import { cardValues, changeCard, deleteCard } from './cards.js';
import { moveCard } from './move.js';
import { requireSession } from './sessions.js';

type ById = { Params: { id: string } };

const moveBody = {
  type: 'object',
  required: ['listId', 'position'],
  properties: { listId: { type: 'integer' }, position: { type: 'integer', minimum: 0 } },
};

const patchCardBody = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    dueDate: { type: ['string', 'null'] },
  },
};

const createCardBody = { ...patchCardBody, required: ['title'] };

const boardColumns = 'boards.id, boards.name, boards.owner_id AS "ownerId"';

/**
 * All changes of positions on one board run one after the other.
 * Without this lock, two requests can give two things the same position.
 */
async function withBoardLock<T>(pool: pg.Pool, boardId: number, work: (db: pg.PoolClient) => Promise<T>) {
  return transaction(pool, async (db) => {
    await db.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
    return work(db);
  });
}

export function boardRoutes(app: FastifyInstance, pool: pg.Pool, now: () => Date) {
  app.addHook('onRequest', requireSession(pool, now));

  app.get('/api/boards', async (request) => {
    const { rows } = await pool.query<Board>(
      `SELECT ${boardColumns} FROM boards
       JOIN board_members ON board_members.board_id = boards.id
       WHERE board_members.user_id = $1
       ORDER BY boards.id`,
      [request.user.id],
    );
    return rows;
  });

  app.post<{ Body: { name: string } }>(
    '/api/boards',
    { schema: { body: stringBody('name') } },
    async (request, reply) => {
      const name = cleanText(request.body.name, 'name', 100);
      const board = await transaction(pool, async (db) => {
        const { rows } = await db.query<Board>(
          `INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING ${boardColumns}`,
          [name, request.user.id],
        );
        const board = rows[0]!;
        await db.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [
          board.id,
          request.user.id,
        ]);
        return board;
      });
      return reply.code(201).send(board);
    },
  );

  app.get<ById>('/api/boards/:id', async (request) => {
    const { boardId } = await findAsMember(pool, 'board', request.params.id, request.user.id);
    return readBoard(pool, boardId);
  });

  app.post<ById & { Body: { name: string } }>(
    '/api/boards/:id/lists',
    { schema: { body: stringBody('name') } },
    async (request, reply) => {
      const { boardId } = await findAsMember(pool, 'board', request.params.id, request.user.id);
      const name = cleanText(request.body.name, 'name', 100);
      const list = await withBoardLock(pool, boardId, async (db) => {
        const { rows } = await db.query<List>(
          `INSERT INTO lists (board_id, name, position)
           VALUES ($1, $2, (SELECT count(*) FROM lists WHERE board_id = $1))
           RETURNING id, name, position`,
          [boardId, name],
        );
        return rows[0]!;
      });
      return reply.code(201).send(list);
    },
  );

  app.post<ById & { Body: CreateCardBody }>(
    '/api/lists/:id/cards',
    { schema: { body: createCardBody } },
    async (request, reply) => {
      const { id: listId, boardId } = await findAsMember(pool, 'list', request.params.id, request.user.id);
      const { title, description = '', due_date = null } = cardValues(request.body);
      const card = await withBoardLock(pool, boardId, async (db) => {
        const { rows } = await db.query<Card>(
          `INSERT INTO cards (list_id, title, description, due_date, position)
           VALUES ($1, $2, $3, $4, (SELECT count(*) FROM cards WHERE list_id = $1))
           RETURNING ${cardColumns}`,
          [listId, title, description, due_date],
        );
        return rows[0]!;
      });
      return reply.code(201).send(card);
    },
  );

  app.patch<ById & { Body: PatchCardBody }>('/api/cards/:id', { schema: { body: patchCardBody } }, async (request) => {
    const { id: cardId, boardId } = await findAsMember(pool, 'card', request.params.id, request.user.id);
    // The lock is necessary although no position changes: without it, a change
    // during a move can cause a deadlock on the unique positions.
    return withBoardLock(pool, boardId, (db) => changeCard(db, cardId, request.body));
  });

  app.delete<ById>('/api/cards/:id', async (request, reply) => {
    const { id: cardId, boardId } = await findAsMember(pool, 'card', request.params.id, request.user.id);
    await withBoardLock(pool, boardId, (db) => deleteCard(db, cardId));
    return reply.code(204).send();
  });

  app.post<ById & { Body: MoveBody }>('/api/cards/:id/move', { schema: { body: moveBody } }, async (request) => {
    const { id: cardId, boardId } = await findAsMember(pool, 'card', request.params.id, request.user.id);
    return withBoardLock(pool, boardId, (db) => moveCard(db, boardId, cardId, request.body));
  });
}

/** Reads everything in one transaction, so that a move cannot show a card two times. */
async function readBoard(pool: pg.Pool, boardId: number): Promise<FullBoard> {
  return transaction(pool, async (db) => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const board = await db.query<Board>(`SELECT ${boardColumns} FROM boards WHERE id = $1`, [boardId]);
    const members = await db.query<User>(
      `SELECT users.id, users.name, users.email FROM board_members
       JOIN users ON users.id = board_members.user_id
       WHERE board_members.board_id = $1
       ORDER BY users.id`,
      [boardId],
    );
    const lists = await db.query<List>(
      'SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position',
      [boardId],
    );
    const cards = await db.query<Card>(
      `SELECT ${cardColumns} FROM cards
       JOIN lists ON lists.id = cards.list_id
       WHERE lists.board_id = $1
       ORDER BY cards.position`,
      [boardId],
    );
    return {
      ...board.rows[0]!,
      members: members.rows,
      lists: lists.rows.map((list) => ({
        ...list,
        cards: cards.rows.filter((card) => card.listId === list.id),
      })),
    };
  });
}
