import express, { Router, type ErrorRequestHandler, type Response } from "express";
import { LIMITS, type Board, type Card, type List, type User } from "../shared/types.js";
import { clearCookie, endSession, hashPassword, requireUser, startSession, verifyPassword } from "./auth.js";
import {
  BOARD_COLUMNS,
  CARD_COLUMNS,
  LIST_COLUMNS,
  changeBoard,
  changeCard,
  changeList,
  isMember,
  readBoard,
  reorder,
} from "./boards.js";
import { transaction, type Db, type Tx } from "./db.js";
import { HttpError, bodyId, bodyOf, checkText, dueDate, email, pathId, position, text, type Body } from "./http.js";

const me = (res: Response) => res.locals.user as User;

/** The optional card fields present in a request body, checked, by column name. */
async function cardFields(tx: Tx, boardId: number, body: Body): Promise<Map<string, unknown>> {
  const fields = new Map<string, unknown>();
  if (body.title !== undefined) fields.set("title", text(body, "title", LIMITS.title));
  if (body.description !== undefined) {
    if (typeof body.description !== "string") throw new HttpError(400, "description must be text");
    fields.set("description", checkText(body.description, "description", LIMITS.description));
  }
  if (body.dueDate !== undefined) fields.set("due_date", dueDate(body.dueDate));
  if (body.assigneeId !== undefined) {
    const assignee = body.assigneeId === null ? null : bodyId(body.assigneeId, "assigneeId");
    if (assignee !== null && !(await isMember(tx, boardId, assignee))) {
      throw new HttpError(400, "the assignee must be a member of the board");
    }
    fields.set("assignee_id", assignee);
  }
  return fields;
}

async function cardById(tx: Tx, id: number): Promise<Card> {
  const { rows } = await tx.query<Card>(`SELECT ${CARD_COLUMNS} FROM cards c WHERE c.id = $1`, [id]);
  return rows[0]!;
}

export function api(db: Db): Router {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  // Only JSON bodies are read. Another site cannot send one with the visitor's cookie.
  router.use(express.json({ limit: "100kb" }));

  router.post("/signup", async (req, res) => {
    const body = bodyOf(req.body);
    const name = text(body, "name", LIMITS.name);
    const address = email(body);
    const password = body.password;
    if (typeof password !== "string" || password.length < LIMITS.passwordMin) {
      throw new HttpError(400, `password must be at least ${LIMITS.passwordMin} characters`);
    }
    if (password.length > LIMITS.passwordMax) {
      throw new HttpError(400, `password can be at most ${LIMITS.passwordMax} characters`);
    }
    const { rows } = await db.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
      [name, address, await hashPassword(password)],
    );
    if (!rows[0]) throw new HttpError(409, "that email is already signed up");
    await startSession(db, req, res, rows[0].id);
    res.status(201).json(rows[0]);
  });

  router.post("/login", async (req, res) => {
    const { email: address, password } = bodyOf(req.body);
    const wrong = new HttpError(401, "wrong email or password");
    if (typeof address !== "string" || typeof password !== "string") {
      throw new HttpError(400, "email and password are required");
    }
    if (password.length > LIMITS.passwordMax || address.includes("\0")) throw wrong;
    const { rows } = await db.query<User & { password_hash: string }>(
      "SELECT id, name, email, password_hash FROM users WHERE email = $1",
      [address.trim().toLowerCase()],
    );
    const user = rows[0];
    if (!user || !(await verifyPassword(password, user.password_hash))) throw wrong;
    await startSession(db, req, res, user.id);
    res.json({ id: user.id, name: user.name, email: user.email });
  });

  router.post("/logout", async (req, res) => {
    await endSession(db, req);
    clearCookie(req, res);
    res.status(204).end();
  });

  router.use(requireUser(db));

  router.get("/me", (_req, res) => {
    res.json(me(res));
  });

  // Boards

  router.get("/boards", async (_req, res) => {
    const { rows } = await db.query<Board>(
      `SELECT ${BOARD_COLUMNS} FROM boards b JOIN board_members m ON m.board_id = b.id
       WHERE m.user_id = $1 ORDER BY lower(b.name), b.id`,
      [me(res).id],
    );
    res.json(rows);
  });

  router.post("/boards", async (req, res) => {
    const name = text(bodyOf(req.body), "name", LIMITS.name);
    const board = await transaction(db, async (tx) => {
      const { rows } = await tx.query<Board>(
        `INSERT INTO boards AS b (name, owner_id) VALUES ($1, $2) RETURNING ${BOARD_COLUMNS}`,
        [name, me(res).id],
      );
      await tx.query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)", [rows[0]!.id, me(res).id]);
      return rows[0]!;
    });
    res.status(201).json(board);
  });

  router.get("/boards/:id", async (req, res) => {
    res.json(await readBoard(db, pathId(req.params.id), me(res).id));
  });

  router.patch("/boards/:id", async (req, res) => {
    const id = pathId(req.params.id);
    const board = await changeBoard(db, id, me(res).id, async (tx) => {
      const name = text(bodyOf(req.body), "name", LIMITS.name);
      const { rows } = await tx.query<Board>(
        `UPDATE boards b SET name = $2 WHERE b.id = $1 RETURNING ${BOARD_COLUMNS}`,
        [id, name],
      );
      return rows[0]!;
    });
    res.json(board);
  });

  router.delete("/boards/:id", async (req, res) => {
    const id = pathId(req.params.id);
    await changeBoard(db, id, me(res).id, async (tx, board) => {
      if (board.ownerId !== me(res).id) throw new HttpError(403, "only the owner can delete the board");
      await tx.query("DELETE FROM boards WHERE id = $1", [id]);
    });
    res.status(204).end();
  });

  // Members

  router.post("/boards/:id/members", async (req, res) => {
    const id = pathId(req.params.id);
    const user = await changeBoard(db, id, me(res).id, async (tx) => {
      const address = email(bodyOf(req.body));
      const { rows } = await tx.query<User>("SELECT id, name, email FROM users WHERE email = $1", [address]);
      if (!rows[0]) throw new HttpError(404, "nobody has signed up with that email");
      const added = await tx.query(
        "INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [id, rows[0].id],
      );
      if (!added.rowCount) throw new HttpError(409, "they are already a member of this board");
      return rows[0];
    });
    res.status(201).json(user);
  });

  router.delete("/boards/:id/members/:userId", async (req, res) => {
    const id = pathId(req.params.id);
    const userId = pathId(req.params.userId);
    await changeBoard(db, id, me(res).id, async (tx, board) => {
      if (userId === board.ownerId) throw new HttpError(400, "the owner cannot be removed from the board");
      if (me(res).id !== board.ownerId && me(res).id !== userId) {
        throw new HttpError(403, "only the owner can remove other members");
      }
      const removed = await tx.query("DELETE FROM board_members WHERE board_id = $1 AND user_id = $2", [id, userId]);
      if (!removed.rowCount) throw new HttpError(404, "member not found");
      await tx.query(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [id, userId],
      );
    });
    res.status(204).end();
  });

  // Lists

  router.post("/boards/:id/lists", async (req, res) => {
    const id = pathId(req.params.id);
    const list = await changeBoard(db, id, me(res).id, async (tx) => {
      const name = text(bodyOf(req.body), "name", LIMITS.name);
      const { rows } = await tx.query<List>(
        `INSERT INTO lists AS l (board_id, name, position)
         VALUES ($1, $2, (SELECT count(*) FROM lists WHERE board_id = $1)) RETURNING ${LIST_COLUMNS}`,
        [id, name],
      );
      return rows[0]!;
    });
    res.status(201).json(list);
  });

  router.patch("/lists/:id", async (req, res) => {
    const id = pathId(req.params.id);
    const list = await changeList(db, id, me(res).id, async (tx, _list, boardId) => {
      const body = bodyOf(req.body);
      if (body.name === undefined && body.position === undefined) {
        throw new HttpError(400, "name or position is required");
      }
      if (body.name !== undefined) {
        await tx.query("UPDATE lists SET name = $2 WHERE id = $1", [id, text(body, "name", LIMITS.name)]);
      }
      if (body.position !== undefined) {
        await reorder(tx, "lists", boardId, { id, position: position(body.position) });
      }
      const { rows } = await tx.query<List>(`SELECT ${LIST_COLUMNS} FROM lists l WHERE l.id = $1`, [id]);
      return rows[0]!;
    });
    res.json(list);
  });

  router.delete("/lists/:id", async (req, res) => {
    const id = pathId(req.params.id);
    await changeList(db, id, me(res).id, async (tx, _list, boardId) => {
      await tx.query("DELETE FROM lists WHERE id = $1", [id]);
      await reorder(tx, "lists", boardId);
    });
    res.status(204).end();
  });

  // Cards

  router.post("/lists/:id/cards", async (req, res) => {
    const listId = pathId(req.params.id);
    const card = await changeList(db, listId, me(res).id, async (tx, _list, boardId) => {
      const body = bodyOf(req.body);
      const title = text(body, "title", LIMITS.title);
      const fields = await cardFields(tx, boardId, body);
      fields.set("title", title);
      fields.set("list_id", listId);
      // Column names come from cardFields and the line above, never from the request.
      const columns = [...fields.keys()];
      const { rows } = await tx.query<{ id: number }>(
        `INSERT INTO cards (${columns.join(", ")}, position)
         VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")},
                 (SELECT count(*) FROM cards WHERE list_id = $${columns.length + 1}))
         RETURNING id`,
        [...fields.values(), listId],
      );
      return cardById(tx, rows[0]!.id);
    });
    res.status(201).json(card);
  });

  router.patch("/cards/:id", async (req, res) => {
    const id = pathId(req.params.id);
    const card = await changeCard(db, id, me(res).id, async (tx, _card, boardId) => {
      const fields = await cardFields(tx, boardId, bodyOf(req.body));
      if (fields.size) {
        const sets = [...fields.keys()].map((column, i) => `${column} = $${i + 2}`);
        await tx.query(`UPDATE cards SET ${sets.join(", ")} WHERE id = $1`, [id, ...fields.values()]);
      }
      return cardById(tx, id);
    });
    res.json(card);
  });

  router.post("/cards/:id/move", async (req, res) => {
    const id = pathId(req.params.id);
    const card = await changeCard(db, id, me(res).id, async (tx, current, boardId) => {
      const body = bodyOf(req.body);
      const listId = bodyId(body.listId, "listId");
      const to = position(body.position);
      const target = await tx.query("SELECT 1 FROM lists WHERE id = $1 AND board_id = $2", [listId, boardId]);
      if (!target.rowCount) throw new HttpError(400, "listId must be a list on the same board");
      await tx.query("UPDATE cards SET list_id = $2 WHERE id = $1", [id, listId]);
      await reorder(tx, "cards", listId, { id, position: to });
      if (listId !== current.listId) await reorder(tx, "cards", current.listId);
      return cardById(tx, id);
    });
    res.json(card);
  });

  router.delete("/cards/:id", async (req, res) => {
    const id = pathId(req.params.id);
    await changeCard(db, id, me(res).id, async (tx, card) => {
      await tx.query("DELETE FROM cards WHERE id = $1", [id]);
      await reorder(tx, "cards", card.listId);
    });
    res.status(204).end();
  });

  router.use(() => {
    throw new HttpError(404, "not found");
  });
  router.use(errors);
  return router;
}

const errors: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
  } else if (typeof err?.status === "number" && err.status < 500) {
    // Errors from the JSON body parser: bad JSON, body too large.
    const message = err.type === "entity.parse.failed" ? "the body is not valid JSON" : err.message;
    res.status(err.status).json({ error: message });
  } else {
    console.error(err);
    res.status(500).json({ error: "something went wrong on the server" });
  }
};
