import type { FastifyInstance, FastifyRequest } from 'fastify';
import { MAX_LENGTH } from '../shared/limits.js';
import type { Board, BoardContents, Card, CardFields, List, User } from '../shared/types.js';
import type { Accounts } from './accounts.js';
import type { Sql, Tx } from './db.js';
import { HttpError } from './errors.js';
import { anyText, bodyOf, description, nullableDate, nullableId, position, requiredName, requiredTitle } from './schemas.js';

/** The largest id PostgreSQL's `integer` holds. */
const MAX_ID = 2 ** 31 - 1;

/** What an id in a request names. */
type Resource = 'board' | 'list' | 'card';

const notFound = (what: Resource) => new HttpError(404, `no such ${what}`);

const cardFields = { description, dueDate: nullableDate, assigneeId: nullableId(MAX_ID) };

const ownerOnly = () => new HttpError(403, 'only the owner can do that');

/** Whether the text in a path can be an id at all. */
const isId = (text: string) => /^\d+$/.test(text) && Number(text) <= MAX_ID;

/** The `:id` in the path. Anything that cannot be an id names nothing. */
function idFrom(request: FastifyRequest, what: Resource): number {
  const { id } = request.params as { id: string };
  if (!isId(id)) throw notFound(what);
  return Number(id);
}

export function boards(app: FastifyInstance, sql: Sql, { requireUser }: Accounts): void {
  const signedIn = { onRequest: requireUser };

  const boardColumns = sql`b.id, b.name, b.owner_id as "ownerId"`;
  const cardColumns = sql`
    c.id, c.list_id as "listId", c.title, c.description, c.due_date::text as "dueDate",
    c.assignee_id as "assigneeId", c.position`;

  /** The boards a user is a member of, as `b`. */
  const boardsOf = (userId: number) => sql`boards b join members m on m.board_id = b.id and m.user_id = ${userId}`;

  const within = {
    board: { join: sql``, id: sql`b.id` },
    list: { join: sql`join lists l on l.board_id = b.id`, id: sql`l.id` },
    card: { join: sql`join lists l on l.board_id = b.id join cards c on c.list_id = l.id`, id: sql`c.id` },
  };

  /**
   * The board that the thing is on. Non-members get the same 404 as for
   * something that does not exist.
   */
  async function boardIdOf(db: Sql | Tx, what: Resource, id: number, userId: number): Promise<number> {
    const [row] = await db<{ boardId: number }[]>`
      select b.id as "boardId" from ${boardsOf(userId)} ${within[what].join}
      where ${within[what].id} = ${id}`;
    if (!row) throw notFound(what);
    return row.boardId;
  }

  /**
   * For routes on one thing. Access is settled in `onRequest`, before the body is
   * read, so that a bad body tells a non-member nothing. Handlers that change
   * something look again inside their transaction.
   */
  const memberOnly = (what: Resource) => ({
    onRequest: [
      requireUser,
      async (request: FastifyRequest) => {
        await boardIdOf(sql, what, idFrom(request, what), request.userId);
      },
    ],
  });

  async function ownerIdOf(db: Sql | Tx, boardId: number): Promise<number> {
    const [board] = await db<{ ownerId: number }[]>`select owner_id as "ownerId" from boards where id = ${boardId}`;
    if (!board) throw notFound('board');
    return board.ownerId;
  }

  /** After `memberOnly`: refuses a member who does not own the board. */
  async function requireOwner(request: FastifyRequest): Promise<void> {
    if ((await ownerIdOf(sql, idFrom(request, 'board'))) !== request.userId) throw ownerOnly();
  }

  const ownerOnlyRoute = { onRequest: [...memberOnly('board').onRequest, requireOwner] };

  /**
   * Makes changes of order and removals of members on one board take turns until
   * the transaction ends. Read positions only after this.
   */
  async function lockBoard(tx: Tx, boardId: number): Promise<void> {
    await tx`select from boards where id = ${boardId} for no key update`;
  }

  /**
   * `lockBoard` for the board the thing is on. Membership is looked at again once
   * the lock is held, so that a member removed meanwhile changes nothing.
   */
  async function lockBoardOf(tx: Tx, what: Resource, id: number, userId: number): Promise<number> {
    const boardId = await boardIdOf(tx, what, id, userId);
    await lockBoard(tx, boardId);
    await boardIdOf(tx, what, id, userId);
    return boardId;
  }

  /** Refuses an assignee who is not on the board. Call with the board locked. */
  async function requireAssignable(tx: Tx, boardId: number, assigneeId: number | null | undefined): Promise<void> {
    if (assigneeId == null) return;
    const [member] = await tx`select from members where board_id = ${boardId} and user_id = ${assigneeId}`;
    if (!member) throw new HttpError(400, 'the assignee must be a member of the board');
  }

  /** Numbers the cards of a list 0, 1, 2 and so on in the order given. */
  async function placeCards(tx: Tx, listId: number, cardIds: number[]): Promise<void> {
    if (cardIds.length === 0) return;
    await tx`
      update cards set list_id = ${listId}, position = placed.ordinality - 1
      from unnest(${cardIds}::int[]) with ordinality as placed (id, ordinality)
      where cards.id = placed.id`;
  }

  /** Numbers the lists of a board 0, 1, 2 and so on in the order given. */
  async function placeLists(tx: Tx, listIds: number[]): Promise<void> {
    if (listIds.length === 0) return;
    await tx`
      update lists set position = placed.ordinality - 1
      from unnest(${listIds}::int[]) with ordinality as placed (id, ordinality)
      where lists.id = placed.id`;
  }

  async function listIdsOn(tx: Tx, boardId: number, except: number): Promise<number[]> {
    const rows = await tx<{ id: number }[]>`
      select id from lists where board_id = ${boardId} and id <> ${except} order by position`;
    return rows.map((row) => row.id);
  }

  async function cardIdsIn(tx: Tx, listId: number, except: number): Promise<number[]> {
    const rows = await tx<{ id: number }[]>`
      select id from cards where list_id = ${listId} and id <> ${except} order by position`;
    return rows.map((row) => row.id);
  }

  app.get('/api/boards', signedIn, async (request) => {
    return sql<Board[]>`select ${boardColumns} from ${boardsOf(request.userId)} order by b.id`;
  });

  app.post<{ Body: { name: string } }>(
    '/api/boards',
    { ...signedIn, schema: bodyOf({ name: requiredName }) },
    async (request, reply) => {
      const board = await sql.begin(async (tx) => {
        const [created] = await tx<Board[]>`
          insert into boards as b (name, owner_id) values (${request.body.name.trim()}, ${request.userId})
          returning ${boardColumns}`;
        await tx`insert into members (board_id, user_id) values (${created!.id}, ${request.userId})`;
        return created!;
      });
      return reply.code(201).send(board);
    },
  );

  app.get('/api/boards/:id', memberOnly('board'), async (request): Promise<BoardContents> => {
    const boardId = idFrom(request, 'board');

    // One snapshot, so that a card moving meanwhile is seen exactly once.
    return sql.begin('isolation level repeatable read read only', async (tx) => {
      const [board] = await tx<Board[]>`
        select ${boardColumns} from ${boardsOf(request.userId)} where b.id = ${boardId}`;
      if (!board) throw notFound('board');

      const members = await tx<User[]>`
        select u.id, u.name, u.email from users u join members m on m.user_id = u.id
        where m.board_id = ${boardId} order by u.id`;
      const lists = await tx<List[]>`
        select id, name, position from lists where board_id = ${boardId} order by position`;
      const cards = await tx<Card[]>`
        select ${cardColumns} from cards c join lists l on l.id = c.list_id
        where l.board_id = ${boardId} order by c.position`;

      return {
        ...board,
        members: [...members],
        lists: lists.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) })),
      };
    });
  });

  app.patch<{ Body: { name: string } }>(
    '/api/boards/:id',
    { ...ownerOnlyRoute, schema: bodyOf({ name: requiredName }) },
    async (request): Promise<Board> => {
      const [board] = await sql<Board[]>`
        update boards b set name = ${request.body.name.trim()} where id = ${idFrom(request, 'board')}
        returning ${boardColumns}`;
      if (!board) throw notFound('board');
      return board;
    },
  );

  // Its members, lists and cards go with it.
  app.delete('/api/boards/:id', ownerOnlyRoute, async (request, reply) => {
    const deleted = await sql`delete from boards where id = ${idFrom(request, 'board')}`;
    if (!deleted.count) throw notFound('board');
    return reply.code(204).send();
  });

  app.post<{ Body: { email: string } }>(
    '/api/boards/:id/members',
    {
      ...ownerOnlyRoute,
      schema: bodyOf({ email: anyText(MAX_LENGTH.email) }),
    },
    async (request, reply) => {
      const boardId = idFrom(request, 'board');
      const [user] = await sql<User[]>`
        select id, name, email from users where lower(email) = lower(${request.body.email.trim()})`;
      if (!user) throw new HttpError(404, 'no user with that email');

      // Locked, so that the board cannot be deleted in between. Of invites of one user
      // made at the same moment, the database lets one through.
      const added = await sql.begin(async (tx) => {
        await lockBoardOf(tx, 'board', boardId, request.userId);
        return tx`insert into members (board_id, user_id) values (${boardId}, ${user.id}) on conflict do nothing`;
      });
      if (added.count === 0) throw new HttpError(409, 'that user is already a member');
      return reply.code(201).send(user);
    },
  );

  app.delete('/api/boards/:id/members/:userId', memberOnly('board'), async (request, reply) => {
    const boardId = idFrom(request, 'board');
    const { userId } = request.params as { userId: string };

    await sql.begin(async (tx) => {
      await lockBoardOf(tx, 'board', boardId, request.userId);
      const ownerId = await ownerIdOf(tx, boardId);
      const memberId = isId(userId) ? Number(userId) : undefined;

      if (request.userId !== ownerId && memberId !== request.userId) throw ownerOnly();
      if (memberId === ownerId) throw new HttpError(409, 'the owner cannot leave or be removed');

      const removed =
        memberId === undefined
          ? undefined
          : await tx`delete from members where board_id = ${boardId} and user_id = ${memberId}`;
      if (!removed?.count) throw new HttpError(404, 'no such member');

      await tx`
        update cards set assignee_id = null
        where assignee_id = ${memberId!} and list_id in (select id from lists where board_id = ${boardId})`;
    });
    return reply.code(204).send();
  });

  app.post<{ Body: { name: string } }>(
    '/api/boards/:id/lists',
    { ...memberOnly('board'), schema: bodyOf({ name: requiredName }) },
    async (request, reply) => {
      const boardId = idFrom(request, 'board');
      const list = await sql.begin(async (tx) => {
        await lockBoardOf(tx, 'board', boardId, request.userId);

        const [created] = await tx<List[]>`
          insert into lists (board_id, name, position)
          select ${boardId}, ${request.body.name.trim()}, count(*) from lists where board_id = ${boardId}
          returning id, name, position`;
        return created!;
      });
      return reply.code(201).send(list);
    },
  );

  app.patch<{ Body: { name?: string; position?: number } }>(
    '/api/lists/:id',
    { ...memberOnly('list'), schema: bodyOf({}, { name: requiredName, position }) },
    async (request): Promise<List> => {
      const listId = idFrom(request, 'list');
      const { name, position } = request.body;

      return sql.begin(async (tx) => {
        const boardId = await lockBoardOf(tx, 'list', listId, request.userId);
        if (name !== undefined) await tx`update lists set name = ${name.trim()} where id = ${listId}`;
        if (position !== undefined) {
          // A position past the end means last, which is what splice does.
          const order = await listIdsOn(tx, boardId, listId);
          order.splice(position, 0, listId);
          await placeLists(tx, order);
        }

        const [list] = await tx<List[]>`select id, name, position from lists where id = ${listId}`;
        return list!;
      });
    },
  );

  // Its cards go with it.
  app.delete('/api/lists/:id', memberOnly('list'), async (request, reply) => {
    const listId = idFrom(request, 'list');
    await sql.begin(async (tx) => {
      const boardId = await lockBoardOf(tx, 'list', listId, request.userId);
      await tx`delete from lists where id = ${listId}`;
      await placeLists(tx, await listIdsOn(tx, boardId, listId));
    });
    return reply.code(204).send();
  });

  app.post<{ Body: Partial<CardFields> & { title: string } }>(
    '/api/lists/:id/cards',
    { ...memberOnly('list'), schema: bodyOf({ title: requiredTitle }, cardFields) },
    async (request, reply) => {
      const listId = idFrom(request, 'list');
      const { title, description = '', dueDate = null, assigneeId = null } = request.body;
      const card = await sql.begin(async (tx) => {
        const boardId = await lockBoardOf(tx, 'list', listId, request.userId);
        await requireAssignable(tx, boardId, assigneeId);

        const [created] = await tx<Card[]>`
          insert into cards as c (list_id, title, description, due_date, assignee_id, position)
          select ${listId}, ${title.trim()}, ${description}, ${dueDate}::date, ${assigneeId}::int, count(*)
          from cards where list_id = ${listId}
          returning ${cardColumns}`;
        return created!;
      });
      return reply.code(201).send(card);
    },
  );

  app.patch<{ Body: Partial<CardFields> }>(
    '/api/cards/:id',
    { ...memberOnly('card'), schema: bodyOf({}, { title: requiredTitle, ...cardFields }) },
    async (request): Promise<Card> => {
      const cardId = idFrom(request, 'card');
      const { title, description, dueDate, assigneeId } = request.body;
      // Only what was given, so that the rest keeps what others have written.
      const changes = Object.fromEntries(
        Object.entries({ title: title?.trim(), description, due_date: dueDate, assignee_id: assigneeId }).filter(
          ([, value]) => value !== undefined,
        ),
      );

      return sql.begin(async (tx) => {
        const boardId = await lockBoardOf(tx, 'card', cardId, request.userId);
        await requireAssignable(tx, boardId, assigneeId);

        if (Object.keys(changes).length > 0) await tx`update cards set ${tx(changes)} where id = ${cardId}`;

        const [card] = await tx<Card[]>`select ${cardColumns} from cards c where c.id = ${cardId}`;
        if (!card) throw notFound('card');
        return card;
      });
    },
  );

  app.delete('/api/cards/:id', memberOnly('card'), async (request, reply) => {
    const cardId = idFrom(request, 'card');
    await sql.begin(async (tx) => {
      await lockBoardOf(tx, 'card', cardId, request.userId);

      const [deleted] = await tx<{ listId: number }[]>`
        delete from cards where id = ${cardId} returning list_id as "listId"`;
      if (!deleted) throw notFound('card');
      await placeCards(tx, deleted.listId, await cardIdsIn(tx, deleted.listId, cardId));
    });
    return reply.code(204).send();
  });

  app.post<{ Body: { listId: number; position: number } }>(
    '/api/cards/:id/move',
    {
      ...memberOnly('card'),
      schema: bodyOf({
        listId: { type: 'integer', minimum: 1, maximum: MAX_ID },
        position,
      }),
    },
    async (request): Promise<Card> => {
      const cardId = idFrom(request, 'card');
      const { listId, position } = request.body;

      return sql.begin(async (tx) => {
        // A card never leaves its board, so the board can be found before locking it.
        const boardId = await lockBoardOf(tx, 'card', cardId, request.userId);

        const [card] = await tx<{ listId: number }[]>`
          select list_id as "listId" from cards where id = ${cardId}`;
        if (!card) throw notFound('card');
        if ((await boardIdOf(tx, 'list', listId, request.userId)) !== boardId) {
          throw new HttpError(400, 'a card can only move to a list on its own board');
        }

        // A position past the end means last, which is what splice does.
        const target = await cardIdsIn(tx, listId, cardId);
        target.splice(position, 0, cardId);
        await placeCards(tx, listId, target);
        if (card.listId !== listId) {
          await placeCards(tx, card.listId, await cardIdsIn(tx, card.listId, cardId));
        }

        const [moved] = await tx<Card[]>`select ${cardColumns} from cards c where c.id = ${cardId}`;
        return moved!;
      });
    },
  );
}
