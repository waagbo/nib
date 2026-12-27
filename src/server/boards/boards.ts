import type { FastifyInstance } from "fastify";
import type { Board, BoardDetails, Card, List, User } from "../../shared/types.js";
import { requireSession } from "../accounts/sessions.js";
import { boardColumns, cardColumns, listColumns, userColumns } from "../columns.js";
import type { Database } from "../db.js";
import { body, text } from "../schema.js";
import { requireAccess, requireMember } from "./access.js";

export function boardRoutes(app: FastifyInstance, database: Database): void {
  const onRequest = requireSession(database);
  const forOwner = [onRequest, requireAccess(database, "board", { owner: true })];

  app.get("/api/boards", { onRequest }, (request) =>
    database.transaction(async (db) => {
      const result = await db.query<Board>(
        `SELECT ${boardColumns} FROM boards
         WHERE id IN (SELECT board_id FROM board_members WHERE user_id = $1)
         ORDER BY id`,
        [request.user.id],
      );
      return result.rows;
    }, "READ ONLY"),
  );

  app.post<{ Body: { name: string } }>(
    "/api/boards",
    { onRequest, schema: body(["name"], { name: text }) },
    async (request, reply) => {
      const board = await database.transaction(async (db) => {
        const result = await db.query<Board>(
          `INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING ${boardColumns}`,
          [request.body.name.trim(), request.user.id],
        );
        const board = result.rows[0]!;
        await db.query("INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)", [
          board.id,
          request.user.id,
        ]);
        return board;
      });
      return reply.code(201).send(board);
    },
  );

  app.patch<{ Params: { id: string }; Body: { name: string } }>(
    "/api/boards/:id",
    { onRequest: forOwner, schema: body(["name"], { name: text }) },
    (request) =>
      database.transaction(async (db) => {
        const boardId = await requireMember(db, request.user.id, "board", request.params.id, {
          lock: true,
          owner: true,
        });
        const result = await db.query<Board>(`UPDATE boards SET name = $1 WHERE id = $2 RETURNING ${boardColumns}`, [
          request.body.name.trim(),
          boardId,
        ]);
        return result.rows[0]!;
      }),
  );

  app.delete<{ Params: { id: string } }>("/api/boards/:id", { onRequest: forOwner }, async (request, reply) => {
    await database.transaction(async (db) => {
      const boardId = await requireMember(db, request.user.id, "board", request.params.id, {
        lock: true,
        owner: true,
      });
      // Takes its lists, cards and memberships with it.
      await db.query("DELETE FROM boards WHERE id = $1", [boardId]);
    });
    return reply.code(204).send();
  });

  app.get<{ Params: { id: string } }>("/api/boards/:id", { onRequest }, (request) =>
    // One snapshot, so that a move in progress cannot show a card twice.
    database.transaction(async (db): Promise<BoardDetails> => {
      const boardId = await requireMember(db, request.user.id, "board", request.params.id);
      const board = await db.query<Board>(`SELECT ${boardColumns} FROM boards WHERE id = $1`, [boardId]);
      const members = await db.query<User>(
        `SELECT ${userColumns} FROM board_members m JOIN users u ON u.id = m.user_id
         WHERE m.board_id = $1 ORDER BY id`,
        [boardId],
      );
      const lists = await db.query<List>(
        `SELECT ${listColumns} FROM lists WHERE board_id = $1 ORDER BY position`,
        [boardId],
      );
      const cards = await db.query<Card>(
        `SELECT ${cardColumns} FROM cards
         WHERE list_id IN (SELECT id FROM lists WHERE board_id = $1) ORDER BY position`,
        [boardId],
      );
      return {
        ...board.rows[0]!,
        members: members.rows,
        lists: lists.rows.map((list) => ({ ...list, cards: cards.rows.filter((card) => card.listId === list.id) })),
      };
    }, "ISOLATION LEVEL REPEATABLE READ READ ONLY"),
  );
}
