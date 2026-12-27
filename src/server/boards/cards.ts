import type { FastifyInstance } from "fastify";
import type { Card, MoveCardBody } from "../../shared/types.js";
import { requireSession } from "../accounts/sessions.js";
import { cardColumns } from "../columns.js";
import type { Database, Queryable } from "../db.js";
import { HttpError } from "../errors.js";
import { body, text } from "../schema.js";
import { requireAccess, requireMember } from "./access.js";

interface NewCard {
  title: string;
  description?: string;
  dueDate?: string | null;
  assigneeId?: number | null;
}

/** What a request may say about a card. */
const fields = {
  title: text,
  description: { type: "string" },
  dueDate: { type: ["string", "null"], format: "date" },
  assigneeId: { type: ["integer", "null"] },
};
const columns: Record<keyof NewCard, string> = {
  title: "title",
  description: "description",
  dueDate: "due_date",
  assigneeId: "assignee_id",
};

export function cardRoutes(app: FastifyInstance, database: Database): void {
  const onRequest = requireSession(database);

  app.post<{ Params: { id: string }; Body: NewCard }>(
    "/api/lists/:id/cards",
    {
      onRequest: [onRequest, requireAccess(database, "list")],
      schema: body(["title"], fields),
    },
    async (request, reply) => {
      const { title, description = "", dueDate = null, assigneeId = null } = request.body;
      const card = await database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "list", request.params.id, { lock: true });
        if (assigneeId !== null) await requireAssignee(db, boardId, assigneeId);
        const result = await db.query<Card>(
          `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
           VALUES ($1, $2, $3, $4, $5, (SELECT count(*) FROM cards WHERE list_id = $1))
           RETURNING ${cardColumns}`,
          [Number(request.params.id), title.trim(), description, dueDate, assigneeId],
        );
        return result.rows[0]!;
      });
      return reply.code(201).send(card);
    },
  );

  app.patch<{ Params: { id: string }; Body: Partial<NewCard> }>(
    "/api/cards/:id",
    { onRequest: [onRequest, requireAccess(database, "card")], schema: body([], fields) },
    (request) =>
      database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "card", request.params.id, { lock: true });
        // Only the fields that were sent change, so another's save of the rest stays.
        const sent = (Object.keys(columns) as (keyof NewCard)[]).filter((field) => request.body[field] !== undefined);
        if (sent.length === 0) throw new HttpError(400, "title, description, dueDate or assigneeId is required");
        if (typeof request.body.assigneeId === "number") await requireAssignee(db, boardId, request.body.assigneeId);
        const values = sent.map((field) => (field === "title" ? request.body.title!.trim() : request.body[field]));
        const result = await db.query<Card>(
          `UPDATE cards SET ${sent.map((field, i) => `${columns[field]} = $${i + 2}`).join(", ")}
           WHERE id = $1 RETURNING ${cardColumns}`,
          [Number(request.params.id), ...values],
        );
        return result.rows[0]!;
      }),
  );

  app.delete<{ Params: { id: string } }>(
    "/api/cards/:id",
    { onRequest: [onRequest, requireAccess(database, "card")] },
    async (request, reply) => {
      await database.transaction(async (db) => {
        await requireMember(db, request.user.id, "card", request.params.id, { lock: true });
        const gone = await db.query<{ listId: number; position: number }>(
          `DELETE FROM cards WHERE id = $1 RETURNING list_id AS "listId", position`,
          [Number(request.params.id)],
        );
        const { listId, position } = gone.rows[0]!;
        await db.query("UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2", [
          listId,
          position,
        ]);
      });
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string }; Body: MoveCardBody }>(
    "/api/cards/:id/move",
    {
      onRequest: [onRequest, requireAccess(database, "card")],
      schema: body(["listId", "position"], {
        listId: { type: "integer" },
        position: { type: "integer", minimum: 0 },
      }),
    },
    (request) =>
      database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "card", request.params.id, { lock: true });
        const { listId, position } = request.body;
        return moveCard(db, boardId, Number(request.params.id), listId, position);
      }),
  );
}

async function requireAssignee(db: Queryable, boardId: number, userId: number): Promise<void> {
  const member = await db.query(
    "SELECT 1 FROM board_members WHERE board_id = $1 AND user_id = $2",
    [boardId, userId],
  );
  if (!member.rowCount) throw new HttpError(400, "assigneeId is not a member of this board");
}

/** Call with the board locked. */
async function moveCard(db: Queryable, boardId: number, cardId: number, listId: number, position: number) {
  const target = await db.query("SELECT 1 FROM lists WHERE id = $1 AND board_id = $2", [listId, boardId]);
  if (!target.rowCount) throw new HttpError(400, "listId is not a list of this board");

  const current = await db.query<{ listId: number; position: number }>(
    `SELECT list_id AS "listId", position FROM cards WHERE id = $1`,
    [cardId],
  );
  const from = current.rows[0]!;
  // Close the gap that the card leaves, then make room where it goes.
  await db.query("UPDATE cards SET position = position - 1 WHERE list_id = $1 AND position > $2", [
    from.listId,
    from.position,
  ]);
  const others = await db.query<{ count: number }>(
    "SELECT count(*)::integer AS count FROM cards WHERE list_id = $1 AND id <> $2",
    [listId, cardId],
  );
  const to = Math.min(position, others.rows[0]!.count);
  await db.query("UPDATE cards SET position = position + 1 WHERE list_id = $1 AND position >= $2 AND id <> $3", [
    listId,
    to,
    cardId,
  ]);
  const moved = await db.query<Card>(
    `UPDATE cards SET list_id = $1, position = $2 WHERE id = $3 RETURNING ${cardColumns}`,
    [listId, to, cardId],
  );
  return moved.rows[0]!;
}
