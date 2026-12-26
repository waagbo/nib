import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { boardColumns, boardNotFound, boardsOf, idFrom, requireMember, requireOwner, type Board } from "./access.js";
import { cardsOn, unassign } from "./cards.js";
import { transaction } from "./database.js";
import { HttpError } from "./errors.js";
import { emailField, nameField } from "./input.js";
import { listsOf } from "./lists.js";
import { lockListOrder } from "./ordering.js";
import { requireUser, type User } from "./sessions.js";

type ById = { Params: { id: string } };

export function boardRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.get("/api/boards", async (request) => boardsOf(pool, await requireUser(pool, request)));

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
       SELECT ${boardColumns} FROM board AS boards`,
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
    const lists = await listsOf(pool, board.id);
    const cards = await cardsOn(pool, board.id);
    return {
      ...board,
      members,
      lists: lists.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) })),
    };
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

  app.post<ById>("/api/boards/:id/members", async (request, reply) => {
    const user = await requireUser(pool, request);
    const board = await requireOwner(pool, user, request.params.id);
    const { rows } = await pool.query<User>("SELECT id, name, email FROM users WHERE lower(email) = lower($1)", [
      emailField(request.body),
    ]);
    const invited = rows[0];
    if (!invited) throw new HttpError(404, "Nobody has signed up with that email. Ask them to sign up first.");
    const { rowCount } = await pool
      .query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [board.id, invited.id])
      .catch((error: { code?: string }) => {
        // A foreign key violation: the Owner deleted the Board since we looked.
        throw error.code === "23503" ? boardNotFound() : error;
      });
    if (!rowCount) throw new HttpError(409, "They are already a member of this board");
    return reply.code(201).send(invited);
  });

  // The Owner removes others; anyone else can only remove themselves, which is leaving.
  app.delete<{ Params: { id: string; userId: string } }>("/api/boards/:id/members/:userId", async (request, reply) => {
    const user = await requireUser(pool, request);
    const userId = idFrom(request.params.userId);
    const requireAccess = userId === user.id ? requireMember : requireOwner;
    const board = await requireAccess(pool, user, request.params.id);
    if (userId === board.ownerId) throw new HttpError(400, "The owner cannot leave the board");
    const notMember = () => new HttpError(404, "They are not a member of this board");
    if (userId === undefined) throw notMember();
    // Together, so that no Card is ever left assigned to someone without access.
    await transaction(pool, async (client) => {
      // Locks are taken in the order Board, membership, Lists. Deleting the Board starts with the Board,
      // and adding an assigned Card takes the membership before its List.
      await lockListOrder(client, board.id);
      const { rowCount } = await client.query("DELETE FROM board_members WHERE board_id = $1 AND user_id = $2", [board.id, userId]);
      if (!rowCount) throw notMember();
      await unassign(client, board.id, userId);
    });
    return reply.code(204).send();
  });
}
