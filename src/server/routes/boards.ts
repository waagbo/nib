import type { FastifyInstance } from "fastify";
import type { BoardDetail } from "../../shared/types.js";
import { CARD_COLUMNS, memberBoard } from "../access.js";
import type { Database, Query } from "../db.js";
import { HttpError, invalid, notFound, ownerOnly } from "../errors.js";
import { requireUser } from "../sessions.js";
import * as valid from "../validate.js";
import { userAndId } from "./context.js";

async function boardDetail(query: Query, boardId: number, userId: number): Promise<BoardDetail> {
  const board = await memberBoard(query, boardId, userId);
  const members = await query(
    `SELECT u.id, u.name, u.email FROM board_members m JOIN users u ON u.id = m.user_id
     WHERE m.board_id = $1 ORDER BY lower(u.name), u.id`,
    [boardId],
  );
  const lists = await query("SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position", [boardId]);
  const cards = await query(
    `SELECT ${CARD_COLUMNS} FROM cards
     WHERE list_id IN (SELECT id FROM lists WHERE board_id = $1) ORDER BY position`,
    [boardId],
  );
  return {
    ...board,
    members,
    lists: lists.map((list) => ({ ...list, cards: cards.filter((card) => card.listId === list.id) })),
  };
}

export function boardRoutes(app: FastifyInstance, db: Database) {
  app.get("/api/boards", async (request) => {
    const user = await requireUser(db, request);
    return db.query(
      `SELECT b.id, b.name, b.owner_id AS "ownerId" FROM boards b
       JOIN board_members m ON m.board_id = b.id WHERE m.user_id = $1 ORDER BY b.id`,
      [user.id],
    );
  });

  app.post("/api/boards", async (request, reply) => {
    const user = await requireUser(db, request);
    const name = valid.name(valid.bodyOf(request.body).name);
    const board = await db.transaction(async (query) => {
      const [board] = await query(
        `INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING id, name, owner_id AS "ownerId"`,
        [name, user.id],
      );
      await query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)", [board.id, user.id]);
      return board;
    });
    return reply.code(201).send(board);
  });

  app.get("/api/boards/:id", async (request) => {
    const { user, id } = await userAndId(db, request);
    // One snapshot, so a move made meanwhile cannot show a card twice or not at all.
    return db.transaction(
      (query) => boardDetail(query, id, user.id),
      "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
  });

  app.patch("/api/boards/:id", async (request) => {
    const { user, id } = await userAndId(db, request);
    return db.transaction(async (query) => {
      const board = await memberBoard(query, id, user.id, true);
      const name = valid.name(valid.bodyOf(request.body).name);
      await query("UPDATE boards SET name = $2 WHERE id = $1", [id, name]);
      return { ...board, name };
    });
  });

  app.delete("/api/boards/:id", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    await db.transaction(async (query) => {
      const board = await memberBoard(query, id, user.id, true);
      if (board.ownerId !== user.id) throw ownerOnly();
      await query("DELETE FROM boards WHERE id = $1", [id]);
    });
    return reply.code(204).send();
  });

  app.post("/api/boards/:id/members", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    const invited = await db.transaction(async (query) => {
      const board = await memberBoard(query, id, user.id, true);
      if (board.ownerId !== user.id) throw ownerOnly();
      const email = valid.email(valid.bodyOf(request.body).email);
      const [found] = await query("SELECT id, name, email FROM users WHERE lower(email) = lower($1)", [email]);
      // Not 404: that answer means the board is gone.
      if (!found) throw invalid(`No account has the email ${email}`);
      const added = await query(
        "INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING user_id",
        [id, found.id],
      );
      if (added.length === 0) throw new HttpError(409, `${found.name} is already a member`);
      return found;
    });
    return reply.code(201).send(invited);
  });

  app.delete("/api/boards/:id/members/:userId", async (request, reply) => {
    const { user, id } = await userAndId(db, request);
    const memberId = valid.pathId((request.params as { userId: string }).userId);
    await db.transaction(async (query) => {
      const board = await memberBoard(query, id, user.id, true);
      if (memberId !== user.id && board.ownerId !== user.id) throw ownerOnly();
      if (memberId === board.ownerId) throw ownerOnly("The owner cannot leave or be removed");
      const removed = await query(
        "DELETE FROM board_members WHERE board_id = $1 AND user_id = $2 RETURNING user_id",
        [id, memberId],
      );
      if (removed.length === 0) throw notFound();
      await query(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [id, memberId],
      );
    });
    return reply.code(204).send();
  });
}
