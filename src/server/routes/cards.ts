import { Router } from "express";
import { limits, type Card } from "../../shared/types.js";
import { isMember, onBoard } from "../access.js";
import { currentUser } from "../auth.js";
import type { Db, Tx } from "../db.js";
import { HttpError } from "../errors.js";
import * as input from "../input.js";
import { countIn, moveTo, renumber } from "../positions.js";

export const cardColumns = `id, list_id AS "listId", title, description,
  due_date AS "dueDate", assignee_id AS "assigneeId", position`;

const notFound = () => new HttpError(404, "Card not found");

interface CardFields {
  title?: string;
  description?: string;
  dueDate?: string | null;
  assigneeId?: number | null;
}

/** The fields present in a request body, checked. Absent ones stay as they are. */
export function cardFields(data: input.Body): CardFields {
  const fields: CardFields = {};
  if (data.title !== undefined) fields.title = input.text(data.title, "title", limits.title);
  if (data.description !== undefined) fields.description = input.description(data.description);
  if (data.dueDate !== undefined) fields.dueDate = input.dueDate(data.dueDate);
  if (data.assigneeId !== undefined) {
    fields.assigneeId = data.assigneeId === null ? null : input.id(data.assigneeId, "assigneeId");
  }
  return fields;
}

async function checkAssignee(tx: Tx, boardId: number, assigneeId: number | null | undefined) {
  if (assigneeId != null && !(await isMember(tx, boardId, assigneeId))) {
    throw new HttpError(400, "assigneeId must be a member of the board");
  }
}

export async function insertCard(
  tx: Tx,
  boardId: number,
  listId: number,
  fields: CardFields & { title: string },
): Promise<Card> {
  await checkAssignee(tx, boardId, fields.assigneeId);
  const inserted = await tx.query<Card>(
    `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${cardColumns}`,
    [
      listId,
      fields.title,
      fields.description ?? "",
      fields.dueDate ?? null,
      fields.assigneeId ?? null,
      await countIn(tx, "cards", listId),
    ],
  );
  return inserted.rows[0]!;
}

async function readCard(tx: Tx, cardId: number): Promise<Card> {
  const found = await tx.query<Card>(`SELECT ${cardColumns} FROM cards WHERE id = $1`, [cardId]);
  if (!found.rows[0]) throw notFound();
  return found.rows[0];
}

/** Runs `work` on the board that has this card, if the user is a member of it. */
async function onCard<T>(
  db: Db,
  cardId: number,
  userId: number,
  work: (tx: Tx, boardId: number, card: Card) => Promise<T>,
): Promise<T> {
  const found = await db.query<{ board_id: number }>(
    `SELECT l.board_id FROM cards c
     JOIN lists l ON l.id = c.list_id JOIN board_members m ON m.board_id = l.board_id
     WHERE c.id = $1 AND m.user_id = $2`,
    [cardId, userId],
  );
  const boardId = found.rows[0]?.board_id;
  if (!boardId) throw notFound();
  // Read again under the lock: the card may have moved or gone meanwhile.
  return onBoard(db, boardId, userId, async (tx) => work(tx, boardId, await readCard(tx, cardId)));
}

export function cardRoutes(db: Db): Router {
  const router = Router();

  router.patch("/:id", async (req, res) => {
    const cardId = input.pathId(req.params.id);
    const fields = cardFields(input.body(req.body));
    const card = await onCard(db, cardId, currentUser(res).id, async (tx, boardId, current) => {
      await checkAssignee(tx, boardId, fields.assigneeId);
      const next = { ...current, ...fields };
      await tx.query(
        "UPDATE cards SET title = $2, description = $3, due_date = $4, assignee_id = $5 WHERE id = $1",
        [cardId, next.title, next.description, next.dueDate, next.assigneeId],
      );
      return next;
    });
    res.json(card);
  });

  router.post("/:id/move", async (req, res) => {
    const cardId = input.pathId(req.params.id);
    const data = input.body(req.body);
    const listId = input.id(data.listId, "listId");
    const position = input.position(data.position);
    const card = await onCard(db, cardId, currentUser(res).id, async (tx, boardId, current) => {
      const target = await tx.query("SELECT 1 FROM lists WHERE id = $1 AND board_id = $2", [
        listId,
        boardId,
      ]);
      if (!target.rows.length) throw new HttpError(400, "listId must be a list on the same board");
      await tx.query("UPDATE cards SET list_id = $2 WHERE id = $1", [cardId, listId]);
      await moveTo(tx, "cards", listId, cardId, position);
      if (listId !== current.listId) await renumber(tx, "cards", current.listId);
      return readCard(tx, cardId);
    });
    res.json(card);
  });

  router.delete("/:id", async (req, res) => {
    const cardId = input.pathId(req.params.id);
    await onCard(db, cardId, currentUser(res).id, async (tx, _boardId, card) => {
      await tx.query("DELETE FROM cards WHERE id = $1", [cardId]);
      await renumber(tx, "cards", card.listId);
    });
    res.status(204).end();
  });

  return router;
}
