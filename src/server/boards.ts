import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql, type Transaction } from 'kysely';
import { userByEmail, type User } from './accounts.js';
import type { Database, Db } from './db.js';
import { assigneeId, body, description, dueDate, email, HttpError, MAX_ID, text } from './http.js';

type Tx = Transaction<Database>;
type Params = { Params: { id: string } };
type ListRow = { id: number; board_id: number; name: string; position: number };
type MemberParams = { Params: { id: string; userId: string } };
type CardDetails = { title: string; description?: string; dueDate?: string | null; assigneeId?: number | null };

const notFound = () => new HttpError(404, 'not found');

/** An identifier from a URL. A value that cannot be an identifier is not found. */
function idOf(value: string) {
  const id = Number(value);
  if (!/^[1-9]\d*$/.test(value) || id > MAX_ID) throw notFound();
  return id;
}

/** The Boards of which the User is a Member. */
const boardsOf = (db: Db | Tx, user: User) => db.selectFrom('boards')
  .innerJoin('members', 'members.board_id', 'boards.id')
  .select(['boards.id', 'boards.name', 'boards.owner_id as ownerId'])
  .where('members.user_id', '=', user.id);

/**
 * The one access check. A User who is not a Member gets the same answer as for a
 * Board that does not exist.
 */
async function requireMember(db: Db | Tx, boardId: number | undefined, user: User) {
  const board = boardId !== undefined
    && await boardsOf(db, user).where('boards.id', '=', boardId).executeTakeFirst();
  if (!board) throw notFound();
  return board;
}

/** The access check for an action that only the Owner can do. */
async function requireOwner(db: Db | Tx, boardId: number, user: User) {
  const board = await requireMember(db, boardId, user);
  if (board.ownerId !== user.id) throw new HttpError(403, 'only the owner can do this');
}

const boardOfList = async (db: Db | Tx, listId: number) =>
  (await db.selectFrom('lists').select('board_id').where('id', '=', listId).executeTakeFirst())?.board_id;

const boardOfCard = async (db: Db | Tx, cardId: number) =>
  (await db.selectFrom('cards').innerJoin('lists', 'lists.id', 'cards.list_id')
    .select('lists.board_id').where('cards.id', '=', cardId).executeTakeFirst())?.board_id;

const cardColumns = [
  'cards.id', 'cards.list_id as listId', 'cards.title', 'cards.description',
  sql<string | null>`to_char(cards.due_date, 'YYYY-MM-DD')`.as('dueDate'),
  'cards.assignee_id as assigneeId', 'cards.position',
] as const;

/** Refuses an Assignee who is not a Member. Call it only while the Board row is locked. */
async function requireAssignable(trx: Tx, boardId: number, userId: number | null | undefined) {
  if (userId === null || userId === undefined) return;
  const member = await trx.selectFrom('members').select('user_id')
    .where('board_id', '=', boardId).where('user_id', '=', userId).executeTakeFirst();
  if (!member) throw new HttpError(400, 'the assignee must be a member of the board');
}

/** Moves up the Cards that are below the position that a Card left. */
async function closeGap(trx: Tx, left: { list_id: number; position: number }) {
  await trx.updateTable('cards').set((eb) => ({ position: eb('position', '-', 1) }))
    .where('list_id', '=', left.list_id).where('position', '>', left.position).execute();
}

/** Moves up the Lists that are after the position that a List left. */
async function closeListGap(trx: Tx, left: ListRow) {
  await trx.updateTable('lists').set((eb) => ({ position: eb('position', '-', 1) }))
    .where('board_id', '=', left.board_id).where('position', '>', left.position).execute();
}

export function boards(app: FastifyInstance, db: Db, session: {
  requireUser: (request: FastifyRequest) => Promise<User>;
  loggedIn: { preValidation: (request: FastifyRequest) => Promise<void> };
}) {
  const { requireUser, loggedIn } = session;

  /**
   * Runs a change of one Board that must not overlap a different one: of the order, of
   * the Members or of a Card. The lock on the Board row lets only one such change operate
   * at a time. The access check is after the lock.
   */
  function changeBoard<T>(boardId: number | undefined, user: User, change: (trx: Tx, checkedBoardId: number) => Promise<T>) {
    return db.transaction().execute(async (trx) => {
      if (boardId !== undefined) {
        await trx.selectFrom('boards').select('id').where('id', '=', boardId).forUpdate().execute();
      }
      const board = await requireMember(trx, boardId, user);
      return change(trx, board.id);
    });
  }

  app.get('/api/boards', async (request) => {
    const user = await requireUser(request);
    return boardsOf(db, user).orderBy('boards.id').execute();
  });

  app.post<{ Body: { name: string } }>(
    '/api/boards',
    { ...loggedIn, schema: body({ name: text(100) }) },
    async (request, reply) => {
      const user = await requireUser(request);
      const board = await db.transaction().execute(async (trx) => {
        const created = await trx.insertInto('boards')
          .values({ name: request.body.name.trim(), owner_id: user.id })
          .returning(['id', 'name', 'owner_id as ownerId'])
          .executeTakeFirstOrThrow();
        await trx.insertInto('members').values({ board_id: created.id, user_id: user.id }).execute();
        return created;
      });
      return reply.code(201).send(board);
    },
  );

  app.get<Params>('/api/boards/:id', async (request) => {
    const user = await requireUser(request);
    // One snapshot, so that a move at the same time cannot show a Card two times.
    return db.transaction().setIsolationLevel('repeatable read').execute(async (trx) => {
      const board = await requireMember(trx, idOf(request.params.id), user);
      const members = await trx.selectFrom('members')
        .innerJoin('users', 'users.id', 'members.user_id')
        .select(['users.id', 'users.name', 'users.email'])
        .where('members.board_id', '=', board.id)
        .orderBy('users.id')
        .execute();
      const lists = await trx.selectFrom('lists')
        .select(['id', 'name', 'position'])
        .where('board_id', '=', board.id)
        .orderBy('position')
        .execute();
      const cards = await trx.selectFrom('cards')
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
    });
  });

  app.patch<Params & { Body: { name: string } }>(
    '/api/boards/:id',
    { ...loggedIn, schema: body({ name: text(100) }) },
    async (request) => {
      const user = await requireUser(request);
      return changeBoard(idOf(request.params.id), user, async (trx, boardId) => {
        await requireOwner(trx, boardId, user);
        return trx.updateTable('boards').set({ name: request.body.name.trim() }).where('id', '=', boardId)
          .returning(['id', 'name', 'owner_id as ownerId']).executeTakeFirstOrThrow();
      });
    },
  );

  app.delete<Params>('/api/boards/:id', { ...loggedIn }, async (request, reply) => {
    const user = await requireUser(request);
    await changeBoard(idOf(request.params.id), user, async (trx, boardId) => {
      await requireOwner(trx, boardId, user);
      // The database deletes the Members, the Lists and the Cards with the Board.
      await trx.deleteFrom('boards').where('id', '=', boardId).execute();
    });
    return reply.code(204).send();
  });

  app.post<Params & { Body: { email: string } }>(
    '/api/boards/:id/members',
    { ...loggedIn, schema: body({ email }) },
    async (request, reply) => {
      const user = await requireUser(request);
      const boardId = idOf(request.params.id);
      const invited = await changeBoard(boardId, user, async (trx) => {
        await requireOwner(trx, boardId, user);
        const found = await userByEmail(trx, request.body.email);
        if (!found) throw new HttpError(404, 'no user with this email');
        const added = await trx.insertInto('members').values({ board_id: boardId, user_id: found.id })
          .onConflict((conflict) => conflict.doNothing())
          .returning('user_id').executeTakeFirst();
        if (!added) throw new HttpError(409, 'this user is a member of the board');
        return found;
      });
      return reply.code(201).send(invited);
    },
  );

  app.delete<MemberParams>('/api/boards/:id/members/:userId', { ...loggedIn }, async (request, reply) => {
    const user = await requireUser(request);
    const boardId = idOf(request.params.id);
    const userId = idOf(request.params.userId);
    await changeBoard(boardId, user, async (trx) => {
      // Each Member can leave. Only the Owner removes a different Member.
      if (userId !== user.id) await requireOwner(trx, boardId, user);
      else if ((await requireMember(trx, boardId, user)).ownerId === userId) {
        throw new HttpError(400, 'the owner cannot leave the board');
      }
      const removed = await trx.deleteFrom('members')
        .where('board_id', '=', boardId).where('user_id', '=', userId)
        .returning('user_id').executeTakeFirst();
      if (!removed) throw notFound();
      await trx.updateTable('cards').set({ assignee_id: null })
        .where('assignee_id', '=', userId)
        .where('list_id', 'in', (eb) => eb.selectFrom('lists').select('id').where('board_id', '=', boardId))
        .execute();
    });
    return reply.code(204).send();
  });

  app.post<Params & { Body: { name: string } }>(
    '/api/boards/:id/lists',
    { ...loggedIn, schema: body({ name: text(100) }) },
    async (request, reply) => {
      const user = await requireUser(request);
      const boardId = idOf(request.params.id);
      const list = await changeBoard(boardId, user, (trx) => trx.insertInto('lists')
        .values({
          board_id: boardId,
          name: request.body.name.trim(),
          position: sql<number>`(SELECT count(*) FROM lists WHERE board_id = ${boardId})`,
        })
        .returning(['id', 'name', 'position'])
        .executeTakeFirstOrThrow());
      return reply.code(201).send(list);
    },
  );

  /**
   * A change of one List. It reads the List after the lock, because an earlier change can
   * have moved or deleted it.
   */
  async function changeList<T>(listId: number, user: User, change: (trx: Tx, list: ListRow) => Promise<T>) {
    return changeBoard(await boardOfList(db, listId), user, async (trx) => {
      const list = await trx.selectFrom('lists').select(['id', 'board_id', 'name', 'position'])
        .where('id', '=', listId).executeTakeFirst();
      if (!list) throw notFound();
      return change(trx, list);
    });
  }

  app.patch<Params & { Body: { name?: string; position?: number } }>(
    '/api/lists/:id',
    { ...loggedIn, schema: body({}, { name: text(100), position: { type: 'integer', minimum: 0 } }) },
    async (request) => {
      const user = await requireUser(request);
      return changeList(idOf(request.params.id), user, async (trx, list) => {
        const name = request.body.name?.trim() ?? list.name;
        let { position } = list;
        if (request.body.position !== undefined) {
          const { count } = await trx.selectFrom('lists')
            .select((eb) => eb.fn.countAll<string>().as('count'))
            .where('board_id', '=', list.board_id)
            .executeTakeFirstOrThrow();
          position = Math.min(request.body.position, Number(count) - 1);
          // Close the gap, then make room.
          await closeListGap(trx, list);
          await trx.updateTable('lists').set((eb) => ({ position: eb('position', '+', 1) }))
            .where('board_id', '=', list.board_id).where('id', '!=', list.id).where('position', '>=', position)
            .execute();
        }
        return trx.updateTable('lists').set({ name, position }).where('id', '=', list.id)
          .returning(['id', 'name', 'position']).executeTakeFirstOrThrow();
      });
    },
  );

  app.delete<Params>('/api/lists/:id', { ...loggedIn }, async (request, reply) => {
    const user = await requireUser(request);
    await changeList(idOf(request.params.id), user, async (trx, list) => {
      // The database deletes the Cards with the List.
      await trx.deleteFrom('lists').where('id', '=', list.id).execute();
      await closeListGap(trx, list);
    });
    return reply.code(204).send();
  });

  app.post<Params & { Body: CardDetails }>(
    '/api/lists/:id/cards',
    { ...loggedIn, schema: body({ title: text(200) }, { description, dueDate, assigneeId }) },
    async (request, reply) => {
      const user = await requireUser(request);
      const listId = idOf(request.params.id);
      const card = await changeBoard(await boardOfList(db, listId), user, async (trx, boardId) => {
        // An earlier deletion can have removed the List.
        if (await boardOfList(trx, listId) === undefined) throw notFound();
        await requireAssignable(trx, boardId, request.body.assigneeId);
        return trx.insertInto('cards')
          .values({
            list_id: listId,
            title: request.body.title.trim(),
            description: request.body.description,
            due_date: request.body.dueDate,
            assignee_id: request.body.assigneeId,
            position: sql<number>`(SELECT count(*) FROM cards WHERE list_id = ${listId})`,
          })
          .returning(cardColumns)
          .executeTakeFirstOrThrow();
      });
      return reply.code(201).send(card);
    },
  );

  app.patch<Params & { Body: Partial<CardDetails> }>(
    '/api/cards/:id',
    { ...loggedIn, schema: body({}, { title: text(200), description, dueDate, assigneeId }) },
    async (request) => {
      const user = await requireUser(request);
      const cardId = idOf(request.params.id);
      const boardId = await boardOfCard(db, cardId);
      const { title, description: newDescription, dueDate: newDueDate, assigneeId: newAssigneeId } = request.body;
      // Kysely leaves out a field that is undefined. Thus only the fields of the request change.
      const changes = {
        title: title?.trim(), description: newDescription, due_date: newDueDate, assignee_id: newAssigneeId,
      };
      return changeBoard(boardId, user, async (trx, checkedBoardId) => {
        await requireAssignable(trx, checkedBoardId, newAssigneeId);
        // An UPDATE must set one field or more.
        const card = Object.values(changes).every((value) => value === undefined)
          ? await trx.selectFrom('cards').select(cardColumns).where('id', '=', cardId).executeTakeFirst()
          : await trx.updateTable('cards').set(changes).where('id', '=', cardId).returning(cardColumns).executeTakeFirst();
        // An earlier deletion can have removed the Card.
        if (!card) throw notFound();
        return card;
      });
    },
  );

  app.delete<Params>('/api/cards/:id', { ...loggedIn }, async (request, reply) => {
    const user = await requireUser(request);
    const cardId = idOf(request.params.id);
    await changeBoard(await boardOfCard(db, cardId), user, async (trx) => {
      const card = await trx.deleteFrom('cards').where('id', '=', cardId)
        .returning(['list_id', 'position']).executeTakeFirst();
      if (!card) throw notFound();
      await closeGap(trx, card);
    });
    return reply.code(204).send();
  });

  app.post<Params & { Body: { listId: number; position: number } }>(
    '/api/cards/:id/move',
    { ...loggedIn, schema: body({ listId: { type: 'integer', minimum: 1, maximum: MAX_ID }, position: { type: 'integer', minimum: 0 } }) },
    async (request) => {
      const user = await requireUser(request);
      const cardId = idOf(request.params.id);
      const { listId } = request.body;
      const boardId = await boardOfCard(db, cardId);

      return changeBoard(boardId, user, async (trx) => {
        const targetBoardId = await boardOfList(trx, listId);
        if (targetBoardId !== boardId) {
          await requireMember(trx, targetBoardId, user);
          throw new HttpError(400, 'a card cannot move to a different board');
        }
        // Read after the lock: an earlier move or deletion can have changed the Card.
        const card = await trx.selectFrom('cards').select(['list_id', 'position'])
          .where('id', '=', cardId).executeTakeFirst();
        if (!card) throw notFound();

        // Close the gap, then make room.
        await closeGap(trx, card);
        const { count } = await trx.selectFrom('cards')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .where('list_id', '=', listId).where('id', '!=', cardId)
          .executeTakeFirstOrThrow();
        const position = Math.min(request.body.position, Number(count));
        await trx.updateTable('cards').set((eb) => ({ position: eb('position', '+', 1) }))
          .where('list_id', '=', listId).where('id', '!=', cardId).where('position', '>=', position).execute();

        return trx.updateTable('cards').set({ list_id: listId, position })
          .where('id', '=', cardId).returning(cardColumns).executeTakeFirstOrThrow();
      });
    },
  );
}
