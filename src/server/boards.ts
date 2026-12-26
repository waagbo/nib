import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Board, BoardContents, Card, List, User } from '../shared/types.js';
import type { Accounts } from './accounts.js';
import type { Sql, Tx } from './db.js';
import { HttpError } from './errors.js';
import { bodyOf, requiredText } from './schemas.js';

/** The largest id PostgreSQL's `integer` holds. */
const MAX_ID = 2 ** 31 - 1;

const notFound = (what: 'board' | 'list' | 'card') => new HttpError(404, `no such ${what}`);

/** The `:id` in the path. Anything that cannot be an id names nothing. */
function idFrom(request: FastifyRequest, what: 'board' | 'list' | 'card'): number {
  const { id } = request.params as { id: string };
  if (!/^\d+$/.test(id) || Number(id) > MAX_ID) throw notFound(what);
  return Number(id);
}

export function boards(app: FastifyInstance, sql: Sql, { requireUser }: Accounts): void {
  const guarded = { onRequest: requireUser };

  const cardColumns = sql`
    c.id, c.list_id as "listId", c.title, c.description, c.due_date::text as "dueDate",
    c.assignee_id as "assigneeId", c.position`;

  // Non-members get the same answer as for something that does not exist, so
  // every lookup joins on membership.

  async function boardFor(tx: Tx, boardId: number, userId: number): Promise<Board | undefined> {
    const [board] = await tx<Board[]>`
      select b.id, b.name, b.owner_id as "ownerId"
      from boards b join members m on m.board_id = b.id
      where b.id = ${boardId} and m.user_id = ${userId}`;
    return board;
  }

  async function boardIdOfList(tx: Tx, listId: number, userId: number): Promise<number> {
    const [row] = await tx<{ boardId: number }[]>`
      select l.board_id as "boardId"
      from lists l join members m on m.board_id = l.board_id
      where l.id = ${listId} and m.user_id = ${userId}`;
    if (!row) throw notFound('list');
    return row.boardId;
  }

  /**
   * Makes changes of order on one board take turns until the transaction ends.
   * Read positions only after this.
   */
  async function lockBoard(tx: Tx, boardId: number): Promise<void> {
    await tx`select from boards where id = ${boardId} for no key update`;
  }

  /** Numbers the cards of a list 0, 1, 2 and so on in the order given. */
  async function placeCards(tx: Tx, listId: number, cardIds: number[]): Promise<void> {
    if (cardIds.length === 0) return;
    await tx`
      update cards set list_id = ${listId}, position = placed.ordinality - 1
      from unnest(${cardIds}::int[]) with ordinality as placed (id, ordinality)
      where cards.id = placed.id`;
  }

  async function cardIdsIn(tx: Tx, listId: number, except: number): Promise<number[]> {
    const rows = await tx<{ id: number }[]>`
      select id from cards where list_id = ${listId} and id <> ${except} order by position`;
    return rows.map((row) => row.id);
  }

  app.get('/api/boards', guarded, async (request) => {
    return sql<Board[]>`
      select b.id, b.name, b.owner_id as "ownerId"
      from boards b join members m on m.board_id = b.id
      where m.user_id = ${request.userId}
      order by b.id`;
  });

  app.post<{ Body: { name: string } }>(
    '/api/boards',
    { ...guarded, schema: bodyOf({ name: requiredText }) },
    async (request, reply) => {
      const board = await sql.begin(async (tx) => {
        const [created] = await tx<Board[]>`
          insert into boards (name, owner_id) values (${request.body.name.trim()}, ${request.userId})
          returning id, name, owner_id as "ownerId"`;
        await tx`insert into members (board_id, user_id) values (${created!.id}, ${request.userId})`;
        return created!;
      });
      return reply.code(201).send(board);
    },
  );

  app.get('/api/boards/:id', guarded, async (request): Promise<BoardContents> => {
    const boardId = idFrom(request, 'board');

    // One snapshot, so that a card moving meanwhile is seen exactly once.
    return sql.begin('isolation level repeatable read read only', async (tx) => {
      const board = await boardFor(tx, boardId, request.userId);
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

  app.post<{ Body: { name: string } }>(
    '/api/boards/:id/lists',
    { ...guarded, schema: bodyOf({ name: requiredText }) },
    async (request, reply) => {
      const boardId = idFrom(request, 'board');
      const list = await sql.begin(async (tx) => {
        if (!(await boardFor(tx, boardId, request.userId))) throw notFound('board');
        await lockBoard(tx, boardId);

        const [created] = await tx<List[]>`
          insert into lists (board_id, name, position)
          select ${boardId}, ${request.body.name.trim()}, count(*) from lists where board_id = ${boardId}
          returning id, name, position`;
        return created!;
      });
      return reply.code(201).send(list);
    },
  );

  app.post<{ Body: { title: string } }>(
    '/api/lists/:id/cards',
    { ...guarded, schema: bodyOf({ title: requiredText }) },
    async (request, reply) => {
      const listId = idFrom(request, 'list');
      const card = await sql.begin(async (tx) => {
        await lockBoard(tx, await boardIdOfList(tx, listId, request.userId));

        const [created] = await tx<Card[]>`
          insert into cards as c (list_id, title, position)
          select ${listId}, ${request.body.title.trim()}, count(*) from cards where list_id = ${listId}
          returning ${cardColumns}`;
        return created!;
      });
      return reply.code(201).send(card);
    },
  );

  app.post<{ Body: { listId: number; position: number } }>(
    '/api/cards/:id/move',
    {
      ...guarded,
      schema: bodyOf({
        listId: { type: 'integer', minimum: 1, maximum: MAX_ID },
        position: { type: 'integer', minimum: 0 },
      }),
    },
    async (request): Promise<Card> => {
      const cardId = idFrom(request, 'card');
      const { listId, position } = request.body;

      return sql.begin(async (tx) => {
        // A card never leaves its board, so the board can be found before locking it.
        const [found] = await tx<{ boardId: number }[]>`
          select l.board_id as "boardId"
          from cards c
          join lists l on l.id = c.list_id
          join members m on m.board_id = l.board_id
          where c.id = ${cardId} and m.user_id = ${request.userId}`;
        if (!found) throw notFound('card');
        await lockBoard(tx, found.boardId);

        const [card] = await tx<{ listId: number }[]>`
          select list_id as "listId" from cards where id = ${cardId}`;
        if (!card) throw notFound('card');
        if ((await boardIdOfList(tx, listId, request.userId)) !== found.boardId) {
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
