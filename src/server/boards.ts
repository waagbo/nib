import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { Board, Card, CreateCardBody, FullBoard, List, MoveBody, PatchCardBody, PatchListBody, User } from '../shared/api.js';
import { changeAsMember, findAsMember, requireOwner } from './access.js';
import { cardColumns } from './columns.js';
import { transaction } from './db.js';
import { cleanText, stringBody } from './input.js';
import { changeCard, createCard, deleteCard } from './cards.js';
import { changeList, deleteList } from './lists.js';
import { moveCard } from './move.js';
import { memberRoutes } from './members.js';
import { requireSession } from './sessions.js';

type ById = { Params: { id: string } };

const moveBody = {
  type: 'object',
  required: ['listId', 'position'],
  properties: { listId: { type: 'integer' }, position: { type: 'integer', minimum: 0 } },
};

const patchListBody = {
  type: 'object',
  properties: { name: { type: 'string' }, position: { type: 'integer', minimum: 0 } },
};

const patchCardBody = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    description: { type: 'string' },
    dueDate: { type: ['string', 'null'] },
    assigneeId: { type: ['integer', 'null'] },
  },
};

const createCardBody = { ...patchCardBody, required: ['title'] };

const boardColumns = 'boards.id, boards.name, boards.owner_id AS "ownerId"';

export function boardRoutes(app: FastifyInstance, pool: pg.Pool, now: () => Date) {
  app.addHook('onRequest', requireSession(pool, now));
  memberRoutes(app, pool);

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

  app.get<ById>('/api/boards/:id', async (request) => readBoard(pool, request.params.id, request.user.id));

  app.patch<ById & { Body: { name: string } }>(
    '/api/boards/:id',
    { schema: { body: stringBody('name') } },
    async (request) =>
      changeAsMember(pool, 'board', request.params.id, request.user.id, async (db, access) => {
        requireOwner(access);
        const name = cleanText(request.body.name, 'name', 100);
        const { rows } = await db.query<Board>(`UPDATE boards SET name = $2 WHERE id = $1 RETURNING ${boardColumns}`, [
          access.boardId,
          name,
        ]);
        return rows[0]!;
      }),
  );

  app.delete<ById>('/api/boards/:id', async (request, reply) => {
    await changeAsMember(pool, 'board', request.params.id, request.user.id, async (db, access) => {
      requireOwner(access);
      // The database deletes the memberships, the lists and the cards with the board.
      await db.query('DELETE FROM boards WHERE id = $1', [access.boardId]);
    });
    return reply.code(204).send();
  });

  app.post<ById & { Body: { name: string } }>(
    '/api/boards/:id/lists',
    { schema: { body: stringBody('name') } },
    async (request, reply) => {
      const list = await changeAsMember(pool, 'board', request.params.id, request.user.id, async (db, { boardId }) => {
        const name = cleanText(request.body.name, 'name', 100);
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

  app.patch<ById & { Body: PatchListBody }>('/api/lists/:id', { schema: { body: patchListBody } }, async (request) =>
    changeAsMember(pool, 'list', request.params.id, request.user.id, (db, { id, boardId }) =>
      changeList(db, boardId, id, request.body),
    ),
  );

  app.delete<ById>('/api/lists/:id', async (request, reply) => {
    await changeAsMember(pool, 'list', request.params.id, request.user.id, (db, { id, boardId }) =>
      deleteList(db, boardId, id),
    );
    return reply.code(204).send();
  });

  app.post<ById & { Body: CreateCardBody }>(
    '/api/lists/:id/cards',
    { schema: { body: createCardBody } },
    async (request, reply) => {
      const card = await changeAsMember(pool, 'list', request.params.id, request.user.id, (db, { id, boardId }) =>
        createCard(db, boardId, id, request.body),
      );
      return reply.code(201).send(card);
    },
  );

  // The lock is necessary although no position changes: without it, a change
  // during a move can cause a deadlock on the unique positions.
  app.patch<ById & { Body: PatchCardBody }>('/api/cards/:id', { schema: { body: patchCardBody } }, async (request) =>
    changeAsMember(pool, 'card', request.params.id, request.user.id, (db, { id, boardId }) =>
      changeCard(db, boardId, id, request.body),
    ),
  );

  app.delete<ById>('/api/cards/:id', async (request, reply) => {
    await changeAsMember(pool, 'card', request.params.id, request.user.id, (db, { id }) => deleteCard(db, id));
    return reply.code(204).send();
  });

  app.post<ById & { Body: MoveBody }>('/api/cards/:id/move', { schema: { body: moveBody } }, async (request) =>
    changeAsMember(pool, 'card', request.params.id, request.user.id, (db, { id, boardId }) =>
      moveCard(db, boardId, id, request.body),
    ),
  );
}

/** Reads everything in one transaction, so that a move cannot show a card two times. */
async function readBoard(pool: pg.Pool, pathId: string, userId: number): Promise<FullBoard> {
  return transaction(pool, async (db) => {
    await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // In the same transaction, so that a removed member cannot see a later state.
    const { boardId } = await findAsMember(db, 'board', pathId, userId);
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
