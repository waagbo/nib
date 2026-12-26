import { Router } from "express";
import type pg from "pg";
import { cardAccess, cardNotFound, listAccess, listNotFound, withBoardLocked } from "./access.js";
import { ApiError } from "./errors.js";
import { badPosition, isId, isPosition, textField } from "./input.js";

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
const cardColumns = `cards.id, cards.list_id as "listId", cards.title, cards.description,
  to_char(cards.due_date, 'YYYY-MM-DD') as "dueDate", cards.assignee_id as "assigneeId", cards.position`;

/** The Cards of all of a Board's Lists, each List's in order. */
export async function cardsOn(pool: pg.Pool, boardId: number) {
  const { rows } = await pool.query<Card>(
    `select ${cardColumns} from cards join lists on lists.id = cards.list_id
      where lists.board_id = $1 order by cards.position`,
    [boardId],
  );
  return rows;
}

/** Moves up the Cards after a place that one has left. To be done with the Board locked. */
async function closeGap(client: pg.PoolClient, listId: number, position: number) {
  await client.query("update cards set position = position - 1 where list_id = $1 and position > $2", [
    listId,
    position,
  ]);
}

/** Takes a User off all of a Board's Cards. To be done with the Board locked, as they stop being a Member. */
export async function unassign(client: pg.PoolClient, boardId: number, userId: number) {
  await client.query(
    `update cards set assignee_id = null from lists
      where lists.id = cards.list_id and lists.board_id = $1 and cards.assignee_id = $2`,
    [boardId, userId],
  );
}

export function cardRoutes(pool: pg.Pool) {
  const router = Router();
  const requireList = listAccess(pool);
  const requireCard = cardAccess(pool);

  router.post("/lists/:id/cards", async (req, res) => {
    const { list, user } = await requireList(req);
    const { title, description = "", dueDate = null, assigneeId = null } = cardFields(req.body);
    if (title === undefined) throw blankTitle();
    const card = await withBoardLocked(pool, list.boardId, user.id, listNotFound, async (client) => {
      // Deleted since it was looked up.
      const { rowCount } = await client.query("select 1 from lists where id = $1", [list.id]);
      if (!rowCount) throw listNotFound();
      await requireAssignable(client, list.boardId, assigneeId);
      const { rows } = await client.query<Card>(
        `insert into cards (list_id, title, description, due_date, assignee_id, position)
         select $1, $2, $3, $4, $5, count(*) from cards where list_id = $1
         returning ${cardColumns}`,
        [list.id, title, description, dueDate, assigneeId],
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
    const { title, description, dueDate, assigneeId } = cardFields(req.body);
    if ([title, description, dueDate, assigneeId].every((field) => field === undefined)) {
      throw new ApiError(400, "Give something to change");
    }
    const changed = await withBoardLocked(pool, boardId, user.id, cardNotFound, async (client) => {
      await requireAssignable(client, boardId, assigneeId ?? null);
      const { rows } = await client.query<Card>(
        // Null is a Due date or Assignee of its own, so whether to change those is said separately.
        `update cards
            set title = coalesce($2, title),
                description = coalesce($3, description),
                due_date = case when $4 then $5::date else due_date end,
                assignee_id = case when $6 then $7::integer else assignee_id end
          where id = $1
         returning ${cardColumns}`,
        [id, title, description, dueDate !== undefined, dueDate, assigneeId !== undefined, assigneeId],
      );
      // Deleted since it was looked up.
      if (!rows[0]) throw cardNotFound();
      return rows[0];
    });
    res.json(changed);
  });

  router.post("/cards/:id/move", async (req, res) => {
    const {
      card: { id, boardId },
      user,
    } = await requireCard(req);
    const { listId, position } = cardMove(req.body);
    const moved = await withBoardLocked(pool, boardId, user.id, cardNotFound, async (client) => {
      const { rows: found } = await client.query<Card>(`select ${cardColumns} from cards where id = $1`, [id]);
      const card = found[0];
      // Deleted since it was looked up.
      if (!card) throw cardNotFound();
      // A List on another Board is as good as no List.
      const { rowCount } = await client.query("select 1 from lists where id = $1 and board_id = $2", [
        isId(listId) ? listId : null,
        boardId,
      ]);
      if (!rowCount) throw listNotFound();
      const { rows: counted } = await client.query<{ others: number }>(
        "select count(*)::integer as others from cards where list_id = $1 and id <> $2",
        [listId, id],
      );
      const target = Math.min(position, counted[0]!.others);
      // The Cards after it close up, then those from its new place on make room.
      await closeGap(client, card.listId, card.position);
      await client.query(
        "update cards set position = position + 1 where list_id = $1 and position >= $2 and id <> $3",
        [listId, target, id],
      );
      const { rows } = await client.query<Card>(
        `update cards set list_id = $2, position = $3 where id = $1 returning ${cardColumns}`,
        [id, listId, target],
      );
      return rows[0]!;
    });
    res.json(moved);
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
      await closeGap(client, rows[0].listId, rows[0].position);
    });
    res.status(204).end();
  });

  return router;
}

const blankTitle = () => new ApiError(400, "Enter a title for the card");

const badAssignee = () => new ApiError(400, "The assignee must be a member of the board, or null");

/** Refuses an Assignee who is not a Member. To be asked with the Board locked, so that they stay one. */
async function requireAssignable(client: pg.PoolClient, boardId: number, assigneeId: number | null) {
  if (assigneeId === null) return;
  const { rowCount } = await client.query("select 1 from board_members where board_id = $1 and user_id = $2", [
    boardId,
    assigneeId,
  ]);
  if (!rowCount) throw badAssignee();
}

/** Where a request asks to move a Card. */
function cardMove(body: unknown) {
  const { listId, position } = (body ?? {}) as Record<string, unknown>;
  if (!Number.isInteger(listId)) throw new ApiError(400, "Say which list to move the card to");
  if (!isPosition(position)) throw new ApiError(400, badPosition);
  return { listId: listId as number, position };
}

/** The fields of a Card that a request gives, checked. What it leaves out is undefined. */
function cardFields(body: unknown) {
  const { title, description, dueDate, assigneeId } = (body ?? {}) as Record<string, unknown>;
  return {
    title: title === undefined ? undefined : cardTitle(body),
    description: description === undefined ? undefined : cardDescription(body),
    dueDate: dueDate === undefined ? undefined : cardDueDate(dueDate),
    assigneeId: assigneeId === undefined ? undefined : cardAssigneeId(assigneeId),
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

function cardAssigneeId(value: unknown) {
  if (value === null || isId(value)) return value;
  throw badAssignee();
}

/** Whether `value` is a day of the calendar written as `YYYY-MM-DD`. */
function isDate(value: unknown): value is string {
  // PostgreSQL has no year 0.
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  // A day past the end of its month rolls over into the next.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}
