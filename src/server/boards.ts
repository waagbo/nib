/**
 * Boards alone reads and writes boards, members, lists and cards. Every read and change goes through it,
 * and it alone decides who may do it. A change of order locks the board and renumbers positions in one
 * transaction.
 */
import type { Board, Card, CardFields, FullBoard, List, User } from '../shared/types.js';
import type { Accounts } from './accounts.js';
import type { Database, Sql, TimeBudget } from './db.js';
import { badInput, conflict, forbidden, notFound } from './errors.js';

/** Who asks, and the database time the request has left. */
export interface Actor {
  user: User;
  budget: TimeBudget;
}

/** How much there can be of each. The members of a board include its owner. */
const MAX_BOARDS_OWNED = 50;
const MAX_LISTS = 50;
const MAX_CARDS = 1000;
const MAX_MEMBERS = 50;

/** A number as the messages write it, such as 1,000. */
const written = (count: number) => count.toLocaleString('en-US');

const BOARD = 'b.id, b.name, b.owner_id AS "ownerId"';
const CARD = `c.id, c.list_id AS "listId", c.title, c.description, to_char(c.due_date, 'YYYY-MM-DD') AS "dueDate",
  c.assignee_id AS "assigneeId", c.position`;
const COLUMNS: Record<keyof CardFields, string> = {
  title: 'title',
  description: 'description',
  dueDate: 'due_date',
  assigneeId: 'assignee_id',
};

export class Boards {
  constructor(
    private readonly db: Database,
    private readonly accounts: Accounts,
  ) {}

  /** The boards the actor is a member of. */
  mine({ user, budget }: Actor): Promise<Board[]> {
    return this.db.transaction(budget, (sql) =>
      sql<Board>(`SELECT ${BOARD} FROM boards b JOIN members m ON m.board_id = b.id WHERE m.user_id = $1 ORDER BY b.id`, [
        user.id,
      ]),
    );
  }

  create({ user, budget }: Actor, name: string): Promise<Board> {
    return this.db.transaction(budget, async (sql) => {
      // One creation of a user at a time, or all of those sent at once would find room.
      await sql(`SELECT pg_advisory_xact_lock(hashtext('taskboard:create-board'), $1)`, [user.id]);
      await requireRoom(
        sql,
        'SELECT count(*)::int AS count FROM boards WHERE owner_id = $1',
        user.id,
        MAX_BOARDS_OWNED,
        `You can own at most ${written(MAX_BOARDS_OWNED)} boards.`,
      );
      const [board] = await sql<Board>(`INSERT INTO boards AS b (name, owner_id) VALUES ($1, $2) RETURNING ${BOARD}`, [
        name,
        user.id,
      ]);
      await sql('INSERT INTO members (board_id, user_id) VALUES ($1, $2)', [board!.id, user.id]);
      return board!;
    });
  }

  /** The board with its members, lists and cards. */
  read({ user, budget }: Actor, boardId: number): Promise<FullBoard> {
    return this.db.transaction(
      budget,
      async (sql) => {
        await requireMember(sql, boardId, user.id);
        const [board] = await sql<Board>(`SELECT ${BOARD} FROM boards b WHERE b.id = $1`, [boardId]);
        const memberIds = await sql<{ user_id: number }>('SELECT user_id FROM members WHERE board_id = $1', [boardId]);
        const members = await this.accounts.usersByIds(
          sql,
          memberIds.map((row) => row.user_id),
        );
        const lists = await sql<List>('SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position', [
          boardId,
        ]);
        const cards = await sql<Card>(
          `SELECT ${CARD} FROM cards c JOIN lists l ON l.id = c.list_id WHERE l.board_id = $1 ORDER BY c.position`,
          [boardId],
        );
        return {
          ...board!,
          members,
          lists: lists.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) })),
        };
      },
      'snapshot',
    );
  }

  /** Only the owner may. */
  rename(actor: Actor, boardId: number, name: string): Promise<Board> {
    return this.change(actor, boardId, async (sql) => {
      await requireOwner(sql, boardId, actor.user.id, 'Only the owner can rename the board');
      const [board] = await sql<Board>(`UPDATE boards b SET name = $2 WHERE b.id = $1 RETURNING ${BOARD}`, [boardId, name]);
      return board!;
    });
  }

  /** Deletes the board with everything on it. Only the owner may. */
  delete(actor: Actor, boardId: number): Promise<void> {
    return this.change(actor, boardId, async (sql) => {
      await requireOwner(sql, boardId, actor.user.id, 'Only the owner can delete the board');
      // Its members, lists and cards go with it.
      await sql('DELETE FROM boards WHERE id = $1', [boardId]);
    });
  }

  /** Makes the user who signed up with `email` a member. Only the owner may. */
  addMember(actor: Actor, boardId: number, email: string): Promise<User> {
    return this.change(actor, boardId, async (sql) => {
      await requireOwner(sql, boardId, actor.user.id, 'Only the owner can add members');
      const user = await this.accounts.userByEmail(sql, email);
      if (!user) throw notFound('Nobody has signed up with that email');
      // Said also when the board is full.
      if (await isMember(sql, boardId, user.id)) throw conflict('That user is already a member');
      await requireRoom(
        sql,
        'SELECT count(*)::int AS count FROM members WHERE board_id = $1',
        boardId,
        MAX_MEMBERS,
        `A board can have at most ${written(MAX_MEMBERS)} members.`,
      );
      await sql('INSERT INTO members (board_id, user_id) VALUES ($1, $2)', [boardId, user.id]);
      return user;
    });
  }

  /** Ends a membership. The owner may remove the others, and they may remove themselves. */
  removeMember(actor: Actor, boardId: number, userId: number): Promise<void> {
    return this.change(actor, boardId, async (sql) => {
      const ownerId = await ownerOf(sql, boardId);
      if (actor.user.id !== ownerId && actor.user.id !== userId) throw forbidden('Only the owner can remove other members');
      if (userId === ownerId) throw forbidden('The owner cannot leave the board');
      const removed = await sql('DELETE FROM members WHERE board_id = $1 AND user_id = $2 RETURNING user_id', [
        boardId,
        userId,
      ]);
      if (removed.length === 0) throw notFound();
      // Under the same lock, so that no card is assigned to them in between.
      await sql(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [boardId, userId],
      );
    });
  }

  /** Adds a list at the end of the board. */
  addList(actor: Actor, boardId: number, name: string): Promise<List> {
    return this.change(actor, boardId, async (sql) => {
      await requireRoom(
        sql,
        'SELECT count(*)::int AS count FROM lists WHERE board_id = $1',
        boardId,
        MAX_LISTS,
        `A board can have at most ${written(MAX_LISTS)} lists.`,
      );
      const [list] = await sql<List>(
        `INSERT INTO lists (board_id, name, position)
         SELECT $1, $2, count(*) FROM lists WHERE board_id = $1
         RETURNING id, name, position`,
        [boardId, name],
      );
      return list!;
    });
  }

  /**
   * Renames a list, puts it at `position` of its board, or both. A position past the end means last, and
   * what is left out stays.
   */
  async editList(actor: Actor, listId: number, { name, position }: Partial<Pick<List, 'name' | 'position'>>): Promise<List> {
    const boardId = await this.boardOfList(actor, listId);
    return this.change(actor, boardId, async (sql) => {
      // Read under the lock: the list may have moved or gone since.
      const [from] = await sql<List>('SELECT id, name, position FROM lists WHERE id = $1', [listId]);
      if (!from) throw notFound();
      let to = from.position;
      if (position !== undefined) {
        const [others] = await sql<{ count: number }>(
          'SELECT count(*)::int AS count FROM lists WHERE board_id = $1 AND id <> $2',
          [boardId, listId],
        );
        to = Math.min(position, others!.count);
        await sql('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [boardId, from.position]);
        await sql('UPDATE lists SET position = position + 1 WHERE board_id = $1 AND position >= $2 AND id <> $3', [
          boardId,
          to,
          listId,
        ]);
      }
      const [list] = await sql<List>('UPDATE lists SET name = $2, position = $3 WHERE id = $1 RETURNING id, name, position', [
        listId,
        name ?? from.name,
        to,
      ]);
      return list!;
    });
  }

  /** Deletes a list with its cards, and closes the gap it leaves on its board. */
  async deleteList(actor: Actor, listId: number): Promise<void> {
    const boardId = await this.boardOfList(actor, listId);
    return this.change(actor, boardId, async (sql) => {
      const [gone] = await sql<List>('DELETE FROM lists WHERE id = $1 RETURNING position', [listId]);
      if (!gone) throw notFound();
      await sql('UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2', [boardId, gone.position]);
    });
  }

  /** Adds a card at the end of the list. A field that is left out stays empty. */
  async addCard(actor: Actor, listId: number, fields: Partial<CardFields> & { title: string }): Promise<Card> {
    const boardId = await this.boardOfList(actor, listId);
    return this.change(actor, boardId, async (sql) => {
      const { title, description = '', dueDate = null, assigneeId = null } = fields;
      if (assigneeId !== null) await requireAssignable(sql, boardId, assigneeId);
      await requireRoom(
        sql,
        'SELECT count(*)::int AS count FROM cards c JOIN lists l ON l.id = c.list_id WHERE l.board_id = $1',
        boardId,
        MAX_CARDS,
        `A board can have at most ${written(MAX_CARDS)} cards.`,
      );
      const [card] = await sql<Card>(
        `INSERT INTO cards AS c (list_id, title, description, due_date, assignee_id, position)
         SELECT l.id, $2, $3, $4, $5, (SELECT count(*) FROM cards WHERE list_id = l.id) FROM lists l WHERE l.id = $1
         RETURNING ${CARD}`,
        [listId, title, description, dueDate, assigneeId],
      );
      if (!card) throw notFound();
      return card;
    });
  }

  /** Changes the fields that are given, and leaves the others. */
  async editCard(actor: Actor, cardId: number, fields: Partial<CardFields>): Promise<Card> {
    const boardId = await this.boardOfCard(actor, cardId);
    return this.change(actor, boardId, async (sql) => {
      if (fields.assigneeId != null) await requireAssignable(sql, boardId, fields.assigneeId);
      const given = Object.entries(fields) as [keyof CardFields, unknown][];
      const set = given.map(([name], index) => `${COLUMNS[name]} = $${index + 2}`);
      // Without a field to change, this only reads the card.
      const query = set.length
        ? `UPDATE cards c SET ${set.join(', ')} WHERE c.id = $1 RETURNING ${CARD}`
        : `SELECT ${CARD} FROM cards c WHERE c.id = $1`;
      const [card] = await sql<Card>(query, [cardId, ...given.map(([, value]) => value)]);
      if (!card) throw notFound();
      return card;
    });
  }

  /** Deletes a card, and closes the gap it leaves in its list. */
  async deleteCard(actor: Actor, cardId: number): Promise<void> {
    const boardId = await this.boardOfCard(actor, cardId);
    return this.change(actor, boardId, async (sql) => {
      const [gone] = await sql<Card>(`DELETE FROM cards c WHERE c.id = $1 RETURNING ${CARD}`, [cardId]);
      if (!gone) throw notFound();
      await sql('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
        gone.listId,
        gone.position,
      ]);
    });
  }

  /** Puts a card at `position` of a list of the same board. A position past the end means last. */
  async moveCard(actor: Actor, cardId: number, listId: number, position: number): Promise<Card> {
    const boardId = await this.boardOfCard(actor, cardId);
    return this.change(actor, boardId, async (sql) => {
      // Read again under the lock: the card may have moved or gone since.
      const [from] = await sql<Card>(`SELECT ${CARD} FROM cards c WHERE c.id = $1`, [cardId]);
      if (!from) throw notFound();
      const [target] = await sql('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId]);
      if (!target) throw badInput('That list is not on this board');

      await sql('UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2', [
        from.listId,
        from.position,
      ]);
      const [others] = await sql<{ count: number }>(
        'SELECT count(*)::int AS count FROM cards WHERE list_id = $1 AND id <> $2',
        [listId, cardId],
      );
      const to = Math.min(position, others!.count);
      await sql('UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3', [
        listId,
        to,
        cardId,
      ]);
      const [card] = await sql<Card>(`UPDATE cards c SET list_id = $1, position = $2 WHERE c.id = $3 RETURNING ${CARD}`, [
        listId,
        to,
        cardId,
      ]);
      return card!;
    });
  }

  /** The board that a list or card is on. It never changes, so it may be read before the board is locked. */
  private async boardOf({ budget }: Actor, query: string, id: number): Promise<number> {
    const [row] = await this.db.transaction(budget, (sql) => sql<{ board_id: number }>(query, [id]));
    if (!row) throw notFound();
    return row.board_id;
  }

  private boardOfList(actor: Actor, listId: number): Promise<number> {
    return this.boardOf(actor, 'SELECT board_id FROM lists WHERE id = $1', listId);
  }

  private boardOfCard(actor: Actor, cardId: number): Promise<number> {
    return this.boardOf(actor, 'SELECT l.board_id FROM cards c JOIN lists l ON l.id = c.list_id WHERE c.id = $1', cardId);
  }

  /** Runs a change to a board that the actor is a member of. Changes to one board happen one at a time. */
  private change<T>({ user, budget }: Actor, boardId: number, work: (sql: Sql) => Promise<T>): Promise<T> {
    return this.db.transaction(budget, async (sql) => {
      // The first check keeps a non-member from locking the board.
      await requireMember(sql, boardId, user.id);
      await sql('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
      // The second sees a removal that happened while waiting for the lock.
      await requireMember(sql, boardId, user.id);
      return work(sql);
    });
  }
}

/** Refuses with a 409 when `query` already counts `max`. Only holds under a lock that keeps others from adding. */
async function requireRoom(sql: Sql, query: string, id: number, max: number, refusal: string): Promise<void> {
  const [row] = await sql<{ count: number }>(query, [id]);
  if (row!.count >= max) throw conflict(refusal);
}

async function isMember(sql: Sql, boardId: number, userId: number): Promise<boolean> {
  const [member] = await sql('SELECT 1 FROM members WHERE board_id = $1 AND user_id = $2', [boardId, userId]);
  return member !== undefined;
}

/** A board that is not there and a board of others look the same: 404. */
async function requireMember(sql: Sql, boardId: number, userId: number): Promise<void> {
  if (!(await isMember(sql, boardId, userId))) throw notFound();
}

async function requireAssignable(sql: Sql, boardId: number, userId: number): Promise<void> {
  if (!(await isMember(sql, boardId, userId))) throw badInput('The assignee is not a member of this board');
}

async function requireOwner(sql: Sql, boardId: number, userId: number, refusal: string): Promise<void> {
  if ((await ownerOf(sql, boardId)) !== userId) throw forbidden(refusal);
}

async function ownerOf(sql: Sql, boardId: number): Promise<number> {
  const [board] = await sql<{ owner_id: number }>('SELECT owner_id FROM boards WHERE id = $1', [boardId]);
  return board!.owner_id;
}
