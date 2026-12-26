import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { boardNotFound, listNotFound, requireListMember, requireMember } from "./access.js";
import { transaction } from "./database.js";
import { field, nameField, positionField } from "./input.js";
import { listOrder, lockForAppend, moveTo, remove } from "./ordering.js";
import { requireUser } from "./sessions.js";

export interface List {
  id: number;
  name: string;
  position: number;
}

type ById = { Params: { id: string } };

/** A List's columns, in the shape the API answers with. */
const listColumns = "id, name, position";

export async function listsOf(pool: pg.Pool, boardId: number): Promise<List[]> {
  const { rows } = await pool.query<List>(`SELECT ${listColumns} FROM lists WHERE board_id = $1 ORDER BY position`, [boardId]);
  return rows;
}

export function listRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post<ById>("/api/boards/:id/lists", async (request, reply) => {
    const user = await requireUser(pool, request);
    const board = await requireMember(pool, user, request.params.id);
    const name = nameField(request.body);
    const list = await transaction(pool, async (client) => {
      const position = await lockForAppend(client, listOrder, board.id);
      // The Owner may have deleted the Board since we looked.
      if (position === undefined) throw boardNotFound();
      const { rows } = await client.query<List>(
        `INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING ${listColumns}`,
        [board.id, name, position],
      );
      return rows[0]!;
    });
    return reply.code(201).send(list);
  });

  app.patch<ById>("/api/lists/:id", async (request) => {
    const user = await requireUser(pool, request);
    const list = await requireListMember(pool, user, request.params.id);
    // Read everything before changing anything. A request with nothing to change lacks a name.
    const position = field(request.body, "position") === undefined ? undefined : positionField(request.body);
    const name = position === undefined || field(request.body, "name") !== undefined ? nameField(request.body) : undefined;
    return transaction(pool, async (client) => {
      if (position !== undefined && !(await moveTo(client, listOrder, list.boardId, list.id, position))) {
        throw listNotFound();
      }
      // With no name to set, this only reads the List.
      const { rows } = await client.query<List>(
        `UPDATE lists SET name = coalesce($1, name) WHERE id = $2 RETURNING ${listColumns}`,
        [name ?? null, list.id],
      );
      // Another Member may have deleted it since we looked.
      if (!rows[0]) throw listNotFound();
      return rows[0];
    });
  });

  app.delete<ById>("/api/lists/:id", async (request, reply) => {
    const user = await requireUser(pool, request);
    const list = await requireListMember(pool, user, request.params.id);
    await transaction(pool, async (client) => {
      if (!(await remove(client, listOrder, list.boardId, list.id))) throw listNotFound();
    });
    return reply.code(204).send();
  });
}
