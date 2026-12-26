import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { boardColumns, boardNotFound, requireMember, requireOwner, type Board } from "./access.js";
import { textField } from "./input.js";
import { requireUser, type User } from "./sessions.js";

type ById = { Params: { id: string } };

const nameField = (body: unknown) => textField(body, "name", { max: 100, trim: true });

export function boardRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.get("/api/boards", async (request) => {
    const user = await requireUser(pool, request);
    const { rows } = await pool.query<Board>(
      `SELECT ${boardColumns}
       FROM boards JOIN board_members ON board_members.board_id = boards.id
       WHERE board_members.user_id = $1
       ORDER BY boards.id`,
      [user.id],
    );
    return rows;
  });

  app.post("/api/boards", async (request, reply) => {
    const user = await requireUser(pool, request);
    const name = nameField(request.body);
    // One statement, so there is never a Board whose Owner is not a Member.
    const { rows } = await pool.query<Board>(
      `WITH board AS (
         INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING id, name, owner_id
       ), membership AS (
         INSERT INTO board_members (board_id, user_id) SELECT id, owner_id FROM board
       )
       SELECT id, name, owner_id AS "ownerId" FROM board`,
      [name, user.id],
    );
    return reply.code(201).send(rows[0]);
  });

  app.get<ById>("/api/boards/:id", async (request) => {
    const user = await requireUser(pool, request);
    const board = await requireMember(pool, user, request.params.id);
    const { rows: members } = await pool.query<User>(
      `SELECT users.id, users.name, users.email
       FROM board_members JOIN users ON users.id = board_members.user_id
       WHERE board_members.board_id = $1
       ORDER BY lower(users.name), users.id`,
      [board.id],
    );
    // Nothing can add a List yet.
    return { ...board, members, lists: [] };
  });

  app.patch<ById>("/api/boards/:id", async (request) => {
    const user = await requireUser(pool, request);
    const board = await requireMember(pool, user, request.params.id);
    const { rows } = await pool.query<Board>(
      `UPDATE boards SET name = $1 WHERE id = $2 RETURNING ${boardColumns}`,
      [nameField(request.body), board.id],
    );
    // The Owner may have deleted it since we looked.
    if (!rows[0]) throw boardNotFound();
    return rows[0];
  });

  app.delete<ById>("/api/boards/:id", async (request, reply) => {
    const user = await requireUser(pool, request);
    const board = await requireOwner(pool, user, request.params.id);
    await pool.query("DELETE FROM boards WHERE id = $1", [board.id]);
    return reply.code(204).send();
  });
}
