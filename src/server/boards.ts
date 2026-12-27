/**
 * Boards, their members, lists and cards. Only this module decides who can see or change a board.
 * A route on one board opens it through `openBoard`, `openBoardOfList` or `openBoardOfCard` before
 * it looks at the request body or anything on the board. The routes on all boards ask only for the
 * user's own.
 */
import type { FastifyInstance } from 'fastify';
import type { Board, BoardContents, Card, CardFields, List } from '../shared/api.js';
import { findUserByEmail, findUsers, readEmail, requireUser } from './accounts.js';
import type { Database, Transaction } from './db.js';
import { HttpError, IdTaken } from './errors.js';
import { dateOrNull, field, isId, isPosition, optionalId, requiredText } from './input.js';

const BOARD = 'boards.id, boards.name, boards.owner_id AS "ownerId"';
const LIST = 'id, name, position';
const CARD = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  cards.due_date AS "dueDate", cards.assignee_id AS "assigneeId", cards.position`;

const noBoard = () => new HttpError(404, 'Board not found.');
const noList = () => new HttpError(404, 'List not found.');
const noCard = () => new HttpError(404, 'Card not found.');

const isMember = async (tx: Transaction, userId: string, boardId: string) =>
  !!(await tx.query('SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2', [boardId, userId])).rowCount;

/**
 * The board, if the user is a member of it. With `toChange`, the board stays locked until the
 * transaction ends, so changes to its positions happen one after another.
 */
async function openBoard(tx: Transaction, userId: string, boardId: unknown, toChange = false): Promise<Board> {
  if (isId(boardId)) {
    const { rows } = await tx.query<Board>(
      `SELECT ${BOARD} FROM boards
         JOIN board_members ON board_members.board_id = boards.id AND board_members.user_id = $2
        WHERE boards.id = $1 ${toChange ? 'FOR NO KEY UPDATE OF boards' : ''}`,
      [boardId, userId],
    );
    // While we waited for the lock, the user may have been removed. The query above does not see
    // that, but a new one does.
    if (rows[0] && (!toChange || (await isMember(tx, userId, boardId)))) return rows[0];
  }
  throw noBoard();
}

/** The board, locked, for what only its owner may do. */
async function openBoardAsOwner(tx: Transaction, userId: string, boardId: unknown): Promise<Board> {
  const board = await openBoard(tx, userId, boardId, true);
  if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner of the board can do that.');
  return board;
}

/**
 * The list, and its board, locked, for a member of it. To anyone else there is no such list. The
 * list is as it is now that the board is locked.
 */
async function openBoardOfList(tx: Transaction, userId: string, listId: unknown) {
  if (!isId(listId)) throw noList();
  const { rows } = await tx.query<{ boardId: string }>('SELECT board_id AS "boardId" FROM lists WHERE id = $1', [listId]);
  const board = await openBoard(tx, userId, rows[0]?.boardId, true).catch(asMissing(noList));
  // It may have gone or moved while we waited for the lock.
  const list = (await tx.query<List>(`SELECT ${LIST} FROM lists WHERE id = $1`, [listId])).rows[0];
  if (!list) throw noList();
  return { board, list };
}

async function openBoardOfCard(tx: Transaction, userId: string, cardId: unknown, toChange = true) {
  if (!isId(cardId)) throw noCard();
  const { rows } = await tx.query<{ boardId: string }>(
    'SELECT lists.board_id AS "boardId" FROM cards JOIN lists ON lists.id = cards.list_id WHERE cards.id = $1',
    [cardId],
  );
  const board = await openBoard(tx, userId, rows[0]?.boardId, toChange).catch(asMissing(noCard));
  // Read again: another request may have moved it while we waited for the lock.
  const card = (await tx.query<Card>(`SELECT ${CARD} FROM cards WHERE id = $1`, [cardId])).rows[0];
  if (!card) throw noCard();
  return { board, card };
}

const asMissing = (missing: () => HttpError) => (error: unknown) => {
  if (error instanceof HttpError && error.status === 404) throw missing();
  throw error;
};

async function boardContents(tx: Transaction, board: Board): Promise<BoardContents> {
  const memberIds = await tx.query<{ userId: string }>(
    'SELECT user_id AS "userId" FROM board_members WHERE board_id = $1',
    [board.id],
  );
  const lists = await tx.query<List>(`SELECT ${LIST} FROM lists WHERE board_id = $1 ORDER BY position`, [board.id]);
  const cards = await tx.query<Card>(
    `SELECT ${CARD} FROM cards JOIN lists ON lists.id = cards.list_id
      WHERE lists.board_id = $1 ORDER BY cards.position`,
    [board.id],
  );
  return {
    ...board,
    members: await findUsers(tx, memberIds.rows.map((row) => row.userId)),
    lists: lists.rows.map((list) => ({ ...list, cards: cards.rows.filter((card) => card.listId === list.id) })),
  };
}

/** Moves up the cards below the place that this card leaves. */
const closeGap = (tx: Transaction, card: Card) =>
  tx.query('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [card.listId, card.position]);

/** Puts the card at `position` of the list, or last when that is past the end. */
async function moveCard(tx: Transaction, card: Card, listId: string, position: number): Promise<Card> {
  await closeGap(tx, card);
  const others = await tx.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM cards WHERE list_id = $1 AND id <> $2',
    [listId, card.id],
  );
  const target = Math.min(position, others.rows[0]!.count);
  await tx.query('UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3', [
    listId,
    target,
    card.id,
  ]);
  const { rows } = await tx.query<Card>(
    `UPDATE cards SET list_id = $2, position = $3 WHERE id = $1 RETURNING ${CARD}`,
    [card.id, listId, target],
  );
  return rows[0]!;
}

/** Moves up the lists to the right of the place that this list leaves. */
const closeListGap = (tx: Transaction, boardId: string, position: number) =>
  tx.query('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [boardId, position]);

/** Saves the name and the place given, and only those. A place past the end is the last one. */
async function updateList(tx: Transaction, boardId: string, list: List, change: { name?: string; position?: number }) {
  let { position } = list;
  if (change.position !== undefined) {
    await closeListGap(tx, boardId, list.position);
    const others = await tx.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM lists WHERE board_id = $1 AND id <> $2',
      [boardId, list.id],
    );
    position = Math.min(change.position, others.rows[0]!.count);
    await tx.query('UPDATE lists SET position = position + 1 WHERE board_id = $1 AND position >= $2 AND id <> $3', [
      boardId,
      position,
      list.id,
    ]);
  }
  const { rows } = await tx.query<List>(`UPDATE lists SET name = $2, position = $3 WHERE id = $1 RETURNING ${LIST}`, [
    list.id,
    change.name ?? list.name,
    position,
  ]);
  return rows[0]!;
}

/**
 * Adds a list or a card after the others. Answers nothing when something already has the id. The
 * board must be locked, so that two cannot get the same position.
 */
async function insertLast<T extends List | Card>(
  tx: Transaction,
  into: { table: 'lists' | 'cards'; parent: 'board_id' | 'list_id'; text: 'name' | 'title'; returning: string },
  row: { id: string | undefined; parentId: string; text: string },
): Promise<T | undefined> {
  const { rows } = await tx.query(
    `INSERT INTO ${into.table} (id, ${into.parent}, ${into.text}, position)
     SELECT coalesce($1::uuid, gen_random_uuid()), $2, $3, count(*) FROM ${into.table} WHERE ${into.parent} = $2
     ON CONFLICT (id) DO NOTHING RETURNING ${into.returning}`,
    [row.id ?? null, row.parentId, row.text],
  );
  return rows[0] as T | undefined;
}

/** The column of each field that the members set. */
const CARD_COLUMNS: Record<keyof CardFields, string> = {
  title: 'title',
  description: 'description',
  dueDate: 'due_date',
  assigneeId: 'assignee_id',
};

const readBoardName = (body: unknown) => requiredText(body, 'name', 'Enter a name for the board.');
const readListName = (body: unknown) => requiredText(body, 'name', 'Enter a name for the list.');
const readTitle = (body: unknown) => requiredText(body, 'title', 'Enter a title for the card.');

/** Those of the fields that were sent. */
function readCardFields(body: unknown): Partial<CardFields> {
  const fields: Partial<CardFields> = field(body, 'title') === undefined ? {} : { title: readTitle(body) };
  return Object.assign(fields, readOptionalFields(body));
}

/** Those of the fields besides the title that were sent. Whether an assignee is a member is checked when saving. */
function readOptionalFields(body: unknown): Partial<CardFields> {
  const fields: Partial<CardFields> = {};
  const description = field(body, 'description');
  if (description !== undefined) {
    // PostgreSQL cannot store a NUL character.
    if (typeof description !== 'string' || description.includes('\0')) {
      throw new HttpError(400, 'The description must be text.');
    }
    fields.description = description;
  }
  const dueDate = field(body, 'dueDate');
  if (dueDate !== undefined) fields.dueDate = dateOrNull(dueDate, 'Enter a real date, or leave it empty.');
  const assigneeId = field(body, 'assigneeId');
  if (assigneeId !== undefined) {
    if (assigneeId !== null && !isId(assigneeId)) throw new HttpError(400, 'The assignee must be a member or nobody.');
    fields.assigneeId = assigneeId;
  }
  return fields;
}

/** Saves the fields given, and only those. The board must be locked, so that no removal gets between. */
async function updateCard(tx: Transaction, boardId: string, card: Card, fields: Partial<CardFields>): Promise<Card> {
  if (fields.assigneeId && !(await isMember(tx, fields.assigneeId, boardId))) {
    throw new HttpError(409, 'That user is not a member of this board.');
  }
  const names = Object.keys(fields) as (keyof CardFields)[];
  if (!names.length) return card;
  const changes = names.map((name, index) => `${CARD_COLUMNS[name]} = $${index + 2}`);
  const { rows } = await tx.query<Card>(`UPDATE cards SET ${changes.join(', ')} WHERE id = $1 RETURNING ${CARD}`, [
    card.id,
    ...names.map((name) => fields[name]),
  ]);
  return rows[0]!;
}

type ById = { Params: { id: string } };

export function boardRoutes(app: FastifyInstance, db: Database) {
  app.get('/api/boards', (request) =>
    db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { rows } = await tx.query<Board>(
        `SELECT ${BOARD} FROM boards JOIN board_members ON board_members.board_id = boards.id
          WHERE board_members.user_id = $1 ORDER BY boards.created_at, boards.id`,
        [user.id],
      );
      return rows;
    }),
  );

  app.post('/api/boards', async (request, reply) => {
    const board = await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const name = readBoardName(request.body);
      const id = optionalId(request.body);
      const { rows } = await tx.query<Board>(
        `INSERT INTO boards (id, name, owner_id) VALUES (coalesce($1::uuid, gen_random_uuid()), $2, $3)
         ON CONFLICT (id) DO NOTHING RETURNING ${BOARD}`,
        [id ?? null, name, user.id],
      );
      if (rows[0]) {
        await tx.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [rows[0].id, user.id]);
        return rows[0];
      }
      // A retry: the board is there already, if it is this user's.
      const earlier = await tx.query<Board>(`SELECT ${BOARD} FROM boards WHERE id = $1 AND owner_id = $2`, [id, user.id]);
      if (earlier.rows[0]) return earlier.rows[0];
      throw new IdTaken();
    });
    return reply.code(201).send(board);
  });

  // Several reads: with one snapshot, nothing added after a removal reaches the one removed.
  app.get<ById>('/api/boards/:id', (request) =>
    db.snapshot(async (tx) => {
      const user = await requireUser(tx, request);
      return boardContents(tx, await openBoard(tx, user.id, request.params.id));
    }),
  );

  app.patch<ById>('/api/boards/:id', (request) =>
    db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const board = await openBoard(tx, user.id, request.params.id, true);
      const name = readBoardName(request.body);
      await tx.query('UPDATE boards SET name = $2 WHERE id = $1', [board.id, name]);
      return { ...board, name };
    }),
  );

  // Its members, lists and cards go with it.
  app.delete<ById>('/api/boards/:id', async (request, reply) => {
    await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const board = await openBoardAsOwner(tx, user.id, request.params.id);
      await tx.query('DELETE FROM boards WHERE id = $1', [board.id]);
    });
    return reply.code(204).send();
  });

  app.post<ById>('/api/boards/:id/members', async (request, reply) => {
    const member = await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const board = await openBoardAsOwner(tx, user.id, request.params.id);
      const email = readEmail(request.body, 'Enter an email address.');
      const invited = await findUserByEmail(tx, email);
      if (!invited) throw new HttpError(404, 'No user with that email.');
      const added = await tx.query(
        'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [board.id, invited.id],
      );
      if (!added.rowCount) throw new HttpError(409, 'That user is already a member.');
      return invited;
    });
    return reply.code(201).send(member);
  });

  app.delete<ById & { Params: { userId: string } }>('/api/boards/:id/members/:userId', async (request, reply) => {
    await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const board = await openBoardAsOwner(tx, user.id, request.params.id);
      const { userId } = request.params;
      // The database reads an id in capitals as the same id.
      if (userId.toLowerCase() === board.ownerId) throw new HttpError(409, 'The owner cannot be removed.');
      const removed =
        isId(userId) &&
        (await tx.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [board.id, userId])).rowCount;
      if (!removed) throw new HttpError(404, 'That user is not a member of this board.');
      await tx.query(
        `UPDATE cards SET assignee_id = NULL FROM lists
          WHERE lists.id = cards.list_id AND lists.board_id = $1 AND cards.assignee_id = $2`,
        [board.id, userId],
      );
    });
    return reply.code(204).send();
  });

  app.post<ById>('/api/boards/:id/lists', async (request, reply) => {
    const list = await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const board = await openBoard(tx, user.id, request.params.id, true);
      const name = readListName(request.body);
      const id = optionalId(request.body);
      const added = await insertLast<List>(
        tx,
        { table: 'lists', parent: 'board_id', text: 'name', returning: LIST },
        { id, parentId: board.id, text: name },
      );
      if (added) return added;
      // A retry: the list is there already, if it is on this board.
      const earlier = await tx.query<List>(`SELECT ${LIST} FROM lists WHERE id = $1 AND board_id = $2`, [id, board.id]);
      if (earlier.rows[0]) return earlier.rows[0];
      throw new IdTaken();
    });
    return reply.code(201).send(list);
  });

  app.patch<ById>('/api/lists/:id', (request) =>
    db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { board, list } = await openBoardOfList(tx, user.id, request.params.id);
      const name = field(request.body, 'name') === undefined ? undefined : readListName(request.body);
      const position = field(request.body, 'position');
      if (position !== undefined && !isPosition(position)) {
        throw new HttpError(400, 'A position is a whole number, 0 or more.');
      }
      return updateList(tx, board.id, list, { name, position });
    }),
  );

  // Its cards go with it.
  app.delete<ById>('/api/lists/:id', async (request, reply) => {
    await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { board, list } = await openBoardOfList(tx, user.id, request.params.id);
      await tx.query('DELETE FROM lists WHERE id = $1', [list.id]);
      await closeListGap(tx, board.id, list.position);
    });
    return reply.code(204).send();
  });

  app.post<ById>('/api/lists/:id/cards', async (request, reply) => {
    const card = await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { board } = await openBoardOfList(tx, user.id, request.params.id);
      const title = readTitle(request.body);
      const id = optionalId(request.body);
      const others = readOptionalFields(request.body);
      const added = await insertLast<Card>(
        tx,
        { table: 'cards', parent: 'list_id', text: 'title', returning: CARD },
        { id, parentId: request.params.id, text: title },
      );
      // Only for a new card: a retry must find it, whatever has happened since.
      if (added) return updateCard(tx, board.id, added, others);
      // A retry: the card is there already, if it is on this board. It may have been moved since.
      const earlier = await tx.query<Card>(
        `SELECT ${CARD} FROM cards JOIN lists ON lists.id = cards.list_id WHERE cards.id = $1 AND lists.board_id = $2`,
        [id, board.id],
      );
      if (earlier.rows[0]) return earlier.rows[0];
      throw new IdTaken();
    });
    return reply.code(201).send(card);
  });

  app.post<ById>('/api/cards/:id/move', (request) =>
    db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { board, card } = await openBoardOfCard(tx, user.id, request.params.id);
      const listId = field(request.body, 'listId');
      const position = field(request.body, 'position');
      if (typeof listId !== 'string' || !isPosition(position)) {
        throw new HttpError(400, 'A move needs a list and a position of 0 or more.');
      }
      // A card moves only within its board.
      const onBoard =
        isId(listId) && (await tx.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, board.id])).rowCount;
      if (!onBoard) throw noList();
      return moveCard(tx, card, listId, position);
    }),
  );

  app.get<ById>('/api/cards/:id', (request) =>
    db.snapshot(async (tx) => {
      const user = await requireUser(tx, request);
      return (await openBoardOfCard(tx, user.id, request.params.id, false)).card;
    }),
  );

  app.patch<ById>('/api/cards/:id', (request) =>
    db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { board, card } = await openBoardOfCard(tx, user.id, request.params.id);
      return updateCard(tx, board.id, card, readCardFields(request.body));
    }),
  );

  app.delete<ById>('/api/cards/:id', async (request, reply) => {
    await db.transaction(async (tx) => {
      const user = await requireUser(tx, request);
      const { card } = await openBoardOfCard(tx, user.id, request.params.id);
      await tx.query('DELETE FROM cards WHERE id = $1', [card.id]);
      await closeGap(tx, card);
    });
    return reply.code(204).send();
  });
}
