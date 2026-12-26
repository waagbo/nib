import type { FastifyInstance } from 'fastify';
import type { Board, BoardDetails, List } from '../../shared/api.js';
import type { Sessions } from '../accounts/sessions.js';
import type { Database } from '../db/database.js';
import { changeBoard, readBoard, type Tx } from './access.js';
import { addCard, cardColumns, moveCard } from './cards.js';

/** A body with just these fields, all required. */
const body = (properties: Record<string, object>) => ({
  schema: { body: { type: 'object', required: Object.keys(properties), additionalProperties: false, properties } },
});
const text = (maxLength: number) => ({ type: 'string', maxLength, pattern: '\\S' });

const listColumns = ['id', 'name', 'position'] as const;

async function boardDetails(tx: Tx, board: Board): Promise<BoardDetails> {
  const members = await tx
    .selectFrom('board_members')
    .innerJoin('users', 'users.id', 'board_members.user_id')
    .select(['users.id', 'users.name', 'users.email'])
    .where('board_members.board_id', '=', board.id)
    .orderBy('users.name')
    .execute();
  const lists = await tx.selectFrom('lists').select(listColumns).where('board_id', '=', board.id).orderBy('position').execute();
  const cards = await tx
    .selectFrom('cards')
    .innerJoin('lists', 'lists.id', 'cards.list_id')
    .select(cardColumns)
    .where('lists.board_id', '=', board.id)
    .orderBy('cards.position')
    .execute();
  return {
    ...board,
    members,
    lists: lists.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) })),
  };
}

export async function boardsRoutes(app: FastifyInstance, { db, sessions }: { db: Database; sessions: Sessions }) {
  app.addHook('onRequest', sessions.requireUser);

  app.get('/api/boards', async (request): Promise<Board[]> =>
    db
      .selectFrom('boards')
      .innerJoin('board_members', 'board_members.board_id', 'boards.id')
      .where('board_members.user_id', '=', request.user.id)
      .select(['boards.id', 'boards.name', 'boards.owner_id as ownerId'])
      .orderBy('boards.created_at')
      .execute(),
  );

  app.post<{ Body: { name: string } }>('/api/boards', body({ name: text(100) }), async (request, reply) => {
    const board: Board = await db.transaction().execute(async (tx) => {
      const created = await tx
        .insertInto('boards')
        .values({ name: request.body.name.trim(), owner_id: request.user.id })
        .returning(['id', 'name', 'owner_id as ownerId'])
        .executeTakeFirstOrThrow();
      await tx.insertInto('board_members').values({ board_id: created.id, user_id: request.user.id }).execute();
      return created;
    });
    return reply.code(201).send(board);
  });

  app.get<{ Params: { id: string } }>('/api/boards/:id', async (request) =>
    readBoard(db, request.user.id, { board: request.params.id }, boardDetails),
  );

  app.post<{ Params: { id: string }; Body: { name: string } }>(
    '/api/boards/:id/lists',
    body({ name: text(100) }),
    async (request, reply) => {
      const list: List = await changeBoard(db, request.user.id, { board: request.params.id }, async (tx, board) => {
        const { count } = await tx
          .selectFrom('lists')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .where('board_id', '=', board.id)
          .executeTakeFirstOrThrow();
        return tx
          .insertInto('lists')
          .values({ board_id: board.id, name: request.body.name.trim(), position: Number(count) })
          .returning(listColumns)
          .executeTakeFirstOrThrow();
      });
      return reply.code(201).send(list);
    },
  );

  app.post<{ Params: { id: string }; Body: { title: string } }>(
    '/api/lists/:id/cards',
    body({ title: text(500) }),
    async (request, reply) => {
      const listId = request.params.id;
      const card = await changeBoard(db, request.user.id, { list: listId }, (tx) =>
        addCard(tx, listId, request.body.title.trim()),
      );
      return reply.code(201).send(card);
    },
  );

  app.post<{ Params: { id: string }; Body: { listId: string; position: number } }>(
    '/api/cards/:id/move',
    body({ listId: { type: 'string' }, position: { type: 'integer', minimum: 0 } }),
    async (request) => {
      const { listId, position } = request.body;
      const cardId = request.params.id;
      return changeBoard(db, request.user.id, { card: cardId }, (tx, board) =>
        moveCard(tx, board.id, cardId, listId, position),
      );
    },
  );
}
