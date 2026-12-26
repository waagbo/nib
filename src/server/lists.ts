import type { FastifyInstance } from "fastify";
import type pg from "pg";
import type { List } from "../shared/types.js";
import { onBoard } from "./access.js";
import { requireLogin } from "./auth.js";
import { line, object } from "./input.js";
import { closeGaps, end, place, position } from "./order.js";

type Params = { id: string };

export function listRoutes(app: FastifyInstance, pool: pg.Pool) {
  const preHandler = requireLogin(pool);

  app.post<{ Params: Params }>("/api/boards/:id/lists", { preHandler }, async (request, reply) => {
    const list = await onBoard(pool, request.user.id, "board", request.params.id, async ({ tx, board }) => {
      const name = line(object(request.body).name, "Name", 100);
      const { rows } = await tx.query<List>(
        "insert into lists (board_id, name, position) values ($1, $2, $3) returning id, name, position",
        [board.id, name, await end(tx, "lists", board.id)],
      );
      return rows[0];
    });
    return reply.code(201).send(list);
  });

  app.patch<{ Params: Params }>("/api/lists/:id", { preHandler }, (request) =>
    onBoard(pool, request.user.id, "list", request.params.id, async ({ tx, board, id }) => {
      const body = object(request.body);
      if (body.name !== undefined) {
        await tx.query("update lists set name = $1 where id = $2", [line(body.name, "Name", 100), id]);
      }
      if (body.position !== undefined) await place(tx, "lists", board.id, id, position(body.position));
      return (await tx.query<List>("select id, name, position from lists where id = $1", [id])).rows[0];
    }),
  );

  app.delete<{ Params: Params }>("/api/lists/:id", { preHandler }, async (request, reply) => {
    await onBoard(pool, request.user.id, "list", request.params.id, async ({ tx, board, id }) => {
      await tx.query("delete from lists where id = $1", [id]);
      await closeGaps(tx, "lists", board.id);
    });
    return reply.code(204).send();
  });
}
