import type { FastifyInstance } from "fastify";
import { memberBoard, memberList } from "../access.js";
import type { Database } from "../db.js";
import { invalid } from "../errors.js";
import { listIds, placed, renumber } from "../order.js";
import * as valid from "../validate.js";
import { userAndId } from "./context.js";

export function listRoutes(app: FastifyInstance, db: Database) {
  app.post("/api/boards/:id/lists", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    const list = await db.transaction(async (query) => {
      await memberBoard(query, id, user.id, true);
      const name = valid.name(valid.bodyOf(request.body).name);
      const [list] = await query(
        `INSERT INTO lists (board_id, name, position)
         SELECT $1, $2, count(*) FROM lists WHERE board_id = $1 RETURNING id, name, position`,
        [id, name],
      );
      return list;
    });
    return reply.code(201).send(list);
  });

  app.patch("/api/lists/:id", async (request) => {
    const { user, id } = await userAndId(db, request);
    return db.transaction(async (query) => {
      const { boardId } = await memberList(query, id, user.id);
      const body = valid.bodyOf(request.body);
      if (body.name === undefined && body.position === undefined) throw invalid("Nothing to change");
      if (body.name !== undefined) {
        await query("UPDATE lists SET name = $2 WHERE id = $1", [id, valid.name(body.name)]);
      }
      if (body.position !== undefined) {
        await renumber(query, "lists", placed(await listIds(query, boardId), id, valid.position(body.position)));
      }
      const [list] = await query("SELECT id, name, position FROM lists WHERE id = $1", [id]);
      return list;
    });
  });

  app.delete("/api/lists/:id", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    await db.transaction(async (query) => {
      const { boardId } = await memberList(query, id, user.id);
      await query("DELETE FROM lists WHERE id = $1", [id]);
      await renumber(query, "lists", await listIds(query, boardId));
    });
    return reply.code(204).send();
  });
}
