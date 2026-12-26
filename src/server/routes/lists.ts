import { Router } from "express";
import { limits, type List } from "../../shared/types.js";
import { onBoard } from "../access.js";
import { currentUser } from "../auth.js";
import type { Db, Tx } from "../db.js";
import { HttpError } from "../errors.js";
import * as input from "../input.js";
import { countIn, moveTo, renumber } from "../positions.js";
import { cardFields, insertCard } from "./cards.js";

const notFound = () => new HttpError(404, "List not found");

/** Runs `work` on the board that has this list, if the user is a member of it. */
async function onList<T>(
  db: Db,
  listId: number,
  userId: number,
  work: (tx: Tx, boardId: number) => Promise<T>,
): Promise<T> {
  const found = await db.query<{ board_id: number }>(
    `SELECT l.board_id FROM lists l JOIN board_members m ON m.board_id = l.board_id
     WHERE l.id = $1 AND m.user_id = $2`,
    [listId, userId],
  );
  const boardId = found.rows[0]?.board_id;
  if (!boardId) throw notFound();
  return onBoard(db, boardId, userId, async (tx) => {
    // It may have been deleted while we waited for the lock.
    const still = await tx.query("SELECT 1 FROM lists WHERE id = $1", [listId]);
    if (!still.rows.length) throw notFound();
    return work(tx, boardId);
  });
}

/** Mounted at /api: POST /boards/:id/lists, and everything under /lists. */
export function listRoutes(db: Db): Router {
  const router = Router();

  router.post("/boards/:id/lists", async (req, res) => {
    const boardId = input.pathId(req.params.id);
    const name = input.text(input.body(req.body).name, "name", limits.name);
    const list = await onBoard(db, boardId, currentUser(res).id, async (tx) => {
      const position = await countIn(tx, "lists", boardId);
      const inserted = await tx.query<List>(
        "INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id, name, position",
        [boardId, name, position],
      );
      return inserted.rows[0]!;
    });
    res.status(201).json(list);
  });

  router.patch("/lists/:id", async (req, res) => {
    const listId = input.pathId(req.params.id);
    const data = input.body(req.body);
    const name = data.name === undefined ? undefined : input.text(data.name, "name", limits.name);
    const position = data.position === undefined ? undefined : input.position(data.position);
    if (name === undefined && position === undefined) {
      throw new HttpError(400, "name or position is required");
    }
    const list = await onList(db, listId, currentUser(res).id, async (tx, boardId) => {
      if (name !== undefined) await tx.query("UPDATE lists SET name = $2 WHERE id = $1", [listId, name]);
      if (position !== undefined) await moveTo(tx, "lists", boardId, listId, position);
      const updated = await tx.query<List>("SELECT id, name, position FROM lists WHERE id = $1", [listId]);
      return updated.rows[0]!;
    });
    res.json(list);
  });

  router.delete("/lists/:id", async (req, res) => {
    const listId = input.pathId(req.params.id);
    await onList(db, listId, currentUser(res).id, async (tx, boardId) => {
      await tx.query("DELETE FROM lists WHERE id = $1", [listId]);
      await renumber(tx, "lists", boardId);
    });
    res.status(204).end();
  });

  router.post("/lists/:id/cards", async (req, res) => {
    const listId = input.pathId(req.params.id);
    const data = input.body(req.body);
    const title = input.text(data.title, "title", limits.title);
    const fields = cardFields(data);
    const card = await onList(db, listId, currentUser(res).id, (tx, boardId) =>
      insertCard(tx, boardId, listId, { ...fields, title }),
    );
    res.status(201).json(card);
  });

  return router;
}
