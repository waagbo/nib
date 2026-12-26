import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { cardNotFound, listNotFound, requireAssignee, requireCardMember, requireListMember } from "./access.js";
import { transaction } from "./database.js";
import { HttpError } from "./errors.js";
import { assigneeIdField, descriptionField, dueDateField, listIdField, optional, positionField, titleField } from "./input.js";
import { cardOrder, listOrder, lockBoardOrders, lockForAppend, moveTo, parentOf, remove, transfer } from "./ordering.js";
import { requireUser } from "./sessions.js";

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  /** A calendar date such as 2027-03-01, with no time or time zone. */
  dueDate: string | null;
  /** A Member of the Board, or null. */
  assigneeId: number | null;
  position: number;
}

type ById = { Params: { id: string } };

/** A Card's columns, in the shape the API answers with. The date is text, so that no time zone touches it. */
const cardColumns = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') AS "dueDate", cards.assignee_id AS "assigneeId", cards.position`;

/** Every Card on the Board, each List's in order. */
export async function cardsOn(pool: pg.Pool, boardId: number): Promise<Card[]> {
  const { rows } = await pool.query<Card>(
    `SELECT ${cardColumns} FROM cards JOIN lists ON lists.id = cards.list_id
     WHERE lists.board_id = $1 ORDER BY cards.position`,
    [boardId],
  );
  return rows;
}

/** Leaves this User's Cards on the Board without an Assignee. */
export async function unassign(client: pg.PoolClient, boardId: number, userId: number): Promise<void> {
  await lockBoardOrders(client, boardId);
  await client.query(
    `UPDATE cards SET assignee_id = NULL FROM lists
     WHERE lists.id = cards.list_id AND lists.board_id = $1 AND cards.assignee_id = $2`,
    [boardId, userId],
  );
}

export function cardRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post<ById>("/api/lists/:id/cards", async (request, reply) => {
    const user = await requireUser(pool, request);
    const list = await requireListMember(pool, user, request.params.id);
    const title = titleField(request.body);
    const description = optional(request.body, "description", descriptionField) ?? "";
    const dueDate = optional(request.body, "dueDate", dueDateField) ?? null;
    const assigneeId = optional(request.body, "assigneeId", assigneeIdField) ?? null;
    const card = await transaction(pool, async (client) => {
      // Membership before the List's lock, the order in which a Member's removal takes them.
      if (assigneeId !== null) await requireAssignee(client, list.boardId, assigneeId);
      const position = await lockForAppend(client, cardOrder, list.id);
      // Another Member may have deleted the List since we looked.
      if (position === undefined) throw listNotFound();
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${cardColumns}`,
        [list.id, title, description, dueDate, assigneeId, position],
      );
      return rows[0]!;
    });
    return reply.code(201).send(card);
  });

  app.patch<ById>("/api/cards/:id", async (request) => {
    const user = await requireUser(pool, request);
    const card = await requireCardMember(pool, user, request.params.id);
    // Only what was sent is written, so that a colleague's changes to the other fields stay.
    const sent = {
      title: optional(request.body, "title", titleField),
      description: optional(request.body, "description", descriptionField),
      due_date: optional(request.body, "dueDate", dueDateField),
      assignee_id: optional(request.body, "assigneeId", assigneeIdField),
    };
    // Null clears a date or an Assignee, so only what is undefined was left out.
    const changes = Object.entries(sent).filter(([, value]) => value !== undefined);
    if (!changes.length) throw new HttpError(400, "There is nothing to change");
    return transaction(pool, async (client) => {
      if (typeof sent.assignee_id === "number") await requireAssignee(client, card.boardId, sent.assignee_id);
      const { rows } = await client.query<Card>(
        `UPDATE cards SET ${changes.map(([column], index) => `${column} = $${index + 2}`).join(", ")}
         WHERE id = $1 RETURNING ${cardColumns}`,
        [card.id, ...changes.map(([, value]) => value)],
      );
      // Another Member may have deleted it since we looked.
      if (!rows[0]) throw cardNotFound();
      return rows[0];
    });
  });

  app.post<ById>("/api/cards/:id/move", async (request) => {
    const user = await requireUser(pool, request);
    const card = await requireCardMember(pool, user, request.params.id);
    const listId = listIdField(request.body);
    const position = positionField(request.body);
    // A List the User cannot see is 404, and one they can see on another Board is 400.
    const target = await requireListMember(pool, user, String(listId));
    if (target.boardId !== card.boardId) throw new HttpError(400, "A card can only move to a list on its own board");
    return transaction(pool, async (client) => {
      await lockBoardOrders(client, card.boardId);
      // Since we looked, another Member may have moved or deleted the Card, or deleted the List.
      const from = await parentOf(client, cardOrder, card.id);
      if (from === undefined) throw cardNotFound();
      if (from === target.id) await moveTo(client, cardOrder, from, card.id, position);
      else if ((await parentOf(client, listOrder, target.id)) === undefined) throw listNotFound();
      else await transfer(client, cardOrder, from, target.id, card.id, position);
      const { rows } = await client.query<Card>(`SELECT ${cardColumns} FROM cards WHERE id = $1`, [card.id]);
      return rows[0]!;
    });
  });

  app.delete<ById>("/api/cards/:id", async (request, reply) => {
    const user = await requireUser(pool, request);
    const card = await requireCardMember(pool, user, request.params.id);
    await transaction(pool, async (client) => {
      await lockBoardOrders(client, card.boardId);
      // Since we looked, another Member may have moved it to another List.
      const listId = await parentOf(client, cardOrder, card.id);
      if (listId === undefined || !(await remove(client, cardOrder, listId, card.id))) throw cardNotFound();
    });
    return reply.code(204).send();
  });
}
