import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { changingBoard, parseId } from "./access.js";
import { HttpError } from "./errors.js";
import { description, fields, requiredText } from "./input.js";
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

// Nothing can give a Card a due date or an Assignee yet.
const CARD_COLUMNS = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  NULL AS "dueDate", NULL AS "assigneeId", cards.position`;

/** Every Card on a Board, in order within its List. */
export async function cardsOf(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<Card>(
    `SELECT ${CARD_COLUMNS} FROM cards JOIN lists ON lists.id = cards.list_id
      WHERE lists.board_id = $1 ORDER BY cards.position`,
    [boardId],
  );
  return rows;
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
    const card = await changingBoard(pool, boardId, userId, listNotFound, async (client) => {
      await currentList(client, listId);
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (list_id, title, description, position)
         SELECT $1, $2, $3, count(*) FROM cards WHERE list_id = $1
         RETURNING ${CARD_COLUMNS}`,
        [listId, title, text],
      );
      return rows[0];
    });
    return reply.code(201).send(card);
  });

  app.patch<CardRequest>("/api/cards/:id", async (request) => {
    const { userId, boardId, cardId } = await requireCard(request, pool, sessionStore);
    const body = fields(request.body);
    if (body.title === undefined && body.description === undefined) {
      throw new HttpError(400, "Give a title or a description");
    }
    const title = body.title === undefined ? null : requiredText(body.title, "Title");
    const text = body.description === undefined ? null : description(body.description);
    return changingBoard(pool, boardId, userId, cardNotFound, async (client) => {
      const { rows } = await client.query<Card>(
        `UPDATE cards SET title = coalesce($2, title), description = coalesce($3, description)
          WHERE id = $1 RETURNING ${CARD_COLUMNS}`,
        [cardId, title, text],
      );
      // Deleted since we looked.
      if (!rows[0]) throw cardNotFound();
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
      await client.query("UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2", [
        gone.listId,
        gone.position,
      ]);
    });
    return reply.code(204).send();
  });
}
