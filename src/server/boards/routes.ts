import type { FastifyInstance } from 'fastify';
import type {
  Board,
  BoardDetails,
  CreateBoardBody,
  CreateCardBody,
  CreateListBody,
  InviteMemberBody,
  List,
  MoveCardBody,
  UpdateBoardBody,
  UpdateCardBody,
  UpdateListBody,
  User,
} from '../../shared/api.js';
import { maxCardDescription, maxCardTitle, maxName } from '../../shared/api.js';
import { byName } from '../../shared/members.js';
import type { Sessions } from '../accounts/sessions.js';
import type { Database } from '../db/database.js';
import { bodySchema, dateOrNull, optionalBodySchema, text } from '../schema.js';
import { boardColumns, changeBoard, readBoard, requireOwner, type Tx } from './access.js';
import { addCard, cardColumns, deleteCard, editCard, moveCard } from './cards.js';
import { deleteList, editList, listColumns } from './lists.js';
import { invite, removeMember } from './members.js';
import { nextPosition } from './positions.js';

const cardFields = {
  title: text(maxCardTitle),
  description: { type: 'string', maxLength: maxCardDescription },
  dueDate: dateOrNull,
  assigneeId: { type: 'string', nullable: true },
};

async function boardDetails(tx: Tx, board: Board): Promise<BoardDetails> {
  const members = await tx
    .selectFrom('board_members')
    .innerJoin('users', 'users.id', 'board_members.user_id')
    .select(['users.id', 'users.name', 'users.email'])
    .where('board_members.board_id', '=', board.id)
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
    members: members.sort(byName),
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
      .select(boardColumns)
      .orderBy('boards.created_at')
      .execute(),
  );

  app.post<{ Body: CreateBoardBody }>('/api/boards', bodySchema<CreateBoardBody>({ name: text(maxName) }), async (request, reply) => {
    const board: Board = await db.transaction().execute(async (tx) => {
      const created = await tx
        .insertInto('boards')
        .values({ name: request.body.name.trim(), owner_id: request.user.id })
        .returning(boardColumns)
        .executeTakeFirstOrThrow();
      await tx.insertInto('board_members').values({ board_id: created.id, user_id: request.user.id }).execute();
      return created;
    });
    return reply.code(201).send(board);
  });

  app.get<{ Params: { id: string } }>('/api/boards/:id', async (request) =>
    readBoard(db, request.user.id, { kind: 'board', id: request.params.id }, boardDetails),
  );

  app.patch<{ Params: { id: string }; Body: UpdateBoardBody }>(
    '/api/boards/:id',
    bodySchema<UpdateBoardBody>({ name: text(maxName) }),
    async (request): Promise<Board> =>
      changeBoard(db, request.user.id, { kind: 'board', id: request.params.id }, (tx, board) => {
        requireOwner(request.user.id, board);
        return tx
          .updateTable('boards')
          .set({ name: request.body.name.trim() })
          .where('id', '=', board.id)
          .returning(boardColumns)
          .executeTakeFirstOrThrow();
      }),
  );

  app.delete<{ Params: { id: string } }>('/api/boards/:id', async (request, reply) => {
    await changeBoard(db, request.user.id, { kind: 'board', id: request.params.id }, async (tx, board) => {
      requireOwner(request.user.id, board);
      // The database's cascade takes the members, lists and cards with it.
      await tx.deleteFrom('boards').where('id', '=', board.id).execute();
    });
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: InviteMemberBody }>(
    '/api/boards/:id/members',
    bodySchema<InviteMemberBody>({ email: text(254) }),
    async (request, reply) => {
      const user: User = await changeBoard(db, request.user.id, { kind: 'board', id: request.params.id }, (tx, board) => {
        requireOwner(request.user.id, board);
        return invite(tx, board.id, request.body.email);
      });
      return reply.code(201).send(user);
    },
  );

  app.delete<{ Params: { id: string; userId: string } }>('/api/boards/:id/members/:userId', async (request, reply) => {
    const { id, userId } = request.params;
    await changeBoard(db, request.user.id, { kind: 'board', id }, (tx, board) =>
      removeMember(tx, board, request.user.id, userId),
    );
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: CreateListBody }>(
    '/api/boards/:id/lists',
    bodySchema<CreateListBody>({ name: text(maxName) }),
    async (request, reply) => {
      const list: List = await changeBoard(db, request.user.id, { kind: 'board', id: request.params.id }, async (tx, board) => {
        const position = await nextPosition(tx, { kind: 'board', id: board.id });
        return tx
          .insertInto('lists')
          .values({ board_id: board.id, name: request.body.name.trim(), position })
          .returning(listColumns)
          .executeTakeFirstOrThrow();
      });
      return reply.code(201).send(list);
    },
  );

  app.patch<{ Params: { id: string }; Body: UpdateListBody }>(
    '/api/lists/:id',
    optionalBodySchema<UpdateListBody>({ name: text(maxName), position: { type: 'integer', minimum: 0 } }, { minProperties: 1 }),
    async (request) => {
      const listId = request.params.id;
      return changeBoard(db, request.user.id, { kind: 'list', id: listId }, (tx, board) =>
        editList(tx, board.id, listId, request.body),
      );
    },
  );

  app.delete<{ Params: { id: string } }>('/api/lists/:id', async (request, reply) => {
    const listId = request.params.id;
    await changeBoard(db, request.user.id, { kind: 'list', id: listId }, (tx, board) => deleteList(tx, board.id, listId));
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: CreateCardBody }>(
    '/api/lists/:id/cards',
    optionalBodySchema<CreateCardBody>(cardFields, { required: ['title'] }),
    async (request, reply) => {
      const listId = request.params.id;
      const card = await changeBoard(db, request.user.id, { kind: 'list', id: listId }, (tx, board) =>
        addCard(tx, board.id, listId, request.body),
      );
      return reply.code(201).send(card);
    },
  );

  app.patch<{ Params: { id: string }; Body: UpdateCardBody }>(
    '/api/cards/:id',
    optionalBodySchema<UpdateCardBody>(cardFields, { minProperties: 1 }),
    async (request) => {
      const cardId = request.params.id;
      return changeBoard(db, request.user.id, { kind: 'card', id: cardId }, (tx, board) =>
        editCard(tx, board.id, cardId, request.body),
      );
    },
  );

  app.delete<{ Params: { id: string } }>('/api/cards/:id', async (request, reply) => {
    const cardId = request.params.id;
    await changeBoard(db, request.user.id, { kind: 'card', id: cardId }, (tx) => deleteCard(tx, cardId));
    return reply.code(204).send();
  });

  app.post<{ Params: { id: string }; Body: MoveCardBody }>(
    '/api/cards/:id/move',
    bodySchema<MoveCardBody>({ listId: { type: 'string' }, position: { type: 'integer', minimum: 0 } }),
    async (request) => {
      const { listId, position } = request.body;
      const cardId = request.params.id;
      return changeBoard(db, request.user.id, { kind: 'card', id: cardId }, (tx, board) =>
        moveCard(tx, board.id, cardId, listId, position),
      );
    },
  );
}
