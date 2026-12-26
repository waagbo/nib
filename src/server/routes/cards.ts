import type { FastifyInstance } from "fastify";
import { CARD_COLUMNS, memberBoard, memberCard, memberList, requireAssignable } from "../access.js";
import type { Database } from "../db.js";
import { invalid, notFound } from "../errors.js";
import { cardIds, placed, renumber } from "../order.js";
import * as valid from "../validate.js";
import { userAndId } from "./context.js";

/** The fields a request sends, checked, by column name. */
function cardFields(body: valid.Body) {
  const fields: { title?: string; description?: string; due_date?: string | null; assignee_id?: number | null } = {};
  if (body.title !== undefined) fields.title = valid.title(body.title);
  if (body.description !== undefined) fields.description = valid.description(body.description);
  if (body.dueDate !== undefined) fields.due_date = valid.dueDate(body.dueDate);
  if (body.assigneeId !== undefined) {
    fields.assignee_id = body.assigneeId === null ? null : valid.id(body.assigneeId, "Assignee");
  }
  return fields;
}

export function cardRoutes(app: FastifyInstance, db: Database) {
  app.post("/api/lists/:id/cards", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    const card = await db.transaction(async (query) => {
      const { boardId } = await memberList(query, id, user.id);
      const body = valid.bodyOf(request.body);
      const fields = cardFields({ ...body, title: body.title ?? "" });
      await requireAssignable(query, boardId, fields.assignee_id ?? null);
      const [card] = await query(
        `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
         SELECT $1, $2, $3, $4, $5, count(*) FROM cards WHERE list_id = $1 RETURNING ${CARD_COLUMNS}`,
        [id, fields.title, fields.description ?? "", fields.due_date ?? null, fields.assignee_id ?? null],
      );
      return card;
    });
    return reply.code(201).send(card);
  });

  app.patch("/api/cards/:id", async (request) => {
    const { user, id } = await userAndId(db, request);
    return db.transaction(async (query) => {
      const { boardId } = await memberCard(query, id, user.id);
      const fields = cardFields(valid.bodyOf(request.body));
      const columns = Object.keys(fields);
      if (columns.length === 0) throw invalid("Nothing to change");
      await requireAssignable(query, boardId, fields.assignee_id ?? null);
      // The column names come from cardFields, never from the request.
      const [card] = await query(
        `UPDATE cards SET ${columns.map((column, i) => `${column} = $${i + 2}`).join(", ")}
         WHERE id = $1 RETURNING ${CARD_COLUMNS}`,
        [id, ...Object.values(fields)],
      );
      return card;
    });
  });

  app.post("/api/cards/:id/move", async (request) => {
    const { user, id } = await userAndId(db, request);
    return db.transaction(async (query) => {
      const { card, boardId } = await memberCard(query, id, user.id);
      const body = valid.bodyOf(request.body);
      const listId = valid.id(body.listId, "List");
      const position = valid.position(body.position);
      const [target] = await query("SELECT board_id FROM lists WHERE id = $1", [listId]);
      if (!target) throw notFound();
      if (target.board_id !== boardId) {
        await memberBoard(query, target.board_id, user.id);
        throw invalid("A card can only move to a list on its own board");
      }
      const order = placed(await cardIds(query, listId), id, position);
      if (listId !== card.listId) {
        await query("UPDATE cards SET list_id = $2 WHERE id = $1", [id, listId]);
        await renumber(query, "cards", (await cardIds(query, card.listId)).filter((other) => other !== id));
      }
      await renumber(query, "cards", order);
      const [moved] = await query(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = $1`, [id]);
      return moved;
    });
  });

  app.delete("/api/cards/:id", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    await db.transaction(async (query) => {
      const { card } = await memberCard(query, id, user.id);
      await query("DELETE FROM cards WHERE id = $1", [id]);
      await renumber(query, "cards", await cardIds(query, card.listId));
    });
    return reply.code(204).send();
  });
}
