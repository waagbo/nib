import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { boardNotFound, parseId, requireBoard, type BoardRequest } from "./access.js";
import { transaction } from "./db.js";
import { HttpError } from "./errors.js";
import { fields, position, requiredText } from "./input.js";
import type { SessionStore } from "./sessions.js";

interface List {
  id: number;
  name: string;
  position: number;
}

type ListRequest = { Params: { id: string } };

const LIST_COLUMNS = "id, name, position";

/** A Board's Lists as they appear on it, in order. */
export async function listsOf(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<List>(`SELECT ${LIST_COLUMNS} FROM lists WHERE board_id = $1 ORDER BY position`, [
    boardId,
  ]);
  // Nothing can add a Card yet.
  return rows.map((list) => ({ ...list, cards: [] }));
}

// A non-Member gets the same answer as for a List that was never there.
const listNotFound = () => new HttpError(404, "That list is no longer available");

export function listRoutes(app: FastifyInstance, pool: pg.Pool, sessionStore: SessionStore) {
  /**
   * Runs `work` as the only change to the order of this Board's Lists, for a User who is still a Member.
   * Everything that sets positions goes through here, which is what keeps them contiguous.
   */
  function changingLists<T>(
    boardId: number,
    userId: number,
    notFound: () => HttpError,
    work: (client: pg.PoolClient) => Promise<T>,
  ) {
    return transaction(pool, async (client) => {
      // Changes to one Board's Lists take turns here.
      await client.query("SELECT FROM boards WHERE id = $1 FOR NO KEY UPDATE", [boardId]);
      // The Board may be gone or the User removed since we looked. The lock holds off a removal.
      const { rowCount } = await client.query(
        "SELECT FROM board_members WHERE board_id = $1 AND user_id = $2 FOR KEY SHARE",
        [boardId, userId],
      );
      if (!rowCount) throw notFound();
      return work(client);
    });
  }

  /** The List named in the URL, for a logged-in Member of its Board. Throws 401 or 404 otherwise. */
  async function requireList(request: FastifyRequest<ListRequest>) {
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
  async function currentList(client: pg.PoolClient, listId: number) {
    const { rows } = await client.query<List>(`SELECT ${LIST_COLUMNS} FROM lists WHERE id = $1`, [listId]);
    if (!rows[0]) throw listNotFound();
    return rows[0];
  }

  app.post<BoardRequest>("/api/boards/:id/lists", async (request, reply) => {
    const { user, board } = await requireBoard(request, pool, sessionStore);
    const name = requiredText(fields(request.body).name, "Name");
    const list = await changingLists(board.id, user.id, boardNotFound, async (client) => {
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
    const { userId, boardId, listId } = await requireList(request);
    const body = fields(request.body);
    if (body.name === undefined && body.position === undefined) {
      throw new HttpError(400, "Give a name or a position");
    }
    const name = body.name === undefined ? undefined : requiredText(body.name, "Name");
    const wanted = body.position === undefined ? undefined : position(body.position);

    return changingLists(boardId, userId, listNotFound, async (client) => {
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
    const { userId, boardId, listId } = await requireList(request);
    await changingLists(boardId, userId, listNotFound, async (client) => {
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
