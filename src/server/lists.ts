import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { boardNotFound, changingBoard, parseId, requireBoard, type BoardRequest } from "./access.js";
import { cardsOf } from "./cards.js";
import { HttpError } from "./errors.js";
import { fields, position, requiredText } from "./input.js";
import type { SessionStore } from "./sessions.js";

interface List {
  id: number;
  name: string;
  position: number;
}

export type ListRequest = { Params: { id: string } };

const LIST_COLUMNS = "id, name, position";

/** A Board's Lists as they appear on it, in order, each with its Cards. */
export async function listsOf(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<List>(`SELECT ${LIST_COLUMNS} FROM lists WHERE board_id = $1 ORDER BY position`, [
    boardId,
  ]);
  const cards = await cardsOf(pool, boardId);
  return rows.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) }));
}

// A non-Member gets the same answer as for a List that was never there.
export const listNotFound = () => new HttpError(404, "That list is no longer available");

/** The List named in the URL, for a logged-in Member of its Board. Throws 401 or 404 otherwise. */
export async function requireList(request: FastifyRequest<ListRequest>, pool: pg.Pool, sessionStore: SessionStore) {
  const user = await sessionStore.requireUser(request);
  const id = parseId(request.params.id);
  if (id === undefined) throw listNotFound();
  const { rows } = await pool.query<{ boardId: number }>(
    `SELECT lists.board_id AS "boardId" FROM lists JOIN board_members USING (board_id)
      WHERE lists.id = $1 AND board_members.user_id = $2`,
    [id, user.id],
  );
  if (!rows[0]) throw listNotFound();
  return { userId: user.id, boardId: rows[0].boardId, listId: id };
}

/** The List as it is now that changes are taking turns. */
export async function currentList(client: pg.PoolClient, listId: number) {
  const { rows } = await client.query<List>(`SELECT ${LIST_COLUMNS} FROM lists WHERE id = $1`, [listId]);
  if (!rows[0]) throw listNotFound();
  return rows[0];
}

export function listRoutes(app: FastifyInstance, pool: pg.Pool, sessionStore: SessionStore) {
  app.post<BoardRequest>("/api/boards/:id/lists", async (request, reply) => {
    const { user, board } = await requireBoard(request, pool, sessionStore);
    const name = requiredText(fields(request.body).name, "Name");
    const list = await changingBoard(pool, board.id, user.id, boardNotFound, async (client) => {
      const { rows } = await client.query<List>(
        `INSERT INTO lists (board_id, name, position)
         SELECT $1, $2, count(*) FROM lists WHERE board_id = $1
         RETURNING ${LIST_COLUMNS}`,
        [board.id, name],
      );
      return rows[0];
    });
    return reply.code(201).send(list);
  });

  app.patch<ListRequest>("/api/lists/:id", async (request) => {
    const { userId, boardId, listId } = await requireList(request, pool, sessionStore);
    const body = fields(request.body);
    if (body.name === undefined && body.position === undefined) {
      throw new HttpError(400, "Give a name or a position");
    }
    const name = body.name === undefined ? undefined : requiredText(body.name, "Name");
    const wanted = body.position === undefined ? undefined : position(body.position);

    return changingBoard(pool, boardId, userId, listNotFound, async (client) => {
      const list = await currentList(client, listId);
      let to = list.position;
      if (wanted !== undefined) {
        const { rows } = await client.query<{ last: number }>(
          "SELECT count(*)::integer - 1 AS last FROM lists WHERE board_id = $1",
          [boardId],
        );
        to = Math.min(wanted, rows[0]!.last);
        // The Lists between the old place and the new one step towards the old one.
        await client.query(
          `UPDATE lists SET position = position + CASE WHEN $3::integer > $2 THEN -1 ELSE 1 END
            WHERE board_id = $1 AND id <> $4 AND position BETWEEN least($2::integer, $3) AND greatest($2::integer, $3)`,
          [boardId, list.position, to, listId],
        );
      }
      const { rows } = await client.query<List>(
        `UPDATE lists SET name = coalesce($2, name), position = $3 WHERE id = $1 RETURNING ${LIST_COLUMNS}`,
        [listId, name ?? null, to],
      );
      return rows[0];
    });
  });

  app.delete<ListRequest>("/api/lists/:id", async (request, reply) => {
    const { userId, boardId, listId } = await requireList(request, pool, sessionStore);
    await changingBoard(pool, boardId, userId, listNotFound, async (client) => {
      const list = await currentList(client, listId);
      await client.query("DELETE FROM lists WHERE id = $1", [listId]);
      await client.query("UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2", [
        boardId,
        list.position,
      ]);
    });
    return reply.code(204).send();
  });
}
