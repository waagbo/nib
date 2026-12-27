import type { FastifyInstance } from "fastify";
import { memberNotFound } from "../../shared/errors.js";
import type { User } from "../../shared/types.js";
import { email } from "../accounts/routes.js";
import { requireSession } from "../accounts/sessions.js";
import { userColumns } from "../columns.js";
import type { Database } from "../db.js";
import { HttpError } from "../errors.js";
import { body } from "../schema.js";
import { parseId, requireAccess, requireMember } from "./access.js";

export function memberRoutes(app: FastifyInstance, database: Database): void {
  const forOwner = [requireSession(database), requireAccess(database, "board", { owner: true })];
  const locked = { lock: true, owner: true };

  app.post<{ Params: { id: string }; Body: { email: string } }>(
    "/api/boards/:id/members",
    { onRequest: forOwner, schema: body(["email"], { email }) },
    async (request, reply) => {
      const user = await database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "board", request.params.id, locked);
        const found = await db.query<User>(`SELECT ${userColumns} FROM users WHERE lower(email) = lower($1)`, [
          request.body.email.trim(),
        ]);
        const user = found.rows[0];
        if (!user) throw new HttpError(400, "There is no account with that email");
        const added = await db.query(
          "INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
          [boardId, user.id],
        );
        if (!added.rowCount) throw new HttpError(409, "That user is already a member of this board");
        return user;
      });
      return reply.code(201).send(user);
    },
  );

  app.delete<{ Params: { id: string; userId: string } }>(
    "/api/boards/:id/members/:userId",
    { onRequest: forOwner },
    async (request, reply) => {
      await database.transaction(async (db) => {
        // Holding the board, so that no card is given to them meanwhile.
        const boardId = await requireMember(db, request.user.id, "board", request.params.id, locked);
        const userId = parseId(request.params.userId);
        // The one who asks is the owner.
        if (userId === request.user.id) throw new HttpError(400, "The owner cannot be removed");
        if (userId === undefined) throw new HttpError(404, memberNotFound);
        const removed = await db.query("DELETE FROM board_members WHERE board_id = $1 AND user_id = $2", [
          boardId,
          userId,
        ]);
        if (!removed.rowCount) throw new HttpError(404, memberNotFound);
        await db.query(
          `UPDATE cards SET assignee_id = NULL
           WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
          [boardId, userId],
        );
      });
      return reply.code(204).send();
    },
  );
}
