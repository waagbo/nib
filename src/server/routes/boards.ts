import { Router } from "express";
import { limits, type Board, type BoardDetail, type Card, type List, type User } from "../../shared/types.js";
import { onBoard, isMember } from "../access.js";
import { currentUser } from "../auth.js";
import { transaction, type Db, type Tx } from "../db.js";
import { HttpError } from "../errors.js";
import * as input from "../input.js";
import { cardColumns } from "./cards.js";

async function readBoard(tx: Tx, boardId: number, userId: number): Promise<BoardDetail> {
  const board = await tx.query<Board>(
    `SELECT id, name, owner_id AS "ownerId" FROM boards WHERE id = $1`,
    [boardId],
  );
  if (!board.rows[0] || !(await isMember(tx, boardId, userId))) {
    throw new HttpError(404, "Board not found");
  }
  const members = await tx.query<User>(
    `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
     WHERE m.board_id = $1 ORDER BY u.name, u.id`,
    [boardId],
  );
  const lists = await tx.query<List>(
    "SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position",
    [boardId],
  );
  const cards = await tx.query<Card>(
    `SELECT ${cardColumns} FROM cards
     WHERE list_id IN (SELECT id FROM lists WHERE board_id = $1) ORDER BY position`,
    [boardId],
  );
  return {
    ...board.rows[0],
    members: members.rows,
    lists: lists.rows.map((list) => ({
      ...list,
      cards: cards.rows.filter((card) => card.listId === list.id),
    })),
  };
}

export function boardRoutes(db: Db): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    const found = await db.query<Board>(
      `SELECT b.id, b.name, b.owner_id AS "ownerId" FROM boards b
       JOIN board_members m ON m.board_id = b.id
       WHERE m.user_id = $1 ORDER BY b.name, b.id`,
      [currentUser(res).id],
    );
    res.json(found.rows);
  });

  router.post("/", async (req, res) => {
    const name = input.text(input.body(req.body).name, "name", limits.name);
    const board = await transaction(db, async (tx) => {
      const inserted = await tx.query<Board>(
        `INSERT INTO boards (name, owner_id) VALUES ($1, $2)
         RETURNING id, name, owner_id AS "ownerId"`,
        [name, currentUser(res).id],
      );
      const created = inserted.rows[0]!;
      await tx.query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)", [
        created.id,
        created.ownerId,
      ]);
      return created;
    });
    res.status(201).json(board);
  });

  router.get("/:id", async (req, res) => {
    const boardId = input.pathId(req.params.id);
    // One snapshot, so a card being moved is never read twice or not at all.
    const board = await transaction(
      db,
      (tx) => readBoard(tx, boardId, currentUser(res).id),
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    res.json(board);
  });

  router.patch("/:id", async (req, res) => {
    const boardId = input.pathId(req.params.id);
    const name = input.text(input.body(req.body).name, "name", limits.name);
    const board = await onBoard(db, boardId, currentUser(res).id, async (tx, current) => {
      await tx.query("UPDATE boards SET name = $2 WHERE id = $1", [boardId, name]);
      return { ...current, name };
    });
    res.json(board);
  });

  router.delete("/:id", async (req, res) => {
    const boardId = input.pathId(req.params.id);
    const userId = currentUser(res).id;
    await onBoard(db, boardId, userId, async (tx, board) => {
      if (board.ownerId !== userId) throw new HttpError(403, "Only the owner can delete the board");
      await tx.query("DELETE FROM boards WHERE id = $1", [boardId]);
    });
    res.status(204).end();
  });

  router.post("/:id/members", async (req, res) => {
    const boardId = input.pathId(req.params.id);
    const email = input.email(input.body(req.body).email);
    const userId = currentUser(res).id;
    const member = await onBoard(db, boardId, userId, async (tx, board) => {
      if (board.ownerId !== userId) throw new HttpError(403, "Only the owner can invite people");
      const found = await tx.query<User>("SELECT id, name, email FROM users WHERE email = $1", [email]);
      const user = found.rows[0];
      if (!user) throw new HttpError(404, "Nobody has signed up with that email");
      const added = await tx.query(
        "INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [boardId, user.id],
      );
      if (!added.rowCount) throw new HttpError(409, "They are already a member");
      return user;
    });
    res.status(201).json(member);
  });

  router.delete("/:id/members/:userId", async (req, res) => {
    const boardId = input.pathId(req.params.id);
    const memberId = input.pathId(req.params.userId);
    const userId = currentUser(res).id;
    await onBoard(db, boardId, userId, async (tx, board) => {
      // The owner removes anyone; other members can only leave.
      if (board.ownerId !== userId && memberId !== userId) {
        throw new HttpError(403, "Only the owner can remove other people");
      }
      if (memberId === board.ownerId) throw new HttpError(400, "The owner cannot be removed");
      const removed = await tx.query("DELETE FROM board_members WHERE board_id = $1 AND user_id = $2", [
        boardId,
        memberId,
      ]);
      if (!removed.rowCount) throw new HttpError(404, "They are not a member");
      await tx.query(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [boardId, memberId],
      );
    });
    res.status(204).end();
  });

  return router;
}
