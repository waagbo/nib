import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { changingBoard, parseId } from "./access.js";
import { HttpError } from "./errors.js";
import { assignee, assigneeNotAMember, description, destination, dueDate, fields, position, requiredText } from "./input.js";
import { currentList, listNotFound, requireList, type ListRequest } from "./lists.js";
import type { SessionStore } from "./sessions.js";

type CardRequest = { Params: { id: string } };

interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

// The date leaves the database as text: pg would make it a moment in the server's timezone.
const CARD_COLUMNS = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') AS "dueDate", cards.assignee_id AS "assigneeId", cards.position`;

/** Every Card on a Board, in order within its List. */
export async function cardsOf(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<Card>(
    `SELECT ${CARD_COLUMNS} FROM cards JOIN lists ON lists.id = cards.list_id
      WHERE lists.board_id = $1 ORDER BY cards.position`,
    [boardId],
  );
  return rows;
}

/** Throws 400 unless the User is a Member of the Board. Only for use while changing the Board. */
async function requireAssignable(client: pg.PoolClient, boardId: number, userId: number) {
  const { rowCount } = await client.query("SELECT FROM board_members WHERE board_id = $1 AND user_id = $2", [
    boardId,
    userId,
  ]);
  if (!rowCount) throw assigneeNotAMember();
}

/** Leaves a User's Cards on a Board without an Assignee. Only for use while changing the Board. */
export async function unassignCards(client: pg.PoolClient, boardId: number, userId: number) {
  await client.query(
    `UPDATE cards SET assignee_id = NULL FROM lists
      WHERE lists.id = cards.list_id AND lists.board_id = $1 AND cards.assignee_id = $2`,
    [boardId, userId],
  );
}

/** Moves up the Cards below a place that a Card has left. */
async function closeGap(client: pg.PoolClient, listId: number, position: number) {
  await client.query("UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2", [listId, position]);
}

// A non-Member gets the same answer as for a Card that was never there.
const cardNotFound = () => new HttpError(404, "That card is no longer available");

/** The Card named in the URL, for a logged-in Member of its Board. Throws 401 or 404 otherwise. */
async function requireCard(request: FastifyRequest<CardRequest>, pool: pg.Pool, sessionStore: SessionStore) {
  const user = await sessionStore.requireUser(request);
  const id = parseId(request.params.id);
  if (id === undefined) throw cardNotFound();
  const { rows } = await pool.query<{ boardId: number }>(
    `SELECT lists.board_id AS "boardId" FROM cards
       JOIN lists ON lists.id = cards.list_id
       JOIN board_members ON board_members.board_id = lists.board_id
      WHERE cards.id = $1 AND board_members.user_id = $2`,
    [id, user.id],
  );
  if (!rows[0]) throw cardNotFound();
  return { userId: user.id, boardId: rows[0].boardId, cardId: id };
}

export function cardRoutes(app: FastifyInstance, pool: pg.Pool, sessionStore: SessionStore) {
  app.post<ListRequest>("/api/lists/:id/cards", async (request, reply) => {
    const { userId, boardId, listId } = await requireList(request, pool, sessionStore);
    const body = fields(request.body);
    const title = requiredText(body.title, "Title");
    const text = body.description === undefined ? "" : description(body.description);
    const due = body.dueDate === undefined ? null : dueDate(body.dueDate);
    const assigneeId = body.assigneeId === undefined ? null : assignee(body.assigneeId);
    const card = await changingBoard(pool, boardId, userId, listNotFound, async (client) => {
      await currentList(client, listId);
      if (assigneeId !== null) await requireAssignable(client, boardId, assigneeId);
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
         SELECT $1, $2, $3, $4, $5, count(*) FROM cards WHERE list_id = $1
         RETURNING ${CARD_COLUMNS}`,
        [listId, title, text, due, assigneeId],
      );
      return rows[0];
    });
    return reply.code(201).send(card);
  });

  app.patch<CardRequest>("/api/cards/:id", async (request) => {
    const { userId, boardId, cardId } = await requireCard(request, pool, sessionStore);
    const body = fields(request.body);
    if ([body.title, body.description, body.dueDate, body.assigneeId].every((value) => value === undefined)) {
      throw new HttpError(400, "Give a title, a description, a due date or an Assignee");
    }
    const title = body.title === undefined ? null : requiredText(body.title, "Title");
    const text = body.description === undefined ? null : description(body.description);
    // null clears the due date or the Assignee, so whether each was given is passed separately.
    const due = body.dueDate === undefined ? undefined : dueDate(body.dueDate);
    const assigneeId = body.assigneeId === undefined ? undefined : assignee(body.assigneeId);
    return changingBoard(pool, boardId, userId, cardNotFound, async (client) => {
      if (assigneeId != null) await requireAssignable(client, boardId, assigneeId);
      const { rows } = await client.query<Card>(
        `UPDATE cards SET title = coalesce($2, title), description = coalesce($3, description),
           due_date = CASE WHEN $4 THEN $5::date ELSE due_date END,
           assignee_id = CASE WHEN $6 THEN $7::integer ELSE assignee_id END
          WHERE id = $1 RETURNING ${CARD_COLUMNS}`,
        [cardId, title, text, due !== undefined, due ?? null, assigneeId !== undefined, assigneeId ?? null],
      );
      // Deleted since we looked.
      if (!rows[0]) throw cardNotFound();
      return rows[0];
    });
  });

  app.post<CardRequest>("/api/cards/:id/move", async (request) => {
    const { userId, boardId, cardId } = await requireCard(request, pool, sessionStore);
    const body = fields(request.body);
    const listId = destination(body.listId);
    const wanted = position(body.position);
    return changingBoard(pool, boardId, userId, cardNotFound, async (client) => {
      const { rows: found } = await client.query<{ listId: number; position: number }>(
        'SELECT list_id AS "listId", position FROM cards WHERE id = $1',
        [cardId],
      );
      const from = found[0];
      // Deleted since we looked.
      if (!from) throw cardNotFound();
      const { rows: target } = await client.query<{ boardId: number }>(
        'SELECT board_id AS "boardId" FROM lists WHERE id = $1',
        [listId],
      );
      if (!target[0]) throw listNotFound();
      if (target[0].boardId !== boardId) throw new HttpError(400, "A card can only move to a list on its own board");
      const { rows: counted } = await client.query<{ others: number }>(
        "SELECT count(*)::integer AS others FROM cards WHERE list_id = $1 AND id <> $2",
        [listId, cardId],
      );
      const to = Math.min(wanted, counted[0]!.others);
      // Close the gap it leaves, then open one where it goes. Positions may clash until the end.
      await closeGap(client, from.listId, from.position);
      await client.query(
        "UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3",
        [listId, to, cardId],
      );
      const { rows } = await client.query<Card>(
        `UPDATE cards SET list_id = $2, position = $3 WHERE id = $1 RETURNING ${CARD_COLUMNS}`,
        [cardId, listId, to],
      );
      return rows[0];
    });
  });

  app.delete<CardRequest>("/api/cards/:id", async (request, reply) => {
    const { userId, boardId, cardId } = await requireCard(request, pool, sessionStore);
    await changingBoard(pool, boardId, userId, cardNotFound, async (client) => {
      const { rows } = await client.query<{ listId: number; position: number }>(
        'DELETE FROM cards WHERE id = $1 RETURNING list_id AS "listId", position',
        [cardId],
      );
      const gone = rows[0];
      if (!gone) throw cardNotFound();
      await closeGap(client, gone.listId, gone.position);
    });
    return reply.code(204).send();
  });
}
