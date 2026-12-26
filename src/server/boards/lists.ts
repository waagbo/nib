import type { FastifyInstance } from "fastify";
import type { List } from "../../shared/types.js";
import { requireSession } from "../accounts/sessions.js";
import { listColumns } from "../columns.js";
import type { Database } from "../db.js";
import { body, text } from "../schema.js";
import { requireMember } from "./access.js";

export function listRoutes(app: FastifyInstance, database: Database): void {
  const onRequest = requireSession(database);

  app.post<{ Params: { id: string }; Body: { name: string } }>(
    "/api/boards/:id/lists",
    { onRequest, schema: body(["name"], { name: text }) },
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
}
