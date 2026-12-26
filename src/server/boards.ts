import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql, type Transaction } from 'kysely';
import type { User } from './accounts.js';
import type { Database, Db } from './db.js';
import { body, description, dueDate, HttpError, text } from './http.js';

type Tx = Transaction<Database>;
type Params = { Params: { id: string } };

const notFound = () => new HttpError(404, 'not found');

const MAX_ID = 2147483647;

/** An identifier from a URL. A value that cannot be an identifier is not found. */
function idOf(request: FastifyRequest<Params>) {
  const id = Number(request.params.id);
  if (!/^[1-9]\d*$/.test(request.params.id) || id > MAX_ID) throw notFound();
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

const boardOfList = async (db: Db | Tx, listId: number) =>
  (await db.selectFrom('lists').select('board_id').where('id', '=', listId).executeTakeFirst())?.board_id;

const boardOfCard = async (db: Db | Tx, cardId: number) =>
  (await db.selectFrom('cards').innerJoin('lists', 'lists.id', 'cards.list_id')
    .select('lists.board_id').where('cards.id', '=', cardId).executeTakeFirst())?.board_id;

const cardColumns = [
  'cards.id', 'cards.list_id as listId', 'cards.title', 'cards.description',
  sql<string | null>`to_char(cards.due_date, 'YYYY-MM-DD')`.as('dueDate'),
  'cards.position',
] as const;

/** Moves up the Cards that are below the position that a Card left. */
async function closeGap(trx: Tx, left: { list_id: number; position: number }) {
  await trx.updateTable('cards').set((eb) => ({ position: eb('position', '-', 1) }))
    .where('list_id', '=', left.list_id).where('position', '>', left.position).execute();
}

export function boards(app: FastifyInstance, db: Db, session: {
  requireUser: (request: FastifyRequest) => Promise<User>;
  loggedIn: { preValidation: (request: FastifyRequest) => Promise<void> };
}) {
  const { requireUser, loggedIn } = session;

  /**
   * Runs a change of the order of one Board. The lock on the Board row lets only one
   * such change operate at a time. The access check is after the lock.
   */
  function changeOrder<T>(boardId: number | undefined, user: User, change: (trx: Tx) => Promise<T>) {
    return db.transaction().execute(async (trx) => {
      if (boardId !== undefined) {
        await trx.selectFrom('boards').select('id').where('id', '=', boardId).forUpdate().execute();
      }
      await requireMember(trx, boardId, user);
      return change(trx);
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
      const board = await requireMember(trx, idOf(request), user);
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

  app.post<Params & { Body: { name: string } }>(
    '/api/boards/:id/lists',
    { ...loggedIn, schema: body({ name: text(100) }) },
    async (request, reply) => {
      const user = await requireUser(request);
      const boardId = idOf(request);
      const list = await changeOrder(boardId, user, (trx) => trx.insertInto('lists')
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

  app.post<Params & { Body: { title: string; description?: string; dueDate?: string | null } }>(
    '/api/lists/:id/cards',
    { ...loggedIn, schema: body({ title: text(200) }, { description, dueDate }) },
    async (request, reply) => {
      const user = await requireUser(request);
      const listId = idOf(request);
      const card = await changeOrder(await boardOfList(db, listId), user, (trx) => trx.insertInto('cards')
        .values({
          list_id: listId,
          title: request.body.title.trim(),
          description: request.body.description,
          due_date: request.body.dueDate,
          position: sql<number>`(SELECT count(*) FROM cards WHERE list_id = ${listId})`,
        })
        .returning(cardColumns)
        .executeTakeFirstOrThrow());
      return reply.code(201).send(card);
    },
  );

  app.patch<Params & { Body: { title?: string; description?: string; dueDate?: string | null } }>(
    '/api/cards/:id',
    { ...loggedIn, schema: body({}, { title: text(200), description, dueDate }) },
    async (request) => {
      const user = await requireUser(request);
      const cardId = idOf(request);
      await requireMember(db, await boardOfCard(db, cardId), user);
      const { title, description: newDescription, dueDate: newDueDate } = request.body;
      // Kysely leaves out a field that is undefined. Thus only the fields of the request change.
      const changes = { title: title?.trim(), description: newDescription, due_date: newDueDate };
      // An UPDATE must set one field or more.
      const card = Object.values(changes).every((value) => value === undefined)
        ? await db.selectFrom('cards').select(cardColumns).where('id', '=', cardId).executeTakeFirst()
        : await db.updateTable('cards').set(changes).where('id', '=', cardId).returning(cardColumns).executeTakeFirst();
      // A deletion at the same time can remove the Card after the access check.
      if (!card) throw notFound();
      return card;
    },
  );

  app.delete<Params>('/api/cards/:id', { ...loggedIn }, async (request, reply) => {
    const user = await requireUser(request);
    const cardId = idOf(request);
    await changeOrder(await boardOfCard(db, cardId), user, async (trx) => {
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
      const cardId = idOf(request);
      const { listId } = request.body;
      const boardId = await boardOfCard(db, cardId);

      return changeOrder(boardId, user, async (trx) => {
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
