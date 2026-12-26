import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { cardNotFound, listNotFound, requireCardMember, requireListMember } from "./access.js";
import { transaction } from "./database.js";
import { HttpError } from "./errors.js";
import { descriptionField, dueDateField, field, titleField } from "./input.js";
import { cardOrder, lockForAppend, remove } from "./ordering.js";
import { requireUser } from "./sessions.js";

export interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  /** A calendar date such as 2027-03-01, with no time or time zone. */
  dueDate: string | null;
  /** Cards cannot be assigned yet. */
  assigneeId: number | null;
  position: number;
}

type ById = { Params: { id: string } };

/** A Card's columns, in the shape the API answers with. The date is text, so that no time zone touches it. */
const cardColumns = `cards.id, cards.list_id AS "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') AS "dueDate", NULL::integer AS "assigneeId", cards.position`;

/** Every Card on the Board, each List's in order. */
export async function cardsOn(pool: pg.Pool, boardId: number): Promise<Card[]> {
  const { rows } = await pool.query<Card>(
    `SELECT ${cardColumns} FROM cards JOIN lists ON lists.id = cards.list_id
     WHERE lists.board_id = $1 ORDER BY cards.position`,
    [boardId],
  );
  return rows;
}

export function cardRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post<ById>("/api/lists/:id/cards", async (request, reply) => {
    const user = await requireUser(pool, request);
    const list = await requireListMember(pool, user, request.params.id);
    const title = titleField(request.body);
    const description = field(request.body, "description") === undefined ? "" : descriptionField(request.body);
    const dueDate = field(request.body, "dueDate") === undefined ? null : dueDateField(request.body);
    const card = await transaction(pool, async (client) => {
      const position = await lockForAppend(client, cardOrder, list.id);
      // Another Member may have deleted the List since we looked.
      if (position === undefined) throw listNotFound();
      const { rows } = await client.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, position) VALUES ($1, $2, $3, $4, $5)
         RETURNING ${cardColumns}`,
        [list.id, title, description, dueDate, position],
      );
      return rows[0]!;
    });
    return reply.code(201).send(card);
  });

  app.patch<ById>("/api/cards/:id", async (request) => {
    const user = await requireUser(pool, request);
    const card = await requireCardMember(pool, user, request.params.id);
    // Only what was sent is written, so that a colleague's changes to the other fields stay.
    const sent = (name: string) => field(request.body, name) !== undefined;
    const changes: [column: string, value: string | null][] = [];
    if (sent("title")) changes.push(["title", titleField(request.body)]);
    if (sent("description")) changes.push(["description", descriptionField(request.body)]);
    if (sent("dueDate")) changes.push(["due_date", dueDateField(request.body)]);
    if (!changes.length) throw new HttpError(400, "There is nothing to change");
    const { rows } = await pool.query<Card>(
      `UPDATE cards SET ${changes.map(([column], index) => `${column} = $${index + 2}`).join(", ")}
       WHERE id = $1 RETURNING ${cardColumns}`,
      [card.id, ...changes.map(([, value]) => value)],
    );
    // Another Member may have deleted it since we looked.
    if (!rows[0]) throw cardNotFound();
    return rows[0];
  });

  app.delete<ById>("/api/cards/:id", async (request, reply) => {
    const user = await requireUser(pool, request);
    const card = await requireCardMember(pool, user, request.params.id);
    await transaction(pool, async (client) => {
      if (!(await remove(client, cardOrder, card.listId, card.id))) throw cardNotFound();
    });
    return reply.code(204).send();
  });
}
