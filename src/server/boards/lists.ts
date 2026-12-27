import type { FastifyInstance } from "fastify";
import type { List } from "../../shared/types.js";
import { requireSession } from "../accounts/sessions.js";
import { listColumns } from "../columns.js";
import type { Database, Queryable } from "../db.js";
import { HttpError } from "../errors.js";
import { body, text } from "../schema.js";
import { requireAccess, requireMember } from "./access.js";

export function listRoutes(app: FastifyInstance, database: Database): void {
  const onRequest = requireSession(database);
  const forList = [onRequest, requireAccess(database, "list")];

  app.post<{ Params: { id: string }; Body: { name: string } }>(
    "/api/boards/:id/lists",
    { onRequest: [onRequest, requireAccess(database, "board")], schema: body(["name"], { name: text }) },
    async (request, reply) => {
      const list = await database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "board", request.params.id, { lock: true });
        const result = await db.query<List>(
          `INSERT INTO lists (board_id, name, position)
           VALUES ($1, $2, (SELECT count(*) FROM lists WHERE board_id = $1))
           RETURNING ${listColumns}`,
          [boardId, request.body.name.trim()],
        );
        return result.rows[0]!;
      });
      return reply.code(201).send(list);
    },
  );

  app.patch<{ Params: { id: string }; Body: { name?: string; position?: number } }>(
    "/api/lists/:id",
    { onRequest: forList, schema: body([], { name: text, position: { type: "integer", minimum: 0 } }) },
    (request) =>
      database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "list", request.params.id, { lock: true });
        const { name, position } = request.body;
        if (name === undefined && position === undefined) throw new HttpError(400, "name or position is required");
        const listId = Number(request.params.id);
        if (position !== undefined) await moveList(db, boardId, listId, position);
        const result = await db.query<List>(
          `UPDATE lists SET name = coalesce($1, name) WHERE id = $2 RETURNING ${listColumns}`,
          [name?.trim() ?? null, listId],
        );
        return result.rows[0]!;
      }),
  );

  app.delete<{ Params: { id: string } }>("/api/lists/:id", { onRequest: forList }, async (request, reply) => {
    await database.transaction(async (db) => {
      const boardId = await requireMember(db, request.user.id, "list", request.params.id, { lock: true });
      // Takes its cards with it.
      const gone = await db.query<{ position: number }>("DELETE FROM lists WHERE id = $1 RETURNING position", [
        Number(request.params.id),
      ]);
      await db.query("UPDATE lists SET position = position - 1 WHERE board_id = $1 AND position > $2", [
        boardId,
        gone.rows[0]!.position,
      ]);
    });
    return reply.code(204).send();
  });
}

/** Call with the board locked. */
async function moveList(db: Queryable, boardId: number, listId: number, position: number): Promise<void> {
  // Where it goes, among the other lists.
  const others = await db.query<{ count: number }>(
    "SELECT count(*)::integer AS count FROM lists WHERE board_id = $1 AND id <> $2",
    [boardId, listId],
  );
  const to = Math.min(position, others.rows[0]!.count);
  // Number the others from 0, leaving the place free.
  await db.query(
    `UPDATE lists SET position = other.place + (other.place >= $3)::integer
     FROM (SELECT id, (row_number() OVER (ORDER BY position))::integer - 1 AS place
           FROM lists WHERE board_id = $1 AND id <> $2) AS other
     WHERE lists.id = other.id`,
    [boardId, listId, to],
  );
  await db.query("UPDATE lists SET position = $1 WHERE id = $2", [to, listId]);
}
