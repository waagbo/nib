import { Router } from "express";
import type pg from "pg";
import { cardAccess, cardNotFound, listAccess, listNotFound, withBoardLocked } from "./access.js";
import { ApiError } from "./errors.js";
import { textField } from "./input.js";

interface Card {
  id: number;
  listId: number;
  title: string;
  description: string;
  /** `YYYY-MM-DD` */
  dueDate: string | null;
  assigneeId: number | null;
  position: number;
}

// The Due date leaves the database as text: as a JavaScript Date it could shift by a day.
// No Card has an Assignee yet.
const cardColumns = `cards.id, cards.list_id as "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') as "dueDate", null::integer as "assigneeId", cards.position`;

/** The Cards of all of a Board's Lists, each List's in order. */
export async function cardsOn(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<Card>(
    `select ${cardColumns} from cards join lists on lists.id = cards.list_id
      where lists.board_id = $1 order by cards.position`,
    [boardId],
  );
  return rows;
}

export function cardRoutes(pool: pg.Pool) {
  const router = Router();
  const requireList = listAccess(pool);
  const requireCard = cardAccess(pool);

  router.post("/lists/:id/cards", async (req, res) => {
    const { list, user } = await requireList(req);
    const { title, description = "", dueDate = null } = cardFields(req.body);
    if (title === undefined) throw blankTitle();
    const card = await withBoardLocked(pool, list.boardId, user.id, listNotFound, async (client) => {
      // Deleted since it was looked up.
      const { rowCount } = await client.query("select 1 from lists where id = $1", [list.id]);
      if (!rowCount) throw listNotFound();
      const { rows } = await client.query<Card>(
        `insert into cards (list_id, title, description, due_date, position)
         select $1, $2, $3, $4, count(*) from cards where list_id = $1
         returning ${cardColumns}`,
        [list.id, title, description, dueDate],
      );
      return rows[0]!;
    });
    res.status(201).json(card);
  });

  router.patch("/cards/:id", async (req, res) => {
    const {
      card: { id, boardId },
      user,
    } = await requireCard(req);
    const { title, description, dueDate } = cardFields(req.body);
    if (title === undefined && description === undefined && dueDate === undefined) {
      throw new ApiError(400, "Give something to change");
    }
    const changed = await withBoardLocked(pool, boardId, user.id, cardNotFound, async (client) => {
      const { rows } = await client.query<Card>(
        // Null is a Due date of its own, so whether to change that one is said separately.
        `update cards
            set title = coalesce($2, title),
                description = coalesce($3, description),
                due_date = case when $4 then $5::date else due_date end
          where id = $1
         returning ${cardColumns}`,
        [id, title, description, dueDate !== undefined, dueDate],
      );
      // Deleted since it was looked up.
      if (!rows[0]) throw cardNotFound();
      return rows[0];
    });
    res.json(changed);
  });

  router.delete("/cards/:id", async (req, res) => {
    const {
      card: { id, boardId },
      user,
    } = await requireCard(req);
    await withBoardLocked(pool, boardId, user.id, cardNotFound, async (client) => {
      const { rows } = await client.query<{ listId: number; position: number }>(
        `delete from cards where id = $1 returning list_id as "listId", position`,
        [id],
      );
      // Deleted since it was looked up.
      if (!rows[0]) throw cardNotFound();
      await client.query("update cards set position = position - 1 where list_id = $1 and position > $2", [
        rows[0].listId,
        rows[0].position,
      ]);
    });
    res.status(204).end();
  });

  return router;
}

const blankTitle = () => new ApiError(400, "Enter a title for the card");

/** The fields of a Card that a request gives, checked. What it leaves out is undefined. */
function cardFields(body: unknown) {
  const { title, description, dueDate } = (body ?? {}) as Record<string, unknown>;
  return {
    title: title === undefined ? undefined : cardTitle(body),
    description: description === undefined ? undefined : cardDescription(body),
    dueDate: dueDate === undefined ? undefined : cardDueDate(dueDate),
  };
}

function cardTitle(body: unknown) {
  const title = textField(body, "title").trim();
  if (!title) throw blankTitle();
  return title;
}

/** Kept as typed, and may be empty. */
function cardDescription(body: unknown) {
  const description = textField(body, "description");
  if (!description && (body as { description: unknown }).description !== "") {
    throw new ApiError(400, "The description must be text");
  }
  return description;
}

function cardDueDate(value: unknown) {
  if (value === null || isDate(value)) return value;
  throw new ApiError(400, "The due date must be a date such as 2027-03-01, or null");
}

/** Whether `value` is a day of the calendar written as `YYYY-MM-DD`. */
function isDate(value: unknown): value is string {
  // PostgreSQL has no year 0.
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // A day past the end of its month rolls over into the next.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}
